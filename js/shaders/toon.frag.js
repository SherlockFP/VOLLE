// Toon fragment shader — 3-step cel shading + rim light
export const toonFragmentShader = `
uniform vec3 uColor;
uniform sampler2D uTexture;
uniform bool uTextureEnabled;
uniform vec3 uLightDir;
uniform float uRimPower;

varying vec3 vNormal;
varying vec3 vWorldPos;
varying vec2 vUv;
#ifdef USE_COLOR
varying vec3 vTint;
#endif

void main() {
    #ifdef USE_COLOR
        // Batched character (js/mesh-batch.js): colour per vertex, uv.x == -2 is the outline hull.
        if (vUv.x < -1.5 && vUv.x > -2.5) { gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0); return; }
    #endif
    vec3 normal = normalize(vNormal);
    // Optional texture modulation — multiply into base color BEFORE quantization
    vec3 finalColor = uColor;
    #ifdef USE_COLOR
        finalColor *= vTint;
    #endif
    if (uTextureEnabled) {
        vec4 texColor = texture2D(uTexture, vUv);
        finalColor = uColor * texColor.rgb;
    }

    vec3 lightDir = normalize(uLightDir);

    // Soft cel shading — brighter bands, gentle steps for a sweet cartoon look.
    float NdotL = dot(normal, lightDir);
    float intensity;
    if (NdotL > 0.5) {
        intensity = 1.0;
    } else if (NdotL > 0.0) {
        intensity = 0.82;
    } else if (NdotL > -0.35) {
        intensity = 0.62;
    } else {
        intensity = 0.5;
    }

    // Warm/cool shadow tint instead of flat darkening — more storybook.
    vec3 warmLit = finalColor * intensity;
    vec3 coolShadow = finalColor * vec3(0.75, 0.8, 1.0);
    vec3 color = mix(coolShadow, warmLit, smoothstep(0.0, 1.0, intensity));

    // Soft rim light for that plush toy edge glow.
    vec3 viewDir = normalize(cameraPosition - vWorldPos);
    float rim = 1.0 - max(dot(viewDir, normal), 0.0);
    rim = pow(rim, uRimPower) * 0.12;
    color += vec3(0.9, 0.95, 1.0) * rim;

    // Gentle saturation lift so colors feel candy-bright.
    float luma = dot(color, vec3(0.299, 0.587, 0.114));
    color = mix(vec3(luma), color, 1.12);

    gl_FragColor = vec4(color, 1.0);
}
`;

// Outline fragment — solid black
export const outlineFragmentShader = `
void main() {
    gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0);
}
`;
