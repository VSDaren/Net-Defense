import Phaser from 'phaser';
import { ENEMY_CONFIGS, NEON_PALETTE, TOWER_CONFIGS } from '../config/gameConfig.ts';

export type TowerSpriteKey = 'FIREWALL' | 'ANTIVIRUS' | 'EMP' | 'SANDBOX' | 'TESLA' | 'HONEYPOT' | 'RAILGUN' | 'NANITE';
export type EnemySpriteKey = 'DDOS' | 'TROJAN' | 'TROJAN_MINI' | 'ENCRYPTED' | 'RANSOMWARE' | 'WORM' | 'ZERO_DAY' | 'TROJAN_CARRIER' | 'PROXY_MIMIC' | 'BOTNET_SWARMER' | 'CRYPTOMINER';
export type BossSpriteKey = 'DDOS_OVERLORD' | 'EMP_JUGGERNAUT' | 'ZERO_DAY_PHANTOM' | 'ROOTKIT_HYDRA' | 'BOTNET_HIVEMIND' | 'QUANTUM_DECRYPTOR';

export const SPRITE_KEYS = {
  towerBase: (t: TowerSpriteKey): string => `tex_tower_base_${t.toLowerCase()}`,
  towerTurret: (t: TowerSpriteKey): string => `tex_tower_turret_${t.toLowerCase()}`,
  enemy: (e: EnemySpriteKey): string => `tex_enemy_${e.toLowerCase()}`,
  boss: (b: BossSpriteKey): string => `tex_boss_${b.toLowerCase()}`,
} as const;

export class SpriteFactory {
  public static ensureTextures(scene: Phaser.Scene): void {
    this.buildTowerTextures(scene, 'FIREWALL', TOWER_CONFIGS.firewall.color);
    this.buildTowerTextures(scene, 'SANDBOX', TOWER_CONFIGS.sandbox.color);
    this.buildTowerTextures(scene, 'ANTIVIRUS', TOWER_CONFIGS.antivirus.color);
    this.buildTowerTextures(scene, 'EMP', TOWER_CONFIGS.emp.color);
    this.buildTowerTextures(scene, 'TESLA', TOWER_CONFIGS.tesla.color);
    this.buildTowerTextures(scene, 'HONEYPOT', TOWER_CONFIGS.honeypot.color);
    this.buildTowerTextures(scene, 'RAILGUN', TOWER_CONFIGS.railgun.color);
    this.buildTowerTextures(scene, 'NANITE', TOWER_CONFIGS.nanite.color);

    this.buildEnemyTexture(scene, 'DDOS', 36, ENEMY_CONFIGS.ddos.color, 3);
    this.buildEnemyTexture(scene, 'TROJAN', 44, ENEMY_CONFIGS.trojan.color, 4);
    this.buildEnemyTexture(scene, 'TROJAN_MINI', 28, ENEMY_CONFIGS.trojan_mini.color, 4);
    this.buildEnemyTexture(scene, 'ENCRYPTED', 48, ENEMY_CONFIGS.encrypted.color, 6);
    this.buildEnemyTexture(scene, 'RANSOMWARE', 56, ENEMY_CONFIGS.ransomware.color, 8);
    this.buildEnemyTexture(scene, 'WORM', 44, ENEMY_CONFIGS.worm.color, 5);
    this.buildEnemyTexture(scene, 'ZERO_DAY', 40, ENEMY_CONFIGS.zero_day.color, 0);
    this.buildEnemyTexture(scene, 'TROJAN_CARRIER', 52, ENEMY_CONFIGS.trojan_carrier.color, 6);
    this.buildEnemyTexture(scene, 'PROXY_MIMIC', 44, ENEMY_CONFIGS.proxy_mimic.color, 0);
    this.buildEnemyTexture(scene, 'BOTNET_SWARMER', 28, ENEMY_CONFIGS.botnet_swarmer.color, 3);
    this.buildEnemyTexture(scene, 'CRYPTOMINER', 48, ENEMY_CONFIGS.cryptominer.color, 8);

    this.buildBossTexture(scene, 'DDOS_OVERLORD', NEON_PALETTE.orange, 6);
    this.buildBossTexture(scene, 'EMP_JUGGERNAUT', NEON_PALETTE.cyan, 8);
    this.buildBossTexture(scene, 'ZERO_DAY_PHANTOM', NEON_PALETTE.magenta, 4);
    this.buildBossTexture(scene, 'ROOTKIT_HYDRA', NEON_PALETTE.green, 6);
    this.buildBossTexture(scene, 'BOTNET_HIVEMIND', ENEMY_CONFIGS.botnet_hivemind.color, 6);
    this.buildBossTexture(scene, 'QUANTUM_DECRYPTOR', ENEMY_CONFIGS.quantum_decryptor.color, 8);
  }

