import Phaser from 'phaser';
import { NEON_PALETTE } from '../../config/gameConfig.ts';
import { markUiInputConsumed } from '../../scenes/sceneEvents.ts';
import { soundFX } from '../../utils/SoundFX.ts';
import { SpriteFactory } from '../../utils/SpriteFactory.ts';
import { getUiMetrics, type UiMetrics } from '../HudWidgets.ts';
import { ViewportClip } from '../ViewportClip.ts';
import { getCodexEntries, type CodexEntry, type CodexTab } from './CodexData.ts';
import { CODEX_CARD_H, createCodexGridCard } from './CodexGridCard.ts';
import { CodexPreviewBox } from './CodexPreviewBox.ts';
import { SynergySimulatorModal } from './SynergySimulatorModal.ts';

const PANEL_W = 1040; const PANEL_H = 636; const ROW_GAP = 12; const GRID_PAD = 8;
const VIEW_LEFT = -496; const VIEW_TOP = -232; const VIEW_W = 452; const VIEW_H = 520;
const GRID_CENTER_X = VIEW_LEFT + VIEW_W / 2;

const TABS: readonly { id: CodexTab; label: string; color: number }[] = [
  { id: 'TOWERS', label: '[ TORRES ]', color: NEON_PALETTE.cyan },
  { id: 'THREATS', label: '[ AMENAZAS ]', color: NEON_PALETTE.orange },
  { id: 'BOSSES', label: '[ JEFES ]', color: NEON_PALETTE.magenta },
];

export class NetCodexOverlay {
  private readonly scene: Phaser.Scene;
  private readonly root: Phaser.GameObjects.Container;
  private readonly backdrop: Phaser.GameObjects.Rectangle;
  private readonly panel: Phaser.GameObjects.Container;
  private readonly tabRoot: Phaser.GameObjects.Container;
  private readonly gridRoot: Phaser.GameObjects.Container;
  private readonly gridClip: ViewportClip;
  private readonly scrollGfx: Phaser.GameObjects.Graphics;
  private readonly preview: CodexPreviewBox;
  private readonly entryTitle: Phaser.GameObjects.Text;
  private readonly entryRole: Phaser.GameObjects.Text;
  private readonly entryBadge: Phaser.GameObjects.Text;
  private readonly entryLore: Phaser.GameObjects.Text;
  private readonly statsGfx: Phaser.GameObjects.Graphics;
  private readonly statLabels: Phaser.GameObjects.Text[] = [];
  private readonly statValues: Phaser.GameObjects.Text[] = [];
  private readonly synergyBtn: Phaser.GameObjects.Container;
  private readonly synergyModal: SynergySimulatorModal;
  private readonly animTimer: Phaser.Time.TimerEvent;
  private readonly onWheel: (p: Phaser.Input.Pointer, _gos: unknown[], _dx: number, dy: number) => void;
  private readonly onMove: (p: Phaser.Input.Pointer) => void;
  private readonly onUp: () => void;
  private currentTab: CodexTab = 'TOWERS'; private selectedId = 'firewall'; private fitScale = 1;
  private scrollY = 0; private maxScrollY = 0; private contentH = VIEW_H;
  private dragStartY: number | null = null; private dragStartScroll = 0; private dragged = false;
  private clipScreen = { left: 0, right: 0, top: 0, bottom: 0 };

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
    SpriteFactory.ensureTextures(scene);
    const m = getUiMetrics(scene);
    this.root = scene.add.container(0, 0).setDepth(38).setVisible(false);
    this.backdrop = scene.add.rectangle(m.width / 2, m.height / 2, m.width, m.height, NEON_PALETTE.background, 0.88).setInteractive();
    this.backdrop.on('pointerdown', (p: Phaser.Input.Pointer, _x: number, _y: number, ev: Phaser.Types.Input.EventData) => {
      markUiInputConsumed(p); ev.stopPropagation();
    });

    this.panel = scene.add.container(m.width / 2, m.height / 2);
    const bg = scene.add.graphics();
    bg.fillStyle(NEON_PALETTE.surface, 0.98).fillRoundedRect(-PANEL_W / 2, -PANEL_H / 2, PANEL_W, PANEL_H, 18);
    bg.lineStyle(3, NEON_PALETTE.cyan, 0.95).strokeRoundedRect(-PANEL_W / 2, -PANEL_H / 2, PANEL_W, PANEL_H, 18);
    bg.lineStyle(1.5, NEON_PALETTE.gridLine, 0.8).lineBetween(-20, -232, -20, 290);
    bg.lineStyle(1.2, 0x1e3352, 0.9).strokeRoundedRect(VIEW_LEFT, VIEW_TOP, VIEW_W, VIEW_H, 10);

