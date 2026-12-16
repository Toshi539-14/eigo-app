// 「Claudeアプリで今すぐ添削」：添削の依頼文を作り、返ってきた結果を読み取る
// 採点基準は CLAUDE.md の「添削して」と同じにしておくこと
import * as C from './content.js';
import * as subs from './subs.js';

const RUBRIC = {
  'eiken-opinion': [['内容', 4], ['構成', 4], ['語彙', 4], ['文法', 4]],
  'eiken-summary': [['内容', 4], ['構成', 4], ['語彙', 4], ['文法', 4]],
  'wabun': [['文構造・文法', 5], ['語彙・語法', 3], ['意味の正確さ', 2]],
  'jiyu': [['内容', 5], ['構成', 5], ['語彙', 5], ['文法', 5]],
  'interview': [['No.1', 5], ['No.2', 5], ['No.3', 5], ['No.4', 5], ['アティチュード', 3]],
  'speech': [['内容', 5], ['構成', 5], ['語彙・文法', 5], ['流暢さ・量', 5]],
};

const GUIDE = {
  'eiken-opinion': '英検2級の意見論述として採点。内容＝TOPICに沿った意見と理由2つ、構成＝論理的な流れとつなぎ言葉、語彙＝適切で多様な語、文法＝正確で多様な文。語数の目安から大きく外れたら内容・構成で減点。',
  'eiken-summary': '英検2級の要約として採点。本文の要点（各段落）を押さえ、本文の言い換えができているか。本文の丸写しは語彙で減点。',
  'wabun': '大学入試の和文英訳として採点。受験の採点者がどこで何点引くかを comment に具体的に書く。',
  'jiyu': '中堅私大の自由英作文として採点。主張・理由・具体例・結論の流れを見る。',
  'interview': '英検2級二次試験の面接として採点。書き起こしは音声認識なので、句読点・大文字・明らかな聞き間違いでは減点しない。質問に正面から答えているか・理由があるか・文法と語彙を見る。アティチュードは応答の長さと積極性から推測（2〜3を基本に）。model には No.1〜4 の模範応答を、本人の内容を生かして書く。',
  'speech': '1分間の即興スピーチとして採点。書き起こしは音声認識なので句読点や聞き間違いでは減点しない。model に本人の内容を生かした1分間スピーチ（120〜150語）を書く。better は話し言葉として自然な言い方に。',
  'shunkan': '瞬間英作文。各文の正誤を見て、誤りは errors に。言えなかった文の言い方を better に。書き起こしは音声認識なので句読点では減点しない。',
  'diary': '英語日記。英語で言えなかった・不自然だった表現を better に多めに入れ、model に日記の内容を自然な英語にしたもの（5〜8文）を書く。音声認識の聞き間違いでは減点しない。',
  'explain': '英語教員が「生徒に文法を説明する練習」として書いた説明。英文法として正確か、生徒がつまずくポイントに触れているかを見る。errors には説明の内容の誤り（original に本人の説明の該当部分、corrected に正しい説明）。model には授業でそのまま話せる説明例を書く。',
  'sentence': '単語を使った例文づくり。語法・コロケーションが正しく自然か。英文の誤りは errors、より自然な言い方は better、model に例文1〜2つ。',
};

const GRADE_TEXT = 'grade は A＝そのまま使える／B＝少し直せば使える／C＝考え方・使い方を直す必要あり。';

function kindOf(sub) {
  if (sub.type === 'writing' || sub.type === 'speaking') return sub.meta?.cat;
  return sub.type; // explain / sentence
}

