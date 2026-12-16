// 教材（文法・単語）の読み込みと、出題の組み立て
import * as store from './store.js';

export const units = [];      // 文法単元（no 順）
export const unitById = {};
export const questionById = {};
export const prompts = [];   // ライティングのお題
export const promptById = {};
export const topics = [];    // スピーキングのお題
export const topicById = {};
export const words = [];
export const wordById = {};

export async function loadAll() {
  const idx = await (await fetch('data/index.json')).json();
  const us = await Promise.all(idx.grammar.map(id => fetch(`data/grammar/${id}.json`).then(r => r.json())));
  us.sort((a, b) => a.no - b.no);
  for (const u of us) {
    units.push(u);
    unitById[u.id] = u;
    for (const q of u.questions) { q.unit = u.id; questionById[q.id] = q; }
  }
  try {
    for (const p of await (await fetch('data/writing/prompts.json')).json()) { prompts.push(p); promptById[p.id] = p; }
  } catch (e) { console.warn('お題を読み込めませんでした', e); }
  try {
    for (const t of await (await fetch('data/speaking/topics.json')).json()) { topics.push(t); topicById[t.id] = t; }
  } catch (e) { console.warn('スピーキングのお題を読み込めませんでした', e); }
  const vs = await Promise.all(idx.vocab.map(f => fetch(`data/vocab/${f}.json`).then(r => r.json())));
  for (const list of vs) for (const w of list) {
    if (wordById[w.id]) continue;
    words.push(w);
    wordById[w.id] = w;
  }
}

// ---- 文法の成績 ----
// 答えも根拠も正しければ「できた」（根拠を聞いていないときは答えだけで判断）
export const good = a => !!a && a.ok && a.r !== false;
function latestAnswers() {
  const latest = {};
  for (const a of store.get().answers) latest[a.q] = a;
  return latest;
}

export function unitStats(uid) {
  const u = unitById[uid];
  const s = store.get();
  const mine = s.answers.filter(a => a.u === uid);
  const recent = mine.slice(-10);
  const acc = recent.length ? recent.filter(a => a.ok).length / recent.length : null;
  const latest = latestAnswers();
  const correctDistinct = u.questions.filter(q => good(latest[q.id])).length;
  const level = Math.floor((correctDistinct / u.questions.length) * 5); // 0〜5
  const lastDiag = [...s.diag].reverse().find(d => d.res[uid]);
  const diagRes = lastDiag?.res[uid] || null;
  let mark;
  if (recent.length >= 6) mark = acc >= 0.8 ? 'ok' : acc >= 0.5 ? 'vague' : 'ng';
  else mark = diagRes;
  return {
    answered: mine.length, recent: recent.length, acc, level, correctDistinct,
    total: u.questions.length, diag: diagRes, mark,
    read: !!s.unitRead[uid],
    wrongNow: u.questions.filter(q => latest[q.id] && !good(latest[q.id])).length,
  };
}

export const MARK = { ok: '○', vague: '△', ng: '×', null: '－' };
export const MARK_TEXT = { ok: 'できている', vague: 'あいまい', ng: '分かっていない', null: '未判定' };

// 今日の文法の単元を選ぶ：授業の予習 → ×の単元 → △ → 未判定 → ○
export function pickUnit() {
  const s = store.get();
  const next = (s.settings.nextUnits || []).filter(id => unitById[id]);
  if (next.length) return next[0];
  const rank = { ng: 0, vague: 1, null: 2, undefined: 2, ok: 3 };
  const sorted = units
    .map(u => ({ u, st: unitStats(u.id) }))
    .sort((a, b) => (rank[a.st.mark] - rank[b.st.mark]) || (a.st.level - b.st.level) || (a.u.no - b.u.no));
  // 今日すでにこの単元で8問以上解いていたら次の候補へ
  const t0 = new Date(); t0.setHours(0, 0, 0, 0);
  const doneToday = uid => s.answers.filter(a => a.u === uid && a.t >= t0.getTime()).length >= 8;
  return (sorted.find(x => !doneToday(x.u.id)) || sorted[0]).u.id;
}

