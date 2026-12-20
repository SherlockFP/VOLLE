// characters.js — Character roster with stats + passives. LoL-style.
// ponytail: tek dosya, basit objeler, bot/player ortak kullanım.
// desc = English fallback; shown text comes from js/locales/*.js characters.<id>.

const ROSTER = {
    rally: {
        id: 'rally', name: 'Rally', emoji: '🏐',
        maxHp: 100, speed: 10, deflectPower: 1.0, staminaMax: 100,
        passive: 'none',
        desc: 'Balanced all-rounder. Starter character.',
        color: 0xff8844, price: 0
    },
    tank: {
        id: 'tank', name: 'Bulwark', emoji: '🛡️',
        maxHp: 150, speed: 8, deflectPower: 0.9, staminaMax: 120,
        passive: 'damage_reduc',
        desc: 'High HP, slow. Takes 20% less damage.',
        color: 0x4488ff, price: 300
    },
    scout: {
        id: 'scout', name: 'Scout', emoji: '💨',
        maxHp: 80, speed: 13, deflectPower: 1.1, staminaMax: 90,
        passive: 'fast_stam',
        desc: 'Fast and agile. +50% stamina regen.',
        color: 0x44dd44, price: 300
    },
    sniper: {
        id: 'sniper', name: 'Sniper', emoji: '🎯',
        maxHp: 90, speed: 9, deflectPower: 1.3, staminaMax: 100,
        passive: 'spike_bonus',
        desc: 'Spike shots deal +30% bonus damage.',
        color: 0xaa44ff, price: 400
    },
    guardian: {
        id: 'guardian', name: 'Guardian', emoji: '✨',
        maxHp: 120, speed: 9, deflectPower: 1.0, staminaMax: 110,
        passive: 'shield_regen',
        desc: 'Regenerates +5 shield every 3 seconds.',
        color: 0xffdd44, price: 400
    },
    blazer: {
        id: 'blazer', name: 'Blazer', emoji: '🔥',
        maxHp: 95, speed: 11, deflectPower: 1.15, staminaMax: 95,
        passive: 'burn_touch',
        desc: 'Deflected balls burn the target (3 dmg/s, 2s).',
        color: 0xff3322, price: 500
    },
    frost: {
        id: 'frost', name: 'Frost', emoji: '❄️',
        maxHp: 95, speed: 10, deflectPower: 1.05, staminaMax: 100,
        passive: 'chill_touch',
        desc: 'Deflected balls slow the target (-20%, 2s).',
        color: 0x66ccff, price: 500
    },
    volt: {
        id: 'volt', name: 'Volt', emoji: 'V',
        maxHp: 85, speed: 12, deflectPower: 1.12, staminaMax: 105,
        passive: 'fast_stam',
        desc: 'Fast arcade duelist with strong air control.',
        color: 0x62d8ff, price: 550
    },
    nova: {
        id: 'nova', name: 'Nova', emoji: 'N',
        maxHp: 110, speed: 9.5, deflectPower: 1.18, staminaMax: 95,
        passive: 'shield_regen',
        desc: 'Defensive star striker built for long rallies.',
        color: 0xb388ff, price: 600
    },
    ripple: {
        id: 'ripple', name: 'Ripple', emoji: 'R',
        maxHp: 90, speed: 11.5, deflectPower: 1.08, staminaMax: 115,
        passive: 'chill_touch',
        desc: 'Mobile trick-shot specialist with tempo control.',
        color: 0x29e0c1, price: 550
    },
    soldier: {
        id: 'soldier', name: 'Soldier', emoji: 'S',
        maxHp: 110, speed: 9.5, deflectPower: 1.0, staminaMax: 105,
        passive: 'rocket_jump',
        desc: 'Right-click fires a rocket. Ride the blast to rocket jump.',
        color: 0xd94c48, price: 650
    },
    anchor: {
        id: 'anchor', name: 'Anchor', emoji: '🔗',
        maxHp: 135, speed: 8.5, deflectPower: 1.0, staminaMax: 120,
        passive: 'damage_reduc',
        desc: 'Heavier, broad-shouldered defensive anchor. High HP, low speed, defensive passive.',
        color: 0x7766cc, price: 500
    },
    phantom: {
        id: 'phantom', name: 'Phantom', emoji: '👻',
        maxHp: 70, speed: 12.5, deflectPower: 1.25, staminaMax: 95,
        passive: 'spike_bonus',
        desc: 'Sleek, narrow, lightweight glass cannon. Devastating spike damage, fragile.',
        color: 0x9966ff, price: 550
    },
    hardy: {
        id: 'hardy', name: 'Hardy', emoji: '🏔️',
        maxHp: 125, speed: 9, deflectPower: 1.05, staminaMax: 130,
        passive: 'shield_regen',
        desc: 'Robust, balanced defensive specialist. Shield regen for sustained play.',
        color: 0x6699aa, price: 550
    },
    swift: {
        id: 'swift', name: 'Swift', emoji: '⚡',
        maxHp: 85, speed: 12, deflectPower: 1.05, staminaMax: 130,
        passive: 'fast_stam',
        desc: 'Lithe, agile, mobile support character. High stamina regen for extended play.',
        color: 0x55ffcc, price: 450
    },
};

