import type { BossType } from '../config/gameConfig.ts';

export const BOSS_CINEMATIC_SCALE = 3;
export const BOSS_CINEMATIC_W = 160 * BOSS_CINEMATIC_SCALE;
export const BOSS_CINEMATIC_H = 90 * BOSS_CINEMATIC_SCALE;
export const CINEMATIC_IMPACT_TIMES = [0.55, 1.15, 1.75, 2.35] as const;

export interface BossCinematicInfo {
  readonly bossType: BossType;
  readonly displayName: string;
  readonly color: number;
}

function px(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, color: string): void {
  const k = BOSS_CINEMATIC_SCALE;
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x * k), Math.round(y * k), Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k)));
}

function drawBurst(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, c1: string, c2: string, f: number): void {
  px(ctx, cx - r, cy - 2, r * 2, 4, c1);
  px(ctx, cx - 2, cy - r, 4, r * 2, c1);
  for (let i = 0; i < 8; i += 1) {
    const a = (Math.PI * i) / 4 + f * 0.35;
    px(ctx, cx + Math.cos(a) * r * 0.7 - 2, cy + Math.sin(a) * r * 0.7 - 2, 4, 4, i % 2 === 0 ? c2 : '#ffffff');
  }
}

function drawBackdrop(ctx: CanvasRenderingContext2D, p: number, f: number, accent: string): void {
  px(ctx, 0, 0, 160, 90, '#05070f');
  px(ctx, 0, 68, 160, 22, '#090f1e');
  for (let y = 70; y < 90; y += 5) { px(ctx, 0, y, 160, 1, '#142544'); }
  for (let x = -40; x <= 200; x += 20) {
    for (let s = 0; s < 22; s += 2) {
      px(ctx, 80 + ((x - 80) * (10 + s)) / 10, 68 + s, 1, 2, '#162d52');
    }
  }
  px(ctx, 0, 68, 160, 1, accent);
  const flashHit = CINEMATIC_IMPACT_TIMES.some((t) => Math.abs(p * 3.2 - t) < 0.06);
  if (flashHit) { px(ctx, 0, 0, 160, 68, f % 2 === 0 ? '#182238' : '#1f1024'); }
}

function drawDdosOverlord(ctx: CanvasRenderingContext2D, p: number, f: number): void {
  const sx = p < 0.72 && p > 0.15 ? (f % 2 === 0 ? -1 : 1) : 0;
  if (p < 0.78) {
    const antOff = p > 0.35 ? Math.floor((p - 0.35) * 48) : 0;
    px(ctx, 64 - antOff + sx, 6 - Math.floor(antOff * 0.6), 3, 12, '#99a8c2');
    px(ctx, 63 - antOff + sx, 4 - Math.floor(antOff * 0.6), 5, 3, '#ff4d00');
    px(ctx, 93 + antOff + sx, 6 - Math.floor(antOff * 0.7), 3, 12, '#99a8c2');
    px(ctx, 92 + antOff + sx, 4 - Math.floor(antOff * 0.7), 5, 3, '#ff4d00');
    px(ctx, 58 + sx, 16, 44, 56, '#1c2438');
    px(ctx, 60 + sx, 18, 40, 52, '#101626');
    px(ctx, 63 + sx, 23, 34, 9, f % 2 === 0 ? '#ff2a4b' : '#ff7b00');
    px(ctx, 66 + sx, 25, 28, 5, '#ffffff');
    for (let y = 36; y < 66; y += 6) {
      px(ctx, 64 + sx, y, 32, 3, '#1f2d47');
      px(ctx, 66 + ((f + y) % 5) * 5 + sx, y + 1, 3, 1, '#ff7b00');
    }
    if (p > 0.16) { px(ctx, 78 + sx, 34, 3, 18, '#ff7b00'); px(ctx, 72 + sx, 40, 14, 2, '#ffffff'); }
    if (p > 0.36) { px(ctx, 62 + sx, 32, 16, 2, '#ffae00'); px(ctx, 82 + sx, 44, 16, 3, '#ff2a4b'); }
    if (p > 0.55) { drawBurst(ctx, 80 + sx, 44, 16, '#ff7b00', '#ffe600', f); }
  }
  if (p >= 0.72) {
    const colH = Math.min(72, Math.floor((p - 0.72) * 260));
    px(ctx, 60, 74 - colH, 12, colH, '#ff4d00');
    px(ctx, 74, 74 - colH - 6, 12, colH + 6, '#ffe600');
    px(ctx, 88, 74 - colH, 12, colH, '#ff7b00');
    px(ctx, 77, 74 - colH, 6, colH, '#ffffff');
    drawBurst(ctx, 80, 44, 18 + (f % 3) * 4, '#ff7b00', '#ffe600', f);
  }
}

