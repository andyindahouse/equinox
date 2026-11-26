import { shadeRows } from './shade';
import type { TileJob } from './types';

interface Req {
  id: number;
  job: TileJob;
  y0: number;
  y1: number;
}

self.onmessage = (e: MessageEvent<Req>) => {
  const { id, job, y0, y1 } = e.data;
  const pixels = shadeRows(job, y0, y1);
  (self as unknown as Worker).postMessage({ id, y0, pixels }, [pixels.buffer]);
};
