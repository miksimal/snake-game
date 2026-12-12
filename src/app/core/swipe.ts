import type { Direction } from './game';

// Steering by swipe, including keeping a finger down and dragging from turn to turn.
const FIRST = 12;
const NEXT = 18;

export interface SwipeController {
  start(x: number, y: number): void;
  move(x: number, y: number): void;
  end(): void;
}

export function createSwipe(onTurn: (dir: Direction) => void): SwipeController {
  let anchor: [number, number] | null = null;
  let heading: Direction | null = null;

  return {
    start(x, y) {
      anchor = [x, y];
      heading = null;
    },
    move(x, y) {
      if (!anchor) return;
      const dx = x - anchor[0];
      const dy = y - anchor[1];
      const ax = Math.abs(dx);
      const ay = Math.abs(dy);
      if (!ax && !ay) return;
      const dir: Direction = ax > ay ? (dx > 0 ? 1 : 3) : dy > 0 ? 2 : 0;
      if (dir === heading) {
        anchor = [x, y];
        return;
      }
      if (
        Math.max(ax, ay) < (heading === null ? FIRST : NEXT) ||
        Math.max(ax, ay) < 1.2 * Math.min(ax, ay)
      )
        return;
      heading = dir;
      anchor = [x, y];
      onTurn(dir);
    },
    end() {
      anchor = null;
    },
  };
}
