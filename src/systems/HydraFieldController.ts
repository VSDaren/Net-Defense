import Phaser from 'phaser';
import { ALL_RANGE_SKILLS, NEON_PALETTE } from '../config/gameConfig.ts';
import type { Point2D } from '../config/mapPhases.ts';
import type { Enemy } from '../entities/Enemy.ts';
import { wasUiInputConsumed } from '../scenes/sceneEvents.ts';
import { soundFX } from '../utils/SoundFX.ts';
import { spawnFloatingText } from '../utils/VfxHelper.ts';

interface ActiveHydraField {
  x: number;
  y: number;
  radius: number;
  remainingMs: number;
}

export interface HydraFieldHost {
  readonly isBlocked: () => boolean;
  readonly isPointBlocked?: (p: Phaser.Input.Pointer) => boolean;
  readonly isGestureActive: () => boolean;
  readonly getEnemies: () => readonly Enemy[];
  readonly onDeployed: () => void;
  readonly onTargetingChanged: (active: boolean) => void;
}

export class HydraFieldController {
  private readonly scene: Phaser.Scene;
  private readonly host: HydraFieldHost;
  private readonly gfx: Phaser.GameObjects.Graphics;
  private readonly hint: Phaser.GameObjects.Text;
  private activeField: ActiveHydraField | null = null;
  private targeting = false;
  private cursor: Point2D | null = null;
  private placed = false;
  private downPos: Point2D | null = null;
  private readonly onMove: (p: Phaser.Input.Pointer) => void;
  private readonly onDown: (p: Phaser.Input.Pointer) => void;
  private readonly onUp: (p: Phaser.Input.Pointer) => void;

  constructor(scene: Phaser.Scene, host: HydraFieldHost) {
    this.scene = scene;
    this.host = host;
    this.gfx = scene.add.graphics().setDepth(9);
    this.hint = scene.add.text(0, 0, '', {
      fontFamily: 'monospace', fontSize: '14px', fontStyle: 'bold', color: '#00f0ff', stroke: '#05070d', strokeThickness: 4,
    }).setOrigin(0.5).setDepth(10).setVisible(false);

    this.onMove = (p: Phaser.Input.Pointer) => {
      if (this.targeting && !this.placed && !host.isBlocked()) {
        const w = scene.cameras.main.getWorldPoint(p.x, p.y);
        this.cursor = { x: w.x, y: w.y };
      }
    };
    this.onDown = (p: Phaser.Input.Pointer) => {
      this.downPos = { x: p.x, y: p.y };
    };
    this.onUp = (p: Phaser.Input.Pointer) => this.handleUp(p);

    scene.input.on('pointermove', this.onMove);
    scene.input.on('pointerdown', this.onDown);
    scene.input.on('pointerup', this.onUp);
  }

  public get isTargeting(): boolean { return this.targeting; }

  public toggleTargeting(): void {
    if (this.host.isBlocked()) { return; }
    if (this.targeting) {
      this.cancelTargeting();
      return;
    }
    const mid = this.scene.cameras.main.midPoint;
    this.targeting = true;
    this.placed = false;
    this.cursor = { x: mid.x, y: mid.y };
    this.host.onTargetingChanged(true);
  }

  public cancelTargeting(): void {
    if (!this.targeting && !this.cursor) { return; }
    this.targeting = false;
    this.cursor = null;
    this.placed = false;
    this.hint.setVisible(false);
    this.host.onTargetingChanged(false);
  }

  public deployAt(x: number, y: number): void {
    const radius = ALL_RANGE_SKILLS.HYDRA_ATTACK.targetedRadius ?? 195;
    // Normal: 6s, non-stackable (replaces active Hydra zone cleanly)
    this.activeField = { x, y, radius, remainingMs: 6000 };
    soundFX.playPurge();
    this.scene.cameras.main.shake(180, 0.006);
    spawnFloatingText(this.scene, x, y - 34, 'HYDRA ATTACK: FRAGILIDAD MÍTICA (+45%)', '#00f0ff');
    for (const e of this.host.getEnemies()) {
      if (e.isActiveTarget && Math.hypot(e.x - x, e.y - y) <= radius + e.definition.radius) {
        e.status.applyMythicFragility(6000);
        e.refreshStatusVisuals();
      }
    }
    this.host.onDeployed();
  }

  public update(deltaMs: number): void {
    if (this.activeField) {
      this.activeField.remainingMs = Math.max(0, this.activeField.remainingMs - deltaMs);
      if (this.activeField.remainingMs <= 0) {
        this.activeField = null;
      } else {
        const f = this.activeField;
        for (const e of this.host.getEnemies()) {
          if (e.isActiveTarget && Math.hypot(e.x - f.x, e.y - f.y) <= f.radius + e.definition.radius) {
            e.status.applyMythicFragility(f.remainingMs);
            e.refreshStatusVisuals();
          }
        }
      }
    }
    this.draw();
  }

