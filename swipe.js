// Steering by swipe, including keeping a finger down and dragging from turn to turn.
const FIRST = 12; // pixels for the first turn of a touch
const NEXT = 18; // a little more after that, so a wobble is not a turn

export function createSwipe(onTurn) {
  let anchor = null;
  let heading = null;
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
      const dir = ax > ay ? (dx > 0 ? 1 : 3) : (dy > 0 ? 2 : 0);
      // Still going the same way: drag the anchor along so the next turn is measured from here.
      if (dir === heading) {
        anchor = [x, y];
        return;
      }
      // Wait for a clear direction rather than guessing from a diagonal.
      if (Math.max(ax, ay) < (heading === null ? FIRST : NEXT) || Math.max(ax, ay) < 1.2 * Math.min(ax, ay)) return;
      heading = dir;
      anchor = [x, y];
      onTurn(dir);
    },
    end() {
      anchor = null;
    },
  };
}
