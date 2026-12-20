// progress-panel.js — the "what am I working toward" surfaces:
//   * menu chip next to the level (next Level Road unlock / weekly chest ready),
//   * Progress overlay (Level Road with equip, Weekly Missions + chest, Map Mastery),
//   * post-match Progress block (level-road unlocks, weekly ticks, map mastery).
// Pure DOM over Store getters; all text through t() and textContent.
import { t } from './i18n.js';
import { levelProgress } from './prestige.js';
import { LEVEL_ROAD, isRoadUnlocked, nextRoadReward, roadUnlocksBetween } from './level-road.js';
import { WEEKLY_CHEST, weeklyComplete, weeklyDaysLeft, weeklyRows } from './weekly-missions.js';
import { MASTERY_TIERS, masteryStatus } from './map-mastery.js';
import { CASES } from './cosmetics.js';

function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
}

function bar(ratio, extra = '') {
    const track = el('span', `prog-bar ${extra}`.trim());
    const fill = el('i');
    fill.style.width = `${Math.round(Math.max(0, Math.min(1, ratio)) * 100)}%`;
    track.appendChild(fill);
    return track;
}

const rewardKind = reward => t(reward.kind === 'frame' ? 'progress.kindFrame' : 'progress.kindTitle');
const missionText = row => t(`progress.mission.${row.type}`, { target: row.target });
const tierName = tier => t(`progress.tier.${tier.id}`);
const chestCaseName = () => CASES[WEEKLY_CHEST.caseId]?.name || WEEKLY_CHEST.caseId;

export function weeklyChestReady(store) {
    const state = store.getWeeklyMissions();
    return !state.chestClaimed && weeklyComplete(state);
}

// ===== Menu chip =====
export function renderMenuProgressChip(store, onOpen) {
    const host = document.querySelector('.ow-level');
    if (!host || typeof store?.getAccount !== 'function') return;
    let chip = document.getElementById('meta-next-unlock');
    if (!chip) {
        chip = el('button', 'ow-next-unlock');
        chip.id = 'meta-next-unlock';
        chip.type = 'button';
        chip.addEventListener('click', () => onOpen?.());
        host.appendChild(chip);
    }
    const account = store.getAccount();
    const next = nextRoadReward(account);
    const ready = weeklyChestReady(store);
    chip.classList.toggle('ready', ready);
    chip.setAttribute('aria-label', t('progress.open'));
    chip.replaceChildren();
    const label = el('span', 'ow-next-label', ready
        ? t('progress.chestReadyChip')
        : next ? t('progress.nextUnlock', { name: next.name, level: next.level }) : t('progress.allUnlocked'));
    chip.append(label, bar(levelProgress(account).ratio));
}

// Equipped Level Road flair on the menu: frame ring on the avatar, title chip.
export function paintMenuFlair(store) {
    const flair = store.getFlair?.() || {};
    const avatar = document.getElementById('ow-avatar');
    if (avatar) {
        avatar.classList.toggle('has-flair-frame', !!flair.frame);
        if (flair.frame) avatar.style.setProperty('--flair-frame', flair.frame.color);
        else avatar.style.removeProperty('--flair-frame');
    }
    const host = document.querySelector('.ow-level');
    if (!host) return;
    let title = document.getElementById('meta-title');
    if (!title) {
        title = el('span', 'ow-flair-title');
        title.id = 'meta-title';
        document.getElementById('meta-level')?.after(title);
    }
    title.hidden = !flair.title;
    title.textContent = flair.title?.name || '';
}

