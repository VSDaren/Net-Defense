import Phaser from 'phaser';
import { BOSS_ROTATION, NEON_PALETTE, isThresholdBossType, type BossType, type EnemyType, type SkillId } from '../config/gameConfig.ts';
import { SPRITE_KEYS, SpriteFactory, type BossSpriteKey } from '../utils/SpriteFactory.ts';
import { spawnFloatingText } from '../utils/VfxHelper.ts';
import { BossThresholdFSM } from './BossThresholdFSM.ts';
import type { Tower } from './Tower.ts';

export const DDOS_AURA_RADIUS = 220;
export const EMP_SHOCKWAVE_RADIUS = 260;

export interface BossMetaEntry {
  readonly name: string; readonly short: string; readonly archetype: string;
  readonly scale: number; readonly sprite: BossSpriteKey; readonly color: number; readonly colorHex: string;
}

export const BOSS_META: Readonly<Record<BossType, BossMetaEntry>> = {
  worm_boss: { name: 'WORM', short: 'WORM', archetype: 'INFESTACIÓN POR UMBRAL', scale: 1.4, sprite: 'WORM_BOSS', color: NEON_PALETTE.lime, colorHex: '#a3ff00' },
  trojan_boss: { name: 'TROJAN', short: 'TROJAN', archetype: 'CORRUPCIÓN DE ACTIVAS', scale: 1.45, sprite: 'TROJAN_BOSS', color: NEON_PALETTE.purple, colorHex: '#b026ff' },
  ddos_overlord: { name: 'DDOS OVERLORD', short: 'DDOS', archetype: 'PORTAL / INTERFERENCIA', scale: 1.6, sprite: 'DDOS_OVERLORD', color: NEON_PALETTE.orange, colorHex: '#ff7b00' },
  emp_juggernaut: { name: 'EMP JUGGERNAUT', short: 'EMP', archetype: 'ESCUDO HEX / EMP', scale: 1.75, sprite: 'EMP_JUGGERNAUT', color: NEON_PALETTE.cyan, colorHex: '#00f0ff' },
  zero_day_phantom: { name: 'ZERO-DAY PHANTOM', short: 'PHANTOM', archetype: 'STEALTH / GLITCH', scale: 1.45, sprite: 'ZERO_DAY_PHANTOM', color: NEON_PALETTE.magenta, colorHex: '#ff00ff' },
  rootkit_hydra: { name: 'ROOTKIT HYDRA', short: 'HYDRA', archetype: 'REGEN / BIFURCACIÓN', scale: 1.65, sprite: 'ROOTKIT_HYDRA', color: NEON_PALETTE.green, colorHex: '#00ff88' },
  botnet_hivemind: { name: 'BOTNET HIVEMIND', short: 'HIVEMIND', archetype: 'ESCUDO COLMENA / ENJAMBRE', scale: 1.7, sprite: 'BOTNET_HIVEMIND', color: 0xffd700, colorHex: '#ffd700' },
  quantum_decryptor: { name: 'QUANTUM DECRYPTOR', short: 'QUANTUM', archetype: 'TELETRANSPORTE / INVERSIÓN', scale: 1.55, sprite: 'QUANTUM_DECRYPTOR', color: 0x00ffd5, colorHex: '#00ffd5' },
};

export interface BossSpawnSpec { readonly type: EnemyType; readonly x: number; readonly y: number; readonly waypointIndex: number; }
export interface BossRuntimeCallbacks {
  readonly onSummon: (spawns: readonly BossSpawnSpec[]) => void;
  readonly onEmp: (radius: number, stunSec: number) => void;
  readonly onAlert: (text: string, colorHex: string) => void;
  readonly onHiveShield?: () => void;
  readonly onQuantumBlink?: (distance: number, radius: number) => void;
  readonly getBossPos?: () => { readonly x: number; readonly y: number };
  readonly getTowers?: () => readonly Tower[];
  readonly getEquippedSkills?: () => readonly SkillId[];
  readonly setInvulnerableDuringCast?: (active: boolean) => void;
  readonly onTrojanCorrupt?: (skillId: SkillId | null) => void;
}

