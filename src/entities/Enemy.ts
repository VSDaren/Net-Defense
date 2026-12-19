import Phaser from 'phaser';
import {
  ENEMY_CONFIGS, NEON_PALETTE, getPhaseScaling, isBossType,
  type EnemyDefinition, type EnemyType, type TowerType,
} from '../config/gameConfig.ts';
import type { Point2D } from '../config/mapPhases.ts';
import { createDefaultModifiers, type RunModifiers } from '../config/protocolCards.ts';
import { BOSS_META, BossRuntimeController } from './BossBehaviors.ts';
import { EnemyEffects } from './EnemyEffects.ts';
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
}

const ENEMY_SPRITE_MAP: Partial<Record<EnemyType, EnemySpriteKey>> = {
  ddos: 'DDOS', trojan: 'TROJAN', trojan_mini: 'TROJAN_MINI', encrypted: 'ENCRYPTED',
  ransomware: 'RANSOMWARE', worm: 'WORM', zero_day: 'ZERO_DAY',
  trojan_carrier: 'TROJAN_CARRIER', proxy_mimic: 'PROXY_MIMIC', botnet_swarmer: 'BOTNET_SWARMER', cryptominer: 'CRYPTOMINER',
};

export class Enemy extends Phaser.GameObjects.Container {
  public readonly enemyType: EnemyType; public readonly definition: EnemyDefinition;
  public hp: number; public readonly maxHp: number;
  public pathProgress = 0; public isDead = false; public isDying = false; public hasReachedCore = false;
  public frozenTimer = 0; public damageMultiplier = 1; public suppressedMs = 0; public empMarkMs = 0; public exploitMarkMs = 0;
  private pullLockMs = 0;
  public readonly bossCtrl: BossRuntimeController | null = null;
  public readonly effects = new EnemyEffects();
  private readonly moveSpeed: number; private rewardCpu: number;
  private readonly modifiers: RunModifiers;
  private readonly waypoints: readonly Point2D[]; private readonly callbacks: EnemyCallbacks;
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
    this.rewardCpu = Math.max(1, Math.round(this.definition.rewardCpu * mult.cpuRewardMultiplier * (1 - modifiers.enemy.cpuDropPenalty)));
    this.shieldHits = this.definition.shieldHits > 0 ? Math.max(1, Math.round(this.definition.shieldHits * modifiers.enemy.shieldMult)) : 0;
    this.waypoints = waypoints; this.callbacks = callbacks;
    this.waypointIndex = Math.min(startWaypointIndex, Math.max(waypoints.length - 1, 0));

