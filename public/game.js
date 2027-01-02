// Pure continuous snake simulation. No browser or network APIs, so the same
// module can later run inside a Cloudflare Durable Object.
import {
  advanceTrain, alongsideTrain, createTrain, hitsTrain,
  SLIPSTREAM_MULT, SLIPSTREAM_TICKS, TRAIN_FOOD_CAP, TRAIN_HALF_WIDTH, TRAIN_SPEED,
} from './tokyo.js';

export const SIZE = 30;
export const TICK_HZ = 60;
export const DT = 1 / TICK_HZ;
export const TICK_MS = 1000 / TICK_HZ;
const ticks = (seconds) => Math.round(seconds * TICK_HZ);
export const COUNTDOWN_TICKS = ticks(3);
export const ROUND_TICKS = ticks(60);
const OVER_TICKS = ticks(5);
const FAST_TICKS = ticks(4);
export const RESPAWN_TICKS = ticks(2);
export const SHIELD_TICKS = ticks(2);
export const KILL_POINTS = 5;
export const CROWN_KILL_POINTS = 10;
export const GOLDEN_RUSH_TICKS = ticks(15);
export const GOLDEN_RUSH_TELEGRAPH_TICKS = ticks(3);

export const DONUT = 1;
export const CHILLI = 2;
export const CROWN_DONUT = 3;
export const CROWN_DONUT_POINTS = 10;

const START_LEN = 8;
const FOOD_COUNT = 10;
const MIN_SNAKES = 4;
const HEAD_R = 0.42;
const BODY_R = 0.38;
const SEG_SPACE = 0.5;
const NECK_SKIP = 5;
const PICKUP_R = 0.72;
const WALL_PAD = HEAD_R;
const TRAIL_MAX = 900;

export const DEFAULT_TUNING = {
  turnSpeed: 4.3,
  baseSpeed: 6.6,
  chilliMult: 1.85,
  turnFalloff: 0.38,
  camHeight: 2.15,
  camDistance: 4.7,
  camBank: 0,
};

const BOT_NAMES = ['Danger Noodle', 'Nope Rope', 'Boop Snoot', 'Hissy Fit'];
// Start poses: [x, y, heading], spread so nobody begins nose to nose.
const SLOTS = [
  [7.2, 7.4, 0.35],
  [22.8, 22.6, Math.PI + 0.35],
  [22.6, 7.2, Math.PI / 2 + 0.35],
  [7.4, 22.8, -Math.PI / 2 + 0.35],
  [7.2, 16.8, 0.2],
  [22.8, 13.2, Math.PI + 0.2],
  [13.2, 7.2, Math.PI / 2 + 0.2],
  [16.8, 22.8, -Math.PI / 2 + 0.2],
];

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const wrapAngle = (a) => {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
};
const dist2 = (ax, ay, bx, by) => {
  const dx = ax - bx;
  const dy = ay - by;
  return dx * dx + dy * dy;
};

export const createTuning = (over = {}) => ({ ...DEFAULT_TUNING, ...over });

export const createState = () => ({
  tick: 0,
  round: 0,
  phase: 'countdown',
  timer: COUNTDOWN_TICKS,
  winner: null,
  crown: null,
  goldenRush: null,
  snakes: [],
  food: [],
  events: [],
  manual: {},
  tuning: createTuning(),
  train: createTrain(SIZE),
});

function headingVec(h) {
  return [Math.cos(h), Math.sin(h)];
}

