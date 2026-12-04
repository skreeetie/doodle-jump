// Вся графика игры рисуется процедурно на canvas — без картинок.
export const TAU = Math.PI * 2;
export const FONT = 'ui-rounded, "SF Pro Rounded", "Nunito", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';

// ---------- helpers ----------
export function rr(ctx, x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
function circle(ctx, x, y, r) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.fill();
}
function ellipse(ctx, x, y, rx, ry, rot = 0) {
  ctx.beginPath();
  ctx.ellipse(x, y, Math.max(0.1, rx), Math.max(0.1, ry), rot, 0, TAU);
  ctx.fill();
}
function hash(n) {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

export function drawStar(ctx, x, y, r, color, rot = 0) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.fillStyle = color;
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * TAU - Math.PI / 2;
    const rad = i % 2 ? r * 0.45 : r;
    ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
  }
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

// ---------- небо ----------
const hexCache = new Map();
function hex(c) {
  let v = hexCache.get(c);
  if (!v) {
    const n = parseInt(c.slice(1), 16);
    v = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
    hexCache.set(c, v);
  }
  return v;
}
function mix(a, b, k) {
  const A = hex(a), B = hex(b);
  return `rgb(${Math.round(A[0] + (B[0] - A[0]) * k)},${Math.round(A[1] + (B[1] - A[1]) * k)},${Math.round(A[2] + (B[2] - A[2]) * k)})`;
}

// Высота → тема неба: день, закат, сумерки, ночь, космос.
export const THEMES = [
  { h: 0, name: 'День', top: '#5fb4f5', bot: '#dff3ff', cloud: 1, star: 0, planet: 0 },
  { h: 7000, name: 'Закат', top: '#f472b6', bot: '#fde68a', cloud: 0.85, star: 0, planet: 0 },
  { h: 15000, name: 'Сумерки', top: '#3b1a7a', bot: '#f472b6', cloud: 0.45, star: 0.5, planet: 0 },
  { h: 24000, name: 'Ночь', top: '#070b22', bot: '#1e3a8a', cloud: 0.12, star: 1, planet: 0.3 },
  { h: 34000, name: 'Космос', top: '#000005', bot: '#160f33', cloud: 0, star: 1, planet: 1 },
];

export function skyAt(h) {
  let i = 0;
  while (i < THEMES.length - 1 && h >= THEMES[i + 1].h) i++;
  const a = THEMES[i];
  const b = THEMES[Math.min(i + 1, THEMES.length - 1)];
  let k = 0;
  if (a !== b) {
    k = (h - a.h) / (b.h - a.h);
    k = clamp((k - 0.55) / 0.45, 0, 1); // переход во второй половине отрезка
    k = k * k * (3 - 2 * k);
  }
  return {
    top: mix(a.top, b.top, k),
    bot: mix(a.bot, b.bot, k),
    cloud: a.cloud + (b.cloud - a.cloud) * k,
    star: a.star + (b.star - a.star) * k,
    planet: a.planet + (b.planet - a.planet) * k,
  };
}

function drawCloud(ctx, x, y, sc) {
  ctx.beginPath();
  const parts = [[0, 0, 16], [20, -10, 21], [44, -4, 18], [62, 4, 13], [30, 6, 16]];
  for (const [dx, dy, r] of parts) {
    ctx.moveTo(x + (dx + r) * sc, y + dy * sc);
    ctx.arc(x + dx * sc, y + dy * sc, r * sc, 0, TAU);
  }
  ctx.fill();
}

const PLANETS = ['#f97316', '#22d3ee', '#a3e635', '#e879f9', '#facc15', '#60a5fa'];

