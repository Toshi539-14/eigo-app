// スピーキング（通勤中に Claude の音声モードで話す → 書き起こしを貼って添削に出す）
import * as store from './store.js';
import * as C from './content.js';
import * as sync from './sync.js';
import * as subs from './subs.js';
import { $main, esc, toast, render, go } from './ui.js';
import { statusTag, scoreText, renderFeedback } from './writing.js';

export const CAT = {
  interview: '英検2級 面接形式',
  speech: '即興スピーチ',
  shunkan: '瞬間英作文',
  diary: '英語日記',
};

// 英語日記はお題ファイルではなくここで定義
const DIARY = [
  { id: 'diary-en', cat: 'diary', title: '英語日記（英語だけ）', lv: 2 },
  { id: 'diary-mix', cat: 'diary', title: '日本語の日記 → 英語で言い直す', lv: 1 },
];

export function topics() { return [...C.topics, ...DIARY]; }
export function topicById(id) { return C.topicById[id] || DIARY.find(d => d.id === id); }

// ---------- 今日のおすすめ ----------
export function suggestTopic() {
  const dayNo = Math.floor(Date.now() / 86400000);
  const order = ['interview', 'shunkan', 'speech'];
  const cat = order[dayNo % order.length];
  if (cat === 'shunkan') {
    const t = C.topicById[`sk-${C.pickUnit()}`];
    if (t) return t;
  }
  const list = C.topics.filter(t => t.cat === cat);
  if (!list.length) return DIARY[0];
  const fresh = list.find(t => !subs.byRef('speaking', t.id).length);
  return fresh || list[dayNo % list.length];
}

// ---------- 音声モードに貼る指示文 ----------
const COMMON = (title) => `これから車の運転中に、音声だけで英語のスピーキング練習をします。私は画面を見られません。次のルールで進めてください。
・短く、はっきり、ゆっくりめの英語で話す。質問は1回に1つ。
・私が答え終わるまで待つ。黙っている時間が長いときは "Take your time." とだけ言う。
・練習の途中では、私の英語を直さない（指示がある場合を除く）。
・私が「ストップ」と言ったら、すぐに止まって待つ。
・私が「まとめて」と言ったら（または全部終わったら）、最後に次の形式で書き起こしを出す。

【書き起こしのルール】私が英語で話した内容を、文法の誤り・言い直し・言いよどみ（uh, um など）も含めて、聞こえたとおり一字一句そのまま書く。絶対に直したり、きれいにしたりしない。日本語で話した部分は（日本語）と書く。
=== 書き起こし ===
お題: ${title}
Q: （あなたの質問や読み上げた日本語）
A: （私の発話そのまま）
（くり返し）
=== ここまで ===
書き起こしの後の感想は日本語で1〜2文だけ（くわしい添削は後で別にするので不要）。`;

