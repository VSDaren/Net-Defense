import Phaser from 'phaser';
import { ENEMY_CONFIGS, NEON_PALETTE, TOWER_CONFIGS } from '../config/gameConfig.ts';
import {
  TEXTURE_SUPERSAMPLE,
  drawCommonVirus,
  drawDosPkg,
  drawDosUnit,
  drawPoly,
  drawSpywareSprite,
  drawStar,
} from './GeometricRecipes.ts';
import {
  drawLegacyBossHiRes,
  drawTrojanBossSprite,
  drawWormBossSprite,
} from './BossGeometricRecipes.ts';

export type TowerSpriteKey = 'FIREWALL' | 'ANTIVIRUS' | 'EMP' | 'SANDBOX' | 'TESLA' | 'HONEYPOT' | 'RAILGUN' | 'NANITE' | 'SCANNER';
export type EnemySpriteKey = 'COMMON_VIRUS' | 'DOS_PKG' | 'DOS' | 'SPYWARE' | 'DDOS' | 'TROJAN' | 'TROJAN_MINI' | 'ENCRYPTED' | 'RANSOMWARE' | 'WORM' | 'ZERO_DAY' | 'TROJAN_CARRIER' | 'PROXY_MIMIC' | 'BOTNET_SWARMER' | 'CRYPTOMINER';
export type BossSpriteKey = 'WORM_BOSS' | 'TROJAN_BOSS' | 'DDOS_OVERLORD' | 'EMP_JUGGERNAUT' | 'ZERO_DAY_PHANTOM' | 'ROOTKIT_HYDRA' | 'BOTNET_HIVEMIND' | 'QUANTUM_DECRYPTOR';

const S = TEXTURE_SUPERSAMPLE;
export const SPRITE_DISPLAY_SCALE = 1 / S;

const LOGICAL_SIZES = new Map<string, number>();

export const SPRITE_KEYS = {
  towerBase: (t: TowerSpriteKey): string => `tex_hr_tower_base_${t.toLowerCase()}`,
  towerTurret: (t: TowerSpriteKey): string => `tex_hr_tower_turret_${t.toLowerCase()}`,
  enemy: (e: EnemySpriteKey): string => `tex_hr_enemy_${e.toLowerCase()}`,
  boss: (b: BossSpriteKey): string => `tex_hr_boss_${b.toLowerCase()}`,
} as const;

export class SpriteFactory {
  public static applyHiResSize(img: Phaser.GameObjects.Image, key: string, mult = 1): Phaser.GameObjects.Image {
    const logical = LOGICAL_SIZES.get(key);
    if (logical) {
      img.setDisplaySize(logical * mult, logical * mult);
    } else {
      img.setScale(SPRITE_DISPLAY_SCALE * mult);
    }
    return img;
  }