export class BossRuntimeController {
  public readonly displayName: string; public readonly archetypeLabel: string;
  public readonly color: number; public readonly overclockTier: number;
  public readonly rewardCpuMult: number; public readonly coreDamageMult: number; public readonly cryptoReward: number;
  private readonly scene: Phaser.Scene; private readonly primaryType: BossType; private readonly secondaryTrait: BossType | null;
  private readonly radius: number; private readonly bodySprite: Phaser.GameObjects.Image; private readonly callbacks: BossRuntimeCallbacks;
  private readonly auraGfx: Phaser.GameObjects.Graphics; private readonly ringOuter: Phaser.GameObjects.Graphics;
  private readonly ringInner: Phaser.GameObjects.Graphics; private readonly shieldGfx: Phaser.GameObjects.Graphics;
  private readonly abilitySpeedMult: number;
  private maxShieldHp = 0; private shieldHp = 0; private timeSinceCritMs = 0;
  private ddosTimerMs = 0; private empTimerMs = 0; private phantomTimerMs = 0; private hiveTimerMs = 0; private quantumTimerMs = 0;
  private pauseMoveTimer = 0; private phantomStealthTimer = 0; private afterimageTimerMs = 0;
  private hydraStage = 0; private hydraParticleMs = 0; private regenHudMs = 0;
  public readonly thresholdFsm: BossThresholdFSM | null = null;
  private virtualClockMs = 0;

  constructor(
    scene: Phaser.Scene, primaryType: BossType, maxHp: number, radius: number,
    waveNumber: number, bodySprite: Phaser.GameObjects.Image, callbacks: BossRuntimeCallbacks,
  ) {
    this.scene = scene; this.primaryType = primaryType; this.radius = radius;
    this.bodySprite = bodySprite; this.callbacks = callbacks;
    const meta = BOSS_META[primaryType];
    this.color = meta.color;
    SpriteFactory.applyHiResSize(this.bodySprite, SPRITE_KEYS.boss(meta.sprite), meta.scale);
    if (waveNumber >= 50) {
      this.overclockTier = 1 + Math.floor((waveNumber - 50) / 10);
      const pool = BOSS_ROTATION.filter((t) => t !== primaryType);
      this.secondaryTrait = pool[Math.floor(Math.random() * pool.length)];
      this.abilitySpeedMult = 1 + Math.min(0.65, 0.22 + (this.overclockTier - 1) * 0.12);
      const sec = BOSS_META[this.secondaryTrait];
      this.displayName = `OVERCLOCKED ${meta.short} + ${sec.short}`;
      this.archetypeLabel = `${meta.archetype} + ${sec.short}`;
    } else {
      this.overclockTier = 0; this.secondaryTrait = null; this.abilitySpeedMult = 1;
      this.displayName = meta.name; this.archetypeLabel = meta.archetype;
    }
    if (this.secondaryTrait === 'ddos_overlord') { this.ddosTimerMs = -2500; }
    if (this.secondaryTrait === 'emp_juggernaut') { this.empTimerMs = -2500; }
    if (this.secondaryTrait === 'zero_day_phantom') { this.phantomTimerMs = -2500; }
    if (this.secondaryTrait === 'botnet_hivemind') { this.hiveTimerMs = -2500; }
    if (this.secondaryTrait === 'quantum_decryptor') { this.quantumTimerMs = -2500; }
    this.rewardCpuMult = 1 + 0.45 * this.overclockTier;
    this.coreDamageMult = 1 + 0.25 * this.overclockTier;
    this.cryptoReward = 100 + this.overclockTier * 65;
    this.auraGfx = scene.add.graphics(); this.ringOuter = scene.add.graphics();
    this.ringInner = scene.add.graphics(); this.shieldGfx = scene.add.graphics();
    this.drawRings();
    if (this.hasTrait('emp_juggernaut')) { this.maxShieldHp = Math.round(maxHp * 0.3); this.shieldHp = this.maxShieldHp; this.drawHexShield(); }
    if (isThresholdBossType(primaryType)) {
      this.thresholdFsm = new BossThresholdFSM(scene, primaryType, {
        getClockMs: () => this.virtualClockMs,
        getBossPos: () => this.callbacks.getBossPos?.() ?? { x: 0, y: 0 },
        getTowers: () => this.callbacks.getTowers?.() ?? [],
        getEquippedSkills: () => this.callbacks.getEquippedSkills?.() ?? ['PURGE'],
        setInvulnerableDuringCast: (a) => this.callbacks.setInvulnerableDuringCast?.(a),
        onBannerAlert: (text, colorHex) => this.callbacks.onAlert(text, colorHex),
        onTrojanCorrupt: (id) => this.callbacks.onTrojanCorrupt?.(id),
      });
    }
  }

