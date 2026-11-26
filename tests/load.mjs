// Prueba de carga: 1 coordinador + N workers simulados (?fake=ms), sin gastar CPU en calcular.
// Mide si el coordinador, PeerJS y el planificador aguantan N conexiones.
// Uso: node tests/load.mjs [url] [workers] [ms por trozo] [fotogramas]
import { chromium } from 'playwright';

const base = process.argv[2] ?? 'http://localhost:5173/';
const workers = Number(process.argv[3] ?? 25);
const fakeMs = process.argv[4] ?? '150';
const frames = process.argv[5] ?? '30';
const room = `load-${Math.random().toString(36).slice(2, 7)}`;
const sep = base.includes('?') ? '&' : '?';

const browser = await chromium.launch();
const coord = await browser.newPage({ viewport: { width: 1500, height: 1000 } });
coord.on('pageerror', (e) => console.error('[coord] pageerror', e.message));
await coord.goto(`${base}#host=${room}`);
await coord.getByText('En línea').waitFor({ timeout: 20000 });

const t0 = Date.now();
// En tandas de 10, cada tanda en su propio navegador: muchas pestañas en un solo Chromium de prueba lo saturan a él, no a la app.
const pages = [];
const browsers = [browser];
coord.on('console', (m) => m.text().includes('baja') && console.log('  ', m.text()));
for (let start = 0; start < workers; start += 10) {
  const wb = await chromium.launch();
  browsers.push(wb);
  const batch = await Promise.all(
    Array.from({ length: Math.min(10, workers - start) }, async (_, k) => {
      const i = start + k;
      const p = await (await wb.newContext()).newPage();
      p.on('pageerror', (e) => console.error(`[w${i}] pageerror`, e.message));
      await p.goto(`${base}${sep}auto&fake=${fakeMs}#join=${room}`, { timeout: 60000 });
      return p;
    }),
  );
  pages.push(...batch);
}
await coord.waitForFunction((n) => [...document.querySelectorAll('.nodes li')].filter((li) => li.textContent.includes('trozos')).length === n, workers, { timeout: 60000, polling: 1000 }).catch(async (e) => { console.log('estado:', await coord.evaluate(() => ({ li: document.querySelectorAll('.nodes li').length, ready: [...document.querySelectorAll('.nodes li')].filter((l) => l.textContent.includes('trozos')).length, html: document.querySelector('.nodes li')?.textContent }))); throw e; });
console.log(`${workers} workers listos en ${((Date.now() - t0) / 1000).toFixed(1)} s`);

const ideal = (workers * 1000) / Number(fakeMs);
await coord.selectOption('select >> nth=1', frames);
const t1 = Date.now();
await coord.click('button.primary');

// Muestrear el ritmo del coordinador mientras renderiza.
const samples = [];
const sampler = setInterval(async () => {
  const s = await coord.locator('.stat').allTextContents().catch(() => []);
  if (s.length) samples.push(s.join(' | '));
}, 5000);

await coord.getByText('▶ Repetir').waitFor({ timeout: 900000 });
clearInterval(sampler);
samples.slice(-3).forEach((s) => console.log('  ', s));
const stats = await coord.locator('.stat').allTextContents();
const tps = Number.parseFloat(stats[2]);
console.log('final:', stats.join(' | '));
console.log(`ideal ${ideal.toFixed(0)} trozos/s · real ${tps.toFixed(0)} · eficiencia ${((tps / ideal) * 100).toFixed(0)} % · ${((Date.now() - t1) / 1000).toFixed(1)} s`);

// El coordinador sigue fluido: tiempo de una tarea trivial en su hilo principal.
const lag = await coord.evaluate(() => new Promise((r) => { const t = performance.now(); setTimeout(() => r(performance.now() - t), 0); }));
console.log(`latencia del hilo principal del coordinador: ${lag.toFixed(1)} ms`);
await coord.screenshot({ path: 'tests/out-load.png' });
await Promise.all(browsers.map((b) => b.close()));
