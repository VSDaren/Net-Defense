import Phaser from 'phaser';
import { ALL_RANGE_SKILLS, NEON_PALETTE, SKILL_ORDER, type SkillId } from '../config/gameConfig.ts';
import { SaveManager } from '../utils/SaveManager.ts';
import { formatNetNumber } from '../utils/FormatNumber.ts';
import { soundFX } from '../utils/SoundFX.ts';
import { getUiMetrics, type UiMetrics } from './HudWidgets.ts';
import { ViewportClip } from './ViewportClip.ts';

interface CardHandle {
  readonly id: SkillId;
  readonly bg: Phaser.GameObjects.Graphics;
  readonly btnBg: Phaser.GameObjects.Graphics;
  readonly btnText: Phaser.GameObjects.Text;
  readonly btnContainer: Phaser.GameObjects.Container;
  readonly statusText: Phaser.GameObjects.Text;
}

const PANEL_W = 1040;
const PANEL_H = 540;
const CARD_W = 292;
const CARD_H = 264;
const CARD_GAP = 22;
const SIDE_PAD = 28;
const CONTENT_W = SKILL_ORDER.length * CARD_W + (SKILL_ORDER.length - 1) * CARD_GAP;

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
  private readonly hintText: Phaser.GameObjects.Text;
  private readonly stripContainer: Phaser.GameObjects.Container;
  private readonly clip: ViewportClip;
  private readonly closeBtn: Phaser.GameObjects.Container;
  private readonly cards: CardHandle[] = [];
  private readonly onMetaChanged: () => void;
  private readonly onWheel: (_p: Phaser.Input.Pointer, _gos: unknown[], dx: number, dy: number) => void;
  private readonly onMove: (p: Phaser.Input.Pointer) => void;
  private readonly onUp: () => void;
  private fitScale = 1;
  private viewLeft = -(PANEL_W / 2 - SIDE_PAD);
  private viewW = PANEL_W - SIDE_PAD * 2;
  private clipScreenRect = { left: 0, right: 1280 };
  private scrollX = 0;
  private maxScroll = 0;
  private dragStartX: number | null = null;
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

    this.titleText = scene.add.text(-PANEL_W / 2 + 28, 0, 'CIBER-ARSENAL • ATAQUES ALL-RANGE', {
      fontFamily: 'monospace', fontSize: '20px', fontStyle: 'bold', color: '#00f0ff',
    }).setOrigin(0, 0.5);
    this.equippedText = scene.add.text(105, 0, '', {
      fontFamily: 'monospace', fontSize: '13px', fontStyle: 'bold', color: '#00ff88',
    }).setOrigin(0.5);
    this.cryptoText = scene.add.text(PANEL_W / 2 - 28, 0, '', {
      fontFamily: 'monospace', fontSize: '16px', fontStyle: 'bold', color: '#ffe600',
    }).setOrigin(1, 0.5);

    this.hintText = scene.add.text(0, 0, '◀ ARRASTRA O USA LA RUEDA PARA DESPLAZAR ▶', {
      fontFamily: 'monospace', fontSize: '11px', fontStyle: 'bold', color: '#7fa1cc',
    }).setOrigin(0.5);

    this.stripContainer = scene.add.container(0, 0);
    this.clip = new ViewportClip(scene, this.stripContainer);

    SKILL_ORDER.forEach((id, idx) => {
      const cx = CARD_W / 2 + idx * (CARD_W + CARD_GAP);
      this.cards.push(this.createCard(scene, id, cx, 0));
    });

    this.closeBtn = this.createCloseButton(scene);
    this.panelContainer.add([
      this.panelBg, this.stripContainer, this.scrollTrack,
      this.titleText, this.equippedText, this.cryptoText,
      this.hintText, this.closeBtn,
    ]);
    this.container.add([this.backdrop, this.panelContainer]);

    this.backdrop.on('pointerdown', (p: Phaser.Input.Pointer) => {
      this.dragStartX = p.x; this.dragStartScroll = this.scrollX; this.dragged = false;
    });
    this.onMove = (p: Phaser.Input.Pointer): void => {
      if (!this.container.visible || this.dragStartX === null || !p.isDown) { return; }
      const dx = p.x - this.dragStartX;
      if (Math.abs(dx) > 8) { this.dragged = true; }
      if (this.maxScroll > 0) { this.setScroll(this.dragStartScroll - dx / this.fitScale); }
    };
    this.onUp = (): void => { this.dragStartX = null; };
    this.onWheel = (_p, _gos, dx, dy): void => {
      if (!this.container.visible || this.maxScroll <= 0) { return; }
      const delta = Math.abs(dx) > Math.abs(dy) ? dx : dy;
      this.setScroll(this.scrollX + delta * 0.85);
    };
    scene.input.on('pointermove', this.onMove);
    scene.input.on('pointerup', this.onUp);
    scene.input.on('pointerupoutside', this.onUp);
    scene.input.on('wheel', this.onWheel);

    this.layout(m);
    this.refresh();
  }

  public layout(m: UiMetrics): void {
    this.backdrop.setPosition(m.width / 2, m.height / 2).setSize(m.width, m.height);
    this.fitScale = Math.min(m.uiScale, (m.width - m.safeX * 2) / (PANEL_W + 24), (m.height - 24) / (PANEL_H + 24));
    const halfH = PANEL_H / 2;

    this.panelContainer.setPosition(m.width / 2, m.height / 2).setScale(this.fitScale);
    this.panelBg.clear().fillStyle(NEON_PALETTE.surface, 0.98).fillRoundedRect(-PANEL_W / 2, -halfH, PANEL_W, PANEL_H, 18);
    this.panelBg.lineStyle(3, NEON_PALETTE.cyan, 0.95).strokeRoundedRect(-PANEL_W / 2, -halfH, PANEL_W, PANEL_H, 18);

    // Header band (top 72px) and Footer band (bottom 78px), with scroll track cleanly above footer
    const headerBottom = -halfH + 72;
    const footerTop = halfH - 78;
    this.panelBg.lineStyle(1.5, NEON_PALETTE.cyan, 0.35)
      .lineBetween(-PANEL_W / 2 + 20, headerBottom, PANEL_W / 2 - 20, headerBottom)
      .lineBetween(-PANEL_W / 2 + 20, footerTop, PANEL_W / 2 - 20, footerTop);

    const headerMidY = -halfH + 36;
    this.titleText.setY(headerMidY);
    this.equippedText.setY(headerMidY);
    this.cryptoText.setY(headerMidY);

    const stripCenterY = -halfH + 72 + 16 + CARD_H / 2;
    this.stripContainer.setY(stripCenterY);
    this.hintText.setY(footerTop - 32);
    this.closeBtn.setPosition(0, halfH - 39);

    this.viewLeft = -(PANEL_W / 2 - SIDE_PAD);
    this.viewW = PANEL_W - SIDE_PAD * 2;
    this.maxScroll = Math.max(0, CONTENT_W - this.viewW);

    const maskW = this.viewW * this.fitScale;
    const maskH = (CARD_H + 14) * this.fitScale;
    const maskX = m.width / 2 + this.viewLeft * this.fitScale;
    const maskY = m.height / 2 + (stripCenterY - (CARD_H + 14) / 2) * this.fitScale;
    this.clipScreenRect = { left: maskX, right: maskX + maskW };
    this.clip.setRect(maskX, maskY, maskW, maskH);
    this.setScroll(this.scrollX);
  }

  public open(): void {
    this.scrollX = 0;
    this.refresh();
    this.layout(getUiMetrics(this.scene));
    this.container.setVisible(true);
  }

  public close(): void {
    this.dragStartX = null;
    this.container.setVisible(false);
  }

  public destroy(): void {
    this.scene.input.off('pointermove', this.onMove);
    this.scene.input.off('pointerup', this.onUp);
    this.scene.input.off('pointerupoutside', this.onUp);
    this.scene.input.off('wheel', this.onWheel);
    this.clip.destroy();
    this.container.destroy();
  }

  private setScroll(next: number): void {
    this.scrollX = Phaser.Math.Clamp(next, 0, this.maxScroll);
    this.stripContainer.setX(this.viewLeft - this.scrollX);
    // Culling de seguridad: tarjetas totalmente fuera del viewport no se renderizan ni reciben input
    this.stripContainer.list.forEach((child, idx) => {
      const left = idx * (CARD_W + CARD_GAP) - this.scrollX;
      (child as Phaser.GameObjects.Container).setVisible(left + CARD_W > -4 && left < this.viewW + 4);
    });
    this.scrollTrack.clear();
    if (this.maxScroll <= 0) { return; }
    const trackY = PANEL_H / 2 - 96;
    this.scrollTrack.fillStyle(0x162238, 0.92).fillRoundedRect(this.viewLeft, trackY, this.viewW, 7, 3.5);
    const thumbW = Math.max(54, (this.viewW * this.viewW) / CONTENT_W);
    const thumbX = this.viewLeft + (this.scrollX / this.maxScroll) * (this.viewW - thumbW);
    this.scrollTrack.fillStyle(NEON_PALETTE.cyan, 0.9).fillRoundedRect(thumbX, trackY, thumbW, 7, 3.5);
  }

  private createCard(scene: Phaser.Scene, id: SkillId, x: number, y: number): CardHandle {
    const def = ALL_RANGE_SKILLS[id];
    const card = scene.add.container(x, y);
    const bg = scene.add.graphics();
    const colorHex = `#${def.color.toString(16).padStart(6, '0')}`;

    const title = scene.add.text(0, -100, def.name, { fontFamily: 'monospace', fontSize: '16px', fontStyle: 'bold', color: colorHex, align: 'center', wordWrap: { width: CARD_W - 24 } }).setOrigin(0.5);
    const cd = scene.add.text(0, -72, `COOLDOWN: ${def.cooldownSec}s`, { fontFamily: 'monospace', fontSize: '12px', fontStyle: 'bold', color: '#9bb2d4' }).setOrigin(0.5);
    const desc = scene.add.text(0, -12, def.desc, { fontFamily: 'monospace', fontSize: '12px', color: '#e6f1ff', align: 'center', wordWrap: { width: CARD_W - 30 } }).setOrigin(0.5);
    const statusText = scene.add.text(0, 50, '', { fontFamily: 'monospace', fontSize: '12px', fontStyle: 'bold', color: '#00ff88' }).setOrigin(0.5);

    const btnContainer = scene.add.container(0, 92);
    const btnBg = scene.add.graphics();
    const btnText = scene.add.text(0, 0, '', { fontFamily: 'monospace', fontSize: '14px', fontStyle: 'bold', color: '#ffffff' }).setOrigin(0.5);
    btnContainer.add([btnBg, btnText]).setSize(228, 38).setInteractive({ useHandCursor: true });
    btnContainer.on('pointerdown', (p: Phaser.Input.Pointer) => { this.dragStartX = p.x; this.dragStartScroll = this.scrollX; this.dragged = false; });
    btnContainer.on('pointerup', (p: Phaser.Input.Pointer) => {
      if (!this.dragged && p.x >= this.clipScreenRect.left && p.x <= this.clipScreenRect.right) { this.handleAction(id); }
    });

    card.add([bg, title, cd, desc, statusText, btnContainer]).setSize(CARD_W, CARD_H).setInteractive();
    card.on('pointerdown', (p: Phaser.Input.Pointer) => { this.dragStartX = p.x; this.dragStartScroll = this.scrollX; this.dragged = false; });
    this.stripContainer.add(card);
    return { id, bg, btnBg, btnText, btnContainer, statusText };
  }

  private createCloseButton(scene: Phaser.Scene): Phaser.GameObjects.Container {
    const btn = scene.add.container(0, 0);
    const bg = scene.add.graphics();
    bg.fillStyle(NEON_PALETTE.surface, 1).fillRoundedRect(-116, -21, 232, 42, 11);
    bg.lineStyle(2, NEON_PALETTE.red, 0.95).strokeRoundedRect(-116, -21, 232, 42, 11);
    const txt = scene.add.text(0, 0, 'CERRAR', { fontFamily: 'monospace', fontSize: '16px', fontStyle: 'bold', color: '#ff2a4b' }).setOrigin(0.5);
    btn.add([bg, txt]).setSize(232, 42).setInteractive({ useHandCursor: true });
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
    this.equippedText.setText(`EQUIPADAS: ${meta.equippedSkills.length}/2`);
    for (const c of this.cards) {
      const def = ALL_RANGE_SKILLS[c.id];
      const unlocked = meta.unlockedSkills.includes(c.id);
      const equipped = meta.equippedSkills.includes(c.id);
      const canBuy = meta.cryptos >= def.costCryptos;
      const canEquip = unlocked && (equipped || meta.equippedSkills.length < 2);
      c.bg.clear().fillStyle(NEON_PALETTE.background, 0.94).fillRoundedRect(-CARD_W / 2, -CARD_H / 2, CARD_W, CARD_H, 13);
      c.bg.lineStyle(2.5, equipped ? NEON_PALETTE.green : unlocked ? def.color : 0x45546e, 0.95).strokeRoundedRect(-CARD_W / 2, -CARD_H / 2, CARD_W, CARD_H, 13);
      c.statusText.setText(equipped ? '★ ACTIVA EN PARTIDA' : unlocked ? 'DESBLOQUEADA' : `BLOQUEADA · ${formatNetNumber(def.costCryptos)} CRY`)
        .setColor(equipped ? '#00ff88' : unlocked ? '#9bb2d4' : '#ffe600');
      const btnColor = !unlocked ? (canBuy ? NEON_PALETTE.yellow : 0x556075) : equipped ? NEON_PALETTE.red : canEquip ? NEON_PALETTE.green : 0x556075;
      const enabled = unlocked ? canEquip : canBuy;
      c.btnBg.clear().fillStyle(NEON_PALETTE.surface, 1).fillRoundedRect(-114, -19, 228, 38, 9);
      c.btnBg.lineStyle(2, btnColor, enabled ? 1 : 0.45).strokeRoundedRect(-114, -19, 228, 38, 9);
      c.btnText.setText(!unlocked ? 'DESBLOQUEAR' : equipped ? 'DESEQUIPAR' : 'EQUIPAR').setColor(enabled ? '#ffffff' : '#7a869a');
      c.btnContainer.setAlpha(enabled ? 1 : 0.55);
      if (c.btnContainer.input) { c.btnContainer.input.enabled = enabled; }
    }
  }
}
