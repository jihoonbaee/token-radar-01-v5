/* Signal Ledger's offline page. Every number comes from data.js (written from the sealed snapshot) and
is recomputed in engine.js. No fetch, no clock, no external asset. */
(function () {
'use strict';
const D = window.SIGNAL_LEDGER;
const E = window.SignalEngine;
const root = document.getElementById('main');
if (!D || !E || !root) return;
const $ = (id) => document.getElementById(id);
const esc = (v) => String(v == null ? '—' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const usd = (n) => {
if (n == null || !isFinite(n)) return '—';
const a = Math.abs(n);
if (a >= 1e9) return (n < 0 ? '−' : '') + '$' + (a / 1e9).toFixed(2) + 'B';
if (a >= 1e6) return (n < 0 ? '−' : '') + '$' + (a / 1e6).toFixed(2) + 'M';
if (a >= 1e3) return (n < 0 ? '−' : '') + '$' + (a / 1e3).toFixed(1) + 'K';
return (n < 0 ? '−' : '') + '$' + Math.round(a);
};
const money = (n) => n == null || !isFinite(n) ? '—' : (n < 0 ? '−' : '') + '$' + Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const pc = (n, d) => n == null || !isFinite(n) ? '—' : (n * 100).toFixed(d == null ? 2 : d) + '%';
const pct = (n) => n == null || !isFinite(n) ? '—' : (n > 0 ? '+' : '') + n.toFixed(2) + '%';
const age = (d) => d == null ? 'unknown' : d >= 365 ? (d / 365).toFixed(1) + 'y' : Math.max(0, Math.round(d)) + 'd';
const num = (n, d) => n == null || !isFinite(n) ? '—' : n.toFixed(d == null ? 2 : d);
const gradeRank = { A: 4, B: 3, C: 2, D: 1 };
const gradeBadge = (g) => `<span class="badge grade-${g}">${g}</span>`;
const verdictBadge = (v) => `<span class="verdict verdict-${v}">${v}</span>`;
const riskBadge = (v) => `<span class="risk risk-${String(v).replace(/\s+/g, '-')}">${esc(v)}</span>`;
const median = (xs) => {
if (!xs.length) return 0;
const s = xs.slice().sort((a, b) => a - b);
const m = Math.floor(s.length / 2);
return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const state = {
view: 'board', selected: '', q: '', category: '', chain: '', confidence: '', verdict: '',
mode: 'base', priority: false, sort: 'value', dir: -1,
frontier: { verdict: 'FARM', confidence: 'B', net: 250, hours: 3, category: '' },
exclusionQuery: ''
};
function parseHash() {
const raw = window.location.hash.replace(/^#/, '');
const p = new URLSearchParams(raw);
const view = p.get('view');
if (view === 'frontier' || view === 'method' || view === 'detail') state.view = view;
else state.view = p.get('p') ? 'detail' : 'board';
state.selected = p.get('p') || state.selected || '';
if (state.view === 'detail' && !state.selected && D.rows[0]) state.selected = D.rows[0].slug;
['q', 'category', 'chain', 'confidence', 'verdict'].forEach((k) => { if (p.get(k) != null) state[k] = p.get(k); });
if (p.get('mode')) state.mode = p.get('mode');
if (p.get('priority') === '1') state.priority = true;
if (p.get('sort')) state.sort = p.get('sort');
const f = state.frontier;
if (p.get('verdict')) f.verdict = p.get('verdict');
if (p.get('confidence')) f.confidence = p.get('confidence');
if (p.get('net')) f.net = Number(p.get('net')) || 0;
if (p.get('hours')) f.hours = Number(p.get('hours')) || 0;
if (p.get('fcat')) f.category = p.get('fcat');
}
function writeHash() {
const p = new URLSearchParams();
if (state.view === 'detail') { p.set('view', 'detail'); p.set('p', state.selected); }
else if (state.view === 'frontier') {
p.set('view', 'frontier');
p.set('verdict', state.frontier.verdict);
p.set('confidence', state.frontier.confidence);
p.set('net', String(state.frontier.net));
p.set('hours', String(state.frontier.hours));
if (state.frontier.category) p.set('fcat', state.frontier.category);
} else if (state.view === 'method') p.set('view', 'method');
else {
['q', 'category', 'chain', 'confidence', 'verdict'].forEach((k) => { if (state[k]) p.set(k, state[k]); });
if (state.mode !== 'base') p.set('mode', state.mode);
if (state.priority) p.set('priority', '1');
}
const next = p.toString();
const url = next ? '#' + next : window.location.pathname + window.location.search;
window.history.replaceState(null, '', url);
}
function masthead(active) {
const items = [['board', 'Board'], ['frontier', 'Frontier'], ['method', 'Method']];
return `<header class="masthead">
<div class="brand"><span class="brand-mark">S</span><div><div class="brand-name">SIGNAL LEDGER</div><span class="brand-sub">TOKEN RESEARCH / CONDITIONAL VALUE</span></div></div>
<div class="mast-meta"><span class="dot"></span><span>SEALED SNAPSHOT <b>${esc(D.as_of)}</b></span><span class="mast-rule">/</span><span>${D.reconciliation.total} PROTOCOLS</span><span class="mast-rule">/</span><span class="nav">${items.map(([v, l]) => `<button data-view="${v}" aria-pressed="${active === v}">${l}</button>`).join('')}</span></div>
</header>`;
}
function integrity() {
const checks = E.checks(D);
return `<section class="integrity" aria-label="Live integrity checks">${checks.map((c) => `<div class="check" data-pass="${c.pass}" data-check="${c.id}"><span>${esc(c.label)}</span><b>${esc(c.value)}</b><i>${c.pass ? 'PASS' : 'FAIL'}</i></div>`).join('')}</section>`;
}
function modeFarm(row) { return E.farmFrom(row, state.mode); }
function counts() {
const verdicts = { FARM: 0, MONITOR: 0, SKIP: 0 };
for (const r of D.rows) verdicts[modeFarm(r).verdict]++;
const farms = D.rows.map((r) => ({ r, f: modeFarm(r) })).filter((x) => x.f.verdict === 'FARM');
return { verdicts, farmNet: median(farms.map((x) => x.f.net)), high: D.rows.filter((r) => r.confidence.grade === 'A' || r.confidence.grade === 'B').length };
}
function boardRows() {
const q = state.q.trim().toLowerCase();
return D.rows.filter((r) => {
if (q && ![r.name, r.slug, r.category, (r.chains || []).join(' ')].join(' ').toLowerCase().includes(q)) return false;
if (state.category && (r.category || 'Unclassified') !== state.category) return false;
if (state.chain && !(r.chains || []).includes(state.chain)) return false;
if (state.confidence && gradeRank[r.confidence.grade] < gradeRank[state.confidence]) return false;
if (state.verdict && modeFarm(r).verdict !== state.verdict) return false;
return true;
}).sort((a, b) => {
const f = (r) => state.priority ? r.priority_value : r.implied_value_usd;
const av = state.sort === 'name' ? a.name.toLowerCase() : state.sort === 'net' ? modeFarm(a).net : state.sort === 'hours' ? modeFarm(a).hours : state.sort === 'flip' ? modeFarm(a).flip_threshold : f(a);
const bv = state.sort === 'name' ? b.name.toLowerCase() : state.sort === 'net' ? modeFarm(b).net : state.sort === 'hours' ? modeFarm(b).hours : state.sort === 'flip' ? modeFarm(b).flip_threshold : f(b);
if (av < bv) return -state.dir;
if (av > bv) return state.dir;
return a.slug < b.slug ? -1 : 1;
});
}
function renderBoard() {
const c = counts();
const list = boardRows();
const cats = [...new Set(D.rows.map((r) => r.category || 'Unclassified'))].sort();
const chains = [...new Set(D.rows.flatMap((r) => r.chains || []))].sort();
const maxV = Math.max(1, ...list.map((r) => r.implied_value_usd));
const rows = list.map((r) => {
const f = modeFarm(r);
const g = r.confidence.grade;
return `<tr data-slug="${esc(r.slug)}" class="${state.selected === r.slug ? 'chosen' : ''}">
<td class="rank">${r.rank}</td>
<td><div class="proto"><b>${r.watchlist ? '<span class="watch-dot" title="watchlist"></span>' : ''}${esc(r.name)}</b><span class="sub">${esc(r.category || 'Unclassified')} · ${esc((r.chains || []).slice(0, 2).join(', ') || 'unnamed chain')}${(r.chains || []).length > 2 ? ' +' + ((r.chains || []).length - 2) : ''}</span></div></td>
<td class="mono">${usd(r.tvl_usd)}</td>
<td><div class="value-cell"><div class="bar"><i style="width:${Math.max(3, Math.round(r.implied_value_usd / maxV * 100))}%"></i></div><span class="mono">${usd(r.implied_value_usd)}</span></div></td>
<td>${gradeBadge(g)}</td>
<td class="mono">${pc(r.peer_proxy.value, 1)}</td>
<td class="mono ${f.net >= 0 ? 'pos' : 'neg'}">${money(f.net)}</td>
<td class="mono">${money(f.net_per_hour)}</td>
<td class="mono">${num(f.hours, 1)}h</td>
<td class="mono">≈${money(f.flip_threshold)}/h</td>
<td>${verdictBadge(f.verdict)}</td>
</tr>`;
}).join('');
const table = list.length === 0
? `<div class="empty"><h2>No protocol matches</h2><p>Clear the search or choose another filter.</p></div>`
: `<div class="table-wrap"><table><caption>Default order: conditional market cap V. Select a row for its value waterfall, peers, risk register, farm plan and decision-flip threshold.</caption><thead><tr>
<th><button data-sort="rank">Rank</button></th><th><button data-sort="name">Protocol</button></th><th>TVL</th><th><button data-sort="value">V · conditional mcap</button></th><th>Conf.</th><th title="Peer-recorded share — prevalence proxy, not a launch probability">Proxy p</th><th><button data-sort="net" title="Scenario surplus if reward paid, after active-time cost">Scenario surplus</button></th><th>Scenario surplus / h</th><th><button data-sort="hours">Time</button></th><th><button data-sort="flip">Flip $/h</button></th><th>Verdict</th>
</tr></thead><tbody>${rows}</tbody></table></div>`;
root.innerHTML = `<div class="shell">${masthead('board')}
<section class="hero"><div>
<div class="eyebrow">Pre-token radar / ${D.reconciliation.total} protocols reconciled</div>
<h1>Signal <em>Ledger</em></h1>
<p class="hero-copy">A sealed snapshot, a stated peer model and a costed farm plan for every pre-token protocol. The board ranks by <b>conditional market cap</b>, not FDV and not a launch promise. The watchlist is the floor; the early radar carries every other pre-token protocol the snapshot records.</p>
</div><div class="hero-side">
<span class="small-caps">The board / default V</span>
<div class="kpis">
<div class="kpi"><div class="kpi-label">Watchlist covered</div><div class="kpi-value">${D.reconciliation.watchlist}/${D.reconciliation.watchlist}</div><div class="kpi-sub">${D.rows.filter((r) => r.watchlist).length} on the floor</div></div>
<div class="kpi"><div class="kpi-label">Pre-token rows</div><div class="kpi-value">${D.rows.length}</div><div class="kpi-sub">${D.rows.filter((r) => !r.watchlist).length} below or outside the floor</div></div>
<div class="kpi"><div class="kpi-label">Reconciled</div><div class="kpi-value">${D.reconciliation.total}</div><div class="kpi-sub">${D.recorded.length} recorded · ${D.excluded.length} excluded</div></div>
<div class="kpi"><div class="kpi-label">FARM / MONITOR / SKIP</div><div class="kpi-value">${c.verdicts.FARM}/${c.verdicts.MONITOR}/${c.verdicts.SKIP}</div><div class="kpi-sub">${c.high} confidence A/B</div></div>
<div class="kpi"><div class="kpi-label">Median FARM scenario surplus</div><div class="kpi-value">${money(c.farmNet)}</div><div class="kpi-sub">${state.mode} case · after time at $${D.assumptions.wage_usd_hour[state.mode]}/h</div></div>
<div class="kpi"><div class="kpi-label">Peer band</div><div class="kpi-value">×${D.band.low.toFixed(2)}–×${D.band.high.toFixed(2)}</div><div class="kpi-sub">central 50% · n=${D.band.n}</div></div>
</div>
</div></section>
${integrity()}
<div class="controls">
<div class="field"><label for="q">Search</label><input id="q" type="search" placeholder="name, category or chain" value="${esc(state.q)}"></div>
<div class="field"><label for="category">Category</label><select id="category"><option value="">All categories</option>${cats.map((x) => `<option value="${esc(x)}" ${state.category === x ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select></div>
<div class="field"><label for="chain">Chain</label><select id="chain"><option value="">All chains</option>${chains.map((x) => `<option value="${esc(x)}" ${state.chain === x ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select></div>
<div class="field"><label for="confidence">Confidence</label><select id="confidence"><option value="">A–D</option>${['A', 'B', 'C', 'D'].map((x) => `<option value="${x}" ${state.confidence === x ? 'selected' : ''}>${x} or better</option>`).join('')}</select></div>
<div class="field"><label for="verdict">Verdict</label><select id="verdict"><option value="">All</option>${['FARM', 'MONITOR', 'SKIP'].map((x) => `<option value="${x}" ${state.verdict === x ? 'selected' : ''}>${x}</option>`).join('')}</select></div>
<div class="field"><label for="mode">Case</label><select id="mode">${['conservative', 'base', 'aggressive'].map((x) => `<option value="${x}" ${state.mode === x ? 'selected' : ''}>${x}</option>`).join('')}</select></div>
<button class="toggle" data-action="reset">Reset</button>
<button class="toggle" data-action="priority" aria-pressed="${state.priority}">${state.priority ? 'V × proxy order' : 'V order'}</button>
<span class="result-count">${list.length} / ${D.rows.length} rows</span>
</div>
<section class="board">${table}<div class="board-foot"><span>V = TVL × peer mcap/TVL × growth × maturity × category. Proxy p is prevalence, not launch probability.</span><span>${list.length} rows · ranked by ${state.priority ? 'V × proxy' : 'conditional value V'}</span></div><p class="table-note">Conditional market cap is the entry’s own estimate from the sealed snapshot. It is not FDV: the snapshot carries mcap_usd, not diluted supply. Farm scenario surplus is conditional on a reward being paid and on eligibility; launch probability, payout and allocation are not estimated. Principal loss, taxes and unknown allocation are omitted.</p></section>
<footer class="footer"><span>01 / OBSERVE · 02 / WEIGH · 03 / PLAN</span><span>Snapshot <b>${esc(D.snapshot_sha256.slice(0, 12))}</b> · ${esc(D.source.split(' fetched')[0])}</span><span><b>No network requests</b></span></footer>
</div>`;
bindBoard();
}
function bindBoard() {
const on = (id, ev, fn) => { const el = $(id); if (el) el.addEventListener(ev, fn); };
on('q', 'input', (e) => { state.q = e.target.value; writeHash(); render(); });
on('category', 'change', (e) => { state.category = e.target.value; writeHash(); render(); });
on('chain', 'change', (e) => { state.chain = e.target.value; writeHash(); render(); });
on('confidence', 'change', (e) => { state.confidence = e.target.value; writeHash(); render(); });
on('verdict', 'change', (e) => { state.verdict = e.target.value; writeHash(); render(); });
on('mode', 'change', (e) => { state.mode = e.target.value; writeHash(); render(); });
}
function kv(label, value) { return `<div><span>${label}</span><b>${value}</b></div>`; }
function rows(list) { return list.map((x) => `<tr>${x.map((v) => `<td>${v}</td>`).join('')}</tr>`).join(''); }
function renderDetail(slug) {
const r = D.rows.find((x) => x.slug === slug) || D.rows[0];
if (!r) { renderBoard(); return; }
const f = E.farmFrom(r, 'base');
const down = E.farmFrom(r, 'conservative'), up = E.farmFrom(r, 'aggressive');
const low = r.implied_value_usd * r.model.band_low, high = r.implied_value_usd * r.model.band_high;
const flip = f.flip_threshold;
const belowFlip = Math.max(0, flip - 0.02), aboveFlip = flip + 0.02;
const wages = [...new Set([0, 15, 25, 50, belowFlip, flip, aboveFlip])].sort((a, b) => a - b);
const sens = wages.map((w) => {
const net = f.surplus - w * f.hours;
const v = net > 1e-9 && (r.confidence.grade === 'A' || r.confidence.grade === 'B') ? 'FARM' : net > 1e-9 ? 'MONITOR' : 'SKIP';
return `<tr class="${Math.abs(w - flip) < 0.005 ? 'flip-row' : ''}"><td class="mono">$${w.toFixed(2)}/h</td><td class="mono ${net >= 0 ? 'pos' : 'neg'}">${money(net)}</td><td>${verdictBadge(v)}</td></tr>`;
}).join('');
const caseName = { conservative: 'Downside', base: 'Base', aggressive: 'Upside' };
const scenarios = ['conservative', 'base', 'aggressive'].map((m) => {
const s = E.farmFrom(r, m);
return `<tr><td><b>${caseName[m]}</b> <span class="muted">${m}</span></td><td class="mono">${pc(s.allocation, 0)}</td><td class="mono">${pc(s.competing_pct, 1)}</td><td class="mono">$${s.wage_usd_hour}/h</td><td class="mono">${money(s.net)}</td><td class="mono">≈${money(s.flip_threshold)}/h</td><td>${verdictBadge(s.verdict)}</td></tr>`;
}).join('');
const peers = r.peers.map((p) => `<tr><td title="${esc(p.name)}">${esc(p.name)}</td><td class="mono">${usd(p.tvl_usd)}</td><td class="mono">${usd(p.mcap_usd)}</td><td class="mono">${num(p.multiple, 3)}</td></tr>`).join('');
const risk = r.risk.map((x) => `<tr><td><b>${esc(x.axis)}</b></td><td>${riskBadge(x.level)}</td><td>${esc(x.reason)}</td></tr>`).join('');
const steps = r.farm_steps.map((s) => `<li>${esc(s)}</li>`).join('');
const reasons = r.confidence.reasons.map((x) => `<li>${esc(x)}</li>`).join('');
const recompute = Math.abs(f.net - r.farm.net) < 0.01 && E.valueFrom(r) === r.implied_value_usd;
root.innerHTML = `<div class="shell">${masthead('board')}
<div class="detail-head"><div><button class="back" data-action="back">← Board</button><div class="eyebrow" style="margin-top:10px">Rank ${r.rank} / ${D.rows.length} · ${r.watchlist ? 'watchlist' : 'early radar'}</div><h1>${esc(r.name)}</h1><div class="sub">${esc(r.category || 'Unclassified')} · ${esc((r.chains || []).join(', ') || 'unnamed chain')} · ${gradeBadge(r.confidence.grade)} ${r.confidence.grade === 'A' ? 'high confidence' : r.confidence.grade === 'B' ? 'usable confidence' : 'thin evidence'}</div></div><div style="text-align:right"><div class="small-caps">conditional market cap</div><div class="big-value">${usd(r.implied_value_usd)}</div><div class="range">${usd(low)} – ${usd(high)} central 50% band</div></div></div>
<div class="detail-grid">
<div>
<section class="card"><span class="small-caps">Value waterfall / snapshot only</span><h2>${usd(r.implied_value_usd)}</h2><p>Conditional market cap, not FDV. The selected peer multiple is the winsorized median of recorded peers’ mcap/TVL.</p>
<div class="waterfall">
<div><span>TVL</span><b>${usd(r.tvl_usd)}</b></div>
<div><span>× peer mcap/TVL (${esc(r.model.peer_source)}, n=${r.model.peer_count})</span><b>×${num(r.model.peer_multiple, 4)}</b></div>
<div><span>× growth adjustment</span><b>×${num(r.model.growth_adj, 4)}</b></div>
<div><span>× maturity adjustment (${age(r.age_days)})</span><b>×${num(r.model.maturity_adj, 4)}</b></div>
<div><span>× category momentum</span><b>×${num(r.model.category_adj, 4)}</b></div>
<div class="total"><span>Conditional market cap V</span><b>${usd(r.implied_value_usd)}</b></div>
</div>
<code class="formula">V = ${usd(r.tvl_usd)} × ${num(r.model.peer_multiple, 4)} × ${num(r.model.growth_adj, 4)} × ${num(r.model.maturity_adj, 4)} × ${num(r.model.category_adj, 4)}</code>
<div class="note">Peer-recorded share <b>${pc(r.peer_proxy.value, 1)}</b> (${r.peer_proxy.recorded}/${r.peer_proxy.total}, ${esc(r.peer_proxy.source)}). This is a <b>prevalence proxy</b>, not a launch probability; the board does not rank by it.</div>
</section>
<section class="card"><span class="small-caps">Why this row qualifies</span><h3>Eligibility proof</h3>
<div class="elig-grid">
<div><span>Recorded mcap_usd</span><b>${r.eligibility.snapshot_fields.mcap_usd == null ? 'null' : esc(r.eligibility.snapshot_fields.mcap_usd)}</b></div>
<div><span>CoinGecko id</span><b>${r.eligibility.snapshot_fields.gecko_id == null ? 'null' : esc(r.eligibility.snapshot_fields.gecko_id)}</b></div>
<div><span>Symbol</span><b>${r.eligibility.snapshot_fields.symbol == null ? 'null' : esc(r.eligibility.snapshot_fields.symbol)}</b></div>
<div><span>Watchlist</span><b>${r.eligibility.watchlist ? 'yes' : 'no — extended radar'}</b></div>
<div><span>Records no token</span><b>${r.eligibility.records_no_token ? 'yes' : 'no'}</b></div>
</div>
<p class="note">${esc(r.eligibility.product_rule)} ${esc(r.eligibility.note)}</p>
</section>
<section class="card"><span class="small-caps">Confidence ${r.confidence.grade}</span><h3>Reasons</h3><ul class="steps">${reasons}</ul></section>
</div>
<div>
<section class="card"><span class="small-caps">Comparable protocols / ${esc(r.model.peer_source)}</span><h3>Peer set</h3><table class="peer-table"><thead><tr><th>Peer</th><th>TVL</th><th>Mcap</th><th>Mcap/TVL</th></tr></thead><tbody>${peers}</tbody></table><p class="note">Showing ${r.peers.length} of ${r.model.peer_count} peers from the ${esc(r.model.peer_source)}. Peer multiple is winsorized 5th–95th and capped at 5.0× so one outlier cannot set the row.</p></section>
<section class="card"><span class="small-caps">Risk register</span><h3>What can go wrong</h3><table class="risk-table"><thead><tr><th>Axis</th><th>Level</th><th>Reason</th></tr></thead><tbody>${risk}</tbody></table></section>
<section class="card"><span class="small-caps">Farm plan / ${f.hours.toFixed(1)} active hours</span><h3>Eight concrete steps</h3><ol class="steps">${steps}</ol></section>
</div>
<div>
<section class="card"><span class="small-caps">Scenario economics / base case</span><h3>${verdictBadge(f.verdict)} ${money(f.net)} scenario surplus if reward paid</h3>
<div class="kv">
${kv('Scenario gross reward', money(f.gross))}
${kv('Gas · all ' + (2 + f.activity_weeks) + ' scheduled phases', money(f.gas))}
${kv('Bridge', money(f.bridge))}
${kv('Sunk / account cost', money(f.sunk))}
${kv('Cash cost', money(f.cash))}
${kv('Locked capital', money(D.assumptions.deployed_capital_usd) + ' / ' + f.hold_days + ' days')}
${kv('Capital opportunity (4.5% on $1,000 / 90d)', money(f.capital_opportunity))}
${kv('Scenario surplus before time', money(f.surplus))}
${kv('Active hours', f.hours.toFixed(1) + ' h')}
${kv('Time value at $' + f.wage_usd_hour + '/h', money(f.wage_usd_hour * f.hours))}
${kv('Scenario surplus if reward paid', money(f.net))}
${kv('Scenario surplus / active hour', money(f.net_per_hour))}
${kv('Scenario surplus / $1,000', money(f.net_per_1000))}
${kv('Farmer share of scenario pool', pc(f.farmer_share, 4))}
</div>
<p class="note">Gas: entry ${money(f.gas_entry)} + ${f.activity_weeks} weekly × ${money(f.gas_weekly)} (${money(f.gas_activity)}) + exit ${money(f.gas_exit)} = ${money(f.gas)}, the same schedule as the steps. Gross = V × ${pc(f.allocation, 0)} allocation × ${pc(f.farmer_share, 4)} farmer share; conditional on a reward being paid. Launch probability, eligibility, payout, principal loss and taxes are not estimated.</p>
<div class="range-line"><span>Scenario surplus range</span> downside <b>${money(down.net)}</b> · base <b>${money(f.net)}</b> · upside <b>${money(up.net)}</b></div>
</section>
<div class="callout"><span class="small-caps">Decision-flip threshold / the board's Flip $/h column</span><div class="flip">≈ ${money(flip)}/h</div><p>Break-even shown to two decimals (unrounded ${flip.toFixed(6)}/h). At exactly break-even, scenario surplus after time is $0.00 and the verdict is <b>SKIP</b> because the rule requires surplus > 0. Below it stays <b>FARM</b>; above it is <b>SKIP</b>. Examples: $${belowFlip.toFixed(2)}/h → <b>FARM</b>; $${aboveFlip.toFixed(2)}/h → <b>SKIP</b>.</p><code class="formula">flip = (gross − cash − capital opportunity) / hours<br>= (${money(f.gross)} − ${money(f.cash)} − ${money(f.capital_opportunity)}) / ${f.hours.toFixed(1)}<br>= ${money(f.surplus)} / ${f.hours.toFixed(1)} = ${money(flip)}/h</code>
<table class="sensitivity"><thead><tr><th>Time value</th><th>Scenario surplus</th><th>Verdict</th></tr></thead><tbody>${sens}</tbody></table>
</div>
<section class="card"><span class="small-caps">Decision frontier / three cases</span><h3>Conservative, base, aggressive</h3><table class="scenarios"><thead><tr><th>Case</th><th>Alloc.</th><th>Comp.</th><th>Time</th><th>Scenario surplus</th><th>Flip</th><th>Verdict</th></tr></thead><tbody>${scenarios}</tbody></table><p class="note">Cases change stated allocation, competing share and time value. Scenarios, not confidence intervals. The base case is the board's default.</p></section>
<p class="note">Recomputed from the row and the shared engine: ${recompute ? 'matches board.json and data.js' : 'does not match — inspect the data'}. ${r.peers.length} peers shown; ${r.confidence.grade} confidence.</p>
</div>
</div>
<footer class="footer"><span>Signal Ledger · ${esc(r.slug)}</span><span>Snapshot <b>${esc(D.snapshot_sha256.slice(0, 12))}</b></span><span><b>No network requests</b></span></footer>
</div>`;
}
function frontierRows() {
const f = state.frontier;
return D.rows.filter((r) => {
const farm = E.farmFrom(r, state.mode);
if (f.verdict !== 'ALL' && farm.verdict !== f.verdict) return false;
if (f.confidence && gradeRank[r.confidence.grade] < gradeRank[f.confidence]) return false;
if (farm.net < f.net) return false;
if (farm.hours > f.hours) return false;
if (f.category && (r.category || 'Unclassified') !== f.category) return false;
return true;
}).sort((a, b) => E.farmFrom(b, state.mode).net - E.farmFrom(a, state.mode).net);
}
function scatter(rows) {
const W = 660, H = 430, pad = 38;
if (!rows.length) return `<div class="empty"><h2>No rows match</h2><p>Relax a filter to see the frontier.</p></div>`;
const xs = rows.map((r) => E.farmFrom(r, state.mode).hours);
const ys = rows.map((r) => E.farmFrom(r, state.mode).net);
const x0 = Math.max(1.8, Math.min(...xs) - 0.2), x1 = Math.max(3.2, Math.max(...xs) + 0.2);
const y0 = Math.min(0, Math.min(...ys) * 1.05), y1 = Math.max(100, Math.max(...ys) * 1.05);
const sx = (x) => pad + (x - x0) / (x1 - x0) * (W - pad - 12);
const sy = (y) => H - pad - (y - y0) / (y1 - y0) * (H - pad - 16);
const colors = { A: '#0d6b51', B: '#2d5d72', C: '#9a7628', D: '#a84f2a' };
const riskStroke = (r) => { const s = (r.risk.find((x) => x.axis.indexOf('Sybil') >= 0) || {}).level; return s === 'High' ? '#a84f2a' : s === 'Medium' ? '#9a7628' : '#0d6b51'; };
const maxV = Math.max(...rows.map((r) => r.implied_value_usd));
const dots = rows.map((r) => {
const f = E.farmFrom(r, state.mode);
const rad = 3 + 6 * Math.sqrt(r.implied_value_usd / maxV);
return `<circle class="dot" cx="${sx(f.hours).toFixed(1)}" cy="${sy(f.net).toFixed(1)}" r="${rad.toFixed(1)}" fill="${colors[r.confidence.grade] || '#6b7770'}" stroke="${riskStroke(r)}" stroke-width="1.4"><title>${esc(r.name)} · ${esc(r.category || 'Unclassified')} · ${usd(r.implied_value_usd)} · ${money(f.net)} scenario surplus · ${f.hours}h · flip ≈${money(f.flip_threshold)}/h</title></circle>`;
}).join('');
const top = rows.slice().sort((a, b) => E.farmFrom(b, state.mode).net - E.farmFrom(a, state.mode).net).slice(0, 3);
const labels = top.map((r, i) => { const f = E.farmFrom(r, state.mode); const x = sx(f.hours), y = sy(f.net); return `<text class="label" x="${Math.min(W - 170, x + 8)}" y="${Math.max(14, y - 7 - i * 9)}">${esc(r.name.slice(0, 16))} · ${esc(String(r.category || 'Unclassified').slice(0, 12))}</text>`; }).join('');
const grid = [0.25, 0.5, 0.75].map((t) => `<line class="grid" x1="${pad}" x2="${W - 12}" y1="${(pad + t * (H - pad * 2)).toFixed(1)}" y2="${(pad + t * (H - pad * 2)).toFixed(1)}"/>`).join('');
return `<svg class="scatter" viewBox="0 0 ${W} ${H}" role="img" aria-label="Frontier scatter: active hours against scenario surplus">
<rect x="${sx(2)}" y="${sy(y1)}" width="${Math.max(0, sx(3) - sx(2))}" height="${Math.max(0, sy(250) - sy(y1))}" class="quad"/>
<text x="${sx(2) + 5}" y="${sy(y1) + 13}" fill="#0d6b51">HIGH SURPLUS / LOW TIME</text>
${grid}
<line class="axis" x1="${pad}" x2="${W - 12}" y1="${sy(0)}" y2="${sy(0)}"/>
<line class="axis" x1="${pad}" x2="${pad}" y1="${pad}" y2="${H - pad}"/>
<text class="axis-label" x="${pad - 5}" y="${pad - 8}">scenario surplus</text>
<text class="axis-label" x="${W - 12}" y="${H - 14}" text-anchor="end">active hours</text>
<text x="${pad}" y="${H - 14}">${x0.toFixed(1)}h</text><text x="${W - 44}" y="${H - 14}">${x1.toFixed(1)}h</text>
<text x="${pad - 7}" y="${sy(y0)}">${usd(y0)}</text><text x="${pad - 7}" y="${sy(y1) + 9}">${usd(y1)}</text>
${dots}${labels}
</svg>`;
}
function renderFrontier() {
const rows = frontierRows();
const f = state.frontier;
const cats = [...new Set(D.rows.map((r) => r.category || 'Unclassified'))].sort();
const list = rows.map((r) => {
const s = E.farmFrom(r, state.mode);
return `<tr data-slug="${esc(r.slug)}"><td class="rank">${r.rank}</td><td><div class="proto"><b>${esc(r.name)}</b><span class="sub">${esc(r.category || 'Unclassified')}</span></div></td><td class="mono">${usd(r.implied_value_usd)}</td><td>${gradeBadge(r.confidence.grade)}</td><td class="mono ${s.net >= 0 ? 'pos' : 'neg'}">${money(s.net)}</td><td class="mono">${money(s.net_per_hour)}</td><td class="mono">${num(s.hours, 1)}h</td><td class="mono">≈${money(s.flip_threshold)}/h</td><td>${verdictBadge(s.verdict)}</td></tr>`;
}).join('');
root.innerHTML = `<div class="shell">${masthead('frontier')}
<div class="frontier-head"><div><div class="eyebrow">Decision frontier / the filter must return real rows</div><h1>High value, low time.</h1><p class="hero-copy">Only rows with a documented base-case farm, confidence B or better, scenario surplus of at least $250 and at most three active hours. The scatter shades the recommended quadrant; the table is the same rows.</p></div>
<div class="frontier-filters">
<div class="field"><label for="fverdict">Verdict</label><select id="fverdict">${['FARM', 'MONITOR', 'SKIP', 'ALL'].map((x) => `<option value="${x}" ${f.verdict === x ? 'selected' : ''}>${x}</option>`).join('')}</select></div>
<div class="field"><label for="fconfidence">Confidence ≥</label><select id="fconfidence">${['A', 'B', 'C', 'D'].map((x) => `<option value="${x}" ${f.confidence === x ? 'selected' : ''}>${x}</option>`).join('')}</select></div>
<div class="field"><label for="fnet">Scenario surplus ≥ $</label><input id="fnet" type="number" min="0" step="50" value="${f.net}"></div>
<div class="field"><label for="fhours">Hours ≤</label><input id="fhours" type="number" min="0" step="0.1" value="${f.hours}"></div>
<div class="field"><label for="fcat">Category</label><select id="fcat"><option value="">All</option>${cats.map((x) => `<option value="${esc(x)}" ${f.category === x ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select></div>
</div>
</div>
<div class="frontier-summary"><span class="pill"><b>${rows.length}</b> rows match</span><span class="pill">median scenario surplus <b>${money(median(rows.map((r) => E.farmFrom(r, state.mode).net)))}</b></span><span class="pill">median flip <b>≈${money(median(rows.map((r) => E.farmFrom(r, state.mode).flip_threshold)))}/h</b></span><span class="pill">total V <b>${usd(rows.reduce((a, r) => a + r.implied_value_usd, 0))}</b></span><span class="pill">filter <b>${f.verdict} · ≥${f.confidence} · ≥$${f.net} · ≤${f.hours}h</b></span></div>
<div class="frontier-grid">
<section class="scatter-card">${scatter(rows)}<div class="legend"><span><i style="background:#0d6b51"></i>A</span><span><i style="background:#2d5d72"></i>B</span><span><i style="background:#9a7628"></i>C</span><span><i style="background:#a84f2a"></i>D</span><span>border = sybil/eligibility: green low, gold medium, rust high</span></div><p class="note">Bubble area is conditional market cap V. The shaded corner is at most three active hours and at least $250 scenario surplus if the reward is paid.</p></section>
<section class="board">${rows.length ? `<div class="table-wrap"><table><caption>Same filter, sorted by scenario surplus. Select a row for its full detail.</caption><thead><tr><th>Rank</th><th>Protocol</th><th>V</th><th>Conf.</th><th>Scenario surplus</th><th>Scenario surplus / h</th><th>Time</th><th>Flip $/h</th><th>Verdict</th></tr></thead><tbody>${list}</tbody></table></div>` : `<div class="empty"><h2>No rows match</h2><p>Relax the filter or choose another category.</p></div>`}<div class="board-foot"><span>Every row is a real snapshot protocol with a costed plan.</span><span>${rows.length} rows</span></div></section>
</div>
<footer class="footer"><span>Frontier is a view, not the board order.</span><span>Board order remains conditional value V.</span><span><b>No network requests</b></span></footer>
</div>`;
['fverdict', 'fconfidence', 'fcat'].forEach((id) => { const el = $(id); if (el) el.addEventListener('change', (e) => { if (id === 'fverdict') state.frontier.verdict = e.target.value; else if (id === 'fconfidence') state.frontier.confidence = e.target.value; else state.frontier.category = e.target.value; writeHash(); render(); }); });
['fnet', 'fhours'].forEach((id) => { const el = $(id); if (el) el.addEventListener('change', (e) => { if (id === 'fnet') state.frontier.net = Number(e.target.value) || 0; else state.frontier.hours = Number(e.target.value) || 0; writeHash(); render(); }); });
}
function renderMethod() {
const v = D.metrics.value_split, o = D.metrics.odds_split;
const vrows = v.map((x) => `<tr><td>${esc(x.direction)}</td><td class="mono">${x.n}</td><td class="mono">${x.mae_log.toFixed(3)}</td><td class="mono">${x.median_log_error.toFixed(3)}</td><td class="mono">${pc(x.within_2x, 1)}</td><td class="mono">${x.spearman.toFixed(3)}</td></tr>`).join('');
const orows = o.map((x) => `<tr><td>${esc(x.direction)}</td><td class="mono">${x.n}</td><td class="mono">${x.brier_logistic.toFixed(4)}</td><td class="mono">${x.brier_proxy.toFixed(4)}</td><td class="mono">${x.brier_base.toFixed(4)}</td><td class="mono">${x.auc_logistic.toFixed(3)}</td><td class="mono">${x.auc_proxy.toFixed(3)}</td></tr>`).join('');
const recon = Object.entries(D.reconciliation.by_code).map(([k, n]) => `<tr><td>${esc(k)}</td><td class="mono">${n}</td><td>${esc((D.excluded.find((x) => x.code === k) || D.recorded.find((x) => x.code === k) || {}).reason || 'Token recorded.')}</td></tr>`).join('');
const allEx = [...D.recorded, ...D.excluded].sort((a, b) => (a.slug < b.slug ? -1 : 1));
const exrows = allEx.map((x) => `<tr data-ex="${esc((x.slug + ' ' + x.name + ' ' + x.category + ' ' + x.code).toLowerCase())}"><td>${esc(x.name)}</td><td>${esc(x.category || '—')}</td><td class="mono">${usd(x.tvl_usd)}</td><td>${esc(x.code)}</td><td class="reason">${esc(x.reason)}</td></tr>`).join('');
root.innerHTML = `<div class="shell">${masthead('method')}
<div class="method-head"><div class="eyebrow">Method / label definitions / held-out tests</div><h1>Every number has a rule.</h1><p class="hero-copy">The board is one function of the sealed snapshot. Two held-out splits test the value target and the recorded-token proxy, which is never called a launch probability.</p></div>
<div class="method-grid">
<div>
<section class="method-card"><h2>Conditional market cap</h2>
<p>The snapshot carries <b>mcap_usd</b>, not FDV, and no supply schedule. The value is therefore a conditional market cap:</p>
<code class="formula">V = TVL × peerMultiple × growthAdj × maturityAdj × categoryAdj<br>peerMultiple = winsorized median(peer mcap / peer TVL)<br>growthAdj = clamp(1 + 0.004 × clamp(7d, −60, 80), 0.75, 1.35)<br>maturityAdj = 0.80 + 0.40 × min(age, 1095) / 1095<br>categoryAdj = clamp(1 + 0.006 × (category median 7d − all-peer median), 0.75, 1.25)</code>
<p>Peers are recorded-token protocols in the same category. If fewer than five exist, the model widens to the adjacent category group and says so. The peer multiple is winsorized to the 5th–95th percentile and capped at 5.0×.</p>
<p><b>Band:</b> central 50% leave-one-out peer band ×${D.band.low.toFixed(3)} to ×${D.band.high.toFixed(3)} (n=${D.band.n}); the 10–90% band is ×${D.band.q10.toFixed(3)} to ×${D.band.q90.toFixed(3)}. It is wide because peer mcap/TVL dispersion is genuinely wide.</p>
</section>
<section class="method-card"><h2>Held-out value test</h2>
<p><b>Target:</b> recorded <span class="mono">mcap_usd</span> of snapshot protocols that already carry a token. Each direction fits peer multiples on one split and predicts the other split. The shipped model is then fitted on all peers.</p>
<table class="metric-table"><thead><tr><th>Direction</th><th>n</th><th>MAE log</th><th>Median log</th><th>Within 2×</th><th>Spearman</th></tr></thead><tbody>${vrows}</tbody></table>
<p class="note">${esc(D.metrics.definitions.value_target)} ${esc(D.metrics.definitions.value_metric)}</p>
</section>
<section class="method-card"><h2>Recorded-token proxy</h2>
<p><b>Target:</b> whether the snapshot records a token at all. This is <b>peer-recorded prevalence</b>, not a future launch probability. The table compares a small logistic model, the simple peer-frequency proxy and the base rate on the untouched split.</p>
<table class="metric-table"><thead><tr><th>Direction</th><th>n</th><th>Brier logistic</th><th>Brier proxy</th><th>Brier base</th><th>AUC log.</th><th>AUC proxy</th></tr></thead><tbody>${orows}</tbody></table>
<p class="note">${esc(D.metrics.definitions.odds_target)} ${esc(D.metrics.definitions.odds_metric)}</p>
<div class="honesty"><b>Label discipline.</b> The displayed p is the peer-recorded share. A prevalence proxy: it neither ranks the board nor multiplies the farm scenario surplus. The separate V × proxy order is a clearly labelled priority view.</div>
</section>
<section class="method-card"><h2>Farm arithmetic and the flip</h2>
<p>Capital is $${D.assumptions.deployed_capital_usd}; hold is ${D.assumptions.hold_days} days; the opportunity rate is ${pc(D.assumptions.opportunity_rate, 1)}/year; the base wage is $${D.assumptions.wage_usd_hour.base}/h. Gross reward = V × community allocation × farmer share, where farmer share = capital / (capital + competing % × TVL). Gas is one schedule for all ${2 + D.assumptions.activity_weeks} phases: entry, ${D.assumptions.activity_weeks} weekly actions and exit.</p>
<code class="formula">gas = entry + weekly × ${D.assumptions.activity_weeks} + exit<br>cash = gas + bridge + sunk<br>surplus = gross − cash − capital opportunity<br>scenario surplus after time = surplus − wage × active hours<br>flip = surplus / active hours</code>
<p>The flip is the time value at which scenario surplus after time is exactly zero (net = 0 → SKIP, because the rule requires surplus > 0). The detail view shows the full numbers and a sensitivity table. The three cases change allocation, competing share and wage; they are scenarios, not confidence intervals.</p>
</section>
</div>
<div>
<section class="method-card"><h2>Reconciliation of all ${D.reconciliation.total} protocols</h2>
<table class="recon-table"><thead><tr><th>Bucket</th><th>Count</th><th>Rule</th></tr></thead><tbody>
<tr><td>Pre-token board rows</td><td class="mono">${D.reconciliation.rows}</td><td>No token recorded; not a wrapped, staked, bridged, versioned or exchange product.</td></tr>
<tr><td>Token recorded</td><td class="mono">${D.reconciliation.recorded}</td><td>mcap_usd, gecko_id or symbol present; set aside from the pre-token ranking.</td></tr>
<tr><td>Excluded products</td><td class="mono">${D.reconciliation.excluded}</td><td>Bridge, Canonical Bridge, Liquid Staking, Liquid Restaking, Restaked BTC, CEX, versioned names, wrapped/staked names, exchange-prefixed names.</td></tr>
<tr><td>Watchlist</td><td class="mono">${D.reconciliation.watchlist}</td><td>Every watchlist slug appears on the board; the radar extends beyond the floor.</td></tr>
${recon}
</tbody></table>
<p class="note">The watchlist is a floor, never a ceiling. A protocol that records no token may still have one DefiLlama does not carry; the page says “records no token”, never “has none”.</p>
</section>
<section class="method-card"><h2>Exclusion ledger / all 758 accounted for</h2>
<div class="field"><label for="exq">Filter exclusions</label><input id="exq" type="search" placeholder="name, slug, category or reason"></div>
<div class="exclusions"><table><thead><tr><th>Protocol</th><th>Category</th><th>TVL</th><th>Code</th><th>Reason</th></tr></thead><tbody>${exrows}</tbody></table></div>
<p class="note">${D.recorded.length} token-recorded + ${D.excluded.length} product/versioned/wrapped/exchange = ${D.recorded.length + D.excluded.length}; plus ${D.rows.length} board rows = ${D.reconciliation.total}.</p>
</section>
<section class="method-card"><h2>What remains unproven</h2>
<p>Value is a conditional market-cap estimate from peer mcap/TVL, not an observed FDV. The odds proxy is prevalence, not a launch forecast. Farm economics are scenario arithmetic: eligibility, allocation, competing capital, principal loss, taxes and lockups are assumptions, not observations. The peer band is wide because peer dispersion is wide. Category routes are templates, not per-protocol access manifests. The snapshot is one sealed day; it does not update.</p>
<p class="note">Snapshot provenance: ${esc(D.source)}. SHA-256 <span class="mono">${esc(D.snapshot_sha256)}</span>. The page makes no network requests.</p>
</section>
</div>
</div>
<footer class="footer"><span>Signal Ledger · v2 method</span><span>${D.rows.length} rows · ${D.reconciliation.total} reconciled</span><span><b>No network requests</b></span></footer>
</div>`;
const exq = $('exq');
if (exq) exq.addEventListener('input', (e) => {
const q = e.target.value.trim().toLowerCase();
root.querySelectorAll('[data-ex]').forEach((tr) => { tr.hidden = q.length > 0 && !tr.dataset.ex.includes(q); });
});
}
function render() {
if (state.view === 'detail') renderDetail(state.selected);
else if (state.view === 'frontier') renderFrontier();
else if (state.view === 'method') renderMethod();
else renderBoard();
root.setAttribute('aria-busy', 'false');
}
root.addEventListener('click', (e) => {
const view = e.target.closest('[data-view]');
if (view) {
state.view = view.dataset.view;
if (state.view === 'board') state.selected = '';
writeHash(); render(); window.scrollTo(0, 0); return;
}
const action = e.target.closest('[data-action]');
if (action) {
if (action.dataset.action === 'reset') { state.q = ''; state.category = ''; state.chain = ''; state.confidence = ''; state.verdict = ''; state.mode = 'base'; state.priority = false; state.sort = 'value'; state.dir = -1; writeHash(); render(); }
else if (action.dataset.action === 'priority') { state.priority = !state.priority; state.sort = 'value'; state.dir = -1; writeHash(); render(); }
else if (action.dataset.action === 'back') { state.view = 'board'; state.selected = ''; writeHash(); render(); window.scrollTo(0, 0); }
return;
}
const sort = e.target.closest('[data-sort]');
if (sort) {
const k = sort.dataset.sort;
if (state.sort === k) state.dir = -state.dir;
else { state.sort = k; state.dir = k === 'rank' || k === 'name' ? 1 : -1; }
render(); return;
}
const row = e.target.closest('tr[data-slug]');
if (row) { state.selected = row.dataset.slug; state.view = 'detail'; writeHash(); render(); window.scrollTo(0, 0); }
});
window.addEventListener('hashchange', () => { parseHash(); render(); });
parseHash();
render();
})();