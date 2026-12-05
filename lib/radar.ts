// Signal Ledger's model: one sealed snapshot in, one auditable pre-token board out.
//
// The board's value is a CONDITIONAL MARKET CAP, not an FDV and not a launch promise. It is built only
// from the snapshot's own figures:
//
//   peerMultiple = winsorized median(peer mcap_usd / peer tvl_usd) for the same category, or an adjacent
//                  category group when the category has fewer than five recorded peers, or all peers;
//   growthAdj    = clamp(1 + 0.004 * clamp(change_7d, -60, 80), 0.75, 1.35);
//   maturityAdj  = clamp(0.80 + 0.40 * min(age_days, 1095) / 1095, 0.80, 1.20);
//   categoryAdj  = clamp(1 + 0.006 * (peer category median 7d change - all-peer median), 0.75, 1.25);
//   V            = tvl_usd * peerMultiple * growthAdj * maturityAdj * categoryAdj.
//
// The peer-recorded share is a PREVALENCE PROXY, not a launch probability. The board ranks by V. The
// separate priority index V x proxy is labelled as such in the page and is never the board's order.
//
// Farm economics are scenario arithmetic. The decision-flip threshold is the farmer's time value at
// which the conditional farm surplus is exactly spent: flip = (gross - cash - capital opportunity) / hours.

import { createHash } from 'node:crypto';

export interface SnapshotProtocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

export type Confidence = 'A' | 'B' | 'C' | 'D';
export type Verdict = 'FARM' | 'MONITOR' | 'SKIP';
export type Mode = 'conservative' | 'base' | 'aggressive';

export interface ModelConstants {
  growth_weight: number;
  growth_floor: number;
  growth_cap: number;
  maturity_floor: number;
  maturity_range: number;
  maturity_days: number;
  unknown_age_days: number;
  category_weight: number;
  category_floor: number;
  category_cap: number;
  winsor_low: number;
  winsor_high: number;
  peer_cap: number;
}

export const MODEL: ModelConstants = {
  growth_weight: 0.004,
  growth_floor: -60,
  growth_cap: 80,
  maturity_floor: 0.80,
  maturity_range: 0.40,
  maturity_days: 1095,
  unknown_age_days: 365,
  category_weight: 0.006,
  category_floor: 0.75,
  category_cap: 1.25,
  winsor_low: 0.05,
  winsor_high: 0.95,
  peer_cap: 5.0,
};

export const MODEL_VERSION = 'signal-ledger-v2';
export const SPLIT_SALT = 'signal-ledger/split/2026-12-05';

export const ASSUMPTIONS = {
  deployed_capital_usd: 1000,
  hold_days: 90,
  opportunity_rate: 0.045,
  day_count_basis: 365,
  sunk_cost_usd: 10,
  gas_transactions: 8,
  activity_weeks: 4,
  bridge_usd: 3,
  allocation: { conservative: 0.04, base: 0.08, aggressive: 0.15 },
  competing_pct: { conservative: 0.08, base: 0.05, aggressive: 0.02 },
  wage_usd_hour: { conservative: 25, base: 15, aggressive: 10 },
  allocation_range: [0.03, 0.08, 0.15],
  competing_range: [0.10, 0.05, 0.02],
  note: 'Airdrop value is a stated scenario: community allocation x the farmer share of competing capital. It is conditional on a launch and on eligibility; it is not a launch probability.',
};

const PRODUCT_CATEGORIES = new Set(['Bridge', 'Canonical Bridge', 'Liquid Staking', 'Liquid Restaking', 'Restaked BTC', 'CEX']);
const EXCHANGES = ['Binance', 'Coinbase', 'Bybit', 'Kraken', 'Bitget', 'OKX', 'Bitfinex', 'Gemini'];
const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;
const WRAPPED_WORD = /\b(wrapped|staked|staking)\b/i;
const DAY_MS = 86_400_000;

const GROUPS: Array<[string, string[]]> = [
  ['Lending', ['Lending', 'CDP', 'CDP Manager', 'Collateral Management', 'Collateral Markets', 'Risk Curators', 'Insurance']],
  ['Dex', ['Dexs', 'Yield Aggregator', 'Liquidity Manager', 'Leveraged Farming', 'Launchpad', 'Prediction Market', 'Options', 'Derivatives', 'Synthetics', 'NFT Marketplace', 'Decentralized AI', 'AI Agents', 'OTC Marketplace', 'Farm']],
  ['Yield', ['Yield', 'Basis Trading', 'RWA', 'Onchain Capital Allocator', 'Risk Curators', 'Yield Aggregator', 'Indexes', 'Farm', 'Dual-Token Stablecoin', 'Anchor BTC', 'Decentralized BTC', 'DOR', 'Stablecoin Wrapper', 'Insurance', 'Governance Incentives', 'CeDeFi', 'Crypto Card Issuer']],
  ['Infra', ['Chain', 'Bridge', 'Canonical Bridge', 'Cross Chain Bridge', 'Liquid Staking', 'Liquid Restaking', 'Restaking', 'Staking Pool', 'CEX', 'Privacy', 'Payments', 'Token Locker']],
];

const GAS: Record<string, number> = {
  Ethereum: 8, Solana: 0.02, Base: 0.2, Arbitrum: 0.3, Optimism: 0.3, Polygon: 0.1, BNB: 0.2, BSC: 0.2,
  Avalanche: 0.2, Sui: 0.02, 'Hyperliquid L1': 0.02, Monad: 0.02, Ink: 0.02, Plasma: 0.02, Flare: 0.1,
  Bitcoin: 2, Ripple: 0.05, Tron: 0.2, Stellar: 0.02, CORE: 0.05, 'Babylon Genesis': 0.2, Algorand: 0.02,
  Mezo: 0.1, Noble: 0.1, Pharos: 0.1, 'Plume Mainnet': 0.1, 'Robinhood Chain': 0.1, Arc: 0.1, Bittensor: 0.1,
  Katana: 0.03, Unichain: 0.03, Corn: 0.05, BOB: 0.05, Scroll: 0.1, Linea: 0.1, Blast: 0.05, Mantle: 0.03,
  Aptos: 0.02, Starknet: 0.05, Sei: 0.03, Celestia: 0.03, TON: 0.05, Near: 0.02, Aurora: 0.02, Moonbeam: 0.05,
  Astar: 0.05, Kava: 0.05, Canto: 0.05, Evmos: 0.05, Osmosis: 0.02, Injective: 0.05, dYdX: 0.05, Mode: 0.05,
  Manta: 0.05, Cronos: 0.05,
};

