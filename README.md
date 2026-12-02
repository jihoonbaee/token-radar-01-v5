# Signal Ledger v5 — two orderings, one disjoint audit

[![make.fun token radar competition](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01)
[![Live competition rank](https://make.fun/badge/token-radar-01/jihoonbaee/token-radar-01-v5/rank.svg)](https://make.fun/bounty/token-radar-01)
[![Live competition reward](https://make.fun/badge/token-radar-01/jihoonbaee/token-radar-01-v5/reward.svg)](https://make.fun/bounty/token-radar-01)

An offline dashboard for entry 5 of **token-radar-01**, using the sealed 14 November 2026 DefiLlama snapshot and the frozen v5 model results. Entries close 14 December 2026 at 17:00 WIB. The two live badges point at the planned repository `jihoonbaee/token-radar-01-v5`; keep that path aligned with the repository actually used for submission.

The v3.1 dark ledger layout, search, category/chain filters, sortable board, watchlist, and recorded/excluded tabs remain. v5 adds the pieces the Astra amendment required:

- **Two orderings side by side.** Conditional value **V** is the default order (the official brief ranks by implied launch value). **V × p** is kept as an alternative *peer-weighted priority* index. A worked example shows the rank movement (Polymarket V ≈ $29.3M vs Steakhouse V ≈ $90.2M; after weighting they nearly tie). Because the shipped value fit has a single positive TVL coefficient, the V order equals the TVL order — the model's content is the dollar conversion, not a TVL reshuffle.
- **Disjoint split before selection.** Peers are hashed by token group into development / calibration / audit before any term is chosen. Selection sees dev only; the ship fit uses dev+cal; audit rows are fitted by nothing and read once. Group overlaps are 0 / 0 / 0.
- **Robust vs OLS, recorded not assumed.** IRLS-Huber and OLS are compared head-to-head on identical dev rows and folds; robust ships (sum 2.9361 vs 2.9471), with the honest note that the margin is small.
- **Audit adjudication.** On the untouched audit set the board compares V, V × p, V_robust × p and V(OLS) by Spearman, pairwise accuracy and MAE log. V ranks best; that does not refute V × p as a priority index, so the page ships both orderings rather than one.
- **80% conformal-style band** from calibration residuals, with the audit hit-rate (25/29 = 86.2%) reported as it falls.
- **Refit-based rank spans.** Five cohort-deletion refits of *both* fits, reranking all 198 candidates; span is the min–max rank. This propagates coefficient uncertainty rather than bootstrapping comparators.
- **FARM worksheet per protocol.** Route, transaction count, friction in bps, days, active minutes, gas per chain, cash + 4% carry + $12/h labor, gross/net/net-hour, farmer-pool share, grid status and eight concrete steps each with a stop condition. **FARM** additionally requires a documented participation route for the category *and* positive economics in every grid cell.
- **Nine live browser integrity checks** (population 758, watchlist 40/40, recorded-not-ranked, dual-ordering, prices-from-coefficients, FARM routes, worksheet completeness, disjoint peers, audit band hit-rate), each recomputed in the browser with fault-injection covered by the test harness.
- **Shapley attribution** in the drawer: the value term plus four exact Shapley contributions to log probability, reconstructing V × p to machine precision.

## Build and open

Node 22.18 or later; the production build uses only the standard library and the supplied vendor dossier writer. No network or installation is needed to build or open the dashboard.

```sh
node main.ts --input snapshot.json --output out-a
```

Open `out-a/dashboard/index.html`. The output contains `board.json`, `board.csv`, generated `data.js`, the counted `dashboard/` source including compact `evidence.js`, three screenshots and the canonical `dossier.json`. `V5-MODEL-RESULTS.json` (143 KB) and `snapshot.json` are build inputs; the raw results file is never copied into the entry output. Model, diagnostic, scenario, interval and row values are read by code from those inputs; there is no hand-entered results table.

## Method and limitations

The value specification keeps only `ln(TVL)`, selected under grouped-fold protocol A and listing-cohort protocol B on the **dev** split only. The audit set shares no token group with anything fitted and is read exactly once after the shipped model is frozen.

The shipped value model is `ln(V_usd) = 5.9492274809 + 0.5752277768 · ln(tvl_usd)`, fitted on 99 dev+cal peer rows, no smearing and no floor. One positive coefficient means V order = TVL order; the content is the dollar conversion.

Raw logistic ships for the peer-record odds `p`; its scores describe token-recorded prevalence among snapshot peers. They are **not** forward launch probabilities, conditional launch hazards, reward eligibility, allocations, or the chance a user receives tokens. `p` is a peer-prevalence weight for a priority index — calling V × p a launch/airdrop expectation is the target error the amendment flags. Candidate full-fit odds are in sample.

Farm assumptions and the sensitivity grid come from the v5 fix session. Competing capital is a fraction of actual TVL with no floor; reward is implied value × farmer allocation × the pilot's share of competing capital. Net deducts sunk costs and capital opportunity cost. **FARM** requires reward above sunk costs plus the T-bill hurdle *and* a documented route; a route that is not documented stays **WATCH** even when the arithmetic is positive.

Excluded-category rows are watch-only with zero capital, costs, active hours, reward and net. Category routes are templates, not per-protocol access manifests; principal loss, wage cost, taxes and unknown eligibility are omitted. The audit set is small (29 peers, 28 groups) and differences of a few thousandths in Spearman are noise. The 80% band is wide (factor 11.59) because peer log-cap dispersion is genuinely large.

## Verification and screenshots

The development renderer uses the environment's existing Playwright and Chromium; it is not imported by the entry. Pillow encodes original browser pixels as size-capped JPEGs. Screenshots shipped in this session are regenerated by:

```sh
node main.ts --input snapshot.json --output .work/v5-preview --preview
node render.mjs
python3 encode-shots.py
node run-builds.mjs
node size.cjs out-a
```

`run-builds.mjs` performs two consecutive complete builds and `verify.mjs` compares SHA-256 hashes for every output file, checks the byte budget and the canonical vendor dossier, and saves `.work/determinism.json`. `render.mjs` runs 38 browser checks — two orderings and their toggle, all nine live integrity gates with deliberate failures of each, Shapley reconstruction, worksheet fields, sorts, filters, export byte-match, dialogs and mobile layout — and records them in `.work/browser-results.json`. `BUILD-REPORT.md` records the executed results and all output hashes.

Screenshots: `screenshots/1-board.jpg` (cover), `screenshots/2-veda.jpg` (opens the Veda drawer with Shapley attribution and the farm worksheet), and `screenshots/3-filtered.jpg` (Risk Curators + Ethereum filters).

MIT licensed. The supplied `vendor/makefun-board.ts` is used unchanged. Building an entry does not submit it or create its repository.
