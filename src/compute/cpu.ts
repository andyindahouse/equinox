import type { Engine, TileJob } from './types';

const STRIP_ROWS = 4;

interface Strip {
  y0: number;
  y1: number;
}

// Reparte las filas del trozo en tiras entre varios Web Workers (uno por núcleo, menos uno).
export function createCpuEngine(cores: number): Engine {
  const size = Math.max(1, Math.min(8, cores - 1));
  const pool = Array.from({ length: size }, () => new Worker(new URL('./cpu.worker.ts', import.meta.url), { type: 'module' }));
  let nextId = 0;
  let chain: Promise<unknown> = Promise.resolve();

  const run = (job: TileJob): Promise<Uint8ClampedArray<ArrayBuffer>> =>
    new Promise((resolve, reject) => {
      const out = new Uint8ClampedArray(job.w * job.h * 4);
      const strips: Strip[] = [];
      for (let y = 0; y < job.h; y += STRIP_ROWS) strips.push({ y0: y, y1: Math.min(job.h, y + STRIP_ROWS) });
      let pending = strips.length;
      const id = nextId++;

      const feed = (worker: Worker) => {
        const strip = strips.shift();
        if (!strip) return;
        worker.postMessage({ id, job, ...strip });
      };

      pool.forEach((worker) => {
        worker.onmessage = (e: MessageEvent<{ id: number; y0: number; pixels: Uint8ClampedArray<ArrayBuffer> }>) => {
          if (e.data.id !== id) return;
          out.set(e.data.pixels, e.data.y0 * job.w * 4);
          if (--pending === 0) resolve(out);
          else feed(worker);
        };
        worker.onerror = (err) => reject(err);
        feed(worker);
      });
    });

  return {
    kind: 'cpu',
    label: `CPU · ${size} hilo${size === 1 ? '' : 's'}`,
    render(job) {
      const result = chain.then(() => run(job));
      chain = result.catch(() => undefined);
      return result;
    },
    dispose() {
      pool.forEach((w) => w.terminate());
    },
  };
}
