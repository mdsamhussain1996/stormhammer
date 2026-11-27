import { audio } from '../systems/Audio.js';

/**
 * Thunder Hammer — Norse-style war weapon.
 * Can be swung for a melee arc or thrown to spin forward and home back to the hero.
 */
export class Hammer extends Phaser.GameObjects.Container {
  constructor(scene, hero) {
    super(scene, hero.x, hero.y);
    this.scene = scene;
    this.hero = hero;

    // Hammer visual sprite
    this.sprite = scene.add.sprite(0, 0, 'weapon_hammer').setOrigin(0.5, 0.8);
    this.add(this.sprite);

    // Glow effect when storm charged or rune imbued
    this.glow = scene.add.circle(0, -10, 18, 0x7fd4ff, 0.45).setVisible(false);
    this.add(this.glow);

    // Tether & anchor timer graphics
    this.fxGraphics = scene.add.graphics().setDepth(27);

    scene.add.existing(this);
    scene.physics.add.existing(this);

    this.body.setAllowGravity(false);
    this.body.setSize(32, 32);
    this.body.setOffset(-16, -16);

    this.state = 'held'; // 'held', 'thrown_out', 'returning', 'anchored'
    this.thrownDistance = 0;
    this.maxThrowDistance = 320;
    this.throwSpeed = 700;
    this.returnSpeed = 780;
    this.throwTimer = 0;
    this.bounceCooldown = 0;
    this.hitEnemies = new Set();
    this.isCharged = false;
    this.isPulling = false;
    this.bouncesRemaining = 2; // Ricochet up to 2x off walls
    this.canAnchor = true;
    this.isAnchorPlatform = false;
    this.anchorTimer = 0;
    this.setDepth(28);

    // One-way platform body when anchored
    this.anchorPlatform = scene.physics.add.staticSprite(0, 0, null)
      .setSize(38, 12)
      .setVisible(false);
    this.anchorPlatform.body.checkCollision.down = false;
    this.anchorPlatform.body.checkCollision.left = false;
    this.anchorPlatform.body.checkCollision.right = false;

    // Collider with hero
    scene.physics.add.collider(this.hero, this.anchorPlatform);

    this.setVisible(false);
  }

  clearAnchor() {
    this.isAnchorPlatform = false;
    this.anchorTimer = 0;
    if (this.anchorPlatform && this.anchorPlatform.body) {
      this.anchorPlatform.setPosition(-999, -999);
      this.anchorPlatform.refreshBody();
    }
  }

  anchorToWall() {
    this.state = 'anchored';
    this.body.setVelocity(0, 0);
    this.anchorTimer = 3.0; // sticks for 3 seconds
    this.isAnchorPlatform = true;
    this.anchorPlatform.setPosition(this.x, this.y - 12);
    this.anchorPlatform.refreshBody();
    this.scene.fx.burst(this.x, this.y, 10, [0xf2c14e, 0x7fd4ff, 0xffffff], 140, 300, 0);
    audio.playSfx('power');
  }

  isHeld() {
    return this.state === 'held';
  }

  throw(faceDirection, charged = false) {
    if (this.state !== 'held') return;

    this.clearAnchor();
    this.state = 'thrown_out';
    this.isCharged = charged;
    this.isPulling = false;
    this.bouncesRemaining = 2;
    this.bounceCooldown = 0;
    this.thrownDistance = 0;
    const baseDist = charged ? 560 : (this.hero.stormTimer > 0 ? 420 : 320);
    this.maxThrowDistance = baseDist + (this.hero.throwRangeBonus || 0);
    this.throwSpeed = charged ? 850 : 700;
    this.throwTimer = 0;
    this.hitEnemies.clear();

    this.setPosition(this.hero.x + faceDirection * 20, this.hero.y - 10);
    this.setVisible(true);

    this.body.setVelocity(faceDirection * this.throwSpeed, 0);

    if (charged) {
      audio.playSfx('power');
      this.scene.fx.shake(0.012, 220);
      this.scene.fx.burst(this.x, this.y, 16, [0xf2c14e, 0x7fd4ff, 0xffffff], 200, 400, 0);
    } else {
      audio.playSfx('throw');
    }
  }

  recallPull() {
    if (this.state === 'held') return;
    this.turnAround();
    this.isPulling = true;
    audio.playSfx('power');
    this.scene.fx.burst(this.x, this.y, 8, [0x7fd4ff, 0xffffff], 120, 300, 0);
  }

