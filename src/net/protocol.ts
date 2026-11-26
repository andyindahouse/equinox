import type { DeviceInfo } from '../compute/detect';

// Mensajes worker → coordinador.
export type WorkerMsg =
  | { t: 'hello'; nodeId: string; name: string; emoji: string; device: DeviceInfo }
  | { t: 'hb' }
  | { t: 'bye' };

// Mensajes coordinador → worker.
export type CoordMsg =
  | { t: 'welcome'; color: string; index: number }
  | { t: 'stats'; nodes: number };

export const HEARTBEAT_MS = 2000;
export const NODE_TIMEOUT_MS = 10000;
