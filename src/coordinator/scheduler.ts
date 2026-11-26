import { FRAME_H, FRAME_W, frameQuality, frameTiles, frameView, type Difficulty } from '../compute/frames';
import type { TileJob } from '../compute/types';
import type { Task } from '../net/protocol';

export interface SchedNode {
  id: string;
  ready: boolean;
  paused: boolean;
  // Tras vencer un plazo no recibe más trabajo hasta que entregue algo.
  stalled: boolean;
  inflight: Map<number, number>; // taskId → plazo
  avgMs: number | null;
  done: number;
}

export interface RunConfig {
  totalFrames: number;
  difficulty: Difficulty;
  lookahead?: number;
}

export interface CompleteResult {
  accepted: boolean;
  task?: Task;
  framesCompleted: number[];
  cancel: Array<{ nodeId: string; ids: number[] }>;
}

const MIN_DEADLINE_MS = 8000;
// Milisegundos de trabajo que cada nodo debe tener en cola para cubrir la latencia de red.
const QUEUE_MS = 800;
const UNKNOWN_MS = 1500;

// Del centro hacia fuera: el centro es el punto de zoom.
function centerOut(jobs: TileJob[]): TileJob[] {
  const dist = (j: TileJob) => Math.hypot(j.x + j.w / 2 - FRAME_W / 2, (j.y + j.h / 2 - FRAME_H / 2) * 1.2) + Math.random() * 48;
  return jobs.map((j) => ({ j, d: dist(j) })).sort((a, b) => a.d - b.d).map((e) => e.j);
}

export class Scheduler {
  readonly nodes = new Map<string, SchedNode>();
  config: RunConfig | null = null;
  running = false;
  finished = false;
  displayFrame = 0;
  tilesDone = 0;

  private pending: Task[] = [];
  private tasks = new Map<number, Task>();
  private holders = new Map<number, Set<string>>();
  private firstSent = new Map<number, number>();
  private remaining = new Map<number, number>();
  private complete_ = new Set<number>();
  private nextFrame = 0;
  private nextId = 1;

  get totalFrames(): number {
    return this.config?.totalFrames ?? 0;
  }

  start(config: RunConfig): void {
    this.config = config;
    this.running = true;
    this.finished = false;
    this.displayFrame = 0;
    this.tilesDone = 0;
    this.pending = [];
    this.tasks.clear();
    this.holders.clear();
    this.firstSent.clear();
    this.remaining.clear();
    this.complete_.clear();
    this.nextFrame = 0;
    this.nodes.forEach((n) => {
      n.inflight.clear();
      n.stalled = false;
      n.done = 0;
    });
  }

  addNode(id: string): void {
    if (!this.nodes.has(id)) this.nodes.set(id, { id, ready: false, paused: false, stalled: false, inflight: new Map(), avgMs: null, done: 0 });
  }

  setReady(id: string): void {
    const node = this.nodes.get(id);
    if (node) node.ready = true;
  }

  setPaused(id: string, paused: boolean): void {
    const node = this.nodes.get(id);
    if (!node) return;
    node.paused = paused;
    if (paused) this.releaseAll(node);
  }

  removeNode(id: string): void {
    const node = this.nodes.get(id);
    if (!node) return;
    this.releaseAll(node);
    this.nodes.delete(id);
  }

  target(node: SchedNode): number {
    if (node.avgMs == null) return 2;
    return Math.max(2, Math.min(32, Math.ceil(QUEUE_MS / node.avgMs) + 1));
  }

  fill(id: string, now: number): Task[] {
    const node = this.nodes.get(id);
    if (!this.running || !node || !node.ready || node.paused || node.stalled) return [];
    this.enqueueFrames();
    const out: Task[] = [];
    while (node.inflight.size < this.target(node)) {
      let task = this.nextPending();
      if (!task) {
        // Recta final: un nodo ocioso duplica el trozo pendiente más antiguo.
        if (node.inflight.size > 0) break;
        task = this.straggler(id);
        if (!task) break;
      }
      this.assign(node, task, now);
      out.push(task);
    }
    return out;
  }

