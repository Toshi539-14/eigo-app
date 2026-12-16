// 画面の表示と操作
import * as store from './store.js';
import * as C from './content.js';
import * as srs from './srs.js';
import * as sync from './sync.js';

import { $main, $sync, esc, bold, md, toast, lvbar, markTag, render, go, sheet, speak } from './ui.js';
import * as subs from './subs.js';
import * as W from './writing.js';
import * as S from './speaking.js';

// ---------- 学習時間の計測（操作が続いている間だけ数える） ----------
let lastActivity = Date.now();
let studying = false; // 学習画面にいるときだけ true
['click', 'keydown', 'touchstart', 'input'].forEach(ev => document.addEventListener(ev, () => { lastActivity = Date.now(); }, { passive: true }));
setInterval(() => {
  if (studying && document.visibilityState === 'visible' && Date.now() - lastActivity < 90000) store.addSeconds(15);
}, 15000);

// ---------- 同期の表示 ----------
sync.onStatus(s => {
  $sync.textContent = s.state === 'busy' ? '⟳ 同期中' : s.state === 'ok' ? '✓ 同期済み' : s.state === 'error' ? '⚠ 未同期' : '';
  $sync.className = 'sync-dot' + (s.state === 'error' ? ' error' : '');
  $sync.title = s.text;
});
$sync.addEventListener('click', () => {
  if (!sync.configured()) return go('#/settings');
  if (sync.lastStatus.state === 'error') toast(sync.lastStatus.text);
  sync.syncNow();
});
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') sync.syncNow();
  else sync.syncSoon(500);
});

// ---------- ルーティング ----------
const routes = {
  '': home,
  'diag': diag,
  'grammar': grammarList,
  'unit': unitPage,
  'explain': explainPage,
  'notes': notesPage,
  'quiz': quizPage,
  'vocab': vocabHome,
  'vocab-session': vocabSession,
  'words': wordList,
  'stats': stats,
  'settings': settings,
  'help': help,
  'writing': W.writingHome,
  'write': W.writePage,
  'sub': W.subPage,
  'sentence': W.sentencePage,
  'speaking': S.speakingHome,
  'speak': S.speakPage,
  'speak-help': S.speakHelp,
};

