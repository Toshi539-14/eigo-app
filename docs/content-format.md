# 教材データの形式

すべて UTF-8 の JSON。解説は日本語中心、例文と問題は英語。
市販教材・過去問の文をそのまま使わない（すべてオリジナル）。

## 文法単元 `data/grammar/<id>.json`

```json
{
  "id": "tense",
  "no": 2,
  "title": "時制",
  "goal": "この単元で分かるようになること（1〜2文）",
  "sections": [
    {
      "h": "見出し",
      "body": "本文。段落は空行で区切る。**強調** が使える。\n\n例文は行頭に「> 」を付ける：\n> I have lived here for ten years.（10年間ここに住んでいる）"
    }
  ],
  "pitfalls": [
    "生徒がつまずきやすいポイント（教える側の視点で。なぜ間違えるのか、どう説明すると伝わるか）"
  ],
  "explainTask": "生徒に説明する練習のお題（例：現在完了と過去形の違いを、高校1年生に例文つきで説明してください）",
  "questions": [ ... ]
}
```

### sections の書き方
- 4〜7個。各セクションは「ルール → **なぜそうなるか**（イメージ・理屈） → 例文」の順。
- 丸暗記ではなく理由を説明する。例：「現在完了は『過去の出来事が今とつながっている』ことを表すので、yesterday のような今と切れた時を表す語とは一緒に使えない」。
- 共通テスト・中堅私大・英検2級でよく問われる点を入れる。発展的な内容（難関私大レベル）も1セクション入れてよい（見出しに【発展】と付ける）。

### questions（1単元 18問）
共通項目：
- `id`: `"<単元id>-01"` 形式で連番
- `lv`: 1=基本（英検準2級〜2級）、2=標準（英検2級・共通テスト・中堅私大）、3=発展（難関私大レベル）。目安 lv1:6問 lv2:8問 lv3:4問
- `diag`: 診断テストに使う問題なら true。1単元ちょうど3問（lv1, lv2, lv3 を1問ずつ）
- `why`: 答えの理由。**正解の理由と、間違いの選択肢がなぜダメか**を日本語で2〜4文
- `point`: 問われているポイントを短く（例：「現在完了と過去を表す語」）

種類1 選択問題 `"type": "mc"`
```json
{ "id": "tense-01", "type": "mc", "lv": 1, "diag": true,
  "q": "I ( ) him since last year.",
  "choices": ["know", "knew", "have known", "had known"],
  "answer": 2,
  "point": "since と現在完了",
  "why": "since last year は『去年から今まで』なので、今とつながる現在完了 have known。knew は過去で今と切れている。had known は過去のある時点までの話。" }
```
- 空所は `( )` で表す。choices は4つ。answer は 0 始まりの番号。正解の位置はばらつかせる。

種類2 並べ替え `"type": "order"`
```json
{ "id": "tense-15", "type": "order", "lv": 2, "diag": false,
  "q": "彼女が来たときには、私たちはもう夕食を食べ終えていた。",
  "words": ["we", "had", "already", "finished", "dinner", "when", "she", "came"],
  "answer": "We had already finished dinner when she came.",
  "point": "過去完了",
  "why": "..." }
```
- words は正しい順に並べた語（アプリ側でシャッフルする）。文頭も小文字でよい（固有名詞と I は大文字）。ピリオド等は words に入れず answer にだけ付ける。words を順にスペースでつなぐと answer（大文字化・句読点を除く）と一致すること。
- 1単元に2〜4問。

種類3 誤り指摘 `"type": "error"`
```json
{ "id": "tense-17", "type": "error", "lv": 3, "diag": false,
  "q": "When I was a child, I have visited Kyoto twice.",
  "parts": ["When I was a child", "I have visited", "Kyoto", "twice"],
  "answer": 1,
  "fix": "I visited",
  "point": "現在完了と過去の時を表す語句",
  "why": "..." }
```
- parts は文を4つに区切ったもの（つなぐと q になる）。answer は誤りのある部分の番号。fix は正しい形。
- 1単元に1〜3問。

## 単語 `data/vocab/<file>.json`

配列。1語 = 1オブジェクト。
```json
[
  { "id": "adopt", "w": "adopt", "pos": "動", "ja": "採用する；養子にする",
    "ex": "The school decided to adopt a new teaching method.",
    "exJa": "その学校は新しい指導法を採用することにした。",
    "col": ["adopt a policy（方針を採用する）", "adopt an approach（方法を取り入れる）"],
    "note": "adapt（適応させる）と混同しやすい",
    "lv": 2 }
]
```
- `id`: 見出し語を小文字にしたもの（同じ綴りで品詞違いは別項目にせず1つにまとめる）
- `pos`: 動 / 名 / 形 / 副 / 前 / 接 / 熟（熟語） のいずれか
- `ja`: 主な意味を1〜3個、；で区切る
- `ex`: 自然な英文（10〜18語程度、高校生・教員の生活や社会の話題）。オリジナル。
- `col`: よく一緒に使う語（コロケーション）を2〜3個、日本語訳つき
- `note`: 任意。紛らわしい語・語法の注意。なければ省略
- `lv`: 1=英検準2級〜2級の基本、2=英検2級・共通テストの中心、3=やや難（中堅私大・英検準1級の入口）。目安 lv1:30% lv2:50% lv3:20%
