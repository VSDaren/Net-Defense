import Phaser from 'phaser';
import {
  ECONOMY_CONFIG, OVERCLOCK_CONFIG, TOWER_CONFIGS,
  getOverclockStatMultiplier, getOverclockUpgradeCost, type TowerDefinition, type TowerType,
} from '../config/gameConfig.ts';
import { createDefaultModifiers, getScaledTowerCost, type RunModifiers } from '../config/protocolCards.ts';
import { SpriteFactory, type TowerSpriteKey } from '../utils/SpriteFactory.ts';
import { getScannerScanCost } from '../utils/SaveManager.ts';
import type { Enemy } from './Enemy.ts';
import { Projectile } from './Projectile.ts';
import { TowerBuffs, drawTowerDisabledSparks, drawTowerOverclockRings } from './TowerBuffs.ts';
import { fireRailgunBeam, fireTeslaChain, spawnNaniteCloud } from './TowerSpecials.ts';
import { TowerStatusState } from '../systems/StatusEngine.ts';

const TOWER_SPRITE_MAP: Record<TowerType, TowerSpriteKey> = {
  firewall: 'FIREWALL', sandbox: 'SANDBOX', antivirus: 'ANTIVIRUS', emp: 'EMP',
  tesla: 'TESLA', honeypot: 'HONEYPOT', railgun: 'RAILGUN', nanite: 'NANITE', scanner: 'SCANNER',
};

function normalizeModifiers(modifiers?: RunModifiers): RunModifiers {
  const def = createDefaultModifiers();
  return { player: { ...def.player, ...(modifiers?.player ?? {}) }, enemy: { ...def.enemy, ...(modifiers?.enemy ?? {}) } };
}

let nextTowerInstanceSeq = 0;

export class Tower extends Phaser.GameObjects.Container {
  public readonly instanceId: string;
  public readonly towerType: TowerType;
  public readonly definition: TowerDefinition;
  public level: number = OVERCLOCK_CONFIG.minLevel;
  public scanCount = 0;
  public disabledTimer = 0;
  public invertedTimer = 0;
  public readonly status = new TowerStatusState();
  private teslaBonusJumps = 0;

  private readonly rangeGraphics: Phaser.GameObjects.Graphics; private readonly auraGraphics: Phaser.GameObjects.Graphics;
  private readonly overclockGraphics: Phaser.GameObjects.Graphics; private readonly sparkGraphics: Phaser.GameObjects.Graphics;
  private readonly baseSprite: Phaser.GameObjects.Image; private readonly turretSprite: Phaser.GameObjects.Image;
  private readonly empBadge: Phaser.GameObjects.Text; private readonly buffs: TowerBuffs;
  private totalInvestedCpu: number; private cooldownRemainingMs = 0; private auraPulsePhase = 0; private sparkPhase = 0;
  private scanCooldownMs = 4000;
  private fireRateDebuff = 1; private selected = false; private modifiers: RunModifiers;
  public copyCount = 1; public signatureMult = 1; private diversityMult = 1; public synergySummary = '';

  constructor(scene: Phaser.Scene, x: number, y: number, type: TowerType, modifiers: RunModifiers = createDefaultModifiers(), instanceId?: string, scanCount = 0) {
    super(scene, x, y);
    nextTowerInstanceSeq += 1;
    this.instanceId = instanceId && instanceId.length > 0 ? instanceId : `tw_${nextTowerInstanceSeq}_${Date.now().toString(36)}`;
    this.scanCount = Math.max(0, Math.floor(scanCount));
    this.towerType = type;
    this.definition = TOWER_CONFIGS[type];
    this.modifiers = normalizeModifiers(modifiers);
    this.syncResilience();
    this.totalInvestedCpu = getScaledTowerCost(this.definition.costCpu, this.modifiers);

    const spriteKey = TOWER_SPRITE_MAP[type] ?? 'FIREWALL';
    const { baseKey, turretKey } = SpriteFactory.resolveTowerTextures(scene, spriteKey, this.definition.color);
    this.rangeGraphics = scene.add.graphics();
    this.auraGraphics = scene.add.graphics();
    this.overclockGraphics = scene.add.graphics();
    this.baseSprite = SpriteFactory.applyHiResSize(scene.add.image(0, 0, baseKey), baseKey);
    this.turretSprite = SpriteFactory.applyHiResSize(scene.add.image(0, 0, turretKey), turretKey);
    this.sparkGraphics = scene.add.graphics(); this.buffs = new TowerBuffs(scene);
    this.empBadge = scene.add.text(0, -34, '⚡EMP', {
      fontFamily: 'monospace', fontSize: '12px', fontStyle: 'bold', color: '#00e5ff', stroke: '#05070d', strokeThickness: 3,
    }).setOrigin(0.5).setVisible(false);
    this.add([this.rangeGraphics, this.auraGraphics, this.overclockGraphics, this.baseSprite, this.turretSprite, this.sparkGraphics, this.buffs.gfx, this.empBadge]);
    this.drawOverclockRings(); this.drawRangeCircle(); this.setSize(68, 68); scene.add.existing(this);
  }

