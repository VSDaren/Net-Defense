import Phaser from 'phaser';

/**
 * Pipeline de daño oficial (Sección 1 de batch-update-v2.md):
 * Daño Final = (Daño Base * Mult. Salida) * (1 - Mitigación) * (1 + Vulnerabilidad)
 */
export interface DamagePipelineInput {
  readonly baseDamage: number;
  readonly outgoingMultiplier: number;
  readonly incomingMitigation: number;
  readonly incomingVulnerability: number;
}

export function computeFinalDamage(input: DamagePipelineInput): number {
  const base = Math.max(0, input.baseDamage);
  const outgoing = Math.max(0, input.outgoingMultiplier);
  const mitigation = Phaser.Math.Clamp(input.incomingMitigation, 0, 0.95);
  const vulnerability = Math.max(-0.9, input.incomingVulnerability);
  return base * outgoing * (1 - mitigation) * (1 + vulnerability);
}

/**
 * Soporte modular de resiliencia a estados negativos en torres (Sección 6):
 * 1. Reducción de Efectividad (0..0.85)
 * 2. Reducción de Duración / Short-TTL (0..0.85)
 * 3. ICD de Debuff por Torre (ms)
 */
export interface TowerResilienceProfile {
  readonly effectivenessReduction: number;
  readonly durationReduction: number;
  readonly debuffIcdMs: number;
}

export const DEFAULT_TOWER_RESILIENCE: TowerResilienceProfile = {
  effectivenessReduction: 0,
  durationReduction: 0,
  debuffIcdMs: 350,
};

export const INFESTED_MAX_STACKS = 5;
export const INFESTED_BASE_DURATION_MS = 4000;
export const INFESTED_DMG_REDUCTION_PER_STACK = 0.10;
export const INFESTED_FIRE_REDUCTION_PER_STACK = 0.05;

export const PURGE_CORRUPT_DURATION_MS = 3000;
export const PURGE_CORRUPT_REDUCTION = 0.25;

export const BLACKOUT_CORRUPT_DURATION_MS = 1750;

export const SATURATION_CORRUPT_DURATION_MS = 4000;
export const SATURATION_TOWER_PENALTY = 0.15;

export class TowerStatusState {
  public resilience: TowerResilienceProfile;
  private infestedTimersMs: number[] = [];
  private purgeMs = 0;
  private purgePotency = PURGE_CORRUPT_REDUCTION;
  private blackoutMs = 0;
  private saturationMs = 0;
  private saturationPenalty = SATURATION_TOWER_PENALTY;
  private icdRemainingMs = 0;

  constructor(resilience: Partial<TowerResilienceProfile> = {}) {
    this.resilience = { ...DEFAULT_TOWER_RESILIENCE, ...resilience };
  }

  public get infestedStacks(): number { return this.infestedTimersMs.length; }
  public get isPurged(): boolean { return this.purgeMs > 0; }
  public get isBlackedOut(): boolean { return this.blackoutMs > 0; }
  public get isSaturated(): boolean { return this.saturationMs > 0; }
  public get hasAnyDebuff(): boolean {
    return this.infestedTimersMs.length > 0 || this.purgeMs > 0 || this.blackoutMs > 0 || this.saturationMs > 0;
  }

  public get outgoingDamageMult(): number {
    const effScale = 1 - Phaser.Math.Clamp(this.resilience.effectivenessReduction, 0, 0.85);
    const infestPenalty = this.infestedTimersMs.length * INFESTED_DMG_REDUCTION_PER_STACK * effScale;
    const infestMult = Math.max(0.15, 1 - infestPenalty);
    const purgeMult = this.purgeMs > 0 ? Math.max(0.2, 1 - this.purgePotency) : 1;
    return infestMult * purgeMult;
  }

  public get fireRateMult(): number {
    const effScale = 1 - Phaser.Math.Clamp(this.resilience.effectivenessReduction, 0, 0.85);
    const infestPenalty = this.infestedTimersMs.length * INFESTED_FIRE_REDUCTION_PER_STACK * effScale;
    const infestMult = Math.max(0.25, 1 - infestPenalty);
    const purgeMult = this.purgeMs > 0 ? Math.max(0.25, 1 - this.purgePotency) : 1;
    return infestMult * purgeMult;
  }

