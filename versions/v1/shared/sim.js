// v1 rules. Copied from the classic arena, then changed in two places:
// a human who has not steered holds their heading, and only bots use the food AI.
export const SIZE = 30;
export const TICK_MS = 120;
const ticks = (seconds) => Math.round((seconds * 1000) / TICK_MS);
export const COUNTDOWN_TICKS = ticks(3);
export const ROUND_TICKS = ticks(60);
const OVER_TICKS = ticks(5);
const WIN_BONUS = 10;
const FAST_TICKS = ticks(4);
const GHOST_TICKS = ticks(5);
export const DONUT = 1;
export const CHILLI = 2;
export const GHOST = 3;
const START_LEN = 3;
const FOOD_COUNT = 8;
const MIN_SNAKES = 4;
const SLOTS = [[4, 6, 1], [25, 23, 3], [23, 4, 2], [6, 25, 0], [4, 18, 1], [25, 11, 3], [11, 4, 2], [18, 25, 0]];
export const DIRS = [[0, -1], [1, 0], [0, 1], [-1, 0]]; // up, right, down, left

const BOT_NAMES = ['Danger Noodle', 'Nope Rope', 'Boop Snoot', 'Hissy Fit'];
const wrap = (v) => (v + SIZE) % SIZE;
const key = (x, y) => y * SIZE + x;
const next = ([x, y], d) => [wrap(x + DIRS[d][0]), wrap(y + DIRS[d][1])];

export const createState = () => ({
  tick: 0, round: 0, phase: 'countdown', timer: COUNTDOWN_TICKS, winner: null, crown: null,
  snakes: [], food: [], events: [],
  manual: {},
  _acc: 0,
});

function occupied(state) {
  const set = new Set();
  for (const s of state.snakes) if (s.alive) for (const [x, y] of s.b) set.add(key(x, y));
  return set;
}

function freeCell(state, rand) {
  const taken = occupied(state);
  for (const [x, y] of state.food) taken.add(key(x, y));
  for (let i = 0; i < 200; i++) {
    const x = Math.floor(rand() * SIZE);
    const y = Math.floor(rand() * SIZE);
    if (!taken.has(key(x, y))) return [x, y];
  }
  return [0, 0];
}

function addSnake(state, info) {
  const used = new Set(state.snakes.map((s) => s.slot));
  const slot = SLOTS.findIndex((_, i) => !used.has(i));
  if (slot < 0) return;
  const [x, y, d] = SLOTS[slot];
  const b = Array.from({ length: START_LEN }, (_, i) => [wrap(x - DIRS[d][0] * i), wrap(y - DIRS[d][1] * i)]);
  state.food = state.food.filter(([fx, fy]) => !b.some(([bx, by]) => bx === fx && by === fy));
  state.snakes.push({ id: info.id, name: info.name, c: slot, slot, bot: !!info.bot, b, d, q: [], grow: 0, score: 0, alive: true, fast: 0, ghost: 0 });
}

export function syncPlayers(state, players) {
  const names = new Map(players.map((p) => [p.id, p.name]));
  state.snakes = state.snakes.filter((s) => s.bot || names.has(s.id));
  for (const s of state.snakes) if (!s.bot) s.name = names.get(s.id);
  if (state.phase !== 'countdown') return;

  const missing = players.filter((p) => !state.snakes.some((s) => s.id === p.id));
  const wantBots = Math.max(0, MIN_SNAKES - players.length);
  const bots = () => state.snakes.filter((s) => s.bot);
  while (bots().length > wantBots || (bots().length && state.snakes.length + missing.length > SLOTS.length)) {
    state.snakes.splice(state.snakes.indexOf(bots().pop()), 1);
  }
  for (const p of missing) addSnake(state, p);
  for (let i = 0; bots().length < wantBots; i++) {
    const id = `bot-${i}`;
    if (!bots().some((b) => b.id === id)) addSnake(state, { id, name: `${BOT_NAMES[i]} (bot)`, bot: true });
  }
}

export function turn(state, id, dir) {
  if (!DIRS[dir]) return;
  state.manual[id] = true;
  const s = state.snakes.find((o) => o.id === id);
  if (!s || !s.alive) return;
  const last = s.q.length ? s.q[s.q.length - 1] : s.d;
  if (dir === last || dir === (last + 2) % 4 || s.q.length >= 2) return;
  s.q.push(dir);
}

function steer(state, s, taken, rand) {
  const dist = ([ax, ay], [bx, by]) => {
    const dx = Math.abs(ax - bx);
    const dy = Math.abs(ay - by);
    return Math.min(dx, SIZE - dx) + Math.min(dy, SIZE - dy);
  };
  let best = s.d;
  let bestCost = Infinity;
  for (const d of [s.d, (s.d + 1) % 4, (s.d + 3) % 4]) {
    const cell = next(s.b[0], d);
    let cost = Math.min(...state.food.map((f) => dist(cell, f)), SIZE) + rand() * 1.5;
    if (taken.has(key(...cell))) cost += 1000;
    const exits = DIRS.filter((_, e) => !taken.has(key(...next(cell, e)))).length;
    if (exits < 2) cost += 100;
    if (cost < bestCost) [best, bestCost] = [d, cost];
  }
  return best;
}

