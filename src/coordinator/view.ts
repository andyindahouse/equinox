import type { DataConnection } from 'peerjs';
import type { DeviceInfo } from '../compute/detect';
import { decodeTile } from '../compute/encode';
import { benchmark, createEngine } from '../compute/engine';
import { DIFFICULTIES, MAX_ZOOM, TILES_PER_FRAME } from '../compute/frames';
import { connectionKind, forceRelay, type ConnectionKind } from '../net/ice';
import { errorType, openPeer } from '../net/peer';
import { DEFAULT_MAX_NODES, NODE_TIMEOUT_MS, type CoordMsg, type WorkerMsg } from '../net/protocol';
import { coordinatorPeerId, joinUrl } from '../net/room';
import { copyText, h, mount, toast } from '../ui/dom';
import { qrCanvas, showBigQr } from '../ui/qr';
import { showCostInfo } from './cost';
import { Runner } from '../worker/runner';
import { Mosaic } from './mosaic';
import { FilmStrip, playMovie, type Contributor } from './movie';
import { Scheduler } from './scheduler';

const PALETTE = ['#ff6b6b', '#ffd93d', '#6bcb77', '#4d96ff', '#c77dff', '#ff9f1c', '#2ec4b6', '#f15bb5', '#9ef01a', '#00bbf9', '#fee440', '#e76f51'];
const LOCAL_ID = 'local';
const RATE_WINDOW_MS = 5000;
const LIST_LIMIT = 12;
// `?max=N` cambia el aforo del enjambre.
const MAX_NODES = Number(new URLSearchParams(location.search).get('max')) || DEFAULT_MAX_NODES;

interface SwarmNode {
  nodeId: string;
  conn?: DataConnection;
  name: string;
  emoji: string;
  color: string;
  device: DeviceInfo;
  link: ConnectionKind | 'local';
  engine?: string;
  lastSeen: number;
}

