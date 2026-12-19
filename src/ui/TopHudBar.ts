import Phaser from 'phaser';
import { ECONOMY_CONFIG, NEON_PALETTE } from '../config/gameConfig.ts';
import type { HudState } from '../scenes/sceneEvents.ts';
import { formatNetNumber } from '../utils/FormatNumber.ts';
import {
  createMediaHudWidget, createTopHudButton, styleTopHudButton,
  type MediaWidgetHandle, type TopButtonHandle, type UiMetrics,
} from './HudWidgets.ts';

export interface TopHudCallbacks {
  readonly onRepair: () => void;
  readonly onMods: () => void;
  readonly onAudio: () => void;
  readonly onBgm: () => void;
  readonly onSpeed: () => void;
  readonly onCodex: () => void;
  readonly onPause: () => void;
}

export class TopHudBar {
  private readonly barGfx: Phaser.GameObjects.Graphics;
  private readonly leftGfx: Phaser.GameObjects.Graphics;
  private readonly leftIconsGfx: Phaser.GameObjects.Graphics;
  private readonly rightGfx: Phaser.GameObjects.Graphics;
  private readonly cpuText: Phaser.GameObjects.Text;
  private readonly intText: Phaser.GameObjects.Text;
  private readonly waveText: Phaser.GameObjects.Text;
  private readonly divText: Phaser.GameObjects.Text;
  private readonly repairBtn: TopButtonHandle;
  private readonly modsBtn: TopButtonHandle;
  private readonly audioBtn: TopButtonHandle;
  private readonly bgmBtn: TopButtonHandle;
  private readonly speedBtn: TopButtonHandle;
  private readonly codexBtn: TopButtonHandle;
  private readonly pauseBtn: TopButtonHandle;
  private readonly media: MediaWidgetHandle;
  private lastIntegrity = 100;

  constructor(scene: Phaser.Scene, cb: TopHudCallbacks) {
    this.barGfx = scene.add.graphics().setDepth(10);
    this.leftGfx = scene.add.graphics().setDepth(11);
    this.leftIconsGfx = scene.add.graphics().setDepth(12);
    this.rightGfx = scene.add.graphics().setDepth(10);

    const font = { fontFamily: 'monospace', fontSize: '15px', fontStyle: 'bold' };
    this.cpuText = scene.add.text(0, 0, '', { ...font, color: '#00ff88' }).setOrigin(0, 0.5).setDepth(12);
    this.intText = scene.add.text(0, 0, '', { ...font, color: '#00f0ff' }).setOrigin(0, 0.5).setDepth(12);
    this.waveText = scene.add.text(0, 0, '', { ...font, color: '#ffe600' }).setOrigin(0, 0.5).setDepth(12);
    this.divText = scene.add.text(0, 0, '', { ...font, fontSize: '13px', color: '#00ff88' }).setOrigin(0, 0.5).setDepth(12);

    this.repairBtn = createTopHudButton(scene, 0, 0, 148, 38, '', NEON_PALETTE.green, cb.onRepair);
    this.modsBtn = createTopHudButton(scene, 0, 0, 56, 38, 'MODS', NEON_PALETTE.magenta, cb.onMods);
    this.audioBtn = createTopHudButton(scene, 0, 0, 60, 38, '', NEON_PALETTE.cyan, cb.onAudio);
    this.bgmBtn = createTopHudButton(scene, 0, 0, 60, 38, '', NEON_PALETTE.cyan, cb.onBgm);
    this.speedBtn = createTopHudButton(scene, 0, 0, 48, 38, '', NEON_PALETTE.cyan, cb.onSpeed);
    this.codexBtn = createTopHudButton(scene, 0, 0, 64, 38, 'CODEX', NEON_PALETTE.yellow, cb.onCodex);
    this.pauseBtn = createTopHudButton(scene, 0, 0, 44, 38, '||', NEON_PALETTE.yellow, cb.onPause);
    this.media = createMediaHudWidget(scene);
  }

  public update(deltaMs: number): void { this.media.update(deltaMs); }

  public refreshAudio(sfxOn: boolean, bgmOn: boolean): void {
    this.audioBtn.text.setText(sfxOn ? 'SFX' : 'SFX✕');
    styleTopHudButton(this.audioBtn, sfxOn ? NEON_PALETTE.cyan : NEON_PALETTE.red, true);
    this.bgmBtn.text.setText(bgmOn ? 'BGM' : 'BGM✕');
    styleTopHudButton(this.bgmBtn, bgmOn ? NEON_PALETTE.cyan : NEON_PALETTE.red, true);
  }

  public applyState(state: HudState, m: UiMetrics): void {
    this.lastIntegrity = state.integrity;
    const intColor = state.integrity > 60 ? '#00ff88' : state.integrity > 30 ? '#ffae00' : '#ff2a4b';
    this.cpuText.setText(formatNetNumber(state.cpu));
    this.intText.setText(`${state.integrity}%`).setColor(intColor);
    this.waveText.setText(`O.${state.wave}/${state.totalWaves}`);
    const div = state.diversityCount ?? 0;
    this.divText.setText(`DIV ${div}/9 (+${div * 3}%)`).setColor(div >= 5 ? '#00ff88' : div >= 3 ? '#00f0ff' : '#9ab4d4');

    this.speedBtn.text.setText(`${state.speed}x`);
    const rCost = state.repairCost ?? 250;
    const rPct = state.repairPct ?? 15;
    this.repairBtn.text.setText(`+${rPct}% · ${formatNetNumber(rCost)}`);
    styleTopHudButton(this.repairBtn, NEON_PALETTE.green, state.integrity < ECONOMY_CONFIG.maxIntegrity && state.cpu >= rCost);
    this.layout(m);
  }

