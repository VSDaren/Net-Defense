import Phaser from 'phaser';
import { NEON_PALETTE } from '../config/gameConfig.ts';
import type { Enemy } from './Enemy.ts';

export const OVERCHARGE_FIRE_MULT = 1.45;
export const BANDWIDTH_FIRE_MULT = 1.6;
export const BANDWIDTH_RANGE_MULT = 1.25;
export const RELAY_DAMAGE_MULT = 1.2;

export function drawTowerDisabledSparks(
  g: Phaser.GameObjects.Graphics,
  empBadge: Phaser.GameObjects.Text,
  sparkPhase: number,
): void {
  empBadge.setAlpha(0.65 + 0.35 * Math.abs(Math.sin(sparkPhase)));
  g.clear();
  g.lineStyle(2, 0x2890ff, 0.85).strokeCircle(0, 0, 26);
  for (let i = 0; i < 3; i += 1) {
    const a = sparkPhase + i * 2.1;
    const r1 = 10 + ((i * 7) % 10);
    const r2 = 24 + Math.sin(sparkPhase * 2 + i) * 6;
    const mx = Math.cos(a + 0.25) * ((r1 + r2) * 0.5);
    const my = Math.sin(a + 0.25) * ((r1 + r2) * 0.5);
    g.lineStyle(2, i % 2 === 0 ? NEON_PALETTE.cyan : NEON_PALETTE.white, 0.95);
    g.beginPath().moveTo(Math.cos(a) * r1, Math.sin(a) * r1).lineTo(mx, my).lineTo(Math.cos(a - 0.15) * r2, Math.sin(a - 0.15) * r2).strokePath();
  }
}

export function drawTowerOverclockRings(g: Phaser.GameObjects.Graphics, color: number, level: number): void {
  g.clear();
  if (level >= 2) { g.lineStyle(3, color, 0.25).strokeCircle(0, 0, 29).lineStyle(1.5, color, 0.95).strokeCircle(0, 0, 29); }
  if (level >= 3) { g.lineStyle(3, NEON_PALETTE.white, 0.28).strokeCircle(0, 0, 34).lineStyle(1.5, NEON_PALETTE.white, 0.95).strokeCircle(0, 0, 34); }
}

export class TowerBuffs {
  public readonly gfx: Phaser.GameObjects.Graphics;
  public fireMult = 1;
  public rangeMult = 1;
  public relayAmp = false;
  private overchargeMs = 0;
  private bandwidthMs = 0;
  private drawn = false;

  constructor(scene: Phaser.Scene) { this.gfx = scene.add.graphics(); }

  public get overcharged(): boolean { return this.overchargeMs > 0; }
  public get bandwidthActive(): boolean { return this.bandwidthMs > 0; }
  public get cooldownMult(): number {
    return this.fireMult * (this.overcharged ? OVERCHARGE_FIRE_MULT : 1) * (this.bandwidthActive ? BANDWIDTH_FIRE_MULT : 1);
  }
  public get totalRangeMult(): number { return this.rangeMult * (this.bandwidthActive ? BANDWIDTH_RANGE_MULT : 1); }
  public relayMult(target: Enemy): number { return this.relayAmp && target.isDebuffed ? RELAY_DAMAGE_MULT : 1; }
  public apply(ms: number): void { this.overchargeMs = Math.max(this.overchargeMs, ms); }
  public applyBandwidth(ms: number): void { this.bandwidthMs = Math.max(this.bandwidthMs, ms); }

  public update(deltaMs: number, time: number): boolean {
    const wasBw = this.bandwidthMs > 0;
    const g = this.gfx;
    if (this.overchargeMs <= 0 && this.bandwidthMs <= 0) {
      if (this.drawn) { g.clear(); this.drawn = false; }
      return false;
    }
    this.overchargeMs = Math.max(0, this.overchargeMs - deltaMs);
    this.bandwidthMs = Math.max(0, this.bandwidthMs - deltaMs);
    this.drawn = true;
    const activeMs = Math.max(this.overchargeMs, this.bandwidthMs);
    const pulse = 0.5 + 0.5 * Math.sin(time * 0.008);
    const fade = Math.min(1, activeMs / 600);
    g.clear().fillStyle(NEON_PALETTE.cyan, (0.1 + 0.08 * pulse) * fade).fillCircle(0, 0, 40);
    g.lineStyle(3, NEON_PALETTE.yellow, (0.55 + 0.4 * pulse) * fade).strokeCircle(0, 0, 40 + pulse * 2);
    g.lineStyle(1.5, NEON_PALETTE.cyan, 0.9 * fade).strokeCircle(0, 0, 34);
    const arcs = this.bandwidthMs > 0 ? 4 : 3;
    for (let i = 0; i < arcs; i += 1) {
      const a = time * 0.0034 + (Math.PI * 2 * i) / arcs;
      const col = this.bandwidthMs > 0 && i % 2 === 1 ? NEON_PALETTE.cyan : NEON_PALETTE.yellow;
      g.lineStyle(3, col, 0.95 * fade).beginPath().arc(0, 0, 45, a, a + 0.55, false).strokePath();
    }
    return wasBw !== (this.bandwidthMs > 0);
  }
}
