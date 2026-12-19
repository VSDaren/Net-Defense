import Phaser from 'phaser';
import { NEON_PALETTE } from '../config/gameConfig.ts';
import { drawPoly, drawStar } from './GeometricRecipes.ts';

export function drawWormBossSprite(g: Phaser.GameObjects.Graphics, c: number, s: number, color: number): void {
  // Segmented curved centipede/worm body with dark contour & bright fill;
  // rounded head with 2 long forward antennae and 2 small eyes; short geometric leg pairs on lateral segments.
  g.fillStyle(color, 0.14).fillCircle(c, c, 48 * s);

  // Curved spine coordinates from tail (-X) to head (+X)
  const segments = [
    { x: -33, y: 12, r: 7.2 },
    { x: -24, y: 15, r: 8.4 },
    { x: -13, y: 11, r: 9.6 },
    { x: -2, y: 2, r: 10.6 },
    { x: 9, y: -7, r: 11.4 },
    { x: 21, y: -8, r: 12.6 }, // Head
  ];

  // Lateral geometric short legs on body segments (20% structure)
  for (let i = 0; i < segments.length - 1; i += 1) {
    const seg = segments[i];
    const next = segments[i + 1];
    const ang = Math.atan2(next.y - seg.y, next.x - seg.x);
    const nx = -Math.sin(ang);
    const ny = Math.cos(ang);
    const sx = c + seg.x * s;
    const sy = c + seg.y * s;
    const legLen = (seg.r + 7.5) * s;
    for (const side of [-1, 1]) {
      const kx = sx + nx * side * legLen * 0.72 - Math.cos(ang) * 2.5 * s;
      const ky = sy + ny * side * legLen * 0.72 - Math.sin(ang) * 2.5 * s;
      const fx = sx + nx * side * legLen - Math.cos(ang) * 5.5 * s;
      const fy = sy + ny * side * legLen - Math.sin(ang) * 5.5 * s;
      g.lineStyle(3.2 * s, 0x0b1606, 1).beginPath().moveTo(sx, sy).lineTo(kx, ky).lineTo(fx, fy).strokePath();
      g.lineStyle(1.8 * s, color, 0.95).beginPath().moveTo(sx, sy).lineTo(kx, ky).lineTo(fx, fy).strokePath();
    }
  }

  // Long forward antennae from head
  const head = segments[segments.length - 1];
  const hx = c + head.x * s;
  const hy = c + head.y * s;
  for (const dir of [-1, 1]) {
    const mx = hx + 13 * s;
    const my = hy + dir * 10 * s;
    const tx = hx + 24 * s;
    const ty = hy + dir * 16 * s;
    g.lineStyle(3.4 * s, 0x081304, 1).beginPath().moveTo(hx + 6 * s, hy + dir * 4 * s).lineTo(mx, my).lineTo(tx, ty).strokePath();
    g.lineStyle(2 * s, color, 1).beginPath().moveTo(hx + 6 * s, hy + dir * 4 * s).lineTo(mx, my).lineTo(tx, ty).strokePath();
    g.fillStyle(NEON_PALETTE.white, 1).fillCircle(tx, ty, 2 * s);
  }

  // Successive rings from tail to head (70% base silhouette: dark contour + bright fill)
  for (let i = 0; i < segments.length; i += 1) {
    const seg = segments[i];
    const sx = c + seg.x * s;
    const sy = c + seg.y * s;
    const r = seg.r * s;
    g.fillStyle(0x091405, 1).fillCircle(sx, sy, r + 2.4 * s);
    g.fillStyle(0x3a6e10, 0.98).fillCircle(sx, sy, r);
    g.fillStyle(color, 0.88).fillCircle(sx, sy, r * 0.74);
    g.lineStyle(2.2 * s, 0x071004, 1).strokeCircle(sx, sy, r);
    if (i < segments.length - 1) {
      g.fillStyle(NEON_PALETTE.white, 0.75).fillCircle(sx, sy, r * 0.24);
    }
  }

  // 2 small emissive eyes on rounded head (10% focal points)
  g.fillStyle(0x050a03, 1).fillCircle(hx + 5.5 * s, hy - 4.5 * s, 2.7 * s).fillCircle(hx + 5.5 * s, hy + 4.5 * s, 2.7 * s);
  g.fillStyle(NEON_PALETTE.white, 1).fillCircle(hx + 6.2 * s, hy - 4.5 * s, 1.5 * s).fillCircle(hx + 6.2 * s, hy + 4.5 * s, 1.5 * s);
}

