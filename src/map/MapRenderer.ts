import Phaser from 'phaser';
import { NEON_PALETTE } from '../config/gameConfig.ts';
import { PHASE_1_MAP, type MapBounds, type PhaseMapConfig, type Point2D, type SocketCoord } from '../config/mapPhases.ts';

export class MapRenderer {
  private readonly scene: Phaser.Scene;
  private readonly gridTile: Phaser.GameObjects.TileSprite;
  private readonly busGraphics: Phaser.GameObjects.Graphics;
  private readonly pulseGraphics: Phaser.GameObjects.Graphics;
  private pulseOffset = 0;

  constructor(scene: Phaser.Scene, initialMap: PhaseMapConfig = PHASE_1_MAP, showStaticGrid = true) {
    this.scene = scene;
    this.ensureGridTexture();
    this.gridTile = scene.add.tileSprite(640, 400, 4800, 3200, 'cyber_grid_tile').setTileScale(0.5, 0.5).setDepth(-11).setVisible(showStaticGrid).disableInteractive();
    this.updateGridCoverage(initialMap.bounds);
    this.busGraphics = scene.add.graphics().setDepth(1);
    this.pulseGraphics = scene.add.graphics().setDepth(2);
    initialMap.routes.forEach((route, idx) => {
      const wan = initialMap.wanPorts[idx] ?? route[0];
      const label = initialMap.wanLabels[idx] ?? `PORT WAN ${idx + 1}`;
      this.drawDataBusRoute(route, wan, label, idx === 0);
    });
  }

  public createSocket(sock: SocketCoord, animateIn: boolean): Phaser.GameObjects.Container {
    const container = this.scene.add.container(sock.x, sock.y).setDepth(5);
    const gfx = this.scene.add.graphics();
    gfx.fillStyle(NEON_PALETTE.surface, 0.85).fillCircle(0, 0, 26);
    gfx.lineStyle(2, NEON_PALETTE.cyan, 0.55).strokeCircle(0, 0, 26);
    gfx.lineStyle(2, NEON_PALETTE.cyan, 0.8).lineBetween(-8, 0, 8, 0).lineBetween(0, -8, 0, 8);
    container.add(gfx);
    if (animateIn) {
      container.setScale(0.2).setAlpha(0);
      this.scene.tweens.add({ targets: container, scale: 1, alpha: 1, duration: 550, ease: 'Back.easeOut' });
    }
    return container;
  }

  public animateBranchExpansion(
    branch: readonly Point2D[],
    wan: Point2D,
    label: string,
    bounds: MapBounds,
    instant = false,
  ): void {
    this.updateGridCoverage(bounds);
    if (instant) {
      this.drawDataBusRoute(branch, wan, label, false);
      return;
    }
    const animGfx = this.scene.add.graphics().setDepth(2);
    const state = { t: 0 };
    this.scene.tweens.add({
      targets: state,
      t: 1,
      duration: 900,
      ease: 'Cubic.easeOut',
      onUpdate: () => {
        animGfx.clear();
        this.strokePolyline(animGfx, this.slicePolyline(branch, state.t), 6, NEON_PALETTE.cyan, 0.9);
      },
      onComplete: () => {
        animGfx.destroy();
        this.drawDataBusRoute(branch, wan, label, false);
      },
    });
  }

  public flashBlackout(durationMs = 550): void {
    this.scene.tweens.killTweensOf(this.gridTile);
    this.gridTile.setAlpha(0.08);
    this.scene.tweens.add({ targets: this.gridTile, alpha: 1, duration: durationMs, ease: 'Quad.easeIn' });
  }

  public updateGridCoverage(bounds: MapBounds): void {
    const cx = Math.round((bounds.minX + bounds.maxX) / 128) * 64;
    const cy = Math.round((bounds.minY + bounds.maxY) / 128) * 64;
    const w = Math.max(4800, Math.ceil((bounds.maxX - bounds.minX + 4200) / 64) * 64);
    const h = Math.max(3200, Math.ceil((bounds.maxY - bounds.minY + 3200) / 64) * 64);
    this.gridTile.setPosition(cx, cy).setSize(w, h);
  }

