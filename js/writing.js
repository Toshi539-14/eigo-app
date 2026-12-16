// ライティング・提出物・添削の表示
import * as store from './store.js';
import * as C from './content.js';
import * as sync from './sync.js';
import * as subs from './subs.js';
import { $main, esc, toast, render, go, copyText } from './ui.js';
import * as R from './review.js';

export const CAT = {
  'eiken-opinion': '英検2級 意見論述',
  'eiken-summary': '英検2級 要約',
  'wabun': '和文英訳',
  'jiyu': '自由英作文',
};
const CAT_ORDER = ['eiken-opinion', 'wabun', 'jiyu', 'eiken-summary', 'wabun'];
const TYPE = { writing: 'ライティング', explain: '生徒に説明', sentence: '単語の例文', speaking: 'スピーキング' };

// ---------- 小さな道具 ----------
export function scoreText(sub) {
  const fb = sub?.feedback;
  if (!fb) return '';
  if (fb.score && fb.score.max) return `${fb.score.total}/${fb.score.max}`;
  if (fb.grade) return `評価${fb.grade}`;
  return '添削済み';
}
function ratio(sub) {
  const sc = sub?.feedback?.score;
  return sc && sc.max ? sc.total / sc.max : null;
}

export function statusTag(sub) {
  if (!sub) return '<span class="mark null">未</span>';
  if (sub.status === 'submitted') return `<span class="mark vague">${subs.isPending(sub.id) ? '未送信' : '添削待ち'}</span>`;
  const isNew = !subs.isSeen(sub.id);
  return `<span class="mark ok">${esc(scoreText(sub))}${isNew ? ' 🆕' : ''}</span>`;
}

function latestFor(type, ref) { return subs.byRef(type, ref)[0]; }

export function promptText(p) {
  const lines = [`【${CAT[p.cat]}】${p.title}`, p.instructions];
  if (p.question) lines.push(`TOPIC / 問題: ${p.question}`);
  if (p.points) lines.push(`POINTS: ${p.points.join(' / ')}`);
  if (p.passage) lines.push(`本文:\n${p.passage}`);
  if (p.ja) lines.push(`日本文: ${p.ja}`);
  if (p.words) lines.push(`語数の目安: ${p.words[0]}〜${p.words[1]}語`);
  return lines.join('\n');
}

export function suggestPrompt() {
  if (!C.prompts.length) return null;
  const dayNo = Math.floor(Date.now() / 86400000);
  const cat = CAT_ORDER[dayNo % CAT_ORDER.length];
  const list = C.prompts.filter(p => p.cat === cat).sort((a, b) => a.lv - b.lv);
  const fresh = list.find(p => !latestFor('writing', p.id));
  if (fresh) return fresh;
  // すべて提出済みなら、点数が低かったものから
  return list.map(p => ({ p, r: ratio(latestFor('writing', p.id)) ?? 1 })).sort((a, b) => a.r - b.r)[0].p;
}

function syncWarning() {
  return sync.configured() ? '' :
    `<div class="banner small"><b>添削には同期の設定が必要です。</b>提出した答案はこのスマホに保存されますが、<a href="#/settings">設定</a>で GitHub と同期するまで Claude Code に届きません。</div>`;
}