export function drawBackground(ctx, W, H, camY, h, t) {
  const s = skyAt(h);
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, s.top);
  g.addColorStop(1, s.bot);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);

  if (s.star > 0.02) {
    const py = camY * 0.08, cell = 50;
    const k0 = Math.floor(py / cell) - 1, k1 = Math.ceil((py + H) / cell) + 1;
    ctx.fillStyle = '#fff';
    for (let k = k0; k <= k1; k++) {
      for (let j = 0; j < 3; j++) {
        const n = k * 3 + j;
        const x = hash(n) * W;
        const y = k * cell + hash(n + 0.5) * cell - py;
        const sz = 0.7 + hash(n + 1.3) * 1.7;
        const tw = 0.55 + 0.45 * Math.sin(t * (1 + hash(n + 2) * 3) + n);
        ctx.globalAlpha = s.star * tw;
        ctx.fillRect(x, y, sz, sz);
      }
    }
    ctx.globalAlpha = 1;
  }

  if (s.planet > 0.02) {
    const py = camY * 0.15, cell = 650;
    const k0 = Math.floor(py / cell) - 1, k1 = Math.ceil((py + H) / cell) + 1;
    for (let k = k0; k <= k1; k++) {
      if (hash(k * 7.7) > 0.65) continue;
      const x = 30 + hash(k * 3.1) * (W - 60);
      const y = k * cell + hash(k * 5.3) * cell - py;
      const r = 16 + hash(k * 9.1) * 34;
      const col = PLANETS[Math.floor(hash(k * 2.2) * PLANETS.length)];
      ctx.globalAlpha = s.planet * 0.9;
      const pg = ctx.createRadialGradient(x - r * 0.4, y - r * 0.4, r * 0.1, x, y, r);
      pg.addColorStop(0, '#ffffff');
      pg.addColorStop(0.25, col);
      pg.addColorStop(1, '#0b0820');
      ctx.fillStyle = pg;
      circle(ctx, x, y, r);
      if (hash(k * 4.4) > 0.5) {
        ctx.strokeStyle = 'rgba(255,255,255,.45)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.ellipse(x, y, r * 1.7, r * 0.35, -0.35, 0, TAU);
        ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
  }

  if (s.cloud > 0.02) {
    const py = camY * 0.3, cell = 150;
    const k0 = Math.floor(py / cell) - 1, k1 = Math.ceil((py + H) / cell) + 1;
    ctx.fillStyle = '#fff';
    for (let k = k0; k <= k1; k++) {
      if (hash(k * 1.7) < 0.3) continue;
      const x = hash(k * 2.3) * (W + 100) - 70 + Math.sin(t * 0.1 + k) * 10;
      const y = k * cell + hash(k * 4.1) * cell * 0.6 - py;
      const sc = 0.55 + hash(k * 5.9) * 0.8;
      ctx.globalAlpha = s.cloud * (0.45 + hash(k * 6.6) * 0.4);
      drawCloud(ctx, x, y, sc);
    }
    ctx.globalAlpha = 1;
  }
}

/** Холмы у стартовой площадки (мировые координаты, земля ниже y≈40). */
export function drawHills(ctx, W) {
  ctx.fillStyle = '#9be7b4';
  ctx.beginPath();
  ctx.moveTo(0, 2000);
  for (let x = 0; x <= W; x += 10) ctx.lineTo(x, 36 + Math.sin(x * 0.018 + 1) * 14);
  ctx.lineTo(W, 2000);
  ctx.fill();
  ctx.fillStyle = '#5ccf86';
  ctx.beginPath();
  ctx.moveTo(0, 2000);
  for (let x = 0; x <= W; x += 10) ctx.lineTo(x, 62 + Math.sin(x * 0.03 + 3) * 10);
  ctx.lineTo(W, 2000);
  ctx.fill();
  const flowers = ['#f472b6', '#fde047', '#fff', '#c084fc'];
  for (let i = 0; i < 14; i++) {
    const x = hash(i * 3.3) * W;
    const y = 76 + hash(i * 1.9) * 40;
    ctx.fillStyle = flowers[i % flowers.length];
    circle(ctx, x, y, 2.6);
  }
}

export function drawRecordLine(ctx, W, y, best) {
  ctx.save();
  ctx.strokeStyle = 'rgba(255,255,255,.75)';
  ctx.setLineDash([8, 8]);
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, y);
  ctx.lineTo(W, y);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.font = `800 13px ${FONT}`;
  ctx.textAlign = 'right';
  ctx.textBaseline = 'bottom';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = 'rgba(30,27,75,.55)';
  ctx.lineWidth = 3;
  const label = `рекорд ${best}`;
  ctx.strokeText(label, W - 8, y - 4);
  ctx.fillStyle = '#fff';
  ctx.fillText(label, W - 8, y - 4);
  ctx.restore();
}

