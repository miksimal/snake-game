// Silly lines. Picked from the event itself, so every screen shows the same one.
const KNOTS = ['got in a terrible knot', 'turned into spaghetti', 'snacked on the wrong tail', 'forgot which end was which'];
const BONKS = ['bonked into', 'got noodled by', 'booped the wrong snoot:', 'became lunch for'];

const pick = (list, seed) => list[[...seed].reduce((n, ch) => n + ch.charCodeAt(0), 0) % list.length];

export function crashLine(e, myId, myName, tick) {
  const who = e.id === myId ? 'You' : e.name;
  const seed = `${e.name}${tick}`;
  if (!e.by) return `${who} ${pick(KNOTS, seed)}`;
  return `${who} ${pick(BONKS, seed)} ${e.by === myName ? 'you' : e.by}`;
}
