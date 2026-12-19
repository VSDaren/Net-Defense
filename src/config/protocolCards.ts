export type CardCategory = 'COMBATE' | 'RED_ECONOMIA' | 'OVERCLOCK_INESTABLE';

export interface PlayerModifiers {
  towerDamage: number; fireRate: number; range: number; critChance: number;
  splashRadius: number; slowDuration: number; shieldDamage: number; bossDamage: number;
  costMult: number; cpuKillMult: number; cryptoMult: number; skillCdMult: number;
  coreDamageTakenMult: number; waveRepair: number; empResist: number;
  debuffEffectResist: number; debuffDurationResist: number;
}

export interface EnemyModifiers {
  hpMult: number; speedMult: number; armor: number; shieldMult: number;
  regenPerSec: number; evasion: number; spawnCountMult: number; spawnRateMult: number;
  coreDamageMult: number; slowResist: number; bossHpMult: number; cpuDropPenalty: number;
}

export interface RunModifiers { player: PlayerModifiers; enemy: EnemyModifiers; }

export interface ProtocolCard {
  readonly id: string;
  readonly name: string;
  readonly category: CardCategory;
  readonly playerDesc: string;
  readonly enemyDesc: string;
  readonly playerMod: Partial<PlayerModifiers>;
  readonly enemyMod: Partial<EnemyModifiers>;
  readonly instantCpu?: number;
  readonly instantIntegrityDelta?: number;
}

export function createDefaultModifiers(): RunModifiers {
  return {
    player: {
      towerDamage: 1, fireRate: 1, range: 1, critChance: 0, splashRadius: 0,
      slowDuration: 1, shieldDamage: 1, bossDamage: 1, costMult: 1, cpuKillMult: 1,
      cryptoMult: 1, skillCdMult: 1, coreDamageTakenMult: 1, waveRepair: 0, empResist: 0,
      debuffEffectResist: 0, debuffDurationResist: 0,
    },
    enemy: {
      hpMult: 1, speedMult: 1, armor: 0, shieldMult: 1, regenPerSec: 0, evasion: 0,
      spawnCountMult: 1, spawnRateMult: 1, coreDamageMult: 1, slowResist: 0, bossHpMult: 1, cpuDropPenalty: 0,
    },
  };
}

const MULT_PLAYER_KEYS = new Set<keyof PlayerModifiers>([
  'towerDamage', 'fireRate', 'range', 'slowDuration', 'shieldDamage', 'bossDamage',
  'costMult', 'cpuKillMult', 'cryptoMult', 'skillCdMult', 'coreDamageTakenMult',
]);
const MULT_ENEMY_KEYS = new Set<keyof EnemyModifiers>([
  'hpMult', 'speedMult', 'shieldMult', 'spawnCountMult', 'spawnRateMult', 'coreDamageMult', 'bossHpMult',
]);

export function applyCardEffect(mods: RunModifiers, card: ProtocolCard, target: 'PLAYER' | 'ENEMY'): RunModifiers {
  if (target === 'PLAYER') {
    const p = { ...mods.player };
    for (const [k, v] of Object.entries(card.playerMod) as [keyof PlayerModifiers, number][]) {
      p[k] = MULT_PLAYER_KEYS.has(k) ? Number((p[k] * (1 + v)).toFixed(3)) : Number((p[k] + v).toFixed(3));
    }
    p.costMult = Math.max(0.5, p.costMult);
    p.skillCdMult = Math.max(0.45, p.skillCdMult);
    p.critChance = Math.min(0.75, Math.max(0, p.critChance));
    p.empResist = Math.min(0.8, Math.max(0, p.empResist));
    p.debuffEffectResist = Math.min(0.75, Math.max(0, p.debuffEffectResist));
    p.debuffDurationResist = Math.min(0.75, Math.max(0, p.debuffDurationResist));
    p.coreDamageTakenMult = Math.max(0.4, p.coreDamageTakenMult);
    return { player: p, enemy: { ...mods.enemy } };
  }
  const e = { ...mods.enemy };
  for (const [k, v] of Object.entries(card.enemyMod) as [keyof EnemyModifiers, number][]) {
    e[k] = MULT_ENEMY_KEYS.has(k) ? Number((e[k] * (1 + v)).toFixed(3)) : Number((e[k] + v).toFixed(3));
  }
  e.armor = Math.min(0.55, Math.max(0, e.armor));
  e.evasion = Math.min(0.45, Math.max(0, e.evasion));
  e.slowResist = Math.min(0.65, Math.max(0, e.slowResist));
  e.cpuDropPenalty = Math.min(0.45, Math.max(0, e.cpuDropPenalty));
  return { player: { ...mods.player }, enemy: e };
}

