import level1Data from '../levels/level1.json';
import level2Data from '../levels/level2.json';
import level3Data from '../levels/level3.json';
import level4Data from '../levels/level4.json';
import level5Data from '../levels/level5.json';

import { Hero } from '../entities/Hero.js';
import { Grunt } from '../entities/enemies/Grunt.js';
import { Bat } from '../entities/enemies/Bat.js';
import { Brute } from '../entities/enemies/Brute.js';
import { Caster } from '../entities/enemies/Caster.js';
import { Archer } from '../entities/enemies/Archer.js';
import { ShieldKnight } from '../entities/enemies/ShieldKnight.js';
import { TreantBoss } from '../entities/enemies/TreantBoss.js';
import { WraithBoss } from '../entities/enemies/WraithBoss.js';
import { EmberJarlBoss } from '../entities/enemies/EmberJarlBoss.js';
import { FrostJarlBoss } from '../entities/enemies/FrostJarlBoss.js';
import { StormcallerBoss } from '../entities/enemies/StormcallerBoss.js';

import { Crate } from '../objects/Crate.js';
import { Urn } from '../objects/Urn.js';
import { Gate } from '../objects/Gate.js';
import { Pickup } from '../objects/Pickup.js';
import { CrackedBlock } from '../objects/CrackedBlock.js';
import { MovingPlatform, CrumblingPlatform } from '../objects/MovingPlatform.js';

import { InputSystem } from '../systems/Input.js';
import { FXSystem } from '../systems/FX.js';
import { ParallaxSystem } from '../systems/Parallax.js';
import { audio } from '../systems/Audio.js';
import { SaveSystem } from '../systems/Save.js';
import { validateLevelReachability } from '../levels/validateLevels.js';

/**
 * GameScene — Core Platformer Gameplay
 * Manages tiles, entities, physics collisions, camera, and level progression.
 */
export class GameScene extends Phaser.Scene {
  constructor() {
    super('GameScene');
  }

  init(data) {
    const rawRealm = data?.realm || 1;
    this.currentRealm = Math.min(5, Math.max(1, rawRealm));
    this.inheritedPlayerState = data?.playerState || null;
  }

