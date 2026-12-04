import { W } from './config.js';
import {
  TAU, FONT, drawBackground, drawHills, drawRecordLine, drawPlatform, drawItem,
  drawEnemy, drawHero, drawShield, drawBullet, rr, THEMES,
} from './art.js';
import { sfx, startLoop } from './audio.js';
import { input, axis } from './input.js';
import { store } from './storage.js';

// ---------- физика (единицы мира в секунду) ----------
const G = 1550;          // гравитация
const JUMP = 830;        // обычный прыжок  (~222 ед. вверх)
const SPRING = 1320;     // пружина
const TRAMP = 1800;      // батут
const BOOTS = 1180;      // пружинные ботинки
const STOMP = 900;       // отскок от врага
const MAXVX = 440;
const PW = 64, PH = 14;
const STEP = 1 / 120;

const ENEMY = {
  blob: { r: 22, hp: 1 },
  flyer: { r: 18, hp: 1 },
  big: { r: 28, hp: 3 },
  ufo: { r: 30, hp: 4 },
  hole: { r: 26, hp: Infinity },
};
const ITEM = {
  spring: { w: 18, h: 10 },
  tramp: { w: 38, h: 12 },
  propeller: { w: 26, h: 22 },
  jetpack: { w: 24, h: 34 },
  shield: { w: 26, h: 26 },
  boots: { w: 28, h: 24 },
};
const FLIGHT = { propeller: { t: 3.2, v: -780 }, jetpack: { t: 2.6, v: -1280 } };
const SHIELD_TIME = 10;
const BOOTS_JUMPS = 6;

const rand = (a, b) => a + Math.random() * (b - a);
const chance = p => Math.random() < p;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
/** Кратчайшее смещение по X с учётом «заворота» экрана. */
const wrapDelta = (from, to) => {
  let d = to - from;
  if (d > W / 2) d -= W;
  else if (d < -W / 2) d += W;
  return d;
};
const wrapDist = (a, b) => Math.abs(wrapDelta(a, b));
function overlapX(px, half, x, w) {
  return (px + half > x && px - half < x + w)
    || (px + W + half > x && px + W - half < x + w)
    || (px - W + half > x && px - W - half < x + w);
}

