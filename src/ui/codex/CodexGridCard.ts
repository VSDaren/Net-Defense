import Phaser from 'phaser';
import { NEON_PALETTE } from '../../config/gameConfig.ts';
import { markUiInputConsumed } from '../../scenes/sceneEvents.ts';
import { SPRITE_KEYS, SpriteFactory } from '../../utils/SpriteFactory.ts';
import type { CodexEntry } from './CodexData.ts';

export const CODEX_CARD_W = 138;
export const CODEX_CARD_H = 104;

export function createCodexGridCard(
  scene: Phaser.Scene,
  entry: CodexEntry,
  cx: number,
  cy: number,
  active: boolean,
  onDragBegin: (p: Phaser.Input.Pointer) => void,
  onTap: (p: Phaser.Input.Pointer) => void,
): Phaser.GameObjects.Container {
  const card = scene.add.container(cx, cy);
  const g = scene.add.graphics();
  g.fillStyle(active ? 0x102038 : NEON_PALETTE.background, 0.95).fillRoundedRect(-CODEX_CARD_W / 2, -CODEX_CARD_H / 2, CODEX_CARD_W, CODEX_CARD_H, 10);
  g.lineStyle(active ? 2.8 : 1.5, active ? entry.color : 0x334663, 0.95).strokeRoundedRect(-CODEX_CARD_W / 2, -CODEX_CARD_H / 2, CODEX_CARD_W, CODEX_CARD_H, 10);
  card.add(g);

  if (entry.spriteKind === 'TOWER' && entry.towerSprite) {
    const { baseKey, turretKey } = SpriteFactory.resolveTowerTextures(scene, entry.towerSprite, entry.color);
    card.add([
      SpriteFactory.applyHiResSize(scene.add.image(0, -14, baseKey), baseKey, 0.72),
      SpriteFactory.applyHiResSize(scene.add.image(0, -14, turretKey), turretKey, 0.72),
    ]);
  } else if (entry.spriteKind === 'ENEMY' && entry.enemySprite) {
    const ek = SPRITE_KEYS.enemy(entry.enemySprite);
    card.add(SpriteFactory.applyHiResSize(scene.add.image(0, -14, ek), ek, 0.85));
  } else if (entry.spriteKind === 'BOSS' && entry.bossSprite) {
    const bk = SPRITE_KEYS.boss(entry.bossSprite);
    card.add(SpriteFactory.applyHiResSize(scene.add.image(0, -14, bk), bk, 0.52));
  }

  card.add([
    scene.add.text(0, 22, entry.shortName, { fontFamily: 'monospace', fontSize: '11px', fontStyle: 'bold', color: '#ffffff' }).setOrigin(0.5),
    scene.add.text(0, 38, entry.badgeText, { fontFamily: 'monospace', fontSize: '10px', fontStyle: 'bold', color: entry.colorHex }).setOrigin(0.5),
  ]);
  card.setSize(CODEX_CARD_W, CODEX_CARD_H).setInteractive({ useHandCursor: true });
  card.on('pointerdown', (p: Phaser.Input.Pointer, _x: number, _y: number, ev: Phaser.Types.Input.EventData) => {
    markUiInputConsumed(p); ev.stopPropagation(); onDragBegin(p);
  });
  card.on('pointerup', (p: Phaser.Input.Pointer, _x: number, _y: number, ev: Phaser.Types.Input.EventData) => {
    markUiInputConsumed(p); ev.stopPropagation(); onTap(p);
  });
  return card;
}
