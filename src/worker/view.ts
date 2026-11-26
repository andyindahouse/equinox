import type { DataConnection } from 'peerjs';
import type Peer from 'peerjs';
import { describeDevice, detectDevice } from '../compute/detect';
import { benchmark, createEngine } from '../compute/engine';
import type { Engine } from '../compute/types';
import { connectionKind, forceRelay } from '../net/ice';
import { errorType, openPeer } from '../net/peer';
import { HEARTBEAT_MS, type CoordMsg, type WorkerMsg } from '../net/protocol';
import { coordinatorPeerId, pick, randomId } from '../net/room';
import { h, mount } from '../ui/dom';
import { Runner } from './runner';

const EMOJIS = ['🦊', '🐼', '🐙', '🦄', '🐝', '🦖', '🐳', '🦉', '🐸', '🦁', '🐧', '🦜', '🐢', '🦩', '🐬', '🦔'];
const NAMES = ['Nova', 'Orión', 'Vega', 'Lyra', 'Atlas', 'Sirio', 'Electra', 'Rigel', 'Altair', 'Polaris', 'Andrómeda', 'Cassiopea'];

function identity(): { nodeId: string; name: string; emoji: string } {
  // sessionStorage: misma identidad si recarga la pestaña, distinta en cada pestaña (útil para pruebas).
  const stored = sessionStorage.getItem('equinox-identity');
  if (stored) return JSON.parse(stored);
  const id = { nodeId: randomId(), name: `${pick(NAMES)}-${Math.floor(Math.random() * 100)}`, emoji: pick(EMOJIS) };
  sessionStorage.setItem('equinox-identity', JSON.stringify(id));
  return id;
}

// Mantiene la pantalla encendida mientras calcula: si el móvil se bloquea, la pestaña se congela.
function keepAwake(): () => void {
  let lock: WakeLockSentinel | null = null;
  const request = async () => {
    try {
      if ('wakeLock' in navigator && document.visibilityState === 'visible') lock = await navigator.wakeLock.request('screen');
    } catch {
      lock = null;
    }
  };
  const onVisible = () => document.visibilityState === 'visible' && request();
  document.addEventListener('visibilitychange', onVisible);
  void request();
  return () => {
    document.removeEventListener('visibilitychange', onVisible);
    void lock?.release();
  };
}

