import Phaser from 'phaser';
import {
  ENEMY_CONFIGS, NEON_PALETTE, getPhaseScaling, isBossType,
  type EnemyDefinition, type EnemyType, type SkillId, type TowerType,
} from '../config/gameConfig.ts';
import type { Point2D } from '../config/mapPhases.ts';
import { createDefaultModifiers, type RunModifiers } from '../config/protocolCards.ts';
import { BOSS_META, BossRuntimeController } from './BossBehaviors.ts';
import type { Tower } from './Tower.ts';
import { EnemyEffects, drawEnemyHpBar, drawEnemyStatusRings } from './EnemyEffects.ts';
import { EnemyStatusState, computeFinalDamage } from '../systems/StatusEngine.ts';
import { formatNetNumber } from '../utils/FormatNumber.ts';
import { SPRITE_KEYS, SpriteFactory, type EnemySpriteKey } from '../utils/SpriteFactory.ts';
import { spawnFloatingText, spawnNeonExplosion } from '../utils/VfxHelper.ts';

export interface EnemySplitEvent { readonly type: EnemyType; readonly x: number; readonly y: number; readonly waypointIndex: number; }

export interface EnemyCallbacks {
  readonly onReachCore?: (enemy: Enemy, integrityDamage: number) => void;
  readonly onKilled?: (enemy: Enemy, rewardCpu: number) => void;
  readonly onShieldHit?: (enemy: Enemy) => void;
  readonly onDamaged?: (enemy: Enemy) => void;
  readonly onSplit?: (children: readonly EnemySplitEvent[]) => void;
  readonly onBossSummon?: (enemy: Enemy, spawns: readonly EnemySplitEvent[]) => void;
  readonly onBossEmp?: (enemy: Enemy, radius: number, stunSec: number) => void;
  readonly onBossAlert?: (enemy: Enemy, text: string, colorHex: string) => void;
  readonly onBossDefeat?: (enemy: Enemy, rewardCpu: number) => void;
  readonly resolveKillCpu?: (baseCpu: number) => number;
  readonly onDrainCpu?: (enemy: Enemy, amount: number) => number;
  readonly onBossHiveShield?: (enemy: Enemy) => void;
  readonly onBossQuantumInvert?: (enemy: Enemy, radius: number) => void;
  readonly getTowers?: () => readonly Tower[];
  readonly getEquippedSkills?: () => readonly SkillId[];
  readonly onTrojanCorrupt?: (skillId: SkillId | null) => void;
}

const ENEMY_SPRITE_MAP: Partial<Record<EnemyType, EnemySpriteKey>> = {
  common_virus: 'COMMON_VIRUS', dos_pkg: 'DOS_PKG', dos: 'DOS', spyware: 'SPYWARE',
  ddos: 'DDOS', trojan: 'TROJAN', trojan_mini: 'TROJAN_MINI', encrypted: 'ENCRYPTED',
  ransomware: 'RANSOMWARE', worm: 'WORM', zero_day: 'ZERO_DAY',
  trojan_carrier: 'TROJAN_CARRIER', proxy_mimic: 'PROXY_MIMIC', botnet_swarmer: 'BOTNET_SWARMER', cryptominer: 'CRYPTOMINER',
};

export class Enemy extends Phaser.GameObjects.Container {
  public readonly enemyType: EnemyType; public readonly definition: EnemyDefinition;
  public hp: number; public readonly maxHp: number;
  public pathProgress = 0; public isDead = false; public isDying = false; public hasReachedCore = false;
  public frozenTimer = 0; public damageMultiplier = 1; public suppressedMs = 0; public empMarkMs = 0; public exploitMarkMs = 0;
  public readonly bossCtrl: BossRuntimeController | null = null;
  public readonly effects = new EnemyEffects();
  public readonly status = new EnemyStatusState();
  public invulnerableDuringCast = false; public isPersistentRoamer = false;
  private pullLockMs = 0; private fractureTelegraphMs = 0; private hasTriggeredLastLaneSplit = false;
  private readonly moveSpeed: number; private rewardCpu: number;
  private readonly modifiers: RunModifiers; private readonly waypoints: Point2D[]; private readonly callbacks: EnemyCallbacks;
  private readonly bodySprite: Phaser.GameObjects.Image; private readonly statusGraphics: Phaser.GameObjects.Graphics;
  private readonly hpBarGraphics: Phaser.GameObjects.Graphics;
  private shieldHits: number; private waypointIndex: number;
  private slowFactor = 0; private slowRemainingMs = 0; private damageAmpTimer = 0; private timeSinceDamageMs = 0;

