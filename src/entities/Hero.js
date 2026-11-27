import { audio } from '../systems/Audio.js';
import { triggerHaptic } from '../systems/Input.js';
import { Hammer } from './Hammer.js';

/**
 * Stormhammer Hero Entity
 * Original Norse-inspired warrior with winged helmet, fluttering cape, thunder hammer melee/throw.
 * Full platforming physics: acceleration, coyote time, jump buffer, variable jump, double jump, plank drop.
 */
export class Hero extends Phaser.Physics.Arcade.Sprite {
  constructor(scene, x, y) {
    super(scene, x, y, 'hero_sheet', 0);
    this.scene = scene;

    // Attributes
    this.hp = 5;
    this.maxHp = 5;
    this.score = 0;
    this.coins = 0;
    this.kills = 0;
    this.hasKey = false;
    this.hasWingBoots = false;

    // Power-up timers
    this.stormTimer = 0;
    this.shieldTimer = 0;
    this.invulnerableTimer = 0;

    // Movement tuning
    this.runSpeed = 270;
    this.jumpForce = 760; // Apex ≈ 3.6 tiles (144px) with world gravity 2000
    this.facing = 1; // 1 = right, -1 = left

    // Jump feel
    this.coyoteTime = 0;
    this.jumpBuffer = 0;
    this.canDoubleJump = false;
    this.wasOnGround = false;
    this.droppingThroughPlank = 0;

    // Movement Acrobatic States
    this.isDashing = false;
    this.dashTimer = 0;
    this.dashCooldown = 0;
    this.isWallSliding = false;
    this.wallDir = 0;
    this.isSurfing = false;
    this.isRecallPullingHero = false;

    // Combat: 3-Hit Combo
    this.comboStep = 0; // 0 = Horizontal, 1 = Uppercut Launcher, 2 = Overhead Smash
    this.comboResetTimer = 0;

    // Storm Fury Streak Multiplier
    this.furyStreak = 0;
    this.furyTimer = 0;
    this.furyMaxTime = 3.2;

    // Animation timers
    this.landAnimTimer = 0;
    this.catchAnimTimer = 0;
    this.isFlipping = false;

    // Upgrade bonuses (wired from SaveSystem in GameScene)
    this.hammerDamageBonus = 0;
    this.throwRangeBonus = 0;
    this.stormMaxDuration = 15.0;

    // Combat: Parry
    this.isParrying = false;
    this.parryTimer = 0;
    this.parryCooldown = 0;
    this.parryAura = scene.add.circle(0, 0, 36, 0xf2c14e, 0.35).setVisible(false).setDepth(29);
    this.parryAura.setStrokeStyle(2.5, 0xffffff, 0.9);

    // Elemental Runes
    this.runes = ['storm', 'frost', 'ember', 'stone'];
    this.currentRuneIndex = 0;

    // Checkpoint
    this.safeCheckpoint = { x: x, y: y };

    // Combat state
    this.isSwinging = false;
    this.swingTimer = 0;
    this.swingDuration = 0.3; // 0.3s
    this.swingHitEnemies = new Set();
    this.swingHitObjects = new Set();

    // Thunder Meter & Special Moves
    this.thunderMeter = 0; // 0 to 100
    this.throwChargeTimer = 0;
    this.hasPlayedChargeCue = false;
    this.chargeRingGraphics = scene.add.graphics().setDepth(29);
    this.isSlamming = false;
    this.slamHitEnemies = new Set();
    this.slamGraphics = scene.add.graphics().setDepth(26);

    // Weapon
    this.hammer = new Hammer(scene, this);

    // Aegis shield aura
    this.shieldAura = scene.add.circle(0, 0, 32, 0x9ef0e0, 0.25).setVisible(false).setDepth(29);
    this.shieldAura.setStrokeStyle(2, 0x9ef0e0, 0.7);

    // Melee swing trail graphics
    this.swingGraphics = scene.add.graphics().setDepth(27);

    // Setup sprite and arcade physics body
    scene.add.existing(this);
    scene.physics.add.existing(this);

    this.body.setCollideWorldBounds(true);
    this.body.setSize(36, 74);
    this.body.setOffset(30, 14);
    // Rely exclusively on world gravity (2000) to avoid double gravity
    this.body.setMaxVelocity(600, 950);
    this.setDepth(25);
  }

  get currentRune() {
    return this.runes[this.currentRuneIndex];
  }

  getFuryMultiplier() {
    if (this.furyStreak >= 7) return 2.0;
    if (this.furyStreak >= 4) return 1.5;
    if (this.furyStreak >= 2) return 1.25;
    return 1.0;
  }

  getPitchMult() {
    return 1 + Math.min(0.35, this.furyStreak * 0.03);
  }

  addFury(amount = 1) {
    this.furyStreak += amount;
    this.furyTimer = this.furyMaxTime;
  }

  addScore(basePoints) {
    this.score += Math.round(basePoints * this.getFuryMultiplier());
  }

  cancelSwing() {
    this.isSwinging = false;
    if (this.swingGraphics) this.swingGraphics.clear();
  }