// ---------- 添削結果の表示 ----------
export function renderFeedback(fb) {
  if (!fb) return '';
  let h = '';
  if (fb.score && fb.score.max) {
    h += `<div class="card"><div class="row between"><b>得点</b><span class="big" style="font-size:28px">${fb.score.total}<span class="muted" style="font-size:16px"> / ${fb.score.max}</span></span></div>
      ${(fb.score.items || []).length ? `<table>${fb.score.items.map(it => `<tr><td>${esc(it.name)}</td><td class="c" style="white-space:nowrap">${it.score}/${it.max}</td><td class="small">${esc(it.comment || '')}</td></tr>`).join('')}</table>` : ''}
    </div>`;
  }
  if (fb.grade) h += `<div class="card"><b>評価：${esc(fb.grade)}</b>${fb.gradeNote ? `<div class="small">${esc(fb.gradeNote)}</div>` : ''}</div>`;
  if (fb.summary) h += `<div class="card"><h3 style="margin-top:0">総評</h3><div style="white-space:pre-wrap">${esc(fb.summary)}</div></div>`;
  if ((fb.errors || []).length) {
    h += `<div class="card"><h3 style="margin-top:0">文法・語法のミス（${fb.errors.length}）</h3>
      ${fb.errors.map(e => {
        const u = C.unitById[e.unit];
        return `<div style="border-bottom:1px solid var(--line);padding:8px 0">
          <div><span style="text-decoration:line-through;color:var(--ng)">${esc(e.original)}</span></div>
          <div>→ <b style="color:var(--ok)">${esc(e.corrected)}</b></div>
          <div class="small" style="margin-top:4px">${esc(e.explanation || '')}</div>
          ${u ? `<a class="btn sub" style="padding:6px 10px;font-size:13px;margin-top:6px" href="#/quiz?unit=${u.id}&n=5">📘 ${esc(u.title)}の復習問題</a>` : (e.unit ? `<div class="muted small">関連：${esc(e.unit)}</div>` : '')}
        </div>`;
      }).join('')}</div>`;
  }
  if ((fb.better || []).length) {
    h += `<div class="card"><h3 style="margin-top:0">より自然な表現</h3>
      ${fb.better.map(b => `<div style="border-bottom:1px solid var(--line);padding:8px 0">
        <div class="muted">${esc(b.original)}</div><div>→ <b>${esc(b.natural)}</b></div>
        ${b.note ? `<div class="small">${esc(b.note)}</div>` : ''}</div>`).join('')}</div>`;
  }
  if (fb.model) h += `<div class="card"><h3 style="margin-top:0">模範解答</h3><div style="white-space:pre-wrap">${esc(fb.model)}</div></div>`;
  if (fb.teaching) h += `<div class="card"><h3 style="margin-top:0">👩‍🏫 授業で使うなら</h3><div style="white-space:pre-wrap" class="small">${esc(fb.teaching)}</div></div>`;
  if (fb.next) h += `<div class="card banner info" style="border:none"><b>次に意識すること</b><div style="white-space:pre-wrap">${esc(fb.next)}</div></div>`;
  return h;
}

// =====================================================
// ライティングのトップ
// =====================================================
export function writingHome() {
  const unseen = subs.unseenReviewed();
  const wait = subs.waiting();
  const sug = suggestPrompt();
  const recent = subs.all().slice(0, 8);
  render('ライティング', `
    ${syncWarning()}
    ${unseen.length ? `<div class="banner info"><b>🆕 添削が届いています（${unseen.length}件）</b>
      ${unseen.map(s => `<a class="btn block" href="#/sub/${s.id}">${esc(s.title)}　${esc(scoreText(s))}</a>`).join('')}</div>` : ''}
    ${wait.length ? `<div class="card small">添削待ち：${wait.length}件。Mac の Claude Code に「<b>添削して</b>」と頼むと、次に同期したとき結果が届きます。</div>` : ''}
    ${sug ? `<div class="card">
      <div class="muted small">今日のおすすめ・${CAT[sug.cat]}</div>
      <div class="title"><b>${esc(sug.title)}</b></div>
      <div class="small">${esc(sug.question || sug.ja || '')}</div>
      <a class="btn block" href="#/write/${sug.id}">書く</a>
    </div>` : ''}
    ${Object.keys(CAT).map(cat => `
      <details class="card" ${cat === sug?.cat ? 'open' : ''}>
        <summary><b>${CAT[cat]}</b> <span class="muted small">${C.prompts.filter(p => p.cat === cat).length}題</span></summary>
        <div class="list">${C.prompts.filter(p => p.cat === cat).map(p => `
          <a class="item" href="#/write/${p.id}"><span class="grow">${esc(p.title)} <span class="muted small">${'★'.repeat(p.lv)}</span></span>${statusTag(latestFor('writing', p.id))}</a>`).join('')}
        </div>
      </details>`).join('')}
    ${recent.length ? `<div class="card"><h3 style="margin-top:0">最近の提出</h3><div class="list">
      ${recent.map(s => `<a class="item" href="#/sub/${s.id}"><span class="grow">${esc(s.title)}<br><span class="muted small">${TYPE[s.type] || ''}・${s.createdDate}${s.version > 1 ? `・書き直し${s.version - 1}回目` : ''}</span></span>${statusTag(s)}</a>`).join('')}
    </div></div>` : ''}
  `, 'writing');
}