function sampleBody(snake, trim = false) {
  const need = Math.max(2, snake.length);
  const segs = [[snake.x, snake.y]];
  let remaining = SEG_SPACE;
  let px = snake.x;
  let py = snake.y;
  for (let i = snake.trail.length - 1; i >= 0 && segs.length < need; i--) {
    const [tx, ty] = snake.trail[i];
    let dx = tx - px;
    let dy = ty - py;
    let dist = Math.hypot(dx, dy);
    while (dist >= remaining && segs.length < need) {
      const t = remaining / dist;
      px += dx * t;
      py += dy * t;
      segs.push([px, py]);
      if (trim && segs.length === need) {
        snake.trail.splice(0, i + 1, [px, py]);
      }
      dx = tx - px;
      dy = ty - py;
      dist = Math.hypot(dx, dy);
      remaining = SEG_SPACE;
    }
    remaining -= dist;
    px = tx;
    py = ty;
  }
  const [hx, hy] = headingVec(snake.heading);
  while (segs.length < need) {
    const last = segs[segs.length - 1];
    segs.push([last[0] - hx * SEG_SPACE, last[1] - hy * SEG_SPACE]);
  }
  snake.segs = segs;
  snake.b = segs;
}

function makeSnake(info, slot) {
  const [x, y, heading] = SLOTS[slot];
  const snake = {
    id: info.id,
    name: info.name,
    c: slot,
    slot,
    bot: !!info.bot,
    x,
    y,
    heading,
    steer: 0,
    speed: 0,
    length: START_LEN,
    trail: [],
    segs: [],
    b: [],
    grow: 0,
    score: 0,
    alive: true,
    fast: 0,
    slipstream: 0,
    shield: 0,
    respawn: 0,
    joining: false,
    d: 0,
  };
  placeSnake(snake, x, y, heading);
  return snake;
}

function placeSnake(snake, x, y, heading) {
  const [hx, hy] = headingVec(heading);
  snake.x = x;
  snake.y = y;
  snake.heading = heading;
  snake.trail = [];
  for (let i = START_LEN * 2; i >= 1; i--) {
    snake.trail.push([x - hx * SEG_SPACE * 0.5 * i, y - hy * SEG_SPACE * 0.5 * i]);
  }
  sampleBody(snake);
}

// Respawn away from walls and other heads, facing the middle of the arena.
function respawn(state, snake, rand) {
  let best = null;
  let bestRoom = -1;
  for (let i = 0; i < 60; i++) {
    const x = 6 + rand() * (SIZE - 12);
    const y = 6 + rand() * (SIZE - 12);
    let room = Infinity;
    for (const other of state.snakes) {
      if (!other.alive || other === snake) continue;
      for (const [sx, sy] of other.segs) room = Math.min(room, Math.hypot(x - sx, y - sy));
    }
    if (room > bestRoom) {
      bestRoom = room;
      best = { x, y };
    }
    if (room > 6) break;
  }
  const heading = Math.atan2(SIZE / 2 - best.y, SIZE / 2 - best.x);
  Object.assign(snake, {
    alive: true, length: START_LEN, grow: 0, steer: 0, fast: 0, slipstream: 0,
    shield: SHIELD_TICKS, respawn: 0, joining: false,
  });
  placeSnake(snake, best.x, best.y, heading);
  state.events.push({ type: 'spawn', id: snake.id, name: snake.name, x: snake.x, y: snake.y });
}

function occupiedNear(state, x, y, r) {
  for (const s of state.snakes) {
    if (!s.alive) continue;
    for (const [sx, sy] of s.segs) {
      if (dist2(x, y, sx, sy) < (r + BODY_R) ** 2) return true;
    }
  }
  for (const f of state.food) {
    if (dist2(x, y, f.x, f.y) < (r + 0.55) ** 2) return true;
  }
  const rush = state.goldenRush;
  if (rush?.phase === 'telegraph' && dist2(x, y, rush.x, rush.y) < (r + 0.55) ** 2) return true;
  return false;
}

function freeSpot(state, rand) {
  for (let i = 0; i < 240; i++) {
    const x = 1.4 + rand() * (SIZE - 2.8);
    const y = 1.4 + rand() * (SIZE - 2.8);
    if (!occupiedNear(state, x, y, 0.7)) return { x, y };
  }
  return { x: SIZE / 2, y: SIZE / 2 };
}

