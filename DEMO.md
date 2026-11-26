# Equinox · Guion de la demo (4:30)

## Teclas del coordinador

| Tecla | Acción |
|---|---|
| Espacio | Empezar / pausar / reanudar |
| Q | Abrir al público: guarda la velocidad actual, pausa y muestra el QR |
| I | Pantalla "¿Por qué cuesta tanto un fractal?" |
| W | Ver quién pinta cada trozo |
| M | Película con lo renderizado hasta ahora |
| Esc | Cerrar cualquier pantalla superpuesta |

## Guion

### 0:00–0:30 · El problema

"Para la IA hace falta cómputo, y hoy está concentrado en unos pocos centros de datos. Mientras tanto, en esta llamada hay cientos de portátiles y móviles con GPU que ahora mismo no hacen nada."

"Equinox convierte esos dispositivos en un único superordenador. Sin instalar nada y sin servidores propios: abres un enlace y tu navegador calcula, de navegador a navegador."

### 0:30–1:00 · Por qué cuesta (tecla I)

"Lo que vamos a calcular es un fractal de Mandelbrot. Parece sencillo: cada píxel repite `z ← z² + c` hasta que el número se escapa. Pero los píxeles del borde no se escapan nunca y llegan al límite."

"Son casi un millón de píxeles, 16 muestras por píxel, miles de iteraciones y 30 fotogramas de zoom: cientos de miles de millones de operaciones. Y cada píxel es independiente: se puede repartir sin que los dispositivos hablen entre sí. Es el mismo patrón que el render 3D, las simulaciones o los embeddings para IA."

Esc.

### 1:00–1:45 · Fase 1: solo mis dispositivos (Espacio)

"Ahora mismo solo hay 2 dispositivos: mi iPhone, que calcula con su CPU, y un Android, que calcula con su GPU usando WebGPU. Están conectados por internet, sin cables ni red local compartida."

Pulsa **Espacio**. "Cada recuadro que aparece lo ha calculado uno de los dos. El borde de color indica cuál." Deja que avance unos 30 s. "Va lento: un fotograma cada pocos segundos."

### 1:45–2:30 · Abrir al público (Q)

Pulsa **Q**. El render se pausa, aparece el QR y la comparativa queda fijada con la velocidad de mis 2 dispositivos.

"Escanead el QR y pulsad **Aportar mi dispositivo**. No se instala nada y podéis parar cuando queráis." Espera a que suba el contador de conectados. Ve leyendo el número en voz alta.

### 2:30–3:30 · Fase 2: con el público (Esc, Espacio)

Esc y **Espacio**. "Lo mismo, pero ahora con N dispositivos." Señala la barra de comparación: **antes → ahora, ×N**.

Pulsa **W** unos segundos: "Cada color es uno de vosotros." Vuelve a pulsar **W**.

"Si alguien cierra la pestaña, su trabajo pasa automáticamente a otro. Los dispositivos rápidos piden más trabajo y los lentos menos."

### 3:30–4:00 · Película (M)

Pulsa **M**. "Esto es lo que hemos calculado entre todos." Créditos: "Renderizado por N dispositivos en X segundos". Esc.

### 4:00–4:30 · Cierre

"Hoy es un fractal, pero el patrón sirve para cualquier trabajo que se pueda trocear: render, simulaciones, inferencia de modelos pequeños. Cómputo soberano y distribuido: una gigafactoría ciudadana con lo que llevamos en el bolsillo. Gracias."

## Preparación

### La víspera

- [ ] Ensayo completo con las teclas y los 2 móviles en datos.
- [ ] Alerta de 1 $ en Cloudflare (Billable Usage → Set Budget Alert).

### 15 minutos antes

- [ ] Portátil enchufado, notificaciones silenciadas, Chrome actualizado.
- [ ] Abrir https://equinox-ed7.pages.dev → **Crear enjambre**. Nada de QR en pantalla todavía.
- [ ] **Copiar enlace** y abrirlo en el iPhone y el Android con datos. Pulsar **Aportar mi dispositivo** en los dos.
- [ ] Dificultad **media**, **30 fotogramas** (con muchos participantes, 60). **"Calcular también aquí" sin marcar.**
- [ ] Pantalla del móvil sin bloqueo automático durante la demo (si se bloquea, se pausa y devuelve el trabajo).
- [ ] En Teams, compartir **solo la ventana del navegador**.
- [ ] Hacer clic en el fondo de la página para que las teclas funcionen.

### Qué esperar con los números

- Fase 1: según tus mediciones, unos 0,2 fps (un fotograma cada ~5 s) con iPhone + Android en "media". Ensáyalo para saber tu cifra real.
- Fase 2: crece con la gente. Cada móvil aporta más o menos lo mismo que uno de los tuyos.
- El ×N de la barra de comparación es fps con público ÷ fps de la fase 1.
- Si el render no termina a tiempo, no importa: **M** enseña la película de los fotogramas ya terminados.

### Plan B

- **No entra nadie o falla la red:** marca **"Calcular también aquí"**. La GPU del portátil se une y la velocidad sube mucho. Explícalo como "esto es lo que aporta un solo portátil con GPU".
- **"La sala no existe" en los móviles:** se ha recargado el coordinador. Crea una sala nueva, vuelve a unir los móviles y pulsa Q.
- **"El enjambre está lleno":** se ha alcanzado el aforo (80). Los que esperan entran solos cuando alguien se va.
- **Un iPhone sale como CPU:** es normal. Safari solo trae WebGPU de serie desde iOS 26.

## Aforo y coste

- Aforo de 80 nodos por defecto (`?max=N` en la URL del coordinador). Probado con 80 nodos simulados: 99 % de eficiencia, sin bajas.
- TURN de Cloudflare: 1.000 GB/mes gratis, luego 0,05 $/GB. Una demo mueve unos 0,2 GB como mucho.
- Coste en el dashboard: **Manage Account → Billing → Billable Usage**. Alerta: **Set Budget Alert** en esa página.

Para preguntas técnicas, ver `ARCHITECTURE.md`.
