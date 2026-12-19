import Phaser from 'phaser';
import { NEON_PALETTE, type SkillId } from '../config/gameConfig.ts';
import type { Tower } from './Tower.ts';
import { drawThresholdCastLockField, drawThresholdTelegraphField } from './BossEffects.ts';
import { soundFX } from '../utils/SoundFX.ts';
import { spawnFloatingText } from '../utils/VfxHelper.ts';

export type BossCastState = 'IDLE' | 'TELEGRAPH' | 'CAST_LOCK' | 'RECOVERY';
export type ThresholdBossKind = 'worm_boss' | 'trojan_boss';

const GLOBAL_BOSS_ICD_MS = 3500;
const SELF_BOSS_ICD_MS = 8000;
const RECOVERY_DURATION_MS = 450;

let globalBossLastCastAtMs = -99999;

export function resetGlobalBossIcd(): void {
  globalBossLastCastAtMs = -99999;
}

export interface ThresholdBossHost {
  readonly getClockMs: () => number;
  readonly getBossPos: () => { readonly x: number; readonly y: number };
  readonly getTowers: () => readonly Tower[];
  readonly getEquippedSkills: () => readonly SkillId[];
  readonly setInvulnerableDuringCast: (active: boolean) => void;
  readonly onBannerAlert: (text: string, colorHex: string) => void;
  readonly onTrojanCorrupt: (skillId: SkillId | null) => void;
}

export class BossThresholdFSM {
  public state: BossCastState = 'IDLE';
  private readonly scene: Phaser.Scene;
  private readonly kind: ThresholdBossKind;
  private readonly host: ThresholdBossHost;
  private readonly thresholds: readonly number[];
  private readonly telegraphDurationMs: number;
  private readonly castLockDurationMs: number;
  private readonly consumedThresholds = new Set<number>();
  private pendingThreshold: number | null = null;
  private activeThreshold: number | null = null;
  private stateTimerMs = 0;
  private lastSelfCastAtMs = -99999;
  private telegraphTargets: Tower[] = [];
  private pendingSkillTarget: SkillId | null = null;
  private readonly telegraphGfx: Phaser.GameObjects.Graphics;
  private readonly activeTweens = new Set<Phaser.Tweens.Tween>();
  private readonly tempObjects = new Set<Phaser.GameObjects.GameObject>();
  private destroyed = false;

  constructor(scene: Phaser.Scene, kind: ThresholdBossKind, host: ThresholdBossHost) {
    this.scene = scene;
    this.kind = kind;
    this.host = host;
    this.thresholds = kind === 'worm_boss' ? [0.75, 0.50, 0.25] : [0.70, 0.40];
    this.telegraphDurationMs = kind === 'worm_boss' ? 1200 : 1500;
    this.castLockDurationMs = kind === 'worm_boss' ? 800 : 1000;
    this.telegraphGfx = scene.add.graphics().setDepth(14);
  }

  public get isMovementLocked(): boolean {
    return this.state === 'TELEGRAPH' || this.state === 'CAST_LOCK';
  }

  public onHpRatio(hpRatio: number): void {
    if (this.destroyed) { return; }
    for (const th of this.thresholds) {
      if (hpRatio <= th && !this.consumedThresholds.has(th) && this.activeThreshold !== th) {
        // Max queue of 1 pending cast
        if (this.pendingThreshold === null) {
          this.pendingThreshold = th;
        }
        break;
      }
    }
    this.tryBeginPendingCast();
  }

  public update(deltaMs: number, bodySprite: Phaser.GameObjects.Image): void {
    if (this.destroyed) { return; }
    if (this.state === 'IDLE') {
      this.tryBeginPendingCast();
      this.telegraphGfx.clear();
      return;
    }

    this.stateTimerMs = Math.max(0, this.stateTimerMs - deltaMs);

    if (this.state === 'TELEGRAPH') {
      const blink = Math.sin(this.host.getClockMs() * 0.025) > 0;
      bodySprite.setTint(blink ? NEON_PALETTE.white : this.kind === 'worm_boss' ? NEON_PALETTE.lime : NEON_PALETTE.purple);
      drawThresholdTelegraphField(this.telegraphGfx, this.kind, this.host.getBossPos(), this.host.getClockMs(), this.telegraphTargets);
      if (this.stateTimerMs <= 0) {
        bodySprite.clearTint();
        this.enterCastLock();
      }
      return;
    }

    if (this.state === 'CAST_LOCK') {
      drawThresholdCastLockField(this.telegraphGfx, this.kind, this.host.getBossPos(), this.host.getClockMs(), this.telegraphTargets);
      if (this.stateTimerMs <= 0) {
        this.enterRecovery();
      }
      return;
    }

    if (this.state === 'RECOVERY') {
      this.telegraphGfx.clear();
      if (this.stateTimerMs <= 0) {
        this.state = 'IDLE';
        this.activeThreshold = null;
        this.tryBeginPendingCast();
      }
    }
  }

