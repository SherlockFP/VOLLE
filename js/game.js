// game.js — Full game: chat, team switch, death fx, minimap, aim deflection,
// damage ramp, skill system, map ban, damage meter, portal handling.
import * as THREE from 'three';
import { localizedName, t } from './i18n.js';
import { Ball, chargeProfile, CHARGE_OVERCHARGE_SECONDS, ballHeatLevel, BALL_HEAT_TIERS, proximityAssistRange } from './ball.js';
import { Bot, BOT_FALL_GRAVITY } from './bot.js';
import { Scoreboard } from './scoreboard.js';
import { applyCharacter, calcDamage, missRampDamage } from './characters.js';
import { Arena, isFallDeathPosition, resolveMapId } from './arena.js';
import { nearestCues } from './map-dynamics.js';
import { Juice } from './juice.js';
import { applyMode, GAME_MODES } from './gamemodes.js';
import { ChaosManager, CHAOS_MODES } from './chaos.js';
import { EmoteSystem, getEmote, isEmoteId } from './emotes.js';
import { SpectatorRoster } from './spectator-roster.js';
import { SpectatorCrowd } from './spectator-crowd.js';
import { computeSpectatorSeats, neighborSeat } from './spectator-seats.js';
import { clampToCourtHalf, confinementSideFor, normalizeAllowCrossCourt, DEFAULT_ALLOW_CROSS_COURT } from './court-rules.js';
import { AffixManager } from './affixes.js';
import { SKILLS, useSkill, tickSkillCooldowns, ULTIMATES, perfectDeflectCooldownCut } from './skills.js';
import { isNewerSequence } from './network.js';
import { resolveKillerName, sweptHitStepCount, scaleDedupWindowMs, scaleLethalGraceMs, decayKillConfirmEntries, capsuleContact, targetFeetY, segmentSphereEntry, segmentCapsuleEntry, deflectContactS } from './combat.js';
import { comboTier, comboPitchRate, OVERDRIVE_MAX_RATIO } from './combat-fx.js';
import './hit-feedback.js';
import { goalScoringTeam, checkGoalEntry } from './goal-mode.js';
import {
    applyHotPotatoSnapshot,
    createHotPotatoState,
    resetHotPotatoState,
    snapshotHotPotato,
    tickHotPotato,
    transferHotPotato
} from './hot-potato.js';
import {
    createKnifeModel,
    createRocketLauncherModel,
    createRocketProjectileModel,
    disposeObject3D
} from './weapon-models.js';
import { KNIVES } from './cosmetics.js';
import { normalizeWearableLoadout } from './cosmetic-catalog.js';
import { applyEntityCosmetics, spawnFinisherCosmetic, spawnImpactCosmetic, updateEntityCosmetics } from './cosmetic-models.js';
import { createCharacterRig } from './character-rig.js';
import { createCharacterAnimator } from './character-anim.js';
import { neutralPose, writeDeadPose } from './character-pose.js';
import {
    activateQueuedEntity,
    isLiveJoinState,
    queueForNextRound,
    selectQueuedTeam
} from './late-join.js';
import { teamSwitchMode, botRebalanceMoves, isTeam, joinTeam, otherTeam, teamCounts } from './team-switch.js';
import { shouldEndOvertime, shouldStartOvertime } from './competitive-service.js';
import { ROUND_PRESSURE, PRESSURE_EXCLUDED_MODES, pressurePhase, pressureBallMul, zoneRadius, isOutsideZone, underdogTeam } from './round-pressure.js';
import { normalizeNetcode, rewindSnapshot } from './experimental-netcode.js';
import { RemoteInterp, ballPredictAt, ballErrorDecay, BALL_SMOOTHING } from './net-interp.js';
import { REMOTE_RTT_CAP_MS, acceptRemoteStep, clampAttackOrigin, claimMatchSkill, remoteHitGraceMs } from './net-authority.js';
import { RuntimeLog } from './runtime-safety.js';
import { PracticeLabMetrics, predictContactMs, resolvePerfectDeflect, sanitizeRemoteSwingAgeMs, classifyDeflectLead } from './perfect-deflect.js';
import { getDeflectPresentation } from './deflect-presentation.js';
import { GuidedDeflectDrill } from './guided-deflect-drill.js';
import { MatchAnalytics } from './match-analytics.js';
import { applyCompetitiveRules, normalizeCompetitiveEntity } from './competitive-rules.js';
import {
    RALLY_DUEL_MAPS,
    normalizeRallyDuelMap,
    planRallyDuelRoster
} from './rally-duel.js';
import { shouldSpawnMatchTrophy, resolveTrophySpot, trophyTeardownPlan } from './arena-decor.js';
import {
    SOLO_CELEBRATION_SECONDS,
    celebrationSkipAction,
    roundEndOutcome,
    shouldEndFinalRoundEarly
} from './run-it-back.js';
import { sanitizeName } from './match-analytics.js';

const BASE_HIT_DAMAGE = 25;
// Chance a match opens with its in-court props (parkour + cover). Always on:
// each map's designed layout IS its gameplay (docs/MAP_REVIEW.md). The roll +
// host->client `props` sync stay so a host can still run an open court.
export const MAP_PROPS_CHANCE = 1;

export function rollMapProps(random = Math.random) {
    return random() < MAP_PROPS_CHANCE;
}
// Kill-confirm "hot ball" window (docs/V3_UX_ROADMAP.md 3.2) — shooter's next
// connecting hit gets a small damage bump for a few seconds after a kill.
const KILL_CONFIRM_DURATION = 3.5;           // seconds
const KILL_CONFIRM_DAMAGE_MULTIPLIER = 1.15; // +15% damage, single-shot
// G6 knockout/flinch presentation (seconds / world units). Cosmetic only.
export const KNOCKOUT_SLIDE_DISTANCE = 1.2;
export const KNOCKOUT_SLIDE_SECONDS = 0.35;
export const KNOCKOUT_SHRINK_START = 0.55;
export const KNOCKOUT_HIDE_AT = 0.9;
export const KNOCKOUT_END_SCALE = 0.05;
export const FLINCH_PUSH_DISTANCE = 0.25;
export const FLINCH_SECONDS = 0.2;
const HIT_PRESENTATION_KEYS_MAX = 64;
const HIT_PRESENTATION_WINDOW_MS = 1000;
const KILL_FLASH_MS = 160;
// A deflect is a face-the-threat skill check, not a 360-degree proximity hit.
// 0.15 keeps close side catches available (about 81°) while rejecting anything
// that has already crossed the player's shoulder line.
const DEFLECT_MIN_FACING_DOT = 0.15;
const normalizeAvatarModel = value => value === 'slim' ? 'slim' : 'classic';

// Mutates a caller-owned result so the bounded live-threat sampler can expose
// camera-relative direction without allocating in the gameplay loop.
export function sampleThreatDirection(out, forwardX, forwardZ, offsetX, offsetZ) {
    const forwardLength = Math.hypot(forwardX, forwardZ);
    const offsetLength = Math.hypot(offsetX, offsetZ);
    if (!out || forwardLength < 0.0001 || offsetLength < 0.0001) {
        if (out) {
            out.side = 0;
            out.behind = false;
            out.offscreen = false;
            out.direction = 'front';
        }
        return out;
    }

    const inverseLength = 1 / (forwardLength * offsetLength);
    const facing = (forwardX * offsetX + forwardZ * offsetZ) * inverseLength;
    const side = Math.max(-1, Math.min(1,
        (forwardX * offsetZ - forwardZ * offsetX) * inverseLength
    ));
    const behind = facing < -0.05;
    out.side = side;
    out.behind = behind;
    out.offscreen = behind || facing < 0.35;
    out.direction = behind ? 'rear' : side < -0.38 ? 'left' : side > 0.38 ? 'right' : 'front';
    return out;
}

// Ball uses positive Infinity from getPerfectTimingErrorMs() when its approach
// window is closed; that window now only drives the HUD cue. Deflect tiers are
// graded by click lead (swing age + predicted contact, see _localDeflectLeadMs /
// _remoteDeflectLeadMs and perfect-deflect.js classifyDeflectLead).

const POWERUP_TYPES = [
    { id: 'shield', color: 0x44aaff, label: '+SHIELD', duration: 0, weight: 32 },
    { id: 'recovery', color: 0x63f4e8, label: 'RECOVERY CORE', duration: 0, weight: 8 },
    { id: 'speed', color: 0x44ff88, label: 'HYPER SPEED · 20s', duration: 20, weight: 26 },
    { id: 'damage', color: 0xff4444, label: 'POWER SHOT · 12s', duration: 12, weight: 20 },
    { id: 'megaball', color: 0xffaa00, label: 'MEGA BALL', duration: 5, weight: 12 },
    { id: 'rapid', color: 0xffe45c, label: 'RAPID DEFLECT · 20s', duration: 20, weight: 4 },
    { id: 'giant', color: 0xc05cff, label: 'GIANT MODE · 20s', duration: 20, weight: 3 },
    { id: 'tiny', color: 0x5ce1ff, label: 'TINY MODE · 20s', duration: 20, weight: 3 },
];

const POWERUP_FIRST_SPAWN = 30;
const POWERUP_FIRST_VARIANCE = 20;
const POWERUP_RESPAWN = 45;
const POWERUP_RESPAWN_VARIANCE = 15;
const POWERUP_LIFETIME = 30;
const PLAYER_THREAT_SAMPLE_INTERVAL = 0.05;
// G4 OVERDRIVE telegraph: a live ball back under 2× (a fresh spawn) is a new
// rally even if it never went inactive. OVERDRIVE_MAX_RATIO (MAX style from 8×
// base speed) lives in combat-fx.js — the one definition shared with ui.js.
const OVERDRIVE_RALLY_RESET_RATIO = 2;
const OPENING_WARMUP_VISIBLE_MS = 1500;
const OPENING_LOCAL_MIN_ETA_SECONDS = 1;
const BEGINNER_FIRST_INCOMING_ETA_SECONDS = 2.2;

export function openingServeSpeed(distance, currentSpeed, minimumEtaSeconds = OPENING_LOCAL_MIN_ETA_SECONDS) {
    const safeDistance = Math.max(0, Number(distance) || 0);
    const safeSpeed = Math.max(0, Number(currentSpeed) || 0);
    const safeEta = Math.max(0.01, Number(minimumEtaSeconds) || OPENING_LOCAL_MIN_ETA_SECONDS);
    return Math.min(safeSpeed, safeDistance / safeEta);
}

export const STATES = {
    MENU: 'MENU', LOBBY: 'LOBBY', COUNTDOWN: 'COUNTDOWN',
    PLAYING: 'PLAYING', ROUND_END: 'ROUND_END', GAME_OVER: 'GAME_OVER',
    CELEBRATION: 'CELEBRATION', PAUSED: 'PAUSED', SOCIAL_HUB: 'SOCIAL_HUB',
    COSMETIC_PRACTICE: 'COSMETIC_PRACTICE'
};

export function incomingSettlementSeconds(distance, speed) {
    if (!Number.isFinite(distance) || distance < 0 || !Number.isFinite(speed) || speed <= 0) return 0;
    return Math.min(2, Math.max(0.12, distance / speed + 0.12));
}

export const CELEBRATION_DURATION_SECONDS = 8;
// Emote wheel: minimum gap between two of your own emotes, and the sprite height
// above a player's position (players carry eye height in position.y).
export const LOCAL_EMOTE_COOLDOWN_MS = 1400; // stays under the host's 3 per 4 s relay limit
export const PLAYER_EMOTE_OFFSET_Y = 1.3;

// Combat Feedback: Combo streak display
window.comboStreakDisplay = (() => {
    let streak = 0;
    let timer = null;
    return (onKill) => {
        if (onKill) {
            streak++;
            const counter = document.getElementById('combo-counter');
            if (counter) {
                counter.querySelector('.combo-text').textContent = `${streak}x KILL STREAK`;
                counter.classList.remove('hidden');
                clearTimeout(timer);
                timer = setTimeout(() => { 
                    counter.classList.add('hidden'); 
                    streak = 0; 
                }, 3000);
            }
        }
    };
})();

export class Game {
    constructor(renderer, player, arena, audio, ui, network) {
        this.renderer = renderer;
        this.player = player;
        this.arena = arena;
        this.audio = audio;
        this.ui = ui;
        this.network = network;
        this.arena.onPinballBreak = target => {
            const remaining = this.arena.pinballTargets?.filter(item => !item.broken).length || 0;
            this.broadcastSystemMessage(`PINBALL GLASS ${target.mesh.userData.pinballTarget} BROKEN - ${remaining} LEFT`);
            if (remaining === 0 && this.lastDeflector) {
                const next = this.getEnemyTargets(this.lastDeflector.team, this.lastDeflector)[0];
                if (next) this.ball.setTarget(next);
            }
        };

        this.state = STATES.MENU;
        this.matchId = null;
        this._gameplayEndNotified = false;
        this.experimentalNetcode = normalizeNetcode();
        this.perfectDeflectChain = { count: 0, lastPerfectAt: null };
        this._remotePerfectChains = new Map();
        // V3_UX_ROADMAP.md 3.3: roundKey ('local' | remote playerId) -> total cooldown
        // seconds granted this round via perfectDeflectCooldownCut (cap enforced there).
        this._perfectDeflectCutTotals = new Map();
        this.practiceMetrics = new PracticeLabMetrics();
        this.guidedDrill = new GuidedDeflectDrill();
        this._guidedDrillArmed = false;
        this._guidedDrillTarget = null;
        this._guidedDrillTargetPosition = new THREE.Vector3();
        this._guidedDrillRestore = null;
        this._guidedDrillCompleted = false;
        this.matchAnalytics = new MatchAnalytics();
        this.ball = new Ball(renderer, arena);
        this.scoreboard = new Scoreboard();
        this.bots = [];
        this._firstSoloBotDeflectGuardArmed = false;
        this._firstSoloAimFeedbackArmed = false;
        this._firstSoloAimFeedbackPending = false;
        this.remotePlayers = new Map();
        this.localCosmeticEntity = { group: new THREE.Group() };
        this.localCosmeticEntity.group.name = 'local-cosmetics';
        this.renderer.scene.add(this.localCosmeticEntity.group);
        applyEntityCosmetics(this.localCosmeticEntity, null);
        this._pendingLethalHit = null;
        this._pendingLethalVictim = null;
        this._pendingLethalExpiresAt = 0;
        this._incomingSettlementTimer = 0;
        this._predictedLocalDeath = false;
        this.rockets = [];
        this._remoteRocketCooldowns = new Map();
        // Player name → remote-Avatar Sprite cache, böylece aynı oyuncu için sprite bir kez oluşur.
        this._avatarCache = new Map();

        this.roundRestartDelay = 4.0;
        this.roundRestartTimer = 0;
        this.preGameDuration = 3;        // saniye, host console'dan degistirebilir
        this.preGameTimer = 0;
        this.lastDeflector = null;
        this.lastDeflectorTeam = null;
        this._lastShotOrigin = { x: 0, y: 0, z: 0 };
        this._hasShotOrigin = false;
        this._resetHotPotato();
        this._openingOwner = null;
        this.arena.pinballTargets?.forEach(target => {
            target.broken = false;
            target.mesh.visible = true;
        });
        this.syncTimer = 0;
        this.syncRate = 0.05;
        this._playerThreatSampleTimer = 0;
        this._playerThreatActive = false;
        this._playerThreatForward = new THREE.Vector3(0, 0, -1);
        this._playerThreatDirection = { side: 0, behind: false, offscreen: false, direction: 'front' };
        // Reused vector for the per-frame spatial-audio listener update below —
        // never reallocated on the hot path.
        this._audioListenerForward = new THREE.Vector3(0, 0, -1);
        // Local swing feedback is presentation-only. Keep the tiny lifecycle as
        // scalar fields so the hot game loop does not allocate for missed swings.
        this._localDeflectAttemptActive = false;
        this._localDeflectAttemptHit = false;
        this._localDeflectAttemptResolved = false;
        this._localDeflectAttemptRemaining = 0;
        this._localDeflectAttemptWindow = 0;

        this.playerName = 'Player';
        this.botCounter = 0;
        // New profiles start on medium (js/store.js DEFAULTS.settings); js/main.js
        // applies the stored setting at boot so existing profiles keep theirs.
        this.botDifficulty = 'medium';
        this.rallyCount = 0;
        // Run-it-back loop (js/run-it-back.js): best rally across every round of
        // the match (rallyCount resets per round), the local player's own match
        // numbers for the post-game strip, and wall-clock timers for the solo
        // final round / victory lap that slow-mo and hit-stop cannot stretch.
        this._matchBestRally = 0;
        this._personalMatch = { perfects: 0, topSpeed: 0 };
        this._roundEndElapsed = 0;
        this._celebrationElapsed = 0;
        this._postGameOpenedEarly = false;
        // Hold-to-charge deflect + rally heat (see _updateCharge/_applyRallyHeat).
        this._charging = false;
        this._chargeHeldSeconds = 0;
        this._preChargeGlow = null;
        this.chargeRatio = 0;
        this.heatTier = BALL_HEAT_TIERS[0].id;
        this.heatColor = BALL_HEAT_TIERS[0].color;
        this.heatProgress = 0;
        this.heatIntensity = 0;

        // DMC-style kill combo tracker
        this.killStreak = 0;
        this._matchKills = 0;
        this._comboDisplayTimer = 0;

        // Kill streak tracking per player (name → consecutive kills)
        this._killStreaks = new Map();
        this._killStreakTimers = new Map();

        // Kill-confirm burn window state — see _grantKillConfirm/_consumeKillConfirm
        // and the KILL_CONFIRM_* constants near the top of the file.
        this._killConfirm = new Map();

        // Occasional bot chatter for life
        this.botChatTimer = 8 + Math.random() * 8;

        // Chat
        this.chatMessages = [];
        this.chatBubbles = new Map(); // name → { sprite, timer }

        // Death particles
        this.deathParticles = [];
        this._killPresentationKeys = new Set();
        // G6: one presentation per hit (client prediction vs host confirmation) and
        // the bodies currently sliding/shrinking/flinching (_updateKnockouts).
        this._hitPresentationKeys = new Map();
        this._bodyFxList = [];
        this._bodyFxMapId = null;
        this._hitDirX = 0;
        this._hitDirZ = 0;
        this._hitDirVictim = null;
        this._fxDirX = 0;
        this._fxDirZ = 0;
        this._killFlashTimer = null;
        this._killConfirmationTimer = null;
        this._killConfirmationUntil = 0;
        this._deferredMatchMessageTimer = null;
        this._roundStatusHoldUntil = 0;

        // Minimap
        this.minimapCanvas = null;
        this.minimapCtx = null;

        // Map banlama (LoL tarzı)
        this.bannedMaps = new Set();

        // Damage meter — en son hasar atanlar (kill feed için)
        this.killFeed = [];
        this.spikeCount = 0; // maç içi spike sayacı (achievement/daily için)

        // Game feel + modlar + emote
        this.juice = new Juice(this.player.camera, this.renderer);
        this.emotes = new EmoteSystem(this.renderer.scene);
        // Spectating & social-in-match: joined spectators sit in the sideline stands,
        // never occupy a team slot and have no gameplay authority (host-enforced).
        this.spectators = new SpectatorRoster();
        this.spectatorCrowd = new SpectatorCrowd(this.renderer.scene);
        this.localSpectator = false;
        this.localSpectatorSeat = -1;
        this.onSpectatorsChanged = null;
        this._crowdSeats = null;
        this._lastBigPlayAt = 0;
        this._crowdHypeAt = 0;
        // Host lobby rule: players stay on their own half in team modes unless allowed.
        this.allowCrossCourt = DEFAULT_ALLOW_CROSS_COURT;
        // Placeholder until App.applyLoadout() (main.js) runs and the real default
        // mode (instagib) gets applied via selectMode() — that order matters because
        // applyLoadout()->Player.applyLoadout() resets HP from character base stats,
        // which would otherwise clobber a mode's maxHp mutator set here first.
        this.mode = GAME_MODES.classic;
        this._oneHitKill = false;
        this.matchModifier = 'none';
        this._activeBlackHoles = [];
        this._splitBalls = [];
        this._killcamActive = false;
        this._killcamElapsed = 0;
        this._killcamDuration = 2.5;
        this._killcamKillerPos = null;
        this._killcamDeathPos = null;
        this._killcamKillerName = '';
        this._killcamReplayEvents = [];
        this._killcamBufferMs = 2000;
        // Overtime (score tied at timer expiry — escalating ball speed)
        this._overtime = false;
        this._overtimeTimer = 0;
        this._overtimeMaxSpeed = 3.0;
        this._overtimeExtends = 0;
        this._suddenDeathAnnounced = false;

        // Map voting
        this._mapVoteActive = false;
        this._mapVoteOptions = [];     // 3 mapId'ler
        this._mapVotes = new Map();    // peerId → mapId
        this._mapVoteTimer = null;
        this._mapVoteTimeout = 20;     // seconds
        this._mapVoteElapsed = 0;
        this.affixes = new AffixManager(this.arena, this.renderer.scene);
        this.chaosManager = new ChaosManager(this.arena, this.renderer.scene);
        this._chaosModeIds = new Set(Object.values(CHAOS_MODES).map(m => m.id));
        this.currentBallAffix = null;
        this._chaosSyncTimer = 0;

        // Power-up pickups — spawn on map, temporary buffs
        this.powerUps = [];
        this._powerUpTimer = POWERUP_FIRST_SPAWN + Math.random() * POWERUP_FIRST_VARIANCE;
        this._powerUpInterval = POWERUP_RESPAWN;
        this._maxPowerUps = 1;
        this._playerBuffs = {}; // { speed: 0, shield: 0, damage: 0 } timer
        this._respawnTimer = null;
        this._openingServe = null;

        // Lobby/menu music — rotate between tracks.
        // Uses .sfx aliases + fetch+blob (like audio.js) so IDM never sees a .mp3/.m4a URL to grab.
        this._musicTracks = ['music/1.sfx', 'music/2.sfx', 'music/3.sfx', 'music/4.sfx'];
        this._musicIndex = 0;
        this._musicAudio = null;
        this._musicVolume = 0.02;
        this._blobUrls = {}; // .sfx path → object URL

        // G7: kill-streak stings are samples on the audio bus (audio.js preloadSfx
        // fetches them with the TF2 set), so they honour master/sound/mute.
        // Only the opening track loads at boot, after the page is
        // idle; the rest stream in one at a time while the previous track plays. Loading
        // all four tracks up front cost ~4.7 MB before the menu felt ready.
        this._musicIndex = Math.floor(Math.random() * this._musicTracks.length);
        const bootAudio = () => this._preloadBlobAudio([this._musicTracks[this._musicIndex]]).then(() => {
            this._startMusic(); // boot music once the opening track is ready
        });
        // Browsers refuse to play audio before a user gesture anyway, so the ~1.3 MB
        // track is fetched on the first tap/key instead of on every page load.
        if (typeof window === 'undefined') void bootAudio();
        else {
            const gestures = ['pointerdown', 'keydown', 'touchstart'];
            const onGesture = () => {
                for (const type of gestures) window.removeEventListener(type, onGesture, true);
                void bootAudio();
            };
            for (const type of gestures) window.addEventListener(type, onGesture, { capture: true, passive: true });
        }
    }

    // Per-team alive/total for the HUD's CS-style player pips. Reuses one object per
    // frame; spectators have no team and are never counted.
    _countTeamAlive() {
        const out = this._aliveCounts || (this._aliveCounts = { red: { alive: 0, total: 0 }, blue: { alive: 0, total: 0 } });
        out.red.alive = out.red.total = out.blue.alive = out.blue.total = 0;
        const add = entity => {
            const side = entity?.team === 'red' ? out.red : entity?.team === 'blue' ? out.blue : null;
            if (!side) return;
            side.total++;
            if (entity.alive !== false) side.alive++;
        };
        if (!this.localSpectator) add(this.player);
        for (let i = 0; i < this.bots.length; i++) add(this.bots[i]);
        this.remotePlayers?.forEach?.(add);
        return out;
    }

    // Fetch each .sfx as a blob and cache an object URL — same trick as audio.js.
    async _preloadBlobAudio(paths) {
        await Promise.all(paths.map(async p => {
            try {
                const resp = await fetch(p);
                const blob = new Blob([await resp.arrayBuffer()], { type: 'audio/mpeg' });
                this._blobUrls[p] = URL.createObjectURL(blob);
            } catch (e) {
                console.warn(`music load failed: ${p}`, e);
            }
        }));
    }

    // --- LOBBY MUSIC ---
    _startMusic() {
        if (this._musicAudio) return;
        // The opening track was picked (randomly) at boot so only it had to be fetched.
        const srcFor = (path) => this._blobUrls[path] || path;
        const nextTrack = () => this._musicTracks[(this._musicIndex + 1) % this._musicTracks.length];
        const prefetchNext = () => { if (!this._blobUrls[nextTrack()]) void this._preloadBlobAudio([nextTrack()]); };
        // Fetch the next track only in the last 30 s of this one (was: immediately,
        // a second ~1.3 MB download right after boot that most sessions never play).
        const armPrefetch = audio => {
            audio.ontimeupdate = () => {
                if (audio.duration - audio.currentTime > 30) return;
                audio.ontimeupdate = null;
                prefetchNext();
            };
        };
        const playNext = () => {
            this._musicIndex = (this._musicIndex + 1) % this._musicTracks.length;
            this._musicAudio = new Audio(srcFor(this._musicTracks[this._musicIndex]));
            this._musicAudio.volume = this._musicVolume;
            this._musicAudio.play().catch(() => {});
            this._musicAudio.onended = playNext;
            armPrefetch(this._musicAudio);
        };
        const track = this._musicTracks[this._musicIndex];
        this._musicAudio = new Audio(srcFor(track));
        this._musicAudio.volume = this._musicVolume;
        armPrefetch(this._musicAudio);
        // Browser autoplay policy: need user gesture. Adding retry on first click.
        const tryPlay = () => {
            this._musicAudio.play().then(() => {
                this._musicAudio.onended = playNext;
            }).catch(() => {
                // Retry on next user interaction
                document.addEventListener('click', () => {
                    if (this._musicAudio && this._musicAudio.paused) {
                        this._musicAudio.play().catch(() => {});
                        this._musicAudio.onended = playNext;
                    }
                }, { once: true });
            });
        };
        tryPlay();
    }

    _stopMusic() {
        if (this._musicAudio) { this._musicAudio.pause(); this._musicAudio = null; }
    }

    setMusicVolume(v) {
        this._musicVolume = Math.max(0, Math.min(1, v ?? 0.12));
        if (this._musicAudio) this._musicAudio.volume = this._musicVolume;
    }

    announceStreak(streak, killer) {
        if (killer !== this.player) return;
        const labels = { 2: 'DOUBLE KILL!', 3: 'TRIPLE KILL!', 4: 'QUADRA KILL!', 5: 'PENTA KILL!' };
        const classes = { 2: 'double', 3: 'triple', 4: 'quadra', 5: 'penta' };
        if (streak >= 5 && this.isTeamAce(killer)) {
            this.ui.showStreak('ACE!', 'ace');
        } else if (labels[streak]) {
            this.ui.showStreak(labels[streak], classes[streak]);
        }
        // Bonus rewards: +50 XP per streak level, +10 coins
        const store = window.__store;
        if (store?.addXP) store.addXP(streak * 50);
        if (store?.addCurrency) store.addCurrency(streak * 10);
    }

    isTeamAce(killer) {
        const killerTeam = killer?.team;
        if (!killerTeam) return false;
        return this.getAllTargets().filter(p => p.team !== killerTeam).every(p => !p.alive);
    }

    setState(s) {
        const prev = this.state;
        if (s !== STATES.PLAYING && s !== STATES.PAUSED) this._openingServe = null;
        if (s === STATES.PAUSED && prev === STATES.PLAYING) this.armIncomingSettlement();
        if (s === STATES.PLAYING && prev === STATES.PAUSED) this.cancelIncomingSettlement();
        RuntimeLog.auditTransition(prev, s);
        this.state = s;
        if (s === STATES.ROUND_END && prev !== STATES.ROUND_END) this._roundEndElapsed = 0;
        if (s === STATES.CELEBRATION && prev !== STATES.CELEBRATION) {
            this._celebrationElapsed = 0;
            this._postGameOpenedEarly = false;
        }
        // Countdown keeps only its compact identity chip on screen; the persistent
        // controls hint and red threat frame return once the round is actually live.
        if (typeof document !== 'undefined') document.body?.classList.toggle('countdown-ui', s === STATES.COUNTDOWN);
        if (s !== STATES.PLAYING && s !== STATES.COUNTDOWN) this._clearPlayerThreat(true);
        if (s !== STATES.PLAYING) this._clearLocalDeflectAttempt();
        // G6: the celebration (and leaving the match) starts from clean bodies.
        if (s === STATES.CELEBRATION || s === STATES.MENU || s === STATES.LOBBY) this._resetKnockouts?.();
        if (s === STATES.CELEBRATION || s === STATES.GAME_OVER || s === STATES.MENU || s === STATES.LOBBY) {
            if (this.player) this.player.nextRoundTeam = null;
            if (this.ui?.isTeamPopupOpen?.()) this.ui.hideTeamPopup?.();
        }
        if ((s === STATES.LOBBY || s === STATES.MENU) && prev !== s) this._settleLobbyTeams?.();
        if (s === STATES.ROUND_END && prev !== STATES.ROUND_END) {
            this.onRoundEnd?.();
            // Valorant-style round-end flourish keyed off the winning side's ball skin.
            // Optional-chained through window so the effect layer stays a drop-in: if
            // js/shader-finishers.js is absent this is a no-op, not a crash.
            window.shaderFinishers?.playRoundEnd?.({
                skinId: this.ball?.skinId,
                scene: this.renderer?.scene,
                camera: this.player?.camera,
                winnerTeam: this.scoreboard?.redScore > this.scoreboard?.blueScore ? 'red' : 'blue'
            });
        }
        if (s === STATES.LOBBY || s === STATES.MENU || s === STATES.SOCIAL_HUB) {
            if (prev !== STATES.LOBBY && prev !== STATES.MENU && prev !== STATES.SOCIAL_HUB) this._startMusic();
        } else if (s === STATES.PLAYING || s === STATES.COUNTDOWN) {
            this._stopMusic();
        }
    }

    startSolo() {
        this.ui.setRoomCode?.('LOCAL');
        this._practiceMode = false;
        document.querySelectorAll('#btn-add-bot-red, #btn-add-bot-blue').forEach(button => {
            button.disabled = false;
        });
        // ponytail fix OW2-gap2: input'tan isim oku, fallback 'You'
        const input = document.getElementById('player-name-input');
        this.playerName = input?.value?.trim() || 'You';
        this.player.setTeam('red');
        this.player.respawn();
        // ponytail: full reset — yeni scoreboard oluştur, eski veri kalmasın
        this.scoreboard = new Scoreboard();
        this.scoreboard.setTimeLimit(parseInt(document.getElementById('setting-match-time')?.value || 300));
        this.scoreboard.setMaxRounds(parseInt(document.getElementById('setting-max-rounds')?.value || 16));
        this.scoreboard.addPlayer(this.playerName, 'red', { isYou: true });
        // First solo match of a fresh profile (js/run-it-back.js firstSoloMatchConfig,
        // resolved by js/main.js from Store): medium bot, 5 rounds, 180 s. Only the
        // opponent created here is medium; the session difficulty is left alone.
        const firstMatch = this.resolveFirstSoloMatch?.() || null;
        const sessionDifficulty = this.botDifficulty;
        if (firstMatch) {
            this.scoreboard.setTimeLimit(firstMatch.timeLimit);
            this.scoreboard.setMaxRounds(firstMatch.maxRounds);
            this.botDifficulty = firstMatch.botDifficulty;
        }
        this.addBot('blue');
        this.botDifficulty = sessionDifficulty;
        this.setState(STATES.LOBBY);
        this._startMusic();
        this.updateLobbyUI();
    }

    armIncomingSettlement() {
        const isClient = this.network?.connected && !this.network?.isHost;
        const target = this.ball?.targetPlayer;
        if (isClient || !this.ball?.active || !target || target.alive === false) return false;
        const targetPos = target.getPosition?.();
        if (!targetPos) return false;
        const distance = this.ball.position.distanceTo(targetPos);
        const noHitDelay = Number.isFinite(this.ball._noHitTimer)
            ? Math.max(0, this.ball._noHitTimer)
            : 0;
        const duration = Math.min(
            2,
            incomingSettlementSeconds(distance, this.ball.currentSpeed) + noHitDelay
        );
        if (duration <= 0) return false;
        this._incomingSettlementTimer = duration;
        return true;
    }

    cancelIncomingSettlement() {
        this._incomingSettlementTimer = 0;
    }

    hasPendingIncomingSettlement() {
        return this._incomingSettlementTimer > 0
            && this.ball?.active
            && this.ball.targetPlayer?.alive !== false;
    }

    updateIncomingSettlement(dt) {
        if (!this.hasPendingIncomingSettlement()) return false;
        const isClient = this.network?.connected && !this.network?.isHost;
        if (isClient || !Number.isFinite(dt) || dt <= 0) return false;
        const step = Math.min(dt, this._incomingSettlementTimer, 0.05);
        this._incomingSettlementTimer = Math.max(0, this._incomingSettlementTimer - step);
        const target = this.ball.targetPlayer;
        this.ball.update(step);
        if (!this.ball.active || target.alive === false || this.ball._noHitTimer > 0) return true;

        const targetPos = target.getPosition();
        const hitBonus = this.ball.effectiveHitRange
            ? this.ball.effectiveHitRange - this.ball.hitRange
            : 0;
        const sizeScale = target._sizeScale || 1;
        const capsuleRadius = (0.4 + hitBonus) * sizeScale;
        const feetY = targetFeetY(target);
        let collided = this.capsuleHitTest(
            this.ball.position,
            targetPos,
            1.7 * sizeScale,
            capsuleRadius,
            feetY
        );
        const travelled = this.ball._prevPosition
            ? this.ball._prevPosition.distanceTo(this.ball.position)
            : 0;
        if (!collided && travelled > 0) {
            const steps = sweptHitStepCount(travelled, this.ball.radius + capsuleRadius);
            this._sweptInterp ??= new THREE.Vector3();
            for (let sample = 1; sample <= steps; sample++) {
                this._sweptInterp.lerpVectors(
                    this.ball._prevPosition,
                    this.ball.position,
                    sample / (steps + 1)
                );
                if (this.capsuleHitTest(this._sweptInterp, targetPos, 1.7 * sizeScale, capsuleRadius, feetY)) {
                    collided = true;
                    break;
                }
            }
        }
        if (collided || this.ball._forceHit) {
            this._incomingSettlementTimer = 0;
            this.handleHit(target);
        }
        return true;
    }

    armFirstSoloBotDeflectGuard() {
        this._firstSoloBotDeflectGuardArmed = true;
        this._firstSoloAimFeedbackArmed = true;
    }

addBot(team, { name: preferredName = null } = {}) {
    if (this._practiceMode) return null;
    this.botCounter++;
    const name = typeof preferredName === 'string'
        && /^[a-zA-Z0-9 _-]{1,24}$/.test(preferredName)
        ? preferredName
        : `Bot-${this.botCounter}`;
        const bot = new Bot(this.renderer, this.arena, name, team, this.botDifficulty);
        bot._gameRef = this;
        this.bots.push(bot);
        this.scoreboard.addPlayer(name, team, { isBot: true });
        this.updateLobbyUI();
        return name;
    }

    removeBot() {
        if (!this.bots.length) return;
        const bot = this.bots.pop();
        this.scoreboard.removePlayer(bot.name);
        bot.remove();
        this.updateLobbyUI();
    }

    removeBotByName(name) {
        const idx = this.bots.findIndex(b => b.name === name);
        if (idx === -1) return;
        const bot = this.bots.splice(idx, 1)[0];
        this.scoreboard.removePlayer(bot.name);
        bot.remove();
        if (this.state === STATES.LOBBY) this.updateLobbyUI();
    }

    switchPlayerTeam(name, team) {
        if (!isTeam(team)) return;
        if (name === this.playerName) {
            this.switchTeam(team);
            return;
        }
        const bot = this.bots.find(b => b.name === name);
        const remote = [...this.remotePlayers.values()].find(p => p.name === name);
        const target = bot || remote;
        if (!target) return;
        const mode = this._teamSwitchModeNow();
        if (mode === 'blocked') return;
        // Live match: a remote player's pick waits for the next round
        // (applied by _applyNextRoundTeams), exactly like the local one.
        if (mode === 'nextRound' && remote && !bot) {
            target.nextRoundTeam = team === target.team ? null : team;
            return;
        }
        if (remote && !bot && this._inLobbyTeamState() && remote.queuedForNextRound) {
            remote.queuedForNextRound = false;
            remote.pendingTeam = null;
        }
        if (target.team === team) return;
        target.setTeam?.(team);
        if (remote && !remote.setTeam) target.team = team;
        // Keep the player's match stats — only the team moves.
        this._moveScoreboardEntry(name, team, { isBot: !!bot, peerId: remote?.peerId });
        if (this.state === STATES.LOBBY) {
            // Lobby: a human switch rebalances bots too; a dragged bot stays put.
            if (!bot) this._rebalanceBots();
            this.updateLobbyUI();
        } else if (mode === 'instant' && this.state !== STATES.MENU) {
            if (remote && !bot) this._placeRemoteAtSpawn(remote);
            this._rebalanceBots();
        }
    }

    // Black hole — rastgele konumda açılır, topu 4sn çeker.
    spawnBlackHole() {
        const halfW = this.arena.courtWidth / 2 - 3;
        const halfL = this.arena.courtLength / 2 - 3;
        const x = (Math.random() - 0.5) * halfW * 2;
        const z = (Math.random() - 0.5) * halfL * 2;
        const y = 2.5;
        this._createBlackHoleMesh(x, y, z);
        // ponytail: broadcast position so clients render at same spot
        if (this.network?.isHost) this.network.broadcastBlackHoleSpawn(x, y, z);
    }

    // Client: create black hole at fixed position (from host broadcast)
    spawnBlackHoleAt(x, y, z) {
        if (this.network?.isHost) return;
        this._createBlackHoleMesh(x, y, z);
    }

    _createBlackHoleMesh(x, y, z) {
        // Visual: dark sphere with purple glow ring
        const geo = new THREE.SphereGeometry(1.2, 16, 16);
        const mat = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.85 });
        const sphere = new THREE.Mesh(geo, mat);
        sphere.position.set(x, y, z);
        this.arena.add(sphere);

        // Glow ring
        const ringGeo = new THREE.TorusGeometry(1.5, 0.08, 8, 24);
        const ringMat = new THREE.MeshBasicMaterial({ color: 0xaa44ff, transparent: true, opacity: 0.7 });
        const ring = new THREE.Mesh(ringGeo, ringMat);
        ring.position.set(x, y, z);
        ring.rotation.x = Math.PI / 2;
        this.arena.add(ring);

        // Accretion particles
        const pCount = 40;
        const pPos = [];
        for (let i = 0; i < pCount; i++) {
            const angle = Math.random() * Math.PI * 2;
            const dist = 1.3 + Math.random() * 0.8;
            pPos.push(x + Math.cos(angle) * dist, y + (Math.random() - 0.5) * 0.5, z + Math.sin(angle) * dist);
        }
        const pGeo = new THREE.BufferGeometry();
        pGeo.setAttribute('position', new THREE.Float32BufferAttribute(pPos, 3));
        const pMat = new THREE.PointsMaterial({ color: 0xaa44ff, size: 0.08, transparent: true, opacity: 0.6 });
        const particles = new THREE.Points(pGeo, pMat);
        this.arena.add(particles);

        this._activeBlackHoles.push({
            pos: new THREE.Vector3(x, y, z),
            timer: 4,
            sphere, ring, particles, pMat, pGeo
        });
    }

    updateBlackHoles(dt) {
        for (let i = this._activeBlackHoles.length - 1; i >= 0; i--) {
            const bh = this._activeBlackHoles[i];
            bh.timer -= dt;

            // Visual: spin & pulse
            bh.ring.rotation.z += dt * 3;
            bh.sphere.material.opacity = 0.7 + Math.sin(bh.timer * 8) * 0.15;
            bh.ring.material.opacity = 0.4 + Math.sin(bh.timer * 5) * 0.3;
            bh.pMat.opacity = 0.3 + Math.sin(bh.timer * 6) * 0.3;

            // Physics: pull ball toward center
            if (this.ball && this.ball.active) {
                const diff = new THREE.Vector3().copy(bh.pos).sub(this.ball.position);
                const dist = diff.length();
                if (dist > 0.1 && dist < 8) {
                    const force = 6 / (dist + 0.5);
                    this.ball.velocity.add(diff.normalize().multiplyScalar(force * dt));
                }
            }

            // Expire
            if (bh.timer <= 0) {
                this.arena.remove(bh.sphere);
                this.arena.remove(bh.ring);
                this.arena.remove(bh.particles);
                this._activeBlackHoles.splice(i, 1);
            }
        }
    }

    clearBlackHoles() {
        this._activeBlackHoles.forEach(bh => {
            this.arena.remove(bh.sphere);
            this.arena.remove(bh.ring);
            this.arena.remove(bh.particles);
        });
        this._activeBlackHoles = [];
    }

    // owner: the entity whose deflect split the ball (credit + friendly-fire filter).
    spawnSplitBall(ball, life = 5, owner = null) {
        const perp = new THREE.Vector3(-ball.velocity.z, 0.3, ball.velocity.x).normalize();
        const pos = ball.position.clone();
        const vel = perp.multiplyScalar(ball.currentSpeed * 0.5).add(new THREE.Vector3(0, 3, 0));
        const sb = this._createSplitBallMesh(pos, vel, life);
        sb.owner = owner;
        sb.shotBy = owner ? (owner === this.player ? this.playerName : owner.name) : null;
        // ponytail: broadcast so clients render split ball at same pos/vel
        if (this.network?.isHost) this.network.broadcastSplitBallSpawn(pos.x, pos.y, pos.z, vel.x, vel.y, vel.z);
    }

    // Client: create split ball at fixed pos/vel (from host broadcast)
    spawnSplitBallAt(data) {
        if (this.network?.isHost) return;
        const pos = new THREE.Vector3(data.x, data.y, data.z);
        const vel = new THREE.Vector3(data.vx, data.vy, data.vz);
        this._createSplitBallMesh(pos, vel, 5);
    }

    _createSplitBallMesh(pos, vel, life) {
        const geo = new THREE.SphereGeometry(0.3, 8, 8);
        const mat = new THREE.MeshBasicMaterial({ color: 0x44ff88, transparent: true, opacity: 0.8 });
        const mesh = new THREE.Mesh(geo, mat);
        mesh.position.copy(pos);
        this.arena.add(mesh);
        const sb = { mesh, pos: pos.clone(), vel: vel.clone(), life, age: 0, owner: null, shotBy: null };
        this._splitBalls.push(sb);
        return sb;
    }

    updateSplitBalls(dt) {
        if (!this._splitBalls.length) return;
        const hostSim = !this.network?.connected || this.network?.isHost;
        const targets = hostSim ? this.getAllTargets() : null;
        for (let i = this._splitBalls.length - 1; i >= 0; i--) {
            const sb = this._splitBalls[i];
            sb.age += dt;
            sb.life -= dt;
            sb.vel.y += -14 * dt;
            sb.pos.addScaledVector(sb.vel, dt);
            sb.mesh.position.copy(sb.pos);
            sb.mesh.material.opacity = Math.min(1, sb.life) * 0.8;
            sb.mesh.scale.setScalar(1 + Math.sin(sb.age * 8) * 0.1);

            // Hit detection (host only)
            if (hostSim && sb.life > 0) {
                // Candidates follow this projectile's owner, not whoever touched the main ball since.
                const ownerTeam = sb.owner?.team;
                for (const target of targets) {
                    if (!target?.alive || target === sb.owner) continue;
                    if (!this._ffa && (!ownerTeam || target.team === ownerTeam)) continue;
                    const headPos = target.getPosition();
                    const bodyTop = headPos.y;
                    const bodyBottom = headPos.y - 1.7;
                    const clampedY = Math.max(bodyBottom, Math.min(bodyTop, sb.pos.y));
                    const dx = sb.pos.x - headPos.x;
                    const dz = sb.pos.z - headPos.z;
                    const dy = sb.pos.y - clampedY;
                    if (Math.sqrt(dx*dx + dy*dy + dz*dz) < 0.7) {
                        this.handleHit(target, sb.pos, sb);
                        sb.life = -1;
                        break;
                    }
                }
            }

            if (sb.life <= 0) {
                // Splice first: a failing removal must never leave an expired
                // split ball behind to throw again on every later frame.
                this._splitBalls.splice(i, 1);
                this._disposeSplitBall(sb);
            }
        }
    }

    clearSplitBalls() {
        const balls = this._splitBalls;
        this._splitBalls = [];
        balls.forEach(sb => this._disposeSplitBall(sb));
    }

    _disposeSplitBall(sb) {
        const mesh = sb?.mesh;
        if (!mesh) return;
        try {
            if (typeof this.arena?.remove === 'function') this.arena.remove(mesh);
            else mesh.parent?.remove(mesh);
        } finally {
            mesh.geometry?.dispose?.();
            mesh.material?.dispose?.();
        }
    }

    updateLobbyUI() {
        if (this.competitiveRules) applyCompetitiveRules(this, this.competitiveRules);
        const ownCustomAvatar = window.__store?.get?.('customAvatar');
        const ownAvatar = ownCustomAvatar?.dataURL || null;
        // A joined spectator does not occupy a team slot — keep them out of the team columns.
        const players = this.localSpectator ? [] : [{
            name: this.playerName,
            team: this.player.team,
            isBot: false,
            charId: this.player.charId,
            isYou: true,
            isHost: !this.network || !this.network.connected || this.network.isHost,
            peerId: this.network?.peer?.id,
            playerId: this.network?.playerId,
            avatar: ownAvatar,
            avatarModel: normalizeAvatarModel(ownCustomAvatar?.model)
        }];
        this.bots.forEach(b => players.push({
            name: b.name,
            team: b.team,
            isBot: true,
            charId: b.charId,
            isYou: false,
            avatar: null
        }));
        this.remotePlayers.forEach((p, playerId) => players.push({
            name: p.name,
            team: p.team,
            isBot: false,
            charId: p.charId || 'rally',
            isYou: false,
            playerId,
            peerId: p.peerId || playerId,
            avatar: p.avatar || null,
            avatarModel: normalizeAvatarModel(p.avatarModel)
        }));
        // Lobby leader = host, or solo (not connected to anyone) → you lead.
        const isHost = !this.network || !this.network.connected || this.network.isHost;
        this.ui.updateLobbyPlayers(players, isHost);
    }

_prepareRallyDuel() {
    const connectedClient = !!this.network?.connected && !this.network?.isHost;
    const plan = planRallyDuelRoster({
        remotePlayers: this.remotePlayers.values(),
        allowFallbackBot: !connectedClient
    });
    if (!plan.accepted) {
        this.ui.showMessage?.(
            plan.reason === 'too-many-players'
                ? 'Rally Duel supports exactly two active players.'
                : 'Waiting for the duel opponent.',
            2200
        );
        return false;
    }
    while (this.bots.length) this.removeBot();
    const localTeam = connectedClient ? 'blue' : 'red';
    const opponentTeam = localTeam === 'red' ? 'blue' : 'red';
    this.player.setTeam(localTeam);
    let opponent = plan.opponent;
    if (plan.needsFallbackBot) {
        this.addBot(opponentTeam, { name: 'Rally BOT' });
        opponent = this.bots.at(-1);
        if (opponent) opponent.isFallbackBot = true;
    }
    if (!opponent) return false;
    opponent.setTeam?.(opponentTeam);
    if (!opponent.setTeam) opponent.team = opponentTeam;
    this.clearPowerUps();
    return true;
}

startGame(skipPreGame = false, matchId = null) {
    if (this._rallyDuel && !this._prepareRallyDuel()) return false;
    this._firstSoloAimFeedbackPending = false;
    this.matchId = typeof matchId === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(matchId)
            ? matchId
            : globalThis.crypto?.randomUUID?.()
                || `match-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
        this.cancelPreGame();
        this._rewardsClaimed = false;
        this._openSeats = []; // a seat left in the last round is not owed to the next match
        this._playerLeft = false;
        this._gameplayEndNotified = false;
        this.perfectDeflectChain = { count: 0, lastPerfectAt: null };
        this._remotePerfectChains.clear();
        this.practiceMetrics.reset();
        this.matchAnalytics.reset();
        this._resetPersonalMatch();
        this._postGameOpenedEarly = false;
    this.onMatchStart?.();
    this.applyMatchModifier();
    if (this.competitiveRules) applyCompetitiveRules(this, this.competitiveRules);
    // Every match rolls its in-court props (host/solo); the snapshot carries it.
    // Weather is rolled too: a fresh seed per match (mostly clear, per-map pool).
    if (!this.network?.connected || this.network.isHost) {
        const weatherSeed = Math.floor(Math.random() * 1e9);
        this.arena.weatherSeed = weatherSeed;
        if (this.arena.setPropsEnabled?.(rollMapProps()) !== true) this.arena.setWeatherSeed?.(weatherSeed);
    }
        this.setState(STATES.COUNTDOWN);
        // Lobby'de gösterilen bot dummy'leri oyun başlamadan temizle
        // (a guest keeps them: they are the host's bots, and vanished until GO otherwise)
        if (!this.network?.connected || this.network.isHost) {
            for (const [peerId, p] of this.remotePlayers) {
                if (p.isBotEntity) this.removeRemotePlayer(peerId);
            }
        }
        const { timeLimit, maxRounds } = this.scoreboard;
        this.scoreboard = new Scoreboard();
        this.scoreboard.setTimeLimit(timeLimit);
        this.scoreboard.setMaxRounds(maxRounds);
        // ponytail: force full reset — clear all players and re-register from current entities
        this.scoreboard.addPlayer(this.playerName, this.player.team, { isYou: true });
        this.bots.forEach(b => this.scoreboard.addPlayer(b.name, b.team, { isBot: true }));
        // ponytail: per-team spawn index for 6m spacing
        const spawnIdx = { red: 0, blue: 0 };
        this.player._spawnIndex = spawnIdx[this.player.team]++;
        this.bots.forEach(b => { b._spawnIndex = spawnIdx[b.team]++; });
        this.remotePlayers.forEach(p => {
            this.scoreboard.addPlayer(p.name, p.team, { peerId: p.peerId, ...(p.isBotEntity ? { isBot: true } : {}) });
            p.skillCooldowns = {};
            p._spawnIndex = spawnIdx[p.team]++;
            const spawn = this.arena.getPlayerSpawn(p.team, p._spawnIndex);
            p.position.copy(spawn);
            if (p.isBotEntity) p.position.y = 0; // feet, not eyes
            p.group.position.copy(p.position).add(new THREE.Vector3(0, p.isBotEntity ? 0 : -1.2, 0));
            p.group.rotation.y = p.team === 'red' ? 0 : Math.PI;
            p.alive = true;
            p.group.visible = true;
            p.shield = 0;
            this._applyRemoteStats(p);
            p.hp = p.maxHp;
        });
        this.rallyCount = 0;
        this.killStreak = 0;
        this._matchKills = 0; // G7: FIRST BLOOD is the match's first kill
        this._killStreaks.clear();
        this._killStreakTimers.forEach(t => clearTimeout(t));
        this._killStreakTimers.clear();
        this._overtimeExtends = 0;
        this._spectateTarget = null;
        // G9: lowGravity maps get their scale from player.js's own
        // resolveGravityScale (× LOW_GRAVITY_FACTOR) applied to the default
        // gravity/jumpForce. This override used to stack a second reduction on
        // top of that (gravity -7, jumpForce 12 -> apex ~18.7 m, clipped by the
        // ceiling); removed so the map's low gravity is only ever applied once.
        this._hideKillcam();
        this.ui.hideAll();
        this.ui.showHUD();
        this.player.respawn();
        this.bots.forEach(b => b.respawn());
        // The first local bot match after FTUE gets one narrow safety net: only
        // the first opposing bot can retry a declined opening deflect chance.
        // Connected/P2P matches, later matches and all normal bot parameters are
        // deliberately outside this path.
        // Beginner serve assist: same first-solo-match gate (see _pickOpeningTarget).
        this._beginnerServeAssist = !this.network?.connected && this._firstSoloBotDeflectGuardArmed;
        if (!this.network?.connected && this._firstSoloBotDeflectGuardArmed) {
            const opponent = this.bots.find(bot => bot.team !== this.player.team);
            opponent?.armFirstSoloDeflectGuard?.();
            this._firstSoloAimFeedbackPending = this._firstSoloAimFeedbackArmed;
            this._firstSoloBotDeflectGuardArmed = false;
            this._firstSoloAimFeedbackArmed = false;
        }
        this.audio.init();
        this.audio.preloadSfx('sfx/');
        this.initMinimap();

        // Late-join: 10 saniyelik pre-game countdown'u atla, anında round'a gir. Host oyun sırasındayken
        // gelen client bu sayede top ve event'leri render eder.
        if (skipPreGame || this._skipPreGame) {
            this._skipPreGame = false;
            this._cancelCountdown = () => {};
            this._preGameActive = false;
            this.startRound();
            this._notifyCountdownReady();
            return;
        }
        const waitForHostRoundStart = this._awaitHostRoundStart === true
            && this.network?.connected
            && !this.network?.isHost;
        this._awaitHostRoundStart = false;
        if (waitForHostRoundStart) {
            const receivedSeconds = Number(this._receivedCountdownSeconds);
            const displaySeconds = Number.isFinite(receivedSeconds)
                ? Math.max(1, Math.ceil(receivedSeconds))
                : Math.max(1, Math.ceil(this.preGameDuration));
            this._receivedCountdownSeconds = null;
            this.preGameTimer = displaySeconds;
            this._preGameActive = true;
            this.ui.showMatchIntro(this.arena.config?.name || 'Arena', this.mode?.name || 'Classic', { cover: this.arena?.propsEnabled !== false });
            this.ui.scheduleMatchIntroHide?.(OPENING_WARMUP_VISIBLE_MS);
            let cancelled = false;
            this._cancelCountdown = () => {
                cancelled = true;
                this._preGameActive = false;
                this.ui.hideMessage?.();
            };
            this.ui.showCountdown(displaySeconds, () => {
                if (!cancelled) {
                    this._preGameActive = false;
                    this.ui.hideMatchIntro();
                }
            });
            this._notifyCountdownReady();
            return;
        }

        // Pre-game countdown (configurable, host can change)
        this.preGameTimer = this.preGameDuration;
        this._preGameActive = true;
        // Show match intro overlay
        this.ui.showMatchIntro(this.arena.config?.name || 'Arena', this.mode?.name || 'Classic', { cover: this.arena?.propsEnabled !== false });
        this.ui.scheduleMatchIntroHide?.(OPENING_WARMUP_VISIBLE_MS);
        // Warmup: spawn ball early so players practice deflecting during countdown
        if (!skipPreGame && !this._skipPreGame) {
            this.ball.spawn();
            this.ball._warmup = true;
        }
        this._cancelCountdown = () => {};
        let cancelled = false;
        const wrap = (fn) => () => { if (!cancelled) fn(); };
        this.ui.showCountdown(this.preGameDuration, wrap(() => {
            this._preGameActive = false;
            this.audio.playGo();
            this.startRound();
        }));
        const beepCount = Math.max(1, Math.ceil(this.preGameDuration));
        for (let i = 0; i < beepCount; i++) {
            setTimeout(() => { if (!cancelled) this.audio.playBeep(440); }, i * 1000);
        }
        this._cancelCountdown = () => { cancelled = true; this._preGameActive = false; this.ui.hideMessage?.(); };
        this._notifyCountdownReady();
    }

    _notifyCountdownReady() {
        if (this._countdownReadyMatchId === this.matchId) return false;
        this._countdownReadyMatchId = this.matchId;
        this.onCountdownReady?.();
        return true;
    }

    cancelPreGame() {
        this._cancelCountdown?.();
        this._cancelCountdown = () => {};
        this._preGameActive = false;
        this.preGameTimer = 0;
        this.ball._warmup = false;
        this.ui.cancelCountdown?.();
        this.ui.hideMatchIntro?.();
    }

    _applyBallAffix() {
        this.currentBallAffix = this.affixes?.getBallAffix?.() || null;
        if (this.currentBallAffix && this.ball) {
            this.currentBallAffix.apply(this.ball);
            this.ball.affix = this.currentBallAffix;
        } else {
            this.ball.affix = null;
        }
    }

    clearPowerUps() {
        this._clearAllPowerUps();
    }

    armGuidedDrill({ profile = 'full' } = {}) {
        this.cancelGuidedDrill();
        this._guidedDrillRestore = {
            timeScale: this._timeScale,
            currentSpeed: this.ball.currentSpeed,
            homingStrength: this.ball.homingStrength,
            maxPowerUps: this._maxPowerUps,
            powerUpTimer: this._powerUpTimer
        };
        this._timeScale = 1;
        this._maxPowerUps = 0;
        this.clearPowerUps();
        this.affixes?.clearRound();
        this.chaosManager?.clear();
        this._guidedDrillArmed = true;
        this._guidedDrillCompleted = false;
        this._guidedDrillResultOpen = false;
        this.guidedDrill.arm({ profile });
    }

    cancelGuidedDrill() {
        this.guidedDrill.cancel();
        this._guidedDrillArmed = false;
        this._guidedDrillCompleted = false;
        this._guidedDrillResultOpen = false;
        this.ball?.deactivate?.();
        if (this._guidedDrillTarget) this._guidedDrillTarget.visible = false;
        if (this._guidedDrillRestore) {
            this._timeScale = this._guidedDrillRestore.timeScale;
            this.ball.currentSpeed = this._guidedDrillRestore.currentSpeed;
            this.ball.homingStrength = this._guidedDrillRestore.homingStrength;
            this._maxPowerUps = this._guidedDrillRestore.maxPowerUps;
            this._powerUpTimer = this._guidedDrillRestore.powerUpTimer;
            this._guidedDrillRestore = null;
        }
    }

    _beginGuidedDrill() {
        this.ball.deactivate();
        this._guidedDrillResultOpen = false;
        this.guidedDrill.start();
        this._ensureGuidedDrillTarget();
        this.onGuidedDrillUpdate?.(this.guidedDrill.snapshot());
    }

    _ensureGuidedDrillTarget() {
        if (this._guidedDrillTarget) return;
        this._guidedDrillTarget = new THREE.Mesh(
            new THREE.TorusGeometry(2.2, 0.16, 8, 32),
            new THREE.MeshBasicMaterial({
                color: 0x5de8dc,
                transparent: true,
                opacity: 0.9,
                depthTest: false
            })
        );
        this._guidedDrillTarget.renderOrder = 12;
        this._guidedDrillTarget.visible = false;
        this.renderer.scene.add(this._guidedDrillTarget);
    }

    _serveGuidedAttempt(snapshot) {
        const currentSpeed = Number.isFinite(this.ball.currentSpeed) && this.ball.currentSpeed > 0
            ? this.ball.currentSpeed
            : 14;
        const baseSpeed = Number.isFinite(this.ball.baseSpeed) && this.ball.baseSpeed > 0
            ? this.ball.baseSpeed
            : currentSpeed;
        const multiplier = Number.isFinite(snapshot.speedMultiplier)
            && snapshot.speedMultiplier > 0
            ? Math.min(2, Math.max(0.5, snapshot.speedMultiplier))
            : 1;
        const speed = Math.max(6, baseSpeed * multiplier);
        const sourcePosition = this.player.getPosition();
        const playerPosition = this.ball.position.clone().set(
            Number.isFinite(sourcePosition?.x) ? sourcePosition.x : 0,
            Number.isFinite(sourcePosition?.y) ? sourcePosition.y : 2,
            Number.isFinite(sourcePosition?.z)
                ? sourcePosition.z
                : (this.player.team === 'red' ? -12 : 12)
        );
        this.ball.spawn();
        this.ball.position.set(0, Math.max(3, playerPosition.y + 1.2), 0);
        this.ball.currentSpeed = speed;
        this.ball.velocity.copy(playerPosition)
            .sub(this.ball.position)
            .normalize()
            .multiplyScalar(speed);
        this.ball.setTarget(this.player);
        this.ball.state = 'homing';
        this.ball._homingAge = 0;
        const distance = this.ball.position.distanceTo(playerPosition);
        const timeoutMs = Number.isFinite(distance) && Number.isFinite(speed)
            ? distance / speed * 1000 + 1200
            : 2200;
        const attempt = this.guidedDrill.openAttempt({ timeoutMs });
        if (!attempt.accepted) {
            this.ball.deactivate();
            return false;
        }
        // Keep the compact first-run gate readable inside a portrait mobile safe
        // zone. The full drill retains its established wide ±10 lane geometry.
        const targetLaneScale = snapshot.profileId === 'first_run' ? 6 : 10;
        this._guidedDrillTargetPosition.set(
            attempt.lane * targetLaneScale,
            4,
            this.player.team === 'red' ? 14 : -14
        );
        return true;
    }

    _updateGuidedDrill(dt) {
        if (typeof document !== 'undefined' && document.hidden) return;
        let remainingMs = Math.min(Math.max(dt * 1000, 0), 250);
        let beforeAttempt = this.guidedDrill.openAttemptId;
        let snapshot = this.guidedDrill.snapshot();
        let guard = 0;
        while (remainingMs > 0 && this.guidedDrill.active && guard++ < 8) {
            const advanced = this.guidedDrill.advance(remainingMs);
            remainingMs = advanced.remainingMs;
            snapshot = advanced.snapshot;
            if (beforeAttempt !== null && snapshot.openAttemptId === null) {
                this.ball.deactivate();
            }
            let served = false;
            if (snapshot.needsServe) {
                served = this._serveGuidedAttempt(snapshot);
                if (!served) break;
                snapshot = this.guidedDrill.snapshot();
            }
            if (advanced.consumedMs <= 0 && !served) break;
            beforeAttempt = snapshot.openAttemptId;
        }
        if (this._guidedDrillTarget) {
            const visible = snapshot.phase === 'stage'
                && snapshot.stage.id === 'direction'
                && snapshot.openAttemptId !== null;
            this._guidedDrillTarget.visible = visible;
            if (visible) this._guidedDrillTarget.position.copy(this._guidedDrillTargetPosition);
        }
        this.onGuidedDrillUpdate?.(snapshot);
        if (snapshot.complete && !this._guidedDrillCompleted) {
            this._guidedDrillCompleted = true;
            this._guidedDrillResultOpen = true;
            this.ball.deactivate();
            if (this._guidedDrillTarget) this._guidedDrillTarget.visible = false;
            this.onGuidedDrillComplete?.(this.guidedDrill.result());
        }
    }

    // V3_UX_ROADMAP.md 3.3: applies skills.js's perfectDeflectCooldownCut to entity's
    // equipped skill. roundKey is 'local' for this.player or the remote playerId — the
    // host mirrors remote players locally too, so each gets its own round-cut budget.
    // No-op (and no budget spent) if the skill isn't actually on cooldown right now.
    _applyPerfectDeflectCooldownCut(entity, chainCount, roundKey) {
        const skillId = entity?.loadout?.skill;
        if (!skillId || !entity.skillCooldowns || !(entity.skillCooldowns[skillId] > 0)) return 0;
        const already = this._perfectDeflectCutTotals.get(roundKey) || 0;
        const cut = perfectDeflectCooldownCut(chainCount, already);
        if (cut <= 0) return 0;
        entity.skillCooldowns[skillId] = Math.max(0, entity.skillCooldowns[skillId] - cut);
        this._perfectDeflectCutTotals.set(roundKey, already + cut);
        return cut;
    }

    startRound({ fromNetwork = false } = {}) {
        this.ui.hideMatchIntro();
        this._openingServe = null;
        if (this._pendingLethalHit) clearTimeout(this._pendingLethalHit);
        this._pendingLethalHit = null;
        this._pendingLethalVictim = null;
        this._pendingLethalExpiresAt = 0;
        this.clearBlackHoles();
        this.clearSplitBalls();
        this._clearRockets();
        this._resetHotPotato(); // a round never inherits the last round's holder or fuse
        this._hideKillcam();
        this._killPresentationKeys.clear();
        this._hitPresentationKeys?.clear();
        if (this._killConfirmationTimer) clearTimeout(this._killConfirmationTimer);
        if (this._deferredMatchMessageTimer) clearTimeout(this._deferredMatchMessageTimer);
        this._killConfirmationTimer = null;
        this._deferredMatchMessageTimer = null;
        this._killConfirmationUntil = 0;
        this._roundStatusHoldUntil = 0;
        // Drop any finisher still mid-flight from the previous round, alongside the other
        // per-round scene teardown above — effects must not survive a scene rebuild.
        window.shaderFinishers?.clear?.();
        this._overtime = false;
        this._overtimeTimer = 0;
        this._suddenDeathAnnounced = false;
        this._resetRoundPressure();
        this.setState(STATES.PLAYING);
        this.scoreboard.newRound();
        this.matchAnalytics.recordEvent('round_start', {
            round: this.scoreboard.roundNum,
            red: this.scoreboard.redScore,
            blue: this.scoreboard.blueScore
        });
        this.activateQueuedPlayers();
        if (!fromNetwork && (!this.network?.connected || this.network.isHost)) {
            this._applyNextRoundTeams();
            this._fillSeats();
        }
        // Each bot rolls a fresh round tendency (aggressive/defensive/flanker) that
        // biases its existing decision parameters for the whole round — see bot.js
        // rollTendency/TENDENCY_PROFILES. Difficulty stats are untouched.
        this.bots.forEach(b => b.rollTendency());
        if (this.affixes && !this._guidedDrillArmed) this.affixes.startRound();
        if (!this._guidedDrillArmed && this._chaosModeIds.has(this.mode?.id)) this.chaosManager.startRound();
        if (this.ball._warmup) { this.ball.deactivate(); this.ball._warmup = false; }
        if (this._guidedDrillArmed) this._beginGuidedDrill();
        else if (!fromNetwork) this.ball.spawn();
        if (this._ffaOpeningDouble && !this._guidedDrillArmed && !fromNetwork) this.spawnSplitBall(this.ball, 18);
        this.ball._pinballBounce = !!this.arena.config?.isPinball || !!this.mode?.mutators?.pinballBounce;
        if (!this._guidedDrillArmed) this._applyBallAffix();
        this.lastDeflector = null;
        this.lastDeflectorTeam = null;
        this._hasShotOrigin = false;
        this._openingOwner = null;
        this.arena.pinballTargets?.forEach(target => {
            target.broken = false;
            target.mesh.visible = true;
        });
        this._deflectHistory = []; // son 2 deflector (assist için)
        // Fold the finished round's rally into the match best before it resets.
        // Round 1 follows the countdown warm-up ball, which never counts.
        if (this.scoreboard.roundNum <= 1) {
            this._matchBestRally = 0;
            this._personalMatch = { perfects: 0, topSpeed: 0 };
        } else {
            this._matchBestRally = Math.max(this._matchBestRally || 0, this.rallyCount || 0);
        }
        this.rallyCount = 0;
        this._perfectDeflectCutTotals.clear(); // V3_UX_ROADMAP.md 3.3: fresh 6s budget each round
        this.heatTier = BALL_HEAT_TIERS[0].id;
        this.heatColor = BALL_HEAT_TIERS[0].color;
        this.heatProgress = 0;
        this.heatIntensity = 0;
        this._cancelCharge();
        // ponytail: killStreak sadece yeni oyunda reset — FIRST BLOOD her round'da değil
        this._spectateTarget = null;
        // ponytail fix: ölü oyuncuları spawn noktasında dirilt
        if (!this.player.alive) { this.player.respawn(); this.audio.playCue('respawn'); }
        this.bots.forEach(b => { if (!b.alive) { b.alive = true; b.respawn(); } });
        this.remotePlayers.forEach(p => {
            if (p.queuedForNextRound) {
                p.alive = false;
                p.group.visible = false;
                return;
            }
            if (!p.alive) {
                p.alive = true;
                p.shield = 0;
                p.consecutiveMisses = 0;
                p._burnTimer = 0;
                this._applyRemoteStats(p);
                p.hp = p.maxHp;
                p.skillCooldowns = {};
                const spawn = this.arena.getPlayerSpawn(p.team);
                p.position.copy(spawn);
                p.group.position.copy(p.position).add(new THREE.Vector3(0, -1.2, 0));
                p.group.rotation.y = p.team === 'red' ? 0 : Math.PI;
                p.group.visible = true;
            }
        });
        // A knockout still sliding from the last round must not leak into this one.
        this._resetKnockouts?.();

        // First target
        const targets = this.guidedDrill.active ? [] : this.getAllTargets();
        if (targets.length && !fromNetwork) {
            // Match time, not an unowned wall-clock callback: pausing preserves
            // the opening, and a previous round can never retarget a new ball.
            this._openingServe = {
                remaining: 0.7,
                round: this.scoreboard.roundNum,
                scoreboard: this.scoreboard,
                ball: this.ball,
                target: this._pickOpeningTarget(targets)
            };
        }
        this.ui.showRoundBanner(this.scoreboard.roundNum, this.scoreboard.redScore, this.scoreboard.blueScore);
        // P2P: round start state'i tüm client'lara bildiriyoruz, böylece istemciler eşzamanlı başlar.
        if (this.network?.isHost) {
            this.network.broadcastRoundStart(this.snapshotState());
        }
        // After the round-start broadcast: a client's own respawn must not wipe the grant.
        if (!fromNetwork) this._grantUnderdogShield();
    }

    // A fresh profile's first offline match never opens on the player: the serve goes
    // to a bot, and the player's first incoming ball gets a longer reaction window
    // (_applyBeginnerIncomingAssist). Every other match keeps the random opening.
    _pickOpeningTarget(targets) {
        const pool = this._beginnerServeAssist ? targets.filter(target => target !== this.player) : targets;
        const from = pool.length ? pool : targets;
        return from[Math.floor(Math.random() * from.length)];
    }

    _applyBeginnerIncomingAssist(nextTarget) {
        if (!this._beginnerServeAssist || nextTarget !== this.player || this.network?.connected) return false;
        this._beginnerServeAssist = false;
        const distance = this.ball.position.distanceTo(this.player.position);
        const speed = openingServeSpeed(distance, this.ball.currentSpeed, BEGINNER_FIRST_INCOMING_ETA_SECONDS);
        if (!(speed < this.ball.currentSpeed)) return false;
        this.ball.currentSpeed = speed;
        this.ball.velocity.setLength(speed);
        return true;
    }

    _updateOpeningServe(dt) {
        const serve = this._openingServe;
        if (!serve) return false;
        if (serve.scoreboard !== this.scoreboard || serve.round !== this.scoreboard.roundNum
            || serve.ball !== this.ball || this.ball.targetPlayer || this.lastDeflector) {
            this._openingServe = null;
            return false;
        }
        if (this.ball.active && (!this.network?.connected || this.network?.isHost)) {
            if (this.state !== STATES.PLAYING || !Number.isFinite(dt) || dt <= 0) return false;
            serve.remaining = Math.max(0, serve.remaining - dt);
            if (serve.remaining > 1e-9) return false;
            this._openingServe = null;
            const targets = this.getAllTargets().filter(target => target.alive !== false);
            if (!targets.length) return false;
            const first = targets.includes(serve.target)
                ? serve.target : targets[Math.floor(Math.random() * targets.length)];
            const targetPosition = first.position?.distanceTo
                ? first.position
                : first.getPosition?.();
            if (targetPosition?.distanceTo) {
                const distance = this.ball.position.distanceTo(targetPosition);
                this.ball.currentSpeed = openingServeSpeed(distance, this.ball.currentSpeed);
            }
            this.ball.setTarget(first);
            this.ball.state = 'homing';
            return true;
        }
        this._openingServe = null;
        return false;
    }

    // Rebuild the arena as a different map (called from the lobby).
selectMap(mapId) {
    if (this.state !== STATES.LOBBY && this.state !== STATES.MENU) return;
    mapId = resolveMapId(mapId);
    if (this._rallyDuel) mapId = normalizeRallyDuelMap(mapId);
        if (this.arena.mapId === mapId) return;
        this.arena.rebuild(mapId);
        this.player.respawn();
        this.bots.forEach(b => b.respawn());
        this.ui.showMessage(t('match.arena', { name: this.arena.config.name }), 1400);
        if (this.network?.isHost) {
        this.network.broadcast({ type: 'mapChange', mapId });
    }
    this.onMapChange?.(mapId);
    }

    // Map banlama (LoL tarzı). Lobby'de her takım banlar.
    banMap(mapId) {
        if (this.bannedMaps.has(mapId)) {
            this.bannedMaps.delete(mapId);
        } else {
            this.bannedMaps.add(mapId);
        }
        return Array.from(this.bannedMaps);
    }

    // Banned olmayan map'lerden random seç (startGame sırasında).
    pickRandomMap() {
        const all = Object.keys(Arena.MAPS || {}).filter(id => !Arena.MAPS[id]?.hiddenFromRotation);
        const available = all.filter(id => !this.bannedMaps.has(id));
        if (!available.length) return this.arena.mapId;
        return available[Math.floor(Math.random() * available.length)];
    }

    // Oyun modu seç (lobby'den). Mutator'ları uygular.
selectMode(modeId) {
        if (this.state !== STATES.LOBBY && this.state !== STATES.MENU) return;
    applyMode(this, modeId);
    this.applyMatchModifier();
    if (this._rallyDuel) this.selectMap(normalizeRallyDuelMap(this.arena.mapId));
        this.ui.showMessage?.(t('match.mode', { name: this.mode.name }), 1400);
        if (this.network?.isHost) {
        this.network.broadcast({ type: 'modeChange', modeId: this.mode.id });
    }
    this.onModeChange?.(this.mode.id);
}

getSelectableMaps() {
    return this._rallyDuel
        ? [...RALLY_DUEL_MAPS]
        : Object.keys(Arena.MAPS).filter(id => !Arena.MAPS[id]?.hiddenFromRotation);
}

    // Emote göster (player veya bot için).
    showEmote(entity, emoteId) {
        // Players (local + remote humans) keep eye height in position.y; bots stand at 0.
        const playerLike = entity === this.player || (!entity?.isBotEntity && entity?.position?.y > 0.6);
        return this.emotes.show(entity, emoteId, playerLike ? { offsetY: PLAYER_EMOTE_OFFSET_Y } : undefined);
    }

    // ---- Cross-court rule (js/court-rules.js) --------------------------------------
    // -1/+1 = the half this team is confined to right now, 0 = free movement.
    getCourtConfinementSide(team) {
        if (this.state !== STATES.PLAYING && this.state !== STATES.COUNTDOWN
            && this.state !== STATES.ROUND_END) return 0;
        return confinementSideFor(team, {
            ffa: this._ffa === true,
            goalRush: this._goalRush === true,
            practice: this._practiceMode === true || this.guidedDrill?.active === true
                || this.arena?.config?.practiceOnly === true,
            allowCrossCourt: this.allowCrossCourt
        });
    }

    setAllowCrossCourt(value) {
        this.allowCrossCourt = normalizeAllowCrossCourt(value);
        return this.allowCrossCourt;
    }

    // ---- Spectators ----------------------------------------------------------------
    setLocalSpectator(enabled) {
        this.localSpectator = enabled === true;
        this.localSpectatorSeat = -1;
        if (!this.localSpectator) this.spectatorCrowd.setHidden(null);
        return this.localSpectator;
    }

    // Seat anchors for the live arena (map + court scale), cached until either changes.
    getSpectatorSeats() {
        const arena = this.arena;
        if (!arena?.config) return [];
        const key = `${arena.mapId}:${arena.courtWidth}:${arena.courtLength}`;
        if (this._spectatorSeatsKey !== key) {
            this._spectatorSeatsKey = key;
            this._spectatorSeats = computeSpectatorSeats({
                ...arena.config,
                courtWidth: arena.courtWidth,
                courtLength: arena.courtLength
            });
        }
        return this._spectatorSeats;
    }

    getSpectatorList() {
        return this.spectators.list();
    }

    getLocalSpectatorSeat() {
        return this.getSpectatorSeats()[this.localSpectatorSeat] || null;
    }

    _spectatorsChanged() {
        this.spectatorCrowd.sync(this.spectators.list(), this.getSpectatorSeats());
        this.onSpectatorsChanged?.(this.spectators.list());
    }

    // Host: admit a spectator (no team slot, no scoreboard row, not a target).
    addSpectator(playerId, name, peerId) {
        const entry = this.spectators.add(playerId, name, peerId, this.getSpectatorSeats());
        if (entry) this._spectatorsChanged();
        return entry;
    }

    removeSpectator(playerId) {
        const removed = this.spectators.remove(playerId);
        if (removed) this._spectatorsChanged();
        return removed;
    }

    // Host: validated seat hop request from a spectator transport.
    moveSpectatorSeat(playerId, seat) {
        const moved = this.spectators.move(playerId, seat, this.getSpectatorSeats());
        if (moved) this._spectatorsChanged();
        return moved;
    }

    // Client: mirror the host's list (lobbyState/welcome).
    applySpectatorList(list) {
        const clean = this.spectators.apply(list, this.getSpectatorSeats());
        const mine = clean.find(entry => entry.playerId === this.network?.playerId);
        if (this.localSpectator && mine) this.localSpectatorSeat = mine.seat;
        this._spectatorsChanged();
        return clean;
    }

    // Local spectator: hop to a neighbouring free seat (optimistic; host confirms).
    requestSpectatorSeatMove(direction) {
        if (!this.localSpectator) return -1;
        const seats = this.getSpectatorSeats();
        const myId = this.network?.playerId;
        const occupied = this.spectators.occupied(myId);
        const next = neighborSeat(seats, this.localSpectatorSeat, direction, occupied);
        if (next === this.localSpectatorSeat || next < 0) return this.localSpectatorSeat;
        this.localSpectatorSeat = next;
        const entry = this.spectators.get(myId);
        if (entry) entry.seat = next;
        this.spectatorCrowd.sync(this.spectators.list(), seats);
        this.network?.send?.({ type: 'spectatorSeat', seat: next });
        return next;
    }

    // ---- Emote wheel (players + spectators) ---------------------------------------
    // Who may hold the wheel open right now. Live players in play / the social hub;
    // joined spectators through the whole match (countdown, round end, celebration).
    canUseEmoteWheel() {
        if (this.localSpectator) {
            return [STATES.PLAYING, STATES.COUNTDOWN, STATES.ROUND_END, STATES.CELEBRATION].includes(this.state);
        }
        if (this.state === STATES.SOCIAL_HUB) return true;
        return this.state === STATES.PLAYING && this.player?.alive !== false;
    }

    // Client-side spam guard (the host also rate-limits every transport).
    _claimLocalEmote(emoteId) {
        if (!isEmoteId(emoteId)) return false;
        const now = performance.now();
        if (now - (this._lastLocalEmoteAt ?? -Infinity) < LOCAL_EMOTE_COOLDOWN_MS) {
            this.ui?.showMessage?.(t('match.emoteCooldown'), 700);
            return false;
        }
        this._lastLocalEmoteAt = now;
        const emote = getEmote(emoteId);
        // First person never sees the sprite above its own head: confirm on the HUD.
        this.ui?.showMessage?.(`${emote.emoji} ${emote.text}`, 900);
        return true;
    }

    _sendEmotePacket(emoteId) {
        if (!this.network?.connected) return;
        if (this.network.isHost) this.network.broadcast({ type: 'emote', playerId: this.network.playerId, emote: emoteId });
        else this.network.send({ type: 'emote', emote: emoteId });
    }

    // Local player emote: shown locally by the caller (main.openEmoteWheel), sent to
    // everyone else here. Returns false when rate-limited so nothing is shown.
    sendPlayerEmote(emoteId) {
        if (this.localSpectator || !this._claimLocalEmote(emoteId)) return false;
        this._sendEmotePacket(emoteId);
        return true;
    }

    // Team call from the wheel or F1-F4. Same packet, relay and rate limit as an emote,
    // but only teammates see and hear it (_showCallout), each in their own language.
    sendCallout(id) {
        if (!getEmote(id)?.team || this._ffa || this.state !== STATES.PLAYING || this.player?.alive === false) return false;
        if (this.localSpectator || !this._claimLocalEmote(id)) return false;
        this._showCallout(this.playerName, id);
        this._sendEmotePacket(id);
        return true;
    }

    _showCallout(name, id) {
        const call = getEmote(id);
        if (!this.addChatMessage(name, `${call.emoji} ${call.text}`)) return; // muted
        this.audio?.playVoicePing?.(id);
    }

    // Local spectator: emote from the stands (host rate-limits + rebroadcasts).
    sendSpectatorEmote(emoteId) {
        if (!this.localSpectator || !this._claimLocalEmote(emoteId)) return false;
        this.showSpectatorEmote(this.network?.playerId, emoteId);
        this._sendEmotePacket(emoteId);
        return true;
    }

    // Network emote from anyone else: a seated fan or a player on the court.
    showNetworkEmote(playerId, emoteId) {
        if (!isEmoteId(emoteId) || !playerId || playerId === this.network?.playerId) return false;
        const teamCall = getEmote(emoteId).team === true;
        if (this.spectators.has(playerId)) return !teamCall && this.showSpectatorEmote(playerId, emoteId);
        const player = this.remotePlayers.get(playerId);
        if (!player || player.isBotEntity || player.queuedForNextRound || player.alive === false) return false;
        if (teamCall) {
            if (this._ffa) return false;
            // true for an enemy caller too: the host must still relay it to that team.
            if (player.team !== this.player.team) return true;
            this._showCallout(player.name, emoteId);
        }
        // Remote players carry eye height in position.y (the rig stands 1.2 lower).
        return this.emotes.show(player, emoteId, { offsetY: PLAYER_EMOTE_OFFSET_Y });
    }

    // Everyone: an emote above a seated avatar. A fan emoting right after a big
    // play (elimination) whips the whole crowd up.
    showSpectatorEmote(playerId, emoteId) {
        if (!isEmoteId(emoteId) || !this.spectators.has(playerId)) return false;
        const entity = this.spectatorCrowd.entityFor(playerId);
        if (entity) this.emotes.show(entity, emoteId);
        this.spectatorCrowd.hop(playerId);
        const now = performance.now();
        if (now - this._lastBigPlayAt < 3500 && now - this._crowdHypeAt > 6000) {
            this._crowdHypeAt = now;
            this.spectatorCrowd.cheer();
            this.ui?.showMessage?.(t('match.crowdWild'), 1400);
        }
        return true;
    }

    _onCrowdBigPlay() {
        this._lastBigPlayAt = performance.now();
        if (this.spectators.size) this.spectatorCrowd.cheer();
    }

    // Per frame, before any hit-stop early return: court rule, crowd, emotes and the
    // local-spectator invariant (a spectator's own player is never alive/simulated).
    _updateSpectatorLayer(dt) {
        this.player.courtSide = this.localSpectator ? 0 : this.getCourtConfinementSide(this.player.team);
        const seats = this.getSpectatorSeats();
        if (seats !== this._crowdSeats) {
            this._crowdSeats = seats;
            if (this.network?.isHost && this.spectators.reseat(seats)) this._spectatorsChanged();
            else this.spectatorCrowd.sync(this.spectators.list(), seats);
        }
        this.spectatorCrowd.update(dt);
        this.emotes.update(dt);
        if (this.localSpectator) {
            if (this.player.alive !== false) {
                this.player.alive = false;
                this.player.hp = 0;
                this.player.setHandTemporarilyVisible?.(false);
            }
            // startGame() lists the local player; a spectator is not a player.
            if (this.scoreboard?.players?.get?.(this.playerName)?.isYou) this.scoreboard.removePlayer(this.playerName);
        }
    }

    getAllTargets() {
        return [this.player, ...this.bots, ...this.remotePlayers.values()]
            .filter(p => !p.queuedForNextRound);
    }

    setMatchModifier(modifier = 'none') {
        if (this.state !== STATES.LOBBY && this.state !== STATES.MENU) return false;
        const ffaModifier = ['ffa_sudden', 'ffa_double'].includes(modifier);
        this.matchModifier = ['none', 'lowgrav', 'pinball', 'night', 'ffa_sudden', 'ffa_double'].includes(modifier)
            && (!ffaModifier || this._ffa) ? modifier : 'none';
        this.applyMatchModifier();
        this.ui.showMessage?.(t('match.modifier', { name: this.matchModifier === 'none' ? t('match.modifierNone') : this.matchModifier }), 1400);
        return true;
    }

    applyMatchModifier() {
        const modifier = this.matchModifier || 'none';
        this.ball._ffaSpeedMultiplier = modifier === 'ffa_sudden' && this._ffa ? 1.3 : 1;
        this._ffaOpeningDouble = modifier === 'ffa_double' && this._ffa;
        if (modifier === 'lowgrav') { this.player.gravity = -7; this.player.jumpForce = 12; }
        if (modifier === 'pinball') this.ball._pinballBounce = true;
        if (modifier === 'night') this.renderer?.setClearColor?.(0x03101f, 1);
    }

    getAliveTeammates(team = this.player.team) {
        return this.getAllTargets().filter(p => p !== this.player && p.alive && p.team === team);
    }

    _claimOpeningOwner(entity) {
        if (this._openingOwner || !entity) return false;
        this._openingOwner = entity;
        return true;
    }

    shouldQueueLateJoin() {
        return isLiveJoinState(this.state);
    }

    queueRemoteForNextRound(playerId) {
        const p = this.remotePlayers.get(playerId);
        if (!p) return null;
        const queued = queueForNextRound(p, {
            team: p.team,
            round: this.scoreboard.roundNum + 1
        });
        const stats = this.scoreboard.players.get(p.name);
        if (stats) Object.assign(stats, { queuedForNextRound: true, pendingTeam: queued.team });
        return queued;
    }

    selectQueuedRemoteTeam(playerId, team) {
        const p = this.remotePlayers.get(playerId);
        if (!selectQueuedTeam(p, team)) return false;
        const stats = this.scoreboard.players.get(p.name);
        if (stats) stats.pendingTeam = team;
        return true;
    }

    selectQueuedLocalTeam(team) {
        if (!selectQueuedTeam(this.player, team)) return false;
        const stats = this.scoreboard.players.get(this.playerName);
        if (stats) stats.pendingTeam = team;
        this.network?.send?.({ type: 'lateJoinTeam', team });
        const label = t(team === 'blue' ? 'hud.blueCaps' : 'hud.redCaps');
        const status = document.getElementById('late-join-status');
        if (status) status.textContent = t('lobby.spectatingNext', { team: label });
        this.ui.showMessage?.(t('toast.teamNextRound', { team: label }), 1600);
        return true;
    }

    activateQueuedPlayers() {
        if (!this.network?.isHost) return;
        this._joinedTeams = [];
        this.remotePlayers.forEach(p => {
            if (!activateQueuedEntity(p)) return;
            this._joinedTeams.push(p.team);
            const stats = this.scoreboard.players.get(p.name);
            if (stats) Object.assign(stats, {
                team: p.team,
                queuedForNextRound: false,
                pendingTeam: null
            });
            this.broadcastSystemMessage(`${p.name} joined ${p.team.toUpperCase()}.`);
        });
    }

    broadcastSystemMessage(text) {
        if (this.network?.connected && !this.network.isHost) return;
        this.addChatMessage('SERVER', text);
        if (this.network?.isHost) this.network.broadcast({ type: 'systemChat', text });
    }

addRemotePlayer(playerId, name = 'Player', team, avatarDataUrl = null, peerId = playerId, avatarModel = 'classic') {
        if (!playerId || playerId === this.network?.playerId || peerId === this.network?.peer?.id) return null;
        const safeAvatarModel = normalizeAvatarModel(avatarModel);
        let p = this.remotePlayers.get(playerId);
        if (p) {
            p.peerId = peerId;
            // Model metadata arrives through join/welcome/lobby roster state only,
            // never the 30Hz position path.
            if (avatarDataUrl && (p.avatar !== avatarDataUrl || p.avatarModel !== safeAvatarModel)) {
                p.avatar = avatarDataUrl;
                p.avatarModel = safeAvatarModel;
                if (p.setAvatarTexture) p.setAvatarTexture(avatarDataUrl);
            }
            return p;
        }
    if (this._rallyDuel) {
        const activeHumans = [...this.remotePlayers.values()]
            .filter(player => !player.queuedForNextRound && !player.isBotEntity);
        if (activeHumans.length >= 1) return null;
    }
        const seatedByHost = !team;
        team = team || joinTeam(this.getPlayerList());
        p = this._createRemotePlayer(playerId, name, team, avatarDataUrl, safeAvatarModel);
        p.playerId = playerId;
        p.peerId = peerId;
        this.remotePlayers.set(playerId, p);
        this.scoreboard.addPlayer(name, team, { peerId });
        // Mid-match joiners take the seat when their first round starts.
        if (seatedByHost && this.state === STATES.LOBBY) this._yieldBotSeat(team);
        this.updateLobbyUI?.();
        return p;
    }

    // Host: a human joined `team`; one of its bots leaves if that side is now bigger.
    _yieldBotSeat(team) {
        if (this._ffa || !this.network?.isHost) return false;
        const counts = teamCounts(this.getPlayerList());
        const bot = this.bots.findLast(b => b.team === team);
        if (!bot || counts[team] <= counts[otherTeam(team)]) return false;
        this.removeBotByName(bot.name);
        return true;
    }

    // Host: the last opponent left. A bot takes the side over so the match (or the
    // rematch) still has someone to play against.
    // A live round ends first; _fillSeats seats the bot when the next one starts.
    fillEmptySide() {
        if (this._ffa || this._rallyDuel || !this.network?.isHost) return;
        if (this.shouldQueueLateJoin() && !this.competitiveRules) return;
        const counts = teamCounts(this.getPlayerList());
        for (const team of ['red', 'blue']) if (!counts[team]) this.addBot(team);
    }

    removeRemotePlayer(playerId) {
        const p = this.remotePlayers.get(playerId);
        if (!p) return;
        Object.values(p._avatarPartTextures || {}).forEach(texture => texture.dispose?.());
        if (p.cosmeticsRoot) {
            p.group.remove(p.cosmeticsRoot);
            disposeObject3D(p.cosmeticsRoot);
            p.cosmeticsRoot = null;
        }
        // Cosmetics that rode a rig socket live outside cosmeticsRoot — dispose them too.
        for (const model of p._rigCosmetics || []) disposeObject3D(model);
        p._rigCosmetics = null;
        disposeObject3D(p.knifeGroup);
        p.targetOutline?.userData.dispose?.();
        p.rig?.dispose();
        this.renderer.scene.remove(p.group);
        this.scoreboard.removePlayer(p.name);
        this.remotePlayers.delete(playerId);
        if (this.network?.isHost && !p.isBotEntity && !p.queuedForNextRound && this.shouldQueueLateJoin()) {
            (this._openSeats ??= []).push(p.team);
            this._playerLeft = true;
            p.alive = false; // frees the ball (_retargetOrphanBall)
        }
        // ponytail: clear per-player streak timer on disconnect to avoid leak
        if (this._killStreakTimers.has(playerId)) {
            clearTimeout(this._killStreakTimers.get(playerId));
            this._killStreakTimers.delete(playerId);
        }
        this._killStreaks?.delete(playerId);
        this.updateLobbyUI?.();
    }

    // ponytail: canonical procedural rig replaces the old hand-built box mesh
    // (WARBALL_IO_PLAN.md section 3.2). group stays the scene-attached container
    // so interpolation/rotation/visibility code elsewhere is untouched.
    _createRemotePlayer(peerId, name, team, avatarDataUrl, avatarModel = 'classic') {
        const group = new THREE.Group();
        const color = team === 'red' ? 0xcc3333 : 0x3355cc;

        const rig = createCharacterRig({ characterId: 'rally', team });
        group.add(rig.root);

        // Avatar texture for head (Minecraft-style) — rig.setHeadTexture owns the head mesh/material.

        // Knife — parented to the rig's hand socket instead of a standalone arm mesh.
        const knifeGroup = createKnifeModel(KNIVES.training);
        knifeGroup.scale.setScalar(0.72);
        knifeGroup.position.set(0, -0.02, -0.1);
        knifeGroup.rotation.set(-0.3, 0, -0.15);
        rig.sockets.handR.add(knifeGroup);

        // Name label
        const labelTex = this._makeNameLabelTexture(name, team === 'red' ? 0xff5577 : 0x55aaff);
        const labelMat = new THREE.SpriteMaterial({ map: labelTex, transparent: true, depthTest: true });
        const labelSprite = new THREE.Sprite(labelMat);
        labelSprite.position.y = 2.7;
        labelSprite.scale.set(1.6, 0.45, 1);
        group.add(labelSprite);

        // Target outline — bright red silhouette traced from the rig's own meshes,
        // pulses when this player is the ball's target. See js/renderer.js#createTargetOutline.
        const targetOutline = this.renderer.createTargetOutline([rig.enableBatch(group).body]);

        this.renderer.scene.add(group);
        const animator = createCharacterAnimator(rig);
        const p = {
            peerId, name, team, group, rig, animator,
            playerId: peerId,
            knifeGroup,
            targetOutline,
            _outlineActive: false, _teamColor: color,
            setTargetOutline(show) {
                this.targetOutline?.userData.setVisible?.(show);
                this._outlineActive = show;
            },
            position: this.arena.getPlayerSpawn(team).clone(),
            // Interpolasyon için: snapshotlar arasında lerp. prevPos → targetPos.
            prevPos: this.arena.getPlayerSpawn(team).clone(),
            targetPos: this.arena.getPlayerSpawn(team).clone(),
            interpAlpha: 1,
            velocity: new THREE.Vector3(), radius: 0.7, alive: true,
            hp: 100, maxHp: 100, shield: 0, consecutiveMisses: 0,
            skillCooldowns: {},
            runeBonuses: {}, deflectPower: 1, passive: 'none', totalDamageDealt: 0,
            attacking: false, attackTimer: 0, aimDir: new THREE.Vector3(0, 0, -1),
            labelSprite, avatar: avatarDataUrl || null, avatarModel: normalizeAvatarModel(avatarModel),
            // ponytail: locomotion facts derived from position deltas (invokeRemoteSnapshots),
            // never sent over the network. Reused object — 0 alloc/frame.
            _animFalling: false,
            _animFacts: { speed: 0, grounded: true, verticalSpeed: 0, alive: true, aim: 0, strafe: 0 },
            _defenseIntent: 'none', _defenseStrafe: 0, _botSyncAttacking: false, _botSyncTelegraphed: false,
            // G6 knockout/flinch presentation scalars (Game._updateKnockouts).
            _koActive: false, _koTime: 0, _koDirX: 0, _koDirZ: 0, _koBaseX: 0, _koBaseZ: 0,
            _koOffsetX: 0, _koOffsetZ: 0, _koScale0: 1, _koProxy: true, _koPose: null,
            _flinchTime: -1, _flinchDirX: 0, _flinchDirZ: 0, _bodyFxListed: false,
            getPosition() { return this.position.clone(); },
            // Synced y is the sender's Player.position.y (eye = feet + 1.7, see
            // main.js sendPosition); host bot dummies (isBotEntity) carry feet y.
            getFeetY() { return this.isBotEntity ? this.position.y : this.position.y - 1.7; },
            getAimDirection() { return this.aimDir.clone(); },
            isAttacking() { return this.attacking; },
            setKnifeStyle(style = KNIVES.training) {
                const nextKnife = createKnifeModel(style);
                nextKnife.scale.setScalar(0.72);
                nextKnife.position.copy(this.knifeGroup ? this.knifeGroup.position : new THREE.Vector3(0, -0.02, -0.1));
                nextKnife.rotation.set(-0.3, 0, -0.15);
                disposeObject3D(this.knifeGroup);
                this.knifeGroup = nextKnife;
                this.rig.sockets.handR.add(nextKnife);
                this.rig.invalidateBatch();
            },
            recordDamageDealt(amount) { this.totalDamageDealt += amount; },
            onMissDeflect() { this.consecutiveMisses++; },
            onSuccessfulDeflect() { this.consecutiveMisses = 0; },
            drawHpBar() {},
            // Same resistance + shield absorption as Player/Bot takeDamage.
            takeDamage(amount) {
                const resist = (this.runeBonuses?.dmgResist || 0) + (this.passive === 'damage_reduc' ? 0.2 : 0);
                amount = Math.max(1, Math.round(amount * (1 - resist)));
                if (this.shield > 0) {
                    const absorbed = Math.min(this.shield, amount);
                    this.shield -= absorbed;
                    amount -= absorbed;
                }
                this.hp = Math.max(0, this.hp - amount);
                this.animator?.play('hit');
                return this.hp <= 0;
            },
            revive() { this.alive = true; this.hp = this.maxHp; this.shield = 0; this.consecutiveMisses = 0; this.skillCooldowns = {}; this.group.visible = true; },
            setTeam(nextTeam) {
                this.team = nextTeam;
                this._teamColor = nextTeam === 'red' ? 0xcc3333 : 0x3355cc;
                // ponytail: avatar colors (if any) win over team recolor — the rig
                // itself latches this (see character-rig.js setPartColors/setTeam).
                this.rig?.setTeam(nextTeam);
            },
            // Update head texture when avatar changes (mesh sync)
            setAvatarTexture(dataUrl) {
                this.avatar = dataUrl || null;
                if (!this.rig) return;
                const token = (this._avatarTextureToken || 0) + 1;
                this._avatarTextureToken = token;
                if (dataUrl) {
                    const img = new Image();
                    img.onload = () => {
                        if (this._avatarTextureToken !== token || this.avatar !== dataUrl) return;
                        const tex = new THREE.Texture(img);
                        tex.magFilter = THREE.NearestFilter;
                        tex.minFilter = THREE.NearestFilter;
                        tex.needsUpdate = true;
                        if (img.naturalWidth === 64 && img.naturalHeight === 64) {
                            this.rig.setAvatarAtlasTexture(tex, this.avatarModel);
                        } else {
                            tex.image = _avatarFace(img);
                            this.rig.setHeadTexture(tex);
                            _applyAvatarColors(img, this, this._teamColor);
                        }
                    };
                    img.src = dataUrl;
                } else {
                    this.rig.setAvatarAtlasTexture(null);
                    this.rig.setHeadTexture(null);
                    this.rig.setPartColors(null);
                }
            }
        };
        if (avatarDataUrl) p.setAvatarTexture(avatarDataUrl);
        applyEntityCosmetics(p, null);
        group.position.copy(p.position).add(new THREE.Vector3(0, -1.2, 0));
        return p;
    }

    getBodyZone(ballPos, playerPos, playerHeight = 1.7) {
        const bottom = playerPos.y - playerHeight;
        const relativeY = (ballPos.y - bottom) / playerHeight;
        if (relativeY > 0.8) return { zone: 'head', multiplier: 2.0, label: 'HEAD' };
        if (relativeY > 0.5) return { zone: 'chest', multiplier: 1.5, label: 'CHEST' };
        if (relativeY > 0.2) return { zone: 'body', multiplier: 1.0, label: 'BODY' };
        return { zone: 'legs', multiplier: 0.8, label: 'LEGS' };
    }

    getDamageFalloff(distance) {
        if (distance < 5) return 1.0;
        if (distance < 15) return 0.8;
        if (distance < 30) return 0.6;
        return 0.5;
    }

    _fireRocket(owner, position, direction, visualOnly = false) {
        const dir = direction.clone().normalize();
        const mesh = createRocketProjectileModel(owner?.team || 'red');
        mesh.position.copy(position).addScaledVector(dir, 1.15);
        mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, -1), dir);
        this.renderer.scene.add(mesh);
        this.rockets.push({
            mesh,
            position: mesh.position.clone(),
            previous: mesh.position.clone(),
            velocity: dir.multiplyScalar(31),
            owner,
            team: owner?.team || 'red',
            life: 3.2,
            visualOnly
        });
        this.audio?.playSfx?.('rocket_fire', 0.72);
        this.juice?.shake?.(0.08);
        return mesh;
    }

    _explodeRocket(rocket) {
        const origin = rocket.position.clone();
        this.juice?.burst?.(origin, 0xff8a35, 30, 18);
        this.juice?.shockwave?.(origin, 0xffaa44);
        this.juice?.shake?.(0.35);
        // One impact: the recorded blast when it plays, otherwise the synth (never both).
        if (!this.audio?.playSfx?.('tf2_explosion', 0.55)) this.audio?.playExplosion?.();
        if (!rocket.visualOnly && this.network?.isHost) {
            this.network.broadcastSkillEffect('soldier_rocket_explode', null, null, {
                x: origin.x, y: origin.y, z: origin.z
            });
        }

        if (!rocket.visualOnly && (!this.network?.connected || this.network?.isHost)) {
            // Soldier rockets are a self-movement tool, never an attack.
            const owner = rocket.owner;
            if (owner?.alive) {
                const ownerPos = owner.getPosition();
                const distance = ownerPos.distanceTo(origin);
                if (distance <= 6.2) {
                    const strength = Math.max(0.25, 1 - distance / 7);
                    if (owner.applyRocketImpulse) owner.applyRocketImpulse(origin, strength);
                    else {
                        const away = owner.position.clone().sub(origin).setY(0);
                        if (away.lengthSq() > 0.001) owner.position.addScaledVector(away.normalize(), 1.7 * strength);
                    }
                    this.onRocketJump?.({ strength, origin });
                }
            }
        }
        disposeObject3D(rocket.mesh);
    }

    _clearRockets() {
        for (const rocket of this.rockets) disposeObject3D(rocket.mesh);
        this.rockets.length = 0;
    }

    _updateRockets(dt) {
        if (!this.rockets.length) return;
        const bounds = this.arena.bounds;
        for (let i = this.rockets.length - 1; i >= 0; i--) {
            const rocket = this.rockets[i];
            rocket.life -= dt;
            rocket.previous.copy(rocket.position);
            rocket.position.addScaledVector(rocket.velocity, dt);
            rocket.mesh.position.copy(rocket.position);
            rocket.mesh.rotateZ(dt * 4);
            const flame = rocket.mesh.userData.flame;
            if (flame) flame.scale.setScalar(0.82 + Math.random() * 0.38);

            let hit = rocket.life <= 0
                || rocket.position.x < bounds.minX || rocket.position.x > bounds.maxX
                || rocket.position.z < bounds.minZ || rocket.position.z > bounds.maxZ
                || rocket.position.y < 0.25
                || rocket.position.y > (this.arena.ceilingHeight || bounds.maxY || 30);
            if (!hit) {
                hit = this.arena.collidables?.some(item =>
                    rocket.position.distanceToSquared(item.pos) <= (item.radius + 0.2) ** 2
                ) || false;
            }
            if (!hit) continue;
            this._explodeRocket(rocket);
            this.rockets.splice(i, 1);
        }
    }

    updateMapHazards(dt) {
        if (this.network?.connected && !this.network?.isHost) {
            // Damage is the host's; the drag on your own movement is yours.
            this.player._hazardMoveMul = this.arena.getHazardAt?.(this.player.position)?.slow || 1;
            return;
        }
        let eliminated = this._playerLeft === true; // a leaver may have been the last one of a side
        this._playerLeft = false;
        for (const player of this.getAllTargets()) {
            if (!player?.alive) continue;
            // hp <= 0: secondary damage (burn DOT, thorns) only lowers HP and discards the
            // lethal flag; this host-authoritative sweep resolves those deaths.
            if (player.hp <= 0 || isFallDeathPosition(player.getPosition(), this.arena.config)) {
                this._killByEnvironment(player);
                eliminated = true;
                continue;
            }
            // Map-pack hazards chip and knock back but never eliminate (one-hit modes: knockback only).
            // A remote body stands where its owner was a moment ago: judge it against the
            // hazard phase of that moment, or stepping out in time still burns.
            const poseLag = player._interp?.lastRenderTime ? (this.network.hostNow() - player._interp.lastRenderTime) / 1000 : 0;
            const dynamicDamage = Math.min(this.arena.dynamics?.hazardDamage(player, poseLag) || 0, (player.hp || 0) - 1);
            if (dynamicDamage > 0 && this._applyHazardDamage(player, dynamicDamage)) {
                eliminated = true;
                continue;
            }
            if (this._zoneTick(player, dt)) {
                eliminated = true;
                continue;
            }
            const hazard = this.arena.getHazardAt?.(player.getPosition());
            player._hazardMoveMul = hazard?.slow || 1;
            if (hazard?.kind !== 'lava') {
                player._hazardDamageTimer = 0;
                continue;
            }

            player._hazardDamageTimer = (player._hazardDamageTimer || 0) - dt;
            if (player._hazardDamageTimer > 0) continue;
            player._hazardDamageTimer = 0.5;
            if (player === this.player) this.ui.showMessage?.(t('match.lava'), 500);
            if (this._applyHazardDamage(player, hazard.damage)) eliminated = true;
        }
        if (eliminated && this._checkTeamElimination()) {
            this.setState(STATES.ROUND_END);
            this.roundRestartTimer = this.roundRestartDelay;
        }
    }

    // --- Round pressure (js/round-pressure.js): stall breaker for casual rounds ---
    _roundPressureEnabled() {
        return !this._powerUpsDisabled && !this._practiceMode && !this.guidedDrill?.active
            && !PRESSURE_EXCLUDED_MODES.includes(this.mode?.id);
    }

    _resetRoundPressure() {
        this._roundElapsed = 0;
        this._pressurePhase = 'calm';
        this._zoneInfo = null;
        if (this._zoneMesh) this._zoneMesh.visible = false;
        for (const bot of this.bots || []) bot.seekTarget = null;
    }

    // Runs on host and clients: each advances its own round clock (clients restart
    // it on roundStart, so they lag by one-way latency). Only the host announces,
    // floors the ball speed and (in updateMapHazards) damages.
    _updateRoundPressure(dt) {
        if (!this._roundPressureEnabled()) {
            if (this._zoneInfo) this._resetRoundPressure();
            return;
        }
        this._roundElapsed = (this._roundElapsed || 0) + dt;
        const elapsed = this._roundElapsed;
        const phase = pressurePhase(elapsed);
        const authoritative = !this.network?.connected || this.network.isHost;
        if (phase !== this._pressurePhase) {
            this._pressurePhase = phase;
            if (authoritative) {
                if (phase === 'pressure') this.announce(t('match.pressure'), null, 0, 2200);
                if (phase === 'zone') this.announce(t('match.zoneClosing'), null, 0, 2500);
            }
        }
        if (phase === 'calm') return;
        const ball = this.ball;
        if (authoritative && ball?.active && !this._overtime) {
            const floor = ball.baseSpeed * pressureBallMul(elapsed) * (ball.skinConfig?.speedBonus || 1);
            if (ball.currentSpeed < floor) ball.currentSpeed = floor;
        }
        if (phase !== 'zone') return;
        const b = this.arena.bounds;
        const cx = (b.minX + b.maxX) / 2;
        const cz = (b.minZ + b.maxZ) / 2;
        const radius = zoneRadius(elapsed, Math.hypot(b.maxX - b.minX, b.maxZ - b.minZ) / 2);
        this._zoneInfo = { cx, cz, radius };
        this._drawZone(cx, cz, radius);
        if (this.player?.alive) {
            const p = this.player.getPosition();
            const outside = isOutsideZone(p.x, p.z, cx, cz, radius);
            if (outside && !(this._zoneWarnedAt > performance.now() - 1500)) {
                this._zoneWarnedAt = performance.now();
                this.ui.showMessage?.(t('match.outsideZone'), 1200);
            }
        }
    }

    // Two meshes (floor band + translucent wall), unit radius, scaled per frame.
    _drawZone(cx, cz, radius) {
        if (!this._zoneMesh) {
            const group = new THREE.Group();
            const band = new THREE.Mesh(
                new THREE.RingGeometry(0.97, 1, 64),
                new THREE.MeshBasicMaterial({ color: 0xff3355, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false })
            );
            band.rotation.x = -Math.PI / 2;
            band.position.y = 0.06;
            const wall = new THREE.Mesh(
                new THREE.CylinderGeometry(1, 1, 7, 64, 1, true),
                new THREE.MeshBasicMaterial({ color: 0xff3355, transparent: true, opacity: 0.16, side: THREE.DoubleSide, depthWrite: false })
            );
            wall.position.y = 3.5;
            group.add(band, wall);
            group.renderOrder = 5;
            this.renderer.scene.add(group);
            this._zoneMesh = group;
        }
        this._zoneMesh.visible = true;
        this._zoneMesh.position.set(cx, 0, cz);
        this._zoneMesh.scale.set(radius, 1, radius);
    }

    // Host: chip damage outside the safe circle. True when it killed.
    _zoneTick(player, dt) {
        const zone = this._zoneInfo;
        if (!zone) return false;
        const p = player.getPosition();
        if (!isOutsideZone(p.x, p.z, zone.cx, zone.cz, zone.radius)) {
            player._zoneTickTimer = 0;
            return false;
        }
        player._zoneTickTimer = (player._zoneTickTimer || 0) + dt;
        if (player._zoneTickTimer < ROUND_PRESSURE.tickSeconds) return false;
        player._zoneTickTimer = 0;
        return this._applyHazardDamage(player, ROUND_PRESSURE.tickDamage);
    }

    // Host/offline: a team down by 2+ rounds starts the round with a shield
    // (same grant path as the shield pickup). Never stacks on an existing shield.
    _grantUnderdogShield() {
        if (this.network?.connected && !this.network.isHost) return;
        if (this._ffa || !this._roundPressureEnabled()) return;
        const team = underdogTeam(this.scoreboard.redScore, this.scoreboard.blueScore);
        if (!team) return;
        const type = POWERUP_TYPES.find(candidate => candidate.id === 'shield');
        let granted = 0;
        for (const entity of this.getAllTargets()) {
            if (!entity?.alive || entity.team !== team || (entity.shield || 0) > 0) continue;
            granted++;
            if (entity === this.player) {
                this.applyPowerUpEffect(entity, type);
                if (this.network?.isHost) this._broadcastPowerUpGrant(this.network.playerId, type);
                continue;
            }
            this._applyAuthoritativeRemotePowerUp(entity, type);
            const playerId = [...this.remotePlayers].find(([, remote]) => remote === entity)?.[0]
                || (this.bots.includes(entity) ? `bot:${entity.name}` : null);
            if (playerId) this.network?.broadcast({ type: 'powerUpGranted', playerId, powerUpType: 'shield' });
        }
        if (granted) this.announce(t('match.underdog', { team: t(team === 'blue' ? 'hud.blueCaps' : 'hud.redCaps') }), null, 0, 2200);
    }

    // Host-side map hazard hit (lava, map-pack hazards). True when it killed.
    _applyHazardDamage(player, damage) {
        const lethal = player.takeDamage(damage);
        player.drawHpBar?.();
        if (!lethal) return false;
        this._killByEnvironment(player);
        return true;
    }

    // Host/offline: a death no ball caused (hazard, zone, burn, fall, hot potato).
    _killByEnvironment(player) {
        const position = player.getPosition();
        player.die?.();
        player.hp = 0;
        player.alive = false;
        if (player !== this.player && player.group) player.group.visible = false;
        const name = player.name || this.playerName;
        this.scoreboard.recordDeath(name);
        this.spawnDeathExplosion(position, player.team);
        if (!this.network?.isHost) return;
        // Without this packet guests kept playing a body the host had already buried.
        const [playerId, peerId] = player === this.player
            ? [this.network.playerId, this.network.peer?.id]
            : [player.playerId, player.peerId];
        this.network.broadcast({
            type: 'playerHit', victimName: name,
            ...(playerId ? { victimPlayerId: playerId, victimPeerId: peerId } : {}),
            hp: 0, alive: false, lethal: true, dmg: 0, environment: true, vs: this._vitalsSeq
        });
    }

    // Host: per-second effects the local player and bots tick on themselves (burn, the
    // Guardian shield) — a remote human's body is simulated here only as a proxy.
    _tickRemoteStatus(dt) {
        for (const p of this.remotePlayers.values()) {
            if (p.isBotEntity || p.queuedForNextRound) continue;
            if (!p.alive) {
                // Goal Rush brings people back mid-round (Player.update does it for the host's
                // own player); a guest stayed dead here while playing on at home.
                p._deadFor = (p._deadFor || 0) + dt;
                if (this._goalRush && p._deadFor >= 2) p.revive();
                continue;
            }
            p._deadFor = 0;
            if (p.passive === 'shield_regen') {
                p._shieldRegenTimer = (p._shieldRegenTimer || 0) + dt;
                if (p._shieldRegenTimer >= 3) {
                    p._shieldRegenTimer = 0;
                    p.shield = Math.min((p.shield || 0) + 5, p.maxHp * 0.5);
                }
            }
            if (!(p._burnTimer > 0)) continue;
            p._burnTimer -= dt;
            p._burnTickTimer = (p._burnTickTimer || 0) + dt;
            if (p._burnTickTimer >= 1) {
                p._burnTickTimer = 0;
                p.takeDamage(5); // a lethal tick is resolved by updateMapHazards
            }
        }
    }

    // --- Vitals: the host's word on hp / max hp / shield / alive and the round clock ---
    // Sent on change (≤ 20 Hz) and once a second. Hit packets drive the presentation;
    // this keeps every screen's numbers true whatever changed them.
    _vitalsSnapshot() {
        const row = (id, e) => [id, e.hp, e.maxHp, e.shield || 0, e.alive !== false];
        const players = this.bots.map(bot => row(`bot:${bot.name}`, bot));
        if (!this.localSpectator) players.unshift(row(this.network?.playerId || 'local', this.player));
        for (const [id, p] of this.remotePlayers) if (!p.queuedForNextRound) players.push(row(id, p));
        return { round: this.scoreboard.roundNum, elapsed: this._roundElapsed || 0, players };
    }

    _publishVitals(dt) {
        if (!this.network?.connected || !this.network.isHost
            || (this.state !== STATES.PLAYING && this.state !== STATES.ROUND_END)) return;
        this._vitalsAge = (this._vitalsAge || 0) + dt;
        if (this._vitalsAge < 0.05) return;
        const vitals = this._vitalsSnapshot();
        const signature = `${vitals.round}${JSON.stringify(vitals.players)}`;
        if (signature === this._vitalsSignature && this._vitalsAge < 1) return;
        this._vitalsAge = 0;
        this._vitalsSignature = signature;
        this._vitalsSeq = ((this._vitalsSeq || 0) + 1) & 0xffff;
        this.network.broadcast({ type: 'vitals', seq: this._vitalsSeq, ...vitals });
    }

    // Client. The channel is unordered: seq drops stale packets, and one that overtook its
    // own roundStart waits in _vitals for startRoundFromNetwork.
    applyVitals(data) {
        if (this.network?.isHost || !data) return;
        if (data.seq !== undefined) {
            if (this._vitalsSeq !== undefined && !isNewerSequence(data.seq, this._vitalsSeq)) return;
            this._vitalsSeq = data.seq;
        }
        this._vitals = data;
        if (data.round !== this.scoreboard.roundNum
            || (this.state !== STATES.PLAYING && this.state !== STATES.ROUND_END)) return;
        const elapsed = data.elapsed + (this.network?.getPing?.() || 0) / 2000;
        if (this.state === STATES.PLAYING && Math.abs(elapsed - (this._roundElapsed || 0)) > 0.15) this._roundElapsed = elapsed;
        for (const [id, hp, maxHp, shield, alive] of data.players) {
            const entity = id === this.network?.playerId ? this.player : this.remotePlayers.get(id);
            if (!entity || entity.queuedForNextRound) continue;
            entity.maxHp = maxHp;
            entity.shield = shield;
            if (!alive) {
                // The hit packet normally arrives with this one and shows who did it.
                if (entity.alive !== false) setTimeout(() => this._settleVitalsDeath(id, entity, data.round), 250);
                continue;
            }
            if (entity.alive === false) this._reconcileHostRevive(entity, hp, true);
            entity.hp = hp;
        }
    }

    _settleVitalsDeath(id, entity, round) {
        const latest = this._vitals?.players.find(row => row[0] === id);
        if (entity.alive === false || this.scoreboard.roundNum !== round || !latest || latest[4]) return;
        this.applyPlayerHit({
            ...(entity === this.player ? {} : { victimPlayerId: id }),
            victimName: entity === this.player ? this.playerName : entity.name,
            hp: 0, alive: false, lethal: true, dmg: 0, environment: true
        });
    }

    // A new host counts its packets from zero (js/network.js _resetNetTimeline).
    resetNetSequences() {
        this._ballSeq = undefined;
        this._vitalsSeq = undefined;
        this._vitals = null;
        this._ballPredictGuardUntil = 0;
    }

    // Host: remote humans play their own class under the mode's rules, like the local
    // player and bots do — they used to be a stock 100 HP body in every mode.
    _applyRemoteStats(p, keepHp = false) {
        if (p.isBotEntity || (this.network?.connected && !this.network.isHost)) return;
        const hp = p.hp;
        if (this.competitiveRules) normalizeCompetitiveEntity(p, this.competitiveRules);
        else {
            const { charId } = p;
            applyCharacter(p, charId);
            p.charId = charId; // applyCharacter maps unknown ids to rally: keep what the peer sent
            const rules = this.mode?.mutators || {};
            if (rules.maxHp) p.maxHp = rules.maxHp;
            if (rules.hpMul) p.maxHp *= rules.hpMul;
        }
        p.hp = keepHp ? Math.min(hp, p.maxHp) : p.maxHp;
    }

    // Host/solo: a target that died away from the ball (zone, hazard, rocket, burn)
    // or left the match kept the ball circling its last spot, and with teammates
    // still alive the round could never end. Hand it to someone who is still in.
    _retargetOrphanBall() {
        const lost = this.ball.active ? this.ball.targetPlayer : null;
        if (!lost || lost.alive !== false || (this.network?.connected && !this.network.isHost)) return false;
        const alive = this.getAllTargets().filter(p => p.alive);
        const mates = this._ffa ? alive.filter(p => p !== this.lastDeflector) : alive.filter(p => p.team === lost.team);
        const pool = mates.length ? mates : alive;
        if (!pool.length) return false;
        this.ball.setTarget(pool[Math.floor(Math.random() * pool.length)]);
        return true;
    }

    getEnemyTargets(team, self = null) {
        if (this._ffa) return this.getAllTargets().filter(p => p !== self && p.alive);
        return this.getAllTargets().filter(p => p !== self && p.alive && p.team !== team);
    }

    // Tüm takımın ölü olup olmadığını kontrol et.
    // Ölen takımın karşı tarafına puan verir. İki takım da ölürse draw.
    _checkTeamElimination() {
        const all = this.getAllTargets();
        if (this._ffa) {
            const alive = all.filter(p => p.alive);
            if (alive.length > 1) return false;
            const winnerName = alive[0]?.name || (alive[0] === this.player ? this.playerName : null);
            const winner = winnerName ? 'ffa' : 'draw';
            if (winnerName) {
                this.scoreboard.recordPoint(winnerName, 1);
                this.announce(t('match.playerWinsRound', { name: winnerName }), 'tf2_domination', 0.5, 2000);
            } else {
                this.ui.showMessage?.(t('match.drawDoubleKo'), 2000);
            }
            if (this.network?.isHost) {
                this.network.broadcastRoundEnd({
                    winner,
                    winnerName,
                    red: this.scoreboard.redScore,
                    blue: this.scoreboard.blueScore,
                    round: this.scoreboard.roundNum
                });
            }
            return true;
        }
        const redAlive = all.filter(p => p.alive && p.team === 'red');
        const blueAlive = all.filter(p => p.alive && p.team === 'blue');
        let winner = null;
        if (redAlive.length === 0 && blueAlive.length > 0) {
            this.scoreboard.recordRoundWin('blue');
            this.announce(t('match.blueWinsRound'), 'tf2_domination', 0.5, 2000);
            winner = 'blue';
        } else if (blueAlive.length === 0 && redAlive.length > 0) {
            this.scoreboard.recordRoundWin('red');
            this.announce(t('match.redWinsRound'), 'tf2_domination', 0.5, 2000);
            winner = 'red';
        } else if (redAlive.length === 0 && blueAlive.length === 0) {
            this.ui.showMessage?.(t('match.drawDoubleKo'), 2000);
            winner = 'draw';
        } else return false;
        // P2P: round bitti → client'a bildir ve sonraki round süresini paylaş.
        if (this.network?.isHost) {
            this.network.broadcastRoundEnd({ winner, red: this.scoreboard.redScore, blue: this.scoreboard.blueScore, round: this.scoreboard.roundNum });
        }
        return true;
    }

    // Goal Rush scoring. gamemodes.js sets _goalRush/_goalScoreToWin, arena.js owns the
    // goal geometry, js/goal-mode.js owns the pure zone math. A goal drives the existing
    // round machinery (recordRoundWin + ROUND_END) rather than a parallel state object,
    // so redScore/blueScore stay the single source of truth.
    // ponytail: goalScoringTeam() gates the per-frame path with zero allocation;
    // checkGoalEntry() only runs on an actual goal (AGENTS.md: 0 alloc/frame target).
    _checkGoalRushScore() {
        if (!this._goalRush || this.state !== STATES.PLAYING) return false;
        if (this.network?.connected && !this.network?.isHost) return false;
        if (!this.ball?.active) return false;
        const zones = this.arena?.getGoalZones?.();
        if (!zones) return false;

        if (!goalScoringTeam(this.ball.position, zones)) return false;
        const entry = checkGoalEntry(this.ball.position, zones,
            this._hasShotOrigin ? { shotOrigin: this._lastShotOrigin } : undefined);
        if (!entry.scored) return false;

        // Own goal: credit flips to the other team but never with the power-shot bonus.
        const ownGoal = !!this.lastDeflectorTeam && this.lastDeflectorTeam === entry.concededTeam;
        this.scoreboard.recordRoundWin(entry.scoringTeam, ownGoal ? 1 : entry.points);
        this.ball.deactivate();
        if (this._respawnTimer) {
            clearTimeout(this._respawnTimer);
            this._respawnTimer = null;
        }
        this.announce(
            `🥅 GOAL! ${entry.scoringTeam === 'red' ? '🔴 RED' : '🔵 BLUE'} SCORES!`,
            'tf2_domination', 0.5, 2000
        );
        this.setState(STATES.ROUND_END);
        this.roundRestartTimer = this.roundRestartDelay;
        if (this.network?.isHost) {
            this.network.broadcastRoundEnd({
                winner: entry.scoringTeam,
                red: this.scoreboard.redScore,
                blue: this.scoreboard.blueScore,
                round: this.scoreboard.roundNum
            });
        }
        return true;
    }

    // Copies the ball's position at deflect time so Goal Rush can score power shots
    // by shot distance. Reuses one object — deflects happen every rally (no alloc).
    _recordShotOrigin() {
        const p = this.ball?.position;
        if (!p) return;
        this._lastShotOrigin.x = p.x;
        this._lastShotOrigin.y = p.y;
        this._lastShotOrigin.z = p.z;
        this._hasShotOrigin = true;
    }

    // Who a bot returns the ball to. Easy bots do not choose. The others lean toward
    // near enemies but rarely the one their team served last, so nobody is singled
    // out for standing forward; hard bots also press whoever is low on health.
    pickBotTarget(bot, fromPos) {
        const enemies = this.getEnemyTargets(bot.team, bot);
        if (enemies.length < 2) return enemies[0] || null;
        const served = this._lastBotTargets ??= {};
        const weigh = enemy => {
            if (bot.difficulty === 'easy') return 1;
            const near = 20 / (10 + fromPos.distanceTo(enemy.getPosition()));
            const wounded = bot.difficulty === 'hard' ? 2 - Math.max(0, enemy.hp) / (enemy.maxHp || 100) : 1;
            return near * wounded * (enemy === served[bot.team] ? 0.35 : 1);
        };
        const weights = enemies.map(weigh);
        let roll = Math.random() * weights.reduce((sum, weight) => sum + weight, 0);
        const index = weights.findIndex(weight => (roll -= weight) < 0);
        return served[bot.team] = enemies[index < 0 ? enemies.length - 1 : index];
    }

    // Aim-directed target: the enemy whose direction best matches where the player
    // is aiming. Used for aimed (rocketdodge) shots so the ball goes where you look.
    // Returns no target when the aim cone is empty.
    getAimedEnemy(fromPos, aimDir, team) {
        const enemies = this.getEnemyTargets(team);
        if (!enemies.length) return null;
        let best = null, bestDot = 0.5; // must be within ~60° of aim
        enemies.forEach(e => {
            const dir = new THREE.Vector3().subVectors(e.getPosition(), fromPos).normalize();
            const dot = aimDir.dot(dir);
            if (dot > bestDot) { bestDot = dot; best = e; }
        });
        if (best) return best;
        // ponytail: aim konisi disinda kalinca en yakin dusmana geri dus. Bu olmadan
        // top hedefsiz kaliyor, homing calismiyor ve sonsuza ucuyor (V27-07-2026
        // regresyonu, c405d7a davranisina geri donduruldu).
        return enemies.reduce((closest, enemy) => {
            if (!closest) return enemy;
            return fromPos.distanceTo(enemy.getPosition()) < fromPos.distanceTo(closest.getPosition())
                ? enemy
                : closest;
        }, null);
    }

    _grantKillConfirm(playerName) {
        // Grant burn window if not in competitive mode; return success
        if (!playerName || this._powerUpsDisabled) return false;
        this._killConfirm.set(playerName, {
            duration: KILL_CONFIRM_DURATION,
            damageMultiplier: KILL_CONFIRM_DAMAGE_MULTIPLIER
        });
        if (playerName === this.playerName) {
            window.hitFeedback?.showHotBall?.(KILL_CONFIRM_DURATION, Math.round((KILL_CONFIRM_DAMAGE_MULTIPLIER - 1) * 100));
            this.audio.playCue('kill-confirm');
        }
        return true;
    }

    _updateKillConfirm(dt) {
        // Decrement burn window timers, remove only the entries that actually
        // expired (ponytail bug fix: this used to call _clearKillConfirm(), which
        // wiped every player's window the instant any single one hit zero).
        const expired = decayKillConfirmEntries(this._killConfirm, dt);
        for (const key of expired) this._killConfirm.delete(key);
    }

    _consumeKillConfirm(playerName, peek = false) {
        // Check if player has active burn window; return damage multiplier and clear on consume
        if (!playerName || this._powerUpsDisabled) return 1.0;  // No bonus in competitive mode
        const state = this._killConfirm.get(playerName);
        if (!state || state.duration <= 0) return 1.0;  // No active window
        const multiplier = state.damageMultiplier || KILL_CONFIRM_DAMAGE_MULTIPLIER;
        if (peek) return multiplier;
        this._killConfirm.delete(playerName);  // Single-shot reward on consumption
        if (playerName === this.playerName) window.hitFeedback?.hideHotBall?.();
        return multiplier;
    }

    // --- MAIN LOOP ---

    update(dt) {
        const localCosmetics = this.localCosmeticEntity;
        if (localCosmetics) {
            applyEntityCosmetics(localCosmetics, window.__store?.get?.('equippedWearables'));
            localCosmetics.group.position.copy(this.player.getPosition()).add(new THREE.Vector3(0, -1.2, 0));
            localCosmetics.group.rotation.y = this.player.camera?.rotation?.y || 0;
            localCosmetics.group.visible = this.player.alive !== false
                && [STATES.COUNTDOWN, STATES.PLAYING, STATES.ROUND_END, STATES.CELEBRATION].includes(this.state);
            updateEntityCosmetics(localCosmetics, performance.now() / 1000);
        }
        this._updateSpectatorLayer?.(dt);
        // Keep the spatial-audio listener camera-accurate every frame, before
        // any hit-stop early return below, so ball SFX pan correctly even on
        // the same frame a hit-stop begins.
        const audioCamera = this.player.camera;
        if (audioCamera?.getWorldDirection) {
            audioCamera.getWorldDirection(this._audioListenerForward);
            this.audio?.setListener?.(this.player.getPosition(), this._audioListenerForward.x, this._audioListenerForward.z);
        }
        // Advance skin finisher effects on RAW dt, before juice's hit-stop can early-return
        // below: an elimination triggers hit-stop at the same instant the finisher spawns,
        // so gating it on effectiveDt would freeze the very effect the kill just started.
        window.shaderFinishers?.update?.(dt);
        // Run-it-back timers read RAW dt too: the final kill's hit-stop and slow-mo
        // used to stretch the solo hand-off to the report (js/run-it-back.js).
        if (this.state === STATES.ROUND_END) this._roundEndElapsed += dt;
        else if (this.state === STATES.CELEBRATION) this._celebrationElapsed += dt;
        // Knockout slide/shrink + flinch push on RAW dt for the same reason: the kill's
        // own hit-stop must not freeze the body it is presenting (G6).
        this._updateKnockouts(dt);
        this._publishVitals(dt);
        // Juice: hit-stop/slow-mo/screen shake uygula, effective dt döndür
        const effectiveDt = this.juice.update(dt);
        if (effectiveDt === 0 && this.state !== STATES.CELEBRATION) return; // hit-stop: dünya donar (ama celebration'da değil)
        // Slow-mo is local presentation in a connected match: on a P2P host it
        // would slow the authoritative ball for every peer.
        if (!this.network?.connected) dt = effectiveDt || dt;

        // Time scale (console: sv_timescale)
        if (this._timeScale && this._timeScale !== 1) dt *= this._timeScale;

        // Map-pack dynamics (js/map-dynamics.js): state = f(host clock), so every
        // peer agrees; each peer only pushes the bodies it simulates.
        if (this.arena.dynamics) {
            const playing = this.state === STATES.PLAYING;
            const authority = !this.network?.connected || this.network.isHost;
            this.arena.dynamics.update((this.network?.hostNow?.() ?? performance.now()) / 1000, dt, {
                bodies: playing ? (authority ? [this.player, ...this.bots] : [this.player]).filter(p => p?.alive) : [],
                ball: playing && authority && this.ball?.active ? this.ball : null
            });
            // Hazard warn/fire sounds: every peer derives them from the same clock;
            // only the two nearest the listener play.
            if (playing || this.state === STATES.COUNTDOWN) {
                const ear = this.player.getPosition();
                for (const cue of nearestCues(this.arena.dynamics.cues, ear.x, ear.z)) this.audio?.playHazardCue?.(cue.kind, cue);
            }
        }

        // ponytail: pending-lethal-hit grace window is timeout-based, handled
        // Tick kill-confirm burn windows (damage bonus after elimination)
        this._updateKillConfirm(dt);
        if (this.state === STATES.PLAYING || this.state === STATES.CELEBRATION) this._updateRockets(dt);

        this._updateOverdrivePresentation();
        if (this.state === STATES.PLAYING && !this._guidedDrillResultOpen) {
            if (this.guidedDrill.active) this._updateGuidedDrill(dt);
            const hiddenDrill = this.guidedDrill.active
                && typeof document !== 'undefined'
                && document.hidden;
            if (!hiddenDrill && !this._guidedDrillResultOpen) this.updatePlaying(dt);
            this.updatePlayerThreat(dt);
            this._checkGoalRushScore();
        } else if (this.state === STATES.COUNTDOWN && this.ball._warmup) {
            if (!this.network?.connected || this.network?.isHost) {
                this.ball.update(dt);
            } else {
                this.ball._clientVisualUpdate(dt);
            }
            this.updatePlayerThreat(dt);
            if (this.player.alive && this.player.isAttacking()) {
                const dist = this.ball.position.distanceTo(this.player.getPosition());
                if (dist < this.ball.attackRange) this.handlePlayerDeflection();
            }
            if (!this.network?.connected || this.network?.isHost) {
                this.bots.forEach(bot => {
                    if (this.ball.active && bot.tryDeflect(this.ball, dt)) this.handleBotDeflection(bot);
                });
            }
            this.updateSplitBalls(dt);
        } else if (this.state === STATES.CELEBRATION) {
            this._celebrationTimer -= dt;
            // Solo lap is a wall-clock 4 s (js/run-it-back.js) and hands off through
            // the same end check below; multiplayer keeps the host's 8 s untouched.
            const soloLap = !this.network?.connected;
            if (soloLap) {
                this._celebrationTimer = Math.min(this._celebrationTimer, SOLO_CELEBRATION_SECONDS - this._celebrationElapsed);
            }
            // Only update timer message every second (not every frame)
            if (Math.floor(this._celebrationTimer) !== this._lastCelebSec && !this._postGameOpenedEarly) {
                this._lastCelebSec = Math.floor(this._celebrationTimer);
                const skip = celebrationSkipAction({ solo: soloLap, elapsed: this._celebrationElapsed });
                const touch = this.player.touchInput ? 'Touch' : '';
                const hint = skip ? ` · ${t(`postgame.${skip === 'skip' ? 'skipHint' : 'peekHint'}${touch}`)}` : '';
                this.ui.showMessage?.(`${this._won ? '🎉 ' : ''}${Math.ceil(this._celebrationTimer)}s${hint}`, 900);
            }

            this._celebWeapon = 'rocket';
            const wh = document.getElementById('celeb-weapon-hud');
            if (wh) wh.style.display = '';
            this._updateCelebrationTrophy(dt);

            // Winner attacks losers with rockets only.
            if (this.player.attacking && this.player.team === this._winningTeam) {
                this._spawnMuzzleFlash('rocket');
                this._fireRocket(this.player, this.player.getPosition(), this.player.getAimDirection());
                this.player.attacking = false;
                return;
            }
            // Bots participate during celebration — everyone moves freely
            this._updateCelebrationBots(dt);

            const isClient = this.network?.connected && !this.network?.isHost;
            if (!isClient && this._celebrationTimer <= 0) this._onCelebrationEnd();
        } else if (this.state === STATES.ROUND_END) {
            this.roundRestartTimer -= dt;
            const curSec = Math.ceil(this.roundRestartTimer);
            const copyBlockedUntil = Math.max(
                this._killConfirmationUntil || 0,
                this._roundStatusHoldUntil || 0
            );
            if (curSec !== this._lastRoundEndSec && performance.now() >= copyBlockedUntil) {
                this._lastRoundEndSec = curSec;
                this.ui.showMessage?.(this._roundEndStatusText(curSec), 500);
            }
            const isClient = this.network?.connected && !this.network?.isHost;
            // Solo only: the deciding round hands off after 1.5 s wall-clock instead
            // of the full restart delay. Connected sessions never take this path.
            const soloFinalRound = !this.network?.connected && shouldEndFinalRoundEarly({
                solo: true,
                elapsed: this._roundEndElapsed,
                outcome: this._roundEndOutcome()
            });
            if (soloFinalRound) {
                this.endGame();
            } else if (!isClient && this.roundRestartTimer <= 0) {
                if (this._overtimeExtends > 0 && shouldEndOvertime({
                    ...this._overtimeScore(),
                    roundsExtended: this._overtimeExtends
                })) {
                    this.endGame();
                } else if (this._goalRush
                    && Math.max(this.scoreboard.redScore, this.scoreboard.blueScore) >= this._goalScoreToWin) {
                    // Goal Rush ends on score, not on rounds played.
                    this.endGame();
                } else if (this.scoreboard.isTimeUp() || this.scoreboard.isMaxRounds()) {
                    if (shouldStartOvertime({
                        ...this._overtimeScore(),
                        timeUp: this.scoreboard.isTimeUp(),
                        maxRounds: this.scoreboard.isMaxRounds()
                    }) && this._overtimeExtends < 8) {
                        this._overtimeExtends++;
                        this.scoreboard.maxRounds++;
                        this.announce(t('match.overtimeNext'), null, 0, 3000);
                        this.startRound();
                    } else {
                        this.endGame();
                    }
                } else {
                    this.startRound();
                }
            }
        }

        // Death particles
        this.updateDeathParticles(dt);

        // Chat bubbles
        this.updateChatBubbles(dt);

        // Bot chatter
        if (this.state === STATES.PLAYING && this.bots.length) {
            this.botChatTimer -= dt;
            if (this.botChatTimer <= 0) {
                this.botChatTimer = 10 + Math.random() * 12;
                const bot = this.bots[Math.floor(Math.random() * this.bots.length)];
                const lines = t('match.botLines').split('|');
                this.addChatMessage(bot.name, lines[Math.floor(Math.random() * lines.length)]);
            }
        }

        this.arena.update(performance.now() / 1000, dt);
        // Map voting countdown (host-side)
        if (this._mapVoteActive && this.network?.isHost) {
            this._mapVoteElapsed += dt;
            if (this._mapVoteElapsed >= this._mapVoteTimeout) {
                this._finalizeMapVote();
            }
        }
    }

    getCompetitiveHUDState() {
        const rules = this.competitiveRules;
        return {
            active: Boolean(rules),
            mode: this.mode?.name || '',
            round: this.scoreboard.roundNum,
            maxRounds: this.scoreboard.maxRounds,
            overtime: this._overtime || this._overtimeExtends > 0,
            suddenDeath: this._suddenDeathAnnounced === true,
            tiebreakRound: this._overtimeExtends,
            abilities: rules?.abilities !== false,
            runes: rules?.runes !== false,
            passives: rules?.passives !== false,
            powerUps: rules?.powerUps !== false
        };
    }

    _applyOvertimeSnapshot(data = {}) {
        if (Number.isSafeInteger(data.overtimeExtends)) {
            this._overtimeExtends = Math.min(8, Math.max(0, data.overtimeExtends));
        }
        if (typeof data.overtime === 'boolean') this._overtime = data.overtime;
        if (Number.isFinite(data.overtimeTimer)) {
            this._overtimeTimer = Math.min(3600, Math.max(0, data.overtimeTimer));
        }
        if (typeof data.suddenDeathAnnounced === 'boolean') {
            this._suddenDeathAnnounced = data.suddenDeathAnnounced;
        }
    }

    _clearPlayerThreat(resetAudio = false) {
        this._playerThreatSampleTimer = 0;
        if (!this._playerThreatActive) {
            if (resetAudio) this.audio?.resetThreatAudio?.();
            return;
        }
        this._playerThreatActive = false;
        this.ui?.setPlayerTarget?.(false);
        if (resetAudio) this.audio?.resetThreatAudio?.();
        else this.audio?.updateThreatAudio?.({ active: false, speed: 0, distance: Infinity });
    }

    updatePlayerThreat(dt) {
        const isWarmup = this.state === STATES.COUNTDOWN && this.ball?._warmup;
        const ball = this.ball;
        this._trackThreatAssignment();
        const active = (this.state === STATES.PLAYING || isWarmup)
            && !!ball?.active
            && this.player?.alive !== false
            && ball.targetPlayer === this.player;
        if (!active) {
            this._clearPlayerThreat();
            return;
        }

        // G4: the ETA readout follows the predicted G1 contact every frame; the
        // 20 Hz sample below keeps level, arrow and audio. (The closing reticle
        // ring was removed.)
        const contactMs = this._localContactMs();
        this.ui?.setThreatEta?.(contactMs);

        this._playerThreatSampleTimer = Math.min(
            PLAYER_THREAT_SAMPLE_INTERVAL,
            this._playerThreatSampleTimer + Math.max(0, dt || 0)
        );
        if (this._playerThreatSampleTimer < PLAYER_THREAT_SAMPLE_INTERVAL) return;
        this._playerThreatSampleTimer = 0;

        const playerPosition = this.player.position?.distanceTo
            ? this.player.position
            : this.player.getPosition?.();
        if (!playerPosition || !ball.position?.distanceTo) {
            this._clearPlayerThreat();
            return;
        }
        const measuredSpeed = ball.getSpeed?.();
        const speed = Number.isFinite(measuredSpeed)
            ? measuredSpeed
            : Math.max(0, Number(ball.currentSpeed) || 0);
        const distance = ball.position.distanceTo(playerPosition);
        const camera = this.player.camera;
        if (camera?.getWorldDirection) {
            camera.getWorldDirection(this._playerThreatForward);
            sampleThreatDirection(
                this._playerThreatDirection,
                this._playerThreatForward.x,
                this._playerThreatForward.z,
                ball.position.x - playerPosition.x,
                ball.position.z - playerPosition.z
            );
        } else {
            sampleThreatDirection(this._playerThreatDirection, 0, -1,
                ball.position.x - playerPosition.x, ball.position.z - playerPosition.z);
        }
        this._playerThreatActive = true;
        this.ui?.setPlayerTarget?.(
            true,
            speed,
            distance,
            this._playerThreatDirection.side,
            this._playerThreatDirection.direction,
            this._playerThreatDirection.behind,
            this._playerThreatDirection.offscreen,
            ball.perfectWindow > 0 && ball._perfectWindowTarget === this.player,
            contactMs / 1000
        );
        this.audio?.updateThreatAudio?.({ active: true, speed, distance, pos: ball.position });
    }

    updatePlaying(dt) {
        if (this._openingServe) this._updateOpeningServe(dt);
        this._retargetOrphanBall();
        this._updateRemoteSkillCooldowns(dt);
        this.scoreboard.updateTimer(dt);
        if ((!this.network?.connected || this.network?.isHost) && this._updateHotPotato(dt)) return;
        if (this.scoreboard.isTimeUp()) {
            if (this.scoreboard.redScore === this.scoreboard.blueScore && !this._overtime) {
                this._overtime = true;
                this._overtimeTimer = 0;
                this.announce(t('match.overtime'), null, 0, 2000);
                this.ui.showStreak?.('OVERTIME!', 'ace');
            } else if (!this._overtime && (!this.network?.connected || this.network.isHost)) {
                this.endGame();
                return;
            }
        }

        // Overtime: escalate ball speed
        if (this._overtime) {
            this._overtimeTimer += dt;
            const speedMul = Math.min(this._overtimeMaxSpeed, 1 + this._overtimeTimer * 0.1);
            if (this.ball.active) {
                this.ball.currentSpeed = this.ball.baseSpeed * speedMul * (this.ball.skinConfig?.speedBonus || 1);
            }
            if (this._overtimeTimer >= 30 && !this._suddenDeathAnnounced) {
                this._suddenDeathAnnounced = true;
                this.announce(t('match.suddenDeath'), null, 0, 2000);
            }
        }

        // Top donmuşsa timer tick
        if (this.ball._frozenTimer > 0) {
            this.ball._frozenTimer -= dt;
            if (this.ball._frozenTimer <= 0) {
                this.ball.velocity.multiplyScalar(100); // yeniden başlat
            } else {
                // donmuşken pozisyon güncellenmesin
                this.bots.forEach(bot => {
                    bot.observeDefenseIntent(this.ball);
                    bot.update(dt, this.ball);
                });
                this.updateMinimap();
                return;
            }
        }

        this._updateRoundPressure(dt);

        // Map affixes — damage zones, etc
        if (this.affixes) {
            const allPlayers = [this.player, ...this.bots];
            this.affixes.update(dt, allPlayers);
        }
        this._tickRemoteStatus(dt);
        this.updateMapHazards(dt);
        if (this._chaosModeIds.has(this.mode?.id)) {
            this.chaosManager.update(dt, this);
            // Host: periodically broadcast chaos state to clients
            if (this.network?.isHost) {
                this._chaosSyncTimer += dt;
                if (this._chaosSyncTimer >= 2) {
                    this._chaosSyncTimer = 0;
                    this.network.broadcastChaosState({
                        tornadoes: this.chaosManager.tornadoes.map(t => ({
                            x: t.x, z: t.z, radius: t.radius,
                            strength: t.strength, life: t.life,
                            age: t.age, rotation: t.rotation
                        })),
                        gravityFlipped: this.chaosManager.gravityFlipped
                    });
                }
            }
        }

        // Target outline — kimde sıra varsa kırmızı outline
        const target = this.ball.targetPlayer;
        this.bots.forEach(bot => {
            const isTarget = bot === target && this.ball.active;
            bot.setTargetOutline(isTarget);
        });
        this.remotePlayers.forEach(p => {
            const isTarget = p === target && this.ball.active;
            p.setTargetOutline?.(isTarget);
        });
        // Player skill tuşu (Q) — tap = skill, hold 2s = ultimate
        if (!this._skillsDisabled && this.player.keys['KeyQ'] && this.player.ultimateCharge >= 100 && !this.player.ultimateActive) {
            this.player._qHoldTimer = (this.player._qHoldTimer || 0) + dt;
            if (this.player._qHoldTimer >= 2) {
                this.player._qHoldTimer = 0;
                const ult = this.player.useUltimate();
                if (ult) this.activateUltimate(ult);
            }
        } else {
            this.player._qHoldTimer = 0;
        }
        if (this.player._skillQueued) {
            this.player._skillQueued = false;
            if (!this._skillsDisabled) {
                const ok = this.player.tryUseSkill({ ball: this.ball, target: this.ball.targetPlayer, game: this });
                if (ok) {
                    const skillId = this.player.loadout.skill;
                    this.ui.showMessage(`${skillId.toUpperCase()}!`, 800);
                    this.audio.playSfx('tf2_medic', 0.35);
                    this.audio.playBeep(660);
                    // ponytail: host spawns black hole; client receives broadcast
                    if (skillId === 'blackhole' && (!this.network?.connected || this.network?.isHost)) this.spawnBlackHole();
                    // Client: send skill intent to host for authoritative effects
                    if (this.network?.connected && !this.network?.isHost) {
                        const aim = this.player.getAimDirection();
                        this.network.sendSkillUse({
                            skill: skillId,
                            ax: aim.x, ay: aim.y, az: aim.z,
                            bx: this.ball.position.x, by: this.ball.position.y, bz: this.ball.position.z
                        });
                    }
                }
            }
        }

        // Bot AI only on host — client lerps bots from network
        if (!this.network?.connected || this.network?.isHost) {
            this.bots.forEach(bot => {
                bot.observeDefenseIntent(this.ball);
                bot.update(dt, this.ball);
                if (bot._pendingBlackHole) {
                    bot._pendingBlackHole = false;
                    this.spawnBlackHole();
                }
            });
        }
        if (this.player._rocketQueued) {
            this.player._rocketQueued = false;
            if (!this._skillsDisabled && this.player.charId === 'soldier' && this.player.rocketCooldown <= 0) {
                this.player.rocketCooldown = 0.82;
                const aim = this.player.getAimDirection();
                if (this.network?.connected && !this.network?.isHost) {
                    this.network.sendSkillUse({
                        skill: 'soldier_rocket',
                        ax: aim.x, ay: aim.y, az: aim.z,
                        x: this.player.position.x, y: this.player.position.y, z: this.player.position.z
                    });
                } else {
                    this._fireRocket(this.player, this.player.getPosition(), aim);
                    this.network?.broadcastSkillEffect?.('soldier_rocket', this.network.playerId, this.network.peer?.id, {
                        x: this.player.position.x, y: this.player.position.y, z: this.player.position.z,
                        ax: aim.x, ay: aim.y, az: aim.z
                    });
                }
            }
        }
        if (!this.ball.active) return;
        this._updateCharge(dt);

        // Spin-Dodge (A-D-A-D) — orbit the ball
        if (this.ball.state === 'orbiting') {
            const timedOut = this.ball.orbitTimer !== undefined && this.ball.orbitTimer <= 0;
            if (this.player.attacking || timedOut) {
                const aimDir = this.player.getAimDirection();
                const target = this.getAimedEnemy(this.player.getPosition(), aimDir, this.player.team);
                const chargeResult = this._releaseCharge();
                if (chargeResult && chargeResult.spread > 0) this._applyChargeSpread(aimDir, chargeResult.spread);
                const result = this.ball.orbitRelease(aimDir, target);
                if (chargeResult && chargeResult.power !== 1) {
                    this.ball.currentSpeed = Math.min(this.ball.currentSpeed * chargeResult.power, this.ball.maxSpeed);
                    this.ball.velocity.multiplyScalar(chargeResult.power);
                }
                if (target) this.ball.setTarget(target);
                this.player.attacking = false;
                // An orbit release is an ungraded throw: clear any stale ✨PERFECT tag.
                this.ball.lastPerfectBy = null;
                this.lastDeflector = this.player;
                this.lastDeflectorTeam = this.player.team;
                this._pushDeflectHistory(this.playerName);
                this.ball.lastShotBy = this.playerName;
                this._recordShotOrigin();
                this.rallyCount++;
                this._applyRallyHeat();
                this.player.onSuccessfulDeflect?.();
                this.audio.playSfx('tf2_hit', 0.35);
                this.audio.playDeflect('flat', this.ball.position);
                this.audio.playWhoosh(this.ball.getSpeed(), this.ball.position);
            }
        } else if (this.player.didSpinDodge() && this.ball.isInAttackRange(this.player.getPosition())) {
            // A-D-A-D trigger: orbit the ball around you
            if (this.ball.state !== 'orbiting') {
                this.ball.startOrbit(this.player);
                this.ui.showMessage?.(t('match.spinDodge'), 1000);
            }
        }

        // Player deflection — aim-based
        // CS2-style: never block deflect on ball.active check alone.
        // Host's late-deflect grace window in remoteAttack handles reactivation.
        // G2 order (host/solo): bot timers → ball step → one in-frame contact
        // resolution (_resolveFrameContacts) → whiff bookkeeping. The P2P
        // client keeps its presentation-only prediction before the visual step.
        const authoritative = !this.network?.connected || this.network?.isHost;
        const practiceAttacking = this.player.alive && this.player.isAttacking();
        if (this._practiceMode && practiceAttacking && !this._practiceAttemptActive) {
            this._practiceAttemptActive = true;
            this._practiceAttemptHit = false;
        }
        if (!authoritative && practiceAttacking) {
            // Client: use larger range for forgiving prediction (host validates authoritatively)
            const ballPos = this.ball.position;
            const playerPos = this.player.getPosition();
            // ponytail: unify client prediction range — both use speed-scaled bonus
            const speedBonus = Math.min(this.ball.currentSpeed * 0.003, 3.0);
            const deflectionRange = this.ball.attackRange * 1.5 + speedBonus;
            // Rendered segment (invokeBallSmoothing's previous → current position).
            if (segmentSphereEntry(this.ball._prevPosition || ballPos, ballPos, playerPos, deflectionRange) >= 0) {
                this.handlePlayerDeflection();
            }
        }

        // Bot reaction/wind-up timers read the frame-start ball state; the
        // contact itself is resolved inside the frame after the ball steps.
        // ponytail: bot AI/deflection runs on host only; client renders from botSync
        if (authoritative) {
            this.bots.forEach(bot => {
                if (this.ball.active) bot.advanceDeflectReady(this.ball, dt);
                else bot.deflectReadyAt = Infinity;
            });
        }

        // ponytail: ball physics runs on host only; client renders position from snapshot smoothing
        let ballBounced = false;
        if (authoritative) {
            const bounced = this.ball.update(dt);
            ballBounced = !!bounced;
            if (this._practiceMode && !this.guidedDrill.active && bounced) {
                this.ball.setTarget(this.player);
                this.ball.state = 'homing';
                this.ball._homingAge = 0;
            }
            if (bounced) this.audio.playBounce?.(this.ball.position);
            if (this.ball.active) {
                this._analyticsSampleTimer = (this._analyticsSampleTimer || 0) - dt;
                if (this._analyticsSampleTimer <= 0) {
                    this._analyticsSampleTimer = 0.1;
                    this.matchAnalytics.recordTrajectory(this.ball.position);
                }
            }
        } else {
            // ponytail: client ball visual update — trail, glow, rotation, squash
            this.ball._clientVisualUpdate(dt);
        }

        // Deflect vs body hit, decided at the exact point along the frame.
        const frameContact = this._resolveFrameContacts(dt, authoritative, ballBounced);

        // Whiff bookkeeping after the contact, so a same-frame contact is never
        // also a miss (a swing in its live tail is still pending).
        const practiceSwingLive = this.player.alive && (this.player.isAttacking() || this.player.swingTail === true);
        if (this._practiceMode && !practiceSwingLive && this._practiceAttemptActive) {
            if (!this._practiceAttemptHit) {
                this.practiceMetrics.recordAttempt({ hit: false });
                if (this.guidedDrill.active && this.guidedDrill.openAttemptId !== null) {
                    this.guidedDrill.resolveAttempt({
                        attemptId: this.guidedDrill.openAttemptId,
                        hit: false
                    });
                    this.ball.deactivate();
                    this.onGuidedDrillUpdate?.(this.guidedDrill.snapshot());
                }
                this.onPracticeMetrics?.(this.practiceMetrics.summary());
            }
            this._practiceAttemptActive = false;
            this._practiceAttemptHit = false;
        }
        this._updateLocalDeflectAttempt(dt);
        if (frameContact === 'hit') return;

        // ponytail: near-miss effect — ball passes close to player without hitting
        if (this.ball.active && this.player.alive && this.ball.targetPlayer !== this.player) {
            const ballToPlayer = this.ball.position.distanceTo(this.player.getPosition());
            if (ballToPlayer < 2.5 && ballToPlayer > 1.0 && this.ball.currentSpeed > 30) {
                if (!this._nearMissCooldown || performance.now() - this._nearMissCooldown > 500) {
                    this._nearMissCooldown = performance.now();
                    this.juice.shake(0.06);
                    this.ui.showMessage?.(t('match.nearMiss'), 400);
                }
            }
        }

        // Split affix projectiles
        this.updateSplitBalls(dt);

        // HUD — damage meter dahil
        this.ui.updateHUD({
            time: this.scoreboard.getFormattedTime(),
            timeRemaining: this.scoreboard.timeRemaining,
            redScore: this.scoreboard.redScore,
            blueScore: this.scoreboard.blueScore,
            ballSpeed: this.ball.getSpeed(),
            round: this.scoreboard.roundNum,
            alive: this._countTeamAlive(),
            deflections: this.rallyCount,
            hotPotato: this.getHotPotatoSnapshot(),
            competitive: this.getCompetitiveHUDState(),
            heatTier: this.heatTier,
            heatColor: this.heatColor,
            heatProgress: this.heatProgress,
            charging: this._charging,
            chargeRatio: this.chargeRatio
        });
        this.ui.updateBallAffix(this.currentBallAffix);
        this.ui.updateVitals(this.player.hp, this.player.maxHp, this.player.shield,
            this.player.stamina, this.player.staminaMax, this.player.exhausted);
        this.ui.updateSkillCooldown?.(this.player.skillCooldowns, this.player.loadout.skill);
        this.ui.updateUltimate?.(this.player.ultimateCharge, this.player.ultimateCharge >= 100);

        // Combo display — continuous update with labels
        this.ui.updateCombo(this.juice.combo, this.juice.combo > 4 ? 'GODLIKE!' : this.juice.combo > 3 ? 'UNSTOPPABLE!' : this.juice.combo > 2 ? 'DOMINATING!' : this.juice.combo > 1 ? 'DOUBLE KILL!' : '');

        // Kill feed — render & prune expired entries
        this.ui.renderKillFeed(this.killFeed);
        this.killFeed = this.killFeed.filter(e => performance.now() - e.time < 5000);

        // Power-up spawn/pickup
        if (!this._powerUpsDisabled) this.updatePowerUps(dt);

        this.updateMinimap();
    }

    // ---- Hold-to-charge deflect + rally heat --------------------------------
    // Wires ball.js's pure, unit-tested chargeProfile/ballHeatLevel helpers into
    // the live deflect loop (they previously had no caller in game.js).
    // Charge: hold the deflect button while the ball is within attack range or
    // orbiting you — power/spread apply to whichever deflect/orbitRelease
    // actually connects next; movementScale slows you while winding up.
    // Heat: every successful deflect (any source) restacks rallyCount into
    // ballHeatLevel's ratio scale and tints the trail — this.heatTier drives HUD.
    _updateCharge(dt) {
        const eligible = this.player.alive
            && this.state === 'PLAYING'
            && this.ball.active
            && !!this.player._deflectHeld
            && (this.ball.isInAttackRange(this.player.position)
                || (this.ball.state === 'orbiting' && this.ball.heldPlayer === this.player));
        if (!eligible) {
            if (this._charging) this._cancelCharge();
            return;
        }
        if (!this._charging) {
            this._charging = true;
            this._chargeHeldSeconds = 0;
            this._preChargeGlow = this.ball._affixGlowColor;
        }
        this._chargeHeldSeconds = Math.min(this._chargeHeldSeconds + dt, CHARGE_OVERCHARGE_SECONDS);
        const profile = chargeProfile(this._chargeHeldSeconds);
        this.chargeRatio = profile.ratio;
        this.player._chargeMoveScale = profile.movementScale;
        const glowBase = this._preChargeGlow ?? this.ball.skinConfig?.glow ?? 0xff8844;
        this.ball._affixGlowColor = this._lerpHex(glowBase, BALL_HEAT_TIERS[1].color, profile.ratio);
    }

    // Cancels an in-progress charge without consuming it — button released
    // early, ball left range/orbit, death, or a state change out of PLAYING.
    // Restores movement + glow to their pre-charge values.
    _cancelCharge() {
        this._charging = false;
        this._chargeHeldSeconds = 0;
        this.chargeRatio = 0;
        this.player._chargeMoveScale = 1;
        if (this.ball) this.ball._affixGlowColor = this._preChargeGlow;
        this._preChargeGlow = null;
    }

    // Consumes the current charge at the moment of an actual deflect/orbit
    // release: returns the chargeProfile snapshot (or null when no charge was
    // active) and resets state exactly like _cancelCharge.
    _releaseCharge() {
        if (!this._charging) return null;
        const profile = chargeProfile(this._chargeHeldSeconds);
        this._cancelCharge();
        return profile;
    }

    // Deterministic aim perturbation for charge spread — seeded by rallyCount
    // (never Math.random) so replays/tests get identical output for identical
    // rally state. Returns an angle in [-spread, spread] radians.
    _seededSpreadAngle(spread) {
        if (!spread) return 0;
        const seed = Math.sin((this.rallyCount + 1) * 12.9898) * 43758.5453;
        const frac = seed - Math.floor(seed);
        return (frac * 2 - 1) * spread;
    }

    // Rotates dir.{x,z} around Y by the seeded spread angle, in place (dir is
    // always a fresh per-deflect Vector3, never a shared/pooled one).
    _applyChargeSpread(dir, spread) {
        const angle = this._seededSpreadAngle(spread);
        if (!angle) return dir;
        const cos = Math.cos(angle);
        const sin = Math.sin(angle);
        const x = dir.x * cos - dir.z * sin;
        const z = dir.x * sin + dir.z * cos;
        dir.x = x;
        dir.z = z;
        return dir;
    }

    _lerpHex(fromHex, toHex, t) {
        const clamped = t < 0 ? 0 : t > 1 ? 1 : t;
        const fr = (fromHex >> 16) & 0xff, fg = (fromHex >> 8) & 0xff, fb = fromHex & 0xff;
        const tr = (toHex >> 16) & 0xff, tg = (toHex >> 8) & 0xff, tb = toHex & 0xff;
        const r = Math.round(fr + (tr - fr) * clamped);
        const g = Math.round(fg + (tg - fg) * clamped);
        const b = Math.round(fb + (tb - fb) * clamped);
        return (r << 16) | (g << 8) | b;
    }

    // Rally heat — call once per successful deflect (not per frame). Feeds
    // rallyCount directly into ballHeatLevel's speed-ratio scale (baseSpeed=1)
    // so consecutive deflects climb the same cool->overdrive tiers the ball's
    // own speed-based heat uses (rally 2 -> warm, 4 -> blazing, 5 -> overdrive).
    _applyRallyHeat() {
        const heat = ballHeatLevel(this.rallyCount, 1);
        this.heatTier = heat.tier;
        this.heatColor = heat.color;
        this.heatProgress = heat.progress;
        this.heatIntensity = heat.intensity;
        if (this.ball) this.ball._affixTrailColor = heat.color;
        return heat;
    }

    // One local presentation path keeps solo and client prediction equally
    // readable. It is copy only: no extra sound, animation, trail, reward,
    // authority or input mutation can be replayed by an authoritative echo.
    _presentLocalDeflectResult(result) {
        if (!result) return;
        this.onDeflectResult?.(result);
        this.ui.showMessage?.(result.message, result.duration, {
            priority: result.priority,
            tone: result.tone
        });
    }

    _clearLocalDeflectAttempt() {
        this._localDeflectAttemptActive = false;
        this._localDeflectAttemptHit = false;
        this._localDeflectAttemptResolved = false;
        this._localDeflectAttemptRemaining = 0;
        this._localDeflectAttemptWindow = 0;
    }

    _markLocalDeflectAttemptHit() {
        if (!this._localDeflectAttemptActive) return;
        this._localDeflectAttemptActive = false;
        this._localDeflectAttemptHit = true;
        this._localDeflectAttemptResolved = true;
        this._localDeflectAttemptRemaining = 0;
        this._localDeflectAttemptWindow = 0;
    }

    // A swing is only eligible when this local player is the live assigned
    // target. Multiplayer stays presentation-only; the offline penalty uses the
    // same authoritative damage helper and Instagib invariant as a ball hit.
    _updateLocalDeflectAttempt(dt) {
        const ball = this.ball;
        const player = this.player;
        const liveTarget = this.state === STATES.PLAYING
            && player?.alive !== false
            && !this.ui?.spectating
            && !!ball?.active
            && ball.targetPlayer === player;
        // G2: runs after the frame's contact resolution; a swing in its live
        // tail (player.swingTail) can still connect, so it is not a whiff yet.
        const swingTail = player?.swingTail === true;
        const slashSwing = (player?.attacking || swingTail) && player.knifeAttackType !== 'stab';

        // A confirmed contact closes this click even if an external adapter has
        // not cleared the attack pose by the next simulation tick yet.
        if (this._localDeflectAttemptResolved) {
            if (!slashSwing) this._clearLocalDeflectAttempt();
            return;
        }

        if (!this._localDeflectAttemptActive) {
            if (!liveTarget || !slashSwing) return;
            const swingWindow = Number(player.attackActive) || Number(player.attackCooldown) || Number(player.attackDuration) || 0.34;
            this._localDeflectAttemptActive = true;
            this._localDeflectAttemptHit = false;
            this._localDeflectAttemptWindow = Math.max(0.01, swingWindow);
            this._localDeflectAttemptRemaining = this._localDeflectAttemptWindow;
            return;
        }

        // State/target loss is not a player miss. Silently discard stale local
        // attempts on death, pause/round exit, assignment changes and inactive balls.
        if (!liveTarget) {
            this._clearLocalDeflectAttempt();
            return;
        }
        if (this._localDeflectAttemptHit) {
            this._clearLocalDeflectAttempt();
            return;
        }

        this._localDeflectAttemptRemaining = Math.max(
            0,
            this._localDeflectAttemptRemaining - Math.max(0, Number(dt) || 0)
        );
        if (slashSwing && (this._localDeflectAttemptRemaining > 0 || swingTail)) return;

        const playerPosition = player.position;
        const ballPosition = ball.position;
        const velocity = ball.velocity;
        const dx = playerPosition?.x - ballPosition?.x;
        const dy = playerPosition?.y - ballPosition?.y;
        const dz = playerPosition?.z - ballPosition?.z;
        const vx = velocity?.x;
        const vy = velocity?.y;
        const vz = velocity?.z;
        const distance = Math.hypot(dx, dy, dz);
        const speed = Math.hypot(vx, vy, vz);
        const closing = dx * vx + dy * vy + dz * vz;
        const reliableEta = Number.isFinite(distance)
            && Number.isFinite(speed)
            && speed > 0.01
            && Number.isFinite(closing)
            && closing > 0
            ? distance / speed
            : null;
        const isEarly = reliableEta !== null && reliableEta > this._localDeflectAttemptWindow;
        this._clearLocalDeflectAttempt();
        // A whiff is feedback only — it never costs health. Dying to your own
        // mistimed swing ("Killed by missed deflect") felt unfair; only the ball
        // itself can hit you.
        this.onReplayEvent?.({
            type: 'missDeflect',
            data: { early: isEarly, lethal: false }
        });
        this.ui.showMessage?.(
            t(isEarly ? 'match.earlySwing' : 'match.missedDeflect'),
            650,
            { priority: 0, tone: 'deflect-miss' }
        );
        this.audio.playCue?.('deflect-reject');
    }

    // Uses only aim + current contact position so it is frame-rate independent and
    // can run identically for local prediction and host-side remote validation.
    _isDeflectFacingBall(aimDir, origin, ballPosition) {
        const dx = ballPosition?.x - origin?.x;
        const dy = ballPosition?.y - origin?.y;
        const dz = ballPosition?.z - origin?.z;
        const aimLength = Math.hypot(aimDir?.x, aimDir?.y, aimDir?.z);
        const ballLength = Math.hypot(dx, dy, dz);
        if (!Number.isFinite(aimLength) || !Number.isFinite(ballLength) || aimLength < 1e-4 || ballLength < 1e-4) {
            // At an exact contact point there is no meaningful facing vector; keep
            // the established range/swept-hit rules as the authority in that case.
            return ballLength < 1e-4;
        }
        const facingDot = (aimDir.x * dx + aimDir.y * dy + aimDir.z * dz) / (aimLength * ballLength);
        return Number.isFinite(facingDot) && facingDot >= DEFLECT_MIN_FACING_DOT;
    }

    // G3 click lead (ms): how long before the ball would have reached the local
    // body the swing opened = swing age + straight-line time from the current
    // ball state to the G1 hit capsule (same feet/height/radius as the hit test).
    // Must be read before deflectWithAim mutates the ball. Non-finite → NORMAL.
    _localDeflectLeadMs() {
        const player = this.player;
        const ball = this.ball;
        const hitBonus = ball.effectiveHitRange ? ball.effectiveHitRange - ball.hitRange : 0;
        const sizeScale = player._sizeScale || 1;
        const contactMs = predictContactMs(
            ball.position,
            ball.currentSpeed,
            player.position.x,
            player.position.z,
            targetFeetY(player),
            1.7 * sizeScale,
            (0.4 + hitBonus) * sizeScale,
            ball.radius
        );
        // Half-frame compensation: the click landed somewhere in the frame of
        // length swingClickDt, so subtract half of it (unbiased measured lead).
        // G2: ball.position is the in-frame contact point, _deflectContactOffset
        // seconds after the frame-start state swingAge is measured against.
        const swingAge = Number(player.swingAge);
        const clickDt = Number(player.swingClickDt);
        const contactOffset = Number(this._deflectContactOffset);
        const swingSeconds = (Number.isFinite(swingAge) ? swingAge : 0)
            - (Number.isFinite(clickDt) && clickDt > 0 ? clickDt / 2 : 0)
            + (Number.isFinite(contactOffset) ? contactOffset : 0);
        const leadMs = swingSeconds * 1000 + contactMs;
        return leadMs > 0 ? leadMs : 0;
    }

    // Host authority for a remote deflect's click lead. The contact part is the
    // host's own: the accepted contact point (resolvedBallPos), the host ball's
    // currentSpeed and the G1 capsule at attackPos (remote-proxy feet = eye y −
    // 1.7). The only client input is the bounded `sa` swing-age hint; a missing
    // or invalid hint returns Infinity (NORMAL). Never reads a client tier,
    // perfect flag or contact time.
    // R1 known P2P limit: `sa` is self-reported, so a modified client can send
    // sa=0 and have every accepted deflect graded on host-predicted contact
    // alone. Not solved here; accept/reject never depends on it.
    _remoteDeflectLeadMs(p, attackPos, resolvedBallPos, swingAgeHint) {
        const swingAgeMs = sanitizeRemoteSwingAgeMs(swingAgeHint);
        if (swingAgeMs === null) return Infinity;
        const ball = this.ball;
        const hitBonus = ball.effectiveHitRange ? ball.effectiveHitRange - ball.hitRange : 0;
        const sizeScale = p?._sizeScale || 1;
        this._remoteFeetProbe ??= { eyeY: 0, getFeetY() { return this.eyeY - 1.7; } };
        this._remoteFeetProbe.eyeY = attackPos.y;
        return swingAgeMs + predictContactMs(
            resolvedBallPos,
            ball.currentSpeed,
            attackPos.x,
            attackPos.z,
            targetFeetY(this._remoteFeetProbe),
            1.7 * sizeScale,
            (0.4 + hitBonus) * sizeScale,
            ball.radius
        );
    }

    // Returns false when the facing gate rejects the contact (ball untouched),
    // true once the deflect has been applied.
    handlePlayerDeflection() {
        const pos = this.player.getPosition();
        const aimDir = this.player.getAimDirection();
        const team = this.player.team;
        const isClientCP = this.network?.connected && !this.network?.isHost;

        // Skill check: a rear/out-of-view click never becomes a 360-degree
        // proximity hit. P2P prediction uses this same gate as host authority.
        if (!this._isDeflectFacingBall(aimDir, pos, this.ball.position)) {
            if (!isClientCP && this._firstSoloAimFeedbackPending) {
                this._firstSoloAimFeedbackPending = false;
                this.player.attacking = false;
                this._clearLocalDeflectAttempt();
                this.ui.showMessage?.(t('match.ballBehind'), 900);
                this.audio.playCue?.('deflect-reject');
            }
            return false;
        }
        this._cancelPendingLethalHit(this.player);
        // Tier input for both branches below, read before the ball is mutated.
        const deflectLeadMs = this._localDeflectLeadMs();

        // Charge consume — power/spread apply to *this* deflect if the button
        // was held (see _updateCharge). Both branches below reuse chargedPower.
        const chargeResult = this._releaseCharge();
        const chargedPower = chargeResult ? this.player.deflectPower * chargeResult.power : this.player.deflectPower;
        if (chargeResult && chargeResult.spread > 0) this._applyChargeSpread(aimDir, chargeResult.spread);
        // Short FOV punch on a charged release — reuses player.js's camera-kick
        // decay curve, just on the fov axis instead of pitch.
        if (chargeResult && chargeResult.ratio > 0.15) this.player.fovKick(2 + chargeResult.ratio * 4);

        // ponytail: client-side prediction. Deflect locally for instant feedback,
        // send intent to host. Host broadcasts authoritative state to correct if needed.
        if (isClientCP) {
            this.player.attacking = false;
            this.player._p2pAttackQueued = false;
            // Predict deflection locally
            const flick = this.player.getFlick();
            const nextTarget = this._goalRush ? null : this.getAimedEnemy(pos, aimDir, team);
            const result = this.ball.deflectWithAim(pos, aimDir, nextTarget, flick, null, chargedPower);
            this._markLocalDeflectAttemptHit();
            if (nextTarget) this.ball.setTarget(nextTarget);
            if (this.ball._affixSplit) this.spawnSplitBall(this.ball, 5, this.player);
            this.lastDeflector = this.player;
            this.lastDeflectorTeam = team;
            this._pushDeflectHistory(this.playerName);
            this.ball.lastShotBy = this.playerName;
            this._recordShotOrigin();
            this.rallyCount++;
            this._applyRallyHeat();
            this.player.onSuccessfulDeflect();
            this.scoreboard.recordDeflection(this.playerName);
            // Update ball smoothing target to match predicted state
            this._ballTarget = {
                x: this.ball.position.x, y: this.ball.position.y, z: this.ball.position.z,
                vx: this.ball.velocity.x, vy: this.ball.velocity.y, vz: this.ball.velocity.z
            };
            this._ballTargetTime = performance.now();
            // Hold back host ball packets stamped before the host can have seen this attack.
            this._ballPredictGuardUntil = this.network?.predictionGuardHostTime?.() || 0;
            // Send attack intent to host for authoritative processing
            const localFlick = this.player.getFlick();
            this.network?.sendAttack?.({
                attackId: `${this.network?.playerId || 'client'}:${this._attackSeq = (this._attackSeq || 0) + 1}`,
                name: this.playerName, team: this.player.team,
                x: pos.x, y: pos.y, z: pos.z,
                ax: aimDir.x, ay: aimDir.y, az: aimDir.z,
                bx: this.ball.position.x, by: this.ball.position.y, bz: this.ball.position.z,
                ping: Math.min(250, Math.max(0, this.network?.getPing?.() || 0)),
                action: this.player.knifeAttackType === 'stab' ? 'stab' : 'slash',
                flick: { vertical: localFlick?.vertical || 0, horizontal: localFlick?.horizontal || 0, power: localFlick?.power || 0 },
                // G3: swing age hint (integer ms). The host bounds it and adds its
                // own predicted contact; it is the only timing input it takes.
                // Same half-frame click compensation as the local lead, so host and
                // client grade identical input the same way.
                sa: Math.min(400, Math.max(0, Math.round(((Number(this.player.swingAge) || 0) - (Number(this.player.swingClickDt) || 0) / 2) * 1000)))
            });
            // Effects
            this.player.kick(result.shot);
            this.audio.playSfx(result.shot === 'spike' ? 'tf2_frying_pan' : 'tf2_hit', 0.35);
            this.audio.playDeflect(result.shot, pos);
            this.audio.playWhoosh(this.ball.getSpeed(), pos);
            const slashDir = new THREE.Vector3().subVectors(this.ball.position, pos).normalize();
            this.juice.slashEffect(pos.clone().add(new THREE.Vector3(0, 1, 0)), slashDir, 0x00ffee);
            this.juice.sparks(this.ball.position.clone(), 0xff8844, 6);
            this.juice.shake(0.08);
            // Prediction gets the same local timing read as solo. It does not
            // mutate its chain/reward state; host authority still reconciles it.
            this._presentLocalDeflectResult(getDeflectPresentation({
                leadMs: deflectLeadMs,
                shot: result.shot,
                speedPercent: (this.ball.getSpeed() / this.ball.baseSpeed) * 100
            }));
            if (!this._practiceMode) this._notePersonalDeflect(classifyDeflectLead(deflectLeadMs) === 'perfect');
            return true;
        }

        if (!this.network?.connected) this._firstSoloAimFeedbackPending = false;

        // Goal Rush: the objective is the goal, not a player, so a deflect flies where you
        // aim instead of homing onto an enemy. ball.js physics is untouched (AGENTS.md rule 7)
        // — target selection has always lived here, and setTarget(null) resets steering.
        const nextTarget = this._goalRush ? null : this.getAimedEnemy(pos, aimDir, team);
        const flick = this.player.getFlick();
        const momentum = this.player._frameVel;
        const result = this.ball.deflectWithAim(pos, aimDir, nextTarget, flick, momentum, chargedPower);
        this._markLocalDeflectAttemptHit();
        if (nextTarget) this.ball.setTarget(nextTarget);
        if (this.ball._affixSplit) this.spawnSplitBall(this.ball, 5, this.player);

        // Blazer pasif: top hedefi yakar
        if (nextTarget && this.player.passive === 'burn_touch') {
            nextTarget._burnTimer = 2;
        }
        // Frost pasif: top hedefi yavaşlatır
        if (nextTarget && this.player.passive === 'chill_touch') {
            nextTarget._chillTimer = 2;
        }

        // Consume the swing so one click = one deflect (no multi-hit spam).
        this.player.attacking = false;

        this.lastDeflector = this.player;
        this.lastDeflectorTeam = team;
        this._claimOpeningOwner(this.player);
        this._pushDeflectHistory(this.playerName);
        this.ball.lastShotBy = this.playerName;
        this._recordShotOrigin();
        this.rallyCount++;
        this._applyRallyHeat();
        this.player.onSuccessfulDeflect();
        this.scoreboard.recordDeflection(this.playerName);
        // Shot-dependent SFX: spike=pan clang, flat=standard hit
        const shotSfx = result.shot === 'spike' ? 'tf2_frying_pan' : 'tf2_hit';
        this.audio.playSfx(shotSfx, 0.35);
        this.audio.playDeflect(result.shot, pos);
        this.audio.playWhoosh(this.ball.getSpeed(), pos);

        // Camera punch + screen kick for game feel
        this.player.kick(result.shot);

        // Genji-style deflect slash effect
        const slashDir = new THREE.Vector3().subVectors(this.ball.position, this.player.getPosition()).normalize();
        this.juice.slashEffect(this.player.getPosition().clone().add(new THREE.Vector3(0, 1, 0)), slashDir, 0x00ffee);

        // Tier = click lead (read above, before deflectWithAim): PERFECT/GREAT/NORMAL.
        const resolvedDeflect = resolvePerfectDeflect({
            leadMs: deflectLeadMs,
            at: performance.now(),
            chain: this.perfectDeflectChain,
            homingStrength: this.ball.homingStrength || 0
        });
        this.perfectDeflectChain = resolvedDeflect.chain;
        const timingTier = resolvedDeflect.tier;
        const isPerfect = timingTier === 'perfect';
        this.matchAnalytics.recordDeflect({
            player: {
                id: this.network?.playerId || 'local',
                name: this.playerName,
                team
            },
            tier: timingTier || 'normal'
        });
        if (this._practiceMode) {
            this._practiceAttemptHit = true;
            this.practiceMetrics.recordAttempt({
                hit: true,
                tier: timingTier || 'normal',
                reactionMs: Number.isFinite(deflectLeadMs) ? Math.max(0, deflectLeadMs) : null
            });
            this.onPracticeMetrics?.(this.practiceMetrics.summary());
        }
        if (this.guidedDrill.active && this.guidedDrill.openAttemptId !== null) {
            let directionErrorDeg = null;
            const drillSnapshot = this.guidedDrill.snapshot();
            if (drillSnapshot.stage.id === 'direction') {
                const outgoing = this.ball.velocity.clone().normalize();
                const desired = this._guidedDrillTargetPosition.clone()
                    .sub(this.ball.position)
                    .normalize();
                directionErrorDeg = Math.acos(
                    THREE.MathUtils.clamp(outgoing.dot(desired), -1, 1)
                ) * 180 / Math.PI;
            }
            this.guidedDrill.resolveAttempt({
                attemptId: this.guidedDrill.openAttemptId,
                hit: true,
                tier: timingTier || 'normal',
                directionErrorDeg
            });
            this.ball.deactivate();
            this.onGuidedDrillUpdate?.(this.guidedDrill.snapshot());
        }
        let perfectCooldownCut = 0;
        // Every accepted deflect re-owns the ✨PERFECT hit tag: set on perfect,
        // cleared otherwise so a later ordinary deflect cannot inherit it.
        this.ball.lastPerfectBy = isPerfect ? this.player : null;
        if (isPerfect) {
            // Perfect deflect improves timing/reward, not rally speed.
            // Hit-stop freezes Game.update (the whole simulation), so it is
            // solo/offline only: in a connected match it would stall the host's
            // authoritative sim for every peer. The rest of the juice stays.
            if (!this.network?.connected) this.juice.hitStop(100); // 100ms donma (daha vurucu impact)
            this.juice.shake(0.35);      // daha güçlü shake
            this.juice.sparks(this.ball.position.clone(), 0xffbb00, 16);
            this.juice.shockwave(this.ball.position.clone(), 0xffbb00); // Altın şok dalgası!
            this.juice.burst(this.ball.position.clone(), 0xffcc33, 14, 9); // Altın radyal parçacık patlaması (perfect)
            this.juice.addCombo();
            this.ui.showCombo(this.juice.combo, this.juice.maxCombo);
            // V3_UX_ROADMAP.md 3.3: chained perfect deflects shave flat seconds off the
            // equipped skill's cooldown (skills.js perfectDeflectCooldownCut), capped per
            // round. Client-side only — see report for the P2P host-authoritative audit.
            perfectCooldownCut = this._applyPerfectDeflectCooldownCut(this.player, this.perfectDeflectChain.count, 'local');
            // The shared presentation below owns the readable toast. Keep the
            // cooldown benefit in its own HUD/skill state without replacing it.
            this.audio.playSfx('tf2_crit', 0.65, comboPitchRate(comboTier(this.juice.combo)));
        } else {
            // Normal deflect — spark + small flash for impact feel
            this.juice.sparks(this.ball.position.clone(), 0xff8844, 8);
            this.juice.shockwave(this.ball.position.clone(), 0xff8844);
            this.juice.burst(this.ball.position.clone(), 0xff8844, 8, 7); // Radyal parçacık patlaması
            this.juice.shake(0.1);
            this.juice.flash(0.15);
        }

        const spd = Math.round((this.ball.getSpeed() / this.ball.baseSpeed) * 100);
        if (result.shot === 'spike') this.spikeCount++;
        if (!this._practiceMode) this._notePersonalDeflect(isPerfect);
        this._presentLocalDeflectResult({
            ...getDeflectPresentation({
                leadMs: deflectLeadMs,
                chain: this.perfectDeflectChain.count,
                shot: result.shot,
                speedPercent: spd
            }),
            reward: resolvedDeflect.reward,
            cooldownCut: perfectCooldownCut
        });
        return true;
    }

    handleBotDeflection(bot) {
        const pos = bot.getPosition();
        const nextTarget = this.pickBotTarget(bot, pos);
        if (!nextTarget) return;
        this.ball.lastPerfectBy = null; // bots are never graded; clears any stale ✨PERFECT tag (mishit too)

        // Mishit: bot committed but missed — apply a randomized spread to the aim
        // so the ball deflects off-target (bot.js sets _mishit = true when the
        // mishit-rate dice rolls against the bot).
        if (bot._mishit) {
            const baseDir = new THREE.Vector3().subVectors(nextTarget.getPosition(), pos).normalize();
            // 10-30° spread: bot aims vaguely toward the target but it's off enough
            // that a human can read "this was a mistake and I can punish it".
            const spreadAngle = 0.15 + Math.random() * 0.35; // ~8.5° to 20°
            const axis = new THREE.Vector3(
                Math.random() - 0.5,
                Math.random() * 0.3,
                Math.random() - 0.5
            ).normalize();
            baseDir.applyAxisAngle(axis, spreadAngle);
            baseDir.normalize();
            this.ball.deflectWithAim(pos, baseDir, nextTarget,
                { vertical: (Math.random() - 0.3) * 30, horizontal: (Math.random() - 0.5) * 15, power: 0.35 + Math.random() * 0.3 },
                null, bot.deflectPower * 0.8);
            bot._mishit = false;
            if (this.ball._affixSplit) this.spawnSplitBall(this.ball, 5, bot);
            this.ball.setTarget(nextTarget);
            this._applyBeginnerIncomingAssist(nextTarget);
            this.lastDeflector = bot;
            this.lastDeflectorTeam = bot.team;
            this._pushDeflectHistory(bot.name);
            this.ball.lastShotBy = bot.name;
            this._recordShotOrigin();
            this.rallyCount++;
            this._applyRallyHeat();
            this.scoreboard.recordDeflection(bot.name);
            this.audio.playSfx('tf2_hit', 0.3);
            this.audio.playDeflect(undefined, pos);
            return;
        }

        // Botlar da lob/spike atsın — difficulty'e göre çeşitlilik, round tendency ile hafif kaydırılır
        const diff = bot.difficulty || 'medium';
        const baseSkillRate = diff === 'hard' ? 0.4 : diff === 'medium' ? 0.2 : 0.05;
        // Difficulty invariance: the tendency-biased trick-shot rate is capped at the
        // next tier's own base rate, so an easy bot's tendency can never make it play
        // tricks as often as a medium bot does by default (bot.js TENDENCY_BOUNDS.shotBias).
        const nextTierSkillRate = diff === 'hard' ? 0.5 : diff === 'medium' ? 0.4 : 0.2;
        const skillRate = Math.max(0, Math.min(nextTierSkillRate, baseSkillRate + (bot._tendencyShotBias || 0)));
        const lobLean = bot._tendencyLobBias || 0;
        const aimDir = new THREE.Vector3().subVectors(nextTarget.getPosition(), pos).normalize();
        if (Math.random() < skillRate) {
            const fakeFlick = {
                vertical: Math.random() < (0.5 + lobLean) ? -35 : 35, // -35=lob, 35=spike (see ball.js deflectWithAim)
                horizontal: (Math.random() - 0.5) * 20,
                power: 0.4 + Math.random() * 0.4
            };
            this.ball.deflectWithAim(pos, aimDir, nextTarget, fakeFlick, null, bot.deflectPower);
        } else {
            this.ball.deflect(pos, nextTarget.getPosition(), bot.deflectPower);
        }
        if (this.ball._affixSplit) this.spawnSplitBall(this.ball, 5, bot);
        this.ball.setTarget(nextTarget);
        this._applyBeginnerIncomingAssist(nextTarget);

        // Bot pasifleri
        if (bot.passive === 'burn_touch') nextTarget._burnTimer = 2;
        if (bot.passive === 'chill_touch') nextTarget._chillTimer = 2;

        this.lastDeflector = bot;
        this.lastDeflectorTeam = bot.team;
        this._claimOpeningOwner(bot);
        this._pushDeflectHistory(bot.name);
        this.ball.lastShotBy = bot.name;
        this._recordShotOrigin();
        this.rallyCount++;
        this._applyRallyHeat();
        bot.onSuccessfulDeflect();
        this.scoreboard.recordDeflection(bot.name);
        this.audio.playSfx('tf2_hit', 0.35);
        this.audio.playDeflect(undefined, pos);
        this.audio.playWhoosh(this.ball.getSpeed(), pos);

        const spd = Math.round((this.ball.getSpeed() / this.ball.baseSpeed) * 100);
        this.ui.showMessage(t('match.rally', { count: this.rallyCount, speed: spd }), 800);
    }

    activateUltimate(ult) {
        this.ui.showMessage?.(`⚡ ${ult.name}!`, 2000);
        this.juice.slowMo(0.5, 0.5);
        this.juice.shake(0.5);
        switch (this.player.charId) {
            case 'tank':
                this.player.shield += 100;
                this.player._damageReduction = 0.3;
                this.player.startUltimateEffect(ult.duration, () => { this.player._damageReduction = 0; });
                break;
            case 'scout':
                this.player.speed *= 1.5;
                this.player._transparent = true;
                this.player.startUltimateEffect(ult.duration, () => {
                    // Never below base: a speed pickup may have reset speed meanwhile.
                    this.player.speed = Math.max(this.player._baseSpeed || 0, this.player.speed / 1.5);
                    this.player._transparent = false;
                });
                break;
            case 'sniper':
                this.ball._pierceWalls = true;
                this.ball.currentSpeed *= 1.5;
                this.player.ultimateActive = false;
                break;
            case 'guardian':
                this.getAllTargets().filter(p => p.team === this.player.team && p.alive).forEach(p => {
                    p.hp = Math.min(p.maxHp, p.hp + p.maxHp * 0.3);
                });
                this.player.ultimateActive = false;
                break;
            case 'rally':
                this.ball.currentSpeed *= 1.5;
                this.ball.velocity.multiplyScalar(1);
                this.player.startUltimateEffect(ult.duration);
                break;
            case 'blazer':
                this.player.startUltimateEffect(ult.duration);
                break;
            case 'frost':
                if (this.ball.active) {
                    this.ball._frozenTimer = 3;
                    this.ball.velocity.multiplyScalar(0.01);
                }
                this.player.startUltimateEffect(ult.duration);
                break;
            default:
                this.player.startUltimateEffect(ult.duration);
        }
    }

    // G2: deflect vs body hit decided at the exact point along this frame's
    // ball path A = _prevPosition → B = position (event time = frame start +
    // s·dt), so the result no longer depends on where frame edges fall.
    // Earliest event wins, ties → deflect (local player before bots). A deflect
    // puts the ball back on its contact point before the existing handler runs,
    // then _followThroughDeflect flies the rest of the frame on the new
    // velocity (no lost travel, no rendered snap back). Deflects are
    // resolved here on the host/solo only (`authoritative`). Body hits keep the
    // G1 decision (end point + swept samples) and take only their in-frame time
    // from the analytic capsule entry. _forceHit applies only when nothing else
    // connected. Returns 'deflect', 'hit' or null.
    _resolveFrameContacts(dt, authoritative, bounced = false) {
        const ball = this.ball;
        if (!ball.active) return null;
        const frame = this._frameContact ??= {
            sphere: { enter: -1, exit: -1 },
            swing: { start: 0, end: 0 },
            centre: new THREE.Vector3(),
            end: new THREE.Vector3()
        };
        const frameDt = dt > 0 ? dt : 0;
        const ballPos = ball.position;
        const end = frame.end.copy(ballPos);
        const start = ball._prevPosition || end;
        // A bounce bends this frame's path, so its chord is not where the ball
        // went: deflect spheres then only see the frame-end state (s = 1).
        const deflectFrom = bounced ? end : start;

        // Local player: sphere entry vs the swing's live interval.
        let playerS = Infinity;
        if (authoritative && this.player.alive && this._localSwingInterval(frame.swing)) {
            const eye = this.player.position;
            const radius = ball.attackRange + Math.min(ball.currentSpeed * 0.003, 3.0);
            let enter = segmentSphereEntry(deflectFrom, end, eye, radius, frame.sphere);
            let exit = frame.sphere.exit;
            if (bounced && enter >= 0) enter = exit = 1;
            const s = deflectContactS(enter, exit,
                this._frameFraction(frame.swing.start, frameDt),
                this._frameFraction(frame.swing.end, frameDt));
            if (s >= 0) playerS = s;
        }

        // Bots: sphere entry (getPosition(): feet + 1.2) vs the moment their
        // reaction + wind-up finished inside this frame (advanceDeflectReady).
        let botS = Infinity;
        let deflectBot = null;
        if (authoritative) {
            for (const bot of this.bots) {
                const readyAt = bot.deflectReadyAt;
                if (!(readyAt <= frameDt) || bot.alive === false) continue;
                const centre = frame.centre.set(bot.position.x, bot.position.y + 1.2, bot.position.z);
                let enter = segmentSphereEntry(deflectFrom, end, centre, ball.attackRange, frame.sphere);
                let exit = frame.sphere.exit;
                if (bounced && enter >= 0) enter = exit = 1;
                const s = deflectContactS(enter, exit, this._frameFraction(readyAt, frameDt), 1);
                if (s >= 0 && s < botS) {
                    botS = s;
                    deflectBot = bot;
                }
            }
        }

        // Hit detection — body volume instead of single point.
        // Ball can hit anywhere: head, chest, abdomen, legs.
        // Aimed shots fly straight, so check EVERY enemy of the thrower's team in the
        // ball's path — you damage whoever you actually hit, not just an assigned target.
        // Ghost affix: phases through everyone except its assigned target. (It used
        // to skip every body, so a missed ghost ball circled its target for ever.)
        let hitS = Infinity;
        let hitTarget = null;
        let candidates = null;
        if (this.ball.active && !this._practiceMode && !this.ball._warmup && this.ball._noHitTimer <= 0) {
            const throwerTeam = this.lastDeflectorTeam;
            // Candidates: enemies of the thrower (or just the assigned target as fallback).
            candidates = this._ffa
                ? this.getAllTargets().filter(p => p !== this.lastDeflector && p.alive)
                : (throwerTeam
                    ? this.getAllTargets().filter(p => p.team !== throwerTeam)
                    : (ball.targetPlayer ? [ball.targetPlayer] : []));
            if (ball._affixGhost) candidates = candidates.filter(target => target === ball.targetPlayer);
            // ponytail: actual per-frame displacement (not speed*assumed-dt) — a dt
            // spike (up to the 50ms clamp in main.js) inflates the swept gap just as
            // much as high ball speed does, so measure the real segment length.
            const ballTravelDist = ball._prevPosition ? ball._prevPosition.distanceTo(ballPos) : 0;
            for (const target of candidates) {
                if (!target || target.alive === false) continue;
                const headPos = target.getPosition();
                const hitBonus = ball.effectiveHitRange ? (ball.effectiveHitRange - ball.hitRange) : 0;
                const sizeScale = target._sizeScale || 1;
                const capsuleRadius = (0.4 + hitBonus) * sizeScale;
                // Capsule rides with the body (jump / parkour perch), not the floor.
                const feetY = targetFeetY(target);
                // G1 decision: swept samples (earliest first), then the end point.
                // ponytail: swept check against the actual travelled segment — step
                // count is derived from distance/radius so the sample gap can never
                // exceed the capsule (old speed-only heuristic under-sampled on dt
                // spikes: see sweptHitStepCount in combat.js for the math + tests).
                let sampleS = -1;
                if (ballTravelDist > 0) {
                    const steps = sweptHitStepCount(ballTravelDist, ball.radius + capsuleRadius);
                    if (steps > 0) {
                        this._sweptInterp ??= new THREE.Vector3();
                        for (let s = 1; s <= steps; s++) {
                            const t = s / (steps + 1);
                            this._sweptInterp.lerpVectors(ball._prevPosition, ballPos, t);
                            if (this.capsuleHitTest(this._sweptInterp, headPos, 1.7 * sizeScale, capsuleRadius, feetY)) {
                                sampleS = t;
                                break;
                            }
                        }
                    }
                }
                if (sampleS < 0 && this.capsuleHitTest(ballPos, headPos, 1.7 * sizeScale, capsuleRadius, feetY)) sampleS = 1;
                if (sampleS < 0) continue;
                // In-frame time of that hit: the exact capsule entry (never later
                // than the first sample inside).
                const entry = segmentCapsuleEntry(start, end, feetY, 1.7 * sizeScale, headPos.x, headPos.z, ball.radius + capsuleRadius);
                const s = entry >= 0 && entry < sampleS ? entry : sampleS;
                if (s < hitS) {
                    hitS = s;
                    hitTarget = target;
                }
            }
        }

        // Earliest event wins; ties → deflect.
        if (playerS <= botS && playerS <= hitS && playerS !== Infinity) {
            ball.position.lerpVectors(deflectFrom, end, playerS);
            this._deflectContactOffset = playerS * frameDt;
            const deflected = this.handlePlayerDeflection();
            this._deflectContactOffset = 0;
            if (!this.player.attacking) this.player.endSwingTail?.();
            if (deflected !== false) return this._followThroughDeflect(deflectFrom, end, playerS, frameDt);
            // Facing gate refused the contact: the frame-end state stands.
            ball.position.copy(end);
        }
        if (deflectBot && botS <= hitS) {
            ball.position.lerpVectors(deflectFrom, end, botS);
            deflectBot.commitDeflect();
            this.handleBotDeflection(deflectBot);
            return this._followThroughDeflect(deflectFrom, end, botS, frameDt);
        }
        if (hitTarget) {
            this.handleHit(hitTarget, frame.centre.lerpVectors(start, end, Math.min(1, hitS)));
            return 'hit';
        }
        if (candidates && ball._forceHit) {
            for (const target of candidates) {
                if (!target || target.alive === false) continue;
                const headPos = target.getPosition();
                // ponytail: proximity forced-hit — top hedefe çok yakınken oyuncu
                // vurmazsa zorunlu hit. Sonsuz döngü engeli + tunneling fix.
                if (this.ball._forceHit) {
                    const px = headPos.x, pz = headPos.z;
                    const py = headPos.y;
                    const dx2 = ballPos.x - px, dz2 = ballPos.z - pz, dy2 = ballPos.y - py;
                    const proxDistSq = dx2 * dx2 + dy2 * dy2 + dz2 * dz2;
                    // ponytail: expanded proximity range for fast balls
                    const effectiveRange = proximityAssistRange(
                        this.ball.currentSpeed,
                        this.ball.aimed ? 0.9 : this.ball._proximityRange
                    );
                    if (proxDistSq < effectiveRange * effectiveRange) {
                        this.handleHit(target);
                        return 'hit';
                    }
                }
            }
        }
        return null;
    }

    // G2 follow-through after an accepted deflect at fraction s of this frame's
    // path from → end: Ball.continueFromContact trims what was drawn past the
    // contact and flies the remaining (1 − s)·dt on the new velocity, so the
    // rendered ball never snaps back from the frame end to the contact point,
    // freezes past it during a hit-stop, or loses up to a frame of travel per
    // deflect. That remainder is body-tested like any frame (deflects stay one
    // per frame). Returns 'deflect', or 'hit' when the remainder hits a body.
    _followThroughDeflect(from, end, s, frameDt) {
        const ball = this.ball;
        if (typeof ball.continueFromContact !== 'function') return 'deflect';
        const rest = s < 1 ? (1 - s) * frameDt : 0;
        const bounced = ball.continueFromContact(rest, from, end);
        if (!(rest > 0) || !ball.active) return 'deflect';
        return this._resolveFrameContacts(rest, false, bounced) === 'hit' ? 'hit' : 'deflect';
    }

    // Seconds after the frame start → fraction of a frame of length dt.
    _frameFraction(seconds, dt) {
        if (dt > 0) return seconds / dt;
        return seconds > 0 ? Infinity : (seconds < 0 ? -Infinity : 0);
    }

    // G2: the local swing's live interval (seconds on this frame's ball clock)
    // from Player.getSwingLiveInterval; a player without it is live all frame
    // while attacking (the pre-G2 rule).
    _localSwingInterval(out) {
        const player = this.player;
        if (typeof player?.getSwingLiveInterval === 'function') return player.getSwingLiveInterval(out);
        if (!player?.isAttacking?.()) return false;
        out.start = -Infinity;
        out.end = Infinity;
        return true;
    }

    // G4: counts target assignments of the live ball by observing
    // ball.targetPlayer (ball.js untouched); idempotent within a frame.
    _trackThreatAssignment() {
        const ball = this.ball;
        const target = ball?.active ? ball.targetPlayer || null : null;
        if (target !== this._threatAssignmentTarget) {
            this._threatAssignmentTarget = target;
            this._threatAssignmentId = (this._threatAssignmentId || 0) + 1;
        }
        return this._threatAssignmentId || 0;
    }

    // G4: straight-line ms until the ball touches the local G1 body capsule
    // (same capsule as the hit test and _localDeflectLeadMs). Allocation-free.
    _localContactMs() {
        const player = this.player;
        const ball = this.ball;
        if (!player?.position || !ball?.position) return Infinity;
        const hitBonus = ball.effectiveHitRange ? ball.effectiveHitRange - ball.hitRange : 0;
        const sizeScale = player._sizeScale || 1;
        return predictContactMs(
            ball.position,
            ball.currentSpeed,
            player.position.x,
            player.position.z,
            targetFeetY(player),
            1.7 * sizeScale,
            (0.4 + hitBonus) * sizeScale,
            ball.radius
        );
    }

    // G4 early-whiff re-arm (Player._recoverFromWhiff): true at most once per
    // target assignment, only while the local player is the live ball's target
    // and the predicted contact lands inside the whiff recovery.
    shouldRearmAfterWhiff(player, recoverySeconds) {
        const ball = this.ball;
        if (player !== this.player || player?.alive === false || !ball?.active) return false;
        if (this.state !== STATES.PLAYING && !(this.state === STATES.COUNTDOWN && ball._warmup)) return false;
        const assignment = this._trackThreatAssignment();
        if (ball.targetPlayer !== player || this._rearmAssignmentId === assignment) return false;
        if (!(this._localContactMs() <= recoverySeconds * 1000)) return false;
        this._rearmAssignmentId = assignment;
        return true;
    }

    // G4 OVERDRIVE telegraph: the first time ball.isOverdrive turns on in a
    // rally (ball life) → 1.2 s banner + 'overdrive-enter' cue, then a small
    // chip with the live ratio (MAX style from 8×) while it stays on. Cleared
    // when the rally ends (ball inactive / respawned under 2×) or the round
    // leaves PLAYING. Presentation only.
    _updateOverdrivePresentation() {
        const ball = this.ball;
        const live = this.state === STATES.PLAYING && !!ball?.active;
        const base = ball?.baseSpeed > 0 ? ball.baseSpeed : 17;
        const ratio = live ? ball.currentSpeed / base : 0;
        if (!live || !(ratio >= OVERDRIVE_RALLY_RESET_RATIO)) {
            if (this._overdriveAnnounced || this._overdriveChipOn) {
                this._overdriveAnnounced = false;
                this._overdriveChipOn = false;
                this.ui?.setOverdrive?.(0);
            }
            return;
        }
        if (ball.isOverdrive !== true) {
            if (this._overdriveChipOn) {
                this._overdriveChipOn = false;
                this.ui?.setOverdrive?.(0);
            }
            return;
        }
        if (!this._overdriveAnnounced) {
            this._overdriveAnnounced = true;
            this.ui?.showOverdriveBanner?.(ratio >= OVERDRIVE_MAX_RATIO);
            this.audio?.playCue?.('overdrive-enter');
        }
        this._overdriveChipOn = true;
        this.ui?.setOverdrive?.(ratio);
    }

    // Body capsule spans [feetY, feetY + playerHeight] (see combat.js#capsuleContact);
    // feetY = 0 is the original floor-anchored capsule.
    capsuleHitTest(ballPos, playerPos, playerHeight = 1.7, capsuleRadius = 0.4, feetY = 0) {
        return capsuleContact(ballPos, playerPos.x, playerPos.z, feetY, playerHeight, capsuleRadius, this.ball.radius);
    }

    // splitBall: the split projectile that connected; it carries its own owner, and
    // its hit leaves the main ball in play.
    handleHit(hitTarget, contactPoint = this.ball.position, splitBall = null) {
        const isClient = this.network?.connected && !this.network?.isHost;
        // Immutable copy: a deferred (grace) hit must not read the ball's later position.
        const contactPos = contactPoint ? { x: contactPoint.x, y: contactPoint.y, z: contactPoint.z } : null;
        const name = hitTarget === this.player ? this.playerName : hitTarget.name;
        const attacker = splitBall ? splitBall.owner : this.lastDeflector;
        const scorerName = resolveKillerName(
            attacker,
            this.player,
            this.playerName,
            splitBall ? splitBall.shotBy : this.ball.lastShotBy,
            name
        );
        const shot = splitBall ? undefined : this.ball.lastShot;
        // G6: knockout/flinch direction = the ball's travel at contact. Latched once per
        // victim so the 80 ms lethal grace (ball may home back) cannot flip it.
        if (!(this._pendingLethalHit && this._pendingLethalVictim === hitTarget)) {
            this._hitDirX = this.ball.velocity?.x || 0;
            this._hitDirZ = this.ball.velocity?.z || 0;
            this._hitDirVictim = hitTarget;
        }
        // Damage is the host's decision (playerHit). A client draws the ball one trip
        // behind the host, so the confirmation lands as the drawn ball does; guessing here
        // killed players the host had already seen deflect, with nothing to undo it.
        if (isClient) return;

        // Host-side hits wait out a grace window: a late client attack (remoteAttack)
        // cancels them. Lethal hits: base 80 ms, scaled by the victim's last known ping.
        // A remote human gets a full round trip for ANY hit: what they saw at the moment
        // of contact, and the swing they answered it with, need that long to get here.
        const rttMs = this._remoteRttMs(hitTarget);
        const live = hitTarget.alive !== false;
        const hitBall = splitBall || this.ball;
        // One ball, one body: this ball's earlier contact is still being settled.
        if (this._pendingLethalHit && this._pendingLethalVictim !== hitTarget && this._pendingHitBall === hitBall) return;
        if (live) {
            // Pre-check lethality without mutating state: the same damage pipeline, kill
            // confirm peeked. Resistance is ignored (it only lowers damage), so the check
            // errs toward granting grace.
            const prospective = this._oneHitKill ? Infinity
                : this._hitDamage(hitTarget, attacker, scorerName, shot, contactPos, true).dmg;
            const lethal = prospective >= (hitTarget.hp || 0) + (hitTarget.shield || 0);
            if (lethal || rttMs > 0) {
                // Collision can remain true for several frames while the ball is
                // inside the capsule. Re-arming this grace timer every frame made
                // an Insta/1v1 hit wait forever and left the round unresolved.
                if (this._pendingLethalHit && this._pendingLethalVictim === hitTarget) return;
                if (this._pendingLethalHit) clearTimeout(this._pendingLethalHit);
                this._pendingLethalVictim = hitTarget;
                this._pendingHitBall = hitBall;
                const contact = rttMs > 0 && contactPos && !splitBall && !this.ball._forceHit
                    ? { ...contactPos, dirX: this._hitDirX, dirZ: this._hitDirZ, dirY: this.ball.velocity?.y || 0, at: performance.now() }
                    : null;
                const graceMs = Math.max(
                    lethal ? scaleLethalGraceMs(80, hitTarget._lastPing) : 0,
                    rttMs > 0 ? remoteHitGraceMs(rttMs) : 0
                );
                this._pendingLethalExpiresAt = performance.now() + graceMs;
                this._pendingLethalHit = setTimeout(() => {
                    this._pendingLethalHit = null;
                    this._pendingLethalVictim = null;
                    this._pendingLethalExpiresAt = 0;
                    this._ballTarget = null;
                    this._ballTargetTime = 0;
                    this._ballPredicting = false;
                    if (contact && this._remoteDodged(hitTarget, contact, rttMs)) return;
                    // Re-check: still alive? (client attack may have deflected)
                    if (hitTarget.alive !== false) {
                        this._doApplyHit(hitTarget, name, scorerName, attacker, shot, contactPos, !!splitBall);
                    }
                }, graceMs);
                return;
            }
        }

        this._doApplyHit(hitTarget, name, scorerName, attacker, shot, contactPos, !!splitBall);
    }

    // Host: measured round trip to a remote human in ms; 0 for the local player and bots.
    _remoteRttMs(entity) {
        if (!entity?._interp || entity.isBotEntity) return 0;
        return Math.min(REMOTE_RTT_CAP_MS, this.network?.getPeerRtt?.(entity.peerId) || 0);
    }

    // The host judged this contact against a pose that is a trip old. By now the pose the
    // victim had while the ball was on THEIR screen has arrived: if the ball's line
    // misses that body, they dodged it.
    _remoteDodged(target, contact, rttMs) {
        const pose = target._interp?.at(contact.at + rttMs / 2);
        const speed = Math.hypot(contact.dirX, contact.dirY, contact.dirZ);
        if (!pose || !(speed > 0)) return false;
        const along = metres => ({
            x: contact.x + contact.dirX / speed * metres,
            y: contact.y + contact.dirY / speed * metres,
            z: contact.z + contact.dirZ / speed * metres
        });
        const scale = target._sizeScale || 1;
        const reach = this.ball.radius + (0.4 + (this.ball.effectiveHitRange || this.ball.hitRange) - this.ball.hitRange) * scale;
        return segmentCapsuleEntry(along(-1), along(3), pose.y - 1.7, 1.7 * scale, pose.x, pose.z, reach + 0.2) < 0;
    }

    _cancelPendingLethalHit(deflector) {
        if (!this._pendingLethalHit || this._pendingLethalVictim !== deflector) return false;
        clearTimeout(this._pendingLethalHit);
        this._pendingLethalHit = null;
        this._pendingLethalVictim = null;
        this._pendingLethalExpiresAt = 0;
        return true;
    }

    _applyAuthoritativeHitDamage(hitTarget, dmg) {
        let lethal = hitTarget.takeDamage(dmg);
        // Instagib is a mode rule, not merely a large damage number. Player and Bot
        // takeDamage intentionally apply shield/resistance, so maxHp damage alone can
        // leave an entity alive. Preserve the one authoritative damage call/stat value,
        // then enforce the mode's terminal HP invariant without mutating defenses.
        if (this._oneHitKill && !lethal) {
            hitTarget.hp = 0;
            lethal = true;
        }
        return lethal || hitTarget.hp <= 0;
    }

    _authoritativeHitState(hitTarget, isLethal) {
        return {
            hp: isLethal ? 0 : hitTarget.hp,
            alive: !isLethal,
            lethal: isLethal
        };
    }

    _claimKillPresentation(attackerName, victimName, rallyCount = 0) {
        const key = `${attackerName || 'Unknown'}\u0000${victimName || 'Unknown'}\u0000${rallyCount}`;
        if (this._killPresentationKeys.has(key)) return false;
        this._killPresentationKeys.add(key);

        const localName = this.playerName || this.player?.name;
        const isLocalVictim = !!localName && victimName === localName;
        const isLocalKiller = !isLocalVictim && !!localName && attackerName === localName;
        // World effects and the match feed are shared, but personal confirmation is
        // not. A client who did not score or die should keep its match-status lane.
        if (!isLocalVictim && !isLocalKiller) return true;

        // Let the immediate impact/round-win layer land, then hold personal result
        // copy long enough to read. Competing match copy is deferred below.
        const delay = 100;
        const duration = 900;
        const now = performance.now();
        this._killConfirmationUntil = Math.max(this._killConfirmationUntil, now + delay + duration);
        if (this._killConfirmationTimer) clearTimeout(this._killConfirmationTimer);
        this._killConfirmationTimer = setTimeout(() => {
            this._killConfirmationTimer = null;
            if (isLocalVictim) {
                if (this._killcamActive) return; // the killcam card already names the killer
                const knownAttacker = attackerName && attackerName !== 'Unknown' && attackerName !== 'Environment';
                this.ui?.showMessage?.(knownAttacker ? t('match.eliminatedBy', { name: attackerName }) : t('match.eliminated'), duration);
                return;
            }
            this.ui?.showMessage?.(t('match.koConfirmed', { name: victimName || t('match.opponent') }), duration);
            this.audio?.playCue?.('kill-confirm');
        }, delay);
        return true;
    }

    _presentLethalImpact(hitPos, victimTeam, attackerName, victimName, rallyCount = 0) {
        if (!this._claimKillPresentation(attackerName, victimName, rallyCount)) return false;
        this.juice.killBurst(hitPos);
        this.juice.hitStop(150);
        this.juice.flash(0.55);
        this.spawnDeathExplosion(hitPos, victimTeam, false);
        // G7 kill stack (≤ 3 layers per role): one impact (recorded OR synth), then
        // the role cue. Killer: kill-confirm (_claimKillPresentation/_grantKillConfirm);
        // victim: tf2_you_are_dead at the death site; observer: the notification.
        this.audio?.playKillImpact?.();
        const localName = this.playerName || this.player?.name;
        if (victimName !== localName && attackerName !== localName) {
            this.audio?.playKillRoleCue?.('observer', { teammate: !!victimTeam && victimTeam === this.player?.team });
        }
        this._onCrowdBigPlay?.();
        return true;
    }

    // --- G6: KNOCKOUT THAT LANDS ---------------------------------------------
    // Everything below is presentation. alive/score/round transition are decided by
    // the callers at t=0 exactly as before; a dead body is already out of every hit
    // and targeting pass (alive === false), it is only kept on screen ~0.9 s.

    /**
     * One presentation per hit. A client predicts a hit (_doApplyHit) and then hears
     * the host confirm it (applyPlayerHit): the first caller presents, the second only
     * applies state. A lethal confirmation after a nonlethal prediction still presents
     * (the kill must land). Keys expire after 1 s — a later hit on the same victim in
     * the same rally (ball respawn takes 3 s) presents normally.
     */
    _claimHitPresentation(victimId, rallyCount = 0, lethal = false) {
        const keys = this._hitPresentationKeys;
        const key = `${victimId || 'Unknown'}\u0000${rallyCount || 0}`;
        const now = performance.now();
        const prior = keys.get(key);
        if (prior && now - prior.at < HIT_PRESENTATION_WINDOW_MS && (prior.lethal || !lethal)) return false;
        keys.delete(key);
        while (keys.size >= HIT_PRESENTATION_KEYS_MAX) keys.delete(keys.keys().next().value);
        keys.set(key, { at: now, lethal: lethal === true });
        return true;
    }

    // Body-push direction: the ball's travel latched at contact when this machine saw
    // the contact itself (handleHit), else the ball velocity — client-smoothed on
    // guests (invokeBallSmoothing). Scalars only.
    _resolveBodyFxDir(target) {
        if (this._hitDirVictim === target && (this._hitDirX || this._hitDirZ)) {
            this._fxDirX = this._hitDirX;
            this._fxDirZ = this._hitDirZ;
            return;
        }
        this._fxDirX = this.ball?.velocity?.x || 0;
        this._fxDirZ = this.ball?.velocity?.z || 0;
    }

    _listBodyFx(entity) {
        if (entity._bodyFxListed) return;
        if (this._bodyFxList.length === 0) this._bodyFxMapId = this.arena?.mapId ?? null;
        entity._bodyFxListed = true;
        this._bodyFxList.push(entity);
    }

    /** Lethal bots and remote proxies only — never the local player. Cosmetic. */
    presentKnockout(victim, dirX = 0, dirZ = 0) {
        if (!victim || victim === this.player || !victim.group?.position || !victim.group.scale) return false;
        const group = victim.group;
        const length = Math.hypot(dirX || 0, dirZ || 0);
        this._clearFlinch(victim);
        victim._koActive = true;
        victim._koTime = 0;
        victim._koDirX = length > 1e-6 ? dirX / length : 0;
        victim._koDirZ = length > 1e-6 ? dirZ / length : 0;
        victim._koBaseX = group.position.x;
        victim._koBaseZ = group.position.z;
        victim._koOffsetX = 0;
        victim._koOffsetZ = 0;
        victim._koScale0 = group.scale.x > 0 ? group.scale.x : 1;
        // Host bots stop updating once dead, so their pose is written here; remote
        // proxies keep their own animator stepping (alive=false → 'dead').
        victim._koProxy = !this.bots.includes(victim);
        if (!victim._koProxy && !victim._koPose) victim._koPose = neutralPose();
        group.visible = true;
        victim.setTargetOutline?.(false); // a corpse is nobody's target
        victim.animator?.play?.('dead');
        this._listBodyFx(victim);
        return true;
    }

    _presentFlinch(victim, dirX = 0, dirZ = 0) {
        if (!victim || victim === this.player || victim._koActive || !victim.rig?.root) return false;
        const length = Math.hypot(dirX || 0, dirZ || 0);
        if (!(length > 1e-6)) return false;
        victim._flinchDirX = dirX / length;
        victim._flinchDirZ = dirZ / length;
        victim._flinchTime = 0;
        this._listBodyFx(victim);
        return true;
    }

    _clearFlinch(entity) {
        entity._flinchTime = -1;
        const root = entity.rig?.root;
        if (root?.position) {
            root.position.x = 0;
            root.position.z = 0;
        }
    }

    _endKnockout(entity, hide) {
        const group = entity.group;
        entity._koActive = false;
        entity._koTime = 0;
        entity._koOffsetX = 0;
        entity._koOffsetZ = 0;
        if (!group) return;
        if (entity._koProxy) {
            if (entity.position) {
                group.position.x = entity.position.x;
                group.position.z = entity.position.z;
            }
        } else if (entity.alive === false) {
            group.position.x = entity._koBaseX;
            group.position.z = entity._koBaseZ;
        }
        // A bot that already respawned owns its grow-in scale; every other body is 1.
        if (entity.alive === false || !(entity.spawnAnim < 1)) group.scale.setScalar(1);
        group.visible = hide ? false : entity.alive !== false && !entity.queuedForNextRound;
    }

    _stepKnockout(entity, dt) {
        const group = entity.group;
        if (!group) return false;
        // Revived/respawned by any path (round start, respawn, host revive).
        if (entity.alive !== false) {
            this._endKnockout(entity, false);
            return false;
        }
        const time = entity._koTime + dt;
        entity._koTime = time;
        if (time >= KNOCKOUT_HIDE_AT) {
            this._endKnockout(entity, true);
            return false;
        }
        const slideT = time >= KNOCKOUT_SLIDE_SECONDS ? 1 : time / KNOCKOUT_SLIDE_SECONDS;
        const rest = 1 - slideT;
        const slide = (1 - rest * rest * rest) * KNOCKOUT_SLIDE_DISTANCE;
        entity._koOffsetX = entity._koDirX * slide;
        entity._koOffsetZ = entity._koDirZ * slide;
        if (entity._koProxy) {
            group.position.x = entity.position.x + entity._koOffsetX;
            group.position.z = entity.position.z + entity._koOffsetZ;
        } else {
            group.position.x = entity._koBaseX + entity._koOffsetX;
            group.position.z = entity._koBaseZ + entity._koOffsetZ;
        }
        let scale = entity._koScale0;
        if (time > KNOCKOUT_SHRINK_START) {
            const shrink = (time - KNOCKOUT_SHRINK_START) / (KNOCKOUT_HIDE_AT - KNOCKOUT_SHRINK_START);
            scale += (KNOCKOUT_END_SCALE - scale) * shrink * shrink;
        }
        group.scale.setScalar(scale);
        group.visible = true;
        if (!entity._koProxy && entity._koPose) entity.rig?.applyPose?.(writeDeadPose(entity._koPose, time / 0.6));
        return true;
    }

    _stepFlinch(entity, dt) {
        const root = entity.rig?.root;
        const time = entity._flinchTime + dt;
        if (!root?.position || time >= FLINCH_SECONDS || entity.alive === false) {
            this._clearFlinch(entity);
            return false;
        }
        entity._flinchTime = time;
        const fade = 1 - time / FLINCH_SECONDS;
        const push = FLINCH_PUSH_DISTANCE * fade * fade;
        const worldX = entity._flinchDirX * push;
        const worldZ = entity._flinchDirZ * push;
        // rig.root is a child of the yawed group: rotate the world push into it.
        const yaw = entity.group?.rotation?.y || 0;
        const cos = Math.cos(yaw);
        const sin = Math.sin(yaw);
        root.position.x = worldX * cos - worldZ * sin;
        root.position.z = worldX * sin + worldZ * cos;
        return true;
    }

    /** Ticks knockouts and flinches on raw dt. Allocation-free. */
    _updateKnockouts(dt) {
        const list = this._bodyFxList;
        if (!list || list.length === 0) return;
        if (this._bodyFxMapId !== (this.arena?.mapId ?? null)) {
            this._resetKnockouts();
            return;
        }
        const step = dt > 0 ? (dt < 0.25 ? dt : 0.25) : 0;
        for (let index = list.length - 1; index >= 0; index--) {
            const entity = list[index];
            const keep = entity._koActive
                ? this._stepKnockout(entity, step)
                : entity._flinchTime >= 0 && this._stepFlinch(entity, step);
            if (keep) continue;
            entity._bodyFxListed = false;
            list[index] = list[list.length - 1];
            list.pop();
        }
    }

    /** Round start, celebration, arena rebuild: every body back to normal now. */
    _resetKnockouts() {
        const list = this._bodyFxList;
        if (!list) return;
        for (let index = 0; index < list.length; index++) {
            const entity = list[index];
            if (entity._koActive) this._endKnockout(entity, false);
            this._clearFlinch(entity);
            entity._bodyFxListed = false;
        }
        list.length = 0;
    }

    _pushKillFeedRow(attacker, attackerTeam, victim, victimTeam, dmg, tag, perfect, headshot) {
        // resolveKillerName's no-shooter sentinel: the ball was never touched since its serve.
        if (attacker === 'Environment') attacker = t('match.openingServe');
        this.killFeed.unshift({
            attacker, victim, attackerTeam, victimTeam, dmg, tag,
            perfect: perfect === true, headshot: headshot === true,
            time: performance.now()
        });
        if (this.killFeed.length > 5) this.killFeed.pop();
        this.ui.renderKillFeed?.(this.killFeed);
    }

    _flashKill() {
        if (typeof document === 'undefined' || !document.body) return;
        document.body.classList.remove('hit-flash');
        void document.body.offsetWidth; // restart the overlay animation on a double kill
        document.body.classList.add('hit-flash');
        if (this._killFlashTimer) clearTimeout(this._killFlashTimer);
        this._killFlashTimer = setTimeout(() => {
            this._killFlashTimer = null;
            document.body.classList.remove('hit-flash');
        }, KILL_FLASH_MS);
    }

    _showMatchMessage(text, duration = 1500) {
        const now = performance.now();
        const delay = Math.max(0, (this._killConfirmationUntil || 0) - now);
        if (delay <= 0) {
            this.ui?.showMessage?.(text, duration);
            return true;
        }
        if (this._deferredMatchMessageTimer) clearTimeout(this._deferredMatchMessageTimer);
        this._deferredMatchMessageTimer = setTimeout(() => {
            this._deferredMatchMessageTimer = null;
            this.ui?.showMessage?.(text, duration);
            this._roundStatusHoldUntil = performance.now() + duration;
        }, delay);
        return false;
    }

    // FFA awards individual points only, so its "tie" is the top two players' scores
    // (the same comparison endGame uses to pick the FFA winner).
    _overtimeScore() {
        if (!this._ffa) return { redScore: this.scoreboard.redScore, blueScore: this.scoreboard.blueScore };
        const [first = 0, second = 0] = [...this.scoreboard.players.values()]
            .map(entry => entry.score).sort((a, b) => b - a);
        return { redScore: first, blueScore: second };
    }

    // What the ROUND_END timer will do on expiry — same decisions, same order as
    // the host branch in update(). Only the solo final-round hand-off reads it.
    _roundEndOutcome() {
        const score = this._overtimeScore();
        const timeUp = this.scoreboard.isTimeUp();
        const maxRounds = this.scoreboard.isMaxRounds();
        return roundEndOutcome({
            overtimeExtends: this._overtimeExtends || 0,
            overtimeComplete: (this._overtimeExtends || 0) > 0 && shouldEndOvertime({
                ...score,
                roundsExtended: this._overtimeExtends
            }),
            goalComplete: !!this._goalRush && Math.max(score.redScore, score.blueScore) >= this._goalScoreToWin,
            regulationComplete: timeUp || maxRounds,
            overtimeWanted: (timeUp || maxRounds) && shouldStartOvertime({ ...score, timeUp, maxRounds })
        });
    }

    _roundEndStatusText(curSec) {
        const score = this._overtimeScore();
        const overtimeComplete = this._overtimeExtends > 0 && shouldEndOvertime({
            ...score,
            roundsExtended: this._overtimeExtends
        });
        const goalComplete = this._goalRush
            && Math.max(score.redScore, score.blueScore) >= this._goalScoreToWin;
        const regulationComplete = this.scoreboard.isTimeUp() || this.scoreboard.isMaxRounds();
        const overtimePending = regulationComplete && shouldStartOvertime({
            ...score,
            timeUp: this.scoreboard.isTimeUp(),
            maxRounds: this.scoreboard.isMaxRounds()
        }) && this._overtimeExtends < 8;
        return overtimeComplete || goalComplete || (regulationComplete && !overtimePending)
            ? t('match.complete')
            : t('match.nextRoundIn', { n: curSec });
    }

    // An untouched serve has no attacker and lastPerfectBy null: null === null is not a PERFECT.
    _isPerfectHit(attacker) {
        return attacker != null && this.ball.lastPerfectBy === attacker;
    }

    _playerHitPacket(hitTarget, name, scorerName, attacker, dmg, isLethal, hitZone) {
        const victimPeerId = hitTarget.peerId || (hitTarget === this.player ? this.network?.peer?.id : null);
        const victimPlayerId = hitTarget.playerId || (hitTarget === this.player ? this.network?.playerId : null);
        const hitPos = hitTarget.getPosition();
        const missTag = hitTarget.consecutiveMisses >= 3 ? ' 💢CRITICAL' : hitTarget.consecutiveMisses >= 1 ? ` (x${hitTarget.consecutiveMisses+1} miss)` : '';
        const perfectTag = this._isPerfectHit(attacker) ? ' ✨PERFECT' : '';
        const hitState = this._authoritativeHitState(hitTarget, isLethal);
        return {
            type: 'playerHit', victimPlayerId, victimPeerId, victimName: name,
            ...hitState,
            dmg, attackerName: scorerName, victimTeam: hitTarget.team,
            hitX: hitPos.x, hitY: hitPos.y, hitZ: hitPos.z,
            missTag, perfectTag, combo: this.juice.combo,
            killStreak: this.killStreak, rallyCount: this.rallyCount,
            hitZone: hitZone.label, hitZoneId: hitZone.zone, vs: this._vitalsSeq
        };
    }

    // Incoming hit damage before the victim's own defenses (takeDamage applies those).
    // peek=true is side-effect free (the kill-confirm bonus is not consumed), for the
    // lethal-grace prediction. The body zone comes from the contact point captured at
    // detection, never from wherever the ball is when deferred damage lands.
    _hitDamage(hitTarget, attacker, scorerName, shot, contactPos, peek = false) {
        // Hasar hesapla: miss ramp + karakter deflectPower + pasifler + combo bonusu
        const base = missRampDamage(BASE_HIT_DAMAGE, hitTarget.consecutiveMisses);
        // juice.combo is the local player's perfect-deflect streak — it must not buff bots/remotes.
        const comboMul = attacker === this.player ? this.juice.getComboMultiplier() : 1;
        let dmg = calcDamage(Math.round(base * comboMul), attacker, hitTarget, shot);
        // Mode/server multiplier (Tank Mode, sv_damagemul) applies to every attacker;
        // the damage pickup is the attacker's own buff on top of it.
        const damageMultiplier = (this._damageMul || 1) * (attacker?._powerUpDamageMul || 1);
        if (damageMultiplier !== 1) dmg = Math.round(dmg * damageMultiplier);
        // Kill-confirm "hot ball" bonus — single-shot damage bump on the shooter's
        // next connecting hit after a kill (docs/V3_UX_ROADMAP.md 3.2).
        const killConfirmMul = scorerName ? this._consumeKillConfirm(scorerName, peek) : 1.0;
        if (killConfirmMul !== 1) dmg = Math.round(dmg * killConfirmMul);
        // Body zone multiplier
        const hitZone = this.getBodyZone(contactPos || this.ball.position, hitTarget.getPosition());
        dmg = Math.round(dmg * hitZone.multiplier);
        // Distance falloff: damage scales down based on thrower distance
        if (attacker) {
            const throwerPos = attacker.getPosition();
            const dist = throwerPos.distanceTo(hitTarget.getPosition());
            dmg = Math.round(dmg * this.getDamageFalloff(dist));
        }
        if (this._oneHitKill) dmg = hitTarget.maxHp;
        return { dmg, hitZone };
    }

    _doApplyHit(hitTarget, name, scorerName, attacker, shot, contactPos = null, splitBall = false) {
        if (hitTarget.alive === false) return;
        const { dmg, hitZone } = this._hitDamage(hitTarget, attacker, scorerName, shot, contactPos);
        const lethal = this._applyAuthoritativeHitDamage(hitTarget, dmg);
        const isLethal = lethal || hitTarget.hp <= 0;
        const analyticsAttacker = {
            id: attacker?.playerId || attacker?.peerId || scorerName || 'unknown',
            name: scorerName || 'Unknown',
            team: attacker?.team
        };
        const analyticsVictim = {
            id: hitTarget.playerId || hitTarget.peerId || name,
            name,
            team: hitTarget.team
        };
        this.matchAnalytics.recordHit({
            attacker: analyticsAttacker,
            victim: analyticsVictim,
            damage: dmg
        });
        if (lethal) {
            this.matchAnalytics.recordKO({
                attacker: analyticsAttacker,
                victim: analyticsVictim
            });
        }
        if (lethal && hitTarget === this.player) {
            this.killStreak = 0;
            if (this.ui) this.ui._comboPinnedUntil = 0;
            this.ui.showCombo?.(0);
        }
        if (lethal && attacker === this.player && hitTarget !== this.player) this.killStreak++;
        // Ball affix on-hit effect (e.g. burn)
        if (this.ball?._affixOnHit) {
            this.ball._affixOnHit(hitTarget);
        }
        if (attacker) attacker.recordDamageDealt(dmg);
        // Ultimate charge: attacker gains from dealing, victim from taking
        if (attacker?.addUltimateCharge) attacker.addUltimateCharge(dmg * 0.3);
        if (hitTarget?.addUltimateCharge) hitTarget.addUltimateCharge(dmg * 0.5);
        hitTarget.onMissDeflect();
        if (hitTarget.runeBonuses?.thorns && attacker && attacker !== hitTarget) {
            attacker.takeDamage(hitTarget.runeBonuses.thorns);
            if (attacker.drawHpBar) attacker.drawHpBar();
        }
        this.scoreboard.recordHit(name);
        if (scorerName) this.scoreboard.recordDamageDealt(scorerName, dmg);
        this.scoreboard.recordDamageTaken(name, dmg);

        // P2P: host broadcasts authoritative hit to all clients
        if (this.network?.isHost) {
            this.network.broadcast(this._playerHitPacket(hitTarget, name, scorerName, attacker, dmg, isLethal, hitZone));
        }

        const hitPos = hitTarget.getPosition();
        this._spawnHitCosmetics(attacker, hitPos, isLethal);
        if (attacker === this.player) {
            this.onReplayEvent?.({
                type: 'hit',
                data: { damage: dmg, eliminated: isLethal, victim: name, zone: hitZone.zone }
            });
        }

        // Floating damage number. Your own hit projects to a random screen corner; the flash and HP bar show it.
        const isPerfectHit = this._isPerfectHit(attacker);
        if (hitTarget !== this.player) {
            const scrPos = hitPos.clone().project(this.player.camera);
            const sx = (scrPos.x * 0.5 + 0.5) * window.innerWidth;
            const sy = (-scrPos.y * 0.5 + 0.5) * window.innerHeight;
            this.ui.spawnDamageNumber(sx, sy, dmg, isLethal, hitZone.label, isPerfectHit);
        }

        // Hit marker — show when the local player lands a hit
        if (attacker === this.player) {
            this.ui.showHitMarker(isLethal && hitTarget !== this.player ? 'kill' : hitZone.zone === 'head' ? 'head' : 'hit');
        }

        // Nonlethal: the victim's body takes the ball (flinch pose comes from takeDamage).
        if (!isLethal && hitTarget !== this.player) {
            this._presentFlinch(hitTarget, this._hitDirX, this._hitDirZ);
        }

        if (hitTarget === this.player) {
            // Directional damage indicator — calculate angle from attacker to player
            if (attacker) {
                const attackerPos = attacker.getPosition();
                const playerPos = hitTarget.getPosition();
                const dx = attackerPos.x - playerPos.x;
                const dz = attackerPos.z - playerPos.z;
                const damageAngle = Math.atan2(dx, dz) * (180 / Math.PI);
                // Convert to screen-space angle (0 = top, clockwise)
                const camYaw = this.player.camera?.rotation?.y || 0;
                const screenAngle = damageAngle - (camYaw * 180 / Math.PI);
                this.ui.showDamageDirection(screenAngle);
            }
            const df = document.getElementById('damage-flash');
            if (df) {
                df.classList.remove('fade');
                df.classList.add('active');
                requestAnimationFrame(() => requestAnimationFrame(() => {
                    df.classList.remove('active');
                    df.classList.add('fade');
                }));
            }
        }

        // Kill feed — eliminations only (G6); ordinary hits already have the number.
        const missTag = hitTarget.consecutiveMisses >= 3 ? ' 💢CRITICAL' : hitTarget.consecutiveMisses >= 1 ? ` (x${hitTarget.consecutiveMisses+1} miss)` : '';
        const perfectTag = isPerfectHit ? ' ✨PERFECT' : '';
        const presentedLethal = isLethal
            && this._presentLethalImpact(hitPos, hitTarget.team, scorerName, name, this.rallyCount);
        if (presentedLethal) {
            this._pushKillFeedRow(scorerName, attacker?.team, name, hitTarget.team, dmg,
                missTag + perfectTag, isPerfectHit, hitZone.zone === 'head');
        }

        // Ordinary impact feedback stays distinct from the shared lethal layer.
        if (!isLethal) {
            this.juice.hitBurst(hitPos);
            this.juice.shockwave(hitPos, 0xff8844);
            this.juice.hitStop(35);
            this.juice.flash(0.22);
        }

        // The local victim's damage grunt is shared by normal and lethal hits.
        if (hitTarget === this.player) this.audio.playSfx('tf2_scout_scream', 0.45);

        if (isLethal && presentedLethal && hitTarget === this.player) {
            this.audio.playSfx('tf2_you_are_dead', 0.5);
        }
        // G7: a lethal hit's impact layer replaces the ordinary hit bonk.
        if (!isLethal) this.audio.playHit(hitPos);

        // Kill flash on screen
        if (isLethal && presentedLethal) this._flashKill();

        if (isLethal) {
            // G7: the observer notification is a role cue in _presentLethalImpact
            // (killer and victim no longer hear it on top of their own cue).
            this._matchKills = (this._matchKills || 0) + 1;
            if (hitTarget === this.player) {
                this.player.die();
                this.ui.flashHit();
                if (attacker) {
                    const kp = attacker.getPosition();
                    this._killcamKillerPos = kp instanceof THREE.Vector3 ? kp.clone() : new THREE.Vector3(kp.x, kp.y, kp.z);
                } else {
                    this._killcamKillerPos = this.ball.position.clone();
                }
                this._killcamDeathPos = this.player.getPosition();
                this._showKillcam(scorerName || (this.ball.lastShotBy || 'Unknown'));
                this._spectateAfterDeath();
            } else {
                hitTarget.alive = false;
                // G6: the body stays readable for ~0.9 s (dead pose, slide along the
                // ball, shrink). alive=false above already removes it from hits.
                if (hitTarget.group && !this.presentKnockout(hitTarget, this._hitDirX, this._hitDirZ)) {
                    hitTarget.group.visible = false;
                }
            }
            if (!splitBall) this.ball.deactivate();
            const comboNames = ['', 'FIRST BLOOD', 'DOUBLE KILL', 'TRIPLE KILL', 'QUADRA KILL', 'PENTA KILL', 'ACE'];
            const comboSounds = ['', 'music/1kill.sfx', 'music/2kill.sfx', 'music/3kill.sfx', 'music/4kill.sfx', 'music/4kill.sfx', 'music/ace.sfx'];
            const tf2ComboSounds = ['', 'tf2_domination', 'tf2_crit', 'tf2_victory', 'tf2_victory', 'tf2_victory', 'tf2_victory'];
            const idx = Math.min(this.killStreak, 6);
            // G7: "FIRST BLOOD" only for the match's first kill (not every life's
            // first); streak stings only from 2 up, played once here. announce()
            // carries the sting to clients but does not replay it locally.
            const firstBlood = idx === 1 && this._matchKills === 1;
            const comboName = idx >= 2 || firstBlood ? comboNames[idx] || '' : '';
            if (comboName && attacker === this.player && hitTarget !== this.player) {
                const sting = idx >= 2 ? tf2ComboSounds[idx] || null : null;
                if (sting) this._playComboSound(comboSounds[idx], comboPitchRate(comboTier(idx)));
                this.ui.showCombo(idx, 8.0);
                this.announce(`🔥 ${comboName}!`, sting, 0.5, 2500, { localSfx: false });
            }
            if (scorerName) this.scoreboard.recordPoint(scorerName, 1);
            this.scoreboard.recordDeath(name);
            const assistCandidates = this._deflectHistory.filter(n => n !== scorerName);
            const seen = new Set();
            assistCandidates.forEach(a => { if (a && !seen.has(a)) { seen.add(a); this.scoreboard.recordAssist(a); } });
            this.juice.resetCombo();

            // Kill streak tracking (per-player)
            if (scorerName) {
                const streak = (this._killStreaks.get(scorerName) || 0) + 1;
                this._killStreaks.set(scorerName, streak);
                this.announceStreak(streak, attacker);
                // Reset streak timer (8s timeout)
                if (this._killStreakTimers.has(scorerName)) clearTimeout(this._killStreakTimers.get(scorerName));
                this._killStreakTimers.set(scorerName, setTimeout(() => {
                    this._killStreaks.delete(scorerName);
                    this._killStreakTimers.delete(scorerName);
                }, 8000));

                // Kill-confirm burn window: grant bonus damage window if not in competitive mode
                this._grantKillConfirm(scorerName);
            }

            // Reset victim's streak
            const victimName = name;
            if (this._killStreaks.has(victimName)) {
                this._killStreaks.delete(victimName);
                if (this._killStreakTimers.has(victimName)) {
                    clearTimeout(this._killStreakTimers.get(victimName));
                    this._killStreakTimers.delete(victimName);
                }
            }

            if (this._checkTeamElimination()) {
                this.setState(STATES.ROUND_END);
                this.roundRestartTimer = this.roundRestartDelay;
            } else if (!splitBall) {
                this._respawnBall();
            }
        } else {
            if (!splitBall) this.ball.deactivate();
            if (hitTarget.drawHpBar) hitTarget.drawHpBar();
            this.ui.updateVitals?.(this.player.hp, this.player.maxHp, this.player.shield,
                this.player.stamina, this.player.staminaMax, this.player.exhausted);
            this.ui.showMessage(`💥 ${name} -${dmg} HP${missTag}${perfectTag}`, 1500);
            if (scorerName) this.scoreboard.recordPoint(scorerName, 0.5);
            if (!splitBall) this._respawnBall();
        }
    }

    // Equipped impact burst / finisher of whoever landed the hit.
    _spawnHitCosmetics(attacker, hitPos, lethal) {
        const worn = attacker === this.player
            ? window.__store?.get?.('equippedWearables')
            : attacker?.wearableLoadout;
        spawnImpactCosmetic(this.renderer.scene, worn?.impact, hitPos);
        if (lethal) spawnFinisherCosmetic(this.renderer.scene, worn?.finisher, hitPos);
    }

    // Dead players watch a living teammate (anyone in FFA): bots, or people online.
    _spectateAfterDeath() {
        const target = this.getAllTargets().find(p => p !== this.player && p.alive
            && (this._ffa || p.team === this.player.team));
        if (target) this._spectateTarget = target;
    }

    // Son 2 deflector'ı hatırla (assist credit için)
    _pushDeflectHistory(name) {
        this._deflectHistory.push(name);
        if (this._deflectHistory.length > 3) this._deflectHistory.shift();
    }

    // ponytail: single-instance respawn timer — guards against overlapping calls
    _respawnBall() {
        if (this.state !== STATES.PLAYING) return;
        if (this._respawnTimer) { clearTimeout(this._respawnTimer); this._respawnTimer = null; }
        const countdown = (n) => {
            this.ui.showMessage(t('match.ballReturns', { n }), 1000);
            const tick = () => {
                this._respawnTimer = null;
                // Paused: hold the countdown; dropping it left the resumed round without a ball.
                if (this.state === STATES.PAUSED) { this._respawnTimer = setTimeout(tick, 250); return; }
                if (this.state !== STATES.PLAYING) return;
                if (n <= 1) {
                    if (this.ball.active) return;
                    this.ball.spawn();
                    this._applyBallAffix();
                    this.lastDeflector = null;
                    this.lastDeflectorTeam = null;
                    this._hasShotOrigin = false;
                    const targets = this.getAllTargets().filter(p => p.alive);
                    if (targets.length) {
                        const next = targets[Math.floor(Math.random() * targets.length)];
                        this.ball.setTarget(next);
                        this.ball.state = 'homing';
                    }
                } else {
                    countdown(n - 1);
                }
            };
            this._respawnTimer = setTimeout(tick, 1000);
        };
        countdown(3);
    }

    // --- DEATH EXPLOSION ---

    spawnDeathExplosion(pos, team, pooledBurst = true) {
        // The skin that landed the kill decides the elimination effect (user-requested
        // Valorant behaviour). Read the live ball skin here rather than threading a new
        // argument through all six call sites — same value, no signature churn.
        window.shaderFinishers?.playElimination?.({
            skinId: this.ball?.skinId,
            position: pos,
            scene: this.renderer?.scene,
            camera: this.player?.camera
        });
        // Juice owns a bounded particle pool. Callers already using the canonical
        // lethal presenter pass false so a kill produces one burst, while hazards
        // and celebration fireworks still get the same pooled visual route.
        if (pooledBurst) this.juice?.killBurst?.(pos);
    }

    updateDeathParticles(dt) {
        for (let i = this.deathParticles.length - 1; i >= 0; i--) {
            const p = this.deathParticles[i];
            p.life -= dt;
            p.vel.y += (p.gravity || -15) * dt;
            p.mesh.position.addScaledVector(p.vel, dt);
            p.mesh.material.opacity = Math.max(0, p.life);
            if (p.scaleRate) {
                p.mesh.scale.addScalar(p.scaleRate * dt);
            } else {
                p.mesh.scale.setScalar(Math.max(0.1, p.life));
            }
            if (p.spin) p.mesh.rotation.z += dt * 5;
            if (p.mesh.position.y < 0) { p.vel.y *= -0.3; p.mesh.position.y = 0; }
            if (p.life <= 0) {
                this.renderer.scene.remove(p.mesh);
                p.mesh.geometry.dispose();
                p.mesh.material.dispose();
                this.deathParticles.splice(i, 1);
            }
        }
    }

    // --- CHAT ---

    addChatMessage(name, text) {
        // ponytail: strip HTML at input boundary, not just at render
        const safe = text.replace(/<[^>]*>/g, '');
        if (window.__store?.get?.('mutedPlayers')?.includes(name)) return false;
        this.chatMessages.push({ name, text: safe, time: Date.now() });
        if (this.chatMessages.length > 50) this.chatMessages.shift();
        this.ui.addChatMessage(name, safe);
        this.audio.playChat();

        // Speech bubble above bot/player
        const bot = this.bots.find(b => b.name === name);
        const entity = bot || (name === this.playerName ? this.player : null);
        if (entity) this.showSpeechBubble(entity, text);

        // Chat emoji detection — show emote above character
        const emojiMap = {
            ':D': 'laugh', ':d': 'laugh', 'XD': 'laugh', 'xd': 'laugh',
            ':)': 'nice', ':(': 'cry', ';(': 'cry',
            ';)': 'wow', ':O': 'wow', ':o': 'wow',
            '<3': 'heart', ':P': 'flex', ':p': 'flex',
            'RIP': 'skull', 'rip': 'skull',
        };
        for (const [pattern, emoteId] of Object.entries(emojiMap)) {
            if (text.includes(pattern) && entity) {
                this.emotes.show(entity, emoteId);
                break; // one emote per message
            }
        }
        return true;
    }

    _broadcastTaunt(tauntId) {
        // ponytail: whitelist taunt ids to reject rogue/malformed taunts
        const ALLOWED = ['loop', 'daymissin'];
        if (!ALLOWED.includes(tauntId)) return;
        if (this.network?.connected && this.network?.isHost) {
            this.network.broadcast({ type: 'taunt', tauntId, playerId: this.network.playerId, peerId: this.network.peer?.id });
        } else if (this.network?.connected) {
            this.network.send({ type: 'taunt', tauntId, playerId: this.network.playerId, peerId: this.network.peer?.id });
        }
    }

    handleRemoteTaunt(data) {
        if (!data?.tauntId) return;
        const ALLOWED = ['loop', 'daymissin'];
        if (!ALLOWED.includes(data.tauntId)) return;
        const playerId = data.playerId || data.peerId;
        const isLocal = data.playerId ? data.playerId === this.network?.playerId : data.peerId === this.network?.peer?.id;
        if (isLocal) return;
        const p = this.remotePlayers.get(playerId);
        if (!p) return; // ponytail: ignore taunts from unknown/spoofed peers
        const entity = p;
        if (data.tauntId === 'loop') {
            this.ui.showMessage?.('🔄 LOOP!', 1000);
            let count = 0;
            const taunts = ['flex', 'laugh', 'nice', 'heart'];
            const loop = () => {
                if (count >= 4 || !this.remotePlayers.has(playerId)) return;
                this.showEmote(entity, taunts[count % taunts.length]);
                count++;
                setTimeout(loop, 500);
            };
            loop();
        } else if (data.tauntId === 'daymissin') {
            this.ui.showMessage?.(t('match.tauntFlex'), 2000);
            this.showEmote(entity, 'flex');
            this.audio?.playSfx?.('tf2_domination', 0.35);
        }
    }

    executeChatCommand(text) {
        const args = text.slice(1).trim().split(/\s+/);
        const cmd = args[0].toLowerCase();
        if (cmd === 'loop') {
            const sub = args.slice(1).join(' ');
            if (sub === 'daymissin' || sub === 'dayı mısın') {
                this.ui.showMessage?.(t('match.tauntFlex'), 2000);
                this.showEmote(this.player, 'flex');
                this.audio?.playSfx?.('tf2_domination', 0.45);
                this._broadcastTaunt('daymissin');
            } else {
                let count = 0;
                const taunts = ['flex', 'laugh', 'nice', 'heart'];
                const loop = () => {
                    if (count >= 4) return;
                    this.showEmote(this.player, taunts[count % taunts.length]);
                    this.audio?.playSfx?.('tf2_notification', 0.25);
                    count++;
                    setTimeout(loop, 500);
                };
                loop();
                this.ui.showMessage?.('🔄 LOOP!', 1000);
                this._broadcastTaunt('loop');
            }
            return true;
        }
        return false;
    }

    sendChat(text) {
        if (!text.trim()) return;
        if (text.startsWith('/')) {
            if (this.executeChatCommand(text)) return;
        }
        this.addChatMessage(this.playerName, text);
        this.showSpeechBubble(this.player, text);
        if (this.network && this.network.connected) {
            this.network.send({ type: 'chat', name: this.playerName, text });
        }
    }

    showSpeechBubble(entity, text) {
        const key = entity.name || '__player__';
        // Remove old bubble
        const old = this.chatBubbles.get(key);
        if (old) { this.renderer.scene.remove(old.sprite); }

        const canvas = document.createElement('canvas');
        canvas.width = 512; canvas.height = 128;
        const ctx = canvas.getContext('2d');

        // Bubble bg
        ctx.fillStyle = 'rgba(255,255,255,0.9)';
        ctx.beginPath();
        ctx.roundRect(10, 10, 492, 90, 20);
        ctx.fill();

        // Text
        ctx.fillStyle = '#333';
        ctx.font = '22px Outfit, Arial';
        ctx.textAlign = 'center';
        const shortText = text.length > 30 ? text.slice(0, 30) + '...' : text;
        ctx.fillText(shortText, 256, 60);

        const tex = new THREE.CanvasTexture(canvas);
        const spriteMat = new THREE.SpriteMaterial({ map: tex, transparent: true });
        const sprite = new THREE.Sprite(spriteMat);
        sprite.scale.set(3, 0.75, 1);

        this.renderer.scene.add(sprite);
        this.chatBubbles.set(key, { sprite, timer: 4, entity });
    }

    updateChatBubbles(dt) {
        this.chatBubbles.forEach((data, name) => {
            data.timer -= dt;
            const pos = data.entity.getPosition ? data.entity.getPosition() : data.entity.position;
            data.sprite.position.set(pos.x, pos.y + 2.5, pos.z);
            data.sprite.material.opacity = Math.min(1, data.timer);
            if (data.timer <= 0) {
                this.renderer.scene.remove(data.sprite);
                this.chatBubbles.delete(name);
            }
        });
    }

    // --- TEAM SWITCH ---

    // Lobby / menu: always instant. In a match (js/team-switch.js): instant
    // during the opening countdown, queued for the next round once a round is
    // live, blocked in FFA / Rally Duel / celebration / post-game.
    _teamSwitchModeNow() {
        if (this.state === STATES.LOBBY || this.state === STATES.MENU) return 'instant';
        return teamSwitchMode(this.state, { ffa: this._ffa === true || this._rallyDuel === true });
    }

    // Back in the lobby there is no "next round": late joiners queued during the
    // last match take their picked side now and pending next-round picks are
    // dropped, so every lobby switch is instant (host / solo decide; clients get
    // the settled roster from the host's lobbyState).
    _settleLobbyTeams() {
        const authoritative = !this.network?.connected || this.network.isHost;
        this.remotePlayers?.forEach?.(p => {
            p.nextRoundTeam = null;
            if (!authoritative || !activateQueuedEntity(p)) return;
            const stats = this.scoreboard?.players?.get?.(p.name);
            if (stats) Object.assign(stats, { team: p.team, queuedForNextRound: false, pendingTeam: null });
        });
        if (authoritative && this.player && activateQueuedEntity(this.player)) {
            const stats = this.scoreboard?.players?.get?.(this.playerName);
            if (stats) Object.assign(stats, { team: this.player.team, queuedForNextRound: false, pendingTeam: null });
        }
    }

    _inLobbyTeamState() {
        return this.state === STATES.LOBBY || this.state === STATES.MENU;
    }

    // Returns 'instant' | 'nextRound' | 'cancelled' | 'queued' | false.
    switchTeam(forcedTeam) {
        const newTeam = isTeam(forcedTeam) ? forcedTeam : (this.player.team === 'red' ? 'blue' : 'red');
        if (this.player.queuedForNextRound && !this._inLobbyTeamState()) {
            this.selectQueuedLocalTeam(newTeam);
            this._refreshTeamMenu();
            return 'queued';
        }
        const mode = this._teamSwitchModeNow();
        if (mode === 'blocked') return false;
        const label = t(newTeam === 'blue' ? 'hud.blueCaps' : 'hud.redCaps');
        if (mode === 'nextRound') {
            // Picking your current side again cancels a queued switch.
            const pending = newTeam === this.player.team ? null : newTeam;
            if ((this.player.nextRoundTeam || null) === pending) return false;
            this.player.nextRoundTeam = pending;
            this.ui?.showMessage?.(pending
                ? t('toast.teamNextRound', { team: label })
                : t('toast.teamSwitchCancelled', { team: label }), 1600);
            this._syncLocalTeamChange(newTeam);
            this._refreshTeamMenu();
            return pending ? 'nextRound' : 'cancelled';
        }
        this.player.nextRoundTeam = null;
        if (this.player.queuedForNextRound && this._inLobbyTeamState()) {
            // A stale late-join queue flag must never turn a lobby pick into "next round".
            this.player.queuedForNextRound = false;
            this.player.pendingTeam = null;
        }
        if (this.player.team === newTeam) return false;
        this._setLocalTeam(newTeam);
        this.ui?.showMessage?.(t('toast.switchedTeam', { team: label }), 1500);
        // Bots fill in for humans in the lobby too (host / solo), so a switch
        // never leaves 3v0 waiting on the start button.
        if (this.state !== STATES.MENU) this._rebalanceBots();
        if (this.state === STATES.LOBBY) this.updateLobbyUI();
        this._syncLocalTeamChange(newTeam);
        this._refreshTeamMenu();
        return 'instant';
    }

    // Moves the local player to `team`: keeps match stats, and outside the
    // lobby respawns on the new half (spawn, facing, court side) so nobody is
    // left standing on the wrong side of the net.
    _setLocalTeam(team) {
        this.player.setTeam(team);
        this._moveScoreboardEntry(this.playerName, team, { isYou: true });
        if (this.state !== STATES.LOBBY && this.state !== STATES.MENU
            && !this.localSpectator && !this.player.queuedForNextRound) {
            this.player.respawn();
            this.player.courtSide = this.getCourtConfinementSide(team);
        }
    }

    _moveScoreboardEntry(name, team, opts = {}) {
        const entry = this.scoreboard?.players?.get?.(name);
        if (entry) entry.team = team;
        else this.scoreboard?.addPlayer?.(name, team, opts);
    }

    _placeRemoteAtSpawn(p) {
        const spawn = this.arena?.getPlayerSpawn?.(p.team);
        if (!spawn || !p.position) return;
        p.position.copy(spawn);
        p.group?.position?.copy?.(p.position).add(new THREE.Vector3(0, -1.2, 0));
        if (p.group) p.group.rotation.y = p.team === 'red' ? 0 : Math.PI;
    }

    // Solo / host: bots fill in so the sides never differ by 2+ after a human
    // switches (humans never move). Returns the moves applied.
    _rebalanceBots() {
        if (this.network?.connected && !this.network.isHost) return [];
        if (this._ffa || this._rallyDuel || !this.bots?.length) return [];
        const moves = botRebalanceMoves(this.getPlayerList());
        for (const move of moves) {
            const bot = this.bots.find(b => b.name === move.name);
            if (!bot) continue;
            if (typeof bot.setTeam === 'function') bot.setTeam(move.team);
            else bot.team = move.team;
            this._moveScoreboardEntry(bot.name, move.team, { isBot: true });
        }
        if (moves.length) this.ui?.showMessage?.(t('toast.botsRebalanced'), 1800);
        return moves;
    }

    // Host, at round start: a real player who just joined takes over a bot's seat on
    // their side, and a seat a player left mid-match goes to a bot. Rule sets with a
    // fixed line-up (competitive, duel) and FFA are left alone.
    _fillSeats() {
        const joined = this._joinedTeams || [];
        const left = this._openSeats || [];
        this._joinedTeams = [];
        this._openSeats = [];
        if ((!joined.length && !left.length) || !this.network?.isHost
            || this._ffa || this._rallyDuel || this.competitiveRules) return;
        const lead = team => this.getAllTargets().reduce((sum, p) =>
            sum + (p === this.player && this.localSpectator ? 0 : p.team === team ? 1 : -1), 0);
        for (const team of joined) {
            const bot = lead(team) > 0 ? [...this.bots].reverse().find(b => b.team === team) : null;
            if (bot) this.removeBotByName(bot.name);
        }
        for (const team of left) {
            if (lead(team) >= 0) continue;
            const slot = this.getAllTargets().filter(p => p.team === team).length;
            if (!this.addBot(team)) break;
            const bot = this.bots.at(-1);
            bot._spawnIndex = slot;
            bot.respawn();
        }
        this._rebalanceBots();
    }

    // Host / solo, at round start: apply the queued next-round picks.
    _applyNextRoundTeams() {
        let changed = false;
        const next = this.player.nextRoundTeam;
        this.player.nextRoundTeam = null;
        if (isTeam(next) && next !== this.player.team && !this.player.queuedForNextRound) {
            this._setLocalTeam(next);
            this.ui?.showMessage?.(t('toast.switchedTeam', { team: t(next === 'blue' ? 'hud.blueCaps' : 'hud.redCaps') }), 1600);
            changed = true;
        }
        this.remotePlayers.forEach(p => {
            const team = p.nextRoundTeam;
            p.nextRoundTeam = null;
            if (!isTeam(team) || team === p.team || p.queuedForNextRound || p.isBotEntity) return;
            if (typeof p.setTeam === 'function') p.setTeam(team);
            else p.team = team;
            this._moveScoreboardEntry(p.name, team, { peerId: p.peerId });
            this._placeRemoteAtSpawn(p);
            changed = true;
        });
        if (changed) this._rebalanceBots();
        this._refreshTeamMenu();
        return changed;
    }

    _syncLocalTeamChange(team) {
        // P2P: client → ask the host; host → broadcast the new roster.
        if (this.network?.connected && !this.network.isHost) {
            this.network.send({ type: 'teamChange', name: this.playerName, team });
        } else if (this.network?.isHost) {
            this.network.broadcast({ type: 'lobbyState', players: this.getPlayerList() });
        }
    }

    _refreshTeamMenu() {
        if (!this.ui?.isTeamPopupOpen?.() || typeof this.ui._renderTeamLists !== 'function') return;
        try { this.ui._renderTeamLists(this); } catch (_) {}
    }

    // --- POWER-UPS ---

updatePowerUps(dt) {
    if (this._powerUpsDisabled) return;
        const authoritative = !this.network?.connected || this.network.isHost;
        // Decrement buff timers
        for (const k of ['speed', 'damage', 'rapid', 'size']) {
            if (this._playerBuffs[k] > 0) {
                this._playerBuffs[k] -= dt;
                if (this._playerBuffs[k] <= 0) this._clearBuff(k);
            }
        }

        // Power-up floating animation + expiration
        for (let i = this.powerUps.length - 1; i >= 0; i--) {
            const pu = this.powerUps[i];
            pu.mesh.rotation.y += dt * 2;
            pu.mesh.position.y = pu.pos.y + Math.sin(performance.now() / 500) * 0.3;
            if (authoritative) pu.timer -= dt;
            if (authoritative && pu.timer <= 0) {
                this.renderer.scene.remove(pu.mesh);
                pu.mesh.geometry?.dispose();
                pu.mesh.material?.dispose();
                this.powerUps.splice(i, 1);
            }
        }

        // Rare map interaction: one contested core at a time, never a pickup flood.
        if (authoritative) this._powerUpTimer -= dt;
        if (authoritative && this._powerUpTimer <= 0 && this.powerUps.length < this._maxPowerUps) {
            this.spawnPowerUp();
            this._powerUpTimer = POWERUP_RESPAWN + Math.random() * POWERUP_RESPAWN_VARIANCE;
        }

        // Pickup check
        if (!this.player.alive) return authoritative ? this._updateBotSeek() : undefined;
        const pp = this.player.getPosition();
        for (let i = this.powerUps.length - 1; i >= 0; i--) {
            const pu = this.powerUps[i];
            const dx = pp.x - pu.pos.x, dz = pp.z - pu.pos.z;
            if (Math.sqrt(dx * dx + dz * dz) < 2.0) {
                if (authoritative) {
                    this.pickupPowerUp(this.player, pu);
                    this.powerUps.splice(i, 1);
                } else if (!(performance.now() - pu._pickupRequestedAt < 250)) {
                    // Asked again while standing on it: the host may not have seen us arrive yet.
                    pu._pickupRequestedAt = performance.now();
                    this.network.send({
                        type: 'powerUpPickup',
                        powerUpType: pu.type.id,
                        x: pu.pos.x,
                        z: pu.pos.z
                    });
                }
            }
        }
        if (authoritative) this._updateBotSeek();
    }

    // Host/offline: bots grab cores they walk over, the nearest non-easy bot
    // of each team contests each core, and every bot heads in when the pressure zone closes.
    _updateBotSeek() {
        const zone = this._zoneInfo;
        for (const bot of this.bots) {
            bot.seekTarget = null;
            if (!bot.alive) continue;
            const p = bot.position;
            // Leaves early: the circle closes at more than half a bot's walking speed.
            if (zone && isOutsideZone(p.x, p.z, zone.cx, zone.cz, zone.radius * 0.8)) {
                bot.seekTarget = { x: zone.cx, z: zone.cz, urgent: true };
                continue;
            }
            const index = this.powerUps.findIndex(pu => Math.hypot(p.x - pu.pos.x, p.z - pu.pos.z) < 2.0);
            if (index < 0) continue;
            const [pu] = this.powerUps.splice(index, 1);
            this.renderer.scene.remove(pu.mesh);
            pu.mesh.geometry?.dispose();
            pu.mesh.material?.dispose();
            this._applyAuthoritativeRemotePowerUp(bot, pu.type);
            if (this.network?.isHost) this._broadcastPowerUpGrant(`bot:${bot.name}`, pu.type);
            this.ui.showMessage?.(t('match.botGrabbed', { name: bot.name, item: localizedName('powerup', pu.type.id, pu.type.label) }), 1200);
        }
        for (const pu of this.powerUps) {
            for (const team of ['red', 'blue']) {
                let best = null;
                let bestDistance = 30;
                for (const bot of this.bots) {
                    if (!bot.alive || bot.team !== team || bot.seekTarget || bot.difficulty === 'easy') continue;
                    const distance = Math.hypot(bot.position.x - pu.pos.x, bot.position.z - pu.pos.z);
                    if (distance < bestDistance) {
                        bestDistance = distance;
                        best = bot;
                    }
                }
                if (best) best.seekTarget = { x: pu.pos.x, z: pu.pos.z, urgent: false };
            }
        }
    }

    pickupPowerUp(player, powerUp) {
        const type = powerUp.type;
        this.renderer.scene.remove(powerUp.mesh);
        powerUp.mesh.geometry.dispose();
        powerUp.mesh.material.dispose();
        this.applyPowerUpEffect(player, type);
        if (this.network?.isHost) this._broadcastPowerUpGrant(this.network.playerId, type);
    }

    // Host: who holds what, for every guest — sizes and the mega ball are visible to all.
    _broadcastPowerUpGrant(playerId, type) {
        this.network?.broadcast?.({ type: 'powerUpGranted', playerId, powerUpType: type.id });
    }

    applyPowerUpEffect(player, type) {
        this.ui.showMessage?.(localizedName('powerup', type.id, type.label), 1500);
        switch (type.id) {
            case 'shield':
                player.shield += 50;
                break;
            case 'recovery':
                player.hp = Math.min(player.maxHp, player.hp + 35);
                player.stamina = player.staminaMax;
                player.drawHpBar?.();
                break;
            case 'speed':
                if (!player._baseSpeed) player._baseSpeed = player.speed;
                player.speed = player._baseSpeed * 1.3;
                this._playerBuffs.speed = type.duration;
                break;
            case 'damage':
                player._powerUpDamageMul = 1.5;
                this._playerBuffs.damage = type.duration;
                break;
        case 'megaball':
            this._startMegaball();
            break;
            case 'rapid':
                player._rapidDeflect = true;
                this._playerBuffs.rapid = type.duration;
                break;
            case 'giant':
            case 'tiny': {
                const scale = type.id === 'giant' ? 1.45 : 0.68;
                player._sizeScale = scale;
                player.armGroup?.scale.setScalar(scale);
                this._playerBuffs.size = type.duration;
                break;
            }
        }
    }

    _startMegaball() {
        if (!this._megaballActive) {
            this.ball.mesh.scale.setScalar(2);
            this.ball.radius *= 2;
            this._megaballActive = true;
        }
        this._megaballToken = (this._megaballToken || 0) + 1;
        const token = this._megaballToken;
        setTimeout(() => {
            if (this._megaballToken !== token || !this._megaballActive) return;
            this.ball.mesh.scale.setScalar(1);
            this.ball.radius = this.ball._baseRadius;
            this._megaballActive = false;
        }, 5000);
    }

handlePowerUpPickup(data, peerId) {
    if (!this.network?.isHost) return false;
    if (this._powerUpsDisabled) return false;
        const playerId = this.network.peerToPlayerId?.get(peerId) || peerId;
        const player = this.remotePlayers.get(playerId);
        if (!player?.alive) return false;
        // The newest report, not the interpolated body that trails it.
        const pose = player._interp?.samples.at(-1) || player.position;
        const index = this.powerUps.findIndex(powerUp =>
            powerUp.type.id === data.powerUpType
            && Math.hypot(powerUp.pos.x - data.x, powerUp.pos.z - data.z) < 0.25
            && Math.hypot(pose.x - powerUp.pos.x, pose.z - powerUp.pos.z) < 2.4
        );
        if (index < 0) return false;
        const powerUp = this.powerUps[index];
        this.renderer.scene.remove(powerUp.mesh);
        powerUp.mesh.geometry?.dispose();
        powerUp.mesh.material?.dispose();
        this.powerUps.splice(index, 1);
        this._applyAuthoritativeRemotePowerUp(player, powerUp.type);
        this._broadcastPowerUpGrant(playerId, powerUp.type);
        return true;
    }

    _applyAuthoritativeRemotePowerUp(player, type) {
        if (type.id === 'megaball') this._startMegaball();
        if (type.id === 'shield') player.shield = (player.shield || 0) + 50;
        if (type.id === 'recovery') {
            player.hp = Math.min(player.maxHp, player.hp + 35);
            player.stamina = player.staminaMax;
            player.drawHpBar?.();
        }
        if (type.id === 'damage') player._powerUpDamageMul = 1.5;
        if (type.id === 'speed') player._powerUpSpeedMultiplier = 1.3;
        if (type.id === 'rapid') player._rapidDeflect = true;
        if (type.id === 'giant' || type.id === 'tiny') {
            const scale = type.id === 'giant' ? 1.45 : 0.68;
            player._sizeScale = scale;
            player.group?.scale.setScalar(scale);
        }
        player._powerUpTokens ||= {};
        const token = (player._powerUpTokens[type.id] || 0) + 1;
        player._powerUpTokens[type.id] = token;
        if (!type.duration) return;
        setTimeout(() => {
            if (player._powerUpTokens?.[type.id] !== token) return;
            if (type.id === 'damage') player._powerUpDamageMul = null;
            if (type.id === 'speed') player._powerUpSpeedMultiplier = 1;
            if (type.id === 'rapid') player._rapidDeflect = false;
            if (type.id === 'giant' || type.id === 'tiny') {
                player._sizeScale = 1;
                player.group?.scale.setScalar(1);
            }
        }, type.duration * 1000);
    }

applyPowerUpGrant(data) {
    if (this._powerUpsDisabled) return false;
        const type = POWERUP_TYPES.find(candidate => candidate.id === data?.powerUpType);
        const mine = data?.playerId === this.network?.playerId;
        const holder = mine ? this.player : this.remotePlayers.get(data?.playerId);
        if (!type || !holder) return false;
        const { hp, shield } = holder;
        if (mine) this.applyPowerUpEffect(holder, type);
        else this._applyAuthoritativeRemotePowerUp(holder, type);
        // Vitals carry the hp / shield a pickup gives; adding it here too counted it twice.
        if (this._vitals) Object.assign(holder, { hp, shield });
        return true;
    }

spawnPowerUp() {
    if (this._powerUpsDisabled) return;
        if (this.powerUps.length >= this._maxPowerUps) return;
        const roll = Math.random() * POWERUP_TYPES.reduce((sum, candidate) => sum + candidate.weight, 0);
        let cursor = 0;
        const type = POWERUP_TYPES.find(candidate => (cursor += candidate.weight) >= roll) || POWERUP_TYPES[0];
        const pos = this.arena.getSpawnPoint();
        pos.y = 1.5;
        const geo = new THREE.OctahedronGeometry(0.5);
        const mat = new THREE.MeshBasicMaterial({ color: type.color, transparent: true, opacity: 0.8 });
        const mesh = new THREE.Mesh(geo, mat);
        mesh.position.copy(pos);
        this.renderer.scene.add(mesh);
        const ring = new THREE.Mesh(
            new THREE.TorusGeometry(0.72, 0.045, 6, 18),
            new THREE.MeshBasicMaterial({ color: type.color, transparent: true, opacity: 0.72 })
        );
        ring.rotation.x = Math.PI / 2;
        ring.position.y = -1.25;
        mesh.add(ring);
        this.powerUps.push({ mesh, type, pos: pos.clone(), timer: POWERUP_LIFETIME });
    }

    _applyBuff(type) {
        // Legacy compat — new typed power-ups use pickupPowerUp directly
        this._playerBuffs[type] = 6;
        if (type === 'speed') this.player.speed = this.player._baseSpeed * 1.4;
        if (type === 'shield') this.player.shield += 30;
        if (type === 'damage') this.player._powerUpDamageMul = 1.5;
    }

    _clearBuff(type) {
        if (type === 'speed') this.player.speed = this.player._baseSpeed;
        if (type === 'damage') this.player._powerUpDamageMul = null;
        if (type === 'rapid') this.player._rapidDeflect = false;
        if (type === 'size') {
            this.player._sizeScale = 1;
            this.player.armGroup?.scale.setScalar(1);
        }
    }

    _clearAllPowerUps() {
        for (const pu of this.powerUps) {
            this.renderer.scene.remove(pu.mesh);
            pu.mesh.traverse?.(part => {
                part.geometry?.dispose();
                if (Array.isArray(part.material)) {
                    part.material.forEach(material => material?.dispose());
                } else {
                    part.material?.dispose();
                }
            });
        }
        this.powerUps = [];
        this._playerBuffs = {};
        this.player._powerUpDamageMul = null;
        if (Number.isFinite(this.player._baseSpeed)) this.player.speed = this.player._baseSpeed;
        this.player._rapidDeflect = false;
        this.player._sizeScale = 1;
        this.player.armGroup?.scale.setScalar(1);
        this._megaballToken = (this._megaballToken || 0) + 1;
        if (this.ball) {
            this._megaballActive = false;
            this.ball.mesh.scale.setScalar(1);
            this.ball.radius = this.ball._baseRadius;
        }
    }

    // --- MINIMAP ---

    initMinimap() {
        this.minimapCanvas = document.getElementById('minimap-canvas');
        if (this.minimapCanvas) {
            this.minimapCtx = this.minimapCanvas.getContext('2d');
        }
    }

    updateMinimap() {
        if (!this.minimapCtx) return;
        const ctx = this.minimapCtx;
        const w = 160, h = 120;
        const scaleX = w / this.arena.courtWidth;
        const scaleZ = h / this.arena.courtLength;

        ctx.clearRect(0, 0, w, h);
        ctx.save();
        // Your own half is always at the bottom, so up on the map is forward on court.
        if (this.player.team === 'red') { ctx.translate(w, h); ctx.rotate(Math.PI); }

        // Court
        ctx.fillStyle = 'rgba(180,60,60,0.4)';
        ctx.fillRect(0, 0, w, h / 2);
        ctx.fillStyle = 'rgba(60,80,180,0.4)';
        ctx.fillRect(0, h / 2, w, h / 2);

        // Center line
        ctx.strokeStyle = 'rgba(255,255,255,0.5)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(0, h / 2);
        ctx.lineTo(w, h / 2);
        ctx.stroke();

        // Everyone alive: bots and human players (humans used to be missing online).
        // You = bigger dot with a white rim; the ball's current target = amber ring.
        const target = this.ball.active ? this.ball.targetPlayer : null;
        for (const p of this.getAllTargets()) {
            if (p.alive === false || !p.position) continue;
            const isYou = p === this.player;
            const px = (p.position.x + this.arena.courtWidth / 2) * scaleX;
            const pz = (p.position.z + this.arena.courtLength / 2) * scaleZ;
            ctx.fillStyle = p.team === 'red' ? '#ff5555' : '#5599ff';
            ctx.beginPath();
            ctx.arc(px, pz, isYou ? 6 : 4.5, 0, Math.PI * 2);
            ctx.fill();
            if (isYou) {
                ctx.strokeStyle = '#fff';
                ctx.lineWidth = 2;
                ctx.stroke();
            }
            if (p === target) {
                ctx.strokeStyle = '#ffd24a';
                ctx.lineWidth = 2.5;
                ctx.beginPath();
                ctx.arc(px, pz, 10, 0, Math.PI * 2);
                ctx.stroke();
            }
        }

        // Ball
        if (this.ball.active) {
            const ballX = (this.ball.position.x + this.arena.courtWidth / 2) * scaleX;
            const ballZ = (this.ball.position.z + this.arena.courtLength / 2) * scaleZ;
            ctx.fillStyle = '#ffaa33';
            ctx.beginPath();
            ctx.arc(ballX, ballZ, 3.5, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = '#fff';
            ctx.lineWidth = 1;
            ctx.stroke();
        }
        ctx.restore();
    }

    _notifyGameplayEnded() {
        if (this._gameplayEndNotified) return false;
        this._gameplayEndNotified = true;
        this.onMatchEnded?.();
        return true;
    }

    endGame() {
        const stats = this.scoreboard.getPlayerStats();
        const rankedFfa = [...stats].sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
        const winner = this._ffa && rankedFfa[0] && rankedFfa[0].score !== rankedFfa[1]?.score
            ? rankedFfa[0].name
            : this.scoreboard.getWinner();
        this._notifyGameplayEnded();
        // A final-kill killcam must not hold the camera into the lap: hide it and
        // hand camera control back in this same frame.
        this._hideKillcam();
        this.clearBlackHoles();
        this.clearSplitBalls();
        this._clearRockets();
        if (this.affixes) this.affixes.clearRound();
        this.chaosManager?.clear();
        this.currentBallAffix = null;
        this.audio.playSfx('tf2_domination', 0.55);
        this.audio.playScore();

        // Eight-second victory lap — winners can still use the celebration loadout.
        this.setState(STATES.CELEBRATION);
        this._celebrationTimer = CELEBRATION_DURATION_SECONDS;
        // Solo: a 4 s lap that opens the report on its own (skippable from 1 s).
        if (!this.network?.connected) this._celebrationTimer = SOLO_CELEBRATION_SECONDS;
        this._winningTeam = winner === 'RED' ? 'red' : winner === 'BLUE' ? 'blue' : null;
        this._won = this._ffa ? winner === this.playerName : this._winningTeam !== null && this.player.team === this._winningTeam;

        // Winner/loser TF2 anouncer
        // Match-end announcer: use audio cues for win/loss
        if (this._won) {
            this.audio.playCue('match-win');
        } else {
            this.audio.playCue('match-loss');
        }
        this._finalStats = stats;
        this._finalWinner = winner;
        this._showCelebrationBanner(this._winningTeam);
        this._maybeSpawnCelebrationTrophy(this._ffa ? winner !== 'DRAW' : this._winningTeam !== null);

        // ponytail: let everyone move/look, only winners shoot
        this.ball.deactivate();
        // Kaybedenler vuramaz
        this.player._celebNoAttack = this._ffa ? !this._won : this.player.team !== this._winningTeam;
        this.player.respawn();
        this.bots.forEach(bot => { if (!bot.alive) bot.respawn(); });
        this.ui.setPlayerTarget(false);
        this.bots.forEach(bot => bot.setTargetOutline(false));
        this.remotePlayers.forEach(p => p.setTargetOutline?.(false));

        // Show the winner's rocket launcher viewmodel.
        this._celebWeapon = 'rocket';
        this._prevHandVisible = this.player.armGroup?.visible ?? false;
        const wh = document.getElementById('celeb-weapon-hud');
        if (this._won) {
            this.player.setHandTemporarilyVisible?.(true);
            this._setCelebrationGloveColor(0xff8800);
            this._buildCelebWeapons();
            this._showCelebWeapon('rocket');
        } else {
            this.player.setHandTemporarilyVisible?.(false);
        }
        if (wh && this._won) {
            wh.classList.remove('hidden');
            wh.style.display = 'flex';
        } else if (wh) {
            wh.classList.add('hidden');
            wh.style.display = 'none';
        }
        if (this._won) this.ui.showMessage?.(t('match.winnerRocket'), 4000);

        // P2P: celebration state'ini client'lara yayınla
        if (this.network?.isHost) {
            this.network.broadcast({
                type: 'celebrationStart',
                winner: this._winningTeam,
                duration: CELEBRATION_DURATION_SECONDS,
                message: `${winner} TEAM WINS!`
            });
        }
    }

    _setCelebrationGloveColor(hex) {
        const material = this.player.gloveMat;
        if (material?.uniforms?.uColor?.value) material.uniforms.uColor.value.setHex(hex);
        else material?.color?.setHex?.(hex);
    }

    selectCelebrationWeapon(weaponId) {
        if (this.state !== STATES.CELEBRATION || !this._won || weaponId !== 'rocket') return;
        this._celebWeapon = 'rocket';
        this._setCelebrationGloveColor(0xff8800);
        this._showCelebWeapon('rocket');
    }

    _buildCelebWeapons() {
        const cam = this.player.camera;
        if (!cam) return;
        // Remove old weapon meshes
        if (this._celebWpnMeshes) {
            Object.values(this._celebWpnMeshes).forEach(m => {
                m.traverse(child => {
                    child.geometry?.dispose?.();
                    if (Array.isArray(child.material)) child.material.forEach(mat => mat.dispose?.());
                    else child.material?.dispose?.();
                });
                cam.remove(m);
            });
        }
        this._celebWpnMeshes = {};

        const launcher = createRocketLauncherModel(this.player.team);
        launcher.position.set(0.3, -0.24, -0.58);
        launcher.rotation.set(-0.08, 0.04, 0);
        launcher.scale.setScalar(0.74);
        launcher.visible = false;
        cam.add(launcher);
        this._celebWpnMeshes.rocket = launcher;
    }

    _showCelebWeapon(weaponId) {
        if (!this._celebWpnMeshes) return;
        Object.keys(this._celebWpnMeshes).forEach(k => {
            this._celebWpnMeshes[k].visible = (k === weaponId);
        });
        // Silah seçilince el/diveni gizle (Half-Life tarzı)
        if (this.player.handMesh) this.player.handMesh.visible = false;
        if (this.player.gloveMesh) this.player.gloveMesh.visible = false;
        if (this.player.knifeGroup) this.player.knifeGroup.visible = false;
        this._showCelebWeaponHUD(weaponId);
    }

    _showCelebWeaponHUD(weaponId) {
        const el = document.getElementById('celeb-weapon-hud');
        if (!el) return;
        const weapons = [['rocket', '2', t('match.rocket')]];
        el.replaceChildren(...weapons.map(([id, slot, name]) => {
            const item = document.createElement('button');
            item.type = 'button';
            item.className = `celeb-weapon-slot${id === weaponId ? ' active' : ''}`;
            item.dataset.weapon = id;
            item.innerHTML = `<span>${slot}</span><b>${name}</b>`;
            item.addEventListener('click', () => this.selectCelebrationWeapon(id));
            return item;
        }));
        el.classList.remove('hidden');
        el.style.display = 'flex';
    }

    _playWeaponSound(type) {
        try {
            const ctx = new (window.AudioContext || window.webkitAudioContext)();
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            gain.gain.value = 0.06;
            if (type === 'rocket') {
                osc.type = 'sine';
                osc.frequency.setValueAtTime(250, ctx.currentTime);
                osc.frequency.exponentialRampToValueAtTime(40, ctx.currentTime + 0.35);
                gain.gain.setValueAtTime(0.08, ctx.currentTime);
                gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
            }
            osc.connect(gain);
            gain.connect(ctx.destination);
            osc.start();
            osc.stop(ctx.currentTime + 0.4);
        } catch (_) {}
    }

    _onCelebrationEnd() {
        this.setState(STATES.GAME_OVER);
        this.player.unlock(); // free mouse for XP screen buttons
        this.player._celebNoAttack = false; // attack restriction cleared
        const gm = document.getElementById('game-message');
        if (gm && !this._postGameOpenedEarly) gm.classList.add('hidden');
        const wh = document.getElementById('celeb-weapon-hud');
        if (wh) {
            wh.classList.add('hidden');
            wh.style.display = 'none';
        }
        this._hideCelebrationBanner();
        this._teardownCelebrationTrophy();
        // Restore viewmodel to its pre-celebration state
        this.player.setHandTemporarilyVisible?.(this._prevHandVisible);
        if (this.player.handMesh) this.player.handMesh.visible = true;
        if (this.player.gloveMesh) this.player.gloveMesh.visible = true;
        // Clean up weapon meshes
        if (this._celebWpnMeshes && this.player.camera) {
            Object.values(this._celebWpnMeshes).forEach(m => {
                m.traverse(child => {
                    child.geometry?.dispose?.();
                    if (Array.isArray(child.material)) child.material.forEach(mat => mat.dispose?.());
                    else child.material?.dispose?.();
                });
                this.player.camera.remove(m);
            });
        }
        this._celebWpnMeshes = {};
        const kills = this.player.totalDamageDealt > 0 ? Math.floor(this.player.totalDamageDealt / 25) : 0;
        const winnerText = this._winnerText(this._finalWinner, this.scoreboard.redScore, this.scoreboard.blueScore);
        const playerStats = this.scoreboard.getPlayerStats();
        // A multiplayer player who already opened their report over the lap keeps
        // it: rewards settle once and the report is not re-painted underneath them.
        if (!this._postGameOpenedEarly) this._openPostGameReport({ kills, winnerText, playerStats });
        this.onGameOverState?.();
        // P2P: gameOver state'ini client'lara yayınla
        if (this.network?.isHost) {
            this.network.broadcast({
                type: 'gameOver',
                winner: this._finalWinner,
                redScore: this.scoreboard.redScore,
                blueScore: this.scoreboard.blueScore,
                kills, rally: this.rallyCount,
                playerStats
            });
        }
        // Start map voting after a brief delay (post-game screen must render first)
        setTimeout(() => this._startMapVoting(), 500);
    }

    // The local report: settle this player's rewards (js/main.js onMatchComplete
    // returns the pre-grant account + personal-best result) and paint it.
    _openPostGameReport({ kills = 0, winnerText = '', playerStats = [] } = {}) {
        const completion = this.onMatchComplete?.() || null;
        const analytics = this.matchAnalytics.getReport({
            heatmap: {
                columns: 12,
                rows: 8,
                bounds: { minX: -24, maxX: 24, minZ: -18, maxZ: 18 }
            }
        });
        this.ui.showPostGame(this._won, 0, 1, kills, this.getMatchBestRally(), this.audio, {
            winnerText,
            playerStats,
            analytics,
            rewardsPending: true,
            matchId: this.matchId,
            roundHistory: this.scoreboard.roundHistory,
            prevAccount: completion?.prevAccount || null,
            personal: completion?.personal || null
        });
    }

    // Space / click / E over the lap. Solo: from 1 s the lap ends now and the
    // report opens (the same _onCelebrationEnd the 4 s timer calls). Multiplayer:
    // from 2 s this player opens their own report; the host keeps CELEBRATION,
    // its 8 s timer and its gameOver broadcast exactly as before.
    skipCelebration() {
        if (this.state !== STATES.CELEBRATION) return false;
        const solo = !this.network?.connected;
        const action = celebrationSkipAction({
            solo,
            elapsed: this._celebrationElapsed,
            postGameOpen: this._postGameOpenedEarly
        });
        if (action === 'skip') {
            this._onCelebrationEnd();
            return true;
        }
        if (action === 'peek') {
            this._openPostGameEarly();
            return true;
        }
        return false;
    }

    _openPostGameEarly() {
        if (this.state !== STATES.CELEBRATION || this._postGameOpenedEarly) return false;
        this._postGameOpenedEarly = true;
        this.player.unlock();
        this.player.attacking = false;
        this.player._celebNoAttack = true; // clicks on the report never fire rockets
        this.ui.hideMessage?.();
        // The host decided the winner in endGame(); a client reads its mirrored score.
        const ranked = [...this.scoreboard.getPlayerStats()].sort((a, b) => b.score - a.score);
        const winner = this.network?.isHost && this._finalWinner
            ? this._finalWinner
            : this._ffa
                ? (ranked[0] && ranked[0].score !== ranked[1]?.score ? ranked[0].name : 'DRAW')
                : this.scoreboard.getWinner();
        const red = this.scoreboard.redScore;
        const blue = this.scoreboard.blueScore;
        const winnerText = this._winnerText(winner, red, blue);
        const kills = this.player.totalDamageDealt > 0 ? Math.floor(this.player.totalDamageDealt / 25) : 0;
        this._openPostGameReport({ kills, winnerText, playerStats: this.scoreboard.getPlayerStats() });
        return true;
    }

    // Final-score line of the report. winner: 'RED' | 'BLUE' | 'DRAW' | an FFA player's name.
    _winnerText(winner, red, blue) {
        if (this._ffa) return winner === 'DRAW' ? t('match.finalDrawFfa') : t('match.finalFfa', { name: winner });
        const key = { RED: 'finalRed', BLUE: 'finalBlue' }[String(winner).toUpperCase()] || 'finalDraw';
        return t(`match.${key}`, { red, blue });
    }

    // Best rally across every round of this match; rallyCount itself resets
    // each round (startRound) so it only ever described the last round.
    getMatchBestRally() {
        return Math.max(this._matchBestRally || 0, this.rallyCount || 0);
    }

    _resetPersonalMatch() {
        this._matchBestRally = 0;
        this._personalMatch = { perfects: 0, topSpeed: 0 };
    }

    // Local deflect bookkeeping for the post-game strip: perfect count and the
    // fastest ball (as a multiple of base speed) this player sent back.
    _notePersonalDeflect(perfect) {
        const stats = this._personalMatch || (this._personalMatch = { perfects: 0, topSpeed: 0 });
        if (perfect) stats.perfects++;
        const base = Number(this.ball?.baseSpeed) || 0;
        const speed = Number(this.ball?.getSpeed?.()) || 0;
        if (base > 0 && speed > 0) stats.topSpeed = Math.max(stats.topSpeed, speed / base);
    }

    getPersonalMatchStats() {
        const me = this.scoreboard?.players?.get?.(this.playerName) || {};
        const ids = new Set(['local', this.playerName, this.network?.playerId].filter(Boolean));
        const name = sanitizeName(this.playerName);
        let kos = 0;
        for (const player of this.matchAnalytics?.getPlayerStats?.() || []) {
            if (ids.has(player.id) || player.name === name) kos += Number(player.kos) || 0;
        }
        return {
            deflects: Number(me.deflections) || 0,
            perfects: this._personalMatch?.perfects || 0,
            topSpeed: this._personalMatch?.topSpeed || 0,
            bestRally: this.getMatchBestRally(),
            kos
        };
    }

    // Solo "Next map": leave the finished map for another rotation map. The
    // plain Rematch keeps the map (see the solo branch of _startMapVoting).
    rotateSoloMap() {
        if (this.network?.connected) return null;
        const current = this.arena?.mapId;
        const pool = Object.keys(Arena.MAPS || {})
            .filter(id => !Arena.MAPS[id]?.hiddenFromRotation && id !== current && !this.bannedMaps?.has?.(id));
        if (!pool.length) return null;
        let picked = pool[Math.floor(Math.random() * pool.length)];
        if (this._rallyDuel) picked = normalizeRallyDuelMap(picked);
        if (!picked || picked === current) return null;
        this.arena.rebuild(picked);
        this.player.respawn();
        this.bots.forEach(b => b.respawn());
        this.onMapChange?.(picked);
        return picked;
    }

    // --- Map Voting ---
    _startMapVoting() {
        if (this._mapVoteActive) return;
        const allMaps = Object.keys(Arena.MAPS || {}).filter(id => !Arena.MAPS[id]?.hiddenFromRotation);
        if (allMaps.length < 2) return;
        const current = this.arena?.mapId;
        const pool = allMaps.filter(m => m !== current);
        const shuffled = [...pool].sort(() => Math.random() - 0.5);
        const options = shuffled.slice(0, Math.min(3, shuffled.length));
        if (options.length < 2) return;
        this._mapVoteActive = true;
        this._mapVoteOptions = options;
        this._mapVotes.clear();
        this._mapVoteElapsed = 0;

        const isMultiplayer = !!this.network?.connected;

        if (isMultiplayer) {
            if (this.network.isHost) {
                this._mapVotes.set('host', null);
                this.network.broadcast({ type: 'mapVoteOptions', options });
            }
        }

        if (isMultiplayer) {
            this.ui.showMapVoting?.(options, this.network?.isHost || false, (mapId) => {
                this._castMapVote(mapId);
            });
        } else {
            // Solo: Rematch runs it back on the same map. Changing map is the
            // report's explicit "Next map" action (rotateSoloMap).
            this._mapVoteActive = false;
        }
    }

    _castMapVote(mapId) {
        if (!this._mapVoteActive) return;
        const id = this.network?.isHost ? 'host' : (this.network?.peerId || 'local');
        this._mapVotes.set(id, mapId);
        // If host, broadcast vote to others (for transparency)
        if (this.network?.isHost) {
            this.network.broadcast({ type: 'mapVote', mapId, from: id });
        } else if (this.network?.connected) {
            this.network.send({ type: 'mapVote', mapId });
        }
        // Visual feedback: disable selected card
        this.ui.highlightMapVote?.(mapId);
    }

    handleMapVote(data, peerId) {
        if (!this._mapVoteActive || !this.network?.isHost) return;
        const voter = data.from || peerId;
        if (this._mapVotes.has(voter)) return; // already voted
        this._mapVotes.set(voter, data.mapId);
        // Check if all voted
        this._checkMapVoteComplete();
    }

    applyMapVoteOptions(data) {
        if (this.network?.isHost) return;
        this._mapVoteActive = true;
        this._mapVoteOptions = data.options || [];
        this._mapVotes.clear();
        this._mapVoteElapsed = 0;
        this.ui.showMapVoting?.(this._mapVoteOptions, false, (mapId) => {
            this._castMapVote(mapId);
        });
    }

    applyMapVoteResult(data) {
        if (this.network?.isHost) return;
        this._mapVoteActive = false;
        if (this._mapVoteTimer) clearTimeout(this._mapVoteTimer);
        this._mapVoteTimer = null;
        const winner = data?.winner;
        if (winner && this.arena?.mapId !== winner) {
            this.arena.rebuild(winner);
            this.player.respawn();
            this.bots.forEach(b => b.respawn());
            this.ui.showMessage(t('match.nextMap', { name: Arena.MAPS[winner]?.name || winner }), 2000);
            this.onMapChange?.(winner);
        }
        // Re-enable play again button if it was disabled
        const playBtn = document.getElementById('pg-play-again');
        if (playBtn) playBtn.disabled = false;
    }

    _checkMapVoteComplete() {
        if (!this.network?.isHost) return;
        // Count connected peers + host
        const totalVoters = this.network.connections.size + 1; // +1 for host
        const votedCount = this._mapVotes.size;
        if (votedCount >= totalVoters) {
            this._finalizeMapVote();
        }
    }

    _finalizeMapVote() {
        this._mapVoteActive = false;
        if (this._mapVoteTimer) clearTimeout(this._mapVoteTimer);
        this._mapVoteTimer = null;
        // Tally votes
        const tally = {};
        this._mapVoteOptions.forEach(m => tally[m] = 0);
        this._mapVotes.forEach((vote) => {
            if (vote && tally[vote] !== undefined) tally[vote]++;
        });
        // Find winner(s)
        let maxVotes = 0;
        let winners = [];
        for (const [mapId, count] of Object.entries(tally)) {
            if (count > maxVotes) { maxVotes = count; winners = [mapId]; }
            else if (count === maxVotes && count > 0) winners.push(mapId);
        }
        const winningMap = winners.length > 0 ? winners[Math.floor(Math.random() * winners.length)] : this._mapVoteOptions[0];
        // Apply
        if (this.arena?.mapId !== winningMap) {
            this.arena.rebuild(winningMap);
            this.player.respawn();
            this.bots.forEach(b => b.respawn());
            this.ui.showMessage(t('match.nextMap', { name: Arena.MAPS[winningMap]?.name || winningMap }), 2000);
            this.onMapChange?.(winningMap);
        }
        this.network.broadcast({ type: 'mapVoteResult', winner: winningMap });
        // Re-enable play again
        const playBtn = document.getElementById('pg-play-again');
        if (playBtn) playBtn.disabled = false;
    }

    _playBoo() {
        try {
            const ctx = new (window.AudioContext || window.webkitAudioContext)();
            const o = ctx.createOscillator(); o.type = 'square'; o.frequency.value = 150 + Math.random() * 50;
            const g = ctx.createGain(); g.gain.value = 0.04;
            g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.2);
            o.connect(g); g.connect(ctx.destination);
            o.start(); o.stop(ctx.currentTime + 0.2);
        } catch (_) {}
    }

    // Silah ateşlenince namlu parlaması
    _spawnMuzzleFlash(weaponId) {
        const mesh = this._celebWpnMeshes?.[weaponId];
        if (!mesh) return;
        const flash = new THREE.Mesh(
            new THREE.SphereGeometry(weaponId === 'rocket' ? 0.2 : 0.08, 6, 6),
            new THREE.MeshBasicMaterial({ color: weaponId === 'rocket' ? 0xff6600 : 0xffee44, transparent: true, opacity: 0.9 })
        );
        flash.position.set(0, 0, -0.35);
        mesh.add(flash);
        setTimeout(() => { mesh.remove(flash); flash.geometry.dispose(); flash.material.dispose(); }, 80);
    }

    // Roket patlaması — geniş yarıçaplı partikül patlaması
    _spawnExplosion(pos, color, count = 30) {
        // Pooled + instanced (js/juice.js): a rocket used to add 30 meshes and draws.
        for (const tint of [0xffcc00, color, 0xff4400]) this.juice?.burst?.(pos, tint, Math.ceil(count / 3), 18);
        // Ateş topu
        const ball = new THREE.Mesh(
            new THREE.SphereGeometry(2, 8, 8),
            new THREE.MeshBasicMaterial({ color: 0xff6600, transparent: true, opacity: 0.7 })
        );
        ball.position.copy(pos);
        this.renderer.scene.add(ball);
        this.deathParticles.push({ mesh: ball, vel: new THREE.Vector3(), life: 0.4, gravity: 0, scaleRate: 8 });
    }

    // Improved killcam — free camera + killer direction + distance
    _showKillcam(killerName) {
        if (killerName === 'Environment') killerName = t('match.openingServe');
        const kc = document.getElementById('killcam');
        if (!kc) return;
        kc.classList.remove('hidden');
        kc.classList.add('visible');
        const sub = document.getElementById('killcam-subtitle');
        if (sub) {
            let info = t('match.killedBy', { name: killerName });
            // Show distance to killer
            if (this._killcamKillerPos && this._killcamDeathPos) {
                const dist = Math.round(this._killcamKillerPos.distanceTo(this._killcamDeathPos));
                if (dist > 0) info += ` · ${dist} m`;
            }
            sub.textContent = info;
        }
        // Activate killcam camera mode
        this._killcamActive = true;
        this._killcamElapsed = 0;
        this._killcamKillerName = killerName;
        // Auto-hide after duration
        if (this._killcamTimer) clearTimeout(this._killcamTimer);
        this._killcamTimer = setTimeout(() => this._hideKillcam(), this._killcamDuration * 1000);
        // Stop player camera control
        this.player.killcamLock = true;
        // Save death position for camera
        this._killcamDeathPos = this._killcamDeathPos || this.player.getPosition();
    }
    _hideKillcam() {
        const kc = globalThis.document?.getElementById?.('killcam');
        if (kc) {
            kc.classList.remove('visible');
            kc.classList.add('hidden');
        }
        if (this._killcamTimer) { clearTimeout(this._killcamTimer); this._killcamTimer = null; }
        this._killcamActive = false;
        this.player.killcamLock = false;
        this._killcamKillerPos = null;
        this._killcamDeathPos = null;
    }

    recordKillcamEvent(type, data) {
        if (!this._killcamActive) return;
        this._killcamReplayEvents.push({ t: performance.now(), type, data });
        const cutoff = performance.now() - this._killcamBufferMs;
        while (this._killcamReplayEvents.length && this._killcamReplayEvents[0].t < cutoff) {
            this._killcamReplayEvents.shift();
        }
    }

    // G7: one streak sting on the announcer bus (honours master/sound/mute).
    _playComboSound(file, rate = 1) {
        try {
            return this.audio?.playStreakSting?.(file, Number.isFinite(rate) && rate > 0 ? rate : 1) === true;
        } catch (_) {
            return false;
        }
    }

    getPlayerList() {
        // Lokaldeki kendi avatarımızı da paylaşıyoruz ki diğer oyuncular sprite'ımızı görsün.
        const ownCustomAvatar = window.__store?.get?.('customAvatar');
        const ownAvatar = ownCustomAvatar?.dataURL || null;
        const list = [{
            name: this.playerName,
            team: this.player.team,
            isBot: false,
            peerId: this.network?.peer?.id,
            playerId: this.network?.playerId,
            charId: this.player.charId,
            avatar: ownAvatar,
            avatarModel: normalizeAvatarModel(ownCustomAvatar?.model),
            cosmetics: normalizeWearableLoadout(window.__store?.get?.('equippedWearables')),
            queuedForNextRound: !!this.player.queuedForNextRound,
            pendingTeam: this.player.pendingTeam || null,
            nextRoundTeam: isTeam(this.player.nextRoundTeam) ? this.player.nextRoundTeam : null,
            activateRound: this.player.activateRound || null
        }];
        this.bots.forEach(b => list.push({ name: b.name, team: b.team, isBot: true, charId: b.charId }));
        this.remotePlayers.forEach((p, playerId) => list.push({
            name: p.name,
            team: p.team,
            isBot: !!p.isBotEntity,
            playerId,
            peerId: p.peerId || playerId,
            charId: p.charId || 'rally',
            avatar: p.avatar || null,
            avatarModel: normalizeAvatarModel(p.avatarModel),
            cosmetics: normalizeWearableLoadout(p.wearableLoadout),
            queuedForNextRound: !!p.queuedForNextRound,
            pendingTeam: p.pendingTeam || null,
            nextRoundTeam: isTeam(p.nextRoundTeam) ? p.nextRoundTeam : null,
            activateRound: p.activateRound || null
        }));
        return list;
    }

    // Feeds the remote entity's snapshot-interpolation buffer (js/net-interp.js).
    // `time` is the sender's host-clock stamp (arrival host time when unstamped);
    // p._posBuffer stays the sorted {x,y,z,time} sample array for host lag compensation.
    _pushPosBuffer(p, x, y, z, time, vx = 0, vy = 0, vz = 0, ry = undefined, hasVel = false, arrival = time) {
        if (!p._interp) {
            p._interp = new RemoteInterp();
            p._posBuffer = p._interp.samples;
        }
        const result = p._interp.push(time, arrival, x, y, z, vx, vy, vz, ry, hasVel);
        if (result === 'snap') {
            // Teleport/respawn: place the entity now instead of waiting a render delay.
            p.position.set(x, y, z);
            p.group.position.set(x, y + (p.isBotEntity ? 0 : -1.2), z);
        }
    }

    // Mirrors the local rule (main.js class picker): one class change per round while playing.
    _acceptRemoteCharChange(p) {
        if (!this.network?.isHost || this.state !== STATES.PLAYING || !p._charIdKnown) return true;
        const round = Number(this.scoreboard?.roundNum) || 0;
        if (p._charChangeRound === round) return false;
        p._charChangeRound = round;
        return true;
    }

    updateRemotePlayer(playerId, data, peerId = data.peerId || playerId) {
        if (playerId === this.network?.playerId || peerId === this.network?.peer?.id) return;
        // A spectator is never a remote player, whatever a packet claims.
        if (this.spectators?.has(playerId)) return;
        const p = this.addRemotePlayer(playerId, data.name || `P-${playerId.slice(0, 4)}`, data.team, null, peerId);
        if (!p) return;
        if (p.queuedForNextRound) {
            p.alive = false;
            p.group.visible = false;
            return;
        }
        // Host authority for the cross-court rule: a remote report past the midline
        // is clamped back onto the player's own half (host team, not packet team).
        const courtSide = this.network?.isHost ? (this.getCourtConfinementSide?.(p.team) || 0) : 0;
        if (courtSide) {
            const z = clampToCourtHalf(data.z, courtSide, p.radius || 0.7);
            if (z !== data.z) data = { ...data, z };
        }
        // Sender host-clock stamp → jitter-free sample time; unstamped packets use arrival.
        const arrival = this.network?.hostNow?.() ?? performance.now();
        const stamp = this.network?.stampToHostTime?.(data.t, arrival);
        const sampleTime = Number.isFinite(stamp) ? stamp : arrival;
        if (this.network?.isHost) {
            // Dead players respawn anywhere; alive ones must move at a reachable speed.
            if (p.alive === false) p._moveAnchor = null;
            else if (!acceptRemoteStep(p._moveAnchor ||= {}, data.x, data.z, sampleTime)) return;
        }
        this._pushPosBuffer(p, data.x, data.y, data.z, sampleTime,
            data.vx, data.vy, data.vz, data.ry, data.vx !== undefined, arrival);
        p.lastPacketTime = performance.now();
        if (!p._interp) p.group.rotation.y = data.ry || 0;
        // Host owns team assignment (join balance + teamChange); a movement report cannot move teams.
        if (!this.network?.isHost) p.team = data.team || p.team;
        // Position packets are movement reports, not authority to heal or revive.
        // Guests still reconcile the host's snapshots; the host keeps its own life state.
        // Vitals, once the host sends them, outrank what a mesh peer says about itself.
        if (!this.network?.isHost && !this._vitals) {
            if (typeof data.alive === 'boolean') p.alive = data.alive;
            p.hp = data.hp ?? p.hp;
        }
        // A knocked-out body stays up until _updateKnockouts hides it (G6).
        p.group.visible = p.alive || p._koActive === true;
        if (data.charId && data.charId !== p.charId && this._acceptRemoteCharChange(p)) {
            p.charId = data.charId;
            p.rig?.setCharacter(data.charId);
            this._applyRemoteStats(p, this.state === STATES.PLAYING);
        }
        if (data.charId) p._charIdKnown = true;
        if (data.knifeId && data.knifeId !== p.knifeId && KNIVES[data.knifeId]) {
            p.knifeId = data.knifeId;
            p.setKnifeStyle?.(KNIVES[data.knifeId]);
        }
        if (data.ax !== undefined) p.aimDir.set(data.ax, data.ay, data.az).normalize();
        // ponytail: peer-to-peer mesh handles position directly. Host only relays as fallback if peer silent >500ms.
        if (this.network?.isHost) {
            const now = performance.now();
            const lastSeen = this._peerLastSeen?.get(playerId) || 0;
            if (now - lastSeen > 500) {
                this.network.broadcast({ ...data, type: 'position', playerId, peerId, hp: p.hp, alive: p.alive });
            } else {
                // Spectators are outside the P2P mesh — the host forwards movement to them.
                this.network.relayPositionToSpectators?.(data, playerId, peerId, p);
            }
            if (!this._peerLastSeen) this._peerLastSeen = new Map();
            this._peerLastSeen.set(playerId, now);
        }
    }

    // Her frame'de çağrılır — remote player'ların pozisyonlarını lerp ile
    // interpolate eder (30Hz snapshot aktarımı akıcı görülür).
    setRemoteCosmetics(playerId, loadout) {
        const player = this.remotePlayers.get(playerId);
        if (!player) return null;
        const safe = normalizeWearableLoadout(loadout);
        applyEntityCosmetics(player, safe);
        return safe;
    }

    // Snapshot interpolation (js/net-interp.js): each remote renders an adaptive delay
    // behind host time — Hermite between samples, bounded extrapolation on gaps, decaying
    // error offset on corrections. The experimental-netcode settings, when enabled, pin the
    // interpolation margin / extrapolation cap as before. Allocation-free per frame.
    invokeRemoteSnapshots(dt) {
        if (!this.remotePlayers.size) return;
        if (this._netcodeSource !== this.experimentalNetcode || !this._netcodeCache) {
            this._netcodeSource = this.experimentalNetcode;
            this._netcodeCache = normalizeNetcode(this.experimentalNetcode);
        }
        const netcode = this._netcodeCache;
        const now = performance.now();
        const hostNow = this.network?.hostNow?.(now) ?? now;
        const syncEpoch = this.network?.clock?.syncEpoch ?? 0;
        const dtMs = Math.max(0, Math.min(0.25, dt || 0)) * 1000;
        const options = this._interpOptions ||= { fixedExtraMs: null, maxExtrapolateMs: null, strength: 1 };
        options.fixedExtraMs = netcode.enabled ? netcode.interpolationMs : null;
        options.maxExtrapolateMs = netcode.enabled ? netcode.maxExtrapolationMs : 100;
        options.strength = netcode.enabled ? netcode.predictionStrength : 1;
        const stats = this._netInterpStats ||= { count: 0, lerp: 0, jitter: 0, extrapolating: 0 };
        let count = 0, lerpSum = 0, jitterSum = 0, extrapolating = 0;
        for (const p of this.remotePlayers.values()) {
            updateEntityCosmetics(p, now / 1000);
            p.attackTimer = Math.max(0, (p.attackTimer || 0) - dt);
            // ponytail: bots have feet at origin (position.y=0); real players carry height (~1.2)
            const yOff = p.isBotEntity ? 0 : -1.2;
            const interp = p._interp;
            if (interp && interp._syncEpoch !== syncEpoch) {
                // Our host-clock estimate jumped (first sync / resync): re-anchor.
                if (interp._syncEpoch !== undefined) interp.resetTimeline();
                interp._syncEpoch = syncEpoch;
            }
            const out = interp ? interp.update(hostNow, dtMs, options) : null;
            if (out) {
                p.position.set(out.x, out.y, out.z);
                p.group.rotation.y = out.ry;
                count++;
                lerpSum += interp.extraMs;
                jitterSum += interp.jitter;
                if (interp.mode === 'extrap' || interp.mode === 'hold') extrapolating++;
            }
            // _koOffset* is the knockout slide (G6), 0 otherwise; the host renders
            // this in RAF between its 60 Hz game.update ticks, so it is applied here too.
            p.group.position.set(p.position.x + (p._koOffsetX || 0), p.position.y + yOff, p.position.z + (p._koOffsetZ || 0));
            this._stepRemoteAnimator(p, dt);

            // Target outline pulse
            if (p._outlineActive) {
                const pulse = 0.5 + 0.5 * Math.sin(now / 300);
                for (const material of p.targetOutline?.userData.materials || []) {
                    material.uniforms.uPulse.value = pulse;
                }
            }
        }
        // net_graph readout (console `net_graph 1`).
        stats.count = count;
        stats.lerp = count ? lerpSum / count : 0;
        stats.jitter = count ? jitterSum / count : 0;
        stats.extrapolating = extrapolating;
    }

    // Drives a remote/bot-ghost entity's character-anim controller. Locomotion facts
    // (speed/verticalSpeed/grounded) are derived purely from position deltas — the
    // plan deliberately keeps animation state off the network (0 bandwidth cost).
    // ponytail: reused facts object + plain-number prev position, 0 alloc/frame.
    _stepRemoteAnimator(p, dt) {
        if (!p.animator) return;
        const prevX = p._animX ?? p.position.x;
        const prevY = p._animY ?? p.position.y;
        const prevZ = p._animZ ?? p.position.z;
        p._animX = p.position.x;
        p._animY = p.position.y;
        p._animZ = p.position.z;
        const invDt = dt > 1e-4 ? 1 / dt : 0;
        const speed = Math.hypot(p.position.x - prevX, p.position.z - prevZ) * invDt;
        const verticalSpeed = (p.position.y - prevY) * invDt;
        const grounded = Math.abs(verticalSpeed) < 1.2;
        if (p._animFalling && grounded) p.animator.play('land');
        p._animFalling = !grounded && verticalSpeed < -0.4;
        const facts = p._animFacts;
        facts.speed = speed;
        facts.grounded = grounded;
        facts.verticalSpeed = verticalSpeed;
        facts.alive = p.alive !== false;
        facts.aim = p.aimDir ? p.aimDir.y : 0;
        facts.strafe = p.isBotEntity ? (p._defenseStrafe || 0) : 0;
        p.animator.update(dt, facts);
    }

    remoteAttack(playerId, data = {}, peerId = data.peerId || playerId) {
        if (!this.network?.isHost) return;
        const warmup = this.state === STATES.COUNTDOWN && this.ball?._warmup === true;
        if (this.state !== STATES.PLAYING && !warmup) return;
        // Network validates this before dispatch, but keep the authority boundary safe
        // for direct/replayed calls too. A partial vector would otherwise poison
        // Vector3.normalize() and let an untrusted snapshot move the host ball.
        const finiteWorld = value => Number.isFinite(value) && Math.abs(value) <= 512;
        const completeVector = keys => keys.every(key => data[key] !== undefined);
        const validVector = keys => completeVector(keys) && keys.every(key => finiteWorld(data[key]));
        const validAim = () => validVector(['ax', 'ay', 'az'])
            && Math.abs(data.ax) <= 1.5
            && Math.abs(data.ay) <= 1.5
            && Math.abs(data.az) <= 1.5
            && Math.hypot(data.ax, data.ay, data.az) >= 0.5
            && Math.hypot(data.ax, data.ay, data.az) <= 1.5;
        if (!validVector(['x', 'y', 'z'])) return;
        const hasAim = completeVector(['ax', 'ay', 'az']);
        const hasBallSnapshot = completeVector(['bx', 'by', 'bz']);
        if ((['ax', 'ay', 'az'].some(key => data[key] !== undefined) && !hasAim)
            || (hasAim && !validAim())
            || (['bx', 'by', 'bz'].some(key => data[key] !== undefined) && !hasBallSnapshot)
            || (hasBallSnapshot && !validVector(['bx', 'by', 'bz']))) return;
        let p = this.remotePlayers.get(playerId);
        if (!p) {
            if (!data.name || data.x === undefined) return;
            p = this.addRemotePlayer(playerId, data.name, data.team, null, peerId);
            if (!p) return;
            p.position.set(data.x, data.y, data.z);
            p.targetPos?.set(data.x, data.y, data.z);
        }
        if (p.queuedForNextRound || p.alive === false || !this.ball.active) return;

        const now = performance.now();
        // A late contact may cancel this player's still-pending hit, never undo
        // a committed death. Bound it by the original deadline even if a browser
        // delays the timer callback while its tab is suspended.
        if (this._pendingLethalHit && this._pendingLethalVictim === p
            && !(now <= this._pendingLethalExpiresAt)) return;
        if (data.attackId) {
            if (!this._remoteAttackIds) this._remoteAttackIds = new Map();
            if (this._remoteAttackIds.has(data.attackId)) return;
            this._remoteAttackIds.set(data.attackId, now);
            if (this._remoteAttackIds.size > 128) this._remoteAttackIds.delete(this._remoteAttackIds.keys().next().value);
        }
        // A successful deflect can be followed by a fast return. Keep this below one
        // attack animation — scaled down at high ball speed: a fast rally's real
        // round-trip is shorter than 90ms, so the fixed window ate legitimate returns.
        const dedupWindowMs = scaleDedupWindowMs(90, this.ball.currentSpeed, this.ball.baseSpeed);
        if (this._lastRemoteAttack && this._lastRemoteAttack[playerId] && now - this._lastRemoteAttack[playerId] < dedupWindowMs) return;
        if (!this._lastRemoteAttack) this._lastRemoteAttack = {};

        if (hasAim) p.aimDir.set(data.ax, data.ay, data.az).normalize();

        // The reported origin is a hint: bound it to the host-tracked pose (newest accepted
        // movement sample) plus a latency allowance.
        const samples = p._interp?.samples;
        const hostPose = samples?.length ? samples[samples.length - 1] : p.position;
        let attackPos = new THREE.Vector3();
        // The host's own measurement when it has one; the client's claim otherwise.
        const reportedPing = Math.min(REMOTE_RTT_CAP_MS,
            this.network.getPeerRtt?.(peerId) || Math.max(0, Number(data.ping) || 0));
        clampAttackOrigin(data, hostPose, reportedPing, attackPos);
        const netcode = normalizeNetcode(this.experimentalNetcode);
        if (netcode.enabled && p._posBuffer?.length > 1) {
            const rewind = rewindSnapshot(p._posBuffer, now, data.ping, netcode.lagCompensationMs);
            if (rewind) {
                const { from, to, alpha } = rewind;
                attackPos = new THREE.Vector3(
                    from.x + (to.x - from.x) * alpha,
                    from.y + (to.y - from.y) * alpha,
                    from.z + (to.z - from.z) * alpha
                );
            }
        }
        const clientBallPos = hasBallSnapshot
            ? new THREE.Vector3(data.bx, data.by, data.bz)
            : this.ball.position;
        // Client rendering deliberately smooths host snapshots, so a nearby report can
        // be late. It is nevertheless an untrusted *hint*: only adopt it when it stays
        // close to both the current host ball and the attacking player within a bounded
        // ping/speed allowance. Otherwise resolve from the authoritative host position.
        const hostBallDist = attackPos.distanceTo(this.ball.position);
        p._lastPing = reportedPing; // ponytail: for handleHit's grace-window scaling
        const latencyAllowance = Math.min(
            10,
            (reportedPing / 1000) * Math.max(15, this.ball.currentSpeed || 0)
        );
        const hostRange = this.ball.attackRange * 3.5 + latencyAllowance;
        const predictionRange = this.ball.attackRange * 2.5 + latencyAllowance * 0.35;
        const snapshotDriftAllowance = this.ball.attackRange + latencyAllowance;
        const snapshotPlausible = hasBallSnapshot
            && clientBallPos.distanceTo(this.ball.position) <= snapshotDriftAllowance
            && attackPos.distanceTo(clientBallPos) <= predictionRange;
        const resolvedBallPos = snapshotPlausible ? clientBallPos : this.ball.position;
        const resolvedBallDist = attackPos.distanceTo(resolvedBallPos);
        // A client can predict a generous range, but it cannot turn a rear or
        // out-of-view swing into a host-authoritative deflect. Use the resolved
        // contact point so valid high-ping snapshots retain their normal arc.
        const facesResolvedBall = this._isDeflectFacingBall(p.aimDir, attackPos, resolvedBallPos);
        if (facesResolvedBall && (hostBallDist <= hostRange || (snapshotPlausible && resolvedBallDist <= predictionRange))) {
            this._lastRemoteAttack[playerId] = now;
            if (this._pendingLethalHit && this._pendingLethalVictim === p) {
                clearTimeout(this._pendingLethalHit);
                this._pendingLethalHit = null;
                this._pendingLethalVictim = null;
                this._pendingLethalExpiresAt = 0;
            }
            p.attacking = true;
            p.attackType = data.action === 'stab' ? 'stab' : 'slash';
            p.attackTimer = p.attackType === 'stab' ? 0.42 : 0.34;
            p.animator?.play('deflect');
            this.ball.position.copy(resolvedBallPos);
            const target = this.getAimedEnemy(attackPos, p.aimDir, p.team);
            // Host-authoritative click lead, read before deflectWithAim mutates the ball.
            const remoteLeadMs = this._remoteDeflectLeadMs(p, attackPos, resolvedBallPos, data.sa);
            const remoteResolved = resolvePerfectDeflect({
                leadMs: remoteLeadMs,
                at: now,
                chain: this._remotePerfectChains.get(playerId) || { count: 0, lastPerfectAt: null },
                homingStrength: this.ball.homingStrength || 0
            });
            this._remotePerfectChains.set(playerId, remoteResolved.chain);
            const isPerfect = remoteResolved.tier === 'perfect';
            let finalDeflectPower = p.deflectPower || 1.0;
            this.ball.lastPerfectBy = isPerfect ? p : null;
            if (isPerfect) {
                finalDeflectPower *= 1.3;
                // V3_UX_ROADMAP.md 3.3: host mirrors the same cut onto its own copy of the
                // remote player's cooldowns so useSkill() gating below doesn't desync from
                // what that player's own client already shows in their UI.
                this._applyPerfectDeflectCooldownCut(p, remoteResolved.chain.count, playerId);
            }
            const result = this.ball.deflectWithAim(attackPos, p.aimDir, target, data.flick || { vertical: 0, horizontal: 0, power: 0 }, null, finalDeflectPower);
            if (target) this.ball.setTarget(target);
            if (this.ball._affixSplit) this.spawnSplitBall(this.ball, 5, p);
            this.lastDeflector = p;
            this.lastDeflectorTeam = p.team;
            this._claimOpeningOwner(p);
            this._pushDeflectHistory(p.name);
            this.ball.lastShotBy = p.name;
            this._recordShotOrigin(); // Goal Rush power-shot distance for remote shooters too
            this.rallyCount++;
            this._applyRallyHeat();
            p.onSuccessfulDeflect();
            this.scoreboard.recordDeflection(p.name);
            this.matchAnalytics.recordDeflect({
                player: { id: playerId, name: p.name, team: p.team },
                tier: remoteResolved.tier || 'normal'
            });
            this.audio.playDeflect(result.shot, this.ball.position);
            this.network.broadcast({
                type: 'remoteAttackAnim',
                playerId,
                peerId: p.peerId,
                ax: p.aimDir.x, ay: p.aimDir.y, az: p.aimDir.z,
                attacking: true,
                action: p.attackType,
                shot: result.shot,
                pos: { x: attackPos.x, y: attackPos.y, z: attackPos.z },
                perfect: isPerfect
            });
        }
        setTimeout(() => { if (p) p.attacking = false; }, 300);
    }

    _updateRemoteSkillCooldowns(dt) {
        if (!this.network?.isHost || this.state !== STATES.PLAYING || !Number.isFinite(dt) || dt <= 0) return;
        for (const player of this.remotePlayers.values()) {
            if (player.alive && !player.queuedForNextRound) tickSkillCooldowns(player, dt);
        }
    }

    // Host: client gönderdiği skill intent'i authoritative işler.
    // Topu/hedefi/oyuncuyu değiştirir, sonra efekti tüm client'lara yayınlar.
    handleSkillUse(playerId, data = {}) {
        if (!this.network?.isHost || this.state !== STATES.PLAYING) return;
        if (this._skillsDisabled) return;
        const p = this.remotePlayers.get(playerId);
        if (!p || !p.alive || p.queuedForNextRound || typeof data.skill !== 'string') return;
        const skillId = data.skill;
        if (skillId === 'soldier_rocket') {
            const now = performance.now();
            if (p.charId !== 'soldier' || now < (this._remoteRocketCooldowns.get(playerId) || 0)) return;
            const aim = new THREE.Vector3(Number(data.ax), Number(data.ay), Number(data.az));
            if (![aim.x, aim.y, aim.z].every(Number.isFinite) || aim.lengthSq() < 0.5) return;
            this._remoteRocketCooldowns.set(playerId, now + 820);
            aim.normalize();
            this._fireRocket(p, p.getPosition(), aim);
            this.network.broadcastSkillEffect(skillId, playerId, p.peerId, {
                x: p.position.x, y: p.position.y, z: p.position.z,
                ax: aim.x, ay: aim.y, az: aim.z
            });
            return;
        }
        // Gameplay loadouts are not synchronized yet. Validate the real catalog
        // and cooldown without inventing a default slot that rejects valid skills.
        if (!Object.hasOwn(SKILLS, skillId)) return;
        if (!claimMatchSkill(p, skillId, `${this.matchId}:${this.scoreboard?.roundNum}`)) return;
        const target = this.ball.targetPlayer;
        // Remote player bir Player instance'ı değil — useSkill fonksiyonunu doğrudan çağır.
        const ok = useSkill(p, skillId, { ball: this.ball, target, game: this });
        if (ok) {
            // Black hole topu çeker — host'ta authoritative spawn (bal fiziği için).
            if (skillId === 'blackhole') this.spawnBlackHole();
            this.network.broadcastSkillEffect(skillId, playerId, p.peerId, {
                x: p.position.x, y: p.position.y, z: p.position.z
            });
        }
    }

    applyLobbyState(data, { deferLocalPlayer = false } = {}) {
        if (!data.players) return;
        if (!this.network?.isHost) {
            if (Array.isArray(data.spectators)) this.applySpectatorList?.(data.spectators);
            const crossCourt = data.settings?.allowCrossCourt ?? data.allowCrossCourt;
            if (typeof crossCourt === 'boolean') {
                this.allowCrossCourt = crossCourt;
                const toggle = globalThis.document?.getElementById?.('setting-allow-cross-court');
                if (toggle) toggle.checked = crossCourt;
            }
        }
        // Lobby name
        if (data.lobbyName) {
            const el = document.getElementById('lobby-name-input');
            if (el) el.value = data.lobbyName;
        }
        // Oyun ayarlarını uygula (varsa)
        if (data.settings) {
            const s = data.settings;
            const timeEl = document.getElementById('setting-match-time');
            const roundEl = document.getElementById('setting-max-rounds');
            const diffEl = document.getElementById('setting-bot-difficulty');
            if (timeEl) { timeEl.value = s.matchTime; this.scoreboard.setTimeLimit(s.matchTime); }
            if (roundEl) { roundEl.value = s.maxRounds; this.scoreboard.setMaxRounds(s.maxRounds); }
            if (diffEl) { diffEl.value = s.botDifficulty || 'hard'; this.setBotDifficulty(s.botDifficulty || 'hard'); }
        }
        // Authoritative reconcile: the host's list is the source of truth.
        // Add/refresh present peers, then drop any remote player no longer in it.
        const myId = this.network?.playerId;
        const myPeerId = this.network?.peer?.id;
        const seen = new Set();
        for (const pl of data.players) {
            if ((pl.playerId && pl.playerId === myId) || (!pl.playerId && pl.peerId === myPeerId)) {
                if (deferLocalPlayer) continue;
                const revived = this.player.alive === false && pl.alive === true;
                this.player.setTeam(pl.team);
                // A roster can overtake the roundStart that seats us (unordered channel).
                if (this.player.queuedForNextRound && !pl.queuedForNextRound) this._seatedByRoster = true;
                this.player.queuedForNextRound = !!pl.queuedForNextRound;
                this.player.pendingTeam = pl.pendingTeam || null;
                this.player.nextRoundTeam = isTeam(pl.nextRoundTeam) ? pl.nextRoundTeam : null;
                this.player.activateRound = pl.activateRound || null;
                if (this.player.queuedForNextRound) {
                    this.player.alive = false;
                    this.player.setHandTemporarilyVisible?.(false);
                } else if (revived) {
                    this.player.alive = true;
                    this.player.restoreHandVisibility?.();
                    this._spectateTarget = null;
                }
                continue;
            }
            if (pl.isBot) {
                // Bot'lar peerId'siz gelir — bot görünümü için remote player dummy'si.
                const botPeerId = `bot:${pl.name}`;
                seen.add(botPeerId);
                let p = this.remotePlayers.get(botPeerId);
                if (!p) {
                    p = this._createRemotePlayer(botPeerId, pl.name, pl.team, pl.avatar || null);
                    p.isBotEntity = true;
                    this.remotePlayers.set(botPeerId, p);
                    this.scoreboard.addPlayer(pl.name, pl.team, { isBot: true, peerId: botPeerId });
                } else {
                    p.team = pl.team || p.team;
                    const c = p.team === 'red' ? 0xcc3333 : 0x3355cc;
                    p.group.children.forEach(ch => { if (ch.isMesh && ch.geometry.type === 'CylinderGeometry') ch.material.color.setHex(c); });
                }
                if (pl.charId && pl.charId !== p.charId) {
                    p.charId = pl.charId;
                    p.rig?.setCharacter(pl.charId);
                }
                continue;
            }
            const playerId = pl.playerId || pl.peerId;
            if (playerId && playerId !== myId) {
                seen.add(playerId);
                const p = this.addRemotePlayer(
                    playerId, pl.name, pl.team, pl.avatar || null, pl.peerId || playerId, pl.avatarModel
                );
                if (p) {
                    p.team = pl.team || p.team;
                    p.queuedForNextRound = !!pl.queuedForNextRound;
                    p.pendingTeam = pl.pendingTeam || null;
                    p.nextRoundTeam = isTeam(pl.nextRoundTeam) ? pl.nextRoundTeam : null;
                    p.activateRound = pl.activateRound || null;
                    if (p.queuedForNextRound) {
                        p.alive = false;
                        p.group.visible = false;
                    }
                    if (pl.charId && pl.charId !== p.charId) {
                        p.charId = pl.charId;
                        p.rig?.setCharacter(pl.charId);
                    }
                    if (pl.avatar && p.avatar !== pl.avatar) {
                        p.avatar = pl.avatar;
                        if (p.setAvatarTexture) p.setAvatarTexture(pl.avatar);
                    }
                    applyEntityCosmetics(p, pl.cosmetics ? normalizeWearableLoadout(pl.cosmetics) : null);
                }
            }
        }
        for (const peerId of [...this.remotePlayers.keys()]) {
            if (!seen.has(peerId)) this.removeRemotePlayer(peerId);
        }
        this.updateLobbyUI?.();
    }
    // Late-join: host oyun başlamışken yeni gelen oyuncu, aynı state'e
    // (mode/arena/round) otomatik başlar; top ve diğer eventler render'a gelir.
    handleLateJoin(data = {}) {
        if (this.network?.isHost) return;
        if (data.state === STATES.SOCIAL_HUB) return;
        if (typeof data.state === 'string' && data.state !== STATES.MENU && data.state !== STATES.LOBBY) {
            // Mode ve map'i senkronize et
            if (data.mode) this.selectMode(data.mode);
            const hostWeatherSeed = Number.isFinite(data.weatherSeed) ? data.weatherSeed : null;
            if (hostWeatherSeed !== null) this.arena.weatherSeed = hostWeatherSeed;
            let arenaRebuilt = false;
            if (data.map && this.arena.mapId !== data.map) {
                this.arena.rebuild(data.map, typeof data.props === 'boolean' ? { props: data.props } : {});
                arenaRebuilt = true;
            } else if (typeof data.props === 'boolean') {
                arenaRebuilt = this.arena.setPropsEnabled?.(data.props) === true;
            }
            if (hostWeatherSeed !== null && !arenaRebuilt) this.arena.setWeatherSeed?.(hostWeatherSeed);
            // Skoru koru — startGame reset'lemesin diye önce sakla
            const savedScore = {
                red: typeof data.red === 'number' ? data.red : this.scoreboard.redScore,
                blue: typeof data.blue === 'number' ? data.blue : this.scoreboard.blueScore,
                round: typeof data.round === 'number' ? data.round : this.scoreboard.roundNum,
                time: typeof data.time === 'number' ? data.time : this.scoreboard.timeRemaining
            };
            if (data.snapshot?.players) this.applyLobbyState(data.snapshot);
            else if (data.players) this.applyLobbyState(data);
            // Direkt PLAYING: countdown yok. skipPreGame ile pre-game atla.
            this.setState(STATES.COUNTDOWN);
            this.scoreboard.reset();
            this.scoreboard.players.clear();
            this.scoreboard.addPlayer(this.playerName, this.player.team, { isYou: true });
            this.bots.forEach(b => this.scoreboard.addPlayer(b.name, b.team, { isBot: true }));
            this.remotePlayers.forEach(p => {
                if (p.isBotEntity) return;
                this.scoreboard.addPlayer(p.name, p.team, {
                    peerId: p.peerId,
                    queuedForNextRound: !!p.queuedForNextRound,
                    pendingTeam: p.pendingTeam || null
                });
                if (p.queuedForNextRound) {
                    p.alive = false;
                    p.group.visible = false;
                    return;
                }
                const spawn = this.arena.getPlayerSpawn(p.team);
                p.position.copy(spawn);
                // ponytail: bots have feet at origin (position.y=0); real players carry height (~1.2)
                const yOff = p.isBotEntity ? 0 : -1.2;
                p.group.position.copy(p.position).add(new THREE.Vector3(0, yOff, 0));
                p.group.rotation.y = p.team === 'red' ? 0 : Math.PI;
                p.alive = true;
                p.group.visible = true;
                p.hp = p.maxHp;
            });
            // Saklanan skoru geri yükle
            this.scoreboard.redScore = savedScore.red;
            this.scoreboard.blueScore = savedScore.blue;
            this.scoreboard.roundNum = savedScore.round;
            this.scoreboard.timeRemaining = savedScore.time;
            this._applyOvertimeSnapshot(data.snapshot || data);
            this.rallyCount = 0;
            this.killStreak = 0;
            this._spectateTarget = null;
            this._hideKillcam();
            this.ui.hideAll();
            this.ui.showHUD();
            const queued = !!this.player.queuedForNextRound;
            if (queued) {
                this.player.alive = false;
                this.player.hp = 0;
                this.player.setHandTemporarilyVisible?.(false);
            } else {
                this.player.respawn();
            }
            this.bots.forEach(b => b.respawn());
            this.audio.init();
            this.audio.preloadSfx('sfx/');
            this.initMinimap();
            this._skipPreGame = true;
            // ponytail: apply host ball state immediately so late joiner starts synced.
            // welcome only carries `ball` inside `snapshot` (from snapshotState()) — the
            // bare `data.ball` this checked before was always undefined (P2P_HOST_FIXES #3).
            const lateJoinBall = data.snapshot?.ball || data.ball;
            if (lateJoinBall) {
                this.ball.position.set(lateJoinBall.x, lateJoinBall.y, lateJoinBall.z);
                this.ball.velocity.set(lateJoinBall.vx, lateJoinBall.vy, lateJoinBall.vz);
                this.ball.currentSpeed = lateJoinBall.speed || this.ball.currentSpeed;
                this.ball.active = !!lateJoinBall.active;
                this.ball.mesh.visible = this.ball.active;
                this._ballTarget = { x: lateJoinBall.x, y: lateJoinBall.y, z: lateJoinBall.z, vx: lateJoinBall.vx, vy: lateJoinBall.vy, vz: lateJoinBall.vz };
                this._ballTargetTime = performance.now();
                this._ballTargetActive = lateJoinBall.active;
            }
            // Don't call startRound() — that spawns ball locally and desyncs from host.
            // Match host state; ball position comes from ballState broadcast.
            this.clearBlackHoles();
            this.clearSplitBalls();
            this.chaosManager?.clear();
            this._clearAllPowerUps();
            // ponytail: restore mutator/map-hazard state so a late joiner sees the same
            // active ball affix and chaos hazards the host already has (P2P_HOST_FIXES #3).
            if (data.snapshot?.ballAffix) {
                this.currentBallAffix = data.snapshot.ballAffix;
                this.ball.affix = this.currentBallAffix;
                this.ui.updateBallAffix(this.currentBallAffix);
            }
            if (data.snapshot?.chaos) this.applyChaosState(data.snapshot.chaos);
            this._vitals = data.snapshot?.vitals || null;
            // ponytail: host in COUNTDOWN -> show countdown on client too, then go PLAYING
            if (data.state === STATES.COUNTDOWN) {
                this.setState(STATES.COUNTDOWN);
                this.ui.showCountdown(3, () => { this.setState(STATES.PLAYING); });
            } else {
                this.setState(data.state || STATES.PLAYING);
            }
            // Life state and the round clock (closing zone) of the round already running.
            this._resetRoundPressure();
            if (this._vitals) this.applyVitals({ ...this._vitals });
            return queued ? {
                queued: true,
                team: this.player.pendingTeam || this.player.team,
                activateRound: this.player.activateRound
            } : { queued: false };
        }
    }

    startGameFromNetwork(data = {}) {
        if (this.network?.isHost) return;
        this.onMatchLoading?.(data);
        if (data.mode) this.selectMode(data.mode);
        // Follow the host's map, its rolled in-court props and its weather seed.
        const hostWeatherSeed = Number.isFinite(data.weatherSeed) ? data.weatherSeed : null;
        if (hostWeatherSeed !== null) this.arena.weatherSeed = hostWeatherSeed;
        let arenaRebuilt = false;
        if (data.map && this.arena.mapId !== data.map) {
            this.arena.rebuild(data.map, typeof data.props === 'boolean' ? { props: data.props } : {});
            arenaRebuilt = true;
        } else if (typeof data.props === 'boolean') {
            arenaRebuilt = this.arena.setPropsEnabled?.(data.props) === true;
        }
        if (hostWeatherSeed !== null && !arenaRebuilt) this.arena.setWeatherSeed?.(hostWeatherSeed);
        // ponytail: client skips warmup/countdown — host already playing
        // gameStart is sent while the host is counting down. The client prepares
        // its countdown UI, then waits for the authoritative roundStart packet.
        this._receivedCountdownSeconds = Number.isFinite(data.preGameRemaining)
            ? data.preGameRemaining
            : this.preGameDuration;
        this._awaitHostRoundStart = data.state === STATES.COUNTDOWN;
        const started = this.startGame(false, data.matchId);
        if (started !== false) this._applyOvertimeSnapshot(data);
    }

    applyPlayerHit(data = {}) {
        let target = this.remotePlayers.get(data.victimPlayerId || data.victimPeerId);
        if (!target) target = data.victimName === this.playerName ? this.player : this.bots.find(b => b.name === data.victimName);
        if (!target) target = [...this.remotePlayers.values()].find(p => p.isBotEntity && p.name === data.victimName);
        if (!target) return;

        const isClient = this.network?.connected && !this.network?.isHost;
        const isLethal = data.lethal || data.alive === false;
        if (isLethal && target === this.player) {
            this.killStreak = 0;
            if (this.ui) this.ui._comboPinnedUntil = 0;
            this.ui.showCombo?.(0);
        }

        const wasAlive = target.alive !== false;
        // Client: play effects for a host-confirmed playerHit (host already played
        // them) unless this client's own prediction already presented the same hit.
        const presentHit = isClient && data.hitX !== undefined
            && this._claimHitPresentation(data.victimName, data.rallyCount || 0, isLethal);
        if (presentHit) {
            const hitPos = new THREE.Vector3(data.hitX, data.hitY, data.hitZ);
            const attacker = data.attackerName === this.playerName
                ? this.player
                : [...this.remotePlayers.values()].find(entity => entity.name === data.attackerName);
            this._spawnHitCosmetics(attacker, hitPos, isLethal);
            // The local player's own counters, which the host cannot keep for them.
            if (attacker === this.player) {
                this.player.recordDamageDealt?.(data.dmg || 0);
                this.player.addUltimateCharge?.((data.dmg || 0) * 0.3);
                if (isLethal && target !== this.player) this.killStreak++;
                this.onReplayEvent?.({
                    type: 'hit',
                    data: { damage: data.dmg || 0, eliminated: isLethal, victim: data.victimName, zone: data.hitZoneId }
                });
            }
            if (target === this.player) {
                this.player.addUltimateCharge?.((data.dmg || 0) * 0.5);
                this.player.onMissDeflect?.();
                this.player.totalDamageTaken = (this.player.totalDamageTaken || 0) + (data.dmg || 0);
            }
            if (!isLethal) this.ui.showMessage?.(`💥 ${data.victimName} -${data.dmg || 0} HP${data.missTag || ''}${data.perfectTag || ''}`, 1500);

            // Damage number (project to local player's screen)
            const scrPos = hitPos.clone().project(this.player.camera);
            const sx = (scrPos.x * 0.5 + 0.5) * window.innerWidth;
            const sy = (-scrPos.y * 0.5 + 0.5) * window.innerHeight;
            if (target !== this.player) this.ui.spawnDamageNumber(sx, sy, data.dmg || 0, isLethal, data.hitZone || null, !!data.perfectTag);

            // Hit marker — show when the local player lands a hit
            if (data.attackerName === this.playerName) {
                this.ui.showHitMarker(isLethal && target !== this.player ? 'kill' : data.hitZoneId === 'head' ? 'head' : 'hit');
            }

            // Remote victims flinch here: the proxy's takeDamage never ran for this hit.
            if (!isLethal && target !== this.player) {
                target.animator?.play?.('hit');
                this._resolveBodyFxDir(target);
                this._presentFlinch(target, this._fxDirX, this._fxDirZ);
            }

            const presentedLethal = isLethal
                ? this._presentLethalImpact(
                    hitPos,
                    data.victimTeam,
                    data.attackerName,
                    data.victimName,
                    data.rallyCount || 0
                )
                : false;
            if (!isLethal) {
                this.juice.hitBurst(hitPos);
                this.juice.shockwave(hitPos, 0xff8844);
                this.juice.hitStop(35);
                this.juice.flash(0.22);
                this.audio.playHit(hitPos); // G7: lethal hits get the impact layer instead
            }

            // Kill feed — eliminations only, names in team colour.
            if (presentedLethal) {
                const attackerTeam = data.attackerName === this.playerName
                    ? this.player.team
                    : this.getAllTargets?.().find(entity => entity?.name === data.attackerName)?.team;
                this._pushKillFeedRow(data.attackerName, attackerTeam, data.victimName, data.victimTeam || target.team,
                    data.dmg || 0, (data.missTag || '') + (data.perfectTag || ''), !!data.perfectTag, data.hitZoneId === 'head');
                this._flashKill();
            }

            // Local player hit effects
            if (target === this.player) {
                const df = document.getElementById('damage-flash');
                if (df) {
                    df.classList.remove('fade');
                    df.classList.add('active');
                    requestAnimationFrame(() => requestAnimationFrame(() => {
                        df.classList.remove('active');
                        df.classList.add('fade');
                    }));
                }
                // Directional damage indicator
                if (data.attackerName && data.attackerName !== this.playerName) {
                    const attacker = this.getAllTargets().find(t => t.name === data.attackerName);
                    if (attacker) {
                        const attackerPos = attacker.getPosition();
                        const playerPos = this.player.getPosition();
                        const dx = attackerPos.x - playerPos.x;
                        const dz = attackerPos.z - playerPos.z;
                        const damageAngle = Math.atan2(dx, dz) * (180 / Math.PI);
                        const camYaw = this.player.camera?.rotation?.y || 0;
                        const screenAngle = damageAngle - (camYaw * 180 / Math.PI);
                        this.ui.showDamageDirection(screenAngle);
                    }
                }
                this.audio.playSfx('tf2_scout_scream', 0.45);
                if (isLethal) {
                    // Only play death effects if not already dead (prediction may have handled it)
                    if (this.player.alive) {
                        this.audio.playSfx('tf2_you_are_dead', 0.5);
                        this.player.die();
                        this.ui.flashHit();
                        this._killcamDeathPos = this.player.getPosition();
                        this._showKillcam(data.attackerName || 'Unknown');
                        this.juice.slowMo(0.25, 0.8);
                        this.juice.burst(hitPos, 0xffee44, 24, 14);
                        this._spectateAfterDeath();
                    }
                }
            }
        }

        // Reconcile: host is authoritative
        const hostAlive = !isLethal && data.alive !== false;
        // Newer vitals already include this hit; an older one in flight must not undo it.
        const vitalsNewer = data.vs !== undefined && this._vitalsSeq !== undefined
            && isNewerSequence(this._vitalsSeq, data.vs);
        if (data.vs !== undefined && !vitalsNewer) this._vitalsSeq = data.vs;
        if (hostAlive) {
            if (!vitalsNewer) this._reconcileHostRevive(target, data.hp);
        } else {
            // Host says dead
            target.hp = 0;
            target.alive = false;
            if (target === this.player) {
                this._predictedLocalDeath = false;
                if (this.player.alive) {
                    // We missed the hit locally — die now
                    this.player.die();
                    this.ui.flashHit();
                    this._killcamDeathPos = this.player.getPosition();
                    if (!data.environment) this._showKillcam(data.attackerName || 'Unknown');
                    else this.spawnDeathExplosion(this.player.getPosition(), this.player.team);
                    this._spectateAfterDeath();
                } // else already dead from prediction — no-op
            } else if (target.group) {
                // G6: knockout from the host's confirmation along the client's smoothed
                // ball velocity. A duplicate packet for an already-dead body stays hidden.
                let presented = target._koActive === true;
                if (data.environment && wasAlive) this.spawnDeathExplosion(target.getPosition(), target.team);
                if (!presented && (wasAlive || presentHit)) {
                    this._resolveBodyFxDir(target);
                    presented = this.presentKnockout(target, this._fxDirX, this._fxDirZ);
                }
                if (!presented) target.group.visible = false;
            }
        }
    }

    _reconcileHostRevive(target, hp, authoritative = false, deferPresentation = false) {
        if (!target) return false;
        const localDeath = target === this.player && target.alive === false;
        const clearDeathPresentation = localDeath
            && (authoritative || this._predictedLocalDeath === true);
        const captureVector = vector => vector ? {
            x: vector.x,
            y: vector.y,
            z: vector.z
        } : null;
        const restoreVector = (vector, snapshot) => {
            if (!vector || !snapshot) return;
            try {
                if (typeof vector.set === 'function') {
                    vector.set(snapshot.x, snapshot.y, snapshot.z);
                    return;
                }
            } catch (_) {}
            try {
                vector.x = snapshot.x;
                vector.y = snapshot.y;
                vector.z = snapshot.z;
            } catch (_) {}
        };
        const previous = {
            alive: target.alive,
            hp: target.hp,
            position: captureVector(target.position),
            velocity: captureVector(target.velocity),
            euler: captureVector(target.euler),
            groupPosition: captureVector(target.group?.position),
            groupVisible: target.group?.visible
        };
        if (localDeath
            && (typeof this.player.revive !== 'function'
                || typeof this.player.respawn !== 'function')) return false;
        try {
            if (!target.alive) {
                if (target === this.player) {
                    this.player.revive();
                    this.player.respawn();
                } else if (target.group) {
                    target.group.visible = true;
                }
                target.alive = true;
            }
            target.hp = hp ?? target.maxHp;
        } catch (_) {
            target.alive = previous.alive;
            target.hp = previous.hp;
            restoreVector(target.position, previous.position);
            restoreVector(target.velocity, previous.velocity);
            restoreVector(target.euler, previous.euler);
            restoreVector(target.group?.position, previous.groupPosition);
            if (target.group && previous.groupVisible !== undefined) {
                target.group.visible = previous.groupVisible;
            }
            return false;
        }
        if (!clearDeathPresentation) return false;
        if (deferPresentation) return true;
        this._predictedLocalDeath = false;
        this._spectateTarget = null;
        try { this._hideKillcam?.(); } catch (_) {}
        this._killcamActive = false;
        this._killcamTimer = null;
        this._killcamKillerPos = null;
        this._killcamDeathPos = null;
        this._killcamKillerName = '';
        this.player.killcamLock = false;
        if (this.ui) this.ui.spectating = false;
        try { this.ui?.setPlayerTarget?.(false); } catch (_) {}
        try {
            globalThis.document?.getElementById?.('spectator-info')?.classList.add('hidden');
        } catch (_) {}
        return true;
    }

    _resetHotPotato() {
        const enabled = this.mode?.id === 'hotpotato';
        const duration = this._ballExplodeTimer || 5;
        this._hotPotato = resetHotPotatoState(
            this._hotPotato || createHotPotatoState(duration),
            duration,
            enabled
        );
        this.ui?.updateHotPotato?.(this.getHotPotatoSnapshot());
    }

    _hotPotatoEntityId(entity) {
        return String(
            entity?.playerId
            || entity?.peerId
            || entity?._networkId
            || entity?.name
            || ''
        ).slice(0, 128);
    }

    _updateHotPotato(dt) {
        if (this.mode?.id !== 'hotpotato' || this.state !== STATES.PLAYING) return false;
        if (!this._hotPotato) this._resetHotPotato();
        const target = this.ball.active ? this.ball.targetPlayer : null;
        const targetId = this._hotPotatoEntityId(target);
        // Inactive (exploded/reset) re-arms even when the new target is the old holder.
        if (target?.alive !== false && targetId
            && (!this._hotPotato.active || targetId !== this._hotPotato.holderId)) {
            transferHotPotato(this._hotPotato, {
                id: targetId,
                name: target.name || this.playerName,
                team: target.team,
                entity: target
            }, this._ballExplodeTimer || 5);
        }
        if (!tickHotPotato(this._hotPotato, dt)) return false;

        const holder = this._hotPotato.holder;
        if (!holder || !['red', 'blue'].includes(holder.team)) return false;
        this._killByEnvironment(holder);
        this.ball.deactivate();

        const winner = holder.team === 'red' ? 'blue' : 'red';
        this.scoreboard.recordRoundWin(winner);
        this.announce(`HOT POTATO: ${holder.name || 'Player'} EXPLODED!`, 'tf2_explosion', 0.6, 2000);
        this.setState(STATES.ROUND_END);
        this.roundRestartTimer = this.roundRestartDelay;
        this.ui?.updateHotPotato?.(this.getHotPotatoSnapshot());
        if (this.network?.isHost) {
            this.network.broadcastRoundEnd({
                winner,
                red: this.scoreboard.redScore,
                blue: this.scoreboard.blueScore,
                round: this.scoreboard.roundNum
            });
        }
        return true;
    }

    getHotPotatoSnapshot() {
        const state = snapshotHotPotato(this._hotPotato);
        if (this.network?.connected && !this.network?.isHost && state.active && this._hotPotato?.receivedAt) {
            const elapsed = Math.max(0, (performance.now() - this._hotPotato.receivedAt) / 1000);
            state.remaining = Math.max(0, state.remaining - elapsed);
        }
        return state;
    }

    applyHotPotatoState(data) {
        this._hotPotato = applyHotPotatoSnapshot(
            this._hotPotato || createHotPotatoState(data?.duration),
            data,
            performance.now()
        );
        this.ui?.updateHotPotato?.(this.getHotPotatoSnapshot());
    }

    snapshotState() {
        // ponytail: include ball state so late joiner doesn't see a spawn pop
        const b = this.ball;
        return {
            matchId: this.matchId,
            players: this.getPlayerList(),
            state: this.state,
            preGameRemaining: this.state === 'COUNTDOWN' && this._preGameActive
                ? this.preGameDuration
                : 0,
            mode: this.mode?.id,
            map: this.arena?.mapId,
            props: this.arena?.propsEnabled !== false,
            weatherSeed: Number.isFinite(this.arena?.weatherSeed) ? this.arena.weatherSeed : 0,
            maxRounds: this.scoreboard.maxRounds,
            timeLimit: this.scoreboard.timeLimit,
            round: this.scoreboard.roundNum,
            red: this.scoreboard.redScore,
            blue: this.scoreboard.blueScore,
            time: this.scoreboard.timeRemaining,
            overtimeExtends: this._overtimeExtends,
            overtime: this._overtime,
            overtimeTimer: this._overtimeTimer,
            suddenDeathAnnounced: this._suddenDeathAnnounced,
            hotPotato: this.getHotPotatoSnapshot(),
            vitals: this._vitalsSnapshot(),
            // ponytail: settings/mutator/map-hazard state — late joiners and migrated
            // hosts previously fell back to defaults for these (P2P_HOST_FIXES #3).
            settings: {
                matchTime: this.scoreboard.timeLimit,
                maxRounds: this.scoreboard.maxRounds,
                botDifficulty: this.botDifficulty
            },
            ballAffix: this.currentBallAffix
                ? { id: this.currentBallAffix.id, color: this.currentBallAffix.color }
                : null,
            chaos: (this._chaosModeIds?.has(this.mode?.id) && this.chaosManager) ? {
                tornadoes: this.chaosManager.tornadoes.map(t => ({
                    x: t.x, z: t.z, radius: t.radius, strength: t.strength,
                    life: t.life, age: t.age, rotation: t.rotation
                })),
                gravityFlipped: this.chaosManager.gravityFlipped
            } : null,
            ball: b ? {
                x: b.position.x, y: b.position.y, z: b.position.z,
                vx: b.velocity.x, vy: b.velocity.y, vz: b.velocity.z,
                speed: b.currentSpeed, active: b.active,
                state: b.state,
                targetName: b.targetPlayer?.name || null,
                targetPlayerId: b.targetPlayer === this.player ? this.network?.playerId || null : null,
                targetPeerId: b.targetPlayer === this.player ? this.network?.peer?.id || null : null
            } : null
        };
    }

    applyHostMigrationCheckpoint(state, becomingHost = false) {
        let localPlayer = null;
        let remotePlayers = null;
        let previousPlayers = null;
        const score = this.scoreboard;
        const rollbacks = [];
        const captureVector = vector => vector ? {
            x: vector.x,
            y: vector.y,
            z: vector.z
        } : null;
        const restoreVector = (vector, snapshot) => {
            if (!vector || !snapshot) return;
            try {
                if (typeof vector.set === 'function') {
                    vector.set(snapshot.x, snapshot.y, snapshot.z);
                    return;
                }
            } catch (_) {}
            try {
                vector.x = snapshot.x;
                vector.y = snapshot.y;
                vector.z = snapshot.z;
            } catch (_) {}
        };
        const capturePlayer = player => player ? {
            alive: player.alive,
            hp: player.hp,
            team: player.team,
            queuedForNextRound: player.queuedForNextRound,
            pendingTeam: player.pendingTeam,
            activateRound: player.activateRound,
            killcamLock: player.killcamLock,
            position: captureVector(player.position),
            velocity: captureVector(player.velocity),
            euler: captureVector(player.euler),
            groupPosition: captureVector(player.group?.position),
            groupVisible: player.group?.visible,
            armVisible: player.armGroup?.visible,
            handVisible: player.handMesh?.visible,
            gloveVisible: player.gloveMesh?.visible,
            knifeVisible: player.knifeGroup?.visible
        } : null;
        const restorePlayer = (player, snapshot) => {
            if (!player || !snapshot) return;
            try {
                if (typeof player.setTeam === 'function') player.setTeam(snapshot.team);
            } catch (_) {}
            try { player.team = snapshot.team; } catch (_) {}
            try {
                player.alive = snapshot.alive;
                player.hp = snapshot.hp;
                player.queuedForNextRound = snapshot.queuedForNextRound;
                player.pendingTeam = snapshot.pendingTeam;
                player.activateRound = snapshot.activateRound;
                player.killcamLock = snapshot.killcamLock;
            } catch (_) {}
            restoreVector(player.position, snapshot.position);
            restoreVector(player.velocity, snapshot.velocity);
            restoreVector(player.euler, snapshot.euler);
            restoreVector(player.group?.position, snapshot.groupPosition);
            try {
                if (player.group && snapshot.groupVisible !== undefined) {
                    player.group.visible = snapshot.groupVisible;
                }
                if (player.armGroup && snapshot.armVisible !== undefined) {
                    player.armGroup.visible = snapshot.armVisible;
                }
                if (player.handMesh && snapshot.handVisible !== undefined) {
                    player.handMesh.visible = snapshot.handVisible;
                }
                if (player.gloveMesh && snapshot.gloveVisible !== undefined) {
                    player.gloveMesh.visible = snapshot.gloveVisible;
                }
                if (player.knifeGroup && snapshot.knifeVisible !== undefined) {
                    player.knifeGroup.visible = snapshot.knifeVisible;
                }
            } catch (_) {}
        };
        const rollback = () => {
            for (let index = rollbacks.length - 1; index >= 0; index--) {
                try { rollbacks[index](); } catch (_) {}
            }
        };
        let playerBefore = null;
        let scoreBefore = null;
        let ballBefore = null;
        let overtimeBefore = null;
        let presentationBefore = null;
        let modeBefore = null;
        let mapBefore = null;
        let stateBefore;
        let revivedLocal = false;
        let updateHandVisibility = false;
        try {
            if (!this._validateHostMigrationCheckpointState(state)) return false;
            localPlayer = state.players?.find(player =>
                player.playerId === this.network?.playerId
                || (!player.playerId && player.peerId === this.network?.peer?.id)
            ) || null;
            remotePlayers = state.players?.filter(player => player !== localPlayer) || null;
            if (state.players && typeof this.applyLobbyState !== 'function') return false;
            if (state.mode && this.mode?.id !== state.mode && typeof this.selectMode !== 'function') return false;
            if (state.map && this.arena?.mapId !== state.map && typeof this.selectMap !== 'function') return false;
            if (score && state.maxRounds !== undefined && typeof score.setMaxRounds !== 'function') return false;
            if (score && state.timeLimit !== undefined && typeof score.setTimeLimit !== 'function') return false;
            if (typeof this._applyOvertimeSnapshot !== 'function'
                || typeof this._restoreHostMigrationState !== 'function') return false;
            if (state.ball && this.ball
                && (typeof this.ball.position?.set !== 'function'
                    || typeof this.ball.velocity?.set !== 'function')) return false;
            if (localPlayer?.alive === true && this.player?.alive === false
                && (typeof this.player.revive !== 'function'
                    || typeof this.player.respawn !== 'function')) return false;
            if (state.players && typeof this.snapshotState === 'function') {
                const previous = this.snapshotState();
                if (!previous || !Array.isArray(previous.players)) return false;
                previousPlayers = previous.players.map(player => ({ ...player }));
            }
            stateBefore = this.state;
            modeBefore = { ref: this.mode, id: this.mode?.id };
            mapBefore = { arena: this.arena, id: this.arena?.mapId };
            playerBefore = capturePlayer(this.player);
            scoreBefore = score ? {
                maxRounds: score.maxRounds,
                timeLimit: score.timeLimit,
                roundNum: score.roundNum,
                redScore: score.redScore,
                blueScore: score.blueScore,
                timeRemaining: score.timeRemaining
            } : null;
            overtimeBefore = {
                overtime: this._overtime,
                overtimeTimer: this._overtimeTimer,
                overtimeExtends: this._overtimeExtends,
                suddenDeathAnnounced: this._suddenDeathAnnounced
            };
            ballBefore = this.ball ? {
                position: captureVector(this.ball.position),
                velocity: captureVector(this.ball.velocity),
                meshPosition: captureVector(this.ball.mesh?.position),
                currentSpeed: this.ball.currentSpeed,
                active: this.ball.active,
                clientOnly: this.ball._clientOnly,
                target: this.ball.target,
                state: this.ball.state,
                meshVisible: this.ball.mesh?.visible,
                ballTarget: this._ballTarget,
                ballTargetTime: this._ballTargetTime
            } : null;
            presentationBefore = {
                predictedLocalDeath: this._predictedLocalDeath,
                spectateTarget: this._spectateTarget,
                killcamActive: this._killcamActive,
                killcamTimer: this._killcamTimer,
                killcamKillerPos: this._killcamKillerPos,
                killcamDeathPos: this._killcamDeathPos,
                killcamKillerName: this._killcamKillerName,
                uiSpectating: this.ui?.spectating
            };
        } catch (_) {
            return false;
        }

        try {
            if (state.players) {
                rollbacks.push(() => {
                    if (!previousPlayers) return;
                    const previousLocal = previousPlayers.find(player =>
                        player.playerId === this.network?.playerId
                        || (!player.playerId && player.peerId === this.network?.peer?.id)
                    );
                    const previousRemote = previousPlayers.filter(player => player !== previousLocal);
                    this.applyLobbyState(
                        { players: previousRemote },
                        { deferLocalPlayer: true }
                    );
                });
                this.applyLobbyState(
                    { players: remotePlayers },
                    { deferLocalPlayer: true }
                );
            }
            if (state.mode && this.mode?.id !== state.mode) {
                rollbacks.push(() => {
                    try {
                        if (modeBefore.id !== undefined) this.selectMode(modeBefore.id);
                    } catch (_) {}
                    if (this.mode?.id !== modeBefore.id) this.mode = modeBefore.ref;
                });
                if (this.selectMode(state.mode) === false) {
                    throw new Error('host checkpoint mode restore failed');
                }
            }
            if (state.map && this.arena?.mapId !== state.map) {
                rollbacks.push(() => {
                    try {
                        if (mapBefore.id !== undefined) this.selectMap(mapBefore.id);
                    } catch (_) {}
                    if (this.arena?.mapId !== mapBefore.id) {
                        if (mapBefore.arena) mapBefore.arena.mapId = mapBefore.id;
                        this.arena = mapBefore.arena;
                    }
                });
                if (this.selectMap(state.map) === false) {
                    throw new Error('host checkpoint map restore failed');
                }
            }
            if (score) {
                rollbacks.push(() => {
                    try {
                        if (typeof score.setMaxRounds === 'function') {
                            score.setMaxRounds(scoreBefore.maxRounds);
                        }
                    } catch (_) {}
                    try {
                        if (typeof score.setTimeLimit === 'function') {
                            score.setTimeLimit(scoreBefore.timeLimit);
                        }
                    } catch (_) {}
                    try {
                        score.maxRounds = scoreBefore.maxRounds;
                        score.timeLimit = scoreBefore.timeLimit;
                        score.roundNum = scoreBefore.roundNum;
                        score.redScore = scoreBefore.redScore;
                        score.blueScore = scoreBefore.blueScore;
                        score.timeRemaining = scoreBefore.timeRemaining;
                    } catch (_) {}
                });
                if (state.maxRounds !== undefined) score.setMaxRounds(state.maxRounds);
                if (state.timeLimit !== undefined) score.setTimeLimit(state.timeLimit);
                if (state.round !== undefined) score.roundNum = state.round;
                if (state.red !== undefined) score.redScore = state.red;
                if (state.blue !== undefined) score.blueScore = state.blue;
                if (state.time !== undefined) score.timeRemaining = state.time;
            }
            rollbacks.push(() => {
                this._overtime = overtimeBefore.overtime;
                this._overtimeTimer = overtimeBefore.overtimeTimer;
                this._overtimeExtends = overtimeBefore.overtimeExtends;
                this._suddenDeathAnnounced = overtimeBefore.suddenDeathAnnounced;
            });
            this._applyOvertimeSnapshot(state);
            if (state.ball && this.ball) {
                rollbacks.push(() => {
                    restoreVector(this.ball?.position, ballBefore.position);
                    restoreVector(this.ball?.velocity, ballBefore.velocity);
                    restoreVector(this.ball?.mesh?.position, ballBefore.meshPosition);
                    try {
                        this.ball.currentSpeed = ballBefore.currentSpeed;
                        this.ball.active = ballBefore.active;
                        this.ball._clientOnly = ballBefore.clientOnly;
                        this.ball.target = ballBefore.target;
                        this.ball.state = ballBefore.state;
                        if (this.ball.mesh && ballBefore.meshVisible !== undefined) {
                            this.ball.mesh.visible = ballBefore.meshVisible;
                        }
                        this._ballTarget = ballBefore.ballTarget;
                        this._ballTargetTime = ballBefore.ballTargetTime;
                    } catch (_) {}
                });
                const b = state.ball;
                this.ball.position.set(b.x, b.y, b.z);
                this.ball.velocity.set(b.vx, b.vy, b.vz);
                this.ball.mesh?.position.copy(this.ball.position);
                this.ball.currentSpeed = b.speed;
                this.ball.active = b.active;
            }
            if (this.ball) this.ball._clientOnly = !becomingHost;
            this._ballTarget = null;
            this._ballTargetTime = 0;
            if (localPlayer && this.player) {
                rollbacks.push(() => {
                    restorePlayer(this.player, playerBefore);
                    this._predictedLocalDeath = presentationBefore.predictedLocalDeath;
                    this._spectateTarget = presentationBefore.spectateTarget;
                    this._killcamActive = presentationBefore.killcamActive;
                    this._killcamTimer = presentationBefore.killcamTimer;
                    this._killcamKillerPos = presentationBefore.killcamKillerPos;
                    this._killcamDeathPos = presentationBefore.killcamDeathPos;
                    this._killcamKillerName = presentationBefore.killcamKillerName;
                    if (this.ui && presentationBefore.uiSpectating !== undefined) {
                        this.ui.spectating = presentationBefore.uiSpectating;
                    }
                });
                if (typeof this.player.setTeam === 'function') {
                    if (this.player.setTeam(localPlayer.team) === false) {
                        throw new Error('host checkpoint team restore failed');
                    }
                } else {
                    this.player.team = localPlayer.team;
                }
                this.player.queuedForNextRound = !!localPlayer.queuedForNextRound;
                this.player.pendingTeam = localPlayer.pendingTeam || null;
                this.player.activateRound = localPlayer.activateRound || null;
                if ([localPlayer.x, localPlayer.y, localPlayer.z].every(Number.isFinite)) {
                    if (typeof this.player.position?.set !== 'function') {
                        throw new Error('host checkpoint player position unavailable');
                    }
                    this.player.position.set(localPlayer.x, localPlayer.y, localPlayer.z);
                }
                if (this.player.queuedForNextRound) {
                    this.player.alive = false;
                    updateHandVisibility = true;
                } else if (localPlayer.alive === true && this.player.alive === false) {
                    if (!this._reconcileHostRevive(this.player, localPlayer.hp, true, true)) {
                        throw new Error('host checkpoint revive failed');
                    }
                    revivedLocal = true;
                    updateHandVisibility = true;
                } else {
                    // A roster row without `alive` says nothing: it must not raise the dead.
                    if (localPlayer.alive !== undefined) this.player.alive = localPlayer.alive !== false;
                    if (localPlayer.hp !== undefined) this.player.hp = localPlayer.hp;
                    if (localPlayer.alive === false) updateHandVisibility = true;
                }
            }
            rollbacks.push(() => { this.state = stateBefore; });
            if (!this._restoreHostMigrationState(state.state)) {
                throw new Error('host checkpoint state restore failed');
            }
        } catch (_) {
            rollback();
            return false;
        }

        if (revivedLocal) {
            this._predictedLocalDeath = false;
            this._spectateTarget = null;
            try { this._hideKillcam?.(); } catch (_) {}
            this._killcamActive = false;
            this._killcamTimer = null;
            this._killcamKillerPos = null;
            this._killcamDeathPos = null;
            this._killcamKillerName = '';
            this.player.killcamLock = false;
            if (this.ui) this.ui.spectating = false;
            try { this.ui?.setPlayerTarget?.(false); } catch (_) {}
            try {
                globalThis.document?.getElementById?.('spectator-info')?.classList.add('hidden');
            } catch (_) {}
        }
        if (updateHandVisibility) {
            try {
                if (!this.player.queuedForNextRound && this.player.alive !== false) this.player?.restoreHandVisibility?.();
                else this.player?.setHandTemporarilyVisible?.(false);
            } catch (_) {}
        }
        try { this.ui?.updateScores?.(score); } catch (_) {}
        // ponytail: best-effort mutator resync, outside the atomic rollback above —
        // a missed ball affix is cosmetic, never worth failing migration over (P2P_HOST_FIXES #3).
        try {
            if (state.ballAffix) {
                this.currentBallAffix = state.ballAffix;
                if (this.ball) this.ball.affix = this.currentBallAffix;
                this.ui?.updateBallAffix?.(this.currentBallAffix);
            }
        } catch (_) {}
        return true;
    }

    // This client was just elected host: turn the mirrored match into one that simulates.
    // connectedIds: the players whose transport is open here (everyone else is gone).
    takeOverHost(state, connectedIds) {
        const life = new Map((state?.vitals?.players || []).map(row => [row[0], row]));
        if (Number.isFinite(state?.vitals?.elapsed)) this._roundElapsed = state.vitals.elapsed;
        const applyLife = (entity, id) => {
            const row = life.get(id);
            if (!row) return;
            [, entity.hp, entity.maxHp, entity.shield] = row;
            if (!row[4]) {
                entity.alive = false;
                if (entity.group) entity.group.visible = false;
            }
        };
        applyLife(this.player, this.network.playerId);
        for (const [id, p] of [...this.remotePlayers]) {
            if (p.isBotEntity) {
                // Bots lived on the old host; ours were pictures of them.
                const stats = this.scoreboard.players.get(p.name);
                this.removeRemotePlayer(id);
                const name = this.addBot(p.team, { name: p.name });
                const bot = this.bots.at(-1);
                if (!name) continue;
                if (stats) this.scoreboard.players.set(name, stats);
                bot.position.copy(p.position);
                applyLife(bot, id);
            } else if (!connectedIds.has(id)) {
                this.removeRemotePlayer(id);
            } else {
                this._applyRemoteStats(p, true);
                applyLife(p, id);
            }
        }
        const targets = this.getAllTargets().filter(target => target.alive);
        if (!targets.includes(this.lastDeflector)) {
            this.lastDeflector = null;
            this.lastDeflectorTeam = null;
        }
        if (this.state === STATES.COUNTDOWN) {
            this.cancelPreGame();
            this._preGameActive = true;
            this.ui.showCountdown(3, () => {
                this._preGameActive = false;
                if (this.state === STATES.COUNTDOWN) this.startRound();
            });
        } else if (this.state === STATES.PLAYING) {
            if (!this.ball.active) this._respawnBall();
            else if (targets.length) {
                // This ball was only ever drawn here: serve it for its simulation state
                // (hit timer, bounce log), then put it back where it was flying.
                const { currentSpeed } = this.ball;
                const at = this.ball.position.clone();
                const velocity = this.ball.velocity.clone();
                this.ball.spawn();
                this.ball.position.copy(at);
                this.ball.mesh.position.copy(at);
                this.ball.velocity.copy(velocity);
                this.ball.currentSpeed = currentSpeed;
                this.affixes.currentBallAffix = AffixManager.BALL_AFFIXES
                    .find(affix => affix.id === this.currentBallAffix?.id) || null;
                this._applyBallAffix();
                // The checkpoint names a target, not the object: aim at the nearest body.
                this.ball.setTarget(targets.reduce((a, b) => (
                    at.distanceTo(a.getPosition()) <= at.distanceTo(b.getPosition()) ? a : b)));
                this.ball.state = 'homing';
            }
            // The leaver may have been the last one standing on their side.
            if (this._checkTeamElimination()) {
                this.setState(STATES.ROUND_END);
                this.roundRestartTimer = this.roundRestartDelay;
            }
        }
    }

    _validateHostMigrationCheckpointState(state) {
        if (!state || typeof state !== 'object' || Array.isArray(state)
            || !Object.values(STATES).includes(state.state)) return false;
        const bounded = (value, min, max, integer = false) =>
            Number.isFinite(value)
            && value >= min
            && value <= max
            && (!integer || Number.isSafeInteger(value));
        const safeText = (value, max) =>
            typeof value === 'string' && value.length > 0 && value.length <= max;
        const validCoordinate = value => bounded(value, -512, 512);

        if (state.players !== undefined) {
            if (!Array.isArray(state.players) || state.players.length > 64) return false;
            const identities = new Set();
            for (const player of state.players) {
                if (!player || typeof player !== 'object' || Array.isArray(player)
                    || !safeText(player.name, 32)
                    || !['red', 'blue'].includes(player.team)
                    || (player.alive !== undefined && typeof player.alive !== 'boolean')
                    || (player.hp !== undefined && !bounded(player.hp, 0, 10000))
                    || ['x', 'y', 'z'].some(key =>
                        player[key] !== undefined && !validCoordinate(player[key]))) return false;
                const identity = player.playerId || player.peerId
                    || (player.isBot === true ? `bot:${player.name}` : null);
                if (!safeText(identity, 128) || identities.has(identity)) return false;
                identities.add(identity);
            }
        }

        for (const [key, max] of [
            ['maxRounds', 1024],
            ['round', 1000000],
            ['red', 1000000],
            ['blue', 1000000]
        ]) {
            if (state[key] !== undefined && !bounded(state[key], 0, max, true)) return false;
        }
        for (const [key, max] of [['timeLimit', 86400], ['time', 86400]]) {
            if (state[key] !== undefined && !bounded(state[key], 0, max)) return false;
        }
        if (state.mode !== undefined && !safeText(state.mode, 64)) return false;
        if (state.map !== undefined && !safeText(state.map, 64)) return false;
        if (state.overtime !== undefined && typeof state.overtime !== 'boolean') return false;
        if (state.overtimeExtends !== undefined
            && !bounded(state.overtimeExtends, 0, 8, true)) return false;
        if (state.overtimeTimer !== undefined
            && !bounded(state.overtimeTimer, 0, 3600)) return false;
        if (state.suddenDeathAnnounced !== undefined
            && typeof state.suddenDeathAnnounced !== 'boolean') return false;

        if (state.ball !== undefined && state.ball !== null) {
            const ball = state.ball;
            if (!ball || typeof ball !== 'object' || Array.isArray(ball)
                || ![ball.x, ball.y, ball.z].every(validCoordinate)
                || ![ball.vx, ball.vy, ball.vz].every(value => bounded(value, -512, 512))
                || !bounded(ball.speed, 0, 512)
                || typeof ball.active !== 'boolean') return false;
        }
        return true;
    }

    _restoreHostMigrationState(state) {
        if (!Object.values(STATES).includes(state)) return false;
        try {
            this.state = state;
        } catch (_) {
            return false;
        }
        try { this.audio?.resetThreatAudio?.(); } catch (_) {}
        return true;
    }

    updateBallFromNetwork(data) {
        if (this.network?.isHost) return;
        // ponytail: stale ballState guard — ignore packets older than last seen
        // Our own deflect is being predicted: packets the host stamped before it could have
        // seen that attack describe the pre-deflect flight — applying them would rubber-band
        // the ball back. (Legacy/unstamped packets have no t and are never held back.)
        if (this._ballPredictGuardUntil && Number.isFinite(data.t)) {
            const stamp = this.network?.stampToHostTime?.(data.t);
            // (>1 s behind the guard means a new host timeline, not an in-flight packet)
            if (Number.isFinite(stamp) && stamp < this._ballPredictGuardUntil
                && this._ballPredictGuardUntil - stamp < 1000) return;
            this._ballPredictGuardUntil = 0;
        }
        if (data.seq !== undefined) {
            if (this._ballSeq !== undefined && !isNewerSequence(data.seq, this._ballSeq)) return;
            this._ballSeq = data.seq;
        }
        // ponytail: client only renders — host runs authoritative physics
        this.ball._clientOnly = true;
        const nowMs = performance.now();
        // Jitter-free base time: a packet that arrived late (vs. the mean host→client
        // transit) is valid that much earlier on our timeline, so prediction stays on the
        // true trajectory instead of lagging by the jitter.
        const baseTime = nowMs - (this.network?.noteBallTransit?.(data.t) || 0);
        const next = { x: data.x, y: data.y, z: data.z, vx: data.vx, vy: data.vy, vz: data.vz };
        const err = this._ballError ||= { x: 0, y: 0, z: 0 };
        const previous = this._ballTarget;
        if (previous && this._ballErrorBase === previous && this.ball.active && data.active && data.state !== 'idle') {
            // Keep the visible ball continuous: the correction becomes a decaying offset.
            const from = ballPredictAt(previous, this._ballTargetTime, nowMs, this._ballScratchA ||= { x: 0, y: 0, z: 0 });
            const to = ballPredictAt(next, baseTime, nowMs, this._ballScratchB ||= { x: 0, y: 0, z: 0 });
            err.x += from.x - to.x;
            err.y += from.y - to.y;
            err.z += from.z - to.z;
            if (Math.hypot(err.x, err.y, err.z) > BALL_SMOOTHING.snapDistance) err.x = err.y = err.z = 0;
        } else {
            err.x = err.y = err.z = 0;
        }
        this._ballTarget = next;
        this._ballErrorBase = next;
        this._ballTargetTime = baseTime;
        this._ballTargetActive = data.active;
        // ponytail: sync currentSpeed from host — prevents client scalar drift
        if (data.speed !== undefined) this.ball.currentSpeed = data.speed;
        // ponytail: client keeps ball active until host sends explicit respawn (state='idle' or new spawn).
        // This prevents "ball became inactive before client could deflect" race.
        if (data.active && data.state !== 'idle') {
            if (!this.ball.active) {
                this.ball.active = true;
                this.ball.mesh.visible = true;
            }
        } else if (data.state === 'idle') {
            this.ball.active = false;
            this.ball.mesh.visible = false;
        }
        if (Object.hasOwn(data, 'targetPlayerId')
            || Object.hasOwn(data, 'targetPeerId')
            || Object.hasOwn(data, 'targetName')) {
            const stableTarget = data.targetPlayerId || data.targetPeerId;
            let target = data.targetPlayerId === this.network?.playerId
                || data.targetPeerId === this.network?.peer?.id
                ? this.player
                : null;
            if (!target && data.targetPlayerId) target = this.remotePlayers.get(data.targetPlayerId) || null;
            if (!target && data.targetPeerId) {
                target = this.remotePlayers.get(data.targetPeerId)
                    || [...this.remotePlayers.values()].find(player => player.peerId === data.targetPeerId)
                    || null;
            }
            if (!target && !stableTarget) {
                target = data.targetName === this.playerName ? this.player : null;
                if (!target) target = this.bots.find(bot => bot.name === data.targetName) || null;
                if (!target) target = [...this.remotePlayers.values()].find(player => player.name === data.targetName) || null;
            }
            this.ball.setTarget(target);
        }
        this.ball.state = data.state || this.ball.state;
        // Sync ball affix from host (netV3 delta packets omit it: absence = unchanged)
        if (data.affixUnchanged === true) {
            // keep current affix
        } else if (data.affix && this.currentBallAffix?.id !== data.affix) {
            this.currentBallAffix = { id: data.affix, color: data.affixColor || 0x44ff88 };
            this.ball.affix = this.currentBallAffix;
            this.ui.updateBallAffix(this.currentBallAffix);
        } else if (!data.affix && this.currentBallAffix) {
            this.currentBallAffix = null;
            this.ball.affix = null;
            this.ui.updateBallAffix(null);
        }
    }

    // ponytail: client-side ball smoothing toward host snapshot.
    // Velocity-extrapolated so fast balls don't lag behind host.
    // Client ball = host snapshot predicted forward along its velocity (bounded) plus a
    // decaying correction offset. At constant velocity this has zero lag (the previous
    // exponential follow trailed a moving ball by speed/rate — ~0.8 m at base speed), and
    // a host correction is blended over ~50–80 ms instead of snapping.
    invokeBallSmoothing(dt) {
        if (this.network?.isHost || !this._ballTarget || !this._ballTargetTime || !this.ball.active) return;
        this.ball._prevPosition ??= this.ball.position.clone();
        this.ball._prevPosition.copy(this.ball.position);
        const base = this._ballTarget;
        const err = this._ballError ||= { x: 0, y: 0, z: 0 };
        if (this._ballErrorBase !== base) {
            // Base replaced outside updateBallFromNetwork (local deflect prediction,
            // late-join, migration restore): follow it exactly.
            err.x = err.y = err.z = 0;
            this._ballErrorBase = base;
        }
        const decay = ballErrorDecay(dt, Math.hypot(base.vx, base.vy, base.vz));
        err.x *= decay; err.y *= decay; err.z *= decay;
        const at = ballPredictAt(base, this._ballTargetTime, performance.now(), this._ballScratchA ||= { x: 0, y: 0, z: 0 });
        this.ball.position.set(at.x + err.x, at.y + err.y, at.z + err.z);
        this.ball.velocity.set(base.vx, base.vy, base.vz);
        // The prediction is already smooth: pin the visual to it so _clientVisualUpdate's
        // follow-lerp does not add a second, speed-proportional lag.
        this.ball._visualPosition?.copy(this.ball.position);
    }
    // Client: team score and every player's match numbers, as the host counted them.
    _applyHostScores(data = {}) {
        if (Number.isFinite(data.red)) this.scoreboard.redScore = data.red;
        if (Number.isFinite(data.blue)) this.scoreboard.blueScore = data.blue;
        if (!Array.isArray(data.players)) return;
        for (const row of data.players) {
            const mine = this.scoreboard.players.get(row?.name);
            if (!mine) continue;
            for (const key of ['score', 'deflections', 'hits', 'deaths', 'assists', 'damageDealt', 'damageTaken']) {
                if (Number.isFinite(row[key])) mine[key] = row[key];
            }
        }
    }
    updateScoresFromNetwork(data) {
        if (this.network && !this.network.isHost) {
            // Sent only while a round runs: one landing after roundEnd is older than it.
            if (this.state === STATES.ROUND_END && data.round <= this.scoreboard.roundNum) return;
            this._applyHostScores(data);
            this.scoreboard.timeRemaining = data.time;
            this.scoreboard.roundNum = data.round;
            if (data.hotPotato) this.applyHotPotatoState(data.hotPotato);
            // Kill feed sync
            if (data.killFeed) {
                this.killFeed = data.killFeed;
                this.ui.renderKillFeed?.(this.killFeed);
            }
        }
    }
    // Client tarafında roundEnd sadece UI/IPC amaçlı: round bitti mesajını göster ve round timer'i başlat.
    applyRoundEnd(data) {
        if (this.network?.isHost) return;
        this.ball.deactivate();
        this._applyHostScores(data);
        this.setState(STATES.ROUND_END);
        this.roundRestartTimer = this.roundRestartDelay;
        this.clearSplitBalls();
        this.chaosManager?.clear();
        if (data?.winner === 'red') this._showMatchMessage(t('match.redWinsRound'), 2000);
        else if (data?.winner === 'blue') this._showMatchMessage(t('match.blueWinsRound'), 2000);
        else if (data?.winner === 'ffa' && data.winnerName) this._showMatchMessage(t('match.playerWinsRound', { name: data.winnerName }), 2000);
        else if (data?.winner === 'draw') this._showMatchMessage(t('match.drawDoubleKo'), 2000);
    }
    startRoundFromNetwork(data = {}) {
        if (this.network?.isHost) return;
        const roundKey = typeof data.matchId === 'string' && Number.isSafeInteger(data.round)
            ? `${data.matchId}:${data.round}`
            : null;
        if (roundKey && this._lastNetworkRoundStartKey === roundKey) return;
        if (roundKey) this._lastNetworkRoundStartKey = roundKey;
        const wasQueued = !!this.player.queuedForNextRound || this._seatedByRoster === true;
        this._seatedByRoster = false;
        const teamBefore = this.player.team;
        if (Array.isArray(data.players)) this.applyLobbyState(data);
        const movedTeam = !wasQueued && !this.player.queuedForNextRound && this.player.team !== teamBefore;
        const own = data.players?.find(pl =>
            pl.playerId === this.network?.playerId
            || (!pl.playerId && pl.peerId === this.network?.peer?.id)
        );
        if (wasQueued && own && !own.queuedForNextRound) {
            this.player.pendingTeam = own.team;
            activateQueuedEntity(this.player);
            this.player.setTeam(own.team);
        }
        this.cancelPreGame();
        // startRound counts up by one; a scoreUpdate that overtook this packet already did.
        if (Number.isSafeInteger(data.round)) this.scoreboard.roundNum = data.round - 1;
        this.startRound({ fromNetwork: true });
        if (movedTeam && !this.localSpectator) {
            this.player.respawn();
            this._moveScoreboardEntry(this.playerName, this.player.team, { isYou: true });
            this.ui?.showMessage?.(t('toast.switchedTeam', { team: t(this.player.team === 'blue' ? 'hud.blueCaps' : 'hud.redCaps') }), 1600);
        }
        this.ui.showCountdownGo?.();
        if (data.ball && Number.isFinite(data.ball.x) && Number.isFinite(data.ball.y)
            && Number.isFinite(data.ball.z) && Number.isFinite(data.ball.vx)
            && Number.isFinite(data.ball.vy) && Number.isFinite(data.ball.vz)) {
            this.updateBallFromNetwork(data.ball);
        }
        this._applyOvertimeSnapshot(data);
        if (this._vitals) this.applyVitals({ ...this._vitals, seq: undefined });
        if (wasQueued && !this.player.queuedForNextRound) {
            this.onLateJoinActivated?.(this.player.team);
        }
    }

    // Client: host'tan remoteAttackAnim mesajı gelince, remote player'ın
    // saldırı animasyonunu göster (kol sallama, efekt).
    // Client: chaos state from host — sync tornadoes and gravity flip
    applyChaosState(data) {
        if (!data || this.network?.isHost) return;
        if (!this.chaosManager) return;
        // ponytail: clear existing tornadoes and rebuild from snapshot
        for (const t of this.chaosManager.tornadoes) {
            this.arena.remove(t.mesh);
            t.mesh.geometry.dispose();
            t.mesh.material.dispose();
        }
        this.chaosManager.tornadoes = [];
        this.chaosManager.gravityFlipped = !!data.gravityFlipped;
        if (data.tornadoes) {
            for (const td of data.tornadoes) {
                const geo = new THREE.ConeGeometry(td.radius * 0.3, 8, 12, 1, true);
                const mat = new THREE.MeshBasicMaterial({ color: 0x88aaff, transparent: true, opacity: 0.3, side: THREE.DoubleSide });
                const mesh = new THREE.Mesh(geo, mat);
                mesh.position.set(td.x, 4, td.z);
                this.arena.add(mesh);
                this.chaosManager.tornadoes.push({
                    mesh, x: td.x, z: td.z,
                    radius: td.radius, strength: td.strength,
                    life: td.life, age: td.age || 0, rotation: td.rotation || 0
                });
            }
        }
        // apply gravity flip ball/player effect
        if (data.gravityFlipped !== undefined && this.chaosManager.flipGravity) {
            this.chaosManager.flipGravity(data.gravityFlipped, this);
        }
    }

    // Client: host'tan gelen bot pozisyon verilerini bot dummy'lerine uygula.
    applyBotSync(data) {
        if (!data?.bots || this.network?.isHost) return;
        for (const bd of data.bots) {
            const peerId = `bot:${bd.name}`;
            let p = this.remotePlayers.get(peerId);
            if (!p) {
                p = this._createRemotePlayer(peerId, bd.name, bd.team);
                p.isBotEntity = true;
                this.remotePlayers.set(peerId, p);
            }
            const arrival = this.network?.hostNow?.() ?? performance.now();
            const stamp = this.network?.stampToHostTime?.(data.t, arrival);
            this._pushPosBuffer(p, bd.x, bd.y, bd.z, Number.isFinite(stamp) ? stamp : arrival,
                0, 0, 0, Number.isFinite(bd.ry) ? bd.ry : 0, false, arrival);
            p.team = bd.team || p.team;
            p.alive = bd.alive !== false;
            p.group.visible = p.alive || p._koActive === true;
            p.hp = bd.hp ?? p.hp;
            const previousIntent = p._defenseIntent;
            p._defenseIntent = typeof bd.intent === 'string' ? bd.intent : 'none';
            p._defenseStrafe = Number.isFinite(bd.strafe) ? Math.max(-1, Math.min(1, bd.strafe)) : 0;
            if (p._defenseIntent === 'deflect' && previousIntent !== 'deflect') {
                p._botSyncTelegraphed = true;
                p.animator?.play('deflect');
            }
            const attacking = bd.attacking === true;
            if (attacking && !p._botSyncAttacking && !p._botSyncTelegraphed) {
                p.attackTimer = 0.3;
                p.animator?.play('deflect');
            }
            p._botSyncAttacking = attacking;
            p.attacking = attacking;
            if (!attacking && p._defenseIntent !== 'deflect') p._botSyncTelegraphed = false;
            if (bd.charId && bd.charId !== p.charId) {
                p.charId = bd.charId;
                p.rig?.setCharacter(bd.charId);
            }
        }
    }

    handleRemoteAttackAnim(data) {
        if (!data || this.network?.isHost) return;
        const playerId = data.playerId || data.peerId;
        const isLocal = data.playerId ? data.playerId === this.network?.playerId : data.peerId === this.network?.peer?.id;
        // The local client already predicted this deflect. Its authoritative ballState
        // reconciles the ball; replaying the animation packet would re-arm gameplay input.
        if (isLocal) return;
        const p = this.remotePlayers.get(playerId);
        if (!p) return;
        p.attacking = true;
        p.attackType = data.action === 'stab' ? 'stab' : 'slash';
        p.attackTimer = p.attackType === 'stab' ? 0.42 : 0.34;
        p.animator?.play('deflect');
        if (data.ax !== undefined) p.aimDir.set(data.ax, data.ay, data.az).normalize();
        // Track deflector so hit detection candidates work on client
        this.lastDeflector = p;
        this.lastDeflectorTeam = p.team;
        this.rallyCount = Math.max(this.rallyCount, data.rally ?? this.rallyCount);
        this._applyRallyHeat();
        this.audio?.playSfx?.('tf2_hit', 0.15);
        if (data.shot && this.audio?.playDeflect) {
            if (this.ball?.position) this.audio.playDeflect(data.shot, this.ball.position);
            else this.audio.playDeflect(data.shot);
        }
        // Trail burst on deflect — client-side visual: dump extra trail dots for smooth comet
        if (this.ball?.active && !this.network?.isHost) {
            for (let i = 0; i < 8; i++) {
                setTimeout(() => this.ball?.addTrailDot?.(), i * 20);
            }
        }
        if (data.perfect && this.juice) {
            const hitPos = data.pos ? new THREE.Vector3(data.pos.x, data.pos.y, data.pos.z) : p.getPosition();
            this.juice.sparks(hitPos, 0xffbb00, 16);
            this.juice.shockwave(hitPos, 0xffbb00);
            this.juice.burst(hitPos, 0xffcc33, 14, 9); // Altın radyal parçacık patlaması (uzak oyuncu, perfect)
            this.audio?.playSfx?.('tf2_crit', 0.55);
            this.juice.shake(0.2);
        } else if (data.pos && this.juice?.sparks) {
            const hitPos = new THREE.Vector3(data.pos.x, data.pos.y, data.pos.z);
            this.juice.sparks(hitPos, 0x88ddff, 4);
            this.juice.burst?.(hitPos, 0x88ddff, 5, 6); // Küçük radyal patlama (uzak oyuncu, normal deflect)
        }
        setTimeout(() => { if (p) p.attacking = false; }, 300);
    }

    // Client: host'tan gelen skill efektini oynat (ses + mesaj + görsel).
handleSkillEffect(data = {}) {
    if (this._skillsDisabled) return false;
        if (!data || this.network?.isHost) return;
        if (data.skill === 'soldier_rocket' && data.pos) {
            const aim = new THREE.Vector3(data.pos.ax, data.pos.ay, data.pos.az);
            if (aim.lengthSq() > 0.5) {
                const owner = this.remotePlayers.get(data.playerId) || { team: 'red' };
                this._fireRocket(owner, new THREE.Vector3(data.pos.x, data.pos.y, data.pos.z), aim, true);
            }
            return;
        }
        if (data.skill === 'soldier_rocket_explode' && data.pos) {
            const origin = new THREE.Vector3(data.pos.x, data.pos.y, data.pos.z);
            let index = -1;
            let distance = Infinity;
            this.rockets.forEach((rocket, candidate) => {
                const d = rocket.position.distanceToSquared(origin);
                if (rocket.visualOnly && d < distance) {
                    distance = d;
                    index = candidate;
                }
            });
            if (index >= 0) {
                const [rocket] = this.rockets.splice(index, 1);
                rocket.position.copy(origin);
                this._explodeRocket(rocket);
            } else {
                this.juice?.burst?.(origin, 0xff8a35, 30, 18);
                this.juice?.shockwave?.(origin, 0xffaa44);
                this.audio?.playSfx?.('tf2_explosion', 0.55);
            }
            return;
        }
        const skill = SKILLS[data.skill];
        const name = skill ? skill.name.toUpperCase() : (data.skill || 'SKILL');
        this.ui?.showMessage?.(`${name}!`, 800);
        this.audio?.playSfx?.('tf2_medic', 0.35);
        if (data.pos && this.juice?.sparks) {
            this.juice.sparks(new THREE.Vector3(data.pos.x, data.pos.y, data.pos.z), 0x88ddff, 10);
        }
        // ponytail: black hole visual handled by blackHoleSpawn broadcast, not here
    }

    // Host: announcement'ı hem local oynat hem tüm client'lara yayınla.
    // first blood, KO, combo, round/team win gibi juicy mesajlar herkeste çalsın.
    // G7: opts.localSfx === false → the caller already played its own sting locally;
    // the packet (same fields) still carries sfx so each client plays it once.
    announce(text, sfx, sfxVol = 0.4, duration = 1500, opts = {}) {
        this._showMatchMessage(text, duration);
        if (sfx && this.audio && opts?.localSfx !== false) this._playAnnounceSfx(sfx, sfxVol);
        if (this.network?.isHost) {
            // seq lets clients drop a re-delivered packet without also dropping a
            // distinct announcement that happens to share its text (two DOUBLE KILLs).
            this._announceSeq = (this._announceSeq || 0) + 1;
            this.network.broadcast({ type: 'announce', text, sfx, sfxVol, duration, seq: this._announceSeq });
        }
    }

    // Client: host'tan gelen announcement'ı oynat.
    applyAnnounce(data = {}) {
        if (!data || this.network?.isHost) return;
        this._showMatchMessage(data.text, data.duration || 1500);
        if (!data.sfx || !this.audio) return;
        // A re-delivered packet must not stack the same sting twice. Hosts number
        // announcements (seq); only an older host without seq falls back to the
        // 400 ms same-content window.
        const now = performance.now();
        if (Number.isInteger(data.seq)) {
            if (data.seq === this._lastAnnounceSeq) return;
            this._lastAnnounceSeq = data.seq;
        } else {
            const key = `${data.text}\u0000${data.sfx}`;
            if (this._lastAnnounceSfx?.key === key && now - this._lastAnnounceSfx.at < 400) return;
            this._lastAnnounceSfx = { key, at: now };
        }
        this._playAnnounceSfx(data.sfx, data.sfxVol || 0.4);
    }

    _playAnnounceSfx(sfx, vol) {
        if (typeof this.audio.playAnnouncement === 'function') this.audio.playAnnouncement(sfx, vol);
        else this.audio.playSfx?.(sfx, vol);
    }

    // --- P2P SYNC HANDLERS ---

applyMapChange(data) {
    if (!data?.mapId || this.network?.isHost) return;
    const mapId = this._rallyDuel ? normalizeRallyDuelMap(data.mapId) : data.mapId;
    if (this.arena.mapId === mapId) return;
    this.arena.rebuild(mapId);
    this.ui.showMessage?.(t('match.arena', { name: this.arena.config?.name || mapId }), 1400);
        // Oyuncuları yeni haritada spawn et
        this.player.respawn();
        this.bots.forEach(b => b.respawn());
    this.remotePlayers.forEach(p => {
            if (p.position && !p.isBotEntity) {
                p.position.copy(this.arena.getPlayerSpawn(p.team));
                p.group.position.copy(p.position).add(new THREE.Vector3(0, -1.2, 0));
        }
    });
    this.onMapChange?.(mapId);
}

    applyModeChange(data) {
        if (!data?.modeId || this.network?.isHost) return;
        this.selectMode(data.modeId);
    }

applyPowerUpState(data) {
    if (this._powerUpsDisabled) return false;
        if (!data?.powerUps || this.network?.isHost) return;
        // ponytail: keep existing meshes/timers when powerups are unchanged (avoid 2Hz churn).
        // Key by position so we don't recreate geometry every sync.
        const incoming = new Set(data.powerUps.map(pu => `${pu.type}:${pu.x.toFixed(1)}:${pu.z.toFixed(1)}`));
        // Remove powerups no longer present
        for (const pu of this.powerUps) {
            const key = `${pu.type.id}:${pu.pos.x.toFixed(1)}:${pu.pos.z.toFixed(1)}`;
            if (!incoming.has(key)) {
                this.renderer.scene.remove(pu.mesh);
                pu.mesh.geometry?.dispose();
                pu.mesh.material?.dispose();
            }
        }
        this.powerUps = this.powerUps.filter(pu => {
            const key = `${pu.type.id}:${pu.pos.x.toFixed(1)}:${pu.pos.z.toFixed(1)}`;
            return incoming.has(key);
        });
        // Add new powerups (preserve existing timers)
        for (const pu of data.powerUps) {
            const key = `${pu.type}:${pu.x.toFixed(1)}:${pu.z.toFixed(1)}`;
            if (this.powerUps.some(existing => `${existing.type.id}:${existing.pos.x.toFixed(1)}:${existing.pos.z.toFixed(1)}` === key)) continue;
            const type = POWERUP_TYPES.find(t => t.id === pu.type) || POWERUP_TYPES[0];
            const geo = new THREE.OctahedronGeometry(0.5);
            const mat = new THREE.MeshBasicMaterial({ color: type.color, transparent: true, opacity: 0.8 });
            const mesh = new THREE.Mesh(geo, mat);
            mesh.position.set(pu.x, 1.5, pu.z);
            const ring = new THREE.Mesh(
                new THREE.TorusGeometry(0.72, 0.045, 6, 18),
                new THREE.MeshBasicMaterial({ color: type.color, transparent: true, opacity: 0.72 })
            );
            ring.rotation.x = Math.PI / 2;
            ring.position.y = -1.25;
            mesh.add(ring);
            this.renderer.scene.add(mesh);
            this.powerUps.push({ mesh, type, pos: new THREE.Vector3(pu.x, 1.5, pu.z), timer: POWERUP_LIFETIME });
        }
    }

    applyCelebrationStart(data) {
        if (!data || this.network?.isHost) return;
        this._notifyGameplayEnded();
        // Client celebration state'ine gir — winner/loser UI'ı göster
        this.setState(STATES.CELEBRATION);
        this._celebrationTimer = Number.isFinite(data.duration) && data.duration > 0
            ? data.duration
            : CELEBRATION_DURATION_SECONDS;
        this._winningTeam = data.winner || null;
        this._won = this._winningTeam !== null && this.player.team === this._winningTeam;
        this.ball.deactivate();
        this.player._celebNoAttack = (this.player.team !== this._winningTeam);
        this.player.respawn();
        this.ui.setPlayerTarget(false);
        this.bots.forEach(bot => bot.setTargetOutline(false));
        this.remotePlayers.forEach(p => p.setTargetOutline?.(false));
        this._celebWeapon = 'rocket';
        this._prevHandVisible = this.player.armGroup?.visible ?? false;
        this.player.setHandTemporarilyVisible?.(this._won);
        if (this._won) {
            this._setCelebrationGloveColor(0xff8800);
            this._buildCelebWeapons();
            this._showCelebWeapon('rocket');
        } else {
            const wh = document.getElementById('celeb-weapon-hud');
            if (wh) {
                wh.classList.add('hidden');
                wh.style.display = 'none';
            }
        }
        if (this._won) {
            this.audio?.playSfx?.('tf2_victory', 0.55);
        } else {
            this.audio?.playSfx?.('tf2_you_failed', 0.5);
        }
        // ponytail: show winner banner at top during celebration
        this._showCelebrationBanner(data.winner);
        // FFA celebrationStart never carries a draw signal (this._winningTeam
        // is always null in FFA broadcasts, see endGame()) — mirrors the same
        // ambiguity _showCelebrationBanner already has for FFA above.
        this._maybeSpawnCelebrationTrophy(this._ffa ? true : this._winningTeam !== null);
    }

    _showCelebrationBanner(winner) {
        const banner = document.getElementById('celebration-banner');
        if (!banner) return;
        const teamEl = document.getElementById('cb-team');
        const subEl = document.getElementById('cb-sub');
        const cls = winner === 'red' ? 'cb-red' : winner === 'blue' ? 'cb-blue' : 'cb-draw';
        if (teamEl) {
            teamEl.textContent = t(winner ? (this._won ? 'pg.victory' : 'pg.defeat') : 'match.draw');
            teamEl.className = 'cb-team ' + cls;
        }
        if (subEl) subEl.textContent = '';
        banner.classList.remove('hidden');
    }

    _hideCelebrationBanner() {
        document.getElementById('celebration-banner')?.classList.add('hidden');
    }

    // MIMO V4 Pass: window.arenaDecor?.trophy is a shared template (see
    // js/arena-decor.js preloadTrophyTemplate) — every consumer MUST clone it
    // before adding to the scene. Object3D#clone() deep-clones the transform
    // hierarchy only; the clone's geometry/material stay shared references
    // with the template, so per-frame animation only ever touches the
    // clone's own position/rotation, and teardown only ever removes it from
    // the scene (see trophyTeardownPlan() in arena-decor.js — we never clone
    // materials here, so nothing is disposed).
    _maybeSpawnCelebrationTrophy(hasWinner) {
        const template = window.arenaDecor?.trophy;
        const teamSpawn = (!this._ffa && this._winningTeam) ? this.arena.getPlayerSpawn(this._winningTeam) : null;
        const spot = shouldSpawnMatchTrophy({ isMatchEnd: true, hasWinner, hasTemplate: !!template })
            ? resolveTrophySpot({ ffa: this._ffa, teamSpawn })
            : null;
        this._teardownCelebrationTrophy(); // idempotent guard against a stale instance
        if (!template || !spot) return;
        const clone = template.clone();
        clone.position.set(spot.x, spot.y, spot.z);
        this.renderer.scene.add(clone);
        this._trophyClone = clone;
        this._trophyBaseY = spot.y;
        this._trophyElapsed = 0;
    }

    // Short rise + continuous slow spin. Called every celebration frame from
    // the CELEBRATION branch of update(dt) with that branch's own raw dt —
    // no separate RAF, no per-frame allocation.
    _updateCelebrationTrophy(dt) {
        const clone = this._trophyClone;
        if (!clone) return;
        this._trophyElapsed += dt;
        const riseDuration = 1.2;
        const t = Math.min(this._trophyElapsed / riseDuration, 1);
        const eased = 1 - (1 - t) * (1 - t) * (1 - t); // ease-out cubic
        clone.position.y = this._trophyBaseY - 0.6 * (1 - eased);
        clone.rotation.y += dt * 0.5;
    }

    // G9: everyone wanders freely once grounded, but a bot caught elevated
    // (mid mount hop / standing on a piece / already walking off) rides the
    // real parkour dismount walk (js/bot.js _beginDismount/_applyScriptedWalk)
    // and falls under gravity BOT_FALL_GRAVITY instead of snapping straight to
    // y = 0 — this used to force `bot.position.y = 0` every frame regardless
    // of parkour state, teleporting a bot on a ledge to the floor the instant
    // celebration started. _pkMode: 0 none, 1 mid-hop arc, 2 on a piece, 3
    // walking off (see js/bot.js PK_*).
    _updateCelebrationBots(dt) {
        this.bots.forEach(bot => {
            if (!bot.alive) return;
            const previousX = bot.position.x;
            const previousZ = bot.position.z;
            const pkMode = bot._pkMode || 0;
            if (pkMode !== 0) {
                if (pkMode === 1) {
                    bot._stepMountArc(dt); // let the scripted hop land it on the piece
                } else {
                    // Lateral: the real walk-off target/motion (cosmetic — a
                    // believable "hops down" cue), started once and then
                    // walked to completion.
                    if (pkMode === 2) bot._beginDismount();
                    bot._applyScriptedWalk(dt, bot.moveSpeed, previousX, previousZ);
                    // Vertical: one unbroken fall under gravity BOT_FALL_GRAVITY
                    // straight to the floor, the instant the reason for being up
                    // is gone. Live play instead lands on whatever lower piece is
                    // directly underneath and resets fall speed there
                    // (_resolveBotHeight/_parkourSupportAt), which is correct for
                    // gameplay but can't clear a 2-piece stack (a ledge sits
                    // right over its step) inside this method's 0.6 s / sub-frame
                    // drop budget — an 8 s cosmetic celebration doesn't need that
                    // per-platform fidelity, just to be off the piece and moving.
                    if (bot.position.y > 0) {
                        bot._fallVy = (bot._fallVy || 0) + BOT_FALL_GRAVITY * dt;
                        bot.position.y = Math.max(0, bot.position.y + bot._fallVy * dt);
                    }
                    if (bot.position.y <= 0) {
                        bot.position.y = 0;
                        bot._fallVy = 0;
                        bot._pkMode = 0;
                        bot._pkPiece = null;
                    }
                }
                bot.group.position.copy(bot.position);
                if (bot.attackTimer > 0) {
                    bot.attackTimer -= dt;
                    if (bot.attackTimer <= 0) bot.attacking = false;
                }
                return; // rejoins the ground wander below once _pkMode is back to 0
            }
            // Periodic random wander target so bots visibly move
            if (!bot._celebTarget || bot.position.distanceTo(bot._celebTarget) < 2) {
                const b = this.arena.bounds;
                bot._celebTarget = new THREE.Vector3(
                    b.minX + 2 + Math.random() * (b.maxX - b.minX - 4),
                    0,
                    b.minZ + 2 + Math.random() * (b.maxZ - b.minZ - 4)
                );
            }
            const dir = new THREE.Vector3().subVectors(bot._celebTarget, bot.position).normalize();
            bot.position.add(dir.multiplyScalar(bot.moveSpeed * 0.6 * dt));
            bot.position.y = 0;
            // Turn to face movement direction
            if (dir.lengthSq() > 0.01) {
                bot.group.rotation.y = Math.atan2(dir.x, dir.z);
            }
            bot.group.position.copy(bot.position);
            // Attack cooldown
            if (bot.attackTimer > 0) {
                bot.attackTimer -= dt;
                if (bot.attackTimer <= 0) bot.attacking = false;
            }
            // Winners damage nearby enemies
            if (bot.team === this._winningTeam) {
                const targets = this.bots.filter(b => b.alive && b.team !== bot.team);
                for (const t of targets) {
                    if (bot.position.distanceTo(t.getPosition()) < 2.5) {
                        t.takeDamage?.(6);
                        t.alive = false;
                        t.group.visible = false;
                        this.spawnDeathExplosion(t.getPosition(), t.team);
                    }
                }
            }
        });
    }

    _teardownCelebrationTrophy() {
        const clone = this._trophyClone;
        if (!clone) return;
        const plan = trophyTeardownPlan({ materialCloned: false });
        if (plan.removeFromScene) clone.parent?.remove(clone);
        // geometry/material are shared with window.arenaDecor.trophy — never
        // disposed here (plan.disposeGeometry/disposeMaterial are both false
        // since we never clone the material).
        this._trophyClone = null;
        this._trophyElapsed = 0;
    }

    applyGameOver(data) {
        if (!data || this.network?.isHost) return;
        this.setState(STATES.GAME_OVER);
        this.player.unlock();
        this.player._celebNoAttack = false;
        this._hideCelebrationBanner();
        this._teardownCelebrationTrophy();
        const weaponHud = document.getElementById('celeb-weapon-hud');
        if (weaponHud) {
            weaponHud.classList.add('hidden');
            weaponHud.style.display = 'none';
        }
        this.player.setHandTemporarilyVisible?.(this._prevHandVisible);
        if (this.player.handMesh) this.player.handMesh.visible = true;
        if (this.player.gloveMesh) this.player.gloveMesh.visible = true;
        if (this.player.knifeGroup) this.player.knifeGroup.visible = true;
        if (this._celebWpnMeshes && this.player.camera) {
            Object.values(this._celebWpnMeshes).forEach(mesh => {
                mesh.traverse(child => {
                    child.geometry?.dispose?.();
                    if (Array.isArray(child.material)) child.material.forEach(material => material.dispose?.());
                    else child.material?.dispose?.();
                });
                this.player.camera.remove(mesh);
            });
        }
        this._celebWpnMeshes = {};
        // XP / reward screen — host'tan gelen verilerle
        const winner = data.winner || (data.redScore > data.blueScore ? 'RED' : data.blueScore > data.redScore ? 'BLUE' : 'DRAW');
        const winnerText = this._winnerText(winner, data.redScore, data.blueScore);
        // Already opened over the lap (skipCelebration 'peek'): keep that report.
        if (!this._postGameOpenedEarly) {
            const completion = this.onMatchComplete?.() || null;
            this.ui.showPostGame?.(this._won, 0, 1, data.kills || 0, data.rally || 0, this.audio, {
                winnerText,
                playerStats: data.playerStats || [],
                rewardsPending: true,
                matchId: this.matchId,
                prevAccount: completion?.prevAccount || null,
                personal: completion?.personal || null
            });
        }
        this.onGameOverState?.();
    }

    setBotDifficulty(d) { this.botDifficulty = d; }

    // --- Sprite helpers for remote players ---
    // İsim etiketi: canvas üzerinde yazı + yarı saydam arka plan.
    _makeNameLabelTexture(name, colorHex) {
        const c = document.createElement('canvas');
        c.width = 256; c.height = 64;
        const ctx = c.getContext('2d');
        ctx.clearRect(0, 0, 256, 64);
        // Pill background
        const hex = '#' + colorHex.toString(16).padStart(6, '0');
        ctx.fillStyle = 'rgba(0,0,0,0.55)';
        this._roundRect(ctx, 8, 12, 240, 40, 20);
        ctx.fill();
        ctx.strokeStyle = hex;
        ctx.lineWidth = 2;
        this._roundRect(ctx, 8, 12, 240, 40, 20);
        ctx.stroke();
        // Name text
        ctx.fillStyle = '#ffffff';
        ctx.font = '600 22px Outfit, Arial';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const display = (name || 'Player').slice(0, 18);
        ctx.fillText(display, 128, 33);
        const tex = new THREE.CanvasTexture(c);
        tex.needsUpdate = true;
        return tex;
    }

    _roundRect(ctx, x, y, w, h, r) {
        ctx.beginPath();
        ctx.moveTo(x + r, y);
        ctx.arcTo(x + w, y, x + w, y + h, r);
        ctx.arcTo(x + w, y + h, x, y + h, r);
        ctx.arcTo(x, y + h, x, y, r);
        ctx.arcTo(x, y, x + w, y, r);
        ctx.closePath();
    }

    // Local cached avatar — client'ın kendi store'undaki custom avatar.
    // Remote name ile aynı olanı eşler (oyuncuların kendi seçtikleri avatar).
    _makeAvatarSprite(name, team, avatarDataUrl) {
        const cacheKey = `mpAvatar:${name}`;
        const cached = this._avatarCache?.get(cacheKey);
        if (cached) return cached;
        // Only use the provided avatarDataUrl from network. No local fallback.
        let tex;
        const dataUrl = avatarDataUrl;
        if (dataUrl) {
            const c = document.createElement('canvas');
            c.width = 64; c.height = 64;
            const ctx = c.getContext('2d');
            const img = new Image();
            img.onload = () => { ctx.drawImage(img, 0, 0, 64, 64); tex.needsUpdate = true; };
            img.src = dataUrl;
            tex = new THREE.CanvasTexture(c);
            try { ctx.drawImage(img, 0, 0, 64, 64); } catch (e) {}
        } else {
            // Fallback — emoji avatar yerine baş harf sprite
            const cb = document.createElement('canvas');
            cb.width = 64; cb.height = 64;
            const ctx = cb.getContext('2d');
            const grd = ctx.createRadialGradient(32, 32, 4, 32, 32, 30);
            grd.addColorStop(0, team === 'red' ? '#ff99aa' : '#99ccff');
            grd.addColorStop(1, 'rgba(0,0,0,0)');
            ctx.fillStyle = grd;
            ctx.fillRect(0, 0, 64, 64);
            ctx.lineWidth = 2;
            ctx.strokeStyle = team === 'red' ? '#ee5555' : '#5577dd';
            ctx.beginPath();
            ctx.arc(32, 32, 24, 0, Math.PI * 2);
            ctx.stroke();
            ctx.fillStyle = '#fff';
            ctx.font = '700 28px Outfit';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText((name || '?').charAt(0).toUpperCase(), 32, 34);
            tex = new THREE.CanvasTexture(cb);
        }
        tex.needsUpdate = true;
        const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: true });
        const sprite = new THREE.Sprite(mat);
        sprite.position.y = 3.1;
        sprite.scale.set(0.9, 0.9, 1);
        if (!this._avatarCache) this._avatarCache = new Map();
        this._avatarCache.set(cacheKey, sprite);
        return sprite;
    }

    _makeEmojiAvatar(name, team) {
        const c = document.createElement('canvas');
        c.width = 64; c.height = 64;
        const ctx = c.getContext('2d');
        // background halo — takım rengi
        const grd = ctx.createRadialGradient(32, 32, 4, 32, 32, 30);
        grd.addColorStop(0, team === 'red' ? '#ff99aa' : '#99ccff');
        grd.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = grd;
        ctx.fillRect(0, 0, 64, 64);
        // Ring
        ctx.lineWidth = 2;
        ctx.strokeStyle = team === 'red' ? '#ee5555' : '#5577dd';
        ctx.beginPath();
        ctx.arc(32, 32, 24, 0, Math.PI * 2);
        ctx.stroke();
        // Initial of name
        ctx.fillStyle = '#fff';
        ctx.font = '700 28px Outfit';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText((name || '?').charAt(0).toUpperCase(), 32, 34);
        return c;
    }
}

// Crops the face region out of an uploaded Minecraft-style skin so the rig's
// head texture shows just the face, not the whole skin sheet.
function _avatarFace(img) {
    const size = img.naturalWidth >= 64 ? 8 : img.naturalWidth;
    const canvas = document.createElement('canvas');
    canvas.width = size; canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (img.naturalWidth >= 64) ctx.drawImage(img, 8, 8, 8, 8, 0, 0, size, size);
    else ctx.drawImage(img, 0, 0, size, size);
    return canvas;
}

// Avatar pixel color extraction — reads skin data and averages per-part regions
// (body/arms/legs), then hands the hex colors to rig.setPartColors(). Regions with
// no visible (alpha>128) pixels fall back to fallbackColor (the player's team color).
function _applyAvatarColors(img, p, fallbackColor) {
    if (!p.rig) return;
    const size = img.naturalWidth >= 64 ? 64 : 16;
    const canvas = document.createElement('canvas');
    canvas.width = size; canvas.height = size;
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(img, 0, 0, size, size);
    const pixels = ctx.getImageData(0, 0, size, size).data;
    const avgHex = (x0, y0, w, h) => {
        let r = 0, g = 0, b = 0, n = 0;
        for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) {
            const i = (y * size + x) * 4;
            if (pixels[i + 3] > 128) { r += pixels[i]; g += pixels[i + 1]; b += pixels[i + 2]; n++; }
        }
        return n > 0 ? ((Math.round(r / n) << 16) | (Math.round(g / n) << 8) | Math.round(b / n)) : null;
    };
    const colors = size === 64 ? {
        body: avgHex(20, 20, 8, 12) ?? fallbackColor,
        arms: avgHex(44, 20, 4, 12) ?? fallbackColor,
        legs: avgHex(4, 20, 8, 12) ?? fallbackColor
    } : {
        body: avgHex(0, 4, 16, 4) ?? fallbackColor,
        arms: avgHex(0, 8, 16, 4) ?? fallbackColor,
        legs: avgHex(0, 12, 16, 4) ?? fallbackColor
    };
    p.rig.setPartColors(colors);
}
