// Pure game simulation. Only the host runs this; everyone else renders its state.
// This file is framework-independent TypeScript: Angular never appears here.

export const SIZE = 30;
export const TICK_MS = 120;
const ticks = (seconds: number) => Math.round((seconds * 1000) / TICK_MS);
export const COUNTDOWN_TICKS = ticks(3);
export const ROUND_TICKS = ticks(60);
const OVER_TICKS = ticks(5);
const WIN_BONUS = 10;
const FAST_TICKS = ticks(4);
const GHOST_TICKS = ticks(5);

export const DONUT = 1;
export const CHILLI = 2;
export const GHOST = 3;
export type TreatKind = typeof DONUT | typeof CHILLI | typeof GHOST;
export type Direction = 0 | 1 | 2 | 3;
export type Cell = [number, number];
export type Food = [number, number, TreatKind?];
export type Phase = 'countdown' | 'playing' | 'over';

export interface Snake {
  id: string;
  name: string;
  c: number;
  slot: number;
  bot: boolean;
  b: Cell[];
  d: Direction;
  q: Direction[];
  grow: number;
  score: number;
  alive: boolean;
  fast: number;
  ghost: number;
}

export interface Winner {
  id: string;
  name: string;
  c: number;
}

export type GameEvent =
  | { type: 'power'; id: string; name: string; kind: TreatKind }
  | { type: 'death'; id: string; name: string; score: number; by: string | null }
  | { type: 'end'; id?: string };

export interface PlayerInfo {
  id: string;
  name: string;
  bot?: boolean;
}

export interface GameState {
  tick: number;
  round: number;
  phase: Phase;
  timer: number;
  winner: Winner | null;
  crown: string | null;
  snakes: Snake[];
  food: Food[];
  events: GameEvent[];
  manual: Record<string, boolean>;
  host?: string;
}

const START_LEN = 3;
const FOOD_COUNT = 8;
const MIN_SNAKES = 4;
const SLOTS: [number, number, Direction][] = [
  [4, 6, 1],
  [25, 23, 3],
  [23, 4, 2],
  [6, 25, 0],
  [4, 18, 1],
  [25, 11, 3],
  [11, 4, 2],
  [18, 25, 0],
];
export const DIRS: Record<Direction, Cell> = {
  0: [0, -1],
  1: [1, 0],
  2: [0, 1],
  3: [-1, 0],
};

const BOT_NAMES = ['Danger Noodle', 'Nope Rope', 'Boop Snoot', 'Hissy Fit'];
const wrap = (v: number) => (v + SIZE) % SIZE;
const key = (x: number, y: number) => y * SIZE + x;
const next = ([x, y]: Cell, d: Direction): Cell => [wrap(x + DIRS[d][0]), wrap(y + DIRS[d][1])];

export const createState = (): GameState => ({
  tick: 0,
  round: 0,
  phase: 'countdown',
  timer: COUNTDOWN_TICKS,
  winner: null,
  crown: null,
  snakes: [],
  food: [],
  events: [],
  manual: {},
});

function occupied(state: GameState) {
  const set = new Set<number>();
  for (const s of state.snakes) {
    if (s.alive) {
      for (const [x, y] of s.b) set.add(key(x, y));
    }
  }
  return set;
}

function freeCell(state: GameState, rand: () => number): Food {
  const taken = occupied(state);
  for (const [x, y] of state.food) taken.add(key(x, y));
  for (let i = 0; i < 200; i++) {
    const x = Math.floor(rand() * SIZE);
    const y = Math.floor(rand() * SIZE);
    if (!taken.has(key(x, y))) return [x, y];
  }
  return [0, 0];
}

function addSnake(state: GameState, info: PlayerInfo) {
  const used = new Set(state.snakes.map((s) => s.slot));
  const slot = SLOTS.findIndex((_, i) => !used.has(i));
  if (slot < 0) return;
  const [x, y, d] = SLOTS[slot];
  const b = Array.from({ length: START_LEN }, (_, i): Cell => [
    wrap(x - DIRS[d][0] * i),
    wrap(y - DIRS[d][1] * i),
  ]);
  state.food = state.food.filter(([fx, fy]) => !b.some(([bx, by]) => bx === fx && by === fy));
  state.snakes.push({
    id: info.id,
    name: info.name,
    c: slot,
    slot,
    bot: !!info.bot,
    b,
    d,
    q: [],
    grow: 0,
    score: 0,
    alive: true,
    fast: 0,
    ghost: 0,
  });
}

// Called before every tick. Players join only during the countdown; leavers drop out any time.
export function syncPlayers(state: GameState, players: PlayerInfo[]) {
  const names = new Map(players.map((p) => [p.id, p.name]));
  state.snakes = state.snakes.filter((s) => s.bot || names.has(s.id));
  for (const s of state.snakes) {
    if (!s.bot) s.name = names.get(s.id) ?? s.name;
  }
  if (state.phase !== 'countdown') return;

  const missing = players.filter((p) => !state.snakes.some((s) => s.id === p.id));
  const wantBots = Math.max(0, MIN_SNAKES - players.length);
  const bots = () => state.snakes.filter((s) => s.bot);
  while (
    bots().length > wantBots ||
    (bots().length && state.snakes.length + missing.length > SLOTS.length)
  ) {
    const lastBot = bots().pop();
    if (!lastBot) break;
    state.snakes.splice(state.snakes.indexOf(lastBot), 1);
  }
  for (const p of missing) addSnake(state, p);
  for (let i = 0; bots().length < wantBots; i++) {
    const id = `bot-${i}`;
    if (!bots().some((b) => b.id === id))
      addSnake(state, { id, name: `${BOT_NAMES[i]} (bot)`, bot: true });
  }
}