  public static resolveTowerTextures(
    scene: Phaser.Scene,
    type: TowerSpriteKey,
    fallbackColor: number,
  ): { readonly baseKey: string; readonly turretKey: string } {
    this.ensureTextures(scene);
    const baseKey = SPRITE_KEYS.towerBase(type);
    const turretKey = SPRITE_KEYS.towerTurret(type);
    if (!scene.textures.exists(baseKey)) {
      this.buildFallbackCircleTexture(scene, baseKey, fallbackColor, 22);
    }
    if (!scene.textures.exists(turretKey)) {
      this.buildFallbackCircleTexture(scene, turretKey, fallbackColor, 11);
    }
    return { baseKey, turretKey };
  }

  private static buildFallbackCircleTexture(scene: Phaser.Scene, key: string, color: number, radius: number): void {
    const size = 64;
    const c = size / 2;
    const g = scene.make.graphics({ x: 0, y: 0 }, false);
    g.fillStyle(NEON_PALETTE.surface, 0.96).fillCircle(c, c, radius);
    g.lineStyle(2.5, color, 0.95).strokeCircle(c, c, radius);
    g.fillStyle(color, 0.9).fillCircle(c, c, Math.max(3, Math.round(radius * 0.35)));
    g.generateTexture(key, size, size);
    g.destroy();
  }

  private static buildTowerTextures(scene: Phaser.Scene, type: TowerSpriteKey, color: number): void {
    const baseKey = SPRITE_KEYS.towerBase(type);
    if (!scene.textures.exists(baseKey)) {
      const size = 64;
      const c = size / 2;
      const g = scene.make.graphics({ x: 0, y: 0 }, false);
      g.fillStyle(color, 0.14).fillCircle(c, c, 28);
      this.drawPoly(g, c, c, 24, 8, Math.PI / 8, 0x0d1526, 0x2a3b5c, 2.5);
      this.drawPoly(g, c, c, 20, 8, Math.PI / 8, NEON_PALETTE.surface, color, 1.8);
      g.lineStyle(1.5, 0x7a92b8, 0.45).strokeCircle(c, c, 12);
      for (let i = 0; i < 4; i += 1) {
        const a = (i * Math.PI) / 2 + Math.PI / 4;
        g.lineStyle(2, color, 0.75).lineBetween(c + Math.cos(a) * 13, c + Math.sin(a) * 13, c + Math.cos(a) * 20, c + Math.sin(a) * 20);
      }
      g.fillStyle(color, 0.9).fillCircle(c, c, 4);
      g.generateTexture(baseKey, size, size);
      g.destroy();
    }

    const turretKey = SPRITE_KEYS.towerTurret(type);
    if (!scene.textures.exists(turretKey)) {
      const size = 64;
      const c = size / 2;
      const g = scene.make.graphics({ x: 0, y: 0 }, false);
      g.fillStyle(color, 0.2).fillCircle(c, c, 15);
      if (type === 'FIREWALL') {
        g.fillStyle(0x1b2942, 1).fillRect(c + 2, c - 6, 22, 5).fillRect(c + 2, c + 1, 22, 5);
        g.lineStyle(1.5, color, 0.95).strokeRect(c + 2, c - 6, 22, 5).strokeRect(c + 2, c + 1, 22, 5);
      } else if (type === 'ANTIVIRUS') {
        g.fillStyle(0x1b2942, 1).fillRect(c, c - 4, 26, 8);
        g.lineStyle(2, color, 1).strokeRect(c, c - 4, 26, 8);
        g.fillStyle(NEON_PALETTE.white, 0.95).fillRect(c + 18, c - 1.5, 8, 3);
      } else if (type === 'EMP') {
        g.lineStyle(2.5, color, 0.9).strokeCircle(c, c, 16);
        g.lineStyle(2, NEON_PALETTE.white, 0.85).strokeCircle(c, c, 9);
      } else if (type === 'TESLA') {
        g.lineStyle(2.5, color, 0.95).strokeCircle(c, c, 15).strokeCircle(c, c, 9);
        g.fillStyle(NEON_PALETTE.white, 1).fillCircle(c + 14, c, 3.2).fillCircle(c - 14, c, 3.2);
      } else if (type === 'HONEYPOT') {
        this.drawPoly(g, c, c, 15, 4, 0, 0x261a08, color, 2.2);
      } else if (type === 'RAILGUN') {
        g.fillStyle(0x16243a, 1).fillRect(c + 1, c - 7, 29, 4).fillRect(c + 1, c + 3, 29, 4);
        g.lineStyle(1.8, color, 1).strokeRect(c + 1, c - 7, 29, 4).strokeRect(c + 1, c + 3, 29, 4);
        g.lineStyle(2, NEON_PALETTE.white, 0.9).lineBetween(c + 4, c, c + 28, c);
      } else if (type === 'NANITE') {
        this.drawPoly(g, c, c, 14, 6, Math.PI / 6, 0x13290e, color, 2.2);
        g.fillStyle(color, 0.9).fillCircle(c + 9, c - 6, 2.5).fillCircle(c - 9, c + 6, 2.5).fillCircle(c, c - 10, 2.5);
      } else {
        this.drawPoly(g, c, c, 14, 6, 0, 0x16243a, color, 2);
      }
      this.drawPoly(g, c, c, 11, 6, 0, NEON_PALETTE.surface, color, 2.2);
      g.fillStyle(color, 1).fillCircle(c, c, 5);
      g.fillStyle(NEON_PALETTE.white, 0.9).fillCircle(c, c, 2.2);
      g.generateTexture(turretKey, size, size);
      g.destroy();
    }
  }

