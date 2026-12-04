const E=require('../dashboard/engine.js');
const assert=require('node:assert/strict');
const near=(a,b,label)=>assert(Math.abs(a-b)<=1e-9*Math.max(1,Math.abs(b)),label+': '+a+' != '+b);
function derive(snapshot,v){
  assert.equal(v.schema_version,'v5-model-results-1');
  assert.equal(snapshot.as_of,v.as_of);
  assert.equal(v.snapshot_sha256,require('node:crypto').createHash('sha256').update(require('node:fs').readFileSync(require('node:path').join(__dirname,'..','snapshot.json'))).digest('hex'),'snapshot hash');
  const pick=(o,keys)=>Object.fromEntries(keys.map(k=>[k,o[k]]));
  const raw=v.odds.raw_coefficients,coef={...raw.coef};
  const impute=Object.fromEntries(Object.entries(v.odds.preprocess).map(([k,x])=>[k,x.impute]));
  const e={
    as_of:v.as_of,
    population:{all_rows:snapshot.protocols.length,primary:v.primary_candidates,recorded:0,excluded:0,
      watchlist_found:snapshot.watchlist.filter(s=>snapshot.protocols.some(p=>p.slug===s)).length,watchlist_total:snapshot.watchlist.length},
    value:{intercept:v.ship.intercept,coef:{ln_tvl:v.ship.coef.ln_tvl},impute:v.ship.preprocess.ln_tvl.impute_median},
    odds:{intercept:raw.intercept,coef,impute,brier_audit:v.odds.brier_audit,
      rates:{dev:v.odds.dev_rate,cal:v.odds.cal_rate,audit:v.odds.audit_rate},lambda:v.method.lambda},
    assumptions:pick(v.assumptions,['active_hours','comp_pct','comp_pct_grid','day_count_basis','deployed_capital_usd','holding_days','max_pilot_capital_usd','pool_pct','pool_pct_grid','sunk_cost_usd','t_bill_annual_rate']),
    split:{salt:v.split.salt,groups:v.split.peers.groups,overlaps:[v.split.overlaps.dev_cal,v.split.overlaps.dev_audit,v.split.overlaps.cal_audit]},
    calibration:pick(v.calibration,['n','band_factor','quantile','cal_mae_log','cal_median_bias']),
    audit:{n:v.audit.n,band_hits:v.audit.band_hits,band_rate:v.audit.band_hit_rate,metrics:Object.fromEntries(Object.entries(v.audit.metrics).map(([k,m])=>[k,pick(m,['spearman','accuracy','mae_log'])]))},
    dev:{compare:v.dev_compare.map(d=>pick(d,['mode','grouped5_mae','cohort_mae','in_sample_mae','coef','intercept'])),winner:v.winner,terms:v.ship.terms},
    deletion:v.term_selection.deletion_robust.map(d=>pick(d,['term','decision','improvement_grouped5','improvement_cohort'])),
    placebo:pick(v.term_selection.placebo_distribution,['draws','improvement_median','improvement_min','improvement_max','share_better_than_real']),
    ship:{rows:v.ship.rows},
    spans:{refits:5,procedure:'Delete each fifth dev token group in turn, refit value and odds on the rest (audit still excluded), rerank all 198 candidates; span is the min–max rank across the shipped fit and five refits.'},
    verdicts:v.verdicts
  };
  const primary=new Map(v.candidates.map(r=>[r.slug,r]));
  const routeByCat=new Map();
  for(const c of v.candidates)if(!routeByCat.has(c.category))routeByCat.set(c.category,{route:c.route,documented:!!c.route_documented});
  const EXCL=new Set(['CEX','Bridge','Canonical Bridge','Chain','Liquid Staking','RWA']);
  const d={as_of:snapshot.as_of,floor_usd:snapshot.floor_usd,watchlist:snapshot.watchlist,rows:[],recorded:[],excluded:[],audit:v.audit.rows.map(r=>pick(r,['slug','actual_mcap','V','p','V_x_p','in_band']))};
  const seen=new Set();
  for(const p of snapshot.protocols){
    assert(!seen.has(p.slug),'duplicate slug '+p.slug);seen.add(p.slug);
    const r={...p,age_days:E.ageAt(p,snapshot.as_of),watchlist:snapshot.watchlist.includes(p.slug)};
    if(E.recorded(r)){d.recorded.push(r);continue;}
    if(EXCL.has(p.category)&&!r.watchlist){r.watch_only=true;r.rank=null;r.rank_v=null;r.rank_p=null;d.excluded.push(r);continue;}
    const source=primary.get(r.slug);
    if(!source)assert(r.watchlist,'Missing v5 score '+r.slug);
    const s=E.score(r,e);
    if(source){
      Object.assign(r,{conditional_value_usd:source.V,implied_value_usd:source.implied,odds:source.p,
        rank_v:source.rank_v,rank_p:source.rank,tvl_rank:source.tvl_rank,rank_span_v:source.rank_span_v,
        rank_span_p:source.rank_span,verdict:source.verdict,route:source.route,route_documented:source.route_documented,
        grid_wins:source.grid_wins,grid_cells:source.grid_cells});
      near(s.V,r.conditional_value_usd,r.slug+' value');near(s.p,r.odds,r.slug+' odds');near(s.implied,r.implied_value_usd,r.slug+' implied');
    }else{
      const rt=routeByCat.get(r.category)||{route:'access review',documented:false};
      Object.assign(r,{conditional_value_usd:s.V,implied_value_usd:s.implied,odds:s.p,
        rank_v:null,rank_p:null,tvl_rank:null,rank_span_v:null,rank_span_p:null,
        route:rt.route,route_documented:rt.documented});
      const wins=E.cells(r,e).filter(Boolean).length;
      const base=E.farm(r,e,e.assumptions.pool_pct,e.assumptions.comp_pct,e.assumptions.deployed_capital_usd);
      r.grid_wins=wins;r.grid_cells=9;
      r.verdict=r.route_documented&&base.isFarm&&wins===9?'FARM':'WATCH';
    }
    r.rank=null;
    const w=E.worksheet(r,e);assert(w,'worksheet '+r.slug);
    assert.equal(w.status,r.verdict==='FARM'?'Test if eligible':r.route_documented?'Observe':'Verify access',r.slug+' status');
    assert.equal(w.grid,`${r.grid_wins}/${r.grid_cells} cells`,r.slug+' grid');
    if(r.verdict==='FARM')assert(w.net>0,r.slug+' FARM net');
    r.status=w.status;r.tier=E.tier(r);r.farm_steps=E.plan(r,e);
    assert.equal(r.farm_steps.length,8,r.slug+' plan length');
    const x=E.decomposition(r,e);
    near(x.reconstructed,r.implied_value_usd,r.slug+' reconstruction');
    r.decomposition_err=x.err;
    d.rows.push(r);
  }
  e.population.recorded=d.recorded.length;e.population.excluded=d.excluded.length;e.population.primary=d.rows.length;
  e.verdicts={FARM:0,WATCH:0,SKIP:0};for(const r of d.rows)e.verdicts[r.verdict]=(e.verdicts[r.verdict]||0)+1;
  d.rows.sort((a,b)=>b.conditional_value_usd-a.conditional_value_usd||(a.slug<b.slug?-1:1));
  d.rows.forEach((r,i)=>{r.rank_v=i+1;});
  d.rows.sort((a,b)=>b.implied_value_usd-a.implied_value_usd||(a.slug<b.slug?-1:1));
  d.rows.forEach((r,i)=>{r.rank_p=i+1;r.rank=i+1;
    if(!r.rank_span_v)r.rank_span_v=[r.rank_v,r.rank_v];
    if(!r.rank_span_p)r.rank_span_p=[r.rank_p,r.rank_p];});
  d.excluded.sort((a,b)=>b.tvl_usd-a.tvl_usd||(a.slug<b.slug?-1:1));
  d.recorded.sort((a,b)=>b.tvl_usd-a.tvl_usd||(a.slug<b.slug?-1:1));
  e.population.all_rows=d.rows.length+d.recorded.length+d.excluded.length;
  assert.equal(e.population.all_rows,758);assert.equal(d.rows.length,207);
  assert(d.recorded.every(r=>r.rank==null&&r.rank_v==null&&r.rank_p==null));
  assert.equal(new Set([...d.rows,...d.recorded,...d.excluded].map(r=>r.slug)).size,758,'disjoint ledger');
  assert.equal(d.rows.filter(r=>r.watchlist).length+d.excluded.filter(r=>r.watchlist).length+d.recorded.filter(r=>r.watchlist).length,d.watchlist.length);
  assert(E.checks(d,e).every(c=>c.pass),'integrity inputs: '+JSON.stringify(E.checks(d,e).filter(c=>!c.pass)));
  const pick5=c=>c.slug;
  const poly=d.rows.find(r=>r.slug==='polymarket-international'),steak=d.rows.find(r=>r.slug==='steakhouse-financial');
  e.example={a:{slug:poly.slug,name:poly.name,V:poly.conditional_value_usd,p:poly.odds,implied:poly.implied_value_usd,rank_v:poly.rank_v,rank_p:poly.rank_p},
    b:{slug:steak.slug,name:steak.name,V:steak.conditional_value_usd,p:steak.odds,implied:steak.implied_value_usd,rank_v:steak.rank_v,rank_p:steak.rank_p}};
  e.movers=d.rows.map(r=>[r.slug,r.rank_v-r.rank_p]).sort((a,b)=>Math.abs(b[1])-Math.abs(a[1])).slice(0,3);
  return {data:d,evidence:e};
}
module.exports={derive};
