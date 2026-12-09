// Pure presentation rules for the struggle overlay and the catch-result card. No Phaser imports.

export const BREAKING_FREE_BELOW = 0.25;
export const TICK_INTERVAL_MS = 250;
const SHAKE_RARITY = { common: 1, rare: 1.25, epic: 1.55, legendary: 1.9 };

/** True when the "It's breaking free!" warning should show. */
export function isBreakingFree(meter) {
  return meter < BREAKING_FREE_BELOW;
}

/** True when the marker is inside the moving zone (same test as stepStruggle). */
export function markerInZone(s) {
  return Math.abs(s.marker - s.zoneCenter) <= s.zoneWidth / 2;
}

/**
 * Pet shake amplitude as a fraction of the pet's display size: grows as the meter drops,
 * and rarer (or glitched) pets fight harder. 0 once the struggle is over.
 */
export function shakeAmount(s) {
  if (s.outcome) return 0;
  const m = Math.min(1, Math.max(0, s.meter));
  const k = (SHAKE_RARITY[s.rarity] ?? 1) * (s.glitched ? 1.2 : 1);
  return (0.012 + 0.07 * (1 - m) ** 1.5) * k;
}

/** Returns a function (nowMs, inZone) -> bool: true at most once per interval while in the zone. */
export function createTickThrottle(intervalMs = TICK_INTERVAL_MS) {
  let last = -Infinity;
  return (nowMs, inZone) => {
    if (!inZone || nowMs - last < intervalMs) return false;
    last = nowMs;
    return true;
  };
}

/** The rewarded second chance is offered only after an escape, once, and only if rewarded ads exist. */
export function canOfferSecondChance(platform, s) {
  return !!platform?.canRewarded && s.outcome === 'escaped' && !s.secondChanceUsed;
}

/** Share on the result card: platform support, and only for epic+ or glitched catches. */
export function canOfferShare(platform, rarity, glitched) {
  return !!platform?.canShare && (rarity === 'epic' || rarity === 'legendary' || !!glitched);
}

/** First-ever struggle: no catch and no escape recorded yet. */
export function isFirstStruggle(stats) {
  return !(stats?.catches > 0) && !(stats?.escapes > 0);
}

/** The headline badge on the result card: a new species beats a star-up. */
export function resultBadge(result) {
  if (result?.bounty) return 'bounty_claimed';
  if (result?.isNew) return 'new_pet';
  if (result?.starsAfter > result?.starsBefore) return 'star_up';
  return null;
}

/** Five star slots: true = filled. */
export function starSlots(stars, max = 5) {
  const n = Math.max(0, Math.min(max, Math.floor(stars || 0)));
  return Array.from({ length: max }, (_, i) => i < n);
}