  create() {
    this.hasLevelCleared = false;
    this.hasHeroDied = false;
    this.elapsedSeconds = 0;
    this.shownTips = new Set();

    // Reset time scales cleanly on entry & shutdown
    this.time.timeScale = 1;
    this.physics.world.timeScale = 1;
    this.physics.world.isPaused = false;

    this.events.once('shutdown', () => {
      this.time.timeScale = 1;
      this.physics.world.timeScale = 1;
      this.physics.world.isPaused = false;
      this.inputSystem?.destroy();
      this.fx?.destroy();
      this.parallax?.destroy();
    });

    // 1. Select level JSON (5 Total Realms)
    const levelMap = { 1: level1Data, 2: level2Data, 3: level3Data, 4: level4Data, 5: level5Data };
    this.levelData = levelMap[this.currentRealm] || level1Data;
    this.theme = this.levelData.theme;

    const cols = this.levelData.width;
    const rows = this.levelData.height;
    const TS = this.levelData.tileSize;
    this.worldWidthPx = cols * TS;
    this.worldHeightPx = rows * TS;

    // Dev-only reachability verification
    if (import.meta.env.DEV) {
      validateLevelReachability(this.levelData);
    }

    // Set Arcade Physics world bounds (block left/right, allow top/bottom pits)
    this.physics.world.setBounds(0, 0, this.worldWidthPx, this.worldHeightPx + 100);
    this.physics.world.setBoundsCollision(true, true, false, false);

    // 2. Systems
    this.fx = new FXSystem(this);
    this.inputSystem = new InputSystem(this);
    this.parallax = new ParallaxSystem(this, this.theme, this.worldWidthPx, this.worldHeightPx);

    // Weather & Ambient particles
    const ambientType = this.theme === 'fortress' ? 'ember' :
                        this.theme === 'castle' ? 'dust' :
                        this.theme === 'frost' ? 'snow' :
                        this.theme === 'storm' ? 'storm' : 'leaf';
    this.fx.initAmbient(ambientType, this.worldWidthPx, this.worldHeightPx);

    // Start Realm Theme BGM
    audio.playThemeBgm(this.theme);

    // 3. Tile Storage for collision checks
    this.grid = Array.from({ length: rows }, () => new Array(cols).fill(0));
    // 0=empty, 1=solid, 2=platform, 3=spike, 4=crate

    // Groups
    this.solidsGroup = this.physics.add.staticGroup();
    this.platformsGroup = this.physics.add.staticGroup();
    this.spikesGroup = this.physics.add.staticGroup();
    this.cratesGroup = this.physics.add.staticGroup();
    this.urnsGroup = this.physics.add.staticGroup();
    this.pickupsGroup = this.physics.add.group();
    this.enemiesGroup = this.physics.add.group();
    this.fireballsGroup = this.physics.add.group();
    this.arrowsGroup = this.physics.add.group();
    this.crackedBlocksGroup = this.physics.add.staticGroup();
    this.movingPlatformsGroup = this.physics.add.group();
    this.crumblingPlatformsGroup = this.physics.add.staticGroup();

    this.activeBoss = null;

    // 3-Star and Secrets Tracking
    this.stats = { foundKey: false, allSecrets: false, died: false };
    this.totalSecretsInLevel = (this.levelData.crackedBlocks || []).length;
    this.secretsFoundCount = 0;
    this.secretFound = () => {
      this.secretsFoundCount++;
      if (this.secretsFoundCount >= this.totalSecretsInLevel) {
        this.stats.allSecrets = true;
      }
    };

    // Build map tiles
    this.buildLevelGeometry(cols, rows, TS);

    // 4. Hero Spawn & Persistent Upgrades
    const spawnX = this.levelData.start.x * TS;
    const spawnY = this.levelData.start.y * TS;
    this.hero = new Hero(this, spawnX, spawnY);

    const upgrades = SaveSystem.getUpgrades();
    this.hero.maxHp = 5 + (upgrades.maxHp || 0);
    this.hero.hp = this.hero.maxHp;
    this.hero.hammerDamageBonus = upgrades.hammerDamage || 0;
    this.hero.throwRangeBonus = (upgrades.throwRange || 0) * 60;
    this.hero.stormMaxDuration = 15.0 + (upgrades.stormDuration || 0) * 4.0;
    this.hero.hammer.maxThrowDistance += this.hero.throwRangeBonus;
    this.coinsAtRealmStart = 0;

    // Restore inherited player state if continuing
    if (this.inheritedPlayerState) {
      this.hero.hp = Math.min(this.hero.maxHp, this.inheritedPlayerState.hp != null ? this.inheritedPlayerState.hp : 5);
      this.hero.coins = this.inheritedPlayerState.coins || 0;
      this.coinsAtRealmStart = this.hero.coins;
      this.hero.score = this.inheritedPlayerState.score || 0;
      this.hero.kills = this.inheritedPlayerState.kills || 0;
      this.hero.hasWingBoots = !!this.inheritedPlayerState.hasWingBoots;
      if (this.inheritedPlayerState.died) {
        this.stats.died = true;
      }
    }

    // 5. Gate Spawn
    this.gate = new Gate(this, this.levelData.gate.x, this.levelData.gate.y, this.worldHeightPx);

    // 6. Spawn Breakables, Pickups, and Special Mechanics
    this.spawnCratesAndUrns(TS);
    this.spawnCoins(TS);
    this.spawnProps(TS);
    this.spawnCrackedBlocks(TS);
    this.spawnSpecialPlatforms(TS);

    // 7. Spawn Enemies & Bosses
    this.spawnEnemies(TS);
    this.setupHazards();

    // 8. Collisions & Overlaps
    this.setupCollisions();

    // 9. Camera setup: deadzone + look-ahead in facing direction + smooth follow
    this.cameras.main.setBounds(0, 0, this.worldWidthPx, this.worldHeightPx);
    this.cameras.main.setDeadzone(90, 50);
    this.cameras.main.startFollow(this.hero, true, 0.08, 0.08, 0, -10);

    // 10. Lava lighting upward glow in Fortress realm
    if (this.theme === 'fortress') {
      const lavaLight = this.add.graphics().setDepth(18);
      lavaLight.fillGradientStyle(0x000000, 0x000000, 0xff7a2a, 0xff7a2a, 0, 0, 0.35, 0.35);
      lavaLight.fillRect(0, this.worldHeightPx - 100, this.worldWidthPx, 100);
      lavaLight.setBlendMode(Phaser.BlendModes.ADD);
    }

    // 11. Launch Parallel HUD
    this.scene.launch('HUDScene');

    // Ensure game canvas has focus so keyboard input is immediate
    if (this.game.canvas && this.game.canvas.focus) {
      this.game.canvas.focus();
    }

    // Display realm entrance toast (keep short: <= 1s)
    const hud = this.scene.get('HUDScene');
    hud?.showToast(`Realm ${this.currentRealm} · ${this.levelData.name}`, 1000);
  }