  constructor(
    scene: Phaser.Scene, type: EnemyType, waypoints: readonly Point2D[],
    callbacks: EnemyCallbacks = {}, startPos?: Point2D, startWaypointIndex = 1, phase = 1,
    modifiers: RunModifiers = createDefaultModifiers(), waveNumber = phase * 5,
  ) {
    const origin = startPos ?? waypoints[0] ?? { x: 0, y: 0 };
    super(scene, origin.x, origin.y);
    SpriteFactory.ensureTextures(scene);

    const mult = getPhaseScaling(phase);
    this.enemyType = type; this.definition = ENEMY_CONFIGS[type]; this.modifiers = modifiers;
    const bossMult = isBossType(type) ? modifiers.enemy.bossHpMult : 1;
    this.maxHp = Math.round(this.definition.maxHp * mult.hpMultiplier * modifiers.enemy.hpMult * bossMult);
    this.hp = this.maxHp;
    this.moveSpeed = this.definition.speed * mult.speedMultiplier * modifiers.enemy.speedMult;
    this.rewardCpu = this.definition.rewardCpu <= 0 ? 0 : Math.max(1, Math.round(this.definition.rewardCpu * mult.cpuRewardMultiplier * (1 - modifiers.enemy.cpuDropPenalty)));
    this.shieldHits = this.definition.shieldHits > 0 ? Math.max(1, Math.round(this.definition.shieldHits * modifiers.enemy.shieldMult)) : 0;
    this.waypoints = [...waypoints]; this.callbacks = callbacks;
    this.waypointIndex = Math.min(startWaypointIndex, Math.max(waypoints.length - 1, 0));

    const texKey = isBossType(type) ? SPRITE_KEYS.boss(BOSS_META[type].sprite) : SPRITE_KEYS.enemy(ENEMY_SPRITE_MAP[type] ?? 'DDOS');
    this.bodySprite = SpriteFactory.applyHiResSize(scene.add.image(0, 0, texKey), texKey);
    this.statusGraphics = scene.add.graphics(); this.hpBarGraphics = scene.add.graphics();
    if (isBossType(type)) {
      this.bossCtrl = new BossRuntimeController(scene, type, this.maxHp, this.definition.radius, waveNumber, this.bodySprite, {
        onSummon: (spawns) => this.callbacks.onBossSummon?.(this, spawns),
        onEmp: (radius, stunSec) => this.callbacks.onBossEmp?.(this, radius, stunSec),
        onAlert: (text, colorHex) => this.callbacks.onBossAlert?.(this, text, colorHex),
        onHiveShield: () => this.callbacks.onBossHiveShield?.(this),
        onQuantumBlink: (dist, radius) => { this.advanceAlongPath(dist); if (this.isActiveTarget) { this.callbacks.onBossQuantumInvert?.(this, radius); } },
        getBossPos: () => ({ x: this.x, y: this.y }),
        getTowers: () => this.callbacks.getTowers?.() ?? [],
        getEquippedSkills: () => this.callbacks.getEquippedSkills?.() ?? ['PURGE'],
        setInvulnerableDuringCast: (active) => { this.invulnerableDuringCast = active; },
        onTrojanCorrupt: (id) => this.callbacks.onTrojanCorrupt?.(id),
      });
      this.rewardCpu = Math.round(this.rewardCpu * this.bossCtrl.rewardCpuMult);
      this.add([...this.bossCtrl.getUnderlayGraphics(), this.bodySprite, ...this.bossCtrl.getOverlayGraphics(), this.statusGraphics, this.hpBarGraphics]);
    } else {
      this.add([this.bodySprite, this.statusGraphics, this.hpBarGraphics]);
    }
    this.drawStatusOverlay(); this.drawHealthBar(); scene.add.existing(this);
  }

