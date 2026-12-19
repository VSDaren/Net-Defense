import Phaser from 'phaser';
import { NEON_PALETTE, TOWER_CONFIGS, type TowerType } from '../../config/gameConfig.ts';
import { markUiInputConsumed } from '../../scenes/sceneEvents.ts';
import { soundFX } from '../../utils/SoundFX.ts';
import { SPRITE_KEYS, SpriteFactory, type EnemySpriteKey, type TowerSpriteKey } from '../../utils/SpriteFactory.ts';
import { getUiMetrics, type UiMetrics } from '../HudWidgets.ts';
import { getSynergiesForTower, type SynergyRecipe } from './CodexData.ts';

const PANEL_W = 980; const PANEL_H = 560;
const SIM_X = 236; const SIM_Y = -28; const SIM_W = 452; const SIM_H = 324;
const SIM_LEFT = -SIM_W / 2 + 14; const SIM_RIGHT = SIM_W / 2 - 14;
const TRACK_Y = 78; const TOWER_Y_OFF = 26; const RANGE_SCALE = 0.44;
const TOWER_KEY: Record<TowerType, TowerSpriteKey> = {
  firewall: 'FIREWALL', sandbox: 'SANDBOX', antivirus: 'ANTIVIRUS', emp: 'EMP',
  tesla: 'TESLA', honeypot: 'HONEYPOT', railgun: 'RAILGUN', nanite: 'NANITE', scanner: 'SCANNER',
};
const DRONE_KEYS: readonly EnemySpriteKey[] = ['DDOS', 'ENCRYPTED', 'RANSOMWARE'];

interface SimTower {
  readonly type: TowerType; readonly x: number; readonly y: number; readonly isPrimary: boolean;
  readonly range: number; readonly cooldownMax: number; cooldown: number;
  readonly turret: Phaser.GameObjects.Image;
}
interface SimDrone {
  x: number; hp: number; maxHp: number; speed: number; slowMs: number; empMs: number; ampFlashMs: number;
  readonly sprite: Phaser.GameObjects.Image;
}
interface SimShot {
  kind: 'bolt' | 'laser' | 'emp' | 'chain' | 'cloud'; x: number; y: number; tx: number; ty: number;
  color: number; life: number; maxLife: number; amped: boolean;
}

export class SynergySimulatorModal {
  private readonly scene: Phaser.Scene;
  private readonly root: Phaser.GameObjects.Container;
  private readonly backdrop: Phaser.GameObjects.Rectangle;
  private readonly panel: Phaser.GameObjects.Container;
  private readonly headerText: Phaser.GameObjects.Text;
  private readonly descText: Phaser.GameObjects.Text;
  private readonly listRoot: Phaser.GameObjects.Container;
  private readonly simRoot: Phaser.GameObjects.Container;
  private readonly simBoundsRect: Phaser.GameObjects.Rectangle;
  private readonly simClipLayer: Phaser.GameObjects.Container;
  private readonly simMaskGfx: Phaser.GameObjects.Graphics;
  private readonly simStaticGfx: Phaser.GameObjects.Graphics;
  private readonly simDynGfx: Phaser.GameObjects.Graphics;
  private readonly simEntityLayer: Phaser.GameObjects.Container;
  private readonly simTag: Phaser.GameObjects.Text;
  private readonly loopTimer: Phaser.Time.TimerEvent;
  private recipes: readonly SynergyRecipe[] = []; private selectedIdx = 0; private simTime = 0;
  private simTowers: SimTower[] = []; private simDrones: SimDrone[] = []; private simShots: SimShot[] = [];

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
    SpriteFactory.ensureTextures(scene);
    const m = getUiMetrics(scene);
    this.root = scene.add.container(0, 0).setDepth(42).setVisible(false);
    this.backdrop = scene.add.rectangle(m.width / 2, m.height / 2, m.width, m.height, 0x03060d, 0.86).setInteractive();
    this.backdrop.on('pointerdown', (p: Phaser.Input.Pointer, _x: number, _y: number, ev: Phaser.Types.Input.EventData) => { markUiInputConsumed(p); ev.stopPropagation(); });
    this.panel = scene.add.container(m.width / 2, m.height / 2);
    const bg = scene.add.graphics();
    bg.fillStyle(NEON_PALETTE.surface, 0.99).fillRoundedRect(-PANEL_W / 2, -PANEL_H / 2, PANEL_W, PANEL_H, 16);
    bg.lineStyle(3, NEON_PALETTE.yellow, 0.95).strokeRoundedRect(-PANEL_W / 2, -PANEL_H / 2, PANEL_W, PANEL_H, 16);
    this.headerText = scene.add.text(-456, -244, '', { fontFamily: 'monospace', fontSize: '21px', fontStyle: 'bold', color: '#ffe600' }).setOrigin(0, 0.5);
    const closeBtn = scene.add.container(416, -244); const cBg = scene.add.graphics();
    cBg.fillStyle(NEON_PALETTE.background, 1).fillRoundedRect(-58, -18, 116, 36, 9).lineStyle(2, NEON_PALETTE.red, 0.95).strokeRoundedRect(-58, -18, 116, 36, 9);
    const cTxt = scene.add.text(0, 0, 'CERRAR X', { fontFamily: 'monospace', fontSize: '14px', fontStyle: 'bold', color: '#ff2a4b' }).setOrigin(0.5);
    closeBtn.add([cBg, cTxt]).setSize(116, 36).setInteractive({ useHandCursor: true });
    closeBtn.on('pointerdown', (p: Phaser.Input.Pointer, _x: number, _y: number, ev: Phaser.Types.Input.EventData) => { markUiInputConsumed(p); ev.stopPropagation(); soundFX.playBuild(); this.close(); });

