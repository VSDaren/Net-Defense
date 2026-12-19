export const ROSTER_COLORS = {
  cyan: 0x00f0ff, yellow: 0xffe600, green: 0x00ff88, red: 0xff2a4b,
  orange: 0xff7b00, purple: 0xb026ff, magenta: 0xff00ff, lime: 0xa3ff00,
  pink: 0xff2a85, tesla: 0x38b6ff, amber: 0xffae00, rail: 0x00e5ff,
  nanite: 0x7cff00, carrier: 0xc04dff, mimic: 0x80ffea, swarmer: 0xff5e3a,
  miner: 0xffd000, hive: 0xffd700, quantum: 0x00ffd5, scanner: 0x42ffd5,
  virus: 0x9b5de5, dosPkg: 0xff6b2b, dosUnit: 0xff3b5c, spyware: 0x00d9ff,
} as const;

export type TowerType =
  | 'firewall' | 'sandbox' | 'antivirus' | 'emp'
  | 'tesla' | 'honeypot' | 'railgun' | 'nanite' | 'scanner';

export interface TowerDefinition {
  readonly type: TowerType;
  readonly label: string;
  readonly costCpu: number;
  readonly range: number;
  readonly cooldownMs: number;
  readonly damage: number;
  readonly projectileSpeed: number;
  readonly slowFactor: number;
  readonly slowDurationMs: number;
  readonly color: number;
  readonly noUpgrade?: boolean;
  readonly manualScanCostCpu?: number;
  readonly manualScanCooldownMs?: number;
}

export const TOWER_CONFIGS: Readonly<Record<TowerType, TowerDefinition>> = {
  firewall: { type: 'firewall', label: 'Firewall', costCpu: 100, range: 175, cooldownMs: 280, damage: 16, projectileSpeed: 560, slowFactor: 0, slowDurationMs: 0, color: ROSTER_COLORS.cyan },
  sandbox: { type: 'sandbox', label: 'Sandbox', costCpu: 150, range: 150, cooldownMs: 500, damage: 4, projectileSpeed: 0, slowFactor: 0.5, slowDurationMs: 1200, color: ROSTER_COLORS.green },
  antivirus: { type: 'antivirus', label: 'Antivirus', costCpu: 250, range: 260, cooldownMs: 1800, damage: 140, projectileSpeed: 0, slowFactor: 0, slowDurationMs: 0, color: ROSTER_COLORS.yellow },
  emp: { type: 'emp', label: 'EMP', costCpu: 200, range: 170, cooldownMs: 2200, damage: 48, projectileSpeed: 0, slowFactor: 0, slowDurationMs: 0, color: ROSTER_COLORS.magenta },
  tesla: { type: 'tesla', label: 'Tesla Coil', costCpu: 220, range: 175, cooldownMs: 780, damage: 24, projectileSpeed: 0, slowFactor: 0, slowDurationMs: 0, color: ROSTER_COLORS.tesla },
  honeypot: { type: 'honeypot', label: 'Honeypot', costCpu: 160, range: 165, cooldownMs: 450, damage: 2, projectileSpeed: 0, slowFactor: 0.15, slowDurationMs: 900, color: ROSTER_COLORS.amber },
  railgun: { type: 'railgun', label: 'Railgun', costCpu: 340, range: 340, cooldownMs: 2400, damage: 165, projectileSpeed: 0, slowFactor: 0, slowDurationMs: 0, color: ROSTER_COLORS.rail },
  nanite: { type: 'nanite', label: 'Nanite Swarm', costCpu: 280, range: 185, cooldownMs: 1350, damage: 14, projectileSpeed: 0, slowFactor: 0, slowDurationMs: 0, color: ROSTER_COLORS.nanite },
  scanner: {
    type: 'scanner', label: 'Scanner Reveal', costCpu: 175, range: 165, cooldownMs: 4000, damage: 0,
    projectileSpeed: 0, slowFactor: 0, slowDurationMs: 0, color: ROSTER_COLORS.scanner,
    noUpgrade: true, manualScanCostCpu: 50, manualScanCooldownMs: 4000,
  },
};

export type BossType =
  | 'worm_boss' | 'trojan_boss'
  | 'ddos_overlord' | 'emp_juggernaut' | 'zero_day_phantom'
  | 'rootkit_hydra' | 'botnet_hivemind' | 'quantum_decryptor';

export const BOSS_ROTATION: readonly BossType[] = [
  'worm_boss', 'trojan_boss',
  'ddos_overlord', 'emp_juggernaut', 'zero_day_phantom',
  'rootkit_hydra', 'botnet_hivemind', 'quantum_decryptor',
];

