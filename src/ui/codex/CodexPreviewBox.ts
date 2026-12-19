import Phaser from 'phaser';
import { NEON_PALETTE } from '../../config/gameConfig.ts';
import { SPRITE_KEYS, SpriteFactory } from '../../utils/SpriteFactory.ts';
import type { CodexEntry } from './CodexData.ts';

export class CodexPreviewBox {
  public readonly container: Phaser.GameObjects.Container;
  private readonly scene: Phaser.Scene;
  private readonly w: number;
  private readonly h: number;
  private readonly bgGfx: Phaser.GameObjects.Graphics;
  private readonly fxGfx: Phaser.GameObjects.Graphics;
  private readonly scanGfx: Phaser.GameObjects.Graphics;
  private readonly spriteRoot: Phaser.GameObjects.Container;
  private baseImg: Phaser.GameObjects.Image | null = null;
  private turretImg: Phaser.GameObjects.Image | null = null;
  private entry: CodexEntry | null = null;
  private phase = 0;

  constructor(scene: Phaser.Scene, x: number, y: number, w: number, h: number) {
    this.scene = scene;
    this.w = w;
    this.h = h;
    SpriteFactory.ensureTextures(scene);
    this.container = scene.add.container(x, y);
    this.bgGfx = scene.add.graphics();
    this.fxGfx = scene.add.graphics();
    this.spriteRoot = scene.add.container(0, 0);
    this.scanGfx = scene.add.graphics();
    this.container.add([this.bgGfx, this.fxGfx, this.spriteRoot, this.scanGfx]);
  }

  public setEntry(entry: CodexEntry): void {
    this.entry = entry;
    this.phase = 0;
    this.spriteRoot.removeAll(true);
    this.baseImg = null;
    this.turretImg = null;
    this.drawBackdrop(entry.color);

    if (entry.spriteKind === 'TOWER' && entry.towerSprite) {
      const { baseKey, turretKey } = SpriteFactory.resolveTowerTextures(this.scene, entry.towerSprite, entry.color);
      this.baseImg = SpriteFactory.applyHiResSize(this.scene.add.image(0, 0, baseKey), baseKey, entry.previewScale);
      this.turretImg = SpriteFactory.applyHiResSize(this.scene.add.image(0, 0, turretKey), turretKey, entry.previewScale);
      this.spriteRoot.add([this.baseImg, this.turretImg]);
    } else if (entry.spriteKind === 'ENEMY' && entry.enemySprite) {
      const ek = SPRITE_KEYS.enemy(entry.enemySprite);
      this.baseImg = SpriteFactory.applyHiResSize(this.scene.add.image(0, 0, ek), ek, entry.previewScale);
      this.spriteRoot.add(this.baseImg);
    } else if (entry.spriteKind === 'BOSS' && entry.bossSprite) {
      const bk = SPRITE_KEYS.boss(entry.bossSprite);
      this.baseImg = SpriteFactory.applyHiResSize(this.scene.add.image(0, 0, bk), bk, entry.previewScale);
      this.spriteRoot.add(this.baseImg);
    }
    this.step(16);
  }

  public step(deltaMs: number): void {
    const e = this.entry;
    if (!e) { return; }
    this.phase += deltaMs * 0.003;
    const pulse = 0.5 + 0.5 * Math.sin(this.phase * 1.4);
    const halfW = this.w / 2;
    const halfH = this.h / 2;

    const scanY = -halfH + 8 + ((this.phase * 22) % (this.h - 16));
    this.scanGfx.clear().lineStyle(1.5, e.color, 0.26).lineBetween(-halfW + 6, scanY, halfW - 6, scanY);

    const g = this.fxGfx;
    g.clear();
    if (e.spriteKind === 'TOWER') {
      if (this.turretImg) {
        this.turretImg.rotation = e.id === 'sandbox' ? this.phase * 0.6 : e.id === 'emp' ? -this.phase * 0.75 : Math.sin(this.phase * 0.85) * 0.8;
      }
      const r = 46 + pulse * 10;
      g.fillStyle(e.color, 0.08 + 0.05 * pulse).fillCircle(0, 0, 52);
      g.lineStyle(2, e.color, 0.35 + 0.35 * pulse).strokeCircle(0, 0, r);
      if (e.id === 'firewall' || e.id === 'antivirus') {
        const ang = this.turretImg?.rotation ?? 0;
        g.lineStyle(e.id === 'antivirus' ? 3 : 2, e.color, 0.5 + 0.4 * pulse)
          .lineBetween(Math.cos(ang) * 24, Math.sin(ang) * 24, Math.cos(ang) * 68, Math.sin(ang) * 68);
      }
    } else if (e.spriteKind === 'ENEMY') {
      if (this.baseImg) {
        this.baseImg.rotation = Math.sin(this.phase * 0.9) * 0.35;
        this.baseImg.y = Math.sin(this.phase * 1.6) * 4;
        this.baseImg.setAlpha(e.id === 'zero_day' ? 0.55 + 0.45 * pulse : 1);
      }
      g.lineStyle(2, e.color, 0.3 + 0.35 * pulse).strokeCircle(0, this.baseImg?.y ?? 0, 34 + pulse * 6);
      if (e.id === 'encrypted') {
        g.lineStyle(2.5, NEON_PALETTE.white, 0.85).strokeCircle(0, this.baseImg?.y ?? 0, 32);
      }
    } else {
      if (this.baseImg) {
        this.baseImg.rotation += deltaMs * 0.0007;
        this.baseImg.setAlpha(e.id === 'zero_day_phantom' ? 0.5 + 0.5 * pulse : 1);
      }
      g.fillStyle(e.color, 0.1 + 0.06 * pulse).fillCircle(0, 0, 56);
      g.lineStyle(3, e.color, 0.45 + 0.4 * pulse).strokeCircle(0, 0, 54 + pulse * 8);
      for (let i = 0; i < 4; i += 1) {
        const a = this.phase * 0.9 + (Math.PI / 2) * i;
        g.lineStyle(2.5, NEON_PALETTE.white, 0.75).beginPath().arc(0, 0, 46, a, a + 0.7, false).strokePath();
      }
      if (e.id === 'emp_juggernaut') {
        const pts = Array.from({ length: 6 }, (_, i) => {
          const a = (Math.PI / 3) * i - Math.PI / 6;
          return new Phaser.Math.Vector2(Math.cos(a) * 58, Math.sin(a) * 58);
        });
        g.lineStyle(2.2, NEON_PALETTE.cyan, 0.9).strokePoints(pts, true, true);
      }
    }
  }

  private drawBackdrop(accent: number): void {
    const halfW = this.w / 2;
    const halfH = this.h / 2;
    const g = this.bgGfx;
    g.clear().fillStyle(0x060b16, 0.96).fillRoundedRect(-halfW, -halfH, this.w, this.h, 12);
    g.lineStyle(1, NEON_PALETTE.gridLine, 0.55);
    for (let x = -halfW + 24; x < halfW; x += 24) { g.lineBetween(x, -halfH + 2, x, halfH - 2); }
    for (let y = -halfH + 24; y < halfH; y += 24) { g.lineBetween(-halfW + 2, y, halfW - 2, y); }
    g.lineStyle(2, accent, 0.85).strokeRoundedRect(-halfW, -halfH, this.w, this.h, 12);
  }
}