export async function renderCoordinator(room: string): Promise<void> {
  const url = joinUrl(room);
  const sched = new Scheduler();
  const mosaic = new Mosaic();
  const nodes = new Map<string, SwarmNode>();
  const film = new FilmStrip();
  const contributors = new Map<string, Contributor>();
  const tileTimes: Array<{ t: number; nodeId: string }> = [];
  let zoomStep = 1;
  let decodeChain: Promise<void> = Promise.resolve();
  let colorIndex = 0;
  let runStartedAt = 0;
  let runEndedAt = 0;
  let localRunner: Runner | null = null;
  let rejected = 0;
  // Bytes de imagen recibidos: para estimar el tráfico de red (y de TURN).
  let rxBytes = 0;
  let listDirty = true;
  // Tiempo activo (sin pausas) y fases de la demo: primero solo mis dispositivos, después el público.
  let activeMs = 0;
  let activeSince = 0;
  let revealed = false;
  let baseline: { fps: number; nodes: number } | null = null;
  let peakNodes = 0;
  const activeSecs = () => (activeMs + (activeSince ? performance.now() - activeSince : 0)) / 1000;
  const setRunning = (on: boolean) => {
    if (on && !activeSince) {
      activeSince = performance.now();
      tileTimes.length = 0;
    } else if (!on && activeSince) {
      activeMs += performance.now() - activeSince;
      activeSince = 0;
    }
    sched.running = on;
  };

  // UI
  const status = h('span', { class: 'pill' }, 'Conectando…');
  const statNodes = h('strong', {}, '0');
  const statTiles = h('strong', {}, '0');
  const statFps = h('strong', {}, '0');
  const statFrame = h('strong', {}, '—');
  const statTime = h('strong', {}, '—');
  const statSpeedup = h('strong', {}, '—');
  const speedupNote = h('span', { class: 'muted small' }, 'más rápido que el mejor dispositivo solo');
  const movieBtn = h('button', { disabled: '' }, '🎬 Ver la película');
  const progress = h('div', { class: 'bar-fill' });
  const list = h('ul', { class: 'nodes' });
  const empty = h('p', { class: 'muted small' }, 'Aún no hay nadie. Comparte el enlace.');
  const listMore = h('p', { class: 'muted small' }, '');
  const capacity = h('p', { class: 'muted small' }, `Aforo: ${MAX_NODES} nodos`);
  const difficulty = h('select', {}, ...Object.keys(DIFFICULTIES).map((k) => h('option', { value: k }, `Dificultad ${k}`)));
  difficulty.value = 'media';
  const frames = h('select', {}, ...[30, 60, 90, 150].map((n) => h('option', { value: String(n) }, `${n} fotogramas`)));
  frames.value = '60';
  const startBtn = h('button', { class: 'primary' }, '▶ Empezar');
  const localBox = h('input', { type: 'checkbox' });
  const ownersBox = h('input', { type: 'checkbox' });
  const infoBtn = h('button', { title: 'Tecla I' }, '❓ Por qué cuesta');
  const revealBtn = h('button', { class: 'primary', title: 'Tecla Q' }, '📣 Abrir al público');
  const qrLive = h('span', {}, '0');
  const cmpBefore = h('strong', {}, '—');
  const cmpBeforeNote = h('span', { class: 'muted small' }, '');
  const cmpNow = h('strong', {}, '—');
  const cmpNowNote = h('span', { class: 'muted small' }, '');
  const cmpGain = h('strong', { class: 'gain' }, '');
  const compare = h(
    'div',
    { class: 'compare', hidden: '' },
    h('div', {}, h('span', { class: 'muted small' }, 'Solo mis dispositivos'), cmpBefore, cmpBeforeNote),
    h('div', { class: 'arrow' }, '→'),
    h('div', {}, h('span', { class: 'muted small' }, 'Con el público'), cmpNow, cmpNowNote),
    cmpGain,
  );

  // Antes de abrir al público: sin QR ni enlace en pantalla, solo para unir mis dispositivos.
  const privateCard = h(
    'section',
    { class: 'card share' },
    h('p', { class: 'muted small' }, 'Sala privada: une tus dispositivos con el enlace (no se muestra en pantalla).'),
    h('div', { class: 'row' }, h('button', { onclick: () => copyText(url) }, 'Copiar enlace'), revealBtn),
  );
  const openQr = () => showBigQr(url, room, h('p', { class: 'qr-live' }, qrLive, ' conectados'));
  const stat = (label: string, value: HTMLElement) => h('div', { class: 'stat' }, value, h('span', { class: 'muted small' }, label));

  mount(
    h(
      'main',
      { class: 'coord wide' },
      h('header', { class: 'coord-head' }, h('h1', {}, '🌗 Equinox'), h('span', { class: 'muted' }, `Sala ${room}`), status),
      h(
        'div',
        { class: 'layout' },
        h(
          'section',
          { class: 'stage' },
          h('div', { class: 'canvas-wrap' }, mosaic.canvas),
          h('div', { class: 'bar' }, progress),
          compare,
          h('div', { class: 'stats' }, stat('nodos', statNodes), h('div', { class: 'stat hero' }, statSpeedup, speedupNote), stat('trozos/s', statTiles), stat('fotogramas/s', statFps), stat('fotograma', statFrame), stat('tiempo', statTime)),
          h(
            'div',
            { class: 'controls' },
            difficulty,
            frames,
            startBtn,
            movieBtn,
            h('label', { class: 'check' }, localBox, 'Calcular también aquí'),
            h('label', { class: 'check' }, ownersBox, 'Ver quién pinta'),
            infoBtn,
          ),
          h('p', { class: 'muted small keys' }, 'Teclas: espacio empezar/pausar · Q abrir al público / QR · I por qué cuesta · W ver quién pinta · M película · Esc cerrar'),
        ),
        h(
          'aside',
          { class: 'side' },
          privateCard,
          h(
            'section',
            { class: 'card share', hidden: '', id: 'public-card' },
            h('p', { class: 'muted small' }, 'Escanea o abre el enlace en tu móvil'),
            h('button', { class: 'qr-button', title: 'Ampliar', onclick: openQr }, qrCanvas(url, 260)),
            h('code', { class: 'link' }, url),
            h('div', { class: 'row' }, h('button', { onclick: () => copyText(url) }, 'Copiar enlace'), h('button', { onclick: openQr }, 'QR grande')),
          ),
          h('section', { class: 'card' }, h('p', { class: 'muted small' }, 'Nodos'), empty, list, listMore, capacity),
        ),
      ),
    ),
  );

  // Envío
  const send = (nodeId: string, msg: CoordMsg) => {
    if (nodeId === LOCAL_ID) localRunner?.handle(msg);
    else {
      const conn = nodes.get(nodeId)?.conn;
      if (conn?.open) conn.send(msg);
    }
  };

  const pump = (nodeId: string) => {
    for (const task of sched.fill(nodeId, Date.now())) send(nodeId, { t: 'task', task });
  };
  const pumpAll = () => nodes.forEach((n) => pump(n.nodeId));

  // Lista de nodos
  // Solo marca: se pinta en el bucle de estado (con cientos de nodos, repintar en cada mensaje bloquearía el hilo).
  const renderNodes = () => (listDirty = true);
  const paintNodes = () => {
    if (!listDirty) return;
    listDirty = false;
    empty.hidden = nodes.size > 0;
    const remote = [...nodes.values()].filter((n) => n.nodeId !== LOCAL_ID).length;
    statNodes.textContent = String(remote);
    qrLive.textContent = String(remote);
    const sorted = [...nodes.values()].sort((a, b) => (sched.nodes.get(b.nodeId)?.done ?? 0) - (sched.nodes.get(a.nodeId)?.done ?? 0));
    listMore.textContent = sorted.length > LIST_LIMIT ? `y ${sorted.length - LIST_LIMIT} más…` : '';
    capacity.textContent = `Aforo: ${remote}/${MAX_NODES} nodos${rejected ? ` · ${rejected} en espera` : ''}`;
    list.replaceChildren(
      ...sorted
        .slice(0, LIST_LIMIT)
        .map((n) => {
          const s = sched.nodes.get(n.nodeId);
          const state = !s?.ready ? 'preparando' : s.paused ? 'en pausa' : s.stalled ? 'sin respuesta' : `${s.done} trozos`;
          return h(
            'li',
            {},
            h('span', { class: 'swatch', style: `background:${n.color}` }),
            h('span', { class: 'emoji' }, n.emoji),
            h('span', { class: 'name' }, n.name),
            h('span', { class: `tag ${n.device.gpu ? 'gpu' : 'cpu'}` }, n.engine?.startsWith('GPU') ? 'GPU' : n.engine ? 'CPU' : n.device.gpu ? 'GPU?' : 'CPU'),
            h('span', { class: 'tag' }, n.link),
            h('span', { class: 'grow small' }, state, s?.avgMs ? h('span', { class: 'muted' }, ` · ${s.avgMs.toFixed(0)} ms/trozo`) : null),
          );
        }),
    );
  };

  // Mensajes de los nodos
  const handle = async (nodeId: string, msg: WorkerMsg) => {
    const node = nodes.get(nodeId);
    if (!node) return;
    node.lastSeen = Date.now();
    switch (msg.t) {
      case 'ready':
        node.engine = msg.label;
        sched.setReady(nodeId);
        pump(nodeId);
        renderNodes();
        break;
      case 'result': {
        rxBytes += msg.data.byteLength;
        const res = sched.complete(nodeId, msg.id, msg.ms);
        res.cancel.forEach((c) => send(c.nodeId, { t: 'cancel', ids: c.ids }));
        pump(nodeId);
        if (!res.accepted || !res.task) return;
        const now = performance.now();
        tileTimes.push({ t: now, nodeId });
        const c = contributors.get(nodeId) ?? { emoji: node.emoji, name: node.name, color: node.color, done: 0 };
        c.done++;
        contributors.set(nodeId, c);
        const { task } = res;
        const finished = sched.finished && !runEndedAt;
        if (finished) {
          runEndedAt = now;
          setRunning(false);
          console.info(`[coord] ${(rxBytes / 1e6).toFixed(2)} MB de imagen recibidos en ${sched.tilesDone} trozos`);
          if (localRunner?.done) {
            const { render, encode } = localRunner.timing;
            console.info(`[local] ${localRunner.done} trozos · cálculo ${(render / localRunner.done).toFixed(1)} ms · compresión ${(encode / localRunner.done).toFixed(1)} ms por trozo`);
          }
        }
        // En cadena: un fotograma no se da por terminado antes de pintar todos sus trozos.
        const decoding = decodeTile(msg.format, msg.data, task.job.w, task.job.h);
        decodeChain = decodeChain.then(async () => {
          mosaic.draw(task.frame, task.job, await decoding, node.color);
          if (res.framesCompleted.length) mosaic.advance(res.framesCompleted);
          if (finished) startBtn.textContent = '▶ Repetir';
          if (film.available().length >= 1) movieBtn.disabled = false;
        }).catch((err) => console.error(err));
        break;
      }
      case 'error':
        console.warn(`[${node.name}] error en trozo ${msg.id}: ${msg.message}`);
        sched.fail(nodeId, msg.id);
        pumpAll();
        break;
      case 'pause':
        sched.setPaused(nodeId, true);
        pumpAll();
        renderNodes();
        break;
      case 'resume':
        sched.setPaused(nodeId, false);
        pump(nodeId);
        renderNodes();
        break;
      case 'bye':
        drop(nodeId, 'bye');
        break;
    }
  };

  const drop = (nodeId: string, reason: string) => {
    const node = nodes.get(nodeId);
    if (!node) return;
    console.info(`[coord] baja de ${node.name}: ${reason} · último mensaje hace ${Date.now() - node.lastSeen} ms`);
    nodes.delete(nodeId);
    sched.removeNode(nodeId);
    node.conn?.close();
    pumpAll();
    renderNodes();
  };

  const addNode = (node: SwarmNode) => {
    sched.removeNode(node.nodeId);
    nodes.set(node.nodeId, node);
    sched.addNode(node.nodeId);
    renderNodes();
  };

  // Controles
  const toggleRun = () => {
    if (sched.running) {
      setRunning(false);
      startBtn.textContent = '▶ Reanudar';
      return;
    }
    if (sched.config && !sched.finished && runStartedAt) {
      setRunning(true);
      startBtn.textContent = '⏸ Pausar';
      pumpAll();
      return;
    }
    startRun();
  };
  const startRun = () => {
    const totalFrames = Number(frames.value);
    sched.start({ totalFrames, difficulty: DIFFICULTIES[difficulty.value] });
    zoomStep = Math.pow(MAX_ZOOM, 1 / (totalFrames - 1));
    mosaic.reset(zoomStep);
    film.reset();
    contributors.clear();
    movieBtn.disabled = true;
    tileTimes.length = 0;
    runStartedAt = performance.now();
    runEndedAt = 0;
    activeMs = 0;
    activeSince = 0;
    peakNodes = 0;
    // Un render nuevo antes de abrir al público mide de nuevo la línea base.
    if (!revealed) baseline = null;
    compare.hidden = !baseline;
    setRunning(true);
    startBtn.textContent = '⏸ Pausar';
    pumpAll();
  };
  startBtn.addEventListener('click', toggleRun);

  // Abrir al público: guarda la velocidad de mis dispositivos, pausa y enseña el QR.
  const reveal = () => {
    if (revealed) return openQr();
    revealed = true;
    if (runStartedAt && activeSecs() > 3 && sched.tilesDone > 0) {
      baseline = { fps: sched.tilesDone / activeSecs() / TILES_PER_FRAME, nodes: peakNodes };
      cmpBefore.textContent = `${baseline.fps.toFixed(2)} fps`;
      cmpBeforeNote.textContent = `${baseline.nodes} nodo${baseline.nodes === 1 ? '' : 's'}`;
      compare.hidden = false;
    }
    if (sched.running) {
      setRunning(false);
      startBtn.textContent = '▶ Reanudar';
    }
    privateCard.hidden = true;
    document.getElementById('public-card')!.hidden = false;
    openQr();
  };
  revealBtn.addEventListener('click', reveal);
  infoBtn.addEventListener('click', () => showCostInfo(DIFFICULTIES[difficulty.value], Number(frames.value)));

  document.addEventListener('keydown', (e) => {
    const tag = (e.target as HTMLElement).tagName;
    if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA' || e.metaKey || e.ctrlKey) return;
    if (document.querySelector('.qr-overlay, .movie, .cost-overlay') && e.key !== 'Escape') return;
    const key = e.key.toLowerCase();
    if (key === ' ') {
      e.preventDefault();
      // Si el foco está en un botón, el espacio también lo pulsaría al soltarlo: se quita el foco.
      if (tag === 'BUTTON') (e.target as HTMLElement).blur();
      toggleRun();
    } else if (key === 'q') reveal();
    else if (key === 'i') infoBtn.click();
    else if (key === 'm') movieBtn.click();
    else if (key === 'w') {
      ownersBox.checked = !ownersBox.checked;
      mosaic.showOwners = ownersBox.checked;
    }
  });
  const resetRun = () => {
    sched.config = null;
    setRunning(false);
    runStartedAt = 0;
    startBtn.textContent = '▶ Empezar';
  };
  difficulty.addEventListener('change', resetRun);
  frames.addEventListener('change', resetRun);
  mosaic.onFrame = (frame, canvas) => film.add(frame, canvas);
  movieBtn.addEventListener('click', () => {
    const blobs = film.available();
    if (blobs.length < 2) return toast('Aún no hay fotogramas suficientes');
    // Se puede ver a mitad del render: el resto sigue calculándose detrás.
    const people = [...contributors.values()];
    const humans = [...contributors.keys()].filter((id) => id !== LOCAL_ID).length;
    const seconds = activeSecs().toFixed(1);
    playMovie(blobs, zoomStep, {
      title: `Renderizado por ${humans} dispositivo${humans === 1 ? '' : 's'} en ${seconds} s`,
      subtitle: `${sched.tilesDone} trozos · ${blobs.length} fotogramas · sin servidores, de navegador a navegador`,
      people,
    });
  });
  ownersBox.addEventListener('change', () => (mosaic.showOwners = ownersBox.checked));

  localBox.addEventListener('change', async () => {
    if (!localBox.checked) {
      localRunner?.pause();
      drop(LOCAL_ID, 'local');
      localRunner = null;
      return;
    }
    localBox.disabled = true;
    const engine = await createEngine();
    const device: DeviceInfo = { gpu: engine.kind === 'gpu', gpuName: engine.label, cores: navigator.hardwareConcurrency, mobile: false, platform: 'este equipo' };
    localRunner = new Runner(engine, (msg) => queueMicrotask(() => handle(LOCAL_ID, msg)), true);
    addNode({ nodeId: LOCAL_ID, name: 'Coordinador', emoji: '🖥️', color: '#ffffff', device, link: 'local', lastSeen: Date.now() });
    const bench = await benchmark(engine);
    localBox.disabled = false;
    if (localRunner) handle(LOCAL_ID, { t: 'ready', engine: engine.kind, label: engine.label, score: bench.score });
  });

  // Bucle de estado: plazos, ritmo y estadísticas.
  let lastTick = Date.now();
  let statsTick = 0;
  setInterval(() => {
    const now = Date.now();
    // Si este hilo estuvo bloqueado, los latidos pendientes aún no se han procesado: no expulsar a nadie por ello.
    if (now - lastTick > 3000) nodes.forEach((n) => (n.lastSeen = now));
    lastTick = now;
    // Silencio con WebRTC aún conectado: se espera más (sus trozos ya se reasignan por plazo). Expulsar en falso es peor.
    nodes.forEach((n) => {
      if (n.nodeId === LOCAL_ID) return;
      const silent = now - n.lastSeen;
      const linkUp = n.conn?.peerConnection?.connectionState === 'connected';
      if (silent > NODE_TIMEOUT_MS * (linkUp ? 3 : 1)) drop(n.nodeId, 'sin latido');
    });
    sched.tick(now);
    pumpAll();

    const t = performance.now();
    let tilesPerSec = 0;
    let fps = 0;
    let speedup = 0;
    const remoteNow = [...nodes.keys()].filter((id) => id !== LOCAL_ID).length;
    if (sched.running) peakNodes = Math.max(peakNodes, remoteNow);
    if (runEndedAt) {
      // Terminado: medias de todo el render.
      const secs = activeSecs();
      tilesPerSec = sched.tilesDone / secs;
      fps = tilesPerSec / TILES_PER_FRAME;
      speedup = sched.tilesDone / Math.max(1, ...[...contributors.values()].map((c) => c.done));
    } else if (runStartedAt) {
      while (tileTimes.length && t - tileTimes[0].t > RATE_WINDOW_MS) tileTimes.shift();
      const window = activeSince ? Math.min(RATE_WINDOW_MS, t - activeSince) / 1000 : 0;
      tilesPerSec = window > 0 ? tileTimes.length / window : 0;
      // Derivado de trozos/s: con pocos nodos los fotogramas completos llegan demasiado espaciados para medir.
      fps = tilesPerSec / TILES_PER_FRAME;
      // ×N: lo que hace el enjambre frente a lo que hace su mejor nodo en el mismo tiempo.
      const perNode = new Map<string, number>();
      tileTimes.forEach((e) => perNode.set(e.nodeId, (perNode.get(e.nodeId) ?? 0) + 1));
      speedup = tileTimes.length / Math.max(1, ...perNode.values());
    }
    statSpeedup.textContent = speedup > 0 ? `×${speedup.toFixed(1)}` : '—';
    statTiles.textContent = tilesPerSec.toFixed(1);
    statFps.textContent = fps.toFixed(2);
    statFrame.textContent = sched.config ? `${Math.min(sched.displayFrame + 1, sched.totalFrames)} / ${sched.totalFrames}` : '—';
    statTime.textContent = runStartedAt ? `${activeSecs().toFixed(1)} s` : '—';
    if (baseline) {
      cmpNowNote.textContent = `${remoteNow} nodo${remoteNow === 1 ? '' : 's'}`;
      if (sched.running || runEndedAt) {
        cmpNow.textContent = `${fps.toFixed(2)} fps`;
        cmpGain.textContent = baseline.fps > 0 && fps > 0 ? `×${(fps / baseline.fps).toFixed(1)}` : '';
      } else {
        cmpNow.textContent = 'esperando…';
        cmpGain.textContent = '';
      }
    }
    progress.style.width = sched.config ? `${((sched.displayFrame + sched.frameProgress()) / sched.totalFrames) * 100}%` : '0%';
    renderNodes();
    paintNodes();

    // Con muchos nodos, las estadísticas a los workers se mandan cada 2 s en vez de cada 0,5 s.
    statsTick++;
    if (nodes.size > 30 && statsTick % 4) return;
    nodes.forEach((n) => {
      if (n.nodeId === LOCAL_ID) return;
      send(n.nodeId, {
        t: 'stats',
        nodes: nodes.size,
        tilesPerSec,
        frame: sched.displayFrame,
        totalFrames: sched.totalFrames,
        running: sched.running,
        mine: sched.nodes.get(n.nodeId)?.done ?? 0,
        total: sched.tilesDone,
      });
    });
  }, 500);

  // Red
  let opened;
  try {
    opened = await openPeer(coordinatorPeerId(room));
  } catch (err) {
    const type = errorType(err);
    status.textContent = type === 'unavailable-id' ? 'Esa sala ya tiene coordinador' : `Error: ${type}`;
    status.className = 'pill bad';
    return;
  }
  const { peer, ice } = opened;
  const online = () => {
    status.textContent = `En línea · ${ice.turn ? 'TURN activo' : 'sin TURN'}${forceRelay() ? ' · solo relay' : ''}`;
    status.className = `pill ${ice.turn ? 'ok' : 'warn'}`;
  };
  online();

  peer.on('connection', (conn) => {
    let nodeId: string | undefined;
    conn.on('data', async (raw) => {
      const msg = raw as WorkerMsg;
      if (msg.t === 'hello') {
        const previous = nodes.get(msg.nodeId);
        const remote = [...nodes.keys()].filter((id) => id !== LOCAL_ID).length;
        if (!previous && remote >= MAX_NODES) {
          rejected++;
          renderNodes();
          conn.send({ t: 'full', max: MAX_NODES } satisfies CoordMsg);
          setTimeout(() => conn.close(), 1000);
          return;
        }
        nodeId = msg.nodeId;
        if (previous?.conn && previous.conn !== conn) previous.conn.close();
        const node: SwarmNode = {
          nodeId,
          conn,
          name: msg.name,
          emoji: msg.emoji,
          color: previous?.color ?? PALETTE[colorIndex++ % PALETTE.length],
          device: msg.device,
          link: '¿?',
          lastSeen: Date.now(),
        };
        addNode(node);
        conn.send({ t: 'welcome', color: node.color, index: nodes.size } satisfies CoordMsg);
        node.link = await connectionKind(conn.peerConnection);
        renderNodes();
        return;
      }
      if (nodeId && nodes.get(nodeId)?.conn === conn) handle(nodeId, msg);
    });
    const closed = (why: string) => () => nodeId && nodes.get(nodeId)?.conn === conn && drop(nodeId, why);
    conn.on('close', closed('close'));
    conn.on('error', closed('error'));
  });

  // Si cae la señalización, las conexiones abiertas siguen; solo reconectamos para aceptar nuevas.
  peer.on('disconnected', () => {
    status.textContent = 'Reconectando señalización…';
    status.className = 'pill warn';
    setTimeout(() => !peer.destroyed && peer.reconnect(), 1000);
  });
  peer.on('open', online);

  window.addEventListener('beforeunload', () => peer.destroy());
}
