import Phaser from 'phaser';
import type { MapBounds, Point2D } from '../config/mapPhases.ts';
import type { Enemy } from '../entities/Enemy.ts';
import type { Tower } from '../entities/Tower.ts';
import { soundFX } from '../utils/SoundFX.ts';
import { SpriteFactory } from '../utils/SpriteFactory.ts';
import { spawnFloatingText } from '../utils/VfxHelper.ts';
import { SpywareUnit } from './SpywareUnit.ts';
import { spawnSpywareScanWave } from './SpywareVfx.ts';

export const SPYWARE_FIRST_WAVE = 4;
export const SPYWARE_INTERVAL_WAVES = 2;
export const MAX_ACTIVE_SPYWARE = 5;
export const SPYWARE_ERASE_NORMAL_MS = 40000;
export const SPYWARE_ERASE_MAX_MS = 15000;

export interface SpywareHost {
  readonly getBounds: () => MapBounds;
  readonly getPhase: () => number;
  readonly getTowers: () => readonly Tower[];
  readonly onEraseTower: (tower: Tower) => void;
  readonly onSpywareKilled: (rewardCpu: number) => void;
  readonly onAlert: (text: string, colorHex: string) => void;
}

export class SpywareSystem {
  private readonly scene: Phaser.Scene;
  private readonly host: SpywareHost;
  private readonly units: SpywareUnit[] = [];
  private readonly activeTweens = new Set<Phaser.Tweens.Tween>();
  private readonly tempObjects = new Set<Phaser.GameObjects.GameObject>();
  private lastProcessedWave = 0;
  private pendingEarlyRespawns = 0;
  private maxAlertShown = false;

  constructor(scene: Phaser.Scene, host: SpywareHost) {
    this.scene = scene;
    this.host = host;
    SpriteFactory.ensureTextures(scene);
  }

  public get activeCount(): number {
    return this.units.length;
  }

  public get currentEraseIntervalMs(): number {
    return this.units.length >= MAX_ACTIVE_SPYWARE ? SPYWARE_ERASE_MAX_MS : SPYWARE_ERASE_NORMAL_MS;
  }

  public get exposedEnemies(): Enemy[] {
    const out: Enemy[] = [];
    for (const u of this.units) {
      if (u.exposedEnemy) { out.push(u.exposedEnemy); }
    }
    return out;
  }

  public onWaveStarted(waveNumber: number): void {
    if (waveNumber <= this.lastProcessedWave) { return; }
    this.lastProcessedWave = waveNumber;

    // No Spyware in waves 1..3
    if (waveNumber < SPYWARE_FIRST_WAVE) { return; }

    let toSpawn = 0;
    // Scheduled spawn: wave 4, 6, 8, 10, ... (1 new every 2 rounds)
    if ((waveNumber - SPYWARE_FIRST_WAVE) % SPYWARE_INTERVAL_WAVES === 0) {
      toSpawn += 1;
    }
    // Early-kill respawn: immediately re-appears on the next round
    if (this.pendingEarlyRespawns > 0) {
      toSpawn += this.pendingEarlyRespawns;
      this.pendingEarlyRespawns = 0;
    }

    for (let i = 0; i < toSpawn; i += 1) {
      this.spawnOne();
    }
    this.syncEraseIntervalCap();
  }

  public scanArea(x: number, y: number, radius: number): boolean {
    spawnSpywareScanWave(this.scene, x, y, radius, this.activeTweens, this.tempObjects);
    let revealedAny = false;
    for (const u of this.units) {
      if (u.tryReveal(x, y, radius)) {
        revealedAny = true;
      }
    }
    if (revealedAny) {
      soundFX.playAlarm();
      spawnFloatingText(this.scene, x, y - 34, '👁 SPYWARE REVELADO!', '#42ffd5');
      this.host.onAlert('SPYWARE EXPULSADO DEL FONDO — ATACABLE!', '#42ffd5');
    }
    return revealedAny;
  }

  public update(deltaMs: number): void {
    for (const u of this.units) {
      u.update(deltaMs);
    }
    const prevCount = this.units.length;
    for (let i = this.units.length - 1; i >= 0; i -= 1) {
      if (this.units[i].isDead) {
        this.units[i].destroy();
        this.units.splice(i, 1);
      }
    }
    if (this.units.length !== prevCount) {
      this.syncEraseIntervalCap();
    }
  }

  public clearTransientStates(): void {
    for (const u of this.units) {
      u.clearTransientStates();
    }
    for (const tw of this.activeTweens) { tw.stop(); }
    this.activeTweens.clear();
    for (const obj of this.tempObjects) { obj.destroy(); }
    this.tempObjects.clear();
  }

  public reset(): void {
    this.clearTransientStates();
    for (const u of this.units) { u.destroy(); }
    this.units.length = 0;
    this.lastProcessedWave = 0;
    this.pendingEarlyRespawns = 0;
    this.maxAlertShown = false;
  }

  public destroy(): void {
    this.reset();
  }

  private spawnOne(): void {
    if (this.units.length >= MAX_ACTIVE_SPYWARE) { return; }
    const startPos = this.pickSpawnPoint();
    const unit = new SpywareUnit(this.scene, startPos, {
      getBounds: () => this.host.getBounds(),
      getPhase: () => this.host.getPhase(),
      getTowers: () => this.host.getTowers(),
      getEraseIntervalMs: () => this.currentEraseIntervalMs,
      onEraseTower: (tower) => this.host.onEraseTower(tower),
      onKilled: (killedUnit, rewardCpu) => {
        killedUnit.destroy();
        const idx = this.units.indexOf(killedUnit);
        if (idx >= 0) { this.units.splice(idx, 1); }
        // Early-kill respawn rule: killed Spyware immediately reappears on the next round (can duplicate up to 5)
        this.pendingEarlyRespawns = Math.min(MAX_ACTIVE_SPYWARE, this.pendingEarlyRespawns + 1);
        this.syncEraseIntervalCap();
        this.host.onSpywareKilled(rewardCpu);
      },
      onAlert: (text, colorHex) => this.host.onAlert(text, colorHex),
    });
    this.units.push(unit);
    this.host.onAlert(`SPYWARE EN RED (${this.units.length}/${MAX_ACTIVE_SPYWARE})`, '#00d9ff');
  }

  private syncEraseIntervalCap(): void {
    const cap = this.currentEraseIntervalMs;
    for (const u of this.units) {
      u.syncEraseCooldownCap(cap);
    }
    if (this.units.length >= MAX_ACTIVE_SPYWARE && !this.maxAlertShown) {
      this.maxAlertShown = true;
      this.host.onAlert('ALERTA CRÍTICA: 5 SPYWARE ACTIVOS — BORRADO 15s!', '#ff2a4b');
    } else if (this.units.length < MAX_ACTIVE_SPYWARE) {
      this.maxAlertShown = false;
    }
  }

  private pickSpawnPoint(): Point2D {
    const b = this.host.getBounds();
    const pad = 160;
    return {
      x: Math.round(Phaser.Math.Linear(b.minX + pad, b.maxX - pad, 0.2 + Math.random() * 0.6)),
      y: Math.round(Phaser.Math.Linear(b.minY + pad, b.maxY - pad, 0.2 + Math.random() * 0.6)),
    };
  }
}
