import { ENEMY_CONFIGS, NEON_PALETTE, TOWER_CONFIGS, type BossType, type EnemyType, type TowerType } from '../../config/gameConfig.ts';
import { BOSS_META } from '../../entities/BossBehaviors.ts';
import type { BossSpriteKey, EnemySpriteKey, TowerSpriteKey } from '../../utils/SpriteFactory.ts';

export { getSynergiesForTower, type SynergyRecipe, type SynergySimNode } from './CodexSynergies.ts';

export type CodexTab = 'TOWERS' | 'THREATS' | 'BOSSES';

export interface CodexStatBar {
  readonly label: string; readonly ratio: number; readonly valueText: string; readonly color: number;
}

export interface CodexEntry {
  readonly id: string; readonly tab: CodexTab; readonly towerType?: TowerType; readonly enemyType?: EnemyType;
  readonly name: string; readonly shortName: string; readonly badgeText: string; readonly role: string;
  readonly color: number; readonly colorHex: string; readonly spriteKind: 'TOWER' | 'ENEMY' | 'BOSS';
  readonly towerSprite?: TowerSpriteKey; readonly enemySprite?: EnemySpriteKey; readonly bossSprite?: BossSpriteKey;
  readonly previewScale: number; readonly lore: string;
  readonly stats: readonly [CodexStatBar, CodexStatBar, CodexStatBar, CodexStatBar];
}

const hex = (c: number): string => `#${c.toString(16).padStart(6, '0')}`;

function towerEntry(
  type: TowerType, sprite: TowerSpriteKey, shortName: string, role: string, lore: string,
  dmgR: number, rateR: number, rngR: number, costR: number,
): CodexEntry {
  const cfg = TOWER_CONFIGS[type];
  return {
    id: type, tab: 'TOWERS', towerType: type, name: cfg.label.toUpperCase(), shortName,
    badgeText: `${cfg.costCpu} CPU`, role, color: cfg.color, colorHex: hex(cfg.color),
    spriteKind: 'TOWER', towerSprite: sprite, previewScale: 1.45, lore,
    stats: [
      { label: 'DAÑO', ratio: dmgR, valueText: `${cfg.damage}`, color: NEON_PALETTE.red },
      { label: 'CADENCIA', ratio: rateR, valueText: `${(1000 / cfg.cooldownMs).toFixed(1)}/s`, color: NEON_PALETTE.cyan },
      { label: 'ALCANCE', ratio: rngR, valueText: `${cfg.range}px`, color: NEON_PALETTE.green },
      { label: 'COSTE', ratio: costR, valueText: `${cfg.costCpu} CPU`, color: NEON_PALETTE.yellow },
    ],
  };
}

function threatEntry(
  type: Exclude<EnemyType, BossType>, sprite: EnemySpriteKey, shortName: string, badge: string, role: string,
  lore: string, armorText: string, armorR: number, threatR: number,
): CodexEntry {
  const cfg = ENEMY_CONFIGS[type];
  return {
    id: type, tab: 'THREATS', enemyType: type, name: cfg.label.toUpperCase(), shortName,
    badgeText: badge, role, color: cfg.color, colorHex: hex(cfg.color),
    spriteKind: 'ENEMY', enemySprite: sprite, previewScale: 1.55, lore,
    stats: [
      { label: 'INTEGRIDAD', ratio: Math.min(1, cfg.maxHp / 500), valueText: `${cfg.maxHp} HP`, color: NEON_PALETTE.green },
      { label: 'VELOCIDAD', ratio: Math.min(1, cfg.speed / 180), valueText: `${cfg.speed}`, color: NEON_PALETTE.cyan },
      { label: 'BLINDAJE', ratio: armorR, valueText: armorText, color: NEON_PALETTE.purple },
      { label: 'AMENAZA', ratio: threatR, valueText: `-${cfg.integrityDamage}% CORE`, color: NEON_PALETTE.red },
    ],
  };
}

