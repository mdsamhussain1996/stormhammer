import { audio } from '../../systems/Audio.js';
import { Pickup } from '../../objects/Pickup.js';
import { Arrow } from './Arrow.js';

/**
 * Archer Enemy
 * Keeps distance from hero, retreats if too close, telegraphs bow draw (0.45s) and shoots smashable arrows.
 */
export class Archer extends Phaser.Physics.Arcade.Sprite {
  constructor(scene, x, y, theme) {
    super(scene, x, y, `enemy_grunt_sheet_${theme}`, 0);
    this.scene = scene;
    this.theme = theme;
    this.hp = 2;
    this.maxHp = 2;
    this.isDead = false;
    this.facing = -1;
    this.shotCooldown = 1.8 + Math.random();
    this.isDrawingBow = false;
    this.drawTimer = 0;
    this.hurtTimer = 0;
    this.freezeTimer = 0;
    this.burnTimer = 0;
    this.burnTickAcc = 0;
    this.baseTint = 0x90e090;

    scene.add.existing(this);
    scene.physics.add.existing(this);

    this.body.setSize(28, 42);
    this.body.setOffset(18, 16);
    this.setDepth(20);

    // Give green or distinct archer feather tint
    this.setTint(this.baseTint);

    // Bow aim telegraph line
    this.aimLine = scene.add.graphics().setDepth(21);
  }

  freeze(duration = 3.5) {
    if (this.isDead) return;
    this.freezeTimer = duration;
    this.isDrawingBow = false;
    this.aimLine.clear();
    this.setTint(0xaef2ff);
    this.setVelocity(0, 0);
  }

  burn(duration = 3.0) {
    if (this.isDead) return;
    this.burnTimer = duration;
    this.burnTickAcc = 0;
    this.setTint(0xff7722);
  }

  update(time, delta, hero) {
    if (this.isDead) return;
    const dt = delta / 1000;

    if (this.y > (this.scene.worldHeightPx || 560) + 40) {
      this.isDead = true;
      this.destroy();
      return;
    }

    this.aimLine.clear();

    if (this.freezeTimer > 0) {
      this.freezeTimer -= dt;
      this.setVelocity(0, 0);
      if (this.freezeTimer <= 0) this.setTint(this.baseTint);
      return;
    }

    if (this.burnTimer > 0) {
      this.burnTimer -= dt;
      this.burnTickAcc += dt;
      if (this.burnTickAcc >= 0.4) {
        this.burnTickAcc = 0;
        this.takeDamage(0.4, this.x);
        if (this.isDead || !this.active || !this.scene) return;
        this.scene.fx.burst(this.x, this.y, 2, [0xff5500, 0xf2c14e], 40, 120, 0);
      }
      if (this.burnTimer <= 0 && this.active) this.setTint(this.baseTint);
    }

    if (this.hurtTimer > 0) {
      this.hurtTimer -= dt;
      this.anims.play(`grunt_anim_hurt_${this.theme}`, true);
      return;
    }

    const dx = hero.x - this.x;
    const dy = hero.y - this.y;
    const dist = Math.abs(dx);

    this.facing = Math.sign(dx) || 1;
    this.setFlipX(this.facing < 0);

    // Spacing AI with ledge safety
    let moveVx = 0;
    if (dist < 140 && Math.abs(dy) < 50) {
      moveVx = -this.facing * 80;
    } else if (dist > 320 && Math.abs(dy) < 60) {
      moveVx = this.facing * 70;
    }

    if (moveVx !== 0 && this.body.blocked.down) {
      const moveDir = Math.sign(moveVx);
      const aheadX = this.x + moveDir * 18;
      const footY = this.y + 26;
      const tileAheadX = Math.floor(aheadX / 40);
      const tileAheadFootY = Math.floor(footY / 40);
      const tileBelowAheadY = Math.floor((footY + 20) / 40);
      const hasGround = this.scene.isSolidTile &&
        (this.scene.isSolidTile(tileAheadX, tileBelowAheadY) || this.scene.isPlatformTile(tileAheadX, tileBelowAheadY));
      const isWall = (this.scene.isSolidTile && this.scene.isSolidTile(tileAheadX, tileAheadFootY));
      const isSpike = this.scene.isSpikeTile && this.scene.isSpikeTile(tileAheadX, tileAheadFootY);
      if (!hasGround || isWall || isSpike) {
        moveVx = 0;
      }
    }

    if (this.isDrawingBow) {
      this.drawTimer -= dt;
      this.setVelocityX(0);
      this.anims.stop();
      this.setFrame(0);

      // Draw faint red aim line telegraph
      const progress = 1 - Math.max(0, this.drawTimer) / 0.45;
      this.aimLine.lineStyle(1.5, 0xff4444, 0.3 + progress * 0.45);
      this.aimLine.lineBetween(this.x + this.facing * 16, this.y - 4, this.x + this.facing * 240, this.y - 4);
      this.aimLine.fillStyle(0xff4444, 0.8);
      this.aimLine.fillCircle(this.x + this.facing * 18, this.y - 4, 2 + progress * 2);

      if (this.drawTimer <= 0) {
        this.fireArrow();
        this.isDrawingBow = false;
        this.shotCooldown = 2.4 + Math.random() * 0.6;
      }
    } else {
      this.setVelocityX(moveVx);
      if (Math.abs(moveVx) > 5) {
        this.anims.play(`grunt_anim_walk_${this.theme}`, true);
      } else {
        this.setFrame(0);
      }
      this.shotCooldown -= dt;
      if (this.shotCooldown <= 0 && dist < 380 && Math.abs(dy) < 70) {
        this.isDrawingBow = true;
        this.drawTimer = 0.45; // 0.45s telegraph
        audio.playSfx('swing');
      }
    }
  }

  fireArrow() {
    audio.playSfx('throw');
    const arrow = new Arrow(this.scene, this.x + this.facing * 16, this.y - 4, this.facing);
    this.scene.arrowsGroup.add(arrow);
  }

  takeDamage(amount, sourceX) {
    if (this.isDead) return;
    this.hp -= amount;
    this.hurtTimer = 0.2;
    this.isDrawingBow = false;
    this.scene.fx.flashWhite(this);

    const knockDir = Math.sign(this.x - sourceX) || 1;
    this.setVelocity(knockDir * 200, -180);

    if (this.hp <= 0) {
      this.die();
    }
  }

  die() {
    this.isDead = true;
    if (this.aimLine) this.aimLine.destroy();
    if (this.scene.hero) {
      this.scene.hero.kills += 1;
      this.scene.hero.addFury?.(2);
      if (this.scene.hero.addScore) this.scene.hero.addScore(90);
      else this.scene.hero.score += 90;
    }

    this.scene.fx.burst(this.x, this.y, 16, [0x90e090, 0xffffff, 0xc4a070], 200, 500, 500);

    if (Math.random() < 0.45) {
      const coin = new Pickup(this.scene, this.x, this.y, 'coin');
      this.scene.pickupsGroup.add(coin);
    }

    this.destroy();
  }

  destroy(fromScene) {
    if (this.aimLine) this.aimLine.destroy();
    super.destroy(fromScene);
  }
}
