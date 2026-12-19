import { BOSS_ROTATION, type BossType, type EnemyType } from './gameConfig.ts';

export interface Point2D { readonly x: number; readonly y: number; }
export interface SocketCoord extends Point2D { readonly id: string; }
export interface WaveSpawn { readonly type: EnemyType; readonly routeIndex: number; }
export interface PhaseWaveConfig { readonly wave: number; readonly intervalMs: number; readonly spawns: readonly WaveSpawn[]; }
export interface MapBounds { readonly minX: number; readonly maxX: number; readonly minY: number; readonly maxY: number; }
export type Phase1Archetype = 'SERPENTINE' | 'SPLIT_BUS' | 'PERIMETER_LOOP' | 'ZIGZAG_STEPS';

export interface PhaseMapConfig {
  readonly phase: number;
  readonly seed: number;
  readonly archetype: Phase1Archetype;
  readonly name: string;
  readonly wanPort: Point2D;
  readonly wanPorts: readonly Point2D[];
  readonly wanLabels: readonly string[];
  readonly coreServer: Point2D;
  readonly waypoints: readonly Point2D[];
  readonly routes: readonly (readonly Point2D[])[];
  readonly newBranch: readonly Point2D[];
  readonly sockets: readonly SocketCoord[];
  readonly newSockets: readonly SocketCoord[];
  readonly waves: readonly PhaseWaveConfig[];
  readonly bounds: MapBounds;
}

export const DEFAULT_MAP_SEED = 1337;
const CORE_SERVER: Point2D = { x: 1200, y: 560 };

export function isBossPhase(phase: number): boolean { return phase >= 2 && phase % 2 === 0; }

export function getBossTypeForPhase(phase: number): BossType { return BOSS_ROTATION[Math.max(0, Math.floor(phase / 2) - 1) % BOSS_ROTATION.length]; }

const PHASE_1_WAVE_TYPES: readonly (readonly [number, readonly EnemyType[]])[] = [
  [720, ['ddos', 'ddos', 'ddos', 'ddos', 'ddos', 'ddos', 'ddos', 'ddos']],
  [640, ['ddos', 'ddos', 'trojan', 'ddos', 'ddos', 'ddos', 'trojan', 'ddos', 'ddos', 'ddos']],
  [580, ['ddos', 'ddos', 'trojan', 'ddos', 'ddos', 'ransomware', 'ddos', 'trojan', 'ddos', 'trojan', 'ddos', 'trojan']],
  [520, ['trojan', 'ddos', 'ddos', 'ransomware', 'ddos', 'trojan', 'ddos', 'ddos', 'trojan', 'ransomware', 'trojan', 'ddos', 'ddos', 'trojan']],
  [460, ['ransomware', 'ddos', 'trojan', 'ddos', 'trojan', 'ransomware', 'ddos', 'ddos', 'trojan', 'trojan', 'ransomware', 'ddos', 'trojan', 'ddos', 'trojan']],
];

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pointToSegmentDist(p: Point2D, a: Point2D, b: Point2D): number {
  const dx = b.x - a.x; const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) { return Math.hypot(p.x - a.x, p.y - a.y); }
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

function snap(v: number): number { return Math.round(v / 10) * 10; }

function dedupePoints(pts: readonly Point2D[]): Point2D[] {
  const out: Point2D[] = [];
  for (const pt of pts) {
    const prev = out[out.length - 1];
    if (!prev || Math.hypot(pt.x - prev.x, pt.y - prev.y) > 4) { out.push(pt); }
  }
  return out;
}

function computeBounds(routes: readonly (readonly Point2D[])[], sockets: readonly SocketCoord[]): MapBounds {
  let minX = 0; let maxX = 1280; let minY = 0; let maxY = 800;
  for (const route of routes) {
    for (const p of route) {
      minX = Math.min(minX, p.x - 140); maxX = Math.max(maxX, p.x + 140);
      minY = Math.min(minY, p.y - 120); maxY = Math.max(maxY, p.y + 120);
    }
  }
  for (const s of sockets) {
    minX = Math.min(minX, s.x - 100); maxX = Math.max(maxX, s.x + 100);
    minY = Math.min(minY, s.y - 100); maxY = Math.max(maxY, s.y + 100);
  }
  return { minX, maxX, minY, maxY };
}

export class MapGenerator {
  private readonly seed: number;

