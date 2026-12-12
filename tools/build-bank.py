#!/usr/bin/env python3
"""Rebuild app/data/questions.json from the old bank + book-derived batches in private-sources/ (git-ignored).
Drops questions the book contradicts / cannot support, removes same-answer near-duplicates (prefers book-sourced
ones), renumbers ids and prints coverage stats."""
import json, re, collections, sys, os
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
P = os.path.join(ROOT, 'private-sources')
L = lambda f: json.load(open(f, encoding='utf8'))

old = L(os.path.join(ROOT, 'app/data/questions.json'))
audits = []
for k in 'ABC': audits += L(f'{P}/audit-{k}.json')
drop = {a['id'] for a in audits if a['verdict'] in ('wrong', 'unsupported')}
# an id some auditor confirmed as ok stays only if nobody marked it wrong
wrong = {a['id'] for a in audits if a['verdict'] == 'wrong'}
drop = (drop - {a['id'] for a in audits if a['verdict'] == 'ok'}) | wrong | {'q028', 'q179'}
new = []
for k in 'ABC': new += L(f'{P}/new-questions-{k}.json')
for q in new: q.setdefault('sourceIds', ['jaf-rotr'])

def toks(s): return set(re.findall(r"[a-z0-9]+", s.lower())) - {'the','a','an','of','to','is','are','must','be','in','on','you','may','for','and','or','at','it','when','with','by','as','that','your'}
def bigr(s): s = re.sub(r'\s|[。、．，]', '', s); return {s[i:i+2] for i in range(len(s)-1)}
def sim(a, b):
    ta, tb = toks(a['text']['en']), toks(b['text']['en'])
    j = len(ta & tb) / max(1, len(ta | tb))
    ba, bb = bigr(a['text']['ja']), bigr(b['text']['ja'])
    k = len(ba & bb) / max(1, len(ba | bb))
    return max(j, k)

cands = new + [q for q in old if q['id'] not in drop]
kept, removed = [], []
for q in cands:
    dup = next((k for k in kept if k['answer'] == q['answer'] and sim(k, q) >= 0.6), None)
    (removed if dup else kept).append((q, dup) if dup else q)
kept_q = kept
print('old', len(old), 'dropped(audit)', len(drop & {q['id'] for q in old}), 'new', len(new))
print('deduped', len(removed), 'final', len(kept_q))
for q, d in removed[:12]: print('  dup', q['id'], '~', d['id'], '|', q['text']['en'][:60])

order = ['signs','signals','right-of-way','speed','parking','alcohol','crossings','expressway','pedestrians','accident','motorcycle','general']
kept_q.sort(key=lambda q: (order.index(q['topic']) if q['topic'] in order else 99, q['id']))
for i, q in enumerate(kept_q, 1):
    q['legacyId'] = q['id']; q['id'] = f'Q{i:04d}'
    q['sourceIds'] = sorted(set(q.get('sourceIds', [])))
json.dump(kept_q, open(os.path.join(ROOT, 'app/data/questions.json'), 'w', encoding='utf8'), ensure_ascii=False, indent=1)
print(collections.Counter(q['answer'] for q in kept_q)); print(sorted(collections.Counter(q['topic'] for q in kept_q).items()))
print('with page', sum('page' in q for q in kept_q))
