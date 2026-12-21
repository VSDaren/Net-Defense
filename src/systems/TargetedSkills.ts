import Phaser from 'phaser';
import { NEON_PALETTE } from '../config/gameConfig.ts';
import type { Point2D } from '../config/mapPhases.ts';
import type { Enemy } from '../entities/Enemy.ts';
import type { Tower } from '../entities/Tower.ts';
import { wasUiInputConsumed } from '../scenes/sceneEvents.ts';
import { soundFX } from '../utils/SoundFX.ts';
import { spawnFloatingText } from '../utils/VfxHelper.ts';

export type TargetedSkillId = 'OVERCHARGE_BEACON' | 'QUARANTINE_ZONE';

export interface TargetedSkillDef {
  readonly id: TargetedSkillId; readonly label: string; readonly baseCost: number;
  readonly cooldownMs: number; readonly radius: number; readonly color: number; readonly colorHex: string;
}

export const TARGETED_SKILLS: Readonly<Record<TargetedSkillId, TargetedSkillDef>> = {
  OVERCHARGE_BEACON: { id: 'OVERCHARGE_BEACON', label: 'BEACON', baseCost: 400, cooldownMs: 22000, radius: 190, color: NEON_PALETTE.yellow, colorHex: '#ffe600' },
  QUARANTINE_ZONE: { id: 'QUARANTINE_ZONE', label: 'ZONA', baseCost: 550, cooldownMs: 28000, radius: 170, color: NEON_PALETTE.purple, colorHex: '#b026ff' },
};
export const TARGETED_SKILL_ORDER: readonly TargetedSkillId[] = ['OVERCHARGE_BEACON', 'QUARANTINE_ZONE'];

export interface TargetedSkillStatus {
  readonly id: TargetedSkillId; readonly cost: number; readonly cooldownMs: number;
  readonly maxCooldownMs: number; readonly affordable: boolean;
}
export interface TargetedSkillsPayload { readonly targeting: TargetedSkillId | null; readonly skills: readonly TargetedSkillStatus[] }

export interface TargetedSkillHost {
  readonly getCpu: () => number;
  readonly spend: (amount: number) => void;
  readonly isBlocked: () => boolean;
  readonly isPointBlocked?: (p: Phaser.Input.Pointer) => boolean;
  readonly isGestureActive?: () => boolean;
  readonly getCdMult: () => number;
  readonly getTowers: () => readonly Tower[];
  readonly getEnemies: () => readonly Enemy[];
}

const BEACON_MS = 6000;
const ZONE_MS = 5000;
const ZONE_TICK_MS = 500;

interface QuarantineZone { x: number; y: number; r: number; ms: number; tickMs: number }

export class TargetedSkillController {
  private readonly scene: Phaser.Scene;
  private readonly host: TargetedSkillHost;
  private readonly gfx: Phaser.GameObjects.Graphics;
  private readonly hint: Phaser.GameObjects.Text;
  private readonly uses: Record<TargetedSkillId, number> = { OVERCHARGE_BEACON: 0, QUARANTINE_ZONE: 0 };
  private readonly cooldowns: Record<TargetedSkillId, number> = { OVERCHARGE_BEACON: 0, QUARANTINE_ZONE: 0 };
  private pending: TargetedSkillId | null = null;
  private cursor: Point2D | null = null;
  private placed = false;
  private zone: QuarantineZone | null = null;
  private downPos: Point2D | null = null;
  private statusMs = 999;
  private readonly onMove: (p: Phaser.Input.Pointer) => void;
  private readonly onDown: (p: Phaser.Input.Pointer) => void;
  private readonly onUp: (p: Phaser.Input.Pointer) => void;
  private readonly onBegin: (id: TargetedSkillId) => void;
  private readonly onCancel: () => void;

  constructor(scene: Phaser.Scene, host: TargetedSkillHost) {
    this.scene = scene; this.host = host;
    this.gfx = scene.add.graphics().setDepth(9);
    this.hint = scene.add.text(0, 0, '', {
      fontFamily: 'monospace', fontSize: '14px', fontStyle: 'bold', color: '#ffffff', stroke: '#05070d', strokeThickness: 4,
    }).setOrigin(0.5).setDepth(10).setVisible(false);
    this.onMove = (p) => { if (this.pending && !this.placed && !host.isBlocked()) { this.cursor = this.world(p); } };
    this.onDown = (p) => { this.downPos = { x: p.x, y: p.y }; };
    this.onUp = (p) => this.handleUp(p);
    this.onBegin = (id) => this.begin(id);
    this.onCancel = () => this.cancel();
    scene.input.on('pointermove', this.onMove); scene.input.on('pointerdown', this.onDown); scene.input.on('pointerup', this.onUp);
    scene.game.events.on('targeted-skill-begin', this.onBegin); scene.game.events.on('targeted-skill-cancel', this.onCancel);
  }

