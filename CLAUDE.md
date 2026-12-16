# 英語トレーニング（自分用の英語学習 PWA）

## 使う人
- 高校の英語教員（体育学部出身・プログラミング初心者）。説明は**日本語で、専門用語を避けて**。
- 目標：英検2級合格、共通テスト・中堅私大の指導力、スピーキングとライティングの強化。
- 操作を頼まれたら、こちらで実行する。コマンドを覚えさせない。

## 公開先
- アプリ：https://toshi539-14.github.io/eigo-app/ （リポジトリ Toshi539-14/eigo-app・公開）
- 学習記録：Toshi539-14/eigo-data（**非公開**）。このフォルダの eigo-data/ に取ってきてある
- GitHub CLI は `~/.local/bin/gh`（PATH に無いのでフルパスで呼ぶ）。ログイン済み

## 構成
```
（このフォルダ）           … アプリ本体。GitHub の公開リポジトリ eigo-app → GitHub Pages で公開
├── index.html / css / js  … 画面とプログラム（ビルド不要の素の HTML/JS）
├── data/grammar/*.json    … 文法16単元（解説・問題）。形式は docs/content-format.md
├── data/vocab/v1〜v4.json … 単語400語
├── data/writing/prompts.json … ライティングのお題44題
├── data/speaking/topics.json … スピーキングのお題（面接形式・即興スピーチ・瞬間英作文）
├── tools/check.py / review.py … 教材の点検 / 添削の補助
├── data/index.json        … 読み込む単元・単語ファイルの一覧
├── sw.js / manifest       … オフライン対応・ホーム画面に追加
└── eigo-data/             … 学習記録。**別の非公開リポジトリ**（.gitignore 済み。公開側に入れない）
    ├── state.json         … スマホのアプリが書く学習記録（連続日数・解答履歴・単語SRS・説明練習など）
    └── submissions/       … 添削に出した答案（1件1ファイル）。Claude Code が feedback を書き込む
```

## 守ること
- 学習記録（eigo-data）を公開リポジトリに入れない。トークンをファイルに書かない。
- 教材は**オリジナル**。市販の単語帳・参考書・過去問の文をコピーしない。
- 教材を追加・修正したら、`python3 tools/check.py` で点検してから公開する（「問題なし」が出ること）。
- `state.json` は**スマホが書くファイル**。Claude Code は読むだけにする（書くと同期がぶつかる）。

## よく頼まれること

### 「アプリを起動して」（Mac で試す）
`python3 tools/serve.py` をこのフォルダで動かし、http://localhost:8765 を開く。

### 「公開して」「スマホに反映して」
1. `python3 tools/check.py` で点検
2. `git add -A && git commit -m "（変更内容を日本語で）" && git push`
3. 1〜2分で GitHub Pages に反映。スマホはアプリを開き直せば最新になる。

### 「記録を見て」「最近の様子を教えて」
1. `cd eigo-data && git pull`
2. `state.json` を読み、連続日数・学習時間・単元別の正答率・単語の定着・ミスの傾向（answers の q から data/grammar の point を引く）を日本語で短くまとめる。answers の r は「根拠も正しく選べたか」（true/false。根拠を聞いていないときは無し）なので、「答えは合っているが根拠がずれている」単元も報告する。

### 「添削して」「説明をチェックして」（毎回この手順で）
アプリで「提出」されたもの（ライティング・生徒に説明・単語の例文・スピーキングの書き起こし）を添削する。提出物は `eigo-data/submissions/<id>.json` に1件1ファイル。**アプリは新しいファイルを作るだけ**で、Claude Code は feedback を書き込んで status を reviewed にする。

1. `python3 tools/review.py pull` → `python3 tools/review.py list` で添削待ちを確認（0件ならそう伝えて終わり）
2. 1件ずつ `python3 tools/review.py show <id>` でお題・答案・前の版（書き直しの場合）を読む
3. 下の「採点基準」と「feedback の形」に沿って添削を作り、スクラッチパッド等に JSON で書く
   - 書き直し（version 2 以上）は、前回の指摘が直ったかを summary の最初に書く
   - errors の `unit` には、そのミスが属する文法単元のID（下の一覧）を必ず入れる。語彙・綴りなど単元がないものは空文字
4. `python3 tools/review.py save <id> <JSONファイル>` で書き込む（形式の点検つき。エラーが出たら直して再実行）
5. 全件終わったら `python3 tools/review.py push`
   - スマホの「Claudeで今すぐ添削」（依頼文入りで Claude を開き、返事を取り込む）で添削済みのものは status が reviewed（feedback.source が claude-app）なので list に出ない。採点基準は js/review.js にも同じものがあるので、基準を変えたら両方直す
6. チャットに、件数・各答案の点数・**共通して多かったミス**・次にやるとよい文法単元を短く報告する
   （「アプリを開き直すと添削が見られます」と添える）

#### 文法単元のID
basics=文型・品詞 / tense=時制 / modal=助動詞 / passive=受動態 / infinitive=不定詞 / gerund=動名詞 / participle=分詞・分詞構文 / relative=関係詞 / comparison=比較 / subjunctive=仮定法 / speech=話法 / article=冠詞・名詞 / preposition=前置詞 / conjunction=接続詞 / inversion=倒置・強調・省略 / question=疑問文・否定

