import { W } from './config.js';

export const input = {
  mode: 'touch',     // 'tilt' | 'touch'
  enabled: false,
  sens: 1,
  tilt: 0,           // -1..1
  tiltAt: 0,         // время последнего события датчика
  keyL: false,
  keyR: false,
  ptr: new Map(),    // pointerId -> направление (-1 / 1)
  shots: [],         // { x, y } в экранных логических координатах или null = вверх
};

/** Горизонтальная ось управления: -1..1 */
export function axis() {
  const k = (input.keyR ? 1 : 0) - (input.keyL ? 1 : 0);
  if (k !== 0) return k;
  if (input.mode === 'tilt') return input.tilt;
  let d = 0;
  for (const v of input.ptr.values()) d = v; // последнее нажатие важнее
  return d;
}

export async function requestTilt() {
  const DOE = window.DeviceOrientationEvent;
  if (!DOE) return false;
  if (typeof DOE.requestPermission === 'function') {
    try { return (await DOE.requestPermission()) === 'granted'; } catch { return false; }
  }
  return true;
}

function onOrient(e) {
  if (e.gamma == null) return;
  const ang = (screen.orientation && screen.orientation.angle) ?? window.orientation ?? 0;
  let g;
  switch (((ang % 360) + 360) % 360) {
    case 90: g = e.beta; break;
    case 270: g = -e.beta; break;
    case 180: g = -e.gamma; break;
    default: g = e.gamma;
  }
  const dz = 1.5;
  const v = Math.abs(g) < dz ? 0 : g - Math.sign(g) * dz;
  input.tilt = Math.max(-1, Math.min(1, (v * input.sens) / 22));
  input.tiltAt = performance.now();
}

export function initInput(canvas, { onPause, fireButton }) {
  window.addEventListener('deviceorientation', onOrient);

  const toLogical = e => {
    const r = canvas.getBoundingClientRect();
    const k = W / r.width;
    return { x: (e.clientX - r.left) * k, y: (e.clientY - r.top) * k };
  };

  canvas.addEventListener('pointerdown', e => {
    if (!input.enabled) return;
    e.preventDefault();
    const p = toLogical(e);
    if (input.mode === 'tilt') {
      input.shots.push(p);
    } else {
      try { canvas.setPointerCapture(e.pointerId); } catch { /* ignore */ }
      input.ptr.set(e.pointerId, p.x < W / 2 ? -1 : 1);
    }
  });
  canvas.addEventListener('pointermove', e => {
    if (!input.ptr.has(e.pointerId)) return;
    const p = toLogical(e);
    input.ptr.set(e.pointerId, p.x < W / 2 ? -1 : 1);
  });
  const up = e => input.ptr.delete(e.pointerId);
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);
  canvas.addEventListener('lostpointercapture', up);
  canvas.addEventListener('contextmenu', e => e.preventDefault());

  fireButton.addEventListener('pointerdown', e => {
    e.preventDefault();
    e.stopPropagation();
    if (input.enabled) input.shots.push(null);
  });

  window.addEventListener('keydown', e => {
    switch (e.code) {
      case 'ArrowLeft': case 'KeyA': input.keyL = true; break;
      case 'ArrowRight': case 'KeyD': input.keyR = true; break;
      case 'Space': case 'ArrowUp': case 'KeyW':
        if (!e.repeat && input.enabled) input.shots.push(null);
        if (e.code === 'Space') e.preventDefault();
        break;
      case 'Escape': case 'KeyP': onPause(); break;
      default: return;
    }
  });
  window.addEventListener('keyup', e => {
    if (e.code === 'ArrowLeft' || e.code === 'KeyA') input.keyL = false;
    if (e.code === 'ArrowRight' || e.code === 'KeyD') input.keyR = false;
  });
  window.addEventListener('blur', () => { input.keyL = input.keyR = false; input.ptr.clear(); });
}

export function resetInput() {
  input.shots.length = 0;
  input.ptr.clear();
  input.keyL = input.keyR = false;
}
