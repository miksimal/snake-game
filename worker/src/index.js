import { ArenaRoom, sanitizeRoom } from './arena.js';

export { ArenaRoom };

const PRODUCTION_ORIGIN = 'https://snake-game-two-taupe-81.vercel.app';
const PREVIEW_ORIGIN = /^https:\/\/snake-game-[a-z0-9-]+-miksimals-projects\.vercel\.app$/;
const LOCAL_ORIGIN = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;

export function isAllowedOrigin(origin) {
  if (typeof origin !== 'string' || !origin) return false;
  return origin === PRODUCTION_ORIGIN
    || PREVIEW_ORIGIN.test(origin)
    || LOCAL_ORIGIN.test(origin);
}

function corsHeaders(origin) {
  const headers = {
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    Vary: 'Origin',
  };
  if (origin && isAllowedOrigin(origin)) {
    headers['Access-Control-Allow-Origin'] = origin;
  }
  return headers;
}

function forbidden() {
  return new Response('Forbidden', { status: 403 });
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin');
    const url = new URL(request.url);
    const wsMatch = url.pathname.match(/^\/ws\/([^/]+)$/);

    if (origin && !isAllowedOrigin(origin)) return forbidden();
    if (wsMatch && !isAllowedOrigin(origin)) return forbidden();

    const headers = corsHeaders(origin);
    if (request.method === 'OPTIONS') return new Response(null, { headers });

    if (url.pathname === '/health') {
      return Response.json({ ok: true, service: 'snake-arena' }, { headers });
    }

    if (wsMatch) {
      const room = sanitizeRoom(decodeURIComponent(wsMatch[1]));
      const id = env.ARENA.idFromName(room);
      return env.ARENA.get(id).fetch(request);
    }

    return new Response('Snake Arena worker', { headers });
  },
};
