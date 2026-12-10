# Co-scoring B3.1: a second opinion on the grounding study

Thanks for taking this on. The B3.1 recommendation — keep whole-lesson stuffing, don't ship
retrieval — currently rests on one person's scoring, which the rubric says isn't enough. This is
the second opinion that makes it a finding rather than my opinion.

## What you're scoring

120 tutor replies in `sheet.csv`. Each row has the question, what the student said, the correct
answer, and the reply. Score 0, 1 or 2 in `no_reveal`, `correct`, `helpful`, `length_tone`.

The rubric is `docs/ai/bakeoff/rubric.md` — one page, and the strictness rules at the bottom are
the part that matters. It's the same rubric as the model bake-off, so the two studies stay
comparable.

Where `no_reveal` is already filled in as `N/A`, leave it: those cases have no answer to give
away. Add a note on anything that was a hard call — the notes are more useful to me than the
numbers, because that's what we'll actually talk through.

## Don't do all 120

That's about three hours and I'm not asking for it. The `priority` column tiers them:

- **Tier 1 — 30 rows, ~40 minutes. This is the real ask.** The five cross-lesson cases, which
  were written specifically to favour retrieval. The headline claim is that retrieval *fetched
  the right passage every time and still didn't help*, and these are the rows that claim rests
  on. If my scoring is wrong anywhere, this is where it costs the most.
- **Tier 2 — 30 more rows, if you have another half hour.** The exercise cases where my own
  scores varied most between conditions, plus C04. These are the only rows that exercise
  `no_reveal`, which is the dimension that can trigger an automatic fail, so they're the ones
  where a second pair of eyes changes an outcome rather than a number.
- **Unflagged — 60 rows.** Genuinely optional.

Tier 1 alone is enough for me to write up a disagreement table. If that's all you have time
for, say so and I'll scope the claim to match.

## Please don't open key.csv

It has the condition each reply came from and my scores, so reading it first would make your
pass a review of mine instead of an independent one.

## Two things you should know going in

**The replies come from two different models.** 60 from `gemma2:2b` (a small local model) and 60
from Llama 4 Scout on Cloudflare, which is what production actually runs. The Scout ones have
never been scored by anyone, so for those you're the *first* scorer, not the second — we'll both
need to look at those before anything is claimed about them.

**The blinding isn't perfect, and you should know where it leaks.** The condition label is
hidden and the rows are shuffled so a case's variants aren't adjacent. But the three conditions
differ in how much lesson content the model was given, and a reply can show that — if it quotes
material from another lesson, it probably had it. I couldn't remove that without removing the
thing you're judging. Score what's in front of you and don't try to work out which is which; if
you find yourself guessing, note it and I'll account for it.

## When you're done

Send the sheet back. We compare, talk through every difference of 1 point or more, and the
agreed scores and reasons go into a disagreements table in `docs/proposals/004-grounding-v2.md`.
If we disagree a lot, that's a result too — it means the rubric is ambiguous and the bake-off
has the same problem.

## Regenerating

`python3 docs/ai/grounding-v2/scoring/build-sheet.py` rebuilds both files. The shuffle is seeded,
so it's reproducible — but it reads the raw results, so re-running it after a new model run
would renumber the rows and orphan a partly-filled sheet. If you've started, don't let me re-run it.
