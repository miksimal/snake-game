import { describe, expect, it } from 'vitest';
import { COUNTDOWN_TICKS, createState, SIZE, step, syncPlayers, turn } from './game';

describe('game simulation', () => {
  it('runs rounds, admits late joiners in the next round, and applies treats', () => {
    const state = createState();
    const players = [{ id: 'a', name: 'A' }];
    const tick = () => {
      syncPlayers(state, players);
      step(state);
    };

    tick();
    expect(state.snakes.length).toBe(4);
    for (let i = 1; i < COUNTDOWN_TICKS; i++) tick();
    expect(state.phase).toBe('playing');

    players.push({ id: 'b', name: 'B' });
    tick();
    expect(state.snakes.some((s) => s.id === 'b')).toBe(false);

    let rounds = 0;
    const treats = new Set<number>();
    for (let i = 0; i < 5000; i++) {
      tick();
      if (state.events.some((e) => e.type === 'end')) rounds++;
      for (const event of state.events) if (event.type === 'power') treats.add(event.kind);
      const alive = state.snakes.filter((s) => s.alive);
      if (state.phase === 'playing' && alive.some((s) => s.score > 0)) {
        const king = alive.find((s) => s.id === state.crown);
        expect(king).toBeTruthy();
        expect(alive.every((s) => s.score <= (king?.score ?? 0))).toBe(true);
      }
      for (const snake of state.snakes) {
        for (const [x, y] of snake.b) {
          expect(x).toBeGreaterThanOrEqual(0);
          expect(x).toBeLessThan(SIZE);
          expect(y).toBeGreaterThanOrEqual(0);
          expect(y).toBeLessThan(SIZE);
        }
      }
    }
    expect(rounds).toBeGreaterThan(5);

    while (state.phase !== 'countdown') tick();
    tick();
    expect(state.snakes.some((s) => s.id === 'b')).toBe(true);

    const me = state.snakes.find((s) => s.id === 'a');
    expect(me).toBeTruthy();
    turn(state, 'a', ((me!.d + 2) % 4) as 0 | 1 | 2 | 3);
    expect(me!.q.length).toBe(0);
    expect(treats.size).toBe(3);
  });
});
