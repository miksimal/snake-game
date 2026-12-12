import type { GameEvent } from './game';

// Silly lines. Picked from the event itself, so every screen shows the same one.
const KNOTS = [
  'got in a terrible knot',
  'turned into spaghetti',
  'snacked on the wrong tail',
  'forgot which end was which',
];
const BONKS = ['bonked into', 'got noodled by', 'booped the wrong snoot:', 'became lunch for'];

export const SHOWS = ['THE SUPREME NOODLE 👑', 'A NOODLE IN SPAAACE 🚀', 'THE DISCO NOODLE 🌮'];

const TREAT_LINES: Record<number, string> = {
  1: 'bagged the golden donut 🍩 +5',
  2: 'ate a chilli 🌶️ zoooom',
  3: 'went spooky 👻 boo',
};

type PowerEvent = Extract<GameEvent, { type: 'power' }>;
type DeathEvent = Extract<GameEvent, { type: 'death' }>;

export const treatLine = (e: PowerEvent, myId: string) =>
  `${e.id === myId ? 'You' : e.name} ${TREAT_LINES[e.kind]}`;

const pick = (list: string[], seed: string) =>
  list[[...seed].reduce((n, ch) => n + ch.charCodeAt(0), 0) % list.length];

export function crashLine(e: DeathEvent, myId: string, myName: string, tick: number) {
  const who = e.id === myId ? 'You' : e.name;
  const seed = `${e.name}${tick}`;
  if (!e.by) return `${who} ${pick(KNOTS, seed)}`;
  return `${who} ${pick(BONKS, seed)} ${e.by === myName ? 'you' : e.by}`;
}
