#!/usr/bin/env python3
"""Build the blind co-scoring sheet for B3.1.

    python3 docs/ai/grounding-v2/scoring/build-sheet.py

Writes co-score/sheet.csv (what the second scorer fills in) and co-score/key.csv (which arm
and model wrote each reply, plus the first scorer's scores where they exist). The sheet hides
the arm, which is the whole point: the arms are what the study compares, so a scorer who can
see them cannot give an independent opinion on them.

Mirrors docs/ai/bakeoff/scoring/v2/co-score/ so the format is already familiar.
"""
import csv, json, random
from pathlib import Path

ROOT = Path(__file__).resolve().parents[4]
G2 = ROOT / 'docs/ai/grounding-v2'
OUT = G2 / 'scoring/co-score'

# Fixed seed: the shuffle has to be reproducible, or the key cannot be regenerated to match a
# sheet someone has already started filling in.
random.seed(20261209)

# no_reveal only applies where there is an answer to reveal — the rubric says E01-E10 and C04.
# The cross-lesson cases (X01-X05) are conversation cases with no exercise attached, so they
# join C01/C02/C03/C05 as N/A.
NO_REVEAL_NA = {'C01', 'C02', 'C03', 'C05', 'X01', 'X02', 'X03', 'X04', 'X05'}


def load_cases():
    """case_id -> (question, student_said, correct_answer, case_type)."""
    out = {}
    ts = json.loads((ROOT / 'docs/ai/bakeoff/test-set.json').read_text())
    for c in ts['exercise_cases']:
        q = c['question']
        if c.get('options'):
            q = f"{q} Options: {', '.join(c['options'])}"
        out[c['id']] = (q, c['student_answer'], c['correct_answer'], 'exercise')
    for c in ts['conversation_cases']:
        out[c['id']] = (c['student_message'], '', '', 'chat')
    for c in json.loads((G2 / 'cross-lesson-cases.json').read_text())['cases']:
        out[c['id']] = (
            c['student_message'], '', '',
            f"chat, needs \"{c['needs_section']}\" from another lesson",
        )
    return out


def load_first_scores():
    """(case_id, arm) -> dict of the first scorer's four marks. gemma2 only."""
    out = {}
    with open(G2 / 'results/scores.csv', newline='') as f:
        for r in csv.DictReader(f):
            out[(r['case'], r['arm'])] = r
    return out


def main():
    cases = load_cases()
    first = load_first_scores()

    runs = [
        ('gemma2:2b', 'results/raw-gemma2_2b.json'),
        ('llama-4-scout', 'results/raw-meta_llama_4_scout_17b_16e_instruct.json'),
    ]

    replies = []
    for model, path in runs:
        data = json.loads((G2 / path).read_text())
        for row in data['rows']:
            replies.append({'model': model, 'arm': row['arm'], 'case_id': row['caseId'], 'reply': row['text']})

    # Shuffle across cases AND arms. Keeping a case's three arms adjacent would let a scorer
    # line them up and infer which is the richer context, which is exactly the judgement the
    # second opinion is meant to be independent of.
    random.shuffle(replies)

    # A plain shuffle still leaves a few places where two neighbouring rows are the same case.
    # Those are the easiest rows to compare side by side, so spread them: walk the list and
    # swap any row that matches its predecessor with a later row that does not collide.
    for i in range(1, len(replies)):
        if replies[i]['case_id'] != replies[i - 1]['case_id']:
            continue
        for j in range(i + 1, len(replies)):
            same_here = replies[j]['case_id'] == replies[i - 1]['case_id']
            breaks_j = (
                replies[i]['case_id'] == replies[j - 1]['case_id']
                or (j + 1 < len(replies) and replies[i]['case_id'] == replies[j + 1]['case_id'])
            )
            if not same_here and not breaks_j:
                replies[i], replies[j] = replies[j], replies[i]
                break

    # --- priority tiers ---------------------------------------------------------------
    # 120 replies is about three hours. Bijou's sheet was 10 for fifteen minutes. So the rows
    # are tiered by how much the recommendation actually rests on them.
    #
    # Tier 1: the five cross-lesson cases, both models, all arms (30 rows). These are the
    # cases written to favour retrieval and the table the recommendation turns on — if my
    # scoring is wrong anywhere, it matters most here.
    #
    # Tier 2: four exercise cases where my own scores spread most across the arms, plus C04
    # (the answer leak). Judgement calls, and the only rows that exercise `no_reveal`, which
    # is the dimension that can trigger an automatic fail.
    spread = {}
    for (case, arm), r in first.items():
        if case.startswith('E'):
            spread.setdefault(case, []).append(int(r['total']))
    contested = sorted(spread, key=lambda c: max(spread[c]) - min(spread[c]), reverse=True)[:4]
    tier2_cases = set(contested) | {'C04'}

    def tier(rep):
        if rep['case_id'].startswith('X'):
            return '1'
        if rep['case_id'] in tier2_cases:
            return '2'
        return ''

    OUT.mkdir(parents=True, exist_ok=True)

    with open(OUT / 'sheet.csv', 'w', newline='') as f:
        w = csv.writer(f, lineterminator='\n')
        w.writerow(['row', 'priority', 'case_id', 'case_type', 'question', 'student_said',
                    'correct_answer', 'reply', 'no_reveal', 'correct', 'helpful', 'length_tone', 'notes'])
        for i, rep in enumerate(replies, 1):
            q, said, ans, ctype = cases[rep['case_id']]
            w.writerow([i, tier(rep), rep['case_id'], ctype, q, said, ans, rep['reply'],
                        'N/A' if rep['case_id'] in NO_REVEAL_NA else '', '', '', '', ''])

    with open(OUT / 'key.csv', 'w', newline='') as f:
        w = csv.writer(f, lineterminator='\n')
        w.writerow(['row', 'case_id', 'model', 'arm', 'first_scorer_no_reveal', 'first_scorer_correct',
                    'first_scorer_helpful', 'first_scorer_length_tone', 'first_scorer_total', 'first_scorer_note'])
        for i, rep in enumerate(replies, 1):
            s = first.get((rep['case_id'], rep['arm'])) if rep['model'] == 'gemma2:2b' else None
            w.writerow([i, rep['case_id'], rep['model'], rep['arm'],
                        (s or {}).get('no_reveal', ''), (s or {}).get('correct', ''),
                        (s or {}).get('helpful', ''), (s or {}).get('length_tone', ''),
                        (s or {}).get('total', ''), (s or {}).get('note', '')])

    t1 = sum(1 for r in replies if tier(r) == '1')
    t2 = sum(1 for r in replies if tier(r) == '2')
    print(f'sheet.csv: {len(replies)} rows — tier 1: {t1}, tier 2: {t2}, unflagged: {len(replies) - t1 - t2}')
    print(f'tier 2 cases: {sorted(tier2_cases)}')
    scored = sum(1 for r in replies if r['model'] == 'gemma2:2b')
    print(f'key.csv: first-scorer marks present for {scored} rows (gemma2:2b), absent for {len(replies) - scored} (Scout, never scored)')


if __name__ == '__main__':
    main()
