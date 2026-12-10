// Pure game simulation. Only the host runs this; everyone else just renders its state.
export const SIZE = 30;
export const TICK_MS = 120;
const ticks = (seconds) => Math.round((seconds * 1000) / TICK_MS);
export const COUNTDOWN_TICKS = ticks(3);
export const ROUND_TICKS = ticks(60); // time limit, so late joiners never wait long
const OVER_TICKS = ticks(5);
const WIN_BONUS = 10;
const START_LEN = 3;
const FOOD_COUNT = 8;
const MIN_SNAKES = 4; // bots top the arena up to this
// Start positions and headings, spread out so nobody begins nose to nose.
const SLOTS = [[4, 6, 1], [25, 23, 3], [23, 4, 2], [6, 25, 0], [4, 18, 1], [25, 11, 3], [11, 4, 2], [18, 25, 0]];
export const DIRS = [[0, -1], [1, 0], [0, 1], [-1, 0]]; // up, right, down, left

const BOT_NAMES = ['Danger Noodle', 'Nope Rope', 'Boop Snoot', 'Hissy Fit'];
const wrap = (v) => (v + SIZE) % SIZE;
const key = (x, y) => y * SIZE + x;
const next = ([x, y], d) => [wrap(x + DIRS[d][0]), wrap(y + DIRS[d][1])];

export const createState = () => ({
  tick: 0, phase: 'countdown', timer: COUNTDOWN_TICKS, winner: null, crown: null,
  snakes: [], food: [], events: [],
  manual: {}, // players who have steered at least once; the rest are on autopilot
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
  state.snakes.push({ id: info.id, name: info.name, c: slot, slot, bot: !!info.bot, b, d, q: [], grow: 0, score: 0, alive: true });
}

// Called before every tick. Players join only during the countdown; leavers drop out any time.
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

// Greedy steering toward the nearest food, avoiding immediate collisions.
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

export function step(state, rand = Math.random) {
  state.tick++;
  state.events = [];
  while (state.food.length < FOOD_COUNT) state.food.push(freeCell(state, rand));

  if (state.phase !== 'playing') {
    if (--state.timer > 0) return;
    if (state.phase === 'countdown') {
      state.phase = 'playing';
      state.timer = ROUND_TICKS;
    } else {
      Object.assign(state, { phase: 'countdown', timer: COUNTDOWN_TICKS, winner: null, crown: null, snakes: [], food: [] });
    }
    return;
  }
  state.timer--;
  const taken = occupied(state);
  const live = [];

  for (const s of state.snakes) {
    if (!s.alive) continue;
    if (s.bot || !state.manual[s.id]) s.d = steer(state, s, taken, rand);
    else if (s.q.length) s.d = s.q.shift();
    live.push(s);
  }

  // Move everyone first, then resolve collisions, so order does not matter.
  for (const s of live) {
    const head = next(s.b[0], s.d);
    s.b.unshift(head);
    const i = state.food.findIndex(([x, y]) => x === head[0] && y === head[1]);
    if (i >= 0) {
      state.food.splice(i, 1);
      s.grow++;
      s.score++;
    }
    if (s.grow > 0) s.grow--;
    else s.b.pop();
  }

  const dead = [];
  for (const s of live) {
    const [hx, hy] = s.b[0];
    for (const o of live) {
      const hit = o.b.some(([x, y], i) => x === hx && y === hy && !(o === s && i === 0));
      if (hit) {
        dead.push([s, o]);
        break;
      }
    }
  }

  for (const [s, killer] of dead) {
    s.alive = false;
    if (killer !== s) killer.score += 5;
    state.events.push({ type: 'death', id: s.id, name: s.name, score: s.score, by: killer === s ? null : killer.name });
  }
  // Bodies of the dead become food.
  for (const [s] of dead) {
    s.b.forEach((cell, i) => {
      if (i % 2 === 0 && state.food.length < 40) state.food.push(cell);
    });
    s.b = [];
  }

  endRoundIfDecided(state, dead.map(([s]) => s));
  passCrown(state);
}

// The crown goes to the top scorer still playing. On a tie, whoever had it keeps it.
function passCrown(state) {
  const alive = state.snakes.filter((s) => s.alive);
  if (!alive.length) return;
  const top = Math.max(...alive.map((s) => s.score));
  const best = alive.filter((s) => s.score === top);
  if (!top) state.crown = null;
  else if (!best.some((s) => s.id === state.crown)) state.crown = best[0].id;
}

// Last snake standing wins. The round also ends when every human is out, or on time.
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