  public get currentWaypointIndex(): number { return this.waypointIndex; }
  public get remainingShieldHits(): number { return this.shieldHits; }
  public get isActiveTarget(): boolean { return !this.isDead && !this.isDying && !this.hasReachedCore && this.active; }
  public get isDebuffed(): boolean { return this.slowRemainingMs > 0 || this.frozenTimer > 0 || this.empMarkMs > 0 || this.effects.isDebuffed; }
  public applySuppress(ms: number): void { this.suppressedMs = Math.max(this.suppressedMs, ms); }
  public markEmp(ms: number): void { this.empMarkMs = Math.max(this.empMarkMs, ms); }
  public applyVulnerability(ms: number): void { this.effects.applyVulnerability(ms); this.drawStatusOverlay(); }
  public applyCorrosion(ms: number): void { this.effects.applyCorrosion(ms); this.drawStatusOverlay(); }
  public setPackSpeedMult(mult: number): void { this.effects.packSpeedMult = mult; }
  public grantBonusShield(hits: number): void { if (this.isActiveTarget) { this.shieldHits = Math.min(4, this.shieldHits + hits); this.drawStatusOverlay(); } }
  public applyExploitMark(ms: number): void { if (this.isActiveTarget) { this.exploitMarkMs = Math.max(this.exploitMarkMs, ms); this.drawStatusOverlay(); } }
  public refreshStatusVisuals(): void { this.drawStatusOverlay(); }
  public refreshHealthBar(): void { this.drawHealthBar(); }
  public setRoamTarget(pt: Point2D): void { this.waypoints.splice(0, this.waypoints.length, { x: this.x, y: this.y }, pt); this.waypointIndex = 1; }
  public silentRemove(): void { this.isDead = true; this.destroy(); }
  public override destroy(fromScene?: boolean): void { this.bossCtrl?.destroy(); super.destroy(fromScene); }
  public disperseFromCenter(cx: number, cy: number, step: number): void {
    if (!this.isActiveTarget) { return; }
    const wp = this.waypoints[this.waypointIndex] ?? this.waypoints[0];
    const dx = (this.x - cx) * 0.55 + ((wp ? wp.x : this.x) - this.x) * 0.45;
    const dy = (this.y - cy) * 0.55 + ((wp ? wp.y : this.y) - this.y) * 0.45;
    const d = Math.hypot(dx, dy);
    if (d > 1) { this.x += (dx / d) * step; this.y += (dy / d) * step; }
  }
  public pullToward(tx: number, ty: number, step: number, minDist = 18): void {
    if (!this.isActiveTarget) { return; }
    this.pullLockMs = 140;
    const dx = tx - this.x; const dy = ty - this.y; const d = Math.hypot(dx, dy);
    if (d > minDist) { const move = Math.min(step, d - minDist); this.x += (dx / d) * move; this.y += (dy / d) * move; }
  }
  public applySlow(factor: number, durationMs: number): void {
    if (!this.isActiveTarget) { return; }
    const effF = Phaser.Math.Clamp(factor * (1 - this.modifiers.enemy.slowResist), 0, 0.85);
    const effD = durationMs * this.modifiers.player.slowDuration * (1 - this.modifiers.enemy.slowResist * 0.5);
    this.slowFactor = Math.max(this.slowFactor, effF); this.slowRemainingMs = Math.max(this.slowRemainingMs, effD); this.drawStatusOverlay();
  }
  public applyFreeze(sec: number, dmgMult = 1): void {
    if (!this.isActiveTarget) { return; }
    this.frozenTimer = Math.max(this.frozenTimer, sec);
    if (dmgMult > 1) { this.damageMultiplier = Math.max(this.damageMultiplier, dmgMult); this.damageAmpTimer = Math.max(this.damageAmpTimer, sec); }
    this.drawStatusOverlay();
  }
  public breakShield(): boolean {
    if (!this.isActiveTarget || this.shieldHits <= 0) { return false; }
    this.shieldHits = 0; this.drawStatusOverlay(); spawnFloatingText(this.scene, this.x, this.y - 18, 'SHIELD BREAK', '#00ff88'); return true;
  }
  public disintegrate(): void {
    if (!this.isActiveTarget) { return; }
    this.isDead = true; const realCpu = this.callbacks.resolveKillCpu ? this.callbacks.resolveKillCpu(this.rewardCpu) : this.rewardCpu;
    spawnFloatingText(this.scene, this.x, this.y - 24, `+${formatNetNumber(realCpu)} CPU`, '#00ff88');
    spawnNeonExplosion(this.scene, this.x, this.y, NEON_PALETTE.green, 10); this.callbacks.onKilled?.(this, realCpu); this.destroy();
  }
  public takeDamage(amount: number, isDirectProjectile = false, isCrit = false, ignoreArmor = false, sourceTower?: TowerType, armorPen = 0): boolean {
    if (!this.isActiveTarget || amount <= 0) { return false; }
    if (this.invulnerableDuringCast) { if (isDirectProjectile) { spawnFloatingText(this.scene, this.x, this.y - 18, 'CAST LOCK', '#ffe600'); } return false; }
    const quarantined = this.suppressedMs > 0;
    const stealthEvade = quarantined ? 0 : (this.bossCtrl?.getDirectEvadeChance() ?? 0);
    const baseEvade = quarantined ? 0 : Math.max(stealthEvade, (this.definition.evadeChance ?? 0) + this.modifiers.enemy.evasion);
    if (isDirectProjectile && baseEvade > 0 && Math.random() < Math.min(0.75, baseEvade)) {
      spawnFloatingText(this.scene, this.x, this.y - 16, stealthEvade > 0 ? 'GLITCH MISS' : 'EVADE', '#ff2a85'); return false;
    }
    this.timeSinceDamageMs = 0; if (isCrit) { this.bossCtrl?.onCritHit(); }
    if (this.shieldHits > 0) {
      this.shieldHits = Math.max(0, this.shieldHits - (this.modifiers.player.shieldDamage >= 1.4 ? 2 : 1)); this.drawStatusOverlay();
      spawnFloatingText(this.scene, this.x, this.y - 16, 'SHIELD', '#00f0ff'); this.callbacks.onShieldHit?.(this); return false;
    }
    const effArmor = (ignoreArmor || this.exploitMarkMs > 0) ? 0 : this.modifiers.enemy.armor * (1 - Phaser.Math.Clamp(armorPen, 0, 1));
    const mimicMult = this.effects.onHitByTower(this.enemyType, sourceTower, this.bodySprite, this.scene, this.x, this.y);
    const finalDamage = computeFinalDamage({
      baseDamage: amount,
      outgoingMultiplier: mimicMult * (isBossType(this.enemyType) ? this.modifiers.player.bossDamage : 1) * (this.definition.shieldHits > 0 ? this.modifiers.player.shieldDamage : 1),
      incomingMitigation: 1 - (1 - effArmor) * (1 - this.status.incomingMitigation),
      incomingVulnerability: (this.damageMultiplier - 1) + (this.effects.damageTakenMult - 1) + this.status.incomingVulnerabilityBonus,
    });
    let hpDamage = finalDamage;
    if (this.bossCtrl && !quarantined) {
      const res = this.bossCtrl.absorbShieldDamage(finalDamage); hpDamage = res.remaining;
      if (res.absorbed > 0) { spawnFloatingText(this.scene, this.x, this.y - 20, `SHIELD -${Math.round(res.absorbed)}`, '#00f0ff'); this.callbacks.onShieldHit?.(this); this.callbacks.onDamaged?.(this); }
      if (hpDamage <= 0) { return false; }
    }
    this.hp = Math.max(0, this.hp - hpDamage); this.drawHealthBar(); this.callbacks.onDamaged?.(this);
    spawnFloatingText(this.scene, this.x, this.y - 16, isCrit ? `CRIT! -${Math.round(hpDamage)}` : `-${Math.round(hpDamage)}`, isCrit ? '#ffe600' : this.damageMultiplier > 1 ? '#ff00ff' : effArmor > 0 ? '#7cc9e8' : '#ffffff');
    if (this.hp > 0) { this.bossCtrl?.onHpChanged(this.hp, this.maxHp, this.x, this.y, this.waypointIndex); return false; }
    if (isBossType(this.enemyType) && this.callbacks.onBossDefeat) { this.isDying = true; this.callbacks.onBossDefeat(this, this.rewardCpu); return true; }
    this.isDead = true;
    const totalReward = this.rewardCpu + this.effects.minerRefundCpu;
    const realCpu = this.definition.noRedivide ? this.definition.rewardCpu : (this.callbacks.resolveKillCpu ? this.callbacks.resolveKillCpu(totalReward) : totalReward);
    if (realCpu > 0) { spawnFloatingText(this.scene, this.x, this.y - 28, `+${formatNetNumber(realCpu)} CPU`, '#ffe600'); }
    spawnNeonExplosion(this.scene, this.x, this.y, this.definition.color, isBossType(this.enemyType) ? 26 : this.enemyType === 'ransomware' ? 14 : 8);
    if (!this.definition.noRedivide) { this.emitSplitIfNeeded(); }
    this.callbacks.onKilled?.(this, realCpu); this.destroy(); return true;
  }