  public destroy(): void {
    this.thresholdFsm?.destroy();
  }

  public getUnderlayGraphics(): Phaser.GameObjects.Graphics[] { return [this.auraGfx, this.ringOuter, this.ringInner]; }
  public getOverlayGraphics(): Phaser.GameObjects.Graphics[] { return [this.shieldGfx]; }
  public hasTrait(t: BossType): boolean { return this.primaryType === t || this.secondaryTrait === t; }
  public hasDdosAura(): boolean { return this.hasTrait('ddos_overlord'); }
  public get shieldRatio(): number { return this.maxShieldHp > 0 ? this.shieldHp / this.maxShieldHp : 0; }
  public onCritHit(): void { this.timeSinceCritMs = 0; }
  public getDirectEvadeChance(): number { return this.phantomStealthTimer > 0 ? 0.6 : 0; }
  public getSpeedMultiplier(): number {
    if (this.pauseMoveTimer > 0 || this.thresholdFsm?.isMovementLocked) { return 0; }
    let mult = this.phantomStealthTimer > 0 ? 1.35 : 1;
    if (this.hydraStage === 1) { mult *= 1.12; } else if (this.hydraStage >= 2) { mult *= 1.25; }
    return mult;
  }

  public absorbShieldDamage(amount: number): { absorbed: number; remaining: number } {
    if (this.shieldHp <= 0) { return { absorbed: 0, remaining: amount }; }
    const absorbed = Math.min(this.shieldHp, amount);
    this.shieldHp = Math.max(0, this.shieldHp - absorbed);
    this.drawHexShield();
    return { absorbed, remaining: amount - absorbed };
  }

  public onHpChanged(hp: number, maxHp: number, x: number, y: number, waypointIndex: number): void {
    if (this.thresholdFsm && maxHp > 0) {
      this.thresholdFsm.onHpRatio(hp / maxHp);
    }
    if (!this.hasTrait('rootkit_hydra') || maxHp <= 0) { return; }
    const ratio = hp / maxHp; const nextStage = ratio <= 0.33 ? 2 : ratio <= 0.66 ? 1 : 0;
    if (nextStage <= this.hydraStage) { return; }
    this.hydraStage = nextStage; this.applyBaseBodyTint();
    const ring = this.scene.add.circle(x, y, 22, NEON_PALETTE.green, 0.18).setStrokeStyle(4, NEON_PALETTE.green, 0.95).setDepth(8);
    this.scene.tweens.add({ targets: ring, scale: 6.5, alpha: 0, duration: 520, ease: 'Cubic.easeOut', onComplete: () => ring.destroy() });
    spawnFloatingText(this.scene, x, y - 54, 'HYDRA BIFURCATION!', '#00ff88');
    this.callbacks.onAlert(this.hydraStage === 1 ? 'BIFURCACIÓN HYDRA (66%)' : 'SOBRECARGA HYDRA (33%)', '#00ff88');
    this.callbacks.onSummon([{ type: 'zero_day', x: x - 28, y: y - 18, waypointIndex }, { type: 'encrypted', x: x + 28, y: y + 18, waypointIndex }]);
  }

