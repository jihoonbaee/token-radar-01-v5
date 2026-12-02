# V5 model report — disjoint split, robust fit, single audit read-out

Snapshot **2026-11-14** (`sha256 42a71213519479f3…`). Every number below is produced by `lib/model-v5.js` from `snapshot.json`; the runner is deterministic and writes `V5-MODEL-RESULTS.json`.

## What changed from v4

1. **Disjoint split before any selection.** Peer rows are hashed by token group into development / calibration / audit. Term selection sees only dev. The audit set is fitted by nothing and read exactly once, after the shipped model is frozen.
2. **Robust IRLS vs OLS head-to-head on dev**, both fitted on the same terms, before either is shipped.
3. **Three ranking metrics adjudicated on audit**: conditional V, V×p, and V_robust×p. This is the data test of the "p is a category error" criticism, not an argument.
4. **80% conformal-style band** from calibration residuals, with the audit hit-rate reported as it falls.
5. **Rank spans by cohort-deletion refit** (drop one fifth of dev groups, refit value *and* odds, rerank all candidates, five times).

## Split (hashed before selection)

Salt `token-radar-v5/split/2026-12-01`; unit interval from the first 52 bits of SHA-256 over salt+group. Boundaries: <0.50 dev, <0.77 cal, else audit.

| Population | Rows | Token groups |
|---|---:|---:|
| Peers (value) | 128 | 127 |
| — development | 55 | 55 |
| — calibration | 44 | 44 |
| — audit | 29 | 28 |
| Odds rows (all protocols) | 758 | — |
| — dev / cal / audit | 401 / 181 / 176 | — |

Cross-split token-group overlaps (dev–cal, dev–audit, cal–audit): **0 / 0 / 0**. The audit set shares no token group with anything that was fitted.

Cohort time-split inside dev (oldest half held out): train 21 rows / 21 groups, test 21 rows / 21 groups, no group shared.

## Robust vs OLS on dev

Both fits use the selected terms and the identical dev rows and folds. The pre-declared tie-break is the sum of the two dev scores; lower is better.

| Fit | Grouped 5-fold MAE | Cohort MAE | Sum | In-sample MAE | ln_tvl coef | Intercept |
|---|---:|---:|---:|---:|---:|---:|
| Robust IRLS | 1.4439 | 1.4923 | 2.9361 | 1.5294 | 0.606640 | 5.4629 |
| OLS | 1.4418 | 1.5053 | 2.9471 | 1.5293 | 0.618398 | 5.2309 |

**Shipped fit: robust IRLS** (sum 2.9361 vs 2.9471). Honest reading: OLS is marginally better on the grouped five-fold and robust is better on the cohort split; the margin is small and the choice is not load-bearing. It is recorded rather than assumed.

## Term selection (dev only)

Selected: **ln_tvl**. The same forward path was run under both fits; both stop at the same term set.

| Term | Decision | Δ grouped 5-fold | Δ cohort | Passes both |
|---|---|---:|---:|---|
| ln_tvl | KEEP | 0.203197 | 0.365797 | yes |
| age_years | DROP | -0.068154 | -0.432668 | no |
| ln1p_chains | DROP | -0.004001 | -0.072044 | no |
| growth | DROP | -0.064946 | 0.046530 | no |
| category | DROP | -0.138962 | -0.020667 | no |
| placebo | DROP | 0.002236 | -0.087864 | no |

Placebo distribution over **100** deterministic shuffles: median dev improvement -0.010689, range -0.1498 to 0.0031; share of shuffles that beat the real specification 0.14. One draw is a weak check; this is the distribution the Astra amendment asked for.

## Shipped value model (fit on dev+cal, audit never fitted)

```text
ln(V_usd) = 5.9492274809 + 0.5752277768 * ln(tvl_usd)
V_usd = exp(ln(V_usd))   # no smearing, no floor
```

Fitted on 99 peer rows. One positive TVL coefficient means the V ordering is the TVL ordering up to ties — the model's content is the dollar conversion, not a reordering of TVL.

## Odds logistic (fit on dev, read on audit)