// ---------- герой: пушистик Пуфик ----------
const HC = {
  body: '#8b5cf6', fluff: '#a78bfa', dark: '#3b1678', belly: '#ede9fe',
  foot: '#fb923c', footDark: '#c2410c', glow: '#fde047',
};

function drawPropHat(ctx, x, y, t, spin) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = '#ef4444';
  ctx.beginPath();
  ctx.arc(0, 4, 11, Math.PI, 0);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#facc15';
  rr(ctx, -12, 2, 24, 4, 2);
  ctx.fill();
  ctx.fillStyle = '#334155';
  ctx.fillRect(-1.2, -12, 2.4, 9);
  const k = spin ? Math.abs(Math.cos(t * 45)) : 1;
  ctx.fillStyle = '#38bdf8';
  ellipse(ctx, 0, -12, 15 * k + 2, 3);
  ctx.fillStyle = '#334155';
  circle(ctx, 0, -12, 2.2);
  ctx.restore();
}

function drawJetpack(ctx, x, y) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = '#64748b';
  ctx.fillRect(-3, -6, 6, 10);
  for (const sx of [-5.5, 5.5]) {
    ctx.fillStyle = '#ef4444';
    ctx.beginPath();
    ctx.moveTo(sx - 5, -9);
    ctx.lineTo(sx, -19);
    ctx.lineTo(sx + 5, -9);
    ctx.fill();
    ctx.fillStyle = '#94a3b8';
    rr(ctx, sx - 5, -11, 10, 22, 4);
    ctx.fill();
    ctx.fillStyle = '#e2e8f0';
    rr(ctx, sx - 3, -9, 2.5, 16, 1.2);
    ctx.fill();
    ctx.fillStyle = '#475569';
    ctx.fillRect(sx - 3.5, 11, 7, 4);
  }
  ctx.restore();
}

function drawBootSpring(ctx, x, y, h) {
  ctx.strokeStyle = '#64748b';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(x - 4, y);
  for (let i = 1; i <= 4; i++) ctx.lineTo(x + (i % 2 ? 4 : -4), y - (i * h) / 4);
  ctx.stroke();
}

/**
 * o: { x, y (ступни), face, squash, t, look:'up'|null, dead, dizzy, scale, rot,
 *      propeller, jetpack, boots, alpha }
 */
