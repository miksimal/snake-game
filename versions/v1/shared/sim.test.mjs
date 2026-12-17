import assert from 'node:assert';
import * as classic from '../../../game.js';
import { advance, cloneBoard, createState, step, syncPlayers, turn, COUNTDOWN_TICKS, SIZE } from './sim.js';

function seeded(seed) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function digest(mod, seed) {
  const rand = seeded(seed);
  const state = mod.createState();
  const players = [{ id: 'a', name: 'A' }];
  const out = [];
  for (let i = 0; i < 400; i++) {
    mod.syncPlayers(state, players);
    if (i === 40) mod.turn(state, 'a', 1);
    mod.step(state, rand);
    out.push([
      state.tick, state.phase, state.timer, state.crown ?? '',
      state.snakes.map((s) => `${s.id}:${s.score}:${s.alive ? 1 : 0}:${s.b.length}:${s.d}`).join(';'),
      state.food.map((f) => f.join(',')).join(';'),
    ].join('/'));
  }
  return out.join('|');
}

assert.equal(digest(classic, 99), digest({ createState, syncPlayers, step, turn }, 99), 'v1 rules match the classic arena');

const state = createState();
const players = [{ id: 'a', name: 'A' }];
const tick = () => { syncPlayers(state, players); step(state); };
tick();
assert.equal(state.snakes.length, 4, 'one human plus three bots');
for (let i = 1; i < COUNTDOWN_TICKS; i++) tick();
assert.equal(state.phase, 'playing');

let rounds = 0;
const treats = new Set();
for (let i = 0; i < 2500; i++) {
  tick();
  if (state.events.some((e) => e.type === 'end')) rounds++;
  for (const e of state.events) if (e.type === 'power') treats.add(e.kind);
  for (const s of state.snakes) for (const [x, y] of s.b) assert(x >= 0 && x < SIZE && y >= 0 && y < SIZE);
}
assert(rounds > 2, 'rounds end and restart');
assert.equal(treats.size, 3, 'donut, chilli and ghost all appear');

const clock = createState();
advance(clock, players, 119, () => 0.2);
assert.equal(clock.tick, 0, 'accumulator waits for a full logic step');
advance(clock, players, 1, () => 0.2);
assert.equal(clock.tick, 1, '60Hz deltas add up to the 120ms step');
const board = cloneBoard(clock);
assert.equal(board.snakes.some((s) => s.id === 'a'), true);
assert.equal(board.snakes.every((s) => s.b.every(([x, y]) => x >= 0 && x < SIZE && y >= 0 && y < SIZE)), true);

console.log('v1 sim ok', { rounds });
