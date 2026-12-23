import test from 'node:test';
import assert from 'node:assert/strict';
import { access, readFile } from 'node:fs/promises';

const modulePath = new URL('../js/social-lobby.js', import.meta.url);
const source = await readFile(modulePath, 'utf8');
const manifest = await readFile(new URL('../assets/cc0/ASSET_MANIFEST.md', import.meta.url), 'utf8');
const moduleSource = source
    .replace(/^import \* as THREE from 'three';$/m, `
        class Vector3 {
            constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; }
        }
        const THREE = { Vector3 };
    `)
    .replace(/^import \{ GLTFLoader \} from 'three\/addons\/loaders\/GLTFLoader\.js';$/m, 'class GLTFLoader {}')
    .replace(/^import \{ MeshoptDecoder \} from 'three\/addons\/libs\/meshopt_decoder\.module\.js';$/m, 'const MeshoptDecoder = {};')
    .replace(/^import \{[^}]*\} from '\.\/map-art\/kit\.js';$/m, 'class GeoBatch {} const animate = m => m; const canvasTexture = () => null; const facadeBox = () => null; const paintSign = () => {}; const signAtlas = () => ({}); const wallWithOpening = () => null; const addBunting = () => {};');
const moduleBody = moduleSource
    .replace(/^import \{[^}]*\} from '\.\/hub-character\.js';$/m, "class HubCharacter {} const createCharacterTemplate = () => null; const emoteClip = () => '';");
const {
    RALLY_COURT,
    rallyBallAt,
    SOCIAL_LOBBY_PROP_COLLIDERS,
    SOCIAL_HUB_MAPS,
    SOCIAL_HUB_MAP_ID,
    SOCIAL_HUB_SPOTS,
    HUB_HUNT_COUNT,
    GALLERY_TARGET_RADIUS,
    SocialLobby,
    applyHubRecord,
    huntSpotsForDay,
    hubDayKey,
    scoreGalleryHit,
    createSocialBoundaryColliders,
    createSocialColliderGrid,
    createSocialLobbyArena,
    getSocialLobbyMapState
} = await import(`data:text/javascript;base64,${Buffer.from(moduleBody).toString('base64')}`);

const CITY_BOUNDS = { minX: -76, maxX: 76, minY: -8, maxY: 32, minZ: -68, maxZ: 68 };
const arenaBlocks = arena => arena.collidables.filter(collider => Number.isFinite(collider.minX) && !collider.invisibleBoundary);

test('social hub exposes one compact city and no retired map id', () => {
    assert.deepEqual(Object.keys(SOCIAL_HUB_MAPS), ['plaza']);
    assert.equal(SOCIAL_HUB_MAP_ID, 'plaza');
    assert.equal(SOCIAL_HUB_MAPS.plaza.name, 'VOLLE City');
    assert.deepEqual(SOCIAL_HUB_MAPS.plaza.bounds, CITY_BOUNDS);
    assert.deepEqual(SOCIAL_HUB_MAPS.plaza.zones.map(zone => zone.id),
        ['lobby', 'plaza', 'arena', 'shops', 'locker', 'hall', 'training', 'rooftop', 'pool', 'stage']);
    for (const id of ['island', 'estate', 'skyline', 'harbor']) {
        assert.equal(source.toLowerCase().includes(`id: '${id}'`), false, `retired map id ${id} remains`);
    }
    const width = CITY_BOUNDS.maxX - CITY_BOUNDS.minX;
    const depth = CITY_BOUNDS.maxZ - CITY_BOUNDS.minZ;
    assert.ok(width <= 160 && depth <= 140, 'hub should stay compact enough for visible social density');
});

