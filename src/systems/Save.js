/**
 * Stormhammer Save System
 * Manages localStorage persistence for progress, high scores, and audio settings.
 */
export class SaveSystem {
  static KEYS = {
    HIGHEST_REALM: 'stormhammer_highest_realm',
    BEST_SCORES: 'stormhammer_best_scores',
    MUTED: 'stormhammer_muted',
    UPGRADES: 'stormhammer_upgrades',
    STARS: 'stormhammer_stars',
    BEST_TIMES: 'stormhammer_best_times',
    COINS: 'stormhammer_total_coins'
  };

  static _parseObj(raw) {
    if (!raw) return {};
    try {
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch (e) {
      return {};
    }
  }

  static getUpgrades() {
    const defaults = {
      maxHp: 0,        // +1 max heart
      hammerDamage: 0, // +1 damage
      throwRange: 0,   // +60px throw range
      stormDuration: 0 // +4s storm duration
    };
    try {
      const parsed = this._parseObj(localStorage.getItem(this.KEYS.UPGRADES));
      return {
        maxHp: Number.isFinite(parsed.maxHp) ? parsed.maxHp : 0,
        hammerDamage: Number.isFinite(parsed.hammerDamage) ? parsed.hammerDamage : 0,
        throwRange: Number.isFinite(parsed.throwRange) ? parsed.throwRange : 0,
        stormDuration: Number.isFinite(parsed.stormDuration) ? parsed.stormDuration : 0
      };
    } catch (e) {
      return defaults;
    }
  }

  static setUpgrades(upgrades) {
    try {
      localStorage.setItem(this.KEYS.UPGRADES, JSON.stringify(upgrades));
    } catch (e) {}
  }

  static getTotalCoins() {
    try {
      const val = localStorage.getItem(this.KEYS.COINS);
      const parsed = val ? parseInt(val, 10) : 0;
      return Number.isFinite(parsed) ? Math.max(0, parsed) : 0;
    } catch (e) {
      return 0;
    }
  }

  static addTotalCoins(amount) {
    try {
      const current = this.getTotalCoins();
      const safeAdd = Number.isFinite(amount) ? amount : 0;
      const next = Math.max(0, current + safeAdd);
      localStorage.setItem(this.KEYS.COINS, next.toString());
      return next;
    } catch (e) {
      return 0;
    }
  }

  static getRealmStars(realm) {
    try {
      const allStars = this._parseObj(localStorage.getItem(this.KEYS.STARS));
      return allStars[realm] || { stars: 0, foundKey: false, allSecrets: false, noDeaths: false };
    } catch (e) {
      return { stars: 0, foundKey: false, allSecrets: false, noDeaths: false };
    }
  }

  static setRealmStars(realm, starData) {
    try {
      const allStars = this._parseObj(localStorage.getItem(this.KEYS.STARS));
      const current = allStars[realm] || { stars: 0, foundKey: false, allSecrets: false, noDeaths: false };
      const merged = {
        foundKey: Boolean(current.foundKey || starData?.foundKey),
        allSecrets: Boolean(current.allSecrets || starData?.allSecrets),
        noDeaths: Boolean(current.noDeaths || starData?.noDeaths)
      };
      merged.stars = (merged.foundKey ? 1 : 0) + (merged.allSecrets ? 1 : 0) + (merged.noDeaths ? 1 : 0);
      allStars[realm] = merged;
      localStorage.setItem(this.KEYS.STARS, JSON.stringify(allStars));
    } catch (e) {}
  }

  static getBestTime(realm) {
    try {
      const times = this._parseObj(localStorage.getItem(this.KEYS.BEST_TIMES));
      return Number.isFinite(times[realm]) ? times[realm] : 0;
    } catch (e) {
      return 0;
    }
  }

  static recordTime(realm, seconds) {
    try {
      if (!Number.isFinite(seconds) || seconds <= 0) return false;
      const times = this._parseObj(localStorage.getItem(this.KEYS.BEST_TIMES));
      if (!times[realm] || seconds < times[realm]) {
        times[realm] = seconds;
        localStorage.setItem(this.KEYS.BEST_TIMES, JSON.stringify(times));
        return true;
      }
      return false;
    } catch (e) {
      return false;
    }
  }

  static getHighestRealm() {
    try {
      const val = localStorage.getItem(this.KEYS.HIGHEST_REALM);
      const parsed = val ? parseInt(val, 10) : 1;
      if (!Number.isFinite(parsed)) return 1;
      return Math.min(5, Math.max(1, parsed));
    } catch (e) {
      return 1;
    }
  }

  static setHighestRealm(realm) {
    try {
      const clamped = Math.min(5, Math.max(1, Number.isFinite(realm) ? realm : 1));
      const current = this.getHighestRealm();
      if (clamped > current) {
        localStorage.setItem(this.KEYS.HIGHEST_REALM, clamped.toString());
      }
    } catch (e) {}
  }

  static getBestScore(realm) {
    try {
      const scores = this._parseObj(localStorage.getItem(this.KEYS.BEST_SCORES));
      return Number.isFinite(scores[realm]) ? scores[realm] : 0;
    } catch (e) {
      return 0;
    }
  }

  static setBestScore(realm, score) {
    try {
      if (!Number.isFinite(score)) return;
      const scores = this._parseObj(localStorage.getItem(this.KEYS.BEST_SCORES));
      if ((scores[realm] || 0) < score) {
        scores[realm] = score;
        localStorage.setItem(this.KEYS.BEST_SCORES, JSON.stringify(scores));
      }
    } catch (e) {}
  }

  static isMuted() {
    try {
      return localStorage.getItem(this.KEYS.MUTED) === 'true';
    } catch (e) {
      return false;
    }
  }

  static setMuted(muted) {
    try {
      localStorage.setItem(this.KEYS.MUTED, muted ? 'true' : 'false');
    } catch (e) {}
  }
}
