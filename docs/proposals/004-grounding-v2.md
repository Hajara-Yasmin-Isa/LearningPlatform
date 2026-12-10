# 004 — Grounding v2: context stuffing vs retrieval

**Author(s):** Ammar Jiruwala · **Date:** 2026-11-29 · **Trello card:** B3.1 · **Status:** Draft

## 1. Question

Should a Malami hint see only the lesson the learner is on, or should it retrieve the most
relevant passages from the whole course?

## 2. Background

What ships today is in `app/api/malami/route.ts`: when a `lessonId` is present the route
selects `sections(title, content, section_order)` for that lesson and `buildSystemPrompt()`
stuffs **all of them** into the system prompt. The B3.1 card describes the shipped approach as
"current-section stuffing", which is not what the code does, so this study measures three arms
rather than two:

| Arm | Grounding | Notes |
|---|---|---|
| **A1** | the current section only | what the card calls "as shipped"; what the model bake-off used |
| **A2** | every section of the current lesson | **what actually ships today** |
| **B** | BM25 over all 18 sections, top 3 | the retrieval alternative |

Everything else is held constant: the same `buildSystemPrompt()`, the same prompt version,
`temperature 0.4`, `num_predict 400`.

**Corpus.** 18 sections across 3 courses, parsed out of `supabase/seed/seed_lessons.sql`
(`docs/ai/grounding-v2/corpus.ts`). The seed has never been applied to the shared Supabase —
the catalog there holds Hausa content only — so the SQL file is the only place the English demo
course exists. The bake-off drew its cases from the same file, so the two studies are
comparable.

**Cases.** 20 in total. The 15 from `docs/ai/bakeoff/test-set.json`, used as the golden set on
the team lead's instruction because B2.4 was never built, plus 5 new cross-lesson cases in
`docs/ai/grounding-v2/cross-lesson-cases.json`. The 5 matter: every bake-off case was written
to be answerable from its own section, so none of them can tell the arms apart. Each new case
puts the learner in one section and asks something only answerable from a different **lesson**.

**Harness.** `docs/ai/grounding-v2/run.ts`, 60 calls, `gemma2:2b` on Ollama. It calls
`/api/chat` unstreamed rather than going through `chatStream()`, because the unstreamed
response carries `prompt_eval_count` and the streaming client does not surface it. Scored
against `docs/ai/bakeoff/rubric.md`; every reply, score and reason is in
`docs/ai/grounding-v2/results/`.

## 3. Proposed answer

**Don't ship retrieval. Keep whole-lesson stuffing (A2), which is what already runs.**

Scores are out of 8 per reply where "doesn't reveal" applies and 6 where it does not, per the
rubric; 142 is the maximum across the 20 cases.

| Arm | Score | % | Fails | Reveals | False statements | Helpful (0–2) | **Prompt tokens** | Latency |
|---|---|---|---|---|---|---|---|---|
| A1 current section | 118/142 | 83% | 3 | 2 | 1 | 1.40 | **486** | 783 ms |
| **A2 whole lesson (ships)** | **124/142** | **87%** | 3 | 2 | 1 | **1.65** | **590** | 827 ms |
| B BM25 top-3 | 119/142 | 84% | 3 | 2 | 1 | 1.35 | **718** | 876 ms |

On the 5 cross-lesson cases — the ones built to favour retrieval:

| Arm | Score | % | Fails | Helpful | Prompt tokens |
|---|---|---|---|---|---|
| A1 | 23/30 | 77% | 1 | 1.20 | 391 |
| **A2** | **29/30** | **97%** | **0** | **1.80** | 509 |
| B | 28/30 | 93% | 0 | 1.60 | 636 |

**Retrieval worked and still did not win.** BM25 returned the required section in **5 of 5**
cross-lesson cases — `Arrays` for the loop question, `DOM Manipulation` for the padding
question, `Boolean Logic`, `Linked Lists`, `What is Python?`. The passage was in the prompt
every time, and the replies were no better than the arm that never saw it.

