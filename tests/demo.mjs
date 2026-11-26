// Ensayo del guion: 2 nodos propios → pausa + QR → entra el público → comparativa → película.
// Uso: node tests/demo.mjs [url] [público] [ms por trozo]
import { chromium } from 'playwright';

const base = process.argv[2] ?? 'http://localhost:4173/';
const crowd = Number(process.argv[3] ?? 6);
const fakeMs = process.argv[4] ?? '200';
const room = `demo-${Math.random().toString(36).slice(2, 7)}`;
const sep = base.includes('?') ? '&' : '?';
const shot = (p, name) => p.screenshot({ path: `tests/out-demo-${name}.png` });

const browser = await chromium.launch();
const coord = await browser.newPage({ viewport: { width: 1500, height: 1000 } });
coord.on('pageerror', (e) => console.error('[coord] pageerror', e.message));
await coord.goto(`${base}#host=${room}`);
await coord.getByText('En línea').waitFor({ timeout: 20000 });
if (await coord.locator('#public-card').isVisible()) throw new Error('el QR no debería verse al inicio');

const join = async () => {
  const p = await (await browser.newContext()).newPage();
  await p.goto(`${base}${sep}auto&fake=${fakeMs}#join=${room}`);
  return p;
};
await join();
await join();
await coord.waitForFunction(() => document.querySelector('.stat strong')?.textContent === '2', null, { timeout: 30000 });
await coord.waitForTimeout(2000);

await coord.selectOption('select >> nth=1', '30');
await coord.keyboard.press('Space');
await coord.waitForTimeout(12000);
console.log('fase 1 (2 nodos):', (await coord.locator('.stat').allTextContents()).slice(0, 4).join(' | '));

await coord.keyboard.press('i');
await coord.waitForTimeout(500);
await shot(coord, 'cost');
await coord.keyboard.press('Escape');

await coord.keyboard.press('q');
await coord.waitForTimeout(500);
for (let i = 0; i < crowd; i++) await join();
await coord.waitForFunction((n) => document.querySelector('.stat strong')?.textContent === String(n), crowd + 2, { timeout: 60000 });
await shot(coord, 'qr');
await coord.keyboard.press('Escape');
console.log('comparativa en pausa:', (await coord.locator('.compare').textContent()).replace(/\s+/g, ' '));

await coord.keyboard.press('Space');
await coord.waitForTimeout(12000);
console.log('fase 2 (público):', (await coord.locator('.compare').textContent()).replace(/\s+/g, ' '));
await shot(coord, 'compare');

await coord.keyboard.press('m');
await coord.locator('.movie-credits h2').waitFor();
console.log('película a mitad:', await coord.locator('.movie-credits h2').textContent(), '·', await coord.locator('.movie-credits p').textContent());
await coord.waitForTimeout(2000);
await shot(coord, 'movie');
await browser.close();
console.log('OK');