    const texKey = isBossType(type) ? SPRITE_KEYS.boss(BOSS_META[type].sprite) : SPRITE_KEYS.enemy(ENEMY_SPRITE_MAP[type] ?? 'DDOS');
    this.bodySprite = scene.add.image(0, 0, texKey);
    this.statusGraphics = scene.add.graphics();
    this.hpBarGraphics = scene.add.graphics();
    if (isBossType(type)) {
      this.bossCtrl = new BossRuntimeController(scene, type, this.maxHp, this.definition.radius, waveNumber, this.bodySprite, {
        onSummon: (spawns) => this.callbacks.onBossSummon?.(this, spawns),
        onEmp: (radius, stunSec) => this.callbacks.onBossEmp?.(this, radius, stunSec),
        onAlert: (text, colorHex) => this.callbacks.onBossAlert?.(this, text, colorHex),
        onHiveShield: () => this.callbacks.onBossHiveShield?.(this),
        onQuantumBlink: (dist, radius) => { this.advanceAlongPath(dist); if (this.isActiveTarget) { this.callbacks.onBossQuantumInvert?.(this, radius); } },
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
  public pullToward(tx: number, ty: number, step: number, minDist = 18): void {
    if (!this.isActiveTarget) { return; }
    this.pullLockMs = 140;
    const dx = tx - this.x; const dy = ty - this.y; const d = Math.hypot(dx, dy);
    if (d <= minDist) { return; }
    const move = Math.min(step, d - minDist);
    this.x += (dx / d) * move; this.y += (dy / d) * move;
  }
  public applySlow(factor: number, durationMs: number): void {
    if (!this.isActiveTarget) { return; }
    const effFactor = Phaser.Math.Clamp(factor * (1 - this.modifiers.enemy.slowResist), 0, 0.85);
    const effDuration = durationMs * this.modifiers.player.slowDuration * (1 - this.modifiers.enemy.slowResist * 0.5);
    this.slowFactor = Math.max(this.slowFactor, effFactor);
    this.slowRemainingMs = Math.max(this.slowRemainingMs, effDuration); this.drawStatusOverlay();
  }

  public applyFreeze(seconds: number, damageMult = 1): void {
    if (!this.isActiveTarget) { return; }
    this.frozenTimer = Math.max(this.frozenTimer, seconds);
    if (damageMult > 1) { this.damageMultiplier = Math.max(this.damageMultiplier, damageMult); this.damageAmpTimer = Math.max(this.damageAmpTimer, seconds); }
    this.drawStatusOverlay();
  }
  public breakShield(): boolean {
    if (!this.isActiveTarget || this.shieldHits <= 0) { return false; }
    this.shieldHits = 0; this.drawStatusOverlay(); spawnFloatingText(this.scene, this.x, this.y - 18, 'SHIELD BREAK', '#00ff88'); return true;
  }
  public disintegrate(): void {
    if (!this.isActiveTarget) { return; }
    this.isDead = true;
    const realCpu = this.callbacks.resolveKillCpu ? this.callbacks.resolveKillCpu(this.rewardCpu) : this.rewardCpu;
    spawnFloatingText(this.scene, this.x, this.y - 24, `+${formatNetNumber(realCpu)} CPU`, '#00ff88');
    spawnNeonExplosion(this.scene, this.x, this.y, NEON_PALETTE.green, 10);
    this.callbacks.onKilled?.(this, realCpu); this.destroy();
  }

  public takeDamage(amount: number, isDirectProjectile = false, isCrit = false, ignoreArmor = false, sourceTower?: TowerType, armorPen = 0): boolean {
    if (!this.isActiveTarget || amount <= 0) { return false; }
    const quarantined = this.suppressedMs > 0;
    const stealthEvade = quarantined ? 0 : (this.bossCtrl?.getDirectEvadeChance() ?? 0);
    const baseEvade = quarantined ? 0 : Math.max(stealthEvade, (this.definition.evadeChance ?? 0) + this.modifiers.enemy.evasion);
    if (isDirectProjectile && baseEvade > 0 && Math.random() < Math.min(0.75, baseEvade)) {
      spawnFloatingText(this.scene, this.x, this.y - 16, stealthEvade > 0 ? 'GLITCH MISS' : 'EVADE', '#ff2a85'); return false;
    }
    this.timeSinceDamageMs = 0;
    if (isCrit) { this.bossCtrl?.onCritHit(); }
    if (this.shieldHits > 0) {
      const breakHits = this.modifiers.player.shieldDamage >= 1.4 ? 2 : 1;
      this.shieldHits = Math.max(0, this.shieldHits - breakHits); this.drawStatusOverlay();
      spawnFloatingText(this.scene, this.x, this.y - 16, 'SHIELD', '#00f0ff');
      this.callbacks.onShieldHit?.(this); return false;
    }
    const effArmor = (ignoreArmor || this.exploitMarkMs > 0) ? 0 : this.modifiers.enemy.armor * (1 - Phaser.Math.Clamp(armorPen, 0, 1));
    const mimicMult = this.effects.onHitByTower(this.enemyType, sourceTower, this.bodySprite, this.scene, this.x, this.y);
    const bossMult = isBossType(this.enemyType) ? this.modifiers.player.bossDamage : 1;
    const shieldBonus = this.definition.shieldHits > 0 ? this.modifiers.player.shieldDamage : 1;
    const finalDamage = amount * this.damageMultiplier * this.effects.damageTakenMult * (1 - effArmor) * mimicMult * bossMult * shieldBonus;
    let hpDamage = finalDamage;
    if (this.bossCtrl && !quarantined) {
      const res = this.bossCtrl.absorbShieldDamage(finalDamage);
      hpDamage = res.remaining;
      if (res.absorbed > 0) {
        spawnFloatingText(this.scene, this.x, this.y - 20, `SHIELD -${Math.round(res.absorbed)}`, '#00f0ff');
        this.callbacks.onShieldHit?.(this); this.callbacks.onDamaged?.(this);
      }
      if (hpDamage <= 0) { return false; }
    }
    this.hp = Math.max(0, this.hp - hpDamage);
    this.drawHealthBar(); this.callbacks.onDamaged?.(this);
    const dmgLabel = isCrit ? `CRIT! -${Math.round(hpDamage)}` : `-${Math.round(hpDamage)}`;
    spawnFloatingText(this.scene, this.x, this.y - 16, dmgLabel, isCrit ? '#ffe600' : this.damageMultiplier > 1 ? '#ff00ff' : effArmor > 0 ? '#7cc9e8' : '#ffffff');
    if (this.hp > 0) { this.bossCtrl?.onHpChanged(this.hp, this.maxHp, this.x, this.y, this.waypointIndex); return false; }
    if (isBossType(this.enemyType) && this.callbacks.onBossDefeat) {
      this.isDying = true; this.callbacks.onBossDefeat(this, this.rewardCpu); return true;
    }
    this.isDead = true;
    const totalReward = this.rewardCpu + this.effects.minerRefundCpu;
    const realCpu = this.callbacks.resolveKillCpu ? this.callbacks.resolveKillCpu(totalReward) : totalReward;
    spawnFloatingText(this.scene, this.x, this.y - 28, `+${formatNetNumber(realCpu)} CPU`, '#ffe600');
    spawnNeonExplosion(this.scene, this.x, this.y, this.definition.color, isBossType(this.enemyType) ? 26 : this.enemyType === 'ransomware' ? 14 : 8);
    this.emitSplitIfNeeded(); this.callbacks.onKilled?.(this, realCpu); this.destroy();
    return true;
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
    if (this.effects.update(delta, this.enemyType, this.bodySprite, (d) => this.takeDamage(d, false, false, false, 'nanite'), this.callbacks.onDrainCpu ? (a) => this.callbacks.onDrainCpu!(this, a) : undefined)) { this.drawStatusOverlay(); }
    if (!this.isActiveTarget) { return; }
    if (this.bossCtrl) {
      const hudDirty = this.bossCtrl.update(time, delta, this.x, this.y, this.waypointIndex, this.frozenTimer > 0, this.hp, this.maxHp, (heal) => {
        this.hp = Math.min(this.maxHp, this.hp + heal); this.drawHealthBar();
      }, this.effects.regenMult);
      if (hudDirty) { this.callbacks.onDamaged?.(this); }
    } else {
      const regenRate = (this.definition.regenPerSec ?? 0) + this.modifiers.enemy.regenPerSec;
      if (regenRate > 0) {
        this.timeSinceDamageMs += delta;
        if (this.timeSinceDamageMs >= (this.definition.regenDelayMs ?? 2000) && this.hp < this.maxHp) {
          this.hp = Math.min(this.maxHp, this.hp + this.maxHp * regenRate * this.effects.regenMult * dtSec); this.drawHealthBar();
        }
      }
    }
    const speedMult = (this.bossCtrl?.getSpeedMultiplier() ?? 1) * this.effects.packSpeedMult;
    const effectiveSpeed = (this.frozenTimer > 0 || this.pullLockMs > 0) ? 0 : this.moveSpeed * (1 - this.slowFactor) * speedMult;
    this.advanceAlongPath((effectiveSpeed * delta) / 1000);
  }

  private advanceAlongPath(distance: number): void {
    let remainingMove = distance;
    while (remainingMove > 0 && this.waypointIndex < this.waypoints.length) {
      const wp = this.waypoints[this.waypointIndex];
      const dx = wp.x - this.x; const dy = wp.y - this.y; const dist = Math.hypot(dx, dy);
      if (dist <= remainingMove) {
        this.x = wp.x; this.y = wp.y; this.pathProgress += dist; remainingMove -= dist; this.waypointIndex += 1;
      } else {
        const ratio = remainingMove / dist;
        this.x += dx * ratio; this.y += dy * ratio; this.pathProgress += remainingMove;
        this.bodySprite.rotation = Math.atan2(dy, dx);
        remainingMove = 0;
      }
    }
    if (this.waypointIndex >= this.waypoints.length) { this.reachCore(); }
  }

  private emitSplitIfNeeded(): void {
    const { splitCount, splitType } = this.definition;
    if (splitCount <= 0 || !splitType || !this.callbacks.onSplit) { return; }
    this.callbacks.onSplit(Array.from({ length: splitCount }, (_, i) => {
      const a = (Math.PI * 2 * i) / splitCount;
      return { type: splitType, x: this.x + Math.cos(a) * 14, y: this.y + Math.sin(a) * 14, waypointIndex: this.waypointIndex };
    }));
  }
  private reachCore(): void {
    this.hasReachedCore = true;
    const dmg = Math.max(1, Math.round(this.definition.integrityDamage * this.modifiers.enemy.coreDamageMult * (this.bossCtrl?.coreDamageMult ?? 1)));
    this.callbacks.onReachCore?.(this, dmg); this.destroy();
  }

  private drawStatusOverlay(): void {
    const g = this.statusGraphics; const r = this.definition.radius; g.clear();
    if (this.frozenTimer > 0) { g.lineStyle(3, NEON_PALETTE.magenta, 0.9).strokeCircle(0, 0, r + 9); }
    if (this.slowRemainingMs > 0) { g.lineStyle(2, NEON_PALETTE.green, 0.75).strokeCircle(0, 0, r + 6); }
    if (this.exploitMarkMs > 0) {
      const mr = r + 11;
      g.lineStyle(2, NEON_PALETTE.pink, 0.95).strokeCircle(0, 0, mr).lineBetween(-mr - 4, 0, -mr + 3, 0).lineBetween(mr - 3, 0, mr + 4, 0);
    }
    this.effects.drawOverlay(g, r);
    if (this.shieldHits > 0) {
      g.lineStyle(5, NEON_PALETTE.cyan, 0.25).strokeCircle(0, 0, r + 8);
      g.lineStyle(1.5 + this.shieldHits * 0.6, NEON_PALETTE.white, 0.95).strokeCircle(0, 0, r + 8);
    }
  }

  private drawHealthBar(): void {
    const g = this.hpBarGraphics; const barWidth = Math.max(24, this.definition.radius * 2.1);
    const yOffset = -this.definition.radius - 14; const ratio = Phaser.Math.Clamp(this.hp / this.maxHp, 0, 1);
    g.clear().fillStyle(0x05070d, 0.9).fillRect(-barWidth / 2 - 1, yOffset - 1, barWidth + 2, 6);
    g.fillStyle(this.definition.color, 1).fillRect(-barWidth / 2, yOffset, barWidth * ratio, 4);
  }
}