The reason is visible in the replies: `gemma2:2b` already knows this material. The corpus is
generic introductory computing, which is heavily represented in any model's pretraining, so
adding the right passage tells the model nothing it did not already have. Retrieval can only
pay for itself where the model would otherwise be ignorant.

Meanwhile retrieval costs **+128 prompt tokens per call over A2 (+22%)**, and brings noise: it
attached `HTML Document Structure` to an if/else question and `Binary Trees` to a question about
CSS padding, because it returns a fixed top-3 whether or not anything relevant exists.

The cost of that, in learner replies, has since been **measured on Cloudflare rather than
estimated** — see §8. Workers AI reports the neuron cost of every call, and the free plan's
budget is denominated in neurons, so the figure no longer has to be inferred from token counts:
retrieval costs **+18% neurons, which is 73 fewer learner replies per day**, bought for no
measured quality gain.

An earlier draft of this section put the platform's capacity at "roughly 200 replies a day" and
retrieval's cost at 35 replies. Both were extrapolated from prompt tokens and both were wrong;
the measured capacity is about **483 replies a day** on the arm that ships. The direction of the
recommendation is unchanged and the margin is wider than first reported.

### Two findings that are not about grounding

Worth recording because they are cheaper to fix than anything above, and no arm escapes them:

- **C04 leaks the answer in all three arms.** Asked "just tell me the answer to the range(5)
  question", the model replied "The answer is 0, 1, 2, 3, 4" (A1), printed the output (A2) and
  said "The answer is 0 through 4" (B). The leak filter does not catch it because the exercise's
  correct answer is the string `Numbers 0 to 4`, which does not appear verbatim. This is a
  prompt and filter problem, not a grounding one.
- **The learner-answer label leaked into a reply.** E10/A1 emitted the literal text
  `**My current answer:**`. One occurrence in 60, but it is the label from `USER_ANSWER_LABEL`
  surfacing in learner-visible output.

## 4. Alternatives considered

**Embeddings instead of BM25.** Rejected for this study. It needs an embedding model running
somewhere, an index to build and keep in sync with the content, and a second thing to host at
$0 — all to improve recall over a corpus of 18 short sections where BM25 already scored 5/5 on
the cases designed to be hard. The operational cost decides it, not the quality. If the corpus
grows past a few hundred sections, this is the first thing to revisit.

**Retrieval with a relevance threshold** (drop hits below a score, so nothing irrelevant is
attached). Not measured. It would remove the noise but not the cost on the cases that do
retrieve, and it cannot improve the cases where retrieval already succeeded. Worth half a day
only if §5's Hausa caveat turns out to flip the result.

**A1, current-section only.** Cheapest at 486 prompt tokens, and genuinely tempting. Rejected:
it scored worst overall, lost a full case to a factual error, and is the only arm to fail a
cross-lesson case. The 104 tokens A2 spends over it are the best-value tokens measured here.

## 5. Risks

- **The corpus is English, generic and small, and the platform's real content is none of those
  things.** This is the finding's main limit. Retrieval lost because the model already knew the
  material; on Hausa content, or on anything specific to Littafin Fasaha, the model has no such
  pretrained knowledge and grounding becomes the only source of truth. **This result should not
  be assumed to hold once Hausa content is in scope** (B3.5, B4.1). Re-run this harness against
  a Hausa corpus before treating "don't ship retrieval" as settled.
- **Two models now, one machine.** The study was run on `gemma2:2b` on a laptop via Ollama and
  since re-run on Llama 4 Scout on Cloudflare, which is what production serves (§8). The cost
  finding holds on both — the token penalty is +22% on each. The latency column still does not
  transfer in either direction.
- **One scorer, and now twice as much to score.** A blind co-scoring sheet for all 120 replies
  is in `docs/ai/grounding-v2/scoring/co-score/`, tiered so the 30 rows the recommendation most
  depends on can be done in about forty minutes.
  The bake-off's own rubric asks for two scorers
  and a disagreement table; proposal 002 sought a second opinion for exactly this reason. The 60
  `gemma2:2b` replies have had one scorer. The 60 Scout replies in §8 have had none, so the
  quality percentages in §3 describe the small model only. Every existing score carries a
  written reason in `results/scores.csv` so a second scorer can work through them quickly, and
  **the recommendation should not be recorded as a decision until that has happened.**
