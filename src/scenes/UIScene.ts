import Phaser from 'phaser';
import { ALL_RANGE_SKILLS, NEON_PALETTE, type SkillId } from '../config/gameConfig.ts';
import { createDefaultModifiers, type RunModifiers } from '../config/protocolCards.ts';
import { BossCinematic, type BossCinematicInfo } from '../ui/BossCinematic.ts';
import { NetCodexOverlay } from '../ui/codex/NetCodexOverlay.ts';
import {
  createBossHealthBar, drawDamageVignette, drawPurgeButtonVisual,
  getUiMetrics, layoutBossHealthBar, showBossAbilityAlert, updateBossHealthBar, type BossBarHandle,
} from '../ui/HudWidgets.ts';
import { createNeonModal, layoutNeonModal } from '../ui/ModalFactory.ts';
import { createModsSummaryModal, createProtocolDraftModal, layoutProtocolModal } from '../ui/ProtocolModal.ts';
import { TargetedSkillButtons } from '../ui/TargetedSkillButtons.ts';
import { TopHudBar } from '../ui/TopHudBar.ts';
import { TowerMenu } from '../ui/TowerMenu.ts';
import { externalMediaBridge } from '../utils/ExternalMediaBridge.ts';
import { formatNetNumber } from '../utils/FormatNumber.ts';
import { musicEngine } from '../utils/MusicEngine.ts';
import { SaveManager } from '../utils/SaveManager.ts';
import { soundFX } from '../utils/SoundFX.ts';
import type { GameScene } from './GameScene.ts';
import { markUiInputConsumed, type BossAlertPayload, type HudState, type ProtocolDraftPayload, type TowerMenuSelection } from './sceneEvents.ts';
import type { TargetedSkillsPayload } from '../systems/TargetedSkills.ts';

interface SkillButtonHandle {
  readonly id: SkillId; readonly maxCooldownMs: number; readonly color: number;
  readonly container: Phaser.GameObjects.Container; readonly ring: Phaser.GameObjects.Graphics; readonly subText: Phaser.GameObjects.Text;
  cooldownMs: number;
}
const SKILL_SHORT_LABELS: Readonly<Record<SkillId, string>> = {
  HYDRA_ATTACK: 'HYDRA', PURGE: 'PURGE', PACKET_FILTER: 'FILTER', EMP_BLACKOUT: 'EMP',
  ZERO_DAY_EXPLOIT: 'EXPLOIT', BANDWIDTH_OVERCLOCK: 'OVERCLK', BLACKHOLE_ROUTING: 'B-HOLE',
};

export class UIScene extends Phaser.Scene {
  private topHud!: TopHudBar;
  private skillButtons: SkillButtonHandle[] = []; private targetedButtons!: TargetedSkillButtons; private skillPulsePhase = 0;
  private towerMenu!: TowerMenu; private damageFlash!: Phaser.GameObjects.Graphics; private bossBar!: BossBarHandle; private codex!: NetCodexOverlay;
  private compromisedModal: Phaser.GameObjects.Container | null = null;
  private phaseVictoryModal: Phaser.GameObjects.Container | null = null;
  private protocolDraftModal: Phaser.GameObjects.Container | null = null;
  private modsModal: Phaser.GameObjects.Container | null = null;
  private pauseModal: Phaser.GameObjects.Container | null = null;
  private activeCinematic: BossCinematic | null = null;
  private currentSpeed: 1 | 2 = 1; private lastIntegrity = 100; private currentWave = 1; private currentTotalWaves = 5; private currentPhase = 1;
  private currentSkillCdMult = 1; private currentModifiers: RunModifiers = createDefaultModifiers();
  private hydraTargeting = false;

  constructor() { super({ key: 'UIScene' }); }