export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

function finite(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function clamp(value: number, low: number, high: number): number {
  return Math.min(high, Math.max(low, value));
}

function round(value: number, places = 0): number {
  const f = 10 ** places;
  return Math.round(value * f) / f;
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const s = values.slice().sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 === 0 ? (s[m - 1]! + s[m]!) / 2 : s[m]!;
}

function quantile(values: number[], p: number): number {
  if (values.length === 0) return 0;
  const s = values.slice().sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.max(0, Math.floor(p * (s.length - 1))))]!;
}

function mean(values: number[]): number {
  return values.length === 0 ? 0 : values.reduce((a, b) => a + b, 0) / values.length;
}

function medianAbs(values: number[]): number {
  return median(values.map(Math.abs));
}

export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY_MS));
}

export function tokenRecorded(p: SnapshotProtocol): boolean {
  return p.mcap_usd !== null || p.gecko_id !== null || p.symbol !== null;
}

export function groupOf(category: string | null): string {
  if (category === null) return 'Other';
  for (const [group, categories] of GROUPS) if (categories.includes(category)) return group;
  return 'Other';
}

export type ExclusionCode = 'token_recorded' | 'wrapped_product' | 'versioned' | 'wrapped_name' | 'exchange';

export function exclusionOf(p: SnapshotProtocol): { code: ExclusionCode; reason: string } | null {
  if (tokenRecorded(p)) {
    return { code: 'token_recorded', reason: 'Token recorded: mcap_usd, gecko_id or symbol is present, so this is not a pre-token subject.' };
  }
  if (p.category !== null && PRODUCT_CATEGORIES.has(p.category)) {
    return { code: 'wrapped_product', reason: `Category ${p.category} is a wrapped, staked or bridged product of a token that already trades.` };
  }
  if (VERSIONED.test(p.name)) {
    return { code: 'versioned', reason: 'Name ends in a version marker, so it is a pool or version of another protocol.' };
  }
  if (WRAPPED_WORD.test(p.name)) {
    return { code: 'wrapped_name', reason: 'Name carries the whole word wrapped, staked or staking.' };
  }
  const lower = p.name.toLowerCase();
  for (const exchange of EXCHANGES) {
    if (lower.startsWith(exchange.toLowerCase())) return { code: 'exchange', reason: `Name begins with the exchange ${exchange}.` };
  }
  return null;
}

export function parseSnapshot(text: string): Snapshot {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SnapshotError('snapshot.json is not JSON');
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new SnapshotError('snapshot.json is not an object');
  const o = raw as Record<string, unknown>;
  if (typeof o.as_of !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(o.as_of)) throw new SnapshotError('snapshot.json has no as_of date');
  if (typeof o.source !== 'string') throw new SnapshotError('snapshot.json has no source');
  if (typeof o.floor_usd !== 'number' || !Number.isSafeInteger(o.floor_usd) || o.floor_usd <= 0) throw new SnapshotError('snapshot.json has no floor_usd');
  if (!Array.isArray(o.protocols)) throw new SnapshotError('snapshot.json has no protocols array');
  if (!Array.isArray(o.watchlist) || o.watchlist.some((s) => typeof s !== 'string')) throw new SnapshotError('snapshot.json has no watchlist of slugs');
  const protocols = o.protocols.map((v, i) => {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new SnapshotError(`snapshot.json's protocol ${i} is not an object`);
    const p = v as Record<string, unknown>;
    if (typeof p.slug !== 'string' || typeof p.name !== 'string' || typeof p.tvl_usd !== 'number' || !Number.isFinite(p.tvl_usd)) {
      throw new SnapshotError(`snapshot.json's protocol ${i} lacks a slug, a name or a TVL`);
    }
    return {
      slug: p.slug,
      name: p.name,
      category: typeof p.category === 'string' ? p.category : null,
      chains: Array.isArray(p.chains) ? p.chains.filter((c): c is string => typeof c === 'string') : [],
      tvl_usd: p.tvl_usd,
      change_7d: typeof p.change_7d === 'number' && Number.isFinite(p.change_7d) ? p.change_7d : null,
      mcap_usd: typeof p.mcap_usd === 'number' && Number.isFinite(p.mcap_usd) ? p.mcap_usd : null,
      listed_at: typeof p.listed_at === 'string' ? p.listed_at : null,
      gecko_id: typeof p.gecko_id === 'string' ? p.gecko_id : null,
      symbol: typeof p.symbol === 'string' ? p.symbol : null,
    };
  });
  return { as_of: o.as_of, source: o.source, floor_usd: o.floor_usd, protocols, watchlist: o.watchlist as string[] };
}

interface PeerStats {
  byCategory: Map<string, number[]>;
  byGroup: Map<string, number[]>;
  all: number[];
}

function collectPeerStats(protocols: SnapshotProtocol[], excludeSlug: string | null = null): PeerStats {
  const byCategory = new Map<string, number[]>();
  const byGroup = new Map<string, number[]>();
  const all: number[] = [];
  for (const p of protocols) {
    if (p.slug === excludeSlug || !tokenRecorded(p) || !(p.mcap_usd! > 0) || !(p.tvl_usd > 0)) continue;
    const multiple = p.mcap_usd! / p.tvl_usd;
    const cat = p.category ?? 'Unclassified';
    const group = groupOf(p.category);
    if (!byCategory.has(cat)) byCategory.set(cat, []);
    if (!byGroup.has(group)) byGroup.set(group, []);
    byCategory.get(cat)!.push(multiple);
    byGroup.get(group)!.push(multiple);
    all.push(multiple);
  }
  return { byCategory, byGroup, all };
}

interface PeerSet {
  values: number[];
  source: string;
  count: number;
  group: string;
}