  private static buildEnemyTexture(scene: Phaser.Scene, type: EnemySpriteKey, size: number, color: number, sides: number): void {
    const key = SPRITE_KEYS.enemy(type);
    if (scene.textures.exists(key)) { return; }
    const c = size / 2;
    const r = size * 0.34;
    const g = scene.make.graphics({ x: 0, y: 0 }, false);

    g.fillStyle(color, 0.18).fillCircle(c, c, r + 5);
    if (sides === 0) {
      // Zero-Day: sharp 4-point stealth star
      this.drawStar(g, c, c, 4, r + 2, r * 0.48, NEON_PALETTE.surface, color, 2.2);
      this.drawStar(g, c, c, 4, r * 0.65, r * 0.28, 0x1e0e26, NEON_PALETTE.white, 1.2);
    } else {
      const rot = sides === 3 ? -Math.PI / 2 : sides === 4 ? Math.PI / 4 : 0;
      this.drawPoly(g, c, c, r + 2, sides, rot, 0x0b1220, color, 2.2);
      this.drawPoly(g, c, c, r * 0.68, sides, rot, NEON_PALETTE.surface, NEON_PALETTE.white, 1.3);
      if (type === 'ENCRYPTED') {
        g.lineStyle(1.8, color, 0.7).strokeCircle(c, c, r + 5);
      } else if (type === 'RANSOMWARE') {
        g.lineStyle(2, NEON_PALETTE.yellow, 0.75).lineBetween(c - r * 0.5, c, c + r * 0.5, c);
      }
    }
    g.fillStyle(color, 1).fillCircle(c, c, Math.max(3, r * 0.28));
    g.fillStyle(NEON_PALETTE.white, 0.95).fillCircle(c, c, Math.max(1.5, r * 0.13));
    g.generateTexture(key, size, size);
    g.destroy();
  }

