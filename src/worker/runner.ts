import { encodeTile } from '../compute/encode';
import type { Engine } from '../compute/types';
import type { CoordMsg, Task, WorkerMsg } from '../net/protocol';

// Procesa los trozos que manda el coordinador. Lo usan el worker remoto y el nodo local del coordinador.
export class Runner {
  done = 0;
  paused = false;
  onTile?: (task: Task, px: Uint8ClampedArray<ArrayBuffer>, ms: number) => void;
  private queue: Task[] = [];
  private busy = false;

  constructor(
    private readonly engine: Engine,
    private readonly emit: (msg: WorkerMsg) => void,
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

  get queued(): number {
    return this.queue.length;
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

  private async pump(): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    while (!this.paused && this.queue.length) {
      const task = this.queue.shift()!;
      const { w, h } = task.job;
      const t0 = performance.now();
      try {
        const px = await this.engine.render(task.job);
        const preview = this.onTile ? px.slice() : px;
        const { format, data } = await encodeTile(px, w, h);
        const ms = performance.now() - t0;
        this.done++;
        this.emit({ t: 'result', id: task.id, ms, format, data });
        this.onTile?.(task, preview, ms);
      } catch (err) {
        this.emit({ t: 'error', id: task.id, message: err instanceof Error ? err.message : String(err) });
      }
    }
    this.busy = false;
  }
}
