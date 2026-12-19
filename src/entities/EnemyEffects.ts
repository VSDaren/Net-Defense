import Phaser from 'phaser';
import { NEON_PALETTE, TOWER_CONFIGS, type EnemyType, type TowerType } from '../config/gameConfig.ts';
import { spawnFloatingText } from '../utils/VfxHelper.ts';

export function drawEnemyStatusRings(
  g: Phaser.GameObjects.Graphics,
  r: number,
  state: {
    readonly frozenTimer: number;
    readonly slowRemainingMs: number;
    readonly exploitMarkMs: number;
    readonly shieldHits: number;
    readonly fractureTelegraphMs: number;
    readonly effects: EnemyEffects;
    readonly status: {
      readonly mythicFragilityMs: number;
      readonly corruptPackagingMs: number;
      readonly transitShieldMs: number;
      readonly corruptBlessingMs: number;
      readonly corruptDawnStacks: number;
    };
  },
): void {
  g.clear();
  if (state.frozenTimer > 0) { g.lineStyle(3, NEON_PALETTE.magenta, 0.9).strokeCircle(0, 0, r + 9); }
  if (state.slowRemainingMs > 0) { g.lineStyle(2, NEON_PALETTE.green, 0.75).strokeCircle(0, 0, r + 6); }
  if (state.exploitMarkMs > 0) {
    const mr = r + 11;
    g.lineStyle(2, NEON_PALETTE.pink, 0.95).strokeCircle(0, 0, mr).lineBetween(-mr - 4, 0, -mr + 3, 0).lineBetween(mr - 3, 0, mr + 4, 0);
  }
  state.effects.drawOverlay(g, r);
  if (state.status.mythicFragilityMs > 0) { g.lineStyle(2.5, NEON_PALETTE.purple, 0.95).strokeCircle(0, 0, r + 10); }
  if (state.status.corruptPackagingMs > 0) { g.lineStyle(3.5, NEON_PALETTE.green, 0.92).strokeCircle(0, 0, r + 12); }
  if (state.status.transitShieldMs > 0) { g.lineStyle(2.5, NEON_PALETTE.purple, 0.85).strokeCircle(0, 0, r + 7); }
  if (state.status.corruptBlessingMs > 0 || state.status.corruptDawnStacks > 0) { g.lineStyle(2, NEON_PALETTE.crimson, 0.9).strokeCircle(0, 0, r + 5); }
  if (state.fractureTelegraphMs > 0) { g.lineStyle(3, NEON_PALETTE.orange, 0.95).strokeCircle(0, 0, r + 9); }
  if (state.shieldHits > 0) {
    g.lineStyle(5, NEON_PALETTE.cyan, 0.25).strokeCircle(0, 0, r + 8);
    g.lineStyle(1.5 + state.shieldHits * 0.6, NEON_PALETTE.white, 0.95).strokeCircle(0, 0, r + 8);
  }
}

export function drawEnemyHpBar(g: Phaser.GameObjects.Graphics, radius: number, hp: number, maxHp: number, color: number): void {
  const barWidth = Math.max(24, radius * 2.1);
  const yOffset = -radius - 14;
  const ratio = Phaser.Math.Clamp(hp / maxHp, 0, 1);
  g.clear().fillStyle(0x05070d, 0.9).fillRect(-barWidth / 2 - 1, yOffset - 1, barWidth + 2, 6);
  g.fillStyle(color, 1).fillRect(-barWidth / 2, yOffset, barWidth * ratio, 4);
}

export function updateSwarmerPacks(enemies: readonly { enemyType: EnemyType; isActiveTarget: boolean; x: number; y: number; setPackSpeedMult(m: number): void }[]): void {
  const swarmers = enemies.filter((e) => e.isActiveTarget && e.enemyType === 'botnet_swarmer');
  for (const s of swarmers) {
    let near = 0;
    for (const o of swarmers) { if (o !== s && Math.hypot(o.x - s.x, o.y - s.y) <= 95) { near += 1; } }
    s.setPackSpeedMult(1 + Math.min(0.6, near * 0.1));
  }
}

export class EnemyEffects {
  public vulnMs = 0;
  public corrodeStacks = 0;
  public corrodeMs = 0;
  public packSpeedMult = 1;
  public mimicType: TowerType | null = null;
  public mimicMs = 0;
  public stolenCpu = 0;
  private corrodeTickMs = 0;
  private drainMs = 0;

  public get isDebuffed(): boolean { return this.vulnMs > 0 || this.corrodeMs > 0; }
  public get damageTakenMult(): number { return this.vulnMs > 0 ? 1.25 : 1; }
  public get regenMult(): number { return this.corrodeMs > 0 ? 0.35 : 1; }
  public get minerRefundCpu(): number { return Math.round(this.stolenCpu * 1.5); }

  public applyVulnerability(ms: number): void { this.vulnMs = Math.max(this.vulnMs, ms); }

  public applyCorrosion(ms: number): void {
    this.corrodeStacks = Math.min(5, this.corrodeStacks + 1);
    this.corrodeMs = Math.max(this.corrodeMs, ms);
  }

  public onHitByTower(
    enemyType: EnemyType, source: TowerType | undefined, sprite: Phaser.GameObjects.Image,
    scene: Phaser.Scene, x: number, y: number,
  ): number {
    if (enemyType !== 'proxy_mimic' || !source) { return 1; }
    if (this.mimicMs > 0 && this.mimicType === source) { return 0.55; }
    this.mimicType = source;
    this.mimicMs = 4500;
    sprite.setTint(TOWER_CONFIGS[source].color);
    spawnFloatingText(scene, x, y - 22, 'ADAPT!', '#80ffea');
    return 1;
  }

  public update(
    delta: number, enemyType: EnemyType, sprite: Phaser.GameObjects.Image,
    onCorrodeTick: (dmg: number) => void, onDrainCpu?: (amount: number) => number,
  ): boolean {
    let statusDirty = false;
    if (this.vulnMs > 0) {
      this.vulnMs = Math.max(0, this.vulnMs - delta);
      if (this.vulnMs === 0) { statusDirty = true; }
    }
    if (this.corrodeMs > 0) {
      this.corrodeMs = Math.max(0, this.corrodeMs - delta);
      this.corrodeTickMs += delta;
      if (this.corrodeTickMs >= 500) {
        this.corrodeTickMs -= 500;
        onCorrodeTick(5 * this.corrodeStacks);
      }
      if (this.corrodeMs === 0) { this.corrodeStacks = 0; statusDirty = true; }
    }
    if (this.mimicMs > 0) {
      this.mimicMs = Math.max(0, this.mimicMs - delta);
      if (this.mimicMs === 0) { this.mimicType = null; sprite.clearTint(); }
    }
    if (enemyType === 'cryptominer' && onDrainCpu) {
      this.drainMs += delta;
      if (this.drainMs >= 1500) {
        this.drainMs -= 1500;
        const stolen = onDrainCpu(6);
        if (stolen > 0) { this.stolenCpu += stolen; }
      }
    }
    return statusDirty;
  }

  public drawOverlay(g: Phaser.GameObjects.Graphics, r: number): void {
    if (this.vulnMs > 0) { g.lineStyle(2, 0xffae00, 0.9).strokeCircle(0, 0, r + 4); }
    if (this.corrodeMs > 0) { g.lineStyle(2, NEON_PALETTE.lime, 0.9).strokeCircle(0, 0, r + 13); }
  }
}
