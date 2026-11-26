import type { DataConnection } from 'peerjs';
import type Peer from 'peerjs';
import { describeDevice, detectDevice } from '../compute/detect';
import { connectionKind, forceRelay } from '../net/ice';
import { errorType, openPeer } from '../net/peer';
import { HEARTBEAT_MS, type CoordMsg, type WorkerMsg } from '../net/protocol';
import { coordinatorPeerId, pick, randomId } from '../net/room';
import { h, mount } from '../ui/dom';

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

export async function renderWorker(room: string): Promise<void> {
  const me = identity();
  const status = h('p', { class: 'pill' }, 'Preparando…');
  const deviceLine = h('p', { class: 'muted small' }, 'Detectando tu dispositivo…');
  const swarm = h('p', { class: 'muted' }, '');
  const badge = h('div', { class: 'badge' }, me.emoji);

  mount(
    h(
      'main',
      { class: 'worker' },
      h('h1', {}, '🌗 Equinox'),
      h('p', { class: 'muted' }, `Sala ${room}`),
      h('div', { class: 'card center' }, badge, h('h2', {}, me.name), status, swarm, deviceLine),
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

  const send = (msg: WorkerMsg) => conn?.open && conn.send(msg);

  const connect = () => {
    status.textContent = retry ? `Reconectando (intento ${retry})…` : 'Conectando con el coordinador…';
    status.className = 'pill warn';
    const c = peer.connect(coordinatorPeerId(room), { reliable: true });
    conn = c;

    c.on('open', async () => {
      retry = 0;
      send({ t: 'hello', nodeId: me.nodeId, name: me.name, emoji: me.emoji, device });
      clearInterval(heartbeat);
      heartbeat = window.setInterval(() => send({ t: 'hb' }), HEARTBEAT_MS);
      const kind = await connectionKind(c.peerConnection);
      status.textContent = `Conectado · ${kind}${forceRelay() ? ' (forzado)' : ''}`;
      status.className = 'pill ok';
    });
    c.on('data', (raw) => {
      const msg = raw as CoordMsg;
      if (msg.t === 'welcome') badge.style.background = msg.color;
      if (msg.t === 'stats') swarm.textContent = `${msg.nodes} nodo${msg.nodes === 1 ? '' : 's'} en el enjambre`;
    });
    c.on('close', () => scheduleRetry(c));
    c.on('error', () => scheduleRetry(c));
  };

  const scheduleRetry = (c: DataConnection) => {
    if (c !== conn) return;
    conn = undefined;
    clearInterval(heartbeat);
    retry++;
    status.textContent = 'Conexión perdida, reintentando…';
    status.className = 'pill warn';
    setTimeout(connect, Math.min(1000 * retry, 5000));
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

  connect();
}
