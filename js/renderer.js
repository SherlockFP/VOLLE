// renderer.js — Three.js setup + toon material factory + bloom post-processing
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { toonVertexShader, outlineVertexShader } from './shaders/toon.vert.js';
import { toonFragmentShader, outlineFragmentShader } from './shaders/toon.frag.js';

export class Renderer {
    constructor(container) {
        // No context MSAA: every frame goes through the EffectComposer's own (non-MSAA)
        // render targets, so a multisampled backbuffer only cost memory + a resolve.
        this.renderer = new THREE.WebGLRenderer({ antialias: false, alpha: false });
        this.renderer.setSize(window.innerWidth, window.innerHeight);
        this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
        this.renderer.shadowMap.enabled = true;
        this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
        this.renderer.setClearColor(0x6fdfd9);

        // Filmic tone mapping — ACES rolls blown highlights (ball glow, bloom,
        // bright equirect skyboxes) into a soft shoulder instead of hard-clipping
        // to white, while keeping the toon shader's flat color bands readable.
        // js/shaders/toon.* is a raw ShaderMaterial with no tonemapping chunk, so
        // it renders untouched here and is graded exactly once by the composer's
        // OutputPass (see _initComposer) — matches js/shop-showcase.js's choice.
        this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
        this.renderer.toneMappingExposure = 1.1;
        container.appendChild(this.renderer.domElement);

        this.scene = new THREE.Scene();
        this.scene.fog = new THREE.Fog(0x6fdfd9, 60, 180);

        // Main light
        this.sun = new THREE.DirectionalLight(0xfff4e6, 1.8);
        this.sun.position.set(15, 30, 10);
        this.sun.castShadow = true;
        this.sun.shadow.mapSize.set(2048, 2048);
        this.sun.shadow.camera.near = 0.5;
        this.sun.shadow.camera.far = 120;
        this.sun.shadow.camera.left = -40;
        this.sun.shadow.camera.right = 40;
        this.sun.shadow.camera.top = 40;
        this.sun.shadow.camera.bottom = -40;
        this.scene.add(this.sun);

        this.scene.add(new THREE.AmbientLight(0x8899cc, 0.6));

        // Hemisphere light — soft sky/ground bounce for a plush cartoon look
        this.scene.add(new THREE.HemisphereLight(0xbfe6ff, 0xffd8a8, 0.45));

        // Bloom post-processing — lazy-init on first render with camera
        this._composer = null;
        this._camera = null;
        this._bloom = null;
        // Per-map bloom override (setBloomProfile) — null strength means "follow
        // the active quality preset's bloom value" (Renderer.QUALITY_PRESETS).
        this._bloomProfile = { ...Renderer.DEFAULT_BLOOM_PROFILE };
        this._quality = 'medium';
        this._hubPerformanceMode = false;
        this._qualityPixelRatioCap = 1.5;
        this._renderScale = 1;
        this._targetResolution = null;
        this._viewport = { width: window.innerWidth, height: window.innerHeight };
        // Device ceiling on DPR (phones: setDeviceProfile) and the frame governor's
        // live level (setAdaptiveLevel) — both multiply on top of the quality preset.
        this._deviceRatioCap = Infinity;
        this._adaptive = { scale: 1, shadowEvery: 1, bloom: true, shadows: true };
        this._shadowFrame = 0;
        // Sun shadow frustum follows the view (setShadowFocus can pin it instead).
        this._shadowFocus = null;
        this._shadowRadius = 40;
        this._shadowFitRadius = 0;
        this._sunOffset = this.sun.position.clone();
        this._sunPlaced = this.sun.position.clone();
        this._shadowScratch = { focus: new THREE.Vector3(), u: new THREE.Vector3(), v: new THREE.Vector3(), d: new THREE.Vector3(), up: new THREE.Vector3(0, 1, 0) };
    }

    // Shadow coverage. center null = follow the camera (default: +-radius around
    // the view, so big courts keep shadows where the player looks without a bigger
    // shadow map). Pass a court center + half-size to pin it instead.
    setShadowFocus(center = null, radius = 40) {
        this._shadowFocus = center ? new THREE.Vector3(center.x || 0, center.y || 0, center.z || 0) : null;
        this._shadowRadius = Math.min(150, Math.max(10, Number(radius) || 40));
    }