  update(time, delta) {
    const dt = delta / 1000;
    this.fxGraphics.clear();
    if (this.bounceCooldown > 0) this.bounceCooldown -= dt;

    const isStorm = this.hero.stormTimer > 0;
    const rune = this.hero.currentRune || 'storm';
    const runeColors = { storm: 0x7fd4ff, frost: 0xaef2ff, ember: 0xff7722, stone: 0xcca677 };
    const runeColor = runeColors[rune] || 0x7fd4ff;

    this.glow.setVisible(this.state !== 'held');
    if (this.isCharged) {
      this.glow.setFillStyle(0xf2c14e, 0.65);
      this.glow.setScale(1.3 + Math.sin(time / 80) * 0.2);
      this.sprite.setTint(0xf2c14e);
    } else {
      this.glow.setFillStyle(isStorm ? 0x7fd4ff : runeColor, isStorm ? 0.55 : 0.35);
      this.glow.setScale(1.0);
      this.sprite.setTint(isStorm ? 0x7fd4ff : runeColor);
    }

    if (this.state === 'held') {
      this.setVisible(false);
      return;
    }

    if (this.state === 'anchored') {
      this.setVisible(true);
      this.anchorTimer -= dt;
      // Radial anchor countdown arc
      const frac = Phaser.Math.Clamp(this.anchorTimer / 3.0, 0, 1);
      this.fxGraphics.lineStyle(2.5, 0x141a24, 0.6);
      this.fxGraphics.strokeCircle(this.x, this.y, 24);
      this.fxGraphics.lineStyle(3, this.anchorTimer < 0.8 ? 0xff5a5a : 0xf2c14e, 0.95);
      this.fxGraphics.beginPath();
      this.fxGraphics.arc(this.x, this.y, 24, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * frac, false);
      this.fxGraphics.strokePath();

      // Gentle vibration pulse before breaking loose
      if (this.anchorTimer < 0.6) {
        this.x += (Math.random() - 0.5) * 2;
      }
      if (this.anchorTimer <= 0) {
        this.turnAround();
      }
      return;
    }

    this.setVisible(true);
    this.throwTimer += dt;

    // Spin animation (faster when charged)
    const spinRate = this.isCharged ? 38 : 26;
    this.sprite.rotation += dt * spinRate * Math.sign(this.body.velocity.x || this.hero.facing);

    // Force return after 3.5s to guarantee it never gets stuck
    if (this.throwTimer > 3.5 && this.state !== 'returning' && this.state !== 'anchored') {
      this.turnAround();
    }

    if (this.state === 'thrown_out') {
      this.thrownDistance += Math.abs(this.body.velocity.x) * dt;

      // Check distance threshold
      if (this.thrownDistance >= this.maxThrowDistance) {
        this.turnAround();
      }

      // Check collision with cracked walls (charged/storm/stone throw smashes through them!)
      if (this.scene.crackedBlocksGroup) {
        [...this.scene.crackedBlocksGroup.getChildren()].forEach(block => {
          if (block.active && Phaser.Geom.Intersects.RectangleToRectangle(this.getBounds(), block.getBounds())) {
            if (this.isCharged || isStorm || rune === 'stone') {
              block.smash();
            } else {
              this.turnAround();
            }
          }
        });
      }

      // Check collision with solid tiles: Anchor or Ricochet
      const tileX = Math.floor(this.x / 40);
      const tileY = Math.floor(this.y / 40);
      if (this.bounceCooldown <= 0 && this.scene.isSolidTile && this.scene.isSolidTile(tileX, tileY)) {
        const pushDir = Math.sign(this.body.velocity.x || this.hero.facing) || 1;
        this.x -= pushDir * 14;
        this.bounceCooldown = 0.08;
        this.scene.fx.burst(this.x, this.y, 8, [0xffffff, 0xcfd6de, runeColor], 140, 250, 0);
        audio.playSfx('hit');

        if (this.bouncesRemaining > 0 && !this.isCharged) {
          // Ricochet bounce off wall!
          this.bouncesRemaining--;
          this.body.setVelocityX(-this.body.velocity.x * 0.9);
          this.body.setVelocityY(Phaser.Math.Between(-200, 200));
        } else if (this.canAnchor && !this.isAnchorPlatform) {
          // Hammer Anchor Trick: Sticks into wall and forms a 3s platform hero can stand on
          this.anchorToWall();
        } else {
          this.turnAround();
        }
      }
    } else if (this.state === 'returning') {
      // Home directly to hero's hand
      const targetX = this.hero.x;
      const targetY = this.hero.y - 12;

      const angle = Phaser.Math.Angle.Between(this.x, this.y, targetX, targetY);
      const dist = Phaser.Math.Distance.Between(this.x, this.y, targetX, targetY);

      const spd = this.returnSpeed + this.throwTimer * 180;
      this.body.setVelocity(Math.cos(angle) * spd, Math.sin(angle) * spd);

      // Crackling lightning tether between Hero and returning Hammer
      if (this.isPulling || this.hero.isRecallPullingHero || isStorm || this.isCharged) {
        const segs = 5;
        this.fxGraphics.lineStyle(3.5, runeColor, 0.75);
        this.fxGraphics.beginPath();
        this.fxGraphics.moveTo(targetX, targetY);
        for (let i = 1; i < segs; i++) {
          const k = i / segs;
          const lx = Phaser.Math.Linear(targetX, this.x, k) + (Math.random() - 0.5) * 14;
          const ly = Phaser.Math.Linear(targetY, this.y, k) + (Math.random() - 0.5) * 14;
          this.fxGraphics.lineTo(lx, ly);
        }
        this.fxGraphics.lineTo(this.x, this.y);
        this.fxGraphics.strokePath();

        this.fxGraphics.lineStyle(1.5, 0xffffff, 0.9);
        this.fxGraphics.beginPath();
        this.fxGraphics.moveTo(targetX, targetY);
        this.fxGraphics.lineTo(this.x, this.y);
        this.fxGraphics.strokePath();
      }

      // Recall pull: pull small enemies (grunts, bats) towards the hammer/hero!
      if (this.isPulling && this.scene.enemiesGroup) {
        [...this.scene.enemiesGroup.getChildren()].forEach(enemy => {
          if (!enemy.isDead && !enemy.isBoss) {
            const eDist = Phaser.Math.Distance.Between(this.x, this.y, enemy.x, enemy.y);
            if (eDist < 160) {
              const pullAngle = Phaser.Math.Angle.Between(enemy.x, enemy.y, this.hero.x, this.hero.y);
              enemy.setVelocity(Math.cos(pullAngle) * 220, -120);
            }
          }
        });
      }

      // Catch check
      if (dist < 28 || this.throwTimer > 4.5) {
        this.catch();
      }
    }

    // Rune / Lightning sparks while flying
    if ((isStorm || this.isCharged || rune !== 'storm') && Math.random() < 0.4) {
      const sparkColor = this.isCharged ? 0xf2c14e : runeColor;
      this.scene.fx.burst(this.x, this.y, 1, [sparkColor, 0xffffff], 50, 220, 0);
    }
  }