  public get aoeAndRangeMult(): number {
    const purgeMult = this.purgeMs > 0 ? Math.max(0.25, 1 - this.purgePotency) : 1;
    const satMult = this.saturationMs > 0 ? Math.max(0.35, 1 - this.saturationPenalty) : 1;
    return purgeMult * satMult;
  }

  public get accuracyPenalty(): number {
    return this.saturationMs > 0 ? this.saturationPenalty : 0;
  }

  public applyInfestedStack(bypassIcd = false): boolean {
    if (!bypassIcd && this.icdRemainingMs > 0) { return false; }
    const durScale = 1 - Phaser.Math.Clamp(this.resilience.durationReduction, 0, 0.85);
    const ttl = Math.max(400, Math.round(INFESTED_BASE_DURATION_MS * durScale));
    if (this.infestedTimersMs.length >= INFESTED_MAX_STACKS) {
      this.infestedTimersMs.sort((a, b) => a - b);
      this.infestedTimersMs[0] = Math.max(this.infestedTimersMs[0], ttl);
    } else {
      this.infestedTimersMs.push(ttl);
    }
    this.triggerIcd();
    return true;
  }

  public applyCorruptPurge(): boolean {
    if (this.icdRemainingMs > 0 && this.purgeMs > 0) { return false; }
    const effScale = 1 - Phaser.Math.Clamp(this.resilience.effectivenessReduction, 0, 0.85);
    const durScale = 1 - Phaser.Math.Clamp(this.resilience.durationReduction, 0, 0.85);
    this.purgePotency = PURGE_CORRUPT_REDUCTION * effScale;
    this.purgeMs = Math.max(300, Math.round(PURGE_CORRUPT_DURATION_MS * durScale));
    this.triggerIcd();
    return true;
  }

  public applyCorruptBlackout(): boolean {
    const durScale = 1 - Phaser.Math.Clamp(this.resilience.durationReduction, 0, 0.85);
    this.blackoutMs = Math.max(250, Math.round(BLACKOUT_CORRUPT_DURATION_MS * durScale));
    this.triggerIcd();
    return true;
  }

  public applyNetworkSaturation(): boolean {
    const effScale = 1 - Phaser.Math.Clamp(this.resilience.effectivenessReduction, 0, 0.85);
    const durScale = 1 - Phaser.Math.Clamp(this.resilience.durationReduction, 0, 0.85);
    this.saturationPenalty = SATURATION_TOWER_PENALTY * effScale;
    this.saturationMs = Math.max(400, Math.round(SATURATION_CORRUPT_DURATION_MS * durScale));
    this.triggerIcd();
    return true;
  }

  public clearAll(): void {
    this.infestedTimersMs = [];
    this.purgeMs = 0;
    this.blackoutMs = 0;
    this.saturationMs = 0;
    this.icdRemainingMs = 0;
  }

  public update(deltaMs: number): boolean {
    let rangeDirty = false;
    if (this.icdRemainingMs > 0) {
      this.icdRemainingMs = Math.max(0, this.icdRemainingMs - deltaMs);
    }
    if (this.infestedTimersMs.length > 0) {
      this.infestedTimersMs = this.infestedTimersMs
        .map((t) => t - deltaMs)
        .filter((t) => t > 0);
    }
    if (this.purgeMs > 0) {
      this.purgeMs = Math.max(0, this.purgeMs - deltaMs);
      if (this.purgeMs === 0) { rangeDirty = true; }
    }
    if (this.blackoutMs > 0) {
      this.blackoutMs = Math.max(0, this.blackoutMs - deltaMs);
    }
    if (this.saturationMs > 0) {
      this.saturationMs = Math.max(0, this.saturationMs - deltaMs);
      if (this.saturationMs === 0) { rangeDirty = true; }
    }
    return rangeDirty;
  }

  private triggerIcd(): void {
    this.icdRemainingMs = Math.max(this.icdRemainingMs, this.resilience.debuffIcdMs);
  }
}