// Keep the competitive roster compact. Legacy entries remain in source for save
// compatibility, but are not selectable or assigned to new players.
export const CHARACTERS = Object.freeze(Object.fromEntries(
    ['rally', 'tank', 'scout', 'sniper', 'guardian', 'soldier', 'anchor', 'phantom', 'hardy', 'swift'].map(id => [id, ROSTER[id]])
));

// Pasif yetenek uygulama — player/bot objesine stat bonusları ekle.
export function applyCharacter(entity, charId) {
    const c = CHARACTERS[charId] || CHARACTERS.rally;
    entity.charId = c.id;
    entity.maxHp = c.maxHp;
    entity.hp = c.maxHp;
    entity.speed = c.speed;
    entity.deflectPower = c.deflectPower || 1.0;
    entity.staminaMax = c.staminaMax || 100;
    entity.stamina = c.staminaMax || 100;
    entity.passive = c.passive;
    entity.charColor = c.color;
    return c;
}

// Hasar hesaplama — deflectPower, pasifler, shot tipi, miss ramp'i birleştir.
export function calcDamage(base, attacker, target, shot = 'flat') {
    let dmg = base;
    if (attacker?.deflectPower) dmg *= attacker.deflectPower;
    // Sniper spike bonus
    if (shot === 'spike' && attacker?.passive === 'spike_bonus') dmg *= 1.3;
    // Tank resistance (damage_reduc) lives in takeDamage, the one defensive step every
    // damage source shares; applying it here too made Tanks take 64% instead of 80%.
    return Math.round(dmg);
}

// Miss ramp — tutamama sayısına göre ekstra hasar.
// 0 miss → base, 1 → +5, 2 → +10, 3+ → +20 (critical)
export function missRampDamage(base, consecutiveMisses) {
    const bonus = consecutiveMisses >= 3 ? 20
                : consecutiveMisses === 2 ? 10
                : consecutiveMisses === 1 ? 5 : 0;
    return base + bonus;
}

// ponytail: self-check — statlar makul aralıkta mı?
if (typeof window !== 'undefined' && window.location?.search?.includes('debug')) {
    console.assert(CHARACTERS.rally.maxHp === 100, 'rally default hp');
    console.assert(missRampDamage(25, 0) === 25, 'no miss = base');
    console.assert(missRampDamage(25, 3) === 45, '3 miss = critical');
    console.assert(calcDamage(25, {deflectPower:1.3, passive:'spike_bonus'}, {}, 'spike') === Math.round(25*1.3*1.3), 'sniper spike combo');
}