    // Moves sun + target so the ortho shadow camera is centred on the focus,
    // snapped to whole shadow texels in light space (no shimmer while moving).
    _fitShadowFrustum(camera) {
        const sun = this.sun;
        if (!sun.castShadow || !this.renderer.shadowMap.enabled) return;
        // Map lighting (js/arena.js) writes sun.position as an offset from the origin.
        if (!sun.position.equals(this._sunPlaced)) this._sunOffset.copy(sun.position);
        const { focus, u, v, d, up } = this._shadowScratch;
        const r = this._shadowRadius;
        if (this._shadowFocus) focus.copy(this._shadowFocus);
        else {
            camera.getWorldDirection(focus);
            focus.y = 0;
            if (focus.lengthSq() > 1e-6) focus.normalize().multiplyScalar(r * 0.45);
            focus.add(camera.position);
            focus.y = 0;
        }
        d.copy(this._sunOffset).normalize();
        u.crossVectors(up, d);
        if (u.lengthSq() < 1e-6) u.set(1, 0, 0);
        u.normalize();
        v.crossVectors(d, u);
        const texel = (2 * r) / sun.shadow.mapSize.x;
        const a = Math.round(focus.dot(u) / texel) * texel;
        const b = Math.round(focus.dot(v) / texel) * texel;
        const c = focus.dot(d);
        focus.copy(u).multiplyScalar(a).addScaledVector(v, b).addScaledVector(d, c);
        sun.target.position.copy(focus);
        sun.target.updateMatrixWorld();
        sun.position.copy(focus).add(this._sunOffset);
        this._sunPlaced.copy(sun.position);
        if (this._shadowFitRadius !== r) {
            this._shadowFitRadius = r;
            const cam = sun.shadow.camera;
            cam.left = -r; cam.right = r; cam.top = r; cam.bottom = -r;
            cam.far = this._sunOffset.length() + r * 2.5;
            cam.updateProjectionMatrix();
        }
    }

    _initComposer(camera) {
        if (this._composer) return;
        this._camera = camera;
        this._composer = new EffectComposer(this.renderer);
        this._composer.addPass(new RenderPass(this.scene, camera));
        if (this._viewmodel) this._composer.addPass(this._viewmodel.pass);
        // ponytail: reduced bloom so center-screen glow doesn't trail the mouse.
        // radius/threshold come from the bloom profile (setBloomProfile); strength
        // starts at 0 and is set by _applyBloomStrength() via setQuality() below.
        const bloom = new UnrealBloomPass(
            new THREE.Vector2(window.innerWidth, window.innerHeight),
            0,
            this._bloomProfile.radius,
            this._bloomProfile.threshold
        );
        this._bloom = bloom;
        this._composer.addPass(bloom);
        this._composer.addPass(new OutputPass());
        this.setQuality(this._quality);
    }

    // Public so main.js can call composer.setSize on window resize
    updateSize(w, h) {
        this._viewport.width = Math.max(1, w);
        this._viewport.height = Math.max(1, h);
        this._applyPixelRatio();
        this.renderer.setSize(w, h);
        this._composer?.setSize(w, h);
        if (this._viewmodel) {
            this._viewmodel.camera.aspect = this._viewport.width / this._viewport.height;
            this._viewmodel.camera.updateProjectionMatrix();
        }
    }

    setResolutionTarget(width, height) {
        this._targetResolution = Number.isFinite(width) && Number.isFinite(height)
            ? { width: Math.max(320, width), height: Math.max(240, height) }
            : null;
        this.updateSize(this._viewport.width, this._viewport.height);
    }

    setRenderScale(scale = 1) {
        this._renderScale = Math.min(1.5, Math.max(0.5, Number(scale) || 1));
        this.updateSize(this._viewport.width, this._viewport.height);
    }

    _applyPixelRatio() {
        const targetRatio = this._targetResolution
            ? Math.min(
                this._targetResolution.width / this._viewport.width,
                this._targetResolution.height / this._viewport.height
            )
            : window.devicePixelRatio;
        const ratio = Math.min(this._qualityPixelRatioCap, this._deviceRatioCap ?? Infinity, targetRatio * this._renderScale)
            * (this._adaptive?.scale ?? 1);
        const pixelRatio = Math.max(0.1, ratio);
        this.renderer.setPixelRatio(pixelRatio);
        // Composer caches DPR independently; resizing its CSS dimensions alone
        // leaves scene and bloom targets at the previous quality's resolution.
        this._composer?.setPixelRatio(pixelRatio);
    }

