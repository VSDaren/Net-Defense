import { ALL_RANGE_SKILLS, type SkillId } from '../config/gameConfig.ts';
import { createDefaultModifiers, type RunModifiers } from '../config/protocolCards.ts';

export interface SavedTower {
  socketId: string;
  type: string;
  level: number;
}

export interface SaveData {
  seed: number;
  phase: number;
  wave: number;
  cpu: number;
  integrity: number;
  towers: Array<{ socketId: string; type: string; level: number }>;
  modifiers?: RunModifiers;
  usedCardIds?: string[];
}

export interface MetaProgress {
  cryptos: number;
  unlockedSkills: string[];
  equippedSkills: string[];
  scannerScans: number;
}

export const SCANNER_MAX_COST_CPU = 2500;

export function getScannerScanCost(totalScans: number): number {
  const scans = Math.max(0, Math.floor(totalScans));
  if (scans < 100) { return 50; }
  const tier = Math.floor((scans - 100) / 50);
  return Math.min(SCANNER_MAX_COST_CPU, 150 + 100 * tier + 25 * tier * tier);
}

const SAVE_KEY = 'net_defense_save_v1';
const META_KEY = 'net_defense_meta_v1';
const MAX_EQUIPPED_SKILLS = 2;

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
  const validTowers = obj['towers'].every((t) => {
    if (typeof t !== 'object' || t === null) { return false; }
    const item = t as Record<string, unknown>;
    return typeof item['socketId'] === 'string' && typeof item['type'] === 'string' && typeof item['level'] === 'number';
  });
  if (!validTowers) {
    return null;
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
    towers: obj['towers'] as Array<{ socketId: string; type: string; level: number }>,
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
      if (!raw) {
        return null;
      }
      const parsed: unknown = JSON.parse(raw);
      return parseSaveData(parsed);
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
    const fallback: MetaProgress = { cryptos: 0, unlockedSkills: ['PURGE'], equippedSkills: ['PURGE'], scannerScans: 0 };
    try {
      const raw = window.localStorage.getItem(META_KEY);
      if (!raw) { return fallback; }
      const obj = JSON.parse(raw) as Record<string, unknown>;
      const cryptos = typeof obj['cryptos'] === 'number' && obj['cryptos'] >= 0 ? Math.floor(obj['cryptos']) : 0;
      const scannerScans = typeof obj['scannerScans'] === 'number' && obj['scannerScans'] >= 0 ? Math.floor(obj['scannerScans']) : 0;
      const unlocked = Array.isArray(obj['unlockedSkills'])
        ? obj['unlockedSkills'].filter((x): x is string => typeof x === 'string' && x in ALL_RANGE_SKILLS)
        : [];
      if (!unlocked.includes('PURGE')) { unlocked.unshift('PURGE'); }
      const equipped = Array.isArray(obj['equippedSkills'])
        ? obj['equippedSkills'].filter((x): x is string => typeof x === 'string' && unlocked.includes(x)).slice(0, MAX_EQUIPPED_SKILLS)
        : ['PURGE'];
      return { cryptos, unlockedSkills: [...new Set(unlocked)], equippedSkills: [...new Set(equipped)], scannerScans };
    } catch {
      return fallback;
    }
  }

  public static getScannerScans(): number {
    return SaveManager.getMeta().scannerScans;
  }

  public static getCurrentScannerCost(): number {
    return getScannerScanCost(SaveManager.getScannerScans());
  }

  public static incrementScannerScans(): number {
    const meta = SaveManager.getMeta();
    meta.scannerScans += 1;
    SaveManager.saveMeta(meta);
    return meta.scannerScans;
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
