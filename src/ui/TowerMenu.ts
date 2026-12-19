import Phaser from 'phaser';
import { NEON_PALETTE, OVERCLOCK_CONFIG, TOWER_CONFIGS, type TowerType } from '../config/gameConfig.ts';
import type { SocketCoord } from '../config/mapPhases.ts';
import type { Tower } from '../entities/Tower.ts';
import { markUiInputConsumed, type TowerMenuSelection } from '../scenes/sceneEvents.ts';
import { formatNetNumber } from '../utils/FormatNumber.ts';
import { SpriteFactory, type TowerSpriteKey } from '../utils/SpriteFactory.ts';
import { getUiMetrics } from './HudWidgets.ts';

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
];
const PAGE_SIZE = 4;

export class TowerMenu {
  private readonly scene: Phaser.Scene;
  private readonly callbacks: TowerMenuCallbacks;
  private objects: Phaser.GameObjects.GameObject[] = [];
  private state: TowerMenuSelection | null = null;
  private executingAction = false;
  private buildPage = 0;
  private swipeStartX: number | null = null;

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

  private clearObjects(): void { this.objects.forEach((o) => o.destroy()); this.objects = []; }

  private render(): void {
    this.clearObjects();
    if (!this.state) { return; }
    const state = this.state;
    const m = getUiMetrics(this.scene);
    const centerY = Math.round(m.height - 74 * m.uiScale);
    const totalBaseW = state.tower ? 660 : 780;
    const s = Math.min(m.uiScale, (m.width - m.safeX * 2) / totalBaseW);
    const barW = Math.round(totalBaseW * s);
    const barH = Math.round((state.tower ? 112 : 98) * s);

    const barBg = this.scene.add.rectangle(m.width / 2, centerY, barW, barH, NEON_PALETTE.background, 0.95)
      .setStrokeStyle(2, NEON_PALETTE.cyan, 0.85).setDepth(22).setInteractive();
    barBg.on('pointerdown', (p: Phaser.Input.Pointer, _lx: number, _ly: number, ev: Phaser.Types.Input.EventData) => {
      markUiInputConsumed(p); ev.stopPropagation(); this.swipeStartX = p.x;
    });
    barBg.on('pointerup', (p: Phaser.Input.Pointer) => {
      if (this.swipeStartX !== null && Math.abs(p.x - this.swipeStartX) > 36 && !state.tower) {
        this.buildPage = (this.buildPage + 1) % 2; this.render();
      }
      this.swipeStartX = null;
    });
    this.objects.push(barBg);

    const leftX = m.width / 2 - barW / 2;
    const pad = 12 * s;
    const closeW = 44 * s;
    const closeH = (state.tower ? 86 : 74) * s;
    const closeX = leftX + barW - pad - closeW / 2;

    if (!state.tower) { this.renderBuildDock(state, leftX, centerY, barW, s, pad, closeW, closeX, closeH); }
    else { this.renderTowerCard(state, state.tower, leftX, centerY, barW, s, pad, closeW, closeX, closeH); }
  }

  private renderBuildDock(
    state: TowerMenuSelection, leftX: number, centerY: number, barW: number,
    s: number, pad: number, closeW: number, closeX: number, closeH: number,
  ): void {
    const gap = 8 * s; const navW = 38 * s;
    const pageCount = Math.ceil(BUILD_OPTIONS.length / PAGE_SIZE);
    this.buildPage = ((this.buildPage % pageCount) + pageCount) % pageCount;
    const slice = BUILD_OPTIONS.slice(this.buildPage * PAGE_SIZE, this.buildPage * PAGE_SIZE + PAGE_SIZE);
    const btnW = (barW - pad * 2 - closeW - navW * 2 - gap * (slice.length + 2)) / slice.length;
    const btnH = 76 * s;
    const safeMult = Number.isFinite(state.costMult) ? state.costMult : 1;

    this.addButton(leftX + pad + navW / 2, centerY, navW, btnH, NEON_PALETTE.cyan, true, s, [
      { text: '◀', dy: -8 * s, size: 14 * s, color: '#00f0ff' },
      { text: `${this.buildPage + 1}/${pageCount}`, dy: 12 * s, size: 10 * s, color: '#9ab4d4' },
    ], () => { this.buildPage = (this.buildPage + pageCount - 1) % pageCount; this.render(); });

    const startX = leftX + pad + navW + gap;
    slice.forEach((opt, idx) => {
      const def = TOWER_CONFIGS[opt.type];
      const cost = Math.max(10, Math.round(def.costCpu * safeMult));
      const affordable = state.cpu >= cost;
      const copies = state.towerCounts?.[opt.type] ?? 0;
      const bx = startX + btnW / 2 + idx * (btnW + gap);
      this.addButton(bx, centerY, btnW, btnH, def.color, affordable, s, [
        { text: opt.title, dy: -22 * s, size: 11 * s, color: affordable ? `#${def.color.toString(16).padStart(6, '0')}` : '#7a869a' },
        { text: `${formatNetNumber(cost)} CPU`, dy: 24 * s, size: 12 * s, color: affordable ? '#00ff88' : '#ff2a4b' },
      ], () => {
        if (!affordable) { return; }
        this.callbacks.onBuild(state.socket, opt.type);
        this.close(false);
      });

      const { baseKey, turretKey } = SpriteFactory.resolveTowerTextures(this.scene, opt.sprite, def.color);
      const base = this.scene.add.image(bx, centerY + 1 * s, baseKey).setScale(0.56 * s).setDepth(24).setAlpha(affordable ? 1 : 0.45);
      const turret = this.scene.add.image(bx, centerY + 1 * s, turretKey).setScale(0.56 * s).setDepth(24).setAlpha(affordable ? 1 : 0.45);
      this.objects.push(base, turret);
      this.addText(bx - btnW / 2 + 11 * s, centerY - btnH / 2 + 11 * s, `[${opt.keyNum}]`, 9 * s, '#9ab4d4', 25);
      if (copies >= 3) {
        this.addText(bx + btnW / 2 - 20 * s, centerY - btnH / 2 + 11 * s, copies >= 4 ? 'SAT!' : '3/3', 9 * s, copies >= 4 ? '#ff2a4b' : '#ffe600', 25);
      }
    });

    const nextX = closeX - closeW / 2 - gap - navW / 2;
    this.addButton(nextX, centerY, navW, btnH, NEON_PALETTE.cyan, true, s, [
      { text: '▶', dy: -8 * s, size: 14 * s, color: '#00f0ff' },
      { text: `${this.buildPage + 1}/${pageCount}`, dy: 12 * s, size: 10 * s, color: '#9ab4d4' },
    ], () => { this.buildPage = (this.buildPage + 1) % pageCount; this.render(); });
    this.addCloseButton(closeX, centerY, closeW, closeH, s);
  }

