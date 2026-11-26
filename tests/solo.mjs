// Banco de pruebas: renderiza un fotograma con un nodo y guarda captura.
// Uso: node tests/solo.mjs [url] [dificultad] [frame] [--cpu]
import { chromium } from 'playwright';

const base = process.argv[2] ?? 'http://localhost:5173/';
const difficulty = process.argv[3] ?? 'media';
const frame = process.argv[4] ?? '0';
const cpu = process.argv.includes('--cpu');
const url = `${base}${cpu ? '?cpu' : ''}#solo`;

const browser = await chromium.launch({
  channel: 'chromium',
  args: ['--enable-unsafe-webgpu', '--enable-features=Vulkan', '--use-angle=metal'],
});
const page = await browser.newPage({ viewport: { width: 1400, height: 1100 } });
page.on('pageerror', (e) => console.error('pageerror', e.message));
page.on('console', (m) => m.type() === 'error' && console.error('console', m.text()));
await page.goto(url);
await page.getByText('Prueba de velocidad').waitFor({ timeout: 60000 });
await page.selectOption('select', difficulty);
await page.fill('input[type=number]', frame);
await page.click('button.primary');
await page.getByText(`Fotograma ${frame}`).waitFor({ timeout: 300000 });
console.log(await page.locator('.log').textContent());
await page.locator('canvas').screenshot({ path: `tests/out-solo-${cpu ? 'cpu' : 'gpu'}-${difficulty}-${frame}.png` });
await browser.close();
