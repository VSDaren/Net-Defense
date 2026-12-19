import Phaser from 'phaser';
import { NEON_PALETTE, OVERCLOCK_CONFIG, TOWER_CONFIGS, type TowerType } from '../config/gameConfig.ts';
import type { SocketCoord } from '../config/mapPhases.ts';
import type { Tower } from '../entities/Tower.ts';
import { markUiInputConsumed, type TowerMenuSelection } from '../scenes/sceneEvents.ts';
import { formatNetNumber } from '../utils/FormatNumber.ts';
import { SaveManager } from '../utils/SaveManager.ts';
import { SpriteFactory, type TowerSpriteKey } from '../utils/SpriteFactory.ts';
import { getUiMetrics } from './HudWidgets.ts';
import { ViewportClip } from './ViewportClip.ts';

export interface TowerMenuCallbacks {
  readonly onBuild: (socket: SocketCoord, type: TowerType) => void;
  readonly onUpgrade: (tower: Tower) => void;
  readonly onSell: (tower: Tower) => void;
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
  private dragStartX: number | null = null;
  private dragStartScroll = 0;
  private dragged = false;
  private onMove?: (p: Phaser.Input.Pointer) => void;
  private onUp?: () => void;
  private onWheel?: (_p: Phaser.Input.Pointer, _gos: unknown[], dx: number, dy: number) => void;

  constructor(scene: Phaser.Scene, callbacks: TowerMenuCallbacks) { this.scene = scene; this.callbacks = callbacks; }
  public get isOpen(): boolean { return this.state !== null; }
  public open(selection: TowerMenuSelection): void { this.state = { ...selection }; this.render(); }

  public updateState(cpu: number, costMult: number): void {
    if (!this.state || this.executingAction) { return; }
    if (this.state.tower && !this.state.tower.active) { this.close(false); return; }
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
    this.clearObjects();
    const hadState = this.state !== null;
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
    this.strip = null; this.trackGfx = null; this.trackMeta = null;
    this.objects.forEach((o) => o.destroy());
    this.objects = [];
  }