test('arena satisfies movement, spawn, boundary and standable-platform contracts', () => {
    const arena = createSocialLobbyArena();
    assert.deepEqual(arena.bounds, CITY_BOUNDS);
    assert.equal(arena.ceilingHeight, 32);
    const spawn = arena.getPlayerSpawn();
    assert.deepEqual([spawn.x, spawn.y, spawn.z], [0, 2, 56]);
    assert.equal(arena.collidables.filter(collider => collider.invisibleBoundary).length, 4);
    assert.deepEqual(arena.platforms.at(-1), { x: 0, z: 0, y: 0, halfWidth: 74, halfDepth: 66 });
    assert.deepEqual(arena.jumpPads, []);
    assert.equal(typeof arena.getNearbyCollidables, 'function');
    const blocks = arenaBlocks(arena);
    assert.ok(blocks.length >= 30);
    for (const block of blocks) {
        assert.ok(block.minX >= CITY_BOUNDS.minX && block.maxX <= CITY_BOUNDS.maxX);
        assert.ok(block.minZ >= CITY_BOUNDS.minZ && block.maxZ <= CITY_BOUNDS.maxZ);
        assert.ok(block.maxY > block.minY && block.maxY <= CITY_BOUNDS.maxY);
        assert.ok(arena.platforms.some(platform => platform.y === block.maxY
            && platform.x === (block.minX + block.maxX) / 2
            && platform.z === (block.minZ + block.maxZ) / 2));
    }
    // Spawn stands clear of every block (the player has no step-up).
    assert.equal(blocks.some(block => spawn.x >= block.minX - .5 && spawn.x <= block.maxX + .5
        && spawn.z >= block.minZ - .5 && spawn.z <= block.maxZ + .5), false);
});

test('every district has collision and every interactive spot is reachable on foot', () => {
    const arena = createSocialLobbyArena();
    const blocks = arenaBlocks(arena);
    for (const zone of ['shops', 'locker', 'hall', 'plaza', 'arena', 'training', 'rooftop', 'parkour', 'pool', 'stage', 'lobby']) {
        assert.ok(blocks.some(block => block.zone === zone), `${zone} is missing`);
    }
    const actions = new Set(SOCIAL_HUB_SPOTS.map(spot => spot.action));
    for (const action of ['play', 'shop', 'locker', 'battlepass', 'leaderboard', 'arcade', 'gallery', 'rooftop', 'rally', 'hunt-info']) {
        assert.ok(actions.has(action), `${action} spot missing`);
    }
    for (const spot of SOCIAL_HUB_SPOTS) {
        assert.ok(spot.x > CITY_BOUNDS.minX && spot.x < CITY_BOUNDS.maxX && spot.z > CITY_BOUNDS.minZ && spot.z < CITY_BOUNDS.maxZ);
        // Some point of the ring sits outside every block, so walking in works.
        const reachable = [[0, 0], [spot.radius * .9, 0], [-spot.radius * .9, 0], [0, spot.radius * .9], [0, -spot.radius * .9]]
            .some(([dx, dz]) => !blocks.some(block => spot.x + dx > block.minX - .4 && spot.x + dx < block.maxX + .4
                && spot.z + dz > block.minZ - .4 && spot.z + dz < block.maxZ + .4));
        assert.ok(reachable, `${spot.id} ring is buried in a block`);
    }
});

test('rooftop run steps are each one jump apart and end next to the Sky Deck', () => {
    const steps = arenaBlocks(createSocialLobbyArena()).filter(block => block.zone === 'parkour');
    const roof = arenaBlocks(createSocialLobbyArena()).find(block => block.zone === 'rooftop');
    assert.ok(steps.length >= 10);
    const route = [...steps, roof];
    for (let i = 1; i < route.length; i++) {
        const a = route[i - 1];
        const b = route[i];
        const rise = b.maxY - a.maxY;
        const gapX = Math.max(0, b.minX - a.maxX, a.minX - b.maxX);
        const gapZ = Math.max(0, b.minZ - a.maxZ, a.minZ - b.maxZ);
        assert.ok(rise > 0 && rise <= 1.3, `step ${i} rise ${rise}`);
        assert.ok(Math.hypot(gapX, gapZ) <= 2.6, `step ${i} gap too wide`);
    }
});

