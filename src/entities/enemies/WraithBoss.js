import { audio } from '../../systems/Audio.js';
import { Pickup } from '../../objects/Pickup.js';

/**
 * Realm 2 Boss: Ink Wraith Librarian
 * HP 15, 2 phases (ethereal teleportation + book storm).
 * Attacks:
 * 1. Teleports across the arena, leaving spectral afterimages.
 * 2. Summons flying razor books that home in or spiral outward.
 * 3. Phase 2: Inky shockwave burst and rapid dual-shot curses.
 */
export class WraithBoss extends Phaser.Physics.Arcade.Sprite {
  constructor(scene, x, y) {
    super(scene, x, y, 'enemy_caster_sheet_castle', 0);
    this.scene = scene;
    this.hp = 15;
    this.maxHp = 15;
    this.isDead = false;
    this.isBoss = true;
    this.bossName = 'Ink Wraith Librarian';
    this.facing = -1;
    this.phase = 1;
    this.actionTimer = 2.0;
    this.actionState = 'hover'; // 'hover', 'telegraph', 'summon', 'teleport'
    this.hurtTimer = 0;
    this.freezeTimer = 0;
    this.burnTimer = 0;
    this.burnTickAcc = 0;
    this.baseTint = 0x7090b8;

    scene.add.existing(this);
    scene.physics.add.existing(this);

    this.body.setAllowGravity(false);
    this.body.setSize(34, 52);
    this.body.setOffset(15, 18);
    this.setScale(1.3);
    this.setTint(this.baseTint);
    this.setDepth(22);

    // Ethereal aura & teleport destination ring
    this.aura = scene.add.circle(x, y, 32, 0x486581, 0.4).setDepth(21);
    this.teleportRing = scene.add.circle(x, y, 26, 0x9d54c0, 0.25)
      .setStrokeStyle(2.5, 0xd8b4ff, 0.9)
      .setVisible(false)
      .setDepth(21);
    this.isEngaged = false;
  }

  freeze(duration = 1.8) {
    if (this.isDead) return;
    this.freezeTimer = Math.min(duration, 1.5);
    this.setTint(0xaef2ff);
  }

  burn(duration = 3.0) {
    if (this.isDead) return;
    this.burnTimer = duration;
    this.burnTickAcc = 0;
    this.setTint(0xff7722);
  }

  _pickSafeTeleportPos(hero) {
    const worldW = this.scene.worldWidthPx || 2000;
    const minY = this.scene.levelData?.ceiling ? 130 : 100;
    const maxY = 410;
    const side = Math.random() < 0.5 ? 1 : -1;
    const tx = Phaser.Math.Clamp(hero.x + side * (120 + Math.random() * 80), 100, worldW - 100);
    let ty = Phaser.Math.Clamp(hero.y - 40 - Math.random() * 40, minY, maxY);
    const tileX = Math.floor(tx / 40);
    const tileY = Math.floor(ty / 40);
    if (this.scene.isSolidTile && this.scene.isSolidTile(tileX, tileY)) {
      ty = Phaser.Math.Clamp(hero.y - 40, minY, 360);
    }
    return { x: tx, y: ty };
  }

  update(time, delta, hero) {
    if (this.isDead) return;
    const dt = delta / 1000;

    if (!this.isEngaged) {
      if (Math.abs(hero.x - this.x) < 480) {
        this.isEngaged = true;
        audio.playSfx('power');
        const hud = this.scene.scene.get('HUDScene');
        hud?.showToast(`⚠️ BOSS: ${this.bossName} emerges!`);
      } else {
        this.setVelocityX(0);
        return;
      }
    }

    this.aura.setPosition(this.x, this.y);
    this.aura.setScale(1.0 + Math.sin(time / 150) * 0.15);

    if (this.hp <= 7 && this.phase === 1) {
      this.phase = 2;
      this.baseTint = 0x9d54c0;
      this.setTint(this.baseTint);
      this.scene.fx.shake(0.015, 400);
      this.scene.fx.flashScreen(0x9d54c0, 100);
      audio.playSfx('power');
      const hud = this.scene.scene.get('HUDScene');
      hud?.showToast('The Ink Wraith summons the Forbidden Grimoire!');
    }

    if (this.freezeTimer > 0) {
      this.freezeTimer -= dt;
      this.setVelocityX(0);
      if (this.freezeTimer <= 0) this.setTint(this.baseTint);
      return;
    }

    if (this.burnTimer > 0) {
      this.burnTimer -= dt;
      this.burnTickAcc += dt;
      if (this.burnTickAcc >= 0.5) {
        this.burnTickAcc = 0;
        this.takeDamage(0.4, this.x);
        if (this.isDead || !this.active || !this.scene) return;
        this.scene.fx.burst(this.x, this.y, 2, [0xff5500, 0xf2c14e], 40, 120, 0);
      }
      if (this.burnTimer <= 0 && this.active) this.setTint(this.baseTint);
    }

    if (this.hurtTimer > 0) {
      this.hurtTimer -= dt;
      return;
    }

    const dx = hero.x - this.x;
    this.facing = Math.sign(dx) || -1;
    this.setFlipX(this.facing < 0);

    this.actionTimer -= dt;

    if (this.actionState === 'hover') {
      this.teleportRing.setVisible(false);
      this.anims.play('caster_anim_idle_castle', true);
      // Gentle floating bob
      this.y = Phaser.Math.Clamp(this.y + Math.sin(time / 200) * 0.8, 120, 420);
      this.setVelocityX(this.facing * (this.phase === 2 ? 60 : 35));

      if (this.actionTimer <= 0) {
        if (Math.random() < 0.5) {
          // Teleport with destination telegraph ring
          const dest = this._pickSafeTeleportPos(hero);
          this.teleportTargetX = dest.x;
          this.teleportTargetY = dest.y;
          this.teleportRing.setPosition(dest.x, dest.y).setVisible(true);
          this.actionState = 'teleport';
          this.actionTimer = 0.45;
          this.setVelocityX(0);
          this.scene.fx.burst(this.x, this.y, 14, [0x7090b8, 0x9d54c0, 0xffffff], 180, 400, 0);
          audio.playSfx('swing');
        } else {
          // Summon flying book barrage
          this.actionState = 'summon';
          this.actionTimer = this.phase === 2 ? 0.45 : 0.7;
          audio.playSfx('power');
        }
      }
    } else if (this.actionState === 'teleport') {
      this.anims.play('caster_anim_charge_castle', true);
      this.teleportRing.setScale(0.9 + Math.sin(time / 40) * 0.15);
      if (this.actionTimer <= 0) {
        this.x = this.teleportTargetX ?? this.x;
        this.y = this.teleportTargetY ?? this.y;
        this.teleportRing.setVisible(false);
        this.scene.fx.burst(this.x, this.y, 16, [0x9d54c0, 0x7fd4ff, 0xffffff], 220, 500, 0);
        audio.playSfx('catch');

        this.actionState = 'summon';
        this.actionTimer = 0.35;
      }
    } else if (this.actionState === 'summon') {
      this.anims.play('caster_anim_charge_castle', true);
      if (this.actionTimer <= 0) {
        this.launchGrimoire(hero);
        this.actionState = 'hover';
        this.actionTimer = this.phase === 2 ? 1.5 : 2.4;
      }
    }
  }

