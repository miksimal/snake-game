import { ArenaRoom, sanitizeRoom } from './arena.js';

export { ArenaRoom };

const LOCAL_ORIGIN = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;

export function isAllowedOrigin(origin, requestUrl) {
  if (typeof origin !== 'string' || !origin) return false;
  if (LOCAL_ORIGIN.test(origin)) return true;
  try {
    return Boolean(requestUrl) && origin === new URL(requestUrl).origin;
  } catch {
    return false;
  }
}

function corsHeaders(origin, requestUrl) {
  const headers = {
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    Vary: 'Origin',
  };
  if (origin && isAllowedOrigin(origin, requestUrl)) {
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

    if (origin && !isAllowedOrigin(origin, request.url)) return forbidden();
    if (wsMatch && !isAllowedOrigin(origin, request.url)) return forbidden();

    const headers = corsHeaders(origin, request.url);
    if (request.method === 'OPTIONS') return new Response(null, { headers });

    if (url.pathname === '/health') {
      return Response.json({ ok: true, service: 'snake-arena' }, { headers });
    }

    if (wsMatch) {
      const room = sanitizeRoom(decodeURIComponent(wsMatch[1]));
      const id = env.ARENA.idFromName(room);
      return env.ARENA.get(id).fetch(request);
    }

    return new Response('Not found', { status: 404, headers });
  },
};
