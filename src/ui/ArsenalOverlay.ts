import Phaser from 'phaser';
import { ALL_RANGE_SKILLS, NEON_PALETTE, SKILL_ORDER, type SkillId } from '../config/gameConfig.ts';
import { SaveManager } from '../utils/SaveManager.ts';
import { formatNetNumber } from '../utils/FormatNumber.ts';
import { soundFX } from '../utils/SoundFX.ts';
import { getUiMetrics, type UiMetrics } from './HudWidgets.ts';

interface CardHandle {
  readonly id: SkillId;
  readonly bg: Phaser.GameObjects.Graphics;
  readonly btnBg: Phaser.GameObjects.Graphics;
  readonly btnText: Phaser.GameObjects.Text;
  readonly btnContainer: Phaser.GameObjects.Container;
  readonly statusText: Phaser.GameObjects.Text;
}

const PANEL_W = 1040;
const CARD_W = 304;
const CARD_H = 212;
const COL_GAP = 324;
const ROW_GAP = 228;
const CONTENT_H = ROW_GAP * 2 + 12;

export class ArsenalOverlay {
  private readonly scene: Phaser.Scene;
  private readonly container: Phaser.GameObjects.Container;
  private readonly backdrop: Phaser.GameObjects.Rectangle;
  private readonly panelContainer: Phaser.GameObjects.Container;
  private readonly panelBg: Phaser.GameObjects.Graphics;
  private readonly scrollTrack: Phaser.GameObjects.Graphics;
  private readonly titleText: Phaser.GameObjects.Text;
  private readonly cryptoText: Phaser.GameObjects.Text;
  private readonly equippedText: Phaser.GameObjects.Text;
  private readonly gridContainer: Phaser.GameObjects.Container;
  private readonly maskGfx: Phaser.GameObjects.Graphics;
  private readonly closeBtn: Phaser.GameObjects.Container;
  private readonly cards: CardHandle[] = [];
  private readonly onMetaChanged: () => void;
  private readonly onWheel: (_p: Phaser.Input.Pointer, _gos: unknown[], _dx: number, dy: number) => void;
  private readonly onMove: (p: Phaser.Input.Pointer) => void;
  private readonly onUp: () => void;
  private fitScale = 1;
  private panelH = 660;
  private viewTop = -210;
  private viewH = 440;
  private scrollY = 0;
  private maxScroll = 0;
  private dragStartY: number | null = null;
  private dragStartScroll = 0;
  private dragged = false;

  constructor(scene: Phaser.Scene, onMetaChanged: () => void) {
    this.scene = scene;
    this.onMetaChanged = onMetaChanged;
    const m = getUiMetrics(scene);
    this.container = scene.add.container(0, 0).setDepth(30).setVisible(false);
    this.backdrop = scene.add.rectangle(m.width / 2, m.height / 2, m.width, m.height, NEON_PALETTE.background, 0.88).setInteractive();
    this.panelContainer = scene.add.container(m.width / 2, m.height / 2);
    this.panelBg = scene.add.graphics();
    this.scrollTrack = scene.add.graphics();

    this.titleText = scene.add.text(-486, 0, 'CIBER-ARSENAL • ATAQUES ALL-RANGE', {
      fontFamily: 'monospace', fontSize: '25px', fontStyle: 'bold', color: '#00f0ff',
    }).setOrigin(0, 0.5);
    this.cryptoText = scene.add.text(486, 0, '', {
      fontFamily: 'monospace', fontSize: '20px', fontStyle: 'bold', color: '#ffe600',
    }).setOrigin(1, 0.5);
    this.equippedText = scene.add.text(0, 0, '', {
      fontFamily: 'monospace', fontSize: '14px', fontStyle: 'bold', color: '#00ff88',
    }).setOrigin(0.5);

    this.gridContainer = scene.add.container(0, 0);
    this.maskGfx = scene.make.graphics({ x: 0, y: 0 }, false);
    this.gridContainer.setMask(this.maskGfx.createGeometryMask());

    SKILL_ORDER.forEach((id, idx) => {
      const col = idx % 3; const row = Math.floor(idx / 3);
      this.cards.push(this.createCard(scene, id, (col - 1) * COL_GAP, row * ROW_GAP + CARD_H / 2 + 6));
    });

    this.closeBtn = this.createCloseButton(scene);
    this.panelContainer.add([this.panelBg, this.gridContainer, this.scrollTrack, this.titleText, this.cryptoText, this.equippedText, this.closeBtn]);
    this.container.add([this.backdrop, this.panelContainer]);

    this.backdrop.on('pointerdown', (p: Phaser.Input.Pointer) => {
      this.dragStartY = p.y; this.dragStartScroll = this.scrollY; this.dragged = false;
    });
    this.onMove = (p: Phaser.Input.Pointer): void => {
      if (!this.container.visible || this.dragStartY === null || !p.isDown) { return; }
      const dy = p.y - this.dragStartY;
      if (Math.abs(dy) > 8) { this.dragged = true; }
      if (this.maxScroll > 0) { this.setScroll(this.dragStartScroll - dy / this.fitScale); }
    };
    this.onUp = (): void => { this.dragStartY = null; };
    this.onWheel = (_p, _gos, _dx, dy): void => {
      if (this.container.visible && this.maxScroll > 0) { this.setScroll(this.scrollY + dy * 0.55); }
    };
    scene.input.on('pointermove', this.onMove);
    scene.input.on('pointerup', this.onUp);
    scene.input.on('wheel', this.onWheel);

    this.layout(m);
    this.refresh();
  }