  buildLevelGeometry(cols, rows, TS) {
    const topTileKey = `tile_${this.theme}_top`;
    const midTileKey = `tile_${this.theme}_mid`;

    // Ceiling (if castle)
    if (this.levelData.ceiling) {
      for (let c = 0; c < cols; c++) {
        for (let r = 0; r < 2; r++) {
          this.setTile(c, r, 1);
          const block = this.solidsGroup.create(c * TS + TS / 2, r * TS + TS / 2, midTileKey);
          block.refreshBody();
        }
      }
    }

    // Ground segments
    this.levelData.ground.forEach(([startCol, endCol]) => {
      for (let c = startCol; c < endCol; c++) {
        // Ground top
        this.setTile(c, 12, 1);
        const top = this.solidsGroup.create(c * TS + TS / 2, 12 * TS + TS / 2, topTileKey);
        top.refreshBody();

        // Ground under
        this.setTile(c, 13, 1);
        const mid = this.solidsGroup.create(c * TS + TS / 2, 13 * TS + TS / 2, midTileKey);
        mid.refreshBody();
      }
    });

    // Solid blocks
    this.levelData.blocks.forEach(([bx, by, bw, bh]) => {
      for (let i = 0; i < bw; i++) {
        for (let j = 0; j < bh; j++) {
          const c = bx + i;
          const r = by + j;
          this.setTile(c, r, 1);
          const key = j === 0 ? topTileKey : midTileKey;
          const block = this.solidsGroup.create(c * TS + TS / 2, r * TS + TS / 2, key);
          block.refreshBody();
        }
      }
    });

    // One-way jump-through platforms
    this.levelData.plats.forEach(([px, py, plen]) => {
      for (let i = 0; i < plen; i++) {
        const c = px + i;
        const r = py;
        this.setTile(c, r, 2);
        const plat = this.platformsGroup.create(c * TS + TS / 2, r * TS + TS / 2, 'tile_plat');
        plat.body.checkCollision.down = false;
        plat.body.checkCollision.left = false;
        plat.body.checkCollision.right = false;
        plat.refreshBody();
      }
    });

    // Spikes
    if (this.levelData.spikes) {
      this.levelData.spikes.forEach(([sx, sy, slen]) => {
        for (let i = 0; i < slen; i++) {
          const c = sx + i;
          const r = sy;
          this.setTile(c, r, 3);
          const spike = this.spikesGroup.create(c * TS + TS / 2, r * TS + TS / 2, 'tile_spike');
          spike.body.setSize(34, 20);
          spike.body.setOffset(3, 20);
          spike.refreshBody();
        }
      });
    }
  }

  spawnCratesAndUrns(TS) {
    // Choose one random crate after tile 15 to hold the key (with safe fallback)
    const eligibleCrates = this.levelData.crates.filter(([cx]) => cx > 15);
    const pool = eligibleCrates.length > 0 ? eligibleCrates : this.levelData.crates;
    const keyCrateCoord = pool.length > 0 ? pool[Math.floor(Math.random() * pool.length)] : null;

    this.levelData.crates.forEach(([cx, cy]) => {
      const isKey = keyCrateCoord ? (cx === keyCrateCoord[0] && cy === keyCrateCoord[1]) : false;
      const crate = new Crate(this, cx * TS + TS / 2, cy * TS + TS / 2, isKey);
      this.cratesGroup.add(crate);
      this.setTile(cx, cy, 4);
    });

    // Urns
    this.levelData.urns.forEach(([ux, uy]) => {
      const urn = new Urn(this, ux * TS + TS / 2, uy * TS + TS / 2 + 5);
      this.urnsGroup.add(urn);
    });
  }