  public get isSelected(): boolean { return this.selected; }
  public get baseRange(): number { return Math.round(this.definition.range * getOverclockStatMultiplier(this.level) * this.modifiers.player.range); }
  public get effectiveRange(): number { return Math.round(this.baseRange * this.buffs.totalRangeMult * this.status.aoeAndRangeMult); }
  public get outgoingDamageMult(): number { return this.status.outgoingDamageMult; }
  public get effectiveDamage(): number { return Math.max(1, Math.round(this.definition.damage * getOverclockStatMultiplier(this.level) * this.modifiers.player.towerDamage * this.signatureMult * this.diversityMult * this.status.outgoingDamageMult)); }
  public get signaturePenaltyPct(): number { return Math.round((1 - this.signatureMult) * 100); }
  public setMetaMultipliers(copyCount: number, signatureMult: number, diversityMult: number): void { this.copyCount = copyCount; this.signatureMult = signatureMult; this.diversityMult = diversityMult; }
  public get effectiveCooldownMs(): number { return Math.max(80, Math.round(this.definition.cooldownMs / Math.max(0.2, this.modifiers.player.fireRate * this.fireRateDebuff * this.buffs.cooldownMult * this.status.fireRateMult))); }
  public get isOvercharged(): boolean { return this.buffs.overcharged; }
  public applyOvercharge(ms: number): void { this.buffs.apply(ms); }
  public applyBandwidthOverclock(ms: number): void { const prev = this.buffs.bandwidthActive; this.buffs.applyBandwidth(ms); if (!prev) { this.drawRangeCircle(); } }
  public setSynergy(fireMult: number, rangeMult: number, relayAmp: boolean, teslaJumps = 0, summary = ''): void {
    const rangeChanged = this.buffs.rangeMult !== rangeMult;
    this.buffs.fireMult = fireMult; this.buffs.rangeMult = rangeMult; this.buffs.relayAmp = relayAmp; this.teslaBonusJumps = teslaJumps; this.synergySummary = summary;
    if (rangeChanged) { this.drawRangeCircle(); }
  }
  public invertFor(seconds: number): void {
    this.invertedTimer = Math.max(this.invertedTimer, seconds);
    this.empBadge.setText('⇅INV').setColor('#00ffd5').setVisible(true);
  }
  public setFireRateDebuff(mult: number): void { this.fireRateDebuff = Phaser.Math.Clamp(mult, 0.25, 1); }
  public get isScannerTower(): boolean { return Boolean(this.definition.noUpgrade); }
  public get currentScanCost(): number { return getScannerScanCost(this.scanCount); }
  public get autoScanIntervalMs(): number { return this.definition.manualScanCooldownMs ?? 4000; }
  public get autoScanRemainingMs(): number { return this.scanCooldownMs; }
  public getUpgradeCost(): number | null {
    if (this.definition.noUpgrade || this.level >= OVERCLOCK_CONFIG.maxLevel) { return null; }
    const mult = Number.isFinite(this.modifiers.player.costMult) ? this.modifiers.player.costMult : 1;
    return Math.max(10, Math.round(getOverclockUpgradeCost(this.definition.costCpu, this.level) * mult));
  }
  public setModifiers(modifiers?: RunModifiers): void { this.modifiers = normalizeModifiers(modifiers); this.syncResilience(); this.drawRangeCircle(); }
  private syncResilience(): void {
    const baseEff = this.towerType === 'honeypot' ? 0.35 : this.towerType === 'sandbox' ? 0.2 : 0;
    const baseDur = this.towerType === 'honeypot' ? 0.35 : this.towerType === 'sandbox' ? 0.2 : 0;
    this.status.resilience = {
      effectivenessReduction: Math.min(0.8, baseEff + (this.modifiers.player.debuffEffectResist ?? 0)),
      durationReduction: Math.min(0.8, baseDur + (this.modifiers.player.debuffDurationResist ?? 0)),
      debuffIcdMs: this.towerType === 'honeypot' ? 600 : 350,
    };
  }
  public applyInfested(): boolean { const ok = this.status.applyInfestedStack(); this.syncStatusBadge(); return ok; }
  public applyCorruptPurge(): boolean { const ok = this.status.applyCorruptPurge(); this.drawRangeCircle(); this.syncStatusBadge(); return ok; }
  public applyCorruptBlackout(): boolean { const ok = this.status.applyCorruptBlackout(); this.syncStatusBadge(); return ok; }
  public applyNetworkSaturation(): boolean { const ok = this.status.applyNetworkSaturation(); this.drawRangeCircle(); this.syncStatusBadge(); return ok; }
  public clearHostileStatuses(): void { this.status.clearAll(); this.drawRangeCircle(); this.syncStatusBadge(); }
  private syncStatusBadge(): void {
    if (this.status.isBlackedOut) { this.empBadge.setText('✖APAGÓN').setColor('#ff00ff').setVisible(true); return; }
    if (this.disabledTimer > 0) { this.empBadge.setText('⚡EMP').setColor('#00e5ff').setVisible(true); return; }
    if (this.status.infestedStacks > 0) { this.empBadge.setText(`☣INF x${this.status.infestedStacks}`).setColor('#a3ff00').setVisible(true); return; }
    if (this.status.isPurged) { this.empBadge.setText('▼PURGA').setColor('#ff2a4b').setVisible(true); return; }
    if (this.status.isSaturated) { this.empBadge.setText('~SAT').setColor('#ff7b00').setVisible(true); return; }
    if (this.invertedTimer > 0) { this.empBadge.setText('⇅INV').setColor('#00ffd5').setVisible(true); return; }
    this.empBadge.setVisible(false);
  }
  public getSellValue(): number { return Math.round(this.totalInvestedCpu * ECONOMY_CONFIG.sellRefundRate); }
  public upgrade(): boolean {
    const cost = this.getUpgradeCost();
    if (cost === null) { return false; }
    this.totalInvestedCpu += cost; this.level += 1; this.drawOverclockRings(); this.drawRangeCircle(); return true;
  }
  public setSelected(selected: boolean): void { if (this.selected !== selected) { this.selected = selected; this.drawRangeCircle(); } }

