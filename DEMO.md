# Equinox · Guion de la demo

## Pitch (3 minutos)

### 0:00 · El problema (20 s)

"Para entrenar o ejecutar IA hacen falta GPU, y hoy las tienen unos pocos centros de datos. Mientras tanto, en esta llamada hay cientos de portátiles y móviles con GPU que ahora mismo no están haciendo nada."

### 0:20 · La propuesta (20 s)

"Equinox convierte esos dispositivos en un único superordenador. Sin instalar nada y sin servidores propios: abres un enlace y tu navegador empieza a calcular, de navegador a navegador."

### 0:40 · Demo en directo (90 s)

1. Comparte la pantalla del coordinador. Pulsa **QR grande**.
2. "Escaneadlo con el móvil y pulsad **Aportar mi dispositivo**."
3. Mientras entran, cierra el QR y señala la lista de nodos: GPU o CPU, conexión directa o por TURN.
4. Pulsa **▶ Empezar**. "Cada recuadro de color que aparece lo ha calculado el móvil de uno de vosotros."
5. Marca **Ver quién pinta** unos segundos.
6. Señala el contador **×N**: "El enjambre va N veces más rápido que el más rápido de vosotros solo."
7. Al terminar, **🎬 Ver la película**: "Renderizado por N personas en X segundos."

### 2:10 · Cómo funciona (20 s)

"El coordinador reparte trozos de trabajo. Cada navegador los calcula con su GPU usando WebGPU, o con la CPU si no tiene, y devuelve el resultado por WebRTC. Si alguien se va, sus trozos pasan a otro. Los dispositivos rápidos piden más trabajo."

### 2:30 · Por qué importa (30 s)

"Hoy es un fractal. El mismo patrón sirve para cualquier trabajo fácil de partir en trozos: render 3D, simulaciones, inferencia de modelos pequeños, embeddings. Cómputo de IA soberano y distribuido: una gigafactoría ciudadana con lo que ya llevamos en el bolsillo."

Si preguntan por los límites: no sirve para entrenar modelos grandes (demasiado tráfico entre nodos), y en producción haría falta verificar los resultados de nodos desconocidos (recalcular una muestra y comparar).

## Lista de comprobación

### La víspera

- [ ] Ensayo completo con el iPhone y el Android usando datos móviles.
- [ ] Comprobar en el dashboard de Cloudflare que TURN tiene tráfico y que la cuenta no tiene alertas.
- [ ] Decidir cuántos fotogramas usar (ver la tabla de abajo).

### 15 minutos antes

- [ ] Portátil con cable o wifi buena, enchufado y con las notificaciones silenciadas.
- [ ] Chrome actualizado. Abrir https://equinox-ed7.pages.dev → **Crear enjambre**. Dejar la pestaña abierta.
- [ ] Unir los 2 móviles propios: así nunca empieza con 0 nodos.
- [ ] Dificultad **media**. **"Calcular también aquí"** sin marcar.
- [ ] En Teams, compartir **solo la ventana del navegador**, no el escritorio.
- [ ] Tener en el chat de Teams el enlace de la sala ya copiado, por si alguien no puede escanear.

### Fotogramas según el público

| Nodos conectados | Fotogramas | Duración aproximada en "media" |
|---|---|---|
| 2–5 | 30 | 1–2 min |
| 10–30 | 60 | 1 min |
| 30–80 | 90 o 150 | 1–2 min |

Si va lento, pulsa **⏸ Pausar** y cambia los fotogramas: el render vuelve a empezar desde 0.

### Plan B

- **No entra nadie o la red falla:** marca **"Calcular también aquí"** (el portátil calcula con su GPU y la demo sigue) y enseña los 2 móviles propios.
- **"La sala no existe"** en los móviles: la pestaña del coordinador se ha recargado o se ha caído. Crea una sala nueva y vuelve a mostrar el QR.
- **"Esa sala ya tiene coordinador":** hay otra pestaña con la misma sala abierta. Ciérrala o crea una sala nueva.
- **Un iPhone sale como CPU:** es lo esperado (Safari activa WebGPU de serie solo desde iOS 26). Aporta igualmente.
- **"El enjambre está lleno":** se ha alcanzado el aforo. Los que esperan entran solos cuando alguien se va.

## Si se conectan muchas personas (400 en Teams)

- **Aforo de 80 nodos por defecto.** A partir de ahí, los móviles muestran "El enjambre está lleno" y vuelven a intentarlo cada 20–40 s. Se cambia con `?max=N` en la URL del coordinador.
- **Probado con 80 nodos simulados** al ritmo de un móvil: 99 % de eficiencia, ×78, sin bajas y el coordinador sin bloqueos.
- **No subir de ~150 sin probar antes.** El límite duro de Chrome son 500 conexiones WebRTC por página, y cada nodo consume memoria y CPU del portátil.
- **Señalización:** se usa el servidor público gratuito de PeerJS, sin garantías. Con cientos de conexiones a la vez podría limitar. Plan B: servidor PeerJS propio.
- **Experiencia:** con 80 nodos el render de 150 fotogramas dura poco más de un minuto. Con más gente no va más rápido, porque el aforo limita.

## Coste de TURN (Cloudflare Realtime)

- **Gratis hasta 1.000 GB al mes** de tráfico saliente de Cloudflare hacia los clientes. Después, 0,05 $/GB. El tráfico entrante es gratis y STUN es gratis e ilimitado.
- **Medido:** un render de 30 fotogramas en "media" mueve 11 MB de imagen hacia el coordinador. Una demo de 150 fotogramas, unos 55 MB; aunque todo pasara por TURN y con el doble de margen por cabeceras, unos 0,2 GB.
- **Hacen falta miles de demos para llegar al límite gratuito.**
- **Si la cuenta no tiene método de pago,** no hay cargo posible. **Si lo tiene,** Cloudflare factura el exceso sin cortar el servicio: los límites de gasto que bloquean solo existen para Workers y Durable Objects, no para TURN.
- **Dónde mirarlo en el dashboard:**
  - Coste: **Manage Account → Billing → Billable Usage**. Gráfico de coste diario por producto y tabla con uso total, uso facturable (por encima de lo gratuito) y coste. Solo para cuentas de pago por uso.
  - Alerta: en esa misma página, **Set Budget Alert** con un umbral en dólares (por ejemplo, 1 $). También en **Notifications → Add → Budget Alert**. Avisa por email; no bloquea.
  - Tráfico TURN en detalle (bytes y conexiones por minuto): solo por la API GraphQL de analítica (`callsTurnUsageAdaptiveGroups`). Los datos tardan unos 30 s en aparecer.