  spawnCoins(TS) {
    this.levelData.coins.forEach(([cx, cy, count]) => {
      for (let i = 0; i < count; i++) {
        const coin = this.physics.add.sprite((cx + i) * TS + TS / 2, cy * TS + TS / 2, 'pickup_coin');
        coin.body.setAllowGravity(false);
        coin.setDepth(24);
        coin.pickupType = 'coin';
        this.pickupsGroup.add(coin);
      }
    });
  }

  spawnProps(TS) {
    // Atmospheric props: barrels, lanterns, chains, banners
    this.levelData.plats.forEach(([px, py, plen], idx) => {
      // Place a hanging lantern or chain below some platforms
      if (idx % 3 === 0) {
        this.add.image((px + plen / 2) * TS, py * TS + 18, 'prop_lantern').setDepth(12);
      } else if (idx % 3 === 1) {
        this.add.image(px * TS + 10, py * TS + 22, 'prop_chain').setDepth(11);
      }
    });

    // Barrels along the ground near crates
    this.levelData.crates.forEach(([cx, cy], idx) => {
      if (idx % 2 === 0 && cy < 11) {
        this.add.image((cx + 1) * TS + 12, (cy + 1) * TS - 8, 'prop_barrel').setDepth(12);
      }
    });

    // Castle / Fortress Banners
    if (this.theme === 'castle' || this.theme === 'fortress') {
      for (let x = 18; x < this.levelData.width - 15; x += 24) {
        this.add.image(x * TS + 20, 4 * TS, 'prop_banner').setDepth(11);
      }
    }
  }

  spawnCrackedBlocks(TS) {
    if (!this.levelData.crackedBlocks) return;
    this.levelData.crackedBlocks.forEach(([bx, by, reward]) => {
      const block = new CrackedBlock(this, bx * TS + TS / 2, by * TS + TS / 2, reward);
      this.crackedBlocksGroup.add(block);
      this.setTile(bx, by, 1);
    });
  }

  spawnSpecialPlatforms(TS) {
    // Moving platforms
    if (this.levelData.movingPlats) {
      this.levelData.movingPlats.forEach(([sx, sy, ex, ey, spd]) => {
        const mp = new MovingPlatform(this, sx * TS + TS / 2, sy * TS + TS / 2, ex * TS + TS / 2, ey * TS + TS / 2, spd, this.theme);
        this.movingPlatformsGroup.add(mp);
      });
    }

    // Crumbling platforms
    if (this.levelData.crumblingPlats) {
      this.levelData.crumblingPlats.forEach(([cx, cy]) => {
        const cp = new CrumblingPlatform(this, cx * TS + TS / 2, cy * TS + TS / 2, this.theme);
        this.crumblingPlatformsGroup.add(cp);
      });
    }
  }

