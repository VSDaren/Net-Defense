import Phaser from 'phaser';
import { ALL_RANGE_SKILLS, ECONOMY_CONFIG, NEON_PALETTE, OVERCLOCK_CONFIG, TOWER_CONFIGS, isBossType, type EnemyType, type SkillId, type TowerType } from '../config/gameConfig.ts';
import { MapGenerator, type PhaseMapConfig, type Point2D, type SocketCoord } from '../config/mapPhases.ts';
import { createDefaultModifiers, getScaledTowerCost, type RunModifiers } from '../config/protocolCards.ts';
import { renderDdosBossField } from '../entities/BossEffects.ts';
import { resetGlobalBossIcd } from '../entities/BossThresholdFSM.ts';
import type { Enemy } from '../entities/Enemy.ts';
import { updateSwarmerPacks } from '../entities/EnemyEffects.ts';
import type { Projectile } from '../entities/Projectile.ts';
import { Tower } from '../entities/Tower.ts';
import { MapRenderer } from '../map/MapRenderer.ts';
import { CameraController } from '../systems/CameraController.ts';
import { buildSpawnedEnemy, extractBossCinematicPayload } from '../systems/EnemySpawnBridge.ts';
import { drawNextProtocolDraft, resolveProtocolSelection, restoreRunFromSave } from '../systems/ProtocolDraftRunner.ts';
import { SkillController } from '../systems/SkillController.ts';
import { SpywareSystem } from '../systems/SpywareSystem.ts';
import { TargetedSkillController } from '../systems/TargetedSkills.ts';
import { TowerSynergy } from '../systems/TowerSynergy.ts';
import { WaveManager } from '../systems/WaveManager.ts';
import { RunEconomy, computeTowerDiversity, getCpuRewardScale, getSignatureDamageMult, type DiversityState } from '../systems/RunEconomy.ts';
import { CyberBackground } from '../ui/CyberBackground.ts';
import { musicEngine } from '../utils/MusicEngine.ts';
import { SaveManager, type SaveData, type SavedTower } from '../utils/SaveManager.ts';
import { soundFX } from '../utils/SoundFX.ts';
import { SpriteFactory } from '../utils/SpriteFactory.ts';
import { spawnFloatingText } from '../utils/VfxHelper.ts';
import type { UIScene } from './UIScene.ts';
import { wasUiInputConsumed, type HudState, type SelectProtocolPayload } from './sceneEvents.ts';
const SOCKET_TAP_RADIUS_PX = 48;
export class GameScene extends Phaser.Scene {
  private phase = 1; private mapSeed = Date.now();
  private mapGenerator = new MapGenerator(this.mapSeed);
  private activeMap: PhaseMapConfig = this.mapGenerator.getMapStateUpToPhase(1);
  private cpu = 300; private integrity: number = ECONOMY_CONFIG.maxIntegrity;
  private speed: 1 | 2 = 1; private isPaused = false; private pendingSave: SaveData | null = null;
  private cyberBg!: CyberBackground; private mapRenderer!: MapRenderer; private camController!: CameraController; private skillController!: SkillController;
  private towerSynergy!: TowerSynergy; private targetedSkills!: TargetedSkillController; private spywareSystem!: SpywareSystem;
  private readonly waveManager = new WaveManager(); private readonly economy = new RunEconomy(); private diversityState: DiversityState = computeTowerDiversity([]);
  private enemies: Enemy[] = []; private projectiles: Projectile[] = []; private towers: Tower[] = [];
  private sockets: SocketCoord[] = []; private occupiedSockets = new Set<string>();
  private socketVisuals = new Map<string, Phaser.GameObjects.Container>(); private socketTowers = new Map<string, Tower>(); private towerSockets = new Map<Tower, SocketCoord>();
  private socketHighlight!: Phaser.GameObjects.Graphics; private bossFieldGfx!: Phaser.GameObjects.Graphics; private downPoint: Point2D | null = null;
  private selectedTower: Tower | null = null; private activeBoss: Enemy | null = null; private bossEscortTimerMs = 0;
  private modifiers: RunModifiers = createDefaultModifiers(); private usedCardIds: string[] = [];
  constructor() { super({ key: 'GameScene' }); }
  public init(data?: { loadSave?: boolean }): void { this.pendingSave = data?.loadSave ? SaveManager.load() : null; }
  public create(): void {
    const saveToLoad = this.pendingSave; this.pendingSave = null; SpriteFactory.ensureTextures(this); this.resetState(saveToLoad?.seed);
    this.cyberBg = new CyberBackground(this, this.activeMap.bounds); this.mapRenderer = new MapRenderer(this, this.activeMap, false); this.camController = new CameraController(this);
    this.skillController = new SkillController(this, this.mapRenderer, {
      isBlocked: () => this.isPaused || Boolean(this.getUIScene()?.isModalOpen()), isPointBlocked: (p) => this.isUiPointBlocked(p), isGestureActive: () => this.camController.isGestureActive,
      getEnemies: () => this.enemies, onHydraDeployed: () => this.game.events.emit('hydra-deployed'), onHydraTargeting: (a) => this.game.events.emit('hydra-targeting-changed', a),
    });
    this.towerSynergy = new TowerSynergy(this);
    this.spywareSystem = new SpywareSystem(this, {
      getBounds: () => this.activeMap.bounds, getPhase: () => this.phase, getTowers: () => this.towers, onEraseTower: (v) => this.eraseTowerWithoutRefund(v),
      onSpywareKilled: (r) => { this.cpu += this.computeScaledKillCpu(r); soundFX.playExplosion(); this.emitHud(); },
      onAlert: (text, colorHex) => this.game.events.emit('boss-ability-alert', { text, colorHex }),
    });
    this.targetedSkills = new TargetedSkillController(this, { getCpu: () => this.cpu, spend: (a) => { this.cpu -= a; this.emitHud(); }, isBlocked: () => this.isPaused || Boolean(this.getUIScene()?.isModalOpen()), isPointBlocked: (p) => this.isUiPointBlocked(p), isGestureActive: () => this.camController.isGestureActive, getCdMult: () => this.modifiers.player.skillCdMult, getTowers: () => this.towers, getEnemies: () => this.enemies });
    this.socketHighlight = this.add.graphics().setDepth(8); this.bossFieldGfx = this.add.graphics().setDepth(7);
    this.activeMap.sockets.forEach((s) => this.registerSocket(s, false));
    if (saveToLoad) { this.restoreFromSave(saveToLoad); } else { this.camController.fitBounds(this.activeMap.bounds, this.phase, true); }
    this.cyberBg.updateCoverage(this.activeMap.bounds); this.syncBackgroundAlert(); this.registerInputAndEvents();
    if (this.scene.isActive('UIScene')) { this.scene.stop('UIScene'); }
    musicEngine.setMode('COMBAT'); musicEngine.setSpeedMultiplier(this.speed); musicEngine.start(); this.scene.launch('UIScene', this.getHudState());
  }
  public override update(time: number, rawDelta: number): void {
    this.camController.update();
    if (this.isPaused) { return; }
    const delta = Math.min(rawDelta, 50) * this.speed;
    this.cyberBg.update(delta); this.mapRenderer.animateBusPulses(delta, this.activeMap.routes);
    const exposedSpy = this.spywareSystem.exposedEnemies; const allTargets = exposedSpy.length > 0 ? [...this.enemies, ...exposedSpy] : this.enemies;
    for (const tower of this.towers) { tower.updateTower(delta, allTargets, (p) => { this.projectiles.push(p); soundFX.playShoot(tower.towerType); }, (t) => this.handleScannerAutoPulse(t)); }
    updateSwarmerPacks(this.enemies); this.enemies.forEach((e) => e.update(time, delta)); this.enemies = this.enemies.filter((e) => e.isActiveTarget || e.isDying);
    exposedSpy.forEach((e) => e.update(time, delta)); this.spywareSystem.update(delta);
    this.projectiles.forEach((p) => p.update(time, delta)); this.projectiles = this.projectiles.filter((p) => !p.isExpired && p.active);
    this.towerSynergy.update(delta, this.towers, this.selectedTower, this.activeMap);
    this.skillController.update(delta, allTargets, this.activeMap.coreServer, this.towers); this.targetedSkills.update(delta); this.updateBossField(delta);
    this.waveManager.update(delta, this.activeMap, this.enemies.length, (spawn) => this.spawnEnemy(spawn.type, spawn.routeIndex),
      () => { this.spywareSystem.onWaveStarted(this.waveManager.getCurrentWaveNumber(this.activeMap)); this.emitHud(); },
      () => { this.isPaused = true; this.cleanTransientCombatStates(); soundFX.playVictory(); this.game.events.emit('phase-victory', this.phase); },
      () => {
        this.spywareSystem.clearTransientStates(); this.skillController.corrupted.clearAll(); const wr = this.modifiers.player.waveRepair;
        if (wr > 0 && this.integrity > 0) { this.integrity = Math.min(ECONOMY_CONFIG.maxIntegrity, this.integrity + wr); spawnFloatingText(this, this.activeMap.coreServer.x, this.activeMap.coreServer.y - 36, `+${wr}% PARSE`, '#00ff88'); }
        this.awardCryptos(10 + this.phase * 5); this.emitHud();
      }, this.modifiers);
  }
  public expandToNextPhase(): void {
    this.clearSelection(); this.getUIScene()?.closeTowerMenu();
    this.phase += 1; this.activeMap = this.mapGenerator.getMapStateUpToPhase(this.phase);
    this.isPaused = false; this.waveManager.reset(900); this.camController.fitBounds(this.activeMap.bounds, this.phase, false);
    const wan = this.activeMap.wanPorts[this.activeMap.wanPorts.length - 1]; const label = this.activeMap.wanLabels[this.activeMap.wanLabels.length - 1] ?? `PORT WAN ${this.phase}`;
    this.mapRenderer.animateBranchExpansion(this.activeMap.newBranch, wan, label, this.activeMap.bounds, false);
    this.cyberBg.updateCoverage(this.activeMap.bounds); this.activeMap.newSockets.forEach((s) => this.registerSocket(s, true)); this.emitHud();
  }
  public triggerSkill(skillId: string): void { if (!this.isPaused) { this.skillController.trigger(skillId, this.enemies, this.activeMap.coreServer, this.towers, this.activeMap.bounds); } }
  private awardCryptos(amount: number, label?: string): void { const s = Math.max(1, Math.round(amount * this.modifiers.player.cryptoMult)); SaveManager.addCryptos(s); this.game.events.emit('cryptos-gained', { amount: s, label }); }
  public repairCore(): boolean {
    const cost = this.economy.repairCost; const pct = this.economy.repairPct;
    if (this.isPaused || this.cpu < cost || this.integrity >= ECONOMY_CONFIG.maxIntegrity) { return false; }
    this.cpu -= cost; this.integrity = Math.min(ECONOMY_CONFIG.maxIntegrity, this.integrity + pct); this.economy.repairCount += 1;
    soundFX.playUpgrade(); spawnFloatingText(this, this.activeMap.coreServer.x, this.activeMap.coreServer.y - 36, `INTEGRIDAD PARCHADA +${pct}% // DESGASTE DE NÚCLEO: NIVEL ${this.economy.repairCount}`, '#00ff88');
    this.emitHud(); return true;
  }
  private computeScaledKillCpu(baseCpu: number): number { return Math.max(1, Math.round(baseCpu * this.modifiers.player.cpuKillMult * this.diversityState.cpuMult * getCpuRewardScale(this.waveManager.getCurrentWaveNumber(this.activeMap)))); }
  private syncTowerMeta(): void {
    this.diversityState = computeTowerDiversity(this.towers);
    for (const t of this.towers) { const c = this.diversityState.counts[t.towerType] ?? 1; t.setMetaMultipliers(c, getSignatureDamageMult(c), this.diversityState.damageMult); }
  }
  public saveAndExit(fromPhaseClear = false): void {
    const scannerUsageByInstance: Record<string, number> = {};
    const towers = this.towers.map((t): SavedTower | null => {
      const s = this.towerSockets.get(t); if (!s) { return null; }
      if (t.isScannerTower) { scannerUsageByInstance[t.instanceId] = t.scanCount; }
      return { socketId: s.id, type: t.towerType, level: t.level, instanceId: t.instanceId, scanCount: t.scanCount };
    }).filter((x): x is SavedTower => x !== null);
    const cleared = fromPhaseClear && this.integrity > 0;
    SaveManager.save({ seed: this.mapSeed, phase: cleared ? this.phase + 1 : this.phase, wave: cleared ? this.phase * 5 + 1 : this.waveManager.getCurrentWaveNumber(this.activeMap),
      cpu: this.cpu, integrity: this.integrity, towers, scannerUsageByInstance, modifiers: this.modifiers, usedCardIds: this.usedCardIds });
    this.isPaused = false; this.tweens.resumeAll(); this.time.paused = false; musicEngine.setPaused(false);
    this.spywareSystem.reset(); this.scene.stop('UIScene'); this.scene.start('MenuScene');
  }
  private updateBossField(delta: number): void {
    this.bossFieldGfx.clear(); for (const t of this.towers) { t.setFireRateDebuff(1); }
    const boss = this.activeBoss; if (!boss?.isActiveTarget) { return; }
    if (boss.bossCtrl?.hasDdosAura()) { renderDdosBossField(this.bossFieldGfx, this.time.now, boss.x, boss.y, this.towers); }
    if ((this.bossEscortTimerMs -= delta) > 0) { return; }
    this.bossEscortTimerMs = 5200; const pool: readonly EnemyType[] = ['common_virus', 'dos_pkg', 'zero_day', 'encrypted', 'trojan_carrier', 'proxy_mimic', 'cryptominer'];
    this.spawnEnemy(pool[Math.floor(Math.random() * pool.length)], Math.floor(Math.random() * this.activeMap.routes.length));
  }
  private resetState(seed?: number): void {
    resetGlobalBossIcd();
    this.phase = 1; this.mapSeed = seed ?? Date.now(); this.mapGenerator = new MapGenerator(this.mapSeed);
    this.activeMap = this.mapGenerator.getMapStateUpToPhase(1);
    this.cpu = 300; this.integrity = ECONOMY_CONFIG.maxIntegrity; this.speed = 1; this.isPaused = false;
    this.waveManager.reset(1500); this.enemies = []; this.projectiles = []; this.towers = [];
    this.sockets = []; this.occupiedSockets.clear(); this.socketVisuals.clear(); this.socketTowers.clear(); this.towerSockets.clear();
    this.downPoint = null; this.selectedTower = null; this.activeBoss = null; this.bossEscortTimerMs = 0;
    this.modifiers = createDefaultModifiers(); this.usedCardIds = []; this.economy.reset(); this.syncTowerMeta();
  }
  private restoreFromSave(save: SaveData): void {
    const res = restoreRunFromSave(save, {
      mapGenerator: this.mapGenerator, mapRenderer: this.mapRenderer, camController: this.camController, waveManager: this.waveManager,
      registerSocket: (s, anim) => this.registerSocket(s, anim), hasSocketVisual: (id) => this.socketVisuals.has(id),
      findSocket: (id) => this.sockets.find((s) => s.id === id), isSocketOccupied: (id) => this.occupiedSockets.has(id),
      placeTower: (s, t, l, id, sc) => { this.placeTower(s, t, l, id, sc); },
    });
    this.cpu = res.cpu; this.integrity = res.integrity; this.phase = res.phase; this.activeMap = res.activeMap; this.modifiers = res.modifiers; this.usedCardIds = res.usedCardIds;
  }
  public isCameraPanningOrPinching(): boolean { return this.camController?.isPanningOrGesture ?? false; }
  private isUiPointBlocked(p: Phaser.Input.Pointer): boolean { return wasUiInputConsumed(p) || Boolean(this.getUIScene()?.isScreenPointBlocked(p.x, p.y)); }
  private registerSocket(sock: SocketCoord, animateIn: boolean): void { if (!this.sockets.some((s) => s.id === sock.id)) { this.sockets.push(sock); } this.socketVisuals.set(sock.id, this.mapRenderer.createSocket(sock, animateIn)); }
  private ensureModifiers(): RunModifiers { if (!this.modifiers?.player || !this.modifiers?.enemy) { this.modifiers = createDefaultModifiers(); } return this.modifiers; }
  private getUIScene(): UIScene | null { return this.scene.isActive('UIScene') ? (this.scene.get('UIScene') as UIScene) : null; }
  private drawSocketHighlight(sock: SocketCoord | null): void { this.socketHighlight.clear(); if (sock) { this.socketHighlight.lineStyle(6, NEON_PALETTE.cyan, 0.25).strokeCircle(sock.x, sock.y, 35).lineStyle(2.5, NEON_PALETTE.cyan, 0.98).strokeCircle(sock.x, sock.y, 31); } }
  public clearSelection(): void { this.drawSocketHighlight(null); this.selectTower(null); }
  private registerInputAndEvents(): void {
    this.camController.bindDragToPan((p) => this.isPaused || this.isUiPointBlocked(p), () => soundFX.unlock());
    const onPointerDown = (p: Phaser.Input.Pointer): void => {
      soundFX.unlock();
      this.downPoint = (this.camController.isGestureActive || this.isPaused || this.targetedSkills.isTargeting || this.skillController.isHydraTargeting || this.isUiPointBlocked(p)) ? null : { x: p.x, y: p.y };
    };
    const onPointerUp = (p: Phaser.Input.Pointer): void => {
      if (this.camController.isGestureActive || !this.downPoint) { this.downPoint = null; return; }
      const moveDist = Math.hypot(p.x - this.downPoint.x, p.y - this.downPoint.y); this.downPoint = null;
      if (moveDist >= 14 || this.isPaused || this.isUiPointBlocked(p)) { return; }
      const wp = this.cameras.main.getWorldPoint(p.x, p.y);
      let best: SocketCoord | null = null; let bestDist = SOCKET_TAP_RADIUS_PX;
      for (const s of this.sockets) { const d = Math.hypot(s.x - wp.x, s.y - wp.y); if (d <= bestDist) { bestDist = d; best = s; } }
      if (!best) { this.clearSelection(); this.getUIScene()?.closeTowerMenu(); return; }
      this.drawSocketHighlight(best); const tower = this.socketTowers.get(best.id) ?? null; this.selectTower(tower);
      this.getUIScene()?.openTowerMenu({ socket: best, tower, cpu: this.cpu, costMult: this.ensureModifiers().player.costMult, towerCounts: this.diversityState.counts });
    };
    this.input.on('pointerdown', onPointerDown); this.input.on('pointerup', onPointerUp);
    const onResize = (): void => { this.cyberBg.updateCoverage(this.activeMap.bounds); this.mapRenderer.updateGridCoverage(this.activeMap.bounds); this.camController.fitBounds(this.activeMap.bounds, this.phase, true); this.refreshSocketsVisuals(); };
    this.scale.on(Phaser.Scale.Events.RESIZE, onResize);
    const handlers: readonly [string, (...args: never[]) => void][] = [
      ['expand-next-phase', () => this.openProtocolDraft(true)], ['select-protocol-card', (p: SelectProtocolPayload) => this.applyProtocolDraft(p)],
      ['reroll-draft', () => { const c = this.economy.rerollCost; if (this.cpu >= c) { this.cpu -= c; this.economy.rerollCount += 1; this.emitHud(); this.openProtocolDraft(false); } }],
      ['set-paused', (paused: boolean) => { this.isPaused = paused; if (paused) { this.targetedSkills.cancel(); this.skillController.hydra.cancelTargeting(); this.tweens.pauseAll(); this.time.paused = true; musicEngine.setPaused(true); } else { this.tweens.resumeAll(); this.time.paused = false; musicEngine.setPaused(false); } }],
      ['hydra-skill-cancel', () => this.skillController.hydra.cancelTargeting()],
      ['trigger-purge', () => this.triggerSkill('PURGE')], ['trigger-skill', (skillId: string) => this.triggerSkill(skillId)], ['repair-core', () => this.repairCore()],
      ['toggle-speed', () => { this.speed = this.speed === 1 ? 2 : 1; musicEngine.setSpeedMultiplier(this.speed); this.emitHud(); }],
      ['restart-game', () => { this.isPaused = false; this.tweens.resumeAll(); this.time.paused = false; musicEngine.setPaused(false); SaveManager.clear(); this.scene.restart({ loadSave: false }); }],
    ];
    handlers.forEach(([ev, fn]) => this.game.events.on(ev, fn));
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => { this.spywareSystem.destroy(); this.camController.destroy(); this.skillController.destroy(); this.towerSynergy.destroy(); this.targetedSkills.destroy(); this.input.off('pointerdown', onPointerDown); this.input.off('pointerup', onPointerUp); this.scale.off(Phaser.Scale.Events.RESIZE, onResize); handlers.forEach(([ev, fn]) => this.game.events.off(ev, fn)); });
  }
  public buildTower(socket: SocketCoord, type: TowerType): boolean {
    if (this.isPaused || !(type in TOWER_CONFIGS)) { return false; }
    const sock = this.sockets.find((s) => s.id === socket.id); const cost = getScaledTowerCost(TOWER_CONFIGS[type].costCpu, this.ensureModifiers());
    if (!sock || this.occupiedSockets.has(sock.id) || this.cpu < cost) { return false; }
    this.cpu -= cost; this.placeTower(sock, type, 1); this.clearSelection(); soundFX.playBuild(); this.emitHud(); return true;
  }
  private placeTower(sock: SocketCoord, type: TowerType, level: number, instanceId?: string, scanCount = 0): Tower {
    this.occupiedSockets.add(sock.id); this.socketVisuals.get(sock.id)?.setVisible(false);
    const tower = new Tower(this, sock.x, sock.y, type, this.ensureModifiers(), instanceId, scanCount).setDepth(6);
    while (tower.level < Math.min(level, OVERCLOCK_CONFIG.maxLevel)) { tower.upgrade(); }
    this.towerSockets.set(tower, sock); this.socketTowers.set(sock.id, tower); this.towers.push(tower); this.syncTowerMeta(); return tower;
  }
  public upgradeTower(target?: Tower | null): boolean {
    const tower = target ?? this.selectedTower; const cost = tower?.getUpgradeCost() ?? null;
    if (this.isPaused || !tower || !tower.active || cost === null || this.cpu < cost) { return false; }
    this.cpu -= cost; tower.upgrade(); soundFX.playUpgrade(); this.clearSelection(); this.emitHud(); return true;
  }
  public sellTower(target?: Tower | null): boolean {
    const tower = target ?? this.selectedTower; if (this.isPaused || !tower || !tower.active) { return false; }
    this.cpu += tower.getSellValue(); this.removeTowerInstance(tower); this.emitHud(); return true;
  }
  private eraseTowerWithoutRefund(tower: Tower): void { if (!tower.active) { return; } if (this.selectedTower === tower) { this.getUIScene()?.closeTowerMenu(); } this.removeTowerInstance(tower); this.emitHud(); }
  private removeTowerInstance(tower: Tower): void {
    const sock = this.towerSockets.get(tower);
    if (sock) { this.occupiedSockets.delete(sock.id); this.socketTowers.delete(sock.id); this.socketVisuals.get(sock.id)?.setVisible(true); this.towerSockets.delete(tower); }
    this.towers = this.towers.filter((t) => t !== tower); if (this.selectedTower === tower) { this.clearSelection(); } tower.destroy(); this.syncTowerMeta();
  }
  private handleScannerAutoPulse(tower: Tower): void {
    const cost = tower.currentScanCost; if (this.isPaused || !tower.active || !tower.isScannerTower || this.cpu < cost) { return; }
    this.cpu -= cost; tower.scanCount += 1; soundFX.playPurge(); this.spywareSystem.scanArea(tower.x, tower.y, tower.effectiveRange); this.emitHud();
  }
  private cleanTransientCombatStates(): void {
    this.targetedSkills.cancel(); this.skillController.reset(); this.spywareSystem.clearTransientStates();
    for (const t of this.towers) { if (t.active) { t.clearHostileStatuses(); } } this.clearSelection(); this.getUIScene()?.closeTowerMenu();
  }
  private getEquippedSkillIds(): SkillId[] { const eq = SaveManager.getMeta().equippedSkills.filter((id): id is SkillId => id in ALL_RANGE_SKILLS).slice(0, 2); return eq.length > 0 ? eq : ['PURGE']; }
  private selectTower(tower: Tower | null): void { this.selectedTower?.setSelected(false); this.selectedTower = tower; this.selectedTower?.setSelected(true); }
  private refreshSocketsVisuals(): void { this.socketVisuals.forEach((sv, id) => { sv.setVisible(!this.occupiedSockets.has(id)); }); }
  private spawnEnemy(type: EnemyType, routeIndex: number, pos?: Point2D, waypointIdx = 1): void {
    const enemy = buildSpawnedEnemy({
      scene: this, getMap: () => this.activeMap, getPhase: () => this.phase, getWaveNumber: () => this.waveManager.getCurrentWaveNumber(this.activeMap),
      getModifiers: () => this.modifiers, getTowers: () => this.towers, getEnemies: () => this.enemies, getEquippedSkills: () => this.getEquippedSkillIds(),
      skillController: this.skillController, isActiveBoss: (e) => e === this.activeBoss,
      onDrainCpu: (amount) => { const s = Math.min(this.cpu, amount); this.cpu -= s; return s; }, resolveKillCpu: (baseCpu) => this.computeScaledKillCpu(baseCpu),
      onEnemyKilled: (e, realCpu) => {
        this.cpu += realCpu; soundFX.playExplosion();
        if (e === this.activeBoss) { this.activeBoss = null; musicEngine.setMode('COMBAT'); this.cameras.main.shake(300, 0.012); this.awardCryptos(e.bossCtrl?.cryptoReward ?? 100, 'BOSS'); }
        else if (e.enemyType === 'ransomware') { this.cameras.main.shake(160, 0.006); }
        this.emitHud();
      },
      onBossDefeat: (e, rewardCpu) => this.handleBossDefeat(e, rewardCpu),
      onReachCore: (e, damage) => {
        if (e === this.activeBoss) { this.activeBoss = null; musicEngine.setMode('COMBAT'); }
        if (this.skillController.isPacketFilterActive) { this.emitHud(); return; }
        this.integrity = Math.max(0, this.integrity - Math.max(1, Math.round(damage * this.modifiers.player.coreDamageTakenMult)));
        soundFX.playAlarm(); this.cameras.main.shake(200, 0.008); this.emitHud();
        if (this.integrity <= 0 && !this.isPaused) { this.isPaused = true; SaveManager.clear(); this.game.events.emit('system-compromised'); }
      },
      onEmitHud: () => this.emitHud(), onSpawnChild: (t, rIdx, p, wpIdx) => this.spawnEnemy(t, rIdx, p, wpIdx),
    }, type, routeIndex, pos, waypointIdx);
    this.enemies.push(enemy);
    if (isBossType(type)) { this.activeBoss = enemy; this.bossEscortTimerMs = 3500; musicEngine.setMode('BOSS'); this.emitHud(); }
  }
  private handleBossDefeat(boss: Enemy, rewardCpu: number): void {
    this.isPaused = true; this.targetedSkills.cancel(); this.clearSelection(); this.bossFieldGfx.clear(); const ui = this.getUIScene(); ui?.closeTowerMenu();
    const complete = (): void => {
      const realCpu = this.computeScaledKillCpu(rewardCpu); boss.finishBossDeath(realCpu); this.enemies = this.enemies.filter((e) => e.isActiveTarget); this.cpu += realCpu; soundFX.playExplosion();
      if (boss === this.activeBoss) { this.activeBoss = null; musicEngine.setMode('COMBAT'); this.cameras.main.shake(300, 0.012); this.awardCryptos(boss.bossCtrl?.cryptoReward ?? 100, 'BOSS'); }
      this.isPaused = false; this.emitHud();
    };
    if (!ui) { complete(); return; }
    ui.playBossDefeatCinematic(extractBossCinematicPayload(boss), complete);
  }
  private syncBackgroundAlert(): void { if (this.cyberBg) { this.cyberBg.setAlertState(this.activeBoss?.isActiveTarget ? 'BOSS' : this.integrity < 40 ? 'LOW_INTEGRITY' : 'NORMAL'); } }
  private emitHud(): void { this.syncBackgroundAlert(); this.game.events.emit('hud-update', this.getHudState()); }
  private openProtocolDraft(fresh: boolean): void {
    if (fresh) { this.economy.rerollCount = 0; } const { nextUsed, cards } = drawNextProtocolDraft(this.usedCardIds); this.usedCardIds = nextUsed;
    this.game.events.emit('open-protocol-draft', { phase: this.phase + 1, cards, cpu: this.cpu, rerollCost: this.economy.rerollCost });
  }
  private applyProtocolDraft(payload: SelectProtocolPayload): void {
    const res = resolveProtocolSelection(payload, this.modifiers, this.cpu, this.integrity, this.usedCardIds, this.towers);
    if (!res.chosen) { this.expandToNextPhase(); return; }
    this.modifiers = res.modifiers; this.cpu = res.cpu; this.integrity = res.integrity; this.usedCardIds = res.usedCardIds; soundFX.playUpgrade();
    this.game.events.emit('protocol-draft-applied', { gained: res.chosen.playerDesc, enemyMut: res.enemyMutSummary }); this.expandToNextPhase();
  }
  private getHudState(): HudState {
    const b = this.activeBoss?.isActiveTarget ? this.activeBoss : null;
    return { cpu: this.cpu, integrity: this.integrity, wave: this.waveManager.getCurrentWaveNumber(this.activeMap), totalWaves: this.phase * 5, speed: this.speed, phase: this.phase, costMult: this.modifiers.player.costMult, skillCdMult: this.modifiers.player.skillCdMult, modifiers: this.modifiers, bossHp: b?.hp ?? 0, bossMaxHp: b?.maxHp ?? 0, bossName: b?.bossCtrl?.displayName, bossArchetype: b?.bossCtrl?.archetypeLabel, bossColor: b?.bossCtrl?.color, bossShieldRatio: b?.bossCtrl?.shieldRatio ?? 0, repairCost: this.economy.repairCost, repairPct: this.economy.repairPct, diversityCount: this.diversityState.uniqueTypes };
  }
}