  public disableFor(seconds: number): void {
    const dur = seconds * (1 - this.modifiers.player.empResist);
    if (dur <= 0.1) { return; }
    this.disabledTimer = Math.max(this.disabledTimer, dur);
    this.baseSprite.setTint(0x6e7891);
    this.turretSprite.setTint(0x6e7891);
    this.empBadge.setText('⚡EMP').setColor('#00e5ff').setVisible(true);
    this.auraGraphics.clear();
  }

  public updateTower(
    deltaMs: number, enemies: readonly Enemy[],
    onSpawnProjectile: (p: Projectile) => void,
    onAutoScan?: (tower: Tower) => void,
  ): void {
    if (this.buffs.update(deltaMs, this.scene.time.now) || this.status.update(deltaMs)) { this.drawRangeCircle(); }
    this.syncStatusBadge();
    if (this.invertedTimer > 0) {
      this.invertedTimer = Math.max(0, this.invertedTimer - deltaMs / 1000);
    }
    if (this.status.isBlackedOut) {
      this.drawDisabledSparks(deltaMs);
      this.baseSprite.setTint(0x4b245c);
      this.turretSprite.setTint(0x4b245c);
      return;
    }
    if (this.disabledTimer > 0) {
      this.disabledTimer = Math.max(0, this.disabledTimer - deltaMs / 1000);
      this.drawDisabledSparks(deltaMs);
      if (this.disabledTimer === 0) { this.sparkGraphics.clear(); this.baseSprite.clearTint(); this.turretSprite.clearTint(); this.syncStatusBadge(); }
      return;
    }
    this.sparkGraphics.clear();
    if (this.status.infestedStacks > 0) { this.baseSprite.setTint(0xa8ff52); this.turretSprite.setTint(0xa8ff52); }
    else if (this.status.isPurged) { this.baseSprite.setTint(0xff6b82); this.turretSprite.setTint(0xff6b82); }
    else { this.baseSprite.clearTint(); this.turretSprite.clearTint(); }
    this.cooldownRemainingMs = Math.max(0, this.cooldownRemainingMs - deltaMs);
    if (this.towerType === 'scanner') {
      this.turretSprite.rotation += deltaMs * 0.0018;
      this.scanCooldownMs -= deltaMs;
      if (this.scanCooldownMs <= 0) {
        this.scanCooldownMs = this.autoScanIntervalMs;
        onAutoScan?.(this);
      }
      return;
    }
    if (this.towerType === 'sandbox' || this.towerType === 'honeypot') { this.updateAuraTower(deltaMs, enemies); return; }
    if (this.towerType === 'emp') { this.updateEmpPulse(deltaMs, enemies, onSpawnProjectile); return; }
    const target = this.acquireTarget(enemies);
    if (!target) { return; }
    this.turretSprite.rotation = Math.atan2(target.y - this.y, target.x - this.x);
    if (this.cooldownRemainingMs > 0) { return; }
    this.cooldownRemainingMs = this.effectiveCooldownMs;
    const angle = this.turretSprite.rotation;
    const isCrit = this.modifiers.player.critChance > 0 && Math.random() < this.modifiers.player.critChance;
    const baseDmg = isCrit ? this.effectiveDamage * 2 : this.effectiveDamage;
    if (this.towerType === 'tesla') {
      fireTeslaChain(this.scene, this.x, this.y, target, enemies, baseDmg, 4 + this.teslaBonusJumps, isCrit, (e) => this.buffs.relayMult(e));
      return;
    }
    if (this.towerType === 'railgun') {
      fireRailgunBeam(this.scene, this.x + Math.cos(angle) * 20, this.y + Math.sin(angle) * 20, angle, this.effectiveRange, enemies, baseDmg, isCrit, (e) => this.buffs.relayMult(e));
      return;
    }
    if (this.towerType === 'nanite') {
      spawnNaniteCloud(this.scene, target.x, target.y, enemies, Math.max(6, Math.round(baseDmg * 0.7)), Math.round(58 * this.status.aoeAndRangeMult));
      return;
    }
    const accMiss = this.status.accuracyPenalty > 0 && Math.random() < this.status.accuracyPenalty;
    const effSplash = Math.round(this.modifiers.player.splashRadius * this.status.aoeAndRangeMult);
    onSpawnProjectile(new Projectile(this.scene, {
      kind: this.towerType === 'antivirus' ? 'laser' : 'bolt',
      originX: this.x + Math.cos(angle) * 18, originY: this.y + Math.sin(angle) * 18,
      target, damage: (accMiss ? baseDmg * 0.35 : baseDmg) * this.buffs.relayMult(target), speed: this.definition.projectileSpeed, color: this.definition.color, isCrit: isCrit && !accMiss,
      splashRadius: effSplash, enemies, pierce: this.buffs.overcharged, sourceTowerType: this.towerType,
    }));
  }

