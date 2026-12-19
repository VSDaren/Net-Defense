import Phaser from 'phaser';
import { NEON_PALETTE } from '../config/gameConfig.ts';
import { markUiInputConsumed } from '../scenes/sceneEvents.ts';
import { musicEngine } from '../utils/MusicEngine.ts';
import {
  BOSS_CINEMATIC_H, BOSS_CINEMATIC_W, CINEMATIC_IMPACT_TIMES,
  renderBossPixelFrame, type BossCinematicInfo,
} from './BossPixelFrames.ts';
import { getUiMetrics } from './HudWidgets.ts';

export type { BossCinematicInfo };

const DURATION_MS = 3200;
const STEP_MS = Math.round(1000 / 14);

export class BossCinematic {
  private readonly scene: Phaser.Scene;
  private readonly info: BossCinematicInfo;
  private readonly onComplete: () => void;
  private readonly texKey: string;
  private readonly canvasTex: Phaser.Textures.CanvasTexture | null;
  private readonly container: Phaser.GameObjects.Container;
  private readonly dimBg: Phaser.GameObjects.Rectangle;
  private readonly topBar: Phaser.GameObjects.Rectangle;
  private readonly botBar: Phaser.GameObjects.Rectangle;
  private readonly frameBorder: Phaser.GameObjects.Graphics;
  private readonly pixelImg: Phaser.GameObjects.Image;
  private readonly bannerText: Phaser.GameObjects.Text;
  private readonly skipText: Phaser.GameObjects.Text;
  private readonly flashOverlay: Phaser.GameObjects.Rectangle;
  private readonly timer: Phaser.Time.TimerEvent;
  private elapsedMs = 0;
  private frameIdx = 0;
  private nextImpactIdx = 0;
  private shakeMs = 0;
  private baseImgX = 0;
  private baseImgY = 0;
  private finished = false;

  constructor(scene: Phaser.Scene, info: BossCinematicInfo, onComplete: () => void) {
    this.scene = scene; this.info = info; this.onComplete = onComplete;
    this.texKey = `boss_cine_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    this.canvasTex = scene.textures.createCanvas(this.texKey, BOSS_CINEMATIC_W, BOSS_CINEMATIC_H);
    this.canvasTex?.setFilter(Phaser.Textures.FilterMode.NEAREST);
    const ctx = this.canvasTex?.getContext();
    if (ctx) { ctx.imageSmoothingEnabled = false; renderBossPixelFrame(ctx, info.bossType, 0, 0); this.canvasTex?.refresh(); }

    this.container = scene.add.container(0, 0).setDepth(45);
    this.dimBg = scene.add.rectangle(0, 0, 100, 100, 0x02040a, 0.88).setOrigin(0.5).setInteractive();
    this.dimBg.on('pointerdown', (p: Phaser.Input.Pointer, _lx: number, _ly: number, ev: Phaser.Types.Input.EventData) => {
      markUiInputConsumed(p); ev.stopPropagation();
    });

    this.pixelImg = scene.add.image(0, 0, this.texKey);
    this.frameBorder = scene.add.graphics();
    this.topBar = scene.add.rectangle(0, 0, 100, 50, 0x000000, 1).setOrigin(0.5, 0);
    this.botBar = scene.add.rectangle(0, 0, 100, 50, 0x000000, 1).setOrigin(0.5, 1);

    const colorHex = `#${info.color.toString(16).padStart(6, '0')}`;
    this.bannerText = scene.add.text(0, 0, `// SYSTEM PURGED: ${info.displayName} //`, {
      fontFamily: 'monospace', fontSize: '20px', fontStyle: 'bold', color: colorHex, stroke: '#040914', strokeThickness: 4,
    }).setOrigin(0.5);

    this.skipText = scene.add.text(0, 0, '[ TOCAR PARA OMITIR >> ]', {
      fontFamily: 'monospace', fontSize: '14px', fontStyle: 'bold', color: '#9ab4d4',
    }).setOrigin(1, 0.5).setInteractive({ useHandCursor: true });
    this.skipText.on('pointerdown', (p: Phaser.Input.Pointer, _lx: number, _ly: number, ev: Phaser.Types.Input.EventData) => {
      markUiInputConsumed(p); ev.stopPropagation(); this.finish();
    });

    this.flashOverlay = scene.add.rectangle(0, 0, 100, 100, NEON_PALETTE.white, 1).setOrigin(0.5);
    this.container.add([this.dimBg, this.pixelImg, this.frameBorder, this.topBar, this.botBar, this.bannerText, this.skipText, this.flashOverlay]);
    this.relayout();

    scene.tweens.add({ targets: this.flashOverlay, alpha: 0, duration: 150, ease: 'Quad.easeOut' });
    musicEngine.playBossDefeatJingle();
    this.timer = scene.time.addEvent({ delay: STEP_MS, loop: true, callback: () => this.step() });
  }

