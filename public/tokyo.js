export const TRAIN_FIRST_TICKS = 360;
export const TRAIN_INTERVAL_TICKS = 900;
export const TRAIN_WARN_TICKS = 150;
export const TRAIN_LEN = 7;
export const TRAIN_HALF_WIDTH = 1.15;
export const TRAIN_SPEED = 28;
export const SLIPSTREAM_TICKS = 90;
export const SLIPSTREAM_MULT = 1.45;
export const TRAIN_FOOD_CAP = 60;

export function createTrain(size) {
  return { phase: 'idle', timer: TRAIN_FIRST_TICKS, dir: 1, x: -TRAIN_LEN, y: size / 2 };
}

export function advanceTrain(train, size, dt, events) {
  const travel = Math.ceil((size + 2 * TRAIN_LEN) / (TRAIN_SPEED * dt));
  if (train.phase === 'passing') {
    train.x += train.dir * TRAIN_SPEED * dt;
    if (--train.timer > 0) return;
    train.phase = 'idle';
    train.timer = TRAIN_INTERVAL_TICKS - TRAIN_WARN_TICKS - travel;
    train.dir *= -1;
    return;
  }
  if (--train.timer > 0) return;
  if (train.phase === 'idle') {
    train.phase = 'telegraph';
    train.timer = TRAIN_WARN_TICKS;
    train.x = train.dir > 0 ? -TRAIN_LEN : size + TRAIN_LEN;
    events.push({ type: 'train_warn', dir: train.dir, y: train.y });
  } else {
    train.phase = 'passing';
    train.timer = travel;
    events.push({ type: 'train_pass', dir: train.dir, y: train.y });
  }
}

export function alongsideTrain(train, x, y, heading) {
  const gap = Math.abs(y - train.y);
  const behind = (train.x - x) * train.dir;
  return gap >= TRAIN_HALF_WIDTH && gap <= 4 && behind >= -3 && behind <= TRAIN_LEN + 3
    && Math.cos(heading) * train.dir > 0.35;
}

export function hitsTrain(train, x, y, nose = train.x) {
  const behind = (nose - x) * train.dir;
  return behind >= 0 && behind <= TRAIN_LEN && Math.abs(y - train.y) < TRAIN_HALF_WIDTH;
}