  public layout(m: UiMetrics): number {
    const { width, safeX, uiScale } = m;
    const s = Math.min(uiScale, (width - safeX * 2) / 1460);
    const barH = Math.round(62 * uiScale);
    const midY = barH / 2;

    this.barGfx.clear().fillStyle(NEON_PALETTE.background, 0.92).fillRect(0, 0, width, barH);
    this.barGfx.lineStyle(1.8, NEON_PALETTE.cyan, 0.55).lineBetween(0, barH, width, barH);

    // Left Zone: Telemetry Pill
    const padX = Math.max(20 * uiScale, 24);
    const gap = 14 * s;
    const iconW = 14 * s;
    const intBarW = 38 * s;

    let cx = padX + 12 * s;
    this.leftGfx.clear();
    this.leftIconsGfx.clear();
    // CPU icon (chip square)
    this.leftIconsGfx.fillStyle(NEON_PALETTE.green, 0.9).fillRect(cx, midY - 5 * s, 10 * s, 10 * s);
    this.leftIconsGfx.lineStyle(1.5, NEON_PALETTE.white, 0.85).strokeRect(cx + 2 * s, midY - 3 * s, 6 * s, 6 * s);
    cx += iconW;
    this.cpuText.setPosition(cx, midY).setScale(s);
    cx = this.cpuText.getBounds().right + gap;

    // Integrity icon (shield diamond) + mini progress bar
    const intHex = this.lastIntegrity > 60 ? NEON_PALETTE.green : this.lastIntegrity > 30 ? 0xffae00 : NEON_PALETTE.red;
    this.leftIconsGfx.fillStyle(intHex, 0.9).fillTriangle(cx + 5 * s, midY - 6 * s, cx, midY + 4 * s, cx + 10 * s, midY + 4 * s);
    cx += iconW;
    this.intText.setPosition(cx, midY).setScale(s);
    cx = this.intText.getBounds().right + 7 * s;
    this.leftIconsGfx.fillStyle(0x060b16, 0.95).fillRoundedRect(cx, midY - 4 * s, intBarW, 8 * s, 3 * s);
    this.leftIconsGfx.fillStyle(intHex, 0.95).fillRoundedRect(cx + 1, midY - 3 * s, Math.max(3, (intBarW - 2) * Phaser.Math.Clamp(this.lastIntegrity / 100, 0, 1)), 6 * s, 2 * s);
    cx += intBarW + gap;

    // Wave icon (triangle pulse)
    this.leftIconsGfx.fillStyle(NEON_PALETTE.yellow, 0.95).fillTriangle(cx, midY - 5 * s, cx, midY + 5 * s, cx + 9 * s, midY);
    cx += iconW;
    this.waveText.setPosition(cx, midY).setScale(s);
    cx = this.waveText.getBounds().right + gap;

    // Diversity icon (2x2 mini grid)
    this.leftIconsGfx.fillStyle(NEON_PALETTE.cyan, 0.9)
      .fillRect(cx, midY - 5 * s, 4 * s, 4 * s).fillRect(cx + 5 * s, midY - 5 * s, 4 * s, 4 * s)
      .fillRect(cx, midY + 1 * s, 4 * s, 4 * s).fillRect(cx + 5 * s, midY + 1 * s, 4 * s, 4 * s);
    cx += iconW;
    this.divText.setPosition(cx, midY).setScale(s);

    const leftEnd = this.divText.getBounds().right + 12 * s;
    const pillH = 42 * s;
    this.leftGfx.fillStyle(0x0d1629, 0.84).fillRoundedRect(padX, midY - pillH / 2, leftEnd - padX, pillH, 12 * s);
    this.leftGfx.lineStyle(1.5, NEON_PALETTE.cyan, 0.45).strokeRoundedRect(padX, midY - pillH / 2, leftEnd - padX, pillH, 12 * s);

    // Right Zone: Tactical Controls chained strictly right-to-left from width - 20
    const rightEdge = width - 20;
    const btns: readonly TopButtonHandle[] = [
      this.pauseBtn, this.codexBtn, this.speedBtn, this.bgmBtn, this.audioBtn, this.modsBtn, this.repairBtn,
    ];
    const btnGap = 7 * s;
    let rx = rightEdge - 8 * s;
    for (let i = 0; i < btns.length; i += 1) {
      const b = btns[i];
      const halfW = (b.width * s) / 2;
      b.container.setPosition(rx - halfW, midY).setScale(s);
      rx -= b.width * s + (i < btns.length - 1 ? btnGap : 0);
    }
    const rightStart = rx - 8 * s;
    this.rightGfx.clear().fillStyle(0x0d1629, 0.84).fillRoundedRect(rightStart, midY - pillH / 2, rightEdge - rightStart, pillH, 12 * s);
    this.rightGfx.lineStyle(1.5, NEON_PALETTE.cyan, 0.45).strokeRoundedRect(rightStart, midY - pillH / 2, rightEdge - rightStart, pillH, 12 * s);

    // Center Zone: Media Pill dynamically sized within exact available center gap
    const availCenter = Math.max(120, rightStart - leftEnd - 20 * s);
    const mediaScale = Math.min(uiScale, s * 1.02);
    const mediaX = (leftEnd + rightStart) / 2;
    this.media.layout(mediaX, midY, mediaScale, barH, availCenter / mediaScale);
    return barH;
  }

  public destroy(): void { this.media.destroy(); }
}