  constructor(seed = DEFAULT_MAP_SEED) { this.seed = seed >>> 0; }

  public getMapStateUpToPhase(targetPhase: number): PhaseMapConfig {
    const clampedPhase = Math.max(1, Math.floor(targetPhase));
    const p1Rng = mulberry32(this.seed ^ 0x9e3779b9);
    const p1 = this.generatePhase1Layout(p1Rng);
    const routes: (readonly Point2D[])[] = [...p1.routes];
    const wanPorts: Point2D[] = [...p1.wanPorts];
    const wanLabels: string[] = [...p1.wanLabels];
    const p1Sockets = this.generateSockets(1, p1.routes, [], routes, wanPorts, 7, 80, p1Rng);
    const sockets: SocketCoord[] = [...p1Sockets];
    let newBranch: readonly Point2D[] = p1.routes[0];
    let newSockets: readonly SocketCoord[] = p1Sockets;
    let waves: readonly PhaseWaveConfig[] = PHASE_1_WAVE_TYPES.map(([intervalMs, types], i) => ({
      wave: i + 1, intervalMs, spawns: types.map((type, idx) => ({ type, routeIndex: idx % routes.length })),
    }));

    for (let p = 2; p <= clampedPhase; p += 1) {
      const rng = mulberry32(this.seed ^ Math.imul(p, 2654435761));
      const { branch, fullRoute, wan } = this.generateBranch(p, routes, rng);
      routes.push(fullRoute);
      wanPorts.push(wan);
      wanLabels.push(`PORT WAN ${p}`);
      newBranch = branch;
      newSockets = this.generateSockets(p, [branch], sockets, routes, wanPorts, 4 + (rng() > 0.45 ? 1 : 0), 85, rng);
      sockets.push(...newSockets);
      waves = this.generateWaves(p, routes.length, rng);
    }

    return {
      phase: clampedPhase, seed: this.seed, archetype: p1.archetype,
      name: clampedPhase === 1 ? `Perímetro DMZ (${p1.archetype})` : `Sector Expansión ${clampedPhase}`,
      wanPort: wanPorts[0], wanPorts, wanLabels, coreServer: CORE_SERVER,
      waypoints: routes[0], routes, newBranch, sockets, newSockets, waves,
      bounds: computeBounds(routes, sockets),
    };
  }

  private generatePhase1Layout(rng: () => number): {
    archetype: Phase1Archetype; routes: Point2D[][]; wanPorts: Point2D[]; wanLabels: string[];
  } {
    const idx = Math.floor(rng() * 4);
    if (idx === 0) {
      const y1 = snap(160 + rng() * 90); const y2 = snap(560 + rng() * 90); const y3 = snap(150 + rng() * 90);
      const x1 = snap(280 + rng() * 80); const x2 = snap(600 + rng() * 80); const x3 = snap(920 + rng() * 80);
      const r = dedupePoints([{ x: 70, y: y1 }, { x: x1, y: y1 }, { x: x1, y: y2 }, { x: x2, y: y2 }, { x: x2, y: y3 }, { x: x3, y: y3 }, { x: x3, y: 560 }, CORE_SERVER]);
      return { archetype: 'SERPENTINE', routes: [r], wanPorts: [r[0]], wanLabels: ['PORT WAN 1'] };
    }
    if (idx === 1) {
      const yTop = snap(160 + rng() * 70); const yBot = snap(580 + rng() * 70); const yMid = snap(360 + rng() * 70);
      const xA = snap(240 + rng() * 70); const xB = snap(240 + rng() * 70);
      const xMerge = snap(470 + rng() * 100); const xTurn = snap(840 + rng() * 90); const yLate = snap(180 + rng() * 90);
      const tail: Point2D[] = [{ x: xMerge, y: yMid }, { x: xTurn, y: yMid }, { x: xTurn, y: yLate }, { x: 1040, y: yLate }, { x: 1040, y: 560 }, CORE_SERVER];
      const rA = dedupePoints([{ x: 70, y: yTop }, { x: xA, y: yTop }, { x: xA, y: yMid }, ...tail]);
      const rB = dedupePoints([{ x: 70, y: yBot }, { x: xB, y: yBot }, { x: xB, y: yMid }, ...tail]);
      return { archetype: 'SPLIT_BUS', routes: [rA, rB], wanPorts: [rA[0], rB[0]], wanLabels: ['PORT WAN 1A', 'PORT WAN 1B'] };
    }
    if (idx === 2) {
      const yTop = snap(150 + rng() * 50); const yMid = snap(360 + rng() * 70); const yBot = snap(610 + rng() * 60);
      const xRight = snap(910 + rng() * 90); const xLeft = snap(220 + rng() * 80); const xEnd = snap(1020 + rng() * 50);
      const r = dedupePoints([{ x: 70, y: yTop }, { x: xRight, y: yTop }, { x: xRight, y: yMid }, { x: xLeft, y: yMid }, { x: xLeft, y: yBot }, { x: xEnd, y: yBot }, { x: xEnd, y: 560 }, CORE_SERVER]);
      return { archetype: 'PERIMETER_LOOP', routes: [r], wanPorts: [r[0]], wanLabels: ['PORT WAN 1'] };
    }
    const steps = 5 + (rng() > 0.5 ? 1 : 0);
    const pts: Point2D[] = [{ x: 70, y: snap(170 + rng() * 70) }];
    for (let s = 1; s <= steps; s += 1) {
      const nextX = snap(70 + ((970) * s) / steps);
      const curY = pts[pts.length - 1].y;
      const nextY = s === steps ? 560 : snap(s % 2 === 1 ? 520 + rng() * 140 : 160 + rng() * 140);
      pts.push({ x: nextX, y: curY }, { x: nextX, y: nextY });
    }
    pts.push(CORE_SERVER);
    const r = dedupePoints(pts);
    return { archetype: 'ZIGZAG_STEPS', routes: [r], wanPorts: [r[0]], wanLabels: ['PORT WAN 1'] };
  }

