import { createRenderer, COLORS } from './render.js';
import {
  createState, syncPlayers, step, steer, TICK_MS, ROUND_TICKS, DEFAULT_TUNING,
} from './game.js';
import { createSteerPad } from './swipe.js';
import { createAudio } from './audio.js';
import { crashLine, treatLine, SHOWS } from './words.js';
import { MULTIPLAYER_URL } from './config.js';
import { connectRoom, playerSession, roomSlug, serverUrl, workerReachable } from './net.js';

const ANIMALS = ['Cobra', 'Mamba', 'Viper', 'Python', 'Adder', 'Boa', 'Krait', 'Racer'];
const params = new URLSearchParams(location.search);
const room = roomSlug(params.get('room') || 'main');
const backend = serverUrl(MULTIPLAYER_URL, location.search);
const session = playerSession(`${backend}|${room}`);
let id = session.id;
const randomName = `${ANIMALS[Math.floor(Math.random() * ANIMALS.length)]}-${Math.floor(10 + Math.random() * 90)}`;
const cleanName = (v) => v.trim().slice(0, 14);
let saved = '';
try { saved = cleanName(localStorage.getItem('snake-name') ?? ''); } catch {}
let name = saved || randomName;

const $ = (s) => document.querySelector(s);
const view = createRenderer($('#board'), $('#labels'), $('#minimap'), id);
const audio = createAudio();
const state = createState();
state.tuning = { ...DEFAULT_TUNING };
const players = () => [{ id, name }];
let multiplayer = !!backend;
let net = null;
let netStatus = multiplayer ? 'connecting' : 'solo';
let soloStarted = false;
let snapAt = performance.now();
const SNAP_MS = TICK_MS * 3;

const keys = { left: false, right: false };
let padSteer = 0;
let acc = 0;
let last = performance.now();
let camMode = 'fp';
let lastSentSteer = 0;

function currentSteer() {
  if (keys.left && !keys.right) return -1;
  if (keys.right && !keys.left) return 1;
  return padSteer;
}

function announce(e) {
  const li = document.createElement('div');
  li.textContent = e.type === 'power' ? treatLine(e, id) : crashLine(e, id, name, String(state.tick));
  $('#feed').prepend(li);
  while ($('#feed').children.length > 3) $('#feed').lastChild.remove();
  setTimeout(() => li.remove(), 3500);
}

function renderStatus(extra = {}) {
  if (!multiplayer) {
    $('#status').textContent = 'solo vs bots';
    return;
  }
  const playersOnline = extra.players ?? 0;
  if (netStatus === 'connecting') $('#status').textContent = 'connecting…';
  else if (netStatus === 'reconnecting') $('#status').textContent = 'reconnecting…';
  else if (netStatus === 'replaced') $('#status').textContent = 'seat open in another tab';
  else if (extra.seat === 'queue') $('#status').textContent = `online · queue #${extra.queue || 1}`;
  else $('#status').textContent = `online · ${playersOnline} in ${room}`;
}

function renderBanner() {
  const me = state.snakes.find((s) => s.id === id);
  const seconds = Math.ceil((state.timer * TICK_MS) / 1000);
  let title = '';
  let sub = '';
  let quiet = false;
  if (state.phase === 'countdown') {
    title = seconds;
    sub = 'Last noodle standing wins';
  } else if (state.phase === 'over') {
    title = !state.winner ? 'Everybody bonked!' : state.winner.id === id ? 'YOU ARE' : `${state.winner.name} IS`;
    sub = state.winner ? SHOWS[(state.round ?? 0) % SHOWS.length] : 'No noodle survived';
  } else if (me?.alive && ROUND_TICKS - state.timer < 70) {
    title = 'SSSLITHER!';
  } else if (!me?.alive) {
    title = me ? "You're out" : (state.seat === 'queue' ? 'In the queue' : 'Round starting');
    sub = state.seat === 'queue' ? 'You slither in when a seat opens' : 'Watch the bots or wait for the next round';
    quiet = true;
  }
  const el = $('#banner');
  el.hidden = !title;
  el.classList.toggle('quiet', quiet);
  el.classList.toggle('win', state.phase === 'over' && !!state.winner);
  $('#feed').hidden = state.phase === 'over';
  el.children[0].textContent = title;
  el.children[1].textContent = sub;
  $('#clock').textContent = state.phase === 'playing' ? `${seconds}s` : '';
}

