import Phaser from 'phaser';
import { NEON_PALETTE } from '../config/gameConfig.ts';

export const TEXTURE_SUPERSAMPLE = 3;

export function drawPoly(
  g: Phaser.GameObjects.Graphics,
  cx: number,
  cy: number,
  r: number,
  sides: number,
  rot: number,
  fill: number,
  stroke: number,
  lineW: number,
  fillAlpha = 0.96,
): void {
  const pts: Phaser.Math.Vector2[] = [];
  for (let i = 0; i < sides; i += 1) {
    const a = rot + (i * Math.PI * 2) / sides;
    pts.push(new Phaser.Math.Vector2(cx + Math.cos(a) * r, cy + Math.sin(a) * r));
  }
  g.fillStyle(fill, fillAlpha).fillPoints(pts, true);
  g.lineStyle(lineW, stroke, 1).strokePoints(pts, true, true);
}

export function drawStar(
  g: Phaser.GameObjects.Graphics,
  cx: number,
  cy: number,
  spikes: number,
  outerR: number,
  innerR: number,
  fill: number,
  stroke: number,
  lineW: number,
): void {
  const pts: Phaser.Math.Vector2[] = [];
  for (let i = 0; i < spikes * 2; i += 1) {
    const r = i % 2 === 0 ? outerR : innerR;
    const a = -Math.PI / 2 + (i * Math.PI) / spikes;
    pts.push(new Phaser.Math.Vector2(cx + Math.cos(a) * r, cy + Math.sin(a) * r));
  }
  g.fillStyle(fill, 0.96).fillPoints(pts, true);
  g.lineStyle(lineW, stroke, 1).strokePoints(pts, true, true);
}

export function drawCommonVirus(g: Phaser.GameObjects.Graphics, c: number, s: number, color: number): void {
  // 70% dark insect silhouette (compact oval abdomen + circular head facing +X), 20% angular legs, 10% emissive eyes/core
  g.fillStyle(color, 0.16).fillCircle(c, c, 21 * s);
  // 6 thin angular legs (3 pairs)
  const legBases = [-7 * s, -1 * s, 5 * s];
  g.lineStyle(2.2 * s, color, 0.95);
  legBases.forEach((lx, idx) => {
    const spread = (idx - 1) * 4.5 * s;
    for (const dir of [-1, 1]) {
      const kx = c + lx + spread * 0.5;
      const ky = c + dir * 13 * s;
      const fx = c + lx + spread * 1.15 - 2 * s;
      const fy = c + dir * 20 * s;
      g.beginPath().moveTo(c + lx, c + dir * 5 * s).lineTo(kx, ky).lineTo(fx, fy).strokePath();
    }
  });
  // Oval body (70% clean dark base)
  g.fillStyle(0x0b0718, 0.98).fillEllipse(c - 3 * s, c, 21 * s, 14 * s);
  g.lineStyle(2.2 * s, color, 1).strokeEllipse(c - 3 * s, c, 21 * s, 14 * s);
  // Structural dorsal seam (20%)
  g.lineStyle(1.4 * s, 0x3b2463, 0.9).lineBetween(c - 12 * s, c, c + 4 * s, c);
  // Circular head facing right (+X)
  g.fillStyle(0x120b26, 1).fillCircle(c + 9 * s, c, 6.2 * s);
  g.lineStyle(2 * s, color, 1).strokeCircle(c + 9 * s, c, 6.2 * s);
  // Emissive focal points (10%)
  g.fillStyle(NEON_PALETTE.white, 1).fillCircle(c + 11.5 * s, c - 2.4 * s, 1.6 * s).fillCircle(c + 11.5 * s, c + 2.4 * s, 1.6 * s);
  g.fillStyle(color, 1).fillCircle(c - 3 * s, c, 2.4 * s);
}