  private generateBranch(
    phase: number, existingRoutes: readonly (readonly Point2D[])[], rng: () => number,
  ): { branch: Point2D[]; fullRoute: Point2D[]; wan: Point2D } {
    const ring = Math.floor((phase - 2) / 3) + 1;
    const side = (phase - 2) % 3;
    const candidates: Array<{ route: readonly Point2D[]; idx: number; pt: Point2D }> = [];
    for (const route of existingRoutes) {
      for (let i = 1; i < route.length - 1; i += 1) {
        if (Math.hypot(route[i].x - CORE_SERVER.x, route[i].y - CORE_SERVER.y) >= 220) {
          candidates.push({ route, idx: i, pt: route[i] });
        }
      }
    }
    const pick = candidates[Math.floor(rng() * candidates.length)] ?? { route: existingRoutes[0], idx: 1, pt: existingRoutes[0][1] };
    const j = pick.pt;
    let wan: Point2D;
    let rawBranch: Point2D[];
    if (side === 0) {
      wan = { x: snap(70 - ring * 130), y: snap(140 + rng() * 520) };
      const midX = snap(wan.x + (j.x - wan.x) * (0.45 + rng() * 0.2));
      rawBranch = [wan, { x: midX, y: wan.y }, { x: midX, y: j.y }, j];
    } else if (side === 1) {
      wan = { x: snap(160 + rng() * 780), y: snap(70 - ring * 110) };
      const midY = snap(wan.y + (j.y - wan.y) * (0.45 + rng() * 0.2));
      rawBranch = [wan, { x: wan.x, y: midY }, { x: j.x, y: midY }, j];
    } else {
      wan = { x: snap(160 + rng() * 780), y: snap(730 + ring * 110) };
      const midY = snap(wan.y + (j.y - wan.y) * (0.45 + rng() * 0.2));
      rawBranch = [wan, { x: wan.x, y: midY }, { x: j.x, y: midY }, j];
    }
    const branch = dedupePoints(rawBranch);
    return { branch, fullRoute: dedupePoints([...branch, ...pick.route.slice(pick.idx + 1)]), wan };
  }

