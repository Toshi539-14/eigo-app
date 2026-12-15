"""添削の補助。CLAUDE.md の「添削して」の手順から使う。

  python3 tools/review.py pull            eigo-data を最新にする
  python3 tools/review.py list            添削待ちの一覧
  python3 tools/review.py show <id>       お題・答案・前の版の添削を表示
  python3 tools/review.py save <id> <feedback.json>
                                          添削を点検して書き込み、status を reviewed にする
  python3 tools/review.py push            eigo-data に記録して GitHub に送る
"""
import json, os, subprocess, sys, glob
from datetime import datetime, timezone, timedelta

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, 'eigo-data')
SUB = os.path.join(DATA, 'submissions')
UNITS = json.load(open(os.path.join(ROOT, 'data/index.json')))['grammar']
JST = timezone(timedelta(hours=9))


def git(*args):
    return subprocess.run(['git', '-C', DATA, *args], check=True, capture_output=True, text=True).stdout


def load(sid):
    path = os.path.join(SUB, f'{sid}.json')
    if not os.path.exists(path):
        sys.exit(f'見つかりません: {sid}')
    return path, json.load(open(path))


def all_subs():
    out = []
    for f in glob.glob(os.path.join(SUB, '*.json')):
        try:
            out.append(json.load(open(f)))
        except Exception as e:
            print(f'読めないファイル {f}: {e}')
    return sorted(out, key=lambda s: s.get('createdAt', 0))


def cmd_pull():
    print(git('pull', '--ff-only').strip() or 'ok')


def cmd_list():
    waiting = [s for s in all_subs() if s.get('status') == 'submitted']
    if not waiting:
        print('添削待ちはありません')
    for s in waiting:
        print(f"{s['id']}\t{s['type']}\tv{s.get('version', 1)}\t{s['title']}")
    print(f'\n合計 {len(waiting)} 件')


def cmd_show(sid):
    _, s = load(sid)
    print(f"# {s['title']}（{s['type']}・{s.get('version', 1)}回目）")
    print(f"\n## お題\n{s['prompt']}")
    print(f"\n## 答案\n{s['answer']}")
    if s.get('meta'):
        print(f"\n## メタ情報\n{json.dumps(s['meta'], ensure_ascii=False)}")
    p = s.get('parent')
    while p:
        path = os.path.join(SUB, f'{p}.json')
        if not os.path.exists(path):
            break
        prev = json.load(open(path))
        print(f"\n## 前の版（{prev.get('version', 1)}回目）\n{prev['answer']}")
        if prev.get('feedback'):
            print(f"\n### 前の版への添削\n{json.dumps(prev['feedback'], ensure_ascii=False, indent=1)}")
        p = prev.get('parent')


def check_feedback(s, fb):
    errs = []
    if not isinstance(fb.get('summary'), str) or not fb['summary'].strip():
        errs.append('summary（総評）がない')
    cat = (s.get('meta') or {}).get('cat')
    needs_score = s['type'] == 'writing' or (s['type'] == 'speaking' and cat in ('interview', 'speech'))
    if needs_score:
        sc = fb.get('score')
        if not sc or not isinstance(sc.get('total'), (int, float)) or not isinstance(sc.get('max'), (int, float)):
            errs.append('writing / スピーキング（面接・スピーチ）には score {total, max, items} が必要')
        else:
            items = sc.get('items', [])
            if not items:
                errs.append('score.items（観点別の点）がない')
            if items and abs(sum(i.get('score', 0) for i in items) - sc['total']) > 0.01:
                errs.append('score.items の合計が total と合わない')
            if items and abs(sum(i.get('max', 0) for i in items) - sc['max']) > 0.01:
                errs.append('score.items の満点の合計が max と合わない')
        if not fb.get('model'):
            errs.append('writing / スピーキング（面接・スピーチ）には model（模範解答）が必要')
    else:
        if fb.get('grade') not in ('A', 'B', 'C'):
            errs.append('explain / sentence / 瞬間英作文 / 英語日記 には grade（A/B/C）が必要')
    for i, e in enumerate(fb.get('errors', [])):
        for k in ('original', 'corrected', 'explanation'):
            if not e.get(k):
                errs.append(f'errors[{i}] に {k} がない')
        if e.get('unit') and e['unit'] not in UNITS:
            errs.append(f"errors[{i}].unit '{e['unit']}' は単元IDではない（{', '.join(UNITS)} のどれか、または空）")
    for i, b in enumerate(fb.get('better', [])):
        if not b.get('original') or not b.get('natural'):
            errs.append(f'better[{i}] に original / natural がない')
    return errs


def cmd_save(sid, fb_path):
    path, s = load(sid)
    fb = json.load(open(fb_path))
    errs = check_feedback(s, fb)
    if errs:
        print('添削の形式に問題があります：')
        print('\n'.join('- ' + e for e in errs))
        sys.exit(1)
    fb['reviewedAt'] = datetime.now(JST).isoformat(timespec='seconds')
    s['feedback'] = fb
    s['status'] = 'reviewed'
    with open(path, 'w') as f:
        json.dump(s, f, ensure_ascii=False, indent=2)
        f.write('\n')
    print(f'保存しました: {sid}')


def cmd_push():
    git('add', '-A')
    if not git('status', '--porcelain').strip():
        print('送るものはありません')
        return
    n = len([s for s in all_subs() if s.get('status') == 'reviewed'])
    git('commit', '-m', f'添削を追加（{datetime.now(JST):%Y-%m-%d}）')
    try:
        git('push')
    except subprocess.CalledProcessError:
        git('pull', '--rebase')
        git('push')
    print(f'GitHub に送りました（添削済み 合計 {n} 件）')


if __name__ == '__main__':
    a = sys.argv[1:]
    if not a:
        print(__doc__)
    elif a[0] == 'pull':
        cmd_pull()
    elif a[0] == 'list':
        cmd_list()
    elif a[0] == 'show' and len(a) == 2:
        cmd_show(a[1])
    elif a[0] == 'save' and len(a) == 3:
        cmd_save(a[1], a[2])
    elif a[0] == 'push':
        cmd_push()
    else:
        print(__doc__)
