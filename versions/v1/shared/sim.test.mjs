import assert from 'node:assert';
import { advance, cloneBoard, createState, step, syncPlayers, turn, COUNTDOWN_TICKS, SIZE } from './sim.js';

const line = createState();
const linePlayers = [{ id: 'a', name: 'A' }];
const lineTick = () => { syncPlayers(line, linePlayers); step(line); };
for (let i = 0; i < COUNTDOWN_TICKS; i++) lineTick();
const player = () => line.snakes.find((s) => s.id === 'a');
const spawn = player().d;
let held = 0;
for (let i = 0; i < 80 && player()?.alive && line.phase === 'playing'; i++) {
  lineTick();
  if (player()?.alive) {
    assert.equal(player().d, spawn, 'an unsteered player holds a straight line');
    held++;
  }
}
assert.ok(held > 5, 'the opening of the round is straight');
assert.ok(line.snakes.some((s) => s.bot), 'bots stay in the arena');
if (player()?.alive) {
  const next = (spawn + 1) % 4;
  turn(line, 'a', next);
  lineTick();
  assert.equal(player().d, next, 'only a queued turn changes the player heading');
}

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
