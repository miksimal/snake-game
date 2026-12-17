import { Room } from 'colyseus';
import { advance, createState, turn } from '../shared/sim.js';
import { ArenaState, Food, Segment, Snake } from './schema.js';

const clean = (value) => {
  const name = String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, 14);
  return name || 'Noodle';
};

// One authoritative arena. Clients send a direction; the room is the only thing that moves snakes.
export class ArenaRoom extends Room {
  onCreate(options) {
    const key = String(options?.room || 'main').replace(/[^\w-]/g, '').slice(0, 24) || 'main';
    this.roomId = `v1-${key}`;
    this.maxClients = 6;
    this.patchRate = 1000 / 30;
    this.members = new Map();
    this.pending = new Map();
    this.sim = createState();
    this.setState(new ArenaState());
    this.setSimulationInterval((dt) => this.tick(dt), 1000 / 60);
    this.onMessage('input', (client, message) => {
      const dir = message?.dir;
      if (dir !== 0 && dir !== 1 && dir !== 2 && dir !== 3) return;
      this.pending.set(client.sessionId, dir);
      turn(this.sim, client.sessionId, dir);
      this.writeAim(client.sessionId);
    });
    this.onMessage('rename', (client, message) => {
      const name = clean(message?.name);
      const member = this.members.get(client.sessionId);
      if (member) member.name = name;
    });
  }

  onJoin(client, options) {
    this.members.set(client.sessionId, { id: client.sessionId, name: clean(options?.name) });
  }

  onLeave(client) {
    this.members.delete(client.sessionId);
  }

  writeAim(id) {
    const sim = this.sim.snakes.find((s) => s.id === id);
    const row = this.state.snakes.get(id);
    if (!sim || !row) return;
    row.aim = sim.q.length ? sim.q[sim.q.length - 1] : sim.d;
    row.steered = !!this.sim.manual[id];
  }

  tick(dt) {
    for (const [id, dir] of this.pending) turn(this.sim, id, dir);
    const events = advance(this.sim, [...this.members.values()], Math.min(dt, 250));
    this.mirror();
    if (events.length) this.broadcast('events', events);
  }

  mirror() {
    const sim = this.sim;
    const state = this.state;
    state.tick = sim.tick;
    state.phase = sim.phase;
    state.timer = sim.timer;
    state.round = sim.round;
    state.winnerId = sim.winner?.id ?? '';
    state.winnerName = sim.winner?.name ?? '';
    state.winnerC = sim.winner?.c ?? 0;
    state.crown = sim.crown ?? '';

    const seen = new Set();
    for (const snake of sim.snakes) {
      seen.add(snake.id);
      let row = state.snakes.get(snake.id);
      if (!row) {
        row = new Snake();
        row.id = snake.id;
        state.snakes.set(snake.id, row);
      }
      row.name = snake.name;
      row.c = snake.c;
      row.d = snake.d;
      row.aim = snake.q.length ? snake.q[snake.q.length - 1] : snake.d;
      row.alive = snake.alive;
      row.bot = snake.bot;
      row.steered = !!sim.manual[snake.id];
      row.score = snake.score;
      row.fast = snake.fast;
      row.ghost = snake.ghost;
      while (row.body.length > snake.b.length) row.body.pop();
      for (let i = 0; i < snake.b.length; i++) {
        let seg = row.body[i];
        if (!seg) {
          seg = new Segment();
          row.body.push(seg);
        }
        seg.x = snake.b[i][0];
        seg.y = snake.b[i][1];
      }
    }
    for (const id of [...state.snakes.keys()]) {
      if (!seen.has(id)) state.snakes.delete(id);
    }

    while (state.food.length > sim.food.length) state.food.pop();
    for (let i = 0; i < sim.food.length; i++) {
      let item = state.food[i];
      if (!item) {
        item = new Food();
        state.food.push(item);
      }
      item.x = sim.food[i][0];
      item.y = sim.food[i][1];
      item.kind = sim.food[i][2] || 0;
    }
  }
}
