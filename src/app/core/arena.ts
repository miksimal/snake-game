// Realtime, on two channels:
//   lobby: Presence only. Everyone is here, in arrival order; that decides seats, queue and host.
//   game:  Broadcast only. Just the seated players, so people queueing cost no game traffic.
// The first player is the host: it runs the game and sends the state to the others.
import { createClient, type RealtimeChannel } from '@supabase/supabase-js';
import { SUPABASE_KEY, SUPABASE_URL } from './config';
import {
  createState,
  step,
  syncPlayers,
  TICK_MS,
  turn,
  type Direction,
  type GameState,
  type PlayerInfo,
} from './game';

export const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);

export const MAX_PLAYERS = 6;
const SILENCE_MS = 2000;

export interface ArenaPlayer extends PlayerInfo {
  joinedAt: number;
}

export interface ArenaStatus {
  players: number;
  host?: boolean;
  queue?: number;
  error?: string;
}

export interface ArenaOptions {
  room: string;
  id: string;
  name: string;
  seats?: number;
  onState(state: GameState, practice: boolean): void;
  onStatus(status: ArenaStatus): void;
}

export interface ArenaConnection {
  rename(next: string): void;
  turn(dir: Direction): void;
}

export function joinArena({
  room,
  id,
  name,
  onState,
  onStatus,
  seats = MAX_PLAYERS,
}: ArenaOptions): ArenaConnection {
  const lobby = supabase.channel(`lobby:${room}`, { config: { presence: { key: id } } });

  let state = createState();
  let players: ArenaPlayer[] = [];
  let hostId: string | null = null;
  let hostTimer: ReturnType<typeof setInterval> | null = null;
  let practice: { state: GameState; timer: ReturnType<typeof setInterval> } | null = null;
  let game: RealtimeChannel | null = null;
  let gameReady = false;
  let switching = Promise.resolve();
  let joinedAt = Date.now();
  let ready = false;
  let lastStateAt = Date.now();
  const silent = new Set<string>();
  const key = (p: ArenaPlayer) => `${p.id}:${p.joinedAt}`;

  const present = () => players.filter((p) => !silent.has(key(p)));
  const seated = () => present().slice(0, seats);
  const isHost = () => hostId === id;

  function stopHosting() {
    if (hostTimer) clearInterval(hostTimer);
    hostTimer = null;
  }

  function tick() {
    const here = seated();
    syncPlayers(state, here);
    step(state);
    state.host = id;
    if (here.length > 1 && gameReady)
      void game?.send({ type: 'broadcast', event: 'state', payload: state });
    onState(state, false);
  }

  function receive({ payload }: { payload: GameState }) {
    if (isHost()) {
      if (payload.tick <= state.tick) return;
      // We stalled and someone else carried on: follow them and go to the back of the line.
      stopHosting();
      hostId = null;
      joinedAt = Date.now();
      track();
    }
    lastStateAt = Date.now();
    state = payload;
    // Hearing from a host clears any earlier suspicion that it had gone.
    players.filter((p) => p.id === payload.host).forEach((p) => silent.delete(key(p)));
    onState(state, false);
  }

  // Channel changes run one at a time, so a rejoin never races the leave before it.
  function useGame(wanted: boolean) {
    switching = switching.then(async () => {
      if (wanted && !game) {
        const channel = supabase.channel(`game:${room}`, {
          config: { broadcast: { self: false } },
        });
        game = channel;
        channel
          .on('broadcast', { event: 'state' }, receive)
          .on('broadcast', { event: 'turn' }, ({ payload }) => {
            if (isHost()) turn(state, payload.id, payload.dir);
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

  // A private bots-only game on this device while the arena is full.
  function usePractice(wanted: boolean) {
    if (wanted && !practice) {
      const local = {
        state: createState(),
        timer: null as ReturnType<typeof setInterval> | null,
      };
      local.timer = setInterval(() => {
        syncPlayers(local.state, [{ id, name }]);
        step(local.state);
        onState(local.state, true);
      }, TICK_MS);
      practice = local as { state: GameState; timer: ReturnType<typeof setInterval> };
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

  // Hidden pages leave the line: their timers are too slow to host or play.
  const track = () => {
    if (!document.hidden) void lobby.track({ name, joinedAt });
  };

  // A locked or disconnected phone can linger in Presence, so watch for silence too.
  // Each player waits a bit longer than the one ahead, so only one takes over.
  let checkedAt = Date.now();
  setInterval(() => {
    // If this page itself stalled, that silence is ours, not the host's.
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
      const presence = lobby.presenceState() as Record<
        string,
        { name: string; joinedAt: number }[]
      >;
      players = Object.entries(presence)
        .map(([pid, metas]) => ({ id: pid, ...metas[metas.length - 1] }))
        .sort((a, b) => a.joinedAt - b.joinedAt || a.id.localeCompare(b.id));
      elect();
    })
    .subscribe((status) => {
      ready = status === 'SUBSCRIBED';
      if (ready) track();
      else onStatus({ error: status, players: players.length });
    });

  document.addEventListener('visibilitychange', () => {
    if (!ready) return;
    if (document.hidden) {
      stopHosting();
      usePractice(false);
      useGame(false);
      hostId = null;
      void lobby.untrack();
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
    turn(dir) {
      if (practice) turn(practice.state, id, dir);
      else if (isHost()) turn(state, id, dir);
      else if (gameReady)
        void game?.send({ type: 'broadcast', event: 'turn', payload: { id, dir } });
    },
  };
}