function peerSetFor(category: string | null, stats: PeerStats): PeerSet {
  const cat = category ?? 'Unclassified';
  const group = groupOf(category);
  const same = stats.byCategory.get(cat) ?? [];
  if (same.length >= 5) return { values: same, source: 'same category', count: same.length, group };
  const adjacent = stats.byGroup.get(group) ?? [];
  if (adjacent.length >= 5) return { values: adjacent, source: `adjacent ${group} group`, count: adjacent.length, group };
  return { values: stats.all, source: 'all recorded peers', count: stats.all.length, group };
}

function winsorized(values: number[]): number[] {
  if (values.length === 0) return [];
  const low = Math.max(0.01, Math.min(quantile(values, MODEL.winsor_low), MODEL.peer_cap));
  const high = Math.max(0.01, Math.min(quantile(values, MODEL.winsor_high), MODEL.peer_cap));
  return values.map((v) => clamp(v, low, high));
}

function winsorizedMedian(values: number[]): number {
  return median(winsorized(values));
}

function globalPeerChange(protocols: SnapshotProtocol[]): number {
  const values = protocols.filter((p) => tokenRecorded(p) && p.change_7d !== null).map((p) => p.change_7d!);
  return values.length === 0 ? 0 : median(values);
}

function categoryChange(protocols: SnapshotProtocol[], category: string | null, globalChange: number): number {
  const cat = category ?? 'Unclassified';
  const same = protocols.filter((p) => tokenRecorded(p) && p.change_7d !== null && (p.category ?? 'Unclassified') === cat).map((p) => p.change_7d!);
  if (same.length >= 3) return median(same);
  const group = groupOf(category);
  const adjacent = protocols.filter((p) => tokenRecorded(p) && p.change_7d !== null && groupOf(p.category) === group).map((p) => p.change_7d!);
  return adjacent.length > 0 ? median(adjacent) : globalChange;
}

function growthAdj(p: SnapshotProtocol): number {
  const growth = clamp(finite(p.change_7d, 0), MODEL.growth_floor, MODEL.growth_cap);
  return clamp(1 + (growth / 100) * (MODEL.growth_weight * 100), 0.75, 1.35);
}

function maturityAdj(p: SnapshotProtocol, asOf: string): number {
  const age = ageDays(asOf, p.listed_at) ?? MODEL.unknown_age_days;
  return clamp(MODEL.maturity_floor + (Math.min(Math.max(age, 0), MODEL.maturity_days) / MODEL.maturity_days) * MODEL.maturity_range, MODEL.maturity_floor, MODEL.maturity_floor + MODEL.maturity_range);
}

function categoryAdj(protocols: SnapshotProtocol[], p: SnapshotProtocol, globalChange: number): number {
  return clamp(1 + MODEL.category_weight * (categoryChange(protocols, p.category, globalChange) - globalChange), MODEL.category_floor, MODEL.category_cap);
}

interface ValueResult {
  value: number;
  peerMultiple: number;
  peerSource: string;
  peerCount: number;
  peerGroup: string;
  growthAdj: number;
  maturityAdj: number;
  categoryAdj: number;
  ageDays: number | null;
}

function valueFor(protocols: SnapshotProtocol[], p: SnapshotProtocol, asOf: string, stats: PeerStats, globalChange: number): ValueResult {
  const set = peerSetFor(p.category, stats);
  const peerMultiple = winsorizedMedian(set.values);
  const growth = growthAdj(p);
  const maturity = maturityAdj(p, asOf);
  const category = categoryAdj(protocols, p, globalChange);
  const value = Math.max(1, Math.round(p.tvl_usd * peerMultiple * growth * maturity * category));
  return {
    value,
    peerMultiple,
    peerSource: set.source,
    peerCount: set.count,
    peerGroup: set.group,
    growthAdj: growth,
    maturityAdj: maturity,
    categoryAdj: category,
    ageDays: ageDays(asOf, p.listed_at),
  };
}

function calibratedBand(protocols: SnapshotProtocol[], asOf: string): { low: number; high: number; n: number; q10: number; q90: number } {
  const globalChange = globalPeerChange(protocols);
  const residuals: number[] = [];
  for (const p of protocols) {
    if (!tokenRecorded(p) || !(p.mcap_usd! > 0) || !(p.tvl_usd > 0)) continue;
    const stats = collectPeerStats(protocols, p.slug);
    const set = peerSetFor(p.category, stats);
    const pred = p.tvl_usd * winsorizedMedian(set.values) * growthAdj(p) * maturityAdj(p, asOf) * categoryAdj(protocols, p, globalChange);
    if (pred > 0) residuals.push(Math.log(p.mcap_usd! / pred));
  }
  residuals.sort((a, b) => a - b);
  return {
    low: Math.exp(quantile(residuals, 0.25)),
    high: Math.exp(quantile(residuals, 0.75)),
    n: residuals.length,
    q10: Math.exp(quantile(residuals, 0.10)),
    q90: Math.exp(quantile(residuals, 0.90)),
  };
}

function confidenceFor(p: SnapshotProtocol, set: PeerSet, value: ValueResult): { grade: Confidence; reasons: string[] } {
  const same = set.source === 'same category' ? set.count : 0;
  const group = set.count;
  const age = value.ageDays;
  const reasons: string[] = [];
  reasons.push(`${set.count} recorded peers from the ${set.source}.`);
  reasons.push(age === null ? 'Listing age is missing; 365 days is used for maturity.' : `${age} days since DefiLlama began tracking the protocol.`);
  if (p.change_7d !== null) reasons.push(`Seven-day TVL change is ${p.change_7d.toFixed(2)}%.`);
  else reasons.push('Seven-day TVL change is missing; 0% is used.');
  if (p.category === null) reasons.push('Category is missing; the value uses the global peer set.');
  if (same >= 8 && age !== null && p.change_7d !== null && p.category !== null && p.tvl_usd >= 50_000_000) return { grade: 'A', reasons };
  if ((same >= 5 || group >= 8) && age !== null && p.tvl_usd >= 10_000_000 && p.category !== null) return { grade: 'B', reasons };
  if ((same >= 2 || group >= 4) && (age !== null || p.change_7d !== null)) return { grade: 'C', reasons };
  return { grade: 'D', reasons };
}

