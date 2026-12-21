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

interface ConsumedStamp {
  readonly ts: number;
  readonly downTime: number;
}

let lastUiEvent: unknown = null;
let lastUiDownTime = -1;
let lastUiInputTs = 0;
let panelGuardUntilTs = 0;
const consumedPointers = new Map<number, ConsumedStamp>();

export function markUiInputConsumed(pointer?: PointerStamp): void {
  const now = performance.now();
  const downTime = typeof pointer?.downTime === 'number' ? pointer.downTime : -1;
  lastUiEvent = pointer?.event ?? null;
  lastUiDownTime = downTime;
  lastUiInputTs = now;
  if (typeof pointer?.id === 'number') {
    consumedPointers.set(pointer.id, { ts: now, downTime });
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
  const hasDownTime = typeof pointer?.downTime === 'number' && pointer.downTime > 0;
  if (hasDownTime && lastUiDownTime > 0 && pointer.downTime === lastUiDownTime) {
    return true;
  }
  if (typeof pointer?.id === 'number') {
    const stamped = consumedPointers.get(pointer.id);
    if (stamped !== undefined) {
      const samePress = hasDownTime && stamped.downTime > 0 && pointer.downTime === stamped.downTime;
      const withinFallbackWindow = pointer.isDown && now - stamped.ts < 250 && (!hasDownTime || stamped.downTime <= 0);
      if (samePress || withinFallbackWindow) {
        return true;
      }
      consumedPointers.delete(pointer.id);
    }
  }
  return now - lastUiInputTs < 85;
}
