// Match HUD copy and minimap: everything a player reads mid-match follows the
// selected language, and the minimap shows every living player with your side down.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { compileGameMethod } from './game-source.mjs';
import { setLanguage } from '../js/i18n.js';
import { getDeflectPresentation } from '../js/deflect-presentation.js';

const turkish = run => {
    setLanguage('tr', { persist: false, root: null, storage: null });
    try { run(); } finally { setLanguage('en', { persist: false, root: null, storage: null }); }
};

test('final score line: every winner shape in both languages', () => {
    const winnerText = compileGameMethod('_winnerText');
    const team = { _ffa: false };
    const ffa = { _ffa: true };
    assert.equal(winnerText.call(team, 'RED', 5, 3), 'RED TEAM WINS: Red 5 - 3 Blue');
    assert.equal(winnerText.call(team, 'blue', 0, 5), 'BLUE TEAM WINS: Red 0 - 5 Blue');
    assert.equal(winnerText.call(team, 'DRAW', 2, 2), 'DRAW: Red 2 - 2 Blue');
    assert.equal(winnerText.call(ffa, 'Ada', 0, 0), 'Ada WINS FFA');
    assert.equal(winnerText.call(ffa, 'DRAW', 0, 0), 'DRAW: FFA tie');
    turkish(() => assert.equal(winnerText.call(team, 'BLUE', 0, 5), 'MAVİ TAKIM KAZANDI: Kırmızı 0 - 5 Mavi'));
});

test('deflect grade is Turkish for Turkish players', () => {
    turkish(() => {
        assert.equal(getDeflectPresentation({ leadMs: 0, chain: 2 }).message, 'KUSURSUZ SEKTİRME! x2');
    });
});

test('minimap: your half is at the bottom, humans are drawn, the dead are not, the target is ringed', () => {
    const update = compileGameMethod('updateMinimap');
    const draw = team => {
        const calls = [];
        const ctx = new Proxy({}, {
            get: (_, name) => (...args) => calls.push([name, ...args]),
            set: () => true
        });
        const player = { team, position: { x: 0, z: 0 } };
        const ally = { team, position: { x: 8, z: 0 }, alive: true };
        const dead = { team, position: { x: -8, z: 0 }, alive: false };
        update.call({
            minimapCtx: ctx, player,
            arena: { courtWidth: 80, courtLength: 120 },
            ball: { active: true, targetPlayer: ally, position: { x: 0, z: 30 } },
            getAllTargets: () => [player, ally, dead]
        });
        return calls;
    };
    const red = draw('red');
    assert.ok(red.some(call => call[0] === 'rotate'), 'red spawns at -Z: the map turns');
    assert.ok(!draw('blue').some(call => call[0] === 'rotate'));
    const arcs = red.filter(call => call[0] === 'arc').map(call => call.slice(1, 4));
    assert.deepEqual(arcs, [[80, 60, 6], [96, 60, 4.5], [96, 60, 10], [80, 90, 3.5]]);
    assert.equal(red.filter(call => call[0] === 'save').length, red.filter(call => call[0] === 'restore').length);
});

test('chat names are escaped like chat text', () => {
    const ui = readFileSync(new URL('../js/ui.js', import.meta.url), 'utf8');
    assert.doesNotMatch(ui, /chat-name">\$\{name\}/);
});

test('client: the round-end packet updates the score at once and a malformed one does not', () => {
    const applyRoundEnd = compileGameMethod('applyRoundEnd', { STATES: { ROUND_END: 'ROUND_END' } });
    const _applyHostScores = compileGameMethod('_applyHostScores');
    const client = () => ({
        _applyHostScores,
        network: { isHost: false }, scoreboard: { redScore: 1, blueScore: 0 },
        ball: { deactivate() {} }, ui: { updateIncoming() {} }, setState() {}, clearSplitBalls() {},
        _clearPlayerThreat() {}, _clearLocalDeflectAttempt() {}, _showMatchMessage() {}
    });
    const game = client();
    applyRoundEnd.call(game, { winner: 'blue', red: 1, blue: 1 });
    assert.deepEqual(game.scoreboard, { redScore: 1, blueScore: 1 });
    const bad = client();
    applyRoundEnd.call(bad, { winner: 'blue', red: '9', blue: NaN });
    assert.deepEqual(bad.scoreboard, { redScore: 1, blueScore: 0 });
});

test('incoming glow follows the threat level: no fixed red pulse overrides --threat-color', () => {
    const css = readFileSync(new URL('../css/style.css', import.meta.url), 'utf8');
    const active = css.match(/#incoming-indicator\.active \{([^}]*)\}/)[1];
    assert.match(active, /var\(--threat-color\)/);
    assert.doesNotMatch(active, /animation|box-shadow/);
});
