"""教材データの点検。使い方: python3 tools/check.py"""
import json, re, glob, os, sys

root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.chdir(root)
errors = []
idx = json.load(open('data/index.json'))


def norm(s):
    s = s.lower().replace('’', "'")
    s = re.sub(r'[.,!?;:"“”]', '', s)
    return re.sub(r'\s+', ' ', s).strip()


qids = set()
for uid in idx['grammar']:
    path = f'data/grammar/{uid}.json'
    try:
        u = json.load(open(path))
    except Exception as e:
        errors.append(f'{path}: 読めない {e}')
        continue
    if u.get('id') != uid:
        errors.append(f'{path}: id が {u.get("id")}')
    for k in ['no', 'title', 'goal', 'sections', 'pitfalls', 'explainTask', 'questions']:
        if k not in u:
            errors.append(f'{path}: {k} がない')
    qs = u.get('questions', [])
    diag = [q for q in qs if q.get('diag')]
    if len(diag) != 3:
        errors.append(f'{path}: 診断問題が {len(diag)} 問')
    for q in qs:
        qid = q.get('id')
        if qid in qids:
            errors.append(f'{path}: 問題IDの重複 {qid}')
        qids.add(qid)
        for k in ['type', 'lv', 'q', 'answer', 'why', 'point']:
            if k not in q:
                errors.append(f'{qid}: {k} がない')
        if 'reasons' in q or 'reasonAnswer' in q:
            rs = q.get('reasons', [])
            if len(rs) != 4 or len(set(rs)) != 4 or not (0 <= q.get('reasonAnswer', -1) < 4):
                errors.append(f'{qid}: 根拠の選択肢（4つ）か reasonAnswer がおかしい')
        m = q.get('more')
        if m is not None:
            us = m.get('uses', [])
            if not m.get('detail') or not (2 <= len(us) <= 4) or any(not (x.get('label') and x.get('en') and x.get('ja')) for x in us):
                errors.append(f'{qid}: まとめ（more）の detail か uses がおかしい')
            if not (2 <= len(m.get('summary', [])) <= 4):
                errors.append(f'{qid}: まとめ（more）の summary は2〜4行')
            sec = m.get('section')
            if sec is not None and not (isinstance(sec, int) and 0 <= sec < len(u.get('sections', []))):
                errors.append(f'{qid}: まとめ（more）の section が範囲外')
        t = q.get('type')
        if t == 'mc':
            if len(q.get('choices', [])) != 4 or not (0 <= q['answer'] < 4):
                errors.append(f'{qid}: 選択肢か答えがおかしい')
            if len(set(q.get('choices', []))) != len(q.get('choices', [])):
                errors.append(f'{qid}: 選択肢が重複')
        elif t == 'order':
            if norm(' '.join(q.get('words', []))) != norm(q.get('answer', '')):
                errors.append(f'{qid}: 並べ替えの語と答えが一致しない')
        elif t == 'error':
            parts = q.get('parts', [])
            if not (0 <= q.get('answer', -1) < len(parts)) or 'fix' not in q:
                errors.append(f'{qid}: 誤り指摘の答えがおかしい')
        else:
            errors.append(f'{qid}: 種類 {t} が不明')
    print(f'{uid:12s} {u.get("title", "")}: {len(qs)}問')

ids = {}
for f in idx['vocab']:
    for w in json.load(open(f'data/vocab/{f}.json')):
        for k in ['id', 'w', 'pos', 'ja', 'ex', 'exJa', 'col', 'lv']:
            if k not in w:
                errors.append(f'{f}/{w.get("id")}: {k} がない')
        if w['id'] in ids:
            errors.append(f'単語の重複: {w["id"]} ({ids[w["id"]]}, {f})')
        ids[w['id']] = f
print(f'単語 {len(ids)}語')

# ライティングのお題（ヒントがあれば形を点検）
prompts = json.load(open('data/writing/prompts.json'))
pids = set()
for pr in prompts:
    pid = pr.get('id')
    if pid in pids:
        errors.append(f'お題IDの重複 {pid}')
    pids.add(pid)
    h = pr.get('hints')
    if h is not None:
        if not (3 <= len(h.get('plan', [])) <= 5):
            errors.append(f'{pid}: ヒントの組み立て（plan）は3〜5行')
        ph = h.get('phrases', [])
        if not (6 <= len(ph) <= 8) or any(not x.get('en') or not x.get('ja') for x in ph):
            errors.append(f'{pid}: ヒントの表現（phrases）は6〜8個、en と ja が必要')
        if not h.get('starter'):
            errors.append(f'{pid}: ヒントの書き出し（starter）がない')
print(f'ライティング {len(prompts)}題（ヒントあり {sum(1 for x in prompts if x.get("hints"))}題）')

if errors:
    print('\n問題あり:')
    print('\n'.join(errors))
    sys.exit(1)
print('問題なし')
