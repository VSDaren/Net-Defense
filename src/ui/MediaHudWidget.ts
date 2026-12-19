import Phaser from 'phaser';
import { NEON_PALETTE } from '../config/gameConfig.ts';
import { markUiInputConsumed } from '../scenes/sceneEvents.ts';
import { externalMediaBridge, type ExternalMediaState } from '../utils/ExternalMediaBridge.ts';

export interface MediaWidgetHandle {
  layout(x: number, y: number, scale: number, barH: number, maxCenterWidth?: number): void;
  update(deltaMs: number): void;
  destroy(): void;
}

export function createMediaHudWidget(scene: Phaser.Scene): MediaWidgetHandle {
  const pillH = 38; const eqBlockW = 25; const cardW = 272; const cardH = 124;
  let currentPillW = 180; let maxCenterW = 360; let lastState = externalMediaBridge.getState();

  const pill = scene.add.container(0, 0).setDepth(13);
  const pillBg = scene.add.graphics();
  const eqGfx = scene.add.graphics();
  const pillText = scene.add.text(-currentPillW / 2 + eqBlockW + 10, 0, '', { fontFamily: 'monospace', fontSize: '13px', fontStyle: 'bold', color: '#00f0ff' }).setOrigin(0, 0.5);
  pill.add([pillBg, eqGfx, pillText]).setSize(currentPillW, pillH).setInteractive({ useHandCursor: true });

  const card = scene.add.container(0, 0).setDepth(25).setVisible(false);
  const cardBg = scene.add.graphics();
  cardBg.fillStyle(NEON_PALETTE.surface, 0.97).fillRoundedRect(-cardW / 2, -cardH / 2, cardW, cardH, 12);
  cardBg.lineStyle(2, NEON_PALETTE.cyan, 0.92).strokeRoundedRect(-cardW / 2, -cardH / 2, cardW, cardH, 12);
  const titleText = scene.add.text(0, -38, '', { fontFamily: 'monospace', fontSize: '13px', fontStyle: 'bold', color: '#ffffff', align: 'center', wordWrap: { width: cardW - 24 } }).setOrigin(0.5);
  const artistText = scene.add.text(0, -14, '', { fontFamily: 'monospace', fontSize: '11px', color: '#7cc9e8', align: 'center' }).setOrigin(0.5);

  let hideTimer: Phaser.Time.TimerEvent | null = null;
  const ctrlBtns: Phaser.GameObjects.Container[] = [];
  const resetHideTimer = (): void => { hideTimer?.remove(false); hideTimer = scene.time.delayedCall(5000, closeCard); };
  const closeCard = (): void => {
    card.setVisible(false).disableInteractive();
    for (const b of ctrlBtns) { b.disableInteractive(); }
    hideTimer?.remove(false); hideTimer = null;
  };
  const openCard = (): void => {
    card.setVisible(true).setInteractive();
    for (const b of ctrlBtns) { b.setInteractive({ useHandCursor: true }); }
    resetHideTimer();
  };

  const makeCtrlBtn = (bx: number, label: string, onTap: () => void): Phaser.GameObjects.Text => {
    const btn = scene.add.container(bx, 30);
    const bg = scene.add.graphics();
    bg.fillStyle(NEON_PALETTE.background, 0.95).fillRoundedRect(-30, -17, 60, 34, 8);
    bg.lineStyle(1.5, NEON_PALETTE.cyan, 0.85).strokeRoundedRect(-30, -17, 60, 34, 8);
    const txt = scene.add.text(0, 0, label, { fontFamily: 'monospace', fontSize: '15px', fontStyle: 'bold', color: '#00f0ff' }).setOrigin(0.5);
    btn.add([bg, txt]).setSize(60, 34);
    btn.on('pointerdown', (p: Phaser.Input.Pointer, _x: number, _y: number, ev: Phaser.Types.Input.EventData) => {
      markUiInputConsumed(p); ev.stopPropagation(); onTap(); resetHideTimer();
    });
    ctrlBtns.push(btn); card.add(btn);
    return txt;
  };

  card.add([cardBg, titleText, artistText]).setSize(cardW, cardH);
  card.on('pointerdown', (p: Phaser.Input.Pointer, _x: number, _y: number, ev: Phaser.Types.Input.EventData) => {
    markUiInputConsumed(p); ev.stopPropagation(); resetHideTimer();
  });
  makeCtrlBtn(-76, '|<', () => externalMediaBridge.previous());
  const playPauseText = makeCtrlBtn(0, '▶', () => externalMediaBridge.playPause());
  makeCtrlBtn(76, '>|', () => externalMediaBridge.next());
  closeCard();

  let isPlayingState = false; let scrollX = 0; let eqPhase = 0;
  const applyTextCrop = (offset: number): void => {
    const textStartX = -currentPillW / 2 + eqBlockW + 10;
    const viewW = Math.max(24, currentPillW - eqBlockW - 24);
    pillText.setX(textStartX - offset).setCrop(offset, 0, viewW, pillText.height + 4);
  };
  const redrawPill = (): void => {
    const upper = Math.max(120, maxCenterW);
    const lower = Math.min(180, upper);
    currentPillW = Phaser.Math.Clamp(eqBlockW + pillText.width + 28, lower, upper);
    const border = !lastState.active ? 0x456078 : lastState.isPlaying ? NEON_PALETTE.cyan : NEON_PALETTE.yellow;
    pillBg.clear().fillStyle(NEON_PALETTE.surface, 0.92).fillRoundedRect(-currentPillW / 2, -pillH / 2, currentPillW, pillH, 19);
    pillBg.lineStyle(1.6, border, lastState.active ? 0.9 : 0.6).strokeRoundedRect(-currentPillW / 2, -pillH / 2, currentPillW, pillH, 19);
    pill.setSize(currentPillW, pillH);
    const hit = pill.input?.hitArea as Phaser.Geom.Rectangle | undefined;
    if (hit) { hit.setSize(currentPillW, pillH); }
    applyTextCrop(0);
  };

  const renderState = (state: ExternalMediaState): void => {
    lastState = state; isPlayingState = state.active && state.isPlaying; scrollX = 0;
    if (!state.active) { pillText.setText('♪ MEDIA').setColor('#7cc9e8'); closeCard(); redrawPill(); return; }
    pillText.setText(`♪ ${state.title} — ${state.artist}`).setColor(state.isPlaying ? '#00f0ff' : '#ffe600');
    titleText.setText(state.title); artistText.setText(state.artist); playPauseText.setText(state.isPlaying ? '❚❚' : '▶');
    redrawPill();
  };

  pill.on('pointerdown', (p: Phaser.Input.Pointer, _x: number, _y: number, ev: Phaser.Types.Input.EventData) => {
    markUiInputConsumed(p); ev.stopPropagation();
    const state = externalMediaBridge.getState();
    if (!state.active) {
      if (externalMediaBridge.hasNativeBridge()) { externalMediaBridge.requestPermission(); }
      else { externalMediaBridge.toggleDemoTrack(); openCard(); }
      return;
    }
    if (card.visible) { closeCard(); } else { openCard(); }
  });

  const onOutsideTap = (): void => { if (card.visible) { closeCard(); } };
  scene.input.on('pointerdown', onOutsideTap);
  const unsub = externalMediaBridge.subscribe(renderState);
  renderState(externalMediaBridge.getState());

  return {
    layout(x: number, y: number, scale: number, barH: number, maxCenterWidth = 360): void {
      maxCenterW = maxCenterWidth;
      pill.setPosition(x, y).setScale(scale);
      card.setPosition(x, barH + 70 * scale).setScale(scale);
      redrawPill();
    },
    update(deltaMs: number): void {
      eqPhase += deltaMs * (isPlayingState ? 0.012 : 0.002); eqGfx.clear();
      const eqColor = isPlayingState ? NEON_PALETTE.cyan : 0x5c7596;
      const eqLeft = -currentPillW / 2 + 12;
      for (let i = 0; i < 3; i += 1) {
        const h = isPlayingState ? 4 + Math.abs(Math.sin(eqPhase + i * 1.4)) * 12 : 4 + (i % 2) * 3;
        eqGfx.fillStyle(eqColor, isPlayingState ? 0.95 : 0.65).fillRect(eqLeft + i * 5, 7 - h, 3, h);
      }
      const viewW = Math.max(24, currentPillW - eqBlockW - 24);
      const overflow = pillText.width - viewW;
      if (overflow > 2) {
        scrollX = (scrollX + deltaMs * 0.026) % (overflow + 56);
        const offset = scrollX <= overflow + 18 ? Math.max(0, scrollX - 18) : 0;
        applyTextCrop(offset);
      } else { applyTextCrop(0); }
    },
    destroy(): void { unsub(); scene.input.off('pointerdown', onOutsideTap); hideTimer?.remove(false); },
  };
}