    bloomStrength(v) {
        // Find the bloom pass and update strength
        if (!this._composer) return;
        for (const p of this._composer.passes) {
            if (p instanceof UnrealBloomPass) p.strength = v;
        }
    }

    // Per-map bloom look override. Optional-chained from map/arena code
    // (renderer.setBloomProfile?.({...})) — never required, so maps that don't
    // call it keep this default profile. Omitted fields keep their current
    // value; strength: null resets to the active quality preset's bloom amount.
    static DEFAULT_BLOOM_PROFILE = { strength: null, radius: 0.22, threshold: 0.78 };

    setBloomProfile({ strength, radius, threshold } = {}) {
        if (strength !== undefined) {
            this._bloomProfile.strength = strength === null
                ? null
                : Math.min(2, Math.max(0, Number(strength) || 0));
        }
        if (radius !== undefined) this._bloomProfile.radius = Math.min(1, Math.max(0, Number(radius) || 0));
        if (threshold !== undefined) this._bloomProfile.threshold = Math.min(1, Math.max(0, Number(threshold) || 0));
        if (this._bloom) {
            this._bloom.radius = this._bloomProfile.radius;
            this._bloom.threshold = this._bloomProfile.threshold;
        }
        this._applyBloomStrength();
    }

    // Single point that decides live UnrealBloomPass.strength — reused by
    // setQuality/setHubPerformance/setBloomProfile so they can never disagree.
    // Also flips .enabled off at strength 0: UnrealBloomPass always runs its full
    // 5-mip blur cascade (11 extra draws) even at strength 0, so 'low' quality and
    // hub-performance mode skip the pass outright instead of paying for an
    // invisible effect.
    _applyBloomStrength() {
        if (!this._bloom) return;
        const quality = Renderer.QUALITY_PRESETS[this._quality]?.bloom ?? 0;
        const strength = this._hubPerformanceMode || quality === 0 || this._adaptive?.bloom === false || this._deviceNoBloom === true
            ? 0 : (this._bloomProfile.strength ?? quality);
        this._bloom.strength = strength;
        this._bloom.enabled = strength > 0;
    }

    // Exported so settings tooling (js/settings-controller.js) can assert
    // "quality preset -> expected renderer values" without duplicating this
    // table — this object is the only place preset numbers are defined.
    static QUALITY_PRESETS = {
        low: { pixelRatio: 1, shadows: false, bloom: 0 },
        medium: { pixelRatio: 1.5, shadows: true, bloom: 0.05 },
        high: { pixelRatio: 2, shadows: true, bloom: 0.08 }
    };

    setQuality(quality = 'medium') {
        this._quality = ['low', 'medium', 'high'].includes(quality) ? quality : 'medium';
        const config = Renderer.QUALITY_PRESETS[this._quality];
        this._qualityPixelRatioCap = config.pixelRatio;
        this._applyPixelRatio();
        this.renderer.shadowMap.enabled = config.shadows && !this._hubPerformanceMode && this._adaptive?.shadows !== false;
        this._applyBloomStrength();
    }

    // Phones: lower DPR ceiling and a cheaper shadow map. main.js only calls this
    // when the player has not picked a quality preset themselves. Must run before
    // the first shadowed frame (shadow map type/size are baked into programs/targets).
    setDeviceProfile({ mobile = false, lowEnd = false } = {}) {
        this._deviceRatioCap = mobile ? (lowEnd ? 1 : 1.25) : Infinity;
        // Bloom is a full-res blur cascade (11 passes) for a 0.05-strength glow: not worth it on a phone.
        this._deviceNoBloom = mobile;
        if (mobile) {
            this.renderer.shadowMap.type = THREE.PCFShadowMap;
            this.sun.shadow.mapSize.set(1024, 1024);
            this.sun.shadow.map?.dispose();
            this.sun.shadow.map = null;
        }
        this._applyPixelRatio();
        this._applyBloomStrength();
    }

    // Frame-governor level (js/perf-governor.js ADAPTIVE_LEVELS entry).
    setAdaptiveLevel(level = {}) {
        const next = { scale: 1, shadowEvery: 1, bloom: true, shadows: true, ...level };
        const shadowsChanged = next.shadows !== (this._adaptive?.shadows ?? true);
        this._adaptive = next;
        this.renderer.shadowMap.autoUpdate = true;
        this._applyPixelRatio();
        if (shadowsChanged) this.setQuality(this._quality);
        else this._applyBloomStrength();
    }

