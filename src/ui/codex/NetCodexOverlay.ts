import Phaser from 'phaser';
import { NEON_PALETTE } from '../../config/gameConfig.ts';
import { markUiInputConsumed } from '../../scenes/sceneEvents.ts';
import { soundFX } from '../../utils/SoundFX.ts';
import { SPRITE_KEYS, SpriteFactory } from '../../utils/SpriteFactory.ts';
import { getUiMetrics, type UiMetrics } from '../HudWidgets.ts';
import { getCodexEntries, type CodexEntry, type CodexTab } from './CodexData.ts';
import { CodexPreviewBox } from './CodexPreviewBox.ts';
import { SynergySimulatorModal } from './SynergySimulatorModal.ts';

const PANEL_W = 1040;
const PANEL_H = 636;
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
  private currentTab: CodexTab = 'TOWERS';
  private selectedId = 'firewall';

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
    bg.lineStyle(1.5, NEON_PALETTE.gridLine, 0.8).lineBetween(-20, -230, -20, 290);

    const header = scene.add.text(-488, -280, '// NET-CODEX · CIBER-ALMANAQUE //', {
      fontFamily: 'monospace', fontSize: '21px', fontStyle: 'bold', color: '#00f0ff',
    }).setOrigin(0, 0.5);

    this.tabRoot = scene.add.container(128, -280);
    const closeBtn = this.makeButton(444, -280, 112, 38, 'CERRAR X', NEON_PALETTE.red, () => this.close());

    this.gridRoot = scene.add.container(-270, -166);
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
      bg, header, this.tabRoot, closeBtn, this.gridRoot, this.preview.container,
      this.entryTitle, this.entryBadge, this.entryRole, this.entryLore,
      this.statsGfx, ...this.statLabels, ...this.statValues, this.synergyBtn,
    ]);
    this.root.add([this.backdrop, this.panel]);
    this.synergyModal = new SynergySimulatorModal(scene);
    this.animTimer = scene.time.addEvent({ delay: 33, loop: true, paused: true, callback: () => this.preview.step(33) });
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
    const fit = Math.min(m.uiScale, (m.width - m.safeX * 2) / (PANEL_W + 24), (m.height - 24) / (PANEL_H + 20));
    this.panel.setPosition(m.width / 2, m.height / 2).setScale(fit);
    this.synergyModal.layout(m);
  }

  public open(tab: CodexTab = 'TOWERS'): void {
    this.currentTab = tab;
    this.selectedId = getCodexEntries(tab)[0].id;
    this.rebuildTabs();
    this.rebuildGrid();
    this.renderDetail();
    this.layout(getUiMetrics(this.scene));
    this.root.setVisible(true);
    this.animTimer.paused = false;
  }

  public close(): void {
    this.synergyModal.close();
    this.animTimer.paused = true;
    this.root.setVisible(false);
  }

  public destroy(): void {
    this.animTimer.remove(false);
    this.synergyModal.destroy();
    this.root.destroy();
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
          soundFX.playBuild(); this.currentTab = t.id; this.selectedId = getCodexEntries(t.id)[0].id;
          this.rebuildTabs(); this.rebuildGrid(); this.renderDetail();
        }
      });
      this.tabRoot.add(btn);
    });
  }

  private rebuildGrid(): void {
    this.gridRoot.removeAll(true);
    const list = getCodexEntries(this.currentTab);
    const cardW = 142; const cardH = 104;
    list.forEach((entry, idx) => {
      const col = idx % 3; const row = Math.floor(idx / 3);
      const cx = (col - 1) * 152; const cy = row * 116;
      const active = entry.id === this.selectedId;
      const card = this.scene.add.container(cx, cy);
      const g = this.scene.add.graphics();
      g.fillStyle(active ? 0x102038 : NEON_PALETTE.background, 0.95).fillRoundedRect(-cardW / 2, -cardH / 2, cardW, cardH, 10);
      g.lineStyle(active ? 2.8 : 1.5, active ? entry.color : 0x334663, 0.95).strokeRoundedRect(-cardW / 2, -cardH / 2, cardW, cardH, 10);
      card.add(g);

      if (entry.spriteKind === 'TOWER' && entry.towerSprite) {
        const { baseKey, turretKey } = SpriteFactory.resolveTowerTextures(this.scene, entry.towerSprite, entry.color);
        card.add([
          SpriteFactory.applyHiResSize(this.scene.add.image(0, -14, baseKey), baseKey, 0.72),
          SpriteFactory.applyHiResSize(this.scene.add.image(0, -14, turretKey), turretKey, 0.72),
        ]);
      } else if (entry.spriteKind === 'ENEMY' && entry.enemySprite) {
        const ek = SPRITE_KEYS.enemy(entry.enemySprite);
        card.add(SpriteFactory.applyHiResSize(this.scene.add.image(0, -14, ek), ek, 0.85));
      } else if (entry.spriteKind === 'BOSS' && entry.bossSprite) {
        const bk = SPRITE_KEYS.boss(entry.bossSprite);
        card.add(SpriteFactory.applyHiResSize(this.scene.add.image(0, -14, bk), bk, 0.52));
      }

      card.add([
        this.scene.add.text(0, 22, entry.shortName, { fontFamily: 'monospace', fontSize: '11px', fontStyle: 'bold', color: '#ffffff' }).setOrigin(0.5),
        this.scene.add.text(0, 38, entry.badgeText, { fontFamily: 'monospace', fontSize: '10px', fontStyle: 'bold', color: entry.colorHex }).setOrigin(0.5),
      ]);
      card.setSize(cardW, cardH).setInteractive({ useHandCursor: true });
      card.on('pointerdown', (p: Phaser.Input.Pointer, _x: number, _y: number, ev: Phaser.Types.Input.EventData) => {
        markUiInputConsumed(p); ev.stopPropagation();
        if (this.selectedId !== entry.id) { soundFX.playBuild(); this.selectedId = entry.id; this.rebuildGrid(); this.renderDetail(); }
      });
      this.gridRoot.add(card);
    });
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
    const cHex = `#${color.toString(16).padStart(6, '0')}`;
    const txt = this.scene.add.text(0, 0, label, { fontFamily: 'monospace', fontSize: '14px', fontStyle: 'bold', color: cHex }).setOrigin(0.5);
    btn.add([g, txt]).setSize(w, h).setInteractive({ useHandCursor: true });
    btn.on('pointerdown', (p: Phaser.Input.Pointer, _lx: number, _ly: number, ev: Phaser.Types.Input.EventData) => {
      markUiInputConsumed(p); ev.stopPropagation(); soundFX.playBuild(); onTap();
    });
    return btn;
  }
}
