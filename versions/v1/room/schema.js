import { schema, t } from '@colyseus/schema';

export const Segment = schema({
  x: t.int8().default(0),
  y: t.int8().default(0),
}, 'Segment');

export const Snake = schema({
  id: t.string().default(''),
  name: t.string().default(''),
  c: t.uint8().default(0),
  d: t.uint8().default(0),
  aim: t.uint8().default(0),
  alive: t.boolean().default(true),
  bot: t.boolean().default(false),
  steered: t.boolean().default(false),
  score: t.int16().default(0),
  fast: t.uint16().default(0),
  ghost: t.uint16().default(0),
  body: t.array(Segment),
}, 'Snake');

export const Food = schema({
  x: t.int8().default(0),
  y: t.int8().default(0),
  kind: t.uint8().default(0),
}, 'Food');

export const ArenaState = schema({
  tick: t.uint32().default(0),
  phase: t.string().default('countdown'),
  timer: t.uint16().default(0),
  round: t.uint16().default(0),
  winnerId: t.string().default(''),
  winnerName: t.string().default(''),
  winnerC: t.uint8().default(0),
  crown: t.string().default(''),
  snakes: t.map(Snake),
  food: t.array(Food),
}, 'ArenaState');