export function turn(state: GameState, id: string, dir: Direction) {
  if (!DIRS[dir]) return;
  state.manual[id] = true;
  const s = state.snakes.find((o) => o.id === id);
  if (!s || !s.alive) return;
  const last = s.q.length ? s.q[s.q.length - 1] : s.d;
  if (dir === last || dir === (last + 2) % 4 || s.q.length >= 2) return;
  s.q.push(dir);
}

function steer(state: GameState, s: Snake, taken: Set<number>, rand: () => number): Direction {
  const dist = ([ax, ay]: Cell, [bx, by]: Cell) => {
    const dx = Math.abs(ax - bx);
    const dy = Math.abs(ay - by);
    return Math.min(dx, SIZE - dx) + Math.min(dy, SIZE - dy);
  };
  let best = s.d;
  let bestCost = Infinity;
  for (const d of [s.d, ((s.d + 1) % 4) as Direction, ((s.d + 3) % 4) as Direction]) {
    const cell = next(s.b[0], d);
    let cost = Math.min(...state.food.map((f) => dist(cell, [f[0], f[1]])), SIZE) + rand() * 1.5;
    if (taken.has(key(...cell))) cost += 1000;
    const exits = (Object.values(DIRS) as Cell[]).filter(
      (_, e) => !taken.has(key(...next(cell, e as Direction))),
    ).length;
    if (exits < 2) cost += 100;
    if (cost < bestCost) [best, bestCost] = [d, cost];
  }
  return best;
}

// Move everyone first, then resolve collisions, so order does not matter.
function move(state: GameState, movers: Snake[]) {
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

  // Ghosts neither crash nor get crashed into.
  const dead: [Snake, Snake][] = [];
  const standing = state.snakes.filter((s) => s.alive);
  for (const s of movers) {
    if (s.ghost > 0) continue;
    const [hx, hy] = s.b[0];
    const killer = standing.find(
      (o) =>
        (o === s || !(o.ghost > 0)) &&
        o.b.some(([x, y], i) => x === hx && y === hy && !(o === s && i === 0)),
    );
    if (killer) dead.push([s, killer]);
  }

  for (const [s, killer] of dead) {
    s.alive = false;
    if (killer !== s) killer.score += 5;
    state.events.push({
      type: 'death',
      id: s.id,
      name: s.name,
      score: s.score,
      by: killer === s ? null : killer.name,
    });
  }
  // Bodies of the dead become food.
  for (const [s] of dead) {
    s.b.forEach((cell, i) => {
      if (i % 2 === 0 && state.food.length < 40) state.food.push([...cell] as Food);
    });
    s.b = [];
  }
  return dead;
}

// Keep the board stocked, with at most one of each treat at a time.
function refill(state: GameState, rand: () => number) {
  while (state.food.length < FOOD_COUNT) {
    const cell = freeCell(state, rand);
    const roll = rand();
    const kind = roll < 0.08 ? DONUT : roll < 0.16 ? CHILLI : roll < 0.23 ? GHOST : 0;
    if (kind && !state.food.some((f) => f[2] === kind)) cell.push(kind as TreatKind);
    state.food.push(cell);
  }
}

export function step(state: GameState, rand: () => number = Math.random) {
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
      Object.assign(state, {
        phase: 'countdown',
        timer: COUNTDOWN_TICKS,
        winner: null,
        crown: null,
        snakes: [],
        food: [],
      });
    }
    return;
  }
  state.timer--;
  const taken = occupied(state);
  const live: Snake[] = [];

  for (const s of state.snakes) {
    if (!s.alive) continue;
    if (s.fast > 0) s.fast--;
    if (s.ghost > 0) s.ghost--;
    if (s.bot || !state.manual[s.id]) s.d = steer(state, s, taken, rand);
    else if (s.q.length) s.d = s.q.shift()!;
    live.push(s);
  }

  // A chilli buys a second move each tick.
  const dead = move(state, live);
  const sprinters = live.filter((s) => s.alive && s.fast > 0);
  if (sprinters.length) dead.push(...move(state, sprinters));

  endRoundIfDecided(
    state,
    dead.map(([s]) => s),
  );
  passCrown(state);
}

// The crown goes to the top scorer still playing. On a tie, whoever had it keeps it.
function passCrown(state: GameState) {
  const alive = state.snakes.filter((s) => s.alive);
  if (!alive.length) return;
  const top = Math.max(...alive.map((s) => s.score));
  const best = alive.filter((s) => s.score === top);
  if (!top) state.crown = null;
  else if (!best.some((s) => s.id === state.crown)) state.crown = best[0].id;
}

// Last snake standing wins. The round also ends when every human is out, or on time.
function endRoundIfDecided(state: GameState, justDied: Snake[]) {
  const alive = state.snakes.filter((s) => s.alive);
  const humans = state.snakes.filter((s) => !s.bot);
  if (alive.length > 1 && state.timer > 0 && (!humans.length || humans.some((s) => s.alive)))
    return;

  const winner = [...(alive.length ? alive : justDied)].sort((a, b) => b.score - a.score)[0];
  if (winner) winner.score += WIN_BONUS;
  state.winner = winner ? { id: winner.id, name: winner.name, c: winner.c } : null;
  state.phase = 'over';
  state.timer = OVER_TICKS;
  state.events.push({ type: 'end', id: winner?.id });
}
