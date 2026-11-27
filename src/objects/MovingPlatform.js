const PLANK_TEXTURE_MAP = {
  forest: 'tile_forest_plank',
  castle: 'tile_castle_plank',
  fortress: 'tile_fortress_plank',
  frost: 'tile_frost_plank',
  storm: 'tile_storm_plank'
};

/**
 * MovingPlatform
 * Smooth oscillating one-way wooden or stone ledge moving between two waypoints.
 * The hero rides on top seamlessly.
 */
export class MovingPlatform extends Phaser.Physics.Arcade.Sprite {
  constructor(scene, startX, startY, endX, endY, speed = 60, theme = 'forest') {
    const tex = PLANK_TEXTURE_MAP[theme] || 'tile_forest_plank';
    super(scene, startX, startY, tex);
    this.scene = scene;

    this.startX = startX;
    this.startY = startY;
    this.endX = endX;
    this.endY = endY;
    this.minX = Math.min(startX, endX);
    this.maxX = Math.max(startX, endX);
    this.minY = Math.min(startY, endY);
    this.maxY = Math.max(startY, endY);
    this.speed = speed;
    this.dirX = endX >= startX ? 1 : -1;
    this.dirY = endY >= startY ? 1 : -1;
    this.prevX = startX;
    this.prevY = startY;
    this.deltaX = 0;
    this.deltaY = 0;

    scene.add.existing(this);
    scene.physics.add.existing(this);

    this.body.setAllowGravity(false);
    this.body.setImmovable(true);
    this.body.checkCollision.down = false;
    this.body.checkCollision.left = false;
    this.body.checkCollision.right = false;

    this.setDisplaySize(80, 16);
    this.body.setSize(80, 16);
    this.setDepth(14);

    // Kick off initial velocity
    if (this.startX !== this.endX) {
      this.body.setVelocity(this.dirX * this.speed, 0);
    } else if (this.startY !== this.endY) {
      this.body.setVelocity(0, this.dirY * this.speed);
    }
  }

  update(time, delta) {
    this.deltaX = this.x - this.prevX;
    this.deltaY = this.y - this.prevY;
    this.prevX = this.x;
    this.prevY = this.y;

    const isHorizontal = this.startX !== this.endX;
    if (isHorizontal) {
      if (this.dirX > 0 && this.x >= this.maxX) {
        this.x = this.maxX;
        this.dirX = -1;
      } else if (this.dirX < 0 && this.x <= this.minX) {
        this.x = this.minX;
        this.dirX = 1;
      }
      this.body.setVelocity(this.dirX * this.speed, 0);
    } else if (this.startY !== this.endY) {
      if (this.dirY > 0 && this.y >= this.maxY) {
        this.y = this.maxY;
        this.dirY = -1;
      } else if (this.dirY < 0 && this.y <= this.minY) {
        this.y = this.minY;
        this.dirY = 1;
      }
      this.body.setVelocity(0, this.dirY * this.speed);
    }
  }
}

/**
 * CrumblingPlatform
 * Shakes and crumbles 0.7s after the player stands on it, then respawns after 3s.
 */
export class CrumblingPlatform extends Phaser.Physics.Arcade.Sprite {
  constructor(scene, x, y, theme = 'forest') {
    const tex = PLANK_TEXTURE_MAP[theme] || 'tile_forest_plank';
    super(scene, x, y, tex);
    this.scene = scene;
    this.origX = x;
    this.origY = y;
    this.isCrumbling = false;
    this.isCollapsed = false;

    scene.add.existing(this);
    scene.physics.add.existing(this, true); // Static body

    this.body.checkCollision.down = false;
    this.body.checkCollision.left = false;
    this.body.checkCollision.right = false;

    this.setDisplaySize(70, 16);
    this.refreshBody();
    this.setDepth(14);
  }

  stepOn() {
    if (this.isCrumbling || this.isCollapsed) return;
    this.isCrumbling = true;

    // Shake warning
    const scene = this.scene;
    scene.tweens.add({
      targets: this,
      x: { from: this.origX - 3, to: this.origX + 3 },
      duration: 50,
      repeat: 12,
      yoyo: true,
      onComplete: () => {
        if (scene && scene.sys?.isActive() && this.active) {
          this.collapse();
        }
      }
    });
  }

  collapse() {
    if (!this.scene || !this.scene.sys?.isActive()) return;
    this.isCollapsed = true;
    this.disableBody(true, true);
    this.scene.fx.burst(this.origX, this.origY, 10, [0x8a929e, 0x5a626e, 0xffffff], 140, 300, 200);

    // Respawn after 3.2s
    const scene = this.scene;
    scene.time.delayedCall(3200, () => {
      if (!scene || !scene.sys?.isActive() || !this.scene) return;
      this.enableBody(true, this.origX, this.origY, true, true);
      this.body.checkCollision.down = false;
      this.body.checkCollision.left = false;
      this.body.checkCollision.right = false;
      this.refreshBody();
      this.setAlpha(0);
      scene.tweens.add({
        targets: this,
        alpha: 1,
        duration: 250
      });
      this.isCrumbling = false;
      this.isCollapsed = false;
    });
  }
}