  turnAround() {
    this.clearAnchor();
    this.state = 'returning';
    this.hitEnemies.clear(); // Can hit enemies again on the way back
  }

  catch() {
    this.clearAnchor();
    this.state = 'held';
    this.isCharged = false;
    this.isPulling = false;
    this.body.setVelocity(0, 0);
    this.setVisible(false);
    this.fxGraphics.clear();
    if (this.hero) this.hero.catchAnimTimer = 0.18;
    audio.playSfx('catch');
    this.scene.fx.burst(this.hero.x, this.hero.y - 12, 6, [0xffffff, 0x7fd4ff], 80, 200, 0);
  }

  checkHitEnemy(enemy) {
    if (this.state === 'held' || this.hitEnemies.has(enemy) || enemy.isDead) return;

    this.hitEnemies.add(enemy);
    const wasFrozen = enemy.freezeTimer > 0;
    const isShatter = wasFrozen && (this.isCharged || this.hero.currentRune === 'stone');
    const damage = (this.isCharged ? 3 : (this.hero.stormTimer > 0 ? 2 : 1)) + (this.hero.hammerDamageBonus || 0) + (isShatter ? 2 : 0);
    this.hero.addFury?.(1);
    enemy.takeDamage(damage, this.x);
    if (isShatter) {
      enemy.freezeTimer = 0;
      this.scene.fx.burst(enemy.x, enemy.y, 16, [0xaef2ff, 0xffffff, 0x7fd4ff], 220, 420, 0);
      this.scene.fx.showTextPopup?.(enemy.x, enemy.y - 28, 'SHATTER!', '#aef2ff');
      audio.playSfx('break');
    }
    if (!enemy.isDead) {
      this.hero.applyElementalRune?.(enemy, this.isCharged);
    }

    // Charge hero thunder meter on hits
    if (this.hero.addThunderMeter) {
      this.hero.addThunderMeter(14);
    }

    this.scene.fx.hitStop(this.isCharged ? 65 : 40);
    this.scene.fx.shake(this.isCharged ? 0.012 : 0.008, 160);
    audio.playSfx('hit', { pitchMult: this.hero.getPitchMult?.() || 1 });

    // Charged throw pierces; regular throw turns around on heavy hits
    if (!this.isCharged && this.state === 'thrown_out') {
      this.turnAround();
    }
  }

  destroy(fromScene) {
    this.clearAnchor();
    if (this.fxGraphics) this.fxGraphics.destroy();
    if (this.anchorPlatform) this.anchorPlatform.destroy();
    super.destroy(fromScene);
  }
}
