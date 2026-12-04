const KEY = 'neboskok-v1';

const defaults = {
  best: 0,
  scores: [],      // [{ s: очки, d: timestamp }]
  games: 0,
  control: null,   // 'tilt' | 'touch'
  sens: 1,
  sound: true,
  vibro: true,
};

function load() {
  try {
    return { ...defaults, ...JSON.parse(localStorage.getItem(KEY) || '{}') };
  } catch {
    return { ...defaults };
  }
}

export const store = load();

export function save() {
  try { localStorage.setItem(KEY, JSON.stringify(store)); } catch { /* приватный режим */ }
}

/** Сохраняет результат, возвращает true, если это новый рекорд. */
export function addScore(score) {
  store.games++;
  const record = score > store.best;
  if (record) store.best = score;
  if (score > 0) {
    store.scores.push({ s: score, d: Date.now() });
    store.scores.sort((a, b) => b.s - a.s);
    store.scores = store.scores.slice(0, 10);
  }
  save();
  return record;
}

export function resetScores() {
  store.best = 0;
  store.scores = [];
  store.games = 0;
  save();
}