// ===== Overlay =====
export function openProgressPanel(store, { mapName = id => id, onChange } = {}) {
    let overlay = document.getElementById('progress-overlay');
    if (!overlay) {
        overlay = el('div', 'prog-overlay');
        overlay.id = 'progress-overlay';
        overlay.setAttribute('role', 'dialog');
        overlay.setAttribute('aria-modal', 'true');
        overlay.addEventListener('click', event => { if (event.target === overlay) closeProgressPanel(); });
        overlay.addEventListener('keydown', event => { if (event.key === 'Escape') { event.stopPropagation(); closeProgressPanel(); } });
        document.body.appendChild(overlay);
    }
    const render = () => {
        overlay.replaceChildren();
        const panel = el('div', 'prog-panel');
        const head = el('header', 'prog-head');
        const title = el('h2', '', t('progress.title'));
        title.id = 'prog-title';
        overlay.setAttribute('aria-labelledby', 'prog-title');
        const close = el('button', 'prog-close', '×');
        close.type = 'button';
        close.setAttribute('aria-label', t('common.close'));
        close.addEventListener('click', closeProgressPanel);
        head.append(title, close);
        panel.append(head, levelRoadSection(store, render, onChange), weeklySection(store, render, onChange), masterySection(store, mapName));
        overlay.appendChild(panel);
    };
    render();
    overlay.hidden = false;
    overlay.querySelector('.prog-close')?.focus({ preventScroll: true });
    // Scroll the road so the current level sits in view.
    overlay.querySelector('.prog-road .current')?.scrollIntoView?.({ block: 'nearest', inline: 'center' });
}

export function closeProgressPanel() {
    const overlay = document.getElementById('progress-overlay');
    if (overlay) overlay.hidden = true;
}

function levelRoadSection(store, rerender, onChange) {
    const account = store.getAccount();
    const flair = store.getFlair();
    const progress = levelProgress(account);
    const section = el('section', 'prog-section');
    const head = el('div', 'prog-section-head');
    head.append(el('h3', '', t('progress.levelRoad')), el('span', 'prog-sub', progress.need
        ? `Lv ${progress.level} · ${progress.xp}/${progress.need} XP`
        : 'MAX'));
    section.append(head, bar(progress.ratio, 'prog-bar-lg'));
    const road = el('div', 'prog-road');
    const next = nextRoadReward(account);
    for (const reward of LEVEL_ROAD) {
        const unlocked = isRoadUnlocked(account, reward);
        const equipped = flair[reward.kind]?.id === reward.id;
        const card = el('button', `prog-node ${reward.kind}${unlocked ? ' unlocked' : ''}${equipped ? ' equipped' : ''}${next?.id === reward.id ? ' current' : ''}`);
        card.type = 'button';
        card.disabled = !unlocked;
        if (reward.color) card.style.setProperty('--frame', reward.color);
        card.append(el('small', '', `Lv ${reward.level}`), el('b', '', reward.name), el('span', '', unlocked
            ? (equipped ? t('progress.equipped') : rewardKind(reward))
            : rewardKind(reward)));
        card.setAttribute('aria-label', `${rewardKind(reward)} ${reward.name}, Lv ${reward.level}${unlocked ? '' : ` (${t('progress.lockedShort')})`}`);
        card.addEventListener('click', () => {
            store.setFlair(reward.kind, equipped ? '' : reward.id);
            onChange?.();
            rerender();
        });
        road.appendChild(card);
    }
    section.appendChild(road);
    return section;
}

function weeklySection(store, rerender, onChange) {
    const state = store.getWeeklyMissions();
    const section = el('section', 'prog-section');
    const head = el('div', 'prog-section-head');
    head.append(el('h3', '', t('progress.weekly')), el('span', 'prog-sub', t('progress.weeklyResets', { days: weeklyDaysLeft() })));
    section.appendChild(head);
    for (const row of weeklyRows(state)) {
        const line = el('div', `prog-mission${row.done ? ' done' : ''}`);
        line.append(el('span', '', `${row.done ? '✓ ' : ''}${missionText(row)}`), el('b', '', `${row.progress}/${row.target}`), bar(row.progress / row.target));
        section.appendChild(line);
    }
    const chest = el('div', `prog-chest${weeklyComplete(state) && !state.chestClaimed ? ' ready' : ''}`);
    chest.append(el('span', 'prog-chest-icon', '🎁'), el('span', 'prog-chest-copy', `${t('progress.chest')} · ${t('progress.chestReward', { coins: WEEKLY_CHEST.coins, case: chestCaseName() })}`));
    const claim = el('button', 'btn btn-primary btn-small prog-chest-claim', state.chestClaimed
        ? t('progress.chestClaimed')
        : weeklyComplete(state) ? t('progress.chestClaim') : t('progress.chestLocked'));
    claim.type = 'button';
    claim.disabled = state.chestClaimed || !weeklyComplete(state);
    claim.addEventListener('click', async () => {
        claim.disabled = true;
        const result = await store.claimWeeklyChest();
        onChange?.(result);
        rerender();
    });
    chest.appendChild(claim);
    section.appendChild(chest);
    return section;
}

