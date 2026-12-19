import Phaser from 'phaser';
import { NEON_PALETTE } from '../config/gameConfig.ts';
import { markUiInputConsumed } from '../scenes/sceneEvents.ts';
import { getUiMetrics, type UiMetrics } from './HudWidgets.ts';

export interface ModalButtonDef {
  readonly label: string;
  readonly x: number;
  readonly color: number;
  readonly onClick: () => void;
}

export function createNeonModal(
  scene: Phaser.Scene,
  titleText: string,
  subText: string,
  accent: number,
  buttons: readonly ModalButtonDef[],
): Phaser.GameObjects.Container {
  const m = getUiMetrics(scene);
  const modal = scene.add.container(0, 0).setDepth(30);
  const backdrop = scene.add.rectangle(m.width / 2, m.height / 2, m.width, m.height, NEON_PALETTE.background, 0.82)
    .setInteractive().setName('backdrop');
  backdrop.on('pointerdown', (p: Phaser.Input.Pointer, _x: number, _y: number, ev: Phaser.Types.Input.EventData) => {
    markUiInputConsumed(p);
    ev.stopPropagation();
  });
  const panelContainer = scene.add.container(m.width / 2, m.height / 2).setName('panel');

  const panel = scene.add.graphics();
  panel.fillStyle(NEON_PALETTE.surface, 0.98).fillRoundedRect(-350, -165, 700, 330, 16);
  panel.lineStyle(3, accent, 1).strokeRoundedRect(-350, -165, 700, 330, 16);
  panelContainer.add([
    panel,
    scene.add.text(0, -88, titleText, {
      fontFamily: 'monospace', fontSize: '30px', fontStyle: 'bold',
      color: `#${accent.toString(16).padStart(6, '0')}`,
    }).setOrigin(0.5),
    scene.add.text(0, -30, subText, {
      fontFamily: 'monospace', fontSize: '16px', color: '#ffffff', align: 'center', wordWrap: { width: 620 },
    }).setOrigin(0.5),
  ]);

  const btnW = buttons.length >= 3 ? 204 : 284;
  const halfBtnW = btnW / 2;
  for (const b of buttons) {
    const btn = scene.add.container(b.x - 640, 72);
    const gfx = scene.add.graphics();
    gfx.fillStyle(b.color, 0.2).fillRoundedRect(-halfBtnW, -28, btnW, 56, 12);
    gfx.lineStyle(2, b.color, 1).strokeRoundedRect(-halfBtnW, -28, btnW, 56, 12);
    const txt = scene.add.text(0, 0, b.label, {
      fontFamily: 'monospace', fontSize: '14px', fontStyle: 'bold', color: '#ffffff',
    }).setOrigin(0.5);
    btn.add([gfx, txt]).setSize(btnW, 56).setInteractive({ useHandCursor: true });
    btn.on('pointerdown', (p: Phaser.Input.Pointer, _x: number, _y: number, ev: Phaser.Types.Input.EventData) => {
      markUiInputConsumed(p);
      ev.stopPropagation();
      b.onClick();
    });
    panelContainer.add(btn);
  }

  modal.add([backdrop, panelContainer]);
  layoutNeonModal(modal, m);
  return modal;
}

export function layoutNeonModal(modal: Phaser.GameObjects.Container | null, m: UiMetrics): void {
  if (!modal) { return; }
  const backdrop = modal.getByName('backdrop') as Phaser.GameObjects.Rectangle | null;
  if (backdrop) { backdrop.setPosition(m.width / 2, m.height / 2).setSize(m.width, m.height); }
  const panel = modal.getByName('panel') as Phaser.GameObjects.Container | null;
  if (panel) {
    const fitScale = Math.min(m.uiScale, (m.width - m.safeX * 2) / 720, (m.height - 32) / 360);
    panel.setPosition(m.width / 2, m.height / 2).setScale(fitScale);
  }
}