export function voicePrompt(t) {
  let body = '';
  if (t.cat === 'interview') {
    body = `【英検2級 面接の練習】あなたは英検2級の二次試験の面接官です。カードは見られないので、次の順で進めてください。
1. "Let's begin." と言ってから、次のパッセージを英語でゆっくり2回読み上げる（私は聞くだけ）。
   ${t.passageTitle}
   ${t.passage}
2. No.1: "${t.q1}"
3. No.2: 次の場面を英語で読み上げ、私に "One day, ..." で始めて3〜4文で説明させる。
   ${t.q2}
4. No.3: "${t.q3}"（答えが短すぎるときだけ "Why?" と1回聞く）
5. No.4: "${t.q4}"（同じく、短すぎるときだけ "Why?" と1回）
6. "That's all. Thank you." と言って、書き起こしを出す。`;
  } else if (t.cat === 'speech') {
    body = `【1分間の即興スピーチ】
1. テーマを英語で2回読み上げる："${t.topic}"
2. "You have 30 seconds to think." と言って待つ。私が "Ready" と言ったら "Please start." と言う。
3. 私が1分くらい話す。話し終えたら、内容に関する質問を2つ、1つずつする。
4. 最後に「もう一度同じテーマで話しますか？」と聞く。私が "Yes" なら2回目も同じ流れで聞く（2回目も書き起こしに入れる）。
5. 書き起こしを出す。`;
  } else if (t.cat === 'shunkan') {
    body = `【瞬間英作文：${C.unitById[t.unit]?.title || ''}】
次の日本語を1文ずつ読み上げてください。私が英語で言ったら、
・正しければ "Good." と言って、模範解答を1回言う
・違っていれば、模範解答を1回ゆっくり言って、私にくり返させる
そして次へ進む（この練習だけは、その場で直してよい）。全部終わったら、間違えたものだけもう一度出す。
${t.items.map((it, i) => `${i + 1}. ${it.ja}（模範：${it.en}）`).join('\n')}
書き起こしでは、Q に日本語、A に私の発話そのまま、その下に「模範:」を書く。`;
  } else if (t.id === 'diary-en') {
    body = `【英語日記】
1. "How was your day?" と聞く。私が英語で今日のことを話す。
2. 内容について短い質問を3〜4個、1つずつする（会話を広げる）。
3. 私が日本語になってしまったら、英語での言い方を短く教えて、私に言い直させる。
4. 書き起こしを出す。`;
  } else {
    body = `【日本語の日記 → 英語で言い直す】
1. まず私が日本語で今日の日記を話す。あなたは「うん」程度のあいづちだけ。
2. 私が話し終えたら、その中から3〜4つの文を選び、1つずつ日本語で読み上げて、私に英語で言わせる。
3. 私が言ったら、より自然な言い方を1回だけ英語で言う（この練習だけは、その場で直してよい）。
4. 書き起こしを出す（日本語の日記の部分は短い要約でよい。英語の発話はそのまま）。`;
  }
  return COMMON(t.title) + '\n\n' + body;
}

// 書き起こしの部分だけ取り出す（印がなければ全文）
function extractTranscript(text) {
  const m = text.match(/=== ?書き起こし ?===([\s\S]*?)(=== ?ここまで ?===|$)/);
  return (m ? m[1] : text).trim();
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = document.getElementById('promptText');
    if (ta) { ta.removeAttribute('readonly'); ta.select(); document.execCommand('copy'); ta.setAttribute('readonly', ''); return true; }
    return false;
  }
}

// ---------- 通勤の記録（英語で話したか） ----------
export function speakLog(date = store.today()) {
  return store.get().days[date]?.speak || null;
}
function setSpeakLog(en, min) {
  const d = store.day();
  const prev = d.speak || {};
  d.speak = { en, min: min ?? prev.min ?? 0, t: Date.now() };
  if (en === 'yes') d.done.speaking = true;
  store.save();
  sync.syncSoon();
}
function addSpeakMinutes(min) {
  const d = store.day();
  const prev = d.speak || { min: 0 };
  d.speak = { en: 'yes', min: (prev.en === 'yes' ? prev.min || 0 : 0) + min, t: Date.now() };
  d.done.speaking = true;
  store.save();
}

function logCard() {
  const lg = speakLog();
  const btn = (v, label) => `<button class="${lg?.en === v ? '' : 'sub'}" data-log="${v}" style="flex:1;padding:10px 4px;font-size:14px">${label}</button>`;
  return `<div class="card">
    <b>🚗 今日の通勤</b> <span class="muted small">（英語で話したかを記録）</span>
    <div class="row" style="margin-top:8px">${btn('yes', '英語で話した')}${btn('ja', '日本語だけ')}${btn('no', '話さなかった')}</div>
    <div class="row small" style="margin-top:8px"><span>英語で話した時間</span>
      <select id="logMin" style="width:auto">${[0, 3, 5, 10, 15, 20, 30, 45, 60].map(n => `<option ${n === (lg?.min || 0) ? 'selected' : ''} value="${n}">${n}分</option>`).join('')}</select></div>
  </div>`;
}
function bindLog(rerender) {
  $main.querySelectorAll('[data-log]').forEach(b => b.onclick = () => {
    setSpeakLog(b.dataset.log, Number(document.getElementById('logMin').value));
    toast('記録しました');
    rerender();
  });
  const sel = document.getElementById('logMin');
  if (sel) sel.onchange = () => setSpeakLog(speakLog()?.en || 'yes', Number(sel.value));
}

