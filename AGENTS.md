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
- `tests/`: pruebas de extremo a extremo con Playwright (`smoke`, `solo`, `swarm`, `local`, `load`).
- Parámetros de URL para pruebas: `?relay` (solo TURN), `?cpu`, `?fake=ms` (motor simulado), `?auto` (el worker empieza sin pulsar), `?max=N` (aforo del coordinador).
- `DEMO.md`: guion de 4:30, teclas, checklist y coste de TURN. `ARCHITECTURE.md`: arquitectura y respuestas a preguntas.
- `tests/demo.mjs`: ensaya el guion (2 nodos → Q → público → comparativa → película).

## Comandos

- `mise exec -- pnpm dev`: servidor local en `http://localhost:5173`.
- `mise exec -- pnpm build`: typecheck + build.
- `mise exec -- node tests/smoke.mjs [url] [workers]`: prueba de extremo a extremo.
- `mise exec -- node tests/swarm.mjs [url] [workers] [dificultad] [fotogramas]`: render completo con workers CPU; uno abandona a mitad.
- `mise exec -- node tests/load.mjs [url] [workers] [ms] [fotogramas]`: carga con motor simulado. Contra `pnpm preview`, no `pnpm dev`.
- `mise exec -- pnpm run deploy`: build y despliegue en Pages.

## Reglas

- Los mensajes entre coordinador y worker se definen solo en `src/net/protocol.ts`.
- Nunca pongas secretos en el código: van en secretos de Pages o en `.dev.vars` (ignorado por git).
- Valida con `pnpm build` y `tests/smoke.mjs` antes de cada commit.
