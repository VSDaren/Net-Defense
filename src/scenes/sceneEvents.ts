import type { TowerType } from '../config/gameConfig.ts';
import type { SocketCoord } from '../config/mapPhases.ts';
import type { ProtocolCard, RunModifiers } from '../config/protocolCards.ts';
import type { Tower } from '../entities/Tower.ts';

export interface HudState {
  readonly cpu: number;
  readonly integrity: number;
  readonly wave: number;
  readonly totalWaves: number;
  readonly speed: 1 | 2;
  readonly phase: number;
  readonly costMult?: number;
  readonly skillCdMult?: number;
  readonly modifiers?: RunModifiers;
  readonly bossHp?: number;
  readonly bossMaxHp?: number;
  readonly bossName?: string;
  readonly bossArchetype?: string;
  readonly bossColor?: number;
  readonly bossShieldRatio?: number;
  readonly repairCost?: number;
  readonly repairPct?: number;
  readonly diversityCount?: number;
}

export interface BossAlertPayload {
  readonly text: string;
  readonly colorHex: string;
}

export interface ProtocolDraftPayload {
  readonly phase: number;
  readonly cards: readonly ProtocolCard[];
  readonly cpu: number;
  readonly rerollCost: number;
}

export interface SelectProtocolPayload {
  readonly chosenId: string;
  readonly cardIds: readonly string[];
}

export interface TowerMenuSelection {
  readonly socket: SocketCoord;
  readonly tower: Tower | null;
  readonly cpu: number;
  readonly costMult: number;
  readonly towerCounts?: Partial<Record<TowerType, number>>;
}

export interface BuildTowerPayload {
  readonly socketId: string;
  readonly x: number;
  readonly y: number;
  readonly type: TowerType;
}

export interface PointerStamp {
  readonly event?: unknown;
  readonly downTime?: number;
}

let lastUiEvent: unknown = null;
let lastUiDownTime = -1;
let lastUiInputTs = 0;

export function markUiInputConsumed(pointer?: PointerStamp): void {
  lastUiEvent = pointer?.event ?? null;
  lastUiDownTime = typeof pointer?.downTime === 'number' ? pointer.downTime : -1;
  lastUiInputTs = performance.now();
}

export function wasUiInputConsumed(pointer?: PointerStamp): boolean {
  if (pointer?.event !== undefined && pointer.event !== null && pointer.event === lastUiEvent) {
    return true;
  }
  if (typeof pointer?.downTime === 'number' && lastUiDownTime > 0 && pointer.downTime === lastUiDownTime) {
    return true;
  }
  return performance.now() - lastUiInputTs < 40;
}
