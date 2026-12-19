import { Capacitor } from '@capacitor/core';
import { BUILTIN_TRACKS, musicEngine } from './MusicEngine.ts';

export interface ExternalMediaState {
  active: boolean;
  title: string;
  artist: string;
  isPlaying: boolean;
}

export type ExternalMediaListener = (state: ExternalMediaState) => void;

interface MediaBridgePlugin {
  playPause(): Promise<void>;
  next(): Promise<void>;
  previous(): Promise<void>;
  requestPermission(): Promise<{ granted?: boolean } | boolean>;
  getCurrentState?: () => Promise<Partial<ExternalMediaState> | null | undefined>;
  addListener(
    eventName: 'mediaStateChanged',
    listenerFunc: (payload: Partial<ExternalMediaState>) => void,
  ): Promise<{ remove: () => Promise<void> }>;
}

const MediaBridge = Capacitor.isNativePlatform()
  ? Capacitor.registerPlugin<MediaBridgePlugin>('MediaBridge')
  : null;

const INITIAL_STATE: ExternalMediaState = {
  active: false,
  title: '',
  artist: '',
  isPlaying: false,
};

export class ExternalMediaBridge {
  private static instance: ExternalMediaBridge | null = null;

  private state: ExternalMediaState = { ...INITIAL_STATE };
  private readonly listeners = new Set<ExternalMediaListener>();
  private hasNativeExternalSession = false;
  private builtInActive = false;
  private trackIndex = 0;

  private constructor() {
    this.bindNativeEvents();
    this.syncFromNative();
  }

  public static getInstance(): ExternalMediaBridge {
    if (!ExternalMediaBridge.instance) {
      ExternalMediaBridge.instance = new ExternalMediaBridge();
    }
    return ExternalMediaBridge.instance;
  }

  public getState(): ExternalMediaState {
    return { ...this.state };
  }

  public hasNativeBridge(): boolean {
    return Capacitor.isNativePlatform() && MediaBridge !== null;
  }

  public isNativeExternal(): boolean {
    return this.hasNativeExternalSession;
  }

  public subscribe(listener: ExternalMediaListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  public playPause(): void {
    if (this.hasNativeExternalSession && MediaBridge) {
      void MediaBridge.playPause().catch(() => {});
      return;
    }
    if (!this.builtInActive) {
      this.activateBuiltInTrack(true);
      return;
    }
    const nextPlaying = !this.state.isPlaying;
    musicEngine.setPaused(!nextPlaying);
    this.updateState({ isPlaying: nextPlaying });
  }

  public next(): void {
    if (this.hasNativeExternalSession && MediaBridge) {
      void MediaBridge.next().catch(() => {});
      return;
    }
    this.trackIndex = (this.trackIndex + 1) % BUILTIN_TRACKS.length;
    this.activateBuiltInTrack(true);
  }

  public previous(): void {
    if (this.hasNativeExternalSession && MediaBridge) {
      void MediaBridge.previous().catch(() => {});
      return;
    }
    this.trackIndex = (this.trackIndex - 1 + BUILTIN_TRACKS.length) % BUILTIN_TRACKS.length;
    this.activateBuiltInTrack(true);
  }

  public requestPermission(): void {
    if (MediaBridge) {
      void MediaBridge.requestPermission().catch(() => {});
    }
  }

  public toggleDemoTrack(): void {
    if (this.hasNativeBridge()) {
      return;
    }
    if (!this.builtInActive) {
      this.activateBuiltInTrack(true);
      return;
    }
    this.builtInActive = false;
    this.updateState(INITIAL_STATE);
  }

  public syncBuiltInPlaying(playing: boolean): void {
    if (this.hasNativeExternalSession || !this.builtInActive) {
      return;
    }
    this.updateState({ isPlaying: playing });
  }

  public applyNativeUpdate(payload: Partial<ExternalMediaState> | string | null | undefined): void {
    if (!payload) {
      return;
    }
    let parsed: Partial<ExternalMediaState> | null = null;
    if (typeof payload === 'string') {
      try {
        parsed = JSON.parse(payload) as Partial<ExternalMediaState>;
      } catch {
        return;
      }
    } else {
      parsed = payload;
    }
    if (!parsed) {
      return;
    }
    const nextExternal = Boolean(parsed.active);
    this.hasNativeExternalSession = nextExternal;
    if (nextExternal) {
      this.builtInActive = false;
    }
    this.updateState(parsed);
  }

  private activateBuiltInTrack(playing: boolean): void {
    this.hasNativeExternalSession = false;
    this.builtInActive = true;
    const track = BUILTIN_TRACKS[this.trackIndex] ?? BUILTIN_TRACKS[0];
    musicEngine.setExternalOverride(false);
    musicEngine.setTrack(this.trackIndex);
    if (playing && !musicEngine.isEnabled()) {
      musicEngine.toggleMusic();
    }
    musicEngine.setPaused(!playing);
    if (playing) {
      musicEngine.start();
    }
    this.updateState({
      active: true,
      title: track.title,
      artist: track.artist,
      isPlaying: playing,
    });
  }

  private bindNativeEvents(): void {
    if (!MediaBridge) {
      return;
    }
    void MediaBridge.addListener('mediaStateChanged', (payload) => {
      this.applyNativeUpdate(payload);
    }).catch(() => {});
  }

  private syncFromNative(): void {
    if (!MediaBridge?.getCurrentState) {
      return;
    }
    void MediaBridge.getCurrentState()
      .then((payload) => this.applyNativeUpdate(payload))
      .catch(() => {});
  }

  private updateState(partial: Partial<ExternalMediaState>): void {
    const active = partial.active ?? this.state.active;
    const nextState: ExternalMediaState = {
      active,
      title: active ? (partial.title ?? this.state.title) : '',
      artist: active ? (partial.artist ?? this.state.artist) : '',
      isPlaying: active ? Boolean(partial.isPlaying ?? this.state.isPlaying) : false,
    };

    const changed =
      nextState.active !== this.state.active ||
      nextState.title !== this.state.title ||
      nextState.artist !== this.state.artist ||
      nextState.isPlaying !== this.state.isPlaying;

    this.state = nextState;
    musicEngine.setExternalOverride(this.hasNativeExternalSession && this.state.isPlaying);

    if (!changed) {
      return;
    }
    const snapshot = this.getState();
    for (const listener of this.listeners) {
      listener(snapshot);
    }
  }
}

export const externalMediaBridge = ExternalMediaBridge.getInstance();