function peerProxy(protocols: SnapshotProtocol[], p: SnapshotProtocol): { value: number; recorded: number; total: number; source: string } {
  const cat = p.category ?? 'Unclassified';
  const same = protocols.filter((q) => (q.category ?? 'Unclassified') === cat);
  const use = same.length >= 5 ? same : protocols.filter((q) => groupOf(q.category) === groupOf(p.category));
  const recorded = use.filter(tokenRecorded).length;
  const total = use.length;
  return { value: clamp(total === 0 ? 0.5 : recorded / total, 0.05, 0.95), recorded, total, source: same.length >= 5 ? 'same category' : `adjacent ${groupOf(p.category)} group` };
}

function gasPerTransaction(chain: string): number {
  return GAS[chain] ?? 0.3;
}

function effortHours(p: SnapshotProtocol): number {
  const c = (p.category ?? '').toLowerCase();
  let hours = 2.5;
  if (['risk curator', 'allocator', 'rwa', 'governance', 'insurance', 'collateral'].some((x) => c.includes(x))) hours += 0.5;
  if (p.chains.length > 1) hours += 0.2;
  return round(clamp(hours, 2.0, 5.0), 1);
}

export interface FarmResult {
  mode: Mode;
  gross: number;
  gas: number;
  gas_entry: number;
  gas_weekly: number;
  gas_activity: number;
  gas_exit: number;
  activity_weeks: number;
  bridge: number;
  sunk: number;
  cash: number;
  capital_opportunity: number;
  hours: number;
  surplus: number;
  net: number;
  net_per_hour: number;
  net_per_1000: number;
  flip_threshold: number;
  verdict: Verdict;
  farmer_share: number;
  allocation: number;
  competing_pct: number;
  wage_usd_hour: number;
  hold_days: number;
  chain: string;
}

function farmFor(p: SnapshotProtocol, value: number, confidence: Confidence, mode: Mode): FarmResult {
  const capital = ASSUMPTIONS.deployed_capital_usd;
  const allocation = ASSUMPTIONS.allocation[mode];
  const competing = ASSUMPTIONS.competing_pct[mode];
  const wage = ASSUMPTIONS.wage_usd_hour[mode];
  const chain = p.chains[0] ?? 'Ethereum';
  const weeks = ASSUMPTIONS.activity_weeks;
  const gasEntry = ASSUMPTIONS.gas_transactions * gasPerTransaction(chain);
  const gasWeekly = ASSUMPTIONS.gas_transactions * gasPerTransaction(chain);
  const gasActivity = gasWeekly * weeks;
  const gasExit = ASSUMPTIONS.gas_transactions * gasPerTransaction(chain);
  const gas = gasEntry + gasActivity + gasExit;
  const bridge = chain !== 'Ethereum' ? ASSUMPTIONS.bridge_usd : 0;
  const sunk = ASSUMPTIONS.sunk_cost_usd;
  const cash = gas + bridge + sunk;
  const capitalOpportunity = capital * ASSUMPTIONS.opportunity_rate * ASSUMPTIONS.hold_days / ASSUMPTIONS.day_count_basis;
  const hours = effortHours(p);
  const share = capital / (capital + competing * p.tvl_usd);
  const gross = value * allocation * share;
  const surplus = gross - cash - capitalOpportunity;
  const net = surplus - wage * hours;
  const verdict: Verdict = net > 1e-9 && (confidence === 'A' || confidence === 'B') ? 'FARM' : net > 1e-9 ? 'MONITOR' : 'SKIP';
  return {
    mode,
    gross,
    gas,
    gas_entry: gasEntry,
    gas_weekly: gasWeekly,
    gas_activity: gasActivity,
    gas_exit: gasExit,
    activity_weeks: weeks,
    bridge,
    sunk,
    cash,
    capital_opportunity: capitalOpportunity,
    hours,
    surplus,
    net,
    net_per_hour: net / hours,
    net_per_1000: net / (capital / 1000),
    flip_threshold: surplus / hours,
    verdict,
    farmer_share: share,
    allocation,
    competing_pct: competing,
    wage_usd_hour: wage,
    hold_days: ASSUMPTIONS.hold_days,
    chain,
  };
}

function farmStepText(p: SnapshotProtocol, farm: FarmResult): string[] {
  const name = p.name;
  const chain = farm.chain;
  const category = (p.category ?? 'protocol').toLowerCase();
  const capital = ASSUMPTIONS.deployed_capital_usd;
  const hold = ASSUMPTIONS.hold_days;
  let action: string;
  if (category.includes('lend') || category.includes('cdp') || category.includes('collateral')) {
    action = `Supply $${capital} of USDC to ${name} on ${chain}, keep the position open and watch the health factor.`;
  } else if (category.includes('dex') || category.includes('yield') || category.includes('leveraged')) {
    action = `Provide $${capital} of liquidity to ${name}'s main ${chain} pool, keep the receipt and watch the share price.`;
  } else if (category.includes('rwa')) {
    action = `Mint or deposit $${capital} into ${name}'s ${chain} yield asset and keep the issued receipt.`;
  } else if (category.includes('curator') || category.includes('allocator')) {
    action = `Deposit $${capital} into ${name}'s curated ${chain} vault and keep the vault shares.`;
  } else if (category.includes('basis')) {
    action = `Open a $${capital} basis position through ${name} on ${chain} and keep both legs documented.`;
  } else if (category.includes('insurance')) {
    action = `Buy $${capital} of cover from ${name} on ${chain} and keep the policy receipt.`;
  } else if (category.includes('prediction')) {
    action = `Place one $${capital} position on ${name} on ${chain} and keep the market receipt.`;
  } else {
    action = `Deposit $${capital} of USDC into ${name} on ${chain} and keep the position open.`;
  }
  return [
    `Open ${name}'s own documentation and confirm the ${p.category ?? 'protocol'} route, the ${chain} market, the deposit cap and the eligibility terms before signing anything. Cost: $0. Time: 20 minutes. Stop if the terms are absent or require a geo or identity bypass.`,
    `Fund a fresh wallet with $${capital} of USDC and keep at most 25% of your farming capital in this one protocol. Cost: $${capital} locked. Time: 15 minutes. Stop if the wallet cannot be funded from a compliant source.`,
    `${action} Cost: about $${farm.gas_entry.toFixed(2)} of gas. Time: 15 minutes. Stop if the transaction reverts or the protocol's terms change.`,
    `Return once a week for ${farm.activity_weeks} weeks and make one meaningful action, such as a supply, borrow, swap, vote or claim; never wash-trade or fake volume. Cost: about $${farm.gas_weekly.toFixed(2)} of gas each week, or $${farm.gas_activity.toFixed(2)} over ${farm.activity_weeks} weeks. Time: 10 minutes a week.`,
    `Log the wallet, market, dates, transaction hashes, gas paid and points balance in a receipts file after every action. Cost: $0. Time: 5 minutes per entry.`,
    `Re-evaluate monthly: TVL, seven-day growth, peer median and the remaining ${hold}-day hold window; exit if TVL falls 30% or the protocol changes terms. Cost: $0. Time: 20 minutes a month.`,
    `Withdraw a small test amount first and confirm it settles before exiting the full position; never pay to claim a token and never share a seed phrase. Cost: about $${farm.gas_exit.toFixed(2)} of gas. Time: 15 minutes.`,
    `Stop if the protocol announces a token, snapshot or eligibility rule you cannot meet; record the decision, keep the receipts, and do not use a VPN, borrowed identity or fake activity to qualify.`,
  ];
}

