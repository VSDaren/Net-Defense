import Phaser from 'phaser';
import { NEON_PALETTE } from '../config/gameConfig.ts';
import { ArsenalOverlay } from '../ui/ArsenalOverlay.ts';
import { NetCodexOverlay } from '../ui/codex/NetCodexOverlay.ts';
import { getUiMetrics } from '../ui/HudWidgets.ts';
import { externalMediaBridge, type ExternalMediaState } from '../utils/ExternalMediaBridge.ts';
import { musicEngine } from '../utils/MusicEngine.ts';
import { SaveManager, type SaveData } from '../utils/SaveManager.ts';
import { formatNetNumber } from '../utils/FormatNumber.ts';
import { soundFX } from '../utils/SoundFX.ts';

export class MenuScene extends Phaser.Scene {
  private gridGfx!: Phaser.GameObjects.Graphics;
  private pulseRing!: Phaser.GameObjects.Graphics;
  private scanLine!: Phaser.GameObjects.Graphics;
  private titleGroup!: Phaser.GameObjects.Container;
  private buttonsGroup!: Phaser.GameObjects.Container;
  private cryptoHud!: Phaser.GameObjects.Container;
  private cryptoHudText!: Phaser.GameObjects.Text;
  private mediaHud!: Phaser.GameObjects.Container;
  private mediaHudText!: Phaser.GameObjects.Text;
  private arsenal!: ArsenalOverlay;
  private codex!: NetCodexOverlay;
  private debugBtn!: Phaser.GameObjects.Container;
  private scanY = 0;

  constructor() { super({ key: 'MenuScene' }); }

