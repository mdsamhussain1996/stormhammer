import { audio } from '../../systems/Audio.js';
import { Pickup } from '../../objects/Pickup.js';

/**
 * Realm 4 Boss: Frosthorn Jarl
 * HP 20, 2 phases (Glacial Warrior + Blizzard Tempest).
 * Attacks:
 * 1. Glacial Charge with crisp '!' windup marker.
 * 2. Telegraphed Icicle Slam sending twin freezing shockwaves.
 * 3. Phase 2: Blizzard Icicle Rain with vertical danger telegraphs.
 */
export class FrostJarlBoss extends Phaser.Physics.Arcade.Sprite {
  constructor(scene, x, y) {
    super(scene, x, y, 'enemy_brute_sheet', 0);
    this.scene = scene;
    this.hp = 20;
    this.maxHp = 20;
    this.isDead = false;
    this.isBoss = true;
    this.bossName = 'Frosthorn Jarl';
    this.facing = -1;
    this.phase = 1;
    this.actionTimer = 2.0;
    this.actionState = 'idle'; // 'idle', 'charge_windup', 'charge', 'slam', 'icicle_rain'
    this.hurtTimer = 0;
    this.freezeTimer = 0;
    this.burnTimer = 0;
    this.burnTickAcc = 0;
    this.baseTint = 0x6ec2e8;
    this.rainSpots = [];

    scene.add.existing(this);
    scene.physics.add.existing(this);

    this.body.setSize(52, 64);
    this.body.setOffset(22, 22);
    this.setScale(1.4);
    this.setTint(this.baseTint);
    this.setDepth(22);

    // Glacial aura & telegraphs
    this.frostAura = scene.add.circle(x, y, 36, 0x7fd4ff, 0.35).setDepth(21);
    this.telegraphGfx = scene.add.graphics().setDepth(24);
    this.windupMarker = scene.add.text(x, y - 62, '!', {
      fontFamily: "'Alegreya Sans SC', sans-serif",
      fontSize: '28px',
      color: '#aef2ff',
      stroke: '#000000',
      strokeThickness: 4,
      fontStyle: 'bold'
    }).setOrigin(0.5).setDepth(25).setVisible(false);
    this.isEngaged = false;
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

    if (!this.isEngaged) {
      if (Math.abs(hero.x - this.x) < 480) {
        this.isEngaged = true;
        audio.playSfx('power');
        const hud = this.scene.scene.get('HUDScene');
        hud?.showToast(`❄️ BOSS: ${this.bossName} emerges!`);
      } else {
        this.setVelocityX(0);
        return;
      }
    }

    this.frostAura.setPosition(this.x, this.y);
    this.frostAura.setScale(1.0 + Math.sin(time / 120) * 0.14);
    this.windupMarker.setPosition(this.x, this.y - 62);
    this.windupMarker.setVisible(this.actionState === 'charge_windup' || this.actionState === 'slam');

    if (this.hp <= 10 && this.phase === 1) {
      this.phase = 2;
      this.baseTint = 0xaef2ff;
      this.setTint(this.baseTint);
      this.scene.fx.shake(0.02, 480);
      this.scene.fx.flashScreen(0xaef2ff, 120);
      audio.playSfx('power');
      const hud = this.scene.scene.get('HUDScene');
      hud?.showToast('Frosthorn Jarl summons the Glacial Blizzard!');
    }

    if (this.burnTimer > 0) {
      this.burnTimer -= dt;
      this.burnTickAcc += dt;
      if (this.burnTickAcc >= 0.45) {
        this.burnTickAcc = 0;
        this.takeDamage(0.45, this.x);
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
    if (this.actionState !== 'charge' && this.actionState !== 'charge_windup') {
      this.facing = Math.sign(dx) || -1;
      this.setFlipX(this.facing < 0);
    }

    this.actionTimer -= dt;

    if (this.actionState === 'idle') {
      this.telegraphGfx.clear();
      this.anims.play('brute_anim_walk', true);
      this.setVelocityX(this.facing * (this.phase === 2 ? 80 : 52));

      if (this.actionTimer <= 0) {
        const roll = Math.random();
        if (roll < 0.45) {
          this.actionState = 'charge_windup';
          this.actionTimer = 0.5;
          this.setVelocityX(0);
        } else if (roll < 0.78 || this.phase === 1) {
          this.actionState = 'slam';
          this.actionTimer = 0.55;
          this.setVelocityX(0);
        } else {
          this.actionState = 'icicle_rain';
          this.actionTimer = 0.6;
          this.setVelocityX(0);
          this.rainSpots = [];
          for (let i = 0; i < 4; i++) {
            this.rainSpots.push(hero.x + (i - 1.5) * 95 + (Math.random() - 0.5) * 30);
          }
          audio.playSfx('power');
        }
      }
    } else if (this.actionState === 'charge_windup') {
      this.anims.play('brute_anim_windup', true);
      this.x += (Math.random() - 0.5) * 3;
      if (this.actionTimer <= 0) {
        this.actionState = 'charge';
        this.actionTimer = 1.0;
        audio.playSfx('swing');
        this.scene.fx.shake(0.008, 250);
      }
    } else if (this.actionState === 'charge') {
      this.anims.play('brute_anim_charge', true);
      this.setVelocityX(this.facing * (this.phase === 2 ? 320 : 250));
      if (Math.random() < 0.35) {
        this.scene.fx.burst(this.x, this.y + 24, 2, [0xaef2ff, 0xffffff], 60, 200, 0);
      }

      if (this.actionTimer <= 0 || this.body.blocked.left || this.body.blocked.right) {
        this.actionState = 'idle';
        this.actionTimer = this.phase === 2 ? 1.2 : 1.9;
        this.setVelocityX(0);
      }
    } else if (this.actionState === 'slam') {
      this.anims.play('brute_anim_windup', true);
      const pulse = 0.25 + 0.25 * Math.sin(time / 50);
      this.telegraphGfx.clear();
      this.telegraphGfx.fillStyle(0xaef2ff, pulse);
      this.telegraphGfx.fillRect(this.x - 130, this.y + 22, 260, 14);
      if (this.actionTimer <= 0) {
        this.telegraphGfx.clear();
        this.performIcicleSlam();
        this.actionState = 'idle';
        this.actionTimer = this.phase === 2 ? 1.3 : 2.1;
      }
    } else if (this.actionState === 'icicle_rain') {
      this.anims.play('brute_anim_windup', true);
      this.telegraphGfx.clear();
      const pulse = 0.2 + 0.22 * Math.sin(time / 50);
      this.rainSpots.forEach(ix => {
        this.telegraphGfx.fillStyle(0xaef2ff, pulse);
        this.telegraphGfx.fillRect(ix - 14, 0, 28, this.y + 40);
      });
      if (this.actionTimer <= 0) {
        this.telegraphGfx.clear();
        this.dropIcicles();
        this.actionState = 'idle';
        this.actionTimer = 1.6;
      }
    }
  }

  performIcicleSlam() {
    const scene = this.scene;
    audio.playSfx('break');
    scene.fx.shake(0.015, 320);
    scene.fx.burst(this.x, this.y + 24, 18, [0xaef2ff, 0x7fd4ff, 0xffffff], 220, 480, -250);

    [-1, 1].forEach(dir => {
      const shard = scene.add.triangle(this.x + dir * 24, this.y + 18, 0, 14, 12, 0, 24, 14, 0xaef2ff)
        .setStrokeStyle(1.5, 0xffffff, 0.9)
        .setDepth(24);
      scene.physics.add.existing(shard);
      shard.body.setAllowGravity(false);
      shard.body.setVelocityX(dir * (this.phase === 2 ? 280 : 220));

      scene.physics.add.overlap(shard, scene.hero, () => {
        if (!scene || !scene.sys?.isActive() || !shard.active) return;
        scene.hero.takeHit(1, shard.x);
        scene.fx.burst(shard.x, shard.y, 8, [0xaef2ff, 0xffffff], 120, 240, 0);
        shard.destroy();
      });

      scene.time.delayedCall(1800, () => {
        if (!scene || !scene.sys?.isActive() || !shard.active) return;
        shard.destroy();
      });
    });
  }

  dropIcicles() {
    const scene = this.scene;
    audio.playSfx('power');
    this.rainSpots.forEach((ix, idx) => {
      scene.time.delayedCall(idx * 100, () => {
        if (!scene || !scene.sys?.isActive() || !this.active || this.isDead) return;
        const icicle = scene.add.triangle(ix, 20, 0, 0, 14, 0, 7, 26, 0xaef2ff)
          .setStrokeStyle(1.5, 0xffffff, 0.9)
          .setDepth(24);
        scene.physics.add.existing(icicle);
        icicle.body.setAllowGravity(false);
        icicle.body.setVelocityY(420);

        scene.physics.add.overlap(icicle, scene.hero, () => {
          if (!scene || !scene.sys?.isActive() || !icicle.active) return;
          scene.hero.takeHit(1, icicle.x);
          scene.fx.burst(icicle.x, icicle.y, 8, [0xaef2ff, 0xffffff], 120, 240, 0);
          icicle.destroy();
        });

        scene.time.delayedCall(1500, () => {
          if (!scene || !scene.sys?.isActive() || !icicle.active) return;
          icicle.destroy();
        });
      });
    });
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
    this.scene.fx.zoomPunch(1.07, 120);
    audio.playSfx('hit');

    if (this.hp <= 0) {
      this.die();
    }
  }

  die() {
    this.isDead = true;
    if (this.frostAura) this.frostAura.destroy();
    if (this.telegraphGfx) this.telegraphGfx.destroy();
    if (this.windupMarker) this.windupMarker.destroy();

    if (this.scene.hero) {
      this.scene.hero.kills += 1;
      this.scene.hero.addFury?.(2);
      if (this.scene.hero.addScore) this.scene.hero.addScore(1100);
      else this.scene.hero.score += 1100;
    }

    audio.playSfx('die');
    this.scene.fx.burst(this.x, this.y, 45, [0xaef2ff, 0x7fd4ff, 0xffffff], 360, 1200, 600);
    this.scene.fx.shake(0.025, 700);
    this.scene.fx.slowMoFinish(450);

    for (let i = 0; i < 8; i++) {
      this.scene.pickupsGroup.add(new Pickup(this.scene, this.x + (i - 3.5) * 12, this.y, 'coin'));
    }
    this.scene.pickupsGroup.add(new Pickup(this.scene, this.x - 24, this.y, 'heart'));
    this.scene.pickupsGroup.add(new Pickup(this.scene, this.x + 24, this.y, 'storm'));

    const hud = this.scene.scene.get('HUDScene');
    const msg = this.scene.hero?.hasKey
      ? 'Frosthorn Jarl Shattered! The realm gate is open!'
      : 'Frosthorn Jarl Shattered! Find the Key in a crate!';
    hud?.showToast(msg);

    this.destroy();
  }

  destroy(fromScene) {
    if (this.frostAura) this.frostAura.destroy();
    if (this.telegraphGfx) this.telegraphGfx.destroy();
    if (this.windupMarker) this.windupMarker.destroy();
    super.destroy(fromScene);
  }
}