// 単元の練習問題を選ぶ：前回まちがえた問題 → まだ解いていない問題（易しい順） → 古い順
export function pickQuestions(uid, n = 8) {
  const u = unitById[uid];
  const latest = latestAnswers();
  const wrong = u.questions.filter(q => latest[q.id] && !good(latest[q.id]));
  const fresh = u.questions.filter(q => !latest[q.id]).sort((a, b) => a.lv - b.lv);
  const old = u.questions.filter(q => good(latest[q.id])).sort((a, b) => latest[a.id].t - latest[b.id].t);
  return [...shuffle(wrong), ...fresh, ...old].slice(0, n);
}

// 全単元から「前回まちがえた問題」を集める
export function wrongQuestions(n = 10) {
  const latest = latestAnswers();
  return shuffle(Object.values(latest).filter(a => !good(a)).map(a => questionById[a.q]).filter(Boolean)).slice(0, n);
}

// 前回の診断で出した問題と、まちがえた問題（答えか根拠）
export function diagHistory(rec) {
  if (!rec) return null;
  if (rec.qids) return { qids: rec.qids, wrong: new Set(rec.wrong || []) };
  // 古い記録（出題の一覧を残していなかったころ）：最初の固定の問題と、その時点の診断での答えから復元
  const s = store.get();
  const qids = units.flatMap(u => u.questions.filter(q => q.diag).map(q => q.id));
  const last = {};
  for (const a of s.answers) if (a.src === 'diag' && a.t <= rec.t + 1000) last[a.q] = a;
  return { qids, wrong: new Set(qids.filter(id => !good(last[id]))) };
}

// 診断テストの出題：各単元の「基本・標準・発展」1問ずつ。
// 前回まちがえた問題はそのまま残し、合っていた問題は同じ単元・同じレベルの別の問題に入れ替える
export function diagQuestions() {
  const s = store.get();
  const recs = s.diag || [];
  const h1 = diagHistory(recs[recs.length - 1]);
  if (!h1) return units.flatMap(u => u.questions.filter(q => q.diag).sort((a, b) => a.lv - b.lv));
  const h2 = diagHistory(recs[recs.length - 2]);
  const recent = new Set([...h1.qids, ...(h2 ? h2.qids : [])]);
  const latest = {};
  for (const a of s.answers) latest[a.q] = a;
  const rank = q => !latest[q.id] ? 0 : !good(latest[q.id]) ? 1 : 2; // 未解答 → まちがえた → できた
  const prev = new Set(h1.qids);
  return units.flatMap(u => [1, 2, 3].map(lv => {
    const old = u.questions.find(q => prev.has(q.id) && q.lv === lv);
    if (old && h1.wrong.has(old.id)) return old;
    const pool = u.questions.filter(q => q.lv === lv && q.id !== old?.id);
    const fresh = pool.filter(q => !recent.has(q.id));
    const cand = shuffle(fresh.length ? fresh : pool).sort((a, b) => rank(a) - rank(b));
    return cand[0] || old;
  }).filter(Boolean));
}

export function judgeDiag(sc) {
  const res = {};
  for (const [uid, [c, t]] of Object.entries(sc)) {
    const r = c / t;
    res[uid] = r >= 0.99 ? 'ok' : r >= 0.6 ? 'vague' : 'ng';
  }
  return res;
}

// ---- 単語 ----
export function vocabQueue(mode = 'normal') {
  const s = store.get();
  const now = store.today();
  const due = words.filter(w => s.srs[w.id] && s.srs[w.id].due <= now)
    .sort((a, b) => s.srs[a.id].due.localeCompare(s.srs[b.id].due));
  const reviewMax = mode === 'short' ? 20 : 40;
  const reviews = due.slice(0, reviewMax);
  let fresh = [];
  if (mode !== 'short') {
    const introducedToday = Object.values(s.srs).filter(c => c.first === now).length;
    const nNew = Math.max(0, (s.settings.newPerDay ?? 10) - introducedToday);
    // 易しい語から。同じレベル内はアルファベット順にならないよう、決まった順でばらす
    fresh = words.filter(w => !s.srs[w.id])
      .sort((a, b) => (a.lv - b.lv) || (hash(a.id) - hash(b.id))).slice(0, nNew);
  }
  return { reviews, fresh, dueTotal: due.length };
}

function hash(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

export function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