  setupHazards() {
    if (this.theme === 'fortress') {
      this.time.addEvent({
        delay: 3600,
        loop: true,
        callback: () => {
          if (!this.sys?.isActive() || !this.hero || this.hero.hp <= 0) return;
          const geyserX = Phaser.Math.Clamp(this.hero.x + (Math.random() - 0.5) * 160, 80, this.worldWidthPx - 80);
          const geyserY = this.worldHeightPx - 14;

          // 0.9s bubbling molten fissure telegraph
          const fissure = this.add.ellipse(geyserX, geyserY, 44, 12, 0xff5500, 0.75)
            .setStrokeStyle(2, 0xf2c14e, 0.9)
            .setDepth(22);
          this.tweens.add({
            targets: fissure,
            scaleX: 1.25,
            scaleY: 1.4,
            alpha: 0.95,
            yoyo: true,
            repeat: 4,
            duration: 90
          });
          this.fx.burst(geyserX, geyserY, 5, [0xff5500, 0xf2c14e], 80, 350, -150);

          this.time.delayedCall(900, () => {
            if (fissure.active) fissure.destroy();
            if (!this.sys?.isActive() || !this.hero || this.hero.hp <= 0) return;

            // Erupting fiery column
            const col = this.add.rectangle(geyserX, geyserY - 80, 36, 160, 0xff4400, 0.78)
              .setStrokeStyle(2, 0xffe066, 0.9)
              .setDepth(23);
            this.physics.add.existing(col);
            col.body.setAllowGravity(false);
            col.body.setImmovable(true);

            let hitOnce = false;
            this.physics.add.overlap(col, this.hero, () => {
              if (!hitOnce && col.active) {
                hitOnce = true;
                this.hero.takeHit(1, geyserX, false);
              }
            });

            this.fx.burst(geyserX, geyserY - 10, 14, [0xff3300, 0xf2c14e, 0xffffff], 200, 600, -500);
            audio.playSfx('break');
            this.fx.shake(0.008, 150);

            this.tweens.add({
              targets: col,
              alpha: 0,
              scaleX: 0.5,
              duration: 450,
              onComplete: () => { if (col.active) col.destroy(); }
            });
          });
        }
      });
    } else if (this.theme === 'forest') {
      this.time.addEvent({
        delay: 4500,
        loop: true,
        callback: () => {
          if (!this.sys?.isActive() || !this.hero || this.hero.hp <= 0) return;
          const acornX = Phaser.Math.Clamp(this.hero.x + (Math.random() - 0.5) * 120, 40, this.worldWidthPx - 40);

          // 0.5s top-edge leaf-rustle warning before dropping
          const warn = this.add.circle(acornX, 20, 10, 0x6ec244, 0.8).setDepth(21);
          this.tweens.add({
            targets: warn,
            x: { from: acornX - 4, to: acornX + 4 },
            yoyo: true,
            repeat: 4,
            duration: 50
          });
          this.fx.burst(acornX, 20, 4, [0x6ec244, 0x3e7a2b], 60, 300, 100);

          this.time.delayedCall(500, () => {
            if (warn.active) warn.destroy();
            if (!this.sys?.isActive() || !this.hero || this.hero.hp <= 0) return;

            const acorn = this.add.circle(acornX, 24, 6, 0x5a3d28).setDepth(20);
            this.physics.add.existing(acorn);
            acorn.body.setVelocityY(280);

            this.physics.add.overlap(acorn, this.hero, () => {
              if (!acorn.active) return;
              this.hero.takeHit(1, acorn.x);
              acorn.destroy();
            });
            const smashAcorn = () => {
              if (!acorn.active) return;
              this.fx.burst(acorn.x, acorn.y, 4, [0x5a3d28, 0x8a5a32], 80, 220, 300);
              acorn.destroy();
            };
            this.physics.add.collider(acorn, this.solidsGroup, smashAcorn);
            this.physics.add.collider(acorn, this.platformsGroup, smashAcorn);

            this.time.delayedCall(2200, () => {
              if (acorn.active) acorn.destroy();
            });
          });
        }
      });
    }
  }

  spawnEnemies(TS) {
    this.levelData.enemies.forEach(eData => {
      let enemy = null;
      const ex = eData.x * TS + TS / 2;
      const ey = eData.y * TS + TS / 2;

      switch (eData.type) {
        case 'grunt':
          enemy = new Grunt(this, ex, ey, this.theme);
          break;
        case 'bat':
          enemy = new Bat(this, ex, ey);
          break;
        case 'brute':
          enemy = new Brute(this, ex, ey);
          break;
        case 'caster':
          enemy = new Caster(this, ex, ey, this.theme);
          break;
        case 'archer':
          enemy = new Archer(this, ex, ey, this.theme);
          break;
        case 'shield_knight':
          enemy = new ShieldKnight(this, ex, ey, this.theme);
          break;
        case 'treant_boss':
          enemy = new TreantBoss(this, ex, ey);
          this.activeBoss = enemy;
          break;
        case 'wraith_boss':
          enemy = new WraithBoss(this, ex, ey);
          this.activeBoss = enemy;
          break;
        case 'ember_jarl_boss':
          enemy = new EmberJarlBoss(this, ex, ey);
          this.activeBoss = enemy;
          break;
        case 'frost_jarl_boss':
          enemy = new FrostJarlBoss(this, ex, ey);
          this.activeBoss = enemy;
          break;
        case 'stormcaller_boss':
          enemy = new StormcallerBoss(this, ex, ey);
          this.activeBoss = enemy;
          break;
      }

      if (enemy) {
        // Gentle Realm 3-5 scaling for non-boss enemies
        if (!enemy.isBoss && this.currentRealm >= 3) {
          const speedScale = this.currentRealm >= 5 ? 1.22 : 1.12;
          if (enemy.patrolSpeed) enemy.patrolSpeed *= speedScale;
          if (enemy.chaseSpeed) enemy.chaseSpeed *= speedScale;
          if (enemy.walkSpeed) enemy.walkSpeed *= speedScale;
          if (enemy.chargeSpeed) enemy.chargeSpeed *= speedScale;
          if (enemy.speed) enemy.speed *= speedScale;

          if (eData.type === 'brute') {
            const hpBonus = this.currentRealm >= 5 ? 2 : 1;
            enemy.hp += hpBonus;
            enemy.maxHp += hpBonus;
          } else if (eData.type === 'shield_knight') {
            enemy.hp += 1;
            enemy.maxHp += 1;
          } else if (this.currentRealm >= 5 && eData.type !== 'bat') {
            enemy.hp += 1;
            enemy.maxHp += 1;
          }
        }
        this.enemiesGroup.add(enemy);
      }
    });
  }

