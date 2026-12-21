import Phaser from 'phaser';
import { NEON_PALETTE } from '../config/gameConfig.ts';
import type { MapBounds, Point2D } from '../config/mapPhases.ts';
import { Enemy } from '../entities/Enemy.ts';
import type { Tower } from '../entities/Tower.ts';
import { soundFX } from '../utils/SoundFX.ts';
import { SPRITE_KEYS, SpriteFactory } from '../utils/SpriteFactory.ts';
import { spawnFloatingText, spawnNeonExplosion } from '../utils/VfxHelper.ts';
import { drawSpywareBgRings, drawSpywareEraseReticle, drawSpywareRevealArc, pickSpywareRoamPoint } from './SpywareVfx.ts';

export const CAST_WINDOW_MS = 6000;
export const POST_ERASE_VISIBLE_MS = 1500;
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
  private castMs = 0;
  private postEraseMs = 0;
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
      if (this.castMs > 0 || this.postEraseMs > 0) {
        return false;
      }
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

    this.revealRemainingMs = REVEAL_WINDOW_MS;
    this.ensureExposed(false);
    return true;
  }

  public update(deltaMs: number): void {
    if (this.isDead) { return; }
    this.ringAngle += deltaMs * 0.0024;

    // 1. Active 6s Erase Cast Window (visible & prioritized by towers in range)
    if (this.castMs > 0) {
      if (!this.targetTower || !this.targetTower.active) {
        this.cancelCastState();
        if (this.revealRemainingMs <= 0) { this.hideToBackground(); }
        return;
      }
      const enemy = this.ensureExposed(true);
      this.syncFromExposedEnemy(enemy, false);
      this.castMs = Math.max(0, this.castMs - deltaMs);
      drawSpywareEraseReticle(this.reticleGfx, this.pos, this.targetTower, this.castMs, CAST_WINDOW_MS);

      if (this.castMs === 0) {
        const victim = this.targetTower;
        this.targetTower = null;
        this.reticleGfx.clear();
        if (victim.active) {
          soundFX.playExplosion();
          spawnNeonExplosion(this.scene, victim.x, victim.y, NEON_PALETTE.crimson, 14);
          spawnFloatingText(this.scene, victim.x, victim.y - 30, 'TORRE ELIMINADA POR SPYWARE!', '#ff2a4b');
          this.cb.onEraseTower(victim);
        }
        // Remain visible/exposed for 1.5s post-erase before hiding and cleaning cast state
        this.revealRemainingMs = 0;
        this.postEraseMs = POST_ERASE_VISIBLE_MS;
        this.pickNextRoamPoint();
        this.revealedEnemy?.setRoamTarget(this.targetRoam);
      }
      return;
    }

    // 2. Post-Erase 1.5s Visible Window
    if (this.postEraseMs > 0) {
      const enemy = this.ensureExposed(false);
      this.syncFromExposedEnemy(enemy, true);
      this.postEraseMs = Math.max(0, this.postEraseMs - deltaMs);
      drawSpywareRevealArc(this.reticleGfx, this.pos.x, this.pos.y, this.postEraseMs, POST_ERASE_VISIBLE_MS, NEON_PALETTE.crimson);
      if (this.postEraseMs === 0 && this.revealRemainingMs <= 0) {
        this.hideToBackground();
      }
      return;
    }

    // 3. Scanner Reveal Window
    if (this.revealRemainingMs > 0) {
      const enemy = this.ensureExposed(false);
      this.syncFromExposedEnemy(enemy, true);
      this.revealRemainingMs = Math.max(0, this.revealRemainingMs - deltaMs);
      drawSpywareRevealArc(this.reticleGfx, this.pos.x, this.pos.y, this.revealRemainingMs, REVEAL_WINDOW_MS);
      this.tickEraseCountdown(deltaMs);
      if (this.castMs === 0 && this.revealRemainingMs === 0) {
        this.hideToBackground();
      }
      return;
    }

    // 4. Hidden Background Stealth Roam
    if (this.revealedEnemy) {
      this.hideToBackground();
    }
    this.bgContainer.setVisible(true);
    this.stepBackgroundRoam(deltaMs);
    drawSpywareBgRings(this.bgRingsGfx, this.ringAngle);
    this.tickEraseCountdown(deltaMs);
  }

  public clearTransientStates(): void {
    this.cancelCastState();
    this.postEraseMs = 0;
    this.revealRemainingMs = 0;
    if (this.revealedEnemy) {
      this.revealedEnemy.silentRemove();
      this.revealedEnemy = null;
    }
    this.bgContainer.setPosition(this.pos.x, this.pos.y).setVisible(!this.isDead);
  }

  public destroy(): void {
    this.isDead = true;
    this.clearTransientStates();
    this.bgContainer.destroy();
    this.reticleGfx.destroy();
  }

  private tickEraseCountdown(deltaMs: number): void {
    this.eraseTimerMs -= deltaMs;
    if (this.eraseTimerMs > 0) { return; }
    const activeTowers = this.cb.getTowers().filter((t) => t.active);
    if (activeTowers.length === 0) {
      this.eraseTimerMs = 2500;
      return;
    }
    this.eraseTimerMs = this.cb.getEraseIntervalMs();
    this.targetTower = activeTowers[Math.floor(Math.random() * activeTowers.length)];
    this.castMs = CAST_WINDOW_MS;
    this.ensureExposed(true);
    soundFX.playAlarm();
    spawnFloatingText(this.scene, this.pos.x, this.pos.y - 30, '⚠ SPYWARE CASTEANDO BORRADO (6s)!', '#ff2a4b');
    this.cb.onAlert('ALERTA: SPYWARE VISIBLE CASTEANDO BORRADO DE TORRE (6s)!', '#ff2a4b');
  }

  private ensureExposed(holdPosition: boolean): Enemy {
    if (this.revealedEnemy && this.revealedEnemy.isActiveTarget) {
      if (holdPosition) { this.revealedEnemy.setRoamTarget(this.pos); }
      return this.revealedEnemy;
    }
    this.bgContainer.setVisible(false);
    const dest = holdPosition ? this.pos : this.targetRoam;
    const enemy = new Enemy(this.scene, 'spyware', [this.pos, dest], {
      onKilled: (_e, rewardCpu) => {
        this.revealedEnemy = null; this.cancelCastState(); this.postEraseMs = 0; this.revealRemainingMs = 0;
        this.isDead = true; this.cb.onKilled(this, rewardCpu);
      },
    }, this.pos, 1, this.cb.getPhase()).setDepth(6);
    enemy.isPersistentRoamer = true;
    enemy.hp = Math.max(1, Math.round(enemy.maxHp * this.savedHpRatio));
    enemy.refreshHealthBar();
    this.revealedEnemy = enemy;
    return enemy;
  }

  private syncFromExposedEnemy(enemy: Enemy, allowRoam: boolean): void {
    this.pos = { x: enemy.x, y: enemy.y };
    this.savedHpRatio = Phaser.Math.Clamp(enemy.hp / enemy.maxHp, 0.08, 1);
    if (allowRoam && Math.hypot(this.pos.x - this.targetRoam.x, this.pos.y - this.targetRoam.y) < 28) {
      this.pickNextRoamPoint();
      enemy.setRoamTarget(this.targetRoam);
    }
  }

  private hideToBackground(): void {
    if (this.revealedEnemy) {
      this.revealedEnemy.silentRemove();
      this.revealedEnemy = null;
    }
    this.reticleGfx.clear();
    this.bgContainer.setPosition(this.pos.x, this.pos.y).setVisible(!this.isDead);
    if (!this.isDead) {
      spawnFloatingText(this.scene, this.pos.x, this.pos.y - 24, 'SPYWARE OCULTO EN FONDO', '#00d9ff');
    }
  }

  private cancelCastState(): void {
    this.castMs = 0;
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
    this.targetRoam = pickSpywareRoamPoint(this.cb.getBounds(), this.cb.getTowers().filter((t) => t.active));
  }
}
