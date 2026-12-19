import type { TowerType } from '../config/gameConfig.ts';

type WebkitWindow = Window & { webkitAudioContext?: typeof AudioContext };

export class SoundFX {
  public muted = false;

  private ctx: AudioContext | null = null;
  private master: DynamicsCompressorNode | null = null;

  constructor() {
    if (typeof window !== 'undefined') {
      const unlockOnce = () => {
        this.unlock();
        window.removeEventListener('pointerdown', unlockOnce);
        window.removeEventListener('touchstart', unlockOnce);
      };
      window.addEventListener('pointerdown', unlockOnce, { passive: true });
      window.addEventListener('touchstart', unlockOnce, { passive: true });
    }
  }

  public unlock(): void {
    const AudioCtx = window.AudioContext ?? (window as WebkitWindow).webkitAudioContext;
    if (!AudioCtx) {
      return;
    }
    if (!this.ctx) {
      this.ctx = new AudioCtx();
      this.master = this.ctx.createDynamicsCompressor();
      this.master.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
  }

  public toggleMute(): boolean {
    this.muted = !this.muted;
    return this.muted;
  }

  public playShoot(type: TowerType): void {
    if (type === 'firewall') { this.tone('square', 960, 320, 0.07, 0.08); }
    else if (type === 'antivirus') { this.tone('sawtooth', 260, 95, 0.22, 0.14); }
    else if (type === 'emp') { this.tone('sine', 135, 38, 0.26, 0.2); }
    else if (type === 'tesla') { this.tone('sawtooth', 1480, 620, 0.11, 0.1); }
    else if (type === 'railgun') { this.noise(0.12, 0.14, 2400); this.tone('sawtooth', 620, 88, 0.26, 0.16); }
    else if (type === 'nanite') { this.tone('triangle', 340, 520, 0.14, 0.09); }
    else { this.tone('sine', 520, 680, 0.08, 0.06); }
  }

  public playHitShield(): void {
    this.tone('triangle', 1320, 1880, 0.07, 0.1);
  }

  public playExplosion(): void {
    this.noise(0.14, 0.13, 950);
    this.tone('sawtooth', 165, 42, 0.16, 0.12);
  }

  public playBuild(): void {
    [440, 587, 880].forEach((freq, i) => this.tone('triangle', freq, freq, 0.09, 0.1, i * 0.055));
  }

  public playUpgrade(): void {
    [523, 659, 784, 1046].forEach((freq, i) => this.tone('sine', freq, freq * 1.02, 0.1, 0.11, i * 0.05));
  }

  public playPurge(): void {
    this.noise(0.35, 0.18, 2200);
    this.tone('sawtooth', 140, 880, 0.2, 0.15, 0);
    this.tone('sine', 880, 65, 0.3, 0.18, 0.12);
  }

  public playAlarm(): void {
    this.tone('square', 220, 180, 0.12, 0.14, 0);
    this.tone('square', 165, 130, 0.14, 0.14, 0.14);
  }

  public playVictory(): void {
    [523, 659, 784, 1046, 1318].forEach((freq, i) => this.tone('triangle', freq, freq, 0.18, 0.12, i * 0.08));
  }

  private getReadyContext(): { ctx: AudioContext; out: AudioNode } | null {
    if (this.muted || typeof window === 'undefined') {
      return null;
    }
    this.unlock();
    if (!this.ctx || !this.master || this.ctx.state !== 'running') {
      return null;
    }
    return { ctx: this.ctx, out: this.master };
  }

  private tone(
    wave: OscillatorType,
    startFreq: number,
    endFreq: number,
    durationSec: number,
    volume: number,
    delaySec = 0,
  ): void {
    const ready = this.getReadyContext();
    if (!ready) {
      return;
    }
    const { ctx, out } = ready;
    const now = ctx.currentTime + delaySec;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = wave;
    osc.frequency.setValueAtTime(Math.max(20, startFreq), now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + durationSec);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(volume, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

    osc.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + durationSec + 0.01);
  }

  private noise(durationSec: number, volume: number, cutoffHz: number): void {
    const ready = this.getReadyContext();
    if (!ready) {
      return;
    }
    const { ctx, out } = ready;
    const length = Math.max(1, Math.floor(ctx.sampleRate * durationSec));
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) {
      data[i] = Math.random() * 2 - 1;
    }

    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(cutoffHz, ctx.currentTime);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(volume, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + durationSec);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(out);
    src.start();
  }
}

export const soundFX = new SoundFX();
