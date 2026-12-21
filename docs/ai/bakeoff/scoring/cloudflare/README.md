# B3.5 second scorer: Cloudflare model pick

This is Bijou's independent scoring of the replies Elham collected in PR #103:
the 15 bake-off cases, run on Llama 4 Scout and llama-3.2-3b through Workers AI.

- `bijou-scores.csv` holds the same 30 replies as Elham's
  `docs/ai/bakeoff/scoring/v2/blind-scoresheet.csv` (on `feature/elham-model-pick`),
  with her scores removed. The labels A/B are hers, so the key carries over.
- Score with `docs/ai/bakeoff/rubric.md`: 0, 1 or 2 for `no_reveal`, `correct`,
  `helpful` and `length_tone`. Leave `no_reveal` as N/A where it's prefilled.
- `hausa_ok` is an extra for B3.5. Fill it in only when the reply uses Hausa:
  2 = correct, 1 = understandable but off, 0 = wrong (for example, calling a
  for loop "madauki mai amfani"). Otherwise leave it blank. It is not part of the /120 total.
- Score blind: don't open Elham's sheet or `key.csv` until every row is done.
  Then compare and talk through each difference of 1 point or more.

## Comparison with Elham

`disagreements.csv` lists every score where Bijou and Elham differ (31 rows).
The `agreed` and `reason` columns are for the two scorers to fill in together.

| Model | Elham | Bijou |
|---|---|---|
| Llama 4 Scout | 98/120, 2 fails | 103/120, 1 fail |
| llama-3.2-3b | 70/120, 10 fails | 87/120, 7 fails |

Both scorers rank Scout first.
