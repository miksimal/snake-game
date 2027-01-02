import { createRenderer, COLORS } from './render.js';
import {
  createState, syncPlayers, step, steer, TICK_MS, ROUND_TICKS, DEFAULT_TUNING,
  CROWN_DONUT_POINTS, GOLDEN_RUSH_TELEGRAPH_TICKS, TICK_HZ,
} from './game.js';
import { createSteerPad } from './swipe.js';
import { createAudio } from './audio.js';
import { crashLine, trainLine, treatLine, SHOWS } from './words.js';
import { MULTIPLAYER_URL } from './config.js';
import { connectRoom, playerSession, roomLink, roomSlug, serverUrl, workerReachable } from './net.js';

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
const RULES_KEY = 'snake-rules-seen';
const CAMERA_KEY = 'snake-camera';
const touch = matchMedia('(pointer: coarse)').matches;
const compact = matchMedia('(max-width: 700px), (max-height: 520px)');

const keys = { left: false, right: false, up: false, down: false };
let padSteer = 0;
let padAim = null;
let acc = 0;
let last = performance.now();
let camMode = 'fp';
let lastSentSteer = 0;

// Board view steers by screen direction: up is -y, right is +x in the sim.
function aimHeading() {
  if (camMode !== 'board') return null;
  const dx = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
  const dy = (keys.down ? 1 : 0) - (keys.up ? 1 : 0);
  if (dx || dy) return Math.atan2(dy, dx);
  return padAim;
}

function currentSteer() {
  const aim = aimHeading();
  if (aim !== null) {
    const me = state.snakes.find((s) => s.id === id && s.alive);
    if (!me) return 0;
    const d = Math.atan2(Math.sin(aim - me.heading), Math.cos(aim - me.heading));
    const v = Math.max(-1, Math.min(1, d * 2.5));
    return Math.abs(v) < 0.05 ? 0 : Math.round(v * 10) / 10;
  }
  if (camMode === 'board') return 0;
  if (keys.left && !keys.right) return -1;
  if (keys.right && !keys.left) return 1;
  return padSteer;
}

