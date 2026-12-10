// Quick smoke test: node test.mjs
import assert from 'node:assert';
import { createState, syncPlayers, step, turn, SIZE, COUNTDOWN_TICKS } from './game.js';

const state = createState();
const players = [{ id: 'a', name: 'A' }];
const tick = () => { syncPlayers(state, players); step(state); };

tick();
assert.equal(state.snakes.length, 4, 'one human plus three bots');
for (let i = 1; i < COUNTDOWN_TICKS; i++) tick();
assert.equal(state.phase, 'playing');

players.push({ id: 'b', name: 'B' });
tick();
assert(!state.snakes.some((s) => s.id === 'b'), 'late joiner waits');

let rounds = 0;
const treats = new Set();
for (let i = 0; i < 5000; i++) {
  tick();
  if (state.events.some((e) => e.type === 'end')) rounds++;
  for (const e of state.events) if (e.type === 'power') treats.add(e.kind);
  const alive = state.snakes.filter((s) => s.alive);
  if (state.phase === 'playing' && alive.some((s) => s.score > 0)) {
    const king = alive.find((s) => s.id === state.crown);
    assert(king && alive.every((s) => s.score <= king.score), 'one living leader wears the crown');
  }
  for (const s of state.snakes) for (const [x, y] of s.b) assert(x >= 0 && x < SIZE && y >= 0 && y < SIZE);
}
assert(rounds > 5, 'rounds end and restart');
while (state.phase !== 'countdown') tick();
tick();
assert(state.snakes.some((s) => s.id === 'b'), 'joiner is in the next round');

const me = state.snakes.find((s) => s.id === 'a');
turn(state, 'a', (me.d + 2) % 4);
assert.equal(me.q.length, 0, 'cannot reverse');
assert.equal(treats.size, 3, 'all three treats get eaten');
console.log('ok', { rounds });