  update(time, delta, input) {
    if (this.heroDead) return;
    const dt = delta / 1000;

    // Update timers
    if (this.invulnerableTimer > 0) {
      this.invulnerableTimer -= dt;
      // Blinking visual feedback
      this.setAlpha(Math.floor(time / 80) % 2 === 0 ? 0.35 : 1.0);
    } else {
      this.setAlpha(1.0);
    }

    if (this.stormTimer > 0) this.stormTimer -= dt;
    if (this.shieldTimer > 0) this.shieldTimer -= dt;
    if (this.droppingThroughPlank > 0) this.droppingThroughPlank -= dt;
    if (this.landAnimTimer > 0) this.landAnimTimer -= dt;
    if (this.catchAnimTimer > 0) this.catchAnimTimer -= dt;
    if (this.furyTimer > 0) {
      this.furyTimer -= dt;
      if (this.furyTimer <= 0) {
        this.furyStreak = 0;
        this.furyTimer = 0;
      }
    }

    // Timers
    if (this.dashCooldown > 0) this.dashCooldown -= dt;
    if (this.parryCooldown > 0) this.parryCooldown -= dt;
    if (this.comboResetTimer > 0) {
      this.comboResetTimer -= dt;
      if (this.comboResetTimer <= 0) this.comboStep = 0;
    }

    const updateAuras = () => {
      if (this.shieldTimer > 0) {
        this.shieldAura.setVisible(true);
        this.shieldAura.setPosition(this.x, this.y);
        this.shieldAura.setScale(1 + Math.sin(time / 100) * 0.08);
      } else {
        this.shieldAura.setVisible(false);
      }
      if (this.isParrying) {
        this.parryAura.setVisible(true);
        this.parryAura.setPosition(this.x, this.y);
        this.parryAura.setScale(1 + Math.sin(time / 60) * 0.12);
      } else {
        this.parryAura.setVisible(false);
      }
    };

    this.chargeRingGraphics.clear();

    // Active Air Dash
    if (this.isDashing) {
      this.dashTimer -= dt;
      this.setVelocityX(this.facing * 580);
      this.setVelocityY(0);
      // Spawn afterimage ghost
      if (Math.random() < 0.5) {
        const ghost = this.scene.add.sprite(this.x, this.y, 'hero_sheet', this.frame.name)
          .setTint(0x7fd4ff)
          .setAlpha(0.6)
          .setFlipX(this.flipX)
          .setDepth(24);
        this.scene.tweens.add({
          targets: ghost,
          alpha: 0,
          duration: 180,
          onComplete: () => { if (ghost.active) ghost.destroy(); }
        });
      }
      if (this.dashTimer <= 0) {
        this.isDashing = false;
      }
      this.hammer.update(time, delta);
      updateAuras();
      return;
    }

    // Active Parry Stance
    if (this.isParrying) {
      this.parryTimer -= dt;
      this.setVelocityX(this.body.velocity.x * 0.8);
      if (this.parryTimer <= 0) {
        this.isParrying = false;
      }
    }

    // Active Recall Pull (Hammer drags Hero across gaps)
    if (this.isRecallPullingHero) {
      if (this.hammer.state === 'held' || this.hammer.state === 'anchored') {
        this.isRecallPullingHero = false;
      } else {
        const hAngle = Phaser.Math.Angle.Between(this.x, this.y, this.hammer.x, this.hammer.y);
        const hDist = Phaser.Math.Distance.Between(this.x, this.y, this.hammer.x, this.hammer.y);
        this.setVelocity(Math.cos(hAngle) * 620, Math.sin(hAngle) * 620);
        this.scene.fx.burst(this.x, this.y, 2, [0x7fd4ff, 0xffffff], 60, 200, 0);
        if (hDist < 36) {
          this.isRecallPullingHero = false;
          this.hammer.catch();
        }
        this.hammer.update(time, delta);
        updateAuras();
        return;
      }
    }

    // Rune Swapping
    if (input.justRuneSwap()) {
      this.currentRuneIndex = (this.currentRuneIndex + 1) % this.runes.length;
      const runeColors = { storm: 0x7fd4ff, frost: 0xaef2ff, ember: 0xff7722, stone: 0xcca677 };
      this.scene.fx.burst(this.x, this.y - 10, 10, [runeColors[this.currentRune], 0xffffff], 140, 320, 0);
      audio.playSfx('power');
      const hud = this.scene.scene.get('HUDScene');
      hud?.showToast(`⚡ RUNE: ${this.currentRune.toUpperCase()}`, 800);
    }

    // Air Dash Trigger (Shift / C / Touch)
    if (input.justDash() && this.dashCooldown <= 0 && !this.isDashing) {
      this.cancelSwing();
      this.isDashing = true;
      this.dashTimer = 0.18;
      this.dashCooldown = 0.65;
      this.invulnerableTimer = Math.max(this.invulnerableTimer, 0.22);
      this.setVelocity(this.facing * 580, 0);
      audio.playSfx('jump');
      this.scene.fx.burst(this.x, this.y, 8, [0x7fd4ff, 0xffffff], 120, 240, 0);
    }

    // Parry Trigger (Q / Touch)
    if (input.justParry() && this.parryCooldown <= 0 && !this.isParrying) {
      this.isParrying = true;
      this.parryTimer = 0.22;
      this.parryCooldown = 0.55;
      audio.playSfx('swing');
      this.scene.fx.burst(this.x, this.y, 6, [0xf2c14e, 0xffffff], 100, 200, 0);
    }

    // Ground & Checkpoint tracking
    const onGround = this.body.blocked.down;
    if (onGround) {
      this.coyoteTime = 0.1;
      this.canDoubleJump = this.hasWingBoots;
      this.isWallSliding = false;
      this.isFlipping = false;

      if (!this.wasOnGround) {
        // Landing dust puff, land anim, & squash animation
        this.landAnimTimer = 0.16;
        this.scene.fx.dustPuff(this.x, this.y + 40, 5);
        this.setScale(1.22, 0.82);
        this.scene.tweens.add({
          targets: this,
          scaleX: 1.0,
          scaleY: 1.0,
          duration: 160,
          ease: 'Quad.easeOut'
        });
      }

      // Record safe checkpoint if standing on solid ground
      const tileX = Math.floor(this.x / 40);
      const tileY = Math.floor((this.body.bottom + 2) / 40);
      if (this.scene.isSolidTile && this.scene.isSolidTile(tileX, tileY) && this.invulnerableTimer <= 0.5) {
        this.safeCheckpoint.x = this.x;
        this.safeCheckpoint.y = this.y;
      }
    } else {
      this.coyoteTime = Math.max(0, this.coyoteTime - dt);

      // Wall Slide Check (falling against solid wall)
      if ((this.body.blocked.left || this.body.blocked.right) && this.body.velocity.y > 0) {
        this.isWallSliding = true;
        this.wallDir = this.body.blocked.left ? -1 : 1;
        // Slow fall
        this.setVelocityY(Math.min(this.body.velocity.y, 85));
        // Gauntlet sparks
        if (Math.random() < 0.4) {
          this.scene.fx.burst(this.x + this.wallDir * 16, this.y + 12, 2, [0xf2c14e, 0xffffff], 50, 160, 0);
        }
      } else {
        this.isWallSliding = false;
      }
    }
    this.wasOnGround = onGround;

    // Horizontal Movement (Smooth acceleration & deceleration)
    let moveDir = 0;
    if (input.isLeft()) moveDir -= 1;
    if (input.isRight()) moveDir += 1;

    // Check if standing on solid ground vs one-way plank
    const footTileX = Math.floor(this.x / 40);
    const footLeftTileX = Math.floor((this.body.left + 4) / 40);
    const footRightTileX = Math.floor((this.body.right - 4) / 40);
    const belowTileY = Math.floor((this.body.bottom + 4) / 40);
    const onSolidTile = !!(this.scene.isSolidTile && (
      this.scene.isSolidTile(footTileX, belowTileY) ||
      this.scene.isSolidTile(footLeftTileX, belowTileY) ||
      this.scene.isSolidTile(footRightTileX, belowTileY)
    ));
    const onOneWay = onGround && !onSolidTile;

    // Hammer Surf: Down + Direction while grounded on solid ground (or not pressing jump to drop)
    const isSurfing = onGround && input.isDown() && moveDir !== 0;
    this.isSurfing = isSurfing;

    const currentSpeed = isSurfing ? 420 : (this.stormTimer > 0 ? this.runSpeed * 1.15 : this.runSpeed);
    const accel = onGround ? (isSurfing ? 2400 : 1800) : 900;
    const drag = onGround ? 1600 : 600;

    if (isSurfing) {
      // Sparks under hammer surf
      if (Math.random() < 0.5) {
        this.scene.fx.burst(this.x, this.y + 38, 2, [0xf2c14e, 0x7fd4ff, 0xffffff], 60, 180, 0);
      }
    }

    if (moveDir !== 0) {
      this.facing = moveDir;
      this.setFlipX(this.facing < 0);
      const targetVx = moveDir * currentSpeed;
      this.setVelocityX(Phaser.Math.Linear(this.body.velocity.x, targetVx, Math.min(1, accel * dt / currentSpeed)));
    } else {
      // Decelerate smoothly
      const decelRate = Math.min(1, drag * dt / Math.max(1, Math.abs(this.body.velocity.x)));
      this.setVelocityX(Phaser.Math.Linear(this.body.velocity.x, 0, decelRate));
    }

    // Jump Buffering
    if (input.justJump()) {
      this.jumpBuffer = 0.13;
    } else {
      this.jumpBuffer = Math.max(0, this.jumpBuffer - dt);
    }

    // Wall Jump
    if (this.jumpBuffer > 0 && this.isWallSliding) {
      this.setVelocity(-this.wallDir * 330, -this.jumpForce * 0.95);
      this.facing = -this.wallDir;
      this.setFlipX(this.facing < 0);
      this.jumpBuffer = 0;
      this.isWallSliding = false;
      audio.playSfx('jump');
      this.scene.fx.dustPuff(this.x + this.wallDir * 16, this.y + 16, 6);
    }
    // Drop through one-way plank (Down + Jump, only on one-way/moving/crumbling platforms)
    else if (this.jumpBuffer > 0 && input.isDown() && onOneWay) {
      this.droppingThroughPlank = 0.25;
      this.jumpBuffer = 0;
      this.y += 4;
    } else if (this.jumpBuffer > 0) {
      // Normal ground jump / coyote jump
      if (this.coyoteTime > 0) {
        this.setVelocityY(-this.jumpForce);
        this.coyoteTime = 0;
        this.jumpBuffer = 0;
        audio.playSfx('jump');
        this.scene.fx.dustPuff(this.x, this.y + 40, 6);

        // Jump stretch
        this.setScale(0.86, 1.18);
        this.scene.tweens.add({
          targets: this,
          scaleX: 1.0,
          scaleY: 1.0,
          duration: 160,
          ease: 'Quad.easeOut'
        });
      } else if (this.canDoubleJump) {
        // Wing boots double jump (wire flip animation)
        this.setVelocityY(-this.jumpForce * 0.9);
        this.canDoubleJump = false;
        this.jumpBuffer = 0;
        this.isFlipping = true;
        this.anims.play('hero_anim_flip', true);
        audio.playSfx('jump');
        this.scene.fx.burst(this.x, this.y + 30, 8, [0xffffff, 0xcfe9ff], 140, 350, 200);

        this.setScale(0.86, 1.18);
        this.scene.tweens.add({
          targets: this,
          scaleX: 1.0,
          scaleY: 1.0,
          duration: 160,
          ease: 'Quad.easeOut'
        });
      }
    }

    // Variable jump height: release jump button early = short hop
    if (!input.isJumpHeld() && this.body.velocity.y < -300) {
      this.setVelocityY(-300);
    }

    // Active Ground Slam Dive
    if (this.isSlamming) {
      this.setVelocityX(0);
      this.setVelocityY(880);
      this.slamGraphics.clear();
      this.slamGraphics.lineStyle(6, 0x7fd4ff, 0.85);
      this.slamGraphics.lineBetween(this.x, this.y - 32, this.x, this.y + 16);

      if (onGround) {
        this.performGroundSlamImpact(input.isJumpHeld());
      }
      this.hammer.update(time, delta);
      updateAuras();
      return;
    }

    // Ground Slam Trigger: press ↓ + J in mid-air
    if (!onGround && input.isDown() && input.justSwing()) {
      this.startGroundSlam();
      updateAuras();
      return;
    }

    // Thunder Strike Trigger (STORMFALL): press L when meter full
    if (input.justThunder() && this.thunderMeter >= 100) {
      this.useThunderStrike();
    }

    // Melee Attack (3-Hit Combo)
    if (input.justSwing() && !this.isSwinging && this.hammer.isHeld()) {
      this.comboStep = (this.comboResetTimer > 0) ? (this.comboStep + 1) % 3 : 0;
      this.comboResetTimer = 0.55;
      this.startSwing();
    }

    // Thrown Hammer Attack & Charged Throw & Recall Pull Traversal
    if (this.hammer.isHeld() && !this.isSwinging) {
      if (input.isThrowHeld()) {
        input.consumeThrowJustPressed();
        this.throwChargeTimer += dt;
        if (this.throwChargeTimer >= 0.5) {
          if (!this.hasPlayedChargeCue) {
            audio.playSfx('power');
            this.scene.fx.shake(0.005, 80);
            this.scene.fx.burst(this.x + this.facing * 14, this.y - 10, 10, [0xf2c14e, 0xffffff], 140, 300, 0);
            this.hasPlayedChargeCue = true;
          }
          // Visual golden/cyan lightning sparks around hero
          if (Math.random() < 0.35) {
            this.scene.fx.burst(this.x + this.facing * 12, this.y - 10, 1, [0xf2c14e, 0x7fd4ff], 40, 160, 0);
          }
        }
        // Live charge ring around Hero
        if (this.throwChargeTimer > 0.04) {
          const p = Phaser.Math.Clamp(this.throwChargeTimer / 0.5, 0, 1);
          const ringColor = p >= 1 ? 0xf2c14e : 0x7fd4ff;
          this.chargeRingGraphics.lineStyle(2, 0x141a24, 0.55);
          this.chargeRingGraphics.strokeCircle(this.x, this.y - 6, 28);
          this.chargeRingGraphics.lineStyle(p >= 1 ? 4 : 3, ringColor, 0.95);
          this.chargeRingGraphics.beginPath();
          this.chargeRingGraphics.arc(this.x, this.y - 6, 28, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * p, false);
          this.chargeRingGraphics.strokePath();
        }
      } else if (this.throwChargeTimer > 0 || input.justThrowReleased()) {
        input.consumeThrowJustPressed();
        const isCharged = this.throwChargeTimer >= 0.5;
        this.hammer.throw(this.facing, isCharged);
        this.throwChargeTimer = 0;
        this.hasPlayedChargeCue = false;
      } else if (input.justThrow()) {
        this.hammer.throw(this.facing, false);
      }
    } else if (!this.hammer.isHeld()) {
      this.throwChargeTimer = 0;
      this.hasPlayedChargeCue = false;
      // Recall pull: holding jump when recalling pulls the hero toward the hammer across gaps!
      if (input.justThrow()) {
        if (input.isJumpHeld()) {
          this.cancelSwing();
          this.isRecallPullingHero = true;
          this.hammer.turnAround();
          audio.playSfx('power');
        } else {
          this.hammer.recallPull();
        }
      }
    } else {
      this.throwChargeTimer = 0;
      this.hasPlayedChargeCue = false;
    }

    // Update ongoing swing attack
    this.updateSwing(dt);

    // Update Hammer instance
    this.hammer.update(time, delta);
    updateAuras();

    // Update Sprite Animations
    if (this.hp > 0) {
      if (this.isSwinging) {
        this.anims.play('hero_anim_swing', true);
      } else if (this.throwChargeTimer >= 0.08) {
        this.anims.stop();
        this.setFrame(24); // Windup pullback pose
      } else if (!this.hammer.isHeld() && this.hammer.state === 'thrown_out' && this.hammer.throwTimer < 0.25) {
        this.anims.play('hero_anim_throw', true);
      } else if (this.catchAnimTimer > 0) {
        this.anims.play('hero_anim_catch', true);
      } else if (this.invulnerableTimer > 0.8) {
        this.anims.play('hero_anim_hurt', true);
      } else if (!onGround) {
        if (this.isFlipping && this.anims.isPlaying && this.anims.currentAnim?.key === 'hero_anim_flip') {
          // Keep playing double-jump flip
        } else if (this.body.velocity.y < -150) {
          this.anims.play('hero_anim_jump_up', true);
        } else if (this.body.velocity.y <= 150) {
          this.anims.play('hero_anim_apex', true);
        } else {
          this.anims.play('hero_anim_fall', true);
        }
      } else {
        if (Math.abs(this.body.velocity.x) > 25) {
          this.anims.play('hero_anim_run', true);
        } else if (this.landAnimTimer > 0) {
          this.anims.play('hero_anim_land', true);
        } else {
          this.anims.play('hero_anim_idle', true);
        }
      }
    }

    // Pit & Lava hazard check
    const worldBottom = this.scene.worldHeightPx || 560;
    if (this.y > worldBottom + 20) {
      this.fallIntoPit();
    }
  }

