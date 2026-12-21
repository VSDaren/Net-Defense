import Phaser from 'phaser';
import { NEON_PALETTE, isBossType, type EnemyType, type SkillId } from '../config/gameConfig.ts';
import type { MapBounds, Point2D } from '../config/mapPhases.ts';
import type { Enemy } from '../entities/Enemy.ts';
import type { Tower } from '../entities/Tower.ts';
import type { MapRenderer } from '../map/MapRenderer.ts';
import { soundFX } from '../utils/SoundFX.ts';
import { spawnFloatingText, spawnGlobalPurgeWave } from '../utils/VfxHelper.ts';
import { CorruptedSkillRunner, type CorruptedCastResult } from './CorruptedSkillRunner.ts';
import { HydraFieldController } from './HydraFieldController.ts';

const LIGHT_ENEMIES = new Set<EnemyType>(['common_virus', 'dos', 'ddos', 'trojan_mini', 'worm', 'zero_day', 'botnet_swarmer']);
const SHIELD_RADIUS = 88;
const BLACKHOLE_TICK_MS = 250;

export class SkillController {
  private readonly scene: Phaser.Scene;
  private readonly mapRenderer: MapRenderer;
  private readonly shieldGfx: Phaser.GameObjects.Graphics;
  private readonly vortexGfx: Phaser.GameObjects.Graphics;
  private readonly shieldProcessed = new Set<Enemy>();
  private packetFilterMs = 0;
  private bandwidthMs = 0;
  private blackholeMs = 0;
  private blackholeTickMs = 0;
  private blackholePos: Point2D = { x: 640, y: 400 };
  public readonly corrupted: CorruptedSkillRunner;
  public readonly hydra: HydraFieldController;

  constructor(
    scene: Phaser.Scene,
    mapRenderer: MapRenderer,
    hydraHost?: {
      readonly isBlocked: () => boolean;
      readonly isPointBlocked?: (p: Phaser.Input.Pointer) => boolean;
      readonly isGestureActive: () => boolean;
      readonly getEnemies: () => readonly Enemy[];
      readonly onHydraDeployed: () => void;
      readonly onHydraTargeting: (active: boolean) => void;
    },
  ) {
    this.scene = scene;
    this.mapRenderer = mapRenderer;
    this.shieldGfx = scene.add.graphics().setDepth(8);
    this.vortexGfx = scene.add.graphics().setDepth(8);
    this.corrupted = new CorruptedSkillRunner(scene);
    this.hydra = new HydraFieldController(scene, {
      isBlocked: () => hydraHost?.isBlocked() ?? false,
      isPointBlocked: (p) => hydraHost?.isPointBlocked?.(p) ?? false,
      isGestureActive: () => hydraHost?.isGestureActive() ?? false,
      getEnemies: () => hydraHost?.getEnemies() ?? [],
      onDeployed: () => hydraHost?.onHydraDeployed(),
      onTargetingChanged: (a) => hydraHost?.onHydraTargeting(a),
    });
  }

  public get isPacketFilterActive(): boolean { return this.packetFilterMs > 0; }
  public get isHydraTargeting(): boolean { return this.hydra.isTargeting; }

  public reset(): void {
    this.packetFilterMs = 0; this.bandwidthMs = 0; this.blackholeMs = 0; this.blackholeTickMs = 0;
    this.shieldProcessed.clear();
    this.shieldGfx.clear(); this.vortexGfx.clear();
    this.corrupted.clearAll();
    this.hydra.clearAll();
  }

  public destroy(): void {
    this.reset();
    this.corrupted.destroy();
    this.hydra.destroy();
    this.shieldGfx.destroy();
    this.vortexGfx.destroy();
  }

  public triggerCorrupted(
    skillId: SkillId | null,
    enemies: readonly Enemy[],
    towers: readonly Tower[],
    coreServer: Point2D,
    bounds?: MapBounds,
  ): CorruptedCastResult {
    const center: Point2D = bounds
      ? { x: Math.round((bounds.minX + bounds.maxX) * 0.5), y: Math.round((bounds.minY + bounds.maxY) * 0.5) }
      : { x: coreServer.x - 520, y: coreServer.y - 160 };
    if (!skillId) {
      return this.corrupted.executeFallbackPulse(enemies, center);
    }
    return this.corrupted.executeCorrupted(skillId, enemies, towers, coreServer, bounds);
  }

