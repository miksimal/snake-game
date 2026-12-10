// Realtime: Presence tracks who is in the arena and elects a host,
// Broadcast carries turns (players -> host) and state (host -> players).
import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';
import { SUPABASE_URL, SUPABASE_KEY } from './config.js';
import { createState, syncPlayers, step, turn, TICK_MS } from './game.js';

export const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);

const MAX_PLAYERS = 8;
const SILENCE_MS = 1500; // how long a host may go quiet before the next player takes over

export function joinArena({ room, id, name, onState, onStatus }) {
  const channel = supabase.channel(`arena:${room}`, {
    config: { broadcast: { self: false }, presence: { key: id } },
  });

  let state = createState();
  let players = [];
  let hostId = null;
  let timer = null;
  let joinedAt = Date.now();
  let ready = false;

  let lastStateAt = Date.now();
  const silent = new Set(); // hosts that stopped sending without leaving
  const seat = (p) => `${p.id}:${p.joinedAt}`;

  const isHost = () => hostId === id;

  function tick() {
    syncPlayers(state, players.slice(0, MAX_PLAYERS));
    step(state);
    channel.send({ type: 'broadcast', event: 'state', payload: state });
    onState(state);
  }

  function elect() {
    players = Object.entries(channel.presenceState())
      .map(([key, metas]) => ({ id: key, ...metas[metas.length - 1] }))
      .sort((a, b) => a.joinedAt - b.joinedAt || a.id.localeCompare(b.id));
    hostId = players.find((p) => !silent.has(seat(p)))?.id ?? null;
    if (isHost() && !timer) {
      timer = setInterval(tick, TICK_MS);
      lastStateAt = Date.now();
    } else if (!isHost() && timer) {
      clearInterval(timer);
      timer = null;
    }
    onStatus({ players: players.length, host: isHost(), full: players.findIndex((p) => p.id === id) >= MAX_PLAYERS });
  }

  // Hidden pages never join the queue: their timers are too slow to host.
  const track = () => { if (!document.hidden) channel.track({ name, joinedAt }); };

  // A locked or disconnected phone can linger in Presence, so watch for silence too.
  // Each player waits a bit longer than the one ahead, so only one takes over.
  setInterval(() => {
    if (!ready || document.hidden || isHost()) return;
    const queue = players.filter((p) => !silent.has(seat(p)));
    const place = queue.findIndex((p) => p.id === id);
    if (place < 1 || Date.now() - lastStateAt < SILENCE_MS * place) return;
    queue.slice(0, place).forEach((p) => silent.add(seat(p)));
    elect();
  }, 250);

  channel
    .on('presence', { event: 'sync' }, elect)
    .on('broadcast', { event: 'state' }, ({ payload }) => {
      if (isHost()) {
        if (payload.tick <= state.tick) return;
        // We stalled and someone else carried on: follow them and go to the back of the queue.
        clearInterval(timer);
        timer = null;
        hostId = null;
        joinedAt = Date.now();
        track();
      }
      lastStateAt = Date.now();
      state = payload;
      onState(state);
    })
    .on('broadcast', { event: 'turn' }, ({ payload }) => {
      if (isHost()) turn(state, payload.id, payload.dir);
    })
    .subscribe((status) => {
      ready = status === 'SUBSCRIBED';
      if (ready) track();
      else onStatus({ error: status });
    });

  // Phones throttle background tabs, so a hidden player gives up the host role.
  document.addEventListener('visibilitychange', () => {
    if (!ready) return;
    if (document.hidden) {
      clearInterval(timer);
      timer = null;
      hostId = null;
      channel.untrack();
    } else {
      joinedAt = Date.now();
      lastStateAt = Date.now();
      track();
    }
  });

  return {
    rename(next) {
      name = next;
      if (ready) track();
    },
    turn(dir) {
      if (isHost()) turn(state, id, dir);
      else if (ready) channel.send({ type: 'broadcast', event: 'turn', payload: { id, dir } });
    },
  };
}
