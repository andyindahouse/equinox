import { defineConfig } from 'vite';

export default defineConfig({
  build: { target: 'es2022' },
  // allowedHosts: permite el túnel temporal de cloudflared para probar con móviles.
  server: { port: 5173, allowedHosts: ['.trycloudflare.com'] },
});
