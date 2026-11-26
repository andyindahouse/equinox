import Peer, { type PeerOptions } from 'peerjs';
import { forceRelay, getIceConfig, type IceConfig } from './ice';

export interface OpenPeer {
  peer: Peer;
  ice: IceConfig;
}

export async function openPeer(id?: string): Promise<OpenPeer> {
  const ice = await getIceConfig();
  const options: PeerOptions = {
    debug: 1,
    config: {
      iceServers: ice.servers,
      iceTransportPolicy: forceRelay() ? 'relay' : 'all',
    },
  };
  const peer = id ? new Peer(id, options) : new Peer(options);
  await new Promise<void>((resolve, reject) => {
    const onOpen = () => {
      peer.off('error', onError);
      resolve();
    };
    const onError = (err: Error) => {
      peer.off('open', onOpen);
      peer.destroy();
      reject(err);
    };
    peer.once('open', onOpen);
    peer.once('error', onError);
  });
  return { peer, ice };
}

export const errorType = (err: unknown): string =>
  (err as { type?: string } | null)?.type ?? (err instanceof Error ? err.message : String(err));
