// Realtime multiplayer is parked for this prototype. The live game runs locally
// in main.js so playtesting needs no Supabase keys. This module keeps the old
// host/broadcast shape, now speaking continuous steer() and 60 Hz ticks, so a
// later Cloudflare Durable Object layer can reuse the same simulation.
import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';
import { SUPABASE_URL, SUPABASE_KEY } from './config.js';
import { createState, syncPlayers, step, steer, TICK_MS } from './game.js';

export const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);

export const MAX_PLAYERS = 6;
const SILENCE_MS = 2000;

export function joinArena({ room, id, name, onState, onStatus, seats = MAX_PLAYERS }) {
  const lobby = supabase.channel(`lobby:${room}`, { config: { presence: { key: id } } });

  let state = createState();
  let players = [];
  let hostId = null;
  let hostTimer = null;
  let practice = null;
  let game = null;
  let gameReady = false;
  let switching = Promise.resolve();
  let joinedAt = Date.now();
  let ready = false;
  let lastStateAt = Date.now();
  const silent = new Set();
  const key = (p) => `${p.id}:${p.joinedAt}`;

  const present = () => players.filter((p) => !silent.has(key(p)));
  const seated = () => present().slice(0, seats);
  const isHost = () => hostId === id;

  function stopHosting() {
    clearInterval(hostTimer);
    hostTimer = null;
  }

  function tick() {
    const here = seated();
    syncPlayers(state, here);
    step(state);
    state.host = id;
    if (here.length > 1 && gameReady) game.send({ type: 'broadcast', event: 'state', payload: state });
    onState(state, false);
  }

  function receive({ payload }) {
    if (isHost()) {
      if (payload.tick <= state.tick) return;
      stopHosting();
      hostId = null;
      joinedAt = Date.now();
      track();
    }
    lastStateAt = Date.now();
    state = payload;
    players.filter((p) => p.id === payload.host).forEach((p) => silent.delete(key(p)));
    onState(state, false);
  }

  function useGame(wanted) {
    switching = switching.then(async () => {
      if (wanted && !game) {
        const channel = supabase.channel(`game:${room}`, { config: { broadcast: { self: false } } });
        game = channel;
        channel
          .on('broadcast', { event: 'state' }, receive)
          .on('broadcast', { event: 'steer' }, ({ payload }) => {
            if (isHost()) steer(state, payload.id, payload.value);
          })
          .subscribe((status) => {
            if (game !== channel) return;
            gameReady = status === 'SUBSCRIBED';
            if (gameReady) lastStateAt = Date.now();
          });
      } else if (!wanted && game) {
        const old = game;
        game = null;
        gameReady = false;
        await supabase.removeChannel(old);
      }
    });
  }

  function usePractice(wanted) {
    if (wanted && !practice) {
      const local = { state: createState() };
      local.timer = setInterval(() => {
        syncPlayers(local.state, [{ id, name }]);
        step(local.state);
        onState(local.state, true);
      }, TICK_MS);
      practice = local;
    } else if (!wanted && practice) {
      clearInterval(practice.timer);
      practice = null;
    }
  }

  function elect() {
    const line = present();
    const place = line.findIndex((p) => p.id === id);
    const queue = place >= seats ? place - seats + 1 : 0;
    const playing = place >= 0 && !queue;
    hostId = line[0]?.id ?? null;
    useGame(playing);
    usePractice(queue > 0);
    if (playing && isHost()) {
      if (!hostTimer) hostTimer = setInterval(tick, TICK_MS);
    } else {
      stopHosting();
    }
    onStatus({ players: players.length, host: playing && isHost(), queue });
  }

  const track = () => { if (!document.hidden) lobby.track({ name, joinedAt }); };

  let checkedAt = Date.now();
  setInterval(() => {
    if (Date.now() - checkedAt > 1000) lastStateAt = Date.now();
    checkedAt = Date.now();
    if (!gameReady || document.hidden || isHost()) return;
    const line = seated();
    const place = line.findIndex((p) => p.id === id);
    if (place < 1 || Date.now() - lastStateAt < SILENCE_MS * place) return;
    line.slice(0, place).forEach((p) => silent.add(key(p)));
    elect();
  }, 250);

  lobby
    .on('presence', { event: 'sync' }, () => {
      players = Object.entries(lobby.presenceState())
        .map(([pid, metas]) => ({ id: pid, ...metas[metas.length - 1] }))
        .sort((a, b) => a.joinedAt - b.joinedAt || a.id.localeCompare(b.id));
      elect();
    })
    .subscribe((status) => {
      ready = status === 'SUBSCRIBED';
      if (ready) track();
      else onStatus({ error: status });
    });

  document.addEventListener('visibilitychange', () => {
    if (!ready) return;
    if (document.hidden) {
      stopHosting();
      usePractice(false);
      useGame(false);
      hostId = null;
      lobby.untrack();
    } else {
      joinedAt = Date.now();
      track();
    }
  });

  return {
    rename(next) {
      name = next;
      if (ready) track();
    },
    steer(value) {
      if (practice) steer(practice.state, id, value);
      else if (isHost()) steer(state, id, value);
      else if (gameReady) game.send({ type: 'broadcast', event: 'steer', payload: { id, value } });
    },
    turn(value) {
      this.steer(value);
    },
  };
}
