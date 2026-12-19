import Phaser from 'phaser';
import { isBossType, type BossType, type EnemyType, type SkillId } from '../config/gameConfig.ts';
import type { PhaseMapConfig, Point2D } from '../config/mapPhases.ts';
import type { RunModifiers } from '../config/protocolCards.ts';
import { applyBossEmpToTowers, applyBossHiveShield, applyBossQuantumInvert } from '../entities/BossEffects.ts';
import { Enemy, type EnemyCallbacks, type EnemySplitEvent } from '../entities/Enemy.ts';
import type { Tower } from '../entities/Tower.ts';
import type { SkillController } from './SkillController.ts';
import { formatNetNumber } from '../utils/FormatNumber.ts';
import { soundFX } from '../utils/SoundFX.ts';
import { spawnFloatingText } from '../utils/VfxHelper.ts';

export interface EnemySpawnContext {
  readonly scene: Phaser.Scene;
  readonly getMap: () => PhaseMapConfig;
  readonly getPhase: () => number;
  readonly getWaveNumber: () => number;
  readonly getModifiers: () => RunModifiers;
  readonly getTowers: () => readonly Tower[];
  readonly getEnemies: () => readonly Enemy[];
  readonly getEquippedSkills: () => readonly SkillId[];
  readonly skillController: SkillController;
  readonly isActiveBoss: (e: Enemy) => boolean;
  readonly onDrainCpu: (amount: number) => number;
  readonly resolveKillCpu: (baseCpu: number) => number;
  readonly onEnemyKilled: (e: Enemy, realCpu: number) => void;
  readonly onBossDefeat: (e: Enemy, rewardCpu: number) => void;
  readonly onReachCore: (e: Enemy, damage: number) => void;
  readonly onEmitHud: () => void;
  readonly onSpawnChild: (type: EnemyType, routeIndex: number, pos: Point2D, waypointIndex: number) => void;
}

export function buildSpawnedEnemy(
  ctx: EnemySpawnContext,
  type: EnemyType,
  routeIndex: number,
  pos?: Point2D,
  waypointIdx = 1,
): Enemy {
  const map = ctx.getMap();
  const route = map.routes[routeIndex] ?? map.routes[0];
  const scene = ctx.scene;
  const callbacks: EnemyCallbacks = {
    onShieldHit: () => soundFX.playHitShield(),
    onDamaged: (e) => { if (ctx.isActiveBoss(e)) { ctx.onEmitHud(); } },
    onBossSummon: (_e, spawns) => {
      soundFX.playAlarm();
      spawns.forEach((c) => ctx.onSpawnChild(c.type, routeIndex, { x: c.x, y: c.y }, c.waypointIndex));
    },
    onBossEmp: (e, radius, stunSec) => {
      if (applyBossEmpToTowers(scene, e.x, e.y, radius, stunSec, ctx.getTowers())) { soundFX.playAlarm(); }
    },
    onBossHiveShield: () => {
      applyBossHiveShield(scene, ctx.getEnemies());
      soundFX.playAlarm();
    },
    onBossQuantumInvert: (e, radius) => {
      if (applyBossQuantumInvert(scene, e.x, e.y, radius, ctx.getTowers())) { soundFX.playAlarm(); }
    },
    getTowers: () => ctx.getTowers(),
    getEquippedSkills: () => ctx.getEquippedSkills(),
    onTrojanCorrupt: (id) => {
      const m = ctx.getMap();
      const res = ctx.skillController.triggerCorrupted(id, ctx.getEnemies(), ctx.getTowers(), m.coreServer, m.bounds);
      scene.game.events.emit('boss-ability-alert', { text: res.bannerText, colorHex: res.colorHex });
    },
    onDrainCpu: (e, amount) => {
      const stolen = ctx.onDrainCpu(amount);
      if (stolen > 0) {
        spawnFloatingText(scene, e.x, e.y - 20, `-${formatNetNumber(stolen)} CPU`, '#ffd000');
        ctx.onEmitHud();
      }
      return stolen;
    },
    onBossAlert: (_e, text, colorHex) => scene.game.events.emit('boss-ability-alert', { text, colorHex }),
    onBossDefeat: (e, rewardCpu) => ctx.onBossDefeat(e, rewardCpu),
    resolveKillCpu: (baseCpu) => ctx.resolveKillCpu(baseCpu),
    onKilled: (e, realCpu) => ctx.onEnemyKilled(e, realCpu),
    onSplit: (children: readonly EnemySplitEvent[]) => {
      children.forEach((c) => ctx.onSpawnChild(c.type, routeIndex, { x: c.x, y: c.y }, c.waypointIndex));
    },
    onReachCore: (e, damage) => ctx.onReachCore(e, damage),
  };

  return new Enemy(
    scene,
    type,
    route,
    callbacks,
    pos,
    waypointIdx,
    ctx.getPhase(),
    ctx.getModifiers(),
    ctx.getWaveNumber(),
  ).setDepth(isBossType(type) ? 7 : 5);
}

export function extractBossCinematicPayload(boss: Enemy): { bossType: BossType; displayName: string; color: number } {
  return {
    bossType: boss.enemyType as BossType,
    displayName: boss.bossCtrl?.displayName ?? boss.definition.label,
    color: boss.bossCtrl?.color ?? boss.definition.color,
  };
}