  private render(): void {
    this.clearObjects();
    if (!this.state) { return; }
    const state = this.state;
    const m = getUiMetrics(this.scene);
    const centerY = Math.round(m.height - 74 * m.uiScale);
    const totalBaseW = state.tower ? 660 : 730;
    const s = Math.min(m.uiScale, (m.width - m.safeX * 2) / totalBaseW);
    const barW = Math.round(totalBaseW * s);
    const barH = Math.round((state.tower ? 112 : 110) * s);

    const barBg = this.scene.add.rectangle(m.width / 2, centerY, barW, barH, NEON_PALETTE.background, 0.96)
      .setStrokeStyle(2, NEON_PALETTE.cyan, 0.9).setDepth(22).setInteractive();
    barBg.on('pointerdown', (p: Phaser.Input.Pointer, _lx: number, _ly: number, ev: Phaser.Types.Input.EventData) => {
      markUiInputConsumed(p); ev.stopPropagation();
      this.dragStartX = p.x; this.dragStartScroll = this.scrollX; this.dragged = false;
    });
    this.objects.push(barBg);

    const leftX = m.width / 2 - barW / 2;
    const pad = 12 * s;
    const closeW = 48 * s;
    const closeH = (state.tower ? 86 : 82) * s;
    const closeX = leftX + barW - pad - closeW / 2;

    if (!state.tower) { this.renderBuildDock(state, leftX, centerY, barW, barH, s, pad, closeW, closeX, closeH); }
    else { this.renderTowerCard(state, state.tower, leftX, centerY, barW, s, pad, closeW, closeX, closeH); }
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
      rect.on('pointerup', (p: Phaser.Input.Pointer) => {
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
    this.onWheel = (_p, _gos, dx, dy): void => {
      if (this.maxScroll <= 0) { return; }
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

  private renderTowerCard(
    state: TowerMenuSelection, tower: Tower, leftX: number, centerY: number, barW: number,
    s: number, pad: number, closeW: number, closeX: number, closeH: number,
  ): void {
    const gap = 10 * s; const infoW = Math.round(230 * s); const infoX = leftX + pad + infoW / 2;
    const towerHex = `#${tower.definition.color.toString(16).padStart(6, '0')}`;
    const rate = (1000 / tower.effectiveCooldownMs).toFixed(1);
    const titleLabel = tower.isScannerTower ? `${tower.definition.label.toUpperCase()} · NIVEL ÚNICO` : `${tower.definition.label.toUpperCase()} · Lv.${tower.level}/${OVERCLOCK_CONFIG.maxLevel}`;
    const statLabel = tower.isScannerTower ? `AUTO-ESCANEO 4s · RADIO ${tower.effectiveRange}px` : `DMG ${formatNetNumber(tower.effectiveDamage)} · CAD ${rate}/s · ALC ${tower.effectiveRange}`;
    this.addText(infoX, centerY - 32 * s, titleLabel, 13 * s, towerHex, 24);
    this.addText(infoX, centerY - 12 * s, statLabel, 10.5 * s, '#d9ebff', 24);
    this.addText(infoX, centerY + 10 * s, tower.synergySummary ? `SINERGIA: ${tower.synergySummary}` : 'SINERGIA: NINGUNA ACTIVA', 10 * s, tower.synergySummary ? '#00ff88' : '#7a8ea8', 24);
    if (tower.copyCount >= 3) { this.addText(infoX, centerY + 30 * s, `FIRMA SATURADA: -${tower.signaturePenaltyPct}% DAÑO`, 10 * s, tower.signaturePenaltyPct > 0 ? '#ff2a4b' : '#ffe600', 24); }
    const btnW = (barW - pad * 2 - infoW - closeW - gap * 3) / 2; const btnH = 82 * s; const upgX = leftX + pad + infoW + gap + btnW / 2;
    if (tower.isScannerTower) {
      const scanCost = SaveManager.getCurrentScannerCost(); const totalScans = SaveManager.getScannerScans();
      this.addButton(upgX, centerY, btnW, btnH, 0x42ffd5, false, s, [
        { text: 'PULSO PASIVO 4s', dy: -20 * s, size: 12.5 * s, color: '#42ffd5' },
        { text: `USOS: ${totalScans}`, dy: 0, size: 11 * s, color: '#d9e7ff' },
        { text: `${formatNetNumber(scanCost)} CPU / USO`, dy: 21 * s, size: 12 * s, color: state.cpu >= scanCost ? '#00ff88' : '#ff2a4b' },
      ], () => undefined);
    } else {
      const upgCost = tower.getUpgradeCost(); const isMax = upgCost === null || tower.level >= OVERCLOCK_CONFIG.maxLevel; const canUpgrade = !isMax && state.cpu >= upgCost;
      this.addButton(upgX, centerY, btnW, btnH, NEON_PALETTE.yellow, canUpgrade, s, [
        { text: isMax ? 'OVERCLOCK MAX' : 'MEJORAR / OC', dy: -20 * s, size: 13 * s, color: canUpgrade ? '#ffe600' : '#7a869a' },
        { text: isMax ? `Lv.${tower.level}` : `Lv.${tower.level} → Lv.${tower.level + 1}`, dy: 0, size: 11 * s, color: canUpgrade ? '#d9e7ff' : '#647085' },
        { text: isMax ? 'MÁXIMO' : `${formatNetNumber(upgCost)} CPU`, dy: 21 * s, size: 13 * s, color: isMax ? '#00f0ff' : canUpgrade ? '#00ff88' : '#ff2a4b' },
      ], () => { if (canUpgrade) { this.callbacks.onUpgrade(tower); this.close(false); } });
    }
    this.addButton(upgX + btnW + gap, centerY, btnW, btnH, NEON_PALETTE.red, true, s, [
      { text: 'VENDER', dy: -14 * s, size: 14 * s, color: '#ff5c7a' }, { text: `+${formatNetNumber(tower.getSellValue())} CPU`, dy: 14 * s, size: 14 * s, color: '#00ff88' },
    ], () => { this.callbacks.onSell(tower); this.close(false); });
    this.addCloseButton(closeX, centerY, closeW, closeH, s);
  }

  private addCloseButton(x: number, y: number, w: number, h: number, s: number): void {
    this.addButton(x, y, w, h, NEON_PALETTE.cyan, true, s, [{ text: '✕', dy: 0, size: 20 * s, color: '#00f0ff' }], () => this.close(true));
  }

  private addButton(
    x: number, y: number, w: number, h: number, color: number, enabled: boolean, s: number,
    lines: readonly { readonly text: string; readonly dy: number; readonly size: number; readonly color: string }[], onTap: () => void,
  ): void {
    const rect = this.scene.add.rectangle(x, y, Math.round(w), Math.round(h), NEON_PALETTE.surface, enabled ? 0.96 : 0.65)
      .setStrokeStyle(Math.max(1.5, 2 * s), enabled ? color : 0x455269, enabled ? 0.95 : 0.45)
      .setDepth(23).setInteractive({ useHandCursor: enabled });
    rect.on('pointerdown', (p: Phaser.Input.Pointer, _lx: number, _ly: number, ev: Phaser.Types.Input.EventData) => {
      markUiInputConsumed(p); ev.stopPropagation(); this.executingAction = true;
      try { onTap(); } finally { this.executingAction = false; }
    });
    this.objects.push(rect);
    for (const line of lines) { this.addText(x, y + line.dy, line.text, line.size, line.color, 24); }
  }

  private makeText(x: number, y: number, content: string, fontSizePx: number, color: string): Phaser.GameObjects.Text {
    return this.scene.add.text(x, y, content, { fontFamily: 'monospace', fontSize: `${Math.max(8, Math.round(fontSizePx))}px`, fontStyle: 'bold', color }).setOrigin(0.5);
  }

  private addText(x: number, y: number, content: string, fontSizePx: number, color: string, depth: number): void {
    this.objects.push(this.makeText(x, y, content, fontSizePx, color).setDepth(depth));
  }
}
