import { TICK_MS, DIRS, wrapDelta } from '../shared/sim.js';
import { createSession } from './session.js';
import { COLORS, createView } from './view.js';
import { SUPABASE_URL, SUPABASE_KEY } from '../../../config.js';
import { createClient } from '@supabase/supabase-js';

const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);
const $ = (id) => document.querySelector(id);
const ANIMALS = ['Cobra', 'Mamba', 'Viper', 'Python', 'Adder', 'Boa', 'Krait', 'Racer'];
const cleanName = (value) => value.trim().slice(0, 14);
let saved = '';
try { saved = cleanName(localStorage.getItem('snake-name') ?? ''); } catch { /* private mode */ }
let name = saved || `${ANIMALS[Math.floor(Math.random() * ANIMALS.length)]}-${Math.floor(10 + Math.random() * 90)}`;

const boot = $('#boot');
const nameInput = $('#name');
const introWho = $('#intro-who');
nameInput.value = name;
introWho.textContent = name;
const status = { mode: 'solo', detail: 'Solo arena' };
let savedRound = -1;
let armed = false;
let hintUsed = false;

function wrapMap(a, b) {
  return wrapDelta(a, b);
}

function drawMap(snap, id, predicted) {
  const canvas = $('#map');
  const ctx = canvas.getContext('2d');
  const size = canvas.width;
  ctx.clearRect(0, 0, size, size);
  ctx.fillStyle = 'rgba(8, 12, 24, 0.72)';
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, size / 2 - 2, 0, Math.PI * 2);
  ctx.fill();
  const me = snap.snakes.find((s) => s.id === id && s.b.length);
  const head = me?.b[0] ?? snap.snakes.find((s) => s.alive && s.b.length)?.b[0];
  if (!head) return;
  const scale = (size * 0.42) / 15;
  const project = (x, y) => [size / 2 + wrapMap(x, head[0]) * scale, size / 2 + wrapMap(y, head[1]) * scale];
  for (const [x, y, kind] of snap.food) {
    const [px, py] = project(x, y);
    ctx.fillStyle = kind === 1 ? '#ffd76a' : kind === 2 ? '#ff4d3a' : kind === 3 ? '#c7d2fe' : '#94a3b8';
    ctx.beginPath();
    ctx.arc(px, py, kind ? 3.2 : 2, 0, Math.PI * 2);
    ctx.fill();
  }
  for (const snake of snap.snakes) {
    if (!snake.alive || !snake.b.length) continue;
    ctx.strokeStyle = COLORS[snake.c % COLORS.length];
    ctx.lineWidth = snake.id === id ? 3 : 1.6;
    ctx.beginPath();
    snake.b.forEach(([x, y], index) => {
      const [px, py] = project(x, y);
      if (index) ctx.lineTo(px, py);
      else ctx.moveTo(px, py);
    });
    ctx.stroke();
  }
  const aim = predicted ?? me?.aim ?? me?.d ?? 0;
  const [dx, dy] = DIRS[aim] ?? [0, -1];
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(size / 2, size / 2);
  ctx.lineTo(size / 2 + dx * 18, size / 2 + dy * 18);
  ctx.stroke();
}

