import Phaser from 'phaser';
import { ENEMY_CONFIGS, NEON_PALETTE, TOWER_CONFIGS } from '../config/gameConfig.ts';
import { getUiMetrics } from '../ui/HudWidgets.ts';
import { soundFX } from '../utils/SoundFX.ts';
import { SPRITE_KEYS, SpriteFactory, type BossSpriteKey, type EnemySpriteKey, type TowerSpriteKey } from '../utils/SpriteFactory.ts';

interface SheetCell {
  readonly category: 'BOSS' | 'ENEMY' | 'TOWER' | 'VFX';
  readonly title: string;
  readonly sub: string;
  readonly color: number;
  readonly bossKey?: BossSpriteKey;
  readonly enemyKey?: EnemySpriteKey;
  readonly towerKey?: TowerSpriteKey;
  readonly stealthAlpha?: number;
  readonly vfxKind?: 'HYDRA_NORMAL' | 'HYDRA_CORRUPT' | 'WORM_THREADS' | 'SPYWARE_SCAN';
}

const SHEET_ITEMS: readonly SheetCell[] = [
  { category: 'BOSS', title: 'WORM (BOSS)', sub: '75/50/25% · INFESTAR', color: ENEMY_CONFIGS.worm_boss.color, bossKey: 'WORM_BOSS' },
  { category: 'BOSS', title: 'TROJAN (BOSS)', sub: '70/40% · CORRUPCIÓN', color: ENEMY_CONFIGS.trojan_boss.color, bossKey: 'TROJAN_BOSS' },
  { category: 'ENEMY', title: 'SPYWARE (FONDO)', sub: 'SIGILO 25s BORRADO', color: ENEMY_CONFIGS.spyware.color, enemyKey: 'SPYWARE', stealthAlpha: 0.36 },
  { category: 'ENEMY', title: 'SPYWARE (REVELADO)', sub: 'ALTO CONTRASTE', color: ENEMY_CONFIGS.spyware.color, enemyKey: 'SPYWARE' },
  { category: 'ENEMY', title: 'COMMON VIRUS', sub: 'INSECTO RUTA BASE', color: ENEMY_CONFIGS.common_virus.color, enemyKey: 'COMMON_VIRUS' },
  { category: 'ENEMY', title: 'DoS pkg', sub: 'CUBO + FRACTURA 0.6s', color: ENEMY_CONFIGS.dos_pkg.color, enemyKey: 'DOS_PKG' },
  { category: 'ENEMY', title: 'DoS (DIVIDIDO)', sub: 'DOC · 5% CORE · NO-SPLIT', color: ENEMY_CONFIGS.dos.color, enemyKey: 'DOS' },
  { category: 'TOWER', title: 'SCANNER REVEAL', sub: 'COUNTER · LVL ÚNICO', color: TOWER_CONFIGS.scanner.color, towerKey: 'SCANNER' },
  { category: 'VFX', title: 'HYDRA ATTACK', sub: 'FRAGILIDAD MÍTICA +45%', color: NEON_PALETTE.cyan, vfxKind: 'HYDRA_NORMAL' },
  { category: 'VFX', title: 'HYDRA CORRUPTA', sub: 'BENDICIÓN CORRUPTA', color: NEON_PALETTE.crimson, vfxKind: 'HYDRA_CORRUPT' },
  { category: 'VFX', title: 'HILOS WORM + SCAN', sub: 'TELEGRAFÍA / RETÍCULA', color: NEON_PALETTE.lime, vfxKind: 'WORM_THREADS' },
  { category: 'TOWER', title: 'FIREWALL', sub: 'TORRE BASE 3x HR', color: TOWER_CONFIGS.firewall.color, towerKey: 'FIREWALL' },
  { category: 'TOWER', title: 'SANDBOX', sub: 'SOPORTE SLOW', color: TOWER_CONFIGS.sandbox.color, towerKey: 'SANDBOX' },
  { category: 'TOWER', title: 'ANTIVIRUS', sub: 'LÁSER PESADO', color: TOWER_CONFIGS.antivirus.color, towerKey: 'ANTIVIRUS' },
  { category: 'TOWER', title: 'EMP', sub: 'PULSO ÁREA', color: TOWER_CONFIGS.emp.color, towerKey: 'EMP' },
  { category: 'TOWER', title: 'TESLA COIL', sub: 'ARCO CADENA', color: TOWER_CONFIGS.tesla.color, towerKey: 'TESLA' },
  { category: 'TOWER', title: 'HONEYPOT', sub: 'RESILIENCIA DEBUFF', color: TOWER_CONFIGS.honeypot.color, towerKey: 'HONEYPOT' },
  { category: 'TOWER', title: 'RAILGUN', sub: 'PERFORACIÓN', color: TOWER_CONFIGS.railgun.color, towerKey: 'RAILGUN' },
  { category: 'TOWER', title: 'NANITE SWARM', sub: 'CORROSIÓN', color: TOWER_CONFIGS.nanite.color, towerKey: 'NANITE' },
  { category: 'ENEMY', title: 'RANSOMWARE', sub: 'PESADO 3x HR', color: ENEMY_CONFIGS.ransomware.color, enemyKey: 'RANSOMWARE' },
  { category: 'ENEMY', title: 'ENCRYPTED', sub: '3 ESCUDOS', color: ENEMY_CONFIGS.encrypted.color, enemyKey: 'ENCRYPTED' },
  { category: 'ENEMY', title: 'ZERO-DAY', sub: 'EVASIVO', color: ENEMY_CONFIGS.zero_day.color, enemyKey: 'ZERO_DAY' },
  { category: 'BOSS', title: 'DDOS OVERLORD', sub: 'JEFE CLÁSICO 3x HR', color: NEON_PALETTE.orange, bossKey: 'DDOS_OVERLORD' },
  { category: 'BOSS', title: 'ROOTKIT HYDRA', sub: 'JEFE CLÁSICO 3x HR', color: NEON_PALETTE.green, bossKey: 'ROOTKIT_HYDRA' },
];