  public clearAll(): void {
    this.cancelTargeting();
    this.activeField = null;
    this.gfx.clear();
  }

  public destroy(): void {
    this.scene.input.off('pointermove', this.onMove);
    this.scene.input.off('pointerdown', this.onDown);
    this.scene.input.off('pointerup', this.onUp);
    this.clearAll();
    this.gfx.destroy();
    this.hint.destroy();
  }

  private handleUp(p: Phaser.Input.Pointer): void {
    const down = this.downPos;
    this.downPos = null;
    if (!this.targeting || !down || this.host.isGestureActive()) { return; }
    if (Math.hypot(p.x - down.x, p.y - down.y) >= 14 || this.host.isBlocked() || this.host.isPointBlocked?.(p) || wasUiInputConsumed(p)) { return; }
    const w = this.scene.cameras.main.getWorldPoint(p.x, p.y);
    const radius = ALL_RANGE_SKILLS.HYDRA_ATTACK.targetedRadius ?? 195;
    if (!p.wasTouch) {
      this.deployAt(w.x, w.y);
      this.cancelTargeting();
      return;
    }
    if (this.placed && this.cursor && Math.hypot(w.x - this.cursor.x, w.y - this.cursor.y) <= radius) {
      this.deployAt(this.cursor.x, this.cursor.y);
      this.cancelTargeting();
      return;
    }
    this.cursor = { x: w.x, y: w.y };
    this.placed = true;
  }

  private draw(): void {
    const g = this.gfx;
    g.clear();
    const time = this.scene.time.now;

    if (this.activeField) {
      const { x, y, radius, remainingMs } = this.activeField;
      const fade = Math.min(1, remainingMs / 500);
      const pulse = 0.5 + 0.5 * Math.sin(time * 0.009);

      // Hydra geometric recipe: polygonal zone with fractured rings and angular pulsing nodes (cyan/violet)
      g.fillStyle(NEON_PALETTE.purple, 0.11 * fade).fillCircle(x, y, radius);
      const sides = 8;
      const poly: Phaser.Math.Vector2[] = [];
      for (let i = 0; i < sides; i += 1) {
        const a = time * 0.0008 + (i * Math.PI * 2) / sides;
        poly.push(new Phaser.Math.Vector2(x + Math.cos(a) * radius, y + Math.sin(a) * radius));
      }
      g.lineStyle(2.5, NEON_PALETTE.cyan, (0.65 + 0.3 * pulse) * fade).strokePoints(poly, true, true);

      // Fractured inner rings
      for (let seg = 0; seg < 5; seg += 1) {
        const a0 = -time * 0.0018 + (seg * Math.PI * 2) / 5;
        g.lineStyle(3, seg % 2 === 0 ? NEON_PALETTE.cyan : NEON_PALETTE.purple, 0.85 * fade)
          .beginPath().arc(x, y, radius * 0.66, a0, a0 + 0.82, false).strokePath();
      }

      // Angular pulsing nodes
      for (let i = 0; i < 6; i += 1) {
        const a = time * 0.0012 + (i * Math.PI) / 3;
        const nx = x + Math.cos(a) * radius * (0.82 + 0.05 * pulse);
        const ny = y + Math.sin(a) * radius * (0.82 + 0.05 * pulse);
        g.fillStyle(NEON_PALETTE.cyan, 0.92 * fade).fillTriangle(
          nx + Math.cos(a) * 8, ny + Math.sin(a) * 8,
          nx + Math.cos(a + 2.3) * 6, ny + Math.sin(a + 2.3) * 6,
          nx + Math.cos(a - 2.3) * 6, ny + Math.sin(a - 2.3) * 6,
        );
        g.lineStyle(1.4, NEON_PALETTE.purple, 0.6 * fade).lineBetween(x, y, nx, ny);
      }
      g.lineStyle(2, NEON_PALETTE.white, 0.8 * fade).strokeCircle(x, y, 16 + pulse * 5);
    }

    if (!this.targeting || !this.cursor) {
      this.hint.setVisible(false);
      return;
    }
    const r = ALL_RANGE_SKILLS.HYDRA_ATTACK.targetedRadius ?? 195;
    const at = this.cursor;
    const pulse = 0.5 + 0.5 * Math.sin(time * 0.008);
    g.fillStyle(NEON_PALETTE.cyan, 0.09 + 0.04 * pulse).fillCircle(at.x, at.y, r);
    g.lineStyle(3, NEON_PALETTE.purple, 0.5).strokeCircle(at.x, at.y, r);
    g.lineStyle(2, NEON_PALETTE.cyan, 0.95).strokeCircle(at.x, at.y, r * 0.98);
    this.hint.setText(this.placed ? 'TOCA DE NUEVO PARA DESPLEGAR HYDRA' : 'ELIGE ZONA PARA HYDRA ATTACK (+45% VULN)')
      .setPosition(at.x, at.y - r - 16)
      .setScale(1 / this.scene.cameras.main.zoom)
      .setVisible(true);
  }
}
