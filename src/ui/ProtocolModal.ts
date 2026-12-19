import Phaser from 'phaser';
import { NEON_PALETTE } from '../config/gameConfig.ts';
import type { ProtocolCard, RunModifiers } from '../config/protocolCards.ts';
import { markUiInputConsumed } from '../scenes/sceneEvents.ts';
import { formatNetNumber } from '../utils/FormatNumber.ts';
import type { UiMetrics } from './HudWidgets.ts';

const CATEGORY_META: Record<ProtocolCard['category'], { label: string; color: number; hex: string }> = {
  COMBATE: { label: 'COMBATE', color: NEON_PALETTE.cyan, hex: '#00f0ff' },
  RED_ECONOMIA: { label: 'RED / ECONOMÍA', color: NEON_PALETTE.green, hex: '#00ff88' },
  OVERCLOCK_INESTABLE: { label: 'OVERCLOCK INESTABLE', color: NEON_PALETTE.orange, hex: '#ff9d00' },
};

export function createProtocolDraftModal(
  scene: Phaser.Scene,
  phase: number,
  cards: readonly ProtocolCard[],
  onChoose: (card: ProtocolCard) => void,
  reroll?: { readonly cost: number; readonly cpu: number; readonly onReroll: () => void },
): Phaser.GameObjects.Container {
  const root = scene.add.container(0, 0).setDepth(36);
  const backdrop = scene.add.rectangle(0, 0, 1280, 800, 0x04070e, 0.84).setInteractive();
  backdrop.setName('backdrop');
  backdrop.on('pointerdown', (p: Phaser.Input.Pointer, _x: number, _y: number, ev: Phaser.Types.Input.EventData) => {
    markUiInputConsumed(p);
    ev.stopPropagation();
  });

  const panel = scene.add.container(640, 400);
  panel.setName('panel');

  const panelW = 1040;
  const panelH = 520;
  const bg = scene.add.graphics();
  bg.fillStyle(NEON_PALETTE.background, 0.97).fillRoundedRect(-panelW / 2, -panelH / 2, panelW, panelH, 18);
  bg.lineStyle(3, NEON_PALETTE.cyan, 0.9).strokeRoundedRect(-panelW / 2, -panelH / 2, panelW, panelH, 18);

  const title = scene.add.text(0, -216, `SELECCIÓN DE PROTOCOLO — FASE ${phase}`, {
    fontFamily: 'monospace', fontSize: '26px', fontStyle: 'bold', color: '#00f0ff',
  }).setOrigin(0.5);
  const subtitle = scene.add.text(0, -182, 'Elige 1 protocolo. Los 2 descartados mutarán a los enemigos.', {
    fontFamily: 'monospace', fontSize: '14px', color: '#b7c7e0',
  }).setOrigin(0.5);

  panel.add([bg, title, subtitle]);

  const cardW = 304;
  const cardH = 340;
  const spacing = 328;

  cards.slice(0, 3).forEach((card, idx) => {
    const cx = (idx - 1) * spacing;
    const cy = 28;
    const cat = CATEGORY_META[card.category];
    const ctn = scene.add.container(cx, cy);
    const cBg = scene.add.graphics();

    const drawCard = (hover: boolean): void => {
      cBg.clear();
      cBg.fillStyle(NEON_PALETTE.surface, hover ? 1 : 0.95).fillRoundedRect(-cardW / 2, -cardH / 2, cardW, cardH, 14);
      cBg.lineStyle(hover ? 3 : 2, cat.color, hover ? 1 : 0.82).strokeRoundedRect(-cardW / 2, -cardH / 2, cardW, cardH, 14);
      cBg.fillStyle(0x071b29, 0.92).fillRoundedRect(-cardW / 2 + 14, -70, cardW - 28, 102, 10);
      cBg.lineStyle(1.5, NEON_PALETTE.cyan, 0.55).strokeRoundedRect(-cardW / 2 + 14, -70, cardW - 28, 102, 10);
      cBg.fillStyle(0x220812, 0.92).fillRoundedRect(-cardW / 2 + 14, 46, cardW - 28, 102, 10);
      cBg.lineStyle(1.5, NEON_PALETTE.crimson, 0.65).strokeRoundedRect(-cardW / 2 + 14, 46, cardW - 28, 102, 10);
    };
    drawCard(false);

    const catTxt = scene.add.text(0, -142, cat.label, {
      fontFamily: 'monospace', fontSize: '12px', fontStyle: 'bold', color: cat.hex,
    }).setOrigin(0.5);
    const nameTxt = scene.add.text(0, -110, card.name.toUpperCase(), {
      fontFamily: 'monospace', fontSize: '18px', fontStyle: 'bold', color: '#ffffff',
      align: 'center', wordWrap: { width: cardW - 26 },
    }).setOrigin(0.5);

    const pHead = scene.add.text(0, -50, 'SI ELIGES:', {
      fontFamily: 'monospace', fontSize: '12px', fontStyle: 'bold', color: '#00f0ff',
    }).setOrigin(0.5);
    const pBody = scene.add.text(0, -16, card.playerDesc, {
      fontFamily: 'monospace', fontSize: '14px', fontStyle: 'bold', color: '#d8fbff',
      align: 'center', wordWrap: { width: cardW - 44 },
    }).setOrigin(0.5);

    const eHead = scene.add.text(0, 66, 'SI DESCARTAS (ENEMIGOS):', {
      fontFamily: 'monospace', fontSize: '11px', fontStyle: 'bold', color: '#ff3860',
    }).setOrigin(0.5);
    const eBody = scene.add.text(0, 100, card.enemyDesc, {
      fontFamily: 'monospace', fontSize: '14px', fontStyle: 'bold', color: '#ffd5dd',
      align: 'center', wordWrap: { width: cardW - 44 },
    }).setOrigin(0.5);

    ctn.add([cBg, catTxt, nameTxt, pHead, pBody, eHead, eBody]).setSize(cardW, cardH).setInteractive({ useHandCursor: true });
    ctn.on('pointerover', () => drawCard(true));
    ctn.on('pointerout', () => drawCard(false));
    ctn.on('pointerdown', (p: Phaser.Input.Pointer, _x: number, _y: number, ev: Phaser.Types.Input.EventData) => {
      markUiInputConsumed(p);
      ev.stopPropagation();
      onChoose(card);
    });
    panel.add(ctn);
  });

  if (reroll) {
    const can = reroll.cpu >= reroll.cost;
    const col = can ? NEON_PALETTE.yellow : 0x556075;
    const btn = scene.add.container(0, 230);
    const bBg = scene.add.graphics();
    bBg.fillStyle(NEON_PALETTE.surface, 1).fillRoundedRect(-190, -20, 380, 40, 10);
    bBg.lineStyle(2, col, can ? 0.95 : 0.5).strokeRoundedRect(-190, -20, 380, 40, 10);
    const bTxt = scene.add.text(0, 0, `[ REROLL PROTOCOLOS - ${formatNetNumber(reroll.cost)} CPU ]`, {
      fontFamily: 'monospace', fontSize: '15px', fontStyle: 'bold', color: `#${col.toString(16).padStart(6, '0')}`,
    }).setOrigin(0.5);
    btn.add([bBg, bTxt]).setSize(380, 40).setAlpha(can ? 1 : 0.6);
    if (can) {
      btn.setInteractive({ useHandCursor: true });
      btn.on('pointerdown', (p: Phaser.Input.Pointer, _x: number, _y: number, ev: Phaser.Types.Input.EventData) => {
        markUiInputConsumed(p);
        ev.stopPropagation();
        reroll.onReroll();
      });
    }
    panel.add(btn);
  }

  root.add([backdrop, panel]);
  return root;
}