function bossEntry(type: BossType, role: string, lore: string, armorText: string, armorR: number): CodexEntry {
  const cfg = ENEMY_CONFIGS[type]; const meta = BOSS_META[type];
  return {
    id: type, tab: 'BOSSES', enemyType: type, name: meta.name, shortName: meta.short,
    badgeText: 'CLASE OMEGA', role, color: meta.color, colorHex: meta.colorHex,
    spriteKind: 'BOSS', bossSprite: meta.sprite, previewScale: 1.25, lore,
    stats: [
      { label: 'INTEGRIDAD', ratio: Math.min(1, cfg.maxHp / 3900), valueText: `${cfg.maxHp} HP`, color: NEON_PALETTE.green },
      { label: 'VELOCIDAD', ratio: Math.min(1, cfg.speed / 60), valueText: `${cfg.speed}`, color: NEON_PALETTE.cyan },
      { label: 'BLINDAJE', ratio: armorR, valueText: armorText, color: NEON_PALETTE.purple },
      { label: 'AMENAZA', ratio: 1, valueText: 'LETAL 100%', color: NEON_PALETTE.red },
    ],
  };
}

export const CODEX_TOWERS: readonly CodexEntry[] = [
  towerEntry('firewall', 'FIREWALL', 'FIREWALL', 'INTERCEPTOR DE RÁFAGA RÁPIDA',
    'Dispara pernos de plasma de alta cadencia. Escala de forma letal con Mesh Overclock y bonos Relay sobre objetivos ralentizados o corroídos.', 0.25, 0.95, 0.52, 0.3),
  towerEntry('sandbox', 'SANDBOX', 'SANDBOX', 'CAMPO DE CONTENCIÓN CRIOGÉNICA',
    'Emite un pulso continuo en área que ralentiza 50% a todas las amenazas en su radio. Activa Relay Amplification (+20% daño) para torres aliadas.', 0.12, 0.68, 0.44, 0.44),
  towerEntry('antivirus', 'ANTIVIRUS', 'ANTIVIRUS', 'CAÑÓN LÁSER DE ALTA PRECISIÓN',
    'Descarga un haz instantáneo de largo alcance e impacto masivo que no puede ser evadido por proyectiles directos.', 0.85, 0.32, 0.76, 0.74),
  towerEntry('emp', 'EMP', 'EMP', 'DISRUPTOR ELECTROMAGNÉTICO EN ÁREA',
    'Libera ondas magnéticas en área que marcan objetivos con EMP por 1.8s. Enlazado con Tesla Coil otorga +2 saltos de arco eléctrico.', 0.44, 0.26, 0.5, 0.59),
  towerEntry('tesla', 'TESLA', 'TESLA COIL', 'ARCO ELÉCTRICO EN CADENA',
    'Dispara rayos que saltan entre hasta 4 enemigos cercanos (6 en sinergia con EMP). Devastador contra enjambres Botnet Swarmer y DDoS.', 0.38, 0.62, 0.52, 0.65),
  towerEntry('honeypot', 'HONEYPOT', 'HONEYPOT', 'CEBO MAGNÉTICO / CONTROL TÁCTICO',
    'Atrae la prioridad de interferencias, EMP e inversiones de jefes protegiendo a tus torres de daño. Aplica +25% vulnerabilidad en su aura.', 0.08, 0.74, 0.48, 0.47),
  towerEntry('railgun', 'RAILGUN', 'RAILGUN', 'CAÑÓN DE PERFORACIÓN EXTREMA',
    'Alcance masivo y cadencia lenta. Dispara un haz lineal que atraviesa en fila a todos los enemigos alineados e ignora el 70% del blindaje.', 1.0, 0.18, 1.0, 1.0),
  towerEntry('nanite', 'NANITE', 'NANITE', 'NUBE CORROSIVA / ANTI-REGEN',
    'Libera nubes persistentes de nanobots sobre la pista que infligen daño corrosivo acumulable por segundo y reducen 65% la regeneración de jefes.', 0.42, 0.44, 0.54, 0.82),
  towerEntry('scanner', 'SCANNER', 'SCANNER', 'ESCANEO AUTOMÁTICO ANTI-SPYWARE',
    'Torre pasiva de nivel único. Escanea su radio cada 4s con contador propio (25 CPU inicial; escala tras 175 usos hasta tope 2500 CPU) para exponer a Spyware.', 0.05, 0.4, 0.48, 0.51),
];

