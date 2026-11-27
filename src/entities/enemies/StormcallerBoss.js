import { audio } from '../../systems/Audio.js';
import { Pickup } from '../../objects/Pickup.js';

/**
 * Realm 5 Boss: Stormcaller — The Rival Storm-Smith
 * 3-Phase Mirror Duel on the Sky Arena of The Storm Citadel.
 * Phase 1: Thunder lunges and lightning hammer throws.
 * Phase 2: Electric aerial dives, ball lightning projectile spreads (parryable!).
 * Phase 3: Overcharged Tempest — rains lightning bolts across the sky islands!
 */
export class StormcallerBoss extends Phaser.Physics.Arcade.Sprite {
  constructor(scene, x, y) {
    super(scene, x, y, 'hero_sheet', 0);
    this.scene = scene;
    this.hp = 22;
    this.maxHp = 22;
    this.isDead = false;
    this.isBoss = true;
    this.bossName = 'Stormcaller (Rival Storm-Smith)';
    this.facing = -1;
    this.phase = 1;
    this.actionTimer = 1.8;
    this.actionState = 'idle'; // 'idle', 'lunge_windup', 'lunge', 'throw_windup', 'skydive_windup', 'diving', 'tempest_windup'
    this.hurtTimer = 0;
    this.freezeTimer = 0;
    this.burnTimer = 0;
    this.burnTickAcc = 0;
    this.diveAirTimer = 0;
    this.tempestSpots = [];
    this.baseTint = 0xb088ff;

    scene.add.existing(this);
    scene.physics.add.existing(this);

    this.body.setSize(40, 74);
    this.body.setOffset(28, 14);
    this.setScale(1.25);
    // Dark indigo/violet storm plate with electric cyan visor
    this.setTint(this.baseTint);
    this.setDepth(23);

    // Lightning aura & telegraph graphics
    this.stormAura = scene.add.circle(x, y, 42, 0xa877ff, 0.35).setDepth(22);
    this.telegraphGfx = scene.add.graphics().setDepth(24);
    this.windupMarker = scene.add.text(x, y - 62, '!', {
      fontFamily: "'Alegreya Sans SC', sans-serif",
      fontSize: '28px',
      color: '#7fd4ff',
      stroke: '#000000',
      strokeThickness: 4,
      fontStyle: 'bold'
    }).setOrigin(0.5).setDepth(25).setVisible(false);
    this.isEngaged = false;
  }

  freeze(duration = 1.6) {
    if (this.isDead) return;
    this.freezeTimer = Math.min(duration, 1.4);
    this.setTint(0xaef2ff);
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
      if (Math.abs(hero.x - this.x) < 500) {
        this.isEngaged = true;
        audio.playSfx('power');
        this.scene.fx.shake(0.015, 300);
        const hud = this.scene.scene.get('HUDScene');
        hud?.showToast(`⚡ FINAL TRIAL: ${this.bossName} Challenges You!`, 1400);
      } else {
        this.setVelocityX(0);
        return;
      }
    }

    this.stormAura.setPosition(this.x, this.y);
    this.stormAura.setScale(1.0 + Math.sin(time / 100) * 0.15);
    this.windupMarker.setPosition(this.x, this.y - 62);
    this.windupMarker.setVisible(
      this.actionState === 'lunge_windup' ||
      this.actionState === 'throw_windup' ||
      this.actionState === 'skydive_windup'
    );

    // Phase Transitions
    if (this.hp <= 14 && this.phase === 1) {
      this.phase = 2;
      this.baseTint = 0x7fd4ff;
      this.setTint(this.baseTint);
      this.scene.fx.shake(0.02, 450);
      this.scene.fx.flashScreen(0x7fd4ff, 120);
      audio.playSfx('power');
      const hud = this.scene.scene.get('HUDScene');
      hud?.showToast('Stormcaller unleashes Ball Lightning and Sky Dives!', 1200);
    } else if (this.hp <= 7 && this.phase === 2) {
      this.phase = 3;
      this.baseTint = 0xffd700;
      this.setTint(this.baseTint);
      this.scene.fx.shake(0.025, 550);
      this.scene.fx.flashScreen(0xffffff, 150);
      audio.playSfx('power');
      const hud = this.scene.scene.get('HUDScene');
      hud?.showToast('TEMPEST OVERLOAD! Raging Lightning Strikes Everywhere!', 1400);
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
      this.anims.play('hero_anim_hurt', true);
      return;
    }

    const dx = hero.x - this.x;
    // Lock facing during lunge and diving so Stormcaller cannot reverse mid-dash
    if (this.actionState !== 'lunge' && this.actionState !== 'diving') {
      this.facing = Math.sign(dx) || -1;
      this.setFlipX(this.facing < 0);
    }

