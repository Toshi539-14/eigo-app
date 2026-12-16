// 添削に出す提出物（ライティング・説明の練習・単語の例文）
// GitHub の eigo-data/submissions/<id>.json に1件1ファイルで置く。
// アプリは「新しく作る」だけ。Claude Code が feedback を書き込み status を reviewed にする。
import * as sync from './sync.js';
import { today } from './store.js';

const KEY = 'eigo.subs.v1';
const DIR = 'submissions';

function load() {
  try { return { items: {}, shas: {}, outbox: [], seen: {}, ...JSON.parse(localStorage.getItem(KEY)) }; }
  catch { return { items: {}, shas: {}, outbox: [], seen: {} }; }
}
let db = load();
function save() { localStorage.setItem(KEY, JSON.stringify(db)); listeners.forEach(f => f()); }
const listeners = [];
export function onChange(f) { listeners.push(f); }

export function all() {
  return Object.values(db.items).sort((a, b) => b.createdAt - a.createdAt);
}
export function get(id) { return db.items[id]; }
export function isPending(id) { return db.outbox.includes(id); }
export function isSeen(id) { return !!db.seen[id]; }
export function markSeen(id) { if (!db.seen[id]) { db.seen[id] = Date.now(); save(); } }
export function unseenReviewed() { return all().filter(s => s.status === 'reviewed' && !db.seen[s.id]); }
export function waiting() { return all().filter(s => s.status === 'submitted'); }

// 同じお題（単元・単語）の提出をまとめる（新しい順）
export function byRef(type, ref) {
  return all().filter(s => s.type === type && s.ref === ref);
}
// 書き直しの系列（最初の版 → 最新）
export function chain(sub) {
  const out = [sub];
  let p = sub;
  while (p.parent && db.items[p.parent]) { p = db.items[p.parent]; out.unshift(p); }
  return out;
}

function makeId(type, ref) {
  const r = String(ref).replace(/[^a-zA-Z0-9-]/g, '-').slice(0, 20);
  return `${today()}_${type}_${r}_${Math.random().toString(36).slice(2, 6)}`;
}

// 提出する（オフラインでも受け付け、次の同期で送る）
export function submit({ type, ref, title, prompt, answer, parent = null, meta = {} }) {
  const prev = parent ? db.items[parent] : null;
  const sub = {
    id: makeId(type, ref),
    type, ref, title, prompt, answer,
    version: prev ? (prev.version || 1) + 1 : 1,
    parent,
    meta,
    createdAt: Date.now(),
    createdDate: today(),
    status: 'submitted',
    feedback: null,
  };
  db.items[sub.id] = sub;
  db.outbox.push(sub.id);
  save();
  sync.syncSoon(500);
  return sub;
}

// Claudeアプリで添削した結果を保存する（次の同期で GitHub のファイルも更新）
export function saveFeedback(id, fb) {
  const sub = db.items[id];
  if (!sub) return;
  sub.feedback = fb;
  sub.status = 'reviewed';
  db.seen[id] = Date.now();
  if (!db.outbox.includes(id)) {           // まだ送っていなければ、送るときに添削ごと送られる
    db.updates = [...new Set([...(db.updates || []), id])];
  }
  save();
  sync.syncSoon(500);
}

// 同期：未送信を送る → 一覧を見て、変わったファイルだけ取ってくる
async function syncSubs() {
  // アプリで添削した結果を GitHub のファイルに書き込む
  for (const id of [...(db.updates || [])]) {
    const sub = db.items[id];
    const path = `${DIR}/${id}.json`;
    const remote = await sync.getFile(path);
    let ok = true;
    if (remote) {
      const r = JSON.parse(remote.text);
      // Mac の Claude Code がすでに添削していたら、そちらを残す
      if (r.status === 'reviewed') { db.items[id] = r; db.shas[path] = remote.sha; ok = false; }
    }
    if (ok && sub) {
      const res = await sync.putFile(path, JSON.stringify(sub, null, 2), remote?.sha, `Claudeアプリで添削：${sub.title}`);
      db.shas[path] = res.content?.sha;
    }
    db.updates = db.updates.filter(x => x !== id);
    save();
  }
  for (const id of [...db.outbox]) {
    const sub = db.items[id];
    if (!sub) { db.outbox = db.outbox.filter(x => x !== id); continue; }
    try {
      const r = await sync.putFile(`${DIR}/${id}.json`, JSON.stringify(sub, null, 2), undefined, `提出：${sub.title}`);
      db.shas[`${DIR}/${id}.json`] = r.content?.sha;
    } catch (e) {
      if (e.status !== 422) throw e; // 422 = すでにある（前回送れていた）
    }
    db.outbox = db.outbox.filter(x => x !== id);
    save();
  }
  const files = await sync.listDir(DIR);
  let changed = false;
  for (const f of files) {
    if (!f.name.endsWith('.json') || db.shas[f.path] === f.sha) continue;
    const file = await sync.getFile(f.path);
    if (!file) continue;
    try {
      const sub = JSON.parse(file.text);
      db.items[sub.id] = sub;
      db.shas[f.path] = file.sha;
      changed = true;
    } catch (e) { console.warn('読めない提出ファイル', f.path, e); }
  }
  if (changed) save();
}
sync.addTask(syncSubs);

// 英単語の数を数える
export function wordCount(text) {
  return (String(text).match(/[A-Za-z0-9]+(?:['’-][A-Za-z0-9]+)*/g) || []).length;
}