  complete(nodeId: string, taskId: number, ms: number): CompleteResult {
    const node = this.nodes.get(nodeId);
    const result: CompleteResult = { accepted: false, framesCompleted: [], cancel: [] };
    if (node) {
      node.inflight.delete(taskId);
      node.stalled = false;
      if (ms > 0) node.avgMs = node.avgMs == null ? ms : node.avgMs * 0.8 + ms * 0.2;
    }
    const task = this.tasks.get(taskId);
    if (!task) return result;

    this.tasks.delete(taskId);
    this.firstSent.delete(taskId);
    this.tilesDone++;
    if (node) node.done++;
    for (const other of this.holders.get(taskId) ?? []) {
      if (other === nodeId) continue;
      this.nodes.get(other)?.inflight.delete(taskId);
      result.cancel.push({ nodeId: other, ids: [taskId] });
    }
    this.holders.delete(taskId);

    const left = (this.remaining.get(task.frame) ?? 1) - 1;
    this.remaining.set(task.frame, left);
    if (left === 0) {
      this.complete_.add(task.frame);
      while (this.complete_.has(this.displayFrame)) {
        result.framesCompleted.push(this.displayFrame);
        this.complete_.delete(this.displayFrame);
        this.remaining.delete(this.displayFrame);
        this.displayFrame++;
      }
      if (this.displayFrame >= this.totalFrames) {
        this.running = false;
        this.finished = true;
      }
    }
    result.accepted = true;
    result.task = task;
    return result;
  }

  fail(nodeId: string, taskId: number): void {
    const node = this.nodes.get(nodeId);
    node?.inflight.delete(taskId);
    this.release(nodeId, taskId);
  }

  // Devuelve a la cola los trozos con plazo vencido.
  tick(now: number): void {
    this.nodes.forEach((node) => {
      node.inflight.forEach((deadline, taskId) => {
        if (deadline > now) return;
        node.inflight.delete(taskId);
        node.stalled = true;
        this.release(node.id, taskId);
      });
    });
  }

  frameProgress(): number {
    if (!this.config || this.finished) return 1;
    const left = this.remaining.get(this.displayFrame);
    if (left == null) return 0;
    return 1 - left / ((FRAME_W / 64) * Math.ceil(FRAME_H / 64));
  }

  private enqueueFrames(): void {
    if (!this.config) return;
    // Con muchos nodos, un fotograma (240 trozos) no basta para tenerlos a todos ocupados.
    const lookahead = this.config.lookahead ?? 2 + Math.floor(this.nodes.size / 40);
    while (this.nextFrame < this.totalFrames && this.nextFrame < this.displayFrame + lookahead) {
      const frame = this.nextFrame++;
      const view = frameView(frame, this.totalFrames);
      const quality = frameQuality(frame, this.totalFrames, this.config.difficulty);
      const jobs = centerOut(frameTiles(view, quality));
      this.remaining.set(frame, jobs.length);
      for (const job of jobs) {
        const task: Task = { id: this.nextId++, frame, job };
        this.tasks.set(task.id, task);
        this.pending.push(task);
      }
    }
  }

  private nextPending(): Task | undefined {
    while (this.pending.length) {
      const task = this.pending.shift()!;
      if (this.tasks.has(task.id)) return task;
    }
    return undefined;
  }

  private straggler(nodeId: string): Task | undefined {
    let best: Task | undefined;
    let bestKey = Infinity;
    this.holders.forEach((set, taskId) => {
      if (set.size >= 2 || set.has(nodeId)) return;
      const task = this.tasks.get(taskId);
      if (!task) return;
      const key = task.frame * 1e12 + (this.firstSent.get(taskId) ?? 0);
      if (key < bestKey) {
        bestKey = key;
        best = task;
      }
    });
    return best;
  }

  private assign(node: SchedNode, task: Task, now: number): void {
    const expected = node.avgMs ?? UNKNOWN_MS;
    node.inflight.set(task.id, now + Math.max(MIN_DEADLINE_MS, expected * (node.inflight.size + 1) * 4));
    let set = this.holders.get(task.id);
    if (!set) this.holders.set(task.id, (set = new Set()));
    set.add(node.id);
    if (!this.firstSent.has(task.id)) this.firstSent.set(task.id, now);
  }

  private release(nodeId: string, taskId: number): void {
    const set = this.holders.get(taskId);
    set?.delete(nodeId);
    if (set && set.size === 0) this.holders.delete(taskId);
    const task = this.tasks.get(taskId);
    if (task && !this.holders.has(taskId)) this.requeue(task);
  }

  private releaseAll(node: SchedNode): void {
    const ids = [...node.inflight.keys()];
    node.inflight.clear();
    ids.forEach((id) => this.release(node.id, id));
  }

  // Vuelve a la cola respetando el orden por fotograma.
  private requeue(task: Task): void {
    const index = this.pending.findIndex((t) => t.frame > task.frame);
    if (index === -1) this.pending.push(task);
    else this.pending.splice(index, 0, task);
  }
}