function route() {
  const [path, query] = location.hash.replace(/^#\/?/, '').split('?');
  const [name, arg] = path.split('/');
  const params = Object.fromEntries(new URLSearchParams(query || ''));
  studying = ['diag', 'unit', 'explain', 'quiz', 'vocab-session', 'write', 'sentence', 'speak'].includes(name);
  currentRoute = name;
  (routes[name] || home)(decodeURIComponent(arg || ''), params);
}
window.addEventListener('hashchange', route);
let currentRoute = '';
// 添削が届いたら、ホームとライティング画面を描き直す
subs.onChange(() => { if (['', 'writing', 'speaking'].includes(currentRoute)) route(); });

// =====================================================
// ホーム（今日のメニュー）
// =====================================================
function home() {
  const s = store.get();
  const d = s.days[store.today()] || { sec: 0, n: 0, done: {} };
  const done = d.done || {};
  const mode = localStorage.getItem('eigo.mode') || 'normal';
  const lastDiag = s.diag[s.diag.length - 1];
  let banner = '';
  if (!lastDiag) {
    banner = s.diagProgress
      ? `<div class="banner"><b>診断テストの途中です</b>（${Object.keys(s.diagProgress.ans).length}/${s.diagProgress.qids.length}問）<a class="btn block" href="#/diag">続きから</a></div>`
      : `<div class="banner"><b>まず診断テストを受けましょう</b><br><span class="small">16単元×3問（約15分）。途中でやめても続きから再開できます。結果から学習の順番を決めます。</span><a class="btn block" href="#/diag">診断テストを始める</a></div>`;
  } else {
    const ago = store.daysBetween(lastDiag.date, store.today());
    if (ago >= 30) banner = `<div class="banner"><b>前回の診断から${ago}日たちました</b><br><span class="small">受け直して伸びを確認しましょう。</span><a class="btn block" href="#/diag">診断テストを受け直す</a></div>`;
  }
  const unseen = subs.unseenReviewed();
  if (unseen.length) banner += `<div class="banner info"><b>🆕 添削が届いています（${unseen.length}件）</b><a class="btn block" href="${unseen.length === 1 ? `#/sub/${unseen[0].id}` : '#/writing'}">見る</a></div>`;
  if (!sync.configured()) banner += `<div class="banner info small">記録はこのスマホの中だけに保存されています。<a href="#/settings">設定</a>で GitHub と同期すると、Mac の Claude Code からも見られるようになり、バックアップにもなります。</div>`;

  const uid = C.pickUnit();
  const u = C.unitById[uid];
  const isNext = (s.settings.nextUnits || []).includes(uid);
  const st = C.unitStats(uid);
  const vq = C.vocabQueue(mode);
  const sug = W.suggestPrompt();
  const ssug = S.suggestTopic();
  const slog = S.speakLog();
  const grammarHref = st.read ? `#/quiz?unit=${uid}&n=8&flow=1` : `#/unit/${uid}?flow=1`;

  let steps;
  if (mode === 'normal') {
    steps = `
      ${step(1, done.vocab, '単語（約5分）', `復習 ${vq.reviews.length}語 ＋ 新しい語 ${vq.fresh.length}語`, '#/vocab-session?flow=1', vq.reviews.length + vq.fresh.length === 0 ? '今日の単語はありません' : '始める')}
      ${step(2, done.grammar, `文法（5〜10分）：${esc(u.title)}`, `${isNext ? '<span class="star">★授業の予習</span>　' : ''}${st.read ? '確認問題 8問' : '解説を読む → 確認問題 8問'}　${markTag(st.mark)} ${lvbar(st.level)}`, grammarHref, '始める')}
      ${sug ? step(3, done.writing, `ライティング（5分〜）：${W.CAT[sug.cat]}`, `${esc(sug.title)}　<span class="muted">書きかけは下書き保存できます</span>`, `#/write/${sug.id}`, '書く') : ''}
      <div class="card small row between"><span>時間があれば：<b>生徒に説明する練習</b>（${esc(u.title)}）${done.explain ? ' ✓' : ''}</span><a href="#/explain/${uid}">書く →</a></div>
      ${step('🚗', !!(done.speaking), `通勤スピーキング：${S.CAT[ssug.cat]}`, `${esc(ssug.title)}　<span class="muted">出発前に指示文をコピー → 車では話すだけ</span>${slog ? `<br>今日：${{ yes: '英語で話した', ja: '日本語だけ', no: '話さなかった' }[slog.en] || ''}${slog.min ? `（${slog.min}分）` : ''}` : ''}`, `#/speak/${ssug.id}`, '準備する')}`;
  } else {
    const wq = C.wrongQuestions(5);
    steps = `
      <p class="muted small">どちらか1つでOK。連続日数はこれでも記録されます。</p>
      ${step('A', done.short && done.vocab, '単語の復習だけ', `期限が来た単語 ${vq.reviews.length}語（最大20語）`, '#/vocab-session?mode=short', vq.reviews.length ? '始める' : '復習はありません')}
      ${step('B', done.short && done.grammar, '文法5問だけ', wq.length >= 3 ? '前にまちがえた問題から5問' : `${esc(u.title)}から5問`, wq.length >= 3 ? '#/quiz?wrong=1&n=5' : `#/quiz?unit=${uid}&n=5`, '始める')}`;
  }

  render('今日のメニュー', `
    ${banner}
    <div class="card stats">
      <div><div class="num">${store.streak()}</div><div class="lbl">連続日数</div></div>
      <div><div class="num">${Math.round((d.sec || 0) / 60)}</div><div class="lbl">今日（分）</div></div>
      <div><div class="num">${store.totalMinutes()}</div><div class="lbl">累計（分）</div></div>
    </div>
    <div class="seg">
      <button data-mode="normal" class="${mode === 'normal' ? 'on' : ''}">通常版 15〜20分</button>
      <button data-mode="short" class="${mode === 'short' ? 'on' : ''}">5分だけ版</button>
    </div>
    ${steps}
  `, 'home');

  $main.querySelectorAll('[data-mode]').forEach(b => b.onclick = () => { localStorage.setItem('eigo.mode', b.dataset.mode); home(); });
}

function step(no, isDone, title, sub, href, label) {
  const disabled = /ありません/.test(label);
  return `<div class="card step ${isDone ? 'done' : ''}">
    <div class="no">${isDone ? '✓' : no}</div>
    <div class="body">
      <div class="title">${title}</div>
      <div class="muted small">${sub}</div>
      ${disabled ? `<div class="muted small" style="margin-top:6px">${label}</div>` : `<a class="btn ${isDone ? 'sub' : ''} block" href="${href}">${isDone ? 'もう一度' : label}</a>`}
    </div>
  </div>`;
}

// =====================================================
// 診断テスト
// =====================================================
function diag(_, params) {
  const s = store.get();
  const all = C.diagQuestions();
  if (!s.diagProgress || params.restart) {
    if (!params.start) {
      const prev = s.diag[s.diag.length - 1];
      render('診断テスト', `
        <div class="card">
          <h2>高校文法 診断テスト</h2>
          <p>16単元から3問ずつ、全${all.length}問です（約15分）。各単元の「基本・標準・発展」を1問ずつ出します。</p>
          <ul class="small">
            <li>${s.settings.reasons !== false ? '答えを選んだら、その「根拠」も選びます。答えと根拠が両方合って正解です' : '答えるとすぐに正解が出ます'}。解説は「解説を見る」で開けます</li>
            <li>途中でやめても、次に開いたとき続きから再開できます</li>
            <li>単元ごとに ○できている／△あいまい／×分かっていない を判定します</li>
            <li>1か月ごとに受け直すと、伸びを比べられます</li>
            ${prev ? '<li>前回まちがえた問題はもう一度出ます。合っていた問題は、同じ単元・同じレベルの別の問題に入れ替わります</li>' : ''}
          </ul>
          ${prev ? `<p class="muted small">前回：${prev.date}</p>` : ''}
          <a class="btn block" href="#/diag?start=1">始める</a>
        </div>`, 'home');
      return;
    }
    s.diagProgress = { t: Date.now(), qids: all.map(q => q.id), idx: 0, ans: {}, rans: {} };
    store.save();
    history.replaceState(null, '', '#/diag');
  }
  runDiagQuestion();
}

function runDiagQuestion() {
  const s = store.get();
  const p = s.diagProgress;
  if (!p) return go('#/diag');
  if (p.idx >= p.qids.length) return finishDiag();
  const q = C.questionById[p.qids[p.idx]];
  if (!q) { p.idx++; store.save(); return runDiagQuestion(); }
  const u = C.unitById[q.unit];
  render('診断テスト', `
    <div class="row between small muted"><span>${p.idx + 1} / ${p.qids.length}</span><span>${esc(u.title)}・${['', '基本', '標準', '発展'][q.lv]}</span></div>
    <div class="progress"><div style="width:${(p.idx / p.qids.length) * 100}%"></div></div>
    <div id="q"></div>
    ${p.idx > 0 ? '<button class="ghost block" id="back" style="margin-top:16px">← 前の問題に戻る</button>' : ''}
    <a class="btn ghost block" href="#/" style="margin-top:12px">中断する（続きは後で）</a>
  `, 'home');
  // 答えを取り消す（記録・途中経過の両方から）
  const undo = qid => {
    p.aid = p.aid || {};
    store.undoAnswer(p.aid[qid]);
    delete p.aid[qid]; delete p.ans[qid]; if (p.rans) delete p.rans[qid];
    p.t = Date.now();
    store.save();
  };
  renderQuestion(document.getElementById('q'), q, (ok, rok) => {
    p.ans[q.id] = ok;
    if (rok === true || rok === false) (p.rans = p.rans || {})[q.id] = rok;
    p.t = Date.now();
    (p.aid = p.aid || {})[q.id] = store.recordAnswer(q.id, q.unit, ok, 'diag', rok);
  }, () => {
    p.idx++;
    store.save();
    runDiagQuestion();
  }, { collapseWhy: true, reasons: s.settings.reasons !== false, onRetry: () => undo(q.id) });
  const $back = document.getElementById('back');
  if ($back) $back.onclick = () => {
    if (q.id in p.ans) undo(q.id);
    p.idx--;
    undo(p.qids[p.idx]);
    runDiagQuestion();
  };
}

function finishDiag() {
  const s = store.get();
  const p = s.diagProgress;
  if (!p) return;
  const sc = {}, rs = {};
  const rans = p.rans || {};
  const withReason = Object.keys(rans).length > 0;
  for (const qid of p.qids) {
    const q = C.questionById[qid];
    if (!q) continue;
    sc[q.unit] = sc[q.unit] || [0, 0];
    rs[q.unit] = rs[q.unit] || [0, 0];
    sc[q.unit][1]++;
    rs[q.unit][1]++;
    if (p.ans[qid]) sc[q.unit][0]++;
    if (p.ans[qid] && rans[qid] !== false) rs[q.unit][0]++;
  }
  // 根拠も聞いたときは「答えも根拠も正しい」問題の数で判定する
  const res = C.judgeDiag(withReason ? rs : sc);
  const prev = s.diag[s.diag.length - 1];
  const rec = { id: store.uid(), date: store.today(), t: Date.now(), res, sc,
    qids: p.qids, wrong: p.qids.filter(id => !p.ans[id] || rans[id] === false) };
  if (withReason) rec.rs = rs;
  s.diag.push(rec);
  s.diagProgress = null;
  store.save();
  sync.syncSoon();
  history.replaceState(null, '', '#/diag-result');
  showDiagResult(prev);
}

function showDiagResult(prev) {
  const s = store.get();
  const last = s.diag[s.diag.length - 1];
  const total = Object.values(last.sc).reduce((a, [c]) => a + c, 0);
  const n = Object.values(last.sc).reduce((a, [, t]) => a + t, 0);
  const both = last.rs ? Object.values(last.rs).reduce((a, [c]) => a + c, 0) : null;
  const order = C.units.filter(u => last.res[u.id] !== 'ok')
    .sort((a, b) => ({ ng: 0, vague: 1 }[last.res[a.id]] - { ng: 0, vague: 1 }[last.res[b.id]]) || a.no - b.no);
  render('診断結果', `
    <div class="card center">
      <div class="muted">${last.date} の結果</div>
      <div class="big">${total} / ${n}</div>
      ${both !== null ? `<div>根拠まで正解：<b>${both} / ${n}</b></div><div class="muted small">判定は「答えも根拠も正しい」問題の数で出しています</div>` : ''}
      ${prev ? `<div class="muted small">前回（${prev.date}）：${Object.values(prev.sc).reduce((a, [c]) => a + c, 0)}問正解</div>` : ''}
    </div>
    <div class="card">
      <table>
        <tr><th>単元</th><th class="c">正解</th>${last.rs ? '<th class="c">根拠まで</th>' : ''}<th class="c">判定</th>${prev ? '<th class="c">前回</th>' : ''}</tr>
        ${C.units.map(u => `<tr><td>${esc(u.title)}</td><td class="c">${last.sc[u.id]?.[0] ?? '-'}/${last.sc[u.id]?.[1] ?? '-'}</td>${last.rs ? `<td class="c">${last.rs[u.id]?.[0] ?? '-'}/${last.rs[u.id]?.[1] ?? '-'}</td>` : ''}<td class="c">${markTag(last.res[u.id])}</td>${prev ? `<td class="c">${markTag(prev.res[u.id])}</td>` : ''}</tr>`).join('')}
      </table>
    </div>
    <div class="card">
      <h3 style="margin-top:0">これからの学習の順番</h3>
      ${order.length ? `<ol>${order.map(u => `<li>${esc(u.title)} ${markTag(last.res[u.id])}</li>`).join('')}</ol>
        <p class="muted small">「今日のメニュー」の文法は、この順番で出ます（授業の予習に登録した単元があれば、そちらが先です）。</p>`
        : '<p>全単元 ○ でした！ 文法は発展問題中心に復習していきましょう。</p>'}
    </div>
    <a class="btn block" href="#/">今日のメニューへ</a>
  `, 'home');
}
routes['diag-result'] = () => showDiagResult(store.get().diag[store.get().diag.length - 2]);

// =====================================================
// 問題の表示（選択・並べ替え・誤り指摘）
// =====================================================
function norm(s) {
  return s.toLowerCase().replace(/[.,!?;:"“”]/g, '').replace(/’/g, "'").replace(/\s+/g, ' ').trim();
}

// 問題の「まとめ」：詳しい解説・ほかの用法・要点・単元の解説の該当部分
function showMore(q) {
  const m = q.more || {};
  const u = C.unitById[q.unit];
  const sec = Number.isInteger(m.section) ? u.sections[m.section] : null;
  const bg = sheet(q.point, `
    <div class="muted small">${esc(u.title)}</div>
    ${q.reasons ? `<div class="result ok" style="margin-top:8px"><div class="small"><b>根拠：</b>${esc(q.reasons[q.reasonAnswer])}</div></div>` : ''}
    <h3>詳しい解説</h3>
    <p>${esc(m.detail || q.why)}</p>
    ${m.detail ? `<details><summary class="small">この問題の解説（短いほう）</summary><p class="small">${esc(q.why)}</p></details>` : ''}
    ${m.uses?.length ? `<h3>ほかの用法・関連する形</h3>
      ${m.uses.map(x => `<div class="card" style="margin:8px 0;padding:10px 12px">
        <div class="small"><span class="mark vague">${esc(x.label)}</span></div>
        <div class="row between" style="gap:8px;margin-top:4px"><b style="font-weight:600">${esc(x.en)}</b><button class="ghost" data-say="${esc(x.en)}" aria-label="読み上げ" style="padding:4px 8px">🔊</button></div>
        <div class="muted small">${esc(x.ja)}</div></div>`).join('')}` : ''}
    ${m.summary?.length ? `<h3>まとめ</h3><div class="lesson" style="margin:0"><ul style="margin:0;padding-left:1.2em">${m.summary.map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>` : ''}
    ${sec ? `<details style="margin-top:12px"><summary><b>📘 単元の解説：${esc(sec.h)}</b></summary><div class="lesson">${md(sec.body)}</div></details>` : ''}
    <a class="btn sub block" href="#/unit/${q.unit}" style="margin-top:12px">「${esc(u.title)}」の解説ページへ</a>
  `);
  bg.querySelectorAll('[data-say]').forEach(b => b.onclick = () => speak(b.dataset.say));
}

function renderQuestion(el, q, onAnswer, onNext, opts = {}) {
  const typeLabel = { mc: /\( ?\)/.test(q.q) ? '空所に入るものを選んでください' : '正しいものを選んでください', order: '日本語に合うように並べかえてください', error: '誤りのある部分を選んでください' }[q.type];
  let body = '';
  if (q.type === 'mc') {
    body = `<div class="qtext">${esc(q.q).replace(/\( ?\)/g, '(　　　)')}</div>
      <div class="choices">${q.choices.map((c, i) => `<button data-i="${i}">${esc(c)}</button>`).join('')}</div>`;
  } else if (q.type === 'order') {
    const shuffled = C.shuffle(q.words.map((w, i) => ({ w, i })));
    body = `<div class="qtext">${esc(q.q)}</div>
      <div class="chips answer" id="ans"></div>
      <div class="chips" id="pool">${shuffled.map(x => `<button data-i="${x.i}">${esc(x.w)}</button>`).join('')}</div>
      <div class="row" style="margin-top:12px"><button class="ghost" id="clear">やり直す</button><button class="grow" id="check" disabled>答え合わせ</button></div>`;
  } else if (q.type === 'error') {
    body = `<div class="parts">${q.parts.map((p, i) => `<button data-i="${i}"><span class="n">${'①②③④⑤'[i]}</span>${esc(p)}</button>`).join(' ')}</div>`;
  }
  el.innerHTML = `<div class="row between" style="gap:8px"><span class="muted small">${typeLabel}</span><button class="morebtn locked" id="moreBtn">📖 まとめ</button></div>${body}<div id="reason"></div><div id="res"></div>`;
  const $more = el.querySelector('#moreBtn');
  $more.onclick = () => $more.classList.contains('locked') ? toast('答えたあとに見られます') : showMore(q);

  let answered = false;
  const askReason = opts.reasons && Array.isArray(q.reasons) && q.reasons.length > 1;
  const showResult = (ok, correctText, rok) => {
    onAnswer(ok, rok);
    $more.classList.remove('locked');
    const both = ok && rok !== false;
    const why = `<div class="small" style="margin-top:6px"><b>ポイント：</b>${esc(q.point)}</div><div style="margin-top:4px">${esc(q.why)}</div>`;
    const head = rok === null || rok === undefined
      ? (ok ? '○ 正解' : '× 不正解')
      : `答え ${ok ? '○' : '×'}　根拠 ${rok ? '○' : '×'}`;
    el.querySelector('#res').innerHTML = `
      <div class="result ${both ? 'ok' : 'ng'}">
        <div class="head">${head}</div>
        ${ok && rok === false ? '<div class="small">答えは合っていますが、根拠がずれています。正しい根拠を確認しましょう。</div>' : ''}
        ${ok && opts.collapseWhy ? '' : `<div>正解：<b>${esc(correctText)}</b></div>`}
        ${rok === false ? `<div class="small" style="margin-top:4px">正しい根拠：<b>${esc(q.reasons[q.reasonAnswer])}</b></div>` : ''}
        ${opts.collapseWhy ? `<details><summary>解説を見る</summary>${why}</details>` : why}
        <button class="sub block" id="more2" style="margin-top:8px">📖 詳しい解説・ほかの用法</button>
      </div>
      <div class="row" style="gap:8px"><button class="ghost" id="retry">↩ 答え直す</button><button class="grow" id="next">次へ</button></div>`;
    el.querySelector('#more2').onclick = () => showMore(q);
    el.querySelector('#retry').onclick = () => { opts.onRetry?.(); renderQuestion(el, q, onAnswer, onNext, opts); };
    el.querySelector('#next').onclick = e => { e.target.disabled = true; onNext(); };
    el.querySelector('#next').scrollIntoView({ behavior: 'smooth', block: 'center' });
  };
  // 答えを選んだあと：根拠も選ぶなら根拠の選択肢を出し、選んでから正解を見せる
  const finish = (ok, correctText, mark) => {
    answered = true;
    if (!askReason) { mark(); return showResult(ok, correctText, null); }
    const $r = el.querySelector('#reason');
    $r.innerHTML = `<div class="card" style="margin-top:12px;border-color:var(--primary)">
        <b>その答えを選んだ根拠は？</b>
        <div class="choices" style="margin-top:8px">${q.reasons.map((r, i) => `<button data-r="${i}" style="font-size:15px;line-height:1.5">${esc(r)}</button>`).join('')}</div>
        <button class="ghost block" id="repick" style="margin-top:4px">↩ 答えを選び直す</button>
      </div>`;
    $r.querySelector('#repick').onclick = () => renderQuestion(el, q, onAnswer, onNext, opts);
    $r.scrollIntoView({ behavior: 'smooth', block: 'center' });
    let done = false;
    $r.querySelectorAll('[data-r]').forEach(b => b.onclick = () => {
      if (done) return;
      done = true;
      const ri = +b.dataset.r;
      $r.querySelectorAll('[data-r]').forEach(x => {
        if (+x.dataset.r === q.reasonAnswer) x.classList.add('correct');
        else if (x === b) x.classList.add('wrong');
      });
      mark();
      showResult(ok, correctText, ri === q.reasonAnswer);
    });
  };

  if (q.type === 'mc') {
    el.querySelectorAll('.choices button').forEach(b => b.onclick = () => {
      if (answered) return;
      const i = +b.dataset.i;
      b.classList.add('picked');
      finish(i === q.answer, q.choices[q.answer], () => {
        el.querySelectorAll('.choices button[data-i]').forEach(x => {
          x.classList.remove('picked');
          if (+x.dataset.i === q.answer) x.classList.add('correct');
          else if (x === b) x.classList.add('wrong');
        });
      });
    });
  } else if (q.type === 'order') {
    const picked = [];
    const $ans = el.querySelector('#ans'), $pool = el.querySelector('#pool'), $check = el.querySelector('#check');
    const draw = () => {
      $ans.innerHTML = picked.map((i, k) => `<button data-k="${k}">${esc(q.words[i])}</button>`).join('');
      $pool.querySelectorAll('button').forEach(b => b.classList.toggle('used', picked.includes(+b.dataset.i)));
      $check.disabled = picked.length !== q.words.length;
      $ans.querySelectorAll('button').forEach(b => b.onclick = () => { if (!answered) { picked.splice(+b.dataset.k, 1); draw(); } });
    };
    $pool.querySelectorAll('button').forEach(b => b.onclick = () => { if (!answered && !picked.includes(+b.dataset.i)) { picked.push(+b.dataset.i); draw(); } });
    el.querySelector('#clear').onclick = () => { if (!answered) { picked.length = 0; draw(); } };
    $check.onclick = () => {
      if (answered) return;
      const mine = picked.map(i => q.words[i]).join(' ');
      $check.disabled = true;
      el.querySelector('#clear').disabled = true;
      finish(norm(mine) === norm(q.answer), q.answer, () => {});
    };
  } else if (q.type === 'error') {
    el.querySelectorAll('.parts button').forEach(b => b.onclick = () => {
      if (answered) return;
      const i = +b.dataset.i;
      b.classList.add('sel');
      finish(i === q.answer, `${'①②③④⑤'[q.answer]} ${q.parts[q.answer]} → ${q.fix}`, () => {
        el.querySelectorAll('.parts button').forEach(x => {
          x.classList.remove('sel');
          if (+x.dataset.i === q.answer) x.classList.add('correct');
          else if (x === b) x.classList.add('wrong');
        });
      });
    });
  }
}

// =====================================================
// 文法
// =====================================================
function grammarList() {
  const s = store.get();
  // 今日より前で、最後に問題を解いた日
  const lastDay = (() => {
    const t0 = new Date(store.today() + 'T00:00:00').getTime();
    const prev = s.answers.filter(a => a.t < t0);
    if (!prev.length) return null;
    const date = store.today(new Date(prev[prev.length - 1].t));
    const d0 = new Date(date + 'T00:00:00').getTime();
    const n = new Set(prev.filter(a => a.t >= d0).map(a => a.q)).size;
    const label = date === store.addDays(store.today(), -1) ? '昨日' : `${Number(date.slice(5, 7))}/${Number(date.slice(8))}`;
    return { date, n, label };
  })();
  const next = s.settings.nextUnits || [];
  render('文法', `
    <div class="card list">
      ${C.units.map(u => {
        const st = C.unitStats(u.id);
        return `<a class="item" href="#/unit/${u.id}">
          <span class="muted small" style="width:20px">${u.no}</span>
          <span class="grow">${esc(u.title)} ${next.includes(u.id) ? '<span class="star">★</span>' : ''}<br>
            <span class="muted small">${st.answered ? `解答${st.answered}回・直近正答率${Math.round((st.acc || 0) * 100)}%` : st.read ? '解説を読んだ' : '未学習'}</span></span>
          ${lvbar(st.level)} ${markTag(st.mark)}
        </a>`;
      }).join('')}
    </div>
    ${lastDay ? `<div class="card">
      <div class="title"><b>${lastDay.label}${lastDay.label === "昨日" ? "" : "に"}解いた問題をもう一度</b>（${lastDay.n}問）</div>
      <div class="muted small">${s.settings.reasons !== false ? '答えに加えて「根拠」も選びます。' : '設定で「根拠も選ぶ」をオンにすると、根拠も答えられます。'}</div>
      <a class="btn block" href="#/quiz?day=${lastDay.date}&n=99">解き直す</a>
    </div>` : ''}
    <div class="card">
      <div class="title"><b>前にまちがえた問題をまとめて復習</b></div>
      <div class="muted small">全単元から、最後に間違えたままの問題を出します。</div>
      <a class="btn sub block" href="#/quiz?wrong=1&n=10">復習する（${C.wrongQuestions(999).length}問）</a>
    </div>
    <p class="muted small">★＝授業の予習に登録した単元（今日のメニューで優先して出ます）。○△× は直近の正答率（解答が少ないうちは診断テストの結果）、5つの四角は単元レベルです。</p>
  `, 'grammar');
}

function unitTabs(uid, on) {
  const t = [['unit', '解説'], ['quiz', '確認問題'], ['explain', '生徒に説明'], ['notes', 'つまずきメモ']];
  return `<div class="tabs">${t.map(([k, l]) => `<a class="${k === on ? 'on' : ''}" href="${k === 'quiz' ? `#/quiz?unit=${uid}&n=8` : `#/${k}/${uid}`}">${l}</a>`).join('')}</div>`;
}

function unitPage(uid, params) {
  const u = C.unitById[uid];
  if (!u) return go('#/grammar');
  const s = store.get();
  const isNext = (s.settings.nextUnits || []).includes(uid);
  const st = C.unitStats(uid);
  render(u.title, `
    ${unitTabs(uid, 'unit')}
    <div class="card">
      <div class="row between"><span>${markTag(st.mark)} ${lvbar(st.level)} <span class="muted small">Lv.${st.level}/5</span></span>
        <button class="ghost small" id="nextBtn" style="padding:6px 10px;font-size:13px">${isNext ? '★ 予習に登録中' : '☆ 授業の予習に登録'}</button></div>
      <p style="margin-bottom:0"><b>この単元のゴール：</b>${esc(u.goal)}</p>
    </div>
    <div class="card lesson">
      ${u.sections.map(sec => `<h3>${esc(sec.h)}</h3>${md(sec.body)}`).join('')}
    </div>
    <div class="card">
      <h3 style="margin-top:0">👩‍🏫 生徒がつまずきやすいポイント</h3>
      <ul class="pitfall">${u.pitfalls.map(p => `<li>${bold(esc(p))}</li>`).join('')}</ul>
    </div>
    <a class="btn block" href="#/quiz?unit=${uid}&n=8${params.flow ? '&flow=1' : ''}">確認問題へ（8問）</a>
    <a class="btn sub block" href="#/quiz?unit=${uid}&n=99">全${u.questions.length}問に挑戦</a>
  `, 'grammar');
  s.unitRead[uid] = Date.now();
  store.save();
  document.getElementById('nextBtn').onclick = () => {
    const list = s.settings.nextUnits || [];
    s.settings.nextUnits = list.includes(uid) ? list.filter(x => x !== uid) : [...list, uid];
    s.settings.t = Date.now();
    store.save();
    toast(list.includes(uid) ? '予習の登録を外しました' : '授業の予習に登録しました。今日のメニューで優先して出ます');
    unitPage(uid, params);
  };
}

function explainPage(uid) {
  const u = C.unitById[uid];
  if (!u) return go('#/grammar');
  const s = store.get();
  const cur = s.explains[uid];
  const explSubs = subs.byRef('explain', uid);
  render(u.title, `
    ${unitTabs(uid, 'explain')}
    <div class="card">
      <h3 style="margin-top:0">生徒に説明する練習</h3>
      <p>${esc(u.explainTask)}</p>
      <p class="muted small">解説を見ずに、授業で話すつもりで書いてみましょう。例文も1つ入れると◎。<br>「添削に出す」と、Claude Code に「添削して」と頼んだときに正確さをチェックしてもらえます。</p>
      <textarea id="tx" placeholder="例：現在完了は「過去のことが今とつながっている」ときに使います。たとえば…">${esc(cur?.text || '')}</textarea>
      ${cur ? `<div class="muted small">最終保存：${new Date(cur.t).toLocaleString('ja-JP')}</div>` : ''}
      <div class="row" style="margin-top:8px"><button class="sub grow" id="save">保存する</button><button class="grow" id="send">添削に出す</button></div>
    </div>
    ${explSubs.length ? `<div class="card"><h3 style="margin-top:0">添削に出した説明</h3><div class="list">
      ${explSubs.map(x => `<a class="item" href="#/sub/${x.id}"><span class="grow small">${x.createdDate}・${x.version > 1 ? `${x.version}回目` : '初回'}</span>${W.statusTag(x)}</a>`).join('')}</div></div>` : ''}
  `, 'grammar');
  document.getElementById('send').onclick = () => {
    const text = document.getElementById('tx').value.trim();
    if (!text) return toast('説明を書いてから提出してください');
    s.explains[uid] = { text, t: Date.now() };
    store.countItem();
    store.markDone('explain');
    const sub = subs.submit({
      type: 'explain', ref: uid, title: `生徒に説明：${u.title}`, answer: text,
      prompt: u.explainTask, parent: explSubs[0]?.id || null,
    });
    toast('添削に出しました');
    go(`#/sub/${sub.id}`);
  };
  document.getElementById('save').onclick = () => {
    const text = document.getElementById('tx').value.trim();
    if (!text) return toast('説明を書いてから保存してください');
    s.explains[uid] = { text, t: Date.now() };
    store.countItem();
    store.markDone('explain');
    sync.syncSoon();
    toast('保存しました');
    go('#/');
  };
}

function notesPage(uid) {
  const u = C.unitById[uid];
  if (!u) return go('#/grammar');
  const s = store.get();
  const notes = s.notes.filter(n => n.u === uid && !n.del).reverse();
  render(u.title, `
    ${unitTabs(uid, 'notes')}
    <div class="card">
      <h3 style="margin-top:0">つまずきメモ</h3>
      <p class="muted small">授業で生徒がつまずいたこと、自分が間違えたこと、うまく伝わった説明などを残しておきましょう。</p>
      <textarea id="tx" style="min-height:100px" placeholder="例：2年B組で「since と for」の区別で混乱する生徒が多かった。数直線を書くと伝わった。"></textarea>
      <button class="block" id="add">メモを追加</button>
    </div>
    ${notes.map(n => `<div class="card"><div style="white-space:pre-wrap">${esc(n.text)}</div>
      <div class="row between"><span class="muted small">${new Date(n.t).toLocaleDateString('ja-JP')}</span>
      <button class="ghost" data-del="${n.id}" style="padding:4px 10px;font-size:13px">削除</button></div></div>`).join('')}
  `, 'grammar');
  document.getElementById('add').onclick = () => {
    const text = document.getElementById('tx').value.trim();
    if (!text) return;
    s.notes.push({ id: store.uid(), u: uid, text, t: Date.now() });
    store.save();
    sync.syncSoon();
    notesPage(uid);
  };
  $main.querySelectorAll('[data-del]').forEach(b => b.onclick = () => {
    if (!confirm('このメモを削除しますか？')) return;
    const n = s.notes.find(x => x.id === b.dataset.del);
    n.del = true; n.t = Date.now();
    store.save();
    notesPage(uid);
  });
}

// ---- 問題演習 ----
function quizPage(_, params) {
  const n = Number(params.n || 8);
  let qs, title, uid = params.unit;
  if (params.wrong) {
    qs = C.wrongQuestions(n);
    title = 'まちがえた問題の復習';
    if (qs.length === 0 && !params.ids) {
      render(title, `<div class="card">今は復習する問題がありません。🎉</div><a class="btn block" href="#/">戻る</a>`, 'grammar');
      return;
    }
  } else if (params.day) {
    const t0 = new Date(params.day + 'T00:00:00').getTime(), t1 = t0 + 86400000;
    const ids = [...new Set(store.get().answers.filter(a => a.t >= t0 && a.t < t1).map(a => a.q))];
    qs = ids.map(id => C.questionById[id]).filter(Boolean).slice(0, n);
    title = `${Number(params.day.slice(5, 7))}/${Number(params.day.slice(8))}に解いた問題`;
    if (!qs.length) {
      render(title, `<div class="card">この日に解いた問題はありません。</div><a class="btn block" href="#/grammar">戻る</a>`, 'grammar');
      return;
    }
  } else if (params.ids) {
    qs = params.ids.split(',').map(id => C.questionById[id]).filter(Boolean);
    title = '間違えた問題をもう一度';
  } else {
    if (!C.unitById[uid]) return go('#/grammar');
    qs = C.pickQuestions(uid, n);
    title = C.unitById[uid].title;
  }
  const results = [], recs = [];
  let i = 0;
  const next = () => {
    if (i >= qs.length) return finish();
    const q = qs[i];
    render(title, `
      ${uid && !params.wrong && !params.ids ? unitTabs(uid, 'quiz') : ''}
      <div class="row between small muted"><span>${i + 1} / ${qs.length}</span><span>${esc(C.unitById[q.unit].title)}・${['', '基本', '標準', '発展'][q.lv]}</span></div>
      <div class="progress"><div style="width:${(i / qs.length) * 100}%"></div></div>
      <div id="q"></div>
      ${i > 0 ? '<button class="ghost block" id="back" style="margin-top:16px">← 前の問題に戻る</button>' : ''}
    `, 'grammar');
    const undoLast = () => { results.pop(); store.undoAnswer(recs.pop()); };
    renderQuestion(document.getElementById('q'), q, (ok, rok) => {
      results.push({ q, ok, rok });
      recs.push(store.recordAnswer(q.id, q.unit, ok, 'practice', rok));
    }, () => { i++; next(); }, { reasons: store.get().settings.reasons !== false, onRetry: undoLast });
    const $back = document.getElementById('back');
    if ($back) $back.onclick = () => {
      if (results.length > i) undoLast();   // 今の問題に答えていたら、それも取り消す
      undoLast();
      i--;
      next();
    };
  };
  const finish = () => {
    const ok = results.filter(r => r.ok).length;
    const withReason = results.filter(r => r.rok !== null && r.rok !== undefined);
    const rOk = withReason.filter(r => r.rok).length;
    const wrong = results.filter(r => !r.ok || r.rok === false);
    if (results.length >= 5) {
      store.markDone('grammar');
      if (localStorage.getItem('eigo.mode') === 'short') store.markDone('short');
    }
    sync.syncSoon();
    render(title, `
      <div class="card center">
        <div class="big">${ok} / ${results.length}</div>
        ${withReason.length ? `<div>根拠まで正解：<b>${results.filter(r => r.ok && r.rok).length} / ${results.length}</b>（根拠 ${rOk}/${withReason.length}）</div>` : ''}
        <div class="muted">${wrong.length === 0 ? (withReason.length ? '根拠まで全問正解！' : '全問正解！') : (results.length - wrong.length) / results.length >= 0.7 ? 'よくできました' : '間違えた問題の解説を読み直しましょう'}</div>
      </div>
      ${wrong.length ? `<div class="card"><h3 style="margin-top:0">間違えた問題</h3>
        ${wrong.map(r => `<details style="margin-bottom:8px"><summary>${r.ok ? '<span class="mark vague">根拠</span> ' : ''}${esc(r.q.point)}（${esc(C.unitById[r.q.unit].title)}）</summary>
          <div class="small" style="margin:6px 0">${esc(r.q.q)}</div>
          <div class="small"><b>正解：</b>${esc(r.q.type === 'mc' ? r.q.choices[r.q.answer] : r.q.type === 'order' ? r.q.answer : r.q.fix)}</div>
          ${r.q.reasons ? `<div class="small"><b>根拠：</b>${esc(r.q.reasons[r.q.reasonAnswer])}</div>` : ''}
          <div class="small">${esc(r.q.why)}</div>
          <button class="sub" data-more="${r.q.id}" style="margin-top:6px">📖 まとめを見る</button></details>`).join('')}
        <a class="btn sub block" href="#/quiz?ids=${wrong.map(r => r.q.id).join(',')}">間違えた問題をもう一度</a></div>` : ''}
      ${params.flow ? `<a class="btn block" href="#/explain/${uid}">次：生徒に説明する練習へ</a>` : ''}
      ${uid && !params.flow ? `<a class="btn sub block" href="#/unit/${uid}">解説に戻る</a>` : ''}
      <a class="btn ${params.flow ? 'ghost' : ''} block" href="#/">今日のメニューへ</a>
      <button class="ghost block" id="backLast">← 最後の問題に戻る</button>
    `, 'grammar');
    document.getElementById('backLast').onclick = () => { results.pop(); store.undoAnswer(recs.pop()); i--; next(); };
    document.querySelectorAll('[data-more]').forEach(b => b.onclick = () => showMore(C.questionById[b.dataset.more]));
  };
  next();
}

// =====================================================
// 単語
// =====================================================
function vocabHome() {
  const s = store.get();
  const counts = { new: 0, learning: 0, young: 0, mature: 0 };
  for (const w of C.words) counts[srs.stage(s.srs[w.id])]++;
  const q = C.vocabQueue('normal');
  render('単語', `
    <div class="card stats">
      <div><div class="num">${q.dueTotal}</div><div class="lbl">今日の復習</div></div>
      <div><div class="num">${counts.learning + counts.young + counts.mature}</div><div class="lbl">学習した語</div></div>
      <div><div class="num">${counts.mature}</div><div class="lbl">定着した語</div></div>
    </div>
    <div class="card">
      <div class="bar"><div style="width:${((C.words.length - counts.new) / C.words.length) * 100}%"></div></div>
      <div class="muted small" style="margin-top:6px">全${C.words.length}語中 ${C.words.length - counts.new}語に着手（学習中 ${counts.learning}・覚えかけ ${counts.young}・定着 ${counts.mature}）</div>
      <a class="btn block" href="#/vocab-session">学習する（復習 ${q.reviews.length}・新しい語 ${q.fresh.length}）</a>
      <a class="btn sub block" href="#/words">単語一覧</a>
    </div>
    <div class="card small">
      <b>しくみ</b><br>
      「覚えた」を押した語は 1日後 → 3日後 → 約1週間後 → … と間隔をあけて出ます。<br>
      「忘れた」を押した語は、今日の最後にもう一度出て、明日また出ます。<br>
      1日の新しい語の数は<a href="#/settings">設定</a>で変えられます（今：${s.settings.newPerDay ?? 10}語）。
    </div>
  `, 'vocab');
}

// 単語の練習：英→日は6択、日→英はスペルを打つ（文字数だけヒント）
// 初めての語・まだ1回しか覚えていない語は英→日、2回以上覚えた語は日→英。
function vocabSession(_, params) {
  const mode = params.mode === 'short' ? 'short' : 'normal';
  const { reviews, fresh } = C.vocabQueue(mode);
  const s0 = store.get();
  const kindOf = w => ((s0.srs[w.id]?.reps || 0) >= 2 ? 'spell' : 'choice');
  const queue = [...reviews.map(w => ({ w, isNew: false, k: kindOf(w) })), ...fresh.map(w => ({ w, isNew: true, k: 'choice' }))];
  const again = new Set();
  const hist = [];   // 1つ戻るための記録 { id, prev, pushed }
  let i = 0, count = 0;
  let ans = null;    // 今の問題の答え { g, pick, typed }（「次へ」で記録する）
  if (!queue.length) {
    render('単語', `<div class="card">今日の単語はもうありません。🎉</div><a class="btn block" href="#/">今日のメニューへ</a>`, 'vocab');
    return;
  }
  // 6択の選択肢：同じ品詞を優先して、意味の違う5語を混ぜる
  const choicesFor = w => {
    const others = C.shuffle(C.words.filter(x => x.id !== w.id && x.ja !== w.ja));
    const same = others.filter(x => x.pos === w.pos), rest = others.filter(x => x.pos !== w.pos);
    const picked = [];
    for (const x of [...same, ...rest]) {
      if (picked.length >= 5) break;
      if (!picked.some(p => p.ja === x.ja)) picked.push(x);
    }
    return C.shuffle([w, ...picked]);
  };
  const spellHint = text => text.split(' ').map(word =>
    `<span class="sword">${[...word].map(ch => /[a-z]/i.test(ch) ? '<i></i>' : `<b>${esc(ch)}</b>`).join('')}</span>`).join('');
  const letterCount = text => {
    const ws = text.split(' ').map(x => x.replace(/[^a-z]/gi, '').length);
    return ws.length > 1 ? `${ws.join('・')}文字（${ws.length}語）` : `${ws[0]}文字`;
  };
  const normW = t => t.toLowerCase().replace(/[’‘]/g, "'").replace(/\s+/g, ' ').trim();
  const dist = (a, b) => {   // 1文字ちがいを見つけるための編集距離
    const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
    for (let j = 1; j <= b.length; j++) d[0][j] = j;
    for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++)
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    return d[a.length][b.length];
  };
  const backSide = w => {
    const exHtml = esc(w.ex).replace(new RegExp(`\\b(${w.w.split(' ')[0].replace(/[^a-zA-Z]/g, '').slice(0, Math.max(3, w.w.split(' ')[0].length - 2))}\\w*)`, 'i'), '<b>$1</b>');
    return `<div class="card wcard" style="text-align:left">
      <div><b style="font-size:20px">${esc(w.w)}</b> <button class="speak" onclick="__speak(${esc(JSON.stringify(w.w))})">🔊</button> <span class="muted small">${esc(w.pos)}</span></div>
      <div class="ja" style="margin-top:4px">${esc(w.ja)}</div>
      <div class="ex">${exHtml} <button class="speak" onclick="__speak(${esc(JSON.stringify(w.ex))})">🔊</button></div>
      <div class="muted small">${esc(w.exJa)}</div>
      <ul class="col">${(w.col || []).map(c => `<li>${esc(c)}</li>`).join('')}</ul>
      ${w.note ? `<div class="small" style="margin-top:6px">💡 ${esc(w.note)}</div>` : ''}
    </div>`;
  };

  const draw = () => {
    if (i >= queue.length) return finish();
    const it = queue[i], { w, isNew } = it;
    if (it.k === 'choice' && !it.ch) it.ch = choicesFor(w);
    let body;
    if (it.k === 'choice') {
      body = `<div class="card wcard">
          <div class="w">${esc(w.w)} <button class="speak" onclick="__speak(${esc(JSON.stringify(w.w))})">🔊</button></div>
          <div class="pos">${esc(w.pos)}</div>
        </div>
        <div class="muted small">日本語の意味を選んでください</div>
        <div class="choices">${it.ch.map((c, k) => `<button data-c="${k}" class="${ans ? (c.id === w.id ? 'correct' : ans.pick === k ? 'wrong' : '') : ''}">${esc(c.ja)}</button>`).join('')}</div>`;
    } else {
      body = `<div class="card wcard">
          <div class="ja" style="font-size:22px;font-weight:700">${esc(w.ja)}</div>
          <div class="pos">${esc(w.pos)}</div>
          <div class="spellhint">${spellHint(w.w)}</div>
          <div class="muted small">${letterCount(w.w)}</div>
        </div>
        <input id="sp" type="text" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="done"
          placeholder="英語のスペルを入力" value="${ans ? esc(ans.typed) : ''}" ${ans ? 'disabled' : ''}>
        ${ans ? '' : `<div class="row" style="gap:8px;margin-top:8px"><button class="ghost" id="giveup">わからない</button><button class="grow" id="check">答え合わせ</button></div>`}`;
    }
    const res = !ans ? '' : `
      <div class="result ${ans.g === 2 ? 'ok' : ans.g === 1 ? 'vague' : 'ng'}" style="margin-top:12px">
        <div class="head">${ans.g === 2 ? (ans.lucky ? '△ 正解（まぐれ）' : '○ 正解') : ans.g === 1 ? '△ おしい！（1文字ちがい）' : '× 不正解'}</div>
        ${it.k === 'spell' && ans.g !== 2 ? `<div>正しいスペル：<b>${esc(w.w)}</b></div>` : ''}
      </div>
      ${backSide(w)}
      <div class="row" style="gap:8px">
        <button class="ghost" id="retry">↩ 答え直す</button>
        ${ans.g === 2 && !ans.lucky ? '<button class="sub" id="lucky">まぐれだった</button>' : ''}
        <button class="grow" id="next">次へ</button>
      </div>`;
    render('単語', `
      <div class="row between small muted"><span>${i + 1} / ${queue.length}</span><span>${isNew ? '🆕 新しい語' : '復習'}・${it.k === 'choice' ? '英→日' : '日→英（スペル）'}</span></div>
      <div class="progress"><div style="width:${(i / queue.length) * 100}%"></div></div>
      ${body}
      ${res}
      ${hist.length && !ans ? `<button class="ghost block" id="undoW" style="margin-top:16px">↩ 1つ戻る（${esc(queue[i - 1].w.w)} を解き直す）</button>` : ''}
      <a class="btn ghost block" href="#/" style="margin-top:${hist.length && !ans ? 8 : 16}px">中断する</a>
    `, 'vocab');

    const $u = document.getElementById('undoW');
    if ($u) $u.onclick = undoWord;
    if (ans) {
      document.getElementById('retry').onclick = () => { ans = null; draw(); };
      const $l = document.getElementById('lucky');
      if ($l) $l.onclick = () => { ans.lucky = true; draw(); };
      document.getElementById('next').onclick = () => grade(ans.lucky ? 1 : ans.g, it);
      document.getElementById('next').scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    if (it.k === 'choice') {
      $main.querySelectorAll('[data-c]').forEach(b => b.onclick = () => {
        const k = +b.dataset.c;
        ans = { pick: k, g: it.ch[k].id === w.id ? 2 : 0 };
        draw();
      });
    } else {
      const $sp = document.getElementById('sp');
      const check = () => {
        const typed = $sp.value;
        if (!typed.trim()) return toast('スペルを入力してください');
        const a = normW(typed), b = normW(w.w);
        ans = { typed, g: a === b ? 2 : (b.length >= 4 && dist(a, b) === 1 ? 1 : 0) };
        draw();
      };
      document.getElementById('check').onclick = check;
      document.getElementById('giveup').onclick = () => { ans = { typed: $sp.value, g: 0 }; draw(); };
      $sp.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); check(); } });
      $sp.focus();
    }
  };
  // 「次へ」で記録する
  const grade = (g, it) => {
    const { w } = it;
    const s = store.get();
    const h = { id: w.id, prev: s.srs[w.id] ? { ...s.srs[w.id] } : null, pushed: false, ans };
    s.srs[w.id] = srs.review(s.srs[w.id], g);
    store.countItem();
    store.save();
    count++;
    if (g === 0 && !again.has(w.id)) { again.add(w.id); queue.push({ w, isNew: false, k: it.k }); h.pushed = true; }
    hist.push(h);
    i++; ans = null; draw();
  };
  // 1つ戻る：前の語の記録を取り消して、もう一度解く
  const undoWord = () => {
    const h = hist.pop();
    const s = store.get();
    // 前の状態に戻す（同期で上書きされないよう、戻した時刻を新しくする）
    if (h.prev) s.srs[h.id] = { ...h.prev, last: Date.now() };
    else delete s.srs[h.id];
    if (h.pushed) { queue.pop(); again.delete(h.id); }
    store.uncountItem();
    store.save();
    count--; i--; ans = null; draw();
  };
  const finish = () => {
    const studied = [...new Map(queue.map(x => [x.w.id, x.w])).values()].slice(0, 12);
    store.markDone('vocab');
    if (mode === 'short') store.markDone('short');
    sync.syncSoon();
    render('単語', `
      <div class="card center"><div class="big">${count}</div><div class="muted">語を学習しました</div></div>
      <details class="card"><summary><b>今日の語で例文を作る（添削つき）</b></summary>
        <div class="list">${studied.map(w => `<a class="item" href="#/sentence/${encodeURIComponent(w.id)}"><span class="grow">${esc(w.w)}</span><span class="muted small">${esc(w.ja)}</span></a>`).join('')}</div>
      </details>
      ${params.flow ? '<a class="btn block" href="#/">次：文法へ（今日のメニュー）</a>' : '<a class="btn block" href="#/">今日のメニューへ</a>'}
      ${hist.length ? `<button class="ghost block" id="undoW">↩ 1つ戻る（${esc(queue[i - 1].w.w)} を解き直す）</button>` : ''}
    `, 'vocab');
    const $u = document.getElementById('undoW');
    if ($u) $u.onclick = undoWord;
  };
  draw();
}

