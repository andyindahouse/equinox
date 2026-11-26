const FALLBACK_STUN: RTCIceServer[] = [
  { urls: 'stun:stun.cloudflare.com:3478' },
  { urls: 'stun:stun.l.google.com:19302' },
];

export interface IceConfig {
  servers: RTCIceServer[];
  turn: boolean;
}

// Credenciales TURN temporales desde la Pages Function. En local (sin función) cae a STUN.
export async function getIceConfig(): Promise<IceConfig> {
  try {
    const res = await fetch('/api/turn', { signal: AbortSignal.timeout(4000) });
    if (res.ok && res.headers.get('content-type')?.includes('application/json')) {
      const body = (await res.json()) as { iceServers?: RTCIceServer[]; turn?: boolean };
      if (body.turn && body.iceServers?.length) return { servers: body.iceServers, turn: true };
    }
  } catch {
    // Sin TURN: seguimos con STUN.
  }
  return { servers: FALLBACK_STUN, turn: false };
}

// `?relay` en la URL obliga a que todo el tráfico pase por TURN (para probarlo).
export const forceRelay = (): boolean => new URLSearchParams(location.search).has('relay');

export type ConnectionKind = 'directa' | 'TURN' | '¿?';

export async function connectionKind(pc: RTCPeerConnection | undefined): Promise<ConnectionKind> {
  if (!pc) return '¿?';
  try {
    const stats = await pc.getStats();
    let pairId: string | undefined;
    stats.forEach((s) => {
      if (s.type === 'transport' && s.selectedCandidatePairId) pairId = s.selectedCandidatePairId;
    });
    // Firefox no expone selectedCandidatePairId: usamos el par nominado y exitoso.
    if (!pairId) {
      stats.forEach((s) => {
        if (s.type === 'candidate-pair' && s.nominated && s.state === 'succeeded') pairId = s.id;
      });
    }
    const pair = pairId ? stats.get(pairId) : undefined;
    if (!pair) return '¿?';
    const local = stats.get(pair.localCandidateId);
    const remote = stats.get(pair.remoteCandidateId);
    return local?.candidateType === 'relay' || remote?.candidateType === 'relay' ? 'TURN' : 'directa';
  } catch {
    return '¿?';
  }
}