function drawEmpJuggernaut(ctx: CanvasRenderingContext2D, p: number, f: number): void {
  const split = p > 0.17 ? Math.min(26, Math.floor((p - 0.17) * 52)) : 0;
  if (p < 0.76) {
    px(ctx, 50 - split, 22, 12, 42, '#173859');
    px(ctx, 52 - split, 24, 8, 38, '#00b4ff');
    px(ctx, 98 + split, 22, 12, 42, '#173859');
    px(ctx, 100 + split, 24, 8, 38, '#00b4ff');
    px(ctx, 64, 18, 32, 54, '#132542');
    px(ctx, 68, 22, 24, 46, '#1d3c66');
    px(ctx, 72, 24, 16, 6, '#00f0ff');
    const coreR = p > 0.55 ? 4 : 8;
    px(ctx, 80 - coreR, 46 - coreR, coreR * 2, coreR * 2, f % 2 === 0 ? '#00f0ff' : '#ffffff');
    if (split > 2) {
      for (let i = 0; i < 4; i += 1) {
        const y = 30 + i * 9 + (f % 2) * 2;
        px(ctx, 58 - split + i * 2, y, split + 8, 2, i % 2 === 0 ? '#00f0ff' : '#ffffff');
        px(ctx, 94, y + 1, split + 8, 2, i % 2 === 0 ? '#ffffff' : '#00f0ff');
      }
    }
    if (p > 0.55) {
      for (let i = 0; i < 8; i += 1) {
        const d = Math.max(2, Math.floor((0.74 - p) * 90));
        const a = (Math.PI * i) / 4 + f * 0.4;
        px(ctx, 80 + Math.cos(a) * d, 46 + Math.sin(a) * d, 3, 3, '#00f0ff');
      }
    }
  } else {
    const r = Math.floor((p - 0.76) * 160);
    px(ctx, 80 - r, 45, r * 2, 2, '#ffffff');
    px(ctx, 79, 46 - r, 2, r * 2, '#00f0ff');
    drawBurst(ctx, 80, 46, Math.min(28, r), '#2890ff', '#00f0ff', f);
  }
}

function drawZeroDayPhantom(ctx: CanvasRenderingContext2D, p: number, f: number): void {
  if (p < 0.78) {
    for (let band = 0; band < 12; band += 1) {
      const by = 14 + band * 5;
      const tear = p > 0.17 ? Math.floor(Math.sin(f * 1.9 + band * 2.1) * (p > 0.45 ? 18 : 8)) : 0;
      const w = band < 3 ? 16 : band < 7 ? 26 : 34 - (band - 7) * 2;
      const bx = 80 - Math.floor(w / 2) + tear;
      if (p > 0.5 && (band + f) % 3 === 0) { continue; }
      px(ctx, bx - 2, by, w, 4, '#00f0ff');
      px(ctx, bx + 2, by, w, 4, '#ff00ff');
      px(ctx, bx, by, w, 4, '#240b36');
      if (band === 2) { px(ctx, bx + 4, by + 1, 3, 2, '#00f0ff'); px(ctx, bx + w - 7, by + 1, 3, 2, '#00f0ff'); }
    }
    if (p > 0.45) {
      for (let i = 0; i < 16; i += 1) {
        const rx = 44 + ((i * 19 + f * 7) % 72);
        const ry = 20 + ((i * 13 + f * 5) % 58);
        px(ctx, rx, ry, 2, 4, i % 2 === 0 ? '#ff00ff' : '#00f0ff');
      }
    }
  } else {
    const w = Math.max(2, Math.floor((1 - (p - 0.78) / 0.22) * 110));
    px(ctx, 80 - Math.floor(w / 2), 44, w, 3, '#ffffff');
    px(ctx, 80 - Math.floor(w / 3), 43, Math.floor((w * 2) / 3), 5, '#ff00ff');
  }
}

