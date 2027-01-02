// Procedural Web Audio. Unlocks on the first input and stays silent when muted
// or when the browser blocks autoplay.
import { DONUT, CHILLI, CROWN_DONUT } from './game.js';

export function createAudio() {
  let ctx = null;
  let master = null;
  let hum = null;
  let humGain = null;
  let muted = false;
  try { muted = localStorage.getItem('snake-mute') === '1'; } catch {}

  function ensure() {
    if (ctx) return ctx;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.22;
    master.connect(ctx.destination);
    return ctx;
  }

  async function unlock() {
    const audio = ensure();
    if (!audio) return;
    if (audio.state === 'suspended') {
      try { await audio.resume(); } catch {}
    }
    if (!hum) {
      hum = audio.createOscillator();
      hum.type = 'sawtooth';
      hum.frequency.value = 72;
      const filter = audio.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 420;
      humGain = audio.createGain();
      humGain.gain.value = 0;
      hum.connect(filter);
      filter.connect(humGain);
      humGain.connect(master);
      hum.start();
    }
  }

  function setMuted(next) {
    muted = next;
    try { localStorage.setItem('snake-mute', muted ? '1' : '0'); } catch {}
    if (master) master.gain.setTargetAtTime(muted ? 0 : 0.22, ctx.currentTime, 0.03);
  }

  function tone(freq, dur, type, gain, slide, delay = 0) {
    if (!ctx || muted) return;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    const at = ctx.currentTime + delay;
    osc.type = type;
    osc.frequency.setValueAtTime(freq, at);
    if (slide) osc.frequency.exponentialRampToValueAtTime(slide, at + dur);
    g.gain.setValueAtTime(gain, at);
    g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    osc.connect(g);
    g.connect(master);
    osc.start(at);
    osc.stop(at + dur + 0.02);
  }

  return {
    unlock,
    get muted() { return muted; },
    toggle() {
      setMuted(!muted);
      return muted;
    },
    hum(speed, boosting) {
      if (!hum || !ctx) return;
      const pitch = 68 + speed * 4.2 + (boosting ? 38 : 0);
      hum.frequency.setTargetAtTime(pitch, ctx.currentTime, 0.08);
      humGain.gain.setTargetAtTime(speed > 0.4 ? (boosting ? 0.07 : 0.035) : 0, ctx.currentTime, 0.1);
    },
    pickup(kind) {
      if (kind === CROWN_DONUT) {
        [659, 831, 988, 1319].forEach((freq, i) => tone(freq, 0.24, 'triangle', 0.16, null, i * 0.065));
      } else if (kind === DONUT) {
        tone(660, 0.18, 'triangle', 0.18, 990);
        tone(880, 0.22, 'sine', 0.1, 1320);
      } else if (kind === CHILLI) {
        tone(220, 0.2, 'sawtooth', 0.12, 520);
      } else {
        tone(540, 0.1, 'triangle', 0.12, 760);
      }
    },
    crash() {
      tone(140, 0.35, 'sawtooth', 0.2, 40);
      tone(90, 0.4, 'square', 0.08, 30);
    },
    trainWarn() {
      tone(659.25, 0.3, 'sine', 0.11);
      tone(880, 0.34, 'triangle', 0.09, null, 0.17);
      tone(987.77, 0.38, 'sine', 0.1, null, 0.34);
    },
    trainPass() {
      tone(185, 0.68, 'triangle', 0.17, 54);
      tone(332, 0.84, 'sawtooth', 0.055, 94, 0.15);
    },
    trainCut() {
      tone(1320, 0.18, 'triangle', 0.14, 235);
    },
  };
}
