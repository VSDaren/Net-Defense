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
  readonly id?: number;
  readonly event?: unknown;
  readonly downTime?: number;
  readonly isDown?: boolean;
}

let lastUiEvent: unknown = null;
let lastUiDownTime = -1;
let lastUiInputTs = 0;
let panelGuardUntilTs = 0;
const consumedPointerTimes = new Map<number, number>();

export function markUiInputConsumed(pointer?: PointerStamp): void {
  const now = performance.now();
  lastUiEvent = pointer?.event ?? null;
  lastUiDownTime = typeof pointer?.downTime === 'number' ? pointer.downTime : -1;
  lastUiInputTs = now;
  if (typeof pointer?.id === 'number') {
    consumedPointerTimes.set(pointer.id, now);
  }
}

export function consumeUiPanelTransition(guardMs = 170): void {
  const now = performance.now();
  lastUiInputTs = now;
  panelGuardUntilTs = Math.max(panelGuardUntilTs, now + guardMs);
}

export function wasUiInputConsumed(pointer?: PointerStamp): boolean {
  const now = performance.now();
  if (now < panelGuardUntilTs) {
    return true;
  }
  if (pointer?.event !== undefined && pointer.event !== null && pointer.event === lastUiEvent) {
    return true;
  }
  if (typeof pointer?.downTime === 'number' && lastUiDownTime > 0 && pointer.downTime === lastUiDownTime) {
    return true;
  }
  if (typeof pointer?.id === 'number') {
    const stamped = consumedPointerTimes.get(pointer.id);
    if (stamped !== undefined) {
      if (pointer.isDown || now - stamped < 600) {
        if (!pointer.isDown) { consumedPointerTimes.delete(pointer.id); }
        return true;
      }
      consumedPointerTimes.delete(pointer.id);
    }
  }
  return now - lastUiInputTs < 85;
}
