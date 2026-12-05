#!/usr/bin/env node
// Local reproduction of token-radar-01's seven gate rows, plus the task's own
// reconciliation and decision-flip checks. Reads the program's output only.
// Usage: node gate-check.mjs --out out-a --input input/snapshot.json
import { readFileSync, readdirSync, statSync, lstatSync } from 'node:fs';
import { join, relative } from 'node:path';
import { buildDossier } from './vendor/makefun-board.ts';

const argv = process.argv.slice(2);
const arg = (name, fallback) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 && argv[i + 1] ? argv[i + 1] : fallback;
};
const out = arg('out', 'out');
const inputFile = arg('input', 'input/snapshot.json');
const snapshot = JSON.parse(readFileSync(inputFile, 'utf8'));
const boardRaw = JSON.parse(readFileSync(join(out, 'board.json'), 'utf8'));
const rows = Array.isArray(boardRaw) ? boardRaw : boardRaw.rows;
const dataText = readFileSync(join(out, 'data.js'), 'utf8');
const data = JSON.parse(dataText.replace(/^window\.SIGNAL_LEDGER=/, '').replace(/;\s*$/, ''));
const snapshotSlugs = new Set(snapshot.protocols.map((p) => p.slug));
const results = [];
const push = (id, pass, detail) => results.push({ id, pass, detail });
const plain = /^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/;

// board_file
let boardProblem = null;
if (!Array.isArray(rows)) boardProblem = 'rows is not an array';
else if (rows.length < 100 || rows.length > 4000) boardProblem = `rows ${rows.length} outside 100..4000`;
else if (statSync(join(out, 'board.json')).size > 8 * 1024 * 1024) boardProblem = 'board.json over 8 MiB';
else {
  const seen = new Set();
  for (const [i, r] of rows.entries()) {
    if (typeof r.slug !== 'string' || !snapshotSlugs.has(r.slug)) { boardProblem = `row ${i + 1} slug not in snapshot`; break; }
    if (seen.has(r.slug)) { boardProblem = `duplicate slug ${r.slug}`; break; }
    seen.add(r.slug);
    if (typeof r.name !== 'string' || r.name.trim() === '') { boardProblem = `row ${i + 1} has no name`; break; }
    if (!Number.isInteger(r.rank) || r.rank <= 0) { boardProblem = `row ${i + 1} bad rank`; break; }
    if (!Number.isInteger(r.implied_value_usd) || r.implied_value_usd <= 0 || r.implied_value_usd > 100_000_000_000_000) { boardProblem = `row ${i + 1} bad implied_value_usd`; break; }
    if (!Array.isArray(r.farm_steps) || r.farm_steps.length < 3 || r.farm_steps.length > 12) { boardProblem = `row ${i + 1} farm_steps count`; break; }
    for (const s of r.farm_steps) {
      if (typeof s !== 'string' || s.trim().length < 20 || s.trim().length > 600) { boardProblem = `row ${i + 1} farm step length`; break; }
    }
    if (boardProblem) break;
  }
}
push('board_file', boardProblem === null, boardProblem ?? `${rows.length} rows, all fields valid`);

// sorted_by_value
const sortedProblem = (() => {
  const ranks = rows.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) if (ranks[i] !== i + 1) return `rank ${i + 1} is ${ranks[i]}`;
  for (let i = 1; i < rows.length; i++) if (rows[i].implied_value_usd > rows[i - 1].implied_value_usd) return `value rises at rank ${i + 1}`;
  if (rows.length >= 2 && rows.every((r) => r.implied_value_usd === rows[0].implied_value_usd)) return 'all values equal';
  return null;
})();
push('sorted_by_value', sortedProblem === null, sortedProblem ?? 'ranks 1..N, implied value non-rising');

// coverage
const boardSlugs = new Set(rows.map((r) => r.slug));
const missing = snapshot.watchlist.filter((s) => !boardSlugs.has(s));
const nonWatch = rows.filter((r) => !snapshot.watchlist.includes(r.slug)).length;
push('coverage', missing.length === 0 && nonWatch >= 60, missing.length === 0 ? `${snapshot.watchlist.length}/${snapshot.watchlist.length} watchlist, ${nonWatch} non-watchlist` : `missing ${missing.join(', ')}`);

// farm_steps (same predicate as board_file, reported separately as the gate does)
const badSteps = rows.filter((r) => !Array.isArray(r.farm_steps) || r.farm_steps.length < 3 || r.farm_steps.length > 12 || r.farm_steps.some((s) => typeof s !== 'string' || s.trim().length < 20 || s.trim().length > 600));
push('farm_steps', badSteps.length === 0, badSteps.length === 0 ? `${rows.length} rows with 3-12 steps of 20-600 chars` : `${badSteps.length} bad rows`);

