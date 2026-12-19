import Phaser from 'phaser';
import { NEON_PALETTE, isBossType, type SkillId } from '../config/gameConfig.ts';
import type { MapBounds, Point2D } from '../config/mapPhases.ts';
import type { Enemy } from '../entities/Enemy.ts';
import type { Tower } from '../entities/Tower.ts';
import { soundFX } from '../utils/SoundFX.ts';
import { spawnFloatingText } from '../utils/VfxHelper.ts';

export interface CorruptedCastResult {
  readonly skillId: SkillId | 'FALLBACK';
  readonly bannerText: string;
  readonly colorHex: string;
}

export class CorruptedSkillRunner {
  private readonly scene: Phaser.Scene;
  private readonly vfxGfx: Phaser.GameObjects.Graphics;
  private readonly activeTweens = new Set<Phaser.Tweens.Tween>();
  private readonly tempObjects = new Set<Phaser.GameObjects.GameObject>();
  private reverseSinkMs = 0;
  private reverseSinkPos: Point2D = { x: 640, y: 400 };
  private corruptSweepMs = 0;
  private corruptSweepPos: Point2D = { x: 640, y: 400 };

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
    this.vfxGfx = scene.add.graphics().setDepth(13);
  }

  public executeCorrupted(
    skillId: SkillId,
    enemies: readonly Enemy[],
    towers: readonly Tower[],
    coreServer: Point2D,
    bounds?: MapBounds,
  ): CorruptedCastResult {
    const center = bounds
      ? { x: Math.round((bounds.minX + bounds.maxX) * 0.5), y: Math.round((bounds.minY + bounds.maxY) * 0.5) }
      : { x: coreServer.x - 520, y: coreServer.y - 160 };
    soundFX.playAlarm();
    this.scene.cameras.main.shake(260, 0.01);

    if (skillId === 'HYDRA_ATTACK') {
      for (const e of enemies) {
        if (e.isActiveTarget) { e.status.applyCorruptBlessing(3000); e.refreshStatusVisuals(); }
      }
      this.corruptSweepMs = 3000;
      this.corruptSweepPos = center;
      this.spawnGlobalRing(center.x, center.y, NEON_PALETTE.crimson, 1500, 620);
      spawnFloatingText(this.scene, center.x, center.y - 44, 'BENDICIÓN CORRUPTA (+20% VEL / +15% REGEN)', '#dc0032');
      return { skillId, bannerText: 'CORRUPCIÓN: HYDRA -> BENDICIÓN CORRUPTA (3s)', colorHex: '#ff2a85' };
    }

    if (skillId === 'PURGE') {
      for (const t of towers) {
        if (t.active) { t.applyCorruptPurge(); }
      }
      this.spawnGlobalRing(center.x, center.y, NEON_PALETTE.red, 1450, 520);
      spawnFloatingText(this.scene, center.x, center.y - 44, 'PURGA CORRUPTA (-25% TORRES 3s)', '#ff2a4b');
      return { skillId, bannerText: 'CORRUPCIÓN: PURGE PULSE -> PURGA (-25% TORRES)', colorHex: '#ff2a4b' };
    }

    if (skillId === 'PACKET_FILTER') {
      for (const e of enemies) {
        if (e.isActiveTarget) { e.status.applyCorruptPackaging(2000); e.refreshStatusVisuals(); }
      }
      this.spawnGlobalRing(coreServer.x, coreServer.y, NEON_PALETTE.green, 1450, 480);
      spawnFloatingText(this.scene, center.x, center.y - 44, 'EMPAQUETADO CORRUPTO (85% MITIGACIÓN 2s)', '#00ff88');
      return { skillId, bannerText: 'CORRUPCIÓN: PACKET FILTER -> EMPAQUETADO (85% MIT)', colorHex: '#00ff88' };
    }

    if (skillId === 'EMP_BLACKOUT') {
      for (const t of towers) {
        if (t.active) { t.applyCorruptBlackout(); }
      }
      this.spawnGlobalRing(center.x, center.y, NEON_PALETTE.magenta, 1500, 480);
      spawnFloatingText(this.scene, center.x, center.y - 44, 'APAGÓN GLOBAL (1.75s)', '#ff00ff');
      return { skillId, bannerText: 'CORRUPCIÓN: EMP BLACKOUT -> APAGÓN (1.75s)', colorHex: '#ff00ff' };
    }

    if (skillId === 'ZERO_DAY_EXPLOIT') {
      let maxStacks = 1;
      for (const e of enemies) {
        if (e.isActiveTarget) {
          maxStacks = Math.max(maxStacks, e.status.addCorruptDawnStack());
          e.refreshStatusVisuals();
        }
      }
      this.spawnGlobalRing(center.x, center.y, NEON_PALETTE.pink, 1450, 520);
      spawnFloatingText(this.scene, center.x, center.y - 44, `AMANECER CORRUPTO (x${maxStacks})`, '#ff2a85');
      return { skillId, bannerText: `CORRUPCIÓN: ZERO-DAY -> AMANECER CORRUPTO [x${maxStacks}]`, colorHex: '#ff2a85' };
    }

    if (skillId === 'BANDWIDTH_OVERCLOCK') {
      for (const e of enemies) {
        if (e.isActiveTarget) { e.status.applyNetworkSaturation(4000); e.refreshStatusVisuals(); }
      }
      for (const t of towers) {
        if (t.active) { t.applyNetworkSaturation(); }
      }
      this.spawnGlobalRing(coreServer.x, coreServer.y, NEON_PALETTE.orange, 1450, 520);
      spawnFloatingText(this.scene, center.x, center.y - 44, 'SATURACIÓN DE RED (4s)', '#ff7b00');
      return { skillId, bannerText: 'CORRUPCIÓN: OVERCLOCK -> SATURACIÓN DE RED (4s)', colorHex: '#ff7b00' };
    }

    // BLACKHOLE_ROUTING -> Sumidero Inverso (3.5s, dispersión a carriles + Escudo de Tránsito 30% mitigación)
    this.reverseSinkMs = 3500;
    this.reverseSinkPos = center;
    for (const e of enemies) {
      if (e.isActiveTarget) {
        e.status.applyTransitShield(3500);
        e.refreshStatusVisuals();
      }
    }
    this.spawnGlobalRing(center.x, center.y, NEON_PALETTE.purple, 1300, 520);
    spawnFloatingText(this.scene, center.x, center.y - 44, 'SUMIDERO INVERSO + ESCUDO TRÁNSITO (3.5s)', '#b026ff');
    return { skillId, bannerText: 'CORRUPCIÓN: BLACKHOLE -> SUMIDERO INVERSO (3.5s)', colorHex: '#b026ff' };
  }

  public executeFallbackPulse(enemies: readonly Enemy[], center: Point2D): CorruptedCastResult {
    soundFX.playAlarm();
    for (const e of enemies) {
      if (e.isActiveTarget) {
        e.status.applyTransitShield(2000);
        e.refreshStatusVisuals();
      }
    }
    this.spawnGlobalRing(center.x, center.y, NEON_PALETTE.purple, 900, 420);
    spawnFloatingText(this.scene, center.x, center.y - 36, 'PULSO DE PRESIÓN TROJAN', '#b026ff');
    return { skillId: 'FALLBACK', bannerText: 'TROJAN -> PULSO DE PRESIÓN (SIN SLOTS ACTIVOS)', colorHex: '#b026ff' };
  }

  public update(deltaMs: number, enemies: readonly Enemy[]): void {
    this.vfxGfx.clear();
    const time = this.scene.time.now;

    if (this.corruptSweepMs > 0) {
      this.corruptSweepMs = Math.max(0, this.corruptSweepMs - deltaMs);
      if (this.corruptSweepMs > 0) {
        const fade = Math.min(1, this.corruptSweepMs / 400);
        const pulse = 0.5 + 0.5 * Math.sin(time * 0.012);
        const { x, y } = this.corruptSweepPos;
        this.vfxGfx.lineStyle(3, NEON_PALETTE.crimson, (0.35 + 0.35 * pulse) * fade).strokeCircle(x, y, 260 + pulse * 40);
        for (let i = 0; i < 6; i += 1) {
          const a = time * 0.003 + (i * Math.PI) / 3;
          this.vfxGfx.lineStyle(2.5, NEON_PALETTE.magenta, 0.65 * fade)
            .beginPath().arc(x, y, 210, a, a + 0.65, false).strokePath();
        }
      }
    }

    if (this.reverseSinkMs > 0) {
      this.reverseSinkMs = Math.max(0, this.reverseSinkMs - deltaMs);
      if (this.reverseSinkMs > 0) {
        const { x, y } = this.reverseSinkPos;
        const fade = Math.min(1, this.reverseSinkMs / 450);
        const pulse = 0.5 + 0.5 * Math.sin(time * 0.015);
        this.vfxGfx.fillStyle(NEON_PALETTE.purple, 0.1 * fade).fillCircle(x, y, 180 + pulse * 24);
        this.vfxGfx.lineStyle(3, NEON_PALETTE.crimson, 0.75 * fade).strokeCircle(x, y, 90 + pulse * 55);
        for (const e of enemies) {
          if (!e.isActiveTarget || isBossType(e.enemyType)) { continue; }
          e.disperseFromCenter(x, y, (155 * deltaMs) / 1000);
        }
      }
    }
  }

  public clearAll(): void {
    this.reverseSinkMs = 0;
    this.corruptSweepMs = 0;
    this.vfxGfx.clear();
    for (const tw of this.activeTweens) { tw.stop(); }
    this.activeTweens.clear();
    for (const obj of this.tempObjects) { obj.destroy(); }
    this.tempObjects.clear();
  }

  public destroy(): void {
    this.clearAll();
    this.vfxGfx.destroy();
  }

  private spawnGlobalRing(x: number, y: number, color: number, maxR: number, duration: number): void {
    const ring = this.scene.add.graphics({ x, y }).setDepth(15);
    this.tempObjects.add(ring);
    const state = { r: 28, a: 1 };
    const tw = this.scene.tweens.add({
      targets: state,
      r: maxR,
      a: 0,
      duration,
      ease: 'Cubic.easeOut',
      onUpdate: () => {
        ring.clear()
          .lineStyle(12, color, 0.32 * state.a).strokeCircle(0, 0, state.r)
          .lineStyle(3, NEON_PALETTE.white, 0.9 * state.a).strokeCircle(0, 0, state.r);
      },
      onComplete: () => {
        this.activeTweens.delete(tw);
        this.tempObjects.delete(ring);
        ring.destroy();
      },
    });
    this.activeTweens.add(tw);
  }
}
