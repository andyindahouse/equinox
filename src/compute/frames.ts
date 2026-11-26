import type { Quality, TileJob, View } from './types';

export const FRAME_W = 1280;
export const FRAME_H = 720;
export const TILE = 64;
export const TILES_PER_FRAME = Math.ceil(FRAME_W / TILE) * Math.ceil(FRAME_H / TILE);

// Valle del caballito de mar: con detalle en todos los niveles de zoom.
export const TARGET = { cx: -0.743643887037151, cy: 0.13182590420533 };
const START_SCALE = 3.2 / FRAME_W;
// float32 se pixela a partir de ~1e4 de zoom.
export const MAX_ZOOM = 1e4;

// La dificultad multiplica las iteraciones y fija el supersampling (ss² muestras por píxel).
export interface Difficulty {
  iterFactor: number;
  ss: number;
}

export const DIFFICULTIES: Record<string, Difficulty> = {
  baja: { iterFactor: 1, ss: 2 },
  media: { iterFactor: 2, ss: 4 },
  alta: { iterFactor: 4, ss: 6 },
  extrema: { iterFactor: 8, ss: 8 },
  brutal: { iterFactor: 16, ss: 12 },
};

const zoomAt = (frame: number, totalFrames: number) => Math.pow(MAX_ZOOM, frame / Math.max(1, totalFrames - 1));

export function frameView(frame: number, totalFrames: number): View {
  return { cx: TARGET.cx, cy: TARGET.cy, scale: START_SCALE / zoomAt(frame, totalFrames) };
}

// Más zoom necesita más iteraciones para mostrar detalle: 250 al inicio, ~2000 a 1e4.
export function frameQuality(frame: number, totalFrames: number, d: Difficulty): Quality {
  const maxIter = Math.round(250 * Math.pow(zoomAt(frame, totalFrames), 0.225) * d.iterFactor);
  return { maxIter, ss: d.ss };
}

export function frameTiles(view: View, quality: Quality): TileJob[] {
  const tiles: TileJob[] = [];
  for (let y = 0; y < FRAME_H; y += TILE) {
    for (let x = 0; x < FRAME_W; x += TILE) {
      tiles.push({ width: FRAME_W, height: FRAME_H, x, y, w: Math.min(TILE, FRAME_W - x), h: Math.min(TILE, FRAME_H - y), view, quality });
    }
  }
  return tiles;
}
