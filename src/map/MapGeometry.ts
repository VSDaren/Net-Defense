import type { Point2D, SocketCoord } from '../config/mapPhases.ts';

export const LANE_Visual_HALF_WIDTH = 16;
export const SOCKET_VISUAL_RADIUS = 26;
export const MIN_LANE_TO_SOCKET_DIST = 54;
export const IDEAL_SOCKET_OFFSET_MIN = 56;
export const IDEAL_SOCKET_OFFSET_MAX = 72;
export const MIN_SOCKET_TO_SOCKET_DIST = 74;

export function snap10(v: number): number {
  return Math.round(v / 10) * 10;
}

export function pointToSegmentDist(p: Point2D, a: Point2D, b: Point2D): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) {
    return Math.hypot(p.x - a.x, p.y - a.y);
  }
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

export function routeCollidesWithSockets(
  route: readonly Point2D[],
  sockets: readonly Point2D[],
  minClearance = MIN_LANE_TO_SOCKET_DIST,
): boolean {
  if (sockets.length === 0 || route.length < 2) {
    return false;
  }
  for (let i = 0; i < route.length - 1; i += 1) {
    const a = route[i];
    const b = route[i + 1];
    for (const sock of sockets) {
      if (pointToSegmentDist(sock, a, b) < minClearance) {
        return true;
      }
    }
  }
  return false;
}

export function dedupePoints(pts: readonly Point2D[]): Point2D[] {
  const out: Point2D[] = [];
  for (const pt of pts) {
    const prev = out[out.length - 1];
    if (!prev || Math.hypot(pt.x - prev.x, pt.y - prev.y) > 4) {
      out.push(pt);
    }
  }
  return out;
}

export function buildSafeBranch(
  side: number,
  ring: number,
  junction: Point2D,
  existingSockets: readonly SocketCoord[],
  wanPorts: readonly Point2D[],
  rng: () => number,
): { branch: Point2D[]; wan: Point2D } {
  const isWanSafe = (w: Point2D): boolean => {
    for (const p of wanPorts) {
      if (Math.hypot(w.x - p.x, w.y - p.y) < 100) {
        return false;
      }
    }
    for (const s of existingSockets) {
      if (Math.hypot(w.x - s.x, w.y - s.y) < 92) {
        return false;
      }
    }
    return true;
  };

  let fallback: { branch: Point2D[]; wan: Point2D } | null = null;
  let bestMinDist = -1;

  for (let attempt = 0; attempt < 96; attempt += 1) {
    let wan: Point2D;
    let raw: Point2D[];
    const ratio = 0.25 + ((attempt * 0.13 + rng() * 0.5) % 0.6);

    if (side === 0) {
      wan = { x: snap10(70 - ring * 140 - Math.floor(attempt / 24) * 50), y: snap10(120 + rng() * 560) };
      const midX = snap10(wan.x + (junction.x - wan.x) * ratio);
      raw = [wan, { x: midX, y: wan.y }, { x: midX, y: junction.y }, junction];
    } else if (side === 1) {
      wan = { x: snap10(140 + rng() * 820), y: snap10(70 - ring * 125 - Math.floor(attempt / 24) * 50) };
      const midY = snap10(wan.y + (junction.y - wan.y) * ratio);
      raw = [wan, { x: wan.x, y: midY }, { x: junction.x, y: midY }, junction];
    } else {
      wan = { x: snap10(140 + rng() * 820), y: snap10(730 + ring * 125 + Math.floor(attempt / 24) * 50) };
      const midY = snap10(wan.y + (junction.y - wan.y) * ratio);
      raw = [wan, { x: wan.x, y: midY }, { x: junction.x, y: midY }, junction];
    }

    const branch = dedupePoints(raw);
    if (!isWanSafe(wan)) {
      continue;
    }
    if (!routeCollidesWithSockets(branch, existingSockets, MIN_LANE_TO_SOCKET_DIST)) {
      return { branch, wan };
    }

    let minDist = Infinity;
    for (let i = 0; i < branch.length - 1; i += 1) {
      for (const s of existingSockets) {
        minDist = Math.min(minDist, pointToSegmentDist(s, branch[i], branch[i + 1]));
      }
    }
    if (minDist > bestMinDist) {
      bestMinDist = minDist;
      fallback = { branch, wan };
    }
  }

  if (fallback && bestMinDist >= MIN_LANE_TO_SOCKET_DIST) {
    return fallback;
  }

  // Deterministic perimeter dogleg guaranteed to route outside existing socket field
  const minSockX = existingSockets.reduce((acc, s) => Math.min(acc, s.x), 70) - 90;
  const minSockY = existingSockets.reduce((acc, s) => Math.min(acc, s.y), 70) - 90;
  const maxSockY = existingSockets.reduce((acc, s) => Math.max(acc, s.y), 730) + 90;
  const safeX = snap10(minSockX - ring * 70);
  const safeY = side === 2 ? snap10(maxSockY + ring * 60) : snap10(minSockY - ring * 60);
  const wan: Point2D = { x: safeX, y: safeY };
  const detour: Point2D[] = [wan, { x: junction.x, y: safeY }, junction];
  if (!routeCollidesWithSockets(detour, existingSockets, MIN_LANE_TO_SOCKET_DIST)) {
    return { branch: dedupePoints(detour), wan };
  }
  return { branch: dedupePoints([wan, { x: safeX, y: junction.y }, junction]), wan };
}
