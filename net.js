// Cloudflare WebSocket client. Solo mode never imports a backend.
export const MAX_PLAYERS = 6;

function makeId() {
  try {
    if (globalThis.crypto?.randomUUID) return crypto.randomUUID();
  } catch {}
  return `p-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function sessionKey(scope = '') {
  return scope ? `snake-session:${scope}` : 'snake-session';
}

export function playerSession(scope = '') {
  try {
    const saved = JSON.parse(sessionStorage.getItem(sessionKey(scope)) || 'null');
    if (saved?.id && saved?.token) return saved;
  } catch {}
  return { id: makeId(), token: '' };
}

export function saveSession(session, scope = '') {
  try { sessionStorage.setItem(sessionKey(scope), JSON.stringify(session)); } catch {}
}

export function playerId() {
  return playerSession().id;
}

export function roomSlug(value) {
  const slug = String(value || 'main').trim().toLowerCase().replace(/[^a-z0-9-]/g, '').replace(/^-+|-+$/g, '').slice(0, 32);
  return slug || 'main';
}

export function roomLink(code, href = globalThis.location?.href || 'http://localhost/') {
  const next = new URL(href);
  next.searchParams.set('room', roomSlug(code || next.searchParams.get('room') || 'main'));
  next.searchParams.delete('solo');
  return next.toString();
}

export function serverUrl(configUrl, search = '') {
  const params = new URLSearchParams(search);
  if (params.get('solo') === '1') return '';
  return (params.get('server') || configUrl || '').replace(/\/$/, '');
}

export async function workerReachable(url, timeoutMs = 2500) {
  if (!url) return false;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return false;
  const http = url.replace(/^ws/, 'http');
  try {
    const res = await fetch(`${http}/health`, { signal: AbortSignal.timeout(timeoutMs) });
    return res.ok;
  } catch {
    return false;
  }
}

export function connectRoom({ url, room, id, token, name, onState, onStatus, onIdentity }) {
  const scope = `${url}|${room}`;
  let ws = null;
  let closed = false;
  let attempt = 0;
  let desiredSteer = 0;
  let steered = false;
  let pingTimer = null;
  let retryTimer = null;
  let status = 'connecting';
  let session = { id, token: token || '' };

  const setStatus = (next, extra = {}) => {
    status = next;
    onStatus({ status, players: extra.players ?? 0, queue: extra.queue ?? 0, seat: extra.seat ?? null });
  };

  function wsUrl() {
    const base = url.replace(/^http/, 'ws');
    return `${base}/ws/${encodeURIComponent(room)}`;
  }

  function send(payload) {
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
      return true;
    }
    return false;
  }

  function open() {
    if (closed) return;
    setStatus(attempt ? 'reconnecting' : 'connecting');
    ws = new WebSocket(wsUrl());
    ws.addEventListener('open', () => {
      attempt = 0;
      send({ type: 'hello', id: session.id, token: session.token, name });
      if (steered) send({ type: 'steer', value: desiredSteer });
      setStatus('online');
      clearInterval(pingTimer);
      pingTimer = setInterval(() => send({ type: 'ping', t: Date.now() }), 15000);
    });
    ws.addEventListener('message', (event) => {
      let data;
      try { data = JSON.parse(event.data); } catch { return; }
      if (data.id && data.token) {
        session = { id: data.id, token: data.token };
        saveSession(session, scope);
        onIdentity?.(session);
      }
      if (data.type === 'welcome' || data.type === 'state') {
        setStatus('online', data);
        onState(data);
      }
    });
    ws.addEventListener('close', (event) => {
      clearInterval(pingTimer);
      if (closed) return;
      if (event.code === 4000) {
        setStatus('replaced');
        return;
      }
      const wait = Math.min(8000, 500 * 2 ** attempt);
      attempt++;
      setStatus('reconnecting');
      retryTimer = setTimeout(open, wait);
    });
    ws.addEventListener('error', () => {
      try { ws.close(); } catch {}
    });
  }

  open();

  return {
    get status() { return status; },
    get id() { return session.id; },
    steer(value) {
      desiredSteer = value;
      steered = true;
      send({ type: 'steer', value });
    },
    rename(next) {
      name = next;
      send({ type: 'rename', name });
    },
    close() {
      closed = true;
      clearTimeout(retryTimer);
      clearInterval(pingTimer);
      try { ws?.close(); } catch {}
    },
  };
}