  public create(initialState?: HudState): void {
    const state: HudState = initialState ?? { cpu: 300, integrity: 100, wave: 1, totalWaves: 5, speed: 1, phase: 1 };
    this.currentSpeed = state.speed; this.lastIntegrity = state.integrity; this.skillButtons = [];
    this.compromisedModal = null; this.phaseVictoryModal = null; this.protocolDraftModal = null; this.modsModal = null; this.pauseModal = null; this.activeCinematic = null;
    this.towerMenu = new TowerMenu(this, {
      onBuild: (socket, type) => (this.scene.get('GameScene') as GameScene).buildTower(socket, type),
      onUpgrade: (tower) => (this.scene.get('GameScene') as GameScene).upgradeTower(tower),
      onSell: (tower) => (this.scene.get('GameScene') as GameScene).sellTower(tower),
      onClose: () => (this.scene.get('GameScene') as GameScene).clearSelection(),
    });
    this.topHud = new TopHudBar(this, {
      onRepair: () => this.game.events.emit('repair-core'),
      onMods: () => this.toggleModsModal(),
      onAudio: () => { soundFX.unlock(); soundFX.toggleMute(); this.topHud.refreshAudio(!soundFX.muted, musicEngine.isEnabled()); },
      onBgm: () => { musicEngine.unlock(); externalMediaBridge.syncBuiltInPlaying(musicEngine.toggleMusic()); this.topHud.refreshAudio(!soundFX.muted, musicEngine.isEnabled()); },
      onSpeed: () => this.game.events.emit('toggle-speed'),
      onCodex: () => { if (!this.isModalOpen()) { this.closeTowerMenu(); this.codex.open(); } },
      onPause: () => this.togglePauseModal(),
    });
    this.topHud.refreshAudio(!soundFX.muted, musicEngine.isEnabled());
    this.targetedButtons = new TargetedSkillButtons(this, (id) => {
      if (this.isModalOpen()) { return; }
      this.closeTowerMenu(); (this.scene.get('GameScene') as GameScene).clearSelection();
      this.game.events.emit('targeted-skill-begin', id);
    });
    this.createSkillButtons();
    this.bossBar = createBossHealthBar(this); this.damageFlash = this.add.graphics().setDepth(28).setAlpha(0);
    this.codex = new NetCodexOverlay(this);
    this.applyHudState(state); this.layoutUi(); this.registerEvents();
  }

  public override update(_time: number, delta: number): void {
    this.topHud.update(delta);
    if (!this.isModalOpen()) {
      for (const s of this.skillButtons) { if (s.cooldownMs > 0) { s.cooldownMs = Math.max(0, s.cooldownMs - delta * this.currentSpeed); } }
    }
    this.skillPulsePhase = (this.skillPulsePhase + delta * 0.0018) % 1; this.refreshSkillButtons();
  }

  public openTowerMenu(selection: TowerMenuSelection): void { if (!this.isModalOpen()) { this.towerMenu.open(selection); } }
  public closeTowerMenu(): void { this.towerMenu.close(false); }
  public triggerAlertBanner(text: string, colorHex: string): void {
    if (!this.bossBar) { return; }
    if (!this.bossBar.lastState) {
      this.bossBar.container.setVisible(true); this.bossBar.bar.clear();
      this.bossBar.text.setText(''); this.bossBar.hpText.setText(''); this.bossBar.archText.setText('');
    }
    showBossAbilityAlert(this, this.bossBar, text, colorHex);
  }
  public isModalOpen(): boolean { return Boolean(this.compromisedModal || this.phaseVictoryModal || this.protocolDraftModal || this.modsModal || this.pauseModal || this.activeCinematic || this.codex?.isOpen); }
  public playBossDefeatCinematic(info: BossCinematicInfo, onComplete: () => void): void {
    this.closeTowerMenu(); this.activeCinematic?.destroy();
    this.activeCinematic = new BossCinematic(this, info, () => { this.activeCinematic = null; onComplete(); });
  }

  private layoutUi(): void {
    const m = getUiMetrics(this);
    const { width, height, safeX, uiScale } = m;
    const barH = this.topHud.layout(m);
    const rightEdge = width - safeX;
    this.skillButtons.forEach((s, idx) => s.container.setPosition(rightEdge - (55 + idx * 102) * uiScale, height - 65 * uiScale).setScale(uiScale));
    this.targetedButtons.layout(rightEdge, height - 65 * uiScale, uiScale, this.skillButtons.length);
    layoutBossHealthBar(this.bossBar, width, barH, uiScale);
    drawDamageVignette(this.damageFlash, width, height);
    layoutNeonModal(this.compromisedModal, m); layoutNeonModal(this.phaseVictoryModal, m); layoutNeonModal(this.pauseModal, m);
    layoutProtocolModal(this.protocolDraftModal, m, 1040, 520); layoutProtocolModal(this.modsModal, m, 860, 470);
    this.activeCinematic?.relayout(); this.codex.layout(m); this.towerMenu.relayout();
  }