function list(el, rows) {
  el.replaceChildren(...rows.map(({ label, value, color, me, out }) => {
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

let hudKey = '';
let liveKey = '';

function renderHud(sample, id) {
  const snap = sample.cur;
  const me = snap.snakes.find((s) => s.id === id);
  const seconds = Math.ceil((snap.timer * TICK_MS) / 1000);
  const banner = $('#banner');
  let title = '';
  let sub = '';
  if (snap.phase === 'countdown') {
    title = 'Get ready';
    sub = String(seconds);
  } else if (snap.phase === 'over') {
    title = !snap.winner ? 'Everybody bonked' : snap.winner.id === id ? 'You wear the crown' : `${snap.winner.name} wears the crown`;
    sub = snap.winner ? 'Round over' : 'No noodle survived';
  } else if (!me?.alive) {
    title = me ? 'Cut off' : 'Round in progress';
    sub = "You're in the next one";
  }
  const steerOk = snap.phase === 'playing' && !!me?.alive;
  const clockText = snap.phase === 'playing' ? `${seconds}s` : '';
  const key = `${snap.phase}|${title}|${sub}|${clockText}|${steerOk}|${status.detail}|${hintUsed}`;
  if (key !== hudKey) {
    hudKey = key;
    banner.hidden = !title;
    banner.classList.toggle('quiet', snap.phase === 'playing');
    banner.classList.toggle('ready', snap.phase === 'countdown');
    banner.querySelector('strong').textContent = title;
    banner.querySelector('span').textContent = sub;
    $('#clock').textContent = clockText;
    $('#alltime').hidden = snap.phase !== 'over';
    $('#turns').classList.toggle('on', steerOk);
    $('#mode').textContent = status.detail;
    if (!hintUsed) $('#hint').hidden = snap.phase !== 'playing' || !me?.alive;
  }
  const rows = [...snap.snakes].sort((a, b) => b.score - a.score).slice(0, 6).map((s) => ({
    label: `${snap.crown === s.id ? '👑 ' : ''}${s.name}${s.id === id ? ' (you)' : ''}`,
    value: s.score,
    color: COLORS[s.c % COLORS.length],
    me: s.id === id,
    out: !s.alive,
  }));
  const nextLive = rows.map((row) => `${row.label}:${row.value}:${row.out}`).join('|');
  if (nextLive !== liveKey) {
    liveKey = nextLive;
    list($('#live'), rows);
  }
  drawMap(snap, id, sample.predictedAim);
}

function announce(event, id) {
  const who = event.id === id ? 'You' : event.name;
  let text = '';
  if (event.type === 'power' && event.kind === 1) text = `${who} bagged a golden donut +5`;
  if (event.type === 'power' && event.kind === 2) text = `${who} ate a chilli — speed boost`;
  if (event.type === 'power' && event.kind === 3) text = `${who} went ghost`;
  if (event.type === 'death') {
    const verb = event.id === id ? 'were' : 'was';
    text = event.by ? `${who} ${verb} cut off by ${event.by}` : (event.id === id ? 'You cut yourself off' : `${who} cut themselves off`);
  }
  if (!text) return;
  const line = document.createElement('div');
  line.textContent = text;
  $('#feed').prepend(line);
  while ($('#feed').children.length > 3) $('#feed').lastChild.remove();
  setTimeout(() => line.remove(), 3500);
}

async function loadBest() {
  const { data, error } = await supabase.from('v1_scores').select('name, score').order('score', { ascending: false }).limit(5);
  if (error) return;
  const rows = data.map((row) => ({ label: row.name, value: row.score, me: row.name === name }));
  list($('#best'), rows);
  list($('#best-over'), rows);
}

async function saveScore(score, round) {
  if (savedRound === round || score <= 0) return;
  savedRound = round;
  const { error } = await supabase.from('v1_scores').insert({ name, score: Math.min(2000, score) });
  if (!error) loadBest();
}

const session = createSession({
  id: crypto.randomUUID(),
  getName: () => name,
  onStatus(next) {
    status.mode = next.mode;
    status.detail = next.detail;
    $('#mode').textContent = next.detail;
  },
  onEvents(events, board) {
    const snap = board();
    const me = snap?.snakes.find((s) => s.id === session.id);
    for (const event of events) {
      announce(event, session.id);
      if (event.type === 'death' && event.id === session.id) {
        $('#flash').classList.add('on');
        setTimeout(() => $('#flash').classList.remove('on'), 180);
        if (me?.steered && event.score > 0) saveScore(event.score, snap.round);
      }
      if (event.type === 'end' && me?.alive && me.steered && me.score > 0) saveScore(me.score, snap.round);
    }
  },
});

function commitName() {
  name = cleanName(nameInput.value) || name;
  nameInput.value = name;
  introWho.textContent = name;
  try { localStorage.setItem('snake-name', name); } catch { /* ignore */ }
  session.rename();
}
nameInput.addEventListener('input', () => { introWho.textContent = cleanName(nameInput.value) || name; });
nameInput.addEventListener('change', commitName);
nameInput.addEventListener('keydown', (event) => { if (event.key === 'Enter') { commitName(); nameInput.blur(); } });
$('#rename').addEventListener('click', () => { nameInput.focus(); nameInput.select(); });

function steer(delta) {
  if (!armed) return;
  hintUsed = true;
  $('#hint').hidden = true;
  session.steer(delta);
}

$('#left').addEventListener('click', () => steer(-1));
$('#right').addEventListener('click', () => steer(1));

const keys = { ArrowLeft: -1, ArrowRight: 1, a: -1, d: 1, q: -1, e: 1 };
addEventListener('keydown', (event) => {
  if (event.target === nameInput || event.repeat || !(event.key in keys)) return;
  event.preventDefault();
  steer(keys[event.key]);
});

let anchor = null;
function swipe(x, y, fresh) {
  if (!anchor) return;
  const dx = x - anchor[0];
  const dy = y - anchor[1];
  if (Math.abs(dx) < (fresh ? 16 : 26) || Math.abs(dx) < Math.abs(dy)) return false;
  anchor = [x, y];
  steer(dx > 0 ? 1 : -1);
  return true;
}
addEventListener('pointerdown', (event) => {
  if (event.target.closest('button, input, a')) return;
  anchor = [event.clientX, event.clientY];
  nameInput.blur();
});
addEventListener('pointermove', (event) => { swipe(event.clientX, event.clientY, anchor && anchor.fresh !== false); if (anchor) anchor.fresh = false; });
addEventListener('pointerup', () => { anchor = null; });
addEventListener('pointercancel', () => { anchor = null; });
addEventListener('contextmenu', (event) => { if (event.target !== nameInput) event.preventDefault(); });

async function bootGame() {
  const view = await createView($('#view'), $('#labels'));
  const techLine = () => [view.backend, view.gi !== 'IBL' ? view.gi : '', view.ibl ? 'IBL' : ''].filter(Boolean).join(' · ');
  $('#tech').textContent = techLine();
  session.start();
  loadBest();
  setInterval(loadBest, 15000);

  const enter = $('#enter');
  let warmupDone = false;
  let introDone = false;
  const refreshEnter = () => {
    enter.disabled = !(warmupDone && introDone);
    enter.textContent = enter.disabled ? 'Warming up…' : 'Enter arena';
  };
  setTimeout(() => {
    introDone = true;
    refreshEnter();
  }, 2200);
  try {
    await view.warmup();
  } catch (error) {
    console.warn(error);
  }
  warmupDone = true;
  refreshEnter();
  enter.addEventListener('click', () => {
    commitName();
    $('#intro').hidden = true;
    $('#hud').hidden = false;
    armed = true;
  });

  let last = performance.now();
  let sample = null;
  // The rules run on a clock, so a heavy frame does not freeze the round.
  setInterval(() => {
    if (!armed) return;
    const now = performance.now();
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (dt <= 0) return;
    sample = session.frame(dt);
  }, 16);
  let frames = 0;
  let slow = 0;
  let dropped = false;
  let previous = 0;
  await view.setLoop((now) => {
    if (!armed || typeof now !== 'number' || !sample?.cur) return;
    frames++;
    if (!view.mobile && previous && frames > 45 && !dropped) {
      slow = now - previous > 90 ? slow + 1 : 0;
      if (slow >= 5) {
        dropped = true;
        view.setQuality('low');
        $('#tech').textContent = techLine();
      }
    }
    previous = now;
    view.update({ ...sample, dt: 0.016, now, id: session.id });
    renderHud(sample, session.id);
  });
}

bootGame().catch((error) => {
  console.error(error);
  boot.hidden = false;
  boot.textContent = 'The arena could not start. Try a current Chrome or Edge, or add ?gl=1';
});
