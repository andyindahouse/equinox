# 🌗 Equinox · Swarm Compute

Convierte los navegadores de la gente en un superordenador: abre un enlace y tu GPU ayuda a renderizar un fractal junto con el resto del enjambre. Sin instalar nada y sin servidores propios.

**Demo:** https://equinox-ed7.pages.dev

La demo publicada no tiene TURN. Funciona bien entre dispositivos en wifi, pero con datos móviles la conexión a menudo falla. Para activarlo, despliega tu copia con tu propia clave TURN (ver más abajo).

Más documentación: [ARCHITECTURE.md](ARCHITECTURE.md) (cómo funciona) y [DEMO.md](DEMO.md) (guion de la demo).

## Desarrollo

```bash
mise install
mise exec -- pnpm install
mise exec -- pnpm dev
```

Abre `http://localhost:5173`, pulsa "Crear enjambre" y abre el enlace en otra pestaña.

WebGPU y el portapapeles exigen HTTPS fuera de `localhost`. Para probar con móviles usa el despliegue.

## Despliegue (Cloudflare Pages)

```bash
mise exec -- pnpm exec wrangler login
mise exec -- pnpm exec wrangler pages project create equinox --production-branch master
mise exec -- pnpm run deploy
```

Secretos de TURN (Cloudflare → Realtime → TURN → crear clave). Después de añadirlos, vuelve a desplegar:

```bash
mise exec -- pnpm exec wrangler pages secret put TURN_KEY_ID --project-name equinox
mise exec -- pnpm exec wrangler pages secret put TURN_KEY_API_TOKEN --project-name equinox
```

Sin estos secretos la app funciona solo con STUN, lo que suele fallar con datos móviles. TURN es gratis hasta 1.000 GB al mes.

## Pruebas

- `mise exec -- node tests/smoke.mjs https://<tu-url>/ 3`
- Añade `?relay` a la URL (antes del `#`) para forzar que todo pase por TURN.
