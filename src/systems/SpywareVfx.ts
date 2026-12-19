import Phaser from 'phaser';
import { NEON_PALETTE } from '../config/gameConfig.ts';
import type { Point2D } from '../config/mapPhases.ts';
import type { Tower } from '../entities/Tower.ts';

export function drawSpywareBgRings(g: Phaser.GameObjects.Graphics, ringAngle: number): void {
  g.clear();
  const pulse = 0.5 + 0.5 * Math.sin(ringAngle * 2);
  g.lineStyle(1.5, 0x00d9ff, 0.16 + 0.12 * pulse).strokeCircle(0, 0, 32 + pulse * 4);
  for (let i = 0; i < 3; i += 1) {
    const a = ringAngle + (i * Math.PI * 2) / 3;
    g.lineStyle(1.8, 0x42ffd5, 0.25).beginPath().arc(0, 0, 25, a, a + 0.7, false).strokePath();
  }
}

export function drawSpywareEraseReticle(
  g: Phaser.GameObjects.Graphics,
  spyPos: Point2D,
  tower: Tower,
  telegraphMs: number,
  maxTelegraphMs: number,
): void {
  g.clear();
  const progress = 1 - telegraphMs / maxTelegraphMs;
  const r = 46 - progress * 14;
  g.lineStyle(2, 0x00d9ff, 0.45).lineBetween(spyPos.x, spyPos.y, tower.x, tower.y);
  g.lineStyle(3, NEON_PALETTE.crimson, 0.95).strokeCircle(tower.x, tower.y, r);
  g.lineStyle(2, NEON_PALETTE.white, 0.9)
    .lineBetween(tower.x - r - 8, tower.y, tower.x - r + 5, tower.y)
    .lineBetween(tower.x + r - 5, tower.y, tower.x + r + 8, tower.y)
    .lineBetween(tower.x, tower.y - r - 8, tower.x, tower.y - r + 5)
    .lineBetween(tower.x, tower.y + r - 5, tower.x, tower.y + r + 8);
}

export function drawSpywareRevealArc(
  g: Phaser.GameObjects.Graphics,
  x: number,
  y: number,
  remainingMs: number,
  maxWindowMs: number,
): void {
  g.clear();
  const ratio = Phaser.Math.Clamp(remainingMs / maxWindowMs, 0, 1);
  g.lineStyle(2.5, 0x42ffd5, 0.92).beginPath()
    .arc(x, y, 28, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * ratio, false).strokePath();
}

export function spawnSpywareScanWave(
  scene: Phaser.Scene,
  x: number,
  y: number,
  radius: number,
  activeTweens: Set<Phaser.Tweens.Tween>,
  tempObjects: Set<Phaser.GameObjects.GameObject>,
): void {
  const ring = scene.add.graphics({ x, y }).setDepth(14);
  tempObjects.add(ring);
  const state = { r: 16, a: 1 };
  const tw = scene.tweens.add({
    targets: state,
    r: radius,
    a: 0,
    duration: 460,
    ease: 'Cubic.easeOut',
    onUpdate: () => {
      ring.clear()
        .fillStyle(0x42ffd5, 0.14 * state.a).fillCircle(0, 0, state.r)
        .lineStyle(4, 0x42ffd5, 0.92 * state.a).strokeCircle(0, 0, state.r);
    },
    onComplete: () => {
      activeTweens.delete(tw);
      tempObjects.delete(ring);
      ring.destroy();
    },
  });
  activeTweens.add(tw);
}