  public layout(m: UiMetrics): void {
    this.backdrop.setPosition(m.width / 2, m.height / 2).setSize(m.width, m.height);
    this.fitScale = Math.min(m.uiScale, (m.width - m.safeX * 2) / (PANEL_W + 24));
    const maxLogicalH = Math.floor((m.height - 24) / Math.max(0.35, this.fitScale));
    this.panelH = Phaser.Math.Clamp(maxLogicalH, 360, 660);
    const halfH = this.panelH / 2;

    this.panelContainer.setPosition(m.width / 2, m.height / 2).setScale(this.fitScale);
    this.panelBg.clear().fillStyle(NEON_PALETTE.surface, 0.98).fillRoundedRect(-PANEL_W / 2, -halfH, PANEL_W, this.panelH, 18);
    this.panelBg.lineStyle(3, NEON_PALETTE.cyan, 0.95).strokeRoundedRect(-PANEL_W / 2, -halfH, PANEL_W, this.panelH, 18);

    this.titleText.setY(-halfH + 34);
    this.cryptoText.setY(-halfH + 34);
    this.equippedText.setY(-halfH + 68);
    this.closeBtn.setPosition(0, halfH - 36);

    this.viewTop = -halfH + 88;
    const viewBottom = halfH - 68;
    this.viewH = Math.max(140, viewBottom - this.viewTop);
    this.maxScroll = Math.max(0, CONTENT_H - this.viewH);

    const maskW = (PANEL_W - 24) * this.fitScale;
    const maskH = this.viewH * this.fitScale;
    const maskX = m.width / 2 - maskW / 2;
    const maskY = m.height / 2 + this.viewTop * this.fitScale;
    this.maskGfx.clear().fillStyle(0xffffff, 1).fillRect(maskX, maskY, maskW, maskH);
    this.setScroll(this.scrollY);
  }

  public open(): void { this.scrollY = 0; this.refresh(); this.layout(getUiMetrics(this.scene)); this.container.setVisible(true); }
  public close(): void { this.dragStartY = null; this.container.setVisible(false); }
  public destroy(): void {
    this.scene.input.off('pointermove', this.onMove);
    this.scene.input.off('pointerup', this.onUp);
    this.scene.input.off('wheel', this.onWheel);
    this.maskGfx.destroy();
    this.container.destroy();
  }

  private setScroll(next: number): void {
    this.scrollY = Phaser.Math.Clamp(next, 0, this.maxScroll);
    this.gridContainer.setY(this.viewTop - this.scrollY);
    this.scrollTrack.clear();
    if (this.maxScroll <= 0) { return; }
    const trackX = PANEL_W / 2 - 14;
    this.scrollTrack.fillStyle(0x162238, 0.9).fillRoundedRect(trackX, this.viewTop, 6, this.viewH, 3);
    const thumbH = Math.max(36, (this.viewH * this.viewH) / CONTENT_H);
    const thumbY = this.viewTop + (this.scrollY / this.maxScroll) * (this.viewH - thumbH);
    this.scrollTrack.fillStyle(NEON_PALETTE.cyan, 0.85).fillRoundedRect(trackX, thumbY, 6, thumbH, 3);
  }