// =====================================================
// スピーキングのトップ
// =====================================================
export function speakingHome() {
  const sug = suggestTopic();
  const recent = subs.all().filter(s => s.type === 'speaking').slice(0, 8);
  const latest = id => subs.byRef('speaking', id)[0];
  render('スピーキング', `
    ${logCard()}
    <div class="card">
      <div class="muted small">今日のおすすめ・${CAT[sug.cat]}</div>
      <div class="title"><b>${esc(sug.title)}</b></div>
      <a class="btn block" href="#/speak/${sug.id}">準備する（指示文をコピー）</a>
    </div>
    <div class="card">
      <div class="title"><b>🗣 英語日記</b> <span class="muted small">いつもの音声日記を英語で</span></div>
      ${DIARY.map(d => `<a class="btn sub block" href="#/speak/${d.id}">${esc(d.title)}</a>`).join('')}
    </div>
    ${['interview', 'speech', 'shunkan'].map(cat => `
      <details class="card" ${cat === sug.cat ? 'open' : ''}>
        <summary><b>${CAT[cat]}</b> <span class="muted small">${C.topics.filter(t => t.cat === cat).length}題</span></summary>
        <div class="list">${C.topics.filter(t => t.cat === cat).map(t => `
          <a class="item" href="#/speak/${t.id}"><span class="grow">${esc(t.title)} <span class="muted small">${'★'.repeat(t.lv || 1)}</span></span>${statusTag(latest(t.id))}</a>`).join('')}
        </div>
      </details>`).join('')}
    ${recent.length ? `<div class="card"><h3 style="margin-top:0">最近の提出</h3><div class="list">
      ${recent.map(s => `<a class="item" href="#/sub/${s.id}"><span class="grow">${esc(s.title)}<br><span class="muted small">${s.createdDate}${s.version > 1 ? `・${s.version}回目` : ''}</span></span>${statusTag(s)}</a>`).join('')}
    </div></div>` : ''}
    <a class="btn ghost block" href="#/speak-help">車での使い方</a>
  `, 'speaking');
  bindLog(speakingHome);
}

