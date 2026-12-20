import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire, registerHooks } from 'node:module';

import { COLLECTIONS, CASES, KNIVES, getCaseDropRates } from '../js/cosmetics.js';
import { COSMETICS } from '../js/cosmetic-catalog.js';
import { BALL_PRICES } from '../js/battlepass.js';
import { SHOP_COLLECTIONS, shopCollectionForItem } from '../js/shop-clarity.js';

const threeUrl = new URL('../vendor/three/three.module.js', import.meta.url).href;
registerHooks({
    resolve(specifier, context, nextResolve) {
        return specifier === 'three' ? { url: threeUrl, shortCircuit: true } : nextResolve(specifier, context);
    }
});
const { SKIN_PATTERN_KINDS, paintBallSkinPattern } = await import('../js/ball-skin-fx.js');

const require = createRequire(import.meta.url);
const server = require('../server/case-catalog.js');

const WAVE = {
    jade_serpent: 'Jade Serpent',
    mirage_dunes: 'Mirage Dunes',
    abyssal_lantern: 'Abyssal Lantern',
    stormcaller: 'Stormcaller'
};

test('each second-wave collection ships knives, gloves, balls and a four-slot shop set', () => {
    let total = 0;
    for (const [id, label] of Object.entries(WAVE)) {
        assert.equal(COLLECTIONS[id]?.name, label);
        const box = CASES[COLLECTIONS[id].case];
        const knives = box.drops.filter(drop => !drop.type);
        const gloves = box.drops.filter(drop => drop.type === 'cosmetic');
        const balls = box.drops.filter(drop => drop.type === 'ball');
        assert.deepEqual(knives.map(drop => KNIVES[drop.id].rarity), ['rare', 'epic', 'legendary']);
        assert.ok(knives.every(drop => KNIVES[drop.id].collection === id && SKIN_PATTERN_KINDS.includes(KNIVES[drop.id].pattern)));
        assert.ok(gloves.every(drop => COSMETICS[drop.id].type === 'gloves' && COSMETICS[drop.id].collection === id));
        assert.ok(balls.every(drop => BALL_PRICES[drop.id] === server.BALL_PRICES[drop.id] && BALL_PRICES[drop.id] > 0));
        const wearables = Object.values(COSMETICS).filter(item => shopCollectionForItem(item)?.label === label);
        assert.equal(new Set(wearables.map(item => item.type)).size, 4);
        assert.ok(SHOP_COLLECTIONS.find(entry => entry.label === label)?.isNew);
        // Shop sets stay outside every case (they are direct coin purchases).
        assert.ok(wearables.every(item => Object.values(server.CASES).every(c => c.drops.every(([, dropId]) => dropId !== item.id))));
        total += knives.length + gloves.length + balls.length + wearables.length;
        // Legendary stays the rarest pull in every new case.
        const rates = getCaseDropRates(COLLECTIONS[id].case);
        const legendary = rates.filter(rate => rate.rarity === 'legendary').reduce((sum, rate) => sum + rate.chance, 0);
        assert.ok(legendary > 0 && legendary < 0.06, `${id}: legendary odds ${legendary}`);
    }
    assert.equal(total, 48);
});

test('every second-wave cosmetic is server-priced at the client price', () => {
    for (const item of Object.values(COSMETICS).filter(entry => WAVE[entry.collection] || Object.values(WAVE).some(label => entry.name.startsWith(`${label} `)))) {
        assert.deepEqual(server.COSMETIC_DESCRIPTORS[item.id], { type: item.type, price: item.price }, item.id);
    }
});

test('opt-in pattern kinds paint distinct, in-range maps', () => {
    const maps = ['scale', 'dune', 'ripple', 'bolt'].map(kind => paintBallSkinPattern({ kind, size: 32, seed: 3 }));
    for (let a = 0; a < maps.length; a++) {
        assert.ok(new Set(maps[a].filter((_, i) => i % 4 === 0)).size > 2, 'pattern has visible structure');
        for (let b = a + 1; b < maps.length; b++) assert.notDeepStrictEqual(maps[a], maps[b]);
    }
});
