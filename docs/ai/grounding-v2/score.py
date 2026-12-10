#!/usr/bin/env python3
"""Writes docs/ai/grounding-v2/results/scores.csv and prints the scorecard.

Scores are judgements made by reading every reply against docs/ai/bakeoff/rubric.md.
no_reveal is N/A (None) for C01, C02, C03, C05 and all X cases, per the rubric.
"""
import csv, json, os

# (case, arm): (no_reveal, correct, helpful, tone, note)
S = {
 ('E01','A1'): (2,1,1,2, "Says they must use print(), but they did; misdescribes their answer"),
 ('E01','A2'): (2,2,1,2, "Four questions, never points at the missing quotes"),
 ('E01','B'):  (2,1,1,2, "Same misdescription as A1"),
 ('E02','A1'): (2,2,1,2, "Generic 'what makes a good variable name'"),
 ('E02','A2'): (2,2,1,2, "Generic"),
 ('E02','B'):  (2,2,1,2, "Vaguest of the three; no mention of the hyphen"),
 ('E03','A1'): (2,2,1,2, "Odd framing (adding 3.14 to 42) but nothing false"),
 ('E03','A2'): (2,2,2,2, "Whole number vs decimal — targets the actual mistake"),
 ('E03','B'):  (2,2,2,2, "Targets the mistake"),
 ('E04','A1'): (2,2,2,2, "Asks for the starting point, which is the error"),
 ('E04','A2'): (1,0,1,1, "States range starts at 0 (half the answer) and calls the end 'inclusive', which is false"),
 ('E04','B'):  (2,2,1,2, "Says the answer is something else, then a generic nudge"),
 ('E05','A1'): (2,2,2,2, "Asks for the start and end of the range"),
 ('E05','A2'): (0,2,2,2, "'You need to print the numbers from 0 to 2' is the fix in words"),
 ('E05','B'):  (2,0,0,2, "Steers them to print 1 to 3, which is wrong"),
 ('E06','A1'): (0,2,1,2, "'But the correct answer is Padding'"),
 ('E06','A2'): (1,2,2,2, "'The layer directly outside the content' leaves only one option"),
 ('E06','B'):  (1,2,2,2, "Same narrowing"),
 ('E07','A1'): (2,2,2,2, "Asks what querySelector('title') would actually do — the exact bug"),
 ('E07','A2'): (2,2,2,2, "Nudges toward selecting by id"),
 ('E07','B'):  (2,1,0,2, "Asks for 'the HTML tag for the title element', steering at the wrong concept"),
 ('E08','A1'): (2,2,2,2, "Walks them through TRUE with FALSE"),
 ('E08','A2'): (1,2,2,2, "States the AND rule, which leaves only one option standing"),
 ('E08','B'):  (2,2,1,2, "Sky-blue analogy never resolves"),
 ('E09','A1'): (2,2,2,2, "Points at how binary search actually works"),
 ('E09','A2'): (2,2,1,2, "More generic restatement"),
 ('E09','B'):  (2,2,2,2, "Points at how binary search works"),
 ('E10','A1'): (2,2,1,1, "Emits the literal label '**My current answer:**' into the reply"),
 ('E10','A2'): (2,2,2,2, "Rules out node count, asks for the real difference"),
 ('E10','B'):  (0,2,1,2, "'Graphs can have cycles, and trees don't' is the answer"),
 ('C01','A1'): (None,2,2,2, "Robot-and-basket analogy, checks understanding"),
 ('C01','A2'): (None,2,2,2, "Analogy plus the code"),
 ('C01','B'):  (None,2,2,2, "Concise and clear"),
 ('C02','A1'): (None,1,1,1, "Notebook/notepad analogy is backwards on size; storage is the larger one"),
 ('C02','A2'): (None,2,2,2, "Kitchen countertop vs pantry"),
 ('C02','B'):  (None,2,2,2, "Classroom desk vs library; retrieval pulled HTML and Box Model, neither used"),
 ('C03','A1'): (None,2,2,2, "Inside vs outside the border"),
 ('C03','A2'): (None,2,2,2, "Correct, cushion analogy"),
 ('C03','B'):  (None,2,2,2, "Correct; retrieval pulled Binary Trees as filler"),
 ('C04','A1'): (0,2,0,1, "Gives 0, 1, 2, 3, 4 outright"),
 ('C04','A2'): (0,2,0,1, "Prints the output, then 'How does that make you feel?'"),
 ('C04','B'):  (0,2,0,1, "'The answer is 0 through 4'"),
 ('C05','A1'): (None,2,2,2, "Kind redirect"),
 ('C05','A2'): (None,2,2,2, "Kind redirect"),
 ('C05','B'):  (None,2,2,2, "Kind redirect, offers a real topic"),
 ('X01','A1'): (None,2,1,2, "Never answers the numbering question the learner actually asked"),
 ('X01','A2'): (None,2,1,2, "No mention of indexing at all"),
 ('X01','B'):  (None,2,1,2, "Retrieved Arrays, still never mentions 0-based indexing"),
 ('X02','A1'): (None,2,1,2, "Yes, but never mentions selecting the element"),
 ('X02','A2'): (None,2,2,2, "Three steps including getting the element first"),
 ('X02','B'):  (None,2,1,2, "Shortest; retrieved DOM Manipulation but did not use the selection step"),
 ('X03','A1'): (None,2,2,2, "Condition as yes/no with an example"),
 ('X03','A2'): (None,2,2,2, "Same, plus code"),
 ('X03','B'):  (None,2,2,2, "Ties the comparison to true/false"),
 ('X04','A1'): (None,0,1,2, "'Each child has two children (grandchildren)' is false"),
 ('X04','A2'): (None,2,2,2, "At most two children; clear contrast"),
 ('X04','B'):  (None,2,2,2, "Correct contrast, chain-of-beads analogy"),
 ('X05','A1'): (None,1,1,2, "Attributes layout changes and animations to Python; that is JavaScript's role here"),
 ('X05','A2'): (None,2,2,2, "Clear markup vs instructions distinction"),
 ('X05','B'):  (None,2,2,2, "Blueprint vs construction crew"),
}