    const gridHitZone = scene.add.zone(GRID_CENTER_X, VIEW_TOP + VIEW_H / 2, VIEW_W, VIEW_H).setInteractive();
    gridHitZone.on('pointerdown', (p: Phaser.Input.Pointer, _x: number, _y: number, ev: Phaser.Types.Input.EventData) => {
      markUiInputConsumed(p); ev.stopPropagation();
      this.dragStartY = p.y; this.dragStartScroll = this.scrollY; this.dragged = false;
    });

    const header = scene.add.text(-488, -280, '// NET-CODEX · CIBER-ALMANAQUE //', {
      fontFamily: 'monospace', fontSize: '21px', fontStyle: 'bold', color: '#00f0ff',
    }).setOrigin(0, 0.5);

    this.tabRoot = scene.add.container(128, -280);
    const closeBtn = this.makeButton(444, -280, 112, 38, 'CERRAR X', NEON_PALETTE.red, () => this.close());

    this.gridRoot = scene.add.container(GRID_CENTER_X, VIEW_TOP);
    this.gridClip = new ViewportClip(scene, this.gridRoot);
    this.scrollGfx = scene.add.graphics();
    this.preview = new CodexPreviewBox(scene, 248, -138, 472, 168);

    this.entryTitle = scene.add.text(12, -32, '', { fontFamily: 'monospace', fontSize: '22px', fontStyle: 'bold', color: '#00f0ff' }).setOrigin(0, 0.5);
    this.entryBadge = scene.add.text(484, -32, '', { fontFamily: 'monospace', fontSize: '13px', fontStyle: 'bold', color: '#ffe600' }).setOrigin(1, 0.5);
    this.entryRole = scene.add.text(12, -8, '', { fontFamily: 'monospace', fontSize: '12px', fontStyle: 'bold', color: '#9ab4d4' }).setOrigin(0, 0.5);
    this.entryLore = scene.add.text(12, 46, '', {
      fontFamily: 'monospace', fontSize: '12px', color: '#e2efff', wordWrap: { width: 472 }, lineSpacing: 3,
    }).setOrigin(0, 0.5);

    this.statsGfx = scene.add.graphics();
    for (let i = 0; i < 4; i += 1) {
      const sy = 112 + i * 28;
      this.statLabels.push(scene.add.text(12, sy, '', { fontFamily: 'monospace', fontSize: '12px', fontStyle: 'bold', color: '#b7c7e0' }).setOrigin(0, 0.5));
      this.statValues.push(scene.add.text(484, sy, '', { fontFamily: 'monospace', fontSize: '12px', fontStyle: 'bold', color: '#ffffff' }).setOrigin(1, 0.5));
    }

    this.synergyBtn = this.makeButton(248, 258, 310, 44, '[ ⚡ VER SINERGIAS ]', NEON_PALETTE.yellow, () => {
      const entry = this.getCurrentEntry();
      if (entry.towerType) { this.synergyModal.open(entry.towerType); }
    });

    this.panel.add([
      bg, gridHitZone, header, this.tabRoot, closeBtn, this.gridRoot, this.scrollGfx, this.preview.container,
      this.entryTitle, this.entryBadge, this.entryRole, this.entryLore,
      this.statsGfx, ...this.statLabels, ...this.statValues, this.synergyBtn,
    ]);
    this.root.add([this.backdrop, this.panel]);
    this.synergyModal = new SynergySimulatorModal(scene);
    this.animTimer = scene.time.addEvent({ delay: 33, loop: true, paused: true, callback: () => this.preview.step(33) });

