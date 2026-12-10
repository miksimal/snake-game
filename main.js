import { joinArena, supabase } from './net.js';
import { createRenderer, COLORS } from './render.js';

const ANIMALS = ['Cobra', 'Mamba', 'Viper', 'Python', 'Adder', 'Boa', 'Krait', 'Racer'];

const id = crypto.randomUUID();
const name = `${ANIMALS[Math.floor(Math.random() * ANIMALS.length)]}-${Math.floor(10 + Math.random() * 90)}`;
const room = new URLSearchParams(location.search).get('room') || 'main';

const $ = (s) => document.querySelector(s);
const view = createRenderer($('#board'), $('#labels'), id);
let cur = null;

function announce(e) {
  const li = document.createElement('div');
  const who = e.id === id ? 'You' : e.name;
  li.textContent = e.by ? `${e.id === id ? 'You' : e.name} crashed into ${e.by}` : `${who} crashed`;
  $('#feed').prepend(li);
  while ($('#feed').children.length > 3) $('#feed').lastChild.remove();
  setTimeout(() => li.remove(), 3500);
}

function onState(state) {
  const copy = structuredClone(state);
  cur = copy;
  view.update(copy);
  renderLive();
  // Each player saves their own run when their snake dies.
  for (const e of copy.events) {
    announce(e);
    if (e.type === 'death' && e.id === id && e.score > 0) saveScore(e.score);
  }
}

const arena = joinArena({
  room, id, name, onState,
  onStatus({ players, host, full, error }) {
    $('#status').textContent = error ? 'reconnecting…'
      : full ? `arena full, you're watching (${players} here)`
      : `${name} · ${players} online${host ? ' · hosting' : ''}`;
  },
});

function renderList(el, rows) {
  el.replaceChildren(...rows.map(({ label, value, color, me }) => {
    const li = document.createElement('li');
    const a = document.createElement('span');
    const b = document.createElement('span');
    a.textContent = label;
    b.textContent = value;
    if (color) a.style.color = color;
    if (me) li.className = 'me';
    li.append(a, b);
    return li;
  }));
}

function renderLive() {
  renderList($('#live'), [...cur.snakes]
    .sort((a, b) => b.score - a.score)
    .slice(0, 5)
    .map((s) => ({ label: s.id === id ? `${s.name} (you)` : s.name, value: s.score, color: COLORS[s.c % 8], me: s.id === id })));
}

async function loadBest() {
  const { data, error } = await supabase
    .from('snake_scores').select('name, score').order('score', { ascending: false }).limit(5);
  if (error) return console.error(error);
  renderList($('#best'), data.map((r) => ({ label: r.name, value: r.score, me: r.name === name })));
}

async function saveScore(score) {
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
  if (e.key in KEYS) {
    e.preventDefault();
    send(KEYS[e.key]);
  }
});

let touch = null;
addEventListener('pointerdown', (e) => { touch = [e.clientX, e.clientY]; });
addEventListener('pointerup', () => { touch = null; });
addEventListener('pointermove', (e) => {
  if (!touch) return;
  const dx = e.clientX - touch[0];
  const dy = e.clientY - touch[1];
  if (Math.max(Math.abs(dx), Math.abs(dy)) < 18) return;
  send(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 1 : 3) : (dy > 0 ? 2 : 0));
  touch = [e.clientX, e.clientY]; // allows chaining turns in one drag
});
