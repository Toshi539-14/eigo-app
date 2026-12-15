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
├── data/index.json        … 読み込む単元・単語ファイルの一覧
├── sw.js / manifest       … オフライン対応・ホーム画面に追加
└── eigo-data/             … 学習記録。**別の非公開リポジトリ**（.gitignore 済み。公開側に入れない）
    └── state.json         … スマホのアプリが書く学習記録（連続日数・解答履歴・単語SRS・説明練習など）
```

## 守ること
- 学習記録（eigo-data）を公開リポジトリに入れない。トークンをファイルに書かない。
- 教材は**オリジナル**。市販の単語帳・参考書・過去問の文をコピーしない。
- 教材を追加・修正したら、`python3 tools/check.py` で点検してから公開する（「問題なし」が出ること）。
- `state.json` は**スマホが書くファイル**。Claude Code は読むだけにする（書くと同期がぶつかる）。

## よく頼まれること

### 「アプリを起動して」（Mac で試す）
`python3 -m http.server 8765` をこのフォルダで動かし、http://localhost:8765 を開く。

### 「公開して」「スマホに反映して」
1. `python3 tools/check.py` で点検
2. `git add -A && git commit -m "（変更内容を日本語で）" && git push`
3. 1〜2分で GitHub Pages に反映。スマホはアプリを開き直せば最新になる。

### 「記録を見て」「最近の様子を教えて」
1. `cd eigo-data && git pull`
2. `state.json` を読み、連続日数・学習時間・単元別の正答率・単語の定着・ミスの傾向（answers の q から data/grammar の point を引く）を日本語で短くまとめる。

### 「説明をチェックして」（段階1：生徒に説明する練習）
1. `cd eigo-data && git pull`
2. `state.json` の `explains`（単元ID → { text, t }）を読む。前回チェック以降に更新されたものだけ対象（`eigo-data/reviews/explain-log.md` に記録した時刻と比べる。なければ全部）。
3. 単元ごとに、data/grammar/<単元>.json の解説と照らして次を返す：
   - **正確さ**：間違い・誤解を招く言い方（あれば正しい説明に直す）
   - **足りない点**：生徒がつまずくポイント（pitfalls）に触れているか
   - **より伝わる言い方**：短い言い換え例と、使える例文1つ
   - **評価**：A（そのまま授業で使える）／B（少し直せば使える）／C（考え方を直す必要あり）
4. 結果を `eigo-data/reviews/explain-YYYY-MM-DD.md` に保存し、`explain-log.md` にチェックした時刻を追記して、eigo-data を commit & push。チャットにも要点を書く。

### 「添削して」（段階2から本格対応）
段階2でアプリに「提出」機能を付けたら、ここに手順を書き足す（`eigo-data/submissions/*.json` の status が submitted のものを添削し、feedback を書き込んで reviewed にする）。
段階1の今は「説明をチェックして」と同じ手順で explains を添削する。

## 今後の予定
- 段階2：ライティング（お題・提出・添削・書き直し・ミスと文法単元のひも付け）
- 段階3：スピーキング（Claude 音声モード用の指示文、書き起こしの貼り付け、前回との比較、音声日記との連携）
