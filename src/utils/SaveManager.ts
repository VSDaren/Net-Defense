import { ALL_RANGE_SKILLS, type SkillId } from '../config/gameConfig.ts';
import { createDefaultModifiers, type RunModifiers } from '../config/protocolCards.ts';

export interface SavedTower {
  socketId: string;
  type: string;
  level: number;
  instanceId?: string;
  scanCount?: number;
}

export interface SaveData {
  seed: number;
  phase: number;
  wave: number;
  cpu: number;
  integrity: number;
  towers: SavedTower[];
  scannerUsageByInstance?: Record<string, number>;
  modifiers?: RunModifiers;
  usedCardIds?: string[];
}

export interface MetaProgress {
  cryptos: number;
  unlockedSkills: string[];
  equippedSkills: string[];
}

export const SCANNER_BASE_COST_CPU = 25;
export const SCANNER_FIRST_STEP_USES = 175;
export const SCANNER_STEP_INTERVAL = 50;
export const SCANNER_MAX_COST_CPU = 2500;

export function getScannerScanCost(instanceScans: number): number {
  const scans = Math.max(0, Math.floor(instanceScans));
  if (scans < SCANNER_FIRST_STEP_USES) { return SCANNER_BASE_COST_CPU; }
  const tier = Math.floor((scans - SCANNER_FIRST_STEP_USES) / SCANNER_STEP_INTERVAL);
  return Math.min(SCANNER_MAX_COST_CPU, 150 + 100 * tier + 25 * tier * tier);
}

const SAVE_KEY = 'net_defense_save_v1';
const META_KEY = 'net_defense_meta_v1';
const MAX_EQUIPPED_SKILLS = 2;

function sanitizeUsageMap(raw: unknown): Record<string, number> {
  if (typeof raw !== 'object' || raw === null) { return {}; }
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof k === 'string' && typeof v === 'number' && Number.isFinite(v) && v >= 0) {
      out[k] = Math.floor(v);
    }
  }
  return out;
}

function parseSaveData(value: unknown): SaveData | null {
  if (typeof value !== 'object' || value === null) {
    return null;
  }
  const obj = value as Record<string, unknown>;
  if (
    typeof obj['phase'] !== 'number' ||
    typeof obj['wave'] !== 'number' ||
    typeof obj['cpu'] !== 'number' ||
    typeof obj['integrity'] !== 'number' ||
    !Array.isArray(obj['towers'])
  ) {
    return null;
  }
  const usageMap = sanitizeUsageMap(obj['scannerUsageByInstance']);
  const towers: SavedTower[] = [];
  for (const rawTower of obj['towers']) {
    if (typeof rawTower !== 'object' || rawTower === null) { return null; }
    const item = rawTower as Record<string, unknown>;
    if (typeof item['socketId'] !== 'string' || typeof item['type'] !== 'string' || typeof item['level'] !== 'number') {
      return null;
    }
    const instanceId = typeof item['instanceId'] === 'string' && item['instanceId'].length > 0 ? item['instanceId'] : undefined;
    const rawScan = typeof item['scanCount'] === 'number' && Number.isFinite(item['scanCount']) && item['scanCount'] >= 0
      ? Math.floor(item['scanCount'])
      : (instanceId ? (usageMap[instanceId] ?? 0) : 0);
    towers.push({ socketId: item['socketId'], type: item['type'], level: item['level'], instanceId, scanCount: rawScan });
  }
  const seed = typeof obj['seed'] === 'number' && Number.isFinite(obj['seed']) ? obj['seed'] : Date.now();
  const defMods = createDefaultModifiers();
  const rawMods = obj['modifiers'] as Partial<RunModifiers> | undefined;
  const modifiers: RunModifiers = {
    player: { ...defMods.player, ...(rawMods?.player ?? {}) },
    enemy: { ...defMods.enemy, ...(rawMods?.enemy ?? {}) },
  };
  const usedCardIds = Array.isArray(obj['usedCardIds'])
    ? obj['usedCardIds'].filter((x): x is string => typeof x === 'string')
    : [];
  return {
    seed,
    phase: obj['phase'],
    wave: obj['wave'],
    cpu: obj['cpu'],
    integrity: obj['integrity'],
    towers,
    scannerUsageByInstance: usageMap,
    modifiers,
    usedCardIds,
  };
}

