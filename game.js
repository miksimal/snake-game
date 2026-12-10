// Pure game simulation. Only the host runs this; everyone else just renders its state.
export const SIZE = 30;
export const TICK_MS = 140;
const START_LEN = 3;
const FOOD_COUNT = 8;
const MIN_SNAKES = 4; // bots top the arena up to this
const RESPAWN_TICKS = 14;
export const DIRS = [[0, -1], [1, 0], [0, 1], [-1, 0]]; // up, right, down, left

const BOT_NAMES = ['Byte', 'Nibbles', 'Noodle', 'Fang'];
const wrap = (v) => (v + SIZE) % SIZE;
const key = (x, y) => y * SIZE + x;
const next = ([x, y], d) => [wrap(x + DIRS[d][0]), wrap(y + DIRS[d][1])];

export const createState = () => ({ tick: 0, snakes: [], food: [], events: [] });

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

function spawn(state, s, rand) {
  const head = freeCell(state, rand);
  s.d = Math.floor(rand() * 4);
  s.b = [head];
  s.grow = START_LEN - 1;
  s.alive = true;
  s.score = 0;
  s.wait = 0;
  s.q = [];
}

function addSnake(state, info, rand) {
  const used = new Set(state.snakes.map((s) => s.c));
  let c = 0;
  while (used.has(c)) c++;
  const s = { id: info.id, name: info.name, c, bot: !!info.bot, auto: true };
  spawn(state, s, rand);
  state.snakes.push(s);
}

// Keep one snake per connected player, plus enough bots to make the arena lively.
export function syncPlayers(state, players, rand = Math.random) {
  const ids = new Set(players.map((p) => p.id));
  state.snakes = state.snakes.filter((s) => s.bot || ids.has(s.id));
  for (const p of players) {
    if (!state.snakes.some((s) => s.id === p.id)) addSnake(state, p, rand);
  }
  const wantBots = Math.max(0, MIN_SNAKES - players.length);
  let bots = state.snakes.filter((s) => s.bot);
  while (bots.length > wantBots) {
    state.snakes.splice(state.snakes.indexOf(bots.pop()), 1);
  }
  for (let i = 0; bots.length < wantBots; i++) {
    const id = `bot-${i}`;
    if (bots.some((b) => b.id === id)) continue;
    addSnake(state, { id, name: BOT_NAMES[i], bot: true }, rand);
    bots = state.snakes.filter((s) => s.bot);
  }
}

export function turn(state, id, dir) {
  const s = state.snakes.find((o) => o.id === id);
  if (!s || !DIRS[dir]) return;
  s.auto = false;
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
  const taken = occupied(state);
  const live = [];

  for (const s of state.snakes) {
    if (!s.alive) {
      if (--s.wait <= 0) spawn(state, s, rand);
      continue;
    }
    if (s.bot || s.auto) s.d = steer(state, s, taken, rand);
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
    s.wait = RESPAWN_TICKS;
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

  while (state.food.length < FOOD_COUNT) state.food.push(freeCell(state, rand));
}