  launchGrimoire(hero) {
    audio.playSfx('throw');
    const count = this.phase === 2 ? 3 : 2;
    const scene = this.scene;

    for (let i = 0; i < count; i++) {
      const spreadAngle = (i - (count - 1) / 2) * 0.28;
      const angle = Phaser.Math.Angle.Between(this.x, this.y, hero.x, hero.y) + spreadAngle;

      const book = scene.add.rectangle(this.x, this.y, 16, 12, 0xd8c29d)
        .setStrokeStyle(1.5, 0x5a3d28, 1.0)
        .setDepth(24);
      scene.physics.add.existing(book);
      book.body.setAllowGravity(false);
      book.body.setVelocity(Math.cos(angle) * 260, Math.sin(angle) * 260);

      scene.physics.add.overlap(book, scene.hero, () => {
        if (!scene || !scene.sys?.isActive() || !book.active) return;
        scene.hero.takeHit(1, book.x);
        book.destroy();
      });

      // Dissipate after 3.2s
      scene.time.delayedCall(3200, () => {
        if (!scene || !scene.sys?.isActive() || !book.active) return;
        scene.fx.burst(book.x, book.y, 4, [0xd8c29d, 0xffffff], 60, 200, 0);
        book.destroy();
      });
    }
  }

  takeDamage(amount, sourceX) {
    if (this.isDead) return;
    this.hp -= amount;
    this.hurtTimer = 0.15;
    this.scene.fx.flashWhite(this);
    if (this.scene.fx.showDamageNumber) {
      this.scene.fx.showDamageNumber(this.x, this.y - 25, amount, true);
    }
    this.scene.fx.hitStop(120);
    this.scene.fx.zoomPunch(1.06, 120);
    audio.playSfx('hit');

    if (this.hp <= 0) {
      this.die();
    }
  }

  die() {
    this.isDead = true;
    if (this.aura) this.aura.destroy();
    if (this.teleportRing) this.teleportRing.destroy();

    if (this.scene.hero) {
      this.scene.hero.kills += 1;
      this.scene.hero.addFury?.(2);
      if (this.scene.hero.addScore) this.scene.hero.addScore(750);
      else this.scene.hero.score += 750;
    }

    audio.playSfx('die');
    this.scene.fx.burst(this.x, this.y, 40, [0x9d54c0, 0x7090b8, 0xffffff], 340, 1000, 0);
    this.scene.fx.shake(0.02, 600);
    if (this.scene.fx.slowMoFinish) {
      this.scene.fx.slowMoFinish(400);
    } else {
      this.scene.fx.zoomPunch(1.12, 250);
    }

    for (let i = 0; i < 6; i++) {
      this.scene.pickupsGroup.add(new Pickup(this.scene, this.x + (i - 2.5) * 12, this.y, 'coin'));
    }
    this.scene.pickupsGroup.add(new Pickup(this.scene, this.x - 20, this.y, 'heart'));
    this.scene.pickupsGroup.add(new Pickup(this.scene, this.x + 20, this.y, 'storm'));

    const hud = this.scene.scene.get('HUDScene');
    const msg = this.scene.hero?.hasKey
      ? 'Ink Wraith Librarian Banished! Path to the gate unsealed!'
      : 'Ink Wraith Librarian Banished! Find the Key in a crate!';
    hud?.showToast(msg);

    this.destroy();
  }

  destroy(fromScene) {
    if (this.aura) this.aura.destroy();
    if (this.teleportRing) this.teleportRing.destroy();
    super.destroy(fromScene);
  }
}