  public finishBossDeath(displayCpu?: number): void {
    if (this.isDead || !this.active) { return; }
    this.isDead = true; this.isDying = false;
    const realCpu = displayCpu ?? (this.callbacks.resolveKillCpu ? this.callbacks.resolveKillCpu(this.rewardCpu) : this.rewardCpu);
    spawnFloatingText(this.scene, this.x, this.y - 28, `+${formatNetNumber(realCpu)} CPU`, '#ffe600');
    spawnNeonExplosion(this.scene, this.x, this.y, this.definition.color, 26); this.destroy();
  }

  public override update(time: number, delta: number): void {
    if (!this.isActiveTarget) { return; }
    const dtSec = delta / 1000;
    if (this.suppressedMs > 0) { this.suppressedMs = Math.max(0, this.suppressedMs - delta); }
    if (this.empMarkMs > 0) { this.empMarkMs = Math.max(0, this.empMarkMs - delta); }
    if (this.pullLockMs > 0) { this.pullLockMs = Math.max(0, this.pullLockMs - delta); }
    if (this.exploitMarkMs > 0) { this.exploitMarkMs = Math.max(0, this.exploitMarkMs - delta); if (this.exploitMarkMs === 0) { this.drawStatusOverlay(); } }
    if (this.damageAmpTimer > 0) { this.damageAmpTimer = Math.max(0, this.damageAmpTimer - dtSec); if (this.damageAmpTimer === 0) { this.damageMultiplier = 1; } }
    if (this.frozenTimer > 0) { this.frozenTimer = Math.max(0, this.frozenTimer - dtSec); if (this.frozenTimer === 0) { this.drawStatusOverlay(); } }
    if (this.slowRemainingMs > 0) { this.slowRemainingMs = Math.max(0, this.slowRemainingMs - delta); if (this.slowRemainingMs === 0) { this.slowFactor = 0; this.drawStatusOverlay(); } }
    if (this.status.update(delta)) { this.drawStatusOverlay(); }
    if (this.effects.update(delta * this.status.pulseCadenceMultiplier, this.enemyType, this.bodySprite, (d) => this.takeDamage(d, false, false, false, 'nanite'), this.callbacks.onDrainCpu ? (a) => this.callbacks.onDrainCpu!(this, a) : undefined)) { this.drawStatusOverlay(); }
    if (!this.isActiveTarget) { return; }
    if (this.status.bonusRegenPerSec > 0 && this.hp < this.maxHp) { this.hp = Math.min(this.maxHp, this.hp + this.maxHp * this.status.bonusRegenPerSec * this.effects.regenMult * dtSec); this.drawHealthBar(); }
    if (this.bossCtrl) {
      if (this.bossCtrl.update(time, delta, this.x, this.y, this.waypointIndex, this.frozenTimer > 0, this.hp, this.maxHp, (heal) => { this.hp = Math.min(this.maxHp, this.hp + heal); this.drawHealthBar(); }, this.effects.regenMult)) { this.callbacks.onDamaged?.(this); }
    } else {
      const regenRate = (this.definition.regenPerSec ?? 0) + this.modifiers.enemy.regenPerSec;
      if (regenRate > 0 && (this.timeSinceDamageMs += delta) >= (this.definition.regenDelayMs ?? 2000) && this.hp < this.maxHp) {
        this.hp = Math.min(this.maxHp, this.hp + this.maxHp * regenRate * this.effects.regenMult * dtSec); this.drawHealthBar();
      }
    }
    if (this.fractureTelegraphMs > 0) {
      this.fractureTelegraphMs = Math.max(0, this.fractureTelegraphMs - delta);
      const shake = (Math.random() - 0.5) * 4;
      this.bodySprite.setPosition(shake, -shake).setTint(Math.floor(this.fractureTelegraphMs / 80) % 2 === 0 ? NEON_PALETTE.white : NEON_PALETTE.orange);
      this.drawStatusOverlay();
      if (this.fractureTelegraphMs === 0) { this.executeLastLaneSplit(); }
      return;
    }
    const speedMult = (this.bossCtrl?.getSpeedMultiplier() ?? 1) * this.effects.packSpeedMult * this.status.speedMultiplier;
    const effectiveSpeed = (this.frozenTimer > 0 || this.pullLockMs > 0 || this.invulnerableDuringCast) ? 0 : this.moveSpeed * (1 - this.slowFactor) * speedMult;
    this.advanceAlongPath((effectiveSpeed * delta) / 1000);
  }