  private renderTowerCard(
    state: TowerMenuSelection, tower: Tower, leftX: number, centerY: number, barW: number,
    s: number, pad: number, closeW: number, closeX: number, closeH: number,
  ): void {
    const gap = 10 * s; const infoW = Math.round(230 * s); const infoX = leftX + pad + infoW / 2;
    const towerHex = `#${tower.definition.color.toString(16).padStart(6, '0')}`;
    const rate = (1000 / tower.effectiveCooldownMs).toFixed(1);

    this.addText(infoX, centerY - 32 * s, `${tower.definition.label.toUpperCase()} · Lv.${tower.level}/${OVERCLOCK_CONFIG.maxLevel}`, 13 * s, towerHex, 24);
    this.addText(infoX, centerY - 12 * s, `DMG ${formatNetNumber(tower.effectiveDamage)} · CAD ${rate}/s · ALC ${tower.effectiveRange}`, 10.5 * s, '#d9ebff', 24);
    const syn = tower.synergySummary ? `SINERGIA: ${tower.synergySummary}` : 'SINERGIA: NINGUNA ACTIVA';
    this.addText(infoX, centerY + 10 * s, syn, 10 * s, tower.synergySummary ? '#00ff88' : '#7a8ea8', 24);
    if (tower.copyCount >= 3) {
      this.addText(infoX, centerY + 30 * s, `FIRMA SATURADA: -${tower.signaturePenaltyPct}% DAÑO`, 10 * s, tower.signaturePenaltyPct > 0 ? '#ff2a4b' : '#ffe600', 24);
    }

    const actionsW = barW - pad * 2 - infoW - closeW - gap * 3;
    const btnW = actionsW / 2; const btnH = 82 * s;
    const upgCost = tower.getUpgradeCost();
    const isMax = upgCost === null || tower.level >= OVERCLOCK_CONFIG.maxLevel;
    const canUpgrade = !isMax && state.cpu >= upgCost;
    const upgX = leftX + pad + infoW + gap + btnW / 2;

    this.addButton(upgX, centerY, btnW, btnH, NEON_PALETTE.yellow, canUpgrade, s, [
      { text: isMax ? 'OVERCLOCK MAX' : 'MEJORAR / OC', dy: -20 * s, size: 13 * s, color: canUpgrade ? '#ffe600' : '#7a869a' },
      { text: isMax ? `Lv.${tower.level}` : `Lv.${tower.level} → Lv.${tower.level + 1}`, dy: 0, size: 11 * s, color: canUpgrade ? '#d9e7ff' : '#647085' },
      { text: isMax ? 'MÁXIMO' : `${formatNetNumber(upgCost)} CPU`, dy: 21 * s, size: 13 * s, color: isMax ? '#00f0ff' : canUpgrade ? '#00ff88' : '#ff2a4b' },
    ], () => { if (canUpgrade) { this.callbacks.onUpgrade(tower); this.close(false); } });

    const sellX = upgX + btnW + gap;
    this.addButton(sellX, centerY, btnW, btnH, NEON_PALETTE.red, true, s, [
      { text: 'VENDER', dy: -14 * s, size: 14 * s, color: '#ff5c7a' },
      { text: `+${formatNetNumber(tower.getSellValue())} CPU`, dy: 14 * s, size: 14 * s, color: '#00ff88' },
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
    rect.on('pointerover', () => { if (enabled) { rect.setFillStyle(0x1a2844, 1); } });
    rect.on('pointerout', () => { rect.setFillStyle(NEON_PALETTE.surface, enabled ? 0.96 : 0.65); });
    rect.on('pointerdown', (p: Phaser.Input.Pointer, _lx: number, _ly: number, ev: Phaser.Types.Input.EventData) => {
      markUiInputConsumed(p); ev.stopPropagation(); this.executingAction = true;
      try { onTap(); } finally { this.executingAction = false; }
    });
    this.objects.push(rect);
    for (const line of lines) { this.addText(x, y + line.dy, line.text, line.size, line.color, 24); }
  }

  private addText(x: number, y: number, content: string, fontSizePx: number, color: string, depth: number): void {
    const txt = this.scene.add.text(x, y, content, { fontFamily: 'monospace', fontSize: `${Math.max(9, Math.round(fontSizePx))}px`, fontStyle: 'bold', color }).setOrigin(0.5).setDepth(depth);
    this.objects.push(txt);
  }
}
