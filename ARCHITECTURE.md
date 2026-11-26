# Equinox · Arquitectura

## En una frase

Una web estática donde un navegador (el **coordinador**) reparte trozos de un cálculo entre otros navegadores (los **workers**), que los calculan con su GPU o CPU y devuelven el resultado por una conexión directa entre navegadores (WebRTC).

## Piezas

```
                    ┌─────────────────────────────┐
                    │  Cloudflare Pages           │  Web estática (HTML/JS)
                    │  + función /api/turn        │  + credenciales TURN temporales
                    └─────────────────────────────┘
                                 │ descarga la app
            ┌────────────────────┼───────────────────────┐
            ▼                    ▼                       ▼
   ┌─────────────────┐   ┌──────────────┐        ┌──────────────┐
   │  COORDINADOR    │   │  WORKER 1    │  ...   │  WORKER N    │
   │  (mi portátil)  │   │  (móvil)     │        │  (portátil)  │
   │  planificador   │   │  WebGPU/CPU  │        │  WebGPU/CPU  │
   │  mosaico, stats │   └──────┬───────┘        └──────┬───────┘
   └────────┬────────┘          │                       │
            │◄──────── WebRTC DataChannel (estrella) ───┘
            │
   Primer contacto: servidor público de PeerJS (solo intercambia "cómo conectarnos")
   Si la red no deja conectar directo: TURN de Cloudflare reenvía el tráfico
```

| Pieza | Qué es | Para qué |
|---|---|---|
| Cloudflare Pages | Hosting estático | Sirve la app por HTTPS (WebGPU lo exige) |
| `/api/turn` | Función de Cloudflare de ~15 líneas | Da credenciales TURN de 6 h sin exponer la clave |
| PeerJS | Librería WebRTC + servidor público de señalización | Que dos navegadores se encuentren y negocien la conexión |
| WebRTC DataChannel | Canal de datos directo entre navegadores | Tareas y resultados, sin pasar por servidores propios |
| STUN (Cloudflare) | Servicio gratuito | Que cada navegador descubra su IP pública |
| TURN (Cloudflare) | Relé de tráfico | Cuando la conexión directa es imposible (redes móviles, CGNAT) |
| WebGPU + WGSL | Cálculo en la GPU desde el navegador | El motor rápido |
| Web Workers | Hilos de CPU | Motor de reserva sin WebGPU (iPhone antes de iOS 26) |

## Flujo de una sesión

1. **Crear sala.** El coordinador genera un código (`lince-azul-42`) y se registra en el servidor de PeerJS con el identificador `equinox-v1-lince-azul-42`.
2. **Unirse.** El worker abre `…/#join=lince-azul-42`. La sala va detrás del `#`, que el navegador nunca envía a ningún servidor.
3. **Conectar.** PeerJS intercambia las ofertas WebRTC. Los navegadores prueban conexión directa (STUN). Si falla, usan TURN. Desde ahí, PeerJS ya no participa.
4. **Presentarse.** El worker envía `hello` (nombre, emoji, dispositivo). Al pulsar "Aportar", crea su motor (GPU o CPU), mide su velocidad y envía `ready`.
5. **Trabajar.** El coordinador envía `task` (un trozo de 64×64 píxeles de un fotograma). El worker lo calcula, lo comprime en JPEG y devuelve `result`.
6. **Componer.** El coordinador pinta el trozo en el mosaico. Cuando un fotograma tiene sus 240 trozos, pasa al siguiente con más zoom.
7. **Latido.** El worker envía `hb` cada 2 s. Si deja de llegar, el coordinador lo da de baja y reparte su trabajo.

## El planificador (la pieza clave)

- **Por petición, no por reparto fijo.** Cada worker tiene una pequeña cola. Cuando entrega un trozo, recibe otro. Los rápidos hacen más y nadie espera al lento.
- **Cola adaptativa.** Cada worker tiene en cola el trabajo de unos 800 ms según su velocidad real medida (entre 2 y 32 trozos). Así la latencia de red (100–150 ms en datos móviles) no lo deja parado.
- **Plazos.** Cada trozo asignado tiene un tiempo máximo (como mínimo 8 s). Si vence, vuelve a la cola y ese worker deja de recibir trabajo hasta que entregue algo.
- **Recta final.** Cuando ya no quedan trozos pendientes, un worker ocioso duplica el trozo más atrasado. Gana el primero que entregue y al otro se le cancela.
- **Orden.** Se calcula del centro hacia fuera (el punto de zoom) y con hasta 2 fotogramas por delante, más con muchos nodos.

