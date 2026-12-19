import type { TowerType } from '../config/gameConfig.ts';

export const BASE_REROLL_COST = 300;
export const MAX_DIVERSITY_TYPES = 9;

export interface DiversityState {
  readonly uniqueTypes: number;
  readonly damageMult: number;
  readonly cpuMult: number;
  readonly counts: Partial<Record<TowerType, number>>;
}

export function getCpuRewardScale(wave: number): number {
  return wave <= 20 ? 1 : Math.max(0.28, 1 / (1 + (wave - 20) * 0.032));
}

export function getSignatureDamageMult(count: number): number {
  if (count <= 3) { return 1; }
  return Math.max(0.55, 1 - (count - 3) * 0.12);
}

export function computeTowerDiversity(
  towers: readonly { readonly active: boolean; readonly towerType: TowerType }[],
): DiversityState {
  const counts: Partial<Record<TowerType, number>> = {};
  for (const t of towers) {
    if (!t.active) { continue; }
    counts[t.towerType] = (counts[t.towerType] ?? 0) + 1;
  }
  const uniqueTypes = Object.keys(counts).length;
  return { uniqueTypes, damageMult: 1 + uniqueTypes * 0.03, cpuMult: 1 + uniqueTypes * 0.04, counts };
}

export class RunEconomy {
  public repairCount = 0;
  public rerollCount = 0;

  public reset(): void { this.repairCount = 0; this.rerollCount = 0; }
  public get repairCost(): number { return Math.round((250 * Math.pow(1.38, this.repairCount)) / 25) * 25; }
  public get repairPct(): number { return Math.max(3, 15 - Math.floor(this.repairCount / 3)); }
  public get rerollCost(): number { return BASE_REROLL_COST * Math.pow(2, this.rerollCount); }
}