// =====================================================
// 書く
// =====================================================
// ヒント欄：自分で考えてから、必要な分だけ1段ずつ開く
const HINT_LABEL = {
  wabun: ['① 文の組み立て', '② 使う語句', '③ 文の骨組み'],
  'eiken-summary': ['① 段落ごとの要点', '② 言い換えの候補', '③ 書き出しの例'],
  default: ['① 組み立てとアイデア', '② 使える表現', '③ 書き出しの1文'],
};
function hintCard(p) {
  const h = p.hints;
  const L = HINT_LABEL[p.cat] || HINT_LABEL.default;
  if (!h) return p.hint ? `<details class="card"><summary><b>💡 書き方のヒント</b></summary><div class="small" style="margin-top:6px">${esc(p.hint)}</div></details>` : '';
  const step = (k, label, body) => `<details class="hint-step" data-k="${k}" style="margin-top:8px"><summary><b>${label}</b></summary><div style="margin-top:6px">${body}</div></details>`;
  return `<div class="card">
    <div class="row between"><b>💡 ヒント</b><span class="muted small">まず自分で考えてから、1つずつ開きましょう</span></div>
    ${step('plan', L[0], `${p.hint ? `<p class="small" style="margin:0 0 6px">${esc(p.hint)}</p>` : ''}<ul class="small" style="margin:0;padding-left:1.2em">${h.plan.map(x => `<li>${esc(x)}</li>`).join('')}</ul>`)}
    ${step('phrases', L[1], `<div class="muted small" style="margin-bottom:6px">タップすると答案に入ります</div>
      <div class="chips">${h.phrases.map(x => `<button class="sub" data-ins="${esc(x.en)}" style="text-align:left;line-height:1.4"><span>${esc(x.en)}</span><br><span class="muted small">${esc(x.ja)}</span></button>`).join('')}</div>`)}
    ${step('starter', L[2], `<div class="lesson"><div class="ex">${esc(h.starter)}</div></div>
      <button class="sub block" data-ins="${esc(h.starter)}" style="margin-top:6px">この文を答案に入れる</button>`)}
  </div>`;
}

