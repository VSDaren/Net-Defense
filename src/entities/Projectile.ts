import Phaser from 'phaser';
import { NEON_PALETTE, type TowerType } from '../config/gameConfig.ts';
import type { Enemy } from './Enemy.ts';

export type ProjectileKind = 'bolt' | 'laser' | 'emp';

export interface ProjectileConfig {
  readonly kind: ProjectileKind;
  readonly originX: number;
  readonly originY: number;
  readonly target?: Enemy;
  readonly maxRadius?: number;
  readonly damage: number;
  readonly speed: number;
  readonly color: number;
  readonly isCrit?: boolean;
  readonly splashRadius?: number;
  readonly enemies?: readonly Enemy[];
  readonly pierce?: boolean;
  readonly sourceTowerType?: TowerType;
}

function distToSegment(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax; const dy = by - ay; const lenSq = dx * dx + dy * dy;
  const t = lenSq === 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

export class Projectile extends Phaser.GameObjects.Graphics {
  public isExpired = false;

  private readonly kind: ProjectileKind;
  private readonly target?: Enemy;
  private readonly damage: number;
  private readonly speed: number;
  private readonly color: number;
  private readonly originX: number;
  private readonly originY: number;
  private readonly maxRadius: number;
  private readonly isCrit: boolean;
  private readonly splashRadius: number;
  private readonly enemies?: readonly Enemy[];
  private readonly pierce: boolean;
  private readonly sourceTowerType?: TowerType;
  private readonly hitSet = new Set<Enemy>();
  private pierceDir: { x: number; y: number } | null = null;
  private pierceLeft = 0;
  private lastTargetX: number;
  private lastTargetY: number;
  private effectLifetimeMs: number;
  private readonly effectMaxLifetimeMs: number;

  constructor(scene: Phaser.Scene, config: ProjectileConfig) {
    super(scene, { x: config.originX, y: config.originY });

    this.kind = config.kind;
    this.target = config.target;
    this.damage = config.damage;
    this.speed = config.speed;
    this.color = config.color;
    this.originX = config.originX;
    this.originY = config.originY;
    this.maxRadius = config.maxRadius ?? 170;
    this.isCrit = Boolean(config.isCrit);
    this.splashRadius = config.splashRadius ?? 0;
    this.enemies = config.enemies;
    this.pierce = Boolean(config.pierce);
    this.sourceTowerType = config.sourceTowerType;
    this.lastTargetX = config.target?.x ?? config.originX;
    this.lastTargetY = config.target?.y ?? config.originY;
    this.effectMaxLifetimeMs = this.kind === 'emp' ? 280 : 190;
    this.effectLifetimeMs = this.effectMaxLifetimeMs;

    scene.add.existing(this);

    if (this.kind === 'laser') {
      this.setPosition(0, 0);
      this.target?.takeDamage(this.damage, false, this.isCrit, false, this.sourceTowerType);
      if (this.target) { this.hitSet.add(this.target); this.triggerExploitBounce(this.target); }
      if (this.pierce) { this.pierceLine(); }
      this.applySplash(this.lastTargetX, this.lastTargetY, this.target);
      this.drawLaser(1);
    } else if (this.kind === 'emp') {
      this.drawEmpWave(0);
    } else {
      this.drawBolt();
    }
  }

  public override update(_time: number, delta: number): void {
    if (this.isExpired) {
      return;
    }

    if (this.kind === 'laser' || this.kind === 'emp') {
      this.effectLifetimeMs -= delta;
      if (this.effectLifetimeMs <= 0) {
        this.expire();
        return;
      }
      const ratio = this.effectLifetimeMs / this.effectMaxLifetimeMs;
      if (this.kind === 'laser') {
        this.drawLaser(ratio);
      } else {
        this.drawEmpWave(1 - ratio);
      }
      return;
    }

    if (this.pierceDir) { this.stepPierce(delta); return; }
    if (this.target?.isActiveTarget) {
      this.lastTargetX = this.target.x;
      this.lastTargetY = this.target.y;
    }

    const dx = this.lastTargetX - this.x;
    const dy = this.lastTargetY - this.y;
    const distance = Math.hypot(dx, dy);
    const step = (this.speed * delta) / 1000;

    if (distance <= Math.max(step, 12)) {
      const hitTarget = this.target;
      if (hitTarget?.isActiveTarget) {
        hitTarget.takeDamage(this.damage, true, this.isCrit, false, this.sourceTowerType);
        this.hitSet.add(hitTarget);
      }
      if (hitTarget) { this.triggerExploitBounce(hitTarget); }
      this.applySplash(this.lastTargetX, this.lastTargetY, hitTarget);
      if (this.pierce && distance > 0.001) { this.pierceDir = { x: dx / distance, y: dy / distance }; this.pierceLeft = 280; return; }
      this.expire();
      return;
    }

    this.x += (dx / distance) * step;
    this.y += (dy / distance) * step;
    this.rotation = Math.atan2(dy, dx);
    if (this.pierce) { this.hitAlong(); }
  }

  private stepPierce(delta: number): void {
    const dir = this.pierceDir;
    if (!dir) { return; }
    const step = (this.speed * delta) / 1000;
    this.x += dir.x * step; this.y += dir.y * step; this.pierceLeft -= step;
    this.hitAlong();
    if (this.pierceLeft <= 0) { this.expire(); }
  }

  private hitAlong(): void {
    for (const e of this.enemies ?? []) {
      if (!e.isActiveTarget || this.hitSet.has(e)) { continue; }
      if (Math.hypot(e.x - this.x, e.y - this.y) <= e.definition.radius + 10) { this.hitSet.add(e); e.takeDamage(this.damage, true, false); }
    }
  }

  private pierceLine(): void {
    const dx = this.lastTargetX - this.originX; const dy = this.lastTargetY - this.originY; const len = Math.hypot(dx, dy);
    if (len < 1) { return; }
    const ex = this.lastTargetX + (dx / len) * 140; const ey = this.lastTargetY + (dy / len) * 140;
    for (const e of this.enemies ?? []) {
      if (!e.isActiveTarget || this.hitSet.has(e)) { continue; }
      if (distToSegment(e.x, e.y, this.originX, this.originY, ex, ey) <= e.definition.radius + 8) { this.hitSet.add(e); e.takeDamage(this.damage, false, false); }
    }
  }

  private drawBolt(): void {
    this.clear();
    this.lineStyle(5, this.color, 0.3);
    this.lineBetween(-10, 0, 7, 0);
    this.lineStyle(2, this.color, 1);
    this.lineBetween(-8, 0, 7, 0);
    this.fillStyle(NEON_PALETTE.white, 0.95);
    this.fillCircle(5, 0, 2.5);
  }

  private drawLaser(alphaRatio: number): void {
    const a = Phaser.Math.Clamp(alphaRatio, 0, 1);
    this.clear();
    this.lineStyle(8, this.color, 0.25 * a);
    this.lineBetween(this.originX, this.originY, this.lastTargetX, this.lastTargetY);
    this.lineStyle(3, this.color, 0.95 * a);
    this.lineBetween(this.originX, this.originY, this.lastTargetX, this.lastTargetY);
    this.lineStyle(1.5, NEON_PALETTE.white, a);
    this.lineBetween(this.originX, this.originY, this.lastTargetX, this.lastTargetY);
    this.fillStyle(this.color, 0.8 * a);
    this.fillCircle(this.lastTargetX, this.lastTargetY, 9 * a + 2);
  }

  private drawEmpWave(progress: number): void {
    const p = Phaser.Math.Clamp(progress, 0, 1);
    const alpha = 1 - p;
    const radius = 16 + (this.maxRadius - 16) * p;
    this.clear();
    this.fillStyle(this.color, 0.08 * alpha);
    this.fillCircle(0, 0, radius);
    this.lineStyle(7, this.color, 0.28 * alpha);
    this.strokeCircle(0, 0, radius);
    this.lineStyle(2.5, this.color, 0.95 * alpha);
    this.strokeCircle(0, 0, radius);
    this.lineStyle(1.2, NEON_PALETTE.white, 0.85 * alpha);
    this.strokeCircle(0, 0, radius * 0.96);
  }

  private applySplash(cx: number, cy: number, primary?: Enemy): void {
    if (this.splashRadius <= 0 || !this.enemies) { return; }
    const rSq = this.splashRadius * this.splashRadius;
    const splashDmg = Math.max(1, Math.round(this.damage * 0.55));
    for (const e of this.enemies) {
      if (e === primary || !e.isActiveTarget) { continue; }
      if ((e.x - cx) ** 2 + (e.y - cy) ** 2 <= rSq) { e.takeDamage(splashDmg, false, false); }
    }
    const ring = this.scene.add.circle(cx, cy, this.splashRadius * 0.4, this.color, 0.14).setStrokeStyle(2, this.color, 0.8).setDepth(7);
    this.scene.tweens.add({ targets: ring, scale: 2.3, alpha: 0, duration: 180, onComplete: () => ring.destroy() });
  }

  private triggerExploitBounce(source: Enemy): void {
    if (source.exploitMarkMs <= 0 || !this.enemies) { return; }
    const sx = this.lastTargetX; const sy = this.lastTargetY;
    let nearest: Enemy | null = null; let bestDist = Infinity;
    for (const e of this.enemies) {
      if (e === source || !e.isActiveTarget) { continue; }
      const d = Math.hypot(e.x - sx, e.y - sy);
      if (d < bestDist) { bestDist = d; nearest = e; }
    }
    if (!nearest) { return; }
    const tx = nearest.x; const ty = nearest.y;
    nearest.takeDamage(this.damage * 0.45, true, false, true);
    const arc = this.scene.add.graphics().setDepth(8);
    arc.lineStyle(5, NEON_PALETTE.pink, 0.3).lineBetween(sx, sy, tx, ty);
    arc.lineStyle(2, NEON_PALETTE.pink, 0.95).lineBetween(sx, sy, tx, ty);
    arc.fillStyle(NEON_PALETTE.white, 0.95).fillCircle(tx, ty, 3.5);
    this.scene.tweens.add({ targets: arc, alpha: 0, duration: 180, onComplete: () => arc.destroy() });
  }

  private expire(): void {
    this.isExpired = true;
    this.destroy();
  }
}
