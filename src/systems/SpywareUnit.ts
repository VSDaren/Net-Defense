import Phaser from 'phaser';
import { NEON_PALETTE } from '../config/gameConfig.ts';
import type { MapBounds, Point2D } from '../config/mapPhases.ts';
import { Enemy } from '../entities/Enemy.ts';
import type { Tower } from '../entities/Tower.ts';
import { soundFX } from '../utils/SoundFX.ts';
import { SPRITE_KEYS, SpriteFactory } from '../utils/SpriteFactory.ts';
import { spawnFloatingText, spawnNeonExplosion } from '../utils/VfxHelper.ts';
import { drawSpywareBgRings, drawSpywareEraseReticle, drawSpywareRevealArc } from './SpywareVfx.ts';

export const TELEGRAPH_DURATION_MS = 1500;
export const REVEAL_WINDOW_MS = 11500;

export interface SpywareUnitCallbacks {
  readonly getBounds: () => MapBounds;
  readonly getPhase: () => number;
  readonly getTowers: () => readonly Tower[];
  readonly getEraseIntervalMs: () => number;
  readonly onEraseTower: (tower: Tower) => void;
  readonly onKilled: (unit: SpywareUnit, rewardCpu: number) => void;
  readonly onAlert: (text: string, colorHex: string) => void;
}

export class SpywareUnit {
  public pos: Point2D;
  public isDead = false;
  private readonly scene: Phaser.Scene;
  private readonly cb: SpywareUnitCallbacks;
  private readonly bgContainer: Phaser.GameObjects.Container;
  private readonly bgSprite: Phaser.GameObjects.Image;
  private readonly bgRingsGfx: Phaser.GameObjects.Graphics;
  private readonly reticleGfx: Phaser.GameObjects.Graphics;
  private targetRoam: Point2D;
  private eraseTimerMs: number;
  private telegraphMs = 0;
  private targetTower: Tower | null = null;
  private revealRemainingMs = 0;
  private revealedEnemy: Enemy | null = null;
  private savedHpRatio = 1;
  private ringAngle = Math.random() * Math.PI * 2;

  constructor(scene: Phaser.Scene, startPos: Point2D, cb: SpywareUnitCallbacks) {
    this.scene = scene;
    this.cb = cb;
    this.pos = { ...startPos };
    this.targetRoam = { ...startPos };
    this.eraseTimerMs = cb.getEraseIntervalMs();
    this.bgContainer = scene.add.container(this.pos.x, this.pos.y).setDepth(3);
    this.bgRingsGfx = scene.add.graphics();
    this.bgSprite = SpriteFactory.applyHiResSize(
      scene.add.image(0, 0, SPRITE_KEYS.enemy('SPYWARE')),
      SPRITE_KEYS.enemy('SPYWARE'),
    ).setAlpha(0.32);
    this.bgContainer.add([this.bgRingsGfx, this.bgSprite]);
    this.reticleGfx = scene.add.graphics().setDepth(14);
    this.pickNextRoamPoint();
  }

  public get exposedEnemy(): Enemy | null {
    return this.revealedEnemy && this.revealedEnemy.isActiveTarget ? this.revealedEnemy : null;
  }

  public syncEraseCooldownCap(maxMs: number): void {
    if (this.eraseTimerMs > maxMs) {
      this.eraseTimerMs = maxMs;
    }
  }

  public tryReveal(x: number, y: number, radius: number): boolean {
    if (this.isDead) { return false; }
    const exposed = this.exposedEnemy;
    if (exposed) {
      if (Math.hypot(exposed.x - x, exposed.y - y) <= radius) {
        this.revealRemainingMs = REVEAL_WINDOW_MS;
        spawnFloatingText(this.scene, exposed.x, exposed.y - 28, 'EXPOSICIÓN EXTENDIDA!', '#42ffd5');
        return true;
      }
      return false;
    }
    if (Math.hypot(this.pos.x - x, this.pos.y - y) > radius + 24) {
      return false;
    }

    this.cancelTelegraph();
    this.revealRemainingMs = REVEAL_WINDOW_MS;
    this.bgContainer.setVisible(false);

    const enemy = new Enemy(
      this.scene,
      'spyware',
      [this.pos, this.targetRoam],
      {
        onKilled: (_e, rewardCpu) => {
          this.revealedEnemy = null;
          this.revealRemainingMs = 0;
          this.isDead = true;
          this.cb.onKilled(this, rewardCpu);
        },
      },
      this.pos,
      1,
      this.cb.getPhase(),
    ).setDepth(6);
    enemy.isPersistentRoamer = true;
    enemy.hp = Math.max(1, Math.round(enemy.maxHp * this.savedHpRatio));
    enemy.refreshHealthBar();
    this.revealedEnemy = enemy;
    return true;
  }