export function drawHero(ctx, o) {
  const t = o.t || 0, f = o.face || 1, s = o.scale ?? 1;
  if (s <= 0.02) return;
  ctx.save();
  ctx.translate(o.x, o.y);
  if (o.alpha != null) ctx.globalAlpha = o.alpha;
  if (o.rot) {
    ctx.translate(0, -22 * s);
    ctx.rotate(o.rot);
    ctx.translate(0, 22 * s);
  }
  const sq = o.squash || 0;
  ctx.scale(s * (1 + sq * 0.5), s * (1 - sq));

  if (o.boots) {
    drawBootSpring(ctx, -9, 0, 9);
    drawBootSpring(ctx, 9, 0, 9);
    ctx.translate(0, -9);
  }
  if (o.jetpack) drawJetpack(ctx, -f * 17, -22);

  // ступни
  ctx.fillStyle = HC.footDark;
  ellipse(ctx, -9, -2, 7.5, 4.5);
  ellipse(ctx, 9, -2, 7.5, 4.5);
  ctx.fillStyle = HC.foot;
  ellipse(ctx, -9, -3, 7, 4);
  ellipse(ctx, 9, -3, 7, 4);

  // антенны
  const bob = Math.sin(t * 7) * 1.8;
  ctx.strokeStyle = HC.dark;
  ctx.lineWidth = 2.6;
  ctx.lineCap = 'round';
  for (const sx of [-1, 1]) {
    const ex = sx * 13 + f * 2;
    const ey = -55 + bob * sx;
    ctx.beginPath();
    ctx.moveTo(sx * 6, -36);
    ctx.quadraticCurveTo(sx * 8, -50, ex, ey);
    ctx.stroke();
    ctx.fillStyle = 'rgba(253,224,71,.35)';
    circle(ctx, ex, ey, 6.5);
    ctx.fillStyle = HC.glow;
    circle(ctx, ex, ey, 3.8);
  }

  // пушистое тело
  const cy = -22, R = 18;
  ctx.fillStyle = HC.fluff;
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * TAU;
    circle(ctx, Math.cos(a) * R * 0.9, cy + Math.sin(a) * R * 0.9, 6);
  }
  ctx.fillStyle = HC.body;
  circle(ctx, 0, cy, R);
  ctx.fillStyle = 'rgba(255,255,255,.2)';
  ellipse(ctx, -7, cy - 9, 7, 4, -0.5);
  ctx.fillStyle = HC.belly;
  ellipse(ctx, f * 2, cy + 8.5, 9, 6);

  // глаза
  const lookUp = o.look === 'up';
  const ey = cy - 4;
  for (const sx of [-7, 7]) {
    const x = f * 3 + sx;
    ctx.fillStyle = '#fff';
    circle(ctx, x, ey, 6.2);
    ctx.strokeStyle = HC.dark;
    ctx.lineWidth = 2;
    if (o.dead) {
      ctx.beginPath();
      ctx.moveTo(x - 3.5, ey - 3.5); ctx.lineTo(x + 3.5, ey + 3.5);
      ctx.moveTo(x + 3.5, ey - 3.5); ctx.lineTo(x - 3.5, ey + 3.5);
      ctx.stroke();
    } else if (!lookUp && (t % 3.7) < 0.12) {
      ctx.beginPath();
      ctx.moveTo(x - 4.5, ey); ctx.lineTo(x + 4.5, ey);
      ctx.stroke();
    } else {
      const px = x + (lookUp ? f * 0.5 : f * 2);
      const py = ey + (lookUp ? -2.6 : 0.6);
      ctx.fillStyle = '#1e1b4b';
      circle(ctx, px, py, 3.3);
      ctx.fillStyle = '#fff';
      circle(ctx, px + 1, py - 1.1, 1.1);
    }
  }

  // рот
  ctx.strokeStyle = HC.dark;
  ctx.fillStyle = HC.dark;
  ctx.lineWidth = 2;
  if (lookUp || o.dead) {
    ellipse(ctx, f * 3, cy + 6, 2.8, 3.2);
  } else {
    ctx.beginPath();
    ctx.arc(f * 3, cy + 3, 4, 0.15 * Math.PI, 0.85 * Math.PI);
    ctx.stroke();
  }

  if (o.propeller) drawPropHat(ctx, 0, -38, t, true);

  if (o.dizzy) {
    for (let i = 0; i < 3; i++) {
      const a = t * 5 + (i * TAU) / 3;
      drawStar(ctx, Math.cos(a) * 17, -50 + Math.sin(a) * 4, 4.5, '#fde047', t * 3);
    }
  }
  ctx.restore();
}

