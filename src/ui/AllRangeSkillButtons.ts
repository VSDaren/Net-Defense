import Phaser from 'phaser';
import { ALL_RANGE_SKILLS, NEON_PALETTE, type SkillId } from '../config/gameConfig.ts';
import { consumeUiPanelTransition, markUiInputConsumed } from '../scenes/sceneEvents.ts';
import { SaveManager } from '../utils/SaveManager.ts';
import { drawPurgeButtonVisual } from './HudWidgets.ts';

interface SkillButtonHandle {
  readonly id: SkillId;
  readonly maxCooldownMs: number;
  readonly color: number;
  readonly container: Phaser.GameObjects.Container;
  readonly ring: Phaser.GameObjects.Graphics;
  readonly subText: Phaser.GameObjects.Text;
  cooldownMs: number;
}

const SKILL_SHORT_LABELS: Readonly<Record<SkillId, string>> = {
  HYDRA_ATTACK: 'HYDRA',
  PURGE: 'PURGE',
  PACKET_FILTER: 'FILTER',
  EMP_BLACKOUT: 'EMP',
  ZERO_DAY_EXPLOIT: 'EXPLOIT',
  BANDWIDTH_OVERCLOCK: 'OVERCLK',
  BLACKHOLE_ROUTING: 'B-HOLE',
};

export class AllRangeSkillButtons {
  public hydraTargeting = false;
  private readonly buttons: SkillButtonHandle[] = [];
  private hitRadius = 50;

  constructor(
    scene: Phaser.Scene,
    callbacks: {
      readonly getCdMult: () => number;
      readonly onTrigger: (id: SkillId) => void;
      readonly onHydraAimTap: () => void;
    },
  ) {
    const equipped = SaveManager.getMeta().equippedSkills.filter((id): id is SkillId => id in ALL_RANGE_SKILLS).slice(0, 2);
    const list: SkillId[] = equipped.length > 0 ? equipped : ['PURGE'];
    for (const id of list) {
      const def = ALL_RANGE_SKILLS[id];
      const container = scene.add.container(0, 0).setDepth(16);
      const ring = scene.add.graphics();
      const title = scene.add.text(0, -10, SKILL_SHORT_LABELS[id], {
        fontFamily: 'monospace', fontSize: '14px', fontStyle: 'bold', color: '#ffffff',
      }).setOrigin(0.5);
      const subText = scene.add.text(0, 11, 'LISTO', {
        fontFamily: 'monospace', fontSize: '12px', fontStyle: 'bold', color: '#00f0ff',
      }).setOrigin(0.5);
      container.add([ring, title, subText]).setInteractive(new Phaser.Geom.Circle(0, 0, 44), Phaser.Geom.Circle.Contains);
      const handle: SkillButtonHandle = { id, maxCooldownMs: def.cooldownMs, color: def.color, container, ring, subText, cooldownMs: 0 };
      container.on('pointerdown', (p: Phaser.Input.Pointer, _x: number, _y: number, ev: Phaser.Types.Input.EventData) => {
        markUiInputConsumed(p); consumeUiPanelTransition(140); ev.stopPropagation();
        if (handle.cooldownMs > 0) { return; }
        if (id === 'HYDRA_ATTACK') { callbacks.onHydraAimTap(); return; }
        handle.cooldownMs = Math.round(handle.maxCooldownMs * callbacks.getCdMult());
        callbacks.onTrigger(id);
      });
      container.on('pointerup', (p: Phaser.Input.Pointer, _x: number, _y: number, ev: Phaser.Types.Input.EventData) => {
        markUiInputConsumed(p); ev.stopPropagation();
      });
      this.buttons.push(handle);
    }
  }

  public get count(): number { return this.buttons.length; }

  public layoutVertical(colX: number, bottomY: number, stepY: number, scale: number): void {
    this.hitRadius = 50 * scale;
    this.buttons.forEach((s, idx) => s.container.setPosition(colX, bottomY - idx * stepY).setScale(scale));
  }

  public hitsScreenPoint(x: number, y: number): boolean {
    return this.buttons.some((s) => Math.hypot(x - s.container.x, y - s.container.y) <= this.hitRadius);
  }

  public tickCooldowns(scaledDeltaMs: number): void {
    for (const s of this.buttons) {
      if (s.cooldownMs > 0) { s.cooldownMs = Math.max(0, s.cooldownMs - scaledDeltaMs); }
    }
  }

  public markHydraDeployed(cdMult: number): void {
    this.hydraTargeting = false;
    const h = this.buttons.find((b) => b.id === 'HYDRA_ATTACK');
    if (h) { h.cooldownMs = Math.round(h.maxCooldownMs * cdMult); }
  }

  public redraw(pulsePhase: number): void {
    for (const s of this.buttons) {
      const ready = s.cooldownMs <= 0;
      const isHydraAim = s.id === 'HYDRA_ATTACK' && this.hydraTargeting;
      drawPurgeButtonVisual(s.ring, s.cooldownMs, s.maxCooldownMs, pulsePhase, s.color);
      if (isHydraAim) { s.ring.lineStyle(4, NEON_PALETTE.white, 0.95).strokeCircle(0, 0, 49); }
      s.subText.setText(isHydraAim ? 'APUNTA' : ready ? 'LISTO' : `${Math.ceil(s.cooldownMs / 1000)}s`)
        .setColor(isHydraAim ? '#ffffff' : ready ? `#${s.color.toString(16).padStart(6, '0')}` : '#8d9bb3');
      s.container.setAlpha(ready || isHydraAim ? 1 : 0.72);
      if (s.container.input) { s.container.input.enabled = ready || isHydraAim; }
    }
  }

  public destroy(): void { this.buttons.forEach((b) => b.container.destroy()); }
}
