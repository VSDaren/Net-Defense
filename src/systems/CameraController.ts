import Phaser from 'phaser';
import { GAME_DIMENSIONS } from '../config/gameConfig.ts';
import type { MapBounds, Point2D } from '../config/mapPhases.ts';

export interface CameraZoomLimits {
  readonly minZoom: number;
  readonly maxZoom: number;
  readonly lerpSpeed: number;
  readonly pinchGuardMs: number;
}

export const DEFAULT_CAMERA_LIMITS: CameraZoomLimits = {
  minZoom: 0.38,
  maxZoom: 2.15,
  lerpSpeed: 0.24,
  pinchGuardMs: 240,
};

export class CameraController {
  private readonly scene: Phaser.Scene;
  private readonly limits: CameraZoomLimits;
  private dragOrigin: Point2D | null = null;
  private camOrigin: Point2D | null = null;
  private dragPointerId: number | null = null;
  private isDragging = false;
  private isPinching = false;
  private pinchStartDist = 0;
  private pinchStartZoom = 1;
  private pinchAnchorWorld: Point2D = { x: 640, y: 400 };
  private pinchAnchorScreen: Point2D = { x: 640, y: 400 };
  private targetZoom = 1;
  private hasManualZoom = false;
  private pinchCooldownUntilTs = 0;
  private currentBounds: MapBounds | null = null;

  private onDown?: (p: Phaser.Input.Pointer) => void;
  private onMove?: (p: Phaser.Input.Pointer) => void;
  private onUp?: (p: Phaser.Input.Pointer) => void;
  private onWheel?: (p: Phaser.Input.Pointer, _gos: unknown[], _dx: number, dy: number) => void;

  constructor(scene: Phaser.Scene, limits: Partial<CameraZoomLimits> = {}) {
    this.scene = scene;
    this.limits = { ...DEFAULT_CAMERA_LIMITS, ...limits };
    this.targetZoom = scene.cameras.main.zoom || 1;
  }

  public get isGestureActive(): boolean {
    return this.isPinching || performance.now() < this.pinchCooldownUntilTs;
  }
  public get isPanningOrGesture(): boolean { return this.isDragging || this.isGestureActive; }

  public bindDragToPan(
    shouldIgnorePointer: (pointer: Phaser.Input.Pointer) => boolean,
    onAnyPointerDown: () => void,
  ): void {
    this.unbind();
    this.onDown = (p: Phaser.Input.Pointer): void => {
      onAnyPointerDown();
      if (shouldIgnorePointer(p)) {
        return;
      }
      const downPts = this.getActiveTouchPointers();
      if (downPts.length >= 2) {
        this.beginPinch(downPts[0], downPts[1]);
        return;
      }
      if (this.isGestureActive) {
        return;
      }
      this.dragPointerId = p.id;
      this.dragOrigin = { x: p.x, y: p.y };
      this.camOrigin = { x: this.scene.cameras.main.scrollX, y: this.scene.cameras.main.scrollY };
      this.isDragging = false;
    };

    this.onMove = (p: Phaser.Input.Pointer): void => {
      const downPts = this.getActiveTouchPointers();
      if (downPts.length >= 2) {
        if (!this.isPinching) {
          this.beginPinch(downPts[0], downPts[1]);
        } else {
          this.updatePinch(downPts[0], downPts[1]);
        }
        return;
      }
      if (this.isPinching || this.isGestureActive) {
        return;
      }
      if (!p.isDown || p.id !== this.dragPointerId || !this.dragOrigin || !this.camOrigin) {
        return;
      }
      const dx = p.x - this.dragOrigin.x;
      const dy = p.y - this.dragOrigin.y;
      if (!this.isDragging && Math.hypot(dx, dy) >= 14) {
        this.isDragging = true;
      }
      if (this.isDragging) {
        const cam = this.scene.cameras.main;
        cam.scrollX = this.camOrigin.x - dx / cam.zoom;
        cam.scrollY = this.camOrigin.y - dy / cam.zoom;
      }
    };

    this.onUp = (): void => {
      const downPts = this.getActiveTouchPointers();
      if (this.isPinching && downPts.length < 2) {
        this.isPinching = false;
        this.pinchCooldownUntilTs = performance.now() + this.limits.pinchGuardMs;
        this.resetDrag();
        return;
      }
      if (downPts.length === 0) {
        this.resetDrag();
      }
    };

    this.onWheel = (p: Phaser.Input.Pointer, _gos: unknown[], _dx: number, dy: number): void => {
      if (shouldIgnorePointer(p)) {
        return;
      }
      const cam = this.scene.cameras.main;
      const worldPt = cam.getWorldPoint(p.x, p.y);
      const factor = dy > 0 ? 0.9 : 1.11;
      this.hasManualZoom = true;
      this.targetZoom = Phaser.Math.Clamp(this.targetZoom * factor, this.limits.minZoom, this.limits.maxZoom);
      this.pinchAnchorWorld = { x: worldPt.x, y: worldPt.y };
      this.pinchAnchorScreen = { x: p.x, y: p.y };
      this.applyImmediateAnchor(this.targetZoom, 0.45);
    };

    this.scene.input.on('pointerdown', this.onDown);
    this.scene.input.on('pointermove', this.onMove);
    this.scene.input.on('pointerup', this.onUp);
    this.scene.input.on('pointerupoutside', this.onUp);
    this.scene.input.on('wheel', this.onWheel);
  }

