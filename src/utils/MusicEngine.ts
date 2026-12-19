import { soundFX } from './SoundFX.ts';
type WebkitWindow = Window & { webkitAudioContext?: typeof AudioContext };
export type MusicMode = 'MENU' | 'COMBAT' | 'BOSS';
interface TrackProfile {
  readonly title: string;
  readonly bpm: number;
  readonly cutoffHz: number;
  readonly bassWave: OscillatorType;
  readonly arpWave: OscillatorType;
  readonly bassLine: readonly number[];
  readonly arpLine: readonly number[];
  readonly kickSteps: readonly number[];
  readonly snareSteps: readonly number[];
}
export const BUILTIN_TRACKS: readonly { title: string; artist: string }[] = [
  { title: 'NEURAL OVERDRIVE', artist: 'NetDefense Synth' },
  { title: 'SILICON GHOST', artist: 'NetDefense Industrial' },
  { title: 'KERNEL PANIC', artist: 'NetDefense Chiptune' },
];
const TRACK_PROFILES: readonly TrackProfile[] = [
  {
    title: 'NEURAL OVERDRIVE', bpm: 122, cutoffHz: 1180, bassWave: 'sawtooth', arpWave: 'triangle',
    bassLine: [55, 55, 55, 55, 65.41, 65.41, 65.41, 65.41, 49, 49, 49, 49, 43.65, 43.65, 49, 51.91],
    arpLine: [220, 261.63, 329.63, 261.63, 220, 329.63, 392, 329.63, 196, 246.94, 293.66, 246.94, 174.61, 220, 261.63, 220],
    kickSteps: [0, 4, 8, 12], snareSteps: [4, 12],
  },
  {
    title: 'SILICON GHOST', bpm: 112, cutoffHz: 860, bassWave: 'sawtooth', arpWave: 'sine',
    bassLine: [41.2, 0, 41.2, 82.41, 0, 41.2, 43.65, 0, 49, 0, 49, 98, 0, 46.25, 43.65, 41.2],
    arpLine: [164.81, 0, 0, 196, 0, 246.94, 0, 0, 174.61, 0, 0, 220, 0, 0, 196, 0],
    kickSteps: [0, 3, 6, 8, 11, 14], snareSteps: [4, 12, 15],
  },
  {
    title: 'KERNEL PANIC', bpm: 134, cutoffHz: 1620, bassWave: 'square', arpWave: 'square',
    bassLine: [65.41, 130.81, 65.41, 130.81, 77.78, 155.56, 77.78, 155.56, 58.27, 116.54, 58.27, 116.54, 65.41, 73.42, 77.78, 98],
    arpLine: [261.63, 311.13, 392, 523.25, 392, 311.13, 261.63, 392, 233.08, 293.66, 349.23, 466.16, 349.23, 293.66, 392, 523.25],
    kickSteps: [0, 2, 4, 6, 8, 10, 12, 14], snareSteps: [2, 6, 10, 14],
  },
];
const BASE_MASTER_GAIN = 0.24;
const LOOKAHEAD_MS = 25;
const SCHEDULE_AHEAD_SEC = 0.12;
export class MusicEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private filter: BiquadFilterNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private mode: MusicMode = 'MENU';
  private trackIndex = 0;
  private enabled = true;
  private paused = false;
  private externalOverride = false;
  private running = false;
  private speedMultiplier = 1;
  private timerId: number | null = null;
  private nextStepTime = 0;
  private stepIndex = 0;
  constructor() {
    if (typeof window !== 'undefined') {
      const unlockOnce = (): void => {
        this.unlock();
        window.removeEventListener('pointerdown', unlockOnce);
        window.removeEventListener('touchstart', unlockOnce);
      };
      window.addEventListener('pointerdown', unlockOnce, { passive: true });
      window.addEventListener('touchstart', unlockOnce, { passive: true });
    }
  }
  public unlock(): void {
    if (typeof window === 'undefined') { return; }
    const AudioCtx = window.AudioContext ?? (window as WebkitWindow).webkitAudioContext;
    if (!AudioCtx) { return; }
    if (!this.ctx) {
      this.ctx = new AudioCtx(); this.filter = this.ctx.createBiquadFilter(); this.filter.type = 'lowpass';
      this.filter.frequency.value = this.getEffectiveCutoff(); this.filter.Q.value = 2.4;
      this.masterGain = this.ctx.createGain(); this.masterGain.gain.value = 0.0001;
      this.filter.connect(this.masterGain); this.masterGain.connect(this.ctx.destination);
      this.noiseBuffer = this.createNoiseBuffer(this.ctx);
    }
    if (this.ctx.state === 'suspended') { void this.ctx.resume().then(() => { if (this.running) { this.syncGain(0.35); } }); }
    else if (this.running) { this.syncGain(0.35); }
  }
  public start(): void {
    this.running = true; this.unlock();
    if (this.timerId !== null || typeof window === 'undefined') { this.syncGain(0.35); return; }
    this.stepIndex = 0; this.nextStepTime = this.ctx ? this.ctx.currentTime + 0.05 : 0;
    this.syncGain(0.4); this.timerId = window.setInterval(() => this.scheduler(), LOOKAHEAD_MS);
  }
  public setMode(mode: MusicMode): void { if (this.mode !== mode) { this.mode = mode; this.applyFilterCutoff(); } }
  public setTrack(index: number): void {
    const normalized = ((Math.floor(index) % TRACK_PROFILES.length) + TRACK_PROFILES.length) % TRACK_PROFILES.length;
    if (this.trackIndex !== normalized) { this.trackIndex = normalized; this.stepIndex = 0; this.applyFilterCutoff(); }
  }
  public getTrackIndex(): number { return this.trackIndex; }
  public setSpeedMultiplier(mult: number): void { this.speedMultiplier = Math.max(0.5, Math.min(2.5, mult)); }
  public setPaused(paused: boolean): void {
    if (this.paused === paused) { return; }
    this.paused = paused;
    if (!paused && !this.running) { this.start(); return; }
    this.syncGain(0.2);
  }
  public isPaused(): boolean { return this.paused; }
  public toggleMusic(): boolean {
    this.enabled = !this.enabled;
    if (this.enabled) { this.paused = false; }
    this.syncGain(0.25);
    return this.enabled && !this.paused;
  }
  public isEnabled(): boolean { return this.enabled && !this.paused; }
  public setExternalOverride(active: boolean): void {
    if (this.externalOverride === active) { return; }
    this.externalOverride = active;
    this.syncGain(active ? 0.45 : 0.65);
  }
  public playBossDefeatJingle(): void {
    if (soundFX.muted || typeof window === 'undefined') { return; }
    this.unlock();
    const ctx = this.ctx;
    if (!ctx || !this.noiseBuffer) { return; }
    if (ctx.state === 'suspended') { void ctx.resume(); }
    const t0 = ctx.currentTime + 0.02;
    const out = ctx.createGain(); out.gain.setValueAtTime(0.42, t0); out.connect(ctx.destination);
    const sweepFilter = ctx.createBiquadFilter(); sweepFilter.type = 'lowpass'; sweepFilter.Q.setValueAtTime(5, t0);
    sweepFilter.frequency.setValueAtTime(2400, t0); sweepFilter.frequency.exponentialRampToValueAtTime(180, t0 + 2.35);
    sweepFilter.connect(out);
    [440, 220].forEach((startHz, idx) => {
      const osc = ctx.createOscillator(); const g = ctx.createGain();
      osc.type = idx === 0 ? 'sawtooth' : 'square'; osc.detune.setValueAtTime(idx === 0 ? -8 : 8, t0);
      osc.frequency.setValueAtTime(startHz, t0); osc.frequency.exponentialRampToValueAtTime(idx === 0 ? 55 : 41, t0 + 2.35);
      g.gain.setValueAtTime(0.001, t0); g.gain.linearRampToValueAtTime(idx === 0 ? 0.24 : 0.18, t0 + 0.06);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 2.35);
      osc.connect(g); g.connect(sweepFilter); osc.start(t0); osc.stop(t0 + 2.38);
    });
    [0.55, 1.15, 1.75, 2.35].forEach((offset, idx) => {
      const t = t0 + offset; const isFinal = idx === 3; const dur = isFinal ? 0.42 : 0.22;
      const src = ctx.createBufferSource(); src.buffer = this.noiseBuffer;
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass';
      lp.frequency.setValueAtTime(isFinal ? 2600 : 1800, t); lp.frequency.exponentialRampToValueAtTime(isFinal ? 180 : 260, t + dur);
      const ng = ctx.createGain(); ng.gain.setValueAtTime(isFinal ? 0.55 : 0.36, t); ng.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      src.connect(lp); lp.connect(ng); ng.connect(out); src.start(t); src.stop(t + dur + 0.02);
      const sub = ctx.createOscillator(); const sg = ctx.createGain();
      sub.type = 'sine'; sub.frequency.setValueAtTime(115, t); sub.frequency.exponentialRampToValueAtTime(32, t + dur);
      sg.gain.setValueAtTime(isFinal ? 0.5 : 0.32, t); sg.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      sub.connect(sg); sg.connect(out); sub.start(t); sub.stop(t + dur + 0.02);
    });
    const chordFilter = ctx.createBiquadFilter(); chordFilter.type = 'lowpass';
    chordFilter.frequency.setValueAtTime(2000, t0 + 2.45); chordFilter.frequency.exponentialRampToValueAtTime(950, t0 + 3.25);
    chordFilter.connect(out);
    [220, 329.63, 440, 493.88, 554.37].forEach((freq, idx) => {
      const osc = ctx.createOscillator(); const g = ctx.createGain();
      osc.type = idx < 2 ? 'sawtooth' : 'triangle'; osc.frequency.setValueAtTime(freq, t0 + 2.45);
      g.gain.setValueAtTime(0.0001, t0 + 2.45); g.gain.linearRampToValueAtTime(0.14, t0 + 2.5);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 3.25);
      osc.connect(g); g.connect(chordFilter); osc.start(t0 + 2.45); osc.stop(t0 + 3.28);
    });
  }
  public stop(): void {
    this.running = false;
    if (this.timerId !== null && typeof window !== 'undefined') {
      window.clearInterval(this.timerId);
      this.timerId = null;
    }
    if (this.ctx && this.masterGain) {
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setTargetAtTime(0.0001, now, 0.12);
    }
  }
  private getEffectiveCutoff(): number {
    const base = TRACK_PROFILES[this.trackIndex].cutoffHz;
    if (this.mode === 'MENU') { return Math.round(base * 0.62); }
    if (this.mode === 'BOSS') { return Math.round(base * 1.28); }
    return base;
  }
  private applyFilterCutoff(): void {
    if (!this.ctx || !this.filter) { return; }
    const now = this.ctx.currentTime;
    this.filter.frequency.cancelScheduledValues(now);
    this.filter.frequency.setTargetAtTime(this.getEffectiveCutoff(), now, 0.18);
  }
  private syncGain(fadeSec: number): void {
    if (!this.ctx || !this.masterGain) { return; }
    const now = this.ctx.currentTime;
    const silent = !this.running || !this.enabled || this.paused || this.externalOverride;
    const target = silent ? 0.0001 : BASE_MASTER_GAIN;
    this.masterGain.gain.cancelScheduledValues(now);
    this.masterGain.gain.setTargetAtTime(target, now, Math.max(0.03, fadeSec / 3));
  }
  private getStepDurationSec(): number {
    const profile = TRACK_PROFILES[this.trackIndex];
    const modeScale = this.mode === 'MENU' ? 0.82 : this.mode === 'BOSS' ? 1.08 : 1;
    const effectiveBpm = profile.bpm * modeScale * (1 + (this.speedMultiplier - 1) * 0.25);
    return 60 / effectiveBpm / 2;
  }
  private scheduler(): void {
    if (!this.running || !this.enabled || this.paused || this.externalOverride) { return; }
    if (!this.ctx || !this.filter || this.ctx.state !== 'running') { return; }
    if (this.nextStepTime < this.ctx.currentTime) { this.nextStepTime = this.ctx.currentTime + 0.04; }
    while (this.nextStepTime < this.ctx.currentTime + SCHEDULE_AHEAD_SEC) {
      this.scheduleStep(this.stepIndex, this.nextStepTime);
      this.nextStepTime += this.getStepDurationSec();
      this.stepIndex = (this.stepIndex + 1) % 16;
    }
  }
  private scheduleStep(step: number, time: number): void {
    const profile = TRACK_PROFILES[this.trackIndex];
    const stepDur = this.getStepDurationSec();
    const bassFreq = profile.bassLine[step];
    const arpFreq = profile.arpLine[step];
    if (bassFreq > 0) {
      const dur = this.mode === 'MENU' ? stepDur * 1.45 : stepDur * 0.8;
      const gain = this.mode === 'BOSS' ? 0.34 : 0.27;
      this.playVoice(profile.bassWave, bassFreq, time, dur, gain, this.mode === 'BOSS' ? -6 : 0);
    }
    if (arpFreq > 0) {
      const gain = this.mode === 'MENU' ? 0.075 : 0.12;
      const dur = this.trackIndex === 2 ? stepDur * 0.5 : stepDur * 0.68;
      this.playVoice(profile.arpWave, arpFreq, time, dur, gain, 3);
    }
    if (this.mode !== 'MENU' && profile.kickSteps.includes(step)) {
      this.playKick(time, this.mode === 'BOSS' ? 0.38 : 0.28);
    }
    if (this.mode !== 'MENU' && profile.snareSteps.includes(step)) {
      this.playSnare(time, this.mode === 'BOSS' ? 0.2 : 0.14);
    }
  }
  private playVoice(wave: OscillatorType, freq: number, time: number, duration: number, volume: number, detune: number): void {
    if (!this.ctx || !this.filter) { return; }
    const osc = this.ctx.createOscillator(); const gain = this.ctx.createGain();
    osc.type = wave; osc.frequency.setValueAtTime(freq, time); osc.detune.setValueAtTime(detune, time);
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(volume, time + Math.min(0.03, duration * 0.2));
    gain.gain.exponentialRampToValueAtTime(0.0001, time + duration);
    osc.connect(gain); gain.connect(this.filter); osc.start(time); osc.stop(time + duration + 0.02);
  }
  private playKick(time: number, volume: number): void {
    if (!this.ctx || !this.masterGain) { return; }
    const osc = this.ctx.createOscillator(); const gain = this.ctx.createGain();
    osc.type = 'sine'; osc.frequency.setValueAtTime(135, time); osc.frequency.exponentialRampToValueAtTime(36, time + 0.13);
    gain.gain.setValueAtTime(volume, time); gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.15);
    osc.connect(gain); gain.connect(this.masterGain); osc.start(time); osc.stop(time + 0.16);
  }
  private playSnare(time: number, volume: number): void {
    if (!this.ctx || !this.filter || !this.noiseBuffer) { return; }
    const src = this.ctx.createBufferSource(); src.buffer = this.noiseBuffer;
    const hp = this.ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.setValueAtTime(900, time);
    const gain = this.ctx.createGain(); gain.gain.setValueAtTime(volume, time); gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.11);
    src.connect(hp); hp.connect(gain); gain.connect(this.filter); src.start(time); src.stop(time + 0.12);
  }
  private createNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * 0.45);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) { data[i] = Math.random() * 2 - 1; }
    return buffer;
  }
}
export const musicEngine = new MusicEngine();