    this.actionTimer -= dt;

    if (this.actionState === 'idle') {
      this.telegraphGfx.clear();
      const spd = this.phase === 3 ? 160 : (this.phase === 2 ? 110 : 70);
      this.setVelocityX(this.facing * spd);
      this.anims.play('hero_anim_run', true);

      if (this.actionTimer <= 0) {
        const moves = this.phase === 3 ? ['lunge_windup', 'throw_windup', 'skydive_windup', 'tempest_windup'] :
                      this.phase === 2 ? ['lunge_windup', 'throw_windup', 'skydive_windup'] : ['lunge_windup', 'throw_windup'];
        this.actionState = Phaser.Utils.Array.GetRandom(moves);
        if (this.actionState === 'lunge_windup') {
          this.actionTimer = 0.45;
          this.setVelocityX(0);
        } else if (this.actionState === 'throw_windup') {
          this.actionTimer = 0.4;
          this.setVelocityX(0);
        } else if (this.actionState === 'skydive_windup') {
          this.actionTimer = 0.45;
          this.setVelocityX(0);
        } else if (this.actionState === 'tempest_windup') {
          this.actionTimer = 0.6;
          this.setVelocityX(0);
          this.tempestSpots = [];
          for (let i = 0; i < 4; i++) {
            this.tempestSpots.push(this.x + (i - 1.5) * 120 + (Math.random() - 0.5) * 40);
          }
          audio.playSfx('power');
        }
      }
    } else if (this.actionState === 'lunge_windup') {
      this.setVelocityX(0);
      this.anims.play('hero_anim_idle', true);
      if (this.actionTimer <= 0) {
        this.actionState = 'lunge';
        this.actionTimer = 0.45;
        audio.playSfx('swing');
      }
    } else if (this.actionState === 'lunge') {
      this.setVelocityX(this.facing * (this.phase === 3 ? 420 : 320));
      this.anims.play('hero_anim_swing', true);
      this.scene.fx.burst(this.x, this.y, 2, [0x7fd4ff, 0xffffff], 50, 160, 0);

      if (this.actionTimer <= 0) {
        this.actionState = 'idle';
        this.actionTimer = 1.0;
      }
    } else if (this.actionState === 'throw_windup') {
      this.setVelocityX(0);
      this.anims.play('hero_anim_throw', true);
      if (this.actionTimer <= 0) {
        audio.playSfx('throw');
        this.fireElectricBall();
        this.actionState = 'idle';
        this.actionTimer = 1.2;
      }
    } else if (this.actionState === 'skydive_windup') {
      this.setVelocityX(0);
      this.anims.play('hero_anim_land', true);
      if (this.actionTimer <= 0) {
        this.setVelocityY(-650);
        this.diveAirTimer = 0;
        this.actionState = 'diving';
        audio.playSfx('jump');
      }
    } else if (this.actionState === 'diving') {
      this.diveAirTimer += dt;
      this.anims.play(this.body.velocity.y < 0 ? 'hero_anim_jump_up' : 'hero_anim_fall', true);
      if ((this.diveAirTimer > 0.25 && this.body.blocked.down) || this.diveAirTimer > 2.2) {
        audio.playSfx('break');
        this.scene.fx.shake(0.02, 350);
        this.scene.fx.burst(this.x, this.y + 20, 18, [0x7fd4ff, 0xffffff, 0xa877ff], 240, 480, -200);

        // Ground shockwave
        const shock = this.scene.add.circle(this.x, this.y + 24, 16, 0x7fd4ff, 0.7).setDepth(22);
        this.scene.tweens.add({
          targets: shock,
          scaleX: 6,
          scaleY: 1.5,
          alpha: 0,
          duration: 300,
          onComplete: () => { if (shock.active) shock.destroy(); }
        });

        // Damage hero if near ground impact
        if (Math.abs(hero.x - this.x) < 140 && Math.abs(hero.y - this.y) < 55) {
          hero.takeHit(2, this.x);
        }

        this.actionState = 'idle';
        this.actionTimer = 1.4;
      }
    } else if (this.actionState === 'tempest_windup') {
      this.setVelocityX(0);
      this.anims.play('hero_anim_swing', true);
      // Draw vertical strike beam telegraphs
      this.telegraphGfx.clear();
      const pulse = 0.18 + 0.22 * Math.sin(time / 45);
      this.tempestSpots.forEach(lx => {
        this.telegraphGfx.fillStyle(0x7fd4ff, pulse);
        this.telegraphGfx.fillRect(lx - 18, 0, 36, this.y + 40);
        this.telegraphGfx.lineStyle(2, 0xffffff, 0.65);
        this.telegraphGfx.lineBetween(lx, 0, lx, this.y + 40);
      });

      if (this.actionTimer <= 0) {
        this.telegraphGfx.clear();
        audio.playSfx('power');
        this.scene.fx.shake(0.018, 350);
        const scene = this.scene;
        this.tempestSpots.forEach(lx => {
          const bolt = scene.add.graphics().setDepth(30);
          bolt.lineStyle(5, 0x7fd4ff, 1);
          bolt.beginPath();
          bolt.moveTo(lx, 0);
          bolt.lineTo(lx, this.y + 40);
          bolt.strokePath();
          bolt.lineStyle(2, 0xffffff, 1);
          bolt.strokePath();
          scene.time.delayedCall(160, () => { if (bolt.active) bolt.destroy(); });

          if (Math.abs(hero.x - lx) < 35 && hero.y < this.y + 50) {
            hero.takeHit(1, lx);
          }
        });
        this.actionState = 'idle';
        this.actionTimer = 1.6;
      }
    }
  }

  fireElectricBall() {
    const scene = this.scene;
    const ball = scene.add.circle(this.x + this.facing * 30, this.y - 10, 12, 0x7fd4ff, 0.9).setDepth(25);
    scene.physics.add.existing(ball);
    ball.body.setAllowGravity(false);
    ball.body.setVelocity(this.facing * 280, 0);

    scene.physics.add.overlap(ball, scene.hero, (b, h) => {
      if (!scene || !scene.sys?.isActive() || !b.active) return;
      h.takeHit(1, b.x);
      scene.fx.burst(b.x, b.y, 8, [0x7fd4ff, 0xffffff], 120, 240, 0);
      b.destroy();
    });

    scene.time.delayedCall(2200, () => {
      if (!scene || !scene.sys?.isActive() || !ball.active) return;
      ball.destroy();
    });
  }

  takeDamage(amount, sourceX) {
    if (this.isDead) return;
    this.hp -= amount;
    this.hurtTimer = 0.18;

    this.scene.fx.flashWhite(this);
    if (this.scene.fx.showDamageNumber) {
      this.scene.fx.showDamageNumber(this.x, this.y - 20, amount, true);
    }
    this.scene.fx.hitStop(this.hp <= 0 ? 150 : 100);
    this.scene.fx.zoomPunch(1.06, 120);
    audio.playSfx('hit');

    const knockDir = Math.sign(this.x - sourceX) || -this.facing;
    this.setVelocity(knockDir * 180, -140);

    if (this.hp <= 0) {
      this.die();
    }
  }

  die() {
    this.isDead = true;
    this.hp = 0;
    this.setVelocity(0, 0);
    this.body.setAllowGravity(false);
    if (this.stormAura) this.stormAura.destroy();
    if (this.telegraphGfx) this.telegraphGfx.destroy();
    if (this.windupMarker) this.windupMarker.destroy();

    if (this.scene.hero) {
      this.scene.hero.kills += 1;
      this.scene.hero.addFury?.(2);
      if (this.scene.hero.addScore) this.scene.hero.addScore(1500);
      else this.scene.hero.score += 1500;
    }

    this.scene.fx.slowMoFinish(450);
    audio.playSfx('die');
    this.scene.fx.shake(0.03, 700);
    this.scene.fx.burst(this.x, this.y, 40, [0x7fd4ff, 0xffffff, 0xffd700, 0xa877ff], 320, 800, -300);

    // Guaranteed Storm Shard & Coins drop (added to pickupsGroup!)
    for (let i = 0; i < 8; i++) {
      this.scene.pickupsGroup.add(new Pickup(this.scene, this.x + (i - 3.5) * 14, this.y - 20, 'coin'));
    }
    this.scene.pickupsGroup.add(new Pickup(this.scene, this.x, this.y - 25, 'storm'));

    const scene = this.scene;
    scene.tweens.add({
      targets: this,
      alpha: 0,
      y: this.y - 30,
      duration: 1000,
      onComplete: () => { if (this.scene) this.destroy(); }
    });

    const hud = this.scene.scene.get('HUDScene');
    const msg = this.scene.hero?.hasKey
      ? '🏆 STORMCALLER DEFEATED! The Gate seal is broken!'
      : '🏆 STORMCALLER DEFEATED! Find the Key in a crate to open the Gate!';
    hud?.showToast(msg, 2500);
  }

  destroy(fromScene) {
    if (this.stormAura) this.stormAura.destroy();
    if (this.telegraphGfx) this.telegraphGfx.destroy();
    if (this.windupMarker) this.windupMarker.destroy();
    super.destroy(fromScene);
  }
}