  private executeLastLaneSplit(): void {
    const count = this.definition.lastLaneSplitCount ?? 0; const childType = this.definition.lastLaneSplitType;
    if (count <= 0 || !childType || this.definition.noRedivide) { return; }
    this.isDead = true;
    spawnNeonExplosion(this.scene, this.x, this.y, this.definition.color, 10);
    spawnFloatingText(this.scene, this.x, this.y - 22, `FRACTURA DoS x${count}!`, '#ff6b2b');
    this.callbacks.onSplit?.(Array.from({ length: count }, (_, i) => ({ type: childType, x: this.x + Math.cos((Math.PI * 2 * i) / count) * 16, y: this.y + Math.sin((Math.PI * 2 * i) / count) * 16, waypointIndex: this.waypointIndex })));
    this.destroy();
  }

  private advanceAlongPath(distance: number): void {
    let rem = distance;
    while (rem > 0 && this.waypointIndex < this.waypoints.length) {
      const wp = this.waypoints[this.waypointIndex]; const dx = wp.x - this.x; const dy = wp.y - this.y; const dist = Math.hypot(dx, dy);
      if (dist <= rem) {
        this.x = wp.x; this.y = wp.y; this.pathProgress += dist; rem -= dist; this.waypointIndex += 1;
        if (!this.isPersistentRoamer && !this.hasTriggeredLastLaneSplit && !this.definition.noRedivide && (this.definition.lastLaneSplitCount ?? 0) > 0 && this.waypointIndex === this.waypoints.length - 1) {
          this.hasTriggeredLastLaneSplit = true; this.fractureTelegraphMs = 600;
          spawnFloatingText(this.scene, this.x, this.y - 22, '⚠ FRACTURA 0.6s', '#ff6b2b'); return;
        }
      } else {
        this.x += (dx * rem) / dist; this.y += (dy * rem) / dist; this.pathProgress += rem; this.bodySprite.rotation = Math.atan2(dy, dx); rem = 0;
      }
    }
    if (this.waypointIndex >= this.waypoints.length && !this.isPersistentRoamer) { this.reachCore(); }
  }

