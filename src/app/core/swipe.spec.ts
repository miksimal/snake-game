import { describe, expect, it } from 'vitest';
import type { Direction } from './game';
import { createSwipe } from './swipe';

describe('createSwipe', () => {
  it('turns after a clear swipe and supports dragging into another turn', () => {
    const turns: Direction[] = [];
    const swipe = createSwipe((dir) => turns.push(dir));

    swipe.start(100, 100);
    swipe.move(100, 108);
    expect(turns).toEqual([]);

    swipe.move(100, 116);
    expect(turns).toEqual([2]);

    swipe.move(136, 116);
    expect(turns).toEqual([2, 1]);

    swipe.end();
    swipe.move(136, 160);
    expect(turns).toEqual([2, 1]);
  });

  it('does not guess from an ambiguous diagonal', () => {
    const turns: Direction[] = [];
    const swipe = createSwipe((dir) => turns.push(dir));

    swipe.start(100, 100);
    swipe.move(114, 114);
    expect(turns).toEqual([]);
  });
});
