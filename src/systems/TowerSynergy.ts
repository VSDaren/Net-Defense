import Phaser from 'phaser';
import { NEON_PALETTE } from '../config/gameConfig.ts';
import type { PhaseMapConfig, Point2D } from '../config/mapPhases.ts';
import type { TowerType } from '../config/gameConfig.ts';
import type { Tower } from '../entities/Tower.ts';

const SUPPORT: ReadonlySet<TowerType> = new Set<TowerType>(['sandbox', 'emp', 'honeypot', 'nanite', 'scanner']);
const DAMAGE: ReadonlySet<TowerType> = new Set<TowerType>(['firewall', 'antivirus', 'tesla', 'railgun']);
export const MESH_FIRE_MULT = 1.15;
export const BASTION_RANGE_MULT = 1.18;
const CORE_NEAR_PX = 300;
const CHOKE_NEAR_PX = 110;

interface LinkInfo { mesh: boolean; relay: boolean; bastion: boolean; voltaic: boolean }

function isRelayPair(a: Tower, b: Tower): boolean {
  return (SUPPORT.has(a.towerType) && DAMAGE.has(b.towerType)) || (DAMAGE.has(a.towerType) && SUPPORT.has(b.towerType));
}

function findSharedPoints(routes: PhaseMapConfig['routes']): Point2D[] {
  const counts = new Map<string, { n: number; p: Point2D }>();
  for (const route of routes) {
    for (let i = 1; i < route.length - 1; i += 1) {
      const key = `${route[i].x},${route[i].y}`;
      const entry = counts.get(key);
      if (entry) { entry.n += 1; } else { counts.set(key, { n: 1, p: route[i] }); }
    }
  }
  return [...counts.values()].filter((e) => e.n >= 2).map((e) => e.p);
}

