// GitHub の非公開リポジトリ（eigo-data）と学習データを同期する
import * as store from './store.js';

const CFG_KEY = 'eigo.sync';
const FILE = 'state.json';

export function config() {
  try { return JSON.parse(localStorage.getItem(CFG_KEY)) || {}; } catch { return {}; }
}
export function setConfig(cfg) { localStorage.setItem(CFG_KEY, JSON.stringify(cfg)); }
export function configured() {
  const c = config();
  return !!(c.owner && c.repo && c.token);
}

function b64encode(str) {
  const bytes = new TextEncoder().encode(str);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}
function b64decode(b64) {
  const bin = atob(b64.replace(/\n/g, ''));
  return new TextDecoder().decode(Uint8Array.from(bin, c => c.charCodeAt(0)));
}

async function api(path, opts = {}) {
  const c = config();
  const res = await fetch(`https://api.github.com/repos/${c.owner}/${c.repo}/contents/${path}`, {
    cache: 'no-store',
    ...opts,
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${c.token}`,
      ...(opts.headers || {}),
    },
  });
  return res;
}

export async function getFile(path) {
  const res = await api(path);
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(errorText(res.status));
  const j = await res.json();
  return { sha: j.sha, text: b64decode(j.content) };
}

// フォルダの中身の一覧（フォルダがまだ無ければ空）
export async function listDir(path) {
  const res = await api(path);
  if (res.status === 404) return [];
  if (!res.ok) throw new Error(errorText(res.status));
  const j = await res.json();
  return Array.isArray(j) ? j.filter(x => x.type === 'file') : [];
}

// 同期のついでに実行する処理（提出物の送受信など）
const extraTasks = [];
export function addTask(fn) { extraTasks.push(fn); }

export async function putFile(path, text, sha, message) {
  const res = await api(path, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ message, content: b64encode(text), ...(sha ? { sha } : {}) }),
  });
  if (!res.ok) {
    const e = new Error(errorText(res.status));
    e.status = res.status;
    throw e;
  }
  return res.json();
}

function errorText(status) {
  if (status === 401) return '鍵（トークン）が正しくないか、期限切れです';
  if (status === 403) return '鍵（トークン）に書き込みの許可がありません';
  if (status === 404) return 'リポジトリが見つかりません（名前と鍵の対象を確認）';
  if (status === 409 || status === 422) return '同時に更新されました。もう一度同期してください';
  return `GitHub との通信でエラー（${status}）`;
}

let running = null;
const statusListeners = [];
export let lastStatus = { state: 'idle', text: '' };
function setStatus(state, text) {
  lastStatus = { state, text, at: Date.now() };
  statusListeners.forEach(f => f(lastStatus));
}
export function onStatus(f) { statusListeners.push(f); }

// 取ってくる → 統合 → 送る
export function syncNow() {
  if (!configured()) return Promise.resolve(false);
  if (running) return running;
  running = (async () => {
    setStatus('busy', '同期中…');
    try {
      for (let attempt = 0; attempt < 2; attempt++) {
        const remote = await getFile(FILE);
        let merged = store.get();
        if (remote) merged = store.merge(store.get(), JSON.parse(remote.text));
        store.replace(merged);
        const text = JSON.stringify(merged, null, 1);
        if (remote && remote.text === text) break;
        try {
          await putFile(FILE, text, remote?.sha, `学習記録を同期 ${store.today()}`);
          break;
        } catch (e) {
          if ((e.status === 409 || e.status === 422) && attempt === 0) continue;
          throw e;
        }
      }
      for (const fn of extraTasks) await fn();
      localStorage.setItem('eigo.lastSync', String(Date.now()));
      setStatus('ok', '同期しました');
      return true;
    } catch (e) {
      setStatus('error', navigator.onLine ? e.message : 'オフラインのため同期できません（次回まとめて送ります）');
      return false;
    } finally {
      running = null;
    }
  })();
  return running;
}

let timer = null;
export function syncSoon(ms = 3000) {
  if (!configured()) return;
  clearTimeout(timer);
  timer = setTimeout(syncNow, ms);
}

export function lastSyncAt() {
  return Number(localStorage.getItem('eigo.lastSync') || 0);
}