test('pool is swimmable while spawn, plaza and pose pad remain dry', () => {
    const arena = createSocialLobbyArena();
    assert.deepEqual(arena.getWaterAt({ x: -47, z: 52 }), { kind: 'pool', surfaceY: 1.55, floorY: -2.8 });
    assert.ok(arena.getWaterAt({ x: -47, z: 52 }).surfaceY + .25 >= 1.7);
    assert.equal(arena.getWaterAt(arena.getPlayerSpawn()), null);
    assert.equal(arena.getWaterAt({ x: 0, z: 10 }), null);
    assert.equal(arena.getWaterAt(SOCIAL_HUB_MAPS.plaza.poseArea), null);
    assert.equal(arena.getWaterAt({ x: Infinity, z: 0 }), null);
});

test('daily hunt picks the same five orbs for everyone on a given day', () => {
    const a = huntSpotsForDay('2026-12-20');
    assert.equal(a.length, HUB_HUNT_COUNT);
    assert.equal(new Set(a).size, HUB_HUNT_COUNT);
    assert.deepEqual(huntSpotsForDay('2026-12-20'), a);
    assert.notDeepEqual(huntSpotsForDay('2026-12-21'), a);
    assert.equal(hubDayKey(new Date(2026, 0, 5, 23, 59)), '2026-01-05');
});

test('target gallery scoring rewards accuracy, moving targets and streaks with a cap', () => {
    assert.equal(scoreGalleryHit(.1), 100);
    assert.equal(scoreGalleryHit(.6), 50);
    assert.equal(scoreGalleryHit(1.2), 25);
    assert.equal(scoreGalleryHit(GALLERY_TARGET_RADIUS + .01), 0);
    assert.equal(scoreGalleryHit(NaN), 0);
    assert.equal(scoreGalleryHit(.1, true), 200);
    assert.equal(scoreGalleryHit(.1, false, 3), 130);
    assert.equal(scoreGalleryHit(.1, false, 50), 200);
});

test('city records are score-only and the daily stars cannot be farmed', () => {
    const day = '2026-12-20';
    let records = applyHubRecord({}, { type: 'gallery', score: 420 }, day);
    records = applyHubRecord(records, { type: 'gallery', score: 100 }, day);
    assert.equal(records.galleryBest, 420);
    records = applyHubRecord(records, { type: 'rooftop', time: 41.237 }, day);
    records = applyHubRecord(records, { type: 'rooftop', time: 39 }, day);
    records = applyHubRecord(records, { type: 'rooftop', time: 1 }, day);
    assert.equal(records.rooftopBest, 39);
    assert.equal(records.stars, 1, 'rooftop star is once per day');
    const spots = huntSpotsForDay(day);
    records = applyHubRecord(records, { type: 'orb', spot: 999 }, day);
    for (const spot of [...spots, spots[0]]) records = applyHubRecord(records, { type: 'orb', spot }, day);
    assert.equal(records.hunt.found.length, HUB_HUNT_COUNT);
    assert.equal(records.hunt.streak, 1);
    assert.equal(records.stars, 2);
    const next = huntSpotsForDay('2026-12-21');
    for (const spot of next) records = applyHubRecord(records, { type: 'orb', spot }, '2026-12-21');
    assert.equal(records.hunt.streak, 2);
    for (const key of ['currency', 'gems', 'xp', 'coins']) assert.equal(key in records, false, `${key} must not be minted`);
    assert.doesNotMatch(source, /store\.grant|currency\s*\+=/);
});

