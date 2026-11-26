import { benchmark, createEngine } from '../compute/engine';
import { DIFFICULTIES, FRAME_H, FRAME_W, frameQuality, frameTiles, frameView } from '../compute/frames';
import { h, mount } from './dom';

// Banco de pruebas local: un nodo renderiza fotogramas completos. Sirve para ajustar la dificultad.
export async function renderSolo(): Promise<void> {
  const canvas = h('canvas', { width: String(FRAME_W), height: String(FRAME_H), class: 'frame' });
  const ctx = canvas.getContext('2d')!;
  const log = h('pre', { class: 'log' }, '');
  const difficulty = h('select', {}, ...Object.keys(DIFFICULTIES).map((k) => h('option', { value: k }, k)));
  difficulty.value = 'media';
  const frame = h('input', { type: 'number', value: '0', min: '0', max: '149', style: 'max-width:6rem' });
  const go = h('button', { class: 'primary' }, 'Renderizar');
  const write = (line: string) => (log.textContent += `${line}\n`);

  mount(
    h(
      'main',
      { class: 'coord' },
      h('h1', {}, '🌗 Banco de pruebas (un nodo)'),
      h('div', { class: 'row' }, difficulty, frame, go),
      canvas,
      log,
    ),
  );

  write('Creando motor…');
  const engine = await createEngine();
  write(`Motor: ${engine.label}`);
  const bench = await benchmark(engine);
  write(`Prueba de velocidad: ${bench.score.toFixed(0)} (${bench.ms.toFixed(1)} ms por trozo de prueba)`);

  go.addEventListener('click', async () => {
    go.disabled = true;
    const quality = frameQuality(Number(frame.value), 150, DIFFICULTIES[difficulty.value]);
    const view = frameView(Number(frame.value), 150);
    const tiles = frameTiles(view, quality);
    const t0 = performance.now();
    let slowest = 0;
    for (const tile of tiles) {
      const t = performance.now();
      const px = await engine.render(tile);
      slowest = Math.max(slowest, performance.now() - t);
      ctx.putImageData(new ImageData(px, tile.w, tile.h), tile.x, tile.y);
    }
    const ms = performance.now() - t0;
    write(`Fotograma ${frame.value} · ${difficulty.value} · ${quality.maxIter} iter · ss ${quality.ss} · ${tiles.length} trozos · ${(ms / 1000).toFixed(2)} s · trozo más lento ${slowest.toFixed(0)} ms`);
    go.disabled = false;
  });
}