  private emitSplitIfNeeded(): void {
    const { splitCount, splitType } = this.definition;
    if (splitCount > 0 && splitType && this.callbacks.onSplit) { this.callbacks.onSplit(Array.from({ length: splitCount }, (_, i) => ({ type: splitType, x: this.x + Math.cos((Math.PI * 2 * i) / splitCount) * 14, y: this.y + Math.sin((Math.PI * 2 * i) / splitCount) * 14, waypointIndex: this.waypointIndex }))); }
  }
  private reachCore(): void {
    this.hasReachedCore = true; const dmg = Math.max(1, Math.round(this.status.computeCoreDamage(this.definition.integrityDamage) * this.modifiers.enemy.coreDamageMult * (this.bossCtrl?.coreDamageMult ?? 1)));
    this.callbacks.onReachCore?.(this, dmg); this.destroy();
  }
  private drawStatusOverlay(): void { drawEnemyStatusRings(this.statusGraphics, this.definition.radius, { frozenTimer: this.frozenTimer, slowRemainingMs: this.slowRemainingMs, exploitMarkMs: this.exploitMarkMs, shieldHits: this.shieldHits, fractureTelegraphMs: this.fractureTelegraphMs, effects: this.effects, status: this.status }); }
  private drawHealthBar(): void { drawEnemyHpBar(this.hpBarGraphics, this.definition.radius, this.hp, this.maxHp, this.definition.color); }
}