export async function renderWorker(room: string): Promise<void> {
  const me = identity();
  const status = h('p', { class: 'pill' }, 'Preparando…');
  const deviceLine = h('p', { class: 'muted small' }, 'Detectando tu dispositivo…');
  const swarm = h('p', { class: 'muted' }, '');
  const badge = h('div', { class: 'badge' }, me.emoji);
  const mine = h('strong', { class: 'big' }, '0');
  const share = h('p', { class: 'muted small' }, 'trozos calculados por ti');
  const preview = h('canvas', { width: '64', height: '64', class: 'preview' });
  const previewCtx = preview.getContext('2d')!;
  const startBtn = h('button', { class: 'primary big-btn' }, '⚡ Aportar mi dispositivo');
  const pauseBtn = h('button', { class: 'big-btn', hidden: '' }, '⏸ Parar');
  const computeCard = h('div', { class: 'card center', hidden: '' }, preview, mine, share);

  mount(
    h(
      'main',
      { class: 'worker' },
      h('h1', {}, '🌗 Equinox'),
      h('p', { class: 'muted' }, `Sala ${room}`),
      h('div', { class: 'card center' }, badge, h('h2', {}, me.name), status, swarm, deviceLine),
      startBtn,
      pauseBtn,
      computeCard,
      h('p', { class: 'muted small' }, 'Tu dispositivo calcula trozos de un fractal y los envía al coordinador. No se guarda ni se lee nada de tu dispositivo. Puedes parar cuando quieras.'),
      h('button', { onclick: () => (location.hash = '') }, 'Salir'),
    ),
  );

  const device = await detectDevice();
  deviceLine.textContent = describeDevice(device);

  let peer: Peer;
  try {
    ({ peer } = await openPeer());
  } catch (err) {
    status.textContent = `No se pudo conectar: ${errorType(err)}`;
    status.className = 'pill bad';
    return;
  }

  let conn: DataConnection | undefined;
  let heartbeat: number | undefined;
  let retry = 0;
  let fullUntil = 0;
  let engine: Engine | null = null;
  let runner: Runner | null = null;
  let ready: WorkerMsg | null = null;
  let release: (() => void) | null = null;

  const send = (msg: WorkerMsg) => conn?.open && conn.send(msg);

  const start = async () => {
    startBtn.disabled = true;
    startBtn.textContent = 'Preparando el motor…';
    if (!engine) engine = await createEngine();
    startBtn.textContent = 'Midiendo velocidad…';
    const bench = await benchmark(engine);
    runner = new Runner(engine, send);
    runner.onTile = (task, px) => {
      previewCtx.putImageData(new ImageData(px, task.job.w, task.job.h), 0, 0);
      mine.textContent = String(runner!.done);
    };
    ready = { t: 'ready', engine: engine.kind, label: engine.label, score: bench.score };
    send(ready);
    release = keepAwake();
    startBtn.hidden = true;
    pauseBtn.hidden = false;
    computeCard.hidden = false;
    deviceLine.textContent = `${describeDevice(device)} · motor ${engine.label}`;
  };

  startBtn.addEventListener('click', () => void start());
  pauseBtn.addEventListener('click', () => {
    if (!runner) return;
    if (runner.paused) {
      runner.resume();
      release = keepAwake();
      pauseBtn.textContent = '⏸ Parar';
    } else {
      runner.pause();
      release?.();
      pauseBtn.textContent = '▶ Seguir aportando';
    }
  });

  // En segundo plano el navegador frena la pestaña: mejor pausar y devolver el trabajo.
  let autoPaused = false;
  document.addEventListener('visibilitychange', () => {
    if (!runner) return;
    if (document.visibilityState === 'hidden' && !runner.paused) {
      runner.pause();
      autoPaused = true;
    } else if (document.visibilityState === 'visible' && autoPaused) {
      autoPaused = false;
      runner.resume();
    }
  });

  const connect = () => {
    status.textContent = retry ? `Reconectando (intento ${retry})…` : 'Conectando con el coordinador…';
    status.className = 'pill warn';
    const c = peer.connect(coordinatorPeerId(room), { reliable: true });
    conn = c;

    c.on('open', async () => {
      retry = 0;
      send({ t: 'hello', nodeId: me.nodeId, name: me.name, emoji: me.emoji, device });
      if (ready) send(ready);
      if (runner?.paused) send({ t: 'pause' });
      clearInterval(heartbeat);
      heartbeat = window.setInterval(() => send({ t: 'hb' }), HEARTBEAT_MS);
      const kind = await connectionKind(c.peerConnection);
      status.textContent = `Conectado · ${kind}${forceRelay() ? ' (forzado)' : ''}`;
      status.className = 'pill ok';
    });
    c.on('data', (raw) => {
      const msg = raw as CoordMsg;
      if (msg.t === 'full') {
        // Lleno: esperar y volver a intentar con algo de azar para no llegar todos a la vez.
        fullUntil = Date.now() + 20000 + Math.random() * 20000;
        status.textContent = `El enjambre está lleno (${msg.max} nodos). Te avisamos si queda hueco…`;
        status.className = 'pill warn';
      } else if (msg.t === 'welcome') badge.style.background = msg.color;
      else if (msg.t === 'stats') {
        const state = msg.running
          ? `fotograma ${Math.min(msg.frame + 1, msg.totalFrames)}/${msg.totalFrames}`
          : !msg.totalFrames
            ? 'esperando a que empiece'
            : msg.frame >= msg.totalFrames
              ? 'render terminado 🎉'
              : 'en pausa, enseguida seguimos';
        swarm.textContent = `${msg.nodes} nodo${msg.nodes === 1 ? '' : 's'} · ${msg.tilesPerSec.toFixed(1)} trozos/s · ${state}`;
        if (runner && msg.total > 0) share.textContent = `trozos calculados por ti · ${((msg.mine / msg.total) * 100).toFixed(0)} % del total`;
      } else runner?.handle(msg);
    });
    c.on('close', () => scheduleRetry(c));
    c.on('error', () => scheduleRetry(c));
  };

  const scheduleRetry = (c: DataConnection) => {
    if (c !== conn) return;
    conn = undefined;
    clearInterval(heartbeat);
    const wait = fullUntil - Date.now();
    if (wait > 0) {
      setTimeout(connect, wait);
      return;
    }
    retry++;
    status.textContent = 'Conexión perdida, reintentando…';
    status.className = 'pill warn';
    // Con azar: si cae el coordinador, que no vuelvan cientos de móviles en el mismo instante.
    setTimeout(connect, Math.min(1000 * retry, 8000) * (0.5 + Math.random()));
  };

  peer.on('error', (err) => {
    if (errorType(err) === 'peer-unavailable') {
      status.textContent = 'La sala no existe o el coordinador no está conectado. Reintentando…';
      status.className = 'pill bad';
      if (conn) scheduleRetry(conn);
    }
  });
  peer.on('disconnected', () => setTimeout(() => !peer.destroyed && peer.reconnect(), 1000));

  window.addEventListener('beforeunload', () => {
    send({ t: 'bye' });
    peer.destroy();
  });

  // `?auto` empieza a calcular sin pulsar el botón (pruebas automáticas).
  if (new URLSearchParams(location.search).has('auto')) void start();
  connect();
}
