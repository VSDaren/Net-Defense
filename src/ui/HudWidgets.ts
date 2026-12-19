import Phaser from 'phaser';
import { GAME_DIMENSIONS, NEON_PALETTE } from '../config/gameConfig.ts';
import { markUiInputConsumed } from '../scenes/sceneEvents.ts';
import { formatNetNumber } from '../utils/FormatNumber.ts';

export { createMediaHudWidget, type MediaWidgetHandle } from './MediaHudWidget.ts';

export interface UiMetrics {
  readonly width: number;
  readonly height: number;
  readonly safeX: number;
  readonly uiScale: number;
}

export function getUiMetrics(scene: Phaser.Scene): UiMetrics {
  const width = Math.max(320, scene.scale.width || GAME_DIMENSIONS.width);
  const height = Math.max(240, scene.scale.height || GAME_DIMENSIONS.height);
  const safeX = Math.max(24, width * 0.03);
  const uiScale = Phaser.Math.Clamp(Math.min(width / 1280, height / 720), 0.78, 1.25);
  return { width, height, safeX, uiScale };
}

export interface TopButtonHandle {
  readonly container: Phaser.GameObjects.Container;
  readonly bg: Phaser.GameObjects.Graphics;
  readonly text: Phaser.GameObjects.Text;
  readonly width: number;
  readonly height: number;
}

export function createTopHudButton(
  scene: Phaser.Scene, x: number, y: number, width: number, height: number,
  label: string, color: number, onTap: () => void,
): TopButtonHandle {
  const container = scene.add.container(x, y).setDepth(11);
  const bg = scene.add.graphics();
  const text = scene.add.text(0, 0, label, {
    fontFamily: 'monospace', fontSize: '13px', fontStyle: 'bold', color: `#${color.toString(16).padStart(6, '0')}`,
  }).setOrigin(0.5);
  container.add([bg, text]).setSize(width, height).setInteractive({ useHandCursor: true });
  container.on('pointerdown', (p: Phaser.Input.Pointer, _lx: number, _ly: number, ev: Phaser.Types.Input.EventData) => {
    markUiInputConsumed(p); ev.stopPropagation(); onTap();
  });
  const handle: TopButtonHandle = { container, bg, text, width, height };
  styleTopHudButton(handle, color, true);
  return handle;
}

export function styleTopHudButton(handle: TopButtonHandle, color: number, enabled: boolean): void {
  const { container, bg, text, width, height } = handle;
  const strokeColor = enabled ? color : 0x556075;
  bg.clear().fillStyle(NEON_PALETTE.surface, 1).fillRoundedRect(-width / 2, -height / 2, width, height, 10);
  bg.lineStyle(2, strokeColor, enabled ? 0.95 : 0.45).strokeRoundedRect(-width / 2, -height / 2, width, height, 10);
  text.setColor(enabled ? `#${color.toString(16).padStart(6, '0')}` : '#7a869a');
  container.setAlpha(enabled ? 1 : 0.5);
  if (container.input) { container.input.enabled = enabled; }
}

export function drawPurgeButtonVisual(
  gfx: Phaser.GameObjects.Graphics, cooldownMs: number, maxCooldownMs: number, pulsePhase: number, color: number = NEON_PALETTE.cyan,
): void {
  const r = 42; const ready = cooldownMs <= 0;
  gfx.clear().fillStyle(NEON_PALETTE.surface, 0.94).fillCircle(0, 0, r);
  if (ready) {
    gfx.lineStyle(9, color, 0.25 + 0.25 * Math.sin(pulsePhase * Math.PI * 2)).strokeCircle(0, 0, r + 4);
    gfx.lineStyle(3, color, 1).strokeCircle(0, 0, r);
    return;
  }
  gfx.lineStyle(2.5, 0x3b4860, 0.7).strokeCircle(0, 0, r);
  const progress = 1 - Phaser.Math.Clamp(cooldownMs / maxCooldownMs, 0, 1);
  if (progress > 0) {
    gfx.lineStyle(4, color, 0.85).beginPath().arc(0, 0, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * progress, false).strokePath();
  }
}

export interface BossBarHandle {
  readonly container: Phaser.GameObjects.Container;
  readonly bar: Phaser.GameObjects.Graphics;
  readonly text: Phaser.GameObjects.Text;
  readonly hpText: Phaser.GameObjects.Text;
  readonly archText: Phaser.GameObjects.Text;
  readonly alertText: Phaser.GameObjects.Text;
  barWidth: number;
  lastState: { hp: number; maxHp: number; bossName: string; bossArchetype?: string; bossColor: number; shieldRatio: number } | null;
  alertTimer: Phaser.Time.TimerEvent | null;
}

