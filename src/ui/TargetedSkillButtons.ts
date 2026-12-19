import Phaser from 'phaser';
import { NEON_PALETTE } from '../config/gameConfig.ts';
import { markUiInputConsumed } from '../scenes/sceneEvents.ts';
import { TARGETED_SKILLS, TARGETED_SKILL_ORDER, type TargetedSkillId, type TargetedSkillsPayload } from '../systems/TargetedSkills.ts';
import { formatNetNumber } from '../utils/FormatNumber.ts';
import { drawPurgeButtonVisual } from './HudWidgets.ts';

interface ButtonState {
  readonly id: TargetedSkillId;
  readonly container: Phaser.GameObjects.Container;
  readonly ring: Phaser.GameObjects.Graphics;
  readonly sub: Phaser.GameObjects.Text;
  cooldownMs: number; maxCooldownMs: number; cost: number; affordable: boolean;
}

export class TargetedSkillButtons {
  public targeting: TargetedSkillId | null = null;
  private readonly buttons: ButtonState[];

  constructor(scene: Phaser.Scene, onTap: (id: TargetedSkillId) => void) {
    this.buttons = TARGETED_SKILL_ORDER.map((id) => {
      const def = TARGETED_SKILLS[id];
      const container = scene.add.container(0, 0).setDepth(12);
      const ring = scene.add.graphics();
      const title = scene.add.text(0, -10, def.label, { fontFamily: 'monospace', fontSize: '13px', fontStyle: 'bold', color: '#ffffff' }).setOrigin(0.5);
      const sub = scene.add.text(0, 11, '', { fontFamily: 'monospace', fontSize: '12px', fontStyle: 'bold', color: def.colorHex }).setOrigin(0.5);
      container.add([ring, title, sub]).setInteractive(new Phaser.Geom.Circle(0, 0, 44), Phaser.Geom.Circle.Contains);
      container.on('pointerdown', (p: Phaser.Input.Pointer, _x: number, _y: number, ev: Phaser.Types.Input.EventData) => {
        markUiInputConsumed(p); ev.stopPropagation(); onTap(id);
      });
      return { id, container, ring, sub, cooldownMs: 0, maxCooldownMs: def.cooldownMs, cost: def.baseCost, affordable: true };
    });
  }

  public layout(rightEdge: number, y: number, uiScale: number, startIdx: number): void {
    this.buttons.forEach((b, i) => b.container.setPosition(rightEdge - (55 + (startIdx + i) * 102) * uiScale, y).setScale(uiScale));
  }

  public applyStatus(payload: TargetedSkillsPayload): void {
    this.targeting = payload.targeting;
    for (const s of payload.skills) {
      const b = this.buttons.find((x) => x.id === s.id);
      if (b) { b.cooldownMs = s.cooldownMs; b.maxCooldownMs = s.maxCooldownMs; b.cost = s.cost; b.affordable = s.affordable; }
    }
  }

  public redraw(pulsePhase: number): void {
    for (const b of this.buttons) {
      const def = TARGETED_SKILLS[b.id]; const active = this.targeting === b.id; const ready = b.cooldownMs <= 0;
      drawPurgeButtonVisual(b.ring, b.cooldownMs, b.maxCooldownMs, pulsePhase, def.color);
      if (active) { b.ring.lineStyle(4, NEON_PALETTE.white, 0.95).strokeCircle(0, 0, 49); }
      b.sub.setText(active ? 'APUNTA' : ready ? formatNetNumber(b.cost) : `${Math.ceil(b.cooldownMs / 1000)}s`)
        .setColor(!ready ? '#8d9bb3' : b.affordable || active ? def.colorHex : '#ff2a4b');
      b.container.setAlpha(active || (ready && b.affordable) ? 1 : 0.72);
    }
  }

  public destroy(): void { this.buttons.forEach((b) => b.container.destroy()); }
}