test('map state normalizes and clamps players without mutating inputs', () => {
    const player = { position: { x: -76, y: 7, z: 68 } };
    const presence = [
        { id: 'center', name: 'Center', local: false, position: { x: 0, z: 0 } },
        { id: 'outside', local: true, position: { x: 1000, z: -1000 } },
        { id: 'invalid', position: { x: NaN, z: 0 } }
    ];
    const before = structuredClone({ player, presence });
    const state = getSocialLobbyMapState(player, presence);
    assert.deepEqual(state.bounds, CITY_BOUNDS);
    assert.deepEqual(state.player, { x: 0, z: 1 });
    assert.deepEqual(state.visitors, [
        { id: 'center', name: 'Center', local: false, x: .5, z: .5 },
        { id: 'outside', name: null, local: true, x: 1, z: 0 }
    ]);
    assert.deepEqual({ player, presence }, before);
    assert.deepEqual(getSocialLobbyMapState(null, null).visitors, []);
});

test('boundary and collider grid helpers remain bounded and deterministic', () => {
    const boundaries = createSocialBoundaryColliders(CITY_BOUNDS);
    assert.equal(boundaries.length, 4);
    assert.ok(boundaries.every(collider => collider.invisibleBoundary));
    assert.ok(boundaries.some(collider => collider.maxX <= -76));
    assert.ok(boundaries.some(collider => collider.minX >= 76));
    assert.ok(boundaries.some(collider => collider.maxZ <= -68));
    assert.ok(boundaries.some(collider => collider.minZ >= 68));
    const near = { minX: -3, maxX: 3, minZ: -3, maxZ: 3 };
    const far = { minX: 40, maxX: 44, minZ: 40, maxZ: 44 };
    const round = { pos: { x: 12, z: 0 }, radius: 2 };
    const grid = createSocialColliderGrid([near, far, round], 12);
    assert.deepEqual(grid.query({ x: 0, z: 0 }), [near, round]);
    assert.ok(grid.query({ x: 12.5, z: 0 }).includes(round));
    assert.deepEqual(grid.query({ x: 42, z: 42 }), [far]);
});