function renderLive() {
  const rows = [...state.snakes]
    .sort((a, b) => b.score - a.score)
    .slice(0, 5)
    .map((s) => ({
      label: `${state.crown === s.id ? '👑 ' : ''}${s.name}${s.id === id ? ' (you)' : ''}`,
      value: s.score,
      color: COLORS[s.c % 8],
      me: s.id === id,
      out: !s.alive,
    }));
  $('#live').replaceChildren(...rows.map(({ label, value, color, me, out }) => {
    const li = document.createElement('li');
    const a = document.createElement('span');
    const b = document.createElement('span');
    a.textContent = label;
    b.textContent = value;
    if (color) a.style.color = color;
    li.classList.toggle('me', !!me);
    li.classList.toggle('out', !!out);
    li.append(a, b);
    return li;
  }));
}

function setCamera(mode) {
  camMode = mode;
  view.setMode(mode);
  $('#camera').textContent = mode === 'fp' ? 'View: Chase' : 'View: Board';
}

function applyTuneFromForm(event) {
  const next = { ...(state.tuning || DEFAULT_TUNING) };
  const key = event?.target?.name;
  if (key && key in DEFAULT_TUNING) next[key] = Number(event.target.value);
  if (multiplayer) {
    view.setTuning({
      camHeight: next.camHeight,
      camDistance: next.camDistance,
      camBank: next.camBank,
    });
    return;
  }
  state.tuning = next;
  view.setTuning(next);
}

function fillTuneForm() {
  for (const [key, value] of Object.entries(state.tuning || DEFAULT_TUNING)) {
    const input = $(`#tune [name="${key}"]`);
    if (input) input.value = value;
  }
  for (const key of ['turnSpeed', 'baseSpeed', 'chilliMult']) {
    const input = $(`#tune [name="${key}"]`);
    if (input) input.disabled = multiplayer;
  }
}

function onEvents() {
  const me = state.snakes.find((s) => s.id === id);
  for (const e of state.events || []) {
    if (e.type === 'power' || e.type === 'eat') {
      if (e.type === 'power') announce(e);
      if (e.id === id) audio.pickup(e.kind);
    }
    if (e.type === 'death') {
      announce(e);
      if (e.id === id) {
        audio.crash();
        view.pulseShake(1);
      } else if (me?.alive) {
        const dx = (e.x ?? 0) - me.x;
        const dy = (e.y ?? 0) - me.y;
        if (dx * dx + dy * dy < 16) view.pulseShake(0.4);
      }
    }
  }
  audio.hum(me?.alive ? me.speed : 0, !!(me?.alive && me.fast > 0));
  $('#speedlines').hidden = !(me?.alive && me.fast > 0 && camMode === 'fp');
}

function applySnapshot(next) {
  const snap = {
    ...next,
    snakes: (next.snakes || []).map((s) => ({ ...s, segs: (s.segs || []).map((p) => [p[0], p[1]]) })),
    food: (next.food || []).map((f) => ({ ...f })),
    events: next.events || [],
  };
  Object.assign(state, snap);
  snapAt = performance.now();
  view.update(snap, 0);
  if (next.tuning) {
    view.setTuning({
      ...next.tuning,
      camHeight: Number($('#tune [name="camHeight"]')?.value) || next.tuning.camHeight,
      camDistance: Number($('#tune [name="camDistance"]')?.value) || next.tuning.camDistance,
      camBank: Number($('#tune [name="camBank"]')?.value) || 0,
    });
    for (const key of ['turnSpeed', 'baseSpeed', 'chilliMult']) {
      const input = $(`#tune [name="${key}"]`);
      if (input) input.value = next.tuning[key];
    }
  }
  onEvents();
  renderLive();
  renderBanner();
  renderStatus(next);
}

function tickSim() {
  const input = currentSteer();
  if (input !== 0 || state.manual[id]) steer(state, id, input);
  if (input !== 0) $('#hint').hidden = true;
  syncPlayers(state, players());
  step(state);
  onEvents();
  renderLive();
  renderBanner();
}

function sendSteer() {
  const value = currentSteer();
  if (value !== 0) $('#hint').hidden = true;
  if (!multiplayer || !net) return;
  if (value === lastSentSteer) return;
  lastSentSteer = value;
  net.steer(value);
}

