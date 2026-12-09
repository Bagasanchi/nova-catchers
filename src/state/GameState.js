import { parseSave, serializeSave } from '../logic/save.js';
import { recordCatch } from '../logic/collection.js';
import { catchReward, buyUpgrade, unlockArena } from '../logic/economy.js';
import { applySecondChance } from '../logic/struggle.js';
import { getPet } from '../data/pets.js';
import { bountyStatus, claimBounty, dayKey } from '../logic/bounty.js';
import { TUNING } from '../data/tuning.js';

// Game service: owns the save, applies rules, talks to the Platform. No Phaser imports.
export class GameState {
  constructor(platform, save, { now = Date.now, rng = Math.random } = {}) {
    this.platform = platform;
    this.save = save;
    this.now = now;
    this.rng = rng;
    this.boostUntilMs = 0; // not saved
    this._flushing = false;
    this._rewardedPending = false;
  }

  static async load(platform, opts = {}) {
    const json = await platform.loadSave();
    return new GameState(platform, parseSave(json), opts);
  }

  persist() {
    return this.platform.writeSave(serializeSave(this.save));
  }

  async onCatch(petId, glitched) {
    const { isNew, starsBefore, starsAfter } = recordCatch(this.save, petId, glitched);
    const reward = catchReward(getPet(petId), glitched, { isNew, stars: starsAfter });
    const bountyMul = claimBounty(this.save, petId, dayKey(this.now()));
    const coins = reward.coins * bountyMul;
    const { points } = reward;
    this.save.coins += coins;
    this.save.points += points;
    this.save.pendingPoints += points;
    this.save.stats.catches += 1;
    await this.persist();
    return { isNew, starsBefore, starsAfter, coins, points, bounty: bountyMul > 1 };
  }

  /** Today's daily bounty: { pet, claimed }. */
  bounty() {
    return bountyStatus(this.save, dayKey(this.now()));
  }

  async onEscape() {
    this.save.stats.escapes += 1;
    await this.persist();
  }

  onThrow() {
    this.save.stats.throws += 1;
  }

  async buyUpgrade(track) {
    const ok = buyUpgrade(this.save, track);
    if (ok) await this.persist();
    return ok;
  }

  async unlockArena(index) {
    const ok = unlockArena(this.save, index);
    if (ok) await this.persist();
    return ok;
  }

  async setSetting(key, value) {
    return this.setSettings({ [key]: value });
  }

  /** Several settings at once, one storage write (e.g. the Arena mute toggle flips music + sfx). */
  async setSettings(patch) {
    Object.assign(this.save.settings, patch);
    await this.persist();
  }

  // Resolves true only if the rewarded ad completed. A second request while one is
  // pending returns false without touching the platform.
  async _rewarded(placement) {
    if (!this.platform.canRewarded || this._rewardedPending) return false;
    this._rewardedPending = true;
    try {
      return (await this.platform.showRewarded(placement)) === true;
    } catch {
      return false;
    } finally {
      this._rewardedPending = false;
    }
  }

  async requestSecondChance(struggle) {
    if (!(await this._rewarded('second_chance'))) return false;
    return applySecondChance(struggle);
  }

  // The boost starts when the ad has resolved rewarded (clock read after the await), so the ad's own
  // duration never eats into the promised boost time.
  async requestLureBoost(clock = this.now) {
    if (!(await this._rewarded('lure_boost'))) return false;
    this.boostUntilMs = clock() + TUNING.spawn.boostDurationMs;
    return true;
  }

  isBoostActive(nowMs) {
    return nowMs < this.boostUntilMs;
  }

  async flushLeaderboard() {
    if (this._flushing || this.platform.leaderboardType === 'not_available') return;
    const d = this.save.pendingPoints;
    if (!Number.isFinite(d) || d <= 0) return;
    this._flushing = true;
    try {
      const ok = await this.platform.submitPoints(d);
      if (ok === true) {
        this.save.pendingPoints -= d; // points earned during the flight stay pending
        await this.persist();
      }
    } catch {
      // leave pendingPoints untouched; retried on the next flush
    } finally {
      this._flushing = false;
    }
  }
}
