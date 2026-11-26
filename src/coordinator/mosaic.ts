import { FRAME_H, FRAME_W } from '../compute/frames';
import type { TileJob } from '../compute/types';

interface Owner {
  x: number;
  y: number;
  w: number;
  h: number;
  color: string;
  at: number;
}

interface Buffer {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  owners: Owner[];
}

const FLASH_MS = 700;

function newCanvas(): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = FRAME_W;
  canvas.height = FRAME_H;
  return [canvas, canvas.getContext('2d')!];
}

// Compone lo que se ve: el último fotograma completo ampliado como fondo y encima los trozos que van llegando.
export class Mosaic {
  readonly canvas: HTMLCanvasElement;
  showOwners = false;
  onFrame?: (frame: number, canvas: HTMLCanvasElement) => void;
  private readonly ctx: CanvasRenderingContext2D;
  private buffers = new Map<number, Buffer>();
  private base: HTMLCanvasElement | null = null;
  private baseFrame = -1;
  private displayFrame = 0;
  private zoomStep = 1;
  private dirty = true;

  constructor() {
    [this.canvas, this.ctx] = newCanvas();
    this.canvas.className = 'frame';
    const loop = () => {
      this.paint();
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }

  reset(zoomStep: number): void {
    this.zoomStep = zoomStep;
    this.buffers.clear();
    this.base = null;
    this.baseFrame = -1;
    this.displayFrame = 0;
    this.dirty = true;
  }

  draw(frame: number, job: TileJob, image: CanvasImageSource | ImageData, color: string): void {
    if (frame < this.displayFrame) return;
    const buffer = this.buffer(frame);
    if (image instanceof ImageData) buffer.ctx.putImageData(image, job.x, job.y);
    else buffer.ctx.drawImage(image, job.x, job.y);
    if (typeof ImageBitmap !== 'undefined' && image instanceof ImageBitmap) image.close();
    buffer.owners.push({ x: job.x, y: job.y, w: job.w, h: job.h, color, at: performance.now() });
    if (frame === this.displayFrame) this.dirty = true;
  }

  advance(frames: number[]): void {
    for (const frame of frames) {
      const buffer = this.buffer(frame);
      this.base = buffer.canvas;
      this.baseFrame = frame;
      this.buffers.delete(frame);
      this.displayFrame = frame + 1;
      this.onFrame?.(frame, buffer.canvas);
    }
    this.dirty = true;
  }

  private buffer(frame: number): Buffer {
    let buffer = this.buffers.get(frame);
    if (!buffer) {
      const [canvas, ctx] = newCanvas();
      buffer = { canvas, ctx, owners: [] };
      this.buffers.set(frame, buffer);
    }
    return buffer;
  }

  private paint(): void {
    const now = performance.now();
    const current = this.buffers.get(this.displayFrame);
    const flashing = !this.showOwners && current?.owners.some((o) => now - o.at < FLASH_MS);
    if (!this.dirty && !flashing) return;
    this.dirty = false;

    const ctx = this.ctx;
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, FRAME_W, FRAME_H);
    if (this.base) {
      const scale = Math.pow(this.zoomStep, this.displayFrame - this.baseFrame);
      const w = FRAME_W * scale;
      const h = FRAME_H * scale;
      ctx.drawImage(this.base, (FRAME_W - w) / 2, (FRAME_H - h) / 2, w, h);
    }
    if (!current) return;
    ctx.drawImage(current.canvas, 0, 0);

    for (const o of current.owners) {
      const age = now - o.at;
      if (this.showOwners) {
        ctx.globalAlpha = 0.35;
        ctx.fillStyle = o.color;
        ctx.fillRect(o.x, o.y, o.w, o.h);
      } else if (age < FLASH_MS) {
        ctx.globalAlpha = 1 - age / FLASH_MS;
        ctx.strokeStyle = o.color;
        ctx.lineWidth = 3;
        ctx.strokeRect(o.x + 1.5, o.y + 1.5, o.w - 3, o.h - 3);
      }
    }
    ctx.globalAlpha = 1;
  }
}