  private createSkillButtons(): void {
    const equipped = SaveManager.getMeta().equippedSkills.filter((id): id is SkillId => id in ALL_RANGE_SKILLS).slice(0, 2);
    const list: SkillId[] = equipped.length > 0 ? equipped : ['PURGE'];
    list.forEach((id, idx) => {
      const def = ALL_RANGE_SKILLS[id]; const container = this.add.container(1208 - idx * 104, 728).setDepth(12);
      const ring = this.add.graphics();
      const title = this.add.text(0, -10, SKILL_SHORT_LABELS[id], { fontFamily: 'monospace', fontSize: '14px', fontStyle: 'bold', color: '#ffffff' }).setOrigin(0.5);
      const subText = this.add.text(0, 11, 'LISTO', { fontFamily: 'monospace', fontSize: '12px', fontStyle: 'bold', color: '#00f0ff' }).setOrigin(0.5);
      container.add([ring, title, subText]).setInteractive(new Phaser.Geom.Circle(0, 0, 44), Phaser.Geom.Circle.Contains);
      const handle: SkillButtonHandle = { id, maxCooldownMs: def.cooldownMs, color: def.color, container, ring, subText, cooldownMs: 0 };
      container.on('pointerdown', (p: Phaser.Input.Pointer, _x: number, _y: number, ev: Phaser.Types.Input.EventData) => {
        markUiInputConsumed(p); ev.stopPropagation();
        if (handle.cooldownMs > 0) { return; }
        if (id === 'HYDRA_ATTACK') {
          this.closeTowerMenu(); (this.scene.get('GameScene') as GameScene).clearSelection();
          this.game.events.emit('trigger-skill', id);
          return;
        }
        handle.cooldownMs = Math.round(handle.maxCooldownMs * this.currentSkillCdMult);
        this.refreshSkillButtons(); this.game.events.emit('trigger-skill', id);
      });
      this.skillButtons.push(handle);
    });
    this.refreshSkillButtons();
  }

  private showCompromisedModal(): void {
    this.closeTowerMenu(); this.compromisedModal?.destroy();
    this.compromisedModal = createNeonModal(this, 'SYSTEM COMPROMISED', 'Integridad del Core Server agotada (0%)', NEON_PALETTE.red, [{
      label: 'REINICIAR FASE', x: 640, color: NEON_PALETTE.red,
      onClick: () => { this.compromisedModal?.destroy(); this.compromisedModal = null; this.game.events.emit('restart-game'); },
    }]);
    layoutNeonModal(this.compromisedModal, getUiMetrics(this));
  }

  private showPhaseVictoryModal(phase: number): void {
    this.closeTowerMenu(); this.phaseVictoryModal?.destroy();
    const sub = `Oleadas ${(phase - 1) * 5 + 1}-${phase * 5} neutralizadas. Red lista para expansión.`;
    this.phaseVictoryModal = createNeonModal(this, `SUBRED ASEGURADA (FASE ${phase})`, sub, NEON_PALETTE.green, [
      { label: `Continuar Expansión (Fase ${phase + 1})`, x: 485, color: NEON_PALETTE.green, onClick: () => { this.phaseVictoryModal?.destroy(); this.phaseVictoryModal = null; this.game.events.emit('expand-next-phase'); } },
      { label: 'Salir al Menú (Guardar)', x: 795, color: NEON_PALETTE.cyan, onClick: () => { this.phaseVictoryModal?.destroy(); this.phaseVictoryModal = null; (this.scene.get('GameScene') as GameScene).saveAndExit(true); } },
    ]);
    layoutNeonModal(this.phaseVictoryModal, getUiMetrics(this));
  }