export class TowerSynergy {
  private readonly scene: Phaser.Scene;
  private readonly gfx: Phaser.GameObjects.Graphics;
  private readonly label: Phaser.GameObjects.Text;
  private readonly onMove: (p: Phaser.Input.Pointer) => void;
  private readonly neighbors = new Map<Tower, Tower[]>();
  private readonly info = new Map<Tower, LinkInfo>();
  private towersRef: readonly Tower[] = [];
  private hovered: Tower | null = null;
  private shared: Point2D[] = [];
  private routeCount = -1;
  private accMs = 999;

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
    this.gfx = scene.add.graphics().setDepth(9);
    this.label = scene.add.text(0, 0, '', {
      fontFamily: 'monospace', fontSize: '12px', fontStyle: 'bold', color: '#00f0ff', stroke: '#05070d', strokeThickness: 3,
    }).setOrigin(0.5).setDepth(9).setVisible(false);
    this.onMove = (p: Phaser.Input.Pointer): void => {
      const w = scene.cameras.main.getWorldPoint(p.x, p.y);
      let best: Tower | null = null; let bestD = 38;
      for (const t of this.towersRef) { const d = Math.hypot(t.x - w.x, t.y - w.y); if (d < bestD) { bestD = d; best = t; } }
      this.hovered = best;
    };
    scene.input.on('pointermove', this.onMove);
  }

  public update(deltaMs: number, towers: readonly Tower[], selected: Tower | null, map: PhaseMapConfig): void {
    this.towersRef = towers;
    if (map.routes.length !== this.routeCount) { this.routeCount = map.routes.length; this.shared = findSharedPoints(map.routes); }
    this.accMs += deltaMs;
    if (this.accMs >= 200) { this.accMs = 0; this.recompute(towers, map.coreServer); }
    this.draw(selected ?? this.hovered);
  }

  public destroy(): void {
    this.scene.input.off('pointermove', this.onMove);
    this.gfx.destroy(); this.label.destroy();
  }

  private nearChoke(t: Tower, core: Point2D): boolean {
    if (Math.hypot(t.x - core.x, t.y - core.y) <= CORE_NEAR_PX) { return true; }
    return this.shared.some((p) => Math.hypot(t.x - p.x, t.y - p.y) <= CHOKE_NEAR_PX);
  }

  private recompute(towers: readonly Tower[], core: Point2D): void {
    this.neighbors.clear(); this.info.clear();
    for (const t of towers) {
      if (!t.active) { continue; }
      const r = t.baseRange;
      this.neighbors.set(t, towers.filter((o) => o !== t && o.active && Math.hypot(o.x - t.x, o.y - t.y) <= r));
    }
    const mesh = new Set<Tower>(); const relay = new Set<Tower>(); const bastion = new Set<Tower>(); const voltaic = new Set<Tower>();
    for (const [t, list] of this.neighbors) {
      if (list.length >= 2) { mesh.add(t); list.forEach((n) => mesh.add(n)); }
      for (const n of list) {
        if (isRelayPair(t, n)) { relay.add(DAMAGE.has(t.towerType) ? t : n); }
        if ((t.towerType === 'tesla' && n.towerType === 'emp') || (t.towerType === 'emp' && n.towerType === 'tesla')) {
          voltaic.add(t.towerType === 'tesla' ? t : n);
        }
      }
    }
    for (const [t, list] of this.neighbors) {
      if (list.length >= 2 && this.nearChoke(t, core) && list.every((n) => (this.neighbors.get(n)?.length ?? 0) <= list.length)) { bastion.add(t); }
    }
    for (const t of towers) {
      const m = mesh.has(t); const r = relay.has(t); const b = bastion.has(t); const v = voltaic.has(t);
      this.info.set(t, { mesh: m, relay: r, bastion: b, voltaic: v });
      const parts: string[] = [];
      if (m) { parts.push('MESH +15%'); } if (r) { parts.push('RELAY +20%'); } if (v) { parts.push('VOLT +2'); } if (b) { parts.push('BASTION +18%'); }
      t.setSynergy(m ? MESH_FIRE_MULT : 1, b ? BASTION_RANGE_MULT : 1, r, v ? 2 : 0, parts.join(' · '));
    }
  }

  private draw(focus: Tower | null): void {
    const g = this.gfx; g.clear();
    const fi = focus && focus.active ? this.info.get(focus) : undefined;
    if (!focus || !fi) { this.label.setVisible(false); return; }
    const time = this.scene.time.now; const pulse = 0.5 + 0.5 * Math.sin(time * 0.007);
    const linked = new Set<Tower>(this.neighbors.get(focus) ?? []);
    for (const [t, list] of this.neighbors) { if (list.includes(focus)) { linked.add(t); } }
    let idx = 0;
    for (const n of linked) {
      if (!n.active) { continue; }
      const ni = this.info.get(n);
      const color = isRelayPair(focus, n) ? NEON_PALETTE.yellow : fi.mesh && ni?.mesh ? NEON_PALETTE.cyan : fi.bastion ? NEON_PALETTE.green : 0;
      if (color === 0) { continue; }
      g.lineStyle(1.5, color, 0.3 + 0.45 * pulse).lineBetween(focus.x, focus.y, n.x, n.y);
      const k = ((time * 0.0011) + idx * 0.27) % 1;
      g.fillStyle(color, 0.95).fillCircle(focus.x + (n.x - focus.x) * k, focus.y + (n.y - focus.y) * k, 2.6);
      idx += 1;
    }
    if (fi.bastion) { g.lineStyle(2, NEON_PALETTE.green, 0.3 + 0.4 * pulse).strokeCircle(focus.x, focus.y, focus.effectiveRange); }
    const tags: string[] = [];
    if (fi.mesh) { tags.push('MESH +15% CAD'); }
    if (fi.relay) { tags.push('RELAY +20% DMG'); }
    if (fi.voltaic) { tags.push('VOLTAIC +2 ARC'); }
    if (fi.bastion) { tags.push('BASTION +18% ALC'); }
    if (tags.length === 0) { this.label.setVisible(false); return; }
    this.label.setText(tags.join(' \u00b7 ')).setPosition(focus.x, focus.y - 50).setVisible(true);
  }
}
