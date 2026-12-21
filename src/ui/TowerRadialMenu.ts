import Phaser from 'phaser';
import { NEON_PALETTE, OVERCLOCK_CONFIG } from '../config/gameConfig.ts';
import type { Point2D } from '../config/mapPhases.ts';
import type { Tower } from '../entities/Tower.ts';
import { consumeUiPanelTransition, markUiInputConsumed, type TowerMenuSelection } from '../scenes/sceneEvents.ts';
import { formatNetNumber } from '../utils/FormatNumber.ts';
import { getUiMetrics } from './HudWidgets.ts';

export interface TowerRadialCallbacks {
  readonly getGameCamera: () => Phaser.Cameras.Scene2D.Camera | null;
  readonly isCameraGestureOrPanActive: () => boolean;
  readonly onUpgrade: (tower: Tower) => void;
  readonly onSell: (tower: Tower) => void;
  readonly onClose: () => void;
}

interface HitCircle {
  readonly x: number;
  readonly y: number;
  readonly r: number;
}

export class TowerRadialMenu {
  private readonly scene: Phaser.Scene;
  private readonly cb: TowerRadialCallbacks;
  private readonly root: Phaser.GameObjects.Container;
  private readonly tetherGfx: Phaser.GameObjects.Graphics;
  private state: TowerMenuSelection | null = null;
  private openCamSnapshot: { scrollX: number; scrollY: number; zoom: number } | null = null;
  private lastScanCount = -1;
  private topSafeY = 64;
  private rightReservedPx = 122;
  private hitCircles: HitCircle[] = [];
  private pillRect: { left: number; right: number; top: number; bottom: number } | null = null;

  constructor(scene: Phaser.Scene, cb: TowerRadialCallbacks) {
    this.scene = scene;
    this.cb = cb;
    this.tetherGfx = scene.add.graphics().setDepth(24).setVisible(false);
    this.root = scene.add.container(0, 0).setDepth(25).setVisible(false);
  }

  public get isOpen(): boolean {
    return this.state !== null && this.state.tower !== null;
  }

  public setSafeMargins(topBarH: number, rightReservedPx: number): void {
    this.topSafeY = Math.max(54, Math.round(topBarH));
    this.rightReservedPx = Math.max(96, Math.round(rightReservedPx));
  }

  public hitsScreenPoint(x: number, y: number): boolean {
    if (!this.isOpen) { return false; }
    for (const c of this.hitCircles) {
      if (Math.hypot(x - c.x, y - c.y) <= c.r) { return true; }
    }
    const p = this.pillRect;
    return p !== null && x >= p.left && x <= p.right && y >= p.top && y <= p.bottom;
  }

  public open(selection: TowerMenuSelection): void {
    if (!selection.tower || !selection.tower.active) {
      this.close(false);
      return;
    }
    // Tapping the same deployed tower again toggles the radial menu closed cleanly
    if (this.state?.tower === selection.tower) {
      this.close(true);
      return;
    }
    consumeUiPanelTransition(150);
    this.state = { ...selection };
    this.lastScanCount = selection.tower.scanCount;
    const cam = this.cb.getGameCamera();
    this.openCamSnapshot = cam ? { scrollX: cam.scrollX, scrollY: cam.scrollY, zoom: cam.zoom } : null;
    this.render();
  }

  public updateState(cpu: number, costMult: number): void {
    if (!this.state || !this.state.tower) { return; }
    if (!this.state.tower.active) { this.close(false); return; }
    const scans = this.state.tower.scanCount;
    if (this.state.cpu === cpu && this.state.costMult === costMult && this.lastScanCount === scans) { return; }
    this.state = { ...this.state, cpu, costMult };
    this.lastScanCount = scans;
    this.render();
  }

  public syncCamera(): void {
    if (!this.state || !this.state.tower) { return; }
    if (!this.state.tower.active) {
      this.close(false);
      return;
    }
    if (this.cb.isCameraGestureOrPanActive()) {
      this.close(true);
      return;
    }
    const cam = this.cb.getGameCamera();
    const snap = this.openCamSnapshot;
    if (!cam || !snap) { return; }
    const panPx = Math.hypot((cam.scrollX - snap.scrollX) * cam.zoom, (cam.scrollY - snap.scrollY) * cam.zoom);
    if (panPx > 10 || Math.abs(cam.zoom - snap.zoom) > 0.03) {
      this.close(true);
      return;
    }
    if (this.state.tower.scanCount !== this.lastScanCount) {
      this.lastScanCount = this.state.tower.scanCount;
      this.render();
    }
  }