function wordList(_, params) {
  const s = store.get();
  const label = { new: '未', learning: '学習中', young: '覚えかけ', mature: '定着' };
  const qy = (params.q || '').toLowerCase();
  const list = C.words.filter(w => !qy || w.w.toLowerCase().includes(qy) || w.ja.includes(qy))
    .sort((a, b) => a.w.localeCompare(b.w));
  render('単語一覧', `
    <input type="text" id="q" placeholder="検索（英語・日本語）" value="${esc(params.q || '')}">
    <div class="card list" style="margin-top:10px">
      ${list.map(w => `<details style="padding:8px 0;border-bottom:1px solid var(--line)">
        <summary><b>${esc(w.w)}</b> <span class="muted small">${esc(w.pos)} ${esc(w.ja)}</span> <span class="small" style="float:right">${label[srs.stage(s.srs[w.id])]}</span></summary>
        <div class="small" style="margin-top:6px">${esc(w.ex)}<br><span class="muted">${esc(w.exJa)}</span><br>${(w.col || []).map(esc).join(' / ')}${w.note ? `<br>💡 ${esc(w.note)}` : ''}<br><a href="#/sentence/${encodeURIComponent(w.id)}">✍️ この語で例文を作る</a></div>
      </details>`).join('')}
    </div>
  `, 'vocab');
  const input = document.getElementById('q');
  input.onchange = () => go(`#/words?q=${encodeURIComponent(input.value)}`);
}