    setHubPerformance(active = false) {
        this._hubPerformanceMode = Boolean(active);
        this.setQuality(this._quality);
    }

    // Gate for js/arena-decor.js's single optional PointLight (stadium-light glow).
    // Never a shadowed light itself, but still skipped outright on 'low' quality or
    // hub-performance mode so decor-heavy maps stay cheap where it matters most.
    shouldLightDecor() {
        return this._quality !== 'low' && !this._hubPerformanceMode;
    }

    createToonMaterial(color, texture = null) {
        return new THREE.ShaderMaterial({
            vertexShader: toonVertexShader,
            fragmentShader: toonFragmentShader,
            uniforms: {
                uColor: { value: new THREE.Color(color) },
                uTexture: { value: texture },
                uTextureEnabled: { value: !!texture },
                uLightDir: { value: new THREE.Vector3(0.5, 1.0, 0.3).normalize() },
                uRimPower: { value: 5.0 }
            }
        });
    }

    createOutlineMesh(geometry, scale = 1.05) {
        const mat = new THREE.ShaderMaterial({
            vertexShader: outlineVertexShader,
            fragmentShader: outlineFragmentShader,
            uniforms: { outlineThickness: { value: 0.055 } },
            side: THREE.BackSide
        });
        const mesh = new THREE.Mesh(geometry, mat);
        mesh.scale.setScalar(scale);
        return mesh;
    }

    // Target outline — bright red silhouette traced from the supplied meshes (the
    // character rig's own body parts), pulses via each material's uPulse uniform.
    // Reuses outlineVertexShader (same inflate-along-normal trick as createOutlineMesh)
    // but keeps its own translucent red fragment shader since createOutlineMesh's is
    // opaque black (the toon-shader silhouette — a different, always-on visual). Each
    // outline mesh is parented alongside its source part (same parent, same local
    // transform) so it tracks rig animation for free — 0 alloc/frame, only the uPulse
    // uniform is written per frame by callers.
    createTargetOutline(parts = []) {
        const group = new THREE.Group();
        group.name = 'target-outline';
        const materials = [];
        const meshes = [];
        for (const part of parts) {
            if (!part?.isMesh || !part.geometry) continue;
            const material = new THREE.ShaderMaterial({
                vertexShader: outlineVertexShader,
                fragmentShader: `
                    uniform float uPulse;
                    uniform float uAlpha;
                    void main() {
                        float alpha = uAlpha + 0.3 * uPulse;
                        gl_FragColor = vec4(1.0, 0.0, 0.0, alpha);
                    }
                `,
                uniforms: { outlineThickness: { value: 0.045 }, uPulse: { value: 0 }, uAlpha: { value: 0.3 } },
                side: THREE.BackSide,
                transparent: true,
                depthWrite: false
            });
            const mesh = part.isSkinnedMesh
                ? new THREE.SkinnedMesh(part.geometry, material)
                : new THREE.Mesh(part.geometry, material);
            mesh.name = `target-outline:${part.name || 'part'}`;
            mesh.position.copy(part.position);
            mesh.rotation.copy(part.rotation);
            mesh.scale.copy(part.scale);
            if (part.isSkinnedMesh) {
                // Whole batched character in one draw (js/mesh-batch.js): scaling it would lift it
                // off its feet, so the silhouette comes from the thickness alone.
                mesh.bind(part.skeleton, part.bindMatrix);
                mesh.boundingSphere = part.boundingSphere;
                material.uniforms.outlineThickness.value = 0.1;
                // One hull instead of ~30 overlapping ones that added up to a solid red.
                material.uniforms.uAlpha.value = 0.65;
            } else mesh.scale.multiplyScalar(1.05);
            mesh.visible = false;
            (part.parent || group).add(mesh);
            materials.push(material);
            meshes.push(mesh);
        }
        group.userData.materials = materials;
        group.userData.meshes = meshes;
        group.userData.setVisible = show => {
            for (const mesh of meshes) mesh.visible = Boolean(show);
        };
        group.userData.dispose = () => {
            for (const mesh of meshes) mesh.parent?.remove(mesh);
            for (const material of materials) material.dispose();
            meshes.length = 0;
            materials.length = 0;
        };
        return group;
    }

