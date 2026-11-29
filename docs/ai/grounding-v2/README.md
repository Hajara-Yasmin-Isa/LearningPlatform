# Grounding v2 harness (B3.1)

Everything behind `docs/proposals/004-grounding-v2.md`. Scratch-quality research code, kept
next to the proposal rather than in `lib/`, the same way the model bake-off is.

## What is here

| File | What it is |
|---|---|
| `corpus.ts` | Reads the 18 sections out of `supabase/seed/seed_lessons.sql`. Run it directly to print them. |
| `bm25.ts` | Okapi BM25 over those sections. No model, no service, no index on disk. |
| `cross-lesson-cases.json` | The 5 cases written for this study. Each asks something only answerable from a different lesson. |
| `run.ts` | The harness: every case × every arm, recording reply, prompt tokens and latency. |
| `score.py` | Turns the raw replies into `results/scores.csv` and prints the scorecard. Holds the scores themselves. |
| `results/raw-*.json` | Every reply, verbatim. |
| `results/scores.csv` | Per-reply scores against `../bakeoff/rubric.md`, each with the reason. |

## Re-running it

```bash
# the whole study (60 calls, a few minutes on a laptop)
OLLAMA_MODEL=gemma2:2b npx tsx docs/ai/grounding-v2/run.ts

# a quick check — two cases, two arms
npx tsx docs/ai/grounding-v2/run.ts --arms=A1,B --limit=2

# the corpus, to see what retrieval is searching
npx tsx docs/ai/grounding-v2/corpus.ts

# rebuild the scorecard from the raw replies
python3 docs/ai/grounding-v2/score.py
```

## Running it against Cloudflare

The proposal's prompt-token numbers transfer to Cloudflare; the latency numbers do not, and
the replies may differ because Llama 4 Scout is a much larger model than `gemma2:2b`. To
re-run there, `run.ts` calls Ollama's `/api/chat` directly (it needs `prompt_eval_count`,
which `chatStream()` does not surface), so pointing it at Cloudflare means swapping `ask()`
for the Workers AI call in `lib/ai/cloudflareClient.ts` and reading `usage.prompt_tokens`
instead. Credentials come from the team lead by DM — see `docs/ai/model-server.md`.

## The three arms

- **A1** — the current section only. What the B3.1 card calls "as shipped".
- **A2** — every section of the current lesson. What `app/api/malami/route.ts` actually does.
- **B** — BM25 over all 18 sections, top 3, with the learner's current section always kept.

A1 and A2 are both measured because the card and the code disagree about what ships.