    this.listRoot = scene.add.container(-244, 18); this.simRoot = scene.add.container(SIM_X, SIM_Y);
    this.simBoundsRect = scene.add.rectangle(0, 0, SIM_W - 4, SIM_H - 4, 0x000000, 0);
    this.simStaticGfx = scene.add.graphics(); this.simClipLayer = scene.add.container(0, 0);
    this.simMaskGfx = scene.make.graphics({ x: 0, y: 0 }, false); this.simClipLayer.setMask(this.simMaskGfx.createGeometryMask());
    this.simDynGfx = scene.add.graphics(); this.simEntityLayer = scene.add.container(0, 0);
    this.simClipLayer.add([this.simDynGfx, this.simEntityLayer]);
    this.simTag = scene.add.text(0, -SIM_H / 2 + 16, '', { fontFamily: 'monospace', fontSize: '12px', fontStyle: 'bold', color: '#00f0ff', stroke: '#040812', strokeThickness: 3 }).setOrigin(0.5);
    this.simRoot.add([this.simBoundsRect, this.simStaticGfx, this.simClipLayer, this.simTag]);
    this.descText = scene.add.text(SIM_X, 192, '', { fontFamily: 'monospace', fontSize: '12px', color: '#d7e8ff', align: 'center', wordWrap: { width: SIM_W - 12 } }).setOrigin(0.5);