  public static ensureTextures(scene: Phaser.Scene): void {
    this.buildTowerTextures(scene, 'FIREWALL', TOWER_CONFIGS.firewall.color);
    this.buildTowerTextures(scene, 'SANDBOX', TOWER_CONFIGS.sandbox.color);
    this.buildTowerTextures(scene, 'ANTIVIRUS', TOWER_CONFIGS.antivirus.color);
    this.buildTowerTextures(scene, 'EMP', TOWER_CONFIGS.emp.color);
    this.buildTowerTextures(scene, 'TESLA', TOWER_CONFIGS.tesla.color);
    this.buildTowerTextures(scene, 'HONEYPOT', TOWER_CONFIGS.honeypot.color);
    this.buildTowerTextures(scene, 'RAILGUN', TOWER_CONFIGS.railgun.color);
    this.buildTowerTextures(scene, 'NANITE', TOWER_CONFIGS.nanite.color);
    this.buildTowerTextures(scene, 'SCANNER', TOWER_CONFIGS.scanner.color);

    this.buildEnemyTexture(scene, 'COMMON_VIRUS', 52, ENEMY_CONFIGS.common_virus.color, 6);
    this.buildEnemyTexture(scene, 'DOS_PKG', 56, ENEMY_CONFIGS.dos_pkg.color, 4);
    this.buildEnemyTexture(scene, 'DOS', 40, ENEMY_CONFIGS.dos.color, 4);
    this.buildEnemyTexture(scene, 'SPYWARE', 64, ENEMY_CONFIGS.spyware.color, 8);

    this.buildEnemyTexture(scene, 'DDOS', 44, ENEMY_CONFIGS.ddos.color, 3);
    this.buildEnemyTexture(scene, 'TROJAN', 52, ENEMY_CONFIGS.trojan.color, 4);
    this.buildEnemyTexture(scene, 'TROJAN_MINI', 36, ENEMY_CONFIGS.trojan_mini.color, 4);
    this.buildEnemyTexture(scene, 'ENCRYPTED', 56, ENEMY_CONFIGS.encrypted.color, 6);
    this.buildEnemyTexture(scene, 'RANSOMWARE', 64, ENEMY_CONFIGS.ransomware.color, 8);
    this.buildEnemyTexture(scene, 'WORM', 52, ENEMY_CONFIGS.worm.color, 5);
    this.buildEnemyTexture(scene, 'ZERO_DAY', 48, ENEMY_CONFIGS.zero_day.color, 0);
    this.buildEnemyTexture(scene, 'TROJAN_CARRIER', 60, ENEMY_CONFIGS.trojan_carrier.color, 6);
    this.buildEnemyTexture(scene, 'PROXY_MIMIC', 52, ENEMY_CONFIGS.proxy_mimic.color, 0);
    this.buildEnemyTexture(scene, 'BOTNET_SWARMER', 36, ENEMY_CONFIGS.botnet_swarmer.color, 3);
    this.buildEnemyTexture(scene, 'CRYPTOMINER', 56, ENEMY_CONFIGS.cryptominer.color, 8);

    this.buildBossTexture(scene, 'WORM_BOSS', ENEMY_CONFIGS.worm_boss.color, 6);
    this.buildBossTexture(scene, 'TROJAN_BOSS', ENEMY_CONFIGS.trojan_boss.color, 6);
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

  private static registerHiRes(scene: Phaser.Scene, g: Phaser.GameObjects.Graphics, key: string, logicalSize: number): void {
    LOGICAL_SIZES.set(key, logicalSize);
    const px = logicalSize * S;
    g.generateTexture(key, px, px);
    scene.textures.get(key).setFilter(Phaser.Textures.FilterMode.LINEAR);
    g.destroy();
  }

  private static buildFallbackCircleTexture(scene: Phaser.Scene, key: string, color: number, radius: number): void {
    const logical = 76;
    const c = (logical * S) / 2;
    const g = scene.make.graphics({ x: 0, y: 0 }, false);
    g.fillStyle(NEON_PALETTE.surface, 0.96).fillCircle(c, c, radius * S);
    g.lineStyle(2.5 * S, color, 0.95).strokeCircle(c, c, radius * S);
    g.fillStyle(color, 0.9).fillCircle(c, c, Math.max(3, Math.round(radius * 0.35)) * S);
    this.registerHiRes(scene, g, key, logical);
  }

  private static buildTowerTextures(scene: Phaser.Scene, type: TowerSpriteKey, color: number): void {
    const logical = 76; // 64px core + 12px padding so glow never clips
    const c = (logical * S) / 2;
    const baseKey = SPRITE_KEYS.towerBase(type);
    if (!scene.textures.exists(baseKey)) {
      const g = scene.make.graphics({ x: 0, y: 0 }, false);
      g.fillStyle(color, 0.14).fillCircle(c, c, 31 * S);
      drawPoly(g, c, c, 24 * S, 8, Math.PI / 8, 0x0d1526, 0x2a3b5c, 2.5 * S);
      drawPoly(g, c, c, 20 * S, 8, Math.PI / 8, NEON_PALETTE.surface, color, 1.8 * S);
      g.lineStyle(1.5 * S, 0x7a92b8, 0.45).strokeCircle(c, c, 12 * S);
      for (let i = 0; i < 4; i += 1) {
        const a = (i * Math.PI) / 2 + Math.PI / 4;
        g.lineStyle(2 * S, color, 0.75).lineBetween(
          c + Math.cos(a) * 13 * S, c + Math.sin(a) * 13 * S,
          c + Math.cos(a) * 20 * S, c + Math.sin(a) * 20 * S,
        );
      }
      g.fillStyle(color, 0.9).fillCircle(c, c, 4 * S);
      this.registerHiRes(scene, g, baseKey, logical);
    }

    const turretKey = SPRITE_KEYS.towerTurret(type);
    if (!scene.textures.exists(turretKey)) {
      const g = scene.make.graphics({ x: 0, y: 0 }, false);
      g.fillStyle(color, 0.18).fillCircle(c, c, 16 * S);
      if (type === 'FIREWALL') {
        g.fillStyle(0x1b2942, 1).fillRect(c + 2 * S, c - 6 * S, 22 * S, 5 * S).fillRect(c + 2 * S, c + 1 * S, 22 * S, 5 * S);
        g.lineStyle(1.5 * S, color, 0.95).strokeRect(c + 2 * S, c - 6 * S, 22 * S, 5 * S).strokeRect(c + 2 * S, c + 1 * S, 22 * S, 5 * S);
      } else if (type === 'ANTIVIRUS') {
        g.fillStyle(0x1b2942, 1).fillRect(c, c - 4 * S, 26 * S, 8 * S);
        g.lineStyle(2 * S, color, 1).strokeRect(c, c - 4 * S, 26 * S, 8 * S);
        g.fillStyle(NEON_PALETTE.white, 0.95).fillRect(c + 18 * S, c - 1.5 * S, 8 * S, 3 * S);
      } else if (type === 'EMP') {
        g.lineStyle(2.5 * S, color, 0.9).strokeCircle(c, c, 16 * S);
        g.lineStyle(2 * S, NEON_PALETTE.white, 0.85).strokeCircle(c, c, 9 * S);
      } else if (type === 'TESLA') {
        g.lineStyle(2.5 * S, color, 0.95).strokeCircle(c, c, 15 * S).strokeCircle(c, c, 9 * S);
        g.fillStyle(NEON_PALETTE.white, 1).fillCircle(c + 14 * S, c, 3.2 * S).fillCircle(c - 14 * S, c, 3.2 * S);
      } else if (type === 'HONEYPOT') {
        drawPoly(g, c, c, 15 * S, 4, 0, 0x261a08, color, 2.2 * S);
      } else if (type === 'RAILGUN') {
        g.fillStyle(0x16243a, 1).fillRect(c + 1 * S, c - 7 * S, 29 * S, 4 * S).fillRect(c + 1 * S, c + 3 * S, 29 * S, 4 * S);
        g.lineStyle(1.8 * S, color, 1).strokeRect(c + 1 * S, c - 7 * S, 29 * S, 4 * S).strokeRect(c + 1 * S, c + 3 * S, 29 * S, 4 * S);
        g.lineStyle(2 * S, NEON_PALETTE.white, 0.9).lineBetween(c + 4 * S, c, c + 28 * S, c);
      } else if (type === 'NANITE') {
        drawPoly(g, c, c, 14 * S, 6, Math.PI / 6, 0x13290e, color, 2.2 * S);
        g.fillStyle(color, 0.9).fillCircle(c + 9 * S, c - 6 * S, 2.5 * S).fillCircle(c - 9 * S, c + 6 * S, 2.5 * S).fillCircle(c, c - 10 * S, 2.5 * S);
      } else if (type === 'SCANNER') {
        // Radar dish + rotating sweep lens
        g.lineStyle(2.2 * S, color, 0.95).beginPath().arc(c, c, 16 * S, -Math.PI * 0.55, Math.PI * 0.55, false).strokePath();
        g.lineStyle(1.8 * S, NEON_PALETTE.white, 0.9).lineBetween(c, c, c + 21 * S, c);
        g.fillStyle(color, 1).fillCircle(c + 21 * S, c, 2.8 * S);
      } else {
        drawPoly(g, c, c, 14 * S, 6, 0, 0x16243a, color, 2 * S);
      }
      drawPoly(g, c, c, 11 * S, 6, 0, NEON_PALETTE.surface, color, 2.2 * S);
      g.fillStyle(color, 1).fillCircle(c, c, 5 * S);
      g.fillStyle(NEON_PALETTE.white, 0.9).fillCircle(c, c, 2.2 * S);
      this.registerHiRes(scene, g, turretKey, logical);
    }
  }

  private static buildEnemyTexture(scene: Phaser.Scene, type: EnemySpriteKey, logicalSize: number, color: number, sides: number): void {
    const key = SPRITE_KEYS.enemy(type);
    LOGICAL_SIZES.set(key, logicalSize);
    if (scene.textures.exists(key)) { return; }
    const c = (logicalSize * S) / 2;
    const g = scene.make.graphics({ x: 0, y: 0 }, false);

    if (type === 'COMMON_VIRUS') {
      drawCommonVirus(g, c, S, color);
      this.registerHiRes(scene, g, key, logicalSize);
      return;
    }
    if (type === 'DOS_PKG') {
      drawDosPkg(g, c, S, color);
      this.registerHiRes(scene, g, key, logicalSize);
      return;
    }
    if (type === 'DOS') {
      drawDosUnit(g, c, S, color);
      this.registerHiRes(scene, g, key, logicalSize);
      return;
    }
    if (type === 'SPYWARE') {
      drawSpywareSprite(g, c, S, color);
      this.registerHiRes(scene, g, key, logicalSize);
      return;
    }

    const r = logicalSize * 0.28 * S;
    g.fillStyle(color, 0.18).fillCircle(c, c, r + 6 * S);
    if (sides === 0) {
      drawStar(g, c, c, 4, r + 2 * S, r * 0.48, NEON_PALETTE.surface, color, 2.2 * S);
      drawStar(g, c, c, 4, r * 0.65, r * 0.28, 0x1e0e26, NEON_PALETTE.white, 1.2 * S);
    } else {
      const rot = sides === 3 ? -Math.PI / 2 : sides === 4 ? Math.PI / 4 : 0;
      drawPoly(g, c, c, r + 2 * S, sides, rot, 0x0b1220, color, 2.2 * S);
      drawPoly(g, c, c, r * 0.68, sides, rot, NEON_PALETTE.surface, NEON_PALETTE.white, 1.3 * S);
      if (type === 'ENCRYPTED') {
        g.lineStyle(1.8 * S, color, 0.7).strokeCircle(c, c, r + 5 * S);
      } else if (type === 'RANSOMWARE') {
        g.lineStyle(2 * S, NEON_PALETTE.yellow, 0.75).lineBetween(c - r * 0.5, c, c + r * 0.5, c);
      }
    }
    g.fillStyle(color, 1).fillCircle(c, c, Math.max(3 * S, r * 0.28));
    g.fillStyle(NEON_PALETTE.white, 0.95).fillCircle(c, c, Math.max(1.5 * S, r * 0.13));
    this.registerHiRes(scene, g, key, logicalSize);
  }

  private static buildBossTexture(scene: Phaser.Scene, type: BossSpriteKey, color: number, sides: number): void {
    const key = SPRITE_KEYS.boss(type);
    const logicalSize = 112; // 96px + generous padding so zoom & glow stay razor sharp
    LOGICAL_SIZES.set(key, logicalSize);
    if (scene.textures.exists(key)) { return; }
    const c = (logicalSize * S) / 2;
    const g = scene.make.graphics({ x: 0, y: 0 }, false);

    if (type === 'WORM_BOSS') {
      drawWormBossSprite(g, c, S, color);
      this.registerHiRes(scene, g, key, logicalSize);
      return;
    }
    if (type === 'TROJAN_BOSS') {
      drawTrojanBossSprite(g, c, S, color);
      this.registerHiRes(scene, g, key, logicalSize);
      return;
    }
    drawLegacyBossHiRes(g, type, c, S, color, sides);
    this.registerHiRes(scene, g, key, logicalSize);
  }
}