export function drawTrojanBossSprite(g: Phaser.GameObjects.Graphics, c: number, s: number, color: number): void {
  // Stylized geometric Trojan Horse (arched neck, marked mane, defined torso & tail)
  // mounted on a horizontal flat platform with 2 circular wheels with central axle.
  g.fillStyle(color, 0.14).fillCircle(c, c, 48 * s);

  // Defined geometric tail (-X left)
  const tail: Phaser.Math.Vector2[] = [
    new Phaser.Math.Vector2(c - 22 * s, c - 4 * s),
    new Phaser.Math.Vector2(c - 34 * s, c + 1 * s),
    new Phaser.Math.Vector2(c - 31 * s, c + 14 * s),
    new Phaser.Math.Vector2(c - 24 * s, c + 9 * s),
  ];
  g.fillStyle(0x160826, 0.98).fillPoints(tail, true);
  g.lineStyle(2.2 * s, color, 1).strokePoints(tail, true, true);

  // Marked geometric mane Ridges along arched neck
  const mane: Phaser.Math.Vector2[] = [
    new Phaser.Math.Vector2(c - 1 * s, c - 11 * s),
    new Phaser.Math.Vector2(c - 6 * s, c - 18 * s),
    new Phaser.Math.Vector2(c + 2 * s, c - 24 * s),
    new Phaser.Math.Vector2(c - 1 * s, c - 31 * s),
    new Phaser.Math.Vector2(c + 9 * s, c - 36 * s),
    new Phaser.Math.Vector2(c + 13 * s, c - 28 * s),
  ];
  g.fillStyle(0x2d0d4d, 1).fillPoints(mane, true);
  g.lineStyle(1.9 * s, NEON_PALETTE.magenta, 0.95).strokePoints(mane, true, true);

  // Horse torso + legs + arched neck + head silhouette (70% clean base)
  const torso: Phaser.Math.Vector2[] = [
    new Phaser.Math.Vector2(c - 22 * s, c - 7 * s),
    new Phaser.Math.Vector2(c + 3 * s, c - 9 * s),
    new Phaser.Math.Vector2(c + 11 * s, c - 33 * s),
    new Phaser.Math.Vector2(c + 17 * s, c - 38 * s), // Ear tip
    new Phaser.Math.Vector2(c + 20 * s, c - 32 * s),
    new Phaser.Math.Vector2(c + 31 * s, c - 25 * s), // Snout facing +X
    new Phaser.Math.Vector2(c + 27 * s, c - 18 * s),
    new Phaser.Math.Vector2(c + 17 * s, c - 19 * s),
    new Phaser.Math.Vector2(c + 15 * s, c + 4 * s),
    new Phaser.Math.Vector2(c + 17 * s, c + 20 * s), // Front leg
    new Phaser.Math.Vector2(c + 9 * s, c + 20 * s),
    new Phaser.Math.Vector2(c + 7 * s, c + 7 * s),
    new Phaser.Math.Vector2(c - 11 * s, c + 7 * s),
    new Phaser.Math.Vector2(c - 13 * s, c + 20 * s), // Rear leg
    new Phaser.Math.Vector2(c - 21 * s, c + 20 * s),
  ];
  g.fillStyle(0x11071f, 0.98).fillPoints(torso, true);
  g.lineStyle(2.6 * s, color, 1).strokePoints(torso, true, true);

  // Structural bevel lines inside torso (20%)
  g.lineStyle(1.6 * s, 0x7a2cff, 0.75)
    .lineBetween(c - 16 * s, c - 1 * s, c + 9 * s, c - 1 * s)
    .lineBetween(c + 6 * s, c - 9 * s, c + 15 * s, c - 24 * s);

  // Horizontal flat platform
  g.fillStyle(0x190c2e, 1).fillRoundedRect(c - 32 * s, c + 20 * s, 62 * s, 7 * s, 2 * s);
  g.lineStyle(2.2 * s, color, 1).strokeRoundedRect(c - 32 * s, c + 20 * s, 62 * s, 7 * s, 2 * s);

  // 2 circular wheels with central axle
  for (const wx of [c - 18 * s, c + 15 * s]) {
    const wy = c + 28 * s;
    g.fillStyle(0x0b0514, 1).fillCircle(wx, wy, 8.2 * s);
    g.lineStyle(2.4 * s, color, 1).strokeCircle(wx, wy, 8.2 * s);
    g.lineStyle(1.4 * s, NEON_PALETTE.magenta, 0.8)
      .lineBetween(wx - 6 * s, wy, wx + 6 * s, wy)
      .lineBetween(wx, wy - 6 * s, wx, wy + 6 * s);
    g.fillStyle(NEON_PALETTE.white, 1).fillCircle(wx, wy, 2.5 * s);
  }

  // Emissive Trojan eye & core sigil (10%)
  g.fillStyle(NEON_PALETTE.magenta, 1).fillCircle(c + 19 * s, c - 27 * s, 2.4 * s);
  g.fillStyle(NEON_PALETTE.white, 1).fillCircle(c + 19.6 * s, c - 27 * s, 1.1 * s);
  g.fillStyle(NEON_PALETTE.crimson, 0.95).fillCircle(c - 4 * s, c - 1 * s, 3.4 * s);
}

