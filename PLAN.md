# Equinox · Swarm Compute — plan del MVP

Hackathon Equinox, un día, equipo de dos (persona + agente).

## Idea

El navegador de quien crea la sala es el **coordinador**. Quien abre el enlace se convierte en **worker**: calcula trozos de un fractal de Mandelbrot con su GPU (WebGPU) o CPU y los devuelve por WebRTC. La imagen y el zoom animado se aceleran cuantos más nodos se unen.

Pitch: "cómputo de IA soberano y distribuido", una gigafactoría ciudadana con lo que la gente lleva en el bolsillo.

## Decisiones

- Web estática en Cloudflare Pages. Sin backend propio salvo la Pages Function `/api/turn`.
- Topología en estrella con **PeerJS**: el id del coordinador es `equinox-v1-<sala>`. Trystero se descartó porque crea una malla de todos con todos.
- Señalización: servidor público de PeerJS. Plan B: servidor PeerJS propio.
- TURN de Cloudflare, imprescindible porque los workers usan datos móviles (CGNAT).
- Rutas por fragmento: `#host=<sala>` (coordinador) y `#join=<sala>` (worker). `?relay` fuerza TURN.
- Vite + TypeScript sin framework. Coloreado en el coordinador; el worker devuelve iteraciones `Uint16`.
- Dificultad ajustable (iteraciones y supersampling) para que el coordinador solo tarde 5–10 s por fotograma.
- Zoom limitado a ~10⁴ por la precisión de `float32`.

## Bloques

| Bloque | Entregable | Estado |
|---|---|---|
| H1 | Esqueleto, PeerJS en estrella, "Copiar enlace", lista de nodos, detección GPU/CPU, `/api/turn`, prueba con Playwright | ✅ desplegado en https://equinox-ed7.pages.dev con TURN · ⏳ prueba con móviles |
| H2 | Shader WGSL de Mandelbrot por trozos, versión CPU, prueba de velocidad, fotograma completo con un nodo | ✅ |
| H3 | Protocolo de tareas, reparto por petición, reasignación por plazo, mosaico con colores. **Primera demo** | ✅ validado con iPhone + Android por TURN (30 fotogramas en 47 s) |
| H4 | Zoom animado, contadores, ×N, película final | ✅ |
| H5 | Wake Lock, Playwright con 20–30 workers, ajuste de dificultad, prueba solo TURN | ⏳ |
| H6 | Margen, ensayo y pitch | ⏳ |
| Extra | Verificación por recálculo y nodo tramposo, QR, embeddings con transformers.js | — |

Punto de corte: si tras H3 no funciona con los móviles en datos, se para todo hasta arreglar la red.

## Mediciones (fotograma 75, media)

| Dispositivo | Motor | Tiempo |
|---|---|---|
| Mac | GPU apple metal-3 | 0,40 s |
| Android | GPU arm valhall | 5,83 s |
| Mac | CPU 7 hilos | 8,31 s |
| iPhone | CPU 3 hilos | 17,0 s |

- El benchmark de trozo pequeño no predice el rendimiento real en GPU móvil: el planificador usa el tiempo medio real por trozo.
- El coordinador no calcula por defecto (casilla "Calcular también aquí"): su GPU eclipsaría a los móviles.
- ×N = trozos del enjambre ÷ trozos de su mejor nodo en la misma ventana: no depende de ninguna referencia externa.
- En dificultad baja la CPU del iPhone (10 ms/trozo) supera a la GPU del Android (22 ms): domina el coste fijo por trozo. Para la demo, media o superior.
- Los trozos viajan en JPEG (~3–5 KB) para no saturar al coordinador.

## Dispositivos de prueba

- Portátil (coordinador) en wifi de casa.
- iPhone con datos (WebGPU solo con iOS 26+; si no, CPU).
- Android con datos (Chrome 121+ con WebGPU).
