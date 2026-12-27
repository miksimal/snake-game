// SQLite-backed Durable Object. One instance per room slug.
import {
  createRoom, joinRoom, leaveRoom, renamePlayer, steerPlayer, tickRoom,
  snapshot, shouldRun, TICK_MS, sanitizeRoom,
} from '../room.js';

export class ArenaRoom {
  constructor(ctx, env) {
    this.ctx = ctx;
    this.env = env;
    this.room = createRoom();
    this.timer = null;
    this.ready = this.ctx.blockConcurrencyWhile(async () => {
      const saved = await this.ctx.storage.get('room');
      if (saved) this.room = saved;
      if (this.ctx.getWebSockets().some((ws) => this.attachment(ws).id) && shouldRun(this.room)) {
        this.startLoop();
      }
    });
  }

  async persist() {
    await this.ctx.storage.put('room', this.room);
  }

  sockets() {
    return this.ctx.getWebSockets();
  }

  attachment(ws) {
    return ws.deserializeAttachment() || {};
  }

  startLoop() {
    if (this.timer || !shouldRun(this.room)) return;
    this.room.running = true;
    this.timer = setInterval(() => this.onTick(), TICK_MS);
  }

  stopLoop() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.room.running = false;
  }

  async onTick() {
    await this.ready;
    const snap = tickRoom(this.room);
    if (!shouldRun(this.room)) {
      this.stopLoop();
      await this.persist();
      return;
    }
    if (snap) this.broadcast(snap);
  }

  broadcast(base) {
    for (const ws of this.sockets()) {
      const { id } = this.attachment(ws);
      const payload = id ? { ...base, ...seatFields(this.room, id), you: id } : base;
      try { ws.send(JSON.stringify(payload)); } catch {}
    }
  }

  send(ws, payload) {
    try { ws.send(JSON.stringify(payload)); } catch {}
  }

  async fetch(request) {
    await this.ready;
    if (request.headers.get('Upgrade') !== 'websocket') {
      return new Response('expected websocket', { status: 426 });
    }
    const pair = new WebSocketPair();
    this.ctx.acceptWebSocket(pair[1]);
    return new Response(null, { status: 101, webSocket: pair[0] });
  }

  async webSocketMessage(ws, message) {
    await this.ready;
    let data;
    try { data = JSON.parse(typeof message === 'string' ? message : new TextDecoder().decode(message)); }
    catch { return; }

    if (data.type === 'hello') {
      if (this.attachment(ws).id) return;
      const person = joinRoom(this.room, {
        id: String(data.id || '').slice(0, 64),
        token: String(data.token || '').slice(0, 64),
        name: data.name,
      });
      for (const other of this.sockets()) {
        if (other !== ws && this.attachment(other).id === person.id) {
          try { other.close(4000, 'replaced'); } catch {}
        }
      }
      ws.serializeAttachment({ id: person.id });
      this.startLoop();
      this.send(ws, {
        type: 'welcome',
        id: person.id,
        token: person.token,
        ...snapshot(this.room, Date.now(), person.id, false),
      });
      await this.persist();
      return;
    }

    const { id } = this.attachment(ws);
    if (!id) return;
    if (data.type === 'steer') steerPlayer(this.room, id, data.value);
    if (data.type === 'rename') renamePlayer(this.room, id, data.name);
    if (data.type === 'ping') this.send(ws, { type: 'pong', t: data.t || Date.now() });
  }

  async webSocketClose(ws) {
    await this.ready;
    const { id } = this.attachment(ws);
    const stillHere = id && this.sockets().some((other) => other !== ws && this.attachment(other).id === id);
    if (id && !stillHere) leaveRoom(this.room, id);
    if (!shouldRun(this.room)) this.stopLoop();
    else this.startLoop();
    await this.persist();
  }

  async webSocketError(ws) {
    await this.webSocketClose(ws);
  }
}

function seatFields(room, id) {
  const snap = snapshot(room, Date.now(), id, false);
  return { seat: snap.seat, queue: snap.queue, players: snap.players };
}

export { sanitizeRoom };