  public create(): void {
    this.cameras.main.setBackgroundColor(NEON_PALETTE.backgroundHex);
    this.gridGfx = this.add.graphics();
    this.scanLine = this.add.graphics();
    this.drawDecorations();
    this.createTitle();
    this.createCryptoHud();
    this.createMediaHud();
    this.createMenuButtons();
    this.debugBtn = this.createTactileButton(0, 0, 224, 42, 'CONTACT SHEET [F9]', '', NEON_PALETTE.lime, () => {
      soundFX.unlock(); soundFX.playBuild(); this.scene.start('ContactSheetScene', { returnScene: 'MenuScene' });
    });
    this.arsenal = new ArsenalOverlay(this, () => this.refreshCryptoHud());
    this.codex = new NetCodexOverlay(this);
    this.layoutMenu();

    musicEngine.setMode('MENU');
    musicEngine.setSpeedMultiplier(1);
    this.input.once('pointerdown', () => {
      musicEngine.setMode('MENU');
      musicEngine.start();
    });

    const unsubMedia = externalMediaBridge.subscribe((s) => this.refreshMediaHud(s));
    const onResize = (): void => this.layoutMenu();
    const onKeyDown = (ev: KeyboardEvent): void => {
      if (ev.key === 'F9') { this.scene.start('ContactSheetScene', { returnScene: 'MenuScene' }); }
    };
    this.scale.on(Phaser.Scale.Events.RESIZE, onResize);
    this.input.keyboard?.on('keydown', onKeyDown);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      unsubMedia();
      this.arsenal.destroy();
      this.codex.destroy();
      this.scale.off(Phaser.Scale.Events.RESIZE, onResize);
      this.input.keyboard?.off('keydown', onKeyDown);
    });
  }

  public override update(_time: number, delta: number): void {
    const h = Math.max(240, this.scale.height || 800);
    this.scanY = (this.scanY + delta * 0.09) % h;
    this.scanLine.setPosition(0, this.scanY);
  }

  private layoutMenu(): void {
    const m = getUiMetrics(this);
    const { width, height, safeX, uiScale } = m;

    this.gridGfx.clear().lineStyle(1, NEON_PALETTE.gridLine, 0.55);
    for (let x = 0; x <= width; x += 64) { this.gridGfx.lineBetween(x, 0, x, height); }
    for (let y = 0; y <= height; y += 64) { this.gridGfx.lineBetween(0, y, width, y); }
    this.gridGfx.lineStyle(2, NEON_PALETTE.cyan, 0.18).strokeRect(safeX * 0.5, 16, width - safeX, height - 32);

    this.scanLine.clear().lineStyle(2, NEON_PALETTE.cyan, 0.2).lineBetween(0, 0, width, 0);

    const contentScale = Math.min(uiScale, (width - safeX * 2) / 560, height / 640);
    this.pulseRing.setPosition(width / 2, height * 0.27).setScale(contentScale);
    this.titleGroup.setPosition(width / 2, height * 0.27).setScale(contentScale);
    this.buttonsGroup.setPosition(width / 2, height * 0.66).setScale(contentScale);
    this.cryptoHud.setPosition(width - safeX - 118 * uiScale, 24 + 23 * uiScale).setScale(uiScale);
    this.mediaHud.setPosition(safeX + 104 * uiScale, 24 + 23 * uiScale).setScale(uiScale);
    this.debugBtn.setPosition(width - safeX - 112 * uiScale, height - 34 * uiScale).setScale(uiScale * 0.88);
    this.arsenal.layout(m);
    this.codex.layout(m);
  }

  private drawDecorations(): void {
    this.pulseRing = this.add.graphics();
    this.pulseRing.lineStyle(2, NEON_PALETTE.cyan, 0.28).strokeCircle(0, 0, 145);
    this.pulseRing.lineStyle(1.5, NEON_PALETTE.green, 0.22).strokeCircle(0, 0, 185);
    this.tweens.add({
      targets: this.pulseRing, alpha: 0.4, duration: 1800, yoyo: true, repeat: -1, ease: 'Sine.easeInOut',
    });
  }

  private createTitle(): void {
    this.titleGroup = this.add.container(0, 0);
    this.titleGroup.add([
      this.add.text(0, -18, 'NET DEFENSE', {
        fontFamily: 'monospace', fontSize: '72px', fontStyle: 'bold',
        color: '#00f0ff', stroke: '#04121f', strokeThickness: 8,
      }).setOrigin(0.5),
      this.add.text(0, 48, 'CYBERSECURITY TOWER DEFENSE', {
        fontFamily: 'monospace', fontSize: '20px', fontStyle: 'bold', color: '#00ff88', letterSpacing: 4,
      }).setOrigin(0.5),
    ]);
  }

  private createCryptoHud(): void {
    this.cryptoHud = this.add.container(0, 0);
    const box = this.add.graphics();
    box.fillStyle(NEON_PALETTE.surface, 0.92).fillRoundedRect(-118, -23, 236, 46, 10);
    box.lineStyle(2, NEON_PALETTE.yellow, 0.85).strokeRoundedRect(-118, -23, 236, 46, 10);
    this.cryptoHudText = this.add.text(0, 0, '', {
      fontFamily: 'monospace', fontSize: '18px', fontStyle: 'bold', color: '#ffe600',
    }).setOrigin(0.5);
    this.cryptoHud.add([box, this.cryptoHudText]);
    this.refreshCryptoHud();
  }

  private refreshCryptoHud(): void {
    const { cryptos } = SaveManager.getMeta();
    this.cryptoHudText.setText(`CRIPTOS: ${formatNetNumber(cryptos)} CRY`);
  }

  private createMediaHud(): void {
    this.mediaHud = this.add.container(0, 0);
    const box = this.add.graphics();
    box.fillStyle(NEON_PALETTE.surface, 0.92).fillRoundedRect(-104, -20, 208, 40, 10);
    box.lineStyle(1.5, NEON_PALETTE.cyan, 0.72).strokeRoundedRect(-104, -20, 208, 40, 10);
    this.mediaHudText = this.add.text(0, 0, '', {
      fontFamily: 'monospace', fontSize: '13px', fontStyle: 'bold', color: '#00f0ff',
    }).setOrigin(0.5);
    this.mediaHud.add([box, this.mediaHudText]).setSize(208, 40).setInteractive({ useHandCursor: true });
    this.mediaHud.on('pointerdown', () => {
      musicEngine.start();
      if (externalMediaBridge.hasNativeBridge()) {
        externalMediaBridge.playPause();
      } else {
        externalMediaBridge.toggleDemoTrack();
      }
    });
    this.refreshMediaHud(externalMediaBridge.getState());
  }

  private refreshMediaHud(state: ExternalMediaState): void {
    if (!state.active) {
      this.mediaHudText.setText('♪ MEDIA DEMO').setColor('#7cc9e8');
      return;
    }
    const icon = state.isPlaying ? '▶' : '❚❚';
    const raw = `${icon} ${state.title}`;
    const label = raw.length > 20 ? `${raw.slice(0, 17)}...` : raw;
    this.mediaHudText.setText(label).setColor(state.isPlaying ? '#00ff88' : '#ffe600');
  }

  private createMenuButtons(): void {
    this.buttonsGroup = this.add.container(0, 0);
    const saved = SaveManager.hasSave() ? SaveManager.load() : null;
    const newGameY = saved ? -118 : -78;

    this.buttonsGroup.add(this.createTactileButton(0, newGameY, 360, 62, 'NUEVA PARTIDA', '', NEON_PALETTE.cyan, () => {
      soundFX.unlock(); soundFX.playBuild(); SaveManager.clear();
      this.scene.start('GameScene', { loadSave: false });
    }));

    if (saved) {
      this.buttonsGroup.add(this.createContinueButton(0, -38, saved));
    }

    this.buttonsGroup.add(this.createTactileButton(0, saved ? 44 : 0, 360, 62, 'CIBER-ARSENAL', 'HABILIDADES ALL-RANGE', NEON_PALETTE.magenta, () => {
      soundFX.unlock(); soundFX.playBuild(); this.arsenal.open();
    }));

    this.buttonsGroup.add(this.createTactileButton(0, saved ? 122 : 78, 360, 62, 'NET-CODEX', 'CIBER-ALMANAQUE · SINERGIAS', NEON_PALETTE.yellow, () => {
      soundFX.unlock(); soundFX.playBuild(); this.codex.open();
    }));
  }

  private createContinueButton(x: number, y: number, saved: SaveData): Phaser.GameObjects.Container {
    const sub = `FASE ${saved.phase} · OLEADA ${saved.wave} · ${saved.integrity}% CORE`;
    return this.createTactileButton(x, y, 360, 68, 'CONTINUAR PARTIDA', sub, NEON_PALETTE.green, () => {
      soundFX.unlock(); soundFX.playUpgrade(); this.scene.start('GameScene', { loadSave: true });
    });
  }

  private createTactileButton(
    x: number, y: number, width: number, height: number,
    label: string, sublabel: string, color: number, onTap: () => void,
  ): Phaser.GameObjects.Container {
    const container = this.add.container(x, y);
    const bg = this.add.graphics();
    const draw = (hovered: boolean): void => {
      bg.clear();
      bg.fillStyle(NEON_PALETTE.surface, hovered ? 1 : 0.92).fillRoundedRect(-width / 2, -height / 2, width, height, 14);
      bg.lineStyle(3, color, hovered ? 1 : 0.78).strokeRoundedRect(-width / 2, -height / 2, width, height, 14);
    };
    draw(false);

    const colorHex = `#${color.toString(16).padStart(6, '0')}`;
    const mainText = this.add.text(0, sublabel ? -11 : 0, label, {
      fontFamily: 'monospace', fontSize: '23px', fontStyle: 'bold', color: colorHex,
    }).setOrigin(0.5);
    const children: Phaser.GameObjects.GameObject[] = [bg, mainText];
    if (sublabel) {
      children.push(this.add.text(0, 16, sublabel, {
        fontFamily: 'monospace', fontSize: '13px', fontStyle: 'bold', color: '#b7c7e0',
      }).setOrigin(0.5));
    }
    container.add(children).setSize(width, height).setInteractive({ useHandCursor: true });
    container.on('pointerover', () => draw(true));
    container.on('pointerout', () => draw(false));
    container.on('pointerdown', () => { draw(true); onTap(); });
    return container;
  }
}