export function createBossHealthBar(scene: Phaser.Scene): BossBarHandle {
  const container = scene.add.container(GAME_DIMENSIONS.width / 2, 88).setDepth(15).setVisible(false);
  const bar = scene.add.graphics();
  const text = scene.add.text(0, -8, '', { fontFamily: 'monospace', fontSize: '13px', fontStyle: 'bold', color: '#ffffff' }).setOrigin(0, 0.5);
  const hpText = scene.add.text(0, -8, '', { fontFamily: 'monospace', fontSize: '12px', fontStyle: 'bold', color: '#ffe600' }).setOrigin(1, 0.5);
  const archText = scene.add.text(0, 9, '', { fontFamily: 'monospace', fontSize: '10px', fontStyle: 'bold', color: '#d8ecff' }).setOrigin(0.5);
  const alertText = scene.add.text(0, 32, '', { fontFamily: 'monospace', fontSize: '13px', fontStyle: 'bold', color: '#ffe600', stroke: '#05070d', strokeThickness: 4 }).setOrigin(0.5).setVisible(false);
  container.add([bar, text, hpText, archText, alertText]);
  return { container, bar, text, hpText, archText, alertText, barWidth: Math.round(Math.min(GAME_DIMENSIONS.width * 0.64, 720)), lastState: null, alertTimer: null };
}

function fitBossText(txt: Phaser.GameObjects.Text, raw: string, maxW: number, sizes: readonly string[]): void {
  for (const sz of sizes) {
    txt.setFontSize(sz).setText(raw);
    if (txt.width <= maxW) { return; }
  }
  let cut = raw;
  while (cut.length > 4 && txt.width > maxW) {
    cut = cut.slice(0, -1);
    txt.setText(`${cut}…`);
  }
}

export function layoutBossHealthBar(handle: BossBarHandle, width: number, barH: number, uiScale: number): void {
  handle.barWidth = Math.round(Math.min(width * 0.64, 720));
  handle.container.setPosition(width / 2, barH + 26 * uiScale).setScale(1);
  if (handle.lastState && handle.container.visible) {
    const s = handle.lastState;
    updateBossHealthBar(handle, s.hp, s.maxHp, s.bossName, s.bossArchetype, s.bossColor, s.shieldRatio);
  }
}

export function updateBossHealthBar(
  handle: BossBarHandle, hp: number, maxHp: number, bossName = 'BOSS',
  bossArchetype?: string, bossColor: number = NEON_PALETTE.red, shieldRatio = 0,
): void {
  if (maxHp <= 0 || hp <= 0) {
    handle.lastState = null;
    if (!handle.alertText.visible) { handle.container.setVisible(false); }
    else { handle.bar.clear(); handle.text.setText(''); handle.hpText.setText(''); handle.archText.setText(''); }
    return;
  }
  handle.lastState = { hp, maxHp, bossName, bossArchetype, bossColor, shieldRatio };
  const w = handle.barWidth; const h = 40; const ratio = Phaser.Math.Clamp(hp / maxHp, 0, 1);
  handle.container.setVisible(true);
  handle.bar.clear().fillStyle(NEON_PALETTE.surface, 0.96).fillRoundedRect(-w / 2, -h / 2, w, h, 9);
  const fillW = (w - 6) * ratio;
  if (fillW >= 1) { handle.bar.fillStyle(bossColor, 0.84).fillRoundedRect(-w / 2 + 3, -h / 2 + 3, fillW, h - 6, 6); }
  if (shieldRatio > 0) {
    handle.bar.fillStyle(NEON_PALETTE.cyan, 0.95).fillRect(-w / 2 + 3, h / 2 - 6, (w - 6) * Phaser.Math.Clamp(shieldRatio, 0, 1), 3);
  }
  handle.bar.lineStyle(5, bossColor, 0.28).strokeRoundedRect(-w / 2 - 2, -h / 2 - 2, w + 4, h + 4, 10);
  handle.bar.lineStyle(2, bossColor, 1).strokeRoundedRect(-w / 2, -h / 2, w, h, 9);

  handle.hpText.setPosition(w / 2 - 14, -8).setText(`${formatNetNumber(Math.ceil(hp))}/${formatNetNumber(maxHp)}${shieldRatio > 0 ? ' 🛡' : ''}`);
  handle.text.setPosition(-w / 2 + 14, -8);
  const maxNameW = Math.max(60, w - 28 - handle.hpText.width - 16);
  fitBossText(handle.text, `⚠ ${bossName}`, maxNameW, ['13px', '11px', '10px']);
  if (bossArchetype) { fitBossText(handle.archText, bossArchetype, w - 28, ['10px', '9px']); }
  else { handle.archText.setText(''); }
}

export function showBossAbilityAlert(scene: Phaser.Scene, handle: BossBarHandle, text: string, colorHex: string): void {
  scene.tweens.killTweensOf(handle.alertText);
  handle.alertTimer?.remove(false);
  handle.alertText.setText(`⚡ ${text}`).setColor(colorHex).setAlpha(1).setVisible(true);
  handle.alertTimer = scene.time.delayedCall(2400, () => {
    scene.tweens.add({
      targets: handle.alertText, alpha: 0, duration: 280,
      onComplete: () => {
        handle.alertText.setVisible(false);
        if (!handle.lastState) { handle.container.setVisible(false); }
      },
    });
  });
}

export function drawDamageVignette(gfx: Phaser.GameObjects.Graphics, width: number = GAME_DIMENSIONS.width, height: number = GAME_DIMENSIONS.height): void {
  gfx.clear().lineStyle(26, NEON_PALETTE.red, 0.32).strokeRect(13, 13, width - 26, height - 26).lineStyle(8, NEON_PALETTE.red, 0.85).strokeRect(4, 4, width - 8, height - 8);
}