test('runtime builds one batched local world from licensed CC0 props and preserves lifecycle API', async () => {
    assert.equal(source.includes('https://'), false);
    assert.match(source, /_buildPlazaWorld\(\)/);
    assert.match(source, /warrball-volle-city/);
    assert.match(source, /Promise\.allSettled/);
    assert.match(source, /setMeshoptDecoder\(MeshoptDecoder\)/);
    assert.match(source, /disposeObjectResources/);
    assert.match(source, /selectMap\(\)/);
    assert.match(source, /getMapBlocks\(\)/);
    // Static art is merged (GeoBatch) or instanced, and the hub adds no point lights.
    assert.match(source, /new GeoBatch\(/);
    assert.match(source, /new THREE\.InstancedMesh\(/);
    assert.doesNotMatch(source, /PointLight|SpotLight/);
    assert.equal(SocialLobby.prototype.interact.call({ active: false }), false);
    assert.equal(SocialLobby.prototype.interact.call({ active: true, _gallery: null, _spot: null }), false);
    let opened = null;
    assert.equal(SocialLobby.prototype.interact.call({ active: true, _gallery: null, _spot: SOCIAL_HUB_SPOTS.find(spot => spot.action === 'shop'), onAction: action => { opened = action; } }), true);
    assert.equal(opened, 'shop');
    assert.ok(SOCIAL_LOBBY_PROP_COLLIDERS.length >= 12);
    assert.match(manifest, /Kenney Furniture Kit/);
    assert.match(manifest, /CC0/);
    for (const prop of SOCIAL_LOBBY_PROP_COLLIDERS) {
        assert.ok(prop.position.x >= CITY_BOUNDS.minX && prop.position.x <= CITY_BOUNDS.maxX);
        assert.ok(prop.position.z >= CITY_BOUNDS.minZ && prop.position.z <= CITY_BOUNDS.maxZ);
        await access(new URL(`../${prop.url}`, import.meta.url));
    }
});

test('rally ball leaves the hitter, peaks high and comes down on the marker', () => {
    const flight = { f: [18, 30], to: [24, 36], ms: 2000 };
    assert.deepEqual(rallyBallAt(flight, 0), { x: 18, y: 2, z: 30 });
    const top = rallyBallAt(flight, .5);
    assert.ok(top.y > 5 && top.y < 7, 'high enough to run under, low enough for a phone screen');
    assert.deepEqual(rallyBallAt(flight, 1), { x: 24, y: 2, z: 36 });
    assert.ok(rallyBallAt(flight, 1.15).y < 1, 'a missed ball reaches the floor inside the server grace');
    const blocks = arenaBlocks(createSocialLobbyArena());
    assert.equal(blocks.some(block => RALLY_COURT.x + RALLY_COURT.r > block.minX && RALLY_COURT.x - RALLY_COURT.r < block.maxX
        && RALLY_COURT.z + RALLY_COURT.r > block.minZ && RALLY_COURT.z - RALLY_COURT.r < block.maxZ), false, 'nothing solid on the court');
    assert.equal(SOCIAL_LOBBY_PROP_COLLIDERS.some(({ position, radius }) => Math.hypot(position.x - RALLY_COURT.x, position.z - RALLY_COURT.z) < RALLY_COURT.r + radius), false, 'no prop on the court');
});

test('an early press waits for the hit window and fires once from inside the ring', () => {
    const hits = [];
    const lobby = Object.assign(Object.create(SocialLobby.prototype), {
        player: { euler: { y: .5 } }, onRallyHit: ry => hits.push(ry), _selfId: 'me',
        _rallyMesh: { ball: { position: { set() {} }, rotation: { x: 0 } }, marker: { scale: { setScalar() {} } } },
        _rally: { f: [20, 34], to: [22, 34], ms: 2000, by: 'coach', w: 'me', at: performance.now() - 1050 }
    });
    lobby._pressRally();
    lobby._updateRally({ x: 22, z: 35 }, .016);
    assert.equal(hits.length, 0, 'window still closed');
    lobby._rally.at -= 200;
    lobby._updateRally({ x: 30, z: 35 }, .016);
    assert.equal(hits.length, 0, 'too far from the ring');
    lobby._updateRally({ x: 22, z: 35 }, .016);
    lobby._updateRally({ x: 22, z: 35 }, .016);
    assert.deepEqual(hits, [.5]);
    lobby._rally = null;
    lobby._pressRally();
    assert.equal(hits.length, 2, 'no live ball: the press serves');
});

test('everyone, guests included, walks into the shared city and it survives being offline', async () => {
    const main = await readFile(new URL('../js/main.js', import.meta.url), 'utf8');
    const selector = main.slice(main.indexOf('const GUEST_GATED_SELECTOR'), main.indexOf("].join(', ')"));
    assert.doesNotMatch(selector, /#btn-social-lobby/);
    const join = main.slice(main.indexOf('    async _joinSocialHubRoom('), main.indexOf('    _renderHubStatus('));
    assert.match(join, /getToken: \(\) => this\._lobbyAuthToken\(\)/, 'the guest lobby session is enough');
    assert.ok(join.indexOf('this._enterSocialLobby(mapId)') < join.indexOf('await link.connect()'), 'the city never waits for the network');
    assert.doesNotMatch(join, /hostGame|joinGame/, 'no player hosts the city');
    assert.match(main, /e\.code === 'KeyE'[^\n]*this\.socialLobby\.interact\(\)/);
    assert.match(main, /bind\('social-lobby-interact', \(\) => this\.socialLobby\.interact\(\)\)/);
    // Phones have no Y/G keys: chat, emotes and friends need buttons.
    const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
    for (const id of ['social-lobby-chat-open', 'social-lobby-emote', 'social-lobby-friend', 'social-lobby-call']) {
        assert.match(html, new RegExp(`id="${id}"`));
        assert.match(main, new RegExp(`bind\\('${id}'`));
    }
});
