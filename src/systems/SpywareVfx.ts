import Phaser from 'phaser';
import { NEON_PALETTE } from '../config/gameConfig.ts';
import type { MapBounds, Point2D } from '../config/mapPhases.ts';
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
  remainingCastMs: number,
  maxCastMs: number,
): void {
  g.clear();
  const progress = Phaser.Math.Clamp(1 - remainingCastMs / maxCastMs, 0, 1);
  const pulse = 0.5 + 0.5 * Math.sin(progress * Math.PI * 18);
  const r = 48 - progress * 16;

  // Caster alert halo + progress arc around Spyware
  g.lineStyle(2.5, NEON_PALETTE.crimson, 0.55 + 0.4 * pulse).strokeCircle(spyPos.x, spyPos.y, 30 + pulse * 5);
  g.lineStyle(3.2, NEON_PALETTE.yellow, 0.95).beginPath()
    .arc(spyPos.x, spyPos.y, 26, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (1 - progress), false).strokePath();

  // Channeling beam + traveling pulse packet toward target tower
  g.lineStyle(5, NEON_PALETTE.crimson, 0.22 + 0.18 * pulse).lineBetween(spyPos.x, spyPos.y, tower.x, tower.y);
  g.lineStyle(2.2, 0x00d9ff, 0.88).lineBetween(spyPos.x, spyPos.y, tower.x, tower.y);
  const travel = (progress * 4) % 1;
  const px = Phaser.Math.Linear(spyPos.x, tower.x, travel);
  const py = Phaser.Math.Linear(spyPos.y, tower.y, travel);
  g.fillStyle(NEON_PALETTE.crimson, 0.95).fillCircle(px, py, 5);

  // Target tower lock-on reticle
  g.fillStyle(NEON_PALETTE.crimson, 0.1 + 0.1 * pulse).fillCircle(tower.x, tower.y, r);
  g.lineStyle(3, NEON_PALETTE.crimson, 0.96).strokeCircle(tower.x, tower.y, r);
  g.lineStyle(2, NEON_PALETTE.white, 0.92)
    .lineBetween(tower.x - r - 9, tower.y, tower.x - r + 5, tower.y)
    .lineBetween(tower.x + r - 5, tower.y, tower.x + r + 9, tower.y)
    .lineBetween(tower.x, tower.y - r - 9, tower.x, tower.y - r + 5)
    .lineBetween(tower.x, tower.y + r - 5, tower.x, tower.y + r + 9);
}

export function drawSpywareRevealArc(
  g: Phaser.GameObjects.Graphics,
  x: number,
  y: number,
  remainingMs: number,
  maxWindowMs: number,
  color = 0x42ffd5,
): void {
  g.clear();
  const ratio = Phaser.Math.Clamp(remainingMs / maxWindowMs, 0, 1);
  g.lineStyle(2.6, color, 0.92).beginPath()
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

export function pickSpywareRoamPoint(bounds: MapBounds, activeTowers: readonly Tower[]): Point2D {
  if (activeTowers.length > 0 && Math.random() < 0.72) {
    const pick = activeTowers[Math.floor(Math.random() * activeTowers.length)];
    const a = Math.random() * Math.PI * 2;
    const d = 50 + Math.random() * 95;
    return { x: Math.round(pick.x + Math.cos(a) * d), y: Math.round(pick.y + Math.sin(a) * d) };
  }
  const pad = 160;
  return {
    x: Math.round(Phaser.Math.Linear(bounds.minX + pad, bounds.maxX - pad, 0.2 + Math.random() * 0.6)),
    y: Math.round(Phaser.Math.Linear(bounds.minY + pad, bounds.maxY - pad, 0.2 + Math.random() * 0.6)),
  };
}
