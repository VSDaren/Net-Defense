import Phaser from 'phaser';
import { NEON_PALETTE, TOWER_CONFIGS, type TowerType } from '../config/gameConfig.ts';
import type { SocketCoord } from '../config/mapPhases.ts';
import { consumeUiPanelTransition, markUiInputConsumed, type TowerMenuSelection } from '../scenes/sceneEvents.ts';
import { formatNetNumber } from '../utils/FormatNumber.ts';
import { SpriteFactory, type TowerSpriteKey } from '../utils/SpriteFactory.ts';
import { getUiMetrics } from './HudWidgets.ts';
import { ViewportClip } from './ViewportClip.ts';

export interface TowerMenuCallbacks {
  readonly onBuild: (socket: SocketCoord, type: TowerType) => void;
  readonly onClose: () => void;
}

const BUILD_OPTIONS: readonly { readonly type: TowerType; readonly title: string; readonly sprite: TowerSpriteKey; readonly keyNum: number }[] = [
  { type: 'firewall', title: 'FIREWALL', sprite: 'FIREWALL', keyNum: 1 },
  { type: 'sandbox', title: 'SANDBOX', sprite: 'SANDBOX', keyNum: 2 },
  { type: 'antivirus', title: 'ANTIVIRUS', sprite: 'ANTIVIRUS', keyNum: 3 },
  { type: 'emp', title: 'EMP', sprite: 'EMP', keyNum: 4 },
  { type: 'tesla', title: 'TESLA COIL', sprite: 'TESLA', keyNum: 5 },
  { type: 'honeypot', title: 'HONEYPOT', sprite: 'HONEYPOT', keyNum: 6 },
  { type: 'railgun', title: 'RAILGUN', sprite: 'RAILGUN', keyNum: 7 },
  { type: 'nanite', title: 'NANITE', sprite: 'NANITE', keyNum: 8 },
  { type: 'scanner', title: 'SCANNER', sprite: 'SCANNER', keyNum: 9 },
];

export class TowerMenu {
  private readonly scene: Phaser.Scene;
  private readonly callbacks: TowerMenuCallbacks;
  private objects: Phaser.GameObjects.GameObject[] = [];
  private state: TowerMenuSelection | null = null;
  private executingAction = false;
  private scrollX = 0;
  private maxScroll = 0;
  private strip: Phaser.GameObjects.Container | null = null;
  private clip: ViewportClip | null = null;
  private trackGfx: Phaser.GameObjects.Graphics | null = null;
  private stripBaseX = 0;
  private trackMeta: { x: number; y: number; w: number; contentW: number } | null = null;
  private boundsRect: { left: number; right: number; top: number; bottom: number } | null = null;
  private dragStartX: number | null = null;
  private dragStartScroll = 0;
  private dragged = false;
  private rightReservedPx = 122;
  private onMove?: (p: Phaser.Input.Pointer) => void;
  private onUp?: () => void;
  private onWheel?: (p: Phaser.Input.Pointer, _gos: unknown[], dx: number, dy: number) => void;

  constructor(scene: Phaser.Scene, callbacks: TowerMenuCallbacks) { this.scene = scene; this.callbacks = callbacks; }
  public get isOpen(): boolean { return this.state !== null; }

  public setRightReservedWidth(px: number): void {
    this.rightReservedPx = Math.max(96, Math.round(px));
  }

  public hitsScreenPoint(x: number, y: number): boolean {
    const b = this.boundsRect;
    return b !== null && x >= b.left - 6 && x <= b.right + 6 && y >= b.top - 6 && y <= b.bottom + 6;
  }

  public open(selection: TowerMenuSelection): void {
    if (selection.tower) { this.close(false); return; }
    consumeUiPanelTransition(150);
    this.state = { ...selection };
    this.render();
  }