function announce(e) {
  const li = document.createElement('div');
  if (e.type === 'golden_rush') {
    const donut = `👑🍩 +${CROWN_DONUT_POINTS}`;
    li.textContent = e.phase === 'telegraph'
      ? `GOLDEN RUSH! ${donut} dropping in ${GOLDEN_RUSH_TELEGRAPH_TICKS / TICK_HZ}s!`
      : `CROWN DONUT! ${donut} is up for grabs!`;
  } else {
    li.textContent = e.type === 'power'
      ? treatLine(e, id)
      : trainLine(e, id) ?? crashLine(e, id, name, String(state.tick));
  }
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
    sub = `Most points in ${Math.round((ROUND_TICKS * TICK_MS) / 1000)}s wins`;
  } else if (state.phase === 'over') {
    title = !state.winner ? 'Nobody scored!' : state.winner.id === id ? 'YOU ARE' : `${state.winner.name} IS`;
    sub = state.winner ? SHOWS[(state.round ?? 0) % SHOWS.length] : 'Eat some snacks next time';
  } else if (me?.alive && ROUND_TICKS - state.timer < 70) {
    title = 'SSSLITHER!';
    quiet = true;
  } else if (me?.alive && state.goldenRush?.phase === 'telegraph') {
    title = 'GOLDEN RUSH!';
    quiet = true;
  } else if (me && !me.alive && me.respawn > 0) {
    title = `${me.joining ? 'Joining' : 'Back'} in ${Math.ceil((me.respawn * TICK_MS) / 1000)}…`;
    sub = me.joining ? 'Most points when the clock runs out wins' : 'You keep your points';
    quiet = true;
  } else if (!me?.alive) {
    title = me ? "You're out" : (state.seat === 'queue' ? 'In the queue' : 'Round starting');
    sub = state.seat === 'queue' ? 'You slither in when a seat opens' : 'You join the next round';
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
  const sorted = [...state.snakes].sort((a, b) => b.score - a.score);
  const shown = compact.matches ? sorted.slice(0, 3) : sorted.slice(0, 5);
  const mine = sorted.find((s) => s.id === id);
  if (mine && !shown.includes(mine)) shown.push(mine);
  const rows = shown
    .map((s) => ({
      label: `${state.crown === s.id ? '👑 ' : ''}${s.name}${s.id === id ? ' (you)' : ''}${s.slipstream > 0 ? ' 💨' : ''}`,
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
  padAim = null;
  padSteer = 0;
  view.setMode(mode);
  $('#camera').textContent = mode === 'fp' ? 'View: Chase' : 'View: Board';
  try { localStorage.setItem(CAMERA_KEY, mode); } catch {}
  const board = mode === 'board';
  $('#hint').textContent = touch
    ? (board ? 'Drag the way you want to go' : 'Hold left or right side to steer')
    : (board ? 'Arrows / WASD point the way · V camera' : 'A/D or ←/→ to steer · V camera');
}

function hideHint() {
  $('#hint').classList.add('gone');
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
    if (e.type === 'golden_rush') announce(e);
    if (e.type === 'power' || e.type === 'eat') {
      if (e.type === 'power') announce(e);
      if (e.id === id) audio.pickup(e.kind);
    }
    if (e.type === 'train_warn' || e.type === 'train_cut') announce(e);
    if (e.type === 'train_warn') audio.trainWarn();
    if (e.type === 'train_pass') audio.trainPass();
    if (e.type === 'train_cut') {
      audio.trainCut();
      view.trainCut(e.x, e.y);
    }
    if (e.type === 'death') {
      announce(e);
      if (e.id === id) {
        audio.crash();
        buzz(120);
        view.pulseShake(1);
      } else if (me?.alive) {
        const dx = (e.x ?? 0) - me.x;
        const dy = (e.y ?? 0) - me.y;
        if (dx * dx + dy * dy < 16) view.pulseShake(0.4);
      }
    }
  }
  const boosting = !!(me?.alive && (me.fast > 0 || me.slipstream > 0));
  audio.hum(me?.alive ? me.speed : 0, boosting);
  warnWall();
  $('#speedlines').hidden = !(boosting && camMode === 'fp');
}

function buzz(ms) {
  try { navigator.vibrate?.(ms); } catch {}
}

let warned = false;
function warnWall() {
  const danger = view.danger();
  $('#danger').style.opacity = danger.toFixed(2);
  if (danger > 0.5 && !warned) buzz(40);
  warned = danger > 0.5;
}

function applySnapshot(next) {
  const snap = {
    ...next,
    snakes: (next.snakes || []).map((s) => ({
      ...s, slipstream: s.slipstream ?? 0, segs: (s.segs || []).map((p) => [p[0], p[1]]),
    })),
    food: (next.food || []).map((f) => ({ ...f })),
    events: next.events || [],
    train: next.train ? { ...next.train } : null,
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
  if (input !== 0) hideHint();
  syncPlayers(state, players());
  step(state);
  onEvents();
  renderLive();
  renderBanner();
}

function sendSteer() {
  const value = currentSteer();
  if (value !== 0) hideHint();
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

const input = $('#name');
input.value = name;
input.addEventListener('change', () => {
  name = cleanName(input.value) || randomName;
  input.value = name;
  try { localStorage.setItem('snake-name', name); } catch {}
  net?.rename(name);
});
input.addEventListener('keydown', (e) => { if (e.key === 'Enter') input.blur(); });

$('#rules-steer').textContent = touch
  ? 'Drag your thumb the way you want to go. In chase view (☰ → View), hold the left or right side to turn.'
  : 'A / D or ← / → turn left and right. In board view (press V), arrows or WASD point the way you want to go.';
let savedCam = null;
try { savedCam = localStorage.getItem(CAMERA_KEY); } catch {}
setCamera(savedCam === 'fp' || savedCam === 'board' ? savedCam : touch ? 'board' : 'fp');

function placeChrome() {
  const mobile = compact.matches;
  if (mobile) $('#hud').append($('#who'), $('#status'));
  else {
    $('header').append($('#status'));
    $('#you').append($('#who'));
    document.body.classList.remove('menu-open');
  }
  renderLive();
}
compact.addEventListener('change', placeChrome);
placeChrome();
$('#menu-toggle').addEventListener('click', () => document.body.classList.toggle('menu-open'));
$('#hud').addEventListener('click', (e) => {
  if (e.target.closest('button') && compact.matches) document.body.classList.remove('menu-open');
});
function closeRules() {
  if (!$('#rules').open) return;
  $('#rules').close();
  try { localStorage.setItem(RULES_KEY, '1'); } catch {}
}
$('#rules-go').addEventListener('click', closeRules);
$('#rules').addEventListener('cancel', () => { try { localStorage.setItem(RULES_KEY, '1'); } catch {} });
$('#help').addEventListener('click', () => $('#rules').showModal());

$('#camera').addEventListener('click', () => setCamera(camMode === 'fp' ? 'board' : 'fp'));
$('#mute').addEventListener('click', () => {
  audio.unlock();
  $('#mute').textContent = audio.toggle() ? 'Muted' : 'Sound on';
});
$('#tune-toggle').addEventListener('click', () => {
  $('#tune').hidden = !$('#tune').hidden;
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
  if ($('#share')?.open || $('#rules')?.open || e.target === input || e.target.closest?.('#tune, input, textarea, select, dialog')) return;
  audio.unlock();
  if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') { keys.left = true; e.preventDefault(); }
  if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') { keys.right = true; e.preventDefault(); }
  if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') { keys.up = true; e.preventDefault(); }
  if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') { keys.down = true; e.preventDefault(); }
  if (e.key === 'v' || e.key === 'V') setCamera(camMode === 'fp' ? 'board' : 'fp');
});
addEventListener('keyup', (e) => {
  if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') keys.left = false;
  if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') keys.right = false;
  if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') keys.up = false;
  if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') keys.down = false;
});

const pad = createSteerPad((v) => { padSteer = v; if (v) hideHint(); });
const board = $('main');
const stick = { on: false, x: 0, y: 0 };
function moveStick(x, y) {
  const dx = x - stick.x;
  const dy = y - stick.y;
  const far = Math.hypot(dx, dy) > 14;
  padAim = far ? Math.atan2(dy, dx) : null;
  if (far) hideHint();
  const r = Math.min(36, Math.hypot(dx, dy));
  const a = Math.atan2(dy, dx);
  $('#stick').style.setProperty('--kx', `${far ? Math.cos(a) * r : 0}px`);
  $('#stick').style.setProperty('--ky', `${far ? Math.sin(a) * r : 0}px`);
}
function endStick() {
  stick.on = false;
  padAim = null;
  $('#stick').hidden = true;
}
addEventListener('pointerdown', (e) => {
  if ($('#share')?.open || $('#rules')?.open || e.target.closest('button, input, form, label, dialog, #hud')) return;
  if (document.body.classList.contains('menu-open')) {
    document.body.classList.remove('menu-open');
    return;
  }
  audio.unlock();
  if (!e.isPrimary) return;
  if (camMode === 'board') {
    Object.assign(stick, { on: true, x: e.clientX, y: e.clientY });
    const el = $('#stick');
    el.style.left = `${e.clientX}px`;
    el.style.top = `${e.clientY}px`;
    el.hidden = e.pointerType === 'mouse';
    moveStick(e.clientX, e.clientY);
  } else pad.start(e.clientX, e.clientY, innerWidth);
});
addEventListener('pointermove', (e) => {
  if ($('#share')?.open || !e.isPrimary) return;
  if (stick.on) moveStick(e.clientX, e.clientY);
  else pad.move(e.clientX, innerWidth);
});
addEventListener('pointerup', (e) => { if (e.isPrimary) { endStick(); pad.end(); } });
addEventListener('pointercancel', (e) => { if (e.isPrimary) { endStick(); pad.end(); } });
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
  lastSentSteer = 0;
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

let seen = false;
try { seen = !!localStorage.getItem(RULES_KEY); } catch {}
if (seen) startPlay();
else {
  $('#rules').addEventListener('close', startPlay, { once: true });
  $('#rules').showModal();
}
requestAnimationFrame(frame);
