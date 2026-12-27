import { ArenaRoom, sanitizeRoom } from './arena.js';

export { ArenaRoom };

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method === 'OPTIONS') return new Response(null, { headers: cors });

    if (url.pathname === '/health') {
      return Response.json({ ok: true, service: 'snake-arena' }, { headers: cors });
    }

    const match = url.pathname.match(/^\/ws\/([^/]+)$/);
    if (match) {
      const room = sanitizeRoom(decodeURIComponent(match[1]));
      const id = env.ARENA.idFromName(room);
      return env.ARENA.get(id).fetch(request);
    }

    return new Response('Snake Arena worker', { headers: cors });
  },
};