export class ContactSheetScene extends Phaser.Scene {
  private returnScene = 'MenuScene';
  private gridRoot!: Phaser.GameObjects.Container;
  private headerBg!: Phaser.GameObjects.Graphics;
  private backBtn!: Phaser.GameObjects.Container;
  private zoomBtn!: Phaser.GameObjects.Container;
  private zoomText!: Phaser.GameObjects.Text;
  private vfxSlots: Array<{ gfx: Phaser.GameObjects.Graphics; kind: NonNullable<SheetCell['vfxKind']> }> = [];
  private turrets: Phaser.GameObjects.Image[] = [];
  private scrollY = 0;
  private maxScroll = 0;
  private previewZoom = 1;
  private dragStartY: number | null = null;
  private dragStartScroll = 0;

  constructor() { super({ key: 'ContactSheetScene' }); }

  public init(data?: { returnScene?: string }): void {
    this.returnScene = data?.returnScene ?? 'MenuScene';
  }

  public create(): void {
    this.cameras.main.setBackgroundColor('#070b14');
    SpriteFactory.ensureTextures(this);
    this.vfxSlots = [];
    this.turrets = [];
    this.scrollY = 0;
    this.previewZoom = 1;

    this.gridRoot = this.add.container(0, 0);
    this.headerBg = this.add.graphics().setDepth(20);
    this.add.text(24, 28, 'DEBUG CONTACT SHEET · ESCALA REAL & 3x HI-RES (F9 / ESC PARA SALIR)', {
      fontFamily: 'monospace', fontSize: '16px', fontStyle: 'bold', color: '#00f0ff',
    }).setOrigin(0, 0.5).setDepth(21);

    this.zoomBtn = this.createHeaderBtn('ZOOM 1.0x', NEON_PALETTE.yellow, () => {
      this.previewZoom = this.previewZoom === 1 ? 1.65 : 1;
      this.zoomText.setText(`ZOOM ${this.previewZoom.toFixed(2)}x`);
      this.rebuildGrid();
    }, true);
    this.backBtn = this.createHeaderBtn('VOLVER [ESC]', NEON_PALETTE.red, () => this.exitSheet(), false);

    this.rebuildGrid();
    this.bindInputs();
  }

  public override update(time: number, delta: number): void {
    for (const t of this.turrets) { t.rotation += delta * 0.0012; }
    for (const slot of this.vfxSlots) { this.drawVfxPreview(slot.gfx, slot.kind, time); }
  }