export function writePage(pid, params) {
  const p = C.promptById[pid];
  if (!p) return go('#/writing');
  const parent = params.parent ? subs.get(params.parent) : null;
  const draftKey = `eigo.draft.${pid}`;
  const draft = localStorage.getItem(draftKey);
  const initial = draft ?? parent?.answer ?? '';
  const started = Date.now();
  render(CAT[p.cat], `
    ${syncWarning()}
    <div class="card">
      <div class="muted small">${CAT[p.cat]}・${'★'.repeat(p.lv)}${parent ? `・書き直し（${parent.version + 1}回目の提出）` : ''}</div>
      <h3 style="margin-top:4px">${esc(p.title)}</h3>
      <p class="small">${esc(p.instructions)}</p>
      ${p.question ? `<div class="lesson"><div class="ex">${esc(p.question)}</div></div>` : ''}
      ${p.points ? `<div class="small"><b>POINTS</b>　${p.points.map(esc).join('　/　')}</div>` : ''}
      ${p.passage ? `<div class="lesson">${p.passage.split(/\n\s*\n/).map(x => `<p style="font-size:15px">${esc(x)}</p>`).join('')}</div>` : ''}
      ${p.ja ? `<div class="lesson"><div class="ex">${esc(p.ja)}</div></div>` : ''}
    </div>
    ${hintCard(p)}
    ${parent?.feedback ? `<details class="card"><summary><b>前回の添削を見る</b>（${esc(scoreText(parent))}）</summary>${renderFeedback(parent.feedback)}</details>` : ''}
    <textarea id="tx" spellcheck="false" autocapitalize="sentences" placeholder="ここに英語で書きましょう">${esc(initial)}</textarea>
    <div class="row between small"><span id="wc"></span><span class="muted" id="tm">0分</span></div>
    <div class="row" style="margin-top:8px"><button class="sub grow" id="saveDraft">下書き保存</button><button class="grow" id="submit">提出する</button></div>
    <p class="muted small">提出すると書き換えはできません。添削のあとに「書き直す」で再提出できます。</p>
  `, 'writing');
  const tx = document.getElementById('tx'), wc = document.getElementById('wc'), tm = document.getElementById('tm');
  // ヒント：開いた段階を記録し、表現をタップすると答案に入れる
  const opened = new Set();
  document.querySelectorAll('.hint-step').forEach(d => d.addEventListener('toggle', () => { if (d.open) opened.add(d.dataset.k); }));
  document.querySelectorAll('[data-ins]').forEach(b => b.onclick = () => {
    const t = b.dataset.ins, a = tx.selectionStart ?? tx.value.length, z = tx.selectionEnd ?? a;
    const before = tx.value.slice(0, a), sep = before && !/\s$/.test(before) ? ' ' : '';
    tx.value = before + sep + t + tx.value.slice(z);
    tx.focus();
    const pos = (before + sep + t).length;
    tx.setSelectionRange(pos, pos);
    tx.dispatchEvent(new Event('input'));
    toast('答案に入れました');
  });
  const update = () => {
    const n = subs.wordCount(tx.value);
    if (p.words) {
      const ok = n >= p.words[0] && n <= p.words[1];
      wc.innerHTML = `<b style="color:var(${ok ? '--ok' : n < p.words[0] ? '--muted' : '--ng'})">${n}語</b>（目安 ${p.words[0]}〜${p.words[1]}語）`;
    } else wc.textContent = `${n}語`;
  };
  update();
  tx.addEventListener('input', () => { update(); localStorage.setItem(draftKey, tx.value); });
  const timer = setInterval(() => {
    if (!document.body.contains(tm)) return clearInterval(timer);
    tm.textContent = `${Math.floor((Date.now() - started) / 60000)}分`;
  }, 10000);
  document.getElementById('saveDraft').onclick = () => { localStorage.setItem(draftKey, tx.value); toast('下書きを保存しました'); };
  document.getElementById('submit').onclick = () => {
    const answer = tx.value.trim();
    const n = subs.wordCount(answer);
    if (n < 3) return toast('英文を書いてから提出してください');
    if (p.words && (n < p.words[0] || n > p.words[1]) && !confirm(`${n}語です（目安 ${p.words[0]}〜${p.words[1]}語）。このまま提出しますか？`)) return;
    const sub = subs.submit({
      type: 'writing', ref: p.id, title: `${CAT[p.cat]}：${p.title}`, prompt: promptText(p), answer,
      parent: parent?.id || null,
      meta: { cat: p.cat, words: n, minutes: Math.max(1, Math.round((Date.now() - started) / 60000)), units: p.units || [], hints: [...opened] },
    });
    localStorage.removeItem(draftKey);
    store.countItem();
    store.markDone('writing');
    sync.syncSoon(300);
    toast('提出しました');
    go(`#/sub/${sub.id}`);
  };
}