export const PROTOCOL_CARDS: readonly ProtocolCard[] = [
  // 9 COMBATE
  { id: 'cmb_1', name: 'Cañón Fotónico', category: 'COMBATE', playerDesc: '+18% Daño de torres', enemyDesc: '+18% HP enemigo', playerMod: { towerDamage: 0.18 }, enemyMod: { hpMult: 0.18 } },
  { id: 'cmb_2', name: 'Reloj Cuántico', category: 'COMBATE', playerDesc: '+15% Cadencia de disparo', enemyDesc: '+10% Velocidad enemiga', playerMod: { fireRate: 0.15 }, enemyMod: { speedMult: 0.1 } },
  { id: 'cmb_3', name: 'Óptica Láser', category: 'COMBATE', playerDesc: '+14% Rango de torres', enemyDesc: '+10% Evasión enemiga', playerMod: { range: 0.14 }, enemyMod: { evasion: 0.1 } },
  { id: 'cmb_4', name: 'Puntero Crítico', category: 'COMBATE', playerDesc: '+14% Prob. Crítico (x2)', enemyDesc: '+12% Armadura enemiga', playerMod: { critChance: 0.14 }, enemyMod: { armor: 0.12 } },
  { id: 'cmb_5', name: 'Carga Plasma', category: 'COMBATE', playerDesc: '+32px Daño Splash', enemyDesc: '+16% Cantidad de enemigos', playerMod: { splashRadius: 32 }, enemyMod: { spawnCountMult: 0.16 } },
  { id: 'cmb_6', name: 'Criogenia Sandbox', category: 'COMBATE', playerDesc: '+35% Duración de Slow', enemyDesc: '+18% Resistencia a Slow', playerMod: { slowDuration: 0.35 }, enemyMod: { slowResist: 0.18 } },
  { id: 'cmb_7', name: 'Rompe-Cifrado', category: 'COMBATE', playerDesc: '+45% Daño a Escudos', enemyDesc: '+35% Escudos enemigos', playerMod: { shieldDamage: 0.45 }, enemyMod: { shieldMult: 0.35 } },
  { id: 'cmb_8', name: 'Protocolo Titán', category: 'COMBATE', playerDesc: '+25% Daño a Jefes', enemyDesc: '+24% HP de Jefes', playerMod: { bossDamage: 0.25 }, enemyMod: { bossHpMult: 0.24 } },
  { id: 'cmb_9', name: 'Aislador EMP', category: 'COMBATE', playerDesc: '+35% Resist. EMP y -30% Debuffs', enemyDesc: '+15% Frecuencia de Spawn', playerMod: { empResist: 0.35, debuffEffectResist: 0.30, debuffDurationResist: 0.30 }, enemyMod: { spawnRateMult: 0.15 } },

  // 9 RED / ECONOMÍA
  { id: 'eco_1', name: 'Subsidio Kernel', category: 'RED_ECONOMIA', playerDesc: '-14% Costo de torres/mejoras', enemyDesc: '-10% CPU por baja', playerMod: { costMult: -0.14 }, enemyMod: { cpuDropPenalty: 0.1 } },
  { id: 'eco_2', name: 'Minería Activa', category: 'RED_ECONOMIA', playerDesc: '+22% CPU por baja', enemyDesc: '+16% HP enemigo', playerMod: { cpuKillMult: 0.22 }, enemyMod: { hpMult: 0.16 } },
  { id: 'eco_3', name: 'Cripto-Harvester', category: 'RED_ECONOMIA', playerDesc: '+30% Criptos ganados', enemyDesc: '+12% Velocidad enemiga', playerMod: { cryptoMult: 0.3 }, enemyMod: { speedMult: 0.12 } },
  { id: 'eco_4', name: 'Hilos Paralelos', category: 'RED_ECONOMIA', playerDesc: '-18% Cooldown habilidades', enemyDesc: '+15% Frecuencia de Spawn', playerMod: { skillCdMult: -0.18 }, enemyMod: { spawnRateMult: 0.15 } },
  { id: 'eco_5', name: 'Cortafuegos Core', category: 'RED_ECONOMIA', playerDesc: '-18% Daño recibido al Core', enemyDesc: '+22% Daño enemigo al Core', playerMod: { coreDamageTakenMult: -0.18 }, enemyMod: { coreDamageMult: 0.22 } },
  { id: 'eco_6', name: 'Parche Automático', category: 'RED_ECONOMIA', playerDesc: '+5% Integridad por oleada', enemyDesc: '+1.5%/s Regen enemiga', playerMod: { waveRepair: 5 }, enemyMod: { regenPerSec: 0.015 } },
  { id: 'eco_7', name: 'Inyección CPU', category: 'RED_ECONOMIA', playerDesc: '+240 CPU al instante', enemyDesc: '+14% Cantidad de enemigos', playerMod: {}, enemyMod: { spawnCountMult: 0.14 }, instantCpu: 240 },
  { id: 'eco_8', name: 'Backup de Emergencia', category: 'RED_ECONOMIA', playerDesc: '+20% Integridad al instante', enemyDesc: '+12% Armadura enemiga', playerMod: {}, enemyMod: { armor: 0.12 }, instantIntegrityDelta: 20 },
  { id: 'eco_9', name: 'Bono de Subred', category: 'RED_ECONOMIA', playerDesc: '+160 CPU y +10% CPU/baja', enemyDesc: '+20% HP de Jefes', playerMod: { cpuKillMult: 0.1 }, enemyMod: { bossHpMult: 0.2 }, instantCpu: 160 },

  // 9 OVERCLOCK INESTABLE (ventaja + desventaja para el jugador)
  { id: 'ovc_1', name: 'Voltaje Extremo', category: 'OVERCLOCK_INESTABLE', playerDesc: '+34% Daño | +16% Costo torres', enemyDesc: '+20% HP enemigo', playerMod: { towerDamage: 0.34, costMult: 0.16 }, enemyMod: { hpMult: 0.2 } },
  { id: 'ovc_2', name: 'Frecuencia Límite', category: 'OVERCLOCK_INESTABLE', playerDesc: '+28% Cadencia | -12% Rango', enemyDesc: '+14% Velocidad enemiga', playerMod: { fireRate: 0.28, range: -0.12 }, enemyMod: { speedMult: 0.14 } },
  { id: 'ovc_3', name: 'Riesgo Calculado', category: 'OVERCLOCK_INESTABLE', playerDesc: '+25% Crítico | +20% Daño al Core', enemyDesc: '+14% Armadura enemiga', playerMod: { critChance: 0.25, coreDamageTakenMult: 0.2 }, enemyMod: { armor: 0.14 } },
  { id: 'ovc_4', name: 'Núcleo Inestable', category: 'OVERCLOCK_INESTABLE', playerDesc: '+45px Splash | -10% Integridad ahora', enemyDesc: '+18% Cantidad de enemigos', playerMod: { splashRadius: 45 }, enemyMod: { spawnCountMult: 0.18 }, instantIntegrityDelta: -10 },
  { id: 'ovc_5', name: 'Overclock Bruto', category: 'OVERCLOCK_INESTABLE', playerDesc: '+35% Daño Boss | +15% CD Skills', enemyDesc: '+28% HP de Jefes', playerMod: { bossDamage: 0.35, skillCdMult: 0.15 }, enemyMod: { bossHpMult: 0.28 } },
  { id: 'ovc_6', name: 'Liquidez Oscura', category: 'OVERCLOCK_INESTABLE', playerDesc: '+420 CPU ahora | -12% Daño torres', enemyDesc: '+15% Frecuencia de Spawn', playerMod: { towerDamage: -0.12 }, enemyMod: { spawnRateMult: 0.15 }, instantCpu: 420 },
  { id: 'ovc_7', name: 'Compilación Rápida', category: 'OVERCLOCK_INESTABLE', playerDesc: '-25% Costo | -10% Cadencia', enemyDesc: '+14% Evasión enemiga', playerMod: { costMult: -0.25, fireRate: -0.1 }, enemyMod: { evasion: 0.14 } },
  { id: 'ovc_8', name: 'Purga Agresiva', category: 'OVERCLOCK_INESTABLE', playerDesc: '-28% CD Skills | +12% Costo', enemyDesc: '+2%/s Regen enemiga', playerMod: { skillCdMult: -0.28, costMult: 0.12 }, enemyMod: { regenPerSec: 0.02 } },
  { id: 'ovc_9', name: 'Cañón de Cristal', category: 'OVERCLOCK_INESTABLE', playerDesc: '+24% Rango y +20% Daño | -12% Integridad', enemyDesc: '+24% Daño enemigo al Core', playerMod: { range: 0.24, towerDamage: 0.2 }, enemyMod: { coreDamageMult: 0.24 }, instantIntegrityDelta: -12 },
];

export function getScaledTowerCost(baseCost: number, modifiers?: RunModifiers): number {
  const mult = modifiers?.player?.costMult;
  const safeMult = typeof mult === 'number' && Number.isFinite(mult) ? mult : 1;
  return Math.max(10, Math.round(baseCost * safeMult));
}

export function drawExpansionCards(usedIds: string[], count = 3): ProtocolCard[] {
  let pool = PROTOCOL_CARDS.filter((c) => !usedIds.includes(c.id));
  if (pool.length < count) {
    pool = [...PROTOCOL_CARDS];
  }
  const copy = [...pool];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy.slice(0, count);
}