export function drawDosPkg(g: Phaser.GameObjects.Graphics, c: number, s: number, color: number): void {
  // Isometric geometric cube/box with marked lid + angry face (slanted eyebrows + zigzag toothed mouth)
  g.fillStyle(color, 0.16).fillCircle(c, c, 24 * s);
  const top: Phaser.Math.Vector2[] = [
    new Phaser.Math.Vector2(c, c - 18 * s),
    new Phaser.Math.Vector2(c + 17 * s, c - 9 * s),
    new Phaser.Math.Vector2(c, c - 1 * s),
    new Phaser.Math.Vector2(c - 17 * s, c - 9 * s),
  ];
  const leftFace: Phaser.Math.Vector2[] = [
    new Phaser.Math.Vector2(c - 17 * s, c - 9 * s),
    new Phaser.Math.Vector2(c, c - 1 * s),
    new Phaser.Math.Vector2(c, c + 17 * s),
    new Phaser.Math.Vector2(c - 17 * s, c + 8 * s),
  ];
  const rightFace: Phaser.Math.Vector2[] = [
    new Phaser.Math.Vector2(c, c - 1 * s),
    new Phaser.Math.Vector2(c + 17 * s, c - 9 * s),
    new Phaser.Math.Vector2(c + 17 * s, c + 8 * s),
    new Phaser.Math.Vector2(c, c + 17 * s),
  ];
  g.fillStyle(0x160b07, 0.98).fillPoints(leftFace, true);
  g.fillStyle(0x211009, 0.98).fillPoints(rightFace, true);
  g.fillStyle(0x2e170d, 1).fillPoints(top, true);
  g.lineStyle(2.2 * s, color, 1).strokePoints(leftFace, true, true).strokePoints(rightFace, true, true).strokePoints(top, true, true);
  // Marked lid rim
  g.lineStyle(1.6 * s, NEON_PALETTE.yellow, 0.75)
    .lineBetween(c - 17 * s, c - 5 * s, c, c + 3 * s)
    .lineBetween(c, c + 3 * s, c + 17 * s, c - 5 * s);
  // Angry expression across front (slanted eyebrows + glowing eyes + zigzag mouth)
  g.lineStyle(2.2 * s, NEON_PALETTE.white, 1)
    .lineBetween(c - 11 * s, c - 2 * s, c - 4 * s, c + 2 * s)
    .lineBetween(c + 11 * s, c - 2 * s, c + 4 * s, c + 2 * s);
  g.fillStyle(NEON_PALETTE.yellow, 1).fillCircle(c - 7 * s, c + 3.5 * s, 1.9 * s).fillCircle(c + 7 * s, c + 3.5 * s, 1.9 * s);
  // Zigzag toothed mouth
  g.lineStyle(1.9 * s, NEON_PALETTE.yellow, 0.98).beginPath()
    .moveTo(c - 10 * s, c + 9 * s)
    .lineTo(c - 6 * s, c + 12 * s)
    .lineTo(c - 2 * s, c + 8.5 * s)
    .lineTo(c + 2 * s, c + 12 * s)
    .lineTo(c + 6 * s, c + 8.5 * s)
    .lineTo(c + 10 * s, c + 11.5 * s)
    .strokePath();
}

