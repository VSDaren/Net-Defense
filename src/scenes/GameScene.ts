import Phaser from 'phaser';
import { ECONOMY_CONFIG, NEON_PALETTE, OVERCLOCK_CONFIG, TOWER_CONFIGS, isBossType, type BossType, type EnemyType, type TowerType } from '../config/gameConfig.ts';
import { MapGenerator, type PhaseMapConfig, type Point2D, type SocketCoord } from '../config/mapPhases.ts';
import { PROTOCOL_CARDS, applyCardEffect, createDefaultModifiers, drawExpansionCards, getScaledTowerCost, type RunModifiers } from '../config/protocolCards.ts';
import { applyBossEmpToTowers, applyBossHiveShield, applyBossQuantumInvert, renderDdosBossField } from '../entities/BossEffects.ts';
import { Enemy, type EnemyCallbacks, type EnemySplitEvent } from '../entities/Enemy.ts';
import { updateSwarmerPacks } from '../entities/EnemyEffects.ts';
import type { Projectile } from '../entities/Projectile.ts';
import { Tower } from '../entities/Tower.ts';
import { MapRenderer } from '../map/MapRenderer.ts';
import { CameraController } from '../systems/CameraController.ts';
import { SkillController } from '../systems/SkillController.ts';
import { TargetedSkillController } from '../systems/TargetedSkills.ts';
import { TowerSynergy } from '../systems/TowerSynergy.ts';
import { WaveManager } from '../systems/WaveManager.ts';
import { RunEconomy, computeTowerDiversity, getCpuRewardScale, getSignatureDamageMult, type DiversityState } from '../systems/RunEconomy.ts';
import { CyberBackground } from '../ui/CyberBackground.ts';
import { musicEngine } from '../utils/MusicEngine.ts';
import { SaveManager, type SaveData } from '../utils/SaveManager.ts';
import { soundFX } from '../utils/SoundFX.ts';
import { SpriteFactory } from '../utils/SpriteFactory.ts';
import { formatNetNumber } from '../utils/FormatNumber.ts';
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
  private towerSynergy!: TowerSynergy; private targetedSkills!: TargetedSkillController;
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
    this.cyberBg = new CyberBackground(this, this.activeMap.bounds); this.mapRenderer = new MapRenderer(this, this.activeMap, false);
    this.camController = new CameraController(this); this.skillController = new SkillController(this, this.mapRenderer); this.towerSynergy = new TowerSynergy(this);
    this.targetedSkills = new TargetedSkillController(this, { getCpu: () => this.cpu, spend: (a) => { this.cpu -= a; this.emitHud(); }, isBlocked: () => this.isPaused || Boolean(this.getUIScene()?.isModalOpen()), getCdMult: () => this.modifiers.player.skillCdMult, getTowers: () => this.towers, getEnemies: () => this.enemies });
    this.socketHighlight = this.add.graphics().setDepth(8); this.bossFieldGfx = this.add.graphics().setDepth(7);
    this.activeMap.sockets.forEach((s) => this.registerSocket(s, false));
    if (saveToLoad) { this.restoreFromSave(saveToLoad); } else { this.camController.fitBounds(this.activeMap.bounds, this.phase, true); }
    this.cyberBg.updateCoverage(this.activeMap.bounds); this.syncBackgroundAlert(); this.registerInputAndEvents();
    if (this.scene.isActive('UIScene')) { this.scene.stop('UIScene'); }
    musicEngine.setMode('COMBAT'); musicEngine.setSpeedMultiplier(this.speed); musicEngine.start(); this.scene.launch('UIScene', this.getHudState());
  }
  public override update(time: number, rawDelta: number): void {
    if (this.isPaused) { return; }
    const delta = Math.min(rawDelta, 50) * this.speed;
    this.cyberBg.update(delta); this.mapRenderer.animateBusPulses(delta, this.activeMap.routes);
    for (const tower of this.towers) { tower.updateTower(delta, this.enemies, (p) => { this.projectiles.push(p); soundFX.playShoot(tower.towerType); }); }
    updateSwarmerPacks(this.enemies);
    this.enemies.forEach((e) => e.update(time, delta)); this.enemies = this.enemies.filter((e) => e.isActiveTarget || e.isDying);
    this.projectiles.forEach((p) => p.update(time, delta)); this.projectiles = this.projectiles.filter((p) => !p.isExpired && p.active);
    this.towerSynergy.update(delta, this.towers, this.selectedTower, this.activeMap);
    this.skillController.update(delta, this.enemies, this.activeMap.coreServer, this.towers); this.targetedSkills.update(delta); this.updateBossField(delta);
    this.waveManager.update(delta, this.activeMap, this.enemies.length, (spawn) => this.spawnEnemy(spawn.type, spawn.routeIndex), () => this.emitHud(),
      () => { this.isPaused = true; this.targetedSkills.cancel(); this.clearSelection(); this.getUIScene()?.closeTowerMenu(); soundFX.playVictory(); this.game.events.emit('phase-victory', this.phase); },
      () => {
        const wr = this.modifiers.player.waveRepair;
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
  public triggerPurge(): void { this.triggerSkill('PURGE'); }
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
  public saveAndExit(): void {
    const towers = this.towers.map((t) => { const s = this.towerSockets.get(t); return s ? { socketId: s.id, type: t.towerType, level: t.level } : null; }).filter((x): x is { socketId: string; type: TowerType; level: number } => x !== null);
    const clearedPhase = this.isPaused && this.integrity > 0;
    SaveManager.save({ seed: this.mapSeed, phase: clearedPhase ? this.phase + 1 : this.phase, wave: clearedPhase ? this.phase * 5 + 1 : this.waveManager.getCurrentWaveNumber(this.activeMap),
      cpu: this.cpu, integrity: this.integrity, towers, modifiers: this.modifiers, usedCardIds: this.usedCardIds });
    this.scene.stop('UIScene'); this.scene.start('MenuScene');
  }
  private updateBossField(delta: number): void {
    this.bossFieldGfx.clear();
    for (const t of this.towers) { t.setFireRateDebuff(1); }
    const boss = this.activeBoss;
    if (!boss?.isActiveTarget) { return; }
    if (boss.bossCtrl?.hasDdosAura()) { renderDdosBossField(this.bossFieldGfx, this.time.now, boss.x, boss.y, this.towers); }
    this.bossEscortTimerMs -= delta; if (this.bossEscortTimerMs > 0) { return; }
    this.bossEscortTimerMs = 5200; const pool: readonly EnemyType[] = ['ddos', 'worm', 'zero_day', 'encrypted', 'trojan_carrier', 'proxy_mimic', 'cryptominer'];
    this.spawnEnemy(pool[Math.floor(Math.random() * pool.length)], Math.floor(Math.random() * this.activeMap.routes.length));
  }
  private resetState(seed?: number): void {
    this.phase = 1; this.mapSeed = seed ?? Date.now(); this.mapGenerator = new MapGenerator(this.mapSeed);
    this.activeMap = this.mapGenerator.getMapStateUpToPhase(1);
    this.cpu = 300; this.integrity = ECONOMY_CONFIG.maxIntegrity; this.speed = 1; this.isPaused = false;
    this.waveManager.reset(1500); this.enemies = []; this.projectiles = []; this.towers = [];
    this.sockets = []; this.occupiedSockets.clear(); this.socketVisuals.clear(); this.socketTowers.clear(); this.towerSockets.clear();
    this.downPoint = null; this.selectedTower = null; this.activeBoss = null; this.bossEscortTimerMs = 0;
    this.modifiers = createDefaultModifiers(); this.usedCardIds = []; this.economy.reset(); this.syncTowerMeta();
  }
  private restoreFromSave(save: SaveData): void {
    this.cpu = save.cpu; this.integrity = Phaser.Math.Clamp(save.integrity, 1, ECONOMY_CONFIG.maxIntegrity); this.phase = Math.max(1, Math.floor(save.phase));
    const d = createDefaultModifiers(); if (save.usedCardIds) { this.usedCardIds = [...save.usedCardIds]; }
    this.modifiers = save.modifiers ? { player: { ...d.player, ...save.modifiers.player }, enemy: { ...d.enemy, ...save.modifiers.enemy } } : d;
    for (let p = 2; p <= this.phase; p += 1) {
      const stepMap = this.mapGenerator.getMapStateUpToPhase(p);
      const wan = stepMap.wanPorts[stepMap.wanPorts.length - 1]; const label = stepMap.wanLabels[stepMap.wanLabels.length - 1] ?? `PORT WAN ${p}`;
      this.mapRenderer.animateBranchExpansion(stepMap.newBranch, wan, label, stepMap.bounds, true); stepMap.newSockets.forEach((s) => this.registerSocket(s, false));
    }
    this.activeMap = this.mapGenerator.getMapStateUpToPhase(this.phase);
    this.activeMap.sockets.forEach((s) => { if (!this.socketVisuals.has(s.id)) { this.registerSocket(s, false); } });
    this.camController.fitBounds(this.activeMap.bounds, this.phase, true);
    for (const saved of save.towers) {
      const sock = this.sockets.find((s) => s.id === saved.socketId);
      if (sock && !this.occupiedSockets.has(sock.id) && saved.type in TOWER_CONFIGS) { this.placeTower(sock, saved.type as TowerType, saved.level); }
    }
    this.waveManager.prepareWave(save.wave, this.activeMap, 1200);
  }
  private registerSocket(sock: SocketCoord, animateIn: boolean): void { if (!this.sockets.some((s) => s.id === sock.id)) { this.sockets.push(sock); } this.socketVisuals.set(sock.id, this.mapRenderer.createSocket(sock, animateIn)); }
  private ensureModifiers(): RunModifiers { if (!this.modifiers?.player || !this.modifiers?.enemy) { this.modifiers = createDefaultModifiers(); } return this.modifiers; }
  private getUIScene(): UIScene | null { return this.scene.isActive('UIScene') ? (this.scene.get('UIScene') as UIScene) : null; }
  private drawSocketHighlight(sock: SocketCoord | null): void {
    this.socketHighlight.clear(); if (!sock) { return; }
    this.socketHighlight.lineStyle(6, NEON_PALETTE.cyan, 0.25).strokeCircle(sock.x, sock.y, 35).lineStyle(2.5, NEON_PALETTE.cyan, 0.98).strokeCircle(sock.x, sock.y, 31);
  }
  public clearSelection(): void { this.drawSocketHighlight(null); this.selectTower(null); }
  private registerInputAndEvents(): void {
    this.camController.bindDragToPan((p) => this.isPaused || wasUiInputConsumed(p) || Boolean(this.getUIScene()?.isModalOpen()), () => soundFX.unlock());
    const onPointerDown = (p: Phaser.Input.Pointer): void => { soundFX.unlock(); this.downPoint = (this.isPaused || this.targetedSkills.isTargeting || wasUiInputConsumed(p) || this.getUIScene()?.isModalOpen()) ? null : { x: p.x, y: p.y }; };
    const onPointerUp = (p: Phaser.Input.Pointer): void => {
      if (!this.downPoint) { return; }
      const moveDist = Math.hypot(p.x - this.downPoint.x, p.y - this.downPoint.y); this.downPoint = null;
      if (moveDist >= 14 || this.isPaused || wasUiInputConsumed(p) || this.getUIScene()?.isModalOpen()) { return; }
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
      ['set-paused', (paused: boolean) => { this.isPaused = paused; if (paused) { this.targetedSkills.cancel(); this.tweens.pauseAll(); this.time.paused = true; musicEngine.setPaused(true); } else { this.tweens.resumeAll(); this.time.paused = false; musicEngine.setPaused(false); } }],
      ['trigger-purge', () => this.triggerPurge()], ['trigger-skill', (skillId: string) => this.triggerSkill(skillId)], ['repair-core', () => this.repairCore()],
      ['toggle-speed', () => { this.speed = this.speed === 1 ? 2 : 1; musicEngine.setSpeedMultiplier(this.speed); this.emitHud(); }],
      ['restart-game', () => { this.isPaused = false; this.tweens.resumeAll(); this.time.paused = false; musicEngine.setPaused(false); SaveManager.clear(); this.scene.restart({ loadSave: false }); }],
    ];
    handlers.forEach(([ev, fn]) => this.game.events.on(ev, fn));
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => { this.towerSynergy.destroy(); this.targetedSkills.destroy(); this.input.off('pointerdown', onPointerDown); this.input.off('pointerup', onPointerUp); this.scale.off(Phaser.Scale.Events.RESIZE, onResize); handlers.forEach(([ev, fn]) => this.game.events.off(ev, fn)); });
  }
  public buildTower(socket: SocketCoord, type: TowerType): boolean {
    if (this.isPaused || !(type in TOWER_CONFIGS)) { return false; }
    const sock = this.sockets.find((s) => s.id === socket.id);
    if (!sock || this.occupiedSockets.has(sock.id)) { return false; }
    const cost = getScaledTowerCost(TOWER_CONFIGS[type].costCpu, this.ensureModifiers());
    if (this.cpu < cost) { return false; }
    this.cpu -= cost; this.placeTower(sock, type, 1); this.clearSelection(); soundFX.playBuild(); this.emitHud(); return true;
  }
  private placeTower(sock: SocketCoord, type: TowerType, level: number): Tower {
    this.occupiedSockets.add(sock.id); this.socketVisuals.get(sock.id)?.setVisible(false);
    const tower = new Tower(this, sock.x, sock.y, type, this.ensureModifiers()).setDepth(6);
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
    this.cpu += tower.getSellValue();
    const sock = this.towerSockets.get(tower);
    if (sock) { this.occupiedSockets.delete(sock.id); this.socketTowers.delete(sock.id); this.socketVisuals.get(sock.id)?.setVisible(true); this.towerSockets.delete(tower); }
    this.towers = this.towers.filter((t) => t !== tower);
    this.clearSelection(); tower.destroy(); this.syncTowerMeta(); this.emitHud(); return true;
  }
  private selectTower(tower: Tower | null): void { this.selectedTower?.setSelected(false); this.selectedTower = tower; this.selectedTower?.setSelected(true); }
  private refreshSocketsVisuals(): void { this.socketVisuals.forEach((sv, id) => { sv.setVisible(!this.occupiedSockets.has(id)); }); }
  private spawnEnemy(type: EnemyType, routeIndex: number, pos?: Point2D, waypointIdx = 1): void {
    const route = this.activeMap.routes[routeIndex] ?? this.activeMap.routes[0];
    const callbacks: EnemyCallbacks = {
      onShieldHit: () => soundFX.playHitShield(), onDamaged: (e) => { if (e === this.activeBoss) { this.emitHud(); } },
      onBossSummon: (_e, spawns) => { soundFX.playAlarm(); spawns.forEach((c) => this.spawnEnemy(c.type, routeIndex, { x: c.x, y: c.y }, c.waypointIndex)); },
      onBossEmp: (e, radius, stunSec) => { if (applyBossEmpToTowers(this, e.x, e.y, radius, stunSec, this.towers)) { soundFX.playAlarm(); } },
      onBossHiveShield: () => { applyBossHiveShield(this, this.enemies); soundFX.playAlarm(); },
      onBossQuantumInvert: (e, radius) => { if (applyBossQuantumInvert(this, e.x, e.y, radius, this.towers)) { soundFX.playAlarm(); } },
      onDrainCpu: (e, amount) => { const stolen = Math.min(this.cpu, amount); if (stolen > 0) { this.cpu -= stolen; spawnFloatingText(this, e.x, e.y - 20, `-${formatNetNumber(stolen)} CPU`, '#ffd000'); this.emitHud(); } return stolen; },
      onBossAlert: (_e, text, colorHex) => this.game.events.emit('boss-ability-alert', { text, colorHex }),
      onBossDefeat: (e, rewardCpu) => this.handleBossDefeat(e, rewardCpu),
      resolveKillCpu: (baseCpu) => this.computeScaledKillCpu(baseCpu),
      onKilled: (e, realCpu) => {
        this.cpu += realCpu; soundFX.playExplosion();
        if (e === this.activeBoss) { this.activeBoss = null; musicEngine.setMode('COMBAT'); this.cameras.main.shake(300, 0.012); this.awardCryptos(e.bossCtrl?.cryptoReward ?? 100, 'BOSS'); }
        else if (e.enemyType === 'ransomware') { this.cameras.main.shake(160, 0.006); }
        this.emitHud();
      },
      onSplit: (children: readonly EnemySplitEvent[]) => children.forEach((c) => this.spawnEnemy(c.type, routeIndex, { x: c.x, y: c.y }, c.waypointIndex)),
      onReachCore: (e, damage) => {
        if (e === this.activeBoss) { this.activeBoss = null; musicEngine.setMode('COMBAT'); }
        if (this.skillController.isPacketFilterActive) { this.emitHud(); return; }
        this.integrity = Math.max(0, this.integrity - Math.max(1, Math.round(damage * this.modifiers.player.coreDamageTakenMult)));
        soundFX.playAlarm(); this.cameras.main.shake(200, 0.008); this.emitHud();
        if (this.integrity <= 0 && !this.isPaused) { this.isPaused = true; SaveManager.clear(); this.game.events.emit('system-compromised'); }
      },
    };
    const waveNum = this.waveManager.getCurrentWaveNumber(this.activeMap);
    const enemy = new Enemy(this, type, route, callbacks, pos, waypointIdx, this.phase, this.modifiers, waveNum).setDepth(isBossType(type) ? 7 : 5);
    this.enemies.push(enemy);
    if (isBossType(type)) { this.activeBoss = enemy; this.bossEscortTimerMs = 3500; musicEngine.setMode('BOSS'); this.emitHud(); }
  }
  private handleBossDefeat(boss: Enemy, rewardCpu: number): void {
    this.isPaused = true; this.targetedSkills.cancel(); this.clearSelection(); this.bossFieldGfx.clear();
    const ui = this.getUIScene(); ui?.closeTowerMenu();
    const complete = (): void => {
      const realCpu = this.computeScaledKillCpu(rewardCpu);
      boss.finishBossDeath(realCpu); this.enemies = this.enemies.filter((e) => e.isActiveTarget); this.cpu += realCpu; soundFX.playExplosion();
      if (boss === this.activeBoss) { this.activeBoss = null; musicEngine.setMode('COMBAT'); this.cameras.main.shake(300, 0.012); this.awardCryptos(boss.bossCtrl?.cryptoReward ?? 100, 'BOSS'); }
      this.isPaused = false; this.emitHud();
    };
    if (!ui) { complete(); return; }
    ui.playBossDefeatCinematic({ bossType: boss.enemyType as BossType, displayName: boss.bossCtrl?.displayName ?? boss.definition.label, color: boss.bossCtrl?.color ?? boss.definition.color }, complete);
  }
  private syncBackgroundAlert(): void { if (this.cyberBg) { this.cyberBg.setAlertState(this.activeBoss?.isActiveTarget ? 'BOSS' : this.integrity < 40 ? 'LOW_INTEGRITY' : 'NORMAL'); } }
  private emitHud(): void { this.syncBackgroundAlert(); this.game.events.emit('hud-update', this.getHudState()); }
  private openProtocolDraft(fresh: boolean): void {
    if (fresh) { this.economy.rerollCount = 0; } if (PROTOCOL_CARDS.length - this.usedCardIds.length < 3) { this.usedCardIds = []; }
    this.game.events.emit('open-protocol-draft', { phase: this.phase + 1, cards: drawExpansionCards(this.usedCardIds, 3), cpu: this.cpu, rerollCost: this.economy.rerollCost });
  }
  private applyProtocolDraft(payload: SelectProtocolPayload): void {
    const cards = payload.cardIds.map((id) => PROTOCOL_CARDS.find((c) => c.id === id)).filter((c) => c !== undefined);
    const chosen = cards.find((c) => c.id === payload.chosenId);
    if (!chosen) { this.expandToNextPhase(); return; }
    this.modifiers = applyCardEffect(this.modifiers, chosen, 'PLAYER');
    if (chosen.instantCpu) { this.cpu += chosen.instantCpu; }
    if (chosen.instantIntegrityDelta) { this.integrity = Phaser.Math.Clamp(this.integrity + chosen.instantIntegrityDelta, 1, ECONOMY_CONFIG.maxIntegrity); }
    const discarded = cards.filter((c) => c.id !== chosen.id);
    for (const d of discarded) { this.modifiers = applyCardEffect(this.modifiers, d, 'ENEMY'); }
    this.usedCardIds.push(...cards.map((c) => c.id)); for (const t of this.towers) { t.setModifiers(this.modifiers); }
    soundFX.playUpgrade();
    this.game.events.emit('protocol-draft-applied', { gained: chosen.playerDesc, enemyMut: discarded.map((d) => d.enemyDesc).join(' · ') }); this.expandToNextPhase();
  }
  private getHudState(): HudState {
    const boss = this.activeBoss?.isActiveTarget ? this.activeBoss : null;
    return {
      cpu: this.cpu, integrity: this.integrity, wave: this.waveManager.getCurrentWaveNumber(this.activeMap), totalWaves: this.phase * 5,
      speed: this.speed, phase: this.phase, costMult: this.modifiers.player.costMult, skillCdMult: this.modifiers.player.skillCdMult, modifiers: this.modifiers,
      bossHp: boss?.hp ?? 0, bossMaxHp: boss?.maxHp ?? 0, bossName: boss?.bossCtrl?.displayName, bossArchetype: boss?.bossCtrl?.archetypeLabel,
      bossColor: boss?.bossCtrl?.color, bossShieldRatio: boss?.bossCtrl?.shieldRatio ?? 0, repairCost: this.economy.repairCost, repairPct: this.economy.repairPct, diversityCount: this.diversityState.uniqueTypes,
    };
  }
}