  public relayout(): void {
    if (this.isOpen) { this.render(); }
  }

  public close(notify = true): void {
    const hadState = this.state !== null;
    if (hadState) { consumeUiPanelTransition(150); }
    this.state = null;
    this.openCamSnapshot = null;
    this.hitCircles = [];
    this.pillRect = null;
    this.root.removeAll(true);
    this.root.setVisible(false);
    this.tetherGfx.clear().setVisible(false);
    if (notify && hadState) { this.cb.onClose(); }
  }

  public destroy(): void {
    this.close(false);
    this.tetherGfx.destroy();
    this.root.destroy();
  }

  private worldToScreen(wx: number, wy: number): Point2D {
    const cam = this.cb.getGameCamera();
    if (!cam) { return { x: wx, y: wy }; }
    const halfW = cam.width * 0.5;
    const halfH = cam.height * 0.5;
    return {
      x: cam.x + halfW + (wx - (cam.scrollX + halfW)) * cam.zoom,
      y: cam.y + halfH + (wy - (cam.scrollY + halfH)) * cam.zoom,
    };
  }

  private render(): void {
    this.root.removeAll(true);
    this.hitCircles = [];
    this.pillRect = null;
    this.tetherGfx.clear();
    if (!this.state || !this.state.tower || !this.state.tower.active) {
      this.root.setVisible(false);
      this.tetherGfx.setVisible(false);
      return;
    }

    const tower = this.state.tower;
    const m = getUiMetrics(this.scene);
    const s = Math.min(m.uiScale, 1.08);
    const raw = this.worldToScreen(tower.x, tower.y);

    const padX = 112 * s;
    const minX = m.safeX + padX;
    const maxX = Math.max(minX, m.width - m.safeX - this.rightReservedPx - 88 * s);
    const minY = this.topSafeY + 114 * s;
    const maxY = Math.max(minY, m.height - 102 * s);
    const cx = Math.round(Phaser.Math.Clamp(raw.x, minX, maxX));
    const cy = Math.round(Phaser.Math.Clamp(raw.y, minY, maxY));

    this.root.setPosition(cx, cy).setVisible(true);
    if (Math.hypot(cx - raw.x, cy - raw.y) > 8) {
      this.tetherGfx.setVisible(true)
        .lineStyle(2, tower.definition.color, 0.72).lineBetween(raw.x, raw.y, cx, cy)
        .fillStyle(tower.definition.color, 0.9).fillCircle(raw.x, raw.y, 4 * s);
    } else {
      this.tetherGfx.setVisible(false);
    }

    const ringR = 68 * s;
    const ring = this.scene.add.graphics();
    ring.fillStyle(NEON_PALETTE.background, 0.34).fillCircle(0, 0, ringR * 0.62);
    ring.lineStyle(2, tower.definition.color, 0.55).strokeCircle(0, 0, ringR);
    ring.lineStyle(1.2, NEON_PALETTE.cyan, 0.32).strokeCircle(0, 0, ringR * 0.44);
    this.root.add(ring);

    // Compact header info pill above the radial ring
    const pillW = Math.round(208 * s);
    const pillH = Math.round(40 * s);
    const pillY = -Math.round(92 * s);
    const pillBg = this.scene.add.graphics();
    pillBg.fillStyle(NEON_PALETTE.background, 0.95).fillRoundedRect(-pillW / 2, pillY - pillH / 2, pillW, pillH, 9 * s);
    pillBg.lineStyle(1.8, tower.definition.color, 0.9).strokeRoundedRect(-pillW / 2, pillY - pillH / 2, pillW, pillH, 9 * s);
    const towerHex = `#${tower.definition.color.toString(16).padStart(6, '0')}`;
    const rate = (1000 / tower.effectiveCooldownMs).toFixed(1);
    const headTxt = tower.isScannerTower ? `${tower.definition.label.toUpperCase()} · ÚNICO` : `${tower.definition.label.toUpperCase()} · Lv.${tower.level}/${OVERCLOCK_CONFIG.maxLevel}`;
    const subTxt = tower.isScannerTower
      ? `AUTO 4s · ALC ${tower.effectiveRange}px`
      : `DMG ${formatNetNumber(tower.effectiveDamage)} · ${rate}/s · ${tower.effectiveRange}px`;
    this.root.add([
      pillBg,
      this.makeText(0, pillY - 8 * s, headTxt, 10.5 * s, towerHex),
      this.makeText(0, pillY + 9 * s, subTxt, 9.5 * s, '#d9ebff'),
    ]);
    this.pillRect = { left: cx - pillW / 2, right: cx + pillW / 2, top: cy + pillY - pillH / 2, bottom: cy + pillY + pillH / 2 };

    const nodeR = 35 * s;
    // Left radial node: Upgrade / Scanner passive counter
    const leftPos = { x: Math.round(Math.cos((-152 * Math.PI) / 180) * ringR), y: Math.round(Math.sin((-152 * Math.PI) / 180) * ringR) };
    if (tower.isScannerTower) {
      const scanCost = tower.currentScanCost;
      this.addNode(cx, cy, leftPos.x, leftPos.y, nodeR, 0x42ffd5, false, s, 'PULSO 4s', `${tower.scanCount}u·${formatNetNumber(scanCost)}`, this.state.cpu >= scanCost ? '#00ff88' : '#ff2a4b', () => undefined);
    } else {
      const upgCost = tower.getUpgradeCost();
      const isMax = upgCost === null || tower.level >= OVERCLOCK_CONFIG.maxLevel;
      const canUpg = !isMax && this.state.cpu >= upgCost;
      this.addNode(
        cx, cy, leftPos.x, leftPos.y, nodeR, NEON_PALETTE.yellow, canUpg, s,
        isMax ? 'MAX OC' : 'MEJORAR',
        isMax ? `Lv.${tower.level}` : `${formatNetNumber(upgCost)} CPU`,
        isMax ? '#00f0ff' : canUpg ? '#00ff88' : '#ff2a4b',
        () => { if (canUpg) { this.cb.onUpgrade(tower); this.close(false); } },
      );
    }

    // Right radial node: Sell
    const rightPos = { x: Math.round(Math.cos((-28 * Math.PI) / 180) * ringR), y: Math.round(Math.sin((-28 * Math.PI) / 180) * ringR) };
    this.addNode(
      cx, cy, rightPos.x, rightPos.y, nodeR, NEON_PALETTE.red, true, s,
      'VENDER', `+${formatNetNumber(tower.getSellValue())}`, '#00ff88',
      () => { this.cb.onSell(tower); this.close(false); },
    );

    // Bottom radial node: Close
    const botPos = { x: 0, y: Math.round(ringR) };
    this.addNode(
      cx, cy, botPos.x, botPos.y, Math.round(29 * s), NEON_PALETTE.cyan, true, s,
      '✕', 'CERRAR', '#00f0ff',
      () => this.close(true),
    );
  }

