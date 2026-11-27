import { audio } from '../../systems/Audio.js';
import { Pickup } from '../../objects/Pickup.js';

/**
 * ShieldKnight Enemy
 * Carries a heavy tower shield that deflects all frontal melee and hammer hits.
 * Vulnerable only from behind or via Ground Slam shockwaves!
 */
export class ShieldKnight extends Phaser.Physics.Arcade.Sprite {
  constructor(scene, x, y, theme) {
    super(scene, x, y, `enemy_grunt_sheet_${theme}`, 0);
    this.scene = scene;
    this.theme = theme;
    this.hp = 3;
    this.maxHp = 3;
    this.isDead = false;
    this.facing = -1;
    this.speed = 50;
    this.hurtTimer = 0;
    this.freezeTimer = 0;
    this.burnTimer = 0;
    this.burnTickAcc = 0;
    this.guardBrokenTimer = 0;
    this.baseTint = 0xd0d8e8;

    scene.add.existing(this);
    scene.physics.add.existing(this);

    this.body.setSize(30, 44);
    this.body.setOffset(17, 14);
    this.setDepth(20);

    // Silver metallic knight tint
    this.setTint(this.baseTint);

    // Visual tower shield
    this.shieldSprite = scene.add.rectangle(0, 0, 8, 36, 0x8fa0b8)
      .setStrokeStyle(1.5, 0xffffff, 0.9)
      .setDepth(21);
  }

  freeze(duration = 3.5) {
    if (this.isDead) return;
    this.freezeTimer = duration;
    this.setTint(0xaef2ff);
    this.setVelocity(0, 0);
  }

  burn(duration = 3.0) {
    if (this.isDead) return;
    this.burnTimer = duration;
    this.burnTickAcc = 0;
    this.setTint(0xff7722);
  }

  breakGuard(duration = 1.5) {
    if (this.isDead) return;
    this.guardBrokenTimer = duration;
    this.setTint(0xcca677);
    if (this.shieldSprite) this.shieldSprite.setAlpha(0.25);
    this.scene.fx.burst(this.x + this.facing * 14, this.y, 10, [0xcca677, 0xf2c14e, 0xffffff], 180, 300, 0);
    this.scene.fx.showTextPopup?.(this.x, this.y - 28, 'GUARD BROKEN!', '#f2c14e');
  }

  update(time, delta, hero) {
    if (this.isDead) return;
    const dt = delta / 1000;

    if (this.y > (this.scene.worldHeightPx || 560) + 40) {
      this.isDead = true;
      this.destroy();
      return;
    }

    if (this.shieldSprite) {
      this.shieldSprite.setPosition(this.x + this.facing * 14, this.y);
    }

    if (this.guardBrokenTimer > 0) {
      this.guardBrokenTimer -= dt;
      if (this.guardBrokenTimer <= 0) {
        if (this.shieldSprite) this.shieldSprite.setAlpha(1.0);
        if (this.freezeTimer <= 0 && this.burnTimer <= 0) {
          this.setTint(this.baseTint);
        }
      }
    }

    if (this.freezeTimer > 0) {
      this.freezeTimer -= dt;
      this.setVelocity(0, 0);
      if (this.freezeTimer <= 0) this.setTint(this.baseTint);
      return;
    }

    if (this.burnTimer > 0) {
      this.burnTimer -= dt;
      this.burnTickAcc += dt;
      if (this.burnTickAcc >= 0.35) {
        this.burnTickAcc = 0;
        this.takeDamage(0.4, this.x, true);
        if (this.isDead || !this.active || !this.scene) return;
        this.scene.fx.burst(this.x, this.y, 2, [0xff5500, 0xf2c14e], 40, 120, 0);
      }
      if (this.burnTimer <= 0 && this.active) {
        this.setTint(this.guardBrokenTimer > 0 ? 0xcca677 : this.baseTint);
      }
    }

    if (this.hurtTimer > 0) {
      this.hurtTimer -= dt;
      this.anims.play(`grunt_anim_hurt_${this.theme}`, true);
      return;
    }

    const dx = hero.x - this.x;
    if (Math.abs(dx) > 10) {
      this.facing = Math.sign(dx);
      this.setFlipX(this.facing < 0);
    }

    // Ledge / wall / spike check so knight does not walk off cliffs
    let vx = this.facing * this.speed;
    if (this.body.blocked.down) {
      const aheadX = this.x + this.facing * 20;
      const footY = this.y + 26;
      const tileAheadX = Math.floor(aheadX / 40);
      const tileAheadFootY = Math.floor(footY / 40);
      const tileBelowAheadY = Math.floor((footY + 20) / 40);
      const isWall = this.body.blocked.left || this.body.blocked.right ||
                     (this.scene.isSolidTile && this.scene.isSolidTile(tileAheadX, tileAheadFootY));
      const hasGround = this.scene.isSolidTile &&
        (this.scene.isSolidTile(tileAheadX, tileBelowAheadY) || this.scene.isPlatformTile(tileAheadX, tileBelowAheadY));
      const isSpike = this.scene.isSpikeTile && this.scene.isSpikeTile(tileAheadX, tileAheadFootY);
      if (isWall || !hasGround || isSpike) {
        vx = 0;
      }
    }

    if (Math.abs(vx) > 5) {
      this.anims.play(`grunt_anim_walk_${this.theme}`, true);
    } else {
      this.setFrame(0);
    }
    this.setVelocityX(vx);
  }