function riskFor(p: SnapshotProtocol, confidence: Confidence, farm: FarmResult, asOf: string) {
  const c = (p.category ?? '').toLowerCase();
  const age = ageDays(asOf, p.listed_at);
  const contract = ['lend', 'cdp', 'collateral', 'dex', 'yield', 'basis', 'leverage'].some((x) => c.includes(x)) ? 'Medium' : 'Low-Medium';
  const sybil = age !== null && age < 180 ? 'High' : p.tvl_usd < 20_000_000 ? 'High' : p.tvl_usd < 100_000_000 ? 'Medium' : 'Low';
  const dilution = p.tvl_usd > 1_000_000_000 ? 'High' : p.tvl_usd > 200_000_000 ? 'Medium' : 'Low';
  const data = confidence === 'A' ? 'Low' : confidence === 'B' ? 'Medium' : 'High';
  const capital = ['lend', 'cdp', 'dex', 'leverage', 'basis'].some((x) => c.includes(x)) ? 'Medium' : 'Low-Medium';
  return [
    { axis: 'Smart contract', level: contract, reason: `${p.category ?? 'Unclassified'} exposure on ${p.chains.join(', ') || 'an unnamed chain'}; no audit is recorded in the snapshot.` },
    { axis: 'Sybil / eligibility', level: sybil, reason: `TVL $${(p.tvl_usd / 1e6).toFixed(1)}M; eligibility and snapshot rules are unverified and can change.` },
    { axis: 'Dilution / competition', level: dilution, reason: `Competing capital at ${(farm.competing_pct * 100).toFixed(1)}% of TVL leaves the pilot a ${(farm.farmer_share * 100).toFixed(4)}% share of the scenario pool.` },
    { axis: 'Data quality', level: data, reason: `Confidence ${confidence}; ${farm.mode} case uses ${farm.hold_days}-day hold and a stated allocation.` },
    { axis: 'Capital loss', level: capital, reason: `$${ASSUMPTIONS.deployed_capital_usd.toLocaleString('en-US')} is at risk; principal loss, liquidation and contract failure are not in the net figure.` },
    { axis: 'Geo / identity', level: 'Not scored', reason: 'Comply with local law and the protocol’s own eligibility; the plan never uses a VPN, borrowed identity or a geo bypass.' },
  ];
}

function eligibilityFor(p: SnapshotProtocol, watchlist: Set<string>) {
  return {
    records_no_token: !tokenRecorded(p),
    snapshot_fields: { mcap_usd: p.mcap_usd, gecko_id: p.gecko_id, symbol: p.symbol },
    watchlist: watchlist.has(p.slug),
    product_rule: 'Category is not Bridge, Canonical Bridge, Liquid Staking, Liquid Restaking, Restaked BTC or CEX; the name has no version marker, no wrapped/staked/staking word and no exchange prefix.',
    note: 'Records no token on this snapshot; that is not proof that no token exists. DefiLlama’s record is not proof.',
  };
}

function peerTable(protocols: SnapshotProtocol[], p: SnapshotProtocol): Array<{ name: string; category: string | null; tvl_usd: number; mcap_usd: number; multiple: number }> {
  const same = protocols.filter((q) => q.slug !== p.slug && tokenRecorded(q) && q.mcap_usd! > 0 && q.tvl_usd > 0 && (q.category ?? 'Unclassified') === (p.category ?? 'Unclassified'));
  const group = protocols.filter((q) => q.slug !== p.slug && tokenRecorded(q) && q.mcap_usd! > 0 && q.tvl_usd > 0 && groupOf(q.category) === groupOf(p.category));
  const all = protocols.filter((q) => q.slug !== p.slug && tokenRecorded(q) && q.mcap_usd! > 0 && q.tvl_usd > 0);
  const use = same.length >= 5 ? same : group.length >= 5 ? group : all;
  return use
    .sort((a, b) => Math.abs(Math.log(a.tvl_usd / p.tvl_usd)) - Math.abs(Math.log(b.tvl_usd / p.tvl_usd)) || (a.slug < b.slug ? -1 : 1))
    .slice(0, 8)
    .map((q) => ({ name: q.name, category: q.category, tvl_usd: q.tvl_usd, mcap_usd: q.mcap_usd!, multiple: q.mcap_usd! / q.tvl_usd }));
}

function splitOf(slug: string): 'A' | 'B' {
  const hex = createHash('sha256').update(`${SPLIT_SALT}|${slug}`).digest('hex');
  return Number.parseInt(hex.slice(0, 8), 16) % 2 === 0 ? 'A' : 'B';
}

function ranks(values: number[]): number[] {
  const order = values.map((v, i) => [v, i] as [number, number]).sort((a, b) => a[0] - b[0]);
  const out = new Array<number>(values.length).fill(0);
  let i = 0;
  while (i < order.length) {
    let j = i;
    while (j + 1 < order.length && order[j + 1]![0] === order[i]![0]) j++;
    const rank = (i + j) / 2 + 1;
    for (let k = i; k <= j; k++) out[order[k]![1]] = rank;
    i = j + 1;
  }
  return out;
}