function move(state, movers) {
  for (const s of movers) {
    const head = next(s.b[0], s.d);
    s.b.unshift(head);
    const i = state.food.findIndex(([x, y]) => x === head[0] && y === head[1]);
    if (i >= 0) {
      const [[, , kind]] = state.food.splice(i, 1);
      const points = kind === DONUT ? 5 : 1;
      s.grow++;
      s.score += points;
      if (kind === CHILLI) s.fast = FAST_TICKS;
      if (kind === GHOST) s.ghost = GHOST_TICKS;
      if (kind) state.events.push({ type: 'power', id: s.id, name: s.name, kind });
    }
    if (s.grow > 0) s.grow--;
    else s.b.pop();
  }

  const dead = [];
  const standing = state.snakes.filter((s) => s.alive);
  for (const s of movers) {
    if (s.ghost > 0) continue;
    const [hx, hy] = s.b[0];
    const killer = standing.find((o) => (o === s || !(o.ghost > 0))
      && o.b.some(([x, y], i) => x === hx && y === hy && !(o === s && i === 0)));
    if (killer) dead.push([s, killer]);
  }

  for (const [s, killer] of dead) {
    s.alive = false;
    if (killer !== s) killer.score += 5;
    state.events.push({ type: 'death', id: s.id, name: s.name, score: s.score, by: killer === s ? null : killer.name });
  }
  // The crashed snake is cut off: even segments become food, the body is gone.
  for (const [s] of dead) {
    s.b.forEach((cell, i) => {
      if (i % 2 === 0 && state.food.length < 40) state.food.push([...cell]);
    });
    s.b = [];
  }
  return dead;
}

function refill(state, rand) {
  while (state.food.length < FOOD_COUNT) {
    const cell = freeCell(state, rand);
    const roll = rand();
    const kind = roll < 0.08 ? DONUT : roll < 0.16 ? CHILLI : roll < 0.23 ? GHOST : 0;
    if (kind && !state.food.some((f) => f[2] === kind)) cell.push(kind);
    state.food.push(cell);
  }
}

export function step(state, rand = Math.random) {
  state.tick++;
  state.events = [];
  refill(state, rand);

  if (state.phase !== 'playing') {
    if (--state.timer > 0) return;
    if (state.phase === 'countdown') {
      state.phase = 'playing';
      state.timer = ROUND_TICKS;
    } else {
      state.round++;
      Object.assign(state, { phase: 'countdown', timer: COUNTDOWN_TICKS, winner: null, crown: null, snakes: [], food: [] });
    }
    return;
  }
  state.timer--;
  const taken = occupied(state);
  const live = [];

  for (const s of state.snakes) {
    if (!s.alive) continue;
    if (s.fast > 0) s.fast--;
    if (s.ghost > 0) s.ghost--;
    // Bots hunt. A human holds their heading until they queue a turn.
    if (s.bot) s.d = steer(state, s, taken, rand);
    else if (s.q.length) s.d = s.q.shift();
    live.push(s);
  }

  const dead = move(state, live);
  const sprinters = live.filter((s) => s.alive && s.fast > 0);
  if (sprinters.length) dead.push(...move(state, sprinters));

  endRoundIfDecided(state, dead.map(([s]) => s));
  passCrown(state);
}

function passCrown(state) {
  const alive = state.snakes.filter((s) => s.alive);
  if (!alive.length) return;
  const top = Math.max(...alive.map((s) => s.score));
  const best = alive.filter((s) => s.score === top);
  if (!top) state.crown = null;
  else if (!best.some((s) => s.id === state.crown)) state.crown = best[0].id;
}

function endRoundIfDecided(state, justDied) {
  const alive = state.snakes.filter((s) => s.alive);
  const humans = state.snakes.filter((s) => !s.bot);
  if (alive.length > 1 && state.timer > 0 && (!humans.length || humans.some((s) => s.alive))) return;

  const winner = [...(alive.length ? alive : justDied)].sort((a, b) => b.score - a.score)[0];
  if (winner) winner.score += WIN_BONUS;
  state.winner = winner ? { id: winner.id, name: winner.name, c: winner.c } : null;
  state.phase = 'over';
  state.timer = OVER_TICKS;
  state.events.push({ type: 'end', id: winner?.id });
}

// 60Hz host loop. Snake steps stay on the classic 120ms clock.
export function advance(state, players, dt, rand = Math.random) {
  state._acc += dt;
  const events = [];
  let steps = 0;
  while (state._acc >= TICK_MS && steps < 5) {
    state._acc -= TICK_MS;
    syncPlayers(state, players);
    step(state, rand);
    events.push(...state.events);
    steps++;
  }
  if (steps === 5) state._acc = Math.min(state._acc, TICK_MS);
  return events;
}

export function wrapDelta(a, b) {
  let d = a - b;
  d = ((d + SIZE / 2) % SIZE + SIZE) % SIZE - SIZE / 2;
  return d;
}

export function cloneBoard(state) {
  return {
    tick: state.tick,
    phase: state.phase,
    timer: state.timer,
    round: state.round,
    winner: state.winner ? { ...state.winner } : null,
    crown: state.crown,
    snakes: state.snakes.map((s) => ({
      id: s.id,
      name: s.name,
      c: s.c,
      d: s.d,
      aim: s.q.length ? s.q[s.q.length - 1] : s.d,
      alive: s.alive,
      bot: s.bot,
      score: s.score,
      fast: s.fast,
      ghost: s.ghost,
      steered: !!state.manual[s.id],
      b: s.b.map((p) => [p[0], p[1]]),
    })),
    food: state.food.map((f) => [f[0], f[1], f[2] || 0]),
  };
}