## Robustez

| Situación | Qué pasa |
|---|---|
| Un móvil cierra la pestaña | Su conexión se cierra: baja inmediata y sus trozos vuelven a la cola |
| Un móvil bloquea la pantalla | La pestaña pasa a segundo plano: se pausa, devuelve su trabajo y sigue al volver |
| Un móvil se queda sin red | Sin latido 10 s (30 s si WebRTC sigue conectado): baja y reasignación |
| Cae el servidor de PeerJS | Las conexiones ya abiertas siguen. Solo impide que entre gente nueva |
| Se llena el aforo | Los que sobran ven "lleno" y reintentan cada 20–40 s |
| La GPU tarda demasiado | El cálculo se trocea en varios envíos cortos para que el sistema no lo aborte |

## Cifras medidas

| Dispositivo | Motor | Fotograma 75 en "media" |
|---|---|---|
| Mac | GPU (Metal) | 0,40 s |
| Android | GPU (ARM Valhall) | 5,8 s |
| Mac | CPU, 7 hilos | 8,3 s |
| iPhone | CPU, 3 hilos | 17 s |

- Escala: 80 nodos simulados al ritmo de un móvil, 99 % de eficiencia (×78).
- Tráfico: unos 1,5 KB por trozo en JPEG; 11 MB para 30 fotogramas.

## Preguntas probables

**¿Es realmente P2P si hay un coordinador?**
Es P2P en el transporte: los datos van de navegador a navegador, sin servidores propios. La topología es en estrella porque una malla de todos con todos no escala (con 30 nodos serían 435 conexiones). El coordinador puede ser cualquier navegador.

**¿Qué servidores hay entonces?**
Tres, ninguno propio y ninguno puede leer los datos del cálculo: Cloudflare Pages (sirve la web), el servidor de PeerJS (solo presenta a los navegadores) y TURN (solo cuando la conexión directa falla). WebRTC cifra el canal de extremo a extremo con DTLS, así que TURN reenvía paquetes que no puede leer.

**¿Por qué no todos conectan directo?**
Las operadoras móviles comparten una IP pública entre muchos clientes (CGNAT) y eso impide recibir conexiones directas. TURN es un relé que lo soluciona.

**¿Y si alguien devuelve resultados falsos?**
En esta versión no se verifica. La solución estándar es recalcular un 5–10 % de los trozos en otro nodo y comparar el hash (el cálculo es determinista). Los nodos que no coinciden se expulsan.

**¿Es seguro para quien participa?**
El navegador ejecuta el cálculo dentro de su sandbox. No se accede a ficheros ni se guarda nada. Hay consentimiento explícito ("Aportar mi dispositivo") y botón de parar. La pantalla se mantiene encendida mientras calcula (Wake Lock).

**¿Por qué fractales?**
Son el ejemplo ideal: mucho cálculo, pocos datos, cada píxel independiente y resultado visual. Lo que se reparte es cualquier trabajo con esas propiedades.

**¿Sirve para entrenar IA?**
No para entrenar modelos grandes: los nodos tendrían que intercambiar gradientes constantemente y el tráfico lo hace inviable. Sí para trabajos que se trocean: inferencia por lotes, embeddings, búsqueda de hiperparámetros, render, simulaciones de Monte Carlo.

**¿Por qué el ×N no es igual al número de nodos?**
Porque los dispositivos son muy distintos (la GPU de un portátil puede valer por 40 iPhones con CPU) y por la latencia de red. En la comparación de la demo, el ×N compara con la velocidad de mis 2 móviles.

**¿Cuántas personas aguanta?**
Aforo de 80 por defecto, probado con 80. El límite duro de Chrome son 500 conexiones WebRTC por página. Para miles haría falta un árbol de coordinadores.

**¿Cuánto cuesta?**
Nada en la práctica. Pages es gratis y TURN tiene 1.000 GB/mes gratis; una demo usa como mucho 0,2 GB.

**¿Por qué el zoom no llega más profundo?**
La GPU calcula en `float32`, que se queda sin precisión hacia 10⁴ aumentos. Ir más allá exige técnicas de precisión extendida.

**¿Qué haría falta para producción?**
Verificación de resultados, servidor de señalización propio, coordinadores en árbol para miles de nodos, cifrado o troceo de datos sensibles y un mercado o sistema de incentivos para quien aporta cómputo.