export type EnemyType =
  | 'common_virus' | 'dos_pkg' | 'dos' | 'spyware'
  | 'ddos' | 'trojan' | 'trojan_mini' | 'ransomware' | 'encrypted' | 'worm' | 'zero_day'
  | 'trojan_carrier' | 'proxy_mimic' | 'botnet_swarmer' | 'cryptominer' | BossType;

export function isBossType(type: EnemyType): type is BossType {
  return type === 'worm_boss' || type === 'trojan_boss'
    || type === 'ddos_overlord' || type === 'emp_juggernaut' || type === 'zero_day_phantom'
    || type === 'rootkit_hydra' || type === 'botnet_hivemind' || type === 'quantum_decryptor';
}

export function isThresholdBossType(type: EnemyType): type is 'worm_boss' | 'trojan_boss' {
  return type === 'worm_boss' || type === 'trojan_boss';
}

export interface EnemyDefinition {
  readonly type: EnemyType;
  readonly label: string;
  readonly maxHp: number;
  readonly speed: number;
  readonly integrityDamage: number;
  readonly rewardCpu: number;
  readonly radius: number;
  readonly color: number;
  readonly shieldHits: number;
  readonly splitCount: number;
  readonly splitType: EnemyType | null;
  readonly lastLaneSplitCount?: number;
  readonly lastLaneSplitType?: EnemyType | null;
  readonly noRedivide?: boolean;
  readonly regenPerSec?: number;
  readonly regenDelayMs?: number;
  readonly evadeChance?: number;
  readonly summonIntervalMs?: number;
  readonly empIntervalMs?: number;
  readonly dashIntervalMs?: number;
  readonly isBoss?: boolean;
}

