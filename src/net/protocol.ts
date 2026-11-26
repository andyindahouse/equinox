import type { DeviceInfo } from '../compute/detect';
import type { EngineKind, TileJob } from '../compute/types';

export interface Task {
  id: number;
  frame: number;
  job: TileJob;
}

export type TileFormat = 'jpeg' | 'rgba';

// Mensajes worker → coordinador.
export type WorkerMsg =
  | { t: 'hello'; nodeId: string; name: string; emoji: string; device: DeviceInfo }
  | { t: 'ready'; engine: EngineKind; label: string; score: number }
  | { t: 'result'; id: number; ms: number; format: TileFormat; data: ArrayBuffer }
  | { t: 'error'; id: number; message: string }
  | { t: 'pause' }
  | { t: 'resume' }
  | { t: 'hb' }
  | { t: 'bye' };

export interface SwarmStats {
  nodes: number;
  tilesPerSec: number;
  frame: number;
  totalFrames: number;
  running: boolean;
  mine: number;
  total: number;
}

// Mensajes coordinador → worker.
export type CoordMsg =
  | { t: 'welcome'; color: string; index: number }
  | { t: 'task'; task: Task }
  | { t: 'cancel'; ids: number[] }
  | { t: 'full'; max: number }
  | ({ t: 'stats' } & SwarmStats);

export const HEARTBEAT_MS = 2000;
export const NODE_TIMEOUT_MS = 10000;
// Por debajo del límite de Chrome (500 RTCPeerConnection por página) y de lo que aguanta un portátil.
export const DEFAULT_MAX_NODES = 80;
