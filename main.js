import { joinArena, supabase } from './net.js';
import { SIZE, TICK_MS } from './game.js';

const COLORS = ['#4ade80', '#38bdf8', '#facc15', '#c084fc', '#fb923c', '#f472b6', '#2dd4bf', '#f87171'];
const ANIMALS = ['Cobra', 'Mamba', 'Viper', 'Python', 'Adder', 'Boa', 'Krait', 'Racer'];

const id = crypto.randomUUID();
const name = `${ANIMALS[Math.floor(Math.random() * ANIMALS.length)]}-${Math.floor(10 + Math.random() * 90)}`;
const room = new URLSearchParams(location.search).get('room') || 'main';

const $ = (s) => document.querySelector(s);
const canvas = $('#board');
const ctx = canvas.getContext('2d');

let prev = null;
let cur = null;
let curAt = 0;

function onState(state) {
  const copy = structuredClone(state);
  prev = cur;
  cur = copy;
  curAt = performance.now();
  renderLive();
  // Each player saves their own run when their snake dies.
  for (const e of copy.events) {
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

function draw(now) {
  requestAnimationFrame(draw);
  const px = Math.round(canvas.clientWidth * devicePixelRatio);
  if (canvas.width !== px) canvas.width = canvas.height = px;
  const c = canvas.width / SIZE;

  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  if (!cur) return;

  ctx.fillStyle = '#fb7185';
  for (const [x, y] of cur.food) {
    ctx.beginPath();
    ctx.arc((x + 0.5) * c, (y + 0.5) * c, c * (0.3 + 0.05 * Math.sin(now / 200 + x)), 0, 7);
    ctx.fill();
  }

  // Interpolate between the last two ticks so movement looks smooth.
  const t = Math.min(1, (now - curAt) / TICK_MS);
  const lerp = (a, b) => (Math.abs(a - b) > 1 ? b : a + (b - a) * t); // don't sweep across on wrap

  for (const s of cur.snakes) {
    if (!s.alive) continue;
    const old = prev?.snakes.find((o) => o.id === s.id && o.alive);
    const pts = s.b.map(([x, y], i) => {
      const from = old?.b[i] ?? old?.b[old.b.length - 1] ?? [x, y];
      return [(lerp(from[0], x) + 0.5) * c, (lerp(from[1], y) + 0.5) * c];
    });
    const color = COLORS[s.c % 8];
    ctx.fillStyle = color;
    ctx.shadowColor = color;
    ctx.shadowBlur = s.id === id ? c : 0;
    pts.forEach(([x, y], i) => {
      ctx.beginPath();
      ctx.arc(x, y, c * (i === 0 ? 0.55 : 0.46), 0, 7);
      ctx.fill();
    });
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#e2e8f0';
    ctx.font = `600 ${c * 0.9}px system-ui`;
    ctx.textAlign = 'center';
    ctx.fillText(s.id === id ? 'YOU' : s.name, pts[0][0], pts[0][1] - c * 0.8);
  }
}
requestAnimationFrame(draw);
