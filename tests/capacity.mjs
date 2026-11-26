// Aforo: con ?max=N, los workers que sobran ven "lleno" y el resto renderiza con normalidad.
// Uso: node tests/capacity.mjs [url] [max] [workers]
import { chromium } from 'playwright';

const base = process.argv[2] ?? 'http://localhost:4173/';
const max = Number(process.argv[3] ?? 5);
const workers = Number(process.argv[4] ?? 8);
const room = `cap-${Math.random().toString(36).slice(2, 7)}`;
const sep = base.includes('?') ? '&' : '?';

const browser = await chromium.launch();
const coord = await browser.newPage({ viewport: { width: 1500, height: 1000 } });
coord.on('pageerror', (e) => console.error('[coord] pageerror', e.message));
await coord.goto(`${base}${sep}max=${max}#host=${room}`);
await coord.getByText('En línea').waitFor({ timeout: 20000 });
await coord.screenshot({ path: 'tests/out-qr-coord.png' });

const pages = [];
for (let i = 0; i < workers; i++) {
  const p = await (await browser.newContext()).newPage();
  await p.goto(`${base}${sep}auto&fake=100#join=${room}`);
  pages.push(p);
}
await coord.waitForTimeout(8000);
const states = await Promise.all(pages.map((p) => p.locator('.pill').textContent()));
const full = states.filter((s) => s.includes('lleno')).length;
console.log(`conectados en coordinador: ${await coord.locator('.stat strong').first().textContent()} · workers que ven "lleno": ${full}`);
console.log(await coord.locator('.card p.muted.small').last().textContent());
if (full !== workers - max) throw new Error(`esperaba ${workers - max} en espera`);

// Al irse uno, uno de los que esperan entra.
await pages.find((_, i) => !states[i].includes('lleno')).context().close();
await coord.waitForFunction((m) => document.querySelector('.stat strong')?.textContent === String(m), max, { timeout: 60000 });
console.log('hueco liberado y ocupado por uno en espera: OK');

await coord.click('text=QR grande');
await coord.screenshot({ path: 'tests/out-qr-big.png' });
await browser.close();
console.log('OK');