  startSwing() {
    this.isSwinging = true;
    this.swingTimer = this.swingDuration;
    this.swingHitEnemies.clear();
    this.swingHitObjects.clear();
    audio.playSfx('swing');
  }

  updateSwing(dt) {
    this.swingGraphics.clear();
    if (!this.isSwinging) return;

    this.swingTimer -= dt;
    const progress = 1 - (this.swingTimer / this.swingDuration);

    // Active hit window is the middle third (progress between 0.20 and 0.80)
    if (progress >= 0.20 && progress <= 0.80) {
      const isStorm = this.stormTimer > 0;
      const rune = this.currentRune;
      
      // Combo Step hit box and styling
      let hitW = 54;
      let hitH = 58;
      let hitY = this.y - hitH / 2;
      let hitX = this.facing > 0 ? this.x + 8 : this.x - 8 - hitW;
      let trailColor = 0xffffff;

      if (rune === 'storm' || isStorm) {
        trailColor = 0x7fd4ff;
        hitW += 12;
      } else if (rune === 'frost') {
        trailColor = 0xaef2ff;
      } else if (rune === 'ember') {
        trailColor = 0xff7722;
      } else if (rune === 'stone') {
        trailColor = 0xcca677;
        hitW += 8;
      }

      if (this.comboStep === 1) {
        // Uppercut Launcher: reaches higher
        hitH = 76;
        hitY = this.y - 48;
      } else if (this.comboStep === 2) {
        // Overhead Smash: downward reach
        hitW = 68;
        hitH = 68;
        hitY = this.y - 20;
      }

      const hitRect = new Phaser.Geom.Rectangle(hitX, hitY, hitW, hitH);

      // Motion trail arc (distinct visuals per combo step)
      const arcX = this.x + this.facing * 14;
      const arcY = this.y - (this.comboStep === 1 ? 18 : this.comboStep === 2 ? 8 : 4);
      if (this.comboStep === 1) {
        // Uppercut Launcher: sweeping upward crescent + inner core
        const sA = this.facing > 0 ? Math.PI * 0.25 : Math.PI * 0.75;
        const eA = this.facing > 0 ? -Math.PI * 0.65 : -Math.PI * 0.35;
        this.swingGraphics.lineStyle(8, trailColor, 0.7);
        this.swingGraphics.beginPath();
        this.swingGraphics.arc(arcX, arcY, 44, sA, eA, this.facing > 0);
        this.swingGraphics.strokePath();
        this.swingGraphics.lineStyle(3, 0xffffff, 0.9);
        this.swingGraphics.beginPath();
        this.swingGraphics.arc(arcX, arcY, 42, sA, eA, this.facing > 0);
        this.swingGraphics.strokePath();
      } else if (this.comboStep === 2) {
        // Overhead Smash: heavy double-ring arc
        const sA = this.facing > 0 ? -Math.PI * 0.75 : -Math.PI * 0.25;
        const eA = this.facing > 0 ? Math.PI * 0.45 : Math.PI * 0.55;
        this.swingGraphics.lineStyle(11, trailColor, 0.85);
        this.swingGraphics.beginPath();
        this.swingGraphics.arc(arcX, arcY, 48, sA, eA, this.facing < 0);
        this.swingGraphics.strokePath();
        this.swingGraphics.lineStyle(4, 0xf2c14e, 0.95);
        this.swingGraphics.beginPath();
        this.swingGraphics.arc(arcX, arcY, 44, sA, eA, this.facing < 0);
        this.swingGraphics.strokePath();
      } else {
        // Combo 0: Horizontal sweep
        const sA = this.facing > 0 ? -Math.PI * 0.42 : -Math.PI * 0.58;
        const eA = this.facing > 0 ? Math.PI * 0.35 : Math.PI * 1.35;
        this.swingGraphics.lineStyle(6, trailColor, 0.85);
        this.swingGraphics.beginPath();
        this.swingGraphics.arc(arcX, arcY, 38, sA, eA, this.facing < 0);
        this.swingGraphics.strokePath();
      }

      // Check hits against enemies
      if (this.scene.enemiesGroup) {
        [...this.scene.enemiesGroup.getChildren()].forEach(enemy => {
          if (!enemy.isDead && !this.swingHitEnemies.has(enemy)) {
            const enemyBounds = enemy.getBounds();
            if (Phaser.Geom.Intersects.RectangleToRectangle(hitRect, enemyBounds)) {
              this.swingHitEnemies.add(enemy);

              // Combo damage: Hit 1 = 1, Hit 2 (Uppercut) = 1.5, Hit 3 (Smash) = 2.5 + Forge hammerDamage
              const wasFrozen = enemy.freezeTimer > 0;
              const isShatter = wasFrozen && (this.comboStep === 2 || rune === 'stone');
              let baseDamage = (this.comboStep === 2 ? 2.5 : (this.comboStep === 1 ? 1.5 : 1)) + (this.hammerDamageBonus || 0);
              if (isStorm) baseDamage += 1;
              if (isShatter) baseDamage += 2;

              this.addFury(1);
              enemy.takeDamage(baseDamage, this.x);
              if (isShatter) {
                enemy.freezeTimer = 0;
                this.scene.fx.burst(enemy.x, enemy.y, 16, [0xaef2ff, 0xffffff, 0x7fd4ff], 220, 420, 0);
                this.scene.fx.showTextPopup?.(enemy.x, enemy.y - 28, 'SHATTER!', '#aef2ff');
                audio.playSfx('break');
              }
              if (!enemy.isDead) {
                this.applyElementalRune(enemy, this.comboStep === 2);
              }
              this.addThunderMeter(14);

              // Combo juggles
              if (!enemy.isDead && enemy.body && !enemy.isBoss) {
                if (this.comboStep === 1) {
                  enemy.body.setVelocityY(-360);
                } else if (this.comboStep === 2) {
                  enemy.body.setVelocityY(420);
                  this.scene.fx.burst(enemy.x, enemy.y + 20, 10, [trailColor, 0xffffff], 140, 300, 0);
                }
              }

              this.scene.fx.hitStop(this.comboStep === 2 ? 70 : 45);
              this.scene.fx.shake(this.comboStep === 2 ? 0.012 : 0.007, 140);
              audio.playSfx('hit', { pitchMult: this.getPitchMult() });
            }
          }
        });
      }

      // Check hits against breakable crates
      if (this.scene.cratesGroup) {
        [...this.scene.cratesGroup.getChildren()].forEach(crate => {
          if (!crate.broken && !this.swingHitObjects.has(crate)) {
            if (Phaser.Geom.Intersects.RectangleToRectangle(hitRect, crate.getBounds())) {
              this.swingHitObjects.add(crate);
              crate.smash(isStorm || rune === 'stone');
            }
          }
        });
      }

      // Check hits against decorative urns
      if (this.scene.urnsGroup) {
        [...this.scene.urnsGroup.getChildren()].forEach(urn => {
          if (!urn.broken && !this.swingHitObjects.has(urn)) {
            if (Phaser.Geom.Intersects.RectangleToRectangle(hitRect, urn.getBounds())) {
              this.swingHitObjects.add(urn);
              urn.smash();
            }
          }
        });
      }

      // Stone Rune cracks secret blocks on melee contact
      if (rune === 'stone' && this.scene.crackedBlocksGroup) {
        [...this.scene.crackedBlocksGroup.getChildren()].forEach(block => {
          if (block.active && Phaser.Geom.Intersects.RectangleToRectangle(hitRect, block.getBounds())) {
            block.smash();
          }
        });
      }

      // Destroy enemy fireballs & smash incoming arrows
      if (this.scene.fireballsGroup) {
        [...this.scene.fireballsGroup.getChildren()].forEach(fb => {
          if (!fb.isDead && Phaser.Geom.Intersects.RectangleToRectangle(hitRect, fb.getBounds())) {
            fb.smash();
          }
        });
      }

      if (this.scene.arrowsGroup) {
        [...this.scene.arrowsGroup.getChildren()].forEach(arr => {
          if (arr.active && Phaser.Geom.Intersects.RectangleToRectangle(hitRect, arr.getBounds())) {
            audio.playSfx('hit');
            this.scene.fx.burst(arr.x, arr.y, 6, [0x7fd4ff, 0xffffff], 90, 220, 0);
            arr.destroy();
          }
        });
      }
    }

    if (this.swingTimer <= 0) {
      this.isSwinging = false;
      this.swingGraphics.clear();
    }
  }