  public trigger(
    skillId: string, enemies: readonly Enemy[], coreServer: Point2D,
    towers: readonly Tower[] = [], bounds?: MapBounds,
  ): void {
    const center: Point2D = bounds
      ? { x: Math.round((bounds.minX + bounds.maxX) * 0.5), y: Math.round((bounds.minY + bounds.maxY) * 0.5) }
      : { x: coreServer.x - 520, y: coreServer.y - 160 };

    if (skillId === 'HYDRA_ATTACK') {
      this.hydra.toggleTargeting();
      return;
    }

    if (skillId === 'PURGE') {
      soundFX.playPurge();
      this.scene.cameras.main.shake(240, 0.009);
      spawnGlobalPurgeWave(this.scene, center.x, center.y);
      for (const e of [...enemies]) {
        if (e.isActiveTarget) { e.applySlow(0.85, 2500); e.takeDamage(55); }
      }
      return;
    }

    if (skillId === 'PACKET_FILTER') {
      this.packetFilterMs = 6000;
      this.shieldProcessed.clear();
      soundFX.playUpgrade();
      spawnFloatingText(this.scene, coreServer.x, coreServer.y - 54, 'PACKET FILTER 6s', '#00ff88');
      return;
    }

    if (skillId === 'EMP_BLACKOUT') {
      soundFX.playPurge();
      this.scene.cameras.main.shake(220, 0.008);
      this.mapRenderer.flashBlackout(550);
      spawnFloatingText(this.scene, center.x, center.y - 40, 'EMP BLACKOUT 4s', '#ff00ff');
      for (const e of [...enemies]) {
        if (e.isActiveTarget) { e.applyFreeze(4, 1.35); }
      }
      return;
    }

    if (skillId === 'ZERO_DAY_EXPLOIT') {
      soundFX.playPurge(); soundFX.playAlarm();
      this.scene.cameras.main.shake(190, 0.006);
      this.spawnColorWave(center.x, center.y, NEON_PALETTE.pink, 1400, 460);
      spawnFloatingText(this.scene, center.x, center.y - 40, 'ZERO-DAY EXPLOIT 7s', '#ff2a85');
      for (const e of enemies) {
        if (e.isActiveTarget) { e.applyExploitMark(7000); }
      }
      return;
    }

    if (skillId === 'BANDWIDTH_OVERCLOCK') {
      this.bandwidthMs = 6000;
      soundFX.playUpgrade(); soundFX.playPurge();
      this.scene.cameras.main.shake(180, 0.006);
      this.spawnColorWave(coreServer.x, coreServer.y, NEON_PALETTE.yellow, 1450, 500);
      spawnFloatingText(this.scene, center.x, center.y - 40, 'BANDWIDTH OVERCLOCK 6s', '#ffe600');
      for (const t of towers) {
        if (t.active) { t.applyBandwidthOverclock(6000); }
      }
      return;
    }

    if (skillId === 'BLACKHOLE_ROUTING') {
      this.blackholeMs = 3500;
      this.blackholeTickMs = 0;
      this.blackholePos = center;
      soundFX.playPurge();
      this.scene.cameras.main.shake(280, 0.01);
      this.spawnColorWave(center.x, center.y, NEON_PALETTE.purple, 620, 420);
      spawnFloatingText(this.scene, center.x, center.y - 54, 'BLACKHOLE ROUTING 3.5s', '#b026ff');
    }
  }

  public update(delta: number, enemies: readonly Enemy[], coreServer: Point2D, towers: readonly Tower[] = []): void {
    if (this.bandwidthMs > 0) {
      this.bandwidthMs = Math.max(0, this.bandwidthMs - delta);
      if (this.bandwidthMs > 0) {
        for (const t of towers) { if (t.active) { t.applyBandwidthOverclock(this.bandwidthMs); } }
      }
    }
    this.updateBlackhole(delta, enemies);
    this.updatePacketFilter(delta, enemies, coreServer);
    this.hydra.update(delta);
    this.corrupted.update(delta, enemies);
  }