  private createHeaderBtn(label: string, color: number, onTap: () => void, isZoom: boolean): Phaser.GameObjects.Container {
    const ctn = this.add.container(0, 28).setDepth(21);
    const bg = this.add.graphics();
    bg.fillStyle(NEON_PALETTE.surface, 0.96).fillRoundedRect(-74, -17, 148, 34, 8);
    bg.lineStyle(2, color, 0.95).strokeRoundedRect(-74, -17, 148, 34, 8);
    const txt = this.add.text(0, 0, label, {
      fontFamily: 'monospace', fontSize: '13px', fontStyle: 'bold', color: `#${color.toString(16).padStart(6, '0')}`,
    }).setOrigin(0.5);
    if (isZoom) { this.zoomText = txt; }
    ctn.add([bg, txt]).setSize(148, 34).setInteractive({ useHandCursor: true });
    ctn.on('pointerdown', () => { soundFX.playBuild(); onTap(); });
    return ctn;
  }

  private rebuildGrid(): void {
    this.gridRoot.removeAll(true);
    this.vfxSlots = [];
    this.turrets = [];

    const m = getUiMetrics(this);
    this.headerBg.clear().fillStyle(0x0b1222, 0.96).fillRect(0, 0, m.width, 56);
    this.headerBg.lineStyle(2, NEON_PALETTE.cyan, 0.65).lineBetween(0, 56, m.width, 56);
    this.backBtn.setPosition(m.width - 92, 28);
    this.zoomBtn.setPosition(m.width - 254, 28);

    const cellW = 216;
    const cellH = 178;
    const gap = 14;
    const cols = Math.max(2, Math.floor((m.width - 40) / (cellW + gap)));
    const totalW = cols * cellW + (cols - 1) * gap;
    const startX = Math.round((m.width - totalW) / 2 + cellW / 2);
    const startY = 82 + cellH / 2;

    SHEET_ITEMS.forEach((item, idx) => {
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const cx = startX + col * (cellW + gap);
      const cy = startY + row * (cellH + gap);
      this.gridRoot.add(this.buildCell(item, cx, cy, cellW, cellH));
    });

    const rows = Math.ceil(SHEET_ITEMS.length / cols);
    const contentH = 88 + rows * (cellH + gap) + 30;
    this.maxScroll = Math.max(0, contentH - m.height);
    this.setScroll(this.scrollY);
  }

  private buildCell(item: SheetCell, x: number, y: number, w: number, h: number): Phaser.GameObjects.Container {
    const cell = this.add.container(x, y);
    const bg = this.add.graphics();
    bg.fillStyle(0x0d1526, 0.96).fillRoundedRect(-w / 2, -h / 2, w, h, 10);
    bg.lineStyle(1, 0x1c2c4c, 0.7).lineBetween(-w / 2 + 12, -10, w / 2 - 12, -10).lineBetween(0, -h / 2 + 12, 0, h / 2 - 44);
    bg.lineStyle(2, item.color, 0.85).strokeRoundedRect(-w / 2, -h / 2, w, h, 10);
    cell.add(bg);

    const z = this.previewZoom;
    if (item.bossKey) {
      const key = SPRITE_KEYS.boss(item.bossKey);
      cell.add(SpriteFactory.applyHiResSize(this.add.image(0, -14, key), key, 0.95 * z));
    } else if (item.enemyKey) {
      const key = SPRITE_KEYS.enemy(item.enemyKey);
      const img = SpriteFactory.applyHiResSize(this.add.image(0, -14, key), key, 1 * z);
      if (item.stealthAlpha) { img.setAlpha(item.stealthAlpha); }
      cell.add(img);
    } else if (item.towerKey) {
      const { baseKey, turretKey } = SpriteFactory.resolveTowerTextures(this, item.towerKey, item.color);
      const base = SpriteFactory.applyHiResSize(this.add.image(0, -14, baseKey), baseKey, 1 * z);
      const turret = SpriteFactory.applyHiResSize(this.add.image(0, -14, turretKey), turretKey, 1 * z);
      this.turrets.push(turret);
      cell.add([base, turret]);
    } else if (item.vfxKind) {
      const vfx = this.add.graphics({ x: 0, y: -14 });
      this.vfxSlots.push({ gfx: vfx, kind: item.vfxKind });
      cell.add(vfx);
    }

    const cHex = `#${item.color.toString(16).padStart(6, '0')}`;
    cell.add([
      this.add.text(0, h / 2 - 30, item.title, { fontFamily: 'monospace', fontSize: '12px', fontStyle: 'bold', color: '#ffffff' }).setOrigin(0.5),
      this.add.text(0, h / 2 - 14, item.sub, { fontFamily: 'monospace', fontSize: '10px', fontStyle: 'bold', color: cHex }).setOrigin(0.5),
    ]);
    return cell;
  }