  applyElementalRune(enemy, isHeavyHit = false) {
    if (!enemy || enemy.isDead) return;
    const rune = this.currentRune;
    const isStorm = this.stormTimer > 0;

    if (rune === 'storm' || isStorm) {
      this.scene.triggerChainLightning(enemy);
    } else if (rune === 'frost') {
      if (enemy.freeze) {
        enemy.freeze(3.5);
      } else {
        enemy.setTint(0xaef2ff);
        if (enemy.body && !enemy.isBoss) enemy.body.setVelocity(0, 0);
      }
      this.scene.fx.burst(enemy.x, enemy.y, 8, [0xaef2ff, 0xffffff], 90, 240, 0);
    } else if (rune === 'ember') {
      if (enemy.burn) enemy.burn(3);
      this.scene.fx.burst(enemy.x, enemy.y, 12, [0xff5500, 0xf2c14e], 160, 320, 0);
    } else if (rune === 'stone') {
      if (enemy.breakGuard) {
        enemy.breakGuard(1.5);
      }
      if (enemy.body && !enemy.isBoss) {
        const kDir = Math.sign(enemy.x - this.x) || this.facing;
        enemy.body.setVelocityX(kDir * 420);
        enemy.body.setVelocityY(-140);
      }
      this.scene.fx.burst(enemy.x, enemy.y, 10, [0xcca677, 0x8a7256], 150, 280, 0);
    }
  }