function drawRootkitHydra(ctx: CanvasRenderingContext2D, p: number, f: number): void {
  const heads = [
    { x: 46, y: 28, deadAt: 0.17 },
    { x: 114, y: 28, deadAt: 0.36 },
    { x: 80, y: 18, deadAt: 0.55 },
  ];
  if (p < 0.75) {
    for (const h of heads) {
      const dead = p >= h.deadAt;
      const hy = dead ? h.y + Math.min(26, Math.floor((p - h.deadAt) * 90)) : h.y + (f % 2);
      for (let s = 0; s < 5; s += 1) {
        const nx = 80 + ((h.x - 80) * s) / 5; const ny = 58 + ((hy - 58) * s) / 5;
        px(ctx, nx - 3, ny - 3, 6, 6, dead ? '#20382a' : '#00aa55');
      }
      px(ctx, h.x - 9, hy - 7, 18, 14, dead ? '#18241d' : '#0c3b24');
      px(ctx, h.x - 7, hy - 5, 14, 10, dead ? '#29382f' : '#00ff88');
      px(ctx, h.x - 4, hy - 2, 3, 3, dead ? '#ff2a4b' : '#ffffff');
      px(ctx, h.x + 2, hy - 2, 3, 3, dead ? '#ff2a4b' : '#ffffff');
      if (dead && p - h.deadAt < 0.16) { drawBurst(ctx, h.x, hy, 14, '#00ff88', '#a3ff00', f); }
    }
    px(ctx, 64, 52, 32, 22, '#0e3020');
    px(ctx, 68, 56, 24, 14, f % 2 === 0 ? '#00ff88' : '#a3ff00');
    px(ctx, 75, 59, 10, 8, '#ffffff');
  } else {
    drawBurst(ctx, 80, 54, 22 + (f % 3) * 4, '#00ff88', '#a3ff00', f);
  }
}

function drawBotnetHivemind(ctx: CanvasRenderingContext2D, p: number, f: number): void {
  const cells = [[-22, -16], [22, -16], [-26, 8], [26, 8], [-12, 22], [12, 22]];
  if (p < 0.74) {
    cells.forEach(([ox, oy], i) => {
      const blown = p > 0.16 + i * 0.09;
      const drift = blown ? Math.floor((p - (0.16 + i * 0.09)) * 75) : 0;
      const cx = 80 + ox + Math.sign(ox) * drift; const cy = 44 + oy + Math.sign(oy) * Math.floor(drift * 0.6);
      px(ctx, cx - 6, cy - 5, 12, 10, blown ? '#4d3706' : '#ffd700');
      px(ctx, cx - 4, cy - 3, 8, 6, blown ? '#ff7b00' : '#1b1404');
      if (blown && drift < 16) { drawBurst(ctx, cx, cy, 10, '#ffd700', '#ffffff', f); }
    });
    px(ctx, 66, 30, 28, 28, '#261b04'); px(ctx, 70, 34, 20, 20, f % 2 === 0 ? '#ffd700' : '#ffae00');
    px(ctx, 76, 40, 8, 8, '#ffffff');
  } else {
    drawBurst(ctx, 80, 44, 24 + (f % 3) * 4, '#ffd700', '#ffffff', f);
  }
}

function drawQuantumDecryptor(ctx: CanvasRenderingContext2D, p: number, f: number): void {
  if (p < 0.74) {
    const jitter = p > 0.18 ? Math.floor(Math.sin(f * 2.3) * (p > 0.48 ? 22 : 10)) : 0;
    const ghosts = p > 0.45 ? [-18, 0, 18] : [0];
    for (const gx of ghosts) {
      const cx = 80 + gx + jitter;
      px(ctx, cx - 16, 36, 32, 16, '#00ffd5'); px(ctx, cx - 10, 26, 20, 36, '#142638');
      px(ctx, cx - 8, 30, 16, 28, f % 2 === 0 ? '#00ffd5' : '#b026ff');
      px(ctx, cx - 4, 38, 8, 12, '#ffffff');
    }
    if (p > 0.55) { drawBurst(ctx, 80, 44, 16, '#00ffd5', '#b026ff', f); }
  } else {
    const w = Math.max(4, Math.floor((1 - (p - 0.74) / 0.26) * 90));
    px(ctx, 80 - Math.floor(w / 2), 42, w, 4, '#00ffd5');
    px(ctx, 78, 44 - Math.floor(w / 3), 4, Math.floor((w * 2) / 3), '#ffffff');
    drawBurst(ctx, 80, 44, 18, '#b026ff', '#00ffd5', f);
  }
}