// =====================================================
// 記録
// =====================================================
function stats() {
  const s = store.get();
  const now = store.today();
  // カレンダー（直近5週）
  const start = store.addDays(now, -34);
  const cal = [];
  for (let k = 0; k < 35; k++) {
    const d = store.addDays(start, k);
    const min = Math.round((s.days[d]?.sec || 0) / 60);
    const lv = !store.isStudied(d) ? '' : min >= 15 ? 'l3' : min >= 5 ? 'l2' : 'l1';
    cal.push(`<div class="${lv} ${d === now ? 'today' : ''}">${Number(d.slice(8))}</div>`);
  }
  const counts = { new: 0, learning: 0, young: 0, mature: 0 };
  for (const w of C.words) counts[srs.stage(s.srs[w.id])]++;
  const started = C.words.length - counts.new;

  // ミスの傾向（直近30日）
  const since = Date.now() - 30 * 86400000;
  const recent = s.answers.filter(a => a.t >= since);
  const byUnit = {}, byPoint = {};
  for (const a of recent) {
    byUnit[a.u] = byUnit[a.u] || [0, 0];
    byUnit[a.u][1]++;
    if (!a.ok) {
      byUnit[a.u][0]++;
      const q = C.questionById[a.q];
      if (q) { const k = `${q.point}（${C.unitById[q.unit].title}）`; byPoint[k] = (byPoint[k] || 0) + 1; }
    }
  }
  const topPoints = Object.entries(byPoint).sort((a, b) => b[1] - a[1]).slice(0, 6);
  const correctRate = recent.length ? Math.round(recent.filter(a => a.ok).length / recent.length * 100) : null;
  const rAsked = recent.filter(a => a.r === true || a.r === false);
  const reasonRate = rAsked.length ? Math.round(rAsked.filter(a => a.ok && a.r).length / rAsked.length * 100) : null;
  const first = s.diag[0], last = s.diag[s.diag.length - 1];

  render('記録', `
    <div class="card stats">
      <div><div class="num">${store.streak()}</div><div class="lbl">連続日数</div></div>
      <div><div class="num">${store.longestStreak()}</div><div class="lbl">最長連続</div></div>
      <div><div class="num">${store.totalMinutes()}</div><div class="lbl">累計（分）</div></div>
    </div>
    <div class="card">
      <h3 style="margin-top:0">学習カレンダー（直近5週）</h3>
      <div class="cal">${cal.join('')}</div>
      <div class="muted small" style="margin-top:6px">色が濃いほど長く学習した日（5分・15分で変わります）</div>
    </div>
    <div class="card">
      <h3 style="margin-top:0">単語の定着</h3>
      <div class="bar"><div style="width:${started ? counts.mature / C.words.length * 100 : 0}%"></div></div>
      <div class="small" style="margin-top:6px">定着 ${counts.mature}語 ／ 覚えかけ ${counts.young}語 ／ 学習中 ${counts.learning}語 ／ 未学習 ${counts.new}語</div>
      <div class="muted small">定着＝次の復習が3週間以上先の語</div>
    </div>
    <div class="card">
      <h3 style="margin-top:0">文法の単元別</h3>
      <div class="muted small">直近30日の正答率：${correctRate === null ? '－' : correctRate + '%'}${reasonRate === null ? '' : `　／　根拠まで正解：${reasonRate}%`}</div>
      <table>
        <tr><th>単元</th><th class="c">レベル</th><th class="c">今</th>${first ? '<th class="c">初回診断</th>' : ''}${first && last !== first ? '<th class="c">最新診断</th>' : ''}</tr>
        ${C.units.map(u => {
          const st = C.unitStats(u.id);
          return `<tr><td><a href="#/unit/${u.id}">${esc(u.title)}</a></td><td class="c">${lvbar(st.level)}</td><td class="c">${markTag(st.mark)}</td>
            ${first ? `<td class="c">${markTag(first.res[u.id])}</td>` : ''}${first && last !== first ? `<td class="c">${markTag(last.res[u.id])}</td>` : ''}</tr>`;
        }).join('')}
      </table>
    </div>
    <div class="card">
      <h3 style="margin-top:0">ミスの傾向（直近30日）</h3>
      ${topPoints.length ? `<ol class="small">${topPoints.map(([k, n]) => `<li>${esc(k)} … ${n}回</li>`).join('')}</ol>` : '<p class="muted small">まだデータがありません。</p>'}
      ${Object.keys(byUnit).length ? `<h3>単元ごとの間違い</h3>
        ${Object.entries(byUnit).sort((a, b) => b[1][0] - a[1][0]).slice(0, 6).map(([u, [w, t]]) => `
        <div class="small">${esc(C.unitById[u]?.title || u)}　${w}/${t}問まちがい</div>
        <div class="bar" style="margin-bottom:6px"><div style="width:${w / t * 100}%;background:var(--ng)"></div></div>`).join('')}` : ''}
    </div>
    ${W.writingStatsHtml()}
    ${S.speakingStatsHtml()}
    ${s.diag.length ? `<div class="card"><h3 style="margin-top:0">診断テストの履歴</h3>
      ${s.diag.map(d => `<div class="small">${d.date}：${Object.values(d.sc).reduce((a, [c]) => a + c, 0)} / ${Object.values(d.sc).reduce((a, [, t]) => a + t, 0)}問</div>`).join('')}
      <a class="btn sub block" href="#/diag?restart=1">診断テストを受け直す</a></div>` : ''}
  `, 'stats');
}

