// Realtime: Presence tracks who is in the arena and elects a host,
// Broadcast carries turns (players -> host) and state (host -> players).
import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';
import { SUPABASE_URL, SUPABASE_KEY } from './config.js';
import { createState, syncPlayers, step, turn, TICK_MS } from './game.js';

export const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);

const MAX_PLAYERS = 8;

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
    hostId = players[0]?.id ?? null;
    if (isHost() && !timer) {
      timer = setInterval(tick, TICK_MS);
    } else if (!isHost() && timer) {
      clearInterval(timer);
      timer = null;
    }
    onStatus({ players: players.length, host: isHost(), full: players.findIndex((p) => p.id === id) >= MAX_PLAYERS });
  }

  const track = () => channel.track({ name, joinedAt });

  channel
    .on('presence', { event: 'sync' }, elect)
    .on('broadcast', { event: 'state' }, ({ payload }) => {
      if (isHost()) return;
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
      track();
    }
  });

  return {
    rename(next) {
      name = next;
      if (ready && !document.hidden) track();
    },
    turn(dir) {
      if (isHost()) turn(state, id, dir);
      else if (ready) channel.send({ type: 'broadcast', event: 'turn', payload: { id, dir } });
    },
  };
}