// dashboard_files
const dashRoot = join(out, 'dashboard');
const dashFiles = [];
const walk = (dir) => {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) { if (e.name.startsWith('.')) throw new Error(`dot directory ${p}`); walk(p); }
    else if (e.isFile()) {
      if (!plain.test(e.name)) throw new Error(`bad dashboard file name ${p}`);
      dashFiles.push(p);
    } else throw new Error(`non-file in dashboard ${p}`);
  }
};
let dashProblem = null;
try {
  if (!lstatSync(dashRoot).isDirectory()) throw new Error('dashboard is not a directory');
  walk(dashRoot);
  if (!dashFiles.some((p) => p.endsWith('.html'))) throw new Error('no HTML');
  if (!dashFiles.some((p) => p.endsWith('.css'))) throw new Error('no CSS');
  if (!dashFiles.some((p) => p.endsWith('.js'))) throw new Error('no JS');
  if (dashFiles.length > 400) throw new Error('over 400 files');
  const bytes = dashFiles.reduce((n, p) => n + statSync(p).size, 0);
  if (bytes > 4 * 1024 * 1024) throw new Error('over 4 MiB');
  for (const p of dashFiles) {
    const text = readFileSync(p, 'utf8');
    if (/https?:\/\//i.test(text)) throw new Error(`network address in ${relative(out, p)}`);
  }
} catch (e) { dashProblem = e.message; }
const sourceBytes = dashFiles.reduce((n, p) => n + statSync(p).size, 0);
push('dashboard_files', dashProblem === null, dashProblem ?? `${dashFiles.length} files, ${sourceBytes} bytes, no network address`);

// screenshots
const shotDir = join(out, 'screenshots');
const shots = readdirSync(shotDir).filter((n) => !n.startsWith('.')).sort();
const shotProblem = (() => {
  if (shots.length < 3 || shots.length > 4) return `${shots.length} screenshots`;
  for (const name of shots) {
    if (!plain.test(name)) return `bad name ${name}`;
    const p = join(shotDir, name);
    const b = readFileSync(p);
    if (b.length > 512 * 1024) return `${name} over 512 KiB`;
    let w, h;
    if (b[0] === 0x89 && b.toString('ascii', 1, 4) === 'PNG') {
      w = b.readUInt32BE(16); h = b.readUInt32BE(20);
    } else if (b[0] === 0xff && b[1] === 0xd8) {
      let o = 2;
      while (o + 9 < b.length) {
        if (b[o] !== 0xff) { o++; continue; }
        const m = b[o + 1];
        if (m >= 0xc0 && m <= 0xc3) { h = b.readUInt16BE(o + 5); w = b.readUInt16BE(o + 7); break; }
        o += 2 + b.readUInt16BE(o + 2);
      }
    } else return `${name} is not PNG/JPEG`;
    if (!w || !h) return `${name} has no dimensions`;
    const long = Math.max(w, h), short = Math.min(w, h);
    if (long > 1440 || short < 800) return `${name} is ${w}x${h}`;
  }
  return null;
})();
push('screenshots', shotProblem === null, shotProblem ?? `${shots.length} images: ${shots.join(', ')}`);

// dossier_matches
const dossier = buildDossier(out, { text_max_bytes: 65536, screenshots: { max: 4, max_bytes: 524288 }, dashboard: { max_files: 400, max_bytes: 4 * 1024 * 1024 } });
const written = readFileSync(join(out, 'dossier.json'));
const dossierSame = Buffer.compare(Buffer.from(dossier), written) === 0;
push('dossier_matches', dossierSame && written.length <= 1.5 * 1024 * 1024, dossierSame ? `${written.length} bytes, byte-identical` : 'dossier differs from buildDossier');

// task reconciliation
const recon = data.reconciliation;
const all = rows.length + data.recorded.length + data.excluded.length;
const ledgerSlugs = [...rows, ...data.recorded, ...data.excluded].map((r) => r.slug);
const ledgerOk = all === snapshot.protocols.length && new Set(ledgerSlugs).size === all && recon.total === snapshot.protocols.length;
push('reconcile_758', ledgerOk, `${rows.length} rows + ${data.recorded.length} recorded + ${data.excluded.length} excluded = ${all}; ${new Set(ledgerSlugs).size} unique slugs`);

// task decision-flip recompute for a real candidate row (Yuzu Money)
const probe = data.rows.find((r) => r.slug === 'yuzu-money');
const flipOk = (() => {
  if (!probe) return { pass: false, detail: 'probe row missing' };
  const V = Math.max(1, Math.round(probe.tvl_usd * probe.model.peer_multiple * probe.model.growth_adj * probe.model.maturity_adj * probe.model.category_adj));
  const A = data.assumptions;
  const f = probe.farm;
  const capOpp = A.deployed_capital_usd * A.opportunity_rate * A.hold_days / A.day_count_basis;
  const surplus = f.gross - f.cash - capOpp;
  const flip = surplus / f.hours;
  const ok = V === probe.implied_value_usd && Math.abs(surplus - f.surplus) < 1e-9 && Math.abs(flip - f.flip_threshold) < 1e-9;
  return { pass: ok, detail: `V=$${V.toLocaleString('en-US')} surplus=$${surplus.toFixed(6)} hours=${f.hours} flip=$${flip.toFixed(6)}/h` };
})();
push('flip_recompute', flipOk.pass, flipOk.detail);

const width = Math.max(...results.map((r) => r.id.length));
for (const r of results) console.log(`${r.pass ? 'PASS' : 'FAIL'}  ${r.id.padEnd(width)}  ${r.detail}`);
const failed = results.filter((r) => !r.pass);
console.log(`\n${results.length - failed.length}/${results.length} checks pass`);
process.exit(failed.length === 0 ? 0 : 1);