  public update(): void {
    if (!this.hasManualZoom) {
      return;
    }
    const cam = this.scene.cameras.main;
    const diff = this.targetZoom - cam.zoom;
    if (Math.abs(diff) < 0.001) {
      return;
    }
    const nextZoom = Phaser.Math.Linear(cam.zoom, this.targetZoom, this.limits.lerpSpeed);
    this.applyZoomAnchored(nextZoom, this.pinchAnchorWorld, this.pinchAnchorScreen);
    if (this.currentBounds) {
      this.updateCameraBoundsPadding(this.currentBounds, nextZoom);
    }
  }

  public fitBounds(bounds: MapBounds, phase: number, instant: boolean): void {
    this.currentBounds = bounds;
    this.hasManualZoom = false;
    const viewW = Math.max(320, this.scene.scale.width || GAME_DIMENSIONS.width);
    const viewH = Math.max(240, this.scene.scale.height || GAME_DIMENSIONS.height);
    const bw = Math.max(GAME_DIMENSIONS.width, bounds.maxX - bounds.minX);
    const bh = Math.max(GAME_DIMENSIONS.height, bounds.maxY - bounds.minY);
    const fitZoom = Math.min(viewW / bw, viewH / bh) * 0.94;
    const fitMax = phase === 1 ? 1.25 : 1.05;
    const nextZoom = Phaser.Math.Clamp(fitZoom, this.limits.minZoom, Math.min(this.limits.maxZoom, fitMax));
    this.targetZoom = nextZoom;
    const cx = (bounds.minX + bounds.maxX) / 2;
    const cy = (bounds.minY + bounds.maxY) / 2;
    this.updateCameraBoundsPadding(bounds, Math.min(nextZoom, this.limits.minZoom));
    const cam = this.scene.cameras.main;
    if (instant) {
      cam.setZoom(nextZoom);
      cam.centerOn(cx, cy);
    } else {
      cam.zoomTo(nextZoom, 1000, 'Sine.easeInOut');
      cam.pan(cx, cy, 1000, 'Sine.easeInOut');
    }
  }

  public worldToScreen(x: number, y: number): Point2D {
    const cam = this.scene.cameras.main; const hw = cam.width * 0.5; const hh = cam.height * 0.5;
    return { x: cam.x + hw + (x - (cam.scrollX + hw)) * cam.zoom, y: cam.y + hh + (y - (cam.scrollY + hh)) * cam.zoom };
  }

  public reset(): void {
    this.isPinching = false;
    this.resetDrag();
  }

  public destroy(): void {
    this.unbind();
    this.reset();
  }

  private unbind(): void {
    if (this.onDown) { this.scene.input.off('pointerdown', this.onDown); }
    if (this.onMove) { this.scene.input.off('pointermove', this.onMove); }
    if (this.onUp) {
      this.scene.input.off('pointerup', this.onUp);
      this.scene.input.off('pointerupoutside', this.onUp);
    }
    if (this.onWheel) { this.scene.input.off('wheel', this.onWheel); }
    this.onDown = undefined;
    this.onMove = undefined;
    this.onUp = undefined;
    this.onWheel = undefined;
  }