function masterySection(store, mapName) {
    const section = el('section', 'prog-section');
    const head = el('div', 'prog-section-head');
    head.append(el('h3', '', t('progress.mastery')), el('span', 'prog-sub', MASTERY_TIERS.map(tier => `${tierName(tier)} ${tier.games}`).join(' · ')));
    section.appendChild(head);
    const entries = Object.entries(store.getMapMastery()).sort((a, b) => b[1].games - a[1].games);
    if (!entries.length) section.appendChild(el('p', 'prog-empty', t('progress.masteryNone')));
    const grid = el('div', 'prog-mastery');
    for (const [id, entry] of entries) grid.appendChild(masteryRow(mapName(id), masteryStatus(entry)));
    section.appendChild(grid);
    return section;
}

function masteryRow(name, status) {
    const row = el('div', `prog-mastery-row ${status.tier ? `tier-${status.tier.id}` : ''}`);
    const badge = el('span', 'prog-badge', status.tier ? tierName(status.tier) : '—');
    const detail = status.next
        ? t('progress.masteryNext', { games: status.games, target: status.next.games, tier: tierName(status.next) })
        : t('progress.masteryMax');
    row.append(badge, el('b', '', name), el('small', '', detail));
    if (status.next) row.appendChild(bar(status.games / status.next.games));
    return row;
}

// ===== Post-match =====
// before/after: accounts {level,xp,prestige}; weeklyBefore/After: weekly states;
// mastery: { before, after } from Store#recordMapMastery; soloCapped: solo rewards used up.
export function renderPostGameProgress({ before, after, weeklyBefore, weeklyAfter, mastery, mapLabel, soloCapped = false, limit = 6 } = {}) {
    const anchor = document.querySelector('#post-game-screen .pg-level');
    if (!anchor) return;
    let host = document.getElementById('pg-progress');
    if (!host) {
        host = el('section', 'pg-progress');
        host.id = 'pg-progress';
        host.setAttribute('aria-label', t('progress.title'));
    }
    if (host.previousSibling !== anchor) anchor.after(host);
    host.replaceChildren();
    const rows = [];
    if (soloCapped) rows.push(el('div', 'pg-prog-row warn', t('progress.soloCapReached', { limit })));
    for (const reward of roadUnlocksBetween(before, after)) {
        const row = el('div', 'pg-prog-row unlock');
        row.append(el('span', '', t('progress.unlocked', { name: reward.name })), el('b', '', rewardKind(reward)));
        rows.push(row);
    }
    const next = after ? nextRoadReward(after) : null;
    if (next) {
        const row = el('div', 'pg-prog-row next');
        row.append(el('span', '', t('progress.nextUnlock', { name: next.name, level: next.level })), bar(levelProgress(after).ratio));
        rows.push(row);
    }
    if (weeklyAfter) {
        const prior = new Map(weeklyRows(weeklyBefore).map(row => [row.type, row.progress]));
        for (const row of weeklyRows(weeklyAfter)) {
            const from = prior.get(row.type) || 0;
            if (row.progress <= from) continue;
            const line = el('div', `pg-prog-row weekly${row.done ? ' done' : ''}`);
            line.append(el('span', '', `${row.done ? '✓ ' : ''}${missionText(row)}`), el('b', '', `${row.progress}/${row.target}`));
            rows.push(line);
        }
        if (weeklyComplete(weeklyAfter) && !weeklyAfter.chestClaimed) rows.push(el('div', 'pg-prog-row chest', `🎁 ${t('progress.chestReadyChip')}`));
    }
    if (mastery?.after) {
        const { before: was, after: now } = mastery;
        const promoted = now.tier && now.tier.id !== was?.tier?.id;
        const line = el('div', `pg-prog-row mastery${promoted ? ' unlock' : ''}`);
        line.append(
            el('span', '', `${mapLabel} · ${promoted ? t('progress.masteryUp', { tier: tierName(now.tier) }) : now.tier ? tierName(now.tier) : t('progress.mastery')}`),
            el('b', '', now.next ? `${now.games}/${now.next.games}` : '★')
        );
        rows.push(line);
    }
    host.hidden = rows.length === 0;
    host.append(...rows);
}
