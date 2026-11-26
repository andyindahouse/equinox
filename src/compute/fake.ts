import type { Engine } from './types';

// Motor simulado para pruebas de carga: espera y devuelve un trozo de color sin gastar CPU.
export function createFakeEngine(ms: number): Engine {
  const hue = Math.random() * 360;
  return {
    kind: 'cpu',
    label: `Simulado · ${ms} ms`,
    async render(job) {
      await new Promise((r) => setTimeout(r, ms * (0.7 + Math.random() * 0.6)));
      const px = new Uint8ClampedArray(job.w * job.h * 4);
      const [r, g, b] = [Math.cos(hue), Math.cos(hue + 2), Math.cos(hue + 4)].map((c) => 128 + 100 * c);
      for (let i = 0; i < px.length; i += 4) {
        px[i] = r;
        px[i + 1] = g;
        px[i + 2] = b;
        px[i + 3] = 255;
      }
      return px;
    },
    dispose() {},
  };
}