  private resetDrag(): void { this.dragOrigin = null; this.camOrigin = null; this.dragPointerId = null; this.isDragging = false; }

  private getActiveTouchPointers(): Phaser.Input.Pointer[] {
    const mgr = this.scene.input.manager;
    const pointers = mgr?.pointers ?? [this.scene.input.pointer1, this.scene.input.pointer2];
    const active: Phaser.Input.Pointer[] = [];
    for (const pt of pointers) {
      if (pt && pt.isDown) {
        active.push(pt);
      }
    }
    return active;
  }

  private beginPinch(p1: Phaser.Input.Pointer, p2: Phaser.Input.Pointer): void {
    const cam = this.scene.cameras.main;
    this.resetDrag();
    this.isPinching = true;
    this.hasManualZoom = true;
    this.pinchCooldownUntilTs = performance.now() + this.limits.pinchGuardMs;
    this.pinchStartDist = Math.max(16, Math.hypot(p2.x - p1.x, p2.y - p1.y));
    this.pinchStartZoom = cam.zoom;
    this.targetZoom = cam.zoom;
    const midX = (p1.x + p2.x) * 0.5;
    const midY = (p1.y + p2.y) * 0.5;
    const worldMid = cam.getWorldPoint(midX, midY);
    this.pinchAnchorWorld = { x: worldMid.x, y: worldMid.y };
    this.pinchAnchorScreen = { x: midX, y: midY };
  }

  private updatePinch(p1: Phaser.Input.Pointer, p2: Phaser.Input.Pointer): void {
    this.pinchCooldownUntilTs = performance.now() + this.limits.pinchGuardMs;
    const dist = Math.max(16, Math.hypot(p2.x - p1.x, p2.y - p1.y));
    const scale = dist / Math.max(16, this.pinchStartDist);
    this.targetZoom = Phaser.Math.Clamp(this.pinchStartZoom * scale, this.limits.minZoom, this.limits.maxZoom);
    this.pinchAnchorScreen = { x: (p1.x + p2.x) * 0.5, y: (p1.y + p2.y) * 0.5 };
    this.applyImmediateAnchor(this.targetZoom, this.limits.lerpSpeed);
  }

  private applyImmediateAnchor(goalZoom: number, lerpFactor: number): void {
    const cam = this.scene.cameras.main;
    const nextZoom = Phaser.Math.Linear(cam.zoom, goalZoom, lerpFactor);
    this.applyZoomAnchored(nextZoom, this.pinchAnchorWorld, this.pinchAnchorScreen);
    if (this.currentBounds) {
      this.updateCameraBoundsPadding(this.currentBounds, nextZoom);
    }
  }

  private applyZoomAnchored(zoom: number, worldPt: Point2D, screenPt: Point2D): void {
    const cam = this.scene.cameras.main;
    cam.setZoom(zoom);
    const afterWorld = cam.getWorldPoint(screenPt.x, screenPt.y);
    cam.scrollX += worldPt.x - afterWorld.x;
    cam.scrollY += worldPt.y - afterWorld.y;
  }

  private updateCameraBoundsPadding(bounds: MapBounds, zoom: number): void {
    const viewW = Math.max(320, this.scene.scale.width || GAME_DIMENSIONS.width);
    const viewH = Math.max(240, this.scene.scale.height || GAME_DIMENSIONS.height);
    const bw = Math.max(GAME_DIMENSIONS.width, bounds.maxX - bounds.minX);
    const bh = Math.max(GAME_DIMENSIONS.height, bounds.maxY - bounds.minY);
    const effZoom = Math.max(this.limits.minZoom, zoom);
    const padX = Math.max(320, Math.round((viewW / effZoom) * 0.45));
    const padY = Math.max(260, Math.round((viewH / effZoom) * 0.45));
    this.scene.cameras.main.setBounds(bounds.minX - padX, bounds.minY - padY, bw + padX * 2, bh + padY * 2);
  }
}