  private static buildBossTexture(scene: Phaser.Scene, type: BossSpriteKey, color: number, sides: number): void {
    const key = SPRITE_KEYS.boss(type);
    if (scene.textures.exists(key)) { return; }
    const size = 96;
    const c = size / 2;
    const g = scene.make.graphics({ x: 0, y: 0 }, false);

    // Outer neon halo
    g.fillStyle(color, 0.16).fillCircle(c, c, 44);
    g.lineStyle(2, color, 0.55).strokeCircle(c, c, 42);
    g.lineStyle(1.5, NEON_PALETTE.white, 0.35).strokeCircle(c, c, 37);

    // Mechanical struts & armor plates
    for (let i = 0; i < sides; i += 1) {
      const a = (i * Math.PI * 2) / sides;
      g.lineStyle(3, 0x26344d, 1).lineBetween(c + Math.cos(a) * 16, c + Math.sin(a) * 16, c + Math.cos(a) * 40, c + Math.sin(a) * 40);
      g.fillStyle(color, 0.9).fillCircle(c + Math.cos(a) * 38, c + Math.sin(a) * 38, 3.2);
    }

    this.drawPoly(g, c, c, 32, sides, Math.PI / sides, 0x0d1424, color, 3);
    this.drawPoly(g, c, c, 23, sides, 0, 0x1a1026, NEON_PALETTE.white, 1.6);

    if (type === 'DDOS_OVERLORD') {
      this.drawStar(g, c, c, 6, 20, 8, NEON_PALETTE.surface, NEON_PALETTE.red, 2.2);
      g.lineStyle(2, NEON_PALETTE.orange, 0.9).strokeCircle(c, c, 14);
    } else if (type === 'EMP_JUGGERNAUT') {
      g.lineStyle(2.5, 0x2890ff, 0.95).strokeRect(c - 15, c - 15, 30, 30);
      g.lineStyle(2, NEON_PALETTE.cyan, 0.95).strokeRect(c - 9, c - 9, 18, 18);
    } else if (type === 'ZERO_DAY_PHANTOM') {
      this.drawStar(g, c, c, 4, 22, 7, NEON_PALETTE.surface, NEON_PALETTE.cyan, 2.2);
    } else if (type === 'BOTNET_HIVEMIND') {
      this.drawPoly(g, c, c, 20, 6, 0, 0x241a04, NEON_PALETTE.yellow, 2.4);
      for (let i = 0; i < 6; i += 1) { const a = (i * Math.PI) / 3; g.fillStyle(NEON_PALETTE.yellow, 0.95).fillCircle(c + Math.cos(a) * 20, c + Math.sin(a) * 20, 3.5); }
    } else if (type === 'QUANTUM_DECRYPTOR') {
      this.drawPoly(g, c, c, 22, 4, 0, 0x091e26, NEON_PALETTE.cyan, 2.4);
      this.drawPoly(g, c, c, 14, 4, Math.PI / 4, 0x1d0e2e, NEON_PALETTE.magenta, 2);
    } else {
      this.drawStar(g, c, c, 6, 20, 9, NEON_PALETTE.surface, NEON_PALETTE.lime, 2.2);
    }

    g.fillStyle(color, 1).fillCircle(c, c, 8);
    g.fillStyle(NEON_PALETTE.white, 1).fillCircle(c, c, 3.5);
    g.generateTexture(key, size, size);
    g.destroy();
  }

  private static drawPoly(
    g: Phaser.GameObjects.Graphics, cx: number, cy: number, r: number, sides: number,
    rot: number, fill: number, stroke: number, lineW: number,
  ): void {
    const pts: Phaser.Math.Vector2[] = [];
    for (let i = 0; i < sides; i += 1) {
      const a = rot + (i * Math.PI * 2) / sides;
      pts.push(new Phaser.Math.Vector2(cx + Math.cos(a) * r, cy + Math.sin(a) * r));
    }
    g.fillStyle(fill, 0.96).fillPoints(pts, true);
    g.lineStyle(lineW, stroke, 1).strokePoints(pts, true, true);
  }

  private static drawStar(
    g: Phaser.GameObjects.Graphics, cx: number, cy: number, spikes: number,
    outerR: number, innerR: number, fill: number, stroke: number, lineW: number,
  ): void {
    const pts: Phaser.Math.Vector2[] = [];
    for (let i = 0; i < spikes * 2; i += 1) {
      const r = i % 2 === 0 ? outerR : innerR;
      const a = -Math.PI / 2 + (i * Math.PI) / spikes;
      pts.push(new Phaser.Math.Vector2(cx + Math.cos(a) * r, cy + Math.sin(a) * r));
    }
    g.fillStyle(fill, 0.96).fillPoints(pts, true);
    g.lineStyle(lineW, stroke, 1).strokePoints(pts, true, true);
  }
}