// =====================================================
// 1つのお題：準備（コピー）→ 書き起こしを貼って提出
// =====================================================
export function speakPage(id) {
  const t = topicById(id);
  if (!t) return go('#/speaking');
  const prompt = voicePrompt(t);
  const past = subs.byRef('speaking', id);
  const prev = past[0];
  const draftKey = `eigo.sdraft.${id}`;
  render(CAT[t.cat], `
    <div class="card">
      <div class="muted small">${CAT[t.cat]}${t.lv ? '・' + '★'.repeat(t.lv) : ''}${past.length ? `・${past.length + 1}回目` : ''}</div>
      <h3 style="margin-top:4px">${esc(t.title)}</h3>
      ${t.topic ? `<div class="lesson"><div class="ex">${esc(t.topic)}</div></div><div class="small muted">${esc(t.topicJa || '')}　${esc(t.tips || '')}</div>` : ''}
      ${t.cat === 'interview' ? `<details><summary>問題と模範解答を見る（予習用）</summary><div class="small" style="margin-top:6px">
        <b>${esc(t.passageTitle)}</b><br>${esc(t.passage)}<br><br>
        <b>No.1</b> ${esc(t.q1)}<br><span class="muted">${esc(t.a1)}</span><br>
        <b>No.2</b> ${esc(t.q2)}<br><span class="muted">${esc(t.a2)}</span><br>
        <b>No.3</b> ${esc(t.q3)}<br><span class="muted">${esc(t.a3)}</span><br>
        <b>No.4</b> ${esc(t.q4)}<br><span class="muted">${esc(t.a4)}</span></div></details>` : ''}
      ${t.cat === 'shunkan' ? `<details><summary>8文と模範解答を見る</summary><ol class="small">${t.items.map(it => `<li>${esc(it.ja)}<br><span class="muted">${esc(it.en)}</span></li>`).join('')}</ol></details>` : ''}
    </div>

    <div class="card">
      <h3 style="margin-top:0">① 出発前（車に乗る前）</h3>
      <button class="block" id="copy">📋 指示文をコピー</button>
      <ol class="small" style="margin-top:10px">
        <li>Claude アプリを開き、<b>新しいチャット</b>に貼り付けて送信</li>
        <li>入力欄の横の<b>音声モードのボタン</b>を押す</li>
        <li>スマホを置いて出発。あとは<b>話すだけ</b>（画面は見ない）</li>
      </ol>
      <details><summary class="small">指示文の中身</summary><textarea id="promptText" readonly style="min-height:160px;font-size:13px">${esc(prompt)}</textarea></details>
    </div>

    <div class="card">
      <h3 style="margin-top:0">② 着いてから</h3>
      <ol class="small">
        <li>車を止めてから「<b>まとめて</b>」と言い、音声モードを終える</li>
        <li>Claude が出した「=== 書き起こし ===」の部分を長押しでコピー（全体をコピーしてもOK）</li>
        <li>下に貼り付けて「提出する」</li>
      </ol>
      <textarea id="tx" placeholder="ここに書き起こしを貼り付け">${esc(localStorage.getItem(draftKey) || '')}</textarea>
      <div class="row small" style="margin-top:8px"><span>話した時間</span>
        <select id="min" style="width:auto">${[3, 5, 10, 15, 20, 30].map(n => `<option value="${n}" ${n === 10 ? 'selected' : ''}>${n}分</option>`).join('')}</select></div>
      <button class="block" id="submit">提出する（添削に出す）</button>
    </div>

    ${prev?.feedback ? `<details class="card"><summary><b>前回の添削を見る</b>（${esc(scoreText(prev))}）</summary>${renderFeedback(prev.feedback)}</details>` : ''}
    ${past.length ? `<div class="card"><h3 style="margin-top:0">これまでの記録</h3><div class="list">
      ${past.map(s => `<a class="item" href="#/sub/${s.id}"><span class="grow small">${s.createdDate}・${s.version}回目</span>${statusTag(s)}</a>`).join('')}</div></div>` : ''}
  `, 'speaking');

  document.getElementById('copy').onclick = async () => {
    toast(await copyText(prompt) ? 'コピーしました。Claude アプリに貼り付けてください' : 'コピーできませんでした。「指示文の中身」から手動でコピーしてください');
  };
  const tx = document.getElementById('tx');
  tx.addEventListener('input', () => localStorage.setItem(draftKey, tx.value));
  document.getElementById('submit').onclick = () => {
    const transcript = extractTranscript(tx.value);
    if (subs.wordCount(transcript) < 5) return toast('書き起こしを貼り付けてください');
    const min = Number(document.getElementById('min').value);
    const sub = subs.submit({
      type: 'speaking', ref: id, title: `${CAT[t.cat]}：${t.title}`,
      prompt: topicSummary(t), answer: transcript,
      parent: prev?.id || null,
      meta: { cat: t.cat, minutes: min, unit: t.unit || null, words: subs.wordCount(transcript) },
    });
    localStorage.removeItem(draftKey);
    addSpeakMinutes(min);
    store.countItem();
    store.save();
    sync.syncSoon(300);
    toast('提出しました');
    go(`#/sub/${sub.id}`);
  };
}

