// scale: unidades del plano complejo por píxel.
export interface View {
  cx: number;
  cy: number;
  scale: number;
}

// ss: muestras por eje y píxel (ss² muestras en total).
export interface Quality {
  maxIter: number;
  ss: number;
}

// Rectángulo (x, y, w, h) dentro de un fotograma de width × height píxeles.
export interface TileJob {
  width: number;
  height: number;
  x: number;
  y: number;
  w: number;
  h: number;
  view: View;
  quality: Quality;
}

export type EngineKind = 'gpu' | 'cpu';

export interface Engine {
  kind: EngineKind;
  label: string;
  // Devuelve RGBA8 de w × h píxeles.
  render(job: TileJob): Promise<Uint8ClampedArray<ArrayBuffer>>;
  dispose(): void;
}

// Esquina superior izquierda del rectángulo en el plano complejo (calculada en f64).
export function tileOrigin(job: TileJob): [number, number] {
  const { view, width, height, x, y } = job;
  return [view.cx + (x - width / 2) * view.scale, view.cy - (y - height / 2) * view.scale];
}
