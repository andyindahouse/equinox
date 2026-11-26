// Cloudflare Pages Function: entrega credenciales TURN temporales sin exponer la clave.
// Secretos (Pages → Settings → Variables and secrets, o .dev.vars en local):
//   TURN_KEY_ID, TURN_KEY_API_TOKEN

interface Env {
  TURN_KEY_ID?: string;
  TURN_KEY_API_TOKEN?: string;
}

interface IceServer {
  urls: string | string[];
  username?: string;
  credential?: string;
}

const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
  });

export const onRequestGet = async ({ env }: { env: Env }): Promise<Response> => {
  if (!env.TURN_KEY_ID || !env.TURN_KEY_API_TOKEN) return json({ turn: false, iceServers: [] });

  const res = await fetch(
    `https://rtc.live.cloudflare.com/v1/turn/keys/${env.TURN_KEY_ID}/credentials/generate-ice-servers`,
    {
      method: 'POST',
      headers: { Authorization: `Bearer ${env.TURN_KEY_API_TOKEN}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ ttl: 6 * 3600 }),
    },
  );
  if (!res.ok) return json({ turn: false, iceServers: [], error: res.status }, 502);

  const { iceServers } = (await res.json()) as { iceServers: IceServer[] };
  // El puerto 53 está bloqueado en navegadores y solo provoca esperas.
  const cleaned = iceServers.map((s) => ({
    ...s,
    urls: (Array.isArray(s.urls) ? s.urls : [s.urls]).filter((u) => !/:53(\?|$)/.test(u)),
  }));
  return json({ turn: true, iceServers: cleaned });
};