  public animateBusPulses(delta: number, routes: readonly (readonly Point2D[])[]): void {
    this.pulseOffset = (this.pulseOffset + delta * 0.08) % 90;
    const g = this.pulseGraphics;
    g.clear().fillStyle(NEON_PALETTE.cyan, 0.7);
    for (const pts of routes) {
      for (let i = 0; i < pts.length - 1; i += 1) {
        const a = pts[i];
        const b = pts[i + 1];
        const len = Math.hypot(b.x - a.x, b.y - a.y);
        for (let d = this.pulseOffset; d < len; d += 90) {
          const t = d / len;
          g.fillCircle(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, 3);
        }
      }
    }
  }

  private ensureGridTexture(): void {
    if (this.scene.textures.exists('cyber_grid_tile')) { return; }
    const g = this.scene.make.graphics({ x: 0, y: 0 }, false);
    g.fillStyle(NEON_PALETTE.background, 1).fillRect(0, 0, 128, 128);
    g.lineStyle(2, NEON_PALETTE.gridLine, 0.55).lineBetween(0, 0, 128, 0).lineBetween(0, 0, 0, 128);
    g.generateTexture('cyber_grid_tile', 128, 128);
    this.scene.textures.get('cyber_grid_tile').setFilter(Phaser.Textures.FilterMode.LINEAR);
    g.destroy();
  }

  private drawDataBusRoute(pts: readonly Point2D[], wan: Point2D, label: string, drawCore: boolean): void {
    const g = this.busGraphics;
    this.strokePolyline(g, pts, 32, NEON_PALETTE.surface, 0.9);
    this.strokePolyline(g, pts, 10, NEON_PALETTE.cyan, 0.2);
    this.strokePolyline(g, pts, 2.5, NEON_PALETTE.cyan, 0.85);
    g.fillStyle(NEON_PALETTE.surface, 1).fillCircle(wan.x, wan.y, 28);
    g.lineStyle(3, NEON_PALETTE.orange, 1).strokeCircle(wan.x, wan.y, 28);
    const style = { fontFamily: 'monospace', fontSize: '12px', fontStyle: 'bold' };
    this.scene.add.text(wan.x, wan.y + 40, label, { ...style, color: '#ff7b00' }).setOrigin(0.5).setDepth(3);
    if (drawCore) {
      const core = PHASE_1_MAP.coreServer;
      g.fillStyle(NEON_PALETTE.surface, 1).fillCircle(core.x, core.y, 32);
      g.lineStyle(4, NEON_PALETTE.cyan, 1).strokeCircle(core.x, core.y, 32);
      this.scene.add.text(core.x, core.y + 44, 'CORE SERVER', { ...style, color: '#00f0ff' }).setOrigin(0.5).setDepth(3);
    }
  }

  private strokePolyline(g: Phaser.GameObjects.Graphics, pts: readonly Point2D[], w: number, c: number, a: number): void {
    if (pts.length < 2) {
      return;
    }
    g.lineStyle(w, c, a).beginPath().moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i += 1) {
      g.lineTo(pts[i].x, pts[i].y);
    }
    g.strokePath();
  }

  private slicePolyline(pts: readonly Point2D[], progress: number): Point2D[] {
    if (pts.length < 2) {
      return [...pts];
    }
    const segs = pts.slice(0, -1).map((a, i) => Math.hypot(pts[i + 1].x - a.x, pts[i + 1].y - a.y));
    let rem = segs.reduce((acc, v) => acc + v, 0) * progress;
    const out: Point2D[] = [pts[0]];
    for (let i = 0; i < segs.length && rem > 0; i += 1) {
      const a = pts[i];
      const b = pts[i + 1];
      if (rem >= segs[i]) {
        out.push(b);
        rem -= segs[i];
      } else {
        const r = rem / segs[i];
        out.push({ x: a.x + (b.x - a.x) * r, y: a.y + (b.y - a.y) * r });
        rem = 0;
      }
    }
    return out;
  }
}