#### 採点基準（score.items の観点と満点）
| 種類（meta.cat） | 観点（各の満点） | 合計 |
|---|---|---|
| 英検2級 意見論述 `eiken-opinion` | 内容 4 / 構成 4 / 語彙 4 / 文法 4 | 16 |
| 英検2級 要約 `eiken-summary` | 内容 4 / 構成 4 / 語彙 4 / 文法 4 | 16 |
| 和文英訳 `wabun` | 文構造・文法 5 / 語彙・語法 3 / 意味の正確さ 2 | 10 |
| 自由英作文 `jiyu` | 内容 5 / 構成 5 / 語彙 5 / 文法 5 | 20 |
| スピーキング 面接形式 `interview` | No.1 5 / No.2 5 / No.3 5 / No.4 5 / アティチュード 3 | 23 |
| スピーキング 即興スピーチ `speech` | 内容 5 / 構成 5 / 語彙・文法 5 / 流暢さ・量 5 | 20 |

- 英検の観点は英検の公表している観点に合わせる（内容＝課題に沿った意見と理由・要点を押さえているか、構成＝論理的な流れ・つなぎ言葉、語彙＝適切で多様な語、文法＝正確で多様な文）。語数の目安から大きく外れたら内容・構成で減点し、comment に理由を書く。要約は「本文の言い換え」ができているか（本文の丸写しは語彙で減点）。
- 和文英訳は「受験の採点者がどこで何点引くか」を comment に具体的に書く。
- comment には**減点理由**を必ず書く（満点なら「減点なし」と理由）。
- meta.hints があればヒントを見て書いた答案。ヒントの表現をそのまま使った部分は減点しないが、next で「次はヒントなしで」と一言ふれる。
- 説明の練習（explain）、単語の例文（sentence）、スピーキングの瞬間英作文（`shunkan`）と英語日記（`diary`）は点数でなく `grade`：A＝そのまま使える／B＝少し直せば使える／C＝考え方・使い方を直す必要あり。

#### feedback の形（JSON）
```json
{
  "score": { "total": 11, "max": 16, "items": [
    { "name": "内容", "score": 3, "max": 4, "comment": "理由2つは明確。2つ目の具体例が弱い" } ] },
  "grade": "B",
  "summary": "総評（日本語で3〜5文。良かった点→一番大事な改善点の順）",
  "errors": [
    { "original": "I have visited Kyoto last year.", "corrected": "I visited Kyoto last year.",
      "unit": "tense", "explanation": "last year は今と切れた過去なので現在完了は使えない" } ],
  "better": [
    { "original": "It is good for us.", "natural": "It benefits students in many ways.", "note": "good の多用を避ける" } ],
  "model": "模範解答（答案の内容・語数に合わせ、少し上のレベルで）",
  "teaching": "（任意）この答案のミスを生徒に教えるときの説明のコツ",
  "next": "次に書くとき意識すること（1〜2点）"
}
```
- writing：score・summary・model は必須。grade は不要。
- explain：grade・summary 必須。errors には説明の**内容の誤り**（英文法として間違った説明）を入れ、original に本人の説明の該当部分、corrected に正しい説明、unit にその単元。足りない観点（pitfalls）は summary に。model には「授業でそのまま話せる説明例」を入れる。
- sentence：grade・summary 必須。英文の誤りは errors、より自然な言い方は better、model に例文1〜2つ。
- speaking（type が speaking。meta.cat で種類が分かる）：
  - 書き起こしは**音声認識**。句読点・大文字・明らかな聞き間違いでは減点しない（聞き間違いらしいものは summary で一言ふれる）。言いよどみ（uh など）は流暢さの参考にとどめる。
  - interview：No.1〜4 の答えを、お題に入っている模範解答と比べて採点。英検の二次と同じく「質問に正面から答えているか」「理由があるか」「文法・語彙」を見る。アティチュードは応答の長さ・積極性から推測（音声のみなので 2〜3 を基本に）。model には No.1〜4 の模範応答を、本人の内容を生かして書く。
  - speech：model に、本人の話の内容を生かした1分間スピーチ（120〜150語）を書く。
  - shunkan：8文それぞれ正誤を見て、誤りは errors（unit はその単元）。grade と、言えなかった文の言い方を better に。
  - diary：英語で言えなかった・不自然だった表現を better に多めに入れ、model に日記の内容を自然な英語にしたもの（5〜8文）を書く。
  - 2回目以降（version 2 以上）は、前回の版と比べて**伸びた点**を summary の最初に書く。
  - better は「話し言葉として自然な言い方」（書き言葉に寄せすぎない）。
- 先生として生徒に説明できるようになることが目的なので、explanation は「なぜそうなるか」まで書く。

### 「記録を見て」でスピーキングもまとめる
state.json の days[日付].speak = { en: 'yes'|'ja'|'no', min } が「通勤で英語を話したか」の記録。直近30日の英語で話した日数・分数も報告する。

## 今後の予定
- 段階1〜3は完成（2026-12）。使いながら教材の追加・修正をする
