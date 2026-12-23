import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('lobby browser labels mode and hosts refresh it on selection', async () => {
    const [main, css] = await Promise.all([
        readFile(new URL('../js/main.js', import.meta.url), 'utf8'),
        readFile(new URL('../css/mobile.css', import.meta.url), 'utf8')
    ]);

    // The localized mode sits in the details line; a separate badge pushed Join off a phone screen.
    assert.match(main, /class="lobby-meta">[^\n]*localizedName\('modeNames', l\.rulesetId, l\.mode \|\| 'Classic'\)/);
    assert.match(main, /if \(host && this\._lobbyCode\) \{\s*this\._registerLobby\(/);
    assert.match(css, /#multiplayer-menu \.mp-lobby-card \.btn-join \{ min-width: 84px;/);
});