function frame(now) {
  requestAnimationFrame(frame);
  if (multiplayer) {
    sendSteer();
    const alpha = Math.min(1, (now - snapAt) / SNAP_MS);
    view.update(state, alpha);
    return;
  }
  if (!soloStarted) return;
  acc += now - last;
  last = now;
  if (acc > 250) acc = 250;
  while (acc >= TICK_MS) {
    tickSim();
    acc -= TICK_MS;
  }
  view.update(state, acc / TICK_MS);
}

function roomLink(code = room) {
  const next = new URL(location.href);
  next.searchParams.set('room', code);
  next.searchParams.delete('solo');
  if (params.get('server')) next.searchParams.set('server', params.get('server'));
  return next.toString();
}

const input = $('#name');
input.value = name;
input.addEventListener('change', () => {
  name = cleanName(input.value) || randomName;
  input.value = name;
  try { localStorage.setItem('snake-name', name); } catch {}
  net?.rename(name);
});
input.addEventListener('keydown', (e) => { if (e.key === 'Enter') input.blur(); });

$('#camera').addEventListener('click', () => setCamera(camMode === 'fp' ? 'board' : 'fp'));
$('#mute').addEventListener('click', () => {
  audio.unlock();
  $('#mute').textContent = audio.toggle() ? 'Muted' : 'Sound on';
});
$('#tune-toggle').addEventListener('click', () => {
  $('#tune').hidden = !$('#tune').hidden;
});
$('#invite').addEventListener('click', async () => {
  const link = roomLink();
  try {
    if (navigator.share) await navigator.share({ title: 'Snake Arena', url: link });
    else {
      await navigator.clipboard.writeText(link);
      $('#invite').textContent = 'Copied';
      setTimeout(() => { $('#invite').textContent = 'Invite'; }, 1200);
    }
  } catch {}
});
$('#new-room').addEventListener('click', () => {
  const code = Math.random().toString(36).slice(2, 8);
  location.href = roomLink(code);
});
$('#tune').addEventListener('input', applyTuneFromForm);
fillTuneForm();
view.setTuning(state.tuning);
$('#mute').textContent = audio.muted ? 'Muted' : 'Sound on';

addEventListener('keydown', (e) => {
  if (e.target === input || e.target.closest?.('#tune, input, textarea, select')) return;
  audio.unlock();
  if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') { keys.left = true; e.preventDefault(); }
  if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') { keys.right = true; e.preventDefault(); }
  if (e.key === 'v' || e.key === 'V') setCamera(camMode === 'fp' ? 'board' : 'fp');
});
addEventListener('keyup', (e) => {
  if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') keys.left = false;
  if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') keys.right = false;
});

const pad = createSteerPad((v) => { padSteer = v; if (v) $('#hint').hidden = true; });
const board = $('main');
addEventListener('pointerdown', (e) => {
  if (e.target.closest('button, input, form, label')) return;
  audio.unlock();
  if (e.isPrimary) pad.start(e.clientX, e.clientY, innerWidth);
});
addEventListener('pointermove', (e) => { if (e.isPrimary) pad.move(e.clientX, innerWidth); });
addEventListener('pointerup', (e) => { if (e.isPrimary) pad.end(); });
addEventListener('pointercancel', (e) => { if (e.isPrimary) pad.end(); });
addEventListener('contextmenu', (e) => { if (e.target !== input) e.preventDefault(); });
board.addEventListener('pointerdown', () => input.blur());

function startSolo() {
  if (soloStarted) return;
  soloStarted = true;
  multiplayer = false;
  net?.close();
  net = null;
  netStatus = 'solo';
  last = performance.now();
  acc = 0;
  fillTuneForm();
  syncPlayers(state, players());
  renderLive();
  renderBanner();
  renderStatus();
}

async function startPlay() {
  if (!backend) {
    startSolo();
    return;
  }
  renderStatus();
  const reachable = await workerReachable(backend);
  if (!reachable) {
    startSolo();
    return;
  }
  let welcomed = false;
  const fallback = setTimeout(() => {
    if (!welcomed) startSolo();
  }, 4000);
  lastSentSteer = null;
  net = connectRoom({
    url: backend,
    room,
    id,
    name,
    token: session.token,
    onState(next) {
      welcomed = true;
      clearTimeout(fallback);
      applySnapshot(next);
    },
    onIdentity(next) {
      id = next.id;
      view.setMyId(id);
    },
    onStatus(info) {
      if (!multiplayer) return;
      netStatus = info.status;
      renderStatus(info);
    },
  });
}

startPlay();
requestAnimationFrame(frame);