  public updateState(cpu: number, costMult: number): void {
    if (!this.state || this.executingAction) { return; }
    if (this.state.cpu === cpu && this.state.costMult === costMult) { return; }
    this.state = { ...this.state, cpu, costMult };
    this.render();
  }

  public handleHotkey(num: number): boolean {
    if (!this.state || this.state.tower || num < 1 || num > BUILD_OPTIONS.length) { return false; }
    const opt = BUILD_OPTIONS[num - 1];
    const safeMult = Number.isFinite(this.state.costMult) ? this.state.costMult : 1;
    const cost = Math.max(10, Math.round(TOWER_CONFIGS[opt.type].costCpu * safeMult));
    if (this.state.cpu < cost) { return true; }
    this.callbacks.onBuild(this.state.socket, opt.type);
    this.close(false);
    return true;
  }

  public relayout(): void { if (this.state) { this.render(); } }

  public close(notify = true): void {
    const hadState = this.state !== null;
    if (hadState) { consumeUiPanelTransition(150); }
    this.clearObjects();
    this.state = null;
    if (notify && hadState) { this.callbacks.onClose(); }
  }

  private unbindScrollListeners(): void {
    if (this.onMove) { this.scene.input.off('pointermove', this.onMove); }
    if (this.onUp) { this.scene.input.off('pointerup', this.onUp); this.scene.input.off('pointerupoutside', this.onUp); }
    if (this.onWheel) { this.scene.input.off('wheel', this.onWheel); }
    this.onMove = undefined; this.onUp = undefined; this.onWheel = undefined; this.dragStartX = null; this.dragged = false;
  }

  private clearObjects(): void {
    this.unbindScrollListeners();
    this.clip?.destroy(); this.clip = null;
    this.strip = null; this.trackGfx = null; this.trackMeta = null; this.boundsRect = null;
    this.objects.forEach((o) => o.destroy());
    this.objects = [];
  }

  private render(): void {
    this.clearObjects();
    if (!this.state) { return; }
    const state = this.state;
    const m = getUiMetrics(this.scene);
    const totalBaseW = 730;
    const availLeft = m.safeX + 8;
    const availRight = m.width - m.safeX - this.rightReservedPx;
    const availW = Math.max(300, availRight - availLeft);
    const s = Math.min(m.uiScale, availW / totalBaseW);
    const barW = Math.round(totalBaseW * s);
    const barH = Math.round(110 * s);
    const centerX = Math.max(availLeft + barW / 2, Math.min(m.width / 2, availRight - barW / 2));
    const centerY = Math.round(m.height - 68 * m.uiScale);
    const leftX = centerX - barW / 2;
    this.boundsRect = { left: leftX, right: leftX + barW, top: centerY - barH / 2, bottom: centerY + barH / 2 };

    const barBg = this.scene.add.rectangle(centerX, centerY, barW, barH, NEON_PALETTE.background, 0.96)
      .setStrokeStyle(2, NEON_PALETTE.cyan, 0.9).setDepth(22).setInteractive();
    barBg.on('pointerdown', (p: Phaser.Input.Pointer, _lx: number, _ly: number, ev: Phaser.Types.Input.EventData) => {
      markUiInputConsumed(p); ev.stopPropagation();
      this.dragStartX = p.x; this.dragStartScroll = this.scrollX; this.dragged = false;
    });
    barBg.on('pointerup', (p: Phaser.Input.Pointer, _lx: number, _ly: number, ev: Phaser.Types.Input.EventData) => {
      markUiInputConsumed(p); ev.stopPropagation();
    });
    this.objects.push(barBg);

    const pad = 12 * s;
    const closeW = 48 * s;
    const closeH = 82 * s;
    const closeX = leftX + barW - pad - closeW / 2;
    this.renderBuildDock(state, leftX, centerY, barW, barH, s, pad, closeW, closeX, closeH);
  }

