import Phaser from 'phaser';
import { NEON_PALETTE } from './config/gameConfig.ts';
import { ContactSheetScene } from './scenes/ContactSheetScene.ts';
import { GameScene } from './scenes/GameScene.ts';
import { MenuScene } from './scenes/MenuScene.ts';
import { UIScene } from './scenes/UIScene.ts';

const app = document.querySelector<HTMLDivElement>('#app');
if (app) {
  app.innerHTML = '';
}

const resolution = Math.min(window.devicePixelRatio || 1, 2);

const config: Phaser.Types.Core.GameConfig & { resolution?: number } = {
  type: Phaser.AUTO,
  parent: 'app',
  width: '100%',
  height: '100%',
  resolution,
  backgroundColor: NEON_PALETTE.backgroundHex,
  scale: {
    mode: Phaser.Scale.RESIZE,
    autoCenter: Phaser.Scale.CENTER_BOTH,
    width: '100%',
    height: '100%',
  },
  input: {
    activePointers: 3,
  },
  scene: [MenuScene, GameScene, UIScene, ContactSheetScene],
};

new Phaser.Game(config);