  public relayout(): void {
    if (this.finished) { return; }
    const { width, height, safeX, uiScale } = getUiMetrics(this.scene);
    const barH = Math.max(54, Math.round(height * 0.13));
    const availW = Math.max(160, width - safeX * 2);
    const availH = Math.max(90, height - barH * 2 - 28 * uiScale);
    const scale = Math.max(0.5, Math.min(availW / BOSS_CINEMATIC_W, availH / BOSS_CINEMATIC_H));
    const viewW = BOSS_CINEMATIC_W * scale;
    const viewH = BOSS_CINEMATIC_H * scale;
    this.baseImgX = width / 2;
    this.baseImgY = height / 2;

    this.dimBg.setPosition(width / 2, height / 2).setSize(width, height);
    this.flashOverlay.setPosition(width / 2, height / 2).setSize(width, height);
    this.topBar.setPosition(width / 2, 0).setSize(width, barH).setStrokeStyle(2, this.info.color, 0.85);
    this.botBar.setPosition(width / 2, height).setSize(width, barH).setStrokeStyle(2, this.info.color, 0.85);
    this.pixelImg.setPosition(this.baseImgX, this.baseImgY).setDisplaySize(viewW, viewH);

    this.frameBorder.clear().setPosition(this.baseImgX, this.baseImgY);
    this.frameBorder.lineStyle(5, this.info.color, 0.3).strokeRect(-viewW / 2 - 3, -viewH / 2 - 3, viewW + 6, viewH + 6);
    this.frameBorder.lineStyle(2, NEON_PALETTE.white, 0.9).strokeRect(-viewW / 2, -viewH / 2, viewW, viewH);

    this.bannerText.setPosition(width / 2, barH / 2).setScale(Math.min(uiScale, (width - safeX * 2) / 760));
    this.skipText.setPosition(width - safeX, height - barH / 2).setScale(uiScale);
  }

  public destroy(): void {
    if (this.finished) { return; }
    this.finished = true;
    this.cleanup();
  }

  private step(): void {
    if (this.finished) { return; }
    this.elapsedMs += STEP_MS;
    this.frameIdx += 1;
    const progress = Phaser.Math.Clamp(this.elapsedMs / DURATION_MS, 0, 1);
    const elapsedSec = this.elapsedMs / 1000;
    while (this.nextImpactIdx < CINEMATIC_IMPACT_TIMES.length && elapsedSec >= CINEMATIC_IMPACT_TIMES[this.nextImpactIdx]) {
      this.nextImpactIdx += 1;
      this.shakeMs = 180;
    }

    const ctx = this.canvasTex?.getContext();
    if (ctx) {
      renderBossPixelFrame(ctx, this.info.bossType, progress, this.frameIdx);
      this.canvasTex?.refresh();
    }
    if (this.shakeMs > 0) {
      this.shakeMs = Math.max(0, this.shakeMs - STEP_MS);
      const ox = (Math.random() - 0.5) * 14;
      const oy = (Math.random() - 0.5) * 14;
      this.pixelImg.setPosition(this.baseImgX + ox, this.baseImgY + oy);
      this.frameBorder.setPosition(this.baseImgX + ox, this.baseImgY + oy);
    } else {
      this.pixelImg.setPosition(this.baseImgX, this.baseImgY);
      this.frameBorder.setPosition(this.baseImgX, this.baseImgY);
    }

    if (this.elapsedMs >= DURATION_MS) { this.finish(); }
  }

  private finish(): void {
    if (this.finished) { return; }
    this.finished = true;
    this.cleanup();
    this.onComplete();
  }

  private cleanup(): void {
    this.timer.remove(false);
    this.scene.tweens.killTweensOf(this.flashOverlay);
    this.container.destroy();
    if (this.scene.textures.exists(this.texKey)) { this.scene.textures.remove(this.texKey); }
  }
}
