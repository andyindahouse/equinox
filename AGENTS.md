# AGENTS.md — Equinox

Prototipo de hackathon de un día. Prioriza que funcione en la demo sobre la perfección. Lee `PLAN.md` para el estado y las decisiones; actualízalo al cerrar cada bloque.

## Stack

- Node 24 y pnpm vía `mise.toml`. Ejecuta los comandos con `mise exec -- pnpm …`.
- Vite + TypeScript estricto, sin framework de UI (helper `h()` en `src/ui/dom.ts`).
- PeerJS (WebRTC DataChannel) en estrella; WebGPU/WGSL con alternativa en CPU.
- Cloudflare Pages + Pages Function `functions/api/turn.ts`.

## Estructura

- `src/net/`: protocolo, salas, ICE/TURN y apertura del peer.
- `src/compute/`: detección de dispositivo y cálculo (GPU/CPU).
- `src/coordinator/` y `src/worker/`: cada pantalla.
- `tests/smoke.mjs`: coordinador + N workers sin interfaz.

## Comandos

- `mise exec -- pnpm dev`: servidor local en `http://localhost:5173`.
- `mise exec -- pnpm build`: typecheck + build.
- `mise exec -- node tests/smoke.mjs [url] [workers]`: prueba de extremo a extremo.
- `mise exec -- pnpm run deploy`: build y despliegue en Pages.

## Reglas

- Los mensajes entre coordinador y worker se definen solo en `src/net/protocol.ts`.
- Nunca pongas secretos en el código: van en secretos de Pages o en `.dev.vars` (ignorado por git).
- Valida con `pnpm build` y `tests/smoke.mjs` antes de cada commit.