  setupCollisions() {
    // Hero vs Solids & Cracked Blocks
    this.physics.add.collider(this.hero, this.solidsGroup);
    this.physics.add.collider(this.hero, this.crackedBlocksGroup);
    this.physics.add.collider(this.enemiesGroup, this.crackedBlocksGroup);

    // Hero vs One-way platforms (ignored while dropping down)
    this.physics.add.collider(this.hero, this.platformsGroup, null, () => {
      return this.hero.droppingThroughPlank <= 0;
    });

    // Hero vs Moving & Crumbling platforms (support drop-through + horizontal carry)
    this.physics.add.collider(this.hero, this.movingPlatformsGroup, (hero, mp) => {
      if (hero.body.blocked.down || hero.body.touching.down) {
        hero.standingMovingPlatform = mp;
      }
    }, () => this.hero.droppingThroughPlank <= 0);

    this.physics.add.collider(this.hero, this.crumblingPlatformsGroup, (hero, cp) => {
      if (cp.stepOn) cp.stepOn();
    }, () => this.hero.droppingThroughPlank <= 0);

    // Hero vs closed Gate barrier (removed when the gate opens)
    if (this.gate && this.gate.barrier) {
      this.gateCollider = this.physics.add.collider(this.hero, this.gate.barrier);
    }

    // Hero vs Crates (solid)
    this.physics.add.collider(this.hero, this.cratesGroup);

    // Pickups vs Solids, Crates & all Platforms (prevents falling through one-ways)
    this.physics.add.collider(this.pickupsGroup, this.solidsGroup);
    this.physics.add.collider(this.pickupsGroup, this.cratesGroup);
    this.physics.add.collider(this.pickupsGroup, this.platformsGroup);
    this.physics.add.collider(this.pickupsGroup, this.crackedBlocksGroup);
    this.physics.add.collider(this.pickupsGroup, this.movingPlatformsGroup);
    this.physics.add.collider(this.pickupsGroup, this.crumblingPlatformsGroup);

    // Enemies vs Solids & Crates
    this.physics.add.collider(this.enemiesGroup, this.solidsGroup);
    this.physics.add.collider(this.enemiesGroup, this.cratesGroup);
    this.physics.add.collider(this.enemiesGroup, this.platformsGroup);

    // Hero vs Pickups
    this.physics.add.overlap(this.hero, this.pickupsGroup, (hero, pickup) => {
      if (pickup.collect) {
        pickup.collect(hero);
      } else if (pickup.pickupType === 'coin') {
        hero.coins += 1;
        if (hero.addScore) hero.addScore(10);
        else hero.score += 10;
        audio.playSfx('coin', { pitchMult: hero.getPitchMult?.() || 1 });
        this.fx.burst(pickup.x, pickup.y, 6, [0xf2c14e, 0xfff3c0], 120, 300, 0);
        pickup.destroy();
      }
    });

    // Hero vs Enemies (with per-enemy Aegis shield cooldown)
    this.physics.add.overlap(this.hero, this.enemiesGroup, (hero, enemy) => {
      if (enemy.isDead) return;
      if (hero.shieldTimer > 0) {
        const now = this.time.now;
        if (!enemy._lastShieldHit || now - enemy._lastShieldHit >= 400) {
          enemy._lastShieldHit = now;
          enemy.takeDamage(1, hero.x);
          audio.playSfx('hit');
          this.fx.burst(enemy.x, enemy.y, 8, [0x9ef0e0, 0xffffff], 140, 260, 0);
        }
      } else {
        hero.takeHit(1, enemy.x);
      }
    });

    // Hero vs Fireballs & Arrows
    this.physics.add.overlap(this.hero, this.fireballsGroup, (hero, fireball) => {
      if (!fireball.isDead) {
        fireball.explode();
        hero.takeHit(1, fireball.x);
      }
    });

    this.physics.add.overlap(this.hero, this.arrowsGroup, (hero, arrow) => {
      hero.takeHit(1, arrow.x);
      arrow.destroy();
    });

    // Hero vs Spikes (not parryable)
    this.physics.add.overlap(this.hero, this.spikesGroup, (hero, spike) => {
      hero.takeHit(1, spike.x, false);
    });

    // Thrown Hammer vs Enemies
    this.physics.add.overlap(this.hero.hammer, this.enemiesGroup, (hammer, enemy) => {
      this.hero.hammer.checkHitEnemy(enemy);
    });

    // Thrown Hammer vs Crates
    this.physics.add.overlap(this.hero.hammer, this.cratesGroup, (hammer, crate) => {
      if (!crate.broken && !hammer.isHeld()) {
        crate.smash(this.hero.stormTimer > 0);
        if (!hammer.isCharged) hammer.turnAround();
      }
    });

    // Thrown Hammer vs Urns
    this.physics.add.overlap(this.hero.hammer, this.urnsGroup, (hammer, urn) => {
      if (!urn.broken && !hammer.isHeld()) {
        urn.smash();
      }
    });

    // Thrown Hammer vs Fireballs & Arrows
    this.physics.add.overlap(this.hero.hammer, this.fireballsGroup, (hammer, fireball) => {
      if (!fireball.isDead && !hammer.isHeld()) {
        fireball.smash();
      }
    });

    this.physics.add.overlap(this.hero.hammer, this.arrowsGroup, (hammer, arrow) => {
      if (!hammer.isHeld()) {
        audio.playSfx('hit');
        this.fx.burst(arrow.x, arrow.y, 5, [0x7fd4ff, 0xffffff], 90, 220, 0);
        arrow.destroy();
      }
    });
  }