  public cleanup(): void {
    this.state = 'IDLE';
    this.pendingThreshold = null;
    this.activeThreshold = null;
    this.telegraphTargets = [];
    this.pendingSkillTarget = null;
    this.host.setInvulnerableDuringCast(false);
    this.telegraphGfx.clear();
    for (const tw of this.activeTweens) { tw.stop(); }
    this.activeTweens.clear();
    for (const obj of this.tempObjects) { obj.destroy(); }
    this.tempObjects.clear();
  }

  public destroy(): void {
    if (this.destroyed) { return; }
    this.destroyed = true;
    this.cleanup();
    this.telegraphGfx.destroy();
  }

  private tryBeginPendingCast(): void {
    if (this.state !== 'IDLE' || this.pendingThreshold === null) {
      return;
    }
    const now = this.host.getClockMs();
    if (now - globalBossLastCastAtMs < GLOBAL_BOSS_ICD_MS) {
      return;
    }
    if (now - this.lastSelfCastAtMs < SELF_BOSS_ICD_MS) {
      return;
    }

    if (this.kind === 'worm_boss') {
      const validTowers = this.host.getTowers().filter((t) => t.active && t.towerType !== 'scanner');
      const fallbackTowers = validTowers.length > 0 ? validTowers : this.host.getTowers().filter((t) => t.active);
      if (fallbackTowers.length === 0) {
        // Presence requirement: 0 active towers -> cancel without consuming threshold
        return;
      }
      const shuffled = [...fallbackTowers].sort(() => Math.random() - 0.5);
      this.telegraphTargets = shuffled.slice(0, Math.min(4, shuffled.length));
      const th = this.pendingThreshold;
      this.pendingThreshold = null;
      this.activeThreshold = th;
      this.consumedThresholds.add(th);
      this.enterTelegraph(`ALERTA: WORM -> INFESTAR [${this.telegraphTargets.length} TORRES]`, '#a3ff00');
      return;
    }

    // Trojan boss
    const skills = this.host.getEquippedSkills();
    this.pendingSkillTarget = skills.length > 0 ? skills[Math.floor(Math.random() * skills.length)] : null;
    const th = this.pendingThreshold;
    this.pendingThreshold = null;
    this.activeThreshold = th;
    this.consumedThresholds.add(th);
    const label = this.pendingSkillTarget
      ? `ALERTA: TROJAN -> CORROMPER [${this.pendingSkillTarget}]`
      : 'ALERTA: TROJAN -> PULSO DE PRESIÓN';
    this.enterTelegraph(label, '#b026ff');
  }

  private enterTelegraph(banner: string, colorHex: string): void {
    const now = this.host.getClockMs();
    globalBossLastCastAtMs = now;
    this.lastSelfCastAtMs = now;
    this.state = 'TELEGRAPH';
    this.stateTimerMs = this.telegraphDurationMs;
    this.host.setInvulnerableDuringCast(true);
    soundFX.playAlarm();
    this.host.onBannerAlert(banner, colorHex);
  }

  private enterCastLock(): void {
    this.state = 'CAST_LOCK';
    this.stateTimerMs = this.castLockDurationMs;
    this.host.setInvulnerableDuringCast(true);
    const pos = this.host.getBossPos();

    if (this.kind === 'worm_boss') {
      const liveTargets = this.telegraphTargets.filter((t) => t.active);
      if (liveTargets.length > 0) {
        soundFX.playAlarm();
        for (const t of liveTargets) {
          t.applyInfested();
          spawnFloatingText(this.scene, t.x, t.y - 36, `☣ INFESTADO x${t.status.infestedStacks}`, '#a3ff00');
        }
        spawnFloatingText(this.scene, pos.x, pos.y - 54, `INFESTAR [${liveTargets.length}]`, '#a3ff00');
      }
      return;
    }

    // Trojan corruption execution: flash toward HUD + global wave
    this.spawnHudInjectionFlash(pos.x, pos.y);
    this.host.onTrojanCorrupt(this.pendingSkillTarget);
  }

  private enterRecovery(): void {
    this.state = 'RECOVERY';
    this.stateTimerMs = RECOVERY_DURATION_MS;
    this.telegraphTargets = [];
    this.pendingSkillTarget = null;
    this.host.setInvulnerableDuringCast(false);
  }

  private spawnHudInjectionFlash(bx: number, by: number): void {
    const beam = this.scene.add.graphics().setDepth(16);
    this.tempObjects.add(beam);
    const cam = this.scene.cameras.main;
    const hudWorld = cam.getWorldPoint(this.scene.scale.width - 120, this.scene.scale.height - 70);
    beam.lineStyle(10, NEON_PALETTE.magenta, 0.35).lineBetween(bx, by, hudWorld.x, hudWorld.y);
    beam.lineStyle(3, NEON_PALETTE.white, 0.98).lineBetween(bx, by, hudWorld.x, hudWorld.y);
    const tw = this.scene.tweens.add({
      targets: beam,
      alpha: 0,
      duration: 520,
      ease: 'Cubic.easeOut',
      onComplete: () => {
        this.activeTweens.delete(tw);
        this.tempObjects.delete(beam);
        beam.destroy();
      },
    });
    this.activeTweens.add(tw);
  }
}
