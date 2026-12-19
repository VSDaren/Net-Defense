import Phaser from 'phaser';
import { GAME_DIMENSIONS } from '../config/gameConfig.ts';
import type { MapBounds, Point2D } from '../config/mapPhases.ts';

export class CameraController {
  private readonly scene: Phaser.Scene;
  private dragOrigin: Point2D | null = null;
  private camOrigin: Point2D | null = null;
  private isDragging = false;

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
  }

  public bindDragToPan(
    shouldIgnorePointer: (pointer: Phaser.Input.Pointer) => boolean,
    onAnyPointerDown: () => void,
  ): void {
    this.scene.input.on('pointerdown', (p: Phaser.Input.Pointer) => {
      onAnyPointerDown();
      if (shouldIgnorePointer(p)) {
        this.reset();
        return;
      }
      this.dragOrigin = { x: p.x, y: p.y };
      this.camOrigin = { x: this.scene.cameras.main.scrollX, y: this.scene.cameras.main.scrollY };
      this.isDragging = false;
    });
    this.scene.input.on('pointermove', (p: Phaser.Input.Pointer) => {
      if (!p.isDown || !this.dragOrigin || !this.camOrigin) { return; }
      const dx = p.x - this.dragOrigin.x;
      const dy = p.y - this.dragOrigin.y;
      if (!this.isDragging && Math.hypot(dx, dy) >= 14) { this.isDragging = true; }
      if (this.isDragging) {
        const cam = this.scene.cameras.main;
        cam.scrollX = this.camOrigin.x - dx / cam.zoom;
        cam.scrollY = this.camOrigin.y - dy / cam.zoom;
      }
    });
    this.scene.input.on('pointerup', () => {
      this.reset();
    });
  }

  public fitBounds(bounds: MapBounds, phase: number, instant: boolean): void {
    const viewW = Math.max(320, this.scene.scale.width || GAME_DIMENSIONS.width);
    const viewH = Math.max(240, this.scene.scale.height || GAME_DIMENSIONS.height);
    const bw = Math.max(GAME_DIMENSIONS.width, bounds.maxX - bounds.minX);
    const bh = Math.max(GAME_DIMENSIONS.height, bounds.maxY - bounds.minY);
    const fitZoom = Math.min(viewW / bw, viewH / bh) * 0.94;
    const targetZoom = Phaser.Math.Clamp(fitZoom, 0.42, phase === 1 ? 1.25 : 1.05);
    const cx = (bounds.minX + bounds.maxX) / 2;
    const cy = (bounds.minY + bounds.maxY) / 2;
    const padX = Math.max(280, Math.round((viewW / targetZoom) * 0.35));
    const padY = Math.max(240, Math.round((viewH / targetZoom) * 0.35));
    const cam = this.scene.cameras.main;
    cam.setBounds(bounds.minX - padX, bounds.minY - padY, bw + padX * 2, bh + padY * 2);
    if (instant) {
      cam.setZoom(targetZoom);
      cam.centerOn(cx, cy);
    } else {
      cam.zoomTo(targetZoom, 1000, 'Sine.easeInOut');
      cam.pan(cx, cy, 1000, 'Sine.easeInOut');
    }
  }

  public worldToScreen(x: number, y: number): Point2D {
    const cam = this.scene.cameras.main;
    return { x: (x - cam.worldView.x) * cam.zoom, y: (y - cam.worldView.y) * cam.zoom };
  }

  public reset(): void {
    this.dragOrigin = null;
    this.camOrigin = null;
    this.isDragging = false;
  }
}