function drawWormBossDefeat(ctx: CanvasRenderingContext2D, p: number, f: number): void {
  const segs = [[-26, 12], [-15, 14], [-4, 8], [7, -1], [18, -7]];
  if (p < 0.76) {
    segs.forEach(([ox, oy], idx) => {
      const deadAt = 0.16 + idx * 0.12;
      const blown = p >= deadAt;
      const drift = blown ? Math.floor((p - deadAt) * 70) : 0;
      const cx = 80 + ox + (idx % 2 === 0 ? -drift : drift);
      const cy = 42 + oy - Math.floor(drift * 0.4);
      px(ctx, cx - 7, cy - 7, 14, 14, '#091405');
      px(ctx, cx - 5, cy - 5, 10, 10, blown ? '#2d4a14' : '#a3ff00');
      if (idx === 4 && !blown) {
        px(ctx, cx + 6, cy - 8, 12, 2, '#a3ff00'); px(ctx, cx + 6, cy + 6, 12, 2, '#a3ff00');
        px(ctx, cx + 2, cy - 3, 2, 2, '#ffffff'); px(ctx, cx + 2, cy + 2, 2, 2, '#ffffff');
      }
      if (blown && p - deadAt < 0.15) { drawBurst(ctx, cx, cy, 13, '#a3ff00', '#ffffff', f); }
    });
  } else {
    drawBurst(ctx, 80, 44, 24 + (f % 3) * 4, '#a3ff00', '#00ff88', f);
  }
}

function drawTrojanBossDefeat(ctx: CanvasRenderingContext2D, p: number, f: number): void {
  const split = p > 0.2 ? Math.min(26, Math.floor((p - 0.2) * 54)) : 0;
  if (p < 0.76) {
    // Platform & 2 wheels fracturing outward
    px(ctx, 56 - split, 58, 48 + split, 5, '#24103d');
    px(ctx, 62 - split, 62, 10, 10, '#b026ff'); px(ctx, 90 + split, 62, 10, 10, '#b026ff');
    // Horse torso + arched neck + head
    px(ctx, 66, 38 - Math.floor(split * 0.3), 26, 18, '#170a29');
    px(ctx, 68, 40 - Math.floor(split * 0.3), 22, 14, '#b026ff');
    px(ctx, 84 + Math.floor(split * 0.5), 20 - Math.floor(split * 0.5), 10, 20, '#b026ff');
    px(ctx, 88 + Math.floor(split * 0.6), 18 - Math.floor(split * 0.5), 14, 8, f % 2 === 0 ? '#ff00ff' : '#ffffff');
    if (p > 0.45) { drawBurst(ctx, 80, 42, 16, '#b026ff', '#ff00ff', f); }
  } else {
    drawBurst(ctx, 80, 44, 25 + (f % 3) * 4, '#b026ff', '#ff2a85', f);
  }
}

export function renderBossPixelFrame(ctx: CanvasRenderingContext2D, bossType: BossType, progress: number, frameIdx: number): void {
  const accent = bossType === 'worm_boss' ? '#a3ff00' : bossType === 'trojan_boss' ? '#b026ff' : bossType === 'ddos_overlord' ? '#ff7b00' : bossType === 'emp_juggernaut' ? '#00f0ff' : bossType === 'zero_day_phantom' ? '#ff00ff' : bossType === 'botnet_hivemind' ? '#ffd700' : bossType === 'quantum_decryptor' ? '#00ffd5' : '#00ff88';
  drawBackdrop(ctx, progress, frameIdx, accent);
  if (bossType === 'worm_boss') { drawWormBossDefeat(ctx, progress, frameIdx); }
  else if (bossType === 'trojan_boss') { drawTrojanBossDefeat(ctx, progress, frameIdx); }
  else if (bossType === 'ddos_overlord') { drawDdosOverlord(ctx, progress, frameIdx); }
  else if (bossType === 'emp_juggernaut') { drawEmpJuggernaut(ctx, progress, frameIdx); }
  else if (bossType === 'zero_day_phantom') { drawZeroDayPhantom(ctx, progress, frameIdx); }
  else if (bossType === 'botnet_hivemind') { drawBotnetHivemind(ctx, progress, frameIdx); }
  else if (bossType === 'quantum_decryptor') { drawQuantumDecryptor(ctx, progress, frameIdx); }
  else { drawRootkitHydra(ctx, progress, frameIdx); }
  ctx.fillStyle = 'rgba(0,0,0,0.18)';
  for (let y = 0; y < BOSS_CINEMATIC_H; y += BOSS_CINEMATIC_SCALE * 2) {
    ctx.fillRect(0, y, BOSS_CINEMATIC_W, Math.max(1, Math.floor(BOSS_CINEMATIC_SCALE * 0.6)));
  }
}