// =====================================================
// 提出物の詳細（添削の結果）
// =====================================================
export function subPage(id) {
  const s = subs.get(id);
  if (!s) return go('#/writing');
  if (s.status === 'reviewed') subs.markSeen(id);
  const ch = subs.chain(s);
  let again = '';
  if (s.type === 'writing' && C.promptById[s.ref]) again = `<a class="btn block" href="#/write/${s.ref}?parent=${s.id}">書き直す</a>`;
  if (s.type === 'explain') again = `<a class="btn block" href="#/explain/${s.ref}">説明を書き直す</a>`;
  if (s.type === 'speaking') again = `<a class="btn block" href="#/speak/${encodeURIComponent(s.ref)}">同じお題でもう一度話す</a>`;
  if (s.type === 'sentence') again = `<a class="btn block" href="#/sentence/${encodeURIComponent(s.ref)}">別の例文を作る</a>`;
  render(TYPE[s.type] || '提出物', `
    <div class="card">
      <div class="row between"><span class="muted small">${s.createdDate}・${s.version > 1 ? `${s.version}回目の提出` : '初回'}</span>${statusTag(s)}</div>
      <h3 style="margin-top:4px">${esc(s.title)}</h3>
      ${ch.length > 1 ? `<div class="small">これまで：${ch.map(x => x.id === s.id ? `<b>${esc(scoreText(x) || '添削待ち')}</b>` : `<a href="#/sub/${x.id}">${esc(scoreText(x) || '添削待ち')}</a>`).join(' → ')}</div>` : ''}
      <details style="margin-top:6px"><summary>お題</summary><div class="small" style="white-space:pre-wrap;margin-top:6px">${esc(s.prompt)}</div></details>
    </div>
    <div class="card"><h3 style="margin-top:0">自分の答案</h3><div style="white-space:pre-wrap">${esc(s.answer)}</div>
      ${s.meta?.words ? `<div class="muted small" style="margin-top:6px">${s.meta.words}語${s.meta.minutes ? `・約${s.meta.minutes}分` : ''}</div>` : ''}</div>
    ${s.status === 'reviewed' ? `${s.feedback?.source === 'claude-app' ? '<p class="muted small">📱 Claudeアプリで添削</p>' : ''}${renderFeedback(s.feedback)}` : `
      <div class="card">
        <h3 style="margin-top:0">📱 Claudeで今すぐ添削</h3>
        <ol class="small">
          <li>「Claudeで添削」を押す → 依頼文が入った状態で Claude が開くので、<b>送信</b>を押す</li>
          <li>添削を読んだら、返事の下の<b>コピー</b>ボタンで返事をまるごとコピー</li>
          <li>このアプリに戻って「<b>返事を取り込む</b>」→ 記録に残ります</li>
        </ol>
        <a class="btn block" id="openClaude" href="https://claude.ai/new" target="_blank" rel="noopener">✨ Claudeで添削</a>
        <button class="sub block" id="pasteFb">📥 Claude の返事を取り込む</button>
        <details class="small" style="margin-top:8px"><summary>うまくいかないとき</summary>
          <p>依頼文が入っていなかったら、Claude の入力欄に<b>貼り付け</b>てください（ボタンを押したときにコピーもしています）。</p>
          <button class="ghost block" id="copyReview">📋 依頼文をもう一度コピー</button>
          <p>「取り込む」が使えないときは、返事を下に貼り付けて保存します。</p>
          <textarea id="fbText" style="min-height:110px" placeholder="Claude の返事を貼り付け"></textarea>
          <button class="sub block" id="saveFb">添削結果を保存</button>
        </details>
      </div>
      <details class="card small"><summary><b>Mac の Claude Code で添削する場合</b></summary>
        <ol>
          <li>${subs.isPending(s.id) ? '<span style="color:var(--ng)">まだ GitHub に送れていません。電波のある所でアプリを開くと送られます。</span>' : 'GitHub に送信済みです。'}</li>
          <li>自宅の Mac で Claude Code に「<b>添削して</b>」と頼む</li>
          <li>このアプリを開き直す（または右上の同期を押す）と、ここに添削が出ます</li>
        </ol>
      </details>`}
    ${again}
    <a class="btn ghost block" href="${s.type === 'speaking' ? '#/speaking' : '#/writing'}">${s.type === 'speaking' ? 'スピーキングへ' : 'ライティングへ'}</a>
  `, s.type === 'speaking' ? 'speaking' : 'writing');
  if (s.status !== 'reviewed') {
    const prompt = R.buildPrompt(s);
    // 依頼文入りで Claude を開く（長すぎるときは空のチャットを開き、コピーした依頼文を貼ってもらう）
    const q = encodeURIComponent(prompt);
    const $open = document.getElementById('openClaude');
    $open.href = q.length <= 14000 ? `https://claude.ai/new?q=${q}` : 'https://claude.ai/new';
    $open.addEventListener('click', () => {
      copyText(prompt);
      if (q.length > 14000) toast('依頼文が長いのでコピーしました。Claude に貼り付けて送信してください');
    });
    document.getElementById('copyReview').onclick = async () => {
      toast(await copyText(prompt) ? 'コピーしました。Claude アプリに貼り付けてください' : 'コピーできませんでした');
    };
    const save = text => {
      if (!text.trim()) return toast('Claude の返事が空です');
      try {
        subs.saveFeedback(s.id, R.parseFeedback(text, s));
      } catch (e) {
        return alert(e.message);
      }
      toast('添削を保存しました');
      subPage(id);
    };
    document.getElementById('pasteFb').onclick = async () => {
      let text = '';
      try { text = await navigator.clipboard.readText(); } catch { /* 読めない端末・許可されなかった */ }
      if (!text.trim()) {
        const d = document.querySelector('#fbText').closest('details');
        d.open = true;
        document.getElementById('fbText').focus();
        return toast('自動で読み取れませんでした。下の欄に貼り付けてください');
      }
      save(text);
    };
    document.getElementById('saveFb').onclick = () => save(document.getElementById('fbText').value);
  }
}

