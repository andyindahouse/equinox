import { FRAME_H, FRAME_W } from '../compute/frames';
import { h } from '../ui/dom';

// Guarda cada fotograma terminado comprimido: 150 fotogramas sin comprimir ocuparían ~550 MB.
export class FilmStrip {
  private frames: Array<Blob | undefined> = [];

  reset(): void {
    this.frames = [];
  }

  add(frame: number, canvas: HTMLCanvasElement): void {
    const target = this.frames;
    canvas.toBlob((blob) => blob && (target[frame] = blob), 'image/webp', 0.88);
  }

  // Fotogramas consecutivos desde el 0 ya comprimidos: la película se puede ver sin terminar el render.
  available(): Blob[] {
    const out: Blob[] = [];
    for (const blob of this.frames) {
      if (!blob) break;
      out.push(blob);
    }
    return out;
  }
}

export interface Contributor {
  emoji: string;
  name: string;
  color: string;
  done: number;
}

export interface Credits {
  title: string;
  subtitle: string;
  people: Contributor[];
}

const MIN_MOVIE_MS = 8000;
const HOLD_END_MS = 2500;

// Reproduce el zoom: entre dos fotogramas amplía el actual y dibuja encima el siguiente, que cubre el centro con más detalle.
export function playMovie(blobs: Blob[], zoomStep: number, credits: Credits): void {
  const n = blobs.length;
  const perFrame = Math.max(1000 / 24, MIN_MOVIE_MS / Math.max(1, n - 1));
  const canvas = h('canvas', { width: String(FRAME_W), height: String(FRAME_H), class: 'movie-canvas' });
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingQuality = 'high';
  const cache = new Map<number, ImageBitmap>();
  const loading = new Set<number>();
  let closed = false;

  const close = () => {
    closed = true;
    overlay.remove();
    document.removeEventListener('keydown', onKey);
    cache.forEach((b) => b.close());
  };
  const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close();

  const sorted = [...credits.people].sort((a, b) => b.done - a.done);
  const overlay = h(
    'div',
    { class: 'movie' },
    h('div', { class: 'movie-stage' }, canvas),
    h(
      'div',
      { class: 'movie-credits' },
      h('h2', {}, credits.title),
      h('p', { class: 'muted' }, credits.subtitle),
      h(
        'div',
        { class: 'movie-people' },
        ...sorted.map((p) => h('span', { class: 'chip', style: `border-color:${p.color}` }, `${p.emoji} ${p.name} · ${p.done}`)),
      ),
    ),
    h('button', { class: 'movie-close', onclick: close }, '✕ Cerrar'),
  );
  document.body.append(overlay);
  document.addEventListener('keydown', onKey);

  const need = (k: number) => {
    if (cache.has(k) || loading.has(k)) return;
    loading.add(k);
    createImageBitmap(blobs[k]).then((bitmap) => {
      loading.delete(k);
      if (closed) bitmap.close();
      else cache.set(k, bitmap);
    });
  };

  const drawScaled = (img: ImageBitmap, scale: number) => {
    const w = FRAME_W * scale;
    const hh = FRAME_H * scale;
    ctx.drawImage(img, (FRAME_W - w) / 2, (FRAME_H - hh) / 2, w, hh);
  };

  const span = (n - 1) * perFrame;
  let t = 0;
  let last = performance.now();
  const loop = (now: number) => {
    if (closed) return;
    const k = Math.min(Math.floor(t / perFrame), n - 1);
    const wanted = new Set(Array.from({ length: 6 }, (_, i) => (k + i) % n));
    wanted.forEach(need);
    cache.forEach((bitmap, i) => {
      if (!wanted.has(i)) {
        bitmap.close();
        cache.delete(i);
      }
    });

    const a = cache.get(k);
    const b = k + 1 < n ? cache.get(k + 1) : undefined;
    if (a && (b || k >= n - 1)) {
      if (k >= n - 1) drawScaled(a, 1);
      else {
        const f = (t - k * perFrame) / perFrame;
        drawScaled(a, Math.pow(zoomStep, f));
        drawScaled(b!, Math.pow(zoomStep, f - 1));
      }
      t += now - last;
      if (t > span + HOLD_END_MS) t = 0;
    }
    last = now;
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}
