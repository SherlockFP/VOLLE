// Shop > Featured storefront: hero pick, rotation countdown, and the wiring that keeps
// purchases behind a confirm sheet without touching the purchase handler itself.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { formatCountdown, nextRotationAt, pickStorefrontHeroes, rarityRank } from '../js/shop-storefront.js';

const pickStorefrontHero = (offers, arrivals = [], isOwned = () => false) => pickStorefrontHeroes(offers, arrivals, isOwned, 1)[0] || null;

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

test('countdown formats hours/minutes/seconds and never goes negative', () => {
    assert.equal(formatCountdown(3_723_000), '01:02:03');
    assert.equal(formatCountdown(-5), '00:00:00');
    assert.equal(formatCountdown(NaN), '00:00:00');
});

test('rotation end uses the live market, else the next local midnight', () => {
    const now = new Date(2026, 11, 20, 15, 30).getTime();
    assert.equal(nextRotationAt({ expiresAt: now + 1000 }, now), now + 1000);
    const midnight = nextRotationAt({ expiresAt: now - 1 }, now);
    assert.equal(midnight, new Date(2026, 11, 21, 0, 0).getTime());
    assert.equal(nextRotationAt(null, now), midnight);
});

test('hero is the rarest unowned deal, ties broken by discount, else the rarest new arrival', () => {
    const deal = (id, rarity, discount) => ({ offer: { id, discount }, item: { id, rarity }, kind: 'cosmetic' });
    const offers = [deal('a', 'rare', 30), deal('b', 'epic', 10), deal('c', 'epic', 25)];
    assert.equal(pickStorefrontHero(offers).item.id, 'c');
    assert.equal(pickStorefrontHero(offers).source, 'deal');
    assert.equal(pickStorefrontHero(offers, [], entry => entry.item.rarity === 'epic').item.id, 'a');
    const arrivals = [{ id: 'x', rarity: 'rare', price: 400 }, { id: 'y', rarity: 'legendary', price: 100 }];
    const hero = pickStorefrontHero(offers, arrivals, () => false);
    assert.equal(hero.source, 'deal');
    const fallback = pickStorefrontHero([], arrivals, entry => entry.item.id === 'y');
    assert.deepEqual([fallback.source, fallback.item.id], ['arrival', 'x']);
    assert.equal(pickStorefrontHero([], [], () => false), null);
    assert.ok(rarityRank('legendary') > rarityRank('epic') && rarityRank('nope') === 0);
});

test('hero carousel: deals first, then arrivals, no duplicates, capped', () => {
    const deal = (id, rarity, discount) => ({ offer: { id, discount }, item: { id, rarity }, kind: 'cosmetic' });
    const offers = [deal('a', 'rare', 30), deal('b', 'epic', 10)];
    const arrivals = [{ id: 'b', rarity: 'legendary' }, { id: 'x', rarity: 'legendary' }, { id: 'y', rarity: 'rare' }];
    const slots = pickStorefrontHeroes(offers, arrivals, () => false, 3);
    assert.deepEqual(slots.map(slot => [slot.source, slot.item.id]), [['deal', 'b'], ['deal', 'a'], ['arrival', 'x']]);
    assert.equal(pickStorefrontHeroes(offers, arrivals, () => false, 10).length, 4);
    assert.deepEqual(pickStorefrontHeroes([], [], () => false), []);
});

test('shop opens on Featured, and the 3D stage only runs on tabs that show it', () => {
    const html = read('index.html');
    const main = read('js/main.js');
    assert.match(html, /id="shop-tab-featured" class="shop-tab selected"[^>]*data-tab="featured"/);
    assert.match(main, /bind\('btn-shop', \(\) => \{\s*this\.ui\.renderShop\(this\.store, 'featured'\);/);
    assert.match(main, /\['featured', 'cases', 'gems'\]\.includes\(tab\)\) this\.shopShowcase\?\.stop\(\)/);
});

test('credit purchases go through one confirm sheet that re-dispatches the original click', () => {
    const ui = read('js/ui.js');
    const main = read('js/main.js');
    const bind = ui.slice(ui.indexOf('    _bindShopPurchaseConfirm() {'), ui.indexOf('    _showShopConfirm('));
    assert.match(bind, /#shop-screen \.shop-buy, #shop-screen \.live-offer-buy/);
    assert.match(bind, /is-guest/, 'guests keep the account prompt from the guest gate');
    assert.match(bind, /capture: true/);
    assert.match(ui, /button\.dataset\.shopConfirmed = '1';\s*button\.click\(\);/);
    assert.equal((main.match(/this\.ui\.celebrateShopUnlock\?\.\(\);/g) || []).length, 2, 'both purchase paths play the unlock moment');
});

test('every storefront string exists in EN and TR', async () => {
    const { LOCALES } = await import('../js/i18n.js');
    assert.deepEqual(Object.keys(LOCALES.tr.store).sort(), Object.keys(LOCALES.en.store).sort());
});
