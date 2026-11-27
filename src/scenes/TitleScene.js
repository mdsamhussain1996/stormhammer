import { audio } from '../systems/Audio.js';
import { SaveSystem } from '../systems/Save.js';

/**
 * TitleScene
 * Atmospheric main menu with animated realm preview, controls legend, power-up chips,
 * and Begin / Continue options.
 */
export class TitleScene extends Phaser.Scene {
  constructor() {
    super('TitleScene');
  }

  create() {
    const W = this.scale.width;
    const H = this.scale.height;

    // Background 5-layer Parallax preview
    this.add.image(0, 0, 'bg_sky_forest').setOrigin(0, 0).setDisplaySize(W, H);
    this.bgL1 = this.add.tileSprite(0, 0, W * 2, H, 'bg_l1_forest').setOrigin(0, 0);
    this.bgL2 = this.add.tileSprite(0, 0, W * 2, H, 'bg_l2_forest').setOrigin(0, 0);
    this.bgL3 = this.add.tileSprite(0, 0, W * 2, H, 'bg_l3_forest').setOrigin(0, 0);

    // Hero silhouette on high cliff in left foreground
    const cliff = this.add.graphics();
    cliff.fillStyle(0x0e131b, 0.95);
    cliff.beginPath();
    cliff.moveTo(0, H);
    cliff.lineTo(0, H - 180);
    cliff.lineTo(90, H - 170);
    cliff.lineTo(130, H);
    cliff.closePath();
    cliff.fill();

    // Standing hero sprite on cliff
    this.titleHero = this.add.sprite(55, H - 170, 'hero_sheet', 0).setOrigin(0.5, 1).setScale(1.1);
    this.titleHero.anims.play('hero_anim_idle', true);

    // Foreground silhouette
    if (this.textures.exists('bg_fg_forest')) {
      this.bgFG = this.add.tileSprite(0, 0, W * 2, H, 'bg_fg_forest').setOrigin(0, 0).setDepth(20);
    }

    // Lightning graphics on title screen
    this.titleLightning = this.add.graphics().setDepth(25);

    // Dark vignette overlay
    const overlay = this.add.graphics();
    overlay.fillStyle(0x090c10, 0.65);
    overlay.fillRect(0, 0, W, H);

    // Periodic lightning flash revealing the logo dramatically
    this.time.addEvent({
      delay: 4500,
      loop: true,
      callback: () => {
        this.titleLightning.clear();
        this.titleLightning.lineStyle(4, 0x7fd4ff, 0.9);
        this.titleLightning.beginPath();
        this.titleLightning.moveTo(W / 2 + 80, 0);
        this.titleLightning.lineTo(W / 2 + 50, 45);
        this.titleLightning.lineTo(W / 2 + 90, 85);
        this.titleLightning.lineTo(W / 2 + 30, 140);
        this.titleLightning.strokePath();

        const flash = this.add.rectangle(0, 0, W, H, 0x7fd4ff, 0.35).setOrigin(0, 0).setDepth(30);
        this.time.delayedCall(70, () => {
          flash.destroy();
          this.titleLightning.clear();
        });
      }
    });

    // Title Card
    this.add.text(W / 2, 42, 'FIVE REALMS · FIVE HIDDEN KEYS', {
      fontFamily: "'Alegreya Sans SC', sans-serif",
      fontSize: '14px',
      color: '#7fd4ff',
      fontStyle: 'bold',
      letterSpacing: 4
    }).setOrigin(0.5);

    const title = this.add.text(W / 2, 82, 'STORMHAMMER', {
      fontFamily: "'Pirata One', Georgia, serif",
      fontSize: '64px',
      color: '#ece6d6',
      stroke: '#000000',
      strokeThickness: 5
    }).setOrigin(0.5);

    this.tweens.add({
      targets: title,
      scale: 1.03,
      yoyo: true,
      repeat: -1,
      duration: 1800,
      ease: 'Sine.easeInOut'
    });

    this.add.text(W / 2, 122, 'Each realm hides its key inside one crate. Smash crates for power, defeat foes, and breach the gate.', {
      fontFamily: "'Alegreya Sans SC', sans-serif",
      fontSize: '14px',
      color: '#cfd5de',
      align: 'center'
    }).setOrigin(0.5);

    // --- Controls Box ---
    const isTouchDevice = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
    const boxY = 146;
    const boxH = isTouchDevice ? 116 : 94;

    const ctrlBg = this.add.graphics();
    ctrlBg.fillStyle(0x141a24, 0.8);
    ctrlBg.fillRoundedRect(W / 2 - 270, boxY, 540, boxH, 8);
    ctrlBg.lineStyle(1.5, 0x2a3342, 0.8);
    ctrlBg.strokeRoundedRect(W / 2 - 270, boxY, 540, boxH, 8);

    const controls = [
      ['Move', '← → / A D'],
      ['Jump', '↑ / W / Space'],
      ['Swing Hammer', 'J / Z'],
      ['Throw Hammer', 'K / X'],
      ['Drop through planks', '↓ + Jump'],
      ['Pause', 'P / Esc']
    ];

    controls.forEach(([action, key], idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const x = W / 2 - 250 + col * 260;
      const y = boxY + 14 + row * 26;

      this.add.text(x, y, action, {
        fontFamily: "'Alegreya Sans SC', sans-serif",
        fontSize: '14px',
        color: '#98a0ae'
      });

      this.add.text(x + 230, y, key, {
        fontFamily: "'Alegreya Sans SC', sans-serif",
        fontSize: '14px',
        color: '#ece6d6',
        fontStyle: 'bold'
      }).setOrigin(1, 0);
    });

    if (isTouchDevice) {
      this.add.text(W / 2, boxY + 102, 'Touch: ◀ ▶ move · ▼ slam · ▲ jump · ⚔ swing · 🔨 throw · ⚡ thunder · ‖ pause', {
        fontFamily: "'Alegreya Sans SC', sans-serif",
        fontSize: '12px',
        color: '#7fd4ff',
        fontStyle: 'bold'
      }).setOrigin(0.5);
    }

    // --- Power-ups Legend Chips ---
    const chipsY = boxY + boxH + 18;
    const chips = [
      { color: 0xff5a6a, label: 'Heart' },
      { color: 0x7fd4ff, label: 'Storm · chain lightning' },
      { color: 0xffffff, label: 'Wing Boots · double jump' },
      { color: 0x9ef0e0, label: 'Aegis · 8s shield' }
    ];

    let chipX = W / 2 - 240;
    chips.forEach(chip => {
      const dot = this.add.circle(chipX, chipsY, 4, chip.color);
      const txt = this.add.text(chipX + 10, chipsY, chip.label, {
        fontFamily: "'Alegreya Sans SC', sans-serif",
        fontSize: '13px',
        color: '#cfd5de'
      }).setOrigin(0, 0.5);
      chipX += txt.width + 28;
    });

    // --- Compact 5-Realm Select Row ---
    const highestRealm = Math.min(5, Math.max(1, SaveSystem.getHighestRealm()));
    this._starting = false;
    const startRealm = (r) => {
      if (this._starting) return;
      this._starting = true;
      audio.playSfx('catch');
      this.scene.start('GameScene', { realm: r });
    };

    const realmRowY = chipsY + 42;
    const cardW = 92;
    const cardGap = 10;
    const rowStartX = W / 2 - (5 * cardW + 4 * cardGap) / 2 + cardW / 2;

    for (let r = 1; r <= 5; r++) {
      const rx = rowStartX + (r - 1) * (cardW + cardGap);
      const unlocked = r <= highestRealm;
      const starData = SaveSystem.getRealmStars(r);
      const bestTime = SaveSystem.getBestTime(r);
      const starsStr = '★'.repeat(starData.stars || 0) + '☆'.repeat(3 - (starData.stars || 0));

      const cardGfx = this.add.graphics();
      cardGfx.fillStyle(unlocked ? 0x141a24 : 0x0d1016, unlocked ? 0.9 : 0.65);
      cardGfx.fillRoundedRect(rx - cardW / 2, realmRowY - 22, cardW, 44, 6);
      cardGfx.lineStyle(1.5, unlocked ? 0x7fd4ff : 0x2a3342, unlocked ? 0.75 : 0.45);
      cardGfx.strokeRoundedRect(rx - cardW / 2, realmRowY - 22, cardW, 44, 6);

      this.add.text(rx, realmRowY - 12, unlocked ? `REALM ${r}` : `🔒 R${r}`, {
        fontFamily: "'Alegreya Sans SC', sans-serif",
        fontSize: '12px',
        color: unlocked ? '#ece6d6' : '#555e6d',
        fontStyle: 'bold'
      }).setOrigin(0.5);

      this.add.text(rx, realmRowY + 2, starsStr, {
        fontSize: '11px',
        color: unlocked && starData.stars > 0 ? '#f2c14e' : '#4a5568'
      }).setOrigin(0.5);

      this.add.text(rx, realmRowY + 14, bestTime > 0 ? `${bestTime}s` : (unlocked ? 'OPEN' : 'LOCKED'), {
        fontFamily: "'Alegreya Sans SC', sans-serif",
        fontSize: '9px',
        color: bestTime > 0 ? '#7fd4ff' : '#6b7585',
        fontStyle: 'bold'
      }).setOrigin(0.5);

      if (unlocked) {
        const hit = this.add.rectangle(rx, realmRowY, cardW, 44).setInteractive({ useHandCursor: true });
        hit.on('pointerover', () => {
          cardGfx.clear();
          cardGfx.fillStyle(0x1c2838, 0.95);
          cardGfx.fillRoundedRect(rx - cardW / 2, realmRowY - 22, cardW, 44, 6);
          cardGfx.lineStyle(1.5, 0xf2c14e, 0.95);
          cardGfx.strokeRoundedRect(rx - cardW / 2, realmRowY - 22, cardW, 44, 6);
        });
        hit.on('pointerout', () => {
          cardGfx.clear();
          cardGfx.fillStyle(0x141a24, 0.9);
          cardGfx.fillRoundedRect(rx - cardW / 2, realmRowY - 22, cardW, 44, 6);
          cardGfx.lineStyle(1.5, 0x7fd4ff, 0.75);
          cardGfx.strokeRoundedRect(rx - cardW / 2, realmRowY - 22, cardW, 44, 6);
        });
        hit.on('pointerdown', () => startRealm(r));
      }
    }

    // --- Action Buttons ---
    const btnY = realmRowY + 56;

    if (highestRealm > 1) {
      // Continue Button
      this.createMenuButton(W / 2 - 110, btnY, `Continue (Realm ${highestRealm})`, () => {
        startRealm(highestRealm);
      });

      // New Game Button
      this.createMenuButton(W / 2 + 110, btnY, 'New Game', () => {
        startRealm(1);
      });
    } else {
      // Begin Button
      this.createMenuButton(W / 2, btnY, 'Begin Journey', () => {
        startRealm(1);
      });
    }

    // Portfolio Link Button
    const portBtn = this.add.text(W / 2, btnY + 46, '🌐 Creator Portfolio: mdsamhussain1996.github.io', {
      fontFamily: "'Alegreya Sans SC', sans-serif",
      fontSize: '14px',
      color: '#7fd4ff',
      fontStyle: 'bold'
    }).setOrigin(0.5).setInteractive({ useHandCursor: true });

    portBtn.on('pointerover', () => portBtn.setColor('#ffffff'));
    portBtn.on('pointerout', () => portBtn.setColor('#7fd4ff'));
    portBtn.on('pointerdown', () => {
      window.open('https://mdsamhussain1996.github.io/', '_blank');
    });

    // Play subtle forest BGM
    audio.playThemeBgm('forest');

    // Enter key shortcut continues highestRealm (one-shot guarded)
    this.input.keyboard.once('keydown-ENTER', () => {
      startRealm(highestRealm);
    });
  }

