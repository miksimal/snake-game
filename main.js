import { joinArena, supabase } from './net.js';
import { createRenderer, COLORS } from './render.js';
import { TICK_MS, ROUND_TICKS } from './game.js';
import { createSwipe } from './swipe.js';
import { crashLine, treatLine, SHOWS } from './words.js';

const ANIMALS = ['Cobra', 'Mamba', 'Viper', 'Python', 'Adder', 'Boa', 'Krait', 'Racer'];

const id = crypto.randomUUID();
const randomName = `${ANIMALS[Math.floor(Math.random() * ANIMALS.length)]}-${Math.floor(10 + Math.random() * 90)}`;
const cleanName = (v) => v.trim().slice(0, 14);
let saved = '';
try { saved = cleanName(localStorage.getItem('snake-name') ?? ''); } catch {}
let name = saved || randomName;
const params = new URLSearchParams(location.search);
const room = params.get('room') || 'main';
// For testing the queue: ?room=test&seats=1. Ignored in the main arena.
const seats = room !== 'main' && Number(params.get('seats')) || undefined;

const $ = (s) => document.querySelector(s);
const view = createRenderer($('#board'), $('#labels'), id);
let cur = null;

function announce(e) {
  const li = document.createElement('div');
  li.textContent = e.type === 'power' ? treatLine(e, id) : crashLine(e, id, name, cur.tick);
  $('#feed').prepend(li);
  while ($('#feed').children.length > 3) $('#feed').lastChild.remove();
  setTimeout(() => li.remove(), 3500);
}

let practising = false;

function onState(state, practice) {
  practising = practice;
  const copy = structuredClone(state);
  cur = copy;
  view.update(copy);
  renderLive();
  renderBanner();
  // Each player saves their own score: on crashing, or when the round ends if still alive.
  const me = copy.snakes.find((s) => s.id === id);
  for (const e of copy.events) {
    if (e.type === 'power') announce(e);
    if (e.type === 'death') {
      announce(e);
      if (e.id === id && e.score > 0) saveScore(e.score);
    }
    if (e.type === 'end' && me?.alive && me.score > 0) saveScore(me.score);
  }
}

function renderBanner() {
  const me = cur.snakes.find((s) => s.id === id);
  const seconds = Math.ceil((cur.timer * TICK_MS) / 1000);
  let title = '';
  let sub = '';
  let quiet = false; // sits at the top so the game stays visible
  if (cur.phase === 'countdown') {
    title = seconds;
    sub = 'Last noodle standing wins';
  } else if (cur.phase === 'over') {
    title = !cur.winner ? 'Everybody bonked!' : cur.winner.id === id ? 'YOU ARE' : `${cur.winner.name} IS`;
    sub = cur.winner ? SHOWS[(cur.round ?? 0) % SHOWS.length] : 'No noodle survived';
  } else if (me?.alive && ROUND_TICKS - cur.timer < 8) {
    title = 'SSSLITHER!';
  } else if (!me?.alive) {
    title = me ? "You're out" : 'Round in progress';
    sub = "You're in the next one";
    quiet = true;
  }
  const el = $('#banner');
  el.hidden = !title;
  el.classList.toggle('quiet', quiet);
  el.classList.toggle('win', cur.phase === 'over' && !!cur.winner);
  $('#feed').hidden = cur.phase === 'over';
  el.children[0].textContent = title;
  el.children[1].textContent = sub;
  $('#clock').textContent = cur.phase === 'playing' ? `${seconds}s` : '';
}

let status = { players: 1 };
function renderStatus() {
  const { players, host, queue, error } = status;
  $('#status').textContent = error ? 'reconnecting…' : `${players} online${host ? ' · hosting' : ''}`;
  $('#queue').hidden = !queue;
  if (queue) {
    $('#queue strong').textContent = `🐍 The snake pit is full! You're #${queue} in the slither queue`;
  }
}

const arena = joinArena({
  room, id, name, onState, seats,
  onStatus(next) {
    status = next;
    renderStatus();
  },
});

const input = $('#name');
input.value = name;
input.addEventListener('change', () => {
  name = cleanName(input.value) || randomName;
  input.value = name;
  try { localStorage.setItem('snake-name', name); } catch {}
  arena.rename(name);
});
input.addEventListener('keydown', (e) => { if (e.key === 'Enter') input.blur(); });
$('main').addEventListener('pointerdown', () => input.blur());

function renderList(el, rows) {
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

function renderLive() {
  renderList($('#live'), [...cur.snakes]
    .sort((a, b) => b.score - a.score)
    .slice(0, 5)
    .map((s) => ({ label: `${cur.crown === s.id ? '👑 ' : ''}${s.name}${s.id === id ? ' (you)' : ''}`, value: s.score, color: COLORS[s.c % 8], me: s.id === id, out: !s.alive })));
}

async function loadBest() {
  const { data, error } = await supabase
    .from('snake_scores').select('name, score').order('score', { ascending: false }).limit(5);
  if (error) return console.error(error);
  renderList($('#best'), data.map((r) => ({ label: r.name, value: r.score, me: r.name === name })));
}

async function saveScore(score) {
  if (practising) return; // bot practice does not count
  if (!cur.manual[id]) return; // autopilot runs do not count
  const { error } = await supabase.from('snake_scores').insert({ name, score });
  if (error) console.error(error);
  else loadBest();
}

loadBest();
setInterval(loadBest, 15000);

// Input: arrows / WASD on desktop, swipe anywhere on phones.
function send(dir) {
  $('#hint').hidden = true;
  arena.turn(dir);
}

const KEYS = { ArrowUp: 0, ArrowRight: 1, ArrowDown: 2, ArrowLeft: 3, w: 0, d: 1, s: 2, a: 3 };
addEventListener('keydown', (e) => {
  if (e.target !== input && e.key in KEYS) {
    e.preventDefault();
    send(KEYS[e.key]);
  }
});

const swipe = createSwipe(send);
addEventListener('pointerdown', (e) => { if (e.isPrimary) swipe.start(e.clientX, e.clientY); });
addEventListener('pointermove', (e) => { if (e.isPrimary) swipe.move(e.clientX, e.clientY); });
addEventListener('pointerup', (e) => { if (e.isPrimary) swipe.end(); });
addEventListener('pointercancel', (e) => { if (e.isPrimary) swipe.end(); });
// Stops a held finger from opening the long-press menu mid-game.
addEventListener('contextmenu', (e) => { if (e.target !== input) e.preventDefault(); });
