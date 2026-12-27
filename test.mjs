// Continuous simulation tests: node test.mjs
import assert from 'node:assert';
import {
  createState, syncPlayers, step, steer, SIZE, COUNTDOWN_TICKS, ROUND_TICKS,
  DONUT, CHILLI, GHOST, CONST, DT, DEFAULT_TUNING,
} from './game.js';

function mulberry32(a) {
  return function rand() {
    a |= 0;
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function boot(seed = 1) {
  const rand = mulberry32(seed);
  const state = createState();
  const players = [{ id: 'a', name: 'A' }];
  const tick = () => {
    syncPlayers(state, players);
    step(state, rand);
  };
  for (let i = 0; i < COUNTDOWN_TICKS; i++) tick();
  assert.equal(state.phase, 'playing');
  return { state, players, tick, rand };
}

function isolate(state) {
  const bots = state.snakes.filter((s) => s.id !== 'a');
  bots.forEach((s, i) => {
    if (i === 0) {
      s.alive = true;
      s.ghost = 9999;
      s.x = 8;
      s.y = 8;
      s.heading = 0;
      s.steer = 0;
      s.length = 3;
      s.trail = [[8, 8], [7.5, 8], [7, 8]];
      s.segs = [[8, 8], [7.5, 8], [7, 8]];
      s.b = s.segs;
      s.bot = true;
    } else {
      s.alive = false;
      s.segs = [];
      s.b = [];
    }
  });
  state.food = [];
  state.phase = 'playing';
  state.timer = ROUND_TICKS;
}

{
  const { state, tick } = boot(2);
  assert.equal(state.snakes.length, 4, 'one human plus three bots');
  const me = state.snakes.find((s) => s.id === 'a');
  const x0 = me.x;
  const y0 = me.y;
  const h0 = me.heading;
  tick();
  const moved = Math.hypot(me.x - x0, me.y - y0);
  assert(moved > DEFAULT_TUNING.baseSpeed * DT * 0.8, 'snake advances continuously');
  assert(Math.abs(me.heading - h0) < 0.4, 'autopilot does not snap heading');
}

{
  const { state, tick } = boot(3);
  isolate(state);
  const me = state.snakes.find((s) => s.id === 'a');
  me.x = 15;
  me.y = 15;
  me.heading = 0;
  me.trail = [[15, 15]];
  steer(state, 'a', -1);
  const h0 = me.heading;
  for (let i = 0; i < 20; i++) tick();
  assert(me.heading < h0 - 0.4, 'left steer decreases heading');
  steer(state, 'a', 1);
  const h1 = me.heading;
  for (let i = 0; i < 20; i++) tick();
  assert(me.heading > h1 + 0.4, 'right steer increases heading');
}

{
  const { state, tick } = boot(4);
  isolate(state);
  const me = state.snakes.find((s) => s.id === 'a');
  me.x = SIZE - 0.6;
  me.y = 15;
  me.heading = 0;
  me.trail = [[me.x, me.y]];
  steer(state, 'a', 0);
  let crashed = false;
  for (let i = 0; i < 30; i++) {
    tick();
    if (!me.alive) crashed = true;
  }
  assert(crashed, 'hitting the arena wall kills the snake');
  assert(state.events.some((e) => e.type === 'death' && e.wall) || !me.alive);
  assert(me.x <= SIZE, 'no wrap-around past the wall');
}

{
  const { state, tick } = boot(5);
  isolate(state);
  const me = state.snakes.find((s) => s.id === 'a');
  me.x = 15;
  me.y = 15;
  me.heading = 0;
  me.length = 16;
  me.trail = [];
  for (let i = 20; i >= 0; i--) me.trail.push([15 - i * 0.15, 15]);
  steer(state, 'a', -1);
  for (let i = 0; i < 18; i++) tick();
  assert(me.alive, 'tight turns skip neck segments and do not self-collide');
}

{
  const { state, tick } = boot(6);
  isolate(state);
  const me = state.snakes.find((s) => s.id === 'a');
  const rival = state.snakes.filter((s) => s.bot && !s.alive)[0] ?? state.snakes.find((s) => s.bot && s.x !== 8);
  rival.alive = true;
  rival.ghost = 0;
  rival.x = 16.2;
  rival.y = 15;
  rival.heading = Math.PI;
  rival.length = 10;
  rival.trail = [];
  for (let i = 12; i >= 0; i--) rival.trail.push([16.2 + i * 0.2, 15]);
  rival.segs = rival.trail.slice().reverse();
  rival.b = rival.segs;
  me.x = 15;
  me.y = 15;
  me.heading = 0;
  me.trail = [[15, 15]];
  steer(state, 'a', 0);
  let hit = false;
  for (let i = 0; i < 40; i++) {
    rival.x = 16.2;
    rival.y = 15;
    tick();
    if (!me.alive) hit = true;
  }
  assert(hit, 'circle collision with a rival body kills the snake');
}

{
  const { state, tick } = boot(7);
  isolate(state);
  const me = state.snakes.find((s) => s.id === 'a');
  me.x = 15;
  me.y = 15;
  me.heading = 0;
  me.trail = [[15, 15]];
  me.score = 0;
  me.length = CONST.START_LEN;
  state.food = [{ x: 15.4, y: 15, kind: 0 }];
  steer(state, 'a', 0);
  tick();
  assert.equal(me.score, 1, 'regular snack scores +1');
  assert(me.length >= CONST.START_LEN, 'snack grows the snake');
}

{
  const { state, tick } = boot(8);
  isolate(state);
  const me = state.snakes.find((s) => s.id === 'a');
  me.x = 15;
  me.y = 15;
  me.heading = 0;
  me.trail = [[15, 15]];
  me.score = 0;
  state.food = [{ x: 15.35, y: 15, kind: DONUT }];
  steer(state, 'a', 0);
  tick();
  assert.equal(me.score, 5, 'golden donut scores +5');
}

{
  const { state, tick } = boot(9);
  isolate(state);
  const me = state.snakes.find((s) => s.id === 'a');
  me.x = 15;
  me.y = 15;
  me.heading = 0;
  me.trail = [[15, 15]];
  state.food = [{ x: 15.35, y: 15, kind: CHILLI }];
  steer(state, 'a', 0);
  tick();
  assert(me.fast > 0, 'chilli starts a speed boost');
  const x0 = me.x;
  tick();
  const boosted = me.x - x0;
  me.fast = 0;
  const x1 = me.x;
  tick();
  const normal = me.x - x1;
  assert(boosted > normal * 1.3, 'chilli increases travel per tick');
}

{
  const { state, tick } = boot(10);
  isolate(state);
  const me = state.snakes.find((s) => s.id === 'a');
  const rival = state.snakes.filter((s) => s.bot && !s.alive)[0] ?? state.snakes.find((s) => s.bot && s.x !== 8);
  rival.alive = true;
  rival.x = 16.1;
  rival.y = 15;
  rival.heading = Math.PI;
  rival.length = 8;
  rival.trail = [];
  for (let i = 10; i >= 0; i--) rival.trail.push([16.1 + i * 0.2, 15]);
  me.x = 15;
  me.y = 15;
  me.heading = 0;
  me.trail = [[15, 15]];
  state.food = [{ x: 15.3, y: 15, kind: GHOST }];
  steer(state, 'a', 0);
  tick();
  assert(me.ghost > 0, 'ghost treat starts phasing');
  for (let i = 0; i < 25; i++) {
    rival.x = 16.1;
    rival.y = 15;
    tick();
  }
  assert(me.alive, 'ghost phases through rival snakes');
}

{
  const { state, tick } = boot(11);
  const treats = new Set();
  let ate = 0;
  for (let i = 0; i < 60 * 25; i++) {
    tick();
    for (const e of state.events) {
      if (e.type === 'power') treats.add(e.kind);
      if (e.type === 'eat' || e.type === 'power') ate++;
    }
    for (const s of state.snakes) {
      if (!s.alive) continue;
      assert(s.x > 0 && s.x < SIZE && s.y > 0 && s.y < SIZE, 'live snakes stay inside the walls');
      assert(s.segs.length === s.length, 'body is sampled to the snake length');
    }
    if (state.phase === 'playing') {
      const alive = state.snakes.filter((s) => s.alive);
      if (alive.some((s) => s.score > 0)) {
        const king = alive.find((s) => s.id === state.crown);
        assert(king && alive.every((s) => s.score <= king.score), 'one living leader wears the crown');
      }
    }
    if (state.phase !== 'playing' && i > 200) break;
  }
  assert(ate > 0, 'bots hunt and eat treats in continuous space');
}

{
  const { state, players, tick } = boot(12);
  players.push({ id: 'b', name: 'B' });
  tick();
  assert(!state.snakes.some((s) => s.id === 'b'), 'late joiner waits');
  let guard = 0;
  while (state.phase !== 'countdown' && guard++ < ROUND_TICKS + 400) tick();
  while (state.phase === 'countdown') tick();
  assert(state.snakes.some((s) => s.id === 'b'), 'joiner is in the next round');
}

{
  const { state } = boot(13);
  const me = state.snakes.find((s) => s.id === 'a');
  steer(state, 'a', 4);
  assert.equal(me.steer, 1, 'steer input is clamped');
}

assert.equal(DEFAULT_TUNING.camBank, 0, 'chase camera bank starts flat');
assert(DEFAULT_TUNING.baseSpeed <= 6.9, 'default cruise is slower than the first prototype');
assert(DEFAULT_TUNING.turnSpeed >= 4.1, 'default steering is snappier than the first prototype');
assert(DEFAULT_TUNING.chilliMult >= 1.8, 'chilli boost stays punchy');

console.log('ok');
