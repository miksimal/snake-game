// Quick smoke test: node test.mjs
import assert from 'node:assert';
import { createState, syncPlayers, step, turn, SIZE } from './game.js';

const state = createState();
syncPlayers(state, [{ id: 'a', name: 'A' }]);
assert.equal(state.snakes.length, 4, 'one human plus three bots');

let deaths = 0;
for (let i = 0; i < 3000; i++) {
  step(state);
  deaths += state.events.length;
  for (const s of state.snakes) for (const [x, y] of s.b) assert(x >= 0 && x < SIZE && y >= 0 && y < SIZE);
}

const me = state.snakes.find((s) => s.id === 'a');
turn(state, 'a', (me.d + 2) % 4);
assert.equal(me.q.length, 0, 'cannot reverse');

syncPlayers(state, [1, 2, 3, 4, 5].map((n) => ({ id: `p${n}`, name: `P${n}` })));
assert.equal(state.snakes.length, 5, 'no bots once the room is busy');
console.log('ok', { deaths, ticks: state.tick });
