import Phaser from 'phaser';
import { NEON_PALETTE } from '../config/gameConfig.ts';
import type { MapBounds } from '../config/mapPhases.ts';

export type BackgroundAlertState = 'NORMAL' | 'LOW_INTEGRITY' | 'BOSS';

interface GridPulse {
  x: number;
  y: number;
  horizontal: boolean;
  dir: 1 | -1;
  speed: number;
  length: number;
}

const ALERT_COLORS: Record<BackgroundAlertState, number> = {
  NORMAL: NEON_PALETTE.cyan,
  LOW_INTEGRITY: NEON_PALETTE.orange,
  BOSS: NEON_PALETTE.crimson,
};

const PCB_TILE_KEY = 'cyber_pcb_hex_tile';
const GRID_STEP = 64;

export class CyberBackground {
  private readonly scene: Phaser.Scene;
  private readonly gridTile: Phaser.GameObjects.TileSprite;
  private readonly pulseGfx: Phaser.GameObjects.Graphics;
  private readonly tintOverlay: Phaser.GameObjects.Graphics;

  private bounds: MapBounds = { minX: -640, maxX: 1920, minY: -400, maxY: 1200 };
  private area = { cx: 640, cy: 400, w: 4800, h: 3200 };
  private pulses: GridPulse[] = [];

  private alertState: BackgroundAlertState = 'NORMAL';
  private fromColor = Phaser.Display.Color.IntegerToColor(ALERT_COLORS.NORMAL);
  private currentColor = Phaser.Display.Color.IntegerToColor(ALERT_COLORS.NORMAL);
  private targetColor = Phaser.Display.Color.IntegerToColor(ALERT_COLORS.NORMAL);
  private colorBlend = 1;
  private bossPulseTime = 0;

  constructor(scene: Phaser.Scene, initialBounds?: MapBounds) {
    this.scene = scene;
    this.ensurePcbTexture();

    this.gridTile = scene.add.tileSprite(640, 400, 4800, 3200, PCB_TILE_KEY).setTileScale(0.5, 0.5).setDepth(-10).disableInteractive();
    this.pulseGfx = scene.add.graphics().setDepth(-9).disableInteractive();
    this.tintOverlay = scene.add.graphics().setDepth(-8).disableInteractive();

    if (initialBounds) {
      this.updateCoverage(initialBounds);
    } else {
      this.redrawTintOverlay(0.05);
    }
    this.seedPulses(24);
  }

  public setAlertState(state: BackgroundAlertState): void {
    if (this.alertState === state) {
      return;
    }
    this.alertState = state;
    this.fromColor = Phaser.Display.Color.IntegerToColor(this.currentColor.color);
    this.targetColor = Phaser.Display.Color.IntegerToColor(ALERT_COLORS[state]);
    this.colorBlend = 0;
  }

  public updateCoverage(bounds: MapBounds): void {
    this.bounds = bounds;
    const cx = Math.round((bounds.minX + bounds.maxX) / 128) * GRID_STEP;
    const cy = Math.round((bounds.minY + bounds.maxY) / 128) * GRID_STEP;
    const w = Math.max(4800, Math.ceil((bounds.maxX - bounds.minX + 4200) / GRID_STEP) * GRID_STEP);
    const h = Math.max(3200, Math.ceil((bounds.maxY - bounds.minY + 3200) / GRID_STEP) * GRID_STEP);
    this.area = { cx, cy, w, h };
    this.gridTile.setPosition(cx, cy).setSize(w, h);
    this.redrawTintOverlay(this.getOverlayAlpha());
  }

  public update(deltaMs: number): void {
    const dt = Math.min(deltaMs, 60) / 1000;
    if (this.colorBlend < 1) {
      this.colorBlend = Math.min(1, this.colorBlend + dt * 1.4);
      const c = Phaser.Display.Color.Interpolate.ColorWithColor(this.fromColor, this.targetColor, 100, this.colorBlend * 100);
      this.currentColor.setTo(Math.round(c.r), Math.round(c.g), Math.round(c.b));
    }

    this.bossPulseTime += dt * (this.alertState === 'BOSS' ? 4.2 : 1.5);
    const alpha = this.getOverlayAlpha();
    this.redrawTintOverlay(alpha);
    this.gridTile.setTint(this.mixWithWhite(this.currentColor.color, 0.45));

    const minX = this.area.cx - this.area.w / 2;
    const maxX = this.area.cx + this.area.w / 2;
    const minY = this.area.cy - this.area.h / 2;
    const maxY = this.area.cy + this.area.h / 2;
    const tintHex = this.currentColor.color;

    this.pulseGfx.clear();
    for (const p of this.pulses) {
      if (p.horizontal) {
        p.x += p.dir * p.speed * dt;
        if (p.x < minX - p.length || p.x > maxX + p.length) { this.respawnPulse(p); }
        const x2 = p.x - p.dir * p.length;
        this.pulseGfx.lineStyle(2.5, tintHex, 0.22).lineBetween(p.x, p.y, x2, p.y);
        this.pulseGfx.lineStyle(1.4, NEON_PALETTE.white, 0.65).lineBetween(p.x, p.y, p.x - p.dir * 16, p.y);
        this.pulseGfx.fillStyle(tintHex, 0.85).fillCircle(p.x, p.y, 2.6);
      } else {
        p.y += p.dir * p.speed * dt;
        if (p.y < minY - p.length || p.y > maxY + p.length) { this.respawnPulse(p); }
        const y2 = p.y - p.dir * p.length;
        this.pulseGfx.lineStyle(2.5, tintHex, 0.22).lineBetween(p.x, p.y, p.x, y2);
        this.pulseGfx.lineStyle(1.4, NEON_PALETTE.white, 0.65).lineBetween(p.x, p.y, p.x, p.y - p.dir * 16);
        this.pulseGfx.fillStyle(tintHex, 0.85).fillCircle(p.x, p.y, 2.6);
      }
    }
  }