// 添削する人（Claude Code）向けのお題の説明
function topicSummary(t) {
  const head = `【${CAT[t.cat]}】${t.title}（Claude の音声モードで話した内容の書き起こし。音声認識なので句読点・大文字や聞き間違いは差し引いて評価する）`;
  if (t.cat === 'interview') return `${head}\nPassage: ${t.passageTitle} / ${t.passage}\nNo.1: ${t.q1}\n（模範）${t.a1}\nNo.2（場面説明）: ${t.q2}\n（模範）${t.a2}\nNo.3: ${t.q3}\n（模範）${t.a3}\nNo.4: ${t.q4}\n（模範）${t.a4}`;
  if (t.cat === 'speech') return `${head}\nTopic: ${t.topic}（${t.topicJa}）`;
  if (t.cat === 'shunkan') return `${head}\n文法単元: ${t.unit}\n${t.items.map((it, i) => `${i + 1}. ${it.ja} → ${it.en}`).join('\n')}`;
  return head;
}

// =====================================================
// 車での使い方
// =====================================================
export function speakHelp() {
  render('車での使い方', `
    <div class="card">
      <h3 style="margin-top:0">安全のために</h3>
      <ul class="small">
        <li>指示文のコピー・貼り付け・音声モードの開始は、<b>必ず出発前</b>に済ませる</li>
        <li>運転中は画面を見ない・触らない。聞き取れなくても気にしない</li>
        <li>止めたいときは「ストップ」と言う</li>
      </ul>
    </div>
    <div class="card">
      <h3 style="margin-top:0">毎日の流れ</h3>
      <ol class="small">
        <li>このアプリの「話す」→ 今日のおすすめ →「指示文をコピー」</li>
        <li>Claude アプリ → 新しいチャット → 貼り付けて送信 → 音声モード</li>
        <li>運転しながら話す（5〜20分）</li>
        <li>着いたら「まとめて」→ 書き起こしをコピー → このアプリに貼って提出</li>
        <li>自宅の Mac で Claude Code に「添削して」</li>
        <li>同じお題をもう一度話すと、前回の点数と比べられます</li>
      </ol>
    </div>
    <div class="card">
      <h3 style="margin-top:0">いつもの音声日記とつなげる</h3>
      <p class="small">日本語の日記を話している日は「日本語の日記 → 英語で言い直す」を使うと、日記のあとにそのまま英語の練習になります。
      書き起こしを提出しない日も、「話す」画面の「今日の通勤」で<b>英語で話した／日本語だけ</b>を記録しておくと、記録画面で英語を話した日数が分かります。</p>
    </div>
  `, 'speaking');
}

// =====================================================
// 記録画面のスピーキング
// =====================================================
export function speakingStatsHtml() {
  const s = store.get();
  const now = store.today();
  const cells = [];
  let enDays = 0, mins = 0;
  for (let k = 29; k >= 0; k--) {
    const d = store.addDays(now, -k);
    const lg = s.days[d]?.speak;
    if (lg?.en === 'yes') { enDays++; mins += lg.min || 0; }
    if (k < 14) cells.push(`<div class="${lg?.en === 'yes' ? 'l3' : lg?.en === 'ja' ? 'l1' : ''} ${d === now ? 'today' : ''}">${Number(d.slice(8))}</div>`);
  }
  const sp = subs.all().filter(x => x.type === 'speaking');
  const trend = ['interview', 'speech'].map(cat => {
    const xs = sp.filter(x => x.meta?.cat === cat && x.feedback?.score?.max).sort((a, b) => a.createdAt - b.createdAt);
    return xs.length ? `<div class="small"><b>${CAT[cat]}</b>：${xs.slice(-6).map(x => `${x.feedback.score.total}/${x.feedback.score.max}`).join(' → ')}</div>` : '';
  }).join('');
  return `<div class="card">
    <h3 style="margin-top:0">スピーキング</h3>
    <div class="small">直近30日で英語を話した日：<b>${enDays}日</b>（約${mins}分）／ 提出 ${sp.length}件</div>
    <div class="cal" style="margin-top:8px">${cells.join('')}</div>
    <div class="muted small" style="margin:6px 0">直近2週間。濃い＝英語で話した、薄い＝日本語だけ</div>
    ${trend}
  </div>`;
}