    this.panel.add([bg, this.headerText, closeBtn, this.listRoot, this.simRoot, this.descText]);
    this.root.add([this.backdrop, this.panel]);
    this.loopTimer = scene.time.addEvent({ delay: 33, loop: true, paused: true, callback: () => this.stepSim(33) });
    this.layout(m);
  }

  public get isOpen(): boolean { return this.root.visible; }

  public layout(m: UiMetrics): void {
    this.backdrop.setPosition(m.width / 2, m.height / 2).setSize(m.width, m.height);
    const fit = Math.min(m.uiScale, (m.width - m.safeX * 2) / (PANEL_W + 24), (m.height - 24) / (PANEL_H + 20));
    this.panel.setPosition(m.width / 2, m.height / 2).setScale(fit);
    const b = this.simBoundsRect.getBounds();
    this.simMaskGfx.clear().fillStyle(0xffffff, 1).fillRect(b.x, b.y, b.width, b.height);
  }

  public open(towerType: TowerType): void {
    this.recipes = getSynergiesForTower(towerType);
    this.selectedIdx = 0;
    this.headerText.setText(`SINERGIAS IN-RANGE · ${TOWER_CONFIGS[towerType].label.toUpperCase()}`);
    this.rebuildList();
    this.loadSimulation(this.recipes[0]);
    this.layout(getUiMetrics(this.scene));
    this.root.setVisible(true);
    this.loopTimer.paused = false;
  }

  public close(): void { this.loopTimer.paused = true; this.root.setVisible(false); }
  public destroy(): void { this.loopTimer.remove(false); this.simMaskGfx.destroy(); this.root.destroy(); }

  private rebuildList(): void {
    this.listRoot.removeAll(true);
    const cardW = 432; const cardH = 104;
    this.recipes.forEach((rec, idx) => {
      const cy = (idx - 1.5) * 114;
      const active = idx === this.selectedIdx;
      const item = this.scene.add.container(0, cy);
      const g = this.scene.add.graphics();
      g.fillStyle(active ? 0x102038 : NEON_PALETTE.background, 0.95).fillRoundedRect(-cardW / 2, -cardH / 2, cardW, cardH, 11);
      g.lineStyle(active ? 2.8 : 1.6, active ? rec.linkColor : 0x354866, 0.95).strokeRoundedRect(-cardW / 2, -cardH / 2, cardW, cardH, 11);
      const cHex = `#${rec.linkColor.toString(16).padStart(6, '0')}`;
      const t1 = this.scene.add.text(-cardW / 2 + 14, -30, rec.title, { fontFamily: 'monospace', fontSize: '12px', fontStyle: 'bold', color: cHex }).setOrigin(0, 0.5);
      const t2 = this.scene.add.text(cardW / 2 - 14, -30, rec.radiusLabel, { fontFamily: 'monospace', fontSize: '10px', fontStyle: 'bold', color: '#9ab4d4' }).setOrigin(1, 0.5);
      const t3 = this.scene.add.text(-cardW / 2 + 14, -2, `NODOS: ${rec.requiredLabel}`, { fontFamily: 'monospace', fontSize: '11px', color: '#d7e6fa', wordWrap: { width: cardW - 28 } }).setOrigin(0, 0.5);
      const t4 = this.scene.add.text(-cardW / 2 + 14, 26, `BONO: ${rec.bonusSummary}`, { fontFamily: 'monospace', fontSize: '11px', fontStyle: 'bold', color: '#00ff88', wordWrap: { width: cardW - 28 } }).setOrigin(0, 0.5);
      item.add([g, t1, t2, t3, t4]).setSize(cardW, cardH).setInteractive({ useHandCursor: true });
      item.on('pointerdown', (p: Phaser.Input.Pointer, _x: number, _y: number, ev: Phaser.Types.Input.EventData) => {
        markUiInputConsumed(p); ev.stopPropagation();
        if (this.selectedIdx !== idx) {
          soundFX.playBuild(); this.selectedIdx = idx; this.rebuildList(); this.loadSimulation(rec);
        }
      });
      this.listRoot.add(item);
    });
  }

  private loadSimulation(rec: SynergyRecipe): void {
    this.simTime = 0; this.simTowers = []; this.simDrones = []; this.simShots = [];
    this.simEntityLayer.removeAll(true);
    this.descText.setText(rec.description);
    const cHex = `#${rec.linkColor.toString(16).padStart(6, '0')}`;
    this.simTag.setText(`SIMULACIÓN EN VIVO · ${rec.bonusSummary}`).setColor(cHex);

    const hw = SIM_W / 2; const hh = SIM_H / 2;
    const sg = this.simStaticGfx;
    sg.clear().fillStyle(0x050913, 0.98).fillRoundedRect(-hw, -hh, SIM_W, SIM_H, 12);
    sg.lineStyle(1, NEON_PALETTE.gridLine, 0.5);
    for (let x = -hw + 28; x < hw; x += 28) { sg.lineBetween(x, -hh + 2, x, hh - 2); }
    for (let y = -hh + 28; y < hh; y += 28) { sg.lineBetween(-hw + 2, y, hw - 2, y); }
    sg.lineStyle(10, 0x11223d, 0.9).lineBetween(-hw + 18, TRACK_Y, hw - 18, TRACK_Y);
    sg.lineStyle(2, NEON_PALETTE.cyan, 0.75).lineBetween(-hw + 18, TRACK_Y, hw - 18, TRACK_Y);
    if (rec.simKind === 'BASTION') {
      sg.fillStyle(NEON_PALETTE.green, 0.22).fillCircle(hw - 30, TRACK_Y, 18);
      sg.lineStyle(2, NEON_PALETTE.green, 0.95).strokeCircle(hw - 30, TRACK_Y, 18);
    }
    sg.lineStyle(2, rec.linkColor, 0.9).strokeRoundedRect(-hw, -hh, SIM_W, SIM_H, 12);

    for (const n of rec.nodes) {
      const ty = n.y + TOWER_Y_OFF;
      const cfg = TOWER_CONFIGS[n.type];
      const { baseKey, turretKey } = SpriteFactory.resolveTowerTextures(this.scene, TOWER_KEY[n.type], cfg.color);
      const base = SpriteFactory.applyHiResSize(this.scene.add.image(n.x, ty, baseKey), baseKey, 0.78);
      const turret = SpriteFactory.applyHiResSize(this.scene.add.image(n.x, ty, turretKey), turretKey, 0.78);
      this.simEntityLayer.add([base, turret]);
      const rangeMult = rec.simKind === 'BASTION' && n.isPrimary ? 1.18 : 1;
      const fireMult = (rec.simKind === 'MESH' || rec.simKind === 'BASTION') ? 1.15 : 1;
      this.simTowers.push({
        type: n.type, x: n.x, y: ty, isPrimary: Boolean(n.isPrimary),
        range: cfg.range * RANGE_SCALE * rangeMult, cooldownMax: cfg.cooldownMs / fireMult, cooldown: 120, turret,
      });
    }

    for (let i = 0; i < 3; i += 1) {
      const sx = Phaser.Math.Clamp(SIM_LEFT + i * 52, SIM_LEFT, SIM_RIGHT);
      const ek = SPRITE_KEYS.enemy(DRONE_KEYS[i]);
      const sprite = SpriteFactory.applyHiResSize(this.scene.add.image(sx, TRACK_Y, ek), ek, 0.82);
      this.simEntityLayer.add(sprite);
      const maxHp = 120 + i * 55;
      this.simDrones.push({ x: sx, hp: maxHp, maxHp, speed: 68 - i * 8, slowMs: 0, empMs: 0, ampFlashMs: 0, sprite });
    }
    this.stepSim(16);
  }

  private clampRadius(x: number, y: number, r: number): number {
    return Math.max(8, Math.min(r, SIM_W / 2 - Math.abs(x) - 6, SIM_H / 2 - Math.abs(y) - 6));
  }

  private stepSim(dt: number): void {
    const rec = this.recipes[this.selectedIdx];
    if (!rec) { return; }
    this.simTime += dt;
    const g = this.simDynGfx; g.clear();
    const pulse = 0.5 + 0.5 * Math.sin(this.simTime * 0.007);

    for (const d of this.simDrones) {
      d.slowMs = Math.max(0, d.slowMs - dt); d.empMs = Math.max(0, d.empMs - dt); d.ampFlashMs = Math.max(0, d.ampFlashMs - dt);
      const spd = d.speed * (d.slowMs > 0 ? 0.5 : 1);
      d.x += (spd * dt) / 1000;
      if (d.x >= SIM_RIGHT || d.hp <= 0) { d.x = SIM_LEFT; d.hp = d.maxHp; d.slowMs = 0; d.empMs = 0; d.ampFlashMs = 0; }
      d.x = Phaser.Math.Clamp(d.x, SIM_LEFT, SIM_RIGHT);
      d.sprite.setPosition(d.x, TRACK_Y);
    }

    for (const t of this.simTowers) {
      const drawR = this.clampRadius(t.x, t.y, t.range);
      if (t.isPrimary) {
        g.fillStyle(rec.linkColor, 0.05).fillCircle(t.x, t.y, drawR);
        g.lineStyle(1.6, rec.linkColor, 0.4 + 0.3 * pulse).strokeCircle(t.x, t.y, drawR);
      }
      t.cooldown = Math.max(0, t.cooldown - dt);
      const inRange = this.simDrones.filter((d) => Math.hypot(d.x - t.x, TRACK_Y - t.y) <= t.range);
      if (t.type === 'sandbox' || t.type === 'honeypot') {
        t.turret.rotation += dt * 0.0018;
        g.lineStyle(1.5, TOWER_CONFIGS[t.type].color, 0.4).strokeCircle(t.x, t.y, drawR);
        inRange.forEach((d) => { d.slowMs = 260; if (t.cooldown <= 0) { d.hp -= 4; } });
        if (t.cooldown <= 0) { t.cooldown = t.cooldownMax; }
      } else if (t.type === 'emp') {
        t.turret.rotation -= dt * 0.002;
        if (t.cooldown <= 0 && inRange.length > 0) {
          t.cooldown = t.cooldownMax;
          inRange.forEach((d) => { d.hp -= 28; d.empMs = 1800; });
          this.simShots.push({ kind: 'emp', x: t.x, y: t.y, tx: t.x, ty: t.y, color: NEON_PALETTE.magenta, life: 280, maxLife: 280, amped: false });
        }
      } else if (inRange.length > 0) {
        const target = inRange.reduce((a, b) => (b.x > a.x ? b : a));
        t.turret.rotation = Math.atan2(TRACK_Y - t.y, target.x - t.x);
        if (t.cooldown <= 0) {
          t.cooldown = t.cooldownMax;
          const amped = (rec.simKind === 'RELAY_SLOW' || rec.simKind === 'RELAY_EMP') && (target.slowMs > 0 || target.empMs > 0);
          if (t.type === 'tesla') {
            inRange.slice(0, 3).forEach((d) => { d.hp -= 18 * (amped ? 1.2 : 1); if (amped) { d.ampFlashMs = 220; } });
            this.simShots.push({ kind: 'chain', x: t.x, y: t.y, tx: target.x, ty: TRACK_Y, color: 0x38b6ff, life: 190, maxLife: 190, amped });
          } else if (t.type === 'nanite') {
            inRange.forEach((d) => { d.hp -= 16; d.slowMs = Math.max(d.slowMs, 350); });
            this.simShots.push({ kind: 'cloud', x: target.x, y: TRACK_Y, tx: target.x, ty: TRACK_Y, color: 0x7cff00, life: 600, maxLife: 600, amped: false });
          } else {
            const baseDmg = t.type === 'railgun' ? 68 : t.type === 'antivirus' ? 56 : 16;
            if (t.type === 'railgun') { inRange.forEach((d) => { d.hp -= baseDmg * (amped ? 1.2 : 1); if (amped) { d.ampFlashMs = 220; } }); }
            else { target.hp -= baseDmg * (amped ? 1.2 : 1); if (amped) { target.ampFlashMs = 220; } }
            this.simShots.push({
              kind: t.type === 'antivirus' || t.type === 'railgun' ? 'laser' : 'bolt', x: t.x, y: t.y, tx: target.x, ty: TRACK_Y,
              color: TOWER_CONFIGS[t.type].color, life: 180, maxLife: 180, amped,
            });
          }
        }
      }
    }

    for (let i = 0; i < this.simTowers.length; i += 1) {
      for (let j = i + 1; j < this.simTowers.length; j += 1) {
        const a = this.simTowers[i]; const b = this.simTowers[j];
        g.lineStyle(1.8, rec.linkColor, 0.35 + 0.45 * pulse).lineBetween(a.x, a.y, b.x, b.y);
        const k = ((this.simTime * 0.0014) + i * 0.33) % 1;
        g.fillStyle(rec.linkColor, 0.98).fillCircle(a.x + (b.x - a.x) * k, a.y + (b.y - a.y) * k, 3);
      }
    }

    this.simShots = this.simShots.filter((s) => s.life > 0);
    for (const s of this.simShots) {
      s.life = Math.max(0, s.life - dt);
      const p = 1 - s.life / s.maxLife;
      if (s.kind === 'emp') { g.lineStyle(2.5, s.color, 1 - p).strokeCircle(s.x, s.y, this.clampRadius(s.x, s.y, 14 + p * 84)); }
      else if (s.kind === 'cloud') { const cr = this.clampRadius(s.x, s.y, 28); g.fillStyle(s.color, 0.16 * (1 - p)).fillCircle(s.x, s.y, cr).lineStyle(1.8, s.color, 0.8 * (1 - p)).strokeCircle(s.x, s.y, cr); }
      else if (s.kind === 'chain') { g.lineStyle(2.5, s.amped ? NEON_PALETTE.yellow : s.color, 1 - p).lineBetween(s.x, s.y, s.tx, s.ty).lineBetween(s.tx, s.ty, Math.max(SIM_LEFT, s.tx - 46), s.ty); }
      else if (s.kind === 'laser') { g.lineStyle(3, s.amped ? NEON_PALETTE.yellow : s.color, 1 - p).lineBetween(s.x, s.y, s.tx, s.ty); }
      else { const bx = s.x + (s.tx - s.x) * p; const by = s.y + (s.ty - s.y) * p; g.fillStyle(s.amped ? NEON_PALETTE.yellow : s.color, 1).fillCircle(bx, by, 3.5); }
    }

    for (const d of this.simDrones) {
      if (d.slowMs > 0) { g.lineStyle(1.8, NEON_PALETTE.green, 0.85).strokeCircle(d.x, TRACK_Y, 15); }
      if (d.empMs > 0) { g.lineStyle(1.8, NEON_PALETTE.magenta, 0.9).strokeCircle(d.x, TRACK_Y, 18); }
      if (d.ampFlashMs > 0) { g.lineStyle(2.2, NEON_PALETTE.yellow, 0.95).strokeCircle(d.x, TRACK_Y, 21); }
      const ratio = Phaser.Math.Clamp(d.hp / d.maxHp, 0, 1);
      g.fillStyle(0x050811, 0.9).fillRect(d.x - 13, TRACK_Y - 22, 26, 4);
      g.fillStyle(d.ampFlashMs > 0 ? NEON_PALETTE.yellow : NEON_PALETTE.red, 1).fillRect(d.x - 13, TRACK_Y - 22, 26 * ratio, 4);
    }
  }
}