  public get isTargeting(): boolean { return this.pending !== null; }
  public getCost(id: TargetedSkillId): number { return Math.round(TARGETED_SKILLS[id].baseCost * (1 + this.uses[id] * 0.25)); }

  public update(deltaMs: number): void {
    for (const id of TARGETED_SKILL_ORDER) { this.cooldowns[id] = Math.max(0, this.cooldowns[id] - deltaMs); }
    this.updateZone(deltaMs);
    this.draw();
    this.statusMs += deltaMs;
    if (this.statusMs >= 120) { this.statusMs = 0; this.emitStatus(); }
  }

  public destroy(): void {
    this.scene.input.off('pointermove', this.onMove); this.scene.input.off('pointerdown', this.onDown); this.scene.input.off('pointerup', this.onUp);
    this.scene.game.events.off('targeted-skill-begin', this.onBegin); this.scene.game.events.off('targeted-skill-cancel', this.onCancel);
    this.gfx.destroy(); this.hint.destroy();
  }

  private world(p: Phaser.Input.Pointer): Point2D {
    const w = this.scene.cameras.main.getWorldPoint(p.x, p.y);
    return { x: w.x, y: w.y };
  }

  private notice(text: string): void {
    const mid = this.scene.cameras.main.midPoint;
    spawnFloatingText(this.scene, mid.x, mid.y, text, '#ff2a4b');
  }

  private begin(id: TargetedSkillId): void {
    if (this.host.isBlocked()) { return; }
    if (this.pending === id) { this.cancel(); return; }
    if (this.cooldowns[id] > 0) { this.notice('EN ENFRIAMIENTO'); return; }
    if (this.host.getCpu() < this.getCost(id)) { this.notice('CPU INSUFICIENTE'); return; }
    const mid = this.scene.cameras.main.midPoint;
    this.pending = id; this.placed = false; this.cursor = { x: mid.x, y: mid.y };
    this.emitStatus();
  }

  public cancel(): void {
    if (!this.pending && !this.cursor) { return; }
    this.pending = null; this.cursor = null; this.placed = false;
    this.hint.setVisible(false); this.emitStatus();
  }

  private handleUp(p: Phaser.Input.Pointer): void {
    const down = this.downPos; this.downPos = null;
    if (this.host.isGestureActive?.()) { return; }
    if (!this.pending || !down) { return; }
    if (Math.hypot(p.x - down.x, p.y - down.y) >= 14 || this.host.isBlocked() || this.host.isPointBlocked?.(p) || wasUiInputConsumed(p)) { return; }
    const w = this.world(p);
    if (!p.wasTouch) { this.cursor = w; this.confirm(); return; }
    const r = TARGETED_SKILLS[this.pending].radius;
    if (this.placed && this.cursor && Math.hypot(w.x - this.cursor.x, w.y - this.cursor.y) <= r) { this.confirm(); return; }
    this.cursor = w; this.placed = true;
  }

  private confirm(): void {
    const id = this.pending; const at = this.cursor;
    if (!id || !at) { return; }
    const cost = this.getCost(id);
    if (this.cooldowns[id] > 0) { return; }
    if (this.host.getCpu() < cost) { spawnFloatingText(this.scene, at.x, at.y, 'CPU INSUFICIENTE', '#ff2a4b'); return; }
    const def = TARGETED_SKILLS[id];
    this.host.spend(cost); this.uses[id] += 1; this.cooldowns[id] = Math.round(def.cooldownMs * this.host.getCdMult());
    if (id === 'OVERCHARGE_BEACON') { this.castBeacon(at, def); } else { this.castZone(at, def); }
    this.cancel();
  }

  private burst(at: Point2D, def: TargetedSkillDef): void {
    const ring = this.scene.add.circle(at.x, at.y, def.radius * 0.3, def.color, 0.18).setStrokeStyle(4, def.color, 0.95).setDepth(9);
    this.scene.tweens.add({ targets: ring, scale: 3.3, alpha: 0, duration: 520, ease: 'Cubic.easeOut', onComplete: () => ring.destroy() });
  }

  private castBeacon(at: Point2D, def: TargetedSkillDef): void {
    const hit = this.host.getTowers().filter((t) => t.active && Math.hypot(t.x - at.x, t.y - at.y) <= def.radius);
    hit.forEach((t) => t.applyOvercharge(BEACON_MS));
    this.burst(at, def); soundFX.playUpgrade();
    spawnFloatingText(this.scene, at.x, at.y - 30, hit.length > 0 ? `OVERCHARGE x${hit.length}` : 'SIN TORRES EN RANGO', def.colorHex);
  }