// =====================================================
// 設定
// =====================================================
function settings() {
  const s = store.get();
  const cfg = sync.config();
  const next = s.settings.nextUnits || [];
  const last = sync.lastSyncAt();
  render('設定', `
    <div class="card">
      <h3 style="margin-top:0">授業で次に扱う単元（予習）</h3>
      <p class="muted small">チェックした単元が「今日のメニュー」の文法で優先して出ます。授業が終わったら外してください。</p>
      ${C.units.map(u => `<label class="check"><input type="checkbox" data-next="${u.id}" ${next.includes(u.id) ? 'checked' : ''}> ${u.no}. ${esc(u.title)}</label>`).join('')}
    </div>
    <div class="card">
      <h3 style="margin-top:0">文法の問題</h3>
      <label class="check"><input type="checkbox" id="reasons" ${s.settings.reasons !== false ? 'checked' : ''}> 答えのあとに「根拠」も選ぶ</label>
      <p class="muted small">ふだんの問題と診断テストの両方に効きます。</p>
    </div>
    <div class="card">
      <h3 style="margin-top:0">単語</h3>
      <label>1日に覚える新しい語の数</label>
      <select id="newPerDay">${[0, 5, 8, 10, 12, 15, 20].map(n => `<option ${n === (s.settings.newPerDay ?? 10) ? 'selected' : ''}>${n}</option>`).join('')}</select>
    </div>
    <div class="card">
      <h3 style="margin-top:0">GitHub と同期</h3>
      <p class="muted small">記録を GitHub の非公開リポジトリに保存します。Mac の Claude Code が読めるようになり、スマホを替えても記録が残ります。設定方法は <a href="#/help">使い方</a> を見てください。</p>
      <label>GitHub のユーザー名</label>
      <input type="text" id="owner" value="${esc(cfg.owner || '')}" autocapitalize="off" autocorrect="off" placeholder="例：taro-eigo">
      <label>データ用リポジトリ名</label>
      <input type="text" id="repo" value="${esc(cfg.repo || 'eigo-data')}" autocapitalize="off" autocorrect="off">
      <label>鍵（Fine-grained personal access token）</label>
      <input type="password" id="token" value="${esc(cfg.token || '')}" autocapitalize="off" autocorrect="off" placeholder="github_pat_…">
      <p class="muted small">鍵はこのスマホの中だけに保存され、GitHub 以外には送られません。</p>
      <button class="block" id="saveSync">保存して同期する</button>
      <div class="muted small" style="margin-top:6px">最終同期：${last ? new Date(last).toLocaleString('ja-JP') : 'まだありません'}</div>
    </div>
    <div class="card">
      <h3 style="margin-top:0">バックアップ</h3>
      <button class="sub block" id="export">記録をファイルに書き出す</button>
      <label>ファイルから読み込む（今の記録と統合します）</label>
      <input type="file" id="import" accept="application/json">
    </div>
    <a class="btn ghost block" href="#/help">使い方</a>
    <p class="muted small center" style="margin-top:16px">英語トレーニング 段階3</p>
  `, 'settings');

  $main.querySelectorAll('[data-next]').forEach(cb => cb.onchange = () => {
    const id = cb.dataset.next;
    const list = (s.settings.nextUnits || []).filter(x => x !== id);
    s.settings.nextUnits = cb.checked ? [...list, id] : list;
    s.settings.t = Date.now();
    store.save();
    sync.syncSoon();
  });
  document.getElementById('reasons').onchange = e => {
    s.settings.reasons = e.target.checked;
    s.settings.t = Date.now();
    store.save();
    sync.syncSoon();
  };
  document.getElementById('newPerDay').onchange = e => {
    s.settings.newPerDay = Number(e.target.value);
    s.settings.t = Date.now();
    store.save();
    sync.syncSoon();
  };
  document.getElementById('saveSync').onclick = async () => {
    sync.setConfig({
      owner: document.getElementById('owner').value.trim(),
      repo: document.getElementById('repo').value.trim(),
      token: document.getElementById('token').value.trim(),
    });
    if (!sync.configured()) return toast('3つとも入力してください');
    const ok = await sync.syncNow();
    toast(ok ? '同期できました' : sync.lastStatus.text);
    if (ok) settings();
  };
  document.getElementById('export').onclick = () => {
    const blob = new Blob([JSON.stringify(store.get(), null, 1)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `eigo-backup-${store.today()}.json`;
    a.click();
  };
  document.getElementById('import').onchange = async e => {
    const f = e.target.files[0];
    if (!f) return;
    try {
      const data = JSON.parse(await f.text());
      store.replace(store.merge(store.get(), data));
      toast('読み込みました');
    } catch { toast('読み込めませんでした'); }
  };
}

function help() {
  render('使い方', `
    <div class="card">
      <h3 style="margin-top:0">毎日の使い方</h3>
      <ol>
        <li>「今日」タブを開くと、今日やることが出ます</li>
        <li>上から順に：単語 → 文法 → 生徒に説明する練習</li>
        <li>時間がない日は「5分だけ版」に切り替え</li>
        <li>授業で次に扱う単元は、文法の単元ページの「☆授業の予習に登録」か設定から</li>
      </ol>
    </div>
    <div class="card">
      <h3 style="margin-top:0">GitHub 同期の設定（最初に1回だけ）</h3>
      <ol class="small">
        <li>GitHub で <b>eigo-data</b> という名前の <b>Private（非公開）</b>リポジトリを作る</li>
        <li>GitHub の Settings → Developer settings → Personal access tokens → <b>Fine-grained tokens</b> → Generate new token</li>
        <li>Repository access：<b>Only select repositories</b> で eigo-data だけを選ぶ</li>
        <li>Permissions → Repository permissions → <b>Contents を Read and write</b> にする</li>
        <li>できた鍵（github_pat_ で始まる文字）をコピーして、このアプリの設定に貼る</li>
      </ol>
      <p class="muted small">鍵には期限があります。期限が切れたら同じ手順で作り直して貼り替えてください。</p>
    </div>
    <div class="card">
      <h3 style="margin-top:0">ホーム画面に追加（iPhone）</h3>
      <p class="small">Safari でこのページを開き、下の共有ボタン（□に↑）→「ホーム画面に追加」。以後はアイコンから開けます。</p>
    </div>
  `, 'settings');
}

// =====================================================
// 起動
// =====================================================
(async function start() {
  try {
    await C.loadAll();
  } catch (e) {
    $main.innerHTML = `<div class="card">教材の読み込みに失敗しました。電波の良い場所で開き直してください。<br><span class="muted small">${esc(e.message)}</span></div>`;
    return;
  }
  route();
  sync.syncNow().then(ok => { if (ok && !studying) route(); });
  if ('serviceWorker' in navigator && location.hostname !== 'localhost' && location.hostname !== '127.0.0.1') {
    navigator.serviceWorker.register('sw.js');
  }
})();