  private drawVfxPreview(g: Phaser.GameObjects.Graphics, kind: NonNullable<SheetCell['vfxKind']>, time: number): void {
    g.clear();
    const p = 0.5 + 0.5 * Math.sin(time * 0.006);
    const r = 42 * this.previewZoom;
    if (kind === 'HYDRA_NORMAL' || kind === 'HYDRA_CORRUPT') {
      const c1 = kind === 'HYDRA_NORMAL' ? NEON_PALETTE.cyan : NEON_PALETTE.crimson;
      const c2 = kind === 'HYDRA_NORMAL' ? NEON_PALETTE.purple : NEON_PALETTE.magenta;
      g.fillStyle(c2, 0.16).fillCircle(0, 0, r);
      const pts = Array.from({ length: 8 }, (_, i) => {
        const a = time * 0.001 + (i * Math.PI) / 4;
        return new Phaser.Math.Vector2(Math.cos(a) * r, Math.sin(a) * r);
      });
      g.lineStyle(2.2, c1, 0.9).strokePoints(pts, true, true);
      for (let i = 0; i < 4; i += 1) {
        const a = -time * 0.002 + (i * Math.PI) / 2;
        g.lineStyle(2.6, i % 2 === 0 ? c1 : c2, 0.9).beginPath().arc(0, 0, r * 0.62, a, a + 0.85, false).strokePath();
      }
      return;
    }
    // WORM_THREADS + Spyware reticle
    g.lineStyle(2.2, NEON_PALETTE.crimson, 0.9).strokeCircle(24, 0, 16 + p * 4);
    for (let i = -1; i <= 1; i += 1) {
      const my = i * 14 + Math.sin(time * 0.012 + i) * 6;
      g.lineStyle(2, NEON_PALETTE.lime, 0.9).beginPath().moveTo(-34, 0).lineTo(-6, my).lineTo(24, i * 12).strokePath();
    }
  }

  private setScroll(next: number): void {
    this.scrollY = Phaser.Math.Clamp(next, 0, this.maxScroll);
    this.gridRoot.setY(-this.scrollY);
  }

  private bindInputs(): void {
    const onWheel = (_p: Phaser.Input.Pointer, _gos: unknown[], _dx: number, dy: number): void => this.setScroll(this.scrollY + dy * 0.6);
    const onDown = (p: Phaser.Input.Pointer): void => { if (p.y > 56) { this.dragStartY = p.y; this.dragStartScroll = this.scrollY; } };
    const onMove = (p: Phaser.Input.Pointer): void => {
      if (this.dragStartY !== null && p.isDown) { this.setScroll(this.dragStartScroll - (p.y - this.dragStartY)); }
    };
    const onUp = (): void => { this.dragStartY = null; };
    const onResize = (): void => this.rebuildGrid();
    const onKey = (ev: KeyboardEvent): void => {
      if (ev.key === 'Escape' || ev.key === 'F9') { this.exitSheet(); }
    };
    this.input.on('wheel', onWheel);
    this.input.on('pointerdown', onDown);
    this.input.on('pointermove', onMove);
    this.input.on('pointerup', onUp);
    this.scale.on(Phaser.Scale.Events.RESIZE, onResize);
    this.input.keyboard?.on('keydown', onKey);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.input.off('wheel', onWheel); this.input.off('pointerdown', onDown);
      this.input.off('pointermove', onMove); this.input.off('pointerup', onUp);
      this.scale.off(Phaser.Scale.Events.RESIZE, onResize);
      this.input.keyboard?.off('keydown', onKey);
    });
  }

  private exitSheet(): void {
    if (this.returnScene === 'GameScene' && this.scene.isSleeping('GameScene')) {
      this.scene.stop();
      this.scene.wake('GameScene');
      this.scene.wake('UIScene');
      return;
    }
    this.scene.start('MenuScene');
  }
}
