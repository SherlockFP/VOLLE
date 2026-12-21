// map-packs.test.mjs — every self-contained map pack (js/map-packs/) passes
// the validator, is merged into every per-map table and pool, builds with its
// dynamics inside the draw-call budget, and keeps its moving parts clear of
// the parkour. The validator itself is checked against broken packs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { registerHooks } from 'node:module';
import { installFakeDocument } from './helpers/fake-canvas.mjs';

const vendor = new URL('../vendor/three/', import.meta.url);
registerHooks({
    resolve(specifier, context, nextResolve) {
        if (specifier === 'three') return { url: new URL('three.module.js', vendor).href, shortCircuit: true };
        if (specifier.startsWith('three/addons/')) {
            return { url: new URL(`addons/${specifier.slice('three/addons/'.length)}`, vendor).href, shortCircuit: true };
        }
        return nextResolve(specifier, context);
    }
});
installFakeDocument();
globalThis.window ||= { innerWidth: 1280, innerHeight: 720 };

const THREE = await import('three');
const { MAP_PACKS, MAP_PACK_IDS } = await import('../js/map-packs/index.js');
const { validateMapPack, MAX_PACK_DRAW_CALLS } = await import('../js/map-packs/validate.js');
const { mirrorZ, pairZ } = await import('../js/map-packs/pack-kit.js');
const { elementFootprints, sampleTimes } = await import('../js/map-dynamics.js');
const arenaModule = await import('../js/arena.js');
const {
    Arena, MAPS, MAP_THEMES, MAP_LIGHTING, MAP_WEATHER_POOLS, MAP_BACKDROPS, PARKOUR_THEMES,
    MAP_ART_IDENTITY, getGameplayLayout, getParkourLayout
} = arenaModule;
const art = await import('../js/map-art/index.js');
const { SPORTS } = await import('../js/sports.js');
const { setLanguage } = await import('../js/i18n.js');

const STUB_IDS = ['rail_yard', 'sandstone_citadel', 'ember_foundry', 'skyline_atrium', 'steelframe_site',
    'lantern_old_town', 'cargo_freighter', 'glacier_dam', 'mesa_speedway', 'hydro_plant',
    'aurora_observatory', 'monsoon_market', 'circuit_foundry', 'sunken_galleon'];
const BUILT_IN = Object.keys(MAPS).filter(id => !MAP_PACK_IDS.includes(id));

function makeRenderer(quality = 'low') {
    const scene = new THREE.Scene();
    scene.fog = new THREE.Fog(0x6fdfd9, 60, 180);
    scene.add(new THREE.DirectionalLight(0xfff4e6, 1.8), new THREE.AmbientLight(0x8899cc, 0.6), new THREE.HemisphereLight(0xbfe6ff, 0xffd8a8, 0.45));
    return {
        scene, _quality: quality,
        renderer: { setClearColor() {}, toneMappingExposure: 1 },
        createToonMaterial: color => new THREE.MeshBasicMaterial({ color }),
        shouldLightDecor: () => quality !== 'low',
        setBloomProfile() {}
    };
}

function drawCalls(objects) {
    let calls = 0;
    const visit = object => {
        if (object.visible === false) return;
        if (object.isMesh || object.isPoints || object.isLine || object.isSprite) calls += 1;
        for (const child of object.children || []) visit(child);
    };
    for (const object of objects) visit(object);
    return calls;
}

