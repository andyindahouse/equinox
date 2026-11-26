const ANIMALS = ['lince', 'orca', 'puma', 'koala', 'zorro', 'tigre', 'cuervo', 'panda', 'lobo', 'nutria', 'bisonte', 'jaguar', 'ballena', 'gacela'];
const ADJECTIVES = ['azul', 'verde', 'gris', 'veloz', 'feliz', 'audaz', 'fugaz', 'lunar', 'solar', 'estelar', 'polar', 'valiente', 'gigante', 'brillante'];

const pick = <T>(list: readonly T[]): T => list[Math.floor(Math.random() * list.length)];

export function newRoomCode(): string {
  return `${pick(ANIMALS)}-${pick(ADJECTIVES)}-${10 + Math.floor(Math.random() * 90)}`;
}

// El servidor público de PeerJS es compartido: el prefijo evita colisiones con otros usuarios.
export const coordinatorPeerId = (room: string): string => `equinox-v1-${room}`;

// Solo `?relay` pasa al worker: el resto de parámetros son del coordinador y alargarían el QR.
export function joinUrl(room: string): string {
  const relay = new URLSearchParams(location.search).has('relay') ? '?relay' : '';
  return `${location.origin}${location.pathname}${relay}#join=${room}`;
}

export const randomId = (): string => crypto.randomUUID().slice(0, 8);

export { pick };
