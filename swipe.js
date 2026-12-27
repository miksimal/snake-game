// Analog steering for phones: drag left/right, or hold either side of the screen.
export function createSteerPad(onSteer) {
  let pointer = null;
  let originX = 0;
  let mode = null;

  function apply(x, width) {
    if (mode === 'hold') {
      onSteer(x < width / 2 ? -1 : 1);
      return;
    }
    const dx = x - originX;
    onSteer(Math.max(-1, Math.min(1, dx / 70)));
  }

  return {
    start(x, y, width) {
      pointer = true;
      originX = x;
      mode = Math.abs(x - width / 2) > width * 0.28 ? 'hold' : 'drag';
      apply(x, width);
    },
    move(x, width) {
      if (!pointer) return;
      if (mode === 'drag') {
        if (Math.abs(x - originX) <= 10) onSteer(0);
        else apply(x, width);
      } else if (mode === 'hold') apply(x, width);
    },
    end() {
      pointer = null;
      mode = null;
      onSteer(0);
    },
  };
}