export function drawDosUnit(g: Phaser.GameObjects.Graphics, c: number, s: number, color: number): void {
  // Small document/file icon with folded corner, simplified angry face, and short legs on sides
  g.fillStyle(color, 0.16).fillCircle(c, c, 17 * s);
  // Short lateral legs
  g.lineStyle(2.1 * s, color, 0.95)
    .lineBetween(c - 9 * s, c + 3 * s, c - 14 * s, c + 6 * s)
    .lineBetween(c - 9 * s, c + 8 * s, c - 14 * s, c + 12 * s)
    .lineBetween(c + 9 * s, c + 3 * s, c + 14 * s, c + 6 * s)
    .lineBetween(c + 9 * s, c + 8 * s, c + 14 * s, c + 12 * s);
  // Document body with folded top-right corner
  const doc: Phaser.Math.Vector2[] = [
    new Phaser.Math.Vector2(c - 9 * s, c - 12 * s),
    new Phaser.Math.Vector2(c + 4 * s, c - 12 * s),
    new Phaser.Math.Vector2(c + 9 * s, c - 7 * s),
    new Phaser.Math.Vector2(c + 9 * s, c + 12 * s),
    new Phaser.Math.Vector2(c - 9 * s, c + 12 * s),
  ];
  g.fillStyle(0x1b0912, 0.98).fillPoints(doc, true);
  g.lineStyle(2.1 * s, color, 1).strokePoints(doc, true, true);
  // Folded corner flap
  g.fillStyle(0x361121, 1).fillTriangle(c + 4 * s, c - 12 * s, c + 4 * s, c - 7 * s, c + 9 * s, c - 7 * s);
  g.lineStyle(1.6 * s, NEON_PALETTE.white, 0.9).strokeTriangle(c + 4 * s, c - 12 * s, c + 4 * s, c - 7 * s, c + 9 * s, c - 7 * s);
  // Simplified angry face
  g.lineStyle(1.8 * s, NEON_PALETTE.white, 1)
    .lineBetween(c - 6 * s, c - 3 * s, c - 2 * s, c - 1 * s)
    .lineBetween(c + 6 * s, c - 3 * s, c + 2 * s, c - 1 * s);
  g.fillStyle(NEON_PALETTE.yellow, 1).fillCircle(c - 4 * s, c + 1 * s, 1.4 * s).fillCircle(c + 4 * s, c + 1 * s, 1.4 * s);
  g.lineStyle(1.7 * s, color, 1).beginPath()
    .moveTo(c - 5 * s, c + 7 * s).lineTo(c, c + 4.5 * s).lineTo(c + 5 * s, c + 7 * s).strokePath();
}

export function drawSpywareSprite(g: Phaser.GameObjects.Graphics, c: number, s: number, color: number): void {
  // Geometric eye/lens silhouette, concentric rings, analysis reticle, glowing pupil
  g.fillStyle(color, 0.14).fillCircle(c, c, 28 * s);
  // Outer eye almond silhouette (70%)
  const eyePts: Phaser.Math.Vector2[] = [];
  for (let i = 0; i <= 16; i += 1) {
    const t = (i / 16) * Math.PI;
    eyePts.push(new Phaser.Math.Vector2(c - Math.cos(t) * 24 * s, c - Math.sin(t) * 14 * s));
  }
  for (let i = 16; i >= 0; i -= 1) {
    const t = (i / 16) * Math.PI;
    eyePts.push(new Phaser.Math.Vector2(c - Math.cos(t) * 24 * s, c + Math.sin(t) * 14 * s));
  }
  g.fillStyle(0x071824, 0.96).fillPoints(eyePts, true);
  g.lineStyle(2.4 * s, color, 1).strokePoints(eyePts, true, true);
  // Concentric lens rings & reticle (20%)
  g.lineStyle(1.8 * s, 0x42ffd5, 0.9).strokeCircle(c, c, 11.5 * s);
  g.lineStyle(1.3 * s, NEON_PALETTE.white, 0.7).strokeCircle(c, c, 7.5 * s);
  g.lineStyle(1.5 * s, color, 0.85)
    .lineBetween(c - 18 * s, c, c - 12 * s, c)
    .lineBetween(c + 12 * s, c, c + 18 * s, c)
    .lineBetween(c, c - 17 * s, c, c - 12 * s)
    .lineBetween(c, c + 12 * s, c, c + 17 * s);
  // Focal iris/pupil (10%)
  g.fillStyle(color, 1).fillCircle(c, c, 4.4 * s);
  g.fillStyle(NEON_PALETTE.white, 1).fillCircle(c + 1.2 * s, c - 1.2 * s, 1.8 * s);
}