// =====================================================
// 単語の例文づくり
// =====================================================
export function sentencePage(wid) {
  const w = C.wordById[wid];
  if (!w) return go('#/vocab');
  const past = subs.byRef('sentence', wid);
  render('例文を作る', `
    ${syncWarning()}
    <div class="card">
      <div class="row between"><b style="font-size:22px">${esc(w.w)}</b><span class="muted">${esc(w.pos)}</span></div>
      <div>${esc(w.ja)}</div>
      <div class="small muted" style="margin-top:6px">よく一緒に使う語：${(w.col || []).map(esc).join(' / ')}</div>
    </div>
    <div class="card">
      <p>「<b>${esc(w.w)}</b>」を使って、自分の生活や授業・部活に関係のある英文を1〜2文作りましょう。コロケーションを使うと◎。</p>
      <textarea id="tx" style="min-height:110px" autocapitalize="sentences" spellcheck="false"></textarea>
      <button class="block" id="submit">添削に出す</button>
    </div>
    ${past.length ? `<div class="card"><h3 style="margin-top:0">これまでの例文</h3><div class="list">
      ${past.map(s => `<a class="item" href="#/sub/${s.id}"><span class="grow small">${esc(s.answer)}</span>${statusTag(s)}</a>`).join('')}</div></div>` : ''}
  `, 'vocab');
  document.getElementById('submit').onclick = () => {
    const answer = document.getElementById('tx').value.trim();
    if (subs.wordCount(answer) < 3) return toast('英文を書いてください');
    const sub = subs.submit({
      type: 'sentence', ref: wid, title: `例文：${w.w}`, answer,
      prompt: `「${w.w}」（${w.pos}：${w.ja}）を使って英文を1〜2文作る。\n例文：${w.ex}\nコロケーション：${(w.col || []).join(' / ')}`,
    });
    store.countItem();
    store.save();
    toast('提出しました');
    go(`#/sub/${sub.id}`);
  };
}

// =====================================================
// 記録画面に出すライティングのまとめ
// =====================================================
export function writingStatsHtml() {
  const all = subs.all();
  const w = all.filter(s => s.type === 'writing');
  const nonSpeak = all.filter(s => s.type !== 'speaking');
  if (!all.length) return `<div class="card"><h3 style="margin-top:0">ライティング</h3><p class="muted small">まだ提出がありません。</p></div>`;
  const reviewed = all.filter(s => s.status === 'reviewed');
  const byCat = Object.keys(CAT).map(cat => {
    const xs = w.filter(s => s.meta?.cat === cat && ratio(s) !== null).sort((a, b) => a.createdAt - b.createdAt);
    return { cat, xs };
  }).filter(x => x.xs.length);
  const unitCount = {};
  for (const s of reviewed) for (const e of s.feedback?.errors || []) if (e.unit) unitCount[e.unit] = (unitCount[e.unit] || 0) + 1;
  const topUnits = Object.entries(unitCount).sort((a, b) => b[1] - a[1]).slice(0, 6);
  return `<div class="card">
    <h3 style="margin-top:0">ライティング・添削</h3>
    <div class="small">提出 ${nonSpeak.length}件（ライティング ${w.length}・説明 ${all.filter(s => s.type === 'explain').length}・例文 ${all.filter(s => s.type === 'sentence').length}）／ 添削済み ${reviewed.length}件</div>
    ${byCat.map(({ cat, xs }) => `<div class="small" style="margin-top:8px"><b>${CAT[cat]}</b>：${xs.slice(-6).map(s => `${Math.round(ratio(s) * 100)}%`).join(' → ')}</div>`).join('')}
    ${topUnits.length ? `<h3>添削で多かったミス（文法単元）</h3>
      ${topUnits.map(([u, n]) => `<div class="row between small" style="padding:4px 0"><span>${esc(C.unitById[u]?.title || u)}　${n}回</span>
        ${C.unitById[u] ? `<a href="#/quiz?unit=${u}&n=5">復習問題 →</a>` : ''}</div>`).join('')}` : ''}
  </div>`;
}