    this.onMove = (p: Phaser.Input.Pointer): void => {
      if (!this.root.visible || this.synergyModal.isOpen || this.dragStartY === null || !p.isDown) { return; }
      const dy = p.y - this.dragStartY;
      if (Math.abs(dy) > 7) { this.dragged = true; }
      if (this.maxScrollY > 0) { this.setScrollY(this.dragStartScroll - dy / this.fitScale); }
    };
    this.onUp = (): void => { this.dragStartY = null; };
    this.onWheel = (p, _gos, _dx, dy): void => {
      if (!this.root.visible || this.synergyModal.isOpen || this.maxScrollY <= 0) { return; }
      if (p.x >= this.clipScreen.left && p.x <= this.clipScreen.right + 28 && p.y >= this.clipScreen.top && p.y <= this.clipScreen.bottom) {
        this.setScrollY(this.scrollY + dy * 0.75);
      }
    };
    scene.input.on('pointermove', this.onMove); scene.input.on('pointerup', this.onUp);
    scene.input.on('pointerupoutside', this.onUp); scene.input.on('wheel', this.onWheel);
    this.layout(m);
  }

  public get isOpen(): boolean { return this.root.visible || this.synergyModal.isOpen; }

  public closeTopLayer(): boolean {
    if (this.synergyModal.isOpen) { this.synergyModal.close(); return true; }
    if (this.root.visible) { this.close(); return true; }
    return false;
  }

  public layout(m: UiMetrics): void {
    this.backdrop.setPosition(m.width / 2, m.height / 2).setSize(m.width, m.height);
    this.fitScale = Math.min(m.uiScale, (m.width - m.safeX * 2) / (PANEL_W + 24), (m.height - 24) / (PANEL_H + 20));
    this.panel.setPosition(m.width / 2, m.height / 2).setScale(this.fitScale);
    const sx = m.width / 2 + VIEW_LEFT * this.fitScale;
    const sy = m.height / 2 + VIEW_TOP * this.fitScale;
    const sw = VIEW_W * this.fitScale;
    const sh = VIEW_H * this.fitScale;
    this.clipScreen = { left: sx, right: sx + sw, top: sy, bottom: sy + sh };
    this.gridClip.setRect(sx, sy, sw, sh);
    this.setScrollY(this.scrollY);
    this.synergyModal.layout(m);
  }

  public open(tab: CodexTab = 'TOWERS'): void {
    this.currentTab = tab; this.selectedId = getCodexEntries(tab)[0].id; this.scrollY = 0;
    this.rebuildTabs(); this.rebuildGrid(); this.renderDetail();
    this.layout(getUiMetrics(this.scene));
    this.root.setVisible(true); this.animTimer.paused = false;
  }

  public close(): void {
    this.dragStartY = null; this.synergyModal.close();
    this.animTimer.paused = true; this.root.setVisible(false);
  }

  public destroy(): void {
    this.scene.input.off('pointermove', this.onMove); this.scene.input.off('pointerup', this.onUp);
    this.scene.input.off('pointerupoutside', this.onUp); this.scene.input.off('wheel', this.onWheel);
    this.animTimer.remove(false); this.gridClip.destroy(); this.synergyModal.destroy(); this.root.destroy();
  }

  private getCurrentEntry(): CodexEntry {
    const list = getCodexEntries(this.currentTab);
    return list.find((e) => e.id === this.selectedId) ?? list[0];
  }

  private rebuildTabs(): void {
    this.tabRoot.removeAll(true);
    TABS.forEach((t, idx) => {
      const active = t.id === this.currentTab;
      const btn = this.scene.add.container((idx - 1) * 144, 0);
      const g = this.scene.add.graphics();
      g.fillStyle(active ? t.color : NEON_PALETTE.background, active ? 0.24 : 0.95).fillRoundedRect(-66, -19, 132, 38, 9);
      g.lineStyle(active ? 2.5 : 1.5, active ? t.color : 0x3b4d6b, 0.95).strokeRoundedRect(-66, -19, 132, 38, 9);
      const cHex = active ? `#${t.color.toString(16).padStart(6, '0')}` : '#9ab4d4';
      const txt = this.scene.add.text(0, 0, t.label, { fontFamily: 'monospace', fontSize: '13px', fontStyle: 'bold', color: cHex }).setOrigin(0.5);
      btn.add([g, txt]).setSize(132, 38).setInteractive({ useHandCursor: true });
      btn.on('pointerdown', (p: Phaser.Input.Pointer, _x: number, _y: number, ev: Phaser.Types.Input.EventData) => {
        markUiInputConsumed(p); ev.stopPropagation();
        if (this.currentTab !== t.id) {
          soundFX.playBuild(); this.currentTab = t.id; this.selectedId = getCodexEntries(t.id)[0].id; this.scrollY = 0;
          this.rebuildTabs(); this.rebuildGrid(); this.renderDetail();
        }
      });
      this.tabRoot.add(btn);
    });
  }

  private rebuildGrid(): void {
    this.gridRoot.removeAll(true);
    const list = getCodexEntries(this.currentTab);
    const rows = Math.max(1, Math.ceil(list.length / 3));
    const stepY = CODEX_CARD_H + ROW_GAP;
    this.contentH = GRID_PAD * 2 + rows * CODEX_CARD_H + Math.max(0, rows - 1) * ROW_GAP;
    this.maxScrollY = Math.max(0, this.contentH - VIEW_H);

    list.forEach((entry, idx) => {
      const col = idx % 3; const row = Math.floor(idx / 3);
      const card = createCodexGridCard(
        this.scene, entry, (col - 1) * 146, GRID_PAD + CODEX_CARD_H / 2 + row * stepY, entry.id === this.selectedId,
        (p) => { this.dragStartY = p.y; this.dragStartScroll = this.scrollY; this.dragged = false; },
        (p) => {
          if (this.dragged || p.y < this.clipScreen.top || p.y > this.clipScreen.bottom) { return; }
          if (this.selectedId !== entry.id) { soundFX.playBuild(); this.selectedId = entry.id; this.rebuildGrid(); this.renderDetail(); }
        },
      );
      this.gridRoot.add(card);
    });
    this.setScrollY(this.scrollY);
  }

  private setScrollY(next: number): void {
    this.scrollY = Phaser.Math.Clamp(next, 0, this.maxScrollY);
    this.gridRoot.setY(VIEW_TOP - this.scrollY);
    this.gridRoot.list.forEach((child) => {
      const c = child as Phaser.GameObjects.Container;
      const top = c.y - CODEX_CARD_H / 2 - this.scrollY;
      c.setVisible(top + CODEX_CARD_H > -2 && top < VIEW_H + 2);
    });
    this.scrollGfx.clear();
    if (this.maxScrollY <= 0) { return; }
    const trackX = VIEW_LEFT + VIEW_W + 7;
    this.scrollGfx.fillStyle(0x162238, 0.92).fillRoundedRect(trackX, VIEW_TOP, 7, VIEW_H, 3.5);
    const thumbH = Math.max(48, (VIEW_H * VIEW_H) / this.contentH);
    const thumbY = VIEW_TOP + (this.scrollY / this.maxScrollY) * (VIEW_H - thumbH);
    this.scrollGfx.fillStyle(NEON_PALETTE.cyan, 0.9).fillRoundedRect(trackX, thumbY, 7, thumbH, 3.5);
  }

  private renderDetail(): void {
    const e = this.getCurrentEntry();
    this.preview.setEntry(e);
    this.entryTitle.setText(e.name).setColor(e.colorHex);
    this.entryBadge.setText(e.badgeText).setColor(e.colorHex);
    this.entryRole.setText(e.role);
    this.entryLore.setText(e.lore);
    this.synergyBtn.setVisible(this.currentTab === 'TOWERS');
    this.statsGfx.clear();
    e.stats.forEach((st, i) => {
      const sy = 112 + i * 28;
      this.statLabels[i].setText(st.label);
      this.statValues[i].setText(st.valueText);
      const bx = 122; const bw = 258;
      this.statsGfx.fillStyle(0x091224, 0.95).fillRoundedRect(bx, sy - 6, bw, 12, 5);
      this.statsGfx.fillStyle(st.color, 0.92).fillRoundedRect(bx + 1, sy - 5, Math.max(8, (bw - 2) * Phaser.Math.Clamp(st.ratio, 0.05, 1)), 10, 4);
      this.statsGfx.lineStyle(1.2, st.color, 0.65).strokeRoundedRect(bx, sy - 6, bw, 12, 5);
    });
  }

  private makeButton(x: number, y: number, w: number, h: number, label: string, color: number, onTap: () => void): Phaser.GameObjects.Container {
    const btn = this.scene.add.container(x, y);
    const g = this.scene.add.graphics();
    g.fillStyle(color, 0.16).fillRoundedRect(-w / 2, -h / 2, w, h, 10);
    g.lineStyle(2, color, 0.95).strokeRoundedRect(-w / 2, -h / 2, w, h, 10);
    const txt = this.scene.add.text(0, 0, label, { fontFamily: 'monospace', fontSize: '14px', fontStyle: 'bold', color: `#${color.toString(16).padStart(6, '0')}` }).setOrigin(0.5);
    btn.add([g, txt]).setSize(w, h).setInteractive({ useHandCursor: true });
    btn.on('pointerdown', (p: Phaser.Input.Pointer, _lx: number, _ly: number, ev: Phaser.Types.Input.EventData) => {
      markUiInputConsumed(p); ev.stopPropagation(); soundFX.playBuild(); onTap();
    });
    return btn;
  }
}
