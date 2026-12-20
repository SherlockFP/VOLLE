// Shop > Featured: the storefront landing page. Pure selection + formatting helpers so
// ui.js only builds DOM. Nothing here prices, sells or changes odds — it only picks
// which existing catalog entries to spotlight and when the daily rotation ends.

const RARITY_RANK = Object.freeze({ common: 0, uncommon: 1, rare: 2, epic: 3, legendary: 4, mythic: 5 });

export function rarityRank(rarity) {
    return RARITY_RANK[String(rarity || '').toLowerCase()] ?? 0;
}

// Live market rotation end, or the next local midnight when the market is unknown/stale.
export function nextRotationAt(market, now = Date.now()) {
    const expiresAt = Number(market?.expiresAt);
    if (Number.isFinite(expiresAt) && expiresAt > now) return expiresAt;
    const midnight = new Date(now);
    midnight.setHours(24, 0, 0, 0);
    return midnight.getTime();
}

export function formatCountdown(ms) {
    const total = Math.max(0, Math.floor((Number(ms) || 0) / 1000));
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    return [h, m, s].map(value => String(value).padStart(2, '0')).join(':');
}

// offers: [{ offer, item }] resolved live deals; arrivals: catalog items flagged new.
// Hero = the rarest unowned deal (ties: biggest discount), else the rarest new arrival.
export function pickStorefrontHero(offers = [], arrivals = [], isOwned = () => false) {
    const deals = offers.filter(entry => entry?.item && !isOwned(entry));
    if (deals.length) {
        const best = [...deals].sort((a, b) => rarityRank(b.item.rarity) - rarityRank(a.item.rarity)
            || (Number(b.offer?.discount) || 0) - (Number(a.offer?.discount) || 0))[0];
        return { ...best, source: 'deal' };
    }
    const fresh = arrivals.filter(item => item && !isOwned({ item }));
    if (!fresh.length) return null;
    const item = [...fresh].sort((a, b) => rarityRank(b.rarity) - rarityRank(a.rarity) || (Number(b.price) || 0) - (Number(a.price) || 0))[0];
    return { item, source: 'arrival' };
}
