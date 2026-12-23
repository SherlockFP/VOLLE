import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

test('shop preview updates the reusable renderer; only the explicit CTA enters cosmetic practice', () => {
    const source = read('js/main.js');
    assert.match(source, /new ShopShowcaseRenderer\(canvas/);
    assert.match(source, /warrball:shop-preview/);
    assert.match(source, /detail\?\.type === 'avatar' && AVATAR_SKINS\[detail\.id\]/);
    assert.doesNotMatch(source, /queueMicrotask\(\(\) => this\._startCosmeticPractice\(detail\.id\)\)/);
    assert.match(source, /bind\('btn-shop-practice'/);
    assert.match(source, /createShowcaseAvatar\(/);
    assert.match(source, /cosmeticStudio\?\.previewAnchor\?\.add/);
});

test('cosmetic studio commerce and exit controls are wired', () => {
    const source = read('js/main.js');
    const html = read('index.html');
    for (const id of ['cosmetic-practice-prev', 'cosmetic-practice-next', 'cosmetic-practice-buy', 'cosmetic-practice-equip', 'cosmetic-practice-exit']) {
        assert.match(html, new RegExp(`id="${id}"`));
        assert.match(source, new RegExp(`bind\\('${id}'`));
    }
    assert.match(source, /this\.store\.purchase\('avatar', snapshot\.selectedSkinId\)/);
    assert.match(source, /this\.store\.equipAvatarSkin\(snapshot\.selectedSkinId\)/);
    assert.match(source, /this\._exitPracticeSession\(\)/);
});

test('cosmetic studio uses a walk-only state outside combat simulation', () => {
    const main = read('js/main.js');
    const game = read('js/game.js');
    assert.match(game, /COSMETIC_PRACTICE:\s*'COSMETIC_PRACTICE'/);
    assert.match(main, /setState\(STATES\.COSMETIC_PRACTICE\)/);
    assert.match(main, /state === STATES\.COSMETIC_PRACTICE[\s\S]*?player\.update\(dt\)[\s\S]*?ball\.deactivate\(\)/);
    assert.doesNotMatch(main, /state === STATES\.COSMETIC_PRACTICE[\s\S]{0,240}game\.update\(dt\)/);
    assert.match(main, /_exitPracticeSession\(\);\s*this\.game\.setState\(STATES\.MENU\)/);
});

test('practice-only maps stay out of competitive rotation', () => {
    const game = read('js/game.js');
    const consoleSource = read('js/console.js');
    assert.ok((game.match(/hiddenFromRotation/g) || []).length >= 3);
    assert.match(consoleSource, /MAPS\[mapId\]\?\.hiddenFromRotation/);
});

test('social runtimes use local allowlisted maps and obsolete assets stay removed', () => {
    const paths = ['js/main.js', 'js/social-lobby.js', 'server.js', 'index.html', 'css/polish.css'];
    const runtime = paths.map(read).join('\n');
    assert.doesNotMatch(runtime, /\bisland\b/i);
    assert.match(read('server.js'), /mapId: 'plaza', mapName: 'VOLLE City'/);
    for (const retired of ['estate', 'skyline', 'harbor']) {
        assert.doesNotMatch(read('server.js'), new RegExp(`\\b${retired}\\b`), `retired hub map "${retired}" still allowlisted`);
    }
    assert.doesNotMatch(read('js/main.js'), /queueMicrotask\(\(\) => this\._enterSocialLobby\(/);
    assert.equal(existsSync(new URL('../assets/user-content/olann-island/olann-island.glb', import.meta.url)), false);
});

test('all non-gameplay avatar surfaces share the saved-atlas resolver, including cosmetic practice', () => {
    const source = read('js/main.js');
    assert.match(source, /_resolveAvatarPreview\(skinId, characterId = this\.store\.get\('selectedChar'\), atlasOverride = null\)/);
    assert.match(source, /resolveAvatarAtlas\(resolvedSkinId, this\.store\.get\('customAvatar'\)\)/);
    assert.match(source, /_syncAvatarPreview\(this\.shopShowcase, selected, characterId \|\| this\.store\.get\('selectedChar'\)\)/);
    // The menu hero doubles as the Locker stage, so it passes the previewed hero too.
    assert.match(source, /_syncAvatarPreview\(this\.menuHero, skinId, characterId\)/);
    assert.match(source, /_syncAvatarPreview\(this\.avatarStage3D, this\.avatarPainter\.skinId, this\.store\.get\('selectedChar'\), \{/);
    const practice = source.slice(source.indexOf('    _renderCosmeticPractice('), source.indexOf('    _selectCosmeticPracticeSkin('));
    assert.match(practice, /_syncAvatarPreview\(this\._cosmeticPracticeAvatar, snapshot\.selectedSkinId\)/);
    assert.doesNotMatch(practice, /this\.store\.(set|update|save)/, 'previewing must not mutate saved avatar state');
});

test('leaving the social hub restores its renderer overrides before clearing hub state', () => {
    const source = read('js/main.js');
    const leave = source.slice(source.indexOf('    _leaveSocialLobby() {'), source.indexOf('    _exitSocialLobby() {'));
    assert.match(leave, /this\.renderer\.sun\.intensity = this\._hubVisualState\.sunIntensity/);
    assert.match(leave, /this\.renderer\.renderer\.toneMappingExposure = this\._hubVisualState\.exposure/);
    assert.ok(
        leave.indexOf('toneMappingExposure = this._hubVisualState.exposure') < leave.indexOf('this._hubVisualState = null'),
        'hub renderer overrides must restore before the saved visual state is cleared'
    );
    const sidebar = source.slice(source.indexOf('    initFriendsSidebar() {'), source.indexOf('    refreshFriendsSidebar() {'));
    assert.doesNotMatch(sidebar, /_hubVisualState\.sunIntensity|_hubVisualState\.exposure/);
});

test('a guest token opens the city room over WebSocket and the population is public', async t => {
    const port = 24000 + (process.pid % 10000);
    const dataDir = mkdtempSync(path.join(tmpdir(), 'warrball-showcase-hub-'));
    const child = spawn(process.execPath, ['server.js'], {
        cwd: fileURLToPath(new URL('..', import.meta.url)),
        env: { ...process.env, PORT: String(port), DATA_DIR: dataDir },
        stdio: 'ignore'
    });
    t.after(async () => {
        if (child.exitCode === null) {
            child.kill();
            await once(child, 'exit');
        }
        rmSync(dataDir, { recursive: true, force: true });
    });
    const base = `http://127.0.0.1:${port}`;
    const population = async () => (await fetch(`${base}/api/social-hubs`)).json();
    let ready = false;
    for (let attempt = 0; attempt < 200 && !ready; attempt++) {
        ready = await population().then(() => true, () => false);
        if (!ready) await delay(25);
    }
    assert.equal(ready, true, 'social hub server did not become ready');
    assert.deepEqual(await population(), [{ mapId: 'plaza', mapName: 'VOLLE City', players: 0 }]);

    const { guestToken, name } = await (await fetch(`${base}/api/lobbies/guest-session`, { method: 'POST', body: '{}' })).json();
    const open = token => new Promise((resolve, reject) => {
        const ws = new WebSocket(`ws://127.0.0.1:${port}/api/hub`);
        ws.onopen = () => ws.send(JSON.stringify({ t: 'hello', token }));
        ws.onmessage = event => resolve({ ws, message: JSON.parse(event.data) });
        ws.onclose = event => reject(new Error(event.reason));
    });
    const { ws, message } = await open(guestToken);
    assert.deepEqual([message.t, message.name, message.players], ['welcome', name, []]);
    assert.equal((await population())[0].players, 1);
    await assert.rejects(open('forged'), /unauthorized/);
    ws.close();
    for (const method of ['POST', 'DELETE']) {
        assert.equal((await fetch(`${base}/api/social-hubs`, { method, body: '{}' })).status, 404, 'players no longer register rooms');
    }
});
