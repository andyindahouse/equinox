import type { DataConnection } from 'peerjs';
import { describeDevice, type DeviceInfo } from '../compute/detect';
import { connectionKind, forceRelay, type ConnectionKind } from '../net/ice';
import { errorType, openPeer } from '../net/peer';
import { NODE_TIMEOUT_MS, type CoordMsg, type WorkerMsg } from '../net/protocol';
import { coordinatorPeerId, joinUrl } from '../net/room';
import { copyText, h, mount } from '../ui/dom';

const PALETTE = ['#ff6b6b', '#ffd93d', '#6bcb77', '#4d96ff', '#c77dff', '#ff9f1c', '#2ec4b6', '#f15bb5', '#9ef01a', '#00bbf9', '#fee440', '#e76f51'];

interface SwarmNode {
  nodeId: string;
  conn: DataConnection;
  name: string;
  emoji: string;
  color: string;
  device: DeviceInfo;
  link: ConnectionKind;
  joinedAt: number;
  lastSeen: number;
}

export async function renderCoordinator(room: string): Promise<void> {
  const url = joinUrl(room);
  const status = h('span', { class: 'pill' }, 'Conectando…');
  const nodeCount = h('strong', { class: 'big' }, '0');
  const list = h('ul', { class: 'nodes' });
  const empty = h('p', { class: 'muted' }, 'Aún no hay nadie. Comparte el enlace para que se unan.');

  mount(
    h(
      'main',
      { class: 'coord' },
      h(
        'header',
        { class: 'coord-head' },
        h('h1', {}, '🌗 Equinox'),
        h('span', { class: 'muted' }, `Sala ${room}`),
        status,
      ),
      h(
        'section',
        { class: 'card share' },
        h('p', { class: 'muted small' }, 'Enlace para unirse'),
        h('code', { class: 'link' }, url),
        h('button', { class: 'primary', onclick: () => copyText(url) }, 'Copiar enlace'),
      ),
      h('section', { class: 'card' }, h('p', { class: 'muted small' }, 'Nodos conectados'), nodeCount, empty, list),
    ),
  );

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
  status.textContent = `En línea · ${ice.turn ? 'TURN activo' : 'sin TURN'}${forceRelay() ? ' · solo relay' : ''}`;
  status.className = `pill ${ice.turn ? 'ok' : 'warn'}`;

  const nodes = new Map<string, SwarmNode>();
  let colorIndex = 0;

  const render = () => {
    nodeCount.textContent = String(nodes.size);
    empty.hidden = nodes.size > 0;
    list.replaceChildren(
      ...[...nodes.values()].map((n) =>
        h(
          'li',
          {},
          h('span', { class: 'swatch', style: `background:${n.color}` }),
          h('span', { class: 'emoji' }, n.emoji),
          h('span', { class: 'name' }, n.name),
          h('span', { class: `tag ${n.device.gpu ? 'gpu' : 'cpu'}` }, n.device.gpu ? 'GPU' : 'CPU'),
          h('span', { class: 'tag' }, n.link),
          h('span', { class: 'muted small grow' }, describeDevice(n.device)),
        ),
      ),
    );
  };

  const broadcast = (msg: CoordMsg) => nodes.forEach((n) => n.conn.open && n.conn.send(msg));

  const drop = (nodeId: string) => {
    const node = nodes.get(nodeId);
    if (!node) return;
    nodes.delete(nodeId);
    node.conn.close();
    render();
    broadcast({ t: 'stats', nodes: nodes.size });
  };

  peer.on('connection', (conn) => {
    let nodeId: string | undefined;
    conn.on('data', async (raw) => {
      const msg = raw as WorkerMsg;
      if (msg.t === 'hello') {
        nodeId = msg.nodeId;
        const previous = nodes.get(nodeId);
        if (previous && previous.conn !== conn) previous.conn.close();
        const node: SwarmNode = {
          nodeId,
          conn,
          name: msg.name,
          emoji: msg.emoji,
          color: previous?.color ?? PALETTE[colorIndex++ % PALETTE.length],
          device: msg.device,
          link: '¿?',
          joinedAt: previous?.joinedAt ?? Date.now(),
          lastSeen: Date.now(),
        };
        nodes.set(nodeId, node);
        conn.send({ t: 'welcome', color: node.color, index: nodes.size } satisfies CoordMsg);
        broadcast({ t: 'stats', nodes: nodes.size });
        render();
        node.link = await connectionKind(conn.peerConnection);
        render();
        return;
      }
      const node = nodeId ? nodes.get(nodeId) : undefined;
      if (!node || node.conn !== conn) return;
      node.lastSeen = Date.now();
      if (msg.t === 'bye') drop(node.nodeId);
    });
    conn.on('close', () => {
      if (nodeId && nodes.get(nodeId)?.conn === conn) drop(nodeId);
    });
    conn.on('error', () => {
      if (nodeId && nodes.get(nodeId)?.conn === conn) drop(nodeId);
    });
  });

  // Si se cae el servidor de señalización, las conexiones abiertas siguen vivas; solo reconectamos para aceptar nuevas.
  peer.on('disconnected', () => {
    status.textContent = 'Reconectando señalización…';
    status.className = 'pill warn';
    setTimeout(() => !peer.destroyed && peer.reconnect(), 1000);
  });
  peer.on('open', () => {
    status.textContent = `En línea · ${ice.turn ? 'TURN activo' : 'sin TURN'}`;
    status.className = `pill ${ice.turn ? 'ok' : 'warn'}`;
  });

  setInterval(() => {
    const now = Date.now();
    nodes.forEach((n) => now - n.lastSeen > NODE_TIMEOUT_MS && drop(n.nodeId));
  }, 1000);

  window.addEventListener('beforeunload', () => peer.destroy());
}