  private generateSockets(
    phase: number, sourceRoutes: readonly (readonly Point2D[])[], existingSockets: readonly SocketCoord[],
    allRoutes: readonly (readonly Point2D[])[], wanPorts: readonly Point2D[], target: number, minDist: number, rng: () => number,
  ): SocketCoord[] {
    const created: SocketCoord[] = [];
    const segs: Array<[Point2D, Point2D]> = [];
    for (const r of sourceRoutes) {
      for (let i = 0; i < r.length - 1; i += 1) { if (Math.hypot(r[i + 1].x - r[i].x, r[i + 1].y - r[i].y) >= 35) { segs.push([r[i], r[i + 1]]); } }
    }
    const isClear = (p: Point2D): boolean => {
      if (phase === 1 && (p.x < 120 || p.x > 1110 || p.y < 120 || p.y > 700)) { return false; }
      if (Math.hypot(p.x - CORE_SERVER.x, p.y - CORE_SERVER.y) < 100) { return false; }
      for (const w of wanPorts) { if (Math.hypot(p.x - w.x, p.y - w.y) < 90) { return false; } }
      for (const s of [...existingSockets, ...created]) { if (Math.hypot(p.x - s.x, p.y - s.y) < minDist) { return false; } }
      for (const r of allRoutes) {
        for (let i = 0; i < r.length - 1; i += 1) { if (pointToSegmentDist(p, r[i], r[i + 1]) < minDist) { return false; } }
      }
      return true;
    };
    const pushSocket = (p: Point2D): void => {
      created.push({ id: phase === 1 ? `sock-${created.length + 1}` : `sock-p${phase}-${created.length + 1}`, x: p.x, y: p.y });
    };
    for (let attempt = 0; attempt < 160 && created.length < target && segs.length > 0; attempt += 1) {
      const [a, b] = segs[attempt % segs.length];
      const len = Math.hypot(b.x - a.x, b.y - a.y);
      const t = 0.15 + rng() * 0.7;
      const offset = (minDist + 10 + rng() * 54) * (rng() > 0.5 ? 1 : -1);
      const c = { x: snap(a.x + (b.x - a.x) * t - ((b.y - a.y) / len) * offset), y: snap(a.y + (b.y - a.y) * t + ((b.x - a.x) / len) * offset) };
      if (isClear(c)) { pushSocket(c); }
    }
    if (phase === 1 && created.length < target) {
      for (let y = 140; y <= 680 && created.length < target; y += 60) {
        for (let x = 160; x <= 1080 && created.length < target; x += 70) { if (isClear({ x, y })) { pushSocket({ x, y }); } }
      }
    }
    return created;
  }

  private generateWaves(phase: number, routeCount: number, rng: () => number): PhaseWaveConfig[] {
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
      if (bossPhase && w === 5) { spawns.push({ type: getBossTypeForPhase(phase), routeIndex: 0 }); }
      const total = bossPhase && w === 5 ? Math.max(12, Math.floor(baseCount * 0.55)) : baseCount;
      for (let i = 0; i < total; i += 1) {
        const roll = rng(); const rIdx = (i + w) % routeCount;
        if (roll < 0.08 && i + 5 < total) {
          const pack = 6 + Math.floor(rng() * 3);
          for (let k = 0; k < pack; k += 1) { spawns.push({ type: 'botnet_swarmer', routeIndex: rIdx }); }
          i += 4; continue;
        }
        let type: EnemyType = 'ddos';
        if (roll < ransomRate) { type = rng() < 0.38 ? 'trojan_carrier' : 'ransomware'; }
        else if (roll < ransomRate + zeroRate) { type = rng() < 0.4 ? 'proxy_mimic' : 'zero_day'; }
        else if (roll < ransomRate + zeroRate + wormRate) { type = rng() < 0.32 ? 'cryptominer' : 'worm'; }
        else if (roll < ransomRate + zeroRate + wormRate + encryptedRate) { type = 'encrypted'; }
        else if (roll < ransomRate + zeroRate + wormRate + encryptedRate + trojanRate) { type = 'trojan'; }
        spawns.push({ type, routeIndex: rIdx });
      }
      waves.push({ wave: waveNum, intervalMs, spawns });
    }
    return waves;
  }
}

export function getMapStateUpToPhase(phase: number, seed = DEFAULT_MAP_SEED): PhaseMapConfig { return new MapGenerator(seed).getMapStateUpToPhase(phase); }
export const PHASE_1_MAP: PhaseMapConfig = getMapStateUpToPhase(1, DEFAULT_MAP_SEED);
export const PHASE_2_MAP: PhaseMapConfig = getMapStateUpToPhase(2, DEFAULT_MAP_SEED);
export const MAP_PHASES: readonly PhaseMapConfig[] = [PHASE_1_MAP, PHASE_2_MAP];
