import { tileOrigin, type TileJob } from './types';

// Versión CPU de mandelbrot.wgsl: mismo muestreo y misma paleta.
const TAU = 6.2831853;

function shadeInto(out: Float64Array, cr: number, ci: number, maxIter: number): void {
  let zr = 0;
  let zi = 0;
  let i = 0;
  for (; i < maxIter; i++) {
    const t = zr * zr - zi * zi + cr;
    zi = 2 * zr * zi + ci;
    zr = t;
    if (zr * zr + zi * zi > 65536) break;
  }
  if (i >= maxIter) return;
  const mu = i + 1 - Math.log2(0.5 * Math.log2(zr * zr + zi * zi));
  const t = Math.sqrt(Math.max(mu, 0)) * 0.12 + 0.55;
  out[0] += 0.5 + 0.5 * Math.cos(TAU * t);
  out[1] += 0.5 + 0.5 * Math.cos(TAU * (t + 0.1));
  out[2] += 0.5 + 0.5 * Math.cos(TAU * (t + 0.2));
}

// Calcula las filas [y0, y1) del trozo y devuelve RGBA8 de esas filas.
export function shadeRows(job: TileJob, y0: number, y1: number): Uint8ClampedArray {
  const { w, quality, view } = job;
  const { ss, maxIter } = quality;
  const [ox, oy] = tileOrigin(job);
  const out = new Uint8ClampedArray(w * (y1 - y0) * 4);
  const acc = new Float64Array(3);
  const inv = 1 / ss;
  const norm = 255 / (ss * ss);
  for (let py = y0; py < y1; py++) {
    for (let px = 0; px < w; px++) {
      acc.fill(0);
      for (let s = 0; s < ss * ss; s++) {
        const sx = ((s % ss) + 0.5) * inv;
        const sy = (Math.floor(s / ss) + 0.5) * inv;
        shadeInto(acc, ox + (px + sx) * view.scale, oy - (py + sy) * view.scale, maxIter);
      }
      const o = ((py - y0) * w + px) * 4;
      out[o] = acc[0] * norm;
      out[o + 1] = acc[1] * norm;
      out[o + 2] = acc[2] * norm;
      out[o + 3] = 255;
    }
  }
  return out;
}