  createMenuButton(x, y, text, onClick) {
    const btnW = 200;
    const btnH = 46;

    const bg = this.add.graphics();
    bg.fillStyle(0x7fd4ff, 1.0);
    bg.fillRoundedRect(x - btnW / 2, y - btnH / 2, btnW, btnH, 8);

    const txt = this.add.text(x, y, text, {
      fontFamily: "'Alegreya Sans SC', sans-serif",
      fontSize: '20px',
      color: '#08131b',
      fontStyle: 'bold'
    }).setOrigin(0.5);

    const hitArea = this.add.rectangle(x, y, btnW, btnH)
      .setInteractive({ useHandCursor: true });

    hitArea.on('pointerover', () => {
      bg.clear();
      bg.fillStyle(0xacf0ff, 1.0);
      bg.fillRoundedRect(x - btnW / 2, y - btnH / 2, btnW, btnH, 8);
    });

    hitArea.on('pointerout', () => {
      bg.clear();
      bg.fillStyle(0x7fd4ff, 1.0);
      bg.fillRoundedRect(x - btnW / 2, y - btnH / 2, btnW, btnH, 8);
    });

    hitArea.on('pointerdown', onClick);
  }

  update(time, delta) {
    if (this.bgL1) this.bgL1.tilePositionX += 0.2;
    if (this.bgL2) this.bgL2.tilePositionX += 0.5;
  }
}
