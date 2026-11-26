import { encodeTile } from '../compute/encode';
import type { Engine } from '../compute/types';
import type { CoordMsg, Task, WorkerMsg } from '../net/protocol';

const MAX_ENCODING = 3;

// Procesa los trozos que manda el coordinador. Lo usan el worker remoto y el nodo local del coordinador.
export class Runner {
  done = 0;
  paused = false;
  onTile?: (task: Task, px: Uint8ClampedArray<ArrayBuffer>, ms: number) => void;
  // Tiempos acumulados para diagnosticar dónde se va el tiempo de cada trozo.
  readonly timing = { render: 0, encode: 0 };
  private queue: Task[] = [];
  private busy = false;
  private encoding = 0;
  private encodeChain: Promise<void> = Promise.resolve();

  // raw: sin comprimir (nodo local, no pasa por la red).
  constructor(
    private readonly engine: Engine,
    private readonly emit: (msg: WorkerMsg) => void,
    private readonly raw = false,
  ) {}

  handle(msg: CoordMsg): void {
    if (msg.t === 'task') {
      if (this.paused) return;
      this.queue.push(msg.task);
      void this.pump();
    } else if (msg.t === 'cancel') {
      const ids = new Set(msg.ids);
      this.queue = this.queue.filter((t) => !ids.has(t.id));
    }
  }

  pause(): void {
    if (this.paused) return;
    this.paused = true;
    this.queue = [];
    this.emit({ t: 'pause' });
  }

  resume(): void {
    if (!this.paused) return;
    this.paused = false;
    this.emit({ t: 'resume' });
  }

  // Calcula sin esperar a la compresión del trozo anterior: GPU y compresión trabajan en paralelo.
  private async pump(): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    while (!this.paused && this.queue.length) {
      if (this.encoding >= MAX_ENCODING) await this.encodeChain;
      const task = this.queue.shift();
      if (!task) break;
      const t0 = performance.now();
      try {
        const px = await this.engine.render(task.job);
        const renderMs = performance.now() - t0;
        this.timing.render += renderMs;
        this.ship(task, px, renderMs);
      } catch (err) {
        this.emit({ t: 'error', id: task.id, message: err instanceof Error ? err.message : String(err) });
      }
    }
    this.busy = false;
  }

  private ship(task: Task, px: Uint8ClampedArray<ArrayBuffer>, renderMs: number): void {
    const preview = this.onTile ? px.slice() : px;
    if (this.raw) {
      this.done++;
      this.emit({ t: 'result', id: task.id, ms: renderMs, format: 'rgba', data: px.buffer });
      this.onTile?.(task, preview, renderMs);
      return;
    }
    this.encoding++;
    const encoded = encodeTile(px, task.job.w, task.job.h);
    // En cadena para entregar en el mismo orden en que se calcularon.
    this.encodeChain = this.encodeChain.then(async () => {
      const t1 = performance.now();
      try {
        const { format, data } = await encoded;
        this.timing.encode += performance.now() - t1;
        this.done++;
        // El planificador usa este tiempo para dimensionar la cola: solo cuenta el cálculo.
        this.emit({ t: 'result', id: task.id, ms: renderMs, format, data });
        this.onTile?.(task, preview, renderMs);
      } catch (err) {
        this.emit({ t: 'error', id: task.id, message: err instanceof Error ? err.message : String(err) });
      } finally {
        this.encoding--;
      }
    });
  }
}
