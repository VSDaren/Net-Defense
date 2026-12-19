import Phaser from 'phaser';
import { NEON_PALETTE } from '../config/gameConfig.ts';

export function spawnFloatingText(
  scene: Phaser.Scene,
  x: number,
  y: number,
  message: string,
  colorHex: string,
): void {
  const txt = scene.add.text(x, y, message, {
    fontFamily: 'monospace',
    fontSize: '15px',
    fontStyle: 'bold',
    color: colorHex,
    stroke: '#05070d',
    strokeThickness: 3,
  }).setOrigin(0.5).setDepth(16);

  scene.tweens.add({
    targets: txt,
    y: y - 30,
    alpha: 0,
    duration: 580,
    ease: 'Cubic.easeOut',
    onComplete: () => txt.destroy(),
  });
}

export function spawnNeonExplosion(
  scene: Phaser.Scene,
  x: number,
  y: number,
  color: number,
  count = 8,
): void {
  for (let i = 0; i < count; i += 1) {
    const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.35;
    const dist = 22 + Math.random() * 24;
    const shard = scene.add.graphics({ x, y }).setDepth(14);
    shard.fillStyle(color, 0.95).fillTriangle(6, 0, -4, -3.5, -4, 3.5);
    shard.lineStyle(1, NEON_PALETTE.white, 0.9).strokeTriangle(6, 0, -4, -3.5, -4, 3.5);
    shard.rotation = angle;

    scene.tweens.add({
      targets: shard,
      x: x + Math.cos(angle) * dist,
      y: y + Math.sin(angle) * dist,
      scale: 0.2,
      alpha: 0,
      duration: 360,
      ease: 'Cubic.easeOut',
      onComplete: () => shard.destroy(),
    });
  }
}

export function spawnGlobalPurgeWave(scene: Phaser.Scene, x: number, y: number): void {
  const ring = scene.add.graphics({ x, y }).setDepth(15);
  const state = { r: 24, a: 1 };
  scene.tweens.add({
    targets: state,
    r: 1450,
    a: 0,
    duration: 480,
    ease: 'Quad.easeOut',
    onUpdate: () => {
      ring.clear();
      ring.lineStyle(10, NEON_PALETTE.cyan, 0.3 * state.a).strokeCircle(0, 0, state.r);
      ring.lineStyle(3, NEON_PALETTE.white, 0.95 * state.a).strokeCircle(0, 0, state.r);
    },
    onComplete: () => ring.destroy(),
  });
}
