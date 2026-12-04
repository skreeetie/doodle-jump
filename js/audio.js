// Все звуки синтезируются через WebAudio — никаких файлов.
let ctx = null;
let master = null;
let noiseBuf = null;
let on = true;

export function setSound(v) {
  on = v;
  if (master) master.gain.setValueAtTime(v ? 0.6 : 0, ctx.currentTime);
}

/** Должно вызываться из обработчика жеста пользователя. */
export function unlock() {
  try {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = on ? 0.6 : 0;
      master.connect(ctx.destination);
      noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    if (ctx.state !== 'running') ctx.resume();
  } catch { /* без звука */ }
}

const ok = () => ctx && on && ctx.state === 'running';

function tone(type, f0, f1, dur, vol = 0.2, delay = 0) {
  if (!ok()) return;
  const t = ctx.currentTime + delay;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f0, t);
  if (f1 && f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g);
  g.connect(master);
  o.start(t);
  o.stop(t + dur + 0.05);
}

function noise(dur, vol, freq, q = 1, type = 'bandpass', delay = 0, f1 = 0) {
  if (!ok()) return;
  const t = ctx.currentTime + delay;
  const src = ctx.createBufferSource();
  src.buffer = noiseBuf;
  const fl = ctx.createBiquadFilter();
  fl.type = type;
  fl.frequency.setValueAtTime(freq, t);
  if (f1) fl.frequency.exponentialRampToValueAtTime(f1, t + dur);
  fl.Q.value = q;
  const g = ctx.createGain();
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(fl);
  fl.connect(g);
  g.connect(master);
  src.start(t);
  src.stop(t + dur + 0.05);
}

export const sfx = {
  jump() { tone('sine', 320, 720, 0.13, 0.22); },
  spring() { tone('triangle', 180, 900, 0.3, 0.25); tone('sine', 360, 1200, 0.25, 0.1, 0.03); },
  tramp() { tone('triangle', 140, 1100, 0.45, 0.25); tone('square', 280, 700, 0.2, 0.05, 0.05); },
  crack() { noise(0.25, 0.5, 900, 0.8); tone('square', 200, 60, 0.2, 0.08); },
  vanish() { tone('sine', 900, 1800, 0.15, 0.1); },
  shoot() { tone('square', 880, 1760, 0.07, 0.07); },
  hitEnemy() { tone('square', 300, 150, 0.08, 0.1); },
  kill() { tone('sawtooth', 600, 80, 0.35, 0.14); noise(0.2, 0.25, 1500, 1); },
  stomp() { tone('sine', 200, 500, 0.12, 0.25); tone('square', 600, 100, 0.25, 0.07, 0.05); },
  hit() { tone('sawtooth', 400, 60, 0.5, 0.2); noise(0.3, 0.3, 600, 0.7); },
  fall() { tone('sine', 900, 120, 1.1, 0.2); },
  hole() { tone('sine', 600, 40, 1.0, 0.25); noise(1.0, 0.3, 2000, 0.5, 'lowpass', 0, 100); },
  pickup() { tone('sine', 660, 660, 0.08, 0.18); tone('sine', 990, 990, 0.12, 0.18, 0.08); },
  shield() { tone('triangle', 400, 1600, 0.4, 0.18); },
  boom() { noise(0.6, 0.7, 400, 0.6, 'lowpass', 0, 60); tone('sine', 120, 40, 0.5, 0.3); },
  record() { [523, 659, 784, 1047].forEach((f, i) => tone('triangle', f, f, 0.18, 0.18, i * 0.09)); },
  click() { tone('sine', 600, 500, 0.05, 0.12); },
};

/** Зацикленный звук пропеллера / ранца. Возвращает функцию остановки. */
export function startLoop(kind) {
  if (!ok()) return () => {};
  const t = ctx.currentTime;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(kind === 'jetpack' ? 0.25 : 0.12, t + 0.1);
  g.connect(master);
  const nodes = [];
  if (kind === 'propeller') {
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.value = 110;
    const fl = ctx.createBiquadFilter();
    fl.type = 'lowpass';
    fl.frequency.value = 900;
    const am = ctx.createGain();
    am.gain.value = 0.5;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 28;
    const lg = ctx.createGain();
    lg.gain.value = 0.5;
    lfo.connect(lg);
    lg.connect(am.gain);
    o.connect(fl);
    fl.connect(am);
    am.connect(g);
    o.start();
    lfo.start();
    nodes.push(o, lfo);
  } else {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    src.loop = true;
    const fl = ctx.createBiquadFilter();
    fl.type = 'lowpass';
    fl.frequency.value = 700;
    src.connect(fl);
    fl.connect(g);
    src.start();
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.value = 55;
    const og = ctx.createGain();
    og.gain.value = 0.3;
    o.connect(og);
    og.connect(g);
    o.start();
    nodes.push(src, o);
  }
  let stopped = false;
  return () => {
    if (stopped) return;
    stopped = true;
    const t2 = ctx.currentTime;
    g.gain.cancelScheduledValues(t2);
    g.gain.setValueAtTime(Math.max(g.gain.value, 0.0001), t2);
    g.gain.exponentialRampToValueAtTime(0.0001, t2 + 0.15);
    nodes.forEach(n => n.stop(t2 + 0.2));
  };
}
