import { BOSS_ROTATION, type BossType, type EnemyType } from './gameConfig.ts';
import {
  IDEAL_SOCKET_OFFSET_MAX,
  IDEAL_SOCKET_OFFSET_MIN,
  MIN_LANE_TO_SOCKET_DIST,
  MIN_SOCKET_TO_SOCKET_DIST,
  buildSafeBranch,
  dedupePoints,
  pointToSegmentDist,
  routeCollidesWithSockets,
  snap10,
} from '../map/MapGeometry.ts';
import { PHASE_1_WAVE_TYPES, buildPhaseWaves } from '../map/WaveComposer.ts';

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

export function getBossTypeForPhase(phase: number): BossType {
  return BOSS_ROTATION[Math.max(0, Math.floor(phase / 2) - 1) % BOSS_ROTATION.length];
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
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
    const p1Sockets = this.generateSockets(1, p1.routes, [], routes, wanPorts, 8, p1Rng);
    const sockets: SocketCoord[] = [...p1Sockets];
    let newBranch: readonly Point2D[] = p1.routes[0];
    let newSockets: readonly SocketCoord[] = p1Sockets;
    let waves: readonly PhaseWaveConfig[] = PHASE_1_WAVE_TYPES.map(([intervalMs, types], i) => ({
      wave: i + 1, intervalMs, spawns: types.map((type, idx) => ({ type, routeIndex: idx % routes.length })),
    }));

    for (let p = 2; p <= clampedPhase; p += 1) {
      const rng = mulberry32(this.seed ^ Math.imul(p, 2654435761));
      const { branch, fullRoute, wan } = this.generateBranch(p, routes, sockets, wanPorts, rng);
      routes.push(fullRoute);
      wanPorts.push(wan);
      wanLabels.push(`PORT WAN ${p}`);
      newBranch = branch;
      newSockets = this.generateSockets(p, [branch], sockets, routes, wanPorts, 4 + (rng() > 0.4 ? 1 : 0), rng);
      sockets.push(...newSockets);
      waves = buildPhaseWaves(p, routes.length, rng);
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
      const y1 = snap10(170 + rng() * 80); const y2 = snap10(560 + rng() * 80); const y3 = snap10(160 + rng() * 80);
      const x1 = snap10(280 + rng() * 80); const x2 = snap10(600 + rng() * 80); const x3 = snap10(920 + rng() * 80);
      const r = dedupePoints([{ x: 70, y: y1 }, { x: x1, y: y1 }, { x: x1, y: y2 }, { x: x2, y: y2 }, { x: x2, y: y3 }, { x: x3, y: y3 }, { x: x3, y: 560 }, CORE_SERVER]);
      return { archetype: 'SERPENTINE', routes: [r], wanPorts: [r[0]], wanLabels: ['PORT WAN 1'] };
    }
    if (idx === 1) {
      const yTop = snap10(160 + rng() * 70); const yBot = snap10(580 + rng() * 70); const yMid = snap10(360 + rng() * 70);
      const xA = snap10(240 + rng() * 70); const xB = snap10(240 + rng() * 70);
      const xMerge = snap10(470 + rng() * 100); const xTurn = snap10(840 + rng() * 90); const yLate = snap10(180 + rng() * 90);
      const tail: Point2D[] = [{ x: xMerge, y: yMid }, { x: xTurn, y: yMid }, { x: xTurn, y: yLate }, { x: 1040, y: yLate }, { x: 1040, y: 560 }, CORE_SERVER];
      const rA = dedupePoints([{ x: 70, y: yTop }, { x: xA, y: yTop }, { x: xA, y: yMid }, ...tail]);
      const rB = dedupePoints([{ x: 70, y: yBot }, { x: xB, y: yBot }, { x: xB, y: yMid }, ...tail]);
      return { archetype: 'SPLIT_BUS', routes: [rA, rB], wanPorts: [rA[0], rB[0]], wanLabels: ['PORT WAN 1A', 'PORT WAN 1B'] };
    }
    if (idx === 2) {
      const yTop = snap10(150 + rng() * 50); const yMid = snap10(360 + rng() * 70); const yBot = snap10(610 + rng() * 60);
      const xRight = snap10(910 + rng() * 90); const xLeft = snap10(220 + rng() * 80); const xEnd = snap10(1020 + rng() * 50);
      const r = dedupePoints([{ x: 70, y: yTop }, { x: xRight, y: yTop }, { x: xRight, y: yMid }, { x: xLeft, y: yMid }, { x: xLeft, y: yBot }, { x: xEnd, y: yBot }, { x: xEnd, y: 560 }, CORE_SERVER]);
      return { archetype: 'PERIMETER_LOOP', routes: [r], wanPorts: [r[0]], wanLabels: ['PORT WAN 1'] };
    }
    const steps = 5 + (rng() > 0.5 ? 1 : 0);
    const pts: Point2D[] = [{ x: 70, y: snap10(170 + rng() * 70) }];
    for (let s = 1; s <= steps; s += 1) {
      const nextX = snap10(70 + (970 * s) / steps);
      const curY = pts[pts.length - 1].y;
      const nextY = s === steps ? 560 : snap10(s % 2 === 1 ? 520 + rng() * 140 : 160 + rng() * 140);
      pts.push({ x: nextX, y: curY }, { x: nextX, y: nextY });
    }
    pts.push(CORE_SERVER);
    const r = dedupePoints(pts);
    return { archetype: 'ZIGZAG_STEPS', routes: [r], wanPorts: [r[0]], wanLabels: ['PORT WAN 1'] };
  }

  private generateBranch(
    phase: number,
    existingRoutes: readonly (readonly Point2D[])[],
    existingSockets: readonly SocketCoord[],
    wanPorts: readonly Point2D[],
    rng: () => number,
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

    // Read & validate existing map/spots first so the new lane never overlaps any tower spot
    const ordered = [...candidates].sort(() => rng() - 0.5);
    if (ordered.length === 0) {
      ordered.push({ route: existingRoutes[0], idx: 1, pt: existingRoutes[0][1] });
    }

    for (const pick of ordered) {
      const built = buildSafeBranch(side, ring, pick.pt, existingSockets, wanPorts, rng);
      if (!routeCollidesWithSockets(built.branch, existingSockets, MIN_LANE_TO_SOCKET_DIST)) {
        return {
          branch: built.branch,
          fullRoute: dedupePoints([...built.branch, ...pick.route.slice(pick.idx + 1)]),
          wan: built.wan,
        };
      }
    }

    const fallbackPick = ordered[0];
    const safe = buildSafeBranch(side, ring + 1, fallbackPick.pt, existingSockets, wanPorts, rng);
    return {
      branch: safe.branch,
      fullRoute: dedupePoints([...safe.branch, ...fallbackPick.route.slice(fallbackPick.idx + 1)]),
      wan: safe.wan,
    };
  }

  private generateSockets(
    phase: number,
    sourceRoutes: readonly (readonly Point2D[])[],
    existingSockets: readonly SocketCoord[],
    allRoutes: readonly (readonly Point2D[])[],
    wanPorts: readonly Point2D[],
    target: number,
    rng: () => number,
  ): SocketCoord[] {
    const created: SocketCoord[] = [];
    const segs: Array<[Point2D, Point2D]> = [];
    for (const r of sourceRoutes) {
      for (let i = 0; i < r.length - 1; i += 1) {
        if (Math.hypot(r[i + 1].x - r[i].x, r[i + 1].y - r[i].y) >= 40) {
          segs.push([r[i], r[i + 1]]);
        }
      }
    }

    const isClear = (p: Point2D): boolean => {
      if (phase === 1 && (p.x < 105 || p.x > 1130 || p.y < 105 || p.y > 715)) { return false; }
      if (Math.hypot(p.x - CORE_SERVER.x, p.y - CORE_SERVER.y) < 92) { return false; }
      for (const w of wanPorts) { if (Math.hypot(p.x - w.x, p.y - w.y) < 84) { return false; } }
      for (const s of [...existingSockets, ...created]) {
        if (Math.hypot(p.x - s.x, p.y - s.y) < MIN_SOCKET_TO_SOCKET_DIST) { return false; }
      }
      let minLaneDist = Infinity;
      for (const r of allRoutes) {
        for (let i = 0; i < r.length - 1; i += 1) {
          const d = pointToSegmentDist(p, r[i], r[i + 1]);
          if (d < MIN_LANE_TO_SOCKET_DIST) { return false; }
          minLaneDist = Math.min(minLaneDist, d);
        }
      }
      return minLaneDist <= IDEAL_SOCKET_OFFSET_MAX + 12;
    };

    const pushSocket = (p: Point2D): void => {
      created.push({ id: phase === 1 ? `sock-${created.length + 1}` : `sock-p${phase}-${created.length + 1}`, x: p.x, y: p.y });
    };

    for (let attempt = 0; attempt < 260 && created.length < target && segs.length > 0; attempt += 1) {
      const [a, b] = segs[attempt % segs.length];
      const len = Math.hypot(b.x - a.x, b.y - a.y);
      const t = 0.14 + rng() * 0.72;
      const offsetMag = IDEAL_SOCKET_OFFSET_MIN + rng() * (IDEAL_SOCKET_OFFSET_MAX - IDEAL_SOCKET_OFFSET_MIN);
      const offset = offsetMag * (attempt % 2 === 0 ? 1 : -1);
      const c = {
        x: snap10(a.x + (b.x - a.x) * t - ((b.y - a.y) / len) * offset),
        y: snap10(a.y + (b.y - a.y) * t + ((b.x - a.x) / len) * offset),
      };
      if (isClear(c)) { pushSocket(c); }
    }

    if (phase === 1 && created.length < target) {
      for (let y = 120; y <= 700 && created.length < target; y += 30) {
        for (let x = 130; x <= 1110 && created.length < target; x += 30) {
          if (isClear({ x, y })) { pushSocket({ x, y }); }
        }
      }
    }
    return created;
  }
}

export function getMapStateUpToPhase(phase: number, seed = DEFAULT_MAP_SEED): PhaseMapConfig {
  return new MapGenerator(seed).getMapStateUpToPhase(phase);
}
export const PHASE_1_MAP: PhaseMapConfig = getMapStateUpToPhase(1, DEFAULT_MAP_SEED);
export const PHASE_2_MAP: PhaseMapConfig = getMapStateUpToPhase(2, DEFAULT_MAP_SEED);
export const MAP_PHASES: readonly PhaseMapConfig[] = [PHASE_1_MAP, PHASE_2_MAP];
