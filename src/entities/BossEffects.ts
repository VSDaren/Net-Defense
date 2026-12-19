import Phaser from 'phaser';
import { NEON_PALETTE, isBossType } from '../config/gameConfig.ts';
import { spawnFloatingText } from '../utils/VfxHelper.ts';
import { DDOS_AURA_RADIUS } from './BossBehaviors.ts';
import type { Enemy } from './Enemy.ts';
import type { Tower } from './Tower.ts';

function pickDisruptionTargets(bossX: number, bossY: number, radius: number, towers: readonly Tower[]): Tower[] {
  const inRange = towers.filter((t) => t.active && Math.hypot(t.x - bossX, t.y - bossY) <= radius);
  const decoys = inRange.filter((t) => t.towerType === 'honeypot');
  if (decoys.length > 0) { return decoys; }
  if (inRange.length > 0) { return inRange; }
  let best: Tower | null = null; let bestDist = radius * 1.45;
  for (const t of towers) {
    if (!t.active) { continue; }
    const d = Math.hypot(t.x - bossX, t.y - bossY);
    if (d < bestDist) { bestDist = d; best = t; }
  }
  return best ? [best] : [];
}

export function renderDdosBossField(
  gfx: Phaser.GameObjects.Graphics, timeNow: number, bossX: number, bossY: number, towers: readonly Tower[],
): void {
  const pulse = 0.65 + 0.35 * Math.sin(timeNow * 0.008);
  gfx.fillStyle(NEON_PALETTE.red, 0.06 * pulse).fillCircle(bossX, bossY, DDOS_AURA_RADIUS);
  gfx.lineStyle(2, NEON_PALETTE.red, 0.45 * pulse).strokeCircle(bossX, bossY, DDOS_AURA_RADIUS);
  const inRange = towers.filter((t) => t.active && Math.hypot(t.x - bossX, t.y - bossY) <= DDOS_AURA_RADIUS);
  const decoys = inRange.filter((t) => t.towerType === 'honeypot');
  const targets = decoys.length > 0 ? decoys : inRange;
  for (const t of targets) {
    t.setFireRateDebuff(0.75);
    const mx = (bossX + t.x) * 0.5 + (Math.random() - 0.5) * 18;
    const my = (bossY + t.y) * 0.5 + (Math.random() - 0.5) * 18;
    const col = decoys.length > 0 ? 0xffae00 : NEON_PALETTE.orange;
    gfx.lineStyle(2, col, 0.85).beginPath().moveTo(bossX, bossY).lineTo(mx, my).lineTo(t.x, t.y).strokePath();
    gfx.lineStyle(2, decoys.length > 0 ? 0xffae00 : NEON_PALETTE.red, 0.9).strokeCircle(t.x, t.y, 28);
  }
}

export function applyBossEmpToTowers(
  scene: Phaser.Scene, bossX: number, bossY: number, radius: number, stunSec: number, towers: readonly Tower[],
): boolean {
  const targets = pickDisruptionTargets(bossX, bossY, radius, towers);
  for (const t of targets) {
    t.disableFor(stunSec);
    const label = t.towerType === 'honeypot' ? 'DECOY EMP!' : `⚡ EMP ${stunSec.toFixed(1)}s`;
    spawnFloatingText(scene, t.x, t.y - 34, label, t.towerType === 'honeypot' ? '#ffae00' : '#00e5ff');
  }
  return targets.length > 0;
}

export function applyBossHiveShield(scene: Phaser.Scene, enemies: readonly Enemy[]): void {
  for (const e of enemies) {
    if (!e.isActiveTarget || isBossType(e.enemyType)) { continue; }
    e.grantBonusShield(2);
    const ring = scene.add.circle(e.x, e.y, e.definition.radius + 6, 0xffd700, 0.16).setStrokeStyle(2, 0xffd700, 0.9).setDepth(7);
    scene.tweens.add({ targets: ring, scale: 1.8, alpha: 0, duration: 360, onComplete: () => ring.destroy() });
  }
}

export function drawThresholdTelegraphField(
  g: Phaser.GameObjects.Graphics,
  kind: 'worm_boss' | 'trojan_boss',
  pos: { readonly x: number; readonly y: number },
  clockMs: number,
  targets: readonly Tower[],
): void {
  g.clear();
  const pulse = 0.5 + 0.5 * Math.sin(clockMs * 0.018);
  if (kind === 'worm_boss') {
    g.lineStyle(3, NEON_PALETTE.lime, 0.5 + 0.4 * pulse).strokeCircle(pos.x, pos.y, 58 + pulse * 10);
    for (const tower of targets) {
      if (!tower.active) { continue; }
      g.lineStyle(2, NEON_PALETTE.lime, 0.45 + 0.45 * pulse).lineBetween(pos.x, pos.y, tower.x, tower.y);
      const r = 34 + pulse * 5;
      g.lineStyle(2.5, NEON_PALETTE.lime, 0.95).strokeCircle(tower.x, tower.y, r);
      g.lineBetween(tower.x - r - 6, tower.y, tower.x - r + 4, tower.y).lineBetween(tower.x + r - 4, tower.y, tower.x + r + 6, tower.y);
    }
    return;
  }
  g.lineStyle(3.5, NEON_PALETTE.purple, 0.55 + 0.4 * pulse).strokeCircle(pos.x, pos.y, 62 + pulse * 14);
  g.lineStyle(2, NEON_PALETTE.crimson, 0.85).strokeCircle(pos.x, pos.y, 44 - pulse * 8);
}

export function drawThresholdCastLockField(
  g: Phaser.GameObjects.Graphics,
  kind: 'worm_boss' | 'trojan_boss',
  pos: { readonly x: number; readonly y: number },
  clockMs: number,
  targets: readonly Tower[],
): void {
  g.clear();
  if (kind === 'worm_boss') {
    for (let idx = 0; idx < targets.length; idx += 1) {
      const tower = targets[idx];
      if (!tower.active) { continue; }
      const mx = (pos.x + tower.x) * 0.5 + Math.sin(clockMs * 0.02 + idx) * 22;
      const my = (pos.y + tower.y) * 0.5 + Math.cos(clockMs * 0.02 + idx) * 22;
      g.lineStyle(5, NEON_PALETTE.lime, 0.3).beginPath().moveTo(pos.x, pos.y).lineTo(mx, my).lineTo(tower.x, tower.y).strokePath();
      g.lineStyle(2.2, NEON_PALETTE.white, 0.95).beginPath().moveTo(pos.x, pos.y).lineTo(mx, my).lineTo(tower.x, tower.y).strokePath();
      const k = (clockMs * 0.004 + idx * 0.25) % 1;
      g.fillStyle(NEON_PALETTE.lime, 1).fillCircle(pos.x + (tower.x - pos.x) * k, pos.y + (tower.y - pos.y) * k, 4.5);
    }
    return;
  }
  g.lineStyle(4, NEON_PALETTE.magenta, 0.9).strokeCircle(pos.x, pos.y, 66);
}

export function applyBossQuantumInvert(
  scene: Phaser.Scene, bossX: number, bossY: number, radius: number, towers: readonly Tower[],
): boolean {
  const targets = pickDisruptionTargets(bossX, bossY, radius, towers);
  for (const t of targets) {
    t.invertFor(4.5);
    const label = t.towerType === 'honeypot' ? 'DECOY INVERT!' : '⇅ INVERT 4.5s';
    spawnFloatingText(scene, t.x, t.y - 34, label, t.towerType === 'honeypot' ? '#ffae00' : '#00ffd5');
  }
  return targets.length > 0;
}