  private registerEvents(): void {
    const handlers: readonly [string, (...args: never[]) => void][] = [
      ['hud-update', (s: HudState) => this.applyHudState(s)], ['close-radial', () => this.closeTowerMenu()],
      ['system-compromised', () => this.showCompromisedModal()], ['phase-victory', (phase: number) => this.showPhaseVictoryModal(phase)],
      ['open-protocol-draft', (p: ProtocolDraftPayload) => this.showProtocolDraftModal(p)],
      ['protocol-draft-applied', (p: { gained: string; enemyMut: string }) => this.showDraftFeedback(p.gained, p.enemyMut)],
      ['cryptos-gained', (p: { amount: number; label?: string }) => this.showCryptoPopup(p.amount, p.label)],
      ['boss-ability-alert', (p: BossAlertPayload) => this.triggerAlertBanner(p.text, p.colorHex)],
      ['targeted-skill-status', (p: TargetedSkillsPayload) => this.targetedButtons.applyStatus(p)],
      ['hydra-targeting-changed', (active: boolean) => { this.hydraTargeting = active; this.refreshSkillButtons(); }],
      ['hydra-deployed', () => {
        this.hydraTargeting = false; const h = this.skillButtons.find((b) => b.id === 'HYDRA_ATTACK');
        if (h) { h.cooldownMs = Math.round(h.maxCooldownMs * this.currentSkillCdMult); }
        this.refreshSkillButtons();
      }],
    ];
    handlers.forEach(([ev, fn]) => this.game.events.on(ev, fn));
    const unsubMedia = externalMediaBridge.subscribe(() => this.topHud.refreshAudio(!soundFX.muted, musicEngine.isEnabled()));
    const onResize = (): void => this.layoutUi();
    this.scale.on(Phaser.Scale.Events.RESIZE, onResize);
    const onKeyDown = (ev: KeyboardEvent): void => {
      if (ev.key === 'F9') { this.openContactSheetFromGame(); return; }
      if (ev.key >= '1' && ev.key <= '9' && !this.isModalOpen() && this.towerMenu.handleHotkey(Number(ev.key))) { return; }
      if (ev.key === 'Escape' && this.codex.closeTopLayer()) { return; }
      if (ev.key === 'Escape' && this.targetedButtons.targeting) { this.game.events.emit('targeted-skill-cancel'); return; }
      if (ev.key === 'Escape' && this.hydraTargeting) { this.game.events.emit('hydra-skill-cancel'); return; }
      if (ev.key === 'Escape' || ev.key === 'p' || ev.key === 'P') { this.togglePauseModal(); }
    };
    this.input.keyboard?.on('keydown', onKeyDown);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      unsubMedia(); this.towerMenu.close(false); this.input.keyboard?.off('keydown', onKeyDown);
      this.compromisedModal?.destroy(); this.compromisedModal = null; this.phaseVictoryModal?.destroy(); this.phaseVictoryModal = null;
      this.protocolDraftModal?.destroy(); this.protocolDraftModal = null; this.modsModal?.destroy(); this.modsModal = null;
      this.pauseModal?.destroy(); this.pauseModal = null; this.activeCinematic?.destroy(); this.activeCinematic = null;
      this.codex.destroy(); this.topHud.destroy(); this.targetedButtons.destroy(); this.scale.off(Phaser.Scale.Events.RESIZE, onResize);
      handlers.forEach(([ev, fn]) => this.game.events.off(ev, fn));
    });
  }

  private applyHudState(state: HudState): void {
    if (state.integrity < this.lastIntegrity) {
      this.damageFlash.setAlpha(1); this.tweens.killTweensOf(this.damageFlash);
      this.tweens.add({ targets: this.damageFlash, alpha: 0, duration: 320, ease: 'Quad.easeOut' });
    }
    this.lastIntegrity = state.integrity; this.currentSpeed = state.speed;
    this.currentWave = state.wave; this.currentTotalWaves = state.totalWaves; this.currentPhase = state.phase;
    if (state.modifiers) { this.currentModifiers = state.modifiers; }
    if (state.costMult !== undefined) { this.currentModifiers = { ...this.currentModifiers, player: { ...this.currentModifiers.player, costMult: state.costMult } }; }
    if (state.skillCdMult !== undefined) { this.currentSkillCdMult = state.skillCdMult; }
    this.topHud.applyState(state, getUiMetrics(this));
    if (this.bossBar) { updateBossHealthBar(this.bossBar, state.bossHp ?? 0, state.bossMaxHp ?? 0, state.bossName, state.bossArchetype, state.bossColor, state.bossShieldRatio); }
    this.towerMenu.updateState(state.cpu, this.currentModifiers.player.costMult);
  }

  private showCryptoPopup(amount: number, label?: string): void {
    const m = getUiMetrics(this);
    const txt = this.add.text(m.width / 2, 118 * m.uiScale, label ? `+${formatNetNumber(amount)} CRY · ${label}` : `+${formatNetNumber(amount)} CRY`, {
      fontFamily: 'monospace', fontSize: '22px', fontStyle: 'bold', color: '#ffe600', stroke: '#00f0ff', strokeThickness: 3,
    }).setOrigin(0.5).setDepth(26).setScale(m.uiScale);
    this.tweens.add({ targets: txt, y: 74 * m.uiScale, alpha: 0, duration: 1350, ease: 'Cubic.easeOut', onComplete: () => txt.destroy() });
  }

  private refreshSkillButtons(): void {
    for (const s of this.skillButtons) {
      const ready = s.cooldownMs <= 0;
      const isHydraAim = s.id === 'HYDRA_ATTACK' && this.hydraTargeting;
      drawPurgeButtonVisual(s.ring, s.cooldownMs, s.maxCooldownMs, this.skillPulsePhase, s.color);
      if (isHydraAim) { s.ring.lineStyle(4, NEON_PALETTE.white, 0.95).strokeCircle(0, 0, 49); }
      s.subText.setText(isHydraAim ? 'APUNTA' : ready ? 'LISTO' : `${Math.ceil(s.cooldownMs / 1000)}s`)
        .setColor(isHydraAim ? '#ffffff' : ready ? `#${s.color.toString(16).padStart(6, '0')}` : '#8d9bb3');
      s.container.setAlpha(ready || isHydraAim ? 1 : 0.72); if (s.container.input) { s.container.input.enabled = ready || isHydraAim; }
    }
    this.targetedButtons.redraw(this.skillPulsePhase);
  }

  private showProtocolDraftModal(payload: ProtocolDraftPayload): void {
    this.closeTowerMenu(); this.protocolDraftModal?.destroy();
    const cardIds = payload.cards.map((c) => c.id);
    this.protocolDraftModal = createProtocolDraftModal(this, payload.phase, payload.cards, (chosen) => {
      this.protocolDraftModal?.destroy(); this.protocolDraftModal = null;
      this.game.events.emit('select-protocol-card', { chosenId: chosen.id, cardIds });
    }, { cost: payload.rerollCost, cpu: payload.cpu, onReroll: () => this.game.events.emit('reroll-draft') });
    layoutProtocolModal(this.protocolDraftModal, getUiMetrics(this), 1040, 520);
  }

  private togglePauseModal(): void {
    if (this.compromisedModal || this.phaseVictoryModal || this.protocolDraftModal || this.modsModal || this.activeCinematic || this.codex.isOpen) { return; }
    if (this.pauseModal) { this.pauseModal.destroy(); this.pauseModal = null; this.game.events.emit('set-paused', false); return; }
    this.closeTowerMenu(); this.game.events.emit('set-paused', true);
    this.pauseModal = createNeonModal(this, '// SYSTEM PAUSED //', `FASE ${this.currentPhase}  ·  OLEADA ${this.currentWave}/${this.currentTotalWaves}`, NEON_PALETTE.yellow, [
      { label: '[ REANUDAR ]', color: NEON_PALETTE.green, onClick: () => this.togglePauseModal() },
      { label: '[ NET-CODEX ]', color: NEON_PALETTE.cyan, onClick: () => this.codex.open() },
      { label: '[ SPRITES F9 ]', color: NEON_PALETTE.lime, onClick: () => this.openContactSheetFromGame() },
      { label: '[ REINICIAR ]', color: NEON_PALETTE.red, onClick: () => { this.pauseModal?.destroy(); this.pauseModal = null; this.game.events.emit('restart-game'); } },
      { label: '[ GUARDAR Y SALIR AL MENÚ ]', color: NEON_PALETTE.yellow, onClick: () => { this.pauseModal?.destroy(); this.pauseModal = null; (this.scene.get('GameScene') as GameScene).saveAndExit(false); } },
    ]);
    layoutNeonModal(this.pauseModal, getUiMetrics(this));
  }

  private openContactSheetFromGame(): void {
    this.closeTowerMenu(); this.scene.sleep('GameScene'); this.scene.sleep('UIScene'); this.scene.launch('ContactSheetScene', { returnScene: 'GameScene' });
  }
  private toggleModsModal(): void {
    if (this.compromisedModal || this.phaseVictoryModal || this.protocolDraftModal) { return; }
    if (this.modsModal) { this.modsModal.destroy(); this.modsModal = null; this.game.events.emit('set-paused', false); return; }
    this.closeTowerMenu(); this.game.events.emit('set-paused', true);
    this.modsModal = createModsSummaryModal(this, this.currentModifiers, () => this.toggleModsModal());
    layoutProtocolModal(this.modsModal, getUiMetrics(this), 860, 470);
  }
  private showDraftFeedback(gained: string, enemyMut: string): void {
    const m = getUiMetrics(this);
    const txt = this.add.text(m.width / 2, 130 * m.uiScale, `+ ${gained}\nENEMIGOS: ${enemyMut}`, { fontFamily: 'monospace', fontSize: '15px', fontStyle: 'bold', color: '#00f0ff', stroke: '#040914', strokeThickness: 4, align: 'center' }).setOrigin(0.5).setDepth(28).setScale(m.uiScale);
    this.tweens.add({ targets: txt, y: 92 * m.uiScale, alpha: 0, duration: 2600, ease: 'Cubic.easeOut', onComplete: () => txt.destroy() });
  }
}
