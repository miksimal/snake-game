import { advance, cloneBoard, createState, turn } from '../shared/sim.js';

function roomCode() {
  return new URLSearchParams(location.search).get('room') || 'main';
}

export function serverUrl() {
  const query = new URLSearchParams(location.search).get('server');
  const raw = (query != null ? query : (import.meta.env.VITE_COLYSEUS_URL || '')).trim();
  if (!raw) return '';
  if (/^(https?|wss?):\/\//.test(raw)) return raw;
  return `wss://${raw}`;
}

function fromSchema(state) {
  const snakes = [];
  state.snakes?.forEach?.((snake, id) => {
    const body = [];
    const source = snake.body;
    if (source) for (let i = 0; i < source.length; i++) body.push([source[i].x, source[i].y]);
    snakes.push({
      id: snake.id || id,
      name: snake.name,
      c: snake.c,
      d: snake.d,
      aim: snake.aim,
      alive: !!snake.alive,
      bot: !!snake.bot,
      score: snake.score,
      fast: snake.fast,
      ghost: snake.ghost,
      steered: !!snake.steered,
      b: body,
    });
  });
  const food = [];
  const items = state.food;
  if (items) for (let i = 0; i < items.length; i++) food.push([items[i].x, items[i].y, items[i].kind || 0]);
  return {
    tick: state.tick,
    phase: state.phase,
    timer: state.timer,
    round: state.round,
    winner: state.winnerId ? { id: state.winnerId, name: state.winnerName, c: state.winnerC } : null,
    crown: state.crown || null,
    snakes,
    food,
  };
}

export function createSession({ id, getName, onStatus, onEvents }) {
  let mode = 'solo';
  let state = createState();
  let room = null;
  let onlinePrev = null;
  let onlineCur = null;
  let onlineAt = 0;
  let predicted = null;
  let predictedAt = 0;
  let pending = null;
  let latest = null;
  let snap = null;
  let prevSnap = null;

  const activeId = () => (mode === 'online' && room ? room.sessionId : id);

  function players() {
    return [{ id, name: getName() }];
  }

  function reconcile(board) {
    const me = board.snakes.find((s) => s.id === activeId());
    if (!me || predicted == null) return;
    if (me.aim === predicted) predicted = null;
    else if (performance.now() - predictedAt > 400) predicted = null;
  }

  function presentOnline() {
    if (!onlineCur) {
      return { prev: prevSnap, cur: snap, alpha: Math.min(1, state._acc / 120), predictedAim: predicted };
    }
    reconcile(onlineCur);
    latest = onlineCur;
    const alpha = Math.min(1, (performance.now() - onlineAt) / 120);
    return { prev: onlinePrev, cur: onlineCur, alpha, predictedAim: predicted };
  }

  async function connect() {
    const url = serverUrl();
    if (!url) {
      onStatus({ mode: 'solo', detail: 'Solo arena' });
      return;
    }
    onStatus({ mode: 'connecting', detail: 'Joining the live arena…' });
    try {
      const [{ Client }, { ArenaState }] = await Promise.all([
        import('@colyseus/sdk'),
        import('../room/schema.js'),
      ]);
      const client = new Client(url);
      const joined = await Promise.race([
        client.joinOrCreate('v1', { name: getName(), room: roomCode() }, ArenaState),
        new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 4000)),
      ]);
      room = joined;
      mode = 'online';
      onStatus({ mode: 'online', detail: 'Live arena' });
      room.onStateChange((next) => {
        const snap = fromSchema(next);
        if (!onlineCur || snap.tick !== onlineCur.tick) {
          onlinePrev = onlineCur;
          onlineAt = performance.now();
        }
        onlineCur = snap;
      });
      room.onMessage('events', (events) => onEvents(events, () => onlineCur));
      const drop = (detail) => {
        mode = 'solo';
        room = null;
        state = createState();
        snap = null;
        prevSnap = null;
        pending = null;
        onlineCur = null;
        onlinePrev = null;
        predicted = null;
        onStatus({ mode: 'solo', detail });
      };
      room.onLeave(() => drop('Solo arena — left the live room'));
      room.onError(() => drop('Solo arena — live room unavailable'));
    } catch (error) {
      console.warn('Colyseus unavailable, staying solo', error);
      onStatus({ mode: 'solo', detail: 'Solo arena — live server unreachable' });
    }
  }

  return {
    get id() { return activeId(); },
    get mode() { return mode; },
    start() { connect(); },
    frame(dt) {
      if (mode === 'online') return presentOnline();
      const tickBefore = state.tick;
      if (pending != null) {
        turn(state, id, pending);
        const me = state.snakes.find((s) => s.id === id);
        if (me && (me.d === pending || me.q.includes(pending))) pending = null;
      }
      const events = advance(state, players(), Math.min(dt, 0.1) * 1000);
      if (!snap || state.tick !== tickBefore) {
        prevSnap = snap;
        snap = cloneBoard(state);
      }
      if (events.length) onEvents(events, () => snap);
      reconcile(snap);
      latest = snap;
      return { prev: prevSnap, cur: snap, alpha: Math.min(1, state._acc / 120), predictedAim: predicted };
    },
    steer(delta) {
      const me = latest?.snakes.find((s) => s.id === activeId());
      const base = predicted ?? me?.aim ?? me?.d ?? 1;
      const dir = (base + (delta < 0 ? 3 : 1)) % 4;
      if (dir === base || dir === (base + 2) % 4) return;
      predicted = dir;
      predictedAt = performance.now();
      if (mode === 'online' && room) room.send('input', { dir });
      else {
        pending = dir;
        turn(state, id, dir);
      }
    },
    rename() {
      if (mode === 'online' && room) room.send('rename', { name: getName() });
    },
  };
}