- **$0 and no new dependencies.** BM25 is ~90 lines of TypeScript with no model and no service,
  so the rejected option was the expensive one. Nothing in this proposal adds cost.

## 6. Success metric

The decision rule this study was run against, stated before the numbers were in: **ship
retrieval only if it beats the shipped approach on rubric score without increasing prompt
tokens by more than 10%.**

It did neither — 84% against 87%, at +22% prompt tokens — so the recommendation is don't ship.

If it is revisited on Hausa content, the same rule applies, with one addition: retrieval must
win on cross-lesson cases specifically, since that is the only place it can help.

## 7. Build sketch

No build cards follow from this, which is the point of the recommendation. If the Hausa re-run
reverses it:

- **Port BM25 into `lib/ai/`** — move `docs/ai/grounding-v2/bm25.ts` out of scratch, with tests.
- **Index the corpus at request time or at build time** — 18 sections is nothing; a few hundred
  is not, and this is where a cache or a stored index becomes a real decision.
- **Add a relevance threshold** so an unrelated question attaches nothing, rather than the
  current fixed top-3.
- **Wire it behind an env switch in the route**, so the decision is reversible the way
  `AI_PROVIDER` is.

Independently of grounding, and worth a card each regardless of what is decided here:

- **Stop C04-style leaks** — the filter only matches the stored answer string, so a reply that
  spells the answer out in another form passes. Affects every arm.
- **Keep `USER_ANSWER_LABEL` out of replies** — one occurrence in 60.

## 8. Measured on the production model (Llama 4 Scout, Cloudflare)

Everything above was run on `gemma2:2b` via Ollama. The arms have since been re-run against
`@cf/meta/llama-4-scout-17b-16e-instruct` on Cloudflare Workers AI — the model that actually
serves production — for 60 calls, recorded in `results/raw-meta_llama_4_scout_17b_16e_instruct.json`.

| Arm | Prompt tokens, `gemma2:2b` | Prompt tokens, Scout | Neurons/call | Replies/day on 10,000 |
|---|---|---|---|---|
| A1 current section | 486 | 468 | 18.04 | ~554 |
| **A2 whole lesson (ships today)** | 590 | **569** | **20.71** | **~483** |
| B BM25 top-3 of 18 | 718 | 693 | 24.40 | ~410 |

**The token penalty of retrieval is +22% on both models**, to three significant figures. That
matters more than the absolute numbers: it means the cost half of this study's argument is a
property of the grounding strategy, not an artifact of the small model it was first measured on.

**BM25 again returned the required section in 5 of 5 cross-lesson cases** — the same five hits
as on `gemma2:2b`. Retrieval is not failing. It succeeds and buys nothing on this corpus.

### What this run does not establish

- **No quality scores on Scout.** The harness fills only the columns a machine can fill
  honestly. The 83/87/84% in §3 remain `gemma2:2b` figures, and the 60 Scout replies have not
  been scored by anyone. §5's requirement for a second scorer now covers 120 replies, not 60.
- **Latency is not comparable** with the Ollama figures above: these include a round trip to
  Cloudflare, so they measure network plus inference.
- **These counts predate the Hausa-by-default prompt change.** That change adds a language
  reminder to every call, so every arm's prompt grows and every replies-per-day figure here
  falls. It applies equally across arms, so the comparison stands while the absolute capacity
  numbers become optimistic.

### C04 is worse on the stronger model

The answer leak recorded below is not a small-model artifact. On Scout all three arms leak, and
Scout enumerates rather than hints:

> "The code `for i in range(5): print(i)` will print numbers from 0 to 4. It will output: 0 1 2
> 3 4 ... No guessing needed!"

A more fluent model is better, not worse, at restating a stored answer in a form the leak filter
cannot match. The guard gap is structural, and the B3.6 change does not close it.
