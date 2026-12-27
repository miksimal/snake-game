// Cloudflare WebSocket client. Solo mode never imports a backend.
export const MAX_PLAYERS = 6;

export function playerId() {
  try {
    const saved = sessionStorage.getItem('snake-player');
    if (saved) return saved;
    const id = crypto.randomUUID();
    sessionStorage.setItem('snake-player', id);
    return id;
  } catch {
    return crypto.randomUUID();
  }
}

export function roomSlug(value) {
  const slug = String(value || 'main').trim().toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 32);
  return slug || 'main';
}

export function serverUrl(configUrl, search = '') {
  const params = new URLSearchParams(search);
  return (params.get('server') || configUrl || '').replace(/\/$/, '');
}

export function connectRoom({ url, room, id, name, onState, onStatus }) {
  let ws = null;
  let closed = false;
  let attempt = 0;
  let lastSteer = null;
  let pingTimer = null;
  let retryTimer = null;
  let status = 'connecting';

  const setStatus = (next, extra = {}) => {
    status = next;
    onStatus({ status, players: extra.players ?? 0, queue: extra.queue ?? 0, seat: extra.seat ?? null });
  };

  function wsUrl() {
    const base = url.replace(/^http/, 'ws');
    return `${base}/ws/${encodeURIComponent(room)}`;
  }

  function send(payload) {
    if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(payload));
  }

  function open() {
    if (closed) return;
    setStatus(attempt ? 'reconnecting' : 'connecting');
    ws = new WebSocket(wsUrl());
    ws.addEventListener('open', () => {
      attempt = 0;
      send({ type: 'hello', id, name });
      setStatus('online');
      clearInterval(pingTimer);
      pingTimer = setInterval(() => send({ type: 'ping', t: Date.now() }), 15000);
    });
    ws.addEventListener('message', (event) => {
      let data;
      try { data = JSON.parse(event.data); } catch { return; }
      if (data.type === 'welcome' || data.type === 'state') {
        setStatus('online', data);
        onState(data);
      }
    });
    ws.addEventListener('close', () => {
      clearInterval(pingTimer);
      if (closed) return;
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
    steer(value) {
      if (value === lastSteer) return;
      lastSteer = value;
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