  public update(
    time: number, delta: number, x: number, y: number, waypointIndex: number,
    isFrozen: boolean, hp: number, maxHp: number, onRegenHp: (heal: number) => void, regenMult = 1,
  ): boolean {
    let hudDirty = false;
    this.virtualClockMs += delta;
    this.thresholdFsm?.update(delta, this.bodySprite);
    if (this.thresholdFsm?.isMovementLocked) {
      this.drawPulseAura(time);
      return hudDirty;
    }
    this.drawPulseAura(time);
    if (!isFrozen) { this.ringOuter.rotation += delta * 0.0022; this.ringInner.rotation -= delta * 0.0028; }
    if (this.hasTrait('emp_juggernaut') && this.shieldHp < this.maxShieldHp) {
      this.timeSinceCritMs += delta;
      if (this.timeSinceCritMs >= 7000) {
        this.shieldHp = this.maxShieldHp; this.timeSinceCritMs = 0; this.drawHexShield(); hudDirty = true;
        spawnFloatingText(this.scene, x, y - 54, 'HEX SHIELD ONLINE', '#00f0ff');
        this.callbacks.onAlert('ESCUDO HEXAGONAL REGENERADO', '#00f0ff');
      }
    }
    if (this.hasTrait('zero_day_phantom')) {
      this.afterimageTimerMs += delta;
      if (this.afterimageTimerMs >= (this.phantomStealthTimer > 0 ? 70 : 130)) {
        this.afterimageTimerMs = 0;
        const ghost = this.scene.add.image(x, y, SPRITE_KEYS.boss(BOSS_META[this.primaryType].sprite))
          .setScale(this.bodySprite.scaleX).setRotation(this.bodySprite.rotation)
          .setAlpha(0.45).setTint(this.phantomStealthTimer > 0 ? NEON_PALETTE.magenta : NEON_PALETTE.cyan).setDepth(6);
        this.scene.tweens.add({ targets: ghost, alpha: 0, duration: 320, onComplete: () => ghost.destroy() });
      }
      if (this.phantomStealthTimer > 0) {
        this.phantomStealthTimer = Math.max(0, this.phantomStealthTimer - delta / 1000);
        if (this.phantomStealthTimer > 0) {
          this.bodySprite.setTint(NEON_PALETTE.magenta).setAlpha(0.3 + Math.abs(Math.sin(time * 0.035)) * 0.35);
          this.bodySprite.setPosition((Math.random() - 0.5) * 4, (Math.random() - 0.5) * 4);
        } else { this.bodySprite.setAlpha(1).setPosition(0, 0); this.applyBaseBodyTint(); }
      }
    }
    if (this.hasTrait('rootkit_hydra') && !isFrozen && hp < maxHp) {
      onRegenHp(maxHp * 0.016 * regenMult * (delta / 1000));
      this.hydraParticleMs += delta; this.regenHudMs += delta;
      if (this.regenHudMs >= 280) { this.regenHudMs = 0; hudDirty = true; }
      if (this.hydraParticleMs >= 260) {
        this.hydraParticleMs = 0;
        for (let i = 0; i < 2; i += 1) {
          const px = x + (Math.random() - 0.5) * 44; const py = y + (Math.random() - 0.5) * 32;
          const p = this.scene.add.circle(px, py, 3.2, NEON_PALETTE.green, 0.9).setDepth(8);
          this.scene.tweens.add({ targets: p, y: py - 24, alpha: 0, scale: 0.3, duration: 420, onComplete: () => p.destroy() });
        }
      }
    }
    if (this.pauseMoveTimer > 0) { this.pauseMoveTimer = Math.max(0, this.pauseMoveTimer - delta / 1000); }
    if (isFrozen) { return hudDirty; }
    this.stepActiveTraits(delta, x, y, waypointIndex);
    return hudDirty;
  }