  public update(deltaMs: number): void {
    if (this.isDead) { return; }
    this.ringAngle += deltaMs * 0.0024;

    if (this.revealedEnemy) {
      if (!this.revealedEnemy.isActiveTarget) {
        this.revealedEnemy = null;
        return;
      }
      this.pos = { x: this.revealedEnemy.x, y: this.revealedEnemy.y };
      this.savedHpRatio = Phaser.Math.Clamp(this.revealedEnemy.hp / this.revealedEnemy.maxHp, 0.08, 1);
      if (Math.hypot(this.pos.x - this.targetRoam.x, this.pos.y - this.targetRoam.y) < 28) {
        this.pickNextRoamPoint();
        this.revealedEnemy.setRoamTarget(this.targetRoam);
      }
      this.revealRemainingMs = Math.max(0, this.revealRemainingMs - deltaMs);
      drawSpywareRevealArc(this.reticleGfx, this.revealedEnemy.x, this.revealedEnemy.y, this.revealRemainingMs, REVEAL_WINDOW_MS);
      if (this.revealRemainingMs === 0) {
        this.revealedEnemy.silentRemove();
        this.revealedEnemy = null;
        this.bgContainer.setPosition(this.pos.x, this.pos.y).setVisible(true);
        this.reticleGfx.clear();
        spawnFloatingText(this.scene, this.pos.x, this.pos.y - 24, 'SPYWARE OCULTO EN FONDO', '#00d9ff');
      }
      return;
    }

    this.bgContainer.setVisible(true);
    this.stepBackgroundRoam(deltaMs);
    drawSpywareBgRings(this.bgRingsGfx, this.ringAngle);

    if (this.telegraphMs > 0) {
      if (!this.targetTower || !this.targetTower.active) {
        this.cancelTelegraph();
        return;
      }
      this.telegraphMs = Math.max(0, this.telegraphMs - deltaMs);
      drawSpywareEraseReticle(this.reticleGfx, this.pos, this.targetTower, this.telegraphMs, TELEGRAPH_DURATION_MS);
      if (this.telegraphMs === 0) {
        const victim = this.targetTower;
        this.targetTower = null;
        this.reticleGfx.clear();
        if (victim.active) {
          soundFX.playExplosion();
          spawnNeonExplosion(this.scene, victim.x, victim.y, NEON_PALETTE.crimson, 14);
          spawnFloatingText(this.scene, victim.x, victim.y - 30, 'TORRE ELIMINADA POR SPYWARE!', '#ff2a4b');
          this.cb.onEraseTower(victim);
        }
      }
      return;
    }

    this.eraseTimerMs -= deltaMs;
    if (this.eraseTimerMs <= 0) {
      const activeTowers = this.cb.getTowers().filter((t) => t.active);
      if (activeTowers.length === 0) {
        this.eraseTimerMs = 2500;
        return;
      }
      this.eraseTimerMs = this.cb.getEraseIntervalMs();
      this.targetTower = activeTowers[Math.floor(Math.random() * activeTowers.length)];
      this.telegraphMs = TELEGRAPH_DURATION_MS;
      soundFX.playAlarm();
      this.cb.onAlert('ALERTA: SPYWARE ESCANEANDO TORRE PARA BORRADO (1.5s)', '#00d9ff');
    }
  }

  public clearTransientStates(): void {
    this.cancelTelegraph();
    if (this.revealedEnemy) {
      this.revealedEnemy.silentRemove();
      this.revealedEnemy = null;
    }
    this.revealRemainingMs = 0;
    this.bgContainer.setVisible(!this.isDead);
  }

  public destroy(): void {
    this.isDead = true;
    this.clearTransientStates();
    this.bgContainer.destroy();
    this.reticleGfx.destroy();
  }

  private cancelTelegraph(): void {
    this.telegraphMs = 0;
    this.targetTower = null;
    this.reticleGfx.clear();
  }

  private stepBackgroundRoam(deltaMs: number): void {
    const dx = this.targetRoam.x - this.pos.x;
    const dy = this.targetRoam.y - this.pos.y;
    const dist = Math.hypot(dx, dy);
    const step = (44 * deltaMs) / 1000;
    if (dist <= Math.max(16, step)) {
      this.pickNextRoamPoint();
    } else {
      this.pos = { x: this.pos.x + (dx / dist) * step, y: this.pos.y + (dy / dist) * step };
    }
    this.bgContainer.setPosition(this.pos.x, this.pos.y);
  }

  private pickNextRoamPoint(): void {
    const towers = this.cb.getTowers().filter((t) => t.active);
    if (towers.length > 0 && Math.random() < 0.72) {
      const pick = towers[Math.floor(Math.random() * towers.length)];
      const a = Math.random() * Math.PI * 2;
      const d = 50 + Math.random() * 95;
      this.targetRoam = { x: Math.round(pick.x + Math.cos(a) * d), y: Math.round(pick.y + Math.sin(a) * d) };
      return;
    }
    const b = this.cb.getBounds();
    const pad = 160;
    this.targetRoam = {
      x: Math.round(Phaser.Math.Linear(b.minX + pad, b.maxX - pad, 0.2 + Math.random() * 0.6)),
      y: Math.round(Phaser.Math.Linear(b.minY + pad, b.maxY - pad, 0.2 + Math.random() * 0.6)),
    };
  }
}
