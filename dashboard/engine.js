/* Signal Ledger's shared arithmetic. The page recomputes the board's value and farm numbers from
the snapshot fields and the displayed peer multiple, so the code and the data can be checked against
each other. No fetch, no clock, no randomness. */
(function (host) {
'use strict';
const D = host.SIGNAL_LEDGER;
if (!D) return;
const A = D.assumptions;
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
const round = (x, p) => { const f = Math.pow(10, p || 0); return Math.round(x * f) / f; };
const GAS = {
Ethereum: 8, Solana: 0.02, Base: 0.2, Arbitrum: 0.3, Optimism: 0.3, Polygon: 0.1, BNB: 0.2, BSC: 0.2,
Avalanche: 0.2, Sui: 0.02, 'Hyperliquid L1': 0.02, Monad: 0.02, Ink: 0.02, Plasma: 0.02, Flare: 0.1,
Bitcoin: 2, Ripple: 0.05, Tron: 0.2, Stellar: 0.02, CORE: 0.05, 'Babylon Genesis': 0.2, Algorand: 0.02,
Mezo: 0.1, Noble: 0.1, Pharos: 0.1, 'Plume Mainnet': 0.1, 'Robinhood Chain': 0.1, Arc: 0.1, Bittensor: 0.1,
Katana: 0.03, Unichain: 0.03, Corn: 0.05, BOB: 0.05, Scroll: 0.1, Linea: 0.1, Blast: 0.05, Mantle: 0.03,
Aptos: 0.02, Starknet: 0.05, Sei: 0.03, Celestia: 0.03, TON: 0.05, Near: 0.02, Aurora: 0.02, Moonbeam: 0.05,
Astar: 0.05, Kava: 0.05, Canto: 0.05, Evmos: 0.05, Osmosis: 0.02, Injective: 0.05, dYdX: 0.05, Mode: 0.05,
Manta: 0.05, Cronos: 0.05
};
function valueFrom(row) {
return Math.max(1, Math.round(row.tvl_usd * row.model.peer_multiple * row.model.growth_adj * row.model.maturity_adj * row.model.category_adj));
}
function effortHours(row) {
const c = String(row.category || '').toLowerCase();
let hours = 2.5;
if (['risk curator', 'allocator', 'rwa', 'governance', 'insurance', 'collateral'].some((x) => c.indexOf(x) >= 0)) hours += 0.5;
if (row.chains && row.chains.length > 1) hours += 0.2;
return round(clamp(hours, 2, 5), 1);
}
function farmFrom(row, mode) {
mode = mode || 'base';
const capital = A.deployed_capital_usd;
const allocation = A.allocation[mode];
const competing = A.competing_pct[mode];
const wage = A.wage_usd_hour[mode];
const chain = (row.chains && row.chains[0]) || 'Ethereum';
const perTx = GAS[chain] === undefined ? 0.3 : GAS[chain];
const weeks = A.activity_weeks || 4;
const gasEntry = A.gas_transactions * perTx;
const gasWeekly = A.gas_transactions * perTx;
const gasActivity = gasWeekly * weeks;
const gasExit = A.gas_transactions * perTx;
const gas = gasEntry + gasActivity + gasExit;
const bridge = chain !== 'Ethereum' ? A.bridge_usd : 0;
const cash = gas + bridge + A.sunk_cost_usd;
const capOpp = capital * A.opportunity_rate * A.hold_days / A.day_count_basis;
const hours = effortHours(row);
const share = capital / (capital + competing * row.tvl_usd);
const gross = row.implied_value_usd * allocation * share;
const surplus = gross - cash - capOpp;
const net = surplus - wage * hours;
const verdict = net > 1e-9 && (row.confidence.grade === 'A' || row.confidence.grade === 'B') ? 'FARM' : net > 1e-9 ? 'MONITOR' : 'SKIP';
return {
mode: mode, gross: gross, gas: gas, gas_entry: gasEntry, gas_weekly: gasWeekly, gas_activity: gasActivity,
gas_exit: gasExit, activity_weeks: weeks, bridge: bridge, sunk: A.sunk_cost_usd, cash: cash,
capital_opportunity: capOpp, hours: hours, surplus: surplus, net: net,
net_per_hour: net / hours, net_per_1000: net / (capital / 1000),
flip_threshold: surplus / hours, verdict: verdict, farmer_share: share,
allocation: allocation, competing_pct: competing, wage_usd_hour: wage, hold_days: A.hold_days, chain: chain
};
}
function checks(data) {
const rows = data.rows;
const all = rows.length + data.recorded.length + data.excluded.length;
const recomputed = rows.filter((r) => Math.abs(valueFrom(r) - r.implied_value_usd) <= Math.max(1, r.implied_value_usd * 1e-9)).length;
const ordered = rows.every((r, i) => r.rank === i + 1 && (i === 0 || rows[i - 1].implied_value_usd >= r.implied_value_usd));
const watch = data.reconciliation.watchlist_slugs.filter((slug) => rows.some((r) => r.slug === slug)).length;
const frontier = rows.filter((r) => farmFrom(r, 'base').verdict === 'FARM' && (r.confidence.grade === 'A' || r.confidence.grade === 'B') && farmFrom(r, 'base').net >= 250 && farmFrom(r, 'base').hours <= 3);
return [
{ id: 'population', label: 'Protocols reconciled', value: rows.length + '+' + data.recorded.length + '+' + data.excluded.length + '=' + all, pass: all === data.reconciliation.total },
{ id: 'watchlist', label: 'Watchlist covered', value: watch + '/' + data.reconciliation.watchlist, pass: watch === data.reconciliation.watchlist },
{ id: 'order', label: 'Value order and ranks', value: '1..' + rows.length, pass: ordered },
{ id: 'formula', label: 'Rows recompute', value: recomputed + '/' + rows.length, pass: recomputed === rows.length },
{ id: 'peers', label: 'Detail peers >= 5', value: rows.filter((r) => r.peers.length >= 5).length + '/' + rows.length, pass: rows.every((r) => r.peers.length >= 5) },
{ id: 'frontier', label: 'Frontier has results', value: frontier.length + ' rows', pass: frontier.length > 0 }
];
}
host.SignalEngine = {
valueFrom: valueFrom,
farmFrom: farmFrom,
effortHours: effortHours,
checks: checks,
gasFor: (chain) => GAS[chain] === undefined ? 0.3 : GAS[chain]
};
})(window);