  takeHit(damage = 1, sourceX = 0, allowParry = true) {
    if (this.heroDead) return;

    // PARRY DEFLECTION: If in active parry window, completely block and counter!
    if (allowParry && this.isParrying && this.parryTimer > 0) {
      this.parrySuccess(sourceX);
      return;
    }

    // If shielded with Aegis, immune to damage!
    if (this.shieldTimer > 0) {
      audio.playSfx('hit');
      this.scene.fx.burst(this.x, this.y, 10, [0x9ef0e0, 0xffffff], 180, 300, 0);
      return;
    }

    if (this.invulnerableTimer > 0 || this.hp <= 0) return;

    this.hp -= damage;
    this.furyStreak = 0;
    this.furyTimer = 0;
    this.invulnerableTimer = 1.1; // 1.1s invulnerability
    audio.playSfx('hurt');
    triggerHaptic(50);

    this.scene.fx.shake(0.015, 250);
    this.scene.fx.burst(this.x, this.y, 12, [0xff5a5a, 0xffffff], 200, 400, 600);

    // Knockback
    const knockDir = sourceX ? Math.sign(this.x - sourceX) : -this.facing;
    this.setVelocity(knockDir * 280, -380);

    if (this.hp <= 0) {
      this.die();
    }
  }

  parrySuccess(sourceX = 0) {
    this.isParrying = false;
    this.parryAura.setVisible(false);
    this.invulnerableTimer = 0.45; // brief invulnerability
    this.addFury(3);

    audio.playSfx('power');
    this.scene.fx.hitStop(90);
    this.scene.fx.shake(0.015, 200);
    this.scene.fx.flashScreen(0xf2c14e, 90);

    // Golden parry counter-shockwave
    const shock = this.scene.add.circle(this.x, this.y, 20, 0xf2c14e, 0.7).setDepth(29);
    this.scene.tweens.add({
      targets: shock,
      scale: 4.5,
      alpha: 0,
      duration: 250,
      onComplete: () => { if (shock.active) shock.destroy(); }
    });

    const hud = this.scene.scene.get('HUDScene');
    hud?.showToast('🛡️ PERFECT PARRY! Foes Stunned!', 900);

    // Stun and damage nearby enemies
    if (this.scene.enemiesGroup) {
      [...this.scene.enemiesGroup.getChildren()].forEach(enemy => {
        if (!enemy.isDead && Phaser.Math.Distance.Between(this.x, this.y, enemy.x, enemy.y) < 130) {
          enemy.takeDamage(3, this.x, true);
          if (!enemy.isDead && enemy.body && !enemy.isBoss) {
            const kDir = Math.sign(enemy.x - this.x) || this.facing;
            enemy.body.setVelocity(kDir * 320, -180);
          }
          if (!enemy.isDead && enemy.freeze) enemy.freeze(1.8);
          this.scene.fx.burst(enemy.x, enemy.y, 10, [0xf2c14e, 0xffffff], 160, 320, 0);
        }
      });
    }
  }

