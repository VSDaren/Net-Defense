import Phaser from 'phaser';
import { NEON_PALETTE } from '../config/gameConfig.ts';
import type { Enemy } from './Enemy.ts';

function distToSeg(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax; const dy = by - ay; const lenSq = dx * dx + dy * dy;
  const t = lenSq === 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

export function fireTeslaChain(
  scene: Phaser.Scene, ox: number, oy: number, primary: Enemy, enemies: readonly Enemy[],
  baseDamage: number, maxJumps: number, isCrit: boolean, relayMult: (e: Enemy) => number,
): void {
  const hit = new Set<Enemy>();
  const pts: Array<{ x: number; y: number }> = [{ x: ox, y: oy }];
  let current: Enemy | null = primary;
  for (let hop = 0; hop < maxJumps && current; hop += 1) {
    hit.add(current);
    const cx = current.x; const cy = current.y;
    pts.push({ x: cx, y: cy });
    const falloff = Math.pow(0.86, hop);
    current.takeDamage(baseDamage * falloff * relayMult(current), false, isCrit && hop === 0, false, 'tesla');
    let next: Enemy | null = null; let bestD = 145;
    for (const e of enemies) {
      if (!e.isActiveTarget || hit.has(e)) { continue; }
      const d = Math.hypot(e.x - cx, e.y - cy);
      if (d < bestD) { bestD = d; next = e; }
    }
    current = next;
  }
  const gfx = scene.add.graphics().setDepth(9);
  for (let i = 0; i < pts.length - 1; i += 1) {
    const a = pts[i]; const b = pts[i + 1];
    const mx = (a.x + b.x) * 0.5 + (Math.random() - 0.5) * 18;
    const my = (a.y + b.y) * 0.5 + (Math.random() - 0.5) * 18;
    gfx.lineStyle(5, 0x38b6ff, 0.35).beginPath().moveTo(a.x, a.y).lineTo(mx, my).lineTo(b.x, b.y).strokePath();
    gfx.lineStyle(2, NEON_PALETTE.white, 0.95).beginPath().moveTo(a.x, a.y).lineTo(mx, my).lineTo(b.x, b.y).strokePath();
  }
  scene.tweens.add({ targets: gfx, alpha: 0, duration: 210, onComplete: () => gfx.destroy() });
}

export function fireRailgunBeam(
  scene: Phaser.Scene, ox: number, oy: number, angle: number, range: number,
  enemies: readonly Enemy[], baseDamage: number, isCrit: boolean, relayMult: (e: Enemy) => number,
): void {
  const len = range + 45;
  const ex = ox + Math.cos(angle) * len;
  const ey = oy + Math.sin(angle) * len;
  for (const e of [...enemies]) {
    if (!e.isActiveTarget) { continue; }
    if (distToSeg(e.x, e.y, ox, oy, ex, ey) <= e.definition.radius + 11) {
      e.takeDamage(baseDamage * relayMult(e), false, isCrit, false, 'railgun', 0.7);
    }
  }
  const beam = scene.add.graphics().setDepth(9);
  beam.lineStyle(11, 0x00e5ff, 0.28).lineBetween(ox, oy, ex, ey);
  beam.lineStyle(4, 0x00e5ff, 0.95).lineBetween(ox, oy, ex, ey);
  beam.lineStyle(2, NEON_PALETTE.white, 1).lineBetween(ox, oy, ex, ey);
  scene.tweens.add({ targets: beam, alpha: 0, duration: 260, ease: 'Cubic.easeOut', onComplete: () => beam.destroy() });
}

export function spawnNaniteCloud(
  scene: Phaser.Scene, x: number, y: number, enemies: readonly Enemy[], tickDamage: number,
): void {
  const radius = 58;
  const cloud = scene.add.graphics({ x, y }).setDepth(5);
  let ticksLeft = 7;
  const drawCloud = (alpha: number): void => {
    cloud.clear().fillStyle(0x7cff00, 0.14 * alpha).fillCircle(0, 0, radius);
    cloud.lineStyle(2, 0x7cff00, 0.72 * alpha).strokeCircle(0, 0, radius);
    for (let i = 0; i < 6; i += 1) {
      const a = (Math.PI * i) / 3 + ticksLeft * 0.6;
      const d = 14 + (i % 3) * 14;
      cloud.fillStyle(NEON_PALETTE.lime, 0.9 * alpha).fillCircle(Math.cos(a) * d, Math.sin(a) * d, 2.6);
    }
  };
  drawCloud(1);
  const timer = scene.time.addEvent({
    delay: 500, repeat: 6,
    callback: () => {
      ticksLeft -= 1;
      for (const e of [...enemies]) {
        if (!e.isActiveTarget || Math.hypot(e.x - x, e.y - y) > radius + e.definition.radius) { continue; }
        e.applyCorrosion(3500);
        e.takeDamage(tickDamage, false, false, false, 'nanite');
      }
      if (ticksLeft <= 0) { cloud.destroy(); timer.remove(false); } else { drawCloud(Math.min(1, ticksLeft / 2)); }
    },
  });
}