export class Game {
  constructor(canvas, ui) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.ui = ui;
    this.state = 'menu';
    this.t = 0;
    this.acc = 0;
    this.last = performance.now();
    this.H = 700;
    this.safeTop = 0;
    this.loopStop = null;
    this.resize();
    this.toMenu();
    this.frame = this.frame.bind(this);
    requestAnimationFrame(this.frame);
  }

  resize() {
    const r = this.canvas.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    this.canvas.width = Math.round(r.width * dpr);
    this.canvas.height = Math.round(r.height * dpr);
    this.cssScale = r.width / W;
    this.scale = this.canvas.width / W;
    const oldH = this.H;
    this.H = this.canvas.height / this.scale;
    const probe = document.getElementById('safe-probe');
    const sat = probe ? parseFloat(getComputedStyle(probe).paddingTop) || 0 : 0;
    this.safeTop = sat / this.cssScale;
    if (this.state === 'menu') this.camY = -this.H * 0.6;
    else if (this.p) this.camY += (oldH - this.H) * 0.5;
  }

  // ---------- состояния ----------
  mkPlayer() {
    return {
      x: W / 2, y: 0, vx: 0, vy: 0, face: 1, squash: 0,
      flight: null, shield: 0, boots: 0, shootT: 0, cd: 0, flip: 0,
      dead: false, scale: 1, rot: 0,
    };
  }

  resetWorld() {
    this.platforms = [];
    this.items = [];
    this.enemies = [];
    this.bullets = [];
    this.particles = [];
    this.maxClimb = 0;
    this.score = 0;
  }

  toMenu() {
    this.stopLoop();
    this.state = 'menu';
    this.resetWorld();
    this.camY = -this.H * 0.6;
    this.mkPlat('normal', W / 2 - PW / 2, 0);
    this.p = this.mkPlayer();
    this.p.vy = -JUMP * 0.75;
  }

  start() {
    this.stopLoop();
    this.resetWorld();
    this.state = 'play';
    this.t = 0;
    this.time = 0;
    this.kills = 0;
    this.recordShown = false;
    this.tiltChecked = false;
    this.themeIdx = 0;
    this.camY = -this.H * 0.8;
    this.p = this.mkPlayer();
    this.p.vy = -JUMP;
    this.genY = 0;
    this.prevType = 'normal';
    this.lastChain = this.mkPlat('normal', W / 2 - PW / 2, 0);
    this.lastEnemyClimb = 0;
    this.lastPowerClimb = -9999;
    this.avoid = null;
    this.generate();
    this.acc = 0;
    this.last = performance.now();
  }

  pause() {
    if (this.state !== 'play') return;
    this.state = 'paused';
    this.stopLoop();
  }

  resume() {
    if (this.state !== 'paused') return;
    this.state = 'play';
    this.acc = 0;
    this.last = performance.now();
    if (this.p.flight) this.loopStop = startLoop(this.p.flight.kind);
  }

  stopLoop() {
    if (this.loopStop) {
      this.loopStop();
      this.loopStop = null;
    }
  }

  // ---------- генерация мира ----------
  difficulty(climb) {
    return clamp(climb / 32000, 0, 1);
  }

  mkPlat(type, x, y, d = 0) {
    const pl = {
      type, x, y, w: PW, h: PH, alpha: 1, baseY: y, prevY: y,
      broken: false, gone: false, removed: false, vanishing: false,
      vx: 0, vy: 0, phase: 0, amp: 0, speed: 0, fuse: -1, spread: 0, rotA: 0,
    };
    if (type === 'move') pl.vx = (55 + 120 * d + rand(0, 35)) * (chance(0.5) ? 1 : -1);
    if (type === 'vmove') {
      pl.amp = rand(22, 34);
      pl.speed = rand(1.3, 2.1);
      pl.phase = rand(0, TAU);
      pl.y = pl.prevY = y + Math.sin(pl.phase) * pl.amp;
    }
    this.platforms.push(pl);
    return pl;
  }

  /** Свободно ли место для дополнительной платформы. */
  fits(x, y) {
    const n = this.platforms.length;
    for (let i = Math.max(0, n - 14); i < n; i++) {
      const pl = this.platforms[i];
      if (Math.abs(pl.baseY - y) < 26 && wrapDist(pl.x + PW / 2, x + PW / 2) < PW + 8) return false;
    }
    if (this.avoid && y > this.avoid.untilY && wrapDist(x + PW / 2, this.avoid.x) < this.avoid.d) return false;
    return true;
  }

  pickX(y) {
    let x = rand(0, W - PW);
    if (!this.avoid || y < this.avoid.untilY) return x;
    for (let i = 0; i < 20 && wrapDist(x + PW / 2, this.avoid.x) < this.avoid.d; i++) x = rand(0, W - PW);
    return x;
  }

  pickType(climb, d) {
    const pMove = climb > 700 ? 0.08 + 0.4 * d : 0;
    const pV = climb > 5000 ? 0.04 + 0.12 * d : 0;
    const pVan = climb > 2500 ? 0.05 + 0.12 * d : 0;
    const r = Math.random();
    if (r < pMove) return 'move';
    if (r < pMove + pV) return 'vmove';
    if (r < pMove + pV + pVan) return 'vanish';
    return 'normal';
  }

  generate() {
    const top = this.camY - this.H * 1.2;
    while (this.genY > top) {
      const climb = -this.genY;
      const d = this.difficulty(climb);
      // Основная «цепочка» платформ всегда достижима обычным прыжком.
      let gap = rand(35 + 70 * d, 75 + 105 * d);
      const type = this.pickType(climb, d);
      if (type === 'vmove') gap = Math.min(gap, 125);
      if (this.prevType === 'vmove') gap = Math.min(gap, 145);
      const prevY = this.genY;
      this.genY -= gap;
      const pl = this.mkPlat(type, this.pickX(this.genY), this.genY, d);
      this.prevType = type;
      this.lastChain = pl;
      if (this.avoid && this.genY < this.avoid.untilY) this.avoid = null;

      if (climb > 250 && (type === 'normal' || type === 'move')) this.maybeItem(pl, climb);

      // В начале — побольше лишних платформ, чтобы разогнаться.
      if (d < 0.35 && chance(0.4 * (1 - d * 2.5))) {
        const x = rand(0, W - PW), y = prevY - gap * rand(0.3, 0.7);
        if (this.fits(x, y)) this.mkPlat('normal', x, y, d);
      }
      // Ломающиеся платформы-ловушки.
      if (climb > 500 && gap > 55 && chance(0.1 + 0.25 * d)) {
        const x = rand(0, W - PW), y = prevY - gap * rand(0.35, 0.65);
        if (this.fits(x, y)) this.mkPlat('break', x, y, d);
      }
      // Взрывающиеся платформы.
      if (climb > 6000 && chance(0.04 + 0.08 * d)) {
        const x = rand(0, W - PW), y = prevY - gap * rand(0.3, 0.7);
        if (this.fits(x, y)) this.mkPlat('boom', x, y, d);
      }
      // Враги.
      if (climb > 2000 && climb - this.lastEnemyClimb > 1100 - 500 * d && chance(0.12 + 0.18 * d)) {
        this.spawnEnemy(climb);
      }
    }
  }

  maybeItem(pl, climb) {
    const table = [
      ['spring', 0.06, 0], ['tramp', 0.02, 1200], ['boots', 0.008, 2000],
      ['propeller', 0.012, 1500], ['shield', 0.007, 3000], ['jetpack', 0.007, 4000],
    ];
    const r = Math.random();
    let acc = 0, kind = null;
    for (const [k, p, min] of table) {
      acc += p;
      if (r < acc) {
        if (climb >= min) kind = k;
        break;
      }
    }
    if (!kind) return;
    const power = kind !== 'spring' && kind !== 'tramp';
    if (power) {
      if (climb - this.lastPowerClimb < 1500) return;
      this.lastPowerClimb = climb;
    }
    const sz = ITEM[kind];
    const ox = kind === 'spring' ? rand(sz.w / 2 + 4, PW - sz.w / 2 - 4) : PW / 2;
    this.items.push({ kind, plat: pl, ox, w: sz.w, h: sz.h, used: false, anim: 0, taken: false });
  }

  spawnEnemy(climb) {
    const pool = [];
    if (climb > 2000) pool.push(['blob', 3]);
    if (climb > 4500) pool.push(['flyer', 3]);
    if (climb > 8000) pool.push(['big', 2]);
    if (climb > 10000) pool.push(['hole', 1.5]);
    if (climb > 14000) pool.push(['ufo', 1.5]);
    let total = pool.reduce((s, [, w]) => s + w, 0);
    let r = Math.random() * total, kind = pool[0][0];
    for (const [k, w] of pool) {
      if ((r -= w) <= 0) { kind = k; break; }
    }
    const lc = this.lastChain.x + PW / 2;
    const margin = kind === 'ufo' ? 75 : 40;
    let ex = rand(margin, W - margin);
    for (let i = 0; i < 25 && wrapDist(ex, lc) < 150; i++) ex = rand(margin, W - margin);
    const ey = this.genY - (kind === 'ufo' ? 110 : 75);
    const def = ENEMY[kind];
    this.enemies.push({
      kind, x: ex, y: ey, baseX: ex, baseY: ey, r: def.r, hp: def.hp, maxHp: def.hp,
      vx: kind === 'flyer' ? rand(60, 110) * (chance(0.5) ? 1 : -1) : 0,
      vy: 0, phase: rand(0, TAU), flash: 0, dead: false, rot: 0, beam: false,
    });
    // Следующие платформы не ставим рядом с врагом.
    this.avoid = { x: ex, d: kind === 'hole' ? 150 : 115, untilY: ey - 150 };
    this.lastEnemyClimb = climb;
  }

  // ---------- главный цикл ----------
  frame(now) {
    requestAnimationFrame(this.frame);
    let dt = (now - this.last) / 1000;
    this.last = now;
    if (dt > 0.1) dt = 0.1;
    if (dt < 0) dt = 0;
    if (this.state === 'play' || this.state === 'dying' || this.state === 'menu') {
      this.acc += dt;
      let n = 0;
      while (this.acc >= STEP && n < 12) {
        this.update(STEP);
        this.acc -= STEP;
        n++;
      }
      if (n === 12) this.acc = 0;
    }
    this.render();
  }

  update(dt) {
    this.t += dt;
    if (this.state === 'menu') return this.updateMenu(dt);
    this.updateWorld(dt);
    if (this.state === 'play') {
      this.time += dt;
      this.updatePlayer(dt);
    }
    else if (this.state === 'dying') this.updateDying(dt);
  }

  updateMenu(dt) {
    const p = this.p;
    p.vy += G * dt;
    p.y += p.vy * dt;
    if (p.y >= 0 && p.vy > 0) {
      p.y = 0;
      p.vy = -JUMP * 0.75;
      p.squash = 0.3;
      if (chance(0.35)) p.face *= -1;
    }
    p.squash *= Math.exp(-dt * 12);
    this.updateParticles(dt);
  }

  updateWorld(dt) {
    for (const pl of this.platforms) {
      if (pl.broken) {
        pl.vy += G * dt;
        pl.y += pl.vy * dt;
        pl.spread += dt * 30;
        pl.rotA += dt * 2;
        pl.alpha = Math.max(0, pl.alpha - dt * 1.2);
        continue;
      }
      if (pl.type === 'move') {
        pl.x += pl.vx * dt;
        if (pl.x < 0) { pl.x = 0; pl.vx = Math.abs(pl.vx); }
        else if (pl.x > W - pl.w) { pl.x = W - pl.w; pl.vx = -Math.abs(pl.vx); }
      } else if (pl.type === 'vmove') {
        pl.prevY = pl.y;
        pl.phase += pl.speed * dt;
        pl.y = pl.baseY + Math.sin(pl.phase) * pl.amp;
      }
      if (pl.vanishing) {
        pl.alpha -= dt * 4;
        pl.y += dt * 40;
        if (pl.alpha <= 0) pl.gone = true;
      }
      if (pl.type === 'boom' && !pl.gone) {
        if (pl.fuse < 0 && this.state === 'play' && pl.y > this.camY + this.H * 0.12) pl.fuse = 2.5;
        if (pl.fuse > 0) {
          pl.fuse -= dt;
          if (pl.fuse <= 0) {
            pl.gone = true;
            this.explode(pl.x + pl.w / 2, pl.y + pl.h / 2);
          }
        }
      }
    }

    for (const it of this.items) if (it.anim > 0) it.anim -= dt;

    for (const e of this.enemies) {
      e.phase += dt;
      if (e.flash > 0) e.flash -= dt;
      if (e.dead) {
        e.vy += G * dt;
        e.y += e.vy * dt;
        e.rot += dt * 6;
        continue;
      }
      if (e.kind === 'flyer') {
        e.x += e.vx * dt;
        if (e.x < 30) { e.x = 30; e.vx = Math.abs(e.vx); }
        if (e.x > W - 30) { e.x = W - 30; e.vx = -Math.abs(e.vx); }
        e.y = e.baseY + Math.sin(e.phase * 3) * 8;
      } else if (e.kind === 'ufo') {
        e.x = e.baseX + Math.sin(e.phase * 0.9) * 40;
        e.y = e.baseY + Math.sin(e.phase * 2) * 5;
        e.beam = e.phase % 3.6 < 2;
      }
    }

    // пули
    for (const b of this.bullets) {
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.life -= dt;
      if (b.x < -10 || b.x > W + 10) b.life = 0;
      if (b.life <= 0) continue;
      for (const e of this.enemies) {
        if (e.dead) continue;
        if (Math.hypot(e.x - b.x, e.y - b.y) < e.r + 6) {
          b.life = 0;
          if (e.kind === 'hole') break;
          e.hp--;
          e.flash = 0.08;
          if (e.hp <= 0) this.killEnemy(e);
          else sfx.hitEnemy();
          break;
        }
      }
    }
    this.bullets = this.bullets.filter(b => b.life > 0);

    this.updateParticles(dt);

    // уборка всего, что далеко внизу (держим запас для анимации падения)
    const lim = this.camY + this.H * 2.5;
    this.platforms = this.platforms.filter(pl => {
      const keep = !pl.gone && pl.y < lim && !(pl.broken && pl.alpha <= 0);
      if (!keep) pl.removed = true;
      return keep;
    });
    this.items = this.items.filter(it => !it.plat.removed && !it.taken);
    this.enemies = this.enemies.filter(e => e.y < this.camY + this.H + 300);
  }

  updateParticles(dt) {
    for (const q of this.particles) {
      q.life -= dt;
      q.vy += (q.g ?? 0) * dt;
      q.x += q.vx * dt;
      q.y += q.vy * dt;
      if (q.vr) q.rot += q.vr * dt;
    }
    this.particles = this.particles.filter(q => q.life > 0);
  }

  updatePlayer(dt) {
    const p = this.p;

    // стрельба
    p.cd -= dt;
    p.shootT -= dt;
    if (input.shots.length) {
      const shots = input.shots.splice(0);
      for (const s of shots) {
        if (p.cd > 0) break;
        this.shoot(s);
        p.cd = 0.15;
      }
    }

    // горизонталь
    const ax = axis();
    const target = ax * MAXVX;
    p.vx += (target - p.vx) * Math.min(1, dt * (input.mode === 'tilt' ? 14 : 10));
    if (Math.abs(ax) > 0.15) p.face = ax > 0 ? 1 : -1;

    // вертикаль
    if (p.flight) {
      const f = p.flight;
      f.t -= dt;
      p.vy += (FLIGHT[f.kind].v - p.vy) * Math.min(1, dt * 3);
      if (f.kind === 'jetpack') {
        for (const sx of [-5.5, 5.5]) {
          this.particles.push({
            x: p.x - p.face * 17 + sx + rand(-2, 2), y: p.y - 4, vx: rand(-30, 30), vy: rand(250, 420),
            life: rand(0.15, 0.3), max: 0.3, size: rand(3, 5.5),
            color: chance(0.5) ? '#fde047' : '#fb923c', kind: 'dot',
          });
        }
      }
      if (f.t <= 0) {
        this.dropGear(f.kind);
        p.flight = null;
        this.stopLoop();
      }
    } else {
      p.vy += G * dt;
    }
    if (p.shield > 0) p.shield -= dt;
    if (p.flip > 0) p.flip -= dt;
    p.squash *= Math.exp(-dt * 12);

    this.applyPulls(dt);

    const prevY = p.y;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.x = ((p.x % W) + W) % W;

    if (!p.flight && p.vy > 0) this.collideSurfaces(prevY);
    this.pickups();
    this.collideEnemies();
    if (this.state !== 'play') return;

    // камера движется только вверх
    const tgt = p.y - this.H * 0.42;
    if (tgt < this.camY) this.camY = tgt;

    // очки
    const climb = -p.y;
    if (climb > this.maxClimb) {
      this.maxClimb = climb;
      this.score = Math.floor(climb);
      if (!this.recordShown && store.best > 200 && this.score > store.best) {
        this.recordShown = true;
        this.popup('Новый рекорд!', W / 2, p.y - 80, '#fde047');
        sfx.record();
        this.ui.vibrate?.(40);
      }
      const ti = THEMES.reduce((acc, th, i) => (climb >= th.h ? i : acc), 0);
      if (ti > this.themeIdx) {
        this.themeIdx = ti;
        this.popup(THEMES[ti].name, W / 2, this.camY + this.H * 0.3, '#ffffff', 2.2);
      }
    }

    this.generate();

    if (p.y - 60 > this.camY + this.H) this.die('fall');

    // если датчик наклона молчит — переключаемся на касания
    if (!this.tiltChecked && this.t > 1.5) {
      this.tiltChecked = true;
      if (input.mode === 'tilt' && performance.now() - input.tiltAt > 1500) this.ui.onNoTilt?.();
    }
  }

  applyPulls(dt) {
    const p = this.p;
    if (p.flight) return;
    for (const e of this.enemies) {
      if (e.dead) continue;
      if (e.kind === 'hole') {
        const dx = wrapDelta(p.x, e.x), dy = e.y - (p.y - 22);
        const d = Math.hypot(dx, dy);
        if (d < 110 && d > 0.1) {
          const k = (1 - d / 110) * 2200;
          p.vx += (dx / d) * k * dt;
          p.vy += (dy / d) * k * dt;
        }
      } else if (e.kind === 'ufo' && e.beam && p.shield <= 0) {
        const dx = wrapDelta(p.x, e.x), dy = (p.y - 22) - e.y;
        if (dy > 0 && dy < 190 && Math.abs(dx) < 18 + dy * 0.28) {
          p.vy -= 2150 * dt;
          p.vx += Math.sign(dx) * 600 * dt;
        }
      }
    }
  }

  collideSurfaces(prevY) {
    const p = this.p;
    // пружины и батуты
    for (const it of this.items) {
      if (it.kind !== 'spring' && it.kind !== 'tramp') continue;
      const pl = it.plat;
      if (pl.broken || pl.vanishing) continue;
      const sy = pl.y - (it.kind === 'spring' ? (it.used ? 18 : 10) : 12);
      if (prevY <= sy + 3 && p.y >= sy && overlapX(p.x, 13, pl.x + it.ox - it.w / 2, it.w)) {
        p.y = sy;
        it.used = true;
        if (it.kind === 'spring') {
          p.vy = -SPRING;
          it.anim = 0.25;
          sfx.spring();
        } else {
          p.vy = -TRAMP;
          p.flip = 0.75;
          it.anim = 0.3;
          sfx.tramp();
        }
        p.squash = 0.3;
        this.ui.vibrate?.(10);
        return;
      }
    }
    for (const pl of this.platforms) {
      if (pl.broken || pl.gone || pl.vanishing) continue;
      const py0 = pl.type === 'vmove' ? pl.prevY : pl.y;
      if (prevY <= py0 + 3 && p.y >= pl.y && overlapX(p.x, 15, pl.x, pl.w)) {
        this.land(pl);
        if (pl.type !== 'break') return;
      }
    }
  }

  land(pl) {
    const p = this.p;
    if (pl.type === 'break') {
      pl.broken = true;
      pl.vy = 0;
      sfx.crack();
      this.burst(pl.x + pl.w / 2, pl.y + 6, '#92400e', 8);
      return;
    }
    p.y = pl.y;
    if (p.boots > 0) {
      p.boots--;
      p.vy = -BOOTS;
      sfx.spring();
      if (p.boots === 0) this.dropGear('boots');
    } else {
      p.vy = -JUMP;
      sfx.jump();
    }
    p.squash = 0.3;
    this.dust(p.x, pl.y);
    if (pl.type === 'vanish') {
      pl.vanishing = true;
      sfx.vanish();
    }
  }

  pickups() {
    const p = this.p;
    for (const it of this.items) {
      if (it.kind === 'spring' || it.kind === 'tramp' || it.taken) continue;
      const cx = it.plat.x + it.ox;
      const cy = it.plat.y - it.h / 2;
      if (Math.abs(wrapDelta(p.x, cx)) < it.w / 2 + 16 && Math.abs((p.y - 22) - cy) < it.h / 2 + 20) {
        if (p.flight && (it.kind === 'propeller' || it.kind === 'jetpack')) continue;
        it.taken = true;
        this.applyPower(it.kind);
      }
    }
  }

  applyPower(kind) {
    const p = this.p;
    this.ui.vibrate?.(15);
    if (kind === 'propeller' || kind === 'jetpack') {
      p.flight = { kind, t: FLIGHT[kind].t, max: FLIGHT[kind].t };
      p.flip = 0;
      this.stopLoop();
      this.loopStop = startLoop(kind);
      sfx.pickup();
    } else if (kind === 'shield') {
      p.shield = SHIELD_TIME;
      sfx.shield();
    } else if (kind === 'boots') {
      p.boots = BOOTS_JUMPS;
      sfx.pickup();
    }
  }

  collideEnemies() {
    const p = this.p;
    for (const e of this.enemies) {
      if (e.dead) continue;
      const dx = wrapDelta(p.x, e.x), dy = e.y - (p.y - 22);
      const dist = Math.hypot(dx, dy);
      if (e.kind === 'hole') {
        if (!p.flight && dist < e.r * 0.7 + 6) {
          this.die('hole', e);
          return;
        }
        continue;
      }
      if (dist < e.r + 15) {
        if (p.flight || p.shield > 0) {
          this.killEnemy(e);
          continue;
        }
        if (p.vy > 0 && p.y < e.y) {
          this.killEnemy(e);
          p.vy = -STOMP;
          p.squash = 0.3;
          sfx.stomp();
          continue;
        }
        this.die(e.kind === 'ufo' ? 'ufo' : 'monster');
        return;
      }
    }
  }

  shoot(s) {
    const p = this.p;
    const ox = p.x, oy = p.y - 34;
    let dx = 0, dy = -1;
    if (s) {
      dx = s.x - ox;
      dy = s.y + this.camY - oy;
      const L = Math.hypot(dx, dy) || 1;
      dx /= L;
      dy /= L;
      if (dy > -0.45) {
        dy = -0.45;
        dx = Math.sign(dx || 1) * Math.sqrt(1 - dy * dy);
      }
    }
    this.bullets.push({ x: ox, y: oy, vx: dx * 1000, vy: dy * 1000, life: 1.2 });
    p.shootT = 0.25;
    sfx.shoot();
  }

  killEnemy(e) {
    e.dead = true;
    e.vy = -250;
    this.kills++;
    sfx.kill();
    const col = { blob: '#2dd4bf', flyer: '#e879f9', big: '#f87171', ufo: '#cbd5e1' }[e.kind] || '#fff';
    this.burst(e.x, e.y, col, 14);
    this.ui.vibrate?.(25);
  }

  dropGear(kind) {
    const p = this.p;
    this.particles.push({
      kind: 'gear', item: kind, x: p.x - p.face * 10, y: p.y - 20, vx: -p.face * 90, vy: -120,
      g: G, life: 1.4, max: 1.4, rot: 0, vr: -p.face * 6,
    });
  }

  die(reason, e) {
    const p = this.p;
    if (p.dead) return;
    p.dead = true;
    this.state = 'dying';
    this.dieT = 0;
    this.deathReason = reason;
    this.stopLoop();
    p.flight = null;
    p.shield = 0;
    if (reason === 'hole') {
      this.hole = e;
      sfx.hole();
    } else if (reason === 'fall') {
      sfx.fall();
    } else {
      p.vy = -320;
      p.vx = 0;
      sfx.hit();
      this.burst(p.x, p.y - 22, '#fde047', 10);
    }
    this.ui.vibrate?.(reason === 'fall' ? [60, 40, 60] : 220);
  }

  updateDying(dt) {
    const p = this.p;
    this.dieT += dt;
    if (this.deathReason === 'hole') {
      const e = this.hole;
      const k = Math.min(1, dt * 6);
      p.x += wrapDelta(p.x, e.x) * k;
      p.y += (e.y + 22 - p.y) * k;
      p.scale = Math.max(0, 1 - this.dieT / 0.9);
      p.rot += dt * 14;
      if (this.dieT > 1.2) this.finish();
      return;
    }
    p.vy += G * dt;
    p.y += p.vy * dt;
    const tgt = p.y - this.H * 0.45;
    if (tgt > this.camY) this.camY += (tgt - this.camY) * Math.min(1, dt * 5);
    if (this.dieT > 1.6) this.finish();
  }

  finish() {
    this.state = 'over';
    this.ui.onOver({ score: this.score, reason: this.deathReason, kills: this.kills, time: this.time });
  }

  // ---------- частицы ----------
  dust(x, y) {
    for (let i = 0; i < 6; i++) {
      this.particles.push({
        kind: 'dot', x: x + rand(-14, 14), y: y + 2, vx: rand(-60, 60), vy: rand(-40, -10),
        g: 0, life: rand(0.25, 0.4), max: 0.4, size: rand(2, 4), color: 'rgba(255,255,255,.9)',
      });
    }
  }

  burst(x, y, color, n) {
    for (let i = 0; i < n; i++) {
      const a = rand(0, TAU), s = rand(80, 260);
      this.particles.push({
        kind: 'piece', x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 100, g: 900,
        life: rand(0.5, 0.9), max: 0.9, size: rand(3, 6), color, rot: rand(0, TAU), vr: rand(-10, 10),
      });
    }
  }

  explode(x, y) {
    sfx.boom();
    this.ui.vibrate?.(60);
    for (let i = 0; i < 26; i++) {
      const a = rand(0, TAU), s = rand(60, 320);
      this.particles.push({
        kind: 'dot', x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, g: 300,
        life: rand(0.3, 0.7), max: 0.7, size: rand(3, 8),
        color: ['#fde047', '#fb923c', '#ef4444', '#fff7ed'][i % 4],
      });
    }
  }

  popup(text, x, y, color, life = 1.4) {
    this.particles.push({ kind: 'text', text, x, y, vx: 0, vy: -40, g: 0, life, max: life, color });
  }

  // ---------- отрисовка ----------
  render() {
    const ctx = this.ctx;
    ctx.setTransform(this.scale, 0, 0, this.scale, 0, 0);
    const H = this.H;
    drawBackground(ctx, W, H, this.camY, this.state === 'menu' ? 0 : this.maxClimb, this.t);

    ctx.save();
    ctx.translate(0, -this.camY);
    if (this.camY + H > 0) drawHills(ctx, W);
    if (this.state !== 'menu' && store.best > 0) {
      const y = -store.best;
      if (y > this.camY - 20 && y < this.camY + H + 20) drawRecordLine(ctx, W, y, store.best);
    }
    const top = this.camY - 60, bot = this.camY + H + 60;
    for (const pl of this.platforms) if (pl.y > top && pl.y < bot) drawPlatform(ctx, pl, this.t);
    for (const it of this.items) {
      const pl = it.plat;
      if (pl.y > top && pl.y < bot) {
        ctx.globalAlpha = pl.alpha;
        drawItem(ctx, it.kind, pl.x + it.ox, pl.y, this.t, it);
        ctx.globalAlpha = 1;
      }
    }
    for (const e of this.enemies) if (e.y > top - 200 && e.y < bot + 60) drawEnemy(ctx, e, this.t);
    for (const b of this.bullets) drawBullet(ctx, b, this.t);
    this.drawPlayer(ctx);
    this.drawParticles(ctx);
    ctx.restore();

    if (this.state !== 'menu') this.drawHud(ctx);
  }

  drawPlayer(ctx) {
    const p = this.p;
    const o = {
      x: p.x, y: p.y, face: p.face, t: this.t,
      squash: p.squash - clamp(-p.vy / 9000, -0.06, 0.1),
      look: p.shootT > 0 ? 'up' : null,
      dead: p.dead && this.deathReason !== 'fall',
      dizzy: p.dead && (this.deathReason === 'monster' || this.deathReason === 'ufo'),
      scale: p.scale,
      rot: p.flip > 0 ? (1 - p.flip / 0.75) * TAU * p.face : p.rot,
      propeller: p.flight?.kind === 'propeller',
      jetpack: p.flight?.kind === 'jetpack',
      boots: p.boots > 0,
    };
    for (const off of [0, -W, W]) {
      if (off === -W && p.x < W - 32) continue;
      if (off === W && p.x > 32) continue;
      o.x = p.x + off;
      drawHero(ctx, o);
      if (p.shield > 0) drawShield(ctx, o.x, p.y, this.t, p.shield);
    }
  }

  drawParticles(ctx) {
    for (const q of this.particles) {
      const a = clamp(q.life / q.max, 0, 1);
      ctx.globalAlpha = a;
      if (q.kind === 'dot') {
        ctx.fillStyle = q.color;
        ctx.beginPath();
        ctx.arc(q.x, q.y, q.size * (0.4 + a * 0.6), 0, TAU);
        ctx.fill();
      } else if (q.kind === 'piece') {
        ctx.save();
        ctx.translate(q.x, q.y);
        ctx.rotate(q.rot);
        ctx.fillStyle = q.color;
        ctx.fillRect(-q.size / 2, -q.size / 2, q.size, q.size * 0.6);
        ctx.restore();
      } else if (q.kind === 'gear') {
        ctx.save();
        ctx.translate(q.x, q.y);
        ctx.rotate(q.rot);
        drawItem(ctx, q.item, 0, 12, this.t, null);
        ctx.restore();
      } else if (q.kind === 'text') {
        ctx.globalAlpha = Math.min(1, a * 2);
        ctx.font = `900 26px ${FONT}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.lineJoin = 'round';
        ctx.lineWidth = 6;
        ctx.strokeStyle = 'rgba(30,27,75,.7)';
        ctx.strokeText(q.text, q.x, q.y);
        ctx.fillStyle = q.color;
        ctx.fillText(q.text, q.x, q.y);
      }
    }
    ctx.globalAlpha = 1;
  }

  drawHud(ctx) {
    const p = this.p;
    const top = this.safeTop + 12;
    ctx.save();
    ctx.font = `900 32px ${FONT}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 7;
    ctx.strokeStyle = 'rgba(30,27,75,.55)';
    ctx.strokeText(String(this.score), 16, top);
    ctx.fillStyle = '#fff';
    ctx.fillText(String(this.score), 16, top);

    let y = top + 46;
    const bar = (kind, frac, label) => {
      ctx.save();
      ctx.translate(30, y + 16);
      ctx.scale(0.8, 0.8);
      drawItem(ctx, kind, 0, kind === 'jetpack' ? 18 : 12, this.t, null);
      ctx.restore();
      if (label) {
        ctx.font = `900 18px ${FONT}`;
        ctx.textBaseline = 'middle';
        ctx.lineWidth = 5;
        ctx.strokeText(label, 50, y + 14);
        ctx.fillText(label, 50, y + 14);
      } else {
        ctx.fillStyle = 'rgba(30,27,75,.45)';
        rr(ctx, 50, y + 9, 74, 10, 5);
        ctx.fill();
        ctx.fillStyle = frac < 0.25 ? '#f87171' : '#fde047';
        rr(ctx, 50, y + 9, Math.max(10, 74 * frac), 10, 5);
        ctx.fill();
        ctx.fillStyle = '#fff';
      }
      y += 34;
    };
    ctx.strokeStyle = 'rgba(30,27,75,.55)';
    ctx.fillStyle = '#fff';
    if (p.flight) bar(p.flight.kind, p.flight.t / p.flight.max);
    if (p.shield > 0) bar('shield', p.shield / SHIELD_TIME);
    if (p.boots > 0) bar('boots', 0, `×${p.boots}`);
    ctx.restore();
  }
}

