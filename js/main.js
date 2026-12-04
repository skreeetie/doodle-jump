import { Game } from './game.js';
import { store, save, addScore, resetScores } from './storage.js';
import { unlock, setSound, sfx } from './audio.js';
import { input, initInput, requestTilt, resetInput } from './input.js';
import { drawIcon } from './art.js';

const $ = s => document.querySelector(s);
const canvas = $('#game');

const isTouch = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent)
  || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isStandalone = () => matchMedia('(display-mode: standalone)').matches
  || matchMedia('(display-mode: fullscreen)').matches || navigator.standalone === true;

if (!store.control) {
  store.control = isTouch && 'DeviceOrientationEvent' in window ? 'tilt' : 'touch';
  save();
}
input.mode = store.control;
input.sens = store.sens;
setSound(store.sound);

const REASONS = {
  fall: 'Пуфик сорвался вниз!',
  monster: 'Пуфика поймал монстр!',
  ufo: 'Пуфика похитили пришельцы!',
  hole: 'Пуфика засосала чёрная дыра!',
};

// ---------- интерфейс ----------
const SCREENS = ['menu', 'pause', 'over', 'settings', 'help', 'scores'];
let current = 'menu';
let settingsReturn = 'menu';

function show(name) {
  current = name;
  for (const s of SCREENS) $('#scr-' + s).classList.toggle('hidden', s !== name);
  const playing = name === null;
  input.enabled = playing;
  $('#btn-pause').classList.toggle('hidden', !playing);
  $('#btn-fire').classList.toggle('hidden', !(playing && input.mode === 'touch'));
  if (!playing) resetInput();
  if (name === 'menu') $('#menu-best').textContent = store.best;
}

let toastTimer = 0;
function toast(text, ms = 2600) {
  const el = $('#toast');
  el.textContent = text;
  el.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.add('hidden'), ms);
}

function vibrate(p) {
  if (store.vibro && navigator.vibrate) {
    try { navigator.vibrate(p); } catch { /* не поддерживается */ }
  }
}

const fmtTime = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

const game = new Game(canvas, {
  vibrate,
  onOver(r) {
    const record = addScore(r.score);
    $('#over-reason').textContent = REASONS[r.reason] || '';
    $('#over-score').textContent = r.score;
    $('#over-best').textContent = store.best;
    $('#over-kills').textContent = r.kills;
    $('#over-time').textContent = fmtTime(r.time);
    $('#over-new').classList.toggle('hidden', !record || r.score === 0);
    show('over');
    wake(false);
  },
  onNoTilt() {
    input.mode = 'touch';
    show(null);
    showTouchHint();
    toast('Датчик наклона не отвечает — включено управление касаниями', 3500);
  },
});

// ---------- игровой процесс ----------
async function startGame() {
  unlock();
  input.mode = store.control;
  if (input.mode === 'tilt') {
    const ok = await requestTilt();
    if (!ok) {
      input.mode = 'touch';
      toast('Нет доступа к датчику наклона — включены касания', 3500);
    }
  }
  resetInput();
  game.start();
  show(null);
  if (input.mode === 'touch') showTouchHint();
  wake(true);
}

function showTouchHint() {
  const el = $('#touch-hint');
  el.classList.add('hidden');
  void el.offsetWidth;
  el.classList.remove('hidden');
  setTimeout(() => el.classList.add('hidden'), 2700);
}

function pauseGame() {
  if (game.state !== 'play') return;
  game.pause();
  show('pause');
  wake(false);
}

function resumeGame() {
  if (game.state !== 'paused') return;
  unlock();
  show(null);
  game.resume();
  wake(true);
}

function toMenu() {
  game.toMenu();
  show('menu');
  wake(false);
}

// ---------- кнопки ----------
const on = (sel, fn) => $(sel).addEventListener('click', e => {
  unlock();
  sfx.click();
  fn(e);
});

on('#btn-play', startGame);
on('#btn-again', startGame);
on('#btn-restart', startGame);
on('#btn-resume', resumeGame);
on('#btn-pause-menu', toMenu);
on('#btn-over-menu', toMenu);
$('#btn-pause').addEventListener('click', pauseGame);
on('#btn-settings', () => { settingsReturn = 'menu'; openSettings(); });
on('#btn-pause-settings', () => { settingsReturn = 'pause'; openSettings(); });
on('#btn-settings-back', () => show(settingsReturn));
on('#btn-help', () => { show('help'); renderHelp(); $('#scr-help .panel').scrollTop = 0; });
on('#btn-help-back', () => show('menu'));
on('#btn-scores', () => { renderScores(); show('scores'); });
on('#btn-scores-back', () => show('menu'));

// ---------- настройки ----------
function openSettings() {
  syncSettings();
  show('settings');
}