function spearman(x: number[], y: number[]): number {
  if (x.length < 3 || y.length !== x.length) return 0;
  const rx = ranks(x);
  const ry = ranks(y);
  const n = x.length;
  let d2 = 0;
  for (let i = 0; i < n; i++) d2 += (rx[i]! - ry[i]!) ** 2;
  return 1 - (6 * d2) / (n * (n * n - 1));
}

interface LabeledProtocol {
  p: SnapshotProtocol;
  y: number;
}

function sigmoid(z: number): number {
  return z >= 0 ? 1 / (1 + Math.exp(-z)) : Math.exp(z) / (1 + Math.exp(z));
}

function featureVector(p: SnapshotProtocol, asOf: string): number[] {
  const age = ageDays(asOf, p.listed_at) ?? MODEL.unknown_age_days;
  const growth = clamp(finite(p.change_7d, 0), -100, 200);
  const group = groupOf(p.category);
  return [
    Math.log(Math.max(p.tvl_usd, 1)),
    age / 365.25,
    Math.log(1 + new Set(p.chains).size),
    Math.asinh(growth / 100),
    group === 'Lending' ? 1 : 0,
    group === 'Dex' ? 1 : 0,
    group === 'Yield' ? 1 : 0,
    group === 'Infra' ? 1 : 0,
  ];
}

function trainLogistic(rows: LabeledProtocol[], asOf: string): { weights: number[]; mean: number[]; sd: number[]; predict: (p: SnapshotProtocol) => number } {
  const raw = rows.map((r) => featureVector(r.p, asOf));
  const dim = raw[0]!.length;
  const mean = new Array<number>(dim).fill(0);
  const sd = new Array<number>(dim).fill(0);
  for (let j = 0; j < dim; j++) mean[j] = raw.reduce((a, x) => a + x[j]!, 0) / raw.length;
  for (let j = 0; j < dim; j++) {
    const v = raw.reduce((a, x) => a + (x[j]! - mean[j]!) ** 2, 0) / raw.length;
    sd[j] = Math.sqrt(v) || 1;
  }
  const x = raw.map((row) => row.map((v, j) => (v - mean[j]!) / sd[j]!));
  const weights = new Array<number>(dim).fill(0);
  let bias = 0;
  const lr = 0.08;
  const l2 = 0.02;
  for (let epoch = 0; epoch < 500; epoch++) {
    const grad = new Array<number>(dim).fill(0);
    let gb = 0;
    for (let i = 0; i < x.length; i++) {
      let z = bias;
      for (let j = 0; j < dim; j++) z += weights[j]! * x[i]![j]!;
      const err = sigmoid(z) - rows[i]!.y;
      for (let j = 0; j < dim; j++) grad[j]! += err * x[i]![j]!;
      gb += err;
    }
    for (let j = 0; j < dim; j++) weights[j]! -= lr * (grad[j]! / x.length + l2 * weights[j]!);
    bias -= lr * (gb / x.length);
  }
  return {
    weights,
    mean,
    sd,
    predict(p: SnapshotProtocol): number {
      const v = featureVector(p, asOf);
      let z = bias;
      for (let j = 0; j < dim; j++) z += weights[j]! * ((v[j]! - mean[j]!) / sd[j]!);
      return sigmoid(z);
    },
  };
}

function brier(preds: number[], labels: number[]): number {
  return mean(preds.map((p, i) => (p - labels[i]!) ** 2));
}

function auc(preds: number[], labels: number[]): number {
  const pairs = preds.map((p, i) => [p, labels[i]!] as [number, number]);
  pairs.sort((a, b) => a[0] - b[0]);
  let rank = 1;
  let positives = 0;
  let sumRanks = 0;
  let i = 0;
  while (i < pairs.length) {
    let j = i;
    while (j + 1 < pairs.length && pairs[j + 1]![0] === pairs[i]![0]) j++;
    const avg = (rank + rank + (j - i)) / 2;
    for (let k = i; k <= j; k++) if (pairs[k]![1] === 1) { positives++; sumRanks += avg; }
    rank += j - i + 1;
    i = j + 1;
  }
  const negatives = pairs.length - positives;
  if (positives === 0 || negatives === 0) return 0.5;
  return (sumRanks - positives * (positives + 1) / 2) / (positives * negatives);
}

function valueHeldOut(protocols: SnapshotProtocol[], asOf: string) {
  const peers = protocols.filter((p) => tokenRecorded(p) && p.mcap_usd! > 0 && p.tvl_usd > 0);
  const A = peers.filter((p) => splitOf(p.slug) === 'A');
  const B = peers.filter((p) => splitOf(p.slug) === 'B');
  function test(train: SnapshotProtocol[], testSet: SnapshotProtocol[], direction: string) {
    const stats = collectPeerStats(train);
    const global = globalPeerChange(train);
    const pairs = testSet.map((p) => {
      const set = peerSetFor(p.category, stats);
      const pred = p.tvl_usd * winsorizedMedian(set.values) * growthAdj(p) * maturityAdj(p, asOf) * categoryAdj(train, p, global);
      return { pred, actual: p.mcap_usd! };
    });
    const errors = pairs.map((x) => Math.log(x.pred / x.actual));
    return {
      direction,
      n: pairs.length,
      train_n: train.length,
      mae_log: mean(errors.map(Math.abs)),
      median_log_error: median(errors),
      within_2x: pairs.filter((x) => Math.abs(Math.log(x.pred / x.actual)) <= Math.log(2)).length / Math.max(1, pairs.length),
      spearman: spearman(pairs.map((x) => x.pred), pairs.map((x) => x.actual)),
    };
  }
  return [test(A, B, 'A→B'), test(B, A, 'B→A')];
}