export function createModsSummaryModal(
  scene: Phaser.Scene,
  mods: RunModifiers,
  onClose: () => void,
): Phaser.GameObjects.Container {
  const root = scene.add.container(0, 0).setDepth(35);
  const backdrop = scene.add.rectangle(0, 0, 1280, 800, 0x04070e, 0.78).setInteractive();
  backdrop.setName('backdrop');
  backdrop.on('pointerdown', (p: Phaser.Input.Pointer, _x: number, _y: number, ev: Phaser.Types.Input.EventData) => {
    markUiInputConsumed(p);
    ev.stopPropagation();
    onClose();
  });

  const panel = scene.add.container(640, 400);
  panel.setName('panel');
  const w = 860;
  const h = 470;

  const bg = scene.add.graphics();
  bg.fillStyle(NEON_PALETTE.background, 0.97).fillRoundedRect(-w / 2, -h / 2, w, h, 16);
  bg.lineStyle(2.5, NEON_PALETTE.cyan, 0.9).strokeRoundedRect(-w / 2, -h / 2, w, h, 16);
  bg.lineStyle(1.5, 0x263858, 0.9).lineBetween(0, -145, 0, 155);

  const title = scene.add.text(0, -196, 'PROTOCOLOS Y MUTACIONES ACTIVAS', {
    fontFamily: 'monospace', fontSize: '22px', fontStyle: 'bold', color: '#00f0ff',
  }).setOrigin(0.5);

  const pct = (v: number): string => `${v >= 1 ? '+' : ''}${Math.round((v - 1) * 100)}%`;
  const flatPct = (v: number): string => `${Math.round(v * 100)}%`;
  const p = mods.player;
  const e = mods.enemy;

  const playerLines = [
    `Daño Torres: ${pct(p.towerDamage)}`,
    `Cadencia: ${pct(p.fireRate)}   Rango: ${pct(p.range)}`,
    `Crítico x2: ${flatPct(p.critChance)}   Splash: +${Math.round(p.splashRadius)}px`,
    `Slow Duración: ${pct(p.slowDuration)}`,
    `Daño Escudos: ${pct(p.shieldDamage)}   Daño Boss: ${pct(p.bossDamage)}`,
    `Costo Torres: ${pct(p.costMult)}   CD Skills: ${pct(p.skillCdMult)}`,
    `CPU/Baja: ${pct(p.cpuKillMult)}   Criptos: ${pct(p.cryptoMult)}`,
    `Daño Core: ${pct(p.coreDamageTakenMult)}   Regen/Ola: +${p.waveRepair}%`,
    `Resistencia EMP: ${flatPct(p.empResist)}`,
  ].join('\n');

  const enemyLines = [
    `HP Base: ${pct(e.hpMult)}   HP Jefes: ${pct(e.bossHpMult)}`,
    `Velocidad: ${pct(e.speedMult)}   Armadura: ${flatPct(e.armor)}`,
    `Escudos: ${pct(e.shieldMult)}   Evasión: ${flatPct(e.evasion)}`,
    `Regen/s: ${flatPct(e.regenPerSec)}   Res. Slow: ${flatPct(e.slowResist)}`,
    `Cantidad Spawn: ${pct(e.spawnCountMult)}`,
    `Vel. Spawn: ${pct(e.spawnRateMult)}`,
    `Daño al Core: ${pct(e.coreDamageMult)}`,
    `Penalización CPU: -${flatPct(e.cpuDropPenalty)}`,
  ].join('\n');

  const pHead = scene.add.text(-215, -145, 'BUFFS DEL JUGADOR', {
    fontFamily: 'monospace', fontSize: '16px', fontStyle: 'bold', color: '#00f0ff',
  }).setOrigin(0.5);
  const pText = scene.add.text(-395, -110, playerLines, {
    fontFamily: 'monospace', fontSize: '14px', color: '#d7f9ff', lineSpacing: 9,
  }).setOrigin(0, 0);

  const eHead = scene.add.text(215, -145, 'MUTACIONES ENEMIGAS', {
    fontFamily: 'monospace', fontSize: '16px', fontStyle: 'bold', color: '#ff3860',
  }).setOrigin(0.5);
  const eText = scene.add.text(30, -110, enemyLines, {
    fontFamily: 'monospace', fontSize: '14px', color: '#ffd4de', lineSpacing: 9,
  }).setOrigin(0, 0);

  const closeBtn = scene.add.container(0, 192);
  const cBg = scene.add.graphics();
  cBg.fillStyle(NEON_PALETTE.surface, 1).fillRoundedRect(-90, -20, 180, 40, 10);
  cBg.lineStyle(2, NEON_PALETTE.cyan, 0.95).strokeRoundedRect(-90, -20, 180, 40, 10);
  const cTxt = scene.add.text(0, 0, 'CERRAR', {
    fontFamily: 'monospace', fontSize: '16px', fontStyle: 'bold', color: '#00f0ff',
  }).setOrigin(0.5);
  closeBtn.add([cBg, cTxt]).setSize(180, 40).setInteractive({ useHandCursor: true });
  closeBtn.on('pointerdown', (p: Phaser.Input.Pointer, _x: number, _y: number, ev: Phaser.Types.Input.EventData) => {
    markUiInputConsumed(p);
    ev.stopPropagation();
    onClose();
  });

  panel.add([bg, title, pHead, pText, eHead, eText, closeBtn]);
  root.add([backdrop, panel]);
  return root;
}

export function layoutProtocolModal(modal: Phaser.GameObjects.Container | null, m: UiMetrics, panelW = 1040, panelH = 520): void {
  if (!modal) { return; }
  const backdrop = modal.getByName('backdrop') as Phaser.GameObjects.Rectangle | undefined;
  const panel = modal.getByName('panel') as Phaser.GameObjects.Container | undefined;
  if (backdrop) {
    backdrop.setPosition(m.width / 2, m.height / 2).setSize(m.width, m.height);
  }
  if (panel) {
    const scale = Math.min(m.uiScale, (m.width - m.safeX * 2) / panelW, (m.height - 32) / panelH);
    panel.setPosition(m.width / 2, m.height / 2).setScale(scale);
  }
}