export function drawShield(ctx, x, y, t, left) {
  ctx.save();
  const r = 32 + Math.sin(t * 6) * 1.5;
  if (left < 2 && Math.sin(t * 22) < 0) ctx.globalAlpha = 0.35;
  const cy = y - 24;
  const g = ctx.createRadialGradient(x - 10, cy - 12, 3, x, cy, r);
  g.addColorStop(0, 'rgba(255,255,255,.55)');
  g.addColorStop(0.65, 'rgba(125,211,252,.12)');
  g.addColorStop(1, 'rgba(56,189,248,.45)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, cy, r, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = 'rgba(186,230,253,.95)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();
}

// ---------- платформы ----------
const PCOL = {
  normal: ['#4ade80', '#15803d', '#bbf7d0'],
  move: ['#38bdf8', '#0369a1', '#e0f2fe'],
  vmove: ['#c084fc', '#7e22ce', '#f3e8ff'],
  vanish: ['#ffffff', '#94a3b8', '#ffffff'],
  break: ['#c2772a', '#78350f', '#fcd34d'],
  boom: ['#fb923c', '#c2410c', '#fed7aa'],
};

function chevrons(ctx, x, y, w, vertical, color) {
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  if (vertical) {
    const cx = x + w / 2;
    ctx.moveTo(cx - 12, y + 7); ctx.lineTo(cx - 8, y + 3); ctx.lineTo(cx - 4, y + 7);
    ctx.moveTo(cx + 4, y + 4); ctx.lineTo(cx + 8, y + 8); ctx.lineTo(cx + 12, y + 4);
  } else {
    ctx.moveTo(x + 11, y + 2.5); ctx.lineTo(x + 7, y + 5.5); ctx.lineTo(x + 11, y + 8.5);
    ctx.moveTo(x + w - 11, y + 2.5); ctx.lineTo(x + w - 7, y + 5.5); ctx.lineTo(x + w - 11, y + 8.5);
  }
  ctx.stroke();
}

function platBody(ctx, x, y, w, h, type) {
  const [main, dark, light] = PCOL[type];
  ctx.fillStyle = dark;
  rr(ctx, x, y + 3, w, h - 2, 7);
  ctx.fill();
  ctx.fillStyle = main;
  rr(ctx, x, y, w, h - 3, 7);
  ctx.fill();
  ctx.fillStyle = light;
  rr(ctx, x + 7, y + 2, w - 14, 3, 1.5);
  ctx.fill();
}

export function drawPlatform(ctx, p, t) {
  ctx.save();
  ctx.globalAlpha = p.alpha ?? 1;
  let x = p.x;
  const y = p.y, w = p.w, h = p.h;

  if (p.broken) {
    for (const side of [-1, 1]) {
      ctx.save();
      ctx.translate(x + w / 2 + side * (w / 4 + p.spread), y + h / 2);
      ctx.rotate(side * p.rotA);
      platBody(ctx, -w / 4, -h / 2, w / 2, h, 'break');
      ctx.restore();
    }
    ctx.restore();
    return;
  }

  if (p.type === 'boom' && p.fuse > 0) x += Math.sin(t * 60) * (2.6 - p.fuse) * 1.2;
  if (p.type === 'vanish') ctx.globalAlpha *= 0.92;

  platBody(ctx, x, y, w, h, p.type);

  switch (p.type) {
    case 'normal':
      ctx.fillStyle = '#16a34a';
      for (let i = 0; i < 3; i++) circle(ctx, x + 14 + i * 18, y + 8, 1.6);
      break;
    case 'move':
      chevrons(ctx, x, y, w, false, '#e0f2fe');
      break;
    case 'vmove':
      chevrons(ctx, x, y, w, true, '#faf5ff');
      break;
    case 'vanish':
      ctx.strokeStyle = '#94a3b8';
      ctx.setLineDash([4, 4]);
      ctx.lineWidth = 1.5;
      rr(ctx, x + 1, y + 1, w - 2, h - 3, 6);
      ctx.stroke();
      ctx.setLineDash([]);
      break;
    case 'break':
      ctx.strokeStyle = '#5b2a0b';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(x + w / 2 - 2, y);
      ctx.lineTo(x + w / 2 + 3, y + 4);
      ctx.lineTo(x + w / 2 - 3, y + 8);
      ctx.lineTo(x + w / 2 + 1, y + h);
      ctx.moveTo(x + 8, y + 6); ctx.lineTo(x + 22, y + 6);
      ctx.moveTo(x + w - 20, y + 8); ctx.lineTo(x + w - 9, y + 8);
      ctx.stroke();
      break;
    case 'boom': {
      if (p.fuse > 0) {
        const blink = (Math.sin(t * (10 + (2.6 - p.fuse) * 14)) + 1) / 2;
        ctx.fillStyle = `rgba(239,68,68,${0.25 + blink * 0.6})`;
        rr(ctx, x, y, w, h - 3, 7);
        ctx.fill();
      }
      ctx.fillStyle = '#7c2d12';
      circle(ctx, x + w / 2, y + 6, 3.5);
      ctx.fillStyle = '#fef08a';
      circle(ctx, x + w / 2, y + 6, 1.5);
      break;
    }
  }
  ctx.restore();
}

// ---------- предметы ----------
/** cx — центр, by — низ предмета (верх платформы). */
export function drawItem(ctx, kind, cx, by, t, it) {
  switch (kind) {
    case 'spring': {
      const h = it && it.used ? 18 : 10;
      ctx.strokeStyle = '#64748b';
      ctx.lineWidth = 2.4;
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(cx - 6, by);
      for (let i = 1; i <= 4; i++) ctx.lineTo(cx + (i % 2 ? 6 : -6), by - (h * i) / 4);
      ctx.stroke();
      ctx.fillStyle = '#e2e8f0';
      rr(ctx, cx - 9, by - h - 3, 18, 4, 2);
      ctx.fill();
      ctx.fillStyle = '#94a3b8';
      rr(ctx, cx - 9, by - 2, 18, 3, 1.5);
      ctx.fill();
      break;
    }
    case 'tramp': {
      const comp = it && it.anim > 0 ? it.anim / 0.3 : 0;
      ctx.strokeStyle = '#475569';
      ctx.lineWidth = 3;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(cx - 13, by); ctx.lineTo(cx - 16, by - 9);
      ctx.moveTo(cx + 13, by); ctx.lineTo(cx + 16, by - 9);
      ctx.stroke();
      const sag = comp * 4;
      ctx.fillStyle = '#ef4444';
      ctx.beginPath();
      ctx.moveTo(cx - 19, by - 12);
      ctx.quadraticCurveTo(cx, by - 12 + sag * 2, cx + 19, by - 12);
      ctx.lineTo(cx + 19, by - 7);
      ctx.quadraticCurveTo(cx, by - 7 + sag * 2, cx - 19, by - 7);
      ctx.fill();
      ctx.fillStyle = '#fff';
      for (const dx of [-10, 0, 10]) ctx.fillRect(cx + dx - 2, by - 12 + sag * (1 - Math.abs(dx) / 19), 4, 5);
      break;
    }
    case 'propeller':
      drawPropHat(ctx, cx, by - 6 + Math.sin(t * 4) * 1.5, t, false);
      break;
    case 'jetpack':
      drawJetpack(ctx, cx, by - 16 + Math.sin(t * 4) * 1.5);
      break;
    case 'shield': {
      const y = by - 13 + Math.sin(t * 4) * 1.5;
      const g = ctx.createRadialGradient(cx - 4, y - 4, 1, cx, y, 12);
      g.addColorStop(0, '#ffffff');
      g.addColorStop(0.5, '#7dd3fc');
      g.addColorStop(1, '#0284c7');
      ctx.fillStyle = g;
      circle(ctx, cx, y, 12);
      ctx.strokeStyle = '#e0f2fe';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      drawStar(ctx, cx, y + 1, 6, '#fde047');
      break;
    }
    case 'boots': {
      const y = by + Math.sin(t * 4) * 1.5;
      for (const dx of [-7, 7]) {
        drawBootSpring(ctx, cx + dx, y, 8);
        ctx.fillStyle = '#16a34a';
        rr(ctx, cx + dx - 6, y - 22, 9, 14, 3);
        ctx.fill();
        rr(ctx, cx + dx - 6, y - 12, 13, 5, 2.5);
        ctx.fill();
        ctx.fillStyle = '#bbf7d0';
        ctx.fillRect(cx + dx - 5, y - 19, 7, 2);
      }
      break;
    }
  }
}

// ---------- враги ----------
export function drawEnemy(ctx, e, t) {
  ctx.save();
  ctx.translate(e.x, e.y);
  if (e.dead) ctx.rotate(e.rot);
  const ph = e.phase || 0;
  switch (e.kind) {
    case 'blob': {
      const wob = Math.sin(ph * 5) * 0.06;
      ctx.scale(1 + wob, 1 - wob);
      ctx.fillStyle = '#0f766e';
      for (const sx of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(sx * 8, -14);
        ctx.lineTo(sx * 16, -28);
        ctx.lineTo(sx * 17, -12);
        ctx.fill();
      }
      ctx.fillStyle = '#2dd4bf';
      ellipse(ctx, 0, 0, 24, 19);
      for (const sx of [-14, -5, 5, 14]) ellipse(ctx, sx, 17, 4, 5);
      ctx.fillStyle = 'rgba(255,255,255,.25)';
      ellipse(ctx, -9, -8, 7, 4, -0.4);
      ctx.fillStyle = '#fff';
      circle(ctx, 0, -3, 8.5);
      ctx.fillStyle = '#dc2626';
      circle(ctx, Math.sin(ph * 1.3) * 2.5, -1, 4);
      ctx.fillStyle = '#111';
      circle(ctx, Math.sin(ph * 1.3) * 2.5, -1, 2);
      ctx.fillStyle = '#134e4a';
      ctx.beginPath();
      ctx.ellipse(0, 9, 10, 4, 0, 0, Math.PI);
      ctx.fill();
      ctx.fillStyle = '#fff';
      for (const sx of [-6, 0, 6]) {
        ctx.beginPath();
        ctx.moveTo(sx - 2.5, 9); ctx.lineTo(sx, 13); ctx.lineTo(sx + 2.5, 9);
        ctx.fill();
      }
      break;
    }
    case 'flyer': {
      const flap = Math.sin(ph * 16) * 0.6;
      const dir = e.vx >= 0 ? 1 : -1;
      ctx.fillStyle = '#6b21a8';
      for (const sx of [-1, 1]) {
        ctx.save();
        ctx.scale(sx, 1);
        ctx.rotate(-flap);
        ctx.beginPath();
        ctx.moveTo(8, -2);
        ctx.lineTo(30, -14);
        ctx.lineTo(26, -4);
        ctx.lineTo(32, 2);
        ctx.lineTo(22, 2);
        ctx.lineTo(18, 8);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
      ctx.fillStyle = '#e879f9';
      circle(ctx, 0, 0, 15);
      ctx.fillStyle = '#c026d3';
      ellipse(ctx, 0, 9, 9, 4);
      ctx.fillStyle = '#fde047';
      for (const sx of [-5, 5]) circle(ctx, sx + dir * 2, -3, 4);
      ctx.fillStyle = '#111';
      for (const sx of [-5, 5]) circle(ctx, sx + dir * 3, -3, 1.8);
      ctx.strokeStyle = '#4a044e';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-9 + dir * 2, -10); ctx.lineTo(-2 + dir * 2, -7);
      ctx.moveTo(9 + dir * 2, -10); ctx.lineTo(2 + dir * 2, -7);
      ctx.stroke();
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.moveTo(-4, 5); ctx.lineTo(-2, 9); ctx.lineTo(0, 5);
      ctx.moveTo(1, 5); ctx.lineTo(3, 9); ctx.lineTo(5, 5);
      ctx.fill();
      break;
    }
    case 'big': {
      const br = 1 + Math.sin(ph * 3) * 0.04;
      ctx.scale(br, 1 / br);
      ctx.fillStyle = '#991b1b';
      ctx.beginPath();
      for (let i = 0; i < 24; i++) {
        const a = (i / 24) * TAU + ph * 0.2;
        const r = i % 2 ? 26 : 34;
        ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#f87171';
      circle(ctx, 0, 0, 27);
      ctx.fillStyle = 'rgba(255,255,255,.25)';
      ellipse(ctx, -10, -12, 9, 5, -0.4);
      ctx.fillStyle = '#fff';
      circle(ctx, -9, -6, 7);
      circle(ctx, 9, -6, 7);
      ctx.fillStyle = '#111';
      circle(ctx, -8, -4, 3.2);
      circle(ctx, 8, -4, 3.2);
      ctx.strokeStyle = '#450a0a';
      ctx.lineWidth = 3;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-16, -16); ctx.lineTo(-4, -11);
      ctx.moveTo(16, -16); ctx.lineTo(4, -11);
      ctx.stroke();
      ctx.fillStyle = '#450a0a';
      rr(ctx, -13, 6, 26, 11, 5);
      ctx.fill();
      ctx.fillStyle = '#fff';
      for (let i = 0; i < 4; i++) {
        const x = -10 + i * 6.6;
        ctx.beginPath();
        ctx.moveTo(x - 2.6, 6); ctx.lineTo(x, 11); ctx.lineTo(x + 2.6, 6);
        ctx.fill();
      }
      if (e.hp < e.maxHp) {
        ctx.fillStyle = 'rgba(0,0,0,.35)';
        rr(ctx, -16, -42, 32, 5, 2.5);
        ctx.fill();
        ctx.fillStyle = '#fde047';
        rr(ctx, -16, -42, (32 * e.hp) / e.maxHp, 5, 2.5);
        ctx.fill();
      }
      break;
    }
    case 'ufo': {
      if (e.beam && !e.dead) {
        const g = ctx.createLinearGradient(0, 8, 0, 190);
        g.addColorStop(0, 'rgba(254,240,138,.55)');
        g.addColorStop(1, 'rgba(254,240,138,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.moveTo(-14, 8);
        ctx.lineTo(14, 8);
        ctx.lineTo(18 + 190 * 0.28, 190);
        ctx.lineTo(-18 - 190 * 0.28, 190);
        ctx.closePath();
        ctx.fill();
      }
      ctx.fillStyle = 'rgba(186,230,253,.75)';
      ctx.beginPath();
      ctx.arc(0, -4, 15, Math.PI, 0);
      ctx.fill();
      ctx.fillStyle = '#84cc16';
      circle(ctx, 0, -6, 7);
      ctx.fillStyle = '#111';
      ellipse(ctx, -2.6, -7, 1.8, 2.6);
      ellipse(ctx, 2.6, -7, 1.8, 2.6);
      ctx.fillStyle = '#64748b';
      ellipse(ctx, 0, 4, 36, 10);
      ctx.fillStyle = '#cbd5e1';
      ellipse(ctx, 0, 1, 36, 8);
      for (let i = 0; i < 5; i++) {
        const on = Math.floor(ph * 6 + i) % 3 === 0;
        ctx.fillStyle = on ? '#fde047' : '#f472b6';
        circle(ctx, -24 + i * 12, 4, 2.6);
      }
      if (e.hp < e.maxHp) {
        ctx.fillStyle = 'rgba(0,0,0,.35)';
        rr(ctx, -16, -30, 32, 5, 2.5);
        ctx.fill();
        ctx.fillStyle = '#4ade80';
        rr(ctx, -16, -30, (32 * e.hp) / e.maxHp, 5, 2.5);
        ctx.fill();
      }
      break;
    }
    case 'hole': {
      const R = 40;
      const g = ctx.createRadialGradient(0, 0, 4, 0, 0, R);
      g.addColorStop(0, '#000');
      g.addColorStop(0.45, '#0b0320');
      g.addColorStop(0.7, 'rgba(109,40,217,.7)');
      g.addColorStop(1, 'rgba(109,40,217,0)');
      ctx.fillStyle = g;
      circle(ctx, 0, 0, R);
      ctx.lineCap = 'round';
      for (let i = 0; i < 4; i++) {
        const a = -ph * 3 + (i * TAU) / 4;
        ctx.strokeStyle = i % 2 ? 'rgba(196,181,253,.7)' : 'rgba(244,114,182,.6)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, 0, 20 + i * 3.5, a, a + 1.6);
        ctx.stroke();
      }
      ctx.fillStyle = '#000';
      circle(ctx, 0, 0, 13);
      break;
    }
  }
  if (e.flash > 0) {
    ctx.globalAlpha = 0.6;
    ctx.fillStyle = '#fff';
    circle(ctx, 0, 0, e.r);
  }
  ctx.restore();
}

export function drawBullet(ctx, b, t) {
  ctx.save();
  ctx.fillStyle = 'rgba(253,224,71,.35)';
  circle(ctx, b.x, b.y, 8);
  drawStar(ctx, b.x, b.y, 6, '#fde047', t * 12);
  ctx.restore();
}

// ---------- иконки для экрана «Как играть» ----------
const PLAT_ICONS = new Set(['normal', 'move', 'vmove', 'vanish', 'break', 'boom']);
const ITEM_ICONS = new Set(['spring', 'tramp', 'propeller', 'jetpack', 'shield', 'boots']);
const ENEMY_R = { blob: 22, flyer: 18, big: 28, ufo: 30, hole: 26 };

/** Рисует иконку в квадрате 56×56 с центром в (0,0). */
export function drawIcon(ctx, kind, t = 0.6) {
  if (PLAT_ICONS.has(kind)) {
    drawPlatform(ctx, { type: kind, x: -26, y: -7, w: 52, h: 14, alpha: 1, fuse: kind === 'boom' ? 1.6 : -1 }, t);
  } else if (ITEM_ICONS.has(kind)) {
    const it = { used: false, anim: 0 };
    drawItem(ctx, kind, 0, kind === 'jetpack' ? 18 : 14, t, it);
  } else if (ENEMY_R[kind]) {
    ctx.save();
    const sc = kind === 'hole' ? 0.62 : kind === 'ufo' ? 0.68 : kind === 'big' ? 0.72 : 0.9;
    ctx.scale(sc, sc);
    drawEnemy(ctx, { kind, x: 0, y: kind === 'ufo' ? 4 : 0, r: ENEMY_R[kind], phase: t, vx: 1, hp: 1, maxHp: 1, beam: false }, t);
    ctx.restore();
  } else if (kind === 'hero') {
    drawHero(ctx, { x: 0, y: 24, face: 1, t: 1 });
  }
}
