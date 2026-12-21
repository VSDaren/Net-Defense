import Phaser from 'phaser';
import { ECONOMY_CONFIG, PROTOCOL_CARDS, TOWER_CONFIGS, applyCardEffect, createDefaultModifiers, drawExpansionCards, type ProtocolCard, type RunModifiers, type TowerType } from '../config/gameConfigImports.ts';
import type { MapGenerator, PhaseMapConfig, SocketCoord } from '../config/mapPhases.ts';
import type { Tower } from '../entities/Tower.ts';
import type { MapRenderer } from '../map/MapRenderer.ts';
import type { CameraController } from './CameraController.ts';
import type { WaveManager } from './WaveManager.ts';
import type { SaveData } from '../utils/SaveManager.ts';
import type { SelectProtocolPayload } from '../scenes/sceneEvents.ts';

export function restoreRunFromSave(
  save: SaveData,
  ctx: {
    readonly mapGenerator: MapGenerator;
    readonly mapRenderer: MapRenderer;
    readonly camController: CameraController;
    readonly waveManager: WaveManager;
    readonly registerSocket: (s: SocketCoord, animateIn: boolean) => void;
    readonly hasSocketVisual: (id: string) => boolean;
    readonly findSocket: (id: string) => SocketCoord | undefined;
    readonly isSocketOccupied: (id: string) => boolean;
    readonly placeTower: (s: SocketCoord, type: TowerType, level: number, instanceId?: string, scanCount?: number) => void;
  },
): { cpu: number; integrity: number; phase: number; activeMap: PhaseMapConfig; modifiers: RunModifiers; usedCardIds: string[] } {
  const cpu = save.cpu;
  const integrity = Phaser.Math.Clamp(save.integrity, 1, ECONOMY_CONFIG.maxIntegrity);
  const phase = Math.max(1, Math.floor(save.phase));
  const d = createDefaultModifiers();
  const usedCardIds = save.usedCardIds ? [...save.usedCardIds] : [];
  const modifiers: RunModifiers = save.modifiers
    ? { player: { ...d.player, ...save.modifiers.player }, enemy: { ...d.enemy, ...save.modifiers.enemy } }
    : d;

  for (let p = 2; p <= phase; p += 1) {
    const stepMap = ctx.mapGenerator.getMapStateUpToPhase(p);
    const wan = stepMap.wanPorts[stepMap.wanPorts.length - 1];
    const label = stepMap.wanLabels[stepMap.wanLabels.length - 1] ?? `PORT WAN ${p}`;
    ctx.mapRenderer.animateBranchExpansion(stepMap.newBranch, wan, label, stepMap.bounds, true);
    stepMap.newSockets.forEach((s) => ctx.registerSocket(s, false));
  }
  const activeMap = ctx.mapGenerator.getMapStateUpToPhase(phase);
  activeMap.sockets.forEach((s) => { if (!ctx.hasSocketVisual(s.id)) { ctx.registerSocket(s, false); } });
  ctx.camController.fitBounds(activeMap.bounds, phase, true);
  for (const saved of save.towers) {
    const sock = ctx.findSocket(saved.socketId);
    if (sock && !ctx.isSocketOccupied(sock.id) && saved.type in TOWER_CONFIGS) {
      const restoredScans = saved.scanCount ?? (saved.instanceId ? save.scannerUsageByInstance?.[saved.instanceId] : 0) ?? 0;
      ctx.placeTower(sock, saved.type as TowerType, saved.level, saved.instanceId, restoredScans);
    }
  }
  ctx.waveManager.prepareWave(save.wave, activeMap, 1200);
  return { cpu, integrity, phase, activeMap, modifiers, usedCardIds };
}

export function drawNextProtocolDraft(usedCardIds: string[]): { nextUsed: string[]; cards: ProtocolCard[] } {
  const nextUsed = PROTOCOL_CARDS.length - usedCardIds.length < 3 ? [] : [...usedCardIds];
  return { nextUsed, cards: drawExpansionCards(nextUsed, 3) };
}

export function resolveProtocolSelection(
  payload: SelectProtocolPayload,
  currentMods: RunModifiers,
  cpu: number,
  integrity: number,
  usedCardIds: readonly string[],
  towers: readonly Tower[],
): {
  readonly chosen: ProtocolCard | null;
  readonly modifiers: RunModifiers;
  readonly cpu: number;
  readonly integrity: number;
  readonly usedCardIds: string[];
  readonly enemyMutSummary: string;
} {
  const cards = payload.cardIds.map((id) => PROTOCOL_CARDS.find((c) => c.id === id)).filter((c): c is ProtocolCard => c !== undefined);
  const chosen = cards.find((c) => c.id === payload.chosenId) ?? null;
  if (!chosen) {
    return { chosen: null, modifiers: currentMods, cpu, integrity, usedCardIds: [...usedCardIds], enemyMutSummary: '' };
  }
  let modifiers = applyCardEffect(currentMods, chosen, 'PLAYER');
  const nextCpu = cpu + (chosen.instantCpu ?? 0);
  const nextIntegrity = chosen.instantIntegrityDelta
    ? Phaser.Math.Clamp(integrity + chosen.instantIntegrityDelta, 1, ECONOMY_CONFIG.maxIntegrity)
    : integrity;
  const discarded = cards.filter((c) => c.id !== chosen.id);
  for (const d of discarded) {
    modifiers = applyCardEffect(modifiers, d, 'ENEMY');
  }
  const nextUsed = [...usedCardIds, ...cards.map((c) => c.id)];
  for (const t of towers) { t.setModifiers(modifiers); }
  return {
    chosen,
    modifiers,
    cpu: nextCpu,
    integrity: nextIntegrity,
    usedCardIds: nextUsed,
    enemyMutSummary: discarded.map((d) => d.enemyDesc).join(' · '),
  };
}
