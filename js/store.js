// 学習データの保存（スマホ内 localStorage）と、同期のための統合（マージ）
const KEY = 'eigo.state.v1';
const MAX_ANSWERS = 6000;

export function today(d = new Date()) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function addDays(dateStr, n) {
  const [y, m, d] = dateStr.split('-').map(Number);
  return today(new Date(y, m - 1, d + n));
}

export function daysBetween(a, b) {
  const [y1, m1, d1] = a.split('-').map(Number);
  const [y2, m2, d2] = b.split('-').map(Number);
  return Math.round((new Date(y2, m2 - 1, d2) - new Date(y1, m1 - 1, d1)) / 86400000);
}

export function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

function empty() {
  return {
    v: 1,
    updatedAt: 0,
    days: {},          // { "2026-12-15": { sec, n, done: { vocab, grammar } } }
    answers: [],       // 文法の解答履歴 [{ id, q, u, ok, t, src }]
    voided: [],        // 「答え直す」「前の問題に戻る」で取り消した解答の id（同期で復活しないように残す）
    diag: [],          // 診断テスト結果 [{ id, date, t, res: { unit: ok|vague|ng }, sc: { unit: [正解, 問題数] }, rs: 根拠まで正解の数（根拠を聞いたときだけ）, qids: 出した問題, wrong: まちがえた問題 }]
    diagProgress: null,// 診断テストの途中経過 { t, qids, idx, ans: { qid: true/false }, rans: 根拠 { qid: true/false } }
    srs: {},           // 単語 { wordId: { due, iv, ef, reps, lapses, last, first } }
    notes: [],         // つまずきメモ [{ id, u, text, t, del }]
    explains: {},      // 生徒に説明する練習 { unit: { text, t } }
    unitRead: {},      // 解説を読んだ時刻 { unit: t }
    settings: { nextUnits: [], newPerDay: 10, t: 0 },
  };
}

let state = load();
const listeners = [];

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return empty();
    return { ...empty(), ...JSON.parse(raw) };
  } catch (e) {
    console.error(e);
    return empty();
  }
}

export function get() { return state; }

export function save() {
  state.updatedAt = Date.now();
  localStorage.setItem(KEY, JSON.stringify(state));
  listeners.forEach(f => f());
}

export function onChange(f) { listeners.push(f); }

export function replace(newState) {
  state = { ...empty(), ...newState };
  localStorage.setItem(KEY, JSON.stringify(state));
  listeners.forEach(f => f());
}

export function day(date = today()) {
  if (!state.days[date]) state.days[date] = { sec: 0, n: 0, done: {} };
  if (!state.days[date].done) state.days[date].done = {};
  return state.days[date];
}

export function addSeconds(sec) {
  day().sec += sec;
  save();
}

export function markDone(key) {
  day().done[key] = true;
  save();
}

export function recordAnswer(q, unit, ok, src = 'practice', r = null) {
  const a = { id: uid(), q, u: unit, ok, t: Date.now(), src };
  if (r === true || r === false) a.r = r;   // 根拠も正しく選べたか
  state.answers.push(a);
  if (state.answers.length > MAX_ANSWERS) state.answers = state.answers.slice(-MAX_ANSWERS);
  day().n += 1;
  save();
  return a.id;
}

// 解答を取り消す（答え直す・前の問題に戻る）
export function undoAnswer(id) {
  if (!id) return;
  state.answers = state.answers.filter(a => a.id !== id);
  state.voided = [...(state.voided || []).filter(x => x !== id), id].slice(-1000);
  uncountItem();
  save();
}

export function uncountItem() {
  day().n = Math.max(0, (day().n || 0) - 1);
}

export function countItem() {
  day().n += 1;
}

// ---- 連続日数 ----
function studied(d) {
  const x = state.days[d];
  return x && (x.n > 0 || x.sec >= 60);
}

export function streak() {
  let d = today();
  if (!studied(d)) d = addDays(d, -1);
  let n = 0;
  while (studied(d)) { n++; d = addDays(d, -1); }
  return n;
}

export function longestStreak() {
  const ds = Object.keys(state.days).filter(studied).sort();
  let best = 0, cur = 0, prev = null;
  for (const d of ds) {
    cur = prev && daysBetween(prev, d) === 1 ? cur + 1 : 1;
    best = Math.max(best, cur);
    prev = d;
  }
  return best;
}

export function totalMinutes() {
  return Math.round(Object.values(state.days).reduce((s, x) => s + (x.sec || 0), 0) / 60);
}

export function isStudied(d) { return studied(d); }

// ---- 同期のための統合（2台で使っても記録が消えないようにする） ----
export function merge(a, b) {
  a = { ...empty(), ...a };
  b = { ...empty(), ...b };
  const out = empty();

  for (const d of new Set([...Object.keys(a.days), ...Object.keys(b.days)])) {
    const x = a.days[d] || {}, y = b.days[d] || {};
    out.days[d] = {
      sec: Math.max(x.sec || 0, y.sec || 0),
      n: Math.max(x.n || 0, y.n || 0),
      done: { ...(x.done || {}), ...(y.done || {}) },
    };
    const sx = x.speak, sy = y.speak;
    if (sx || sy) out.days[d].speak = !sx ? sy : !sy ? sx : ((sy.t || 0) > (sx.t || 0) ? sy : sx);
  }

  const byId = (arr1, arr2) => {
    const m = new Map();
    for (const it of [...arr1, ...arr2]) {
      const old = m.get(it.id);
      if (!old || (it.t || 0) >= (old.t || 0)) m.set(it.id, it);
    }
    return [...m.values()].sort((p, q) => (p.t || 0) - (q.t || 0));
  };
  out.voided = [...new Set([...(a.voided || []), ...(b.voided || [])])].slice(-1000);
  const voided = new Set(out.voided);
  out.answers = byId(a.answers, b.answers).filter(x => !voided.has(x.id)).slice(-MAX_ANSWERS);
  out.diag = byId(a.diag, b.diag);
  out.notes = byId(a.notes, b.notes);

  for (const w of new Set([...Object.keys(a.srs), ...Object.keys(b.srs)])) {
    const x = a.srs[w], y = b.srs[w];
    out.srs[w] = !x ? y : !y ? x : ((y.last || 0) > (x.last || 0) ? y : x);
  }

  for (const u of new Set([...Object.keys(a.explains), ...Object.keys(b.explains)])) {
    const x = a.explains[u], y = b.explains[u];
    out.explains[u] = !x ? y : !y ? x : (y.t > x.t ? y : x);
  }
  for (const u of new Set([...Object.keys(a.unitRead), ...Object.keys(b.unitRead)])) {
    out.unitRead[u] = Math.max(a.unitRead[u] || 0, b.unitRead[u] || 0);
  }
  out.settings = (b.settings?.t || 0) > (a.settings?.t || 0) ? b.settings : a.settings;
  const pa = a.diagProgress, pb = b.diagProgress;
  out.diagProgress = !pa ? pb : !pb ? pa : (pb.t > pa.t ? pb : pa);
  // 診断が完了していれば途中経過は捨てる
  if (out.diagProgress && out.diag.some(x => x.t >= out.diagProgress.t)) out.diagProgress = null;
  out.updatedAt = Math.max(a.updatedAt || 0, b.updatedAt || 0);
  return out;
}
