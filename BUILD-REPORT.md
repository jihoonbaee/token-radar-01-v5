# Signal Ledger — local candidate and evidence pack

**Competition:** make.fun `token-radar-01` (build best token launch radar)
**Identity:** Signal Ledger (entry 7's cover name; not Fieldglass)
**Scope:** local candidate + evidence pack only. Nothing here was submitted. The team's internal 3-entry limit is already exceeded (7 entries), so submission is the user's exception decision after reading this report.
**Date of this build:** 2026-12-05
**Workdir:** `/tmp/token-radar-fg`

## 0. What this candidate is, and what changed from entry 7

Entry 7 (`01a24016`, cover “Signal Ledger”) scored judge 913118, judge_low 884871, judge_high 941364, artifact 1,312,588 bytes, rank ~5109–5114 of 27,598. The 40th-best `judge_low` among rated entries at the time was ~946765, so entry 7's `judge_high` sat 5,401 points below the screening line. This candidate is built to be stronger on the judge's first three criteria, not merely larger.

The candidate keeps entry 7's identity and keeps the sealed snapshot as the only input. It changes:

- **Value model:** conditional market cap, not FDV. `V = TVL × winsorized peer mcap/TVL × growthAdj × maturityAdj × categoryAdj`. The snapshot has `mcap_usd`, not diluted supply, so the page says “conditional market cap” wherever the value appears.
- **Ranks:** `board.json` ranks by `implied_value_usd` descending, integer dollars, exactly the gate's order. `V × peer-recorded proxy` is a separate, labelled priority view and never the board order.
- **Coverage:** 198 board rows, all 40 watchlist slugs, 158 non-watchlist rows. All 758 snapshot protocols are reconciled: 198 qualified + 416 token-recorded + 144 excluded with reason.
- **Farm economics:** gas, bridge, sunk cost, locked capital, capital opportunity, active hours, a **conditional scenario surplus if a reward is paid**, scenario surplus/hour, scenario surplus/$1,000, three cases, confidence grade and reasons, and a **decision-flip threshold** per row. The panel and the farm steps share one `FarmResult` schedule.
- **Auditability:** eligibility proof, peer table, valuation waterfall, risk register, missing-data reasons, the full 758-row exclusion ledger, two held-out tests with their label definitions, and a live integrity strip that now reads 198/198 formula recomputations.
- **Artifact:** 580,811 bytes (entry 7: 1,312,588; leader: 780,687). The dashboard source is 64,256 bytes, under the 65,536-byte text cap; the dossier text is 64,594 bytes and carries every dashboard file whole.

## 1. Gate results

The seven server gate rows were reproduced locally by `gate-check.mjs` (Node standard library + the vendored `buildDossier`), reading only `/output`-shaped artifacts. It also checks the task's reconciliation and decision-flip requirements.

| Gate row | Result | Evidence |
|---|---|---|
| `dashboard_files` | **PASS** | 4 files, 64,256 bytes, `index.html` + CSS + JS, names valid, zero `http://`/`https://` in source |
| `board_file` | **PASS** | 198 rows (100–4,000), every slug in the snapshot, unique, names present, positive integer `implied_value_usd` ≤ 1e14, `farm_steps` valid |
| `sorted_by_value` | **PASS** | ranks exactly 1..198, `implied_value_usd` non-rising, not all equal |
| `coverage` | **PASS** | 40/40 watchlist; 158 non-watchlist rows (gate needs ≥60) |
| `farm_steps` | **PASS** | 198 rows, 8 steps each, 154–278 characters per step (gate needs 3–12 steps of 20–600) |
| `screenshots` | **PASS** | 3 whole PNGs: 1440×1200, 1440×1440, 1440×1200; 110,704 + 170,317 + 104,781 bytes; all ≤512 KiB and long side 1440 / short side ≥800 |
| `dossier_matches` | **PASS** | 580,811 bytes, byte-for-byte `buildDossier(out, {text_max_bytes:65536})`; under 1.5 MiB |
| `reconcile_758` | **PASS** | 198 + 416 + 144 = 758; 758 unique slugs |
| `flip_recompute` | **PASS** | Yuzu Money recomputes to V = $9,859,413, scenario surplus before time = $249.933402, after time = $209.433402, hours = 2.7, flip = $92.567927/h |
| two harness-style runs | **PASS** | two fresh runs are byte-identical; both equal `out/` |

Command:

```sh
node gate-check.mjs --out out --input input/snapshot.json
# 9/9 checks pass
```

### `grade-local` status (important, honest)

The published kit is a judged `program/v1` dev kit. Its own CLI refuses local grading of this competition:

```
$ node <kit>/cli/makefun.mjs grade-local --kit <kit> --bot /tmp/token-radar-fg --worktree --driver process
makefun grade-local: token-radar-01 is a program/v1 competition: its scorer and reference data
are not published in the kit, so the house grades it from its competition directory
(--kit competitions/token-radar-01)
```

There is no local grade of this competition in the kit; the server owns the scorer and reference data. To keep the evidence honest we did not fabricate a competition dir. Instead we ran the strongest local substitutes:

1. `gate-check.mjs` — a byte-level reproduction of all seven gate rows plus the task's reconciliation and flip checks: **9/9 pass**.
2. `makefun check --kit <kit> --repo /tmp/token-radar-fg --worktree` — the site's pre-submit checks: **4 pass** (`competition_open`, `snapshot`, `license_osi`, `entrypoint`); the only failure is `transcripts_present` because this local candidate carries no transcript bundle. The other transcript rows skip correctly. This is expected for a local evidence pack, not a submission.

So every gate that can be run against the published kit and output passes. A literal `grade-local` pass is impossible without the unpublished house scorer; do not read this report as claiming a server dev score.

## 2. Artifact budget

| Artifact | Bytes |
|---|---:|
| `out/dossier.json` (judge artifact) | **580,811** |
| `out/board.json` | 1,388,388 |
| `out/data.js` | 1,535,156 |
| `out/dashboard/` (all source) | **64,256** (cap 65,536) |
| `out/screenshots/1-board.png` | 110,704 |
| `out/screenshots/2-detail.png` | 170,317 |
| `out/screenshots/3-filtered.png` | 104,781 |
| dossier text | 64,594 (cap 65,536) |

The artifact is **580,811 bytes**, below the 700,000-byte preference and below the leader's 780,687 (tie-break advantage). The screenshots are palette PNGs (256 colours) rendered from real headless Chromium at full size; PSNR vs the RGB render is 44–46 dB, so text stays crisp while the dossier stays small. No readability was traded for the byte target.

**Hashes**

```
board.json    6c53b65896db8fbef9d0440c28b5e32d4de8b0c40a95feac00a88c4b80fbc967
dossier.json  e96c0cff1e34392364ae2fac91981f5e25ae2158043957bb457a6a60adecc963
data.js       4f466f1147b4a4705eb522aa6ee7e149f564cca445c9419ff0939bf9f0f87885
app.css       6b95507b4363fd5729ecf588557f5f961597e8132c830205f7348a1aec13fe06
app.js        ca8ae336343950a28b8404b5a9a7b5a249ec9791cd3ddce1c948881a9c7611cc
engine.js     828f4ef13a52fe9ce643d1e0cf1ca02593a34079a8a600a272e09a8cf8db6a16
index.html    ab50164e32c60f371044461be84170f554bffe42009c2dd3fa12baf14584873d
1-board.png   94ec6b9db46f04063825b2be0352a464a4b1edd5d2c4332de686298280787b1f
2-detail.png  a23949a5bbf2954b476647b448b00a5c8bd975d374107bd950494820421276e9
3-filtered.png 69a67018ddf2ed649cb0b9961bb247d1964eb7845f8ca168826d96da8af2db98
```

Two consecutive clean harness-style runs (`/tmp/opencode/clean1` and `/tmp/opencode/clean2`, each holding only `input/snapshot.json` plus the program) produced byte-identical trees; `diff -r` against `out/` was also clean. All three dossier files hash to `e96c0cff1e34392364ae2fac91981f5e25ae2158043957bb457a6a60adecc963` (580,811 bytes).

## 3. Reconciliation of all 758 protocols

| Bucket | Count | Rule |
|---|---:|---|
| Pre-token board rows | 198 | No token recorded (`mcap_usd`, `gecko_id`, `symbol` null); not a wrapped/staked/bridged product, versioned pool or exchange |
| Token recorded | 416 | `mcap_usd`, `gecko_id` or `symbol` present; kept out of the pre-token ranking |
| Excluded products | 144 | 128 wrapped/bridged product categories, 11 versioned names, 5 wrapped/staked names |
| **Total** | **758** | 198 + 416 + 144; 758 unique slugs, no overlap or omission |

The Method view lists every excluded protocol with its code and reason. Detail rows show the eligibility proof: `mcap_usd` null, CoinGecko id null, symbol null, watchlist yes/no, and the product rule. The page says “records no token”, never “has none”.

## 4. Value model and held-out metrics

```
V = TVL × peerMultiple × growthAdj × maturityAdj × categoryAdj
peerMultiple = winsorized median(peer mcap_usd / peer tvl_usd), same category if n≥5,
               else adjacent group if n≥5, else all recorded peers
growthAdj    = clamp(1 + 0.004 × clamp(change_7d, −60, 80), 0.75, 1.35)
maturityAdj  = clamp(0.80 + 0.40 × min(age_days, 1095) / 1095, 0.80, 1.20)
categoryAdj  = clamp(1 + 0.006 × (category median 7d − all-peer median 7d), 0.75, 1.25)
```

Peer multiples are winsorized to the 5th–95th percentile and capped at 5.0×. The displayed band is the central 50% leave-one-out peer band on conditional market cap: ×0.227664 to ×4.649851 (n=128). The 10–90% band is ×0.059972 to ×11.533338. It is wide because peer mcap/TVL dispersion is genuinely wide. We do not present this as an FDV or a launch probability.

### Held-out split 1: value target

**Label definition (attached to these numbers):** the target is the recorded `mcap_usd` of a snapshot protocol that already carries a token. The prediction is the conditional market-cap formula fitted only on the other split's peers. `MAE log` is mean |ln(predicted/actual)|; `within 2×` is the share of predictions within a factor of two; Spearman is rank correlation.

| Direction | n | train n | MAE log | median log | within 2× | Spearman |
|---|---:|---:|---:|---:|---:|---:|
| A→B | 67 | 61 | 1.780386 | −0.795492 | 17.91% | 0.381555 |
| B→A | 61 | 67 | 2.289966 | 0.867965 | 14.75% | 0.365997 |

These are modest, and they are reported as such. The target is hard because peer mcap/TVL varies by orders of magnitude; the wide band is the honest uncertainty statement, not a false-precision interval.

### Held-out split 2: recorded-token proxy

**Label definition (attached to these numbers):** the target is whether the snapshot records a token at all (`mcap_usd`, `gecko_id` or `symbol` present). This is **peer-recorded prevalence**, not a future launch probability. Brier is mean squared error of the predicted recorded-indicator; AUC is rank separation; the base-rate Brier is the same test rows with the training base rate.

| Direction | n | train n | base rate | Brier logistic | Brier proxy | Brier base | AUC logistic | AUC proxy |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| A→B | 403 | 355 | 0.571831 | 0.222823 | 0.238019 | 0.251060 | 0.696392 | 0.622251 |
| B→A | 355 | 403 | 0.528536 | 0.234922 | 0.255818 | 0.246715 | 0.646941 | 0.603789 |

The displayed `p` is the peer-recorded share (prevalence proxy). It never ranks the board and never multiplies the conditional value in the farm scenario surplus. The separate `V × proxy` order is clearly labelled. Yuzu's displayed p is 58.97% (23/39 recorded peers), kept as prevalence only.

## 5. One-row audit: Yuzu Money (rank 67, confidence A) — numbers recompute exactly

**Snapshot fields**

| Field | Value |
|---|---|
| `slug` / `name` | `yuzu-money` / Yuzu Money |
| `category` | Yield |
| `chains` | Plasma, Monad, Ethereum |
| `tvl_usd` | 57,346,091 |
| `change_7d` | −9.0455% |
| `listed_at` | 2025-11-14 (age 365 days on 2026-11-14) |
| `mcap_usd` / `gecko_id` / `symbol` | null / null / null |

**Peer set (same category, recorded tokens, n=9)** — mcap/TVL in ascending order:

| Peer | mcap/TVL |
|---|---:|
| Concentrator | 0.001289597223115647 |
| Belt Finance | 0.039831063946959434 |
| Harmonix Finance | 0.1205959773827865 |
| Wise Token | 0.16908277872756614 |
| Aura | 0.1914144905351388 |
| Convex Finance | 0.32083917903393433 |
| Looped Hype | 0.9994792986011427 |
| sDAI | 1.0009859963355097 |
| Equilibria | 1.0566355296682006 |

Winsorize to the 5th–95th percentile: floor 0.01, high 1.0009859963355097, cap 5.0×. Winsorized values: 0.01, 0.039831…, 0.120595…, 0.169082…, **0.1914144905351388**, 0.320839…, 0.999479…, 1.000985…, 1.000985…. Median = **0.1914144905351388**.

**Conditional value**

```
growthAdj    = 1 + (−9.0455 / 100) × 0.4 = 0.963818
maturityAdj  = 0.80 + 0.40 × 365 / 1095 = 0.9333333333333333
categoryAdj  = 1 + 0.006 × (−9.0571 − (−8.80425)) = 0.9984829
V raw        = 57,346,091 × 0.1914144905351388 × 0.963818 × 0.9333333333333333 × 0.9984829
             = 9,859,413.300034981
V            = round(V raw) = $9,859,413
```

**Farm costs and scenario surplus (base case, one 90-day schedule)**

```
capital              = $1,000
allocation           = 8% of V
competing capital    = 5% of TVL
farmer share         = 1,000 / (1,000 + 0.05 × 57,346,091)
                     = 0.0003486380133518248
gross reward         = 9,859,413 × 0.08 × 0.0003486380133518248
                     = $274.9892928908124
gas entry            = 8 × $0.02 (Plasma) = $0.16
gas activity         = 4 weeks × $0.16 = $0.64
gas exit             = 8 × $0.02 = $0.16
gas                  = 0.16 + 0.64 + 0.16 = $0.96
bridge               = $3.00 (non-Ethereum)
sunk/account cost    = $10.00
cash cost            = 0.96 + 3.00 + 10.00 = $13.96
capital opportunity  = 1,000 × 0.045 × 90 / 365 = $11.095890410958905
surplus before time  = 274.9892928908124 − 13.96 − 11.095890410958905
                     = $249.93340247985348
active hours         = 2.5 + 0.2 (multi-chain) = 2.7 h, same 90-day window
scenario surplus if reward paid at $15/h
                     = 249.93340247985348 − 15 × 2.7
                     = $209.43340247985348
scenario surplus / active hour = $77.56792684439019
scenario surplus / $1,000      = $209.43340247985348
verdict              = FARM (scenario surplus > 0, confidence A)
```

## 6. Decision-flip threshold (the differentiator)

The break-even time value is the wage at which scenario surplus after time is exactly zero:

```
flip = (gross − cash − capital opportunity) / hours
     = (274.9892928908124 − 13.96 − 11.095890410958905) / 2.7
     = 249.93340247985348 / 2.7
     = $92.56792684439019 per hour
```

At a farmer time value **below $92.567927/h**, this base case stays **FARM**. At exactly that value scenario surplus after time is $0.00 and the verdict flips to **SKIP** (the rule requires surplus > 0). Above it, the same surplus is spent on time and the verdict stays **SKIP**. The detail view shows the full numerator, denominator and result, plus a sensitivity table whose zero row is the flip, and the board has a sortable `Flip $/h` column. This is the exact zero, not a rounded estimate; `gate-check.mjs` recomputes it and passes.

The three cases computed from the same row:

| Case | Allocation | Competing | Wage | Scenario surplus | Flip | Verdict |
|---|---:|---:|---:|---:|---:|---|
| Downside / conservative | 4% | 8% | $25/h | −$6.61 | $22.55/h | SKIP |
| Base | 8% | 5% | $15/h | $209.43 | $92.57/h | FARM |
| Upside / aggressive | 15% | 2% | $10/h | $1,236.28 | $467.88/h | FARM |

**Comparison to the leader's public Yuzu example:** the leader's public detail shows ~$111 after fees vs a $92 alternative, ~3.4 h work, surplus ~$19, flip ~$5.59/h. Ours is computed from our own conditional value ($9.86M) and our own stated assumptions (8% allocation, 5% competing, 2.7 h), so the numbers differ. We do not claim a lower threshold or a better forecast; we claim the calculation is visible, exact and reproducible from `board.json`. The one-row audit above is the full structure behind the dashboard number.

## 7. Screenshots (real renders, zero network)

| File | Size | Viewport | What it shows |
|---|---:|---|---|
| `1-board.png` | 110,704 | 1440×1200 | Fresh clean-profile cover with **no interaction**: masthead + hero summary + KPIs + 6-check integrity strip (all PASS) + controls + 11 full board rows (rank 1–11) and the top of row 12. Row 1 is Steakhouse Financial **$458.33M**, row 2 Sentora Curator **$444.12M**, row 3 Veda **$317.97M**, exactly `board.json` ranks 1–3. |
| `2-detail.png` | 170,317 | 1440×1440 | Yuzu Money (rank 67, confidence A): valuation waterfall, eligibility proof, confidence reasons, 8 of 9 peers with the missing-peer note, risk register, 8 farm steps, scenario economics (gas entry $0.16 + 4×$0.16 + exit $0.16 = $0.96, bridge, sunk, locked capital, opportunity), downside/base/upside range, decision-flip threshold ≈$92.57/h with the exact-break-even convention and sensitivity table, three-case table |
| `3-filtered.png` | 104,781 | 1440×1200 | Frontier with the required filter: Verdict=FARM, Confidence≥B, scenario surplus≥$250, Hours≤3 → **50 real rows**, scatter + table + filter summary. Category labels remain on the points; axis and point labels are enlarged. |

Rendered with the cached Playwright Chromium `headless_shell` (Chromium 140) against `out/dashboard/index.html` with `out/data.js`, each capture in a fresh browser context with no prior state. The capture listener saw zero non-`file:` requests. The palette-PNG conversion keeps full dimensions and crisp text; measured PSNR vs the RGB render is 45.65 dB (cover), 44.22 dB (detail) and 46.11 dB (frontier).

## 8. Local pairwise comparison vs entry 7 (both orders)

This is a rubric comparison from the two entries' sources and screenshots, not a sealed-judge call. We cannot run the judge locally: the kit publishes no judge and no key.

**Entry 7:** submission `01a24016`, cover “Signal Ledger”, judge 913118 (low 884871, high 941364), artifact 1,312,588 bytes; 178 rows; 40,924-byte dashboard source; 1440×900 screenshots; dark “radar” theme; category peer median + growth + maturity + breadth model.

**Candidate:** 198 rows; 64,256-byte source; 1440×1200/1440×1440 screenshots; light editorial “ledger” theme; conditional market cap + peer mcap/TVL + growth + maturity + category momentum; 758 reconciliation; held-out tests; decision-flip threshold; clean-profile cover opening at rank 1.

| Order | A | B | First criterion where they differ | Winner | Margin |
|---|---|---|---|---|---|
| 1 | Candidate | Entry 7 | **Criterion 2, the value model.** Criterion 1 is now a pass for the candidate: the cover opens at #1–#3 exactly matching `board.json` (the earlier capture defect is gone), both cover the 40-slug watchlist, and the candidate adds the full 758 reconciliation. On criterion 2 the candidate states a conditional market cap (not FDV), shows the peer set and winsorization, growth/maturity/category components, band and held-out tests, and labels the prevalence proxy. Entry 7's build report describes a category-median × growth × maturity × breadth value without the FDV distinction and without held-out tests. | Candidate | 2 |
| 2 | Entry 7 | Candidate | Same criterion 2; label order does not change which dashboard is more auditable. Criterion 1 stays a candidate pass in this order too. | Candidate | 2 |

We deliberately do not claim a judge score from this table. It records the first differentiating criterion and why; the sealed judge may weigh the visual criteria differently.

## 8b. Astra GO-with-changes pass (5 December 2026)

The external reviewer's five required fixes are implemented and re-verified. This pass did not submit anything and made no repository.

1. **Cover opens at the top.** The offline page was opened in a fresh browser profile with no interaction and no hash. The rendered table's first three rows are rank 1 **Steakhouse Financial $458,331,903**, rank 2 **Sentora Curator $444,120,280**, rank 3 **Veda $317,972,683** — exactly `out/board.json` ranks 1–3. Clicking Reset restores `198 / 198 rows` and the same three rows. The page's default sort was already descending conditional value, so the fault was the old capture, not the sort; `screenshots/1-board.png` was retaken and now shows the top of the table. The exact three values are recorded above and in `DONE.md`.
2. **One farm-cost source.** Panel, farm steps, board cells, detail view and frontier all read the same `FarmResult` for the 90-day schedule. Gas is entry `8 × $0.02 = $0.16` + `4 weeks × $0.16 = $0.64` + exit `$0.16` = **$0.96**; cash is `$0.96 + $3.00 bridge + $10.00 sunk = $13.96`; the active-time denominator stays **2.7 h**. Reconciled Yuzu base case: gross `$274.989293`, surplus before time `$249.933402`, scenario surplus after time at `$15/h` `$209.433402`, flip `$92.567927/h`, verdict **FARM**. The old `$0.16` gas panel / `$250.733402` surplus / `$210.233402` after-time / `$92.864223` flip figures are gone from the current build.
3. **Conditional-surplus label.** No user-facing "Net EV" remains. Board, detail and frontier say **scenario surplus** or **scenario surplus if reward paid**. The number still uses the stated allocation and farmer-share assumptions; launch probability, eligibility and payout are explicitly not estimated. Yuzu's peer prevalence stays **58.97% (23/39)** and is never multiplied into the surplus formula.
4. **Two-decimal break-even and convention.** Board, detail and frontier show `≈$92.57/h`. The detail states the convention at the exact threshold: `net = 0 → SKIP` because the rule requires `surplus > 0`; below the threshold is **FARM**, above it is **SKIP**. The rendered examples are `$92.55/h → FARM` and `$92.59/h → SKIP`. The Yuzu peer card reads **“Showing 8 of 9 peers”** directly under the peer table.
5. **Frontier labels.** Category labels are retained on the scatter's top points. Axis labels are enlarged from 11px to 13px and point labels from 9px to 10px.

Evidence: new screenshot sizes/hashes are in sections 2 and 7; `gate-check.mjs` is 9/9 with `surplus=$249.933402`, `hours=2.7`, `flip=$92.567927/h`; two clean harness-style runs are byte-identical to each other and to `out/` (`e96c0cff…`, 580,811 bytes); the artifact remains below the 700,000-byte preference.

## 9. What remains unproven vs kiencx (access asymmetry)

- We cannot see the leader's private source, board.json or dossier. We see public screenshots/cover only. kiencx's 966767 (20/20 vs house) and 780,687-byte artifact are public facts; the source and exact assumptions behind them are not available to us.
- We cannot prove this candidate clears the ~946,765 `judge_low` screening line without the sealed judge. Our local evidence proves gate validity, determinism, artifact size, reconciliation and the decision-flip arithmetic; it does **not** prove a pairwise win over kiencx or the house anchors.
- Our held-out value metrics are modest (within-2× 14.75–17.91%). The leader may have better calibration, a better-looking page, or both. We report ours honestly rather than hiding them.
- Farm economics are scenario arithmetic: eligibility, allocation, competing capital, principal loss, taxes, lockups and snapshot rules are assumptions, not observations. The leader's Yuzu flip ($5.59/h) and ours ($92.57/h) are not directly comparable because the gross-value assumptions differ.
- The snapshot is one sealed day (2026-11-14). It does not update; every protocol may change after the snapshot.
- Submission is not done. This candidate has no GitHub repository, no owner wallet, no transcript bundle and no signed entry. The user's exception decision would need to create those, and the team limit is already exceeded.

## 10. Reproduce

```sh
# Rebuild the candidate from the sealed snapshot
MAKEFUN_OUTPUT_DIR=out node main.ts --input input/snapshot.json

# Reproduce the gate rows and the task checks
node gate-check.mjs --out out --input input/snapshot.json

# Pre-submit checks the published kit can run
node <kit>/cli/makefun.mjs check --kit <kit> --repo /tmp/token-radar-fg --worktree
# result: 4 passed, 1 failed (transcripts_present, expected with no transcript bundle), 15 skipped
```

## 11. Files

- `main.ts` — entrypoint; reads snapshot, writes board/data/dashboard/screenshots/dossier.
- `lib/radar.ts` — model, reconciliation, held-out tests, farm arithmetic, flip threshold.
- `vendor/makefun-board.ts` — the kit's dossier builder, unchanged.
- `dashboard/index.html`, `dashboard/app.css`, `dashboard/engine.js`, `dashboard/app.js` — the static page.
- `screenshots/1-board.png`, `2-detail.png`, `3-filtered.png` — real renders.
- `out/` — final run: board.json, data.js, dashboard/, screenshots/, dossier.json.
- `gate-check.mjs` — local gate reproduction used above.
- `DONE.md` — the new completion statement for the Astra GO-with-changes pass (the earlier `DONE-v1.md` is kept as history).
