import level1Data from '../levels/level1.json';
import level2Data from '../levels/level2.json';
import level3Data from '../levels/level3.json';
import level4Data from '../levels/level4.json';
import level5Data from '../levels/level5.json';
import { validateLevelReachability } from '../levels/validateLevels.js';

/**
 * BootScene
 * Initializes basic configuration, runs dev-only level validator, and transitions to PreloadScene.
 */
export class BootScene extends Phaser.Scene {
  constructor() {
    super('BootScene');
  }

  create() {
    // Run reachability validator on all five realms in dev mode
    if (import.meta.env.DEV) {
      console.log('--- Validating Level Reachability for all 5 realms ---');
      const levels = [level1Data, level2Data, level3Data, level4Data, level5Data];
      const totalViolations = levels.reduce((sum, lvl) => {
        const v = validateLevelReachability(lvl);
        return sum + (v?.length || 0);
      }, 0);
      if (totalViolations > 0) {
        console.warn(`[LevelValidator] Total violations found across all levels: ${totalViolations}`);
      } else {
        console.log('[LevelValidator] ✓ All 5 realms passed reachability validation.');
      }
    }

    this.scene.start('PreloadScene');
  }
}
