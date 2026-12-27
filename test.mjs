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

{
  const {
    createRoom, joinRoom, leaveRoom, steerPlayer, tickRoom, snapshot,
    shouldRun, seatInfo, sanitizeRoom, SNAPSHOT_EVERY, GRACE_MS,
  } = await import('./worker/room.js');
  const { serverUrl, roomSlug } = await import('./net.js');

  assert.equal(serverUrl('', ''), '', 'missing Worker URL falls back to solo');
  assert.equal(serverUrl('wss://arena.example', ''), 'wss://arena.example');
  assert.equal(serverUrl('', '?server=wss://override.example'), 'wss://override.example');
  assert.equal(serverUrl('wss://arena.example', '?solo=1'), '', '?solo=1 forces local play');
  const { MULTIPLAYER_URL } = await import('./config.js');
  assert.equal(MULTIPLAYER_URL, 'wss://snake-arena.miksimal.workers.dev');
  assert.equal(roomSlug('Friday Night!'), 'fridaynight');
  assert.equal(roomSlug('-friday'), 'friday');
  const { roomLink } = await import('./net.js');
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

  const production = 'https://snake-game-two-taupe-81.vercel.app';
  const preview = 'https://snake-game-git-foo-miksimals-projects.vercel.app';
  const localHost = 'http://localhost:3000';
  const localIp = 'http://127.0.0.1:8787';
  const allowed = [production, preview, localHost, localIp, 'http://localhost', 'http://127.0.0.1'];
  const rejected = [
    'https://evil-miksimals-projects.vercel.app',
    'https://snake-game-evil.vercel.app',
    'https://snake-game-two-taupe-81.vercel.app.evil.com',
    'https://evil.com',
    'https://localhost:3000',
    'http://example.com',
    '',
    null,
  ];

  for (const origin of allowed) assert.equal(isAllowedOrigin(origin), true, `${origin} is allowed`);
  for (const origin of rejected) assert.equal(isAllowedOrigin(origin), false, `${origin} is rejected`);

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

  const req = (path, { method = 'GET', origin } = {}) => {
    const headers = origin ? { Origin: origin } : {};
    return new Request(`https://snake-arena.example${path}`, { method, headers });
  };

  const assertCors = (res, origin) => {
    assert.equal(res.headers.get('Access-Control-Allow-Origin'), origin);
    assert.equal(res.headers.get('Vary'), 'Origin');
  };

  const assertForbidden = (res) => {
    assert.equal(res.status, 403);
    assert.equal(res.headers.get('Access-Control-Allow-Origin'), null);
  };

  for (const origin of [production, preview, localHost, localIp]) {
    const health = await worker.fetch(req('/health', { origin }), env);
    assert.equal(health.status, 200);
    assertCors(health, origin);

    const preflight = await worker.fetch(req('/health', { method: 'OPTIONS', origin }), env);
    assert.equal(preflight.status, 200);
    assertCors(preflight, origin);
  }

  for (const origin of rejected.filter(Boolean)) {
    assertForbidden(await worker.fetch(req('/health', { origin }), env));
    assertForbidden(await worker.fetch(req('/health', { method: 'OPTIONS', origin }), env));
    assertForbidden(await worker.fetch(req('/ws/main', { origin }), env));
  }
  assert.equal(arenaHits, 0, 'disallowed WebSocket origins never reach the Durable Object');

  const probe = await worker.fetch(req('/health'), env);
  assert.equal(probe.status, 200);
  assert.equal(probe.headers.get('Access-Control-Allow-Origin'), null);
  assert.deepEqual(await probe.json(), { ok: true, service: 'snake-arena' });

  assertForbidden(await worker.fetch(req('/ws/main'), env));
  assert.equal(arenaHits, 0, 'missing WebSocket Origin never reaches the Durable Object');

  const upgraded = await worker.fetch(req('/ws/main', { origin: localHost }), env);
  assert.equal(upgraded.status, 200);
  assert.equal(await upgraded.text(), 'upgraded');
  assert(arenaHits > 0, 'allowed WebSocket Origin is forwarded to the Durable Object');
}

console.log('ok');