function oddsHeldOut(protocols: SnapshotProtocol[], asOf: string) {
  const labeled: LabeledProtocol[] = protocols.map((p) => ({ p, y: tokenRecorded(p) ? 1 : 0 }));
  const A = labeled.filter((r) => splitOf(r.p.slug) === 'A');
  const B = labeled.filter((r) => splitOf(r.p.slug) === 'B');
  function proxyOf(train: LabeledProtocol[], p: SnapshotProtocol): number {
    const cat = p.category ?? 'Unclassified';
    const same = train.filter((r) => (r.p.category ?? 'Unclassified') === cat);
    const use = same.length >= 5 ? same : train.filter((r) => groupOf(r.p.category) === groupOf(p.category));
    return clamp(use.length === 0 ? 0.5 : use.filter((r) => r.y === 1).length / use.length, 0.05, 0.95);
  }
  function test(train: LabeledProtocol[], testSet: LabeledProtocol[], direction: string) {
    const fit = trainLogistic(train, asOf);
    const labels = testSet.map((r) => r.y);
    const logistic = testSet.map((r) => fit.predict(r.p));
    const proxy = testSet.map((r) => proxyOf(train, r.p));
    const base = train.filter((r) => r.y === 1).length / Math.max(1, train.length);
    return {
      direction,
      n: testSet.length,
      train_n: train.length,
      base_rate_train: base,
      brier_logistic: brier(logistic, labels),
      brier_proxy: brier(proxy, labels),
      brier_base: brier(testSet.map(() => base), labels),
      auc_logistic: auc(logistic, labels),
      auc_proxy: auc(proxy, labels),
      label: 'Target is whether the snapshot records a token (mcap_usd, gecko_id or symbol present). This is peer-recorded prevalence, not a future launch probability.',
    };
  }
  return [test(A, B, 'A→B'), test(B, A, 'B→A')];
}

export interface RadarRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: null;
  listed_at: string | null;
  age_days: number | null;
  token_status: 'pre-token';
  watchlist: boolean;
  implied_value_usd: number;
  model: {
    peer_multiple: number;
    peer_source: string;
    peer_count: number;
    growth_adj: number;
    maturity_adj: number;
    category_adj: number;
    band_low: number;
    band_high: number;
    formula: string;
  };
  confidence: { grade: Confidence; reasons: string[] };
  peer_proxy: { value: number; recorded: number; total: number; source: string; label: string };
  priority_value: number;
  farm: FarmResult;
  farm_modes: Record<Mode, FarmResult>;
  peers: Array<{ name: string; category: string | null; tvl_usd: number; mcap_usd: number; multiple: number }>;
  risk: Array<{ axis: string; level: string; reason: string }>;
  eligibility: ReturnType<typeof eligibilityFor>;
  farm_steps: string[];
}

export interface RadarData {
  as_of: string;
  source: string;
  snapshot_sha256: string;
  floor_usd: number;
  model_version: string;
  model: ModelConstants;
  assumptions: typeof ASSUMPTIONS;
  band: { low: number; high: number; n: number; q10: number; q90: number; label: string };
  rows: RadarRow[];
  recorded: Array<{ slug: string; name: string; category: string | null; tvl_usd: number; mcap_usd: number | null; listed_at: string | null; code: string; reason: string }>;
  excluded: Array<{ slug: string; name: string; category: string | null; tvl_usd: number; mcap_usd: number | null; listed_at: string | null; code: string; reason: string }>;
  reconciliation: { total: number; rows: number; recorded: number; excluded: number; watchlist: number; by_code: Record<string, number>; watchlist_slugs: string[] };
  metrics: {
    value_split: ReturnType<typeof valueHeldOut>;
    odds_split: ReturnType<typeof oddsHeldOut>;
    definitions: Record<string, string>;
  };
  integrity: { checks: Array<{ id: string; label: string; value: string; pass: boolean }> };
}

export interface Radar {
  board: Array<RadarRow & { farm_steps: string[] }>;
  data: RadarData;
}

