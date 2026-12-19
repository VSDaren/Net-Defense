import Phaser from 'phaser';
import { NEON_PALETTE } from '../config/gameConfig.ts';
import { markUiInputConsumed } from '../scenes/sceneEvents.ts';
import { getUiMetrics, type UiMetrics } from './HudWidgets.ts';

export interface ModalButtonDef {
  readonly label: string;
  readonly x?: number;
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

  const isGrid = buttons.length >= 4;
  const cols = isGrid ? 2 : buttons.length;
  const rows = isGrid ? Math.ceil(buttons.length / 2) : 1;
  const padX = 36;
  const gapX = 18;
  const gapY = 14;
  const btnH = isGrid ? 52 : 56;
  const panelW = isGrid ? 700 : 700;
  const panelH = isGrid ? 168 + rows * btnH + (rows - 1) * gapY + 28 : 330;
  const halfH = panelH / 2;

  panelContainer.setData('panelW', panelW);
  panelContainer.setData('panelH', panelH);

  const panel = scene.add.graphics();
  panel.fillStyle(NEON_PALETTE.surface, 0.98).fillRoundedRect(-panelW / 2, -halfH, panelW, panelH, 16);
  panel.lineStyle(3, accent, 1).strokeRoundedRect(-panelW / 2, -halfH, panelW, panelH, 16);
  panelContainer.add([
    panel,
    scene.add.text(0, -halfH + 54, titleText, {
      fontFamily: 'monospace', fontSize: '28px', fontStyle: 'bold',
      color: `#${accent.toString(16).padStart(6, '0')}`,
    }).setOrigin(0.5),
    scene.add.text(0, -halfH + 104, subText, {
      fontFamily: 'monospace', fontSize: '15px', color: '#ffffff', align: 'center', wordWrap: { width: panelW - 72 },
    }).setOrigin(0.5),
  ]);

  const innerW = panelW - padX * 2;
  const gridTop = -halfH + 148 + btnH / 2;

  buttons.forEach((b, idx) => {
    let bx = 0;
    let by = isGrid ? gridTop : 72;
    let btnW = isGrid ? Math.floor((innerW - gapX) / cols) : buttons.length >= 3 ? 204 : 284;

    if (isGrid) {
      const row = Math.floor(idx / 2);
      const col = idx % 2;
      const isLastOdd = buttons.length % 2 === 1 && idx === buttons.length - 1;
      by = gridTop + row * (btnH + gapY);
      if (isLastOdd) {
        btnW = Math.min(innerW, Math.round(innerW * 0.72));
        bx = 0;
      } else {
        bx = col === 0 ? -(btnW + gapX) / 2 : (btnW + gapX) / 2;
      }
    } else if (typeof b.x === 'number') {
      bx = b.x - 640;
    } else {
      btnW = Math.floor((innerW - gapX * (buttons.length - 1)) / buttons.length);
      bx = -innerW / 2 + btnW / 2 + idx * (btnW + gapX);
    }

    const halfBtnW = btnW / 2;
    const btn = scene.add.container(bx, by);
    const gfx = scene.add.graphics();
    gfx.fillStyle(b.color, 0.2).fillRoundedRect(-halfBtnW, -btnH / 2, btnW, btnH, 12);
    gfx.lineStyle(2, b.color, 1).strokeRoundedRect(-halfBtnW, -btnH / 2, btnW, btnH, 12);
    const txt = scene.add.text(0, 0, b.label, {
      fontFamily: 'monospace', fontSize: '14px', fontStyle: 'bold', color: '#ffffff',
    }).setOrigin(0.5);
    btn.add([gfx, txt]).setSize(btnW, btnH).setInteractive({ useHandCursor: true });
    btn.on('pointerdown', (p: Phaser.Input.Pointer, _x: number, _y: number, ev: Phaser.Types.Input.EventData) => {
      markUiInputConsumed(p);
      ev.stopPropagation();
      b.onClick();
    });
    panelContainer.add(btn);
  });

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
    const pw = (panel.getData('panelW') as number | undefined) ?? 700;
    const ph = (panel.getData('panelH') as number | undefined) ?? 330;
    const fitScale = Math.min(m.uiScale, (m.width - m.safeX * 2) / (pw + 24), (m.height - 32) / (ph + 24));
    panel.setPosition(m.width / 2, m.height / 2).setScale(fitScale);
  }
}