  fallIntoPit() {
    if (this.heroDead) return;
    this.hp -= 1;
    this.furyStreak = 0;
    this.furyTimer = 0;
    audio.playSfx('hurt');
    this.scene.fx.shake(0.018, 300);

    if (this.hp <= 0) {
      this.die();
      return;
    }

    // Auto checkpoint respawn
    this.setPosition(this.safeCheckpoint.x, this.safeCheckpoint.y - 10);
    this.setVelocity(0, 0);
    this.invulnerableTimer = 1.6;

    const hud = this.scene.scene.get('HUDScene');
    hud?.showToast('Careful at the edge! Respawned at safe ground.');
  }

  die() {
    if (this.heroDead) return;
    this.heroDead = true;
    this.hp = 0;
    this.cancelSwing();
    this.chargeRingGraphics.clear();
    this.setVelocity(0, 0);
    this.body.setAllowGravity(false);
    this.anims.play('hero_anim_death', true);
    audio.playSfx('die');
    this.scene.fx.burst(this.x, this.y, 28, [0x7fd4ff, 0xffffff, 0xa8323b], 350, 900, 600);
    this.scene.onHeroDeath();
  }

  startGroundSlam() {
    this.cancelSwing();
    this.isSlamming = true;
    this.slamHitEnemies.clear();
    this.setVelocityX(0);
    this.setVelocityY(880);
    audio.playSfx('swing');
  }