  private addNode(
    rootX: number, rootY: number, nx: number, ny: number, r: number, color: number, enabled: boolean, s: number,
    line1: string, line2: string, line2Color: string, onTap: () => void,
  ): void {
    const node = this.scene.add.container(nx, ny);
    const g = this.scene.add.graphics();
    g.fillStyle(NEON_PALETTE.surface, enabled ? 0.97 : 0.78).fillCircle(0, 0, r);
    g.lineStyle(Math.max(1.8, 2.4 * s), enabled ? color : 0x4b5c78, enabled ? 0.98 : 0.6).strokeCircle(0, 0, r);
    const topColor = enabled ? `#${color.toString(16).padStart(6, '0')}` : '#93a4be';
    const t1 = this.makeText(0, -7 * s, line1, 10 * s, topColor);
    const t2 = this.makeText(0, 9 * s, line2, 9.5 * s, line2Color);
    node.add([g, t1, t2]).setInteractive(new Phaser.Geom.Circle(0, 0, r + 4), Phaser.Geom.Circle.Contains);
    node.on('pointerdown', (p: Phaser.Input.Pointer, _x: number, _y: number, ev: Phaser.Types.Input.EventData) => {
      markUiInputConsumed(p); consumeUiPanelTransition(150); ev.stopPropagation(); onTap();
    });
    node.on('pointerup', (p: Phaser.Input.Pointer, _x: number, _y: number, ev: Phaser.Types.Input.EventData) => {
      markUiInputConsumed(p); ev.stopPropagation();
    });
    this.root.add(node);
    this.hitCircles.push({ x: rootX + nx, y: rootY + ny, r: r + 8 });
  }

  private makeText(x: number, y: number, text: string, sizePx: number, color: string): Phaser.GameObjects.Text {
    return this.scene.add.text(x, y, text, {
      fontFamily: 'monospace', fontSize: `${Math.max(8, Math.round(sizePx))}px`, fontStyle: 'bold', color,
    }).setOrigin(0.5);
  }
}
