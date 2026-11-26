import { createCpuEngine } from './cpu';
import { createFakeEngine } from './fake';
import { createGpuEngine } from './gpu';
import type { Engine, Quality, TileJob, View } from './types';

// `?cpu` fuerza el motor CPU. `?fake=ms` simula un motor que tarda ms por trozo (pruebas de carga).
export async function createEngine(): Promise<Engine> {
  const params = new URLSearchParams(location.search);
  if (params.has('fake')) return createFakeEngine(Number(params.get('fake')) || 50);
  if (!params.has('cpu')) {
    try {
      const gpu = await createGpuEngine();
      if (gpu) return gpu;
    } catch (err) {
      console.warn('WebGPU no disponible, uso CPU', err);
    }
  }
  return createCpuEngine(navigator.hardwareConcurrency || 2);
}

// Zona con detalle (valle del caballito de mar): todos los trozos tienen trabajo.
const BENCH_VIEW: View = { cx: -0.7453, cy: 0.1127, scale: 6.5e-3 / 64 };
const BENCH_QUALITY: Quality = { maxIter: 1000, ss: 2 };
const BENCH_SIZE = 64;

export interface BenchResult {
  // Megamuestras-iteración por segundo aproximadas: comparable entre GPU y CPU.
  score: number;
  ms: number;
}

export async function benchmark(engine: Engine): Promise<BenchResult> {
  const job: TileJob = { width: BENCH_SIZE, height: BENCH_SIZE, x: 0, y: 0, w: BENCH_SIZE, h: BENCH_SIZE, view: BENCH_VIEW, quality: BENCH_QUALITY };
  await engine.render(job);
  // Repetir hasta medir al menos 400 ms: con una sola pasada, la GPU da cifras muy variables.
  let runs = 0;
  const t0 = performance.now();
  while (performance.now() - t0 < 400 || runs < 1) {
    await engine.render(job);
    runs++;
  }
  const ms = (performance.now() - t0) / runs;
  const work = BENCH_SIZE * BENCH_SIZE * BENCH_QUALITY.ss ** 2 * BENCH_QUALITY.maxIter;
  return { score: work / ms / 1000, ms };
}