  private createCard(scene: Phaser.Scene, id: SkillId, x: number, y: number): CardHandle {
    const def = ALL_RANGE_SKILLS[id];
    const card = scene.add.container(x, y);
    const bg = scene.add.graphics();
    const colorHex = `#${def.color.toString(16).padStart(6, '0')}`;

    const title = scene.add.text(0, -82, def.name, { fontFamily: 'monospace', fontSize: '17px', fontStyle: 'bold', color: colorHex }).setOrigin(0.5);
    const cd = scene.add.text(0, -60, `COOLDOWN: ${def.cooldownSec}s`, { fontFamily: 'monospace', fontSize: '12px', fontStyle: 'bold', color: '#9bb2d4' }).setOrigin(0.5);
    const desc = scene.add.text(0, -14, def.desc, {
      fontFamily: 'monospace', fontSize: '12px', color: '#e6f1ff', align: 'center', wordWrap: { width: CARD_W - 28 },
    }).setOrigin(0.5);
    const statusText = scene.add.text(0, 38, '', { fontFamily: 'monospace', fontSize: '12px', fontStyle: 'bold', color: '#00ff88' }).setOrigin(0.5);

    const btnContainer = scene.add.container(0, 76);
    const btnBg = scene.add.graphics();
    const btnText = scene.add.text(0, 0, '', { fontFamily: 'monospace', fontSize: '14px', fontStyle: 'bold', color: '#ffffff' }).setOrigin(0.5);
    btnContainer.add([btnBg, btnText]).setSize(236, 38).setInteractive({ useHandCursor: true });
    btnContainer.on('pointerdown', (p: Phaser.Input.Pointer) => { this.dragStartY = p.y; this.dragStartScroll = this.scrollY; this.dragged = false; });
    btnContainer.on('pointerup', () => { if (!this.dragged) { this.handleAction(id); } });

    card.add([bg, title, cd, desc, statusText, btnContainer]).setSize(CARD_W, CARD_H).setInteractive();
    card.on('pointerdown', (p: Phaser.Input.Pointer) => { this.dragStartY = p.y; this.dragStartScroll = this.scrollY; this.dragged = false; });
    this.gridContainer.add(card);
    return { id, bg, btnBg, btnText, btnContainer, statusText };
  }

  private createCloseButton(scene: Phaser.Scene): Phaser.GameObjects.Container {
    const btn = scene.add.container(0, 0);
    const bg = scene.add.graphics();
    bg.fillStyle(NEON_PALETTE.surface, 1).fillRoundedRect(-110, -21, 220, 42, 11);
    bg.lineStyle(2, NEON_PALETTE.red, 0.9).strokeRoundedRect(-110, -21, 220, 42, 11);
    const txt = scene.add.text(0, 0, 'CERRAR', { fontFamily: 'monospace', fontSize: '16px', fontStyle: 'bold', color: '#ff2a4b' }).setOrigin(0.5);
    btn.add([bg, txt]).setSize(220, 42).setInteractive({ useHandCursor: true });
    btn.on('pointerdown', () => { soundFX.playBuild(); this.close(); });
    return btn;
  }

  private handleAction(id: SkillId): void {
    soundFX.unlock();
    const meta = SaveManager.getMeta();
    if (!meta.unlockedSkills.includes(id)) {
      if (SaveManager.unlockSkill(id)) { soundFX.playUpgrade(); } else { soundFX.playAlarm(); }
    } else {
      SaveManager.toggleEquipSkill(id); soundFX.playBuild();
    }
    this.refresh(); this.onMetaChanged();
  }

  public refresh(): void {
    const meta = SaveManager.getMeta();
    this.cryptoText.setText(`CRIPTOS: ${formatNetNumber(meta.cryptos)} CRY`);
    this.equippedText.setText(`EQUIPADAS PARA PARTIDA: ${meta.equippedSkills.length}/2`);

    for (const c of this.cards) {
      const def = ALL_RANGE_SKILLS[c.id];
      const unlocked = meta.unlockedSkills.includes(c.id);
      const equipped = meta.equippedSkills.includes(c.id);
      const canBuy = meta.cryptos >= def.costCryptos;
      const canEquip = unlocked && (equipped || meta.equippedSkills.length < 2);

      c.bg.clear().fillStyle(NEON_PALETTE.background, 0.92).fillRoundedRect(-CARD_W / 2, -CARD_H / 2, CARD_W, CARD_H, 13);
      c.bg.lineStyle(2.5, equipped ? NEON_PALETTE.green : unlocked ? def.color : 0x45546e, 0.95).strokeRoundedRect(-CARD_W / 2, -CARD_H / 2, CARD_W, CARD_H, 13);
      c.statusText.setText(equipped ? '★ ACTIVA EN PARTIDA' : unlocked ? 'DESBLOQUEADA' : `BLOQUEADA · ${formatNetNumber(def.costCryptos)} CRY`)
        .setColor(equipped ? '#00ff88' : unlocked ? '#9bb2d4' : '#ffe600');

      const btnColor = !unlocked ? (canBuy ? NEON_PALETTE.yellow : 0x556075) : equipped ? NEON_PALETTE.red : canEquip ? NEON_PALETTE.green : 0x556075;
      const enabled = unlocked ? canEquip : canBuy;
      c.btnBg.clear().fillStyle(NEON_PALETTE.surface, 1).fillRoundedRect(-118, -19, 236, 38, 9);
      c.btnBg.lineStyle(2, btnColor, enabled ? 1 : 0.45).strokeRoundedRect(-118, -19, 236, 38, 9);
      c.btnText.setText(!unlocked ? 'DESBLOQUEAR' : equipped ? 'DESEQUIPAR' : 'EQUIPAR').setColor(enabled ? '#ffffff' : '#7a869a');
      c.btnContainer.setAlpha(enabled ? 1 : 0.55);
      if (c.btnContainer.input) { c.btnContainer.input.enabled = enabled; }
    }
  }
}