  private renderBuildDock(
    state: TowerMenuSelection, leftX: number, centerY: number, barW: number, barH: number,
    s: number, pad: number, closeW: number, closeX: number, closeH: number,
  ): void {
    const gap = 8 * s; const dividerGap = 14 * s; const cardW = 122 * s; const cardH = 78 * s;
    const viewLeft = leftX + pad; const viewW = Math.max(cardW, barW - pad * 2 - closeW - dividerGap);
    const contentW = BUILD_OPTIONS.length * cardW + (BUILD_OPTIONS.length - 1) * gap; const stripY = centerY - 6 * s;
    const divX = viewLeft + viewW + dividerGap * 0.5;
    const divGfx = this.scene.add.graphics().setDepth(24);
    divGfx.lineStyle(1.5, NEON_PALETTE.cyan, 0.4).lineBetween(divX, centerY - barH / 2 + 8 * s, divX, centerY + barH / 2 - 8 * s);
    this.objects.push(divGfx);
    this.stripBaseX = viewLeft; this.maxScroll = Math.max(0, contentW - viewW); this.scrollX = Phaser.Math.Clamp(this.scrollX, 0, this.maxScroll);
    const strip = this.scene.add.container(viewLeft - this.scrollX, stripY).setDepth(23);
    const clip = new ViewportClip(this.scene, strip); clip.setRect(viewLeft, stripY - cardH / 2 - 4, viewW, cardH + 8);
    this.strip = strip; this.clip = clip; this.objects.push(strip);

    const safeMult = Number.isFinite(state.costMult) ? state.costMult : 1;
    BUILD_OPTIONS.forEach((opt, idx) => {
      const def = TOWER_CONFIGS[opt.type];
      const cost = Math.max(10, Math.round(def.costCpu * safeMult));
      const affordable = state.cpu >= cost;
      const copies = state.towerCounts?.[opt.type] ?? 0;
      const cx = cardW / 2 + idx * (cardW + gap);

      const rect = this.scene.add.rectangle(cx, 0, Math.round(cardW), Math.round(cardH), NEON_PALETTE.surface, affordable ? 0.96 : 0.65)
        .setStrokeStyle(Math.max(1.5, 2 * s), affordable ? def.color : 0x455269, affordable ? 0.95 : 0.45)
        .setInteractive({ useHandCursor: affordable });
      rect.on('pointerdown', (p: Phaser.Input.Pointer, _lx: number, _ly: number, ev: Phaser.Types.Input.EventData) => {
        markUiInputConsumed(p); ev.stopPropagation();
        this.dragStartX = p.x; this.dragStartScroll = this.scrollX; this.dragged = false;
      });
      rect.on('pointerup', (p: Phaser.Input.Pointer, _lx: number, _ly: number, ev: Phaser.Types.Input.EventData) => {
        markUiInputConsumed(p); ev.stopPropagation();
        if (this.dragged || !affordable || p.x < viewLeft || p.x > viewLeft + viewW) { return; }
        this.executingAction = true;
        try { this.callbacks.onBuild(state.socket, opt.type); this.close(false); }
        finally { this.executingAction = false; }
      });

      const title = this.makeText(cx, -24 * s, opt.title, 10.5 * s, affordable ? `#${def.color.toString(16).padStart(6, '0')}` : '#7a869a');
      const price = this.makeText(cx, 25 * s, `${formatNetNumber(cost)} CPU`, 11.5 * s, affordable ? '#00ff88' : '#ff2a4b');
      const keyLbl = this.makeText(cx - cardW / 2 + 12 * s, -cardH / 2 + 11 * s, `[${opt.keyNum}]`, 8.5 * s, '#9ab4d4');
      const { baseKey, turretKey } = SpriteFactory.resolveTowerTextures(this.scene, opt.sprite, def.color);
      const base = SpriteFactory.applyHiResSize(this.scene.add.image(cx, 0, baseKey), baseKey, 0.52 * s).setAlpha(affordable ? 1 : 0.45);
      const turret = SpriteFactory.applyHiResSize(this.scene.add.image(cx, 0, turretKey), turretKey, 0.52 * s).setAlpha(affordable ? 1 : 0.45);

      strip.add([rect, base, turret, title, price, keyLbl]);
      if (copies >= 3) {
        strip.add(this.makeText(cx + cardW / 2 - 19 * s, -cardH / 2 + 11 * s, copies >= 4 ? 'SAT!' : '3/3', 8.5 * s, copies >= 4 ? '#ff2a4b' : '#ffe600'));
      }
    });

    this.trackGfx = this.scene.add.graphics().setDepth(24);
    this.objects.push(this.trackGfx);
    this.trackMeta = { x: viewLeft, y: centerY + barH / 2 - 11 * s, w: viewW, contentW };
    this.redrawTrack();

    this.onMove = (p: Phaser.Input.Pointer): void => {
      if (this.dragStartX === null || !p.isDown) { return; }
      const dx = p.x - this.dragStartX;
      if (Math.abs(dx) > 8) { this.dragged = true; }
      if (this.maxScroll > 0) { this.setScroll(this.dragStartScroll - dx); }
    };
    this.onUp = (): void => { this.dragStartX = null; };
    this.onWheel = (p, _gos, dx, dy): void => {
      if (this.maxScroll <= 0 || !this.hitsScreenPoint(p.x, p.y)) { return; }
      const delta = Math.abs(dx) > Math.abs(dy) ? dx : dy;
      this.setScroll(this.scrollX + delta * 0.7);
    };
    this.scene.input.on('pointermove', this.onMove); this.scene.input.on('pointerup', this.onUp);
    this.scene.input.on('pointerupoutside', this.onUp); this.scene.input.on('wheel', this.onWheel);
    this.addCloseButton(closeX, centerY, closeW, closeH, s);
  }

