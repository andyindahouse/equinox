// Prueba rápida: 1 coordinador + N workers sin interfaz contra una URL (local o desplegada).
// Uso: node tests/smoke.mjs [url] [workers]
import { chromium } from 'playwright';

const base = process.argv[2] ?? 'http://localhost:5173/';
const workers = Number(process.argv[3] ?? 3);
const room = `smoke-${Math.random().toString(36).slice(2, 7)}`;

const browser = await chromium.launch();
const coordCtx = await browser.newContext({ permissions: ['clipboard-read', 'clipboard-write'] });
const coord = await coordCtx.newPage();
coord.on('pageerror', (e) => console.error('[coord] pageerror', e.message));
await coord.goto(`${base}#host=${room}`);
await coord.getByText('En línea').waitFor({ timeout: 20000 });
console.log('coordinador en línea:', await coord.locator('.pill').textContent());

const pages = [];
for (let i = 0; i < workers; i++) {
  const ctx = await browser.newContext();
  const p = await ctx.newPage();
  p.on('pageerror', (e) => console.error(`[w${i}] pageerror`, e.message));
  await p.goto(`${base}#join=${room}`);
  pages.push(p);
}
for (const [i, p] of pages.entries()) {
  await p.getByText('Conectado').waitFor({ timeout: 30000 });
  console.log(`w${i}:`, await p.locator('.pill').textContent(), '|', await p.locator('.card p.muted').first().textContent());
}

await coord.waitForFunction((n) => document.querySelectorAll('.nodes li').length === n, workers, { timeout: 15000 });
console.log('nodos en coordinador:', await coord.locator('.stat strong').first().textContent());

// Un worker se va: el coordinador debe quitarlo.
await pages[0].context().close();
await coord.waitForFunction((n) => document.querySelectorAll('.nodes li').length === n, workers - 1, { timeout: 15000 });
console.log('tras cerrar w0:', await coord.locator('.stat strong').first().textContent());

await browser.close();
console.log('OK');