export const ENEMY_CONFIGS: Readonly<Record<EnemyType, EnemyDefinition>> = {
  common_virus: { type: 'common_virus', label: 'Common Virus', maxHp: 34, speed: 148, integrityDamage: 4, rewardCpu: 11, radius: 11, color: ROSTER_COLORS.virus, shieldHits: 0, splitCount: 0, splitType: null },
  dos_pkg: { type: 'dos_pkg', label: 'DoS pkg', maxHp: 135, speed: 84, integrityDamage: 8, rewardCpu: 22, radius: 16, color: ROSTER_COLORS.dosPkg, shieldHits: 0, splitCount: 0, splitType: null, lastLaneSplitCount: 3, lastLaneSplitType: 'dos' },
  dos: { type: 'dos', label: 'DoS', maxHp: 46, speed: 136, integrityDamage: 5, rewardCpu: 1, radius: 10, color: ROSTER_COLORS.dosUnit, shieldHits: 0, splitCount: 0, splitType: null, noRedivide: true },
  spyware: { type: 'spyware', label: 'Spyware', maxHp: 480, speed: 46, integrityDamage: 0, rewardCpu: 85, radius: 19, color: ROSTER_COLORS.spyware, shieldHits: 0, splitCount: 0, splitType: null },
  ddos: { type: 'ddos', label: 'DDoS', maxHp: 38, speed: 140, integrityDamage: 5, rewardCpu: 12, radius: 10, color: ROSTER_COLORS.orange, shieldHits: 0, splitCount: 0, splitType: null },
  trojan: { type: 'trojan', label: 'Troyano', maxHp: 115, speed: 88, integrityDamage: 5, rewardCpu: 24, radius: 15, color: ROSTER_COLORS.purple, shieldHits: 0, splitCount: 2, splitType: 'trojan_mini' },
  trojan_mini: { type: 'trojan_mini', label: 'Mini-Paquete', maxHp: 34, speed: 125, integrityDamage: 3, rewardCpu: 6, radius: 8, color: ROSTER_COLORS.purple, shieldHits: 0, splitCount: 0, splitType: null },
  ransomware: { type: 'ransomware', label: 'Ransomware', maxHp: 500, speed: 48, integrityDamage: 25, rewardCpu: 65, radius: 21, color: ROSTER_COLORS.red, shieldHits: 0, splitCount: 0, splitType: null },
  encrypted: { type: 'encrypted', label: 'Encrypted', maxHp: 185, speed: 78, integrityDamage: 10, rewardCpu: 38, radius: 17, color: ROSTER_COLORS.cyan, shieldHits: 3, splitCount: 0, splitType: null },
  worm: { type: 'worm', label: 'Worm Drone', maxHp: 155, speed: 82, integrityDamage: 8, rewardCpu: 32, radius: 15, color: ROSTER_COLORS.lime, shieldHits: 0, splitCount: 0, splitType: null, regenPerSec: 0.05, regenDelayMs: 2000 },
  zero_day: { type: 'zero_day', label: 'Zero-Day', maxHp: 95, speed: 172, integrityDamage: 10, rewardCpu: 42, radius: 13, color: ROSTER_COLORS.pink, shieldHits: 0, splitCount: 0, splitType: null, evadeChance: 0.25 },
  trojan_carrier: { type: 'trojan_carrier', label: 'Trojan Carrier', maxHp: 240, speed: 74, integrityDamage: 12, rewardCpu: 46, radius: 18, color: ROSTER_COLORS.carrier, shieldHits: 1, splitCount: 3, splitType: 'common_virus' },
  proxy_mimic: { type: 'proxy_mimic', label: 'Proxy Mimic', maxHp: 210, speed: 84, integrityDamage: 10, rewardCpu: 44, radius: 16, color: ROSTER_COLORS.mimic, shieldHits: 0, splitCount: 0, splitType: null },
  botnet_swarmer: { type: 'botnet_swarmer', label: 'Botnet Swarmer', maxHp: 28, speed: 118, integrityDamage: 3, rewardCpu: 9, radius: 9, color: ROSTER_COLORS.swarmer, shieldHits: 0, splitCount: 0, splitType: null },
  cryptominer: { type: 'cryptominer', label: 'Cryptominer', maxHp: 290, speed: 62, integrityDamage: 4, rewardCpu: 55, radius: 17, color: ROSTER_COLORS.miner, shieldHits: 0, splitCount: 0, splitType: null },
  worm_boss: { type: 'worm_boss', label: 'WORM', maxHp: 4800, speed: 22, integrityDamage: 100, rewardCpu: 380, radius: 44, color: ROSTER_COLORS.lime, shieldHits: 0, splitCount: 0, splitType: null, isBoss: true },
  trojan_boss: { type: 'trojan_boss', label: 'TROJAN', maxHp: 5200, speed: 20, integrityDamage: 100, rewardCpu: 420, radius: 46, color: ROSTER_COLORS.purple, shieldHits: 0, splitCount: 0, splitType: null, isBoss: true },
  ddos_overlord: { type: 'ddos_overlord', label: 'DDOS OVERLORD', maxHp: 4200, speed: 24, integrityDamage: 100, rewardCpu: 340, radius: 42, color: ROSTER_COLORS.orange, shieldHits: 0, splitCount: 0, splitType: null, summonIntervalMs: 6000, isBoss: true },
  emp_juggernaut: { type: 'emp_juggernaut', label: 'EMP JUGGERNAUT', maxHp: 4500, speed: 21, integrityDamage: 100, rewardCpu: 380, radius: 46, color: ROSTER_COLORS.cyan, shieldHits: 0, splitCount: 0, splitType: null, empIntervalMs: 7000, isBoss: true },
  zero_day_phantom: { type: 'zero_day_phantom', label: 'ZERO-DAY PHANTOM', maxHp: 3800, speed: 42, integrityDamage: 100, rewardCpu: 420, radius: 38, color: ROSTER_COLORS.magenta, shieldHits: 0, splitCount: 0, splitType: null, evadeChance: 0.15, dashIntervalMs: 5000, isBoss: true },
  rootkit_hydra: { type: 'rootkit_hydra', label: 'ROOTKIT HYDRA', maxHp: 4600, speed: 24, integrityDamage: 100, rewardCpu: 400, radius: 44, color: ROSTER_COLORS.green, shieldHits: 0, splitCount: 0, splitType: null, regenPerSec: 0.016, regenDelayMs: 0, isBoss: true },
  botnet_hivemind: { type: 'botnet_hivemind', label: 'BOTNET HIVEMIND', maxHp: 4900, speed: 22, integrityDamage: 100, rewardCpu: 440, radius: 46, color: ROSTER_COLORS.hive, shieldHits: 0, splitCount: 0, splitType: null, summonIntervalMs: 8000, isBoss: true },
  quantum_decryptor: { type: 'quantum_decryptor', label: 'QUANTUM DECRYPTOR', maxHp: 4300, speed: 28, integrityDamage: 100, rewardCpu: 460, radius: 42, color: ROSTER_COLORS.quantum, shieldHits: 0, splitCount: 0, splitType: null, dashIntervalMs: 9000, isBoss: true },
};