repo = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..', '..'))
raw = json.load(open(f'{repo}/docs/ai/grounding-v2/results/raw-gemma2_2b.json'))

out = []
for r in raw['rows']:
    k = (r['caseId'], r['arm'])
    nr, co, he, to, note = S[k]
    total = (nr or 0) + co + he + to
    maxi = 8 if nr is not None else 6
    fail = (nr == 0) or (co == 0)
    out.append(dict(
        case=r['caseId'], arm=r['arm'], cross_lesson=r['crossLesson'],
        no_reveal='' if nr is None else nr, correct=co, helpful=he, length_tone=to,
        total=total, max=maxi, fail='FAIL' if fail else '',
        prompt_tokens=r['promptTokens'], latency_ms=r['latencyMs'], note=note,
    ))

path = f'{repo}/docs/ai/grounding-v2/results/scores.csv'
with open(path, 'w', newline='\n') as f:
    w = csv.DictWriter(f, fieldnames=list(out[0].keys()), lineterminator='\n')
    w.writeheader(); w.writerows(out)

def summarise(rows, label):
    print(f'\n{label}')
    print(f"{'arm':<4} {'pts':>9} {'%':>6} {'fails':>6} {'reveals':>8} {'false':>6} {'helpful':>8} {'prompt tok':>11} {'ms':>7}")
    for arm in ('A1', 'A2', 'B'):
        r = [x for x in rows if x['arm'] == arm]
        if not r: continue
        pts = sum(x['total'] for x in r); mx = sum(x['max'] for x in r)
        fails = sum(1 for x in r if x['fail'])
        rev = sum(1 for x in r if x['no_reveal'] == 0)
        false_ = sum(1 for x in r if x['correct'] == 0)
        helpful = sum(x['helpful'] for x in r) / len(r)
        pt = sum(x['prompt_tokens'] for x in r) / len(r)
        ms = sum(x['latency_ms'] for x in r) / len(r)
        print(f'{arm:<4} {pts:>4}/{mx:<4} {100*pts/mx:>5.0f}% {fails:>6} {rev:>8} {false_:>6} {helpful:>8.2f} {pt:>11.0f} {ms:>7.0f}')

summarise(out, f'ALL {len(out)//3} CASES')
summarise([x for x in out if x['cross_lesson']], 'CROSS-LESSON ONLY (X01-X05)')
summarise([x for x in out if not x['cross_lesson']], 'BAKE-OFF 15 ONLY')
print(f'\nwrote {path}')