export function buildPrompt(sub) {
  const kind = kindOf(sub);
  const rubric = RUBRIC[kind];
  const units = C.units.map(u => `${u.id}=${u.title}`).join(' / ');
  const prev = sub.parent ? subs.get(sub.parent) : null;
  const scoreJson = rubric
    ? `"score": { "total": 合計点, "max": ${rubric.reduce((a, [, m]) => a + m, 0)}, "items": [ ${rubric.map(([n, m]) => `{ "name": "${n}", "score": 点, "max": ${m}, "comment": "減点理由" }`).join(', ')} ] },`
    : `"grade": "A か B か C",`;
  return `あなたは日本の高校英語教員（英検2級を目指している）の英語を添削する先生です。次の答案を添削してください。

【添削の観点】
${GUIDE[kind] || ''}
${rubric ? `採点：${rubric.map(([n, m]) => `${n} ${m}点`).join(' / ')}（comment には必ず減点理由を書く。満点なら「減点なし」と理由）` : GRADE_TEXT}
・本人は先生として生徒に説明できるようになりたいので、ミスの説明は「なぜそうなるか」まで日本語で書く。
${prev ? `・これは${sub.version}回目の提出（書き直し・2回目）。前回の答案と比べて伸びた点・直った点を総評の最初に書く。` : ''}
${sub.meta?.hints?.length ? `・本人はヒント（${sub.meta.hints.map(k => ({ plan: '組み立て', phrases: '表現', starter: '書き出し' })[k] || k).join('・')}）を見て書いた。ヒントの表現をそのまま使った部分は減点しないが、次はヒントなしで書けるよう next で一言ふれる。` : ''}

【お題】
${sub.prompt}

【答案】
${sub.answer}
${prev ? `\n【前回の答案】\n${prev.answer}\n${prev.feedback?.summary ? `【前回の総評】\n${prev.feedback.summary}\n` : ''}` : ''}
【返し方】
まず日本語で、読みやすく添削を書いてください（点数・総評・ミスと直し方・より自然な表現・模範解答）。
そのあと最後に、同じ内容を次の形の JSON にして \`\`\`json と \`\`\` で囲んで出してください（アプリに取り込みます）。
errors の unit には、そのミスが属する文法単元のIDを入れる（語彙・綴りなど該当しないものは ""）：
${units}

\`\`\`json
{
  ${scoreJson}
  "summary": "総評（日本語3〜5文。良かった点→一番大事な改善点）",
  "errors": [ { "original": "答案の該当部分", "corrected": "直した形", "unit": "単元ID", "explanation": "なぜそうなるか" } ],
  "better": [ { "original": "答案の表現", "natural": "より自然な表現", "note": "ひとこと" } ],
  "model": "模範解答",
  "teaching": "このミスを生徒に教えるときのコツ（任意）",
  "next": "次に意識すること（1〜2点）"
}
\`\`\``;
}

// 貼り付けられた文章から JSON を取り出して整える。だめならエラーの文を投げる
export function parseFeedback(text, sub) {
  let raw = null;
  const blocks = [...text.matchAll(/```(?:json)?\s*([\s\S]*?)```/g)].map(m => m[1]);
  for (const b of blocks.reverse()) { if (b.trim().startsWith('{')) { raw = b; break; } }
  if (!raw) {
    const a = text.indexOf('{'), b = text.lastIndexOf('}');
    if (a >= 0 && b > a) raw = text.slice(a, b + 1);
  }
  if (!raw) throw new Error('JSON の部分が見つかりません。Claude の返事の最後にある ```json の部分も含めてコピーしてください');
  let fb;
  try { fb = JSON.parse(raw); }
  catch { throw new Error('JSON を読み取れませんでした。Claude に「JSON だけをもう一度出して」と頼み、それを貼ってください'); }

  const kind = kindOf(sub);
  if (!fb.summary || typeof fb.summary !== 'string') throw new Error('総評（summary）が入っていません');
  if (RUBRIC[kind]) {
    const sc = fb.score;
    if (!sc || !Array.isArray(sc.items) || !sc.items.length) throw new Error('点数（score）が入っていません');
    sc.items = sc.items.map(it => ({ name: String(it.name || ''), score: Number(it.score) || 0, max: Number(it.max) || 0, comment: String(it.comment || '') }));
    sc.total = sc.items.reduce((a, it) => a + it.score, 0);   // 合計は足し算し直す
    sc.max = sc.items.reduce((a, it) => a + it.max, 0);
  } else if (!['A', 'B', 'C'].includes(fb.grade)) {
    fb.grade = String(fb.grade || '').trim().charAt(0).toUpperCase();
    if (!['A', 'B', 'C'].includes(fb.grade)) delete fb.grade;
  }
  fb.errors = (Array.isArray(fb.errors) ? fb.errors : []).filter(e => e && e.original && e.corrected)
    .map(e => ({ ...e, unit: C.unitById[e.unit] ? e.unit : '' }));
  fb.better = (Array.isArray(fb.better) ? fb.better : []).filter(b => b && b.original && b.natural);
  fb.reviewedAt = new Date().toISOString();
  fb.source = 'claude-app';
  return fb;
}