  private setScroll(next: number): void {
    this.scrollX = Phaser.Math.Clamp(next, 0, this.maxScroll);
    this.strip?.setX(this.stripBaseX - this.scrollX);
    this.redrawTrack();
  }

  private redrawTrack(): void {
    const g = this.trackGfx; const m = this.trackMeta;
    if (!g || !m) { return; }
    g.clear(); if (this.maxScroll <= 0) { return; }
    const thumbW = Math.max(44, (m.w * m.w) / m.contentW);
    g.fillStyle(0x162238, 0.92).fillRoundedRect(m.x, m.y, m.w, 5, 2.5);
    g.fillStyle(NEON_PALETTE.cyan, 0.9).fillRoundedRect(m.x + (this.scrollX / this.maxScroll) * (m.w - thumbW), m.y, thumbW, 5, 2.5);
  }

  private addCloseButton(x: number, y: number, w: number, h: number, s: number): void {
    const rect = this.scene.add.rectangle(x, y, Math.round(w), Math.round(h), NEON_PALETTE.surface, 0.96)
      .setStrokeStyle(Math.max(1.5, 2 * s), NEON_PALETTE.cyan, 0.95).setDepth(23).setInteractive({ useHandCursor: true });
    rect.on('pointerdown', (p: Phaser.Input.Pointer, _lx: number, _ly: number, ev: Phaser.Types.Input.EventData) => {
      markUiInputConsumed(p); ev.stopPropagation(); this.close(true);
    });
    rect.on('pointerup', (p: Phaser.Input.Pointer, _lx: number, _ly: number, ev: Phaser.Types.Input.EventData) => {
      markUiInputConsumed(p); ev.stopPropagation();
    });
    this.objects.push(rect, this.makeText(x, y, '✕', 20 * s, '#00f0ff').setDepth(24));
  }

  private makeText(x: number, y: number, content: string, fontSizePx: number, color: string): Phaser.GameObjects.Text {
    return this.scene.add.text(x, y, content, { fontFamily: 'monospace', fontSize: `${Math.max(8, Math.round(fontSizePx))}px`, fontStyle: 'bold', color }).setOrigin(0.5);
  }
}
