// Authoritative room logic. Pure JS so Node tests and the Durable Object share it.
import {
  createState, syncPlayers, step, steer, TICK_MS, DEFAULT_TUNING,
} from '../public/game.js';

export const MAX_SEATS = 6;
export const SNAPSHOT_EVERY = 3; // 20 Hz from a 60 Hz sim
export const GRACE_MS = 20_000;
export { TICK_MS };

const ROOM_RE = /^[a-z0-9][a-z0-9-]{0,31}$/;

export function sanitizeRoom(value) {
  const slug = String(value || 'main').trim().toLowerCase().replace(/[^a-z0-9-]/g, '').replace(/^-+|-+$/g, '').slice(0, 32);
  return ROOM_RE.test(slug) ? slug : 'main';
}

function mint() {
  try {
    if (globalThis.crypto?.randomUUID) return crypto.randomUUID();
  } catch {}
  return `p-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function createRoom() {
  return {
    state: createState(),
    members: [], // { id, name, connected, disconnectedAt, lastSteer, joinedAt }
    pendingEvents: [],
    ticksSinceSnap: 0,
    running: false,
  };
}

function member(room, id) {
  return room.members.find((m) => m.id === id);
}

function seated(room, now = Date.now()) {
  return room.members
    .filter((m) => m.connected || (m.disconnectedAt && now - m.disconnectedAt < GRACE_MS))
    .sort((a, b) => a.joinedAt - b.joinedAt || a.id.localeCompare(b.id))
    .slice(0, MAX_SEATS);
}

function queued(room, now = Date.now()) {
  const taken = new Set(seated(room, now).map((m) => m.id));
  return room.members.filter((m) => (m.connected || (m.disconnectedAt && now - m.disconnectedAt < GRACE_MS)) && !taken.has(m.id));
}

function humansForSim(room, now = Date.now()) {
  return seated(room, now).map((m) => ({ id: m.id, name: m.name }));
}

export function shouldRun(room, now = Date.now()) {
  return room.members.some((m) => m.connected || (m.disconnectedAt && now - m.disconnectedAt < GRACE_MS));
}

export function joinRoom(room, { id, name, token }, now = Date.now()) {
  expireGrace(room, now);
  const clean = String(name || 'Noodle').trim().slice(0, 14) || 'Noodle';
  const existing = id ? member(room, id) : null;
  if (existing && token && existing.token === token) {
    existing.name = clean;
    existing.connected = true;
    existing.disconnectedAt = 0;
    return existing;
  }
  const next = {
    id: mint(),
    token: mint(),
    name: clean,
    connected: true,
    disconnectedAt: 0,
    lastSteer: 0,
    joinedAt: now,
  };
  room.members.push(next);
  return next;
}

export function leaveRoom(room, id, now = Date.now()) {
  const existing = member(room, id);
  if (!existing) return;
  existing.connected = false;
  existing.disconnectedAt = now;
}

export function renamePlayer(room, id, name) {
  const existing = member(room, id);
  if (!existing) return;
  existing.name = String(name || existing.name).trim().slice(0, 14) || existing.name;
}

export function steerPlayer(room, id, value) {
  const existing = member(room, id);
  if (!existing) return;
  const next = Math.max(-1, Math.min(1, Number(value) || 0));
  existing.lastSteer = next;
  existing.connected = true;
  steer(room.state, id, next);
}

export function expireGrace(room, now = Date.now()) {
  room.members = room.members.filter((m) => m.connected || (m.disconnectedAt && now - m.disconnectedAt < GRACE_MS));
}

export function tickRoom(room, now = Date.now(), rand = Math.random) {
  expireGrace(room, now);
  if (!shouldRun(room, now)) {
    const keep = new Set(room.members.map((m) => m.id));
    room.state.snakes = room.state.snakes.filter((s) => s.bot || keep.has(s.id));
    room.running = false;
    return null;
  }
  room.running = true;
  const humans = humansForSim(room, now);
  syncPlayers(room.state, humans);
  for (const person of seated(room, now)) {
    if (person.connected && room.state.manual[person.id]) steer(room.state, person.id, person.lastSteer);
    else if (!person.connected) {
      // Keep the last steer during the grace window; otherwise bots drive.
      if (room.state.manual[person.id]) steer(room.state, person.id, person.lastSteer);
    }
  }
  step(room.state, rand);
  if (room.state.events.length) room.pendingEvents.push(...room.state.events);
  room.ticksSinceSnap++;
  if (room.ticksSinceSnap < SNAPSHOT_EVERY) return null;
  room.ticksSinceSnap = 0;
  return snapshot(room, now);
}

function compactSnake(s) {
  return {
    id: s.id,
    name: s.name,
    c: s.c,
    bot: !!s.bot,
    x: s.x,
    y: s.y,
    heading: s.heading,
    steer: s.steer,
    speed: s.speed,
    length: s.length,
    segs: s.segs,
    score: s.score,
    alive: s.alive,
    fast: s.fast,
    slipstream: s.slipstream ?? 0,
    shield: s.shield,
    respawn: s.respawn,
    joining: s.joining,
  };
}

export function snapshot(room, now = Date.now(), playerId = null, consumeEvents = true) {
  const events = consumeEvents ? room.pendingEvents : [...room.pendingEvents];
  if (consumeEvents) room.pendingEvents = [];
  const seats = seated(room, now);
  const wait = queued(room, now);
  const seat = playerId
    ? (seats.some((m) => m.id === playerId) ? 'playing' : wait.some((m) => m.id === playerId) ? 'queue' : 'spectate')
    : null;
  return {
    type: 'state',
    tick: room.state.tick,
    round: room.state.round,
    phase: room.state.phase,
    timer: room.state.timer,
    winner: room.state.winner,
    crown: room.state.crown,
    train: room.state.train,
    goldenRush: room.state.goldenRush,
    snakes: room.state.snakes.map(compactSnake),
    food: room.state.food,
    events,
    tuning: room.state.tuning || DEFAULT_TUNING,
    manual: room.state.manual,
    players: room.members.filter((m) => m.connected).length,
    queue: wait.length,
    seat,
    you: playerId,
  };
}

export function seatInfo(room, playerId, now = Date.now()) {
  const seats = seated(room, now);
  const wait = queued(room, now);
  const place = wait.findIndex((m) => m.id === playerId);
  return {
    seat: seats.some((m) => m.id === playerId) ? 'playing' : place >= 0 ? 'queue' : 'spectate',
    queue: place >= 0 ? place + 1 : 0,
    players: room.members.filter((m) => m.connected).length,
  };
}