  private stepActiveTraits(delta: number, x: number, y: number, waypointIndex: number): void {
    if (this.hasTrait('ddos_overlord') && (this.ddosTimerMs += delta) >= 6000 / this.abilitySpeedMult) {
      this.ddosTimerMs = 0; this.pauseMoveTimer = 0.85;
      const portal = this.scene.add.circle(x, y, 22, NEON_PALETTE.orange, 0.2).setStrokeStyle(4, NEON_PALETTE.red, 0.95).setDepth(8);
      this.scene.tweens.add({ targets: portal, scale: 3.4, alpha: 0, duration: 700, ease: 'Cubic.easeOut', onComplete: () => portal.destroy() });
      const count = 4 + Math.floor(Math.random() * 3);
      const spawns = Array.from({ length: count }, (_, i) => { const a = (Math.PI * 2 * i) / count; return { type: (i % 2 === 0 ? 'ddos' : 'worm') as EnemyType, x: x + Math.cos(a) * 38, y: y + Math.sin(a) * 38, waypointIndex }; });
      spawnFloatingText(this.scene, x, y - 54, 'DDOS PORTAL!', '#ff7b00');
      this.callbacks.onAlert('PORTAL DDOS — ENJAMBRE + INTERFERENCIA', '#ff7b00'); this.callbacks.onSummon(spawns);
    }
    if (this.hasTrait('emp_juggernaut') && (this.empTimerMs += delta) >= 7000 / this.abilitySpeedMult) {
      this.empTimerMs = 0; this.spawnEmpShockwave(x, y);
      const stunSec = this.overclockTier > 0 ? 2.5 : 2.2;
      spawnFloatingText(this.scene, x, y - 54, 'EMP SHOCKWAVE!', '#00d8ff');
      this.callbacks.onAlert(`ONDA EMP — TORRES ATURDIDAS ${stunSec}s`, '#00d8ff'); this.callbacks.onEmp(EMP_SHOCKWAVE_RADIUS, stunSec);
    }
    if (this.hasTrait('zero_day_phantom') && (this.phantomTimerMs += delta) >= 5000 / this.abilitySpeedMult) {
      this.phantomTimerMs = 0; this.phantomStealthTimer = 2.0;
      const burst = this.scene.add.circle(x, y, 20, NEON_PALETTE.magenta, 0.22).setStrokeStyle(3, NEON_PALETTE.magenta, 0.95).setDepth(8);
      this.scene.tweens.add({ targets: burst, scale: 3.2, alpha: 0, duration: 420, ease: 'Cubic.easeOut', onComplete: () => burst.destroy() });
      spawnFloatingText(this.scene, x, y - 54, 'STEALTH GLITCH!', '#ff00ff');
      this.callbacks.onAlert('FASE STEALTH — 60% EVASIÓN +35% VEL', '#ff00ff');
    }
    if (this.hasTrait('botnet_hivemind') && (this.hiveTimerMs += delta) >= 8000 / this.abilitySpeedMult) {
      this.hiveTimerMs = 0;
      const wave = this.scene.add.circle(x, y, 26, 0xffd700, 0.16).setStrokeStyle(4, 0xffd700, 0.95).setDepth(8);
      this.scene.tweens.add({ targets: wave, scale: 9, alpha: 0, duration: 600, ease: 'Cubic.easeOut', onComplete: () => wave.destroy() });
      const swarm = Array.from({ length: 5 }, (_, i) => { const a = (Math.PI * 2 * i) / 5; return { type: 'botnet_swarmer' as EnemyType, x: x + Math.cos(a) * 34, y: y + Math.sin(a) * 34, waypointIndex }; });
      spawnFloatingText(this.scene, x, y - 54, 'HIVE SHIELD + SWARM!', '#ffd700');
      this.callbacks.onAlert('COLMENA — ESCUDOS GLOBALES + ENJAMBRE', '#ffd700');
      this.callbacks.onHiveShield?.(); this.callbacks.onSummon(swarm);
    }
    if (this.hasTrait('quantum_decryptor') && (this.quantumTimerMs += delta) >= 9000 / this.abilitySpeedMult) {
      this.quantumTimerMs = 0;
      const ghost = this.scene.add.image(x, y, SPRITE_KEYS.boss(BOSS_META[this.primaryType].sprite)).setScale(this.bodySprite.scaleX).setAlpha(0.75).setTint(0x00ffd5).setDepth(7);
      this.scene.tweens.add({ targets: ghost, alpha: 0, scale: 1.9, duration: 480, onComplete: () => ghost.destroy() });
      spawnFloatingText(this.scene, x, y - 54, 'QUANTUM BLINK!', '#00ffd5');
      this.callbacks.onAlert('SALTO CUÁNTICO — PRIORIDAD INVERTIDA', '#00ffd5');
      this.callbacks.onQuantumBlink?.(130, 260);
    }
  }

