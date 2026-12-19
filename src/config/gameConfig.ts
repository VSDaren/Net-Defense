export const GAME_DIMENSIONS = {
  width: 1280,
  height: 800,
  socketHitRadius: 34,
} as const;

export const ECONOMY_CONFIG = {
  initialCpu: 300,
  maxIntegrity: 100,
  sellRefundRate: 0.7,
} as const;

export const MAX_TOWER_LEVEL = 10;

export const OVERCLOCK_CONFIG = {
  minLevel: 1,
  maxLevel: MAX_TOWER_LEVEL,
  statBoostPerLevel: 0.25,
  upgradeCostFactor: 0.5,
} as const;

export function getOverclockStatMultiplier(level: number): number {
  return 1 + OVERCLOCK_CONFIG.statBoostPerLevel * Math.max(0, level - 1);
}

export function getOverclockUpgradeCost(baseCost: number, currentLevel: number): number {
  return Math.round(baseCost * OVERCLOCK_CONFIG.upgradeCostFactor * Math.pow(1.58, currentLevel));
}

export interface PhaseScaling {
  readonly hpMultiplier: number;
  readonly speedMultiplier: number;
  readonly cpuRewardMultiplier: number;
}

export type PhaseMultiplier = PhaseScaling;

export function getPhaseScaling(phase: number): PhaseScaling {
  const p = Math.max(1, Math.floor(phase));
  return {
    hpMultiplier: 1 + (p - 1) * 0.28 + Math.pow(p - 1, 1.45) * 0.08,
    speedMultiplier: 1 + Math.min(0.45, (p - 1) * 0.04),
    cpuRewardMultiplier: 1 + (p - 1) * 0.15,
  };
}

export const PHASE_MULTIPLIERS: Readonly<Record<number, PhaseScaling>> = {
  1: getPhaseScaling(1),
  2: getPhaseScaling(2),
};

export const NEON_PALETTE = {
  backgroundHex: '#0a0e17',
  background: 0x0a0e17,
  surface: 0x11192b,
  gridLine: 0x1a2947,
  cyan: 0x00f0ff,
  yellow: 0xffe600,
  green: 0x00ff88,
  red: 0xff2a4b,
  orange: 0xff7b00,
  purple: 0xb026ff,
  magenta: 0xff00ff,
  lime: 0xa3ff00,
  pink: 0xff2a85,
  crimson: 0xdc0032,
  white: 0xffffff,
} as const;

export type SkillId =
  | 'HYDRA_ATTACK'
  | 'PURGE'
  | 'PACKET_FILTER'
  | 'EMP_BLACKOUT'
  | 'ZERO_DAY_EXPLOIT'
  | 'BANDWIDTH_OVERCLOCK'
  | 'BLACKHOLE_ROUTING';

export interface SkillDefinition {
  readonly id: SkillId;
  readonly name: string;
  readonly costCryptos: number;
  readonly cooldownSec: number;
  readonly cooldownMs: number;
  readonly desc: string;
  readonly color: number;
  readonly targetedRadius?: number;
}

export const ALL_RANGE_SKILLS: Readonly<Record<SkillId, SkillDefinition>> = {
  HYDRA_ATTACK: {
    id: 'HYDRA_ATTACK',
    name: 'HYDRA ATTACK',
    costCryptos: 250,
    cooldownSec: 120,
    cooldownMs: 120000,
    desc: 'Despliega un campo a elección por 6s que aplica Fragilidad Mítica (+45% daño recibido).',
    color: NEON_PALETTE.cyan,
    targetedRadius: 195,
  },
  PURGE: {
    id: 'PURGE',
    name: 'PURGE PULSE',
    costCryptos: 0,
    cooldownSec: 25,
    cooldownMs: 25000,
    desc: 'Pulso global que daña y ralentiza 2.5s a toda la red.',
    color: NEON_PALETTE.cyan,
  },
  PACKET_FILTER: {
    id: 'PACKET_FILTER',
    name: 'PACKET FILTER',
    costCryptos: 150,
    cooldownSec: 35,
    cooldownMs: 35000,
    desc: 'Escudo de 6s en el Core Server: desintegra paquetes ligeros y rompe escudos.',
    color: NEON_PALETTE.green,
  },
  EMP_BLACKOUT: {
    id: 'EMP_BLACKOUT',
    name: 'EMP BLACKOUT',
    costCryptos: 300,
    cooldownSec: 40,
    cooldownMs: 40000,
    desc: 'Congela 100% a todos los enemigos 4s y les aplica +35% daño recibido.',
    color: NEON_PALETTE.magenta,
  },
  ZERO_DAY_EXPLOIT: {
    id: 'ZERO_DAY_EXPLOIT',
    name: 'ZERO-DAY EXPLOIT',
    costCryptos: 650,
    cooldownSec: 45,
    cooldownMs: 45000,
    desc: 'Marca 7s a todos los enemigos: proyectiles rebotan 45% de daño al más cercano e ignoran armadura.',
    color: NEON_PALETTE.pink,
  },
  BANDWIDTH_OVERCLOCK: {
    id: 'BANDWIDTH_OVERCLOCK',
    name: 'BANDWIDTH OVERCLOCK',
    costCryptos: 950,
    cooldownSec: 50,
    cooldownMs: 50000,
    desc: 'Sobrecarga toda la red 6s: todas tus torres ganan +60% cadencia y +25% alcance global.',
    color: NEON_PALETTE.yellow,
  },
  BLACKHOLE_ROUTING: {
    id: 'BLACKHOLE_ROUTING',
    name: 'BLACKHOLE ROUTING',
    costCryptos: 1400,
    cooldownSec: 65,
    cooldownMs: 65000,
    desc: 'Abre un sumidero central 3.5s que succiona y agrupa enemigos no-jefe con daño continuo.',
    color: NEON_PALETTE.purple,
  },
};

export const SKILL_ORDER: readonly SkillId[] = [
  'HYDRA_ATTACK', 'PURGE', 'PACKET_FILTER', 'EMP_BLACKOUT',
  'ZERO_DAY_EXPLOIT', 'BANDWIDTH_OVERCLOCK', 'BLACKHOLE_ROUTING',
];

export {
  BOSS_ROTATION, ENEMY_CONFIGS, TOWER_CONFIGS, isBossType, isThresholdBossType,
  type BossType, type EnemyDefinition, type EnemyType, type TowerDefinition, type TowerType,
} from './rosterConfig.ts';
