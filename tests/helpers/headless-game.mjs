// tests/helpers/headless-game.mjs — the REAL Game, Arena, Player, Ball and Bot
// (js/) stepped under Node: no DOM, no WebGL, no audio, seeded randomness and a
// virtual clock. Import it before any js/ module, in its own test file (it
// replaces performance.now, Date.now, setTimeout and Math.random for the process).
import { registerHooks } from 'node:module';
import { createFakeCanvas } from './fake-canvas.mjs';

const vendor = new URL('../../vendor/three/', import.meta.url);
const threeUrl = new URL('three.module.js', vendor).href;
registerHooks({
    resolve(specifier, context, nextResolve) {
        if (specifier === 'three') return { url: threeUrl, shortCircuit: true };
        if (specifier.startsWith('three/addons/')) {
            return { url: new URL(`addons/${specifier.slice('three/addons/'.length)}`, vendor).href, shortCircuit: true };
        }
        return nextResolve(specifier, context);
    }
});

// Anything the presentation layer asks for: callable, chainable, empty.
function inert() {
    const proxy = new Proxy(function () {}, {
        get(target, key) {
            if (key === Symbol.toPrimitive) return () => 0;
            if (key === Symbol.iterator) return function* () {};
            if (key === 'then') return undefined;
            if (key === 'length') return 0;
            if (key === 'textContent' || key === 'innerHTML' || key === 'value') return '';
            return key in target && key !== 'name' ? target[key] : proxy;
        },
        set(target, key, value) { target[key] = value; return true; },
        apply: () => proxy
    });
    return proxy;
}

let clock = 1000;
let timers = [];
let timerId = 1;
performance.now = () => clock;
Date.now = () => 1.7e12 + clock;
globalThis.setTimeout = (run, ms = 0) => { timers.push({ id: timerId, at: clock + ms, run }); return timerId++; };
globalThis.clearTimeout = id => { timers = timers.filter(timer => timer.id !== id); };
Object.assign(globalThis, {
    document: {
        hidden: false, body: inert(), documentElement: inert(),
        createElement: tag => (tag === 'canvas' ? createFakeCanvas() : inert()),
        getElementById: () => null, querySelector: () => null, querySelectorAll: () => [],
        addEventListener() {}, removeEventListener() {}
    },
    window: globalThis, innerWidth: 844, innerHeight: 390,
    addEventListener() {}, removeEventListener() {},
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    Image: class { addEventListener() {} },
    fetch: () => new Promise(() => {})
});

const THREE = await import(threeUrl);
const { Arena } = await import('../../js/arena.js');
const { Player } = await import('../../js/player.js');
const { Game } = await import('../../js/game.js');

export const DT = 1 / 60;

function seedRandom(seed) {
    let a = seed >>> 0;
    Math.random = () => {
        a = (a + 0x6D2B79F5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

function headlessRenderer() {
    const toon = color => new THREE.ShaderMaterial({ uniforms: {
        uColor: { value: new THREE.Color(color) }, uTexture: { value: null }, uTextureEnabled: { value: false },
        uRimPower: { value: 5 }, uRimColor: { value: new THREE.Color() }, uPulse: { value: 0 }
    } });
    const base = {
        scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera(), _quality: 'low', quality: 'low',
        renderer: { setClearColor() {}, toneMappingExposure: 1, domElement: inert(), shadowMap: {} },
        createToonMaterial: toon, createOutlineMesh: geometry => new THREE.Mesh(geometry),
        createTargetOutline: () => ({ userData: { materials: [], setVisible() {}, dispose() {} } }),
        shouldLightDecor: () => true
    };
    return new Proxy(base, {
        get: (target, key) => (key in target ? target[key]
            : typeof key === 'string' && /^(set|add|remove|update|create|flash|play)/.test(key) ? () => null : undefined)
    });
}

/** A bots-only match (the local player watches from the stands), already PLAYING. */
export function startBotMatch({ map = 'dojo', red = 1, blue = 1, difficulty = 'medium', seed = 1, rounds = 3, mode = 'instagib', network = null, skills = true } = {}) {
    clock = 1000;
    timers = [];
    seedRandom(seed);
    const renderer = headlessRenderer();
    const arena = new Arena(renderer, map);
    const player = new Player(renderer, renderer.camera, arena);
    const game = new Game(renderer, player, arena, inert(), inert(), network);
    game.state = 'LOBBY';
    game.setLocalSpectator(true);
    game.scoreboard.setMaxRounds(rounds);
    game.scoreboard.setTimeLimit(3600);
    game.selectMode(mode);
    game._skillsDisabled = !skills;
    game.botDifficulty = difficulty;
    for (let i = 0; i < Math.max(red, blue); i++) {
        if (i < red) game.addBot('red');
        if (i < blue) game.addBot('blue');
    }
    game.startGame(true);
    return game;
}

export function step(game, frames = 1) {
    for (let i = 0; i < frames; i++) {
        clock += DT * 1000;
        for (let timer; (timer = timers.find(entry => entry.at <= clock));) {
            timers.splice(timers.indexOf(timer), 1);
            timer.run();
        }
        game.update(DT);
    }
}
