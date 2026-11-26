// Render completo: 1 coordinador + N workers sin interfaz. Un worker abandona a mitad.
// Uso: node tests/swarm.mjs [url] [workers] [dificultad] [fotogramas] [--gpu]
import { chromium } from 'playwright';

const base = process.argv[2] ?? 'http://localhost:5173/';
const workers = Number(process.argv[3] ?? 3);
const difficulty = process.argv[4] ?? 'baja';
const frames = process.argv[5] ?? '30';
const gpu = process.argv.includes('--gpu');
const room = `swarm-${Math.random().toString(36).slice(2, 7)}`;
const sep = base.includes('?') ? '&' : '?';

const browser = await chromium.launch({ args: gpu ? ['--enable-unsafe-webgpu', '--use-angle=metal'] : [] });
const coord = await (await browser.newContext({ viewport: { width: 1500, height: 1000 } })).newPage();
coord.on('pageerror', (e) => console.error('[coord] pageerror', e.message));
coord.on('console', (m) => ['error', 'warning'].includes(m.type()) && console.error('[coord]', m.text()));
await coord.goto(`${base}#host=${room}`);
await coord.getByText('En línea').waitFor({ timeout: 20000 });

const pages = [];
for (let i = 0; i < workers; i++) {
  const p = await (await browser.newContext()).newPage();
  p.on('pageerror', (e) => console.error(`[w${i}] pageerror`, e.message));
  await p.goto(`${base}${sep}auto${gpu ? '' : '&cpu'}#join=${room}`);
  pages.push(p);
}
await coord.waitForFunction((n) => [...document.querySelectorAll('.nodes li')].filter((li) => li.textContent.includes('trozos')).length === n, workers, { timeout: 60000 });
console.log(`${workers} workers listos`);

await coord.selectOption('select >> nth=0', difficulty);
await coord.selectOption('select >> nth=1', frames);
const t0 = Date.now();
await coord.click('button.primary');

// A mitad, un worker se va sin avisar: sus trozos deben reasignarse.
await coord.waitForFunction((f) => document.querySelector('.stats')?.textContent?.includes(`${Math.floor(f / 2)} / ${f}`), Number(frames), { timeout: 300000 });
await pages[0].context().close();
console.log(`w0 cerrado a mitad (${((Date.now() - t0) / 1000).toFixed(1)} s)`);

await coord.getByText('▶ Repetir').waitFor({ timeout: 600000 });
const stats = await coord.locator('.stat').allTextContents();
console.log('stats:', stats.join(' | '));
console.log('nodos:', (await coord.locator('.nodes li').allTextContents()).join(' || '));
await coord.locator('.canvas-wrap').screenshot({ path: 'tests/out-swarm.png' });
await coord.screenshot({ path: 'tests/out-coord.png' });
await coord.waitForTimeout(1500);
await coord.click('text=Ver la película');
await coord.locator('.movie-credits h2').waitFor();
console.log('película:', await coord.locator('.movie-credits h2').textContent());
await coord.waitForTimeout(4000);
await coord.screenshot({ path: 'tests/out-movie.png' });
await browser.close();
console.log(`OK en ${((Date.now() - t0) / 1000).toFixed(1)} s`);