export class EnemyStatusState {
  // Normal Hydra Attack: Fragilidad Mítica (+45% daño recibido, 6s, no acumulable)
  public mythicFragilityMs = 0;
  // Hydra Corrupta: Bendición Corrupta (+20% vel, 15%/s regen, 3s, no acumulable)
  public corruptBlessingMs = 0;
  // Packet Filter Corrupto: Empaquetado Corrupto (85% mitigación, 2s, no acumulable)
  public corruptPackagingMs = 0;
  // Blackhole Corrupto: Escudo de Tránsito (30% mitigación, 3.5s, no acumulable)
  public transitShieldMs = 0;
  // Bandwidth Overclock Corrupto: Saturación de Red (+25% vel, +15% cadencia/pulso, 4s, no acumulable)
  public networkSaturationMs = 0;
  // Zero-Day Exploit Corrupto: Amanecer Corrupto (hasta 2 stacks: +15% vel y +30% daño al Core por stack)
  public corruptDawnStacks = 0;

  public applyMythicFragility(durationMs = 6000): void {
    this.mythicFragilityMs = durationMs;
  }

  public applyCorruptBlessing(durationMs = 3000): void {
    this.corruptBlessingMs = durationMs;
  }

  public applyCorruptPackaging(durationMs = 2000): void {
    this.corruptPackagingMs = durationMs;
  }

  public applyTransitShield(durationMs = 3500): void {
    this.transitShieldMs = durationMs;
  }

  public applyNetworkSaturation(durationMs = 4000): void {
    this.networkSaturationMs = durationMs;
  }

  public addCorruptDawnStack(): number {
    this.corruptDawnStacks = Math.min(2, this.corruptDawnStacks + 1);
    return this.corruptDawnStacks;
  }

  public get incomingMitigation(): number {
    // Combine multiplicative mitigation cleanly: 1 - (1 - m1)*(1 - m2)
    let passThrough = 1;
    if (this.corruptPackagingMs > 0) { passThrough *= 1 - 0.85; }
    if (this.transitShieldMs > 0) { passThrough *= 1 - 0.30; }
    return Phaser.Math.Clamp(1 - passThrough, 0, 0.95);
  }

  public get incomingVulnerabilityBonus(): number {
    return this.mythicFragilityMs > 0 ? 0.45 : 0;
  }

  public get speedMultiplier(): number {
    let bonus = 0;
    if (this.corruptBlessingMs > 0) { bonus += 0.20; }
    if (this.networkSaturationMs > 0) { bonus += 0.25; }
    if (this.corruptDawnStacks > 0) { bonus += 0.15 * this.corruptDawnStacks; }
    return 1 + bonus;
  }

  public get pulseCadenceMultiplier(): number {
    return this.networkSaturationMs > 0 ? 1.15 : 1;
  }

  public get bonusRegenPerSec(): number {
    return this.corruptBlessingMs > 0 ? 0.15 : 0;
  }

  public computeCoreDamage(baseIntegrityDamage: number): number {
    // Exact spec formula: integrityDamage * (1 + 0.30 * stacks)
    return baseIntegrityDamage * (1 + 0.30 * this.corruptDawnStacks);
  }

  public clearAll(): void {
    this.mythicFragilityMs = 0;
    this.corruptBlessingMs = 0;
    this.corruptPackagingMs = 0;
    this.transitShieldMs = 0;
    this.networkSaturationMs = 0;
    this.corruptDawnStacks = 0;
  }

  public update(deltaMs: number): boolean {
    let dirty = false;
    const step = (cur: number): number => {
      if (cur <= 0) { return 0; }
      const next = Math.max(0, cur - deltaMs);
      if (next === 0) { dirty = true; }
      return next;
    };
    this.mythicFragilityMs = step(this.mythicFragilityMs);
    this.corruptBlessingMs = step(this.corruptBlessingMs);
    this.corruptPackagingMs = step(this.corruptPackagingMs);
    this.transitShieldMs = step(this.transitShieldMs);
    this.networkSaturationMs = step(this.networkSaturationMs);
    return dirty;
  }
}
