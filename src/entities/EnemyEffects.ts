import Phaser from 'phaser';
import { NEON_PALETTE, TOWER_CONFIGS, type EnemyType, type TowerType } from '../config/gameConfig.ts';
import { spawnFloatingText } from '../utils/VfxHelper.ts';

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