    render(camera) {
        this._initComposer(camera);
        if (this._shadowScratch) this._fitShadowFrustum(camera);
        // Governor step: refresh the shadow map every Nth frame instead of every frame.
        const every = this._adaptive?.shadowEvery ?? 1;
        if (every > 1 && this.renderer.shadowMap.enabled) {
            this.renderer.shadowMap.autoUpdate = false;
            if (++this._shadowFrame >= every) {
                this._shadowFrame = 0;
                this.renderer.shadowMap.needsUpdate = true;
            }
        }
        if (this._viewmodel) this._viewmodel.pass.enabled = this._viewmodel.isVisible() === true;
        this._composer.render();
        if (this._vignetteScene && this._vignetteMesh?.material.uniforms.uIntensity.value > 0.01) {
            this.renderer.autoClear = false;
            this.renderer.clearDepth();
            this.renderer.render(this._vignetteScene, this._vignetteCam);
            this.renderer.autoClear = true;
        }
    }

    // First-person viewmodel: its own scene + narrow fixed-FOV camera, drawn as a
    // second composer pass over the world with a cleared depth buffer. It never
    // clips into walls, does not balloon at wide gameplay FOVs, and still goes
    // through the same bloom + tone-mapping as the world.
    setViewmodel(scene, camera, isVisible = () => true) {
        const pass = new RenderPass(scene, camera);
        pass.clear = false;
        pass.clearDepth = true;
        scene.environment = this._viewmodelEnvironment();
        this._viewmodel = { scene, camera, pass, isVisible };
        camera.aspect = this._viewport.width / this._viewport.height;
        camera.updateProjectionMatrix();
        if (this._composer) this._composer.insertPass(pass, 1);
    }

    // Tiny studio environment (sky gradient + softboxes) so metallic knife skins
    // get real reflections; the world scene deliberately has none.
    _viewmodelEnvironment() {
        if (this._vmEnvironment !== undefined) return this._vmEnvironment;
        try {
            const studio = new THREE.Scene();
            const dome = new THREE.Mesh(new THREE.SphereGeometry(10, 32, 16), new THREE.ShaderMaterial({
                side: THREE.BackSide,
                vertexShader: 'varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
                fragmentShader: 'varying vec3 vDir; void main(){ float h = vDir.y * 0.5 + 0.5; vec3 c = mix(vec3(0.05, 0.07, 0.09), vec3(0.55, 0.85, 0.9), smoothstep(0.25, 0.95, h)); gl_FragColor = vec4(c, 1.0); }'
            }));
            studio.add(dome);
            const softbox = (w, h, x, y, z, intensity) => {
                const panel = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(intensity, intensity, intensity), side: THREE.DoubleSide }));
                panel.position.set(x, y, z);
                panel.lookAt(0, 0, 0);
                studio.add(panel);
            };
            softbox(6, 2.2, 0, 6, 3, 5);
            softbox(2, 5, -6, 1.5, 1, 3);
            softbox(2, 5, 6, 1, -2, 2.2);
            const pmrem = new THREE.PMREMGenerator(this.renderer);
            this._vmEnvironment = pmrem.fromScene(studio, 0.02).texture;
            pmrem.dispose();
            studio.traverse(o => { o.geometry?.dispose(); o.material?.dispose(); });
        } catch {
            this._vmEnvironment = null;
        }
        return this._vmEnvironment;
    }

    _initVignette() {
        if (this._vignetteMesh) return;
        const geo = new THREE.PlaneGeometry(2, 2);
        const mat = new THREE.ShaderMaterial({
            uniforms: {
                uIntensity: { value: 0 },
                uColor: { value: new THREE.Color(0xff0000) },
            },
            vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position,1.0); }`,
            fragmentShader: `
                varying vec2 vUv;
                uniform float uIntensity;
                uniform vec3 uColor;
                void main(){
                    vec2 center = vUv - 0.5;
                    float dist = length(center);
                    float vig = smoothstep(0.3, 0.8, dist) * uIntensity;
                    gl_FragColor = vec4(uColor, vig);
                }`,
            transparent: true,
            depthTest: false,
            depthWrite: false,
        });
        this._vignetteMesh = new THREE.Mesh(geo, mat);
        this._vignetteMesh.frustumCulled = false;
        this._vignetteScene = new THREE.Scene();
        this._vignetteScene.add(this._vignetteMesh);
        this._vignetteCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    }

    setVignette(intensity) {
        this._initVignette();
        if (this._vignetteMesh) this._vignetteMesh.material.uniforms.uIntensity.value = intensity;
    }

    get domElement() {
        return this.renderer.domElement;
    }
}