  performGroundSlamImpact(isJumpHeld = false) {
    this.isSlamming = false;
    this.slamGraphics.clear();
    audio.playSfx('break');

    this.scene.fx.shake(0.02, 350);
    this.scene.fx.burst(this.x, this.y + 36, 24, [0x7fd4ff, 0xf2c14e, 0xffffff], 280, 500, -250);

    // Thunder Leap: If jump is held during impact, launch hero high!
    if (isJumpHeld) {
      this.setVelocityY(-960);
      audio.playSfx('power');
      this.scene.fx.burst(this.x, this.y, 16, [0x7fd4ff, 0xffffff], 220, 480, 0);
      const hud = this.scene.scene.get('HUDScene');
      hud?.showToast('⚡ THUNDER LEAP!', 700);
    }

    // Shockwave rectangle: covers both left and right (width 200, height 50)
    const shockRect = new Phaser.Geom.Rectangle(this.x - 100, this.y - 10, 200, 50);

    // Shockwave ring visual
    const shockCircle = this.scene.add.circle(this.x, this.y + 32, 12, 0x7fd4ff, 0.6).setDepth(23);
    this.scene.tweens.add({
      targets: shockCircle,
      scaleX: 7.5,
      scaleY: 1.5,
      alpha: 0,
      duration: 300,
      ease: 'Quad.easeOut',
      onComplete: () => { if (shockCircle.active) shockCircle.destroy(); }
    });

    // Damage enemies in shockwave (bypasses frontal shields!)
    if (this.scene.enemiesGroup) {
      [...this.scene.enemiesGroup.getChildren()].forEach(enemy => {
        if (!enemy.isDead && !this.slamHitEnemies.has(enemy)) {
          if (Phaser.Geom.Intersects.RectangleToRectangle(shockRect, enemy.getBounds())) {
            this.slamHitEnemies.add(enemy);
            const wasFrozen = enemy.freezeTimer > 0;
            this.addFury(1);
            enemy.takeDamage(3 + (this.hammerDamageBonus || 0) + (wasFrozen ? 2 : 0), this.x, true); // true = isSlam
            if (wasFrozen) {
              enemy.freezeTimer = 0;
              this.scene.fx.burst(enemy.x, enemy.y, 16, [0xaef2ff, 0xffffff, 0x7fd4ff], 220, 420, 0);
              this.scene.fx.showTextPopup?.(enemy.x, enemy.y - 28, 'SHATTER!', '#aef2ff');
            }
            if (!enemy.isDead) {
              this.applyElementalRune(enemy, true);
            }
            this.addThunderMeter(18);
          }
        }
      });
    }

    // Break cracked floors & secret walls
    if (this.scene.crackedBlocksGroup) {
      [...this.scene.crackedBlocksGroup.getChildren()].forEach(block => {
        if (block.active && Phaser.Geom.Intersects.RectangleToRectangle(shockRect, block.getBounds())) {
          block.smash();
        }
      });
    }

    // Smash nearby crates and urns
    if (this.scene.cratesGroup) {
      [...this.scene.cratesGroup.getChildren()].forEach(crate => {
        if (!crate.broken && Phaser.Geom.Intersects.RectangleToRectangle(shockRect, crate.getBounds())) {
          crate.smash(true);
        }
      });
    }

    if (this.scene.urnsGroup) {
      [...this.scene.urnsGroup.getChildren()].forEach(urn => {
        if (!urn.broken && Phaser.Geom.Intersects.RectangleToRectangle(shockRect, urn.getBounds())) {
          urn.smash();
        }
      });
    }
  }