  private updateAuraTower(deltaMs: number, enemies: readonly Enemy[]): void {
    this.auraPulsePhase = (this.auraPulsePhase + deltaMs * 0.0022) % 1;
    this.turretSprite.rotation += deltaMs * 0.0014;
    this.drawSandboxAura();
    const shouldDamage = this.cooldownRemainingMs <= 0;
    if (shouldDamage) { this.cooldownRemainingMs = this.effectiveCooldownMs; }
    for (const enemy of this.getEnemiesInRange(enemies)) {
      enemy.applySlow(this.definition.slowFactor, this.definition.slowDurationMs);
      if (this.towerType === 'honeypot') { enemy.applyVulnerability(900); }
      if (shouldDamage) {
        const isCrit = this.modifiers.player.critChance > 0 && Math.random() < this.modifiers.player.critChance;
        enemy.takeDamage(isCrit ? this.effectiveDamage * 2 : this.effectiveDamage, false, isCrit, false, this.towerType);
      }
    }
  }

  private updateEmpPulse(deltaMs: number, enemies: readonly Enemy[], onSpawnProjectile: (p: Projectile) => void): void {
    this.turretSprite.rotation -= deltaMs * 0.0018;
    if (this.cooldownRemainingMs > 0) { return; }
    const targets = this.getEnemiesInRange(enemies);
    if (targets.length === 0) { return; }
    this.cooldownRemainingMs = this.effectiveCooldownMs;
    const isCrit = this.modifiers.player.critChance > 0 && Math.random() < this.modifiers.player.critChance;
    const dmg = isCrit ? this.effectiveDamage * 2 : this.effectiveDamage;
    for (const enemy of targets) { enemy.takeDamage(dmg, false, isCrit, false, 'emp'); enemy.markEmp(1800); }
    onSpawnProjectile(new Projectile(this.scene, { kind: 'emp', originX: this.x, originY: this.y, maxRadius: this.effectiveRange, damage: 0, speed: 0, color: this.definition.color }));
  }