  private updatePacketFilter(delta: number, enemies: readonly Enemy[], coreServer: Point2D): void {
    if (this.packetFilterMs <= 0) { return; }
    this.packetFilterMs = Math.max(0, this.packetFilterMs - delta);
    this.shieldGfx.clear();
    if (this.packetFilterMs === 0) { this.shieldProcessed.clear(); return; }

    const pulse = 0.72 + 0.28 * Math.sin(this.packetFilterMs * 0.015);
    this.shieldGfx.fillStyle(NEON_PALETTE.green, 0.14 * pulse).fillCircle(coreServer.x, coreServer.y, SHIELD_RADIUS);
    this.shieldGfx.lineStyle(5, NEON_PALETTE.green, 0.35 * pulse).strokeCircle(coreServer.x, coreServer.y, SHIELD_RADIUS + 4);
    this.shieldGfx.lineStyle(2.5, NEON_PALETTE.green, 0.95).strokeCircle(coreServer.x, coreServer.y, SHIELD_RADIUS);

    for (const e of [...enemies]) {
      if (!e.isActiveTarget || Math.hypot(e.x - coreServer.x, e.y - coreServer.y) > SHIELD_RADIUS + e.definition.radius) { continue; }
      if (LIGHT_ENEMIES.has(e.enemyType)) {
        e.disintegrate();
      } else if (!this.shieldProcessed.has(e)) {
        this.shieldProcessed.add(e);
        if (e.enemyType === 'encrypted' && e.remainingShieldHits > 0) { e.breakShield(); }
        else { e.takeDamage(e.maxHp * 0.2); }
      }
    }
  }

  private updateBlackhole(delta: number, enemies: readonly Enemy[]): void {
    if (this.blackholeMs <= 0) { return; }
    this.blackholeMs = Math.max(0, this.blackholeMs - delta);
    this.vortexGfx.clear();
    if (this.blackholeMs === 0) { return; }

    const { x, y } = this.blackholePos;
    const fade = Math.min(1, this.blackholeMs / 400);
    const time = this.scene.time.now;
    const pulse = 0.5 + 0.5 * Math.sin(time * 0.014);
    this.vortexGfx.fillStyle(NEON_PALETTE.purple, 0.16 * fade).fillCircle(x, y, 165);
    this.vortexGfx.lineStyle(3, NEON_PALETTE.magenta, (0.5 + 0.4 * pulse) * fade).strokeCircle(x, y, 130 + pulse * 14);
    this.vortexGfx.lineStyle(2.5, NEON_PALETTE.cyan, 0.85 * fade).strokeCircle(x, y, 64 - pulse * 8);
    for (let i = 0; i < 4; i += 1) {
      const a = -time * 0.006 + (Math.PI * i) / 2;
      this.vortexGfx.lineStyle(3, i % 2 === 0 ? NEON_PALETTE.purple : NEON_PALETTE.cyan, 0.9 * fade)
        .beginPath().arc(x, y, 96, a, a + 0.95, false).strokePath();
    }
    this.vortexGfx.fillStyle(0x03010a, 0.96 * fade).fillCircle(x, y, 24);
    this.vortexGfx.lineStyle(2.5, NEON_PALETTE.white, 0.95 * fade).strokeCircle(x, y, 25);

    this.blackholeTickMs += delta;
    const doTick = this.blackholeTickMs >= BLACKHOLE_TICK_MS;
    if (doTick) { this.blackholeTickMs -= BLACKHOLE_TICK_MS; }
    let idx = 0;
    for (const e of [...enemies]) {
      if (!e.isActiveTarget || isBossType(e.enemyType)) { continue; }
      const dist = Math.hypot(e.x - x, e.y - y);
      const step = ((260 + dist * 0.72) * delta) / 1000;
      e.pullToward(x, y, step, 14 + (idx % 5) * 4);
      if (doTick) { e.takeDamage(32 + e.maxHp * 0.045, false); }
      idx += 1;
    }
  }

  private spawnColorWave(x: number, y: number, color: number, maxR: number, duration: number): void {
    const ring = this.scene.add.graphics({ x, y }).setDepth(15);
    const state = { r: 24, a: 1 };
    this.scene.tweens.add({
      targets: state, r: maxR, a: 0, duration, ease: 'Quad.easeOut',
      onUpdate: () => {
        ring.clear().lineStyle(10, color, 0.3 * state.a).strokeCircle(0, 0, state.r);
        ring.lineStyle(3, NEON_PALETTE.white, 0.95 * state.a).strokeCircle(0, 0, state.r);
      },
      onComplete: () => ring.destroy(),
    });
  }
}