export function drawLegacyBossHiRes(
  g: Phaser.GameObjects.Graphics,
  type: string,
  c: number,
  s: number,
  color: number,
  sides: number,
): void {
  g.fillStyle(color, 0.16).fillCircle(c, c, 44 * s);
  g.lineStyle(2 * s, color, 0.55).strokeCircle(c, c, 42 * s);
  g.lineStyle(1.5 * s, NEON_PALETTE.white, 0.35).strokeCircle(c, c, 37 * s);

  for (let i = 0; i < sides; i += 1) {
    const a = (i * Math.PI * 2) / sides;
    g.lineStyle(3 * s, 0x26344d, 1).lineBetween(c + Math.cos(a) * 16 * s, c + Math.sin(a) * 16 * s, c + Math.cos(a) * 40 * s, c + Math.sin(a) * 40 * s);
    g.fillStyle(color, 0.9).fillCircle(c + Math.cos(a) * 38 * s, c + Math.sin(a) * 38 * s, 3.2 * s);
  }

  drawPoly(g, c, c, 32 * s, sides, Math.PI / sides, 0x0d1424, color, 3 * s);
  drawPoly(g, c, c, 23 * s, sides, 0, 0x1a1026, NEON_PALETTE.white, 1.6 * s);

  if (type === 'DDOS_OVERLORD') {
    drawStar(g, c, c, 6, 20 * s, 8 * s, NEON_PALETTE.surface, NEON_PALETTE.red, 2.2 * s);
    g.lineStyle(2 * s, NEON_PALETTE.orange, 0.9).strokeCircle(c, c, 14 * s);
  } else if (type === 'EMP_JUGGERNAUT') {
    g.lineStyle(2.5 * s, 0x2890ff, 0.95).strokeRect(c - 15 * s, c - 15 * s, 30 * s, 30 * s);
    g.lineStyle(2 * s, NEON_PALETTE.cyan, 0.95).strokeRect(c - 9 * s, c - 9 * s, 18 * s, 18 * s);
  } else if (type === 'ZERO_DAY_PHANTOM') {
    drawStar(g, c, c, 4, 22 * s, 7 * s, NEON_PALETTE.surface, NEON_PALETTE.cyan, 2.2 * s);
  } else if (type === 'BOTNET_HIVEMIND') {
    drawPoly(g, c, c, 20 * s, 6, 0, 0x241a04, NEON_PALETTE.yellow, 2.4 * s);
    for (let i = 0; i < 6; i += 1) {
      const a = (i * Math.PI) / 3;
      g.fillStyle(NEON_PALETTE.yellow, 0.95).fillCircle(c + Math.cos(a) * 20 * s, c + Math.sin(a) * 20 * s, 3.5 * s);
    }
  } else if (type === 'QUANTUM_DECRYPTOR') {
    drawPoly(g, c, c, 22 * s, 4, 0, 0x091e26, NEON_PALETTE.cyan, 2.4 * s);
    drawPoly(g, c, c, 14 * s, 4, Math.PI / 4, 0x1d0e2e, NEON_PALETTE.magenta, 2 * s);
  } else {
    drawStar(g, c, c, 6, 20 * s, 9 * s, NEON_PALETTE.surface, NEON_PALETTE.lime, 2.2 * s);
  }

  g.fillStyle(color, 1).fillCircle(c, c, 8 * s);
  g.fillStyle(NEON_PALETTE.white, 1).fillCircle(c, c, 3.5 * s);
}