test('the eleven stub packs exist and every pack passes the validator', () => {, stub packs exist and every pack passes the validator', () => {, stub packs exist and every pack passes the validator', () => {
    assert.deepEqual([...MAP_PACK_IDS].sort(), [...STUB_IDS].sort());
    assert.equal(new Set(MAP_PACK_IDS).size, MAP_PACK_IDS.length, 'unique ids');
    for (const pack of MAP_PACKS) {
        assert.deepEqual(validateMapPack(pack, { takenIds: BUILT_IN }), [], pack.id);
        assert.ok(pack.dynamics.length >= 1, `${pack.id} exercises the dynamics runtime`);
    }
});

test('the validator rejects broken packs', () => {
    const good = MAP_PACKS.find(pack => pack.id === 'rail_yard');
    const variant = patch => Object.freeze({ ...good, ...patch });
    const errors = patch => validateMapPack(variant(patch)).join('\n');
    assert.match(validateMapPack({ ...good }).join(), /frozen/);
    assert.match(validateMapPack(good, { takenIds: ['rail_yard'] }).join(), /collides/);
    assert.match(errors({ name: { en: 'Only English' } }), /name\.tr/);
    assert.match(errors({ map: { ...good.map, courtWidth: 400 } }), /courtWidth/);
    assert.match(errors({ drawCallBudget: MAX_PACK_DRAW_CALLS + 1 }), /drawCallBudget/);
    assert.match(errors({ layout: () => ({ idea: 'x', blocks: [{ x: 10, z: 10, halfWidth: 1, halfDepth: 1, height: 2, style: 'container' }] }) }), /symmetric/);
    assert.match(errors({ layout: () => ({ idea: 'x', blocks: [{ x: 0, z: 10, halfWidth: 1, halfDepth: 1, height: 2 }, { x: 0, z: -10, halfWidth: 1, halfDepth: 1, height: 2 }] }) }), /centre lane/);
    assert.match(errors({ layout: () => ({ idea: 'x', blocks: [{ x: 6, z: 60, halfWidth: 1, halfDepth: 1, height: 2 }, { x: 6, z: -60, halfWidth: 1, halfDepth: 1, height: 2 }] }) }), /spawn/);
    assert.match(errors({ layout: () => ({ idea: 'x', blocks: [{ x: 80, z: 10, halfWidth: 1, halfDepth: 1, height: 2 }, { x: 80, z: -10, halfWidth: 1, halfDepth: 1, height: 2 }] }) }), /leaves the court/);
    assert.match(errors({ layout: () => ({ idea: 'x', columns: [{ x: 9, z: 9, radius: 1, height: 3, style: 'nope' }] }) }), /column style/);
    assert.match(errors({ dynamics: [] }), /at least one/);
    assert.match(errors({ dynamics: [{ type: 'teleporter', x: 0, z: 0 }] }), /unknown type/);
    assert.match(errors({ dynamics: [{ type: 'jumpPad', x: 10, z: -10 }] }), /symmetric/);
    assert.match(errors({ dynamics: pairZ({ type: 'periodicHazard', x: 0, z: -10, halfWidth: 2, halfDepth: 2, period: 8, start: 0, duration: 1, warn: 1, damage: 10 }) }), /warn/);
    assert.match(errors({ dynamics: pairZ({ type: 'periodicHazard', x: 0, z: -10, halfWidth: 2, halfDepth: 2, period: 8, start: 0, duration: 1, warn: 2, damage: 100 }) }), /instant death/);
    assert.match(errors({ dynamics: pairZ({ type: 'movingCover', halfWidth: 2, halfDepth: 2, period: 8, path: [{ x: 0, z: -10 }, { x: 90, z: -10 }] }) }), /leaves the court/);
    // A mirrored rotating barrier spins the other way: same state at every t.
    const bar = { type: 'rotatingBarrier', x: 4, z: -20, length: 5, period: 6, spin: 1 };
    assert.equal(mirrorZ(bar).spin, -1);
    for (const t of sampleTimes(bar)) {
        const a = elementFootprints(bar, t);
        const b = elementFootprints(mirrorZ(bar), t);
        a.forEach((f, i) => { assert.ok(Math.abs(f.x - b[i].x) < 1e-9 && Math.abs(f.z + b[i].z) < 1e-9); });
    }
});

test('packs are merged into every per-map table, the dodgeball pool and the server allowlist', async () => {
    // Server allowlist = its literal list + one file per pack (named after the id).
    const server = await readFile(new URL('../server.js', import.meta.url), 'utf8');
    const literal = server.match(/dodgeball: Object\.freeze\(\{[\s\S]*?maps: new Set\(\[([\s\S]*?)\.\.\.mapPackIds\(\)\]\)/)[1];
    const files = (await readdir(new URL('../js/map-packs/', import.meta.url)))
        .filter(file => /^[a-z][a-z0-9_]+\.js$/.test(file) && !['index.js', 'pack-kit.js', 'validate.js'].includes(file))
        .map(file => file.slice(0, -3));
    const serverMaps = [...literal.matchAll(/'([a-z0-9_]+)'/g)].map(m => m[1]).concat(files);
    assert.deepEqual([...serverMaps].sort(), [...SPORTS.dodgeball.mapIds].sort(), 'server lobby allowlist == client dodgeball pool');
    for (const pack of MAP_PACKS) {
        const id = pack.id;
        const config = MAPS[id];
        assert.ok(config && !config.hiddenFromRotation, `${id} in MAPS and rotation`);
        assert.equal(config.courtWidth, pack.map.courtWidth);
        assert.ok(config.spectator && config.sky, `${id} metadata filled`);
        assert.ok(SPORTS.dodgeball.mapIds.includes(id), `${id} in the dodgeball pool`);
        assert.equal(getGameplayLayout(id).idea, pack.layout(config).idea);
        assert.ok(PARKOUR_THEMES[id] && MAP_THEMES[id] && MAP_WEATHER_POOLS[id] && MAP_BACKDROPS[id], `${id} tables`);
        if (pack.lighting) assert.equal(MAP_LIGHTING[id], pack.lighting);
        assert.equal(MAP_ART_IDENTITY.includes(id), typeof pack.art === 'function');
        assert.ok(Object.isFrozen(MAP_LIGHTING) && Object.isFrozen(PARKOUR_THEMES));
    }
    assert.ok(Object.hasOwn(art.IDENTITY_BUILDERS, 'rail_yard'));
});

test('the display name follows the UI language', () => {
    setLanguage('tr', { persist: false, root: null });
    assert.equal(MAPS.glacier_dam.name, 'Buzul Barajı');
    setLanguage('en', { persist: false, root: null });
    assert.equal(MAPS.glacier_dam.name, 'Glacier Dam');
});

test('each pack builds with its dynamics inside its draw-call budget, and disposes cleanly', () => {
    for (const pack of MAP_PACKS) {
        for (const quality of ['low', 'medium']) {
            const arena = new Arena(makeRenderer(quality), pack.id);
            const tier = arena._mapArtTier();
            if (art.hasMapArt(pack.id, tier)) art.buildMapArt(arena, tier);
            art.buildBackdrop(arena, tier);
            assert.ok(arena.dynamics, `${pack.id} has a dynamics runtime`);
            assert.equal(arena.dynamics.items.length, pack.dynamics.length);
            const calls = drawCalls(arena.objects);
            assert.ok(calls <= pack.drawCallBudget, `${pack.id} ${quality}: ${calls} draw calls > budget ${pack.drawCallBudget}`);
            arena.dynamics.update(3.7, 1 / 60, { bodies: [] });
            arena.clearMap();
            assert.equal(arena.dynamics, null);
            assert.equal(arena.objects.length, 0);
            assert.equal(arena.collidables.length, 0);
        }
    }
});

test('moving parts never crowd the parkour (1.5 m walking room at every sampled t)', () => {
    for (const pack of MAP_PACKS) {
        const pieces = getParkourLayout(pack.id).pieces;
        for (const el of pack.dynamics) {
            for (const t of [0, ...sampleTimes(el, 16)]) {
                for (const f of elementFootprints(el, t)) {
                    if (!f.solid) continue;
                    for (const p of pieces) {
                        const gx = Math.abs(f.x - p.x) - f.hw - p.halfWidth;
                        const gz = Math.abs(f.z - p.z) - f.hd - p.halfDepth;
                        assert.ok(Math.max(gx, gz) >= 1.5, `${pack.id} ${el.type} crowds parkour at t=${t.toFixed(2)}`);
                    }
                }
            }
        }
    }
});