| Set | Rows | Recorded share | Full logistic Brier |
|---|---:|---:|---:|
| dev | 401 | 0.5461 | — |
| cal | 181 | 0.5635 | 0.2180 |
| audit | 176 | 0.5398 | 0.1932 |

Audit Brier against baselines (same audit rows, same fold):

| Model | Audit Brier | Full logistic beats it |
|---|---:|---|
| Full logistic | 0.1932 | — |
| ln(TVL)-only logistic | 0.2493 | yes |
| Age buckets | 0.2156 | yes |
| Category mean | 0.2305 | yes |
| Base rate | 0.2485 | yes |

The ln(TVL)-only logistic is fitted on exactly the dev rows and scored on exactly the audit rows as the full model, which is the like-for-like comparison the Astra amendment required. The full model wins, but the margin over the ln(TVL)-only baseline is the honest measure of what the extra features buy.

## Audit read-out (single, post-freeze)

| Metric | V | V×p (OLS) | V_robust×p | V (OLS) |
|---|---:|---:|---:|---:|
| Spearman vs actual mcap | 0.4635 | 0.4419 | 0.4458 | 0.4635 |
| Pairwise accuracy | 0.6650 | 0.6552 | 0.6576 | 0.6650 |
| MAE log | 1.6212 | 1.7267 | 1.7177 | 1.6281 |
| Median log error | -0.4636 | -0.9930 | -0.9552 | -0.4974 |

n = 29 audit peers, 406 pairs.

**One-line audit table:** `V: ρ=0.464 pair=0.665 MAE=1.621 | V×p: ρ=0.442 pair=0.655 MAE=1.727 | V_robust×p: ρ=0.446 pair=0.658 MAE=1.718`

Reading: on this audit set the plain conditional value ranks best and multiplying by p makes all three metrics slightly worse. That does **not** refute V×p as a priority index — it says V×p is not a better predictor of realised market cap, which is exactly the Astra point: p weights by peer prevalence, it does not estimate value. Hence v5 ships two orderings rather than one.

## Calibration band and audit hit-rate

Band factor from the 80th percentile of |cal residual|: **11.5876**, i.e. each row's interval is `[V/11.59, V×11.59]`. Calibration set n=44, MAE log 1.6213, median bias -0.0138.

Audit hit-rate: **25/29 = 0.862** against a nominal 0.80. The band is wide (a factor of 11.6 each way) because peer log-cap dispersion is genuinely large; a wide band that hits is more honest than a narrow one that misses.

## Rank spans (refit-based)

Procedure: delete dev token groups by index mod 5 (five disjoint fifths), refit the value model **and** the odds logistic on what remains (cal retained, audit still excluded), rerank all 198 candidates each time. Span = min–max rank across the five refits. This propagates coefficient uncertainty; it is not a bootstrap of the comparators.

Median span width 4 ranks, max 23. Spans are narrow for the top rows because deleting a fifth of 55 dev peers barely moves a one-coefficient fit; that narrowness is a real property of the specification, not a claim of precision.

## Farm verdicts under the Astra rule

FARM requires a documented participation route for the category **and** positive economics in every grid cell. Categories without a documented route (access-review-only categories, prediction markets, pure networks) are WATCH even when the arithmetic is positive — 193/198 passing a grid is not evidence of a participation path.

| Verdict | Candidates |
|---|---:|
| FARM | 133 |
| WATCH | 65 |
| SKIP | 0 |

Top of the conditional-value ordering: steakhouse-financial ($103.2M), veda ($74.5M), gauntlet ($74.9M), sentora-curator ($103.3M), usdd ($59.5M).

## Limits

- The audit set is untouched by selection, but it is small (29 peers, 28 groups). Differences of a few thousandths in Spearman are noise.
- Audit metrics compare predictions to *current* market cap of peers that already have tokens. They do not validate a launch forecast; there are no launch dates or risk sets in the snapshot.
- The 80% band is calibrated on 44 calibration peers; its hit-rate on 29 audit peers carries roughly ±0.07 binomial uncertainty.
- Category routes are templates, not per-protocol access manifests. A documented route means "this category has a conceivable deposit path", not "this protocol is farmable today".
- Farm economics remain scenario arithmetic: pool share, award fraction, eligibility, lockups and principal loss are assumptions, not observations.