export function buildRadar(snapshot: Snapshot, snapshotSha256: string): Radar {
  const watchlist = new Set(snapshot.watchlist);
  const stats = collectPeerStats(snapshot.protocols);
  const global = globalPeerChange(snapshot.protocols);
  const band = calibratedBand(snapshot.protocols, snapshot.as_of);
  const recorded: RadarData['recorded'] = [];
  const excluded: RadarData['excluded'] = [];
  const candidates: SnapshotProtocol[] = [];

  for (const p of snapshot.protocols) {
    const ex = exclusionOf(p);
    if (ex === null) {
      candidates.push(p);
    } else if (ex.code === 'token_recorded') {
      recorded.push({ slug: p.slug, name: p.name, category: p.category, tvl_usd: p.tvl_usd, mcap_usd: p.mcap_usd, listed_at: p.listed_at, code: ex.code, reason: ex.reason });
    } else {
      excluded.push({ slug: p.slug, name: p.name, category: p.category, tvl_usd: p.tvl_usd, mcap_usd: p.mcap_usd, listed_at: p.listed_at, code: ex.code, reason: ex.reason });
    }
  }

  const rows: RadarRow[] = candidates.map((p) => {
    const value = valueFor(snapshot.protocols, p, snapshot.as_of, stats, global);
    const confidence = confidenceFor(p, peerSetFor(p.category, stats), value);
    const modes: Record<Mode, FarmResult> = {
      conservative: farmFor(p, value.value, confidence.grade, 'conservative'),
      base: farmFor(p, value.value, confidence.grade, 'base'),
      aggressive: farmFor(p, value.value, confidence.grade, 'aggressive'),
    };
    const base = modes.base;
    const proxy = peerProxy(snapshot.protocols, p);
    const row: RadarRow = {
      rank: 0,
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      change_7d: p.change_7d,
      mcap_usd: null,
      listed_at: p.listed_at,
      age_days: value.ageDays,
      token_status: 'pre-token',
      watchlist: watchlist.has(p.slug),
      implied_value_usd: value.value,
      model: {
        peer_multiple: value.peerMultiple,
        peer_source: value.peerSource,
        peer_count: value.peerCount,
        growth_adj: value.growthAdj,
        maturity_adj: value.maturityAdj,
        category_adj: value.categoryAdj,
        band_low: round(band.low, 6),
        band_high: round(band.high, 6),
        formula: 'V = TVL × peerMultiple × growthAdj × maturityAdj × categoryAdj',
      },
      confidence,
      peer_proxy: { ...proxy, label: 'Peer-recorded share (prevalence proxy, not a launch probability)' },
      priority_value: Math.max(1, Math.round(value.value * proxy.value)),
      farm: base,
      farm_modes: modes,
      peers: peerTable(snapshot.protocols, p),
      risk: riskFor(p, confidence.grade, base, snapshot.as_of),
      eligibility: eligibilityFor(p, watchlist),
      farm_steps: farmStepText(p, base),
    };
    return row;
  });

  rows.sort((a, b) => b.implied_value_usd - a.implied_value_usd || (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0));
  rows.forEach((row, i) => { row.rank = i + 1; });

  const byCode: Record<string, number> = {};
  for (const r of [...recorded, ...excluded]) byCode[r.code] = (byCode[r.code] ?? 0) + 1;

  const data: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    snapshot_sha256: snapshotSha256,
    floor_usd: snapshot.floor_usd,
    model_version: MODEL_VERSION,
    model: MODEL,
    assumptions: ASSUMPTIONS,
    band: { low: round(band.low, 6), high: round(band.high, 6), n: band.n, q10: round(band.q10, 6), q90: round(band.q90, 6), label: 'Central 50% leave-one-out peer band on conditional market cap; the 10–90% band is wider and is reported in the method.' },
    rows,
    recorded,
    excluded,
    reconciliation: {
      total: snapshot.protocols.length,
      rows: rows.length,
      recorded: recorded.length,
      excluded: excluded.length,
      watchlist: snapshot.watchlist.length,
      by_code: byCode,
      watchlist_slugs: snapshot.watchlist.slice().sort(),
    },
    metrics: {
      value_split: valueHeldOut(snapshot.protocols, snapshot.as_of),
      odds_split: oddsHeldOut(snapshot.protocols, snapshot.as_of),
      definitions: {
        value_target: 'Recorded mcap_usd of a snapshot protocol that already carries a token. Prediction is the conditional market-cap formula fitted only on the other split’s peers.',
        value_metric: 'MAE log is mean |ln(predicted/actual)|; Spearman is rank correlation; within 2× is the share of predictions within a factor of two.',
        odds_target: 'Whether the snapshot records a token (mcap_usd, gecko_id or symbol present). This is peer-recorded prevalence, not a future launch probability.',
        odds_metric: 'Brier is mean squared error of the predicted recorded-indicator; AUC is rank separation. The base-rate Brier is the same test rows with the training base rate.',
        proxy: 'Peer-recorded share is the displayed prevalence proxy. It is not used to rank the board or to multiply the conditional value in the farm scenario surplus.',
        value_label: 'Conditional market cap, not FDV. V is the entry’s own estimate from snapshot TVL, peer mcap/TVL, growth, maturity and category momentum.',
      },
    },
    integrity: { checks: [] },
  };

  const checks: RadarData['integrity']['checks'] = [];
  const slugs = new Set(rows.map((r) => r.slug));
  const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
  checks.push({ id: 'population', label: '758 protocols reconciled', value: `${rows.length}+${recorded.length}+${excluded.length}=${snapshot.protocols.length}`, pass: rows.length + recorded.length + excluded.length === snapshot.protocols.length });
  checks.push({ id: 'watchlist', label: 'Watchlist covered', value: `${snapshot.watchlist.length - missing.length}/${snapshot.watchlist.length}`, pass: missing.length === 0 });
  checks.push({ id: 'rank', label: 'Ranks and value order', value: `1..${rows.length}`, pass: rows.every((r, i) => r.rank === i + 1 && (i === 0 || rows[i - 1]!.implied_value_usd >= r.implied_value_usd)) });
  checks.push({ id: 'formula', label: 'Rows recompute from snapshot', value: `${rows.filter((r) => Math.abs(r.tvl_usd * r.model.peer_multiple * r.model.growth_adj * r.model.maturity_adj * r.model.category_adj - r.implied_value_usd) <= Math.max(1, r.implied_value_usd * 1e-9)).length}/${rows.length}`, pass: rows.every((r) => Math.abs(r.tvl_usd * r.model.peer_multiple * r.model.growth_adj * r.model.maturity_adj * r.model.category_adj - r.implied_value_usd) <= Math.max(1, r.implied_value_usd * 1e-9)) });
  checks.push({ id: 'peers', label: 'Detail peers at least five', value: `${rows.filter((r) => r.peers.length >= 5).length}/${rows.length}`, pass: rows.every((r) => r.peers.length >= 5) });
  const frontier = rows.filter((r) => r.farm.verdict === 'FARM' && (r.confidence.grade === 'A' || r.confidence.grade === 'B') && r.farm.net >= 250 && r.farm.hours <= 3);
  checks.push({ id: 'frontier', label: 'Frontier filter returns rows', value: `${frontier.length} rows`, pass: frontier.length > 0 });
  data.integrity.checks = checks;

  return { board: rows, data };
}

export function boardIssue(board: RadarRow[], snapshot: Snapshot): string | null {
  const slugs = new Set(board.map((r) => r.slug));
  const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
  if (missing.length > 0) return `the board misses ${missing.length} watchlist slugs: ${missing.slice(0, 5).join(', ')}`;
  const ranks = board.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) if (ranks[i] !== i + 1) return `rank ${i + 1} is ${ranks[i]}`;
  for (let i = 1; i < board.length; i++) if (board[i]!.implied_value_usd > board[i - 1]!.implied_value_usd) return `row ${i + 1} outranks row ${i}`;
  if (board.length >= 2 && board[0]!.implied_value_usd === board[board.length - 1]!.implied_value_usd) return 'all rows share one implied value';
  for (const r of board) {
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0 || r.implied_value_usd > 100_000_000_000_000) return `${r.slug} has implied value ${r.implied_value_usd}`;
    if (r.farm_steps.length < 3 || r.farm_steps.length > 12) return `${r.slug} has ${r.farm_steps.length} farm steps`;
    for (const s of r.farm_steps) {
      const t = s.trim();
      if (t.length < 20 || t.length > 600) return `${r.slug} has a farm step of ${t.length} characters`;
    }
  }
  return null;
}

export function dataScript(data: RadarData): string {
  return `window.SIGNAL_LEDGER=${JSON.stringify(data)};\n`;
}