  private castZone(at: Point2D, def: TargetedSkillDef): void {
    this.zone = { x: at.x, y: at.y, r: def.radius, ms: ZONE_MS, tickMs: 0 };
    this.burst(at, def); soundFX.playPurge();
    spawnFloatingText(this.scene, at.x, at.y - 30, 'EMP QUARANTINE ZONE', def.colorHex);
  }

  private updateZone(deltaMs: number): void {
    const z = this.zone;
    if (!z) { return; }
    z.ms -= deltaMs;
    if (z.ms <= 0) { this.zone = null; return; }
    z.tickMs += deltaMs;
    const tick = z.tickMs >= ZONE_TICK_MS;
    if (tick) { z.tickMs -= ZONE_TICK_MS; }
    for (const e of [...this.host.getEnemies()]) {
      if (!e.isActiveTarget || Math.hypot(e.x - z.x, e.y - z.y) > z.r + e.definition.radius) { continue; }
      e.applySlow(0.6, 300); e.applySuppress(300);
      if (tick) { e.takeDamage(22 + e.maxHp * 0.004, false); }
    }
  }

  private draw(): void {
    const g = this.gfx; g.clear();
    const time = this.scene.time.now;
    const z = this.zone;
    if (z) {
      const fade = Math.min(1, z.ms / 500); const pulse = 0.5 + 0.5 * Math.sin(time * 0.01);
      g.fillStyle(NEON_PALETTE.purple, 0.12 * fade).fillCircle(z.x, z.y, z.r);
      g.lineStyle(3, NEON_PALETTE.cyan, (0.55 + 0.35 * pulse) * fade).strokeCircle(z.x, z.y, z.r);
      g.lineStyle(2, NEON_PALETTE.purple, 0.7 * fade).strokeCircle(z.x, z.y, z.r * (0.5 + 0.1 * pulse));
      for (let i = 0; i < 6; i += 1) {
        const a = time * 0.0022 + (Math.PI * 2 * i) / 6;
        const jx = Math.cos(a + 0.35) * z.r * 0.75; const jy = Math.sin(a + 0.35) * z.r * 0.75;
        g.lineStyle(2, i % 2 === 0 ? NEON_PALETTE.cyan : NEON_PALETTE.magenta, 0.75 * fade).beginPath().moveTo(z.x + Math.cos(a) * z.r * 0.3, z.y + Math.sin(a) * z.r * 0.3).lineTo(z.x + jx, z.y + jy).lineTo(z.x + Math.cos(a) * z.r, z.y + Math.sin(a) * z.r).strokePath();
      }
    }
    const id = this.pending; const at = this.cursor;
    if (!id || !at) { this.hint.setVisible(false); return; }
    const def = TARGETED_SKILLS[id]; const pulse = 0.5 + 0.5 * Math.sin(time * 0.008);
    g.fillStyle(def.color, 0.1 + 0.05 * pulse).fillCircle(at.x, at.y, def.radius);
    g.lineStyle(4, def.color, 0.25).strokeCircle(at.x, at.y, def.radius);
    g.lineStyle(2, def.color, 0.95).strokeCircle(at.x, at.y, def.radius);
    g.lineStyle(1.5, NEON_PALETTE.white, 0.8).lineBetween(at.x - 10, at.y, at.x + 10, at.y).lineBetween(at.x, at.y - 10, at.x, at.y + 10);
    if (id === 'OVERCHARGE_BEACON') {
      for (const t of this.host.getTowers()) {
        if (t.active && Math.hypot(t.x - at.x, t.y - at.y) <= def.radius) { g.lineStyle(2.5, NEON_PALETTE.cyan, 0.9).strokeCircle(t.x, t.y, 34); }
      }
    }
    this.hint.setText(this.placed ? 'TOCA DE NUEVO PARA CONFIRMAR' : 'TOCA / CLIC EN EL MAPA PARA DESPLEGAR')
      .setPosition(at.x, at.y - def.radius - 16).setScale(1 / this.scene.cameras.main.zoom).setVisible(true);
  }

  private emitStatus(): void {
    const cpu = this.host.getCpu();
    const skills: TargetedSkillStatus[] = TARGETED_SKILL_ORDER.map((id) => {
      const cost = this.getCost(id); const def = TARGETED_SKILLS[id];
      return { id, cost, cooldownMs: this.cooldowns[id], maxCooldownMs: Math.round(def.cooldownMs * this.host.getCdMult()), affordable: cpu >= cost };
    });
    this.scene.game.events.emit('targeted-skill-status', { targeting: this.pending, skills } satisfies TargetedSkillsPayload);
  }
}
