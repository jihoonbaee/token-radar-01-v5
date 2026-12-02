/* v5 offline view. All measured values and assumptions arrive in generated data/evidence. */
(()=>{
  'use strict';
  const D=window.SIGNAL_LEDGER,E=window.LedgerEngine,V=window.LEDGER_EVIDENCE;
  if(!D||!E||!V)return;
  const $=id=>document.getElementById(id),esc=v=>String(v??'—').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const usd=n=>n==null?'—':(n<0?'−':'')+'$'+(Math.abs(n)>=1e9?(Math.abs(n)/1e9).toFixed(2)+'B':Math.abs(n)>=1e6?(Math.abs(n)/1e6).toFixed(2)+'M':Math.abs(n)>=1e3?(Math.abs(n)/1e3).toFixed(1)+'K':Math.abs(n).toFixed(2));
  const money=n=>n==null?'Unattainable':(n<0?'−':'')+'$'+Math.abs(n).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2});
  const pc=n=>(n*100).toFixed(1)+'%',share=n=>n==null?'Inapplicable':(n*100).toFixed(6)+'%';
  const signed=(n,p=6)=>(n>0?'+':'')+n.toFixed(p),num=n=>Number(n.toPrecision(12)).toString();
  const row=(a,b)=>`<div class="math-row"><span>${a}</span><b>${b}</b></div>`;
  const fine=t=>`<p class="fine-print">${t}</p>`;
  const table=(headers,rows,cls='')=>`<table class="evidence-table ${cls}"><thead><tr>${headers.map(x=>`<th scope="col">${x}</th>`).join('')}</tr></thead><tbody>${rows.map(r=>'<tr>'+r.map(x=>`<td>${x}</td>`).join('')+'</tr>').join('')}</tbody></table>`;
  const badge=r=>`<span class="verdict ${r.verdict==='FARM'?'farm':r.watch_only?'skip':'watch'}">${esc(E.tier(r))}</span>`;
  const labels={radar:'Candidates',watchlist:'Watchlist',recorded:'Token recorded',excluded:'Excluded'};
  const state={lane:'radar',q:'',category:'',chain:'',verdict:'',sort:'rank',direction:1,order:'v',selected:''};
  const all=[...D.rows,...D.excluded,...D.recorded],scored=[...D.rows,...D.excluded];
  let filtered=[],lastFocus=null;
  const rankOf=(r,o=state.order)=>o==='p'?r.rank_p:r.rank_v;
  const valueOf=(r,o=state.order)=>o==='p'?r.implied_value_usd:r.conditional_value_usd;
  const spanOf=(r,o=state.order)=>o==='p'?r.rank_span_p:r.rank_span_v;
  const delta=r=>r.rank_v==null||r.rank_p==null?null:r.rank_v-r.rank_p;
  const deltaCell=r=>{const d=delta(r);if(d==null)return '<span class="muted">—</span>';if(d===0)return '<span class="muted">0</span>';return `<span class="${d>0?'positive':'negative'}">${d>0?'▲':'▼'} ${Math.abs(d)}</span>`;};
  function readLocation(){
    const p=new URLSearchParams(location.hash.slice(1));
    state.lane=Object.hasOwn(labels,p.get('lane'))?p.get('lane'):'radar';
    ['q','category','chain','verdict'].forEach(k=>state[k]=p.get(k)||'');
    state.order=p.get('order')==='p'?'p':'v';state.selected=p.get('p')||'';
  }
  function persist(){
    const p=new URLSearchParams();if(state.lane!=='radar')p.set('lane',state.lane);
    if(state.order!=='v')p.set('order',state.order);
    ['q','category','chain','verdict'].forEach(k=>{if(state[k])p.set(k,state[k]);});
    if(state.selected)p.set('p',state.selected);
    history.replaceState(null,'',location.pathname+(p.size?'#'+p:''));
  }
  const laneRows=()=>state.lane==='recorded'?D.recorded:state.lane==='excluded'?D.excluded:state.lane==='watchlist'?scored.filter(r=>r.watchlist):D.rows;
  function options(){
    for(const [id,values,label] of [['category',[...new Set(laneRows().map(r=>r.category||'Unclassified'))].sort(),'All categories'],['chain',[...new Set(laneRows().flatMap(r=>r.chains))].sort(),'All chains']]){
      $(id).innerHTML=`<option value="">${label}</option>`+values.map(v=>`<option value="${esc(v)}">${esc(v)}</option>`).join('');
      if(!values.includes(state[id]))state[id]='';$(id).value=state[id];
    }
    $('search').value=state.q;$('verdict').value=state.verdict;$('verdict').disabled=state.lane==='recorded';
  }
  function kpis(){
    const fields=[['Candidates',D.rows.length,`of ${all.length} snapshot rows`],['Watchlist present',`${D.watchlist.length}/${V.population.watchlist_total}`,'Across candidates + excluded'],
      ['FARM',V.verdicts.FARM,`${D.rows.filter(r=>r.verdict==='FARM'&&r.grid_wins===r.grid_cells).length} clear every grid cell`],['WATCH / SKIP',`${V.verdicts.WATCH} / ${V.verdicts.SKIP}`,'Documented-route rule applied'],
      ['Audit band hits',`${V.audit.band_hits}/${V.audit.n}`,pc(V.audit.band_rate)+' vs nominal 80%']];
    $('kpis').innerHTML=fields.map(([a,b,c])=>`<div class="kpi"><div class="kpi-label">${a}</div><div class="kpi-value">${b}</div><div class="kpi-sub">${c}</div></div>`).join('');
    $('snapshot-date').textContent=D.as_of;$('provenance').textContent='DEFILLAMA / '+D.snapshot_sha256.slice(0,10)+' / V5 OFFLINE';
  }
  function orderings(){
    const top=(o)=>D.rows.slice().sort((a,b)=>rankOf(a,o)-rankOf(b,o)).slice(0,8);
    const col=(o,label,note)=>`<div class="order-col"><div class="order-head"><span class="small-caps">${label}</span><span class="fit-badge">${note}</span></div><ol>${top(o).map(r=>`<li><button class="quiet" data-open="${esc(r.slug)}">${esc(r.name)}</button><b>${usd(valueOf(r,o))}</b><i>#${rankOf(r,o)}</i></li>`).join('')}</ol></div>`;
    const a=V.example.a,b=V.example.b,ratio=n=>n;
    const gapV=a.V>b.V?a.V/b.V:b.V/a.V,gapI=a.implied>b.implied?a.implied/b.implied:b.implied/a.implied;
    $('orderings').innerHTML=`${col('v','DEFAULT · CONDITIONAL VALUE V','dollar conversion')}${col('p','ALTERNATIVE · V × p','peer-weighted priority')}<div class="worked-example"><div class="order-head"><span class="small-caps">WORKED EXAMPLE</span><span class="fit-badge">RANK MOVEMENT</span></div><p><b>${esc(a.name)}</b> V ${usd(a.V)} · p ${pc(a.p)} · rank <b>#${a.rank_v} → #${a.rank_p}</b></p><p><b>${esc(b.name)}</b> V ${usd(b.V)} · p ${pc(b.p)} · rank <b>#${b.rank_v} → #${b.rank_p}</b></p><p class="fine-print">The ${ratio(gapV).toFixed(1)}× value gap narrows to ${ratio(gapI).toFixed(1)}× after peer weighting — a priority reordering, not a launch forecast: p is the share of peers that already carry a token.</p><p class="fine-print">One positive TVL coefficient makes V order equal TVL order; V × p lets prevalence reorder it.</p></div>`;
  }
  function integrity(){
    const checks=E.checks(D,V);window.LEDGER_CHECKS=checks;
    $('integrity').innerHTML=checks.map(c=>`<div data-check="${c.id}" data-pass="${c.pass}" class="integrity-check ${c.pass?'ok':'failed'}"><span>${c.label}</span><strong>${esc(c.number)}</strong><b>${c.pass?'PASS':'FAIL'}</b></div>`).join('');
    $('determinism').textContent='DETERMINISM / SHA-256 snapshot '+D.snapshot_sha256.slice(0,12)+' · evidence '+V.results_sha256.slice(0,12)+' · no clock, RNG or network in scoring. Rebuild twice and compare SHA-256 manifests with run-builds.mjs.';
  }
  function lanes(){
    const counts={radar:D.rows.length,watchlist:D.watchlist.length,recorded:D.recorded.length,excluded:D.excluded.length};
    $('lanes').innerHTML=Object.entries(labels).map(([k,v])=>`<button data-lane="${k}" aria-pressed="${state.lane===k}">${v}<span>${counts[k]}</span></button>`).join('');
  }
  function model(){
    const a=V.assumptions,c=V.value,o=V.odds.coef,dev=V.dev.compare;
    const robust=dev.find(d=>d.mode==='robust'),ols=dev.find(d=>d.mode==='ols');
    const devRows=dev.map(d=>[d.mode==='robust'?'Robust IRLS':'OLS',d.grouped5_mae.toFixed(4),d.cohort_mae.toFixed(4),(d.grouped5_mae+d.cohort_mae).toFixed(4),d.in_sample_mae.toFixed(4),num(d.coef.ln_tvl)]);
    const del=V.deletion.map(t=>[esc(t.term),`<b class="${t.decision==='KEEP'?'positive':'muted'}">${t.decision}</b>`,signed(t.improvement_grouped5),signed(t.improvement_cohort)]);
    const brier=Object.entries({full_logistic:'Full logistic',ln_tvl_logistic:'ln(TVL)-only',age_buckets:'Age buckets',cat_mean:'Category mean',base:'Base rate'}).map(([k,label])=>[label,V.odds.brier_audit[k].toFixed(4),k==='full_logistic'?'—':(V.odds.brier_audit.full_logistic<V.odds.brier_audit[k]?'beaten':'loses')]);
    const m=V.audit.metrics,met=(key,label)=>[label,m[key].spearman.toFixed(4),m[key].accuracy.toFixed(4),m[key].mae_log.toFixed(4)];
    const gridTotals=a.pool_pct_grid.map(p=>[pc(p),...a.comp_pct_grid.map(cc=>D.rows.filter(r=>E.farm(r,V,p,cc,a.deployed_capital_usd).isFarm).length)]);
    $('model-panel').innerHTML=`<section id="value-panel"><div class="panel-top"><span class="small-caps">VALUE MODEL</span><span class="fit-badge">ROBUST SHIPS</span></div><h2>Selected on dev.<br>Audit never fitted.</h2><p class="explain">Robust IRLS vs OLS on the same dev rows and folds; tie-break is grouped 5-fold + cohort MAE. Selection sees dev only; the ship fit uses dev+cal.</p>${table(['Fit','5-fold','Cohort','Sum','In-sample','ln_tvl'],devRows,'term-table')}${table(['MAE ↓','A grouped','B cohort'],[['Selected',...['grouped5_mae','cohort_mae'].map(k=>robust[k].toFixed(6))],['OLS comparison',...['grouped5_mae','cohort_mae'].map(k=>ols[k].toFixed(6))]])}<code class="formula">ln(V) = ${num(c.intercept)}<br>+ ${num(c.coef.ln_tvl)} × ln(TVL)</code><p class="explain">Shipped on ${V.ship.rows} dev+cal peers. One positive TVL coefficient: V order equals TVL order; the content is the dollar conversion.</p><details><summary>Term deletions & 100-shuffle placebo ↗</summary>${table(['Term','Gate','Δ 5-fold','Δ cohort'],del,'term-table')}<p class="explain">Placebo over ${V.placebo.draws} deterministic shuffles: median dev improvement ${signed(V.placebo.improvement_median)}, range ${signed(V.placebo.improvement_min)} to ${signed(V.placebo.improvement_max)}; share beating the real spec ${V.placebo.share_better_than_real}. A distribution, not one draw.</p></details></section>
      <div class="section-divider"></div><section id="odds-panel"><div class="panel-top"><span class="small-caps">ODDS / PEER RECORD</span><span class="fit-badge">AUDIT BRIER</span></div>${table(['Audit Brier ↓','Score','Full logistic'],brier)}<p class="meaning">Snapshot peer prevalence, not a launch promise.</p><p class="explain">The ln(TVL)-only logistic uses the same dev and audit rows as the full model — the like-for-like test the amendment required. Rates dev/cal/audit: ${pc(V.odds.rates.dev)} / ${pc(V.odds.rates.cal)} / ${pc(V.odds.rates.audit)}. Ridge λ=${V.odds.lambda}.</p><details><summary>Raw logistic formula & category effects ↗</summary><code class="formula">η = ${num(V.odds.intercept)}<br>+ ${num(o.ln_tvl)} × ln(TVL)<br>+ ${num(o.age_years)} × age_years<br>+ ${num(o.ln1p_chains)} × ln(1+chains)<br>− ${num(-o.growth)} × asinh(7d% / 100)<br>+ category effect<br>p = sigmoid(η)</code>${table(['Category effect','Logit'],Object.entries(o).filter(([k])=>k.startsWith('category:')).map(([k,n])=>[esc(k.slice(9)),signed(n)]))}<p class="explain">Rare/unseen categories reference zero. Missing age/chains/growth use fitted medians.</p></details></section>
      <div class="section-divider"></div><section id="calibration-panel"><div class="panel-top"><span class="small-caps">80% BAND / CALIBRATION</span><span class="fit-badge">CONFORMAL-ISH</span></div><p class="explain">Band factor ${V.calibration.band_factor.toFixed(4)} from the ${pc(V.calibration.quantile)} quantile of |cal residual| (n=${V.calibration.n}). Every row's interval is [V / ${V.calibration.band_factor.toFixed(2)}, V × ${V.calibration.band_factor.toFixed(2)}].</p>${row('Calibration MAE log',V.calibration.cal_mae_log.toFixed(4))}${row('Median bias',signed(V.calibration.cal_median_bias))}${row('Audit hit-rate',`${V.audit.band_hits}/${V.audit.n} = ${pc(V.audit.band_rate)}`)}<p class="explain">Nominal 80%. The band is wide because peer log-cap dispersion is large; a wide band that hits beats a narrow one that misses.</p></section>
      <div class="section-divider"></div><section id="audit-panel"><div class="panel-top"><span class="small-caps">AUDIT METRICS</span><span class="fit-badge">n=${V.audit.n}</span></div>${table(['Metric','Spearman','Pairwise','MAE log'],[met('V','V (default)'),met('V_x_p','V × p'),met('V_robust_x_p','V_robust × p'),met('V_ols','V (OLS)')])}<p class="explain">V ranks best against realised peer cap here; V × p is slightly worse on all three. That does not refute V × p as a priority index — it is a weaker cap predictor, hence two orderings.</p></section>
      <div class="section-divider"></div><section id="spans-panel"><div class="panel-top"><span class="small-caps">RANK SPANS / REFIT</span><span class="fit-badge">${V.spans.refits} REFITS</span></div><p class="explain">${esc(V.spans.procedure)}</p></section>
      <div class="section-divider"></div><section id="farm-panel"><div class="panel-top"><span class="small-caps">FARM / ROUTE RULE</span><span class="fit-badge">${V.verdicts.FARM} FARM</span></div><p class="explain">POOL ${pc(a.pool_pct)} · COMP ${pc(a.comp_pct)} of TVL<br>Pilot ${money(a.deployed_capital_usd)} · sunk ${money(a.sunk_cost_usd)}<br>${a.active_hours}h · ${a.holding_days}d · T-bill ${pc(a.t_bill_annual_rate)}/year</p>${table(['POOL ↓ / COMP →',...a.comp_pct_grid.map(pc)],gridTotals,'sensitivity')}<p class="explain">FARM counts at the same pilot. <b>FARM</b> requires a documented participation route for the category <i>and</i> positive economics in every grid cell; a route that is not documented leaves the row WATCH even when the arithmetic is positive. ${D.rows.filter(r=>r.grid_wins===r.grid_cells&&r.verdict==='WATCH').length} rows clear all nine cells but stay WATCH for want of a documented route.</p><div class="honesty"><p>${D.excluded.length} excluded-category rows: WATCH, ${money(0)} deployed. Routes are category templates, not per-protocol access manifests; rewards, eligibility and access are unverified. Principal loss and wage cost are omitted.</p></div></section>`;
  }
  function field(r,k){
    if(k==='name')return r.name.toLowerCase();if(k==='rank')return rankOf(r)??Infinity;
    if(k==='value')return valueOf(r)??-Infinity;
    if(k==='odds')return r.odds??-Infinity;if(k==='net')return r.implied_value_usd?E.farm(r,V,V.assumptions.pool_pct,V.assumptions.comp_pct,V.assumptions.deployed_capital_usd).net_hour:-Infinity;
    if(k==='delta')return delta(r)??-Infinity;if(k==='span')return r.rank_v==null?Infinity:(spanOf(r)||[Infinity])[0];
    if(k==='verdict')return E.tier(r);return r.tvl_usd;
  }
  function renderTable(){
    const isRecorded=state.lane==='recorded';
    const columns=isRecorded?[['rank','#'],['name','PROTOCOL'],['tvl','TVL'],['age','AGE'],['value','RECORDED CAP']]:[['rank','#'],['name','PROTOCOL'],['tvl','TVL'],['odds','p'],['value',state.order==='p'?'V × p':'V'],['delta','Δ RANK'],['span','REFIT SPAN'],['verdict','VERDICT'],['net','NET / H']];
    $('columns').innerHTML='<tr>'+columns.map(([k,l])=>`<th scope="col" aria-sort="${state.sort===k?state.direction<0?'descending':'ascending':'none'}">${k==='span'?l:`<button data-sort="${k}">${l}${state.sort===k?state.direction<0?' ↓':' ↑':''}</button>`}</th>`).join('')+'</tr>';
    const q=state.q.trim().toLowerCase();
    filtered=laneRows().filter(r=>(!q||[r.name,r.slug,r.category,...r.chains].join(' ').toLowerCase().includes(q))&&(!state.category||r.category===state.category)&&(!state.chain||r.chains.includes(state.chain))&&(!state.verdict||E.tier(r)===state.verdict))
      .sort((a,b)=>{const x=field(a,state.sort),y=field(b,state.sort);return (x<y?-1:x>y?1:0)*state.direction||(a.slug<b.slug?-1:a.slug>b.slug?1:0);});
    $('body').innerHTML=filtered.map((r,i)=>{const f=r.implied_value_usd?E.farm(r,V,V.assumptions.pool_pct,V.assumptions.comp_pct,V.assumptions.deployed_capital_usd):null,sp=spanOf(r);
      return `<tr data-slug="${esc(r.slug)}" class="${state.selected===r.slug?'chosen':''}"><td>${isRecorded?(i+1):(rankOf(r)??'—')}</td><td><button class="protocol-button" data-open="${esc(r.slug)}">${r.watchlist?'<span class="watch-dot" aria-label="Watchlist"></span>':''}${esc(r.name)}</button><span class="row-meta" title="${esc(r.chains.join(', '))}">${esc(r.category)} · ${esc(r.chains.slice(0,2).join(', '))}${r.chains.length>2?' +'+(r.chains.length-2):''}</span></td><td>${usd(r.tvl_usd)}</td>${isRecorded?`<td>${r.age_days===null?'Unknown':r.age_days+'d'}</td><td>${r.mcap_usd>0?usd(r.mcap_usd):'Identifier only'}</td>`:`<td class="odds">${pc(r.odds)}</td><td class="index-value" title="${money(valueOf(r))}">${usd(valueOf(r))}</td><td class="rank-delta">${deltaCell(r)}</td><td class="rank-interval">${sp?sp[0]===sp[1]?'#'+sp[0]:'#'+sp[0]+'–'+sp[1]:'—'}</td><td>${badge(r)}</td><td class="${f&&f.net_hour>=0?'positive':'negative'}">${f?money(f.net_hour):'—'}</td>`}</tr>`;}).join('');
    $('table').hidden=!filtered.length;$('empty').hidden=!!filtered.length;
    $('result-count').textContent=`${filtered.length} / ${laneRows().length} protocols · `+([state.q,state.category,state.chain,state.verdict].filter(Boolean).join(' · ')||labels[state.lane]);
    $('order-v').setAttribute('aria-pressed',state.order==='v');$('order-p').setAttribute('aria-pressed',state.order==='p');
  }
  function reset(){['q','category','chain','verdict'].forEach(k=>state[k]='');options();renderTable();persist();}
  function showDialog(id){$(id).querySelector('[data-close]').onclick=()=>$(id).close();if(!$(id).open)$(id).showModal();$(id).querySelector('.dialog-scroll').scrollTop=0;}
  function openProtocol(slug){
    const r=all.find(p=>p.slug===slug);if(!r)return;
    lastFocus=document.activeElement;state.selected=slug;persist();renderTable();
    const a=V.assumptions;let content;
    if(r.verdict==null){
      content=`<div class="why-now">Token identifier recorded; outside the candidate model ranking.</div><section class="summary-card">${row('TVL',money(r.tvl_usd))}${row('Recorded cap',r.mcap_usd>0?money(r.mcap_usd):'Unavailable / nonpositive')}${row('Symbol / CoinGecko',esc(r.symbol)+' / '+esc(r.gecko_id))}${fine('No candidate conditional value, priority index or farming action is assigned to a token-recorded row.')}</section>`;
    }else{
      const w=E.worksheet(r,V),x=E.decomposition(r,V),s=E.score(r,V),input=E.inputs(r,V),b=E.band(r,V);
      const imputed=r.age_days===null?'age imputed at fitted median':'age observed';
      const factors=[['Kept value · ln TVL',x.valueLog],...['Odds · ln TVL','Odds · age','Odds · chains','Odds · growth','Odds · category'].map((k,i)=>[k,x.contributions[i]])];
      const error=Math.abs(x.reconstructed/r.implied_value_usd-1),match=error<1e-10;
      const g=E.grid(r,V);
      const gtable=table(['POOL ↓ / COMP →',...a.comp_pct_grid.map(pc)],g.map((line,i)=>[pc(a.pool_pct_grid[i]),...line.map(c=>`<span class="${c.isFarm?'positive':'negative'}">${money(c.net)}</span>`)]),'sensitivity');
      const farmRows=[['Route',esc(w.route)+(r.route_documented?' · documented':' · not documented')],['Worksheet status',esc(w.status)],['Transactions / friction',`${w.tx} tx · ${w.bps} bps`],['Days / active minutes',`${w.days}d · ${w.mins} min`],['Gas across chains',money(w.gas)],['Cash cost',money(w.cash)],['Carry 4% simple',money(w.carry)],['Labor @ $12/h',money(w.labor)],['Total cost',money(w.total)],['Gross scenario reward',money(w.gross)],['Net after cost',money(w.net)],['Net / active hour',money(w.net_hour)],['Farmer-pool own share',share(w.share)],['Grid cells FARM',`${r.grid_wins} / ${r.grid_cells}`]];
      content=`<div class="why-now">${badge(r)} <b>V rank ${r.rank_v} → V×p rank ${r.rank_p} · Δ ${delta(r)>0?'+':''}${delta(r)}</b><p>Default order is V; alternative V × p, a peer-weighted priority index. FARM needs a documented route and a positive grid; an unproven route is WATCH even when the arithmetic is positive.</p></div><div class="detail-grid"><div><h3>Value decomposition</h3><section class="summary-card"><span class="small-caps">CONDITIONAL VALUE V / RAW PEER ODDS</span><div class="big-number">${money(r.conditional_value_usd)}</div>${row('Priority index V × p',money(r.implied_value_usd))}${row('Peer prevalence p',pc(r.odds))}${row('Refit span · V',spanOf(r,'v').join('–'))}${row('Refit span · V × p',spanOf(r,'p').join('–'))}${row('80% band [V/band, V×band]',`${usd(b[0])} – ${usd(b[1])}`)}${fine(`Five cohort-deletion refits of both fits, reranking all 198 candidates: coefficient uncertainty, not comparator bootstrap.`)}</section><section class="summary-card">${row('Reference implied value',money(x.reference))}${table(['Shapley contribution','Δ ln(I)','Multiplier'],factors.map(([k,n])=>[k,signed(n),'×'+Math.exp(n).toFixed(6)]),'decomposition')}${row('Sum log contributions',signed(x.valueLog+x.contributions.reduce((a,b)=>a+b,0)))}${row('Reconstructed V × p',money(x.reconstructed))}${fine(`<span id="decomposition-check" data-pass="${match}">${match?'PASS':'FAIL'} · relative reconstruction error ${error.toExponential(2)}</span>`)}${fine('TVL contribution uses the value-training median. Odds factors are exact Shapley contributions to log probability; odds ratios do not multiply into probabilities.')}</section><details open><summary>Fitted value & raw logit terms</summary>${row('Value intercept',num(V.value.intercept))}${row('Value TVL log contribution',signed(V.value.coef.ln_tvl*input.ln_tvl))}${row('Value log sum',signed(Math.log(r.conditional_value_usd)))}${row('Logit intercept',num(V.odds.intercept))}${['ln_tvl','age_years','ln1p_chains','growth'].map(k=>row(esc(k)+' logit contribution',signed(V.odds.coef[k]*input[k]))).join('')}${row('Category logit contribution',signed(V.odds.coef['category:'+r.category]||0))}${row('Logit sum → sigmoid',signed(s.eta)+' → '+share(s.p))}${fine(imputed+'; growth '+(r.change_7d===null?'imputed at fitted median':esc(r.change_7d)+'% over seven days')+'. Listing age is not launch age.')}</details></div><div><h3>Farm worksheet / ${esc(E.tier(r))}</h3><section class="summary-card farm-math">${farmRows.map(([k,n])=>row(k,n)).join('')}${fine(`Reward = V × p × ${pc(a.pool_pct)} × D / (D + ${pc(a.comp_pct)} × TVL). Cost = cash + carry + labor. Net/hour uses ${w.mins} active minutes.`)}</section><h3>Grid verdicts</h3><section class="summary-card">${gtable}${fine(`Each cell is the net reward at that pool/comp pair. ${r.grid_wins}/${r.grid_cells} cells are FARM. FARM as a verdict additionally requires a documented route.`)}</section><h3>Worksheet steps</h3><ol class="farm-list">${r.farm_steps.map(t=>`<li>${esc(t)}</li>`).join('')}</ol>${fine('Scenario arithmetic: principal loss, taxes, contract risk and unknown allocation are omitted; peer prevalence is not a launch or reward probability.')}</div></div>`;
    }
    $('protocol-dialog').innerHTML=`<div class="dialog-head"><div><span class="small-caps">PROTOCOL NOTE / V5 ${r.rank_v!=null?' / V RANK '+r.rank_v:''}</span><h2 id="detail-title">${esc(r.name)}</h2><p>${esc(r.category)} · ${esc(r.chains.join(', '))}</p></div><button class="close-button" data-close>Close ×</button></div><div class="dialog-scroll">${content}</div>`;
    showDialog('protocol-dialog');
  }
  function audit(){
    const watch9=D.rows.filter(r=>r.grid_wins===r.grid_cells&&r.verdict==='WATCH').length;
    $('audit-dialog').innerHTML=`<div class="dialog-head"><div><span class="small-caps">METHOD NOTE / V5</span><h2 id="audit-title">Two orderings. One audit read.</h2></div><button data-close>Close ×</button></div><div class="dialog-scroll"><section class="audit-block"><h3>Disjoint split before selection</h3><p>Peers are hashed by token group into development / calibration / audit before any term is chosen. Selection sees dev only; the ship fit uses dev+cal; audit rows are fitted by nothing and read once. Group overlaps: ${V.split.overlaps.join(' / ')} across ${V.split.groups} groups.</p><h3>Two orderings</h3><p>Default order is V; alternative V × p, a peer-weighted priority index. p is the share of peers that already carry a token — calling it a launch or airdrop value is a target error. Audit compares V, V × p and V_robust × p against realised peer cap; V ranks best, so V is the default rather than a claim that V × p predicts cap.</p><h3>FARM needs a route</h3><p>${V.verdicts.FARM} rows are FARM: a documented participation route for the category and positive economics in every grid cell. ${watch9} more clear all nine cells and stay WATCH because their category route is undocumented. A positive simulation is not a participation path.</p><h3>Band and spans</h3><p>The 80% band is a calibration quantile of |residual|, factor ${V.calibration.band_factor.toFixed(4)}; audit hit-rate ${V.audit.band_hits}/${V.audit.n} is reported as it falls. Spans come from ${V.spans.refits} cohort-deletion refits of both fits, reranking all 198 candidates; not a comparator bootstrap.</p><h3>Limits</h3><p>The audit set is small (${V.audit.n} peers) and shares no token group with anything fitted. Audit metrics compare predictions to current cap of peers that already carry tokens; they do not validate a launch forecast. Category routes are templates, not per-protocol manifests. Farm economics are scenario arithmetic.</p><p>Full precision: <a href="evidence.js">compact evidence.js ↗</a>. Board data: <a href="../board.json">board.json ↗</a>.</p></section></div>`;showDialog('audit-dialog');
  }
  function csv(){
    const keys=['rank','name','slug','category','tvl_usd','change_7d','age_days','odds','conditional_value_usd','implied_value_usd','tier'];
    const quote=v=>'"'+String(v??'').replace(/"/g,'""')+'"';
    const text=keys.join(',')+'\n'+filtered.map(r=>keys.map(k=>quote(r[k])).join(',')).join('\n')+'\n';
    const link=document.createElement('a'),url=URL.createObjectURL(new Blob([text],{type:'text/csv;charset=utf-8'}));
    link.href=url;link.download='signal-ledger-v5-'+state.lane+'.csv';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  window.LEDGER_VERIFY=integrity;
  readLocation();kpis();orderings();integrity();lanes();options();model();renderTable();if(state.selected)openProtocol(state.selected);
  $('search').oninput=e=>{state.q=e.target.value;renderTable();persist();};
  ['category','chain','verdict'].forEach(k=>$(k).onchange=e=>{state[k]=e.target.value;renderTable();persist();});
  $('clear').onclick=reset;$('empty-clear').onclick=reset;$('audit-button').onclick=audit;$('export').onclick=csv;
  $('order-v').onclick=()=>{state.order='v';state.sort='rank';state.direction=1;renderTable();persist();};
  $('order-p').onclick=()=>{state.order='p';state.sort='rank';state.direction=1;renderTable();persist();};
  $('lanes').onclick=e=>{const b=e.target.closest('[data-lane]');if(!b)return;state.lane=b.dataset.lane;state.sort='rank';state.direction=1;reset();lanes();};
  $('columns').onclick=e=>{const b=e.target.closest('[data-sort]');if(!b)return;const k=b.dataset.sort;state.direction=state.sort===k?-state.direction:k==='name'||k==='rank'||k==='span'?1:-1;state.sort=k;renderTable();document.querySelector(`[data-sort="${k}"]`).focus();};
  $('body').onclick=e=>{const tr=e.target.closest('[data-slug]');if(tr)openProtocol(tr.dataset.slug);};
  $('orderings').onclick=e=>{const b=e.target.closest('[data-open]');if(b)openProtocol(b.dataset.open);};
  $('protocol-dialog').addEventListener('close',()=>{state.selected='';persist();renderTable();if(lastFocus?.isConnected)lastFocus.focus();});
  window.addEventListener('hashchange',()=>{readLocation();lanes();options();renderTable();if(state.selected)openProtocol(state.selected);else if($('protocol-dialog').open)$('protocol-dialog').close();});
})();
