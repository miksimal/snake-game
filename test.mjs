// Continuous simulation tests: node test.mjs
import assert from 'node:assert';
import {
  createState, syncPlayers, step, steer, SIZE, COUNTDOWN_TICKS, ROUND_TICKS,
  DONUT, CHILLI, CONST, DT, DEFAULT_TUNING, RESPAWN_TICKS, SHIELD_TICKS,
  CROWN_DONUT, GOLDEN_RUSH_TICKS, GOLDEN_RUSH_TELEGRAPH_TICKS,
} from './public/game.js';
import {
  TRAIN_FIRST_TICKS, TRAIN_INTERVAL_TICKS, TRAIN_WARN_TICKS, TRAIN_LEN,
  SLIPSTREAM_MULT, SLIPSTREAM_TICKS,
} from './public/tokyo.js';
import { crashLine, treatLine } from './public/words.js';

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
      s.shield = 9999;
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
  rival.shield = 0;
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
  me.shield = SHIELD_TICKS;
  steer(state, 'a', 0);
  tick();
  for (let i = 0; i < 25; i++) {
    rival.x = 16.1;
    rival.y = 15;
    tick();
  }
  assert(me.alive, 'spawn shield phases through rival snakes');
}

{
  const { state, tick } = boot(11);
  const treats = new Set();
  let ate = 0;
  for (let i = 0; i < 60 * 25; i++) {
    tick();
    for (const e of state.events) {
      if (e.type === 'power') treats.add(e.kind);
      assert(e.type !== 'power' || e.kind === DONUT || e.kind === CHILLI, 'only donut and chilli treats');
      if (e.type === 'eat' || e.type === 'power') ate++;
    }
    for (const s of state.snakes) {
      if (!s.alive) continue;
      assert(s.x > 0 && s.x < SIZE && s.y > 0 && s.y < SIZE, 'live snakes stay inside the walls');
      assert(s.segs.length === s.length, 'body is sampled to the snake length');
    }
    if (state.phase === 'playing') {
      if (state.snakes.some((s) => s.score > 0)) {
        const king = state.snakes.find((s) => s.id === state.crown);
        assert(king && state.snakes.every((s) => s.score <= king.score), 'the points leader wears the crown');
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
  const late = state.snakes.find((s) => s.id === 'b');
  assert(late && !late.alive && late.joining, 'late joiner gets a join countdown');
  assert.equal(late.score, 0);
  for (let i = 0; i < RESPAWN_TICKS + 1; i++) tick();
  assert(late.alive && late.shield > 0 && !late.joining, 'late joiner spawns mid-round with a shield');
  assert(state.events.some((e) => e.type === 'spawn' && e.id === 'b') || late.alive);
  let guard = 0;
  while (state.phase !== 'countdown' && guard++ < ROUND_TICKS + 400) tick();
  while (state.phase === 'countdown') tick();
  assert(state.snakes.some((s) => s.id === 'b'), 'joiner is in the next round');
}

{
  const { state, tick } = boot(37);
  assert.equal(state.goldenRush, null, 'no Golden Rush at the start of a round');
  for (const s of state.snakes) Object.assign(s, { alive: false, respawn: 0, segs: [] });
  state.timer = GOLDEN_RUSH_TICKS + 2;
  tick();
  assert.equal(state.goldenRush, null, 'no telegraph before the last 15 seconds');
  tick();
  assert.equal(state.timer, 15 / DT);
  const { x, y } = state.goldenRush;
  assert.deepEqual(state.goldenRush, {
    x, y, phase: 'telegraph', ticksLeft: GOLDEN_RUSH_TELEGRAPH_TICKS, totalTicks: GOLDEN_RUSH_TELEGRAPH_TICKS,
  });
  assert.deepEqual(state.events, [{ type: 'golden_rush', phase: 'telegraph', x, y }]);
  for (let i = GOLDEN_RUSH_TELEGRAPH_TICKS - 1; i > 0; i--) {
    tick();
    assert.equal(state.goldenRush.ticksLeft, i);
    assert(!state.food.some((f) => f.kind === CROWN_DONUT), 'telegraph is not edible');
  }
  tick();
  assert.equal(state.timer, 12 / DT);
  assert.deepEqual(state.goldenRush, { x, y, phase: 'active', ticksLeft: 0, totalTicks: GOLDEN_RUSH_TELEGRAPH_TICKS });
  assert.deepEqual(state.food.filter((f) => f.kind === CROWN_DONUT), [{ x, y, kind: CROWN_DONUT }]);
  assert.deepEqual(state.events, [{ type: 'golden_rush', phase: 'active', x, y }]);

  const me = state.snakes.find((s) => s.id === 'a');
  Object.assign(me, { alive: true, x: x - 0.5, y, heading: 0, grow: 0, trail: [[x - 0.5, y]] });
  steer(state, me.id, 0);
  const before = me.score;
  tick();
  assert.equal(me.score, before + 10);
  assert.equal(me.grow, 3);
  assert.equal(state.goldenRush.phase, 'claimed');
  assert.equal(state.goldenRush.claimedBy, me.id);
  const pickup = state.events.find((e) => e.kind === CROWN_DONUT);
  assert.deepEqual(pickup, { type: 'power', id: me.id, name: me.name, kind: CROWN_DONUT, x, y, points: 10 });
  assert.equal(treatLine(pickup, me.id), 'You bagged the CROWN DONUT 👑🍩 +10!');
  tick();
  assert.equal(me.score, before + 10, 'a Crown Donut can only be claimed once');
  assert(!state.food.some((f) => f.kind === CROWN_DONUT));

  state.timer = 1;
  tick();
  assert.equal(state.phase, 'over');
  state.timer = 1;
  tick();
  assert.equal(state.phase, 'countdown');
  assert.equal(state.goldenRush, null, 'round reset clears the rush');
}

for (const collision of ['crowned cutoff', 'ordinary cutoff', 'crowned wall crash']) {
  const { state, tick } = boot(38);
  isolate(state);
  const victim = state.snakes.find((s) => s.id === 'a');
  const rival = state.snakes.find((s) => s.bot && s.alive);
  const bounty = collision === 'crowned cutoff';
  const wall = collision === 'crowned wall crash';
  for (const s of state.snakes) Object.assign(s, { alive: false, respawn: 0 });
  victim.score = bounty || wall ? 2 : 0;
  rival.score = bounty || wall ? 0 : 2;
  tick();
  assert.equal(state.crown, bounty || wall ? victim.id : rival.id);

  const x = wall ? 0.45 : 14;
  const y = wall ? 13 : 14.4;
  Object.assign(victim, { alive: true, x, y, heading: wall ? Math.PI : Math.PI / 2, shield: 0, trail: [[x, y]] });
  Object.assign(rival, { alive: true, x: 16.5, y: 15, heading: 0, shield: 0, length: 8, trail: [[13, 15], [16.5, 15]] });
  state.food = Array.from({ length: CONST.FOOD_COUNT }, () => ({ x: 25, y: 25, kind: 0 }));
  steer(state, victim.id, 0);
  const before = rival.score;
  tick();
  const death = state.events.find((e) => e.type === 'death' && e.id === victim.id);
  const points = wall ? 0 : bounty ? 10 : 5;
  assert(death, collision);
  assert.equal(death.by, wall ? null : rival.name, collision);
  assert.equal(death.bounty, bounty, collision);
  assert.equal(death.points, points, collision);
  assert.equal(rival.score, before + points, collision);
  if (bounty) assert.equal(crashLine(death, rival.id, rival.name, state.tick), 'A lost the crown to you 👑 +10!');
}

{
  const { state, players, tick } = boot(18);
  for (let i = 0; i < 8; i++) players.push({ id: `p${i}`, name: `P${i}` });
  tick();
  assert(state.snakes.length <= 8, 'mid-round joiners never exceed the arena slots');
  assert(players.every((p) => state.snakes.some((s) => s.id === p.id) || state.snakes.filter((s) => !s.bot).length === 8));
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

{
  const {
    createRoom, joinRoom, leaveRoom, steerPlayer, tickRoom, snapshot,
    shouldRun, seatInfo, sanitizeRoom, SNAPSHOT_EVERY, GRACE_MS,
  } = await import('./worker/room.js');
  const { serverUrl, roomSlug } = await import('./public/net.js');

  assert.equal(serverUrl('', ''), '', 'missing Worker URL falls back to solo');
  assert.equal(serverUrl('wss://arena.example', ''), 'wss://arena.example');
  assert.equal(serverUrl('', '?server=wss://override.example'), 'wss://override.example');
  assert.equal(serverUrl('wss://arena.example', '?solo=1'), '', '?solo=1 forces local play');
  const { MULTIPLAYER_URL, defaultMultiplayerUrl } = await import('./public/config.js');
  assert.equal(MULTIPLAYER_URL, '', 'Node has no page origin, so the default Worker URL is empty');
  assert.equal(
    defaultMultiplayerUrl({ protocol: 'https:', host: 'snake-arena.miksimal.workers.dev' }),
    'wss://snake-arena.miksimal.workers.dev',
    'https pages use same-origin wss',
  );
  assert.equal(
    defaultMultiplayerUrl({ protocol: 'https:', host: 'feat-static.snake-arena.miksimal.workers.dev' }),
    'wss://feat-static.snake-arena.miksimal.workers.dev',
    'Preview pages use their own Worker origin',
  );
  assert.equal(
    defaultMultiplayerUrl({ protocol: 'http:', host: 'localhost:8787' }),
    'ws://localhost:8787',
    'wrangler dev uses same-origin ws',
  );
  assert.equal(
    defaultMultiplayerUrl({ protocol: 'http:', host: '127.0.0.1:8787' }),
    'ws://127.0.0.1:8787',
  );
  assert.equal(defaultMultiplayerUrl({ protocol: 'file:', host: '' }), '', 'file URLs stay in solo mode');
  assert.equal(
    serverUrl(defaultMultiplayerUrl({ protocol: 'https:', host: 'snake-arena.miksimal.workers.dev' }), '?solo=1'),
    '',
    '?solo=1 still forces local play',
  );
  assert.equal(
    serverUrl(defaultMultiplayerUrl({ protocol: 'https:', host: 'snake-arena.miksimal.workers.dev' }), '?server=wss://override.example'),
    'wss://override.example',
    '?server= still overrides the same-origin default',
  );
  assert.equal(roomSlug('Friday Night!'), 'fridaynight');
  assert.equal(roomSlug('-friday'), 'friday');
  const { roomLink } = await import('./public/net.js');
  const invite = new URL(roomLink('friday', 'https://snake.example/?solo=1&room=main&server=wss://arena.example'));
  assert.equal(invite.searchParams.get('room'), 'friday');
  assert.equal(invite.searchParams.get('solo'), null, 'invite links drop solo and keep the room code');
  assert.equal(invite.searchParams.get('server'), 'wss://arena.example');
  assert.equal(sanitizeRoom('-friday'), 'friday');
  assert.equal(sanitizeRoom('Main Room'), 'mainroom');

  const room = createRoom();
  const t0 = 1_000_000;
  const host = joinRoom(room, { name: 'A' }, t0);
  assert.equal(shouldRun(room, t0), true, 'a joined human starts the room');
  const impostor = joinRoom(room, { id: host.id, name: 'Mallory' }, t0);
  assert.notEqual(impostor.id, host.id, 'a stolen id without the token cannot take the seat');

  let snaps = 0;
  let events = 0;
  const rand = mulberry32(21);
  for (let i = 0; i < COUNTDOWN_TICKS + 12; i++) {
    const snap = tickRoom(room, t0 + i * 16, rand);
    if (snap) {
      snaps++;
      events += snap.events.length;
      assert.equal(snap.snakes.filter((s) => !s.bot).length, 2, 'host and rejected impostor are both seated');
      assert(snap.snakes.length >= 4, 'bots fill the remaining seats');
    }
  }
  assert(snaps >= 3, 'snapshots batch across simulation ticks');
  assert.equal((COUNTDOWN_TICKS + 12) % SNAPSHOT_EVERY === 0 ? snaps : snaps, snaps);

  const playing = createRoom();
  const pilot = joinRoom(playing, { name: 'A' }, t0);
  for (let i = 0; i < COUNTDOWN_TICKS + 2; i++) tickRoom(playing, t0, rand);
  const me = playing.state.snakes.find((s) => s.id === pilot.id);
  const h0 = me.heading;
  steerPlayer(playing, pilot.id, -1);
  for (let i = 0; i < 20; i++) tickRoom(playing, t0, rand);
  assert(me.heading < h0 - 0.2, 'room steering turns the seated snake');

  const batched = createRoom();
  joinRoom(batched, { name: 'A' }, t0);
  let held = [];
  for (let i = 0; i < COUNTDOWN_TICKS + 90; i++) {
    const before = batched.pendingEvents.length;
    const snap = tickRoom(batched, t0, rand);
    if (!snap) held.push(batched.pendingEvents.length - before);
    else {
      assert(snap.events.length >= 0);
      held = [];
    }
  }
  // Force an event into the pending buffer between snapshots.
  batched.pendingEvents.push({ type: 'power', id: 'a', kind: 2 });
  batched.ticksSinceSnap = 0;
  const kept = tickRoom(batched, t0, rand);
  assert.equal(kept, null, 'first tick of a batch does not broadcast');
  assert(batched.pendingEvents.some((e) => e.type === 'power' && e.kind === 2), 'events wait for the next snapshot');
  tickRoom(batched, t0, rand);
  const flushed = tickRoom(batched, t0, rand);
  assert(flushed.events.some((e) => e.type === 'power' && e.kind === 2), 'batched snapshot keeps pickup events');

  assert.equal(snapshot(batched, t0).goldenRush, null);
  batched.state.timer = GOLDEN_RUSH_TICKS + 1;
  let rushSnap;
  for (let i = 0; i < SNAPSHOT_EVERY; i++) rushSnap = tickRoom(batched, t0, rand);
  assert.deepEqual(rushSnap.goldenRush, batched.state.goldenRush, 'broadcast snapshots carry the authoritative rush');
  assert.equal(rushSnap.goldenRush.phase, 'telegraph');
  assert.deepEqual(rushSnap.events.find((e) => e.type === 'golden_rush'), {
    type: 'golden_rush', phase: 'telegraph', x: rushSnap.goldenRush.x, y: rushSnap.goldenRush.y,
  });

  const grace = createRoom();
  const rider = joinRoom(grace, { name: 'A' }, t0);
  for (let i = 0; i < COUNTDOWN_TICKS + 5; i++) tickRoom(grace, t0, rand);
  leaveRoom(grace, rider.id, t0);
  for (let i = 0; i < 30; i++) tickRoom(grace, t0 + 1000, rand);
  assert(grace.state.snakes.some((s) => s.id === rider.id && s.alive), 'snake stays alive during the grace window');
  joinRoom(grace, { id: rider.id, token: rider.token, name: 'A' }, t0 + 1500);
  assert.equal(seatInfo(grace, rider.id, t0 + 1500).seat, 'playing', 'reconnect reattaches the same seat');

  leaveRoom(grace, rider.id, t0 + 2000);
  tickRoom(grace, t0 + 2000 + GRACE_MS + 10, rand);
  assert(!grace.members.some((m) => m.id === rider.id), 'grace expiry drops the disconnected player');
  assert(!grace.state.snakes.some((s) => s.id === rider.id), 'expired snakes leave the empty room');
  assert.equal(shouldRun(grace, t0 + 2000 + GRACE_MS + 10), false, 'empty rooms stop the loop');
  assert.equal(tickRoom(grace, t0 + 2000 + GRACE_MS + 20, rand), null);

  const crowded = createRoom();
  const crowd = [];
  for (let i = 0; i < 7; i++) crowd.push(joinRoom(crowded, { name: `P${i}` }, t0 + i));
  tickRoom(crowded, t0 + 10, rand);
  assert.equal(seatInfo(crowded, crowd[6].id, t0 + 10).seat, 'queue', 'seventh human waits in queue');
  assert.equal(snapshot(crowded, t0 + 10, crowd[0].id, false).players, 7);

  const welcome = {
    ...snapshot(playing, t0, pilot.id, false),
    type: 'welcome',
    id: pilot.id,
    token: pilot.token,
  };
  assert.equal(welcome.type, 'welcome', 'welcome replies keep their type after the snapshot is attached');
  assert.equal(welcome.token, pilot.token);
  const again = joinRoom(playing, { id: welcome.id, token: welcome.token, name: 'A' }, t0 + 20);
  assert.equal(again.id, pilot.id, 'a welcome token reattaches the same seat');
}

{
  const { isAllowedOrigin } = await import('./worker/src/index.js');
  const worker = (await import('./worker/src/index.js')).default;

  const productionHost = 'https://snake-arena.miksimal.workers.dev';
  const previewHost = 'https://feat-static.snake-arena.miksimal.workers.dev';
  const localHost = 'http://localhost:3000';
  const localIp = 'http://127.0.0.1:8787';
  const production = productionHost;
  const preview = previewHost;
  const rejected = [
    'https://snake-game-two-taupe-81.vercel.app',
    'https://snake-game-git-foo-miksimals-projects.vercel.app',
    'https://evil.com',
    'https://snake-arena.miksimal.workers.dev.evil.com',
    'https://localhost:3000',
    'http://example.com',
    '',
    null,
  ];

  assert.equal(isAllowedOrigin(production, `${productionHost}/health`), true, 'production same-origin is allowed');
  assert.equal(isAllowedOrigin(preview, `${previewHost}/ws/main`), true, 'Preview same-origin is allowed');
  assert.equal(isAllowedOrigin(localHost, `${productionHost}/health`), true, 'localhost is allowed against production');
  assert.equal(isAllowedOrigin(localIp, `${previewHost}/ws/main`), true, '127.0.0.1 is allowed against a Preview Worker');
  assert.equal(isAllowedOrigin('http://localhost', `${productionHost}/health`), true);
  assert.equal(isAllowedOrigin('http://127.0.0.1', `${productionHost}/health`), true);
  assert.equal(isAllowedOrigin(preview, `${productionHost}/health`), false, 'a Preview origin cannot call production');
  assert.equal(isAllowedOrigin(production, `${previewHost}/health`), false, 'production origin cannot call a Preview Worker');
  for (const origin of rejected) {
    assert.equal(isAllowedOrigin(origin, `${productionHost}/health`), false, `${origin} is rejected`);
  }

  let arenaHits = 0;
  const env = {
    ARENA: {
      idFromName(name) {
        arenaHits++;
        return name;
      },
      get() {
        arenaHits++;
        return { fetch: () => new Response('upgraded', { status: 200 }) };
      },
    },
  };

  const req = (path, { method = 'GET', origin, host = productionHost } = {}) => {
    const headers = origin ? { Origin: origin } : {};
    return new Request(`${host}${path}`, { method, headers });
  };

  const assertCors = (res, origin) => {
    assert.equal(res.headers.get('Access-Control-Allow-Origin'), origin);
    assert.equal(res.headers.get('Vary'), 'Origin');
  };

  const assertForbidden = (res) => {
    assert.equal(res.status, 403);
    assert.equal(res.headers.get('Access-Control-Allow-Origin'), null);
  };

  for (const [host, origin] of [
    [productionHost, production],
    [previewHost, preview],
    [productionHost, localHost],
    [productionHost, localIp],
    ['http://localhost:8787', 'http://localhost:8787'],
  ]) {
    const health = await worker.fetch(req('/health', { origin, host }), env);
    assert.equal(health.status, 200);
    assertCors(health, origin);

    const preflight = await worker.fetch(req('/health', { method: 'OPTIONS', origin, host }), env);
    assert.equal(preflight.status, 200);
    assertCors(preflight, origin);
  }

  for (const origin of rejected.filter(Boolean)) {
    assertForbidden(await worker.fetch(req('/health', { origin }), env));
    assertForbidden(await worker.fetch(req('/health', { method: 'OPTIONS', origin }), env));
    assertForbidden(await worker.fetch(req('/ws/main', { origin }), env));
  }
  assertForbidden(await worker.fetch(req('/ws/main', { origin: preview, host: productionHost }), env));
  assert.equal(arenaHits, 0, 'disallowed WebSocket origins never reach the Durable Object');

  const probe = await worker.fetch(req('/health'), env);
  assert.equal(probe.status, 200);
  assert.equal(probe.headers.get('Access-Control-Allow-Origin'), null);
  assert.deepEqual(await probe.json(), { ok: true, service: 'snake-arena' });

  const previewProbe = await worker.fetch(req('/health', { host: previewHost }), env);
  assert.equal(previewProbe.status, 200, 'Preview /health stays reachable without an Origin header');

  assertForbidden(await worker.fetch(req('/ws/main'), env));
  assertForbidden(await worker.fetch(req('/ws/main', { host: previewHost }), env));
  assert.equal(arenaHits, 0, 'missing WebSocket Origin never reaches the Durable Object');

  const upgraded = await worker.fetch(req('/ws/main', { origin: production }), env);
  assert.equal(upgraded.status, 200);
  assert.equal(await upgraded.text(), 'upgraded');
  const previewUpgrade = await worker.fetch(req('/ws/main', { origin: preview, host: previewHost }), env);
  assert.equal(previewUpgrade.status, 200);
  const localUpgrade = await worker.fetch(req('/ws/main', { origin: localHost }), env);
  assert.equal(localUpgrade.status, 200);
  assert(arenaHits > 0, 'allowed WebSocket Origin is forwarded to the Durable Object');
}


{
  const { state, tick } = boot(14);
  isolate(state);
  const me = state.snakes.find((s) => s.id === 'a');
  me.x = SIZE - 0.6;
  me.y = 15;
  me.heading = 0;
  me.trail = [[me.x, me.y]];
  me.score = 7;
  steer(state, 'a', 0);
  let ticksDead = 0;
  for (let i = 0; i < 30 && me.alive; i++) tick();
  assert(!me.alive, 'wall crash knocks the snake out');
  assert(state.events.some((e) => e.type === 'death' && e.id === 'a' && e.wall), 'wall deaths are labelled');
  while (!me.alive && ticksDead < RESPAWN_TICKS + 5) {
    tick();
    ticksDead++;
  }
  assert(me.alive, 'snake respawns after a short wait');
  assert(ticksDead <= RESPAWN_TICKS + 1, 'respawn takes about two seconds');
  assert.equal(me.score, 7, 'points survive a crash');
  assert.equal(me.length, CONST.START_LEN, 'respawn resets length');
  assert(me.shield > 0, 'respawn starts with a shield');
  assert(me.x > 5 && me.x < SIZE - 5 && me.y > 5 && me.y < SIZE - 5, 'respawn is away from the walls');
  assert(state.events.some((e) => e.type === 'spawn' && e.id === 'a'));
}

{
  const { state, tick } = boot(16);
  const me = state.snakes.find((s) => s.id === 'a');
  for (const s of state.snakes) if (s.id !== 'a') s.alive = false;
  tick();
  assert.equal(state.phase, 'playing', 'round keeps running with one snake left');
  me.score = 0;
  for (const s of state.snakes) s.score = s.id === 'a' ? 2 : 9;
  state.snakes.find((s) => s.id !== 'a').respawn = 0;
  state.timer = 1;
  tick();
  assert.equal(state.phase, 'over', 'round ends when the clock runs out');
  assert.notEqual(state.winner.id, 'a', 'most points wins, not the last one alive');
}

{
  const { state, players, tick } = boot(17);
  players.length = 0;
  state.snakes = [];
  tick();
  assert.equal(state.phase, 'over', 'an empty arena ends the round early');
  assert.equal(state.winner, null);
}

{
  const { state, tick } = boot(18);
  const warnings = [];
  const phases = [];
  let phase = state.train.phase;
  assert.equal(phase, 'idle');
  for (let i = 1; i <= TRAIN_FIRST_TICKS + TRAIN_INTERVAL_TICKS; i++) {
    tick();
    if (state.train.phase !== phase) phases.push([phase = state.train.phase, i]);
    for (const e of state.events) if (e.type === 'train_warn') warnings.push([i, e.dir, e.y]);
  }
  assert.deepEqual(phases.map(([name]) => name), ['telegraph', 'passing', 'idle', 'telegraph']);
  assert.equal(phases[1][1] - phases[0][1], TRAIN_WARN_TICKS);
  assert.deepEqual(warnings, [
    [TRAIN_FIRST_TICKS, 1, SIZE / 2], [TRAIN_FIRST_TICKS + TRAIN_INTERVAL_TICKS, -1, SIZE / 2],
  ]);
  assert.equal(state.train.x, SIZE + TRAIN_LEN);
  state.timer = 1;
  tick();
  state.timer = 1;
  tick();
  assert.equal(state.train.phase, 'idle');
  assert.equal(state.train.timer, TRAIN_FIRST_TICKS);
}

function prepTrainSnake(x, y, heading, dir = 1) {
  const setup = boot(19);
  const { state } = setup;
  const me = state.snakes.find((s) => s.id === 'a');
  state.snakes = [me];
  Object.assign(me, {
    x, y, heading,
    trail: Array.from({ length: 16 }, (_, i) => [
      x - Math.cos(heading) * (16 - i) / 2,
      y - Math.sin(heading) * (16 - i) / 2,
    ]),
  });
  state.food = Array.from({ length: 10 }, () => ({ x: 26, y: 26, kind: 0 }));
  Object.assign(state.train, { phase: 'passing', x: x + 2 * dir, dir, timer: 30 });
  steer(state, 'a', 0);
  return { ...setup, me };
}

{
  const { state, me, tick } = prepTrainSnake(10, 15, 0);
  me.bot = true;
  state.train.phase = 'telegraph';
  state.food.forEach((f) => { f.y = 15; });
  tick();
  assert(Math.abs(me.steer) > 0.5, 'a bot steers off the track even when food is straight ahead');
}

{
  const { state, tick } = boot(22);
  const [me, rival] = state.snakes;
  state.snakes = [me, rival];
  state.train.phase = 'telegraph';
  Object.assign(me, { x: 10, y: 15, heading: 0, trail: [], segs: [[10, 15]] });
  Object.assign(rival, { x: 10.8, y: 13.9, heading: 0, trail: [], segs: [[10.8, 13.9]] });
  state.food = Array.from({ length: 10 }, () => ({ x: 26, y: 13, kind: 0 }));
  tick();
  assert(me.steer > 0.5, 'a bot on the warned track steers away from a rival blocking its exit');
}

{
  const { state, me, tick } = prepTrainSnake(10, 13.2, -Math.PI / 2);
  const length = me.length;
  tick();
  const cut = state.events.find((e) => e.type === 'train_cut');
  assert(me.alive && me.length < length);
  assert.equal(me.segs.length, me.length);
  assert.equal(me.b, me.segs);
  assert.deepEqual(me.trail[0], me.segs.at(-1));
  assert.equal(cut.id, me.id);
  assert.equal(cut.cut, length - me.length);
  const apples = state.food.slice(10);
  assert.equal(apples.length, cut.cut);
  assert.deepEqual(apples[0], { x: cut.x, y: cut.y, kind: 0 });
  assert(apples.every((f) => f.kind === 0 && Math.abs(f.x - 10) < 0.001));
}

{
  const { state, me, tick } = prepTrainSnake(10, 15, 0);
  me.shield = 5;
  tick();
  assert(me.alive, 'spawn shield blocks the train');
  assert.equal(me.length, CONST.START_LEN);
  me.shield = 0;
  tick();
  assert(!me.alive, 'a direct hit kills the snake');
  assert(state.events.some((e) => e.type === 'death' && e.hazard === 'train' && e.wall));
}

{
  const { state, me, tick } = prepTrainSnake(10, 15, 0);
  me.score = 9;
  state.crown = me.id;
  state.goldenRush = { x: 12, y: 15, phase: 'telegraph', ticksLeft: 1, totalTicks: GOLDEN_RUSH_TELEGRAPH_TICKS };
  tick();
  const death = state.events.find((e) => e.type === 'death');
  assert.equal(death.hazard, 'train');
  assert.equal(death.bounty, false, 'a train hit does not award a Crown Bounty');
  assert.equal(death.points, 0);
  assert.equal(state.goldenRush.phase, 'active');
  assert(state.food.some((f) => f.kind === CROWN_DONUT && f.x === 12 && f.y === 15),
    'the Crown Donut still spawns while the train passes over its spot');
}

{
  const { state, me, tick } = prepTrainSnake(18, 17, Math.PI, -1);
  tick();
  assert.equal(me.slipstream, SLIPSTREAM_TICKS);
  assert.equal(me.speed, DEFAULT_TUNING.baseSpeed * SLIPSTREAM_MULT);
  state.train.phase = 'idle';
  tick();
  assert.equal(me.slipstream, SLIPSTREAM_TICKS - 1);
  me.slipstream = 1;
  tick();
  assert.equal(me.speed, DEFAULT_TUNING.baseSpeed);

  const wrongWay = prepTrainSnake(18, 17, 0, -1);
  wrongWay.tick();
  assert.equal(wrongWay.me.slipstream, 0);
}

console.log('ok');
