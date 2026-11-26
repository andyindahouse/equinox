import { FRAME_H, FRAME_W, frameQuality, type Difficulty } from '../compute/frames';
import { h } from '../ui/dom';

const fmt = (n: number) => {
  if (n >= 1e12) return `${(n / 1e12).toFixed(1)} billones`;
  if (n >= 1e9) return `${(n / 1e9).toFixed(0)} mil millones`;
  if (n >= 1e6) return `${(n / 1e6).toFixed(0)} millones`;
  return n.toLocaleString('es');
};

// Pantalla de apoyo para explicar en ~20 s por qué el render es caro, con las cifras de la configuración elegida.
export function showCostInfo(difficulty: Difficulty, totalFrames: number): void {
  const pixels = FRAME_W * FRAME_H;
  const samples = difficulty.ss * difficulty.ss;
  let maxIterSum = 0;
  for (let f = 0; f < totalFrames; f++) maxIterSum += frameQuality(f, totalFrames, difficulty).maxIter;
  const minIter = frameQuality(0, totalFrames, difficulty).maxIter;
  const maxIter = frameQuality(totalFrames - 1, totalFrames, difficulty).maxIter;
  const worst = pixels * samples * maxIterSum;

  const close = () => {
    overlay.remove();
    document.removeEventListener('keydown', onKey);
  };
  const onKey = (e: KeyboardEvent) => (e.key === 'Escape' || e.key.toLowerCase() === 'i') && close();

  const row = (n: string, label: string, note: string) => h('div', { class: 'cost-row' }, h('strong', {}, n), h('span', {}, label), h('span', { class: 'muted small' }, note));

  const overlay = h(
    'div',
    { class: 'cost-overlay', onclick: close },
    h(
      'div',
      { class: 'cost-card' },
      h('h2', {}, '¿Por qué cuesta tanto un fractal?'),
      h('p', { class: 'cost-formula' }, 'z ← z² + c'),
      h('p', { class: 'muted' }, 'Cada píxel repite esta operación hasta que el número "escapa" o se agota el límite. Los píxeles del borde del fractal casi nunca escapan: llegan al límite.'),
      h(
        'div',
        { class: 'cost-rows' },
        row(fmt(pixels), 'píxeles por fotograma', `${FRAME_W} × ${FRAME_H}`),
        row(`× ${samples}`, 'muestras por píxel', 'para suavizar los bordes'),
        row(`× ${fmt(minIter)}–${fmt(maxIter)}`, 'iteraciones máximas', 'más zoom, más iteraciones para ver detalle'),
        row(`× ${totalFrames}`, 'fotogramas', 'cada uno con más zoom que el anterior'),
      ),
      h('p', { class: 'cost-total' }, `Hasta ${fmt(worst)} de operaciones`),
      h(
        'p',
        { class: 'muted' },
        'Cada píxel es independiente: se puede repartir en trozos sin que los dispositivos hablen entre sí. Es el mismo patrón que el render 3D, las simulaciones de Monte Carlo o el cálculo de embeddings para IA.',
      ),
    ),
  );
  document.body.append(overlay);
  document.addEventListener('keydown', onKey);
}
