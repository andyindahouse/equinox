// Solo el coordinador con "Calcular también aquí": mide el rendimiento del nodo local.
// Uso: node tests/local.mjs [url] [dificultad] [fotogramas]
import { chromium } from 'playwright';

const base = process.argv[2] ?? 'http://localhost:5173/';
const difficulty = process.argv[3] ?? 'media';
const frames = process.argv[4] ?? '30';
const room = `local-${Math.random().toString(36).slice(2, 7)}`;

const browser = await chromium.launch({ args: ['--enable-unsafe-webgpu', '--use-angle=metal'] });
const coord = await browser.newPage({ viewport: { width: 1500, height: 1000 } });
coord.on('pageerror', (e) => console.error('pageerror', e.message));
coord.on('console', (m) => console.log('[console]', m.text()));
await coord.goto(`${base}#host=${room}`);
await coord.getByText('En línea').waitFor({ timeout: 20000 });
await coord.check('text=Calcular también aquí');
await coord.waitForFunction(() => document.querySelector('.nodes')?.textContent?.includes('trozos'), null, { timeout: 30000 });
await coord.selectOption('select >> nth=0', difficulty);
await coord.selectOption('select >> nth=1', frames);
await coord.click('button.primary');
await coord.getByText('▶ Repetir').waitFor({ timeout: 600000 });
console.log((await coord.locator('.stat').allTextContents()).join(' | '));
console.log((await coord.locator('.nodes li').allTextContents()).join(' || '));
await browser.close();
