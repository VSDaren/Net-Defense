import { getBossTypeForPhase, isBossPhase, type PhaseWaveConfig, type WaveSpawn } from '../config/mapPhases.ts';
import type { EnemyType } from '../config/gameConfig.ts';

export const PHASE_1_WAVE_TYPES: readonly (readonly [number, readonly EnemyType[]])[] = [
  [700, ['common_virus', 'common_virus', 'common_virus', 'common_virus', 'common_virus', 'common_virus', 'common_virus', 'common_virus']],
  [630, ['common_virus', 'common_virus', 'dos_pkg', 'common_virus', 'common_virus', 'dos_pkg', 'common_virus', 'common_virus', 'common_virus']],
  [580, ['common_virus', 'dos_pkg', 'dos_pkg', 'common_virus', 'ransomware', 'common_virus', 'dos_pkg', 'common_virus', 'dos_pkg', 'common_virus', 'dos_pkg']],
  [520, ['dos_pkg', 'common_virus', 'common_virus', 'ransomware', 'dos_pkg', 'dos_pkg', 'common_virus', 'common_virus', 'ransomware', 'dos_pkg', 'common_virus', 'dos_pkg']],
  [460, ['ransomware', 'dos_pkg', 'common_virus', 'dos_pkg', 'dos_pkg', 'ransomware', 'common_virus', 'dos_pkg', 'dos_pkg', 'ransomware', 'common_virus', 'dos_pkg', 'common_virus']],
];

export function buildPhaseWaves(phase: number, routeCount: number, rng: () => number): PhaseWaveConfig[] {
  const bossPhase = isBossPhase(phase);
  const waves: PhaseWaveConfig[] = [];
  for (let w = 1; w <= 5; w += 1) {
    const waveNum = (phase - 1) * 5 + w;
    const baseCount = Math.min(54, 12 + phase * 3 + w * 2 + (bossPhase ? 6 : 0));
    const intervalMs = Math.max(260, Math.round(540 - phase * 26 - w * 22 - (bossPhase ? 40 : 0)));
    const ransomRate = Math.min(0.28, 0.09 + (phase - 2) * 0.03 + w * 0.014);
    const zeroRate = Math.min(0.22, 0.11 + (phase - 2) * 0.02 + (bossPhase ? 0.04 : 0));
    const wormRate = Math.min(0.24, 0.12 + (phase - 2) * 0.02 + (bossPhase ? 0.03 : 0));
    const encryptedRate = Math.min(0.28, 0.16 + (phase - 2) * 0.025);
    const trojanRate = Math.min(0.20, 0.14 + (phase - 2) * 0.01);
    const spawns: WaveSpawn[] = [];
    if (bossPhase && w === 5) {
      spawns.push({ type: getBossTypeForPhase(phase), routeIndex: 0 });
    }
    const total = bossPhase && w === 5 ? Math.max(12, Math.floor(baseCount * 0.55)) : baseCount;
    for (let i = 0; i < total; i += 1) {
      const roll = rng();
      const rIdx = (i + w) % routeCount;
      if (roll < 0.14 && i + routeCount < total) {
        for (let r = 0; r < routeCount; r += 1) { spawns.push({ type: 'dos_pkg', routeIndex: r }); }
        i += Math.max(1, routeCount - 1);
        continue;
      }
      if (roll < 0.20 && i + 5 < total) {
        const pack = 6 + Math.floor(rng() * 3);
        for (let k = 0; k < pack; k += 1) { spawns.push({ type: 'botnet_swarmer', routeIndex: rIdx }); }
        i += 4;
        continue;
      }
      let type: EnemyType = 'common_virus';
      if (roll < ransomRate) { type = rng() < 0.38 ? 'trojan_carrier' : 'ransomware'; }
      else if (roll < ransomRate + zeroRate) { type = rng() < 0.4 ? 'proxy_mimic' : 'zero_day'; }
      else if (roll < ransomRate + zeroRate + wormRate) { type = rng() < 0.45 ? 'dos_pkg' : 'cryptominer'; }
      else if (roll < ransomRate + zeroRate + wormRate + encryptedRate) { type = 'encrypted'; }
      else if (roll < ransomRate + zeroRate + wormRate + encryptedRate + trojanRate) { type = 'dos_pkg'; }
      spawns.push({ type, routeIndex: rIdx });
    }
    waves.push({ wave: waveNum, intervalMs, spawns });
  }
  return waves;
}