export class SaveManager {
  public static save(data: SaveData): void {
    try {
      window.localStorage.setItem(SAVE_KEY, JSON.stringify(data));
    } catch {
      // Ignore storage quota or private mode errors.
    }
  }

  public static load(): SaveData | null {
    try {
      const raw = window.localStorage.getItem(SAVE_KEY);
      if (!raw) { return null; }
      return parseSaveData(JSON.parse(raw) as unknown);
    } catch {
      return null;
    }
  }

  public static hasSave(): boolean {
    return SaveManager.load() !== null;
  }

  public static clear(): void {
    try {
      window.localStorage.removeItem(SAVE_KEY);
    } catch {
      // Ignore storage errors.
    }
  }

  public static getMeta(): MetaProgress {
    const fallback: MetaProgress = { cryptos: 0, unlockedSkills: ['PURGE'], equippedSkills: ['PURGE'] };
    try {
      const raw = window.localStorage.getItem(META_KEY);
      if (!raw) { return fallback; }
      const obj = JSON.parse(raw) as Record<string, unknown>;
      const cryptos = typeof obj['cryptos'] === 'number' && obj['cryptos'] >= 0 ? Math.floor(obj['cryptos']) : 0;
      const unlocked = Array.isArray(obj['unlockedSkills'])
        ? obj['unlockedSkills'].filter((x): x is string => typeof x === 'string' && x in ALL_RANGE_SKILLS)
        : [];
      if (!unlocked.includes('PURGE')) { unlocked.unshift('PURGE'); }
      const equipped = Array.isArray(obj['equippedSkills'])
        ? obj['equippedSkills'].filter((x): x is string => typeof x === 'string' && unlocked.includes(x)).slice(0, MAX_EQUIPPED_SKILLS)
        : ['PURGE'];
      return { cryptos, unlockedSkills: [...new Set(unlocked)], equippedSkills: [...new Set(equipped)] };
    } catch {
      return fallback;
    }
  }

  private static saveMeta(meta: MetaProgress): void {
    try {
      window.localStorage.setItem(META_KEY, JSON.stringify(meta));
    } catch {
      // Ignore storage errors.
    }
  }

  public static addCryptos(amount: number): MetaProgress {
    const meta = SaveManager.getMeta();
    meta.cryptos = Math.max(0, meta.cryptos + Math.floor(amount));
    SaveManager.saveMeta(meta);
    return meta;
  }

  public static unlockSkill(id: string): boolean {
    if (!(id in ALL_RANGE_SKILLS)) { return false; }
    const meta = SaveManager.getMeta();
    if (meta.unlockedSkills.includes(id)) { return false; }
    const cost = ALL_RANGE_SKILLS[id as SkillId].costCryptos;
    if (meta.cryptos < cost) { return false; }
    meta.cryptos -= cost;
    meta.unlockedSkills.push(id);
    if (meta.equippedSkills.length < MAX_EQUIPPED_SKILLS) {
      meta.equippedSkills.push(id);
    }
    SaveManager.saveMeta(meta);
    return true;
  }

  public static toggleEquipSkill(id: string): MetaProgress {
    const meta = SaveManager.getMeta();
    if (!meta.unlockedSkills.includes(id)) { return meta; }
    const idx = meta.equippedSkills.indexOf(id);
    if (idx >= 0) {
      meta.equippedSkills.splice(idx, 1);
    } else if (meta.equippedSkills.length < MAX_EQUIPPED_SKILLS) {
      meta.equippedSkills.push(id);
    }
    SaveManager.saveMeta(meta);
    return meta;
  }
}