  public flashBlackout(durationMs = 550): void {
    this.scene.tweens.killTweensOf(this.gridTile);
    this.gridTile.setAlpha(0.08);
    this.scene.tweens.add({ targets: this.gridTile, alpha: 1, duration: durationMs, ease: 'Quad.easeIn' });
  }

  public destroy(): void {
    this.gridTile.destroy();
    this.pulseGfx.destroy();
    this.tintOverlay.destroy();
  }

  private getOverlayAlpha(): number {
    if (this.alertState === 'BOSS') {
      return 0.08 + 0.07 * (0.5 + 0.5 * Math.sin(this.bossPulseTime));
    }
    if (this.alertState === 'LOW_INTEGRITY') {
      return 0.07 + 0.03 * (0.5 + 0.5 * Math.sin(this.bossPulseTime));
    }
    return 0.035;
  }

  private redrawTintOverlay(alpha: number): void {
    this.tintOverlay.clear();
    this.tintOverlay.fillStyle(this.currentColor.color, alpha);
    this.tintOverlay.fillRect(this.area.cx - this.area.w / 2, this.area.cy - this.area.h / 2, this.area.w, this.area.h);
  }

  private seedPulses(count: number): void {
    this.pulses = [];
    for (let i = 0; i < count; i += 1) {
      const p: GridPulse = { x: 0, y: 0, horizontal: i % 2 === 0, dir: 1, speed: 180, length: 90 };
      this.respawnPulse(p, true);
      this.pulses.push(p);
    }
  }

  private respawnPulse(p: GridPulse, randomOffset = false): void {
    const pad = 400;
    const minX = Math.floor((this.bounds.minX - pad) / GRID_STEP) * GRID_STEP;
    const maxX = Math.ceil((this.bounds.maxX + pad) / GRID_STEP) * GRID_STEP;
    const minY = Math.floor((this.bounds.minY - pad) / GRID_STEP) * GRID_STEP;
    const maxY = Math.ceil((this.bounds.maxY + pad) / GRID_STEP) * GRID_STEP;

    const cols = Math.max(4, Math.floor((maxX - minX) / GRID_STEP));
    const rows = Math.max(4, Math.floor((maxY - minY) / GRID_STEP));
    p.horizontal = Math.random() < 0.5;
    p.dir = Math.random() < 0.5 ? 1 : -1;
    p.speed = 160 + Math.random() * 180;
    p.length = 64 + Math.random() * 88;

    if (p.horizontal) {
      p.y = minY + Math.floor(Math.random() * rows) * GRID_STEP;
      p.x = randomOffset ? minX + Math.random() * (maxX - minX) : p.dir > 0 ? minX : maxX;
    } else {
      p.x = minX + Math.floor(Math.random() * cols) * GRID_STEP;
      p.y = randomOffset ? minY + Math.random() * (maxY - minY) : p.dir > 0 ? minY : maxY;
    }
  }

  private mixWithWhite(hex: number, weight: number): number {
    const c = Phaser.Display.Color.IntegerToColor(hex);
    const r = Math.round(c.red + (255 - c.red) * weight);
    const g = Math.round(c.green + (255 - c.green) * weight);
    const b = Math.round(c.blue + (255 - c.blue) * weight);
    return Phaser.Display.Color.GetColor(r, g, b);
  }

  private ensurePcbTexture(): void {
    if (this.scene.textures.exists(PCB_TILE_KEY)) {
      return;
    }
    const size = 256;
    const g = this.scene.make.graphics({ x: 0, y: 0 }, false);
    g.fillStyle(NEON_PALETTE.background, 1).fillRect(0, 0, size, size);

    g.lineStyle(2, NEON_PALETTE.gridLine, 0.65);
    g.lineBetween(0, 0, size, 0).lineBetween(0, 128, size, 128);
    g.lineBetween(0, 0, 0, size).lineBetween(128, 0, 128, size);

    g.lineStyle(2, NEON_PALETTE.gridLine, 0.35);
    g.lineBetween(32, 32, 96, 96).lineBetween(160, 224, 224, 160);

    const nodes = [{ x: 0, y: 0 }, { x: 128, y: 128 }, { x: 128, y: 0 }, { x: 0, y: 128 }];
    for (const n of nodes) {
      const pts: Phaser.Math.Vector2[] = [];
      for (let i = 0; i < 6; i += 1) {
        const a = (i * Math.PI) / 3;
        pts.push(new Phaser.Math.Vector2(n.x + Math.cos(a) * 16, n.y + Math.sin(a) * 16));
      }
      g.lineStyle(2, NEON_PALETTE.cyan, 0.16).strokePoints(pts, true, true);
      g.fillStyle(NEON_PALETTE.cyan, 0.2).fillCircle(n.x, n.y, 4);
    }

    g.generateTexture(PCB_TILE_KEY, size, size);
    this.scene.textures.get(PCB_TILE_KEY).setFilter(Phaser.Textures.FilterMode.LINEAR);
    g.destroy();
  }
}