function addSnake(state, info) {
  const used = new Set(state.snakes.map((s) => s.slot));
  const slot = SLOTS.findIndex((_, i) => !used.has(i));
  if (slot < 0) return;
  const snake = makeSnake(info, slot);
  state.food = state.food.filter((f) => !snake.segs.some(([x, y]) => dist2(f.x, f.y, x, y) < 1.2 ** 2));
  state.snakes.push(snake);
}

// Mid-round joiners spawn like a respawn; spare bots only leave at the next countdown.
function joinLate(state, player) {
  if (state.snakes.length >= SLOTS.length) {
    const bot = state.snakes.filter((s) => s.bot).sort((a, b) => a.score - b.score)[0];
    if (!bot) return;
    state.snakes.splice(state.snakes.indexOf(bot), 1);
  }
  const used = new Set(state.snakes.map((s) => s.slot));
  const slot = SLOTS.findIndex((_, i) => !used.has(i));
  if (slot < 0) return;
  const snake = makeSnake(player, slot);
  Object.assign(snake, { alive: false, respawn: RESPAWN_TICKS, joining: true, trail: [], segs: [] });
  state.snakes.push(snake);
}

export function syncPlayers(state, players) {
  const names = new Map(players.map((p) => [p.id, p.name]));
  state.snakes = state.snakes.filter((s) => s.bot || names.has(s.id));
  for (const s of state.snakes) if (!s.bot) s.name = names.get(s.id);
  if (state.phase === 'playing') {
    for (const p of players) if (!state.snakes.some((s) => s.id === p.id)) joinLate(state, p);
  }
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

// Continuous steering. value is -1 (left) .. 1 (right). Discrete 0-3 dirs from
// the old grid game are ignored so leftover callers cannot snap the heading.
export function steer(state, id, value) {
  if (typeof value !== 'number' || Number.isNaN(value)) return;
  state.manual[id] = true;
  const s = state.snakes.find((o) => o.id === id);
  if (!s || !s.alive) return;
  s.steer = clamp(value, -1, 1);
}

export function turn(state, id, value) {
  steer(state, id, value);
}

function currentSpeed(snake, tuning) {
  const normal = snake.fast > 0 ? tuning.chilliMult : 1;
  return tuning.baseSpeed * (snake.slipstream > 0 ? Math.max(normal, SLIPSTREAM_MULT) : normal);
}

function currentTurn(snake, tuning) {
  const ratio = currentSpeed(snake, tuning) / Math.max(0.01, tuning.baseSpeed);
  return tuning.turnSpeed / (1 + tuning.turnFalloff * Math.max(0, ratio - 1));
}

// Distance from (x, y) to the wall along heading.
export function wallAhead(x, y, heading) {
  const dx = Math.cos(heading);
  const dy = Math.sin(heading);
  const tx = dx > 0 ? (SIZE - WALL_PAD - x) / dx : dx < 0 ? (WALL_PAD - x) / dx : Infinity;
  const ty = dy > 0 ? (SIZE - WALL_PAD - y) / dy : dy < 0 ? (WALL_PAD - y) / dy : Infinity;
  return Math.max(0, Math.min(tx, ty));
}

function hitsWall(x, y) {
  return x < WALL_PAD || y < WALL_PAD || x > SIZE - WALL_PAD || y > SIZE - WALL_PAD;
}

function hitsBody(x, y, snake, skipNeck) {
  const segs = snake.segs;
  const start = skipNeck ? NECK_SKIP : 0;
  for (let i = start; i < segs.length; i++) {
    const [sx, sy] = segs[i];
    if (dist2(x, y, sx, sy) < (HEAD_R + BODY_R) ** 2) return true;
  }
  return false;
}

function wallGap(x, y) {
  return Math.min(x, y, SIZE - x, SIZE - y);
}

function feelerScore(state, snake, heading, look) {
  let score = 0;
  const train = state.train;
  const speed = currentSpeed(snake, state.tuning || DEFAULT_TUNING);
  for (let d = 0.45; d <= look; d += 0.45) {
    const x = snake.x + Math.cos(heading) * d;
    const y = snake.y + Math.sin(heading) * d;
    const gap = wallGap(x, y);
    if (hitsWall(x, y) || gap < 1.05) {
      score -= 36 / d;
      break;
    }
    if (gap < 3.1) score -= (3.1 - gap) * 2.1;
    if (snake.shield <= 0) {
      if (train.phase === 'telegraph') {
        score -= Math.max(0, TRAIN_HALF_WIDTH - Math.abs(y - train.y)) * 4;
      } else if (train.phase === 'passing') {
        const nose = train.x + train.dir * TRAIN_SPEED * d / Math.max(speed, 0.01);
        if (hitsTrain(train, x, y, nose)) {
          score -= 24 / d;
          break;
        }
      }
    }
    for (const other of state.snakes) {
      if (!other.alive) continue;
      if (other.shield > 0 && other !== snake) continue;
      const skip = other === snake;
      if (hitsBody(x, y, other, skip)) {
        score -= (other === snake ? 16 : 18) / d;
        d = look;
        break;
      }
    }
  }
  return score;
}

function botSteer(state, snake, rand) {
  const look = snake.fast > 0 ? 8.2 : 6.6;
  const offsets = [-1.2, -0.8, -0.45, -0.2, 0, 0.2, 0.45, 0.8, 1.2];
  let food = null;
  let foodD = Infinity;
  for (const f of state.food) {
    const d = Math.hypot(f.x - snake.x, f.y - snake.y);
    const bias = f.kind === CROWN_DONUT ? d * 0.35 : f.kind === DONUT ? d * 0.72 : f.kind === CHILLI ? d * 0.88 : d;
    if (bias < foodD) {
      foodD = bias;
      food = f;
    }
  }
  const rush = state.goldenRush;
  if (rush?.phase === 'telegraph') {
    const d = Math.hypot(rush.x - snake.x, rush.y - snake.y);
    if (d < look * 2 && d * 0.45 < foodD) food = rush;
  }
  const nearWall = wallGap(snake.x, snake.y) < 3.2;
  let best = 0;
  let bestScore = -Infinity;
  for (const off of offsets) {
    const h = snake.heading + off;
    let score = feelerScore(state, snake, h, look);
    if (food && !nearWall) {
      const want = Math.atan2(food.y - snake.y, food.x - snake.x);
      score -= Math.abs(wrapAngle(h - want)) * 0.7;
    } else if (food) {
      const want = Math.atan2(SIZE / 2 - snake.y, SIZE / 2 - snake.x);
      score -= Math.abs(wrapAngle(h - want)) * 0.95;
    }
    score -= Math.abs(off) * 0.06;
    score += (rand() - 0.5) * 0.08;
    if (score > bestScore) {
      bestScore = score;
      best = off;
    }
  }
  // Positive offset wants a higher heading, which is a right turn.
  snake.steer = clamp(best / 0.55, -1, 1);
}

function refill(state, rand) {
  while (state.food.length < FOOD_COUNT) {
    const spot = freeSpot(state, rand);
    const roll = rand();
    let kind = 0;
    if (roll < 0.08) kind = DONUT;
    else if (roll < 0.16) kind = CHILLI;
    if (kind && state.food.some((f) => f.kind === kind)) kind = 0;
    state.food.push({ x: spot.x, y: spot.y, kind });
  }
}

function advanceGoldenRush(state, rand) {
  const rush = state.goldenRush;
  if (!rush && state.timer === GOLDEN_RUSH_TICKS) {
    let spot;
    for (let i = 0; i < 32; i++) {
      const x = 8 + rand() * (SIZE - 16);
      const y = 8 + rand() * (SIZE - 16);
      if (!occupiedNear(state, x, y, 0.7)) {
        spot = { x, y };
        break;
      }
    }
    spot ??= freeSpot(state, rand);
    state.goldenRush = {
      ...spot, phase: 'telegraph', ticksLeft: GOLDEN_RUSH_TELEGRAPH_TICKS, totalTicks: GOLDEN_RUSH_TELEGRAPH_TICKS,
    };
    state.events.push({ type: 'golden_rush', phase: 'telegraph', ...spot });
  } else if (rush?.phase === 'telegraph') {
    const ticksLeft = rush.ticksLeft - 1;
    if (ticksLeft > 0) {
      state.goldenRush = { ...rush, ticksLeft };
    } else {
      const { x, y } = rush;
      state.goldenRush = { ...rush, phase: 'active', ticksLeft: 0 };
      state.food.push({ x, y, kind: CROWN_DONUT });
      state.events.push({ type: 'golden_rush', phase: 'active', x, y });
    }
  }
}

function eat(state, snake) {
  for (let i = 0; i < state.food.length; i++) {
    const f = state.food[i];
    if (dist2(snake.x, snake.y, f.x, f.y) > (HEAD_R + PICKUP_R) ** 2) continue;
    state.food.splice(i, 1);
    const crownDonut = f.kind === CROWN_DONUT;
    const points = crownDonut ? CROWN_DONUT_POINTS : f.kind === DONUT ? 5 : 1;
    snake.grow += crownDonut ? 3 : f.kind === DONUT ? 2 : 1;
    snake.score += points;
    if (f.kind === CHILLI) snake.fast = FAST_TICKS;
    if (crownDonut && state.goldenRush?.phase === 'active') {
      state.goldenRush = { ...state.goldenRush, phase: 'claimed', claimedBy: snake.id };
    }
    state.events.push({
      type: f.kind ? 'power' : 'eat',
      id: snake.id,
      name: snake.name,
      kind: f.kind || 0,
      x: f.x,
      y: f.y,
      ...(crownDonut ? { points } : {}),
    });
    return;
  }
}

function burst(state, snake) {
  snake.segs.forEach((seg, i) => {
    if (i % 2 === 0 && state.food.length < 42) {
      state.food.push({ x: seg[0], y: seg[1], kind: 0 });
    }
  });
}

function kill(state, snake, killer, wall = false, hazard = null) {
  snake.alive = false;
  snake.respawn = RESPAWN_TICKS;
  snake.fast = 0;
  snake.slipstream = 0;
  snake.shield = 0;
  const cutoff = killer && killer !== snake;
  const bounty = !!cutoff && state.crown === snake.id;
  const points = cutoff ? (bounty ? CROWN_KILL_POINTS : KILL_POINTS) : 0;
  if (cutoff) killer.score += points;
  state.events.push({
    type: 'death',
    id: snake.id,
    name: snake.name,
    score: snake.score,
    by: cutoff ? killer.name : null,
    wall,
    bounty,
    points,
    x: snake.x,
    y: snake.y,
    ...(hazard ? { hazard } : {}),
  });
}

function cutTail(state, snake, index) {
  const cutIdx = Math.max(2, index);
  const severed = snake.segs.slice(cutIdx);
  if (!severed.length) return;
  for (const [x, y] of severed) {
    if (state.food.length >= TRAIN_FOOD_CAP) break;
    state.food.push({ x, y, kind: 0 });
  }
  snake.length = cutIdx;
  sampleBody(snake, true);
  const [x, y] = severed[0];
  state.events.push({ type: 'train_cut', id: snake.id, name: snake.name, cut: severed.length, x, y });
}

function passCrown(state) {
  if (!state.snakes.length) return;
  const top = Math.max(...state.snakes.map((s) => s.score));
  const best = state.snakes.filter((s) => s.score === top);
  if (!top) state.crown = null;
  else if (!best.some((s) => s.id === state.crown)) state.crown = best[0].id;
}

// Rounds always run the full clock; the most points wins.
function endRoundIfDecided(state) {
  if (state.timer > 0 && state.snakes.length) return;
  const top = Math.max(0, ...state.snakes.map((s) => s.score));
  const winner = top > 0 ? state.snakes.find((s) => s.id === state.crown) ?? state.snakes.find((s) => s.score === top) : null;
  state.winner = winner ? { id: winner.id, name: winner.name, c: winner.c } : null;
  state.phase = 'over';
  state.timer = OVER_TICKS;
  state.events.push({ type: 'end', id: winner?.id });
}

export function step(state, rand = Math.random) {
  const tuning = state.tuning || DEFAULT_TUNING;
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
        goldenRush: null,
        snakes: [],
        food: [],
        train: createTrain(SIZE),
      });
    }
    return;
  }

  state.timer--;
  advanceGoldenRush(state, rand);
  const live = [];
  // Rooms persisted before this map was added may have no train yet.
  const train = state.train ??= createTrain(SIZE);
  advanceTrain(train, SIZE, DT, state.events);

  for (const s of state.snakes) {
    if (!s.alive && s.respawn > 0 && --s.respawn === 0) respawn(state, s, rand);
  }

  for (const s of state.snakes) {
    if (!s.alive) continue;
    if (s.fast > 0) s.fast--;
    if (s.slipstream > 0) s.slipstream--;
    if (s.shield > 0) s.shield--;
    if (train.phase === 'passing' && alongsideTrain(train, s.x, s.y, s.heading)) {
      s.slipstream = SLIPSTREAM_TICKS;
    }
    if (s.bot || !state.manual[s.id]) botSteer(state, s, rand);
    const turnRate = currentTurn(s, tuning);
    // Left steer is negative. In chase view, decreasing heading turns left.
    s.heading = wrapAngle(s.heading + s.steer * turnRate * DT);
    s.speed = currentSpeed(s, tuning);
    s.x += Math.cos(s.heading) * s.speed * DT;
    s.y += Math.sin(s.heading) * s.speed * DT;
    s.trail.push([s.x, s.y]);
    if (s.trail.length > TRAIL_MAX) s.trail.splice(0, s.trail.length - TRAIL_MAX);
    if (s.grow > 0) {
      s.length++;
      s.grow--;
    }
    sampleBody(s);
    s.d = s.heading;
    live.push(s);
  }

  const dead = [];
  const trainHits = new Set();
  if (train.phase === 'passing') {
    for (const s of live) {
      if (s.shield <= 0 && hitsTrain(train, s.x, s.y)) {
        trainHits.add(s);
        dead.push([s, null, true, 'train']);
      }
    }
  }
  for (const s of live) {
    if (!trainHits.has(s)) eat(state, s);
  }
  if (train.phase === 'passing') {
    for (const s of live) {
      if (s.shield > 0 || trainHits.has(s)) continue;
      const hit = s.segs.findIndex(([x, y], i) => i > 0 && hitsTrain(train, x, y));
      if (hit > 0) cutTail(state, s, hit);
    }
  }

  for (const s of live) {
    if (trainHits.has(s)) continue;
    if (hitsWall(s.x, s.y)) {
      dead.push([s, null, true]);
      continue;
    }
    if (s.shield > 0) continue;
    let killer = null;
    for (const other of state.snakes) {
      if (!other.alive || trainHits.has(other)) continue;
      if (other.shield > 0 && other !== s) continue;
      if (hitsBody(s.x, s.y, other, other === s)) {
        killer = other;
        break;
      }
    }
    if (killer) dead.push([s, killer]);
  }

  for (const [s, killer, wall, hazard] of dead) kill(state, s, killer, wall, hazard);
  for (const [s] of dead) {
    burst(state, s);
    s.segs = [];
    s.b = [];
    s.trail = [];
  }

  passCrown(state);
  endRoundIfDecided(state);
}

export const CONST = {
  HEAD_R,
  BODY_R,
  SEG_SPACE,
  NECK_SKIP,
  PICKUP_R,
  START_LEN,
  FOOD_COUNT,
  FAST_TICKS,
};
