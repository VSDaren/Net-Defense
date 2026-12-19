import Phaser from 'phaser';

export class ViewportClip {
  private readonly target: Phaser.GameObjects.Container;
  private readonly maskGfx: Phaser.GameObjects.Graphics;
  private readonly isWebGL: boolean;
  private maskFilter: Phaser.Filters.Mask | null = null;

  constructor(scene: Phaser.Scene, target: Phaser.GameObjects.Container) {
    this.target = target;
    this.maskGfx = scene.make.graphics({ x: 0, y: 0 }, false);
    this.isWebGL = scene.renderer.type === Phaser.WEBGL;
    if (this.isWebGL) {
      target.enableFilters();
      this.maskFilter = target.filters?.external.addMask(this.maskGfx, false, scene.cameras.main, 'world') ?? null;
    } else {
      target.setMask(this.maskGfx.createGeometryMask());
    }
  }

  public setRect(x: number, y: number, width: number, height: number): void {
    const w = Math.max(1, Math.round(width));
    const h = Math.max(1, Math.round(height));
    this.maskGfx.clear().fillStyle(0xffffff, 1).fillRect(Math.round(x), Math.round(y), w, h);
    if (this.maskFilter) {
      this.maskFilter.needsUpdate = true;
    }
  }

  public destroy(): void {
    if (this.isWebGL && this.maskFilter && this.target.filters) {
      this.target.filters.external.remove(this.maskFilter, true);
    } else if (!this.isWebGL && this.target.active) {
      this.target.clearMask(false);
    }
    this.maskFilter = null;
    this.maskGfx.destroy();
  }
}