  private getEnemiesInRange(enemies: readonly Enemy[]): Enemy[] {
    const rangeSq = this.effectiveRange * this.effectiveRange;
    return enemies.filter((e) => e.isActiveTarget && (e.x - this.x) ** 2 + (e.y - this.y) ** 2 <= rangeSq);
  }

  private acquireTarget(enemies: readonly Enemy[]): Enemy | null {
    const inRange = this.getEnemiesInRange(enemies);
    let bestSpyware: Enemy | null = null; let bestSpyDist = Infinity;
    for (const enemy of inRange) {
      if (enemy.enemyType === 'spyware') { const d = (enemy.x - this.x) ** 2 + (enemy.y - this.y) ** 2; if (d < bestSpyDist) { bestSpyDist = d; bestSpyware = enemy; } }
    }
    if (bestSpyware) { return bestSpyware; }
    const inverted = this.invertedTimer > 0; let bestTarget: Enemy | null = null; let bestProg = inverted ? Infinity : -1;
    for (const enemy of inRange) { if (inverted ? enemy.pathProgress < bestProg : enemy.pathProgress > bestProg) { bestProg = enemy.pathProgress; bestTarget = enemy; } }
    return bestTarget;
  }

  private drawRangeCircle(): void {
    this.rangeGraphics.clear();
    if (!this.selected) { return; }
    const r = this.effectiveRange; const c = this.definition.color;
    this.rangeGraphics.fillStyle(c, 0.08).fillCircle(0, 0, r).lineStyle(4, c, 0.22).strokeCircle(0, 0, r).lineStyle(1.5, c, 0.9).strokeCircle(0, 0, r);
  }

  private drawSandboxAura(): void {
    const r = this.effectiveRange; const c = this.definition.color; const pulseR = r * (0.35 + 0.65 * this.auraPulsePhase);
    this.auraGraphics.clear().fillStyle(c, 0.05).fillCircle(0, 0, r).lineStyle(1.5, c, 0.35).strokeCircle(0, 0, r).lineStyle(2.5, c, (1 - this.auraPulsePhase) * 0.55).strokeCircle(0, 0, pulseR);
  }

  private drawOverclockRings(): void { drawTowerOverclockRings(this.overclockGraphics, this.definition.color, this.level); }
  private drawDisabledSparks(deltaMs: number): void { this.sparkPhase += deltaMs * 0.025; drawTowerDisabledSparks(this.sparkGraphics, this.empBadge, this.sparkPhase); }
}
