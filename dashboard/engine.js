/* v5 shared arithmetic for the builder and the offline browser. No refitting. */
(function(host){
  'use strict';
  const F=['ln_tvl','age_years','ln1p_chains','growth'],D=[...F,'category'];
  const sum=xs=>xs.reduce((a,b)=>a+b,0);
  const sig=x=>x>=0?1/(1+Math.exp(-x)):Math.exp(x)/(1+Math.exp(x));
  const recorded=r=>!!String(r.symbol||'').trim()||!!String(r.gecko_id||'').trim()||r.mcap_usd>0;
  function ageAt(r,date){
    if(!r.listed_at)return null;
    const d=(Date.parse(date+'T00:00:00Z')-Date.parse(r.listed_at+'T00:00:00Z'))/864e5;
    return Number.isFinite(d)&&d>=0?Math.floor(d):null;
  }
  function inputs(r,e){
    const o=e.odds.impute;
    return {ln_tvl:r.tvl_usd>0?Math.log(r.tvl_usd):e.value.impute,
      age_years:r.age_days==null?o.age_years:r.age_days/365.25,
      ln1p_chains:r.chains&&r.chains.length?Math.log(1+new Set(r.chains).size):o.ln1p_chains,
      growth:r.change_7d==null?o.growth:Math.asinh(r.change_7d/100)};
  }
  function score(r,e){
    const x=inputs(r,e),c=e.odds.coef;
    const logV=e.value.intercept+e.value.coef.ln_tvl*x.ln_tvl;
    const eta=e.odds.intercept+sum(F.map(k=>c[k]*x[k]))+(c['category:'+r.category]||0);
    const V=Math.exp(logV),p=sig(eta);
    return {V,p,implied:V*p,logV,eta,x};
  }
  const GAS={Ethereum:6.5,Solana:.02,Base:.08,Arbitrum:.15,Polygon:.05,Optimism:.12,BNB:.1,BSC:.1,Avalanche:.05,
    'Hyperliquid L1':.02,Sonic:.03,Monad:.02,Ink:.03,Berachain:.05,Katana:.03,Unichain:.03,Plasma:.03,Arc:.03,
    Corn:.05,BOB:.05,Scroll:.1,'Robinhood Chain':.05,Linea:.1,Blast:.05,Mantle:.03,Sui:.02,Aptos:.02,Tron:.5,
    Bitcoin:2,Starknet:.05,Sei:.03,Celestia:.03,TON:.05,Near:.02,Aurora:.02,Moonbeam:.05,
    Astar:.05,Kava:.05,Canto:.05,Evmos:.05,Osmosis:.02,Injective:.05,dYdX:.05,Mode:.05,Manta:.05,Cronos:.05};
  const WS={'vault review':[3,18,90,240],'supply-only':[4,25,90,180],'capped interaction':[5,35,60,210],
    'lock review':[2,12,120,150],'network use':[2,20,30,90],'access review':[1,0,30,60]};
  const gasOf=chain=>GAS[chain]??.1;
  const oppOf=(e,days=e.assumptions.holding_days)=>e.assumptions.deployed_capital_usd*e.assumptions.t_bill_annual_rate*days/e.assumptions.day_count_basis;
  function farm(r,e,pct,comp,dep){
    const a=e.a||e.assumptions,opp=dep*a.t_bill_annual_rate*a.holding_days/a.day_count_basis;
    if(!(r.implied_value_usd>0))return {gross:0,net:0,net_hour:0,hurdle:0,share:0,isFarm:false,opportunity:0};
    const share=dep/(dep+r.tvl_usd*comp),gross=r.implied_value_usd*pct*share,net=gross-a.sunk_cost_usd-opp;
    return {gross,net,net_hour:net/a.active_hours,hurdle:opp/a.active_hours,share,isFarm:net>opp,opportunity:opp};
  }
  const cells=(r,e)=>e.assumptions.pool_pct_grid.flatMap(p=>e.assumptions.comp_pct_grid.map(c=>farm(r,e,p,c,e.assumptions.deployed_capital_usd).isFarm));
  function worksheet(r,e){
    if(!(r.implied_value_usd>0))return null;
    const a=e.assumptions,route=r.route||'access review',w=WS[route]||WS['access review'];
    const [tx,bps,days,mins]=w,dep=a.deployed_capital_usd,chains=r.chains||[],gas=sum(chains.map(gasOf));
    const cash=a.sunk_cost_usd+gas+dep*bps/1e4,carry=dep*a.t_bill_annual_rate*days/a.day_count_basis,labor=mins/60*12;
    const total=cash+carry+labor,share=dep/(dep+r.tvl_usd*a.comp_pct);
    const gross=r.implied_value_usd*a.pool_pct*share,net=gross-total;
    const documented=!!r.route_documented;
    const status=r.verdict==='FARM'?'Test if eligible':documented?'Observe':'Verify access';
    return {route,tx,bps,days,mins,chains,gas,cash,carry,labor,total,gross,net,net_hour:net/(mins/60),
      share,status,elig:1,grid:`${r.grid_wins}/${r.grid_cells} cells`};
  }
  const tier=r=>r.watch_only?'WATCH':r.verdict==='FARM'?(r.grid_wins===r.grid_cells?'FARM · robust':'FARM'):'WATCH';
  const band=(r,e)=>[r.conditional_value_usd/e.calibration.band_factor,r.conditional_value_usd*e.calibration.band_factor];
  const grid=(r,e)=>e.assumptions.pool_pct_grid.map(p=>e.assumptions.comp_pct_grid.map(c=>{
    const f=farm(r,e,p,c,e.assumptions.deployed_capital_usd);
    return {pool:p,comp:c,net:f.net,isFarm:f.isFarm,net_hour:f.net_hour};
  }));
  function plan(r,e){
    const w=worksheet(r,e),a=e.assumptions,chain=(r.chains&&r.chains[0])||'a documented chain';
    if(!w)return ['Token identifier recorded: no candidate value or farm action is assigned.',
      'Keep read-only until a documented participation route exists. Cost: $0.','Review again only when access evidence changes. Cost: $0.'];
    const money=n=>'$'+Math.abs(n).toLocaleString('en-US',{maximumFractionDigits:2});
    const stop=' STOP if it fails.';
    return [
      `Open ${r.name}'s documents: dated terms, eligibility, asset, lockup and exit on ${chain}. Time ${w.mins} min.${stop}`,
      `Confirm the ${w.route} route applies to your address; treat it as a template until seen in writing. Cash ${money(w.cash)}.${stop}`,
      `Simulate ${money(a.deployed_capital_usd)} against the documented minimum and the ${w.days}-day window before any transfer. Time 20 min.${stop}`,
      `Size the smallest ticket that still qualifies; never exceed the ${money(a.max_pilot_capital_usd)} pilot cap. At risk ${money(a.deployed_capital_usd)}.`,
      `Run the ${w.tx} expected transactions on ${chain}; keep fees inside ${w.bps} bps. Gas ${money(w.gas)}. Time ${w.mins} min.${stop}`,
      `Mid-hold check on day ${Math.round(w.days/2)}: reward accrual, queue depth, withdrawal status. Carry ${money(w.carry)}. Time 15 min.${stop}`,
      `Exit test with a token amount before the full withdrawal; confirm it settles. Time 15 min.${stop}`,
      `Close the log with actual cost ${money(w.total)} against gross ${money(w.gross)} and net ${money(w.net)}; if a token is announced, record eligibility before claiming.`];
  }
  function decomposition(r,e){
    const x=inputs(r,e),c=e.odds.coef,o=e.odds.impute;
    const deltas=D.map(k=>k==='category'?(c['category:'+r.category]||0):c[k]*(x[k]-o[k]));
    const contributions=D.map(()=>0);
    function walk(order,left){
      if(left.length){left.forEach(k=>walk([...order,k],left.filter(v=>v!==k)));return;}
      let eta=e.odds.intercept+sum(D.map((k,i)=>k==='category'?0:c[k]*o[k]));
      for(const k of order){const next=eta+deltas[k];contributions[k]+=(Math.log(sig(next))-Math.log(sig(eta)))/120;eta=next;}
    }
    walk([],D.map((_,i)=>i));
    const valueLog=e.value.coef.ln_tvl*(x.ln_tvl-e.value.impute);
    const reference=Math.exp(e.value.intercept+e.value.coef.ln_tvl*e.value.impute)*sig(e.odds.intercept+sum(F.map(k=>c[k]*o[k])));
    const reconstructed=reference*Math.exp(valueLog+sum(contributions));
    return {reference,valueLog,contributions,deltas,reconstructed,
      err:Math.abs(reconstructed/r.implied_value_usd-1),logTotal:Math.log(reference)+valueLog+sum(contributions)};
  }
  const order=(rows,key)=>rows.slice().sort((a,b)=>b[key]-a[key]||(a.slug<b.slug?-1:1)).map(r=>r.slug);
  const ranks=rows=>{const m=new Map();order(rows,'V').forEach((s,i)=>m.set(s,i+1));return m;};
  function checks(d,e){
    const all=[...d.rows,...d.recorded,...d.excluded],slugs=[...new Set(all.map(r=>r.slug))];
    const covered=d.watchlist.filter(s=>slugs.includes(s)).length;
    const cand=[...d.rows];
    const mism=cand.filter(r=>{
      const s=score(r,e);
      return !(Math.abs(s.V/r.conditional_value_usd-1)<1e-10&&Math.abs(s.p/r.odds-1)<1e-10&&Math.abs(s.implied/r.implied_value_usd-1)<1e-10);
    }).length;
    const vOrder=order(cand,'conditional_value_usd').join(),pOrder=order(cand,'implied_value_usd').join();
    const tvlOrder=order(cand,'tvl_usd').join();
    const recordedRanked=d.recorded.filter(r=>r.rank!=null||r.rank_v!=null||r.implied_value_usd!=null).length;
    const plans=cand.filter(r=>r.route&&r.grid_cells===9&&r.status&&plan(r,e).length===8&&!(r.verdict==='FARM'&&worksheet(r,e).net<=0)).length;
    const routes=cand.every(r=>r.verdict!=='FARM'||r.route_documented);
    const hits=d.audit.filter(r=>r.in_band).length;
    return [
      {id:'population',label:'Rows reconcile 758',number:`${d.rows.length}+${d.recorded.length}+${d.excluded.length}=${all.length}`,
        pass:all.length===e.population.all_rows&&slugs.length===all.length&&d.rows.length===e.population.primary&&d.recorded.length===e.population.recorded&&d.excluded.length===e.population.excluded},
      {id:'watchlist',label:'Watchlist present',number:`${covered}/${d.watchlist.length}`,pass:covered===d.watchlist.length&&covered===e.population.watchlist_found},
      {id:'recorded',label:'Recorded not ranked',number:`${recordedRanked} ranked`,pass:recordedRanked===0},
      {id:'ordering',label:'Dual ordering ranks',number:`V=${vOrder===tvlOrder?'TVL':'≠TVL'} · V×p ✓`,
        pass:vOrder===cand.slice().sort((a,b)=>a.rank_v-b.rank_v).map(r=>r.slug).join()&&vOrder===tvlOrder&&pOrder===cand.slice().sort((a,b)=>a.rank_p-b.rank_p).map(r=>r.slug).join()},
      {id:'prices',label:'Prices from coefficients',number:`${cand.length-mism}/${cand.length}`,pass:mism===0},
      {id:'routes',label:'FARM routes documented',number:`${cand.filter(r=>r.verdict==='FARM').length} FARM · ${routes?'all':'breach'}`,pass:routes},
      {id:'plans',label:'Farm worksheets complete',number:`${plans}/${cand.length}`,pass:plans===cand.length},
      {id:'peers',label:'Peers disjoint',number:`${e.split.groups}g · ${e.split.overlaps.join('/')}`,pass:e.split.groups===127&&e.split.overlaps.every(n=>n===0)},
      {id:'band',label:'Audit band hit-rate',number:`${hits}/${d.audit.length}`,pass:hits===e.audit.band_hits&&Math.abs(hits/d.audit.length-e.audit.band_rate)<1e-12}
    ];
  }
  const api={sig,recorded,ageAt,inputs,score,farm,cells,worksheet,plan,decomposition,checks,order,oppOf,gasOf,tier,band,grid};
  if(typeof module!=='undefined'&&module.exports)module.exports=api;else host.LedgerEngine=api;
})(typeof globalThis!=='undefined'?globalThis:this);
