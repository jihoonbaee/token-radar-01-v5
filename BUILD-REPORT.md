# BUILD-REPORT — Token-radar entry 5, v5

Executed in one continuous session. Every number below was produced by the commands shown, not transcribed.

## Environment

- Node v24.22.1 (entry requires Node 22.18+).
- Development-only: Playwright 1.55.1 driving the environment Chromium, and Pillow 10.2.0. Neither is imported by the entry output.
- No network access at build time. `verify.mjs` asserts zero HTTP requests from the page.

## Fixes applied this session

1. **Node ESM / missing-directory failure.** `run-builds.mjs` and `verify.mjs` wrote `.work/build-timing.json` and `.work/determinism.json` before `.work/` existed, so a clean checkout threw `ENOENT` and the double-build aborted. Both scripts now `mkdirSync('.work',{recursive:true})` first. A clean `rm -rf .work out-a out-b && node run-builds.mjs` now exits 0.
2. **Browser harness rewritten for v5.** The inherited `render.mjs` was v4-era (asserted `SIGNAL_LEDGER.rows[0]==='veda'`, five integrity checks, `LEDGER_EVIDENCE.terms`, `.reliability`, bootstrap intervals) and failed on the v5 DOM. It now tests the actual v5 DOM: two orderings, the nine live checks with a deliberate fault in each, Shapley reconstruction, worksheet fields, refit spans, audit metrics, the ordering toggle, sorting, filters, lanes, CSV export and mobile. 38 checks, 0 page errors, 0 requests.
3. **Stale v4 helpers removed** (`lib/model-dbg-tmp.js`, `lib/legacy-ledger.js`, `lib/focus-plans.js`, `lib/category-test.js`, `lib/validation.js`, `lib/evidence.js`); none were imported by the build. `size.cjs` default path corrected to `.work/v5-preview`.
4. **Placeholder screenshots replaced** with real browser captures; `screenshots/tmp1..3.jpg` deleted.

The model runner `lib/model-v5.js` was re-run and reproduces the frozen `V5-MODEL-RESULTS.json` and `V5-MODEL-REPORT.md` byte-for-byte.

## Build

```sh
node main.ts --input snapshot.json --output out-a
```

Both builds report `{"rows":198,"source_bytes":64710,"headroom":826}`.

## Determinism (two consecutive complete builds)

`run-builds.mjs` builds `out-a` then `out-b`; `verify.mjs` compares a sorted SHA-256 manifest of every file.

- Result: **byte-identical** — all 13 files match.
- Manifest SHA-256: `5da808855f4b77f423d94305b9c246347a3dc9668e44be5badcdd47b4217746b`
- Build times: 0.488 s / 0.456 s.

| File | Bytes | SHA-256 |
|---|---:|---|
| board.csv | 30140 | baa8b42f1faeb5e47c0295c146f2575a84bb198e57e135e13f591423faf07944 |
| board.json | 487893 | 4b6ba99892e01546b13ae0f596944aec82aa8b3ad2039bec62f8e085a531176e |
| dashboard/engine.js | 9377 | 125fd085dc1f5bd0a466fa0f38ea98e929df02eacf9fbabfc32d5d7a6dbb76fd |
| dashboard/evidence.js | 6034 | 2e958ff044246e75505c8ad74ffc7614fefb6a9110e6e34737997dd00dff75d6 |
| dashboard/index.html | 4787 | 5ea52543044164fb49ee5f406a811b2eeff966de782f8a2491a5a33b7bb5bf29 |
| dashboard/ledger.css | 17784 | 9690930de60469d5d69151eddfe20f976252f88a09606f97edcf40de5624b891 |
| dashboard/ledger.js | 26728 | 9bcad3b31b280bb09628f71a06057b5ecd06ab10125b36683c8a6433f7fa85cd |
| data.js | 492009 | b6e3526670844560b9634b0e4667ba8c688e8078fb03b664eb2287c3323fa71d |
| dossier.json | 1451207 | 059857c2c0f0af26db477718b5d0ab3a83a92c086b78f0c7859f82b75aa8e648 |
| screenshots/1-board.jpg | 348894 | 0747189527ab0f275621eb3ee0300d8d9667d5b7e9cdd659adec3d81b843061f |
| screenshots/2-veda.jpg | 348020 | b29a29ed015537fe47f4d08612b1ac01bdc7fc3b65347371d096a6b644cdd309 |
| screenshots/3-filtered.jpg | 341290 | f85fdc2b58790799879c77a45c01c5c5034879394a0543f675c97084a388ff0f |
| source-size.json | 363 | 74720f438aac00f0628a843badcb96dafa467ed814fc6d76dc4c12f01e579ec4 |

## Budgets

- Dashboard source: **64,710 bytes** of the 65,536 cap — **826 bytes headroom**.
- Dossier: 1,451,207 bytes (cap 1.5 MiB); no `[Cut at` — the source text is whole (65,137-byte text).
- Screenshots: 3, each within the 350,000-byte cap.
- Raw model results (`V5-MODEL-RESULTS.json`, 143 KB) are **not** in the output; `verify.mjs` asserts this.

## Browser checks — 38 / 38 pass

Covered: board population; two orderings with different tops and a worked rank-movement example; V order = TVL order; nine live integrity checks PASS then each forced to FAIL under deliberate corruption and restored; per-row implied-value recomputation; exact Shapley decomposition; Veda drawer with reconstruction PASS and 8 worksheet steps; FARM worksheet fields; calibration band and audit hit-rate; four audit metrics; refit spans; 100-shuffle placebo; shipped formula; ordering toggle; every sortable column; search/empty/reset; category+chain filters; verdict filter; four lanes; recorded/excluded semantics; CSV byte-match against `board.csv`; method dialog; 390px mobile; zero page errors and zero network requests.

Report file: `.work/browser-results.json`.

## Screenshots

| File | Bytes | Shows |
|---|---:|---|
| 1-board.jpg | 348894 | Cover: two orderings side by side, worked example, integrity strip, KPI row |
| 2-veda.jpg | 348020 | Veda drawer: Shapley decomposition, refit spans, farm worksheet + 8 steps |
| 3-filtered.jpg | 341290 | Risk Curators + Ethereum filters composed (28 rows) |

Encoded from unaltered 1440×1600 browser pixels at 4:4:4 chroma; qualities 84 / 95 / 83.

## Notes and limitations

- The audit set is small (29 peers, 28 groups); a few-thousandths Spearman gap is noise, and the report says so.
- Farm economics are scenario arithmetic under the Astra rule; undocumented routes stay WATCH.
- Category routes are templates, not per-protocol access manifests.
- Badges point at the planned repo `jihoonbaee/token-radar-01-v5` under bounty `token-radar-01`; they render live once that repository exists and is submitted.