export const CODEX_THREATS: readonly CodexEntry[] = [
  threatEntry('common_virus', 'COMMON_VIRUS', 'VIRUS', 'NIVEL I', 'INSECTO VELOZ', 'Despliegue rápido y baja HP. Sigue la ruta estándar en oleadas continuas.', 'NULO', 0.08, 0.2),
  threatEntry('dos_pkg', 'DOS_PKG', 'DoS PKG', 'NIVEL II', 'PAQUETE FRACTURABLE', 'Aparece en grupo por todos los carriles; al entrar al último tramo muestra telegraph de 0.6s y se divide en unidades DoS.', 'ESTÁNDAR', 0.25, 0.45),
  threatEntry('dos', 'DOS', 'DoS', 'NIVEL I', 'UNIDAD DIVIDIDA', 'Rápida y compacta. Inflige 5% de daño de integridad al servidor y no puede volver a dividirse.', 'NULO', 0.08, 0.28),
  threatEntry('spyware', 'SPYWARE', 'SPYWARE', 'SIGILO', 'INFILTRADOR DE FONDO', 'Opera oculto en segundo plano; cada 40s abre un casteo visible de 6s para borrar 1 torre y permanece 1.5s expuesto tras borrarla.', 'CAPA FONDO', 0.85, 0.9),
  threatEntry('ddos', 'DDOS', 'DDOS', 'NIVEL I', 'ENJAMBRE VELOZ', 'Paquetes ligeros de alta velocidad enviados en masa para saturar defensas lentas.', 'NULO', 0.08, 0.25),
  threatEntry('trojan', 'TROJAN', 'TROYANO', 'NIVEL II', 'CONTENEDOR BIFURCADO', 'Al destruirse se divide en 2 Mini-Paquetes rápidos que siguen avanzando.', 'ESTÁNDAR', 0.25, 0.4),
  threatEntry('trojan_mini', 'TROJAN_MINI', 'MINI-PKT', 'NIVEL I', 'FRAGMENTO RESIDUAL', 'Sub-paquete ágil liberado tras destruir un Troyano.', 'NULO', 0.08, 0.2),
  threatEntry('encrypted', 'ENCRYPTED', 'ENCRYPTED', 'NIVEL III', 'PAQUETE ESCUDADO', 'Protegido por 3 capas de escudo cuántico que absorben impactos completos.', '3 ESCUDOS', 0.78, 0.6),
  threatEntry('worm', 'WORM', 'WORM', 'NIVEL II', 'GUSANO REGENERATIVO', 'Regenera 5% de su integridad máxima por segundo tras evitar daño brevemente.', 'REGEN 5%/s', 0.45, 0.5),
  threatEntry('zero_day', 'ZERO_DAY', 'ZERO-DAY', 'NIVEL III', 'INFILTRADOR EVASIVO', 'Exploit furtivo ultrarrápido con 25% de evasión frente a proyectiles directos.', '25% EVASIÓN', 0.62, 0.72),
  threatEntry('ransomware', 'RANSOMWARE', 'RANSOM', 'NIVEL IV', 'ACORAZADO PESADO', 'Altísima integridad e inflige 25% de daño crítico al Core Server.', 'PESADO', 0.88, 0.92),
  threatEntry('trojan_carrier', 'TROJAN_CARRIER', 'CARRIER', 'NIVEL III', 'PORTADOR BLINDADO', 'Blindaje medio con escudo inicial; al morir libera 3 paquetes DDoS rápidos en su posición.', '1 ESC + 3 BOT', 0.66, 0.74),
  threatEntry('proxy_mimic', 'PROXY_MIMIC', 'MIMIC', 'NIVEL III', 'CAMALEÓN ADAPTATIVO', 'Copia resistencia (-45% daño) al tipo de torre que lo golpeó por 4.5s y cambia de color.', 'ADAPTATIVO', 0.72, 0.68),
  threatEntry('botnet_swarmer', 'BOTNET_SWARMER', 'SWARMER', 'NIVEL II', 'FORMACIÓN ACELERADA', 'Viaja en enjambres compactos de 6–8 unidades y gana hasta +60% velocidad junto a aliados.', 'ENJAMBRE', 0.18, 0.45),
  threatEntry('cryptominer', 'CRYPTOMINER', 'MINER', 'NIVEL III', 'SIFÓN ECONÓMICO', 'Roba 6 CPU cada 1.5s mientras camina vivo. Al destruirlo devuelve el botín con +50% interés.', 'SIFÓN CPU', 0.52, 0.65),
];