  private applyBaseBodyTint(): void {
    if (this.hydraStage === 1) { this.bodySprite.setTint(0xc8ff00); }
    else if (this.hydraStage >= 2) { this.bodySprite.setTint(0xff5500); }
    else { this.bodySprite.clearTint(); }
  }

  private spawnEmpShockwave(x: number, y: number): void {
    const wave = this.scene.add.graphics({ x, y }).setDepth(8); const state = { r: 24, a: 1 };
    this.scene.tweens.add({
      targets: state, r: EMP_SHOCKWAVE_RADIUS, a: 0, duration: 540, ease: 'Cubic.easeOut',
      onUpdate: () => {
        wave.clear().fillStyle(0x2890ff, 0.14 * state.a).fillCircle(0, 0, state.r).lineStyle(6, 0x2890ff, 0.45 * state.a).strokeCircle(0, 0, state.r).lineStyle(2.5, NEON_PALETTE.cyan, 0.95 * state.a).strokeCircle(0, 0, state.r);
      },
      onComplete: () => wave.destroy(),
    });
  }

  private drawPulseAura(time: number): void {
    const pulse = (Math.sin(time * 0.005) + 1) * 0.5; const baseR = this.radius * 1.45;
    this.auraGfx.clear().fillStyle(this.color, 0.09 + 0.07 * pulse).fillCircle(0, 0, baseR).lineStyle(3, this.color, 0.35 + 0.35 * pulse).strokeCircle(0, 0, baseR + pulse * 10);
    if (this.secondaryTrait) { this.auraGfx.lineStyle(2.5, BOSS_META[this.secondaryTrait].color, 0.65).strokeCircle(0, 0, baseR + 14); }
  }
  private drawRings(): void {
    const r = this.radius + 16; this.ringOuter.clear().lineStyle(2.5, this.color, 0.72);
    for (let i = 0; i < 4; i += 1) { const a = (Math.PI / 2) * i; this.ringOuter.beginPath().arc(0, 0, r + 6, a, a + Math.PI / 3.5, false).strokePath(); }
    this.ringInner.clear().lineStyle(2, NEON_PALETTE.white, 0.65);
    for (let i = 0; i < 3; i += 1) { const a = ((Math.PI * 2) / 3) * i; this.ringInner.beginPath().arc(0, 0, r - 2, a, a + Math.PI / 2.6, false).strokePath(); }
  }
  private drawHexShield(): void {
    this.shieldGfx.clear(); if (this.shieldHp <= 0 || this.maxShieldHp <= 0) { return; }
    const ratio = Phaser.Math.Clamp(this.shieldHp / this.maxShieldHp, 0.25, 1); const r = this.radius + 20;
    const pts = Array.from({ length: 6 }, (_, i) => { const a = (Math.PI / 3) * i - Math.PI / 6; return new Phaser.Math.Vector2(Math.cos(a) * r, Math.sin(a) * r); });
    this.shieldGfx.fillStyle(0x2890ff, 0.14 * ratio).fillPoints(pts, true).lineStyle(5, 0x2890ff, 0.45 * ratio).strokePoints(pts, true, true).lineStyle(2.2, NEON_PALETTE.cyan, 0.95).strokePoints(pts, true, true);
  }
}
