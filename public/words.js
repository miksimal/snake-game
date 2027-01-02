// Silly lines. Picked from the event itself, so every screen shows the same one.
const KNOTS = ['got in a terrible knot', 'turned into spaghetti', 'snacked on the wrong tail', 'forgot which end was which'];
const WALLS = ['hugged the wall', 'kissed the fence', 'tried to leave the arena'];
const BONKS = ['bonked into', 'got noodled by', 'booped the wrong snoot:', 'became lunch for'];

export const SHOWS = ['THE SUPREME NOODLE 👑', 'A NOODLE IN SPAAACE 🚀', 'THE DISCO NOODLE 🌮'];

const TREAT_LINES = {
  1: 'bagged the golden donut 🍩 +5',
  2: 'ate a chilli 🌶️ zoooom',
  3: 'bagged the CROWN DONUT 👑🍩 +10!',
};

export const treatLine = (e, myId) => `${e.id === myId ? 'You' : e.name} ${TREAT_LINES[e.kind]}`;

export function trainLine(e, myId) {
  if (e.type === 'train_warn') return '🚄 Shinkansen incoming!';
  if (e.type === 'train_cut') return `🚄 Shinkansen sliced ${e.id === myId ? 'your' : `${e.name}’s`} tail into apples!`;
  if (e.hazard === 'train') return e.id === myId ? '🚄 The Shinkansen hit you!' : `🚄 The Shinkansen hit ${e.name}!`;
  return null;
}

const pick = (list, seed) => list[[...seed].reduce((n, ch) => n + ch.charCodeAt(0), 0) % list.length];

export function crashLine(e, myId, myName, tick) {
  const who = e.id === myId ? 'You' : e.name;
  const seed = `${e.name}${tick}`;
  if (e.bounty && e.by) return `${who} lost the crown to ${e.by === myName ? 'you' : e.by} 👑 +10!`;
  if (e.wall) return `${who} ${pick(WALLS, seed)}`;
  if (!e.by) return `${who} ${pick(KNOTS, seed)}`;
  return `${who} ${pick(BONKS, seed)} ${e.by === myName ? 'you' : e.by}`;
}