export const CODEX_BOSSES: readonly CodexEntry[] = [
  bossEntry('worm_boss', 'INFESTACIÓN POR UMBRAL (75/50/25%)', 'Se detiene e invulnerabiliza al cruzar 75%, 50% y 25% HP (telegraph 1.2s) e infesta 4 torres (-10% daño y -5% cadencia por stack, hasta 5 stacks de 4s).', 'CAST LOCK', 0.88),
  bossEntry('trojan_boss', 'CORRUPCIÓN GLOBAL DE ACTIVAS (70/40%)', 'Al cruzar 70% y 40% HP (telegraph 1.5s) corrompe 1 habilidad activa equipada al azar y la dispara de inmediato contra toda tu red.', 'CORRUPCIÓN', 0.92),
  bossEntry('ddos_overlord', 'PORTAL DE ENJAMBRE E INTERFERENCIA', 'Cada 6s abre un portal ígneo e invoca 4–6 paquetes rápidos. Emite un aura roja que reduce 25% la cadencia de torres cercanas.', 'AURA -25% CAD', 0.68),
  bossEntry('emp_juggernaut', 'COLOSO BLINDADO ELECTROMAGNÉTICO', 'Escudo hexagonal cian (+30% HP) regenerable tras 7s sin críticos. Cada 7s detona una onda EMP que aturde torres cercanas por 2.2s.', 'ESCUDO HEX 30%', 0.98),
  bossEntry('zero_day_phantom', 'ESPECTRO DE FASE Y GLITCH', 'Velocidad extrema con estela fantasma. Cada 5s activa Fase Stealth por 2s (+35% velocidad y 60% evasión a proyectiles directos).', '60% STEALTH', 0.76),
  bossEntry('rootkit_hydra', 'HIDRA REGENERATIVA MULTINODO', 'Regenera integridad constantemente. Al cruzar 66% y 33% HP libera una onda verde, cambia de tono y bifurca 2 clones de élite.', 'REGEN + CLONES', 0.84),
  bossEntry('botnet_hivemind', 'NÚCLEO COLMENA SINCRONIZADO', 'Cada 8s otorga escudos compartidos (+2 capas) a todos los enemigos en pantalla y despliega un enjambre sincronizado de 5 Botnet Swarmers.', 'ESCUDO GLOBAL', 0.9),
  bossEntry('quantum_decryptor', 'DISTORSIONADOR DE FASE CUÁNTICA', 'Cada 9s se teletransporta 130px adelante dejando un rastro cuántico e invierte durante 4.5s la prioridad de disparo de las torres cercanas.', 'BLINK + INVERT', 0.82),
];

export function getCodexEntries(tab: CodexTab): readonly CodexEntry[] {
  return tab === 'TOWERS' ? CODEX_TOWERS : tab === 'THREATS' ? CODEX_THREATS : CODEX_BOSSES;
}
