// perf-governor.js — adaptive quality for phones (and slow desktops).
//
// FrameGovernor watches the real frame interval (rolling p90 over ~1 s windows)
// and walks a ladder of cheaper render settings when frames drop, then probes
// back up once things have been smooth for a while. Pure logic, no THREE/DOM:
// js/main.js feeds it frame times, js/renderer.js#setAdaptiveLevel applies a level.
//
// Hysteresis: dropping needs 2 bad windows in a row, rising needs `upgradeAfterMs`
// of clean windows, and a rise that is followed by a drop soon after doubles the
// wait before the next attempt at that level (so it never ping-pongs).

// Each step keeps every cheaper step below it. Order = least visible loss first.
export const ADAPTIVE_LEVELS = Object.freeze([
    Object.freeze({ scale: 1, shadowEvery: 1, bloom: true, shadows: true }),
    Object.freeze({ scale: 0.85, shadowEvery: 1, bloom: true, shadows: true }),
    Object.freeze({ scale: 0.85, shadowEvery: 2, bloom: true, shadows: true }),
    Object.freeze({ scale: 0.75, shadowEvery: 2, bloom: false, shadows: true }),
    Object.freeze({ scale: 0.7, shadowEvery: 2, bloom: false, shadows: false }),
    Object.freeze({ scale: 0.6, shadowEvery: 2, bloom: false, shadows: false })
]);

export class FrameGovernor {
    constructor({
        targetFps = 60,
        windowMs = 1000,
        downgradeRatio = 1.3,     // p90 above budget*1.3 = frames are being dropped
        badWindowsToDrop = 2,
        upgradeAfterMs = 8000,
        maxUpgradeWaitMs = 120000,
        settleMs = 1500,          // ignore samples right after a change (realloc hitch)
        maxLevel = ADAPTIVE_LEVELS.length - 1
    } = {}) {
        Object.assign(this, { windowMs, downgradeRatio, badWindowsToDrop, upgradeAfterMs, maxUpgradeWaitMs, settleMs, maxLevel });
        this.setTargetFps(targetFps);
        this.level = 0;
        this._samples = new Float32Array(240);
        this._count = 0;
        this._windowElapsed = 0;
        this._badWindows = 0;
        this._goodMs = 0;
        this._settle = 0;
        this._sinceRaise = Infinity;
        this._upgradeWait = new Array(maxLevel + 1).fill(upgradeAfterMs);
        this.lastP90 = 0;
    }

    setTargetFps(fps) {
        this.budgetMs = 1000 / Math.max(15, Math.min(240, Number(fps) || 60));
    }

    reset(level = 0) {
        this.level = Math.max(0, Math.min(this.maxLevel, level));
        this._count = 0;
        this._windowElapsed = 0;
        this._badWindows = 0;
        this._goodMs = 0;
        this._settle = this.settleMs;
    }

    // frameMs: wall time since the previous rendered frame. hold: true during a
    // critical moment (ball incoming) — samples still count, changes wait.
    // Returns the new level when it changes, otherwise null.
    sample(frameMs, hold = false) {
        // Tab switches, loading stalls, breakpoints: not a rendering-cost signal.
        if (!(frameMs > 0) || frameMs > 250) return null;
        if (this._settle > 0) { this._settle -= frameMs; return null; }
        this._sinceRaise += frameMs;
        if (this._count < this._samples.length) this._samples[this._count++] = frameMs;
        this._windowElapsed += frameMs;
        if (this._windowElapsed < this.windowMs) return null;

        const p90 = this._p90();
        this.lastP90 = p90;
        this._count = 0;
        this._windowElapsed = 0;
        const bad = p90 > this.budgetMs * this.downgradeRatio;
        if (bad) {
            this._badWindows++;
            this._goodMs = 0;
        } else {
            this._badWindows = 0;
            this._goodMs += this.windowMs;
        }
        if (hold) return null;

        if (this._badWindows >= this.badWindowsToDrop && this.level < this.maxLevel) {
            // The level we just left failed soon after we probed it: wait longer next time.
            if (this._sinceRaise < this.upgradeAfterMs) {
                const failed = this.level;
                this._upgradeWait[failed] = Math.min(this.maxUpgradeWaitMs, this._upgradeWait[failed] * 2);
            }
            return this._change(this.level + 1);
        }
        if (this.level > 0 && this._goodMs >= this._upgradeWait[this.level - 1]) {
            this._sinceRaise = 0;
            return this._change(this.level - 1);
        }
        return null;
    }

    _change(level) {
        this.level = level;
        this._badWindows = 0;
        this._goodMs = 0;
        this._settle = this.settleMs;
        return level;
    }

    _p90() {
        const n = this._count;
        const sorted = Array.prototype.slice.call(this._samples, 0, n).sort((a, b) => a - b);
        return sorted[Math.min(n - 1, Math.floor(n * 0.9))];
    }
}

// Coarse device class from what the browser exposes. Phones/tablets get a lower
// DPR ceiling and cheaper shadows by default; 'lowEnd' also starts on 'low'.
export function detectDeviceProfile(env = globalThis) {
    const nav = env.navigator || {};
    const ua = String(nav.userAgent || '');
    const coarse = env.matchMedia?.('(pointer: coarse)')?.matches === true;
    const mobileUa = nav.userAgentData?.mobile === true
        || /Android|iPhone|iPad|iPod|Mobile|Silk|Kindle/i.test(ua)
        // iPadOS reports itself as a Mac; touch points give it away.
        || (/Macintosh/.test(ua) && (nav.maxTouchPoints || 0) > 1);
    const mobile = mobileUa || (coarse && (nav.maxTouchPoints || 0) > 0);
    const cores = Number(nav.hardwareConcurrency) || 4;
    const memory = Number(nav.deviceMemory) || null; // Chrome-only; Safari leaves it undefined
    // Only flag what the browser actually reports; unknown iPhones start on medium
    // and the frame governor steps down from there if they need it.
    const lowEnd = mobile && ((memory !== null && memory <= 3) || cores <= 2);
    return { mobile, lowEnd, cores, memory };
}
