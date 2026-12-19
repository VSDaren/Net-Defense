import { isBossType } from '../config/gameConfig.ts';
import type { PhaseMapConfig, WaveSpawn } from '../config/mapPhases.ts';
import type { RunModifiers } from '../config/protocolCards.ts';

export class WaveManager {
  public phaseWaveIdx = -1;
  private pendingStartIdx = 0;
  private spawnQueue: WaveSpawn[] = [];
  private spawnTimerMs = 0;
  private waveIntervalMs = 700;
  private nextWaveDelayMs = 1500;
  private waveClearedReported = false;

  public reset(initialDelayMs = 1500, startIdx = 0): void {
    this.phaseWaveIdx = -1;
    this.pendingStartIdx = startIdx;
    this.spawnQueue = [];
    this.spawnTimerMs = 0;
    this.nextWaveDelayMs = initialDelayMs;
    this.waveClearedReported = false;
  }

  public prepareWave(waveNumber: number, activeMap: PhaseMapConfig, initialDelayMs = 1200): void {
    const idx = activeMap.waves.findIndex((w) => w.wave === waveNumber);
    this.reset(initialDelayMs, idx >= 0 ? idx : 0);
  }

  public getCurrentWaveNumber(activeMap: PhaseMapConfig): number {
    if (this.phaseWaveIdx >= 0) {
      return activeMap.waves[this.phaseWaveIdx].wave;
    }
    return activeMap.waves[this.pendingStartIdx]?.wave ?? activeMap.waves[0].wave;
  }

  public update(
    delta: number,
    activeMap: PhaseMapConfig,
    activeEnemyCount: number,
    onSpawn: (spawn: WaveSpawn) => void,
    onWaveStarted: () => void,
    onPhaseCleared: () => void,
    onWaveCleared?: () => void,
    modifiers?: RunModifiers,
  ): void {
    if (this.phaseWaveIdx < 0) {
      this.nextWaveDelayMs -= delta;
      if (this.nextWaveDelayMs <= 0) {
        this.startWave(this.pendingStartIdx, activeMap, onWaveStarted, modifiers);
      }
      return;
    }

    if (this.spawnQueue.length > 0) {
      this.spawnTimerMs -= delta;
      if (this.spawnTimerMs <= 0) {
        const next = this.spawnQueue.shift();
        if (next) {
          onSpawn(next);
        }
        this.spawnTimerMs = this.waveIntervalMs;
      }
      return;
    }

    if (activeEnemyCount === 0) {
      if (!this.waveClearedReported) {
        this.waveClearedReported = true;
        onWaveCleared?.();
      }
      if (this.phaseWaveIdx >= activeMap.waves.length - 1) {
        onPhaseCleared();
        return;
      }
      this.nextWaveDelayMs -= delta;
      if (this.nextWaveDelayMs <= 0) {
        this.startWave(this.phaseWaveIdx + 1, activeMap, onWaveStarted, modifiers);
      }
    }
  }

  private startWave(idx: number, activeMap: PhaseMapConfig, onWaveStarted: () => void, modifiers?: RunModifiers): void {
    const waveDef = activeMap.waves[idx];
    if (!waveDef) {
      return;
    }
    this.phaseWaveIdx = idx;
    const baseSpawns = [...waveDef.spawns];
    const countMult = modifiers?.enemy.spawnCountMult ?? 1;
    if (countMult > 1) {
      const extra = Math.floor(baseSpawns.length * (countMult - 1));
      const normalPool = baseSpawns.filter((s) => !isBossType(s.type));
      for (let i = 0; i < extra && normalPool.length > 0; i += 1) {
        baseSpawns.push(normalPool[i % normalPool.length]);
      }
    }
    this.spawnQueue = baseSpawns;
    const rateMult = Math.max(0.5, modifiers?.enemy.spawnRateMult ?? 1);
    this.waveIntervalMs = Math.max(160, Math.round(waveDef.intervalMs / rateMult));
    this.spawnTimerMs = 0;
    this.nextWaveDelayMs = 2400;
    this.waveClearedReported = false;
    onWaveStarted();
  }
}