  takeDamage(amount, sourceX, isSlam = false) {
    if (this.isDead) return;

    // Stone Rune, Ground Slam, Guard Broken, or Frozen state penetrates frontal shield!
    const hero = this.scene.hero;
    const hasStoneRune = hero && hero.currentRune === 'stone';
    const hitFromFront = (sourceX > this.x && this.facing > 0) || (sourceX < this.x && this.facing < 0);

    if (hitFromFront && !isSlam && !hasStoneRune && this.freezeTimer <= 0 && this.guardBrokenTimer <= 0) {
      // Blocked!
      audio.playSfx('hit');
      this.scene.fx.burst(this.x + this.facing * 14, this.y, 8, [0xffffff, 0x8fa0b8, 0x7fd4ff], 160, 200, 0);
      this.scene.fx.shake(0.005, 80);
      const hud = this.scene.scene.get('HUDScene');
      hud?.showToast('Blocked! Strike from behind, use Stone Rune, or Ground Slam!', 900);
      return;
    }

    if (hasStoneRune && hitFromFront && this.guardBrokenTimer <= 0) {
      this.breakGuard(1.5);
    }

    // Damage penetrates!
    this.hp -= amount;
    this.hurtTimer = 0.2;
    this.scene.fx.flashWhite(this);
    if (this.scene.fx.showDamageNumber) {
      this.scene.fx.showDamageNumber(this.x, this.y - 12, amount);
    }
    audio.playSfx('hit');

    const knockDir = Math.sign(this.x - sourceX) || -this.facing;
    this.setVelocity(knockDir * 180, -160);

    if (this.hp <= 0) {
      this.die();
    }
  }

  die() {
    this.isDead = true;
    if (this.shieldSprite) this.shieldSprite.destroy();

    if (this.scene.hero) {
      this.scene.hero.kills += 1;
      this.scene.hero.addFury?.(2);
      if (this.scene.hero.addScore) this.scene.hero.addScore(140);
      else this.scene.hero.score += 140;
    }

    this.scene.fx.burst(this.x, this.y, 20, [0xd0d8e8, 0x8fa0b8, 0xffffff], 220, 600, 600);

    if (Math.random() < 0.5) {
      const dropType = Math.random() < 0.3 ? 'heart' : 'coin';
      const p = new Pickup(this.scene, this.x, this.y, dropType);
      this.scene.pickupsGroup.add(p);
    }

    this.destroy();
  }

  destroy(fromScene) {
    if (this.shieldSprite) this.shieldSprite.destroy();
    super.destroy(fromScene);
  }
}