  addThunderMeter(amount) {
    const prev = this.thunderMeter;
    const boosted = amount * this.getFuryMultiplier();
    this.thunderMeter = Phaser.Math.Clamp(this.thunderMeter + boosted, 0, 100);
    if (prev < 100 && this.thunderMeter >= 100) {
      audio.playSfx('power');
      this.scene.fx.flashWhite(this);
      const hud = this.scene.scene.get('HUDScene');
      hud?.showToast('⚡ STORMFALL READY! Press [L] or tap Stormfall!');
    }
  }

  useThunderStrike() {
    this.thunderMeter = 0;
    audio.playSfx('power');

    // STORMFALL: 1.2s spectacular screen-clearing lightning sequence
    this.scene.fx.flashScreen(0xffffff, 120);
    this.scene.fx.shake(0.03, 600);

    const hud = this.scene.scene.get('HUDScene');
    hud?.showToast('⚡ STORMFALL! WRATH OF THE STORM-SMITH!', 1400);

    // Slow-motion 0.35x sequence
    const scene = this.scene;
    scene.physics.world.timeScale = 0.35;
    scene.time.delayedCall(1200, () => {
      if (scene?.physics?.world) {
        scene.physics.world.timeScale = 1.0;
      }
    });

    // Strike all active enemies on the screen!
    if (scene.enemiesGroup) {
      const cam = scene.cameras.main;
      const camView = cam.worldView;

      [...scene.enemiesGroup.getChildren()].forEach((enemy, idx) => {
        if (!enemy.isDead && Phaser.Geom.Intersects.RectangleToRectangle(camView, enemy.getBounds())) {
          scene.time.delayedCall(idx * 80, () => {
            if (!scene || !scene.sys?.isActive() || !enemy.active || enemy.isDead) return;
            // Lightning bolt visual down from sky
            const bolt = scene.add.graphics().setDepth(32);
            bolt.lineStyle(5, 0x7fd4ff, 1.0);
            bolt.beginPath();
            bolt.moveTo(enemy.x + (Math.random() - 0.5) * 30, camView.y);
            bolt.lineTo(enemy.x, enemy.y);
            bolt.strokePath();

            // Inner white core
            bolt.lineStyle(2, 0xffffff, 1.0);
            bolt.strokePath();

            scene.time.delayedCall(180, () => { if (bolt.active) bolt.destroy(); });
            audio.playSfx('break');
            scene.fx.burst(enemy.x, enemy.y, 20, [0x7fd4ff, 0xffffff, 0xf2c14e], 250, 500, 0);
            enemy.takeDamage(8, enemy.x, true);
          });
        }
      });
    }
  }

  destroy(fromScene) {
    if (this.shieldAura) this.shieldAura.destroy();
    if (this.parryAura) this.parryAura.destroy();
    if (this.swingGraphics) this.swingGraphics.destroy();
    if (this.slamGraphics) this.slamGraphics.destroy();
    if (this.chargeRingGraphics) this.chargeRingGraphics.destroy();
    if (this.hammer) this.hammer.destroy();
    super.destroy(fromScene);
  }
}
