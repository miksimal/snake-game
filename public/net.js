// Cloudflare WebSocket client. Solo mode never imports a backend.
export const MAX_PLAYERS = 6;
const RECONNECT_DELAY_MS = 250;
const CONNECT_TIMEOUT_MS = 8000;
const INACTIVITY_MS = 2500;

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
  const http = url.replace(/^ws/, 'http');
  for (let attempt = 0; attempt < 2; attempt++) {
    if (attempt) await new Promise((resolve) => setTimeout(resolve, RECONNECT_DELAY_MS));
    try {
      const res = await fetch(`${http}/health`, { signal: AbortSignal.timeout(timeoutMs), cache: 'no-store' });
      if (res.ok) return true;
    } catch {}
  }
  return false;
}

export function connectRoom({ url, room, id, token, name, onState, onStatus, onIdentity }) {
  const scope = `${url}|${room}`;
  let ws = null;
  let closed = false;
  let attempt = 0;
  let desiredSteer = 0;
  let steered = false;
  let pingTimer = null;
  let inactivityTimer = null;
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

  function releaseSocket() {
    const socket = ws;
    ws = null;
    clearInterval(pingTimer);
    clearTimeout(inactivityTimer);
    try { socket?.close(); } catch {}
  }

  function reconnect(socket, code) {
    if (socket !== ws) return;
    releaseSocket();
    if (code === 4000) {
      setStatus('replaced');
      return;
    }
    const wait = Math.min(3000, RECONNECT_DELAY_MS * 2 ** attempt);
    attempt++;
    retryTimer = setTimeout(open, wait);
    setStatus('reconnecting');
  }

  function watch(socket, ms = INACTIVITY_MS) {
    clearTimeout(inactivityTimer);
    inactivityTimer = setTimeout(() => reconnect(socket), ms);
  }

  function open() {
    clearTimeout(retryTimer);
    if (closed || ws) return;
    const socket = new WebSocket(wsUrl());
    ws = socket;
    let welcomed = false;
    watch(socket, CONNECT_TIMEOUT_MS);
    socket.addEventListener('open', () => {
      if (socket !== ws) return;
      send({ type: 'hello', id: session.id, token: session.token, name });
      if (steered) send({ type: 'steer', value: desiredSteer });
      pingTimer = setInterval(() => send({ type: 'ping', t: Date.now() }), 15000);
    });
    socket.addEventListener('message', (event) => {
      if (socket !== ws) return;
      let data;
      try { data = JSON.parse(event.data); } catch { return; }
      const type = data?.type;
      if (type === 'welcome' && data.id && data.token) {
        welcomed = true;
        attempt = 0;
        session = { id: data.id, token: data.token };
        saveSession(session, scope);
        onIdentity?.(session);
      }
      if (!welcomed || socket !== ws) return;
      if (type === 'welcome' || type === 'state' || type === 'pong') watch(socket);
      if (type === 'welcome' || type === 'state') {
        setStatus('online', data);
        onState(data);
      }
    });
    socket.addEventListener('close', (event) => reconnect(socket, event.code));
    socket.addEventListener('error', () => reconnect(socket));
  }

  function onOnline() {
    if (closed || status !== 'reconnecting') return;
    releaseSocket();
    open();
  }

  globalThis.addEventListener?.('online', onOnline);
  setStatus('connecting');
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
      globalThis.removeEventListener?.('online', onOnline);
      releaseSocket();
    },
  };
}