  // --- Storm Chain Lightning Helper ---
  triggerChainLightning(sourceEnemy) {
    const srcX = sourceEnemy.x;
    const srcY = sourceEnemy.y;

    // Find 2 nearest enemies within 230px
    const candidates = this.enemiesGroup.getChildren()
      .filter(e => !e.isDead && e !== sourceEnemy)
      .map(e => ({ enemy: e, dist: Phaser.Math.Distance.Between(srcX, srcY, e.x, e.y) }))
      .filter(item => item.dist <= 230)
      .sort((a, b) => a.dist - b.dist)
      .slice(0, 2);

    if (candidates.length > 0) {
      audio.playSfx('zap');
      candidates.forEach(item => {
        this.fx.chainLightning(srcX, srcY, item.enemy.x, item.enemy.y);
        item.enemy.takeDamage(1, srcX);
      });
    }
  }

  update(time, delta) {
    // Check Pause
    if (this.inputSystem.justPause()) {
      this.scene.launch('PauseScene');
      this.scene.pause('HUDScene');
      this.scene.pause();
      return;
    }

    if (!this.hasLevelCleared && !this.hasHeroDied) {
      this.elapsedSeconds += (delta || 16.6) / 1000;
    }

    // Update Moving Platforms first & carry hero horizontally if standing on one
    [...this.movingPlatformsGroup.getChildren()].forEach(mp => {
      mp.update(time, delta);
    });
    if (this.hero.standingMovingPlatform && this.hero.standingMovingPlatform.active && this.hero.body.blocked.down) {
      this.hero.x = Phaser.Math.Clamp(
        this.hero.x + (this.hero.standingMovingPlatform.deltaX || 0),
        20,
        this.worldWidthPx - 20
      );
    }
    this.hero.standingMovingPlatform = null;

    // Update Hero & Input
    this.hero.update(time, delta, this.inputSystem);

    // Realm 1 contextual onboarding tips
    if (this.currentRealm === 1 && !this.hero.heroDead) {
      const hud = this.scene.get('HUDScene');
      if (this.hero.x >= 10 * 40 && !this.shownTips.has('throw')) {
        this.shownTips.add('throw');
        hud?.showToast('💡 Hold [K/X] to Charge Throw · [Shift/C] Air Dash', 2200);
      } else if (this.hero.x >= 36 * 40 && !this.shownTips.has('parry')) {
        this.shownTips.add('parry');
        hud?.showToast('💡 Press [Q] to Parry · [↓ + J] Ground Slam', 2200);
      } else if (this.hero.x >= 78 * 40 && !this.shownTips.has('rune')) {
        this.shownTips.add('rune');
        hud?.showToast('💡 Press [E/R] for Stone Rune to smash Shield Knights!', 2200);
      }
    }

    // Update Crates (sparkle hints)
    [...this.cratesGroup.getChildren()].forEach(crate => {
      crate.update(time, delta, this.hero);
    });

    // Rescue key pickups if fallen into a pit
    [...this.pickupsGroup.getChildren()].forEach(p => {
      if (p.rescueIfFallen) p.rescueIfFallen();
    });

    // Update Enemies
    [...this.enemiesGroup.getChildren()].forEach(enemy => {
      enemy.update(time, delta, this.hero);
    });

    // Update Fireballs & Arrows
    [...this.fireballsGroup.getChildren()].forEach(fb => {
      fb.update(time, delta);
    });

    [...this.arrowsGroup.getChildren()].forEach(arr => {
      arr.update(time, delta);
    });

    // Check Gate Proximity & Level Complete
    this.gate.checkHeroApproach(this.hero);
    if (this.gate.isPassable(this.hero)) {
      this.levelClear();
    }

    // Camera look-ahead in facing direction
    const targetOffset = -this.hero.facing * 50;
    this.cameras.main.followOffset.x = Phaser.Math.Linear(this.cameras.main.followOffset.x, targetOffset, 0.05);

    // Screen-space vignette pulse when HP is 1
    this.fx.pulseLowHpVignette(this.hero.hp === 1 && !this.hero.heroDead);

    // Update FX (with hero for verlet cape simulation) & Parallax ambient drift
    this.fx.update(time, delta, this.hero);
    this.parallax.update(time, delta);
  }