function syncSettings() {
  for (const b of document.querySelectorAll('#seg-control button')) {
    b.classList.toggle('on', b.dataset.v === store.control);
  }
  $('#control-hint').textContent = store.control === 'tilt'
    ? 'Наклоняй телефон. Тап по экрану — выстрел.'
    : 'Держи палец слева или справа. Выстрел — кнопкой внизу.';
  $('#field-sens').classList.toggle('hidden', store.control !== 'tilt');
  $('#inp-sens').value = store.sens;
  $('#sens-val').textContent = Number(store.sens).toFixed(1);
  $('#inp-sound').checked = store.sound;
  $('#inp-vibro').checked = store.vibro;
}

for (const b of document.querySelectorAll('#seg-control button')) {
  b.addEventListener('click', async () => {
    sfx.click();
    store.control = b.dataset.v;
    save();
    if (store.control === 'tilt') {
      const ok = await requestTilt();
      if (!ok) toast('Браузер не дал доступ к датчику наклона', 3000);
    }
    if (game.state === 'paused') input.mode = store.control;
    syncSettings();
  });
}
$('#inp-sens').addEventListener('input', e => {
  store.sens = Number(e.target.value);
  input.sens = store.sens;
  $('#sens-val').textContent = store.sens.toFixed(1);
  save();
});
$('#inp-sound').addEventListener('change', e => {
  store.sound = e.target.checked;
  setSound(store.sound);
  unlock();
  sfx.click();
  save();
});
$('#inp-vibro').addEventListener('change', e => {
  store.vibro = e.target.checked;
  save();
  vibrate(30);
});
on('#btn-reset', () => {
  if (confirm('Сбросить все рекорды?')) {
    resetScores();
    toast('Рекорды сброшены');
  }
});

// ---------- как играть / рекорды ----------
let helpDrawn = false;
function renderHelp() {
  if (helpDrawn) return;
  helpDrawn = true;
  const dpr = Math.min(window.devicePixelRatio || 1, 3);
  for (const c of document.querySelectorAll('canvas[data-icon]')) {
    c.width = 56 * dpr;
    c.height = 56 * dpr;
    const ctx = c.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 28 * dpr, 28 * dpr);
    drawIcon(ctx, c.dataset.icon);
  }
}

function renderScores() {
  const list = $('#scores-list');
  list.innerHTML = '';
  if (!store.scores.length) {
    const li = document.createElement('li');
    li.className = 'empty';
    li.textContent = 'Пока пусто — сыграй первую игру!';
    list.append(li);
  }
  for (const r of store.scores) {
    const li = document.createElement('li');
    const b = document.createElement('b');
    b.textContent = r.s;
    const small = document.createElement('small');
    small.textContent = new Date(r.d).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' });
    li.append(b, small);
    list.append(li);
  }
  $('#scores-games').textContent = store.games ? `Сыграно игр: ${store.games}` : '';
}

// ---------- ввод и системные события ----------
initInput(canvas, {
  fireButton: $('#btn-fire'),
  onPause() {
    if (game.state === 'play') pauseGame();
    else if (game.state === 'paused' && current === 'pause') resumeGame();
  },
});

document.addEventListener('visibilitychange', () => {
  if (document.hidden) pauseGame();
  else if (game.state === 'play' || game.state === 'paused') wake(game.state === 'play');
});
window.addEventListener('pagehide', pauseGame);

const onResize = () => game.resize();
window.addEventListener('resize', onResize);
window.addEventListener('orientationchange', () => setTimeout(onResize, 200));
if ('ResizeObserver' in window) new ResizeObserver(onResize).observe(canvas);

// не даём экрану гаснуть во время игры
let lock = null;
async function wake(want) {
  try {
    if (want && 'wakeLock' in navigator && !lock && !document.hidden) {
      lock = await navigator.wakeLock.request('screen');
      lock.addEventListener('release', () => { lock = null; });
    } else if (!want && lock) {
      await lock.release();
      lock = null;
    }
  } catch { /* не поддерживается */ }
}

// ---------- установка PWA ----------
let deferredPrompt = null;
const installBtn = $('#btn-install');
window.addEventListener('beforeinstallprompt', e => {
  e.preventDefault();
  deferredPrompt = e;
  installBtn.classList.remove('hidden');
});
window.addEventListener('appinstalled', () => {
  installBtn.classList.add('hidden');
  toast('Готово! Небоскок на главном экране');
});
if (isIOS && !isStandalone()) installBtn.classList.remove('hidden');
on('#btn-install', async () => {
  if (deferredPrompt) {
    deferredPrompt.prompt();
    await deferredPrompt.userChoice.catch(() => null);
    deferredPrompt = null;
    installBtn.classList.add('hidden');
  } else if (isIOS) {
    toast('Нажми «Поделиться» внизу Safari, затем «На экран „Домой“»', 5000);
  }
});

if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}

show('menu');
if (new URLSearchParams(location.search).has('debug')) window.game = game;