  levelClear() {
    if (this.hasLevelCleared || this.hasHeroDied) return;
    this.hasLevelCleared = true;

    // Save progression (clamped to 1..5, only count net coins earned this realm)
    SaveSystem.setHighestRealm(Math.min(5, this.currentRealm + 1));
    SaveSystem.setBestScore(this.currentRealm, this.hero.score);
    const coinsEarned = Math.max(0, this.hero.coins - (this.coinsAtRealmStart || 0));
    SaveSystem.addTotalCoins(coinsEarned);

    const clearTime = Math.max(1, Math.round(this.elapsedSeconds));
    const isNewBestTime = SaveSystem.recordTime(this.currentRealm, clearTime);

    this.scene.stop('HUDScene');
    this.scene.start('LevelClearScene', {
      realm: this.currentRealm,
      name: this.levelData.name,
      coins: this.hero.coins,
      kills: this.hero.kills,
      score: this.hero.score,
      hasWingBoots: this.hero.hasWingBoots,
      hp: this.hero.hp,
      stats: this.stats,
      clearTime,
      isNewBestTime
    });
  }

  onHeroDeath() {
    if (this.hasHeroDied || this.hasLevelCleared) return;
    this.hasHeroDied = true;

    this.stats.died = true;
    this.time.delayedCall(800, () => {
      if (!this.sys?.isActive()) return;
      this.scene.stop('HUDScene');
      this.scene.start('GameOverScene', {
        realm: this.currentRealm,
        name: this.levelData.name,
        coins: this.hero.coins,
        score: this.hero.score,
        kills: this.hero.kills,
        hasWingBoots: this.hero.hasWingBoots,
        died: true
      });
    });
  }

  // --- Grid tile querying utilities ---
  setTile(c, r, val) {
    if (r >= 0 && r < this.grid.length && c >= 0 && c < this.grid[0].length) {
      this.grid[r][c] = val;
    }
  }

  getTile(c, r) {
    if (c < 0 || c >= this.grid[0].length) return 1;
    if (r < 0 || r >= this.grid.length) return 0;
    return this.grid[r][c];
  }

  isSolidTile(c, r) {
    const t = this.getTile(c, r);
    return t === 1 || t === 4;
  }

  isPlatformTile(c, r) {
    return this.getTile(c, r) === 2;
  }

  isSpikeTile(c, r) {
    return this.getTile(c, r) === 3;
  }
}
