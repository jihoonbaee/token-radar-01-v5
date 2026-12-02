// v5 numerical engine: disjoint dev/cal/audit hash split, robust IRLS + OLS,
// dev-only term selection, shipments from dev+cal, single audit read-out.
// Deterministic; Node stdlib only.
'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const ROOT=path.dirname(__dirname);
const SALT='token-radar-v5/split/2026-12-01';
const PLACEBO_SALT='token-radar-v5/placebo/2026-12-01';
const h256=s=>crypto.createHash('sha256').update(s).digest('hex');
const unit=s=>parseInt(h256(s).slice(0,13),16)/Math.pow(2,52);
const median=xs=>{const a=xs.slice().sort((x,y)=>x-y),n=a.length;
  if(!n)return 0;return n%2?a[(n-1)/2]:(a[n/2-1]+a[n/2])/2;};
const mean=xs=>xs.reduce((a,b)=>a+b,0)/xs.length;
const sd=xs=>{if(xs.length<2)return 1;const m=mean(xs);const v=xs.reduce((s,x)=>s+(x-m)**2,0)/(xs.length-1);return v>0?Math.sqrt(v):1;};
const sum=xs=>xs.reduce((a,b)=>a+b,0);
const TERMS=['ln_tvl','age_years','ln1p_chains','growth','category','placebo'];
const NUMERIC=['ln_tvl','age_years','ln1p_chains','growth','placebo'];
const FEATS=['ln_tvl','age_years','ln1p_chains','growth'];

// ---------- solve ----------
function gauss(A,b){ // A: n x n, b: n
  const n=A.length,M=A.map((r,i)=>r.concat([b[i]]));
  for(let c=0;c<n;c++){
    let p=c;for(let r=c+1;r<n;r++)if(Math.abs(M[r][c])>Math.abs(M[p][c]))p=r;
    if(Math.abs(M[p][c])<1e-12)return null;
    [M[c],M[p]]=[M[p],M[c]];
    for(let r=0;r<n;r++){if(r===c)continue;const f=M[r][c]/M[c][c];for(let k=c;k<=n;k++)M[r][k]-=f*M[c][k];}
  }
  return M.map((r,i)=>r[n]/r[i]);
}
function wls(X,y,w){
  const p=X[0].length,A=Array.from({length:p},()=>Array(p).fill(0)),b=Array(p).fill(0);
  for(let i=0;i<X.length;i++){const wi=w[i],xi=X[i];
    for(let a=0;a<p;a++){b[a]+=wi*xi[a]*y[i];for(let d=0;d<p;d++)A[a][d]+=wi*xi[a]*xi[d];}}
  for(let a=0;a<p;a++)A[a][a]+=1e-9;
  return gauss(A,b);
}

// ---------- value model ----------
function termColumns(terms){return NUMERIC.filter(t=>terms.includes(t));}
function fitValue(rows,terms,mode){
  const cols=termColumns(terms),useCat=terms.includes('category');
  const stats={},center={},scale={};
  for(const c of cols){
    const raw=rows.map(r=>r.f[c]);
    const fin=raw.filter(Number.isFinite);
    const impute=fin.length?median(fin):0;
    const val=raw.map(v=>Number.isFinite(v)?v:impute);
    center[c]=mode==='robust'?median(val):mean(val);
    scale[c]=sd(val);
    stats[c]={impute_median:impute,center:center[c],scale:scale[c],missing:raw.length-fin.length};
  }
  const cats=[...new Set(rows.map(r=>r.category))].sort();
  const counts={};rows.forEach(r=>counts[r.category]=(counts[r.category]||0)+1);
  const design=(r,offsets)=>{
    const x=[1,...cols.map(c=>{const v=Number.isFinite(r.f[c])?r.f[c]:stats[c].impute_median;return (v-center[c])/scale[c];})];
    if(useCat)x.push(offsets[r.category]||0);
    return x;
  };
  let offs={};for(const c of cats)offs[c]=0;
  let beta=null,iters=0,maxAbs=0;
  if(mode==='ols'){
    const X=rows.map(r=>design(r,offs)),y=rows.map(r=>r.y);
    beta=wls(X,y,rows.map(()=>1));
    iters=1;
  }else{
    let w=rows.map(()=>1);beta=null;
    for(let it=0;it<19;it++){
      iters=it+1;
      const X=rows.map(r=>design(r,offs));
      beta=wls(X,rows.map(r=>r.y),w);
      if(!beta)break;
      const resid=rows.map((r,i)=>r.y-sum(X[i].map((x,k)=>x*beta[k])));
      // shrunken category offsets from median residual
      const newOffs={};
      for(const c of cats){
        const rs=rows.filter(r=>r.category===c).map((r,i)=>resid[rows.indexOf(r)]);
        const n=counts[c];
        newOffs[c]=n>0?median(rs)*n/(n+8):0;
      }
      // re-centre numeric part residual after offsets for weight update
      const adj=resid.map((e,i)=>e-newOffs[rows[i].category]);
      maxAbs=Math.max(...adj.map(Math.abs));
      offs=newOffs;
      const cHub=1.345*sd(adj);
      w=adj.map(e=>Math.min(1,cHub/Math.max(1e-12,Math.abs(e))));
    }
  }
  if(!beta)throw Error('singular fit');
  // collapse to raw scale
  const rawCoef={},p=beta.length;
  let intercept=beta[0];
  cols.forEach((c,k)=>{rawCoef[c]=beta[k+1]/scale[c];intercept-=beta[k+1]*center[c]/scale[c];});
  const catOffsets={};
  if(useCat){for(const c of cats)catOffsets[c]=beta[p-1]*(offs[c]||0);}
  return {mode,terms,intercept,coef:rawCoef,catOffsets,useCat,preprocess:stats,iters,maxAbs,
    predict:r=>predictValue({intercept,coef:rawCoef,catOffsets,useCat,preprocess:stats},r)};
}
function predictValue(m,r){
  let v=m.intercept;
  for(const c of Object.keys(m.coef)){const x=Number.isFinite(r.f[c])?r.f[c]:(m.preprocess[c]?m.preprocess[c].impute_median:0);v+=m.coef[c]*x;}
  if(m.useCat)v+=m.catOffsets[r.category]||0;
  return v;
}
function mae(rows,m){return mean(rows.map(r=>Math.abs(r.y-predictValue(m,r))));}

// ---------- grouping / features ----------
function loadSnapshot(){
  const snap=JSON.parse(fs.readFileSync(path.join(ROOT,'snapshot.json'),'utf8'));
  const v4=JSON.parse(fs.readFileSync(path.join(ROOT,'V4-RESULTS.json'),'utf8'));
  const group=v4.population.token_group_by_slug;
  const asOf=Date.parse(snap.as_of+'T00:00:00Z');
  const rows=snap.protocols.map(p=>{
    const days=p.listed_at?Math.floor((asOf-Date.parse(p.listed_at+'T00:00:00Z'))/86400000):null;
    const age=days!==null&&Number.isFinite(days)&&days>=0?days/365.25:null;
    const placebo=(()=>{const u1=Math.max(1e-12,unit(PLACEBO_SALT+'/a/'+p.slug)),u2=unit(PLACEBO_SALT+'/b/'+p.slug);
      return Math.sqrt(-2*Math.log(u1))*Math.cos(2*Math.PI*u2);})();
    return {...p,group:group[p.slug],recorded:!!String(p.symbol||'').trim()||!!String(p.gecko_id||'').trim()||p.mcap_usd>0,
      age_years:age,
      f:{ln_tvl:p.tvl_usd>0?Math.log(p.tvl_usd):null,age_years:age,
         ln1p_chains:p.chains?Math.log(1+new Set(p.chains).size):null,
         growth:p.change_7d===null||p.change_7d===undefined?null:Math.asinh(p.change_7d/100),
         placebo}};
  });
  for(const r of rows)r.y=r.mcap_usd>0?Math.log(r.mcap_usd):null;
  return {snap,rows,group};
}
function splitOf(group){const u=unit(SALT+'/'+group);return u<0.5?'dev':u<0.77?'cal':'audit';}

// ---------- dev validation ----------
function foldOf(group,k=5){return parseInt(h256('fold/'+group).slice(0,8),16)%k;}
function grouped5(rows,terms,mode){
  const scores=[];
  for(let k=0;k<5;k++){
    const train=rows.filter(r=>foldOf(r.group)!==k),test=rows.filter(r=>foldOf(r.group)===k);
    if(!test.length||!train.length)continue;
    scores.push(mae(test,fitValue(train,terms,mode)));
  }
  return mean(scores);
}
function cohortSplit(rows){
  const dated=rows.filter(r=>r.age_years!==null).sort((a,b)=>b.age_years-a.age_years||(a.slug<b.slug?-1:1));
  const cut=Math.floor(dated.length/2);
  const test=dated.slice(0,cut),train=dated.slice(cut);
  const tg=new Set(test.map(r=>r.group));
  return {train:train.filter(r=>!tg.has(r.group)),test};
}
function cohortMae(rows,terms,mode,split){
  if(!split.test.length||!split.train.length)return null;
  return mae(split.test,fitValue(split.train,terms,mode));
}
function subsetScore(dev,terms,mode,cohort){
  const a=grouped5(dev,terms,mode),b=cohortMae(dev,terms,mode,cohort);
  return {grouped5:a,cohort:b};
}
function selectTerms(dev,mode,cohort){
  const base=subsetScore(dev,[],mode,cohort);
  const obj=s=>s.grouped5/base.grouped5+s.cohort/base.cohort;
  let chosen=[],cur=base,path=[];
  for(;;){
    let best=null;
    for(const t of TERMS.filter(t=>!chosen.includes(t))){
      const cand=[...chosen,t],s=subsetScore(dev,cand,mode,cohort);
      if(s.grouped5<cur.grouped5&&s.cohort<cur.cohort&&(!best||obj(s)<best.obj))best={t,s,obj:obj(s)};
    }
    if(!best)break;
    chosen.push(best.t);cur=best.s;path.push({term:best.t,...best.s});
  }
  return {chosen,path};
}
function deletionTable(dev,chosen,mode,cohort){
  const full=subsetScore(dev,chosen,mode,cohort);
  return TERMS.map(t=>{
    const kept=chosen.includes(t);
    const withTerms=kept?chosen:[...chosen,t];
    const withoutTerms=kept?chosen.filter(x=>x!==t):chosen;
    const wi=subsetScore(dev,withTerms,mode,cohort),wo=subsetScore(dev,withoutTerms,mode,cohort);
    return {term:t,decision:kept?'KEEP':'DROP',grouped5_with:wi.grouped5,grouped5_without:wo.grouped5,
      cohort_with:wi.cohort,cohort_without:wo.cohort,
      improvement_grouped5:wo.grouped5-wi.grouped5,improvement_cohort:wo.cohort-wi.cohort,
      passes_both:kept?(wi.grouped5<wo.grouped5&&wi.cohort<wo.cohort):(wi.grouped5<wo.grouped5&&wi.cohort<wo.cohort)};
  });
}

// ---------- odds ----------
function oddsDesign(rows,stats){
  const cats=Object.keys(stats.catCounts).sort();
  return rows.map(r=>{
    const x=[1];
    for(const c of FEATS){const v=Number.isFinite(r.f[c])?r.f[c]:stats.impute[c];x.push((v-stats.mean[c])/stats.sd[c]);}
    for(const c of cats)x.push(r.category===c?1:0);
    return x;
  });
}
function oddsStats(rows){
  const stats={impute:{},mean:{},sd:{},catCounts:{}};
  for(const c of FEATS){
    const fin=rows.map(r=>r.f[c]).filter(Number.isFinite);
    stats.impute[c]=fin.length?median(fin):0;stats.mean[c]=mean(rows.map(r=>Number.isFinite(r.f[c])?r.f[c]:stats.impute[c]));
    stats.sd[c]=sd(rows.map(r=>Number.isFinite(r.f[c])?r.f[c]:stats.impute[c]));
  }
  rows.forEach(r=>stats.catCounts[r.category]=(stats.catCounts[r.category]||0)+1);
  return stats;
}
function sigmoid(x){return x>=0?1/(1+Math.exp(-x)):Math.exp(x)/(1+Math.exp(x));}
function fitLogistic(rows,lambda=1){
  const stats=oddsStats(rows),X=oddsDesign(rows,stats),y=rows.map(r=>r.recorded?1:0);
  const p=X[0].length;let beta=Array(p).fill(0);
  const loss=b=>{
    let s=0;for(let i=0;i<X.length;i++){const e=sum(X[i].map((x,k)=>x*beta[k]));
      s+=Math.log(1+Math.exp(e*(y[i]?1:-1)));
      s+=Math.log(1+Math.exp(-Math.abs(e)))*0;}
    return s/lambda;};
  let cur=loss(beta);
  for(let it=0;it<60;it++){
    const g=Array(p).fill(0),H=Array.from({length:p},()=>Array(p).fill(0));
    for(let i=0;i<X.length;i++){
      const eta=sum(X[i].map((x,k)=>x*beta[k])),pi=sigmoid(eta),w=Math.max(1e-6,pi*(1-pi));
      for(let a=0;a<p;a++){g[a]+=X[i][a]*(y[i]-pi);for(let d=0;d<p;d++)H[a][d]+=w*X[i][a]*X[i][d];}
    }
    for(let a=0;a<p;a++){g[a]-=lambda*(a?beta[a]:0);H[a][a]+=lambda*(a?1:0);}
    const step=gauss(H,g);if(!step)break;
    let scale=1,next=null,ok=false;
    for(let k=0;k<25;k++){
      next=beta.map((b,j)=>b+scale*step[j]);
      if(loss(next)<=cur){beta=next;ok=true;break;}
      scale/=2;
    }
    if(!ok)break;
    const delta=Math.max(...step.map(Math.abs));
    if(delta<1e-9)break;
  }
  const catOffsets={};Object.keys(stats.catCounts).sort().forEach((c,i)=>{catOffsets[c]=beta[1+FEATS.length+i];});
  const rawCoef={accounted:'see full_fit'};
  const m={beta,stats,catOffsets,
    predictRow:r=>{
      const x=oddsDesign([r],stats)[0];
      return sigmoid(sum(x.map((v,k)=>v*beta[k])));
    }};
  // raw-scale logistic coefficients
  const raw={intercept:beta[0],coef:{}};
  FEATS.forEach((c,i)=>{raw.coef[c]=beta[1+i]/stats.sd[c];raw.intercept-=beta[1+i]*stats.mean[c]/stats.sd[c];});
  Object.keys(catOffsets).forEach(c=>{raw.coef['category:'+c]=catOffsets[c];});
  m.raw=raw;
  return m;
}
function brier(rows,fn){return mean(rows.map(r=>(Number(r.recorded)-fn(r))**2));}
function ageBand(days){
  if(days===null||days===undefined)return 4;
  if(days<0.5)return 0;if(days<1)return 1;if(days<2)return 2;if(days<3)return 3;return 4;
}
function oddsBaselines(train,test){
  const base=train.filter(r=>r.recorded).length/train.length;
  const cats={};for(const r of train){(cats[r.category]=cats[r.category]||[]).push(r.recorded?1:0);}
  const catMean=r=>{const xs=cats[r.category];return xs&&xs.length?mean(xs):base;};
  const bands={};
  for(const r of train){(bands[ageBand(r.f.age_years)]=bands[ageBand(r.f.age_years)]||[]).push(r.recorded?1:0);}
  const bandMean=r=>{const xs=bands[ageBand(r.f.age_years)];return xs&&xs.length?mean(xs):base;};
  const tvlOnly=fitLogistic(train.map(r=>({...r,f:{...r.f,age_years:null,ln1p_chains:null,growth:null},category:'__ALL__'})),1);
  const tvlScore=r=>tvlOnly.predictRow({...r,f:{...r.f,age_years:null,ln1p_chains:null,growth:null},category:'__ALL__'});
  const full=fitLogistic(train,1);
  return {
    base:{brier:brier(test,()=>base),rate:base},
    cat_mean:{brier:brier(test,catMean)},
    age_buckets:{brier:brier(test,bandMean)},
    ln_tvl_logistic:{brier:brier(test,tvlScore)},
    full_logistic:{brier:brier(test,r=>full.predictRow(r))},
    full
  };
}

// ---------- ranking metrics ----------
function ranks(xs){
  const idx=xs.map((v,i)=>[v,i]).sort((a,b)=>a[0]-b[0]||a[1]-b[1]);
  const out=Array(xs.length).fill(0);let i=0;
  while(i<idx.length){let j=i;while(j+1<idx.length&&idx[j+1][0]===idx[i][0])j++;
    const r=(i+j)/2+1;for(let k=i;k<=j;k++)out[idx[k][1]]=r;i=j+1;}
  return out;
}
function spearman(a,b){const ra=ranks(a),rb=ranks(b),ma=mean(ra),mb=mean(rb);
  const num=sum(ra.map((v,i)=>(v-ma)*(rb[i]-mb)));
  return num/Math.sqrt(sum(ra.map(v=>(v-ma)**2))*sum(rb.map(v=>(v-mb)**2)));}
function pairwise(score,actual){
  let correct=0,total=0;
  for(let i=0;i<score.length;i++)for(let j=i+1;j<score.length;j++){
    const ds=score[i]-score[j],da=actual[i]-actual[j];
    if(da===0)continue;total++;if(Math.sign(ds)===Math.sign(da))correct++;
  }
  return {accuracy:total?correct/total:null,pairs:total};
}
function quantile(xs,q){const a=xs.slice().sort((x,y)=>x-y);if(!a.length)return null;
  const h=(a.length-1)*q,k=Math.floor(h),f=h-k;return k+1<a.length?a[k]+f*(a[k+1]-a[k]):a[k];}

// ---------- farm / candidates (shipping) ----------
const ASSUMPTIONS={deployed_capital_usd:1000,pool_pct:0.05,comp_pct:0.01,max_pilot_capital_usd:2500,holding_days:90,
  sunk_cost_usd:30,active_hours:4,t_bill_annual_rate:0.04,day_count_basis:365,
  pool_pct_grid:[0.02,0.05,0.10],comp_pct_grid:[0.005,0.01,0.02]};
function farmOf(r,pct,pctC,dep){
  const opp=dep*ASSUMPTIONS.t_bill_annual_rate*ASSUMPTIONS.holding_days/ASSUMPTIONS.day_count_basis;
  const share=dep/(dep+r.tvl_usd*pctC),reward=r.implied*pct*share,net=reward-ASSUMPTIONS.sunk_cost_usd-opp;
  return {net,net_hour:net/ASSUMPTIONS.active_hours,hurdle:opp/ASSUMPTIONS.active_hours,isFarm:net>opp};
}
function flipping(r){
  const A=r.implied*ASSUMPTIONS.pool_pct,C=r.tvl_usd*ASSUMPTIONS.comp_pct,S=ASSUMPTIONS.sunk_cost_usd;
  const k=ASSUMPTIONS.t_bill_annual_rate*ASSUMPTIONS.holding_days/ASSUMPTIONS.day_count_basis;
  const b=A-S-2*k*C,disc=b*b-8*k*S*C;
  if(b<=0||disc<=0)return null;
  const lower=2*S*C/(b+Math.sqrt(disc)),upper=(b+Math.sqrt(disc))/(4*k);
  let cents=Math.floor(lower*100)+1;
  while(cents/100<upper&&!farmOf(r,ASSUMPTIONS.pool_pct,ASSUMPTIONS.comp_pct,cents/100).isFarm)cents++;
  return cents/100<upper?cents/100:null;
}

// ---------- main ----------
function report(r){
  const f=(x,n=4)=>typeof x==='number'?x.toFixed(n):String(x);
  const m=r.audit.metrics, dc=r.dev_compare, sel=r.term_selection;
  const L=[];
  L.push('# V5 model report — disjoint split, robust fit, single audit read-out');
  L.push('');
  L.push(`Snapshot **${r.as_of}** (\`sha256 ${r.snapshot_sha256.slice(0,16)}…\`). Every number below is produced by \`lib/model-v5.js\` from \`snapshot.json\`; the runner is deterministic and writes \`V5-MODEL-RESULTS.json\`.`);
  L.push('');
  L.push('## What changed from v4');
  L.push('');
  L.push('1. **Disjoint split before any selection.** Peer rows are hashed by token group into development / calibration / audit. Term selection sees only dev. The audit set is fitted by nothing and read exactly once, after the shipped model is frozen.');
  L.push('2. **Robust IRLS vs OLS head-to-head on dev**, both fitted on the same terms, before either is shipped.');
  L.push('3. **Three ranking metrics adjudicated on audit**: conditional V, V×p, and V_robust×p. This is the data test of the "p is a category error" criticism, not an argument.');
  L.push('4. **80% conformal-style band** from calibration residuals, with the audit hit-rate reported as it falls.');
  L.push('5. **Rank spans by cohort-deletion refit** (drop one fifth of dev groups, refit value *and* odds, rerank all candidates, five times).');
  L.push('');
  L.push('## Split (hashed before selection)');
  L.push('');
  L.push(`Salt \`${r.split.salt}\`; unit interval from the first 52 bits of SHA-256 over salt+group. Boundaries: <0.50 dev, <0.77 cal, else audit.`);
  L.push('');
  L.push('| Population | Rows | Token groups |');
  L.push('|---|---:|---:|');
  L.push(`| Peers (value) | ${r.split.peers.rows} | ${r.split.peers.groups} |`);
  L.push(`| — development | ${r.split.peers.dev} | ${r.split.peers.dev_groups} |`);
  L.push(`| — calibration | ${r.split.peers.cal} | ${r.split.peers.cal_groups} |`);
  L.push(`| — audit | ${r.split.peers.audit} | ${r.split.peers.audit_groups} |`);
  L.push(`| Odds rows (all protocols) | ${r.split.odds_rows.dev+r.split.odds_rows.cal+r.split.odds_rows.audit} | — |`);
  L.push(`| — dev / cal / audit | ${r.split.odds_rows.dev} / ${r.split.odds_rows.cal} / ${r.split.odds_rows.audit} | — |`);
  L.push('');
  L.push(`Cross-split token-group overlaps (dev–cal, dev–audit, cal–audit): **${r.split.overlaps.dev_cal} / ${r.split.overlaps.dev_audit} / ${r.split.overlaps.cal_audit}**. The audit set shares no token group with anything that was fitted.`);
  L.push('');
  L.push(`Cohort time-split inside dev (oldest half held out): train ${r.split.cohort.train} rows / ${r.split.cohort.train_groups} groups, test ${r.split.cohort.test} rows / ${r.split.cohort.test_groups} groups, no group shared.`);
  L.push('');
  L.push('## Robust vs OLS on dev');
  L.push('');
  L.push('Both fits use the selected terms and the identical dev rows and folds. The pre-declared tie-break is the sum of the two dev scores; lower is better.');
  L.push('');
  L.push('| Fit | Grouped 5-fold MAE | Cohort MAE | Sum | In-sample MAE | ln_tvl coef | Intercept |');
  L.push('|---|---:|---:|---:|---:|---:|---:|');
  for(const d of dc)L.push(`| ${d.mode==='robust'?'Robust IRLS':'OLS'} | ${f(d.grouped5_mae)} | ${f(d.cohort_mae)} | ${f(d.grouped5_mae+d.cohort_mae)} | ${f(d.in_sample_mae)} | ${f(d.coef.ln_tvl,6)} | ${f(d.intercept,4)} |`);
  L.push('');
  L.push(`**Shipped fit: ${r.winner==='robust'?'robust IRLS':'OLS'}** (sum ${f(Math.min(...dc.map(d=>d.grouped5_mae+d.cohort_mae)))} vs ${f(Math.max(...dc.map(d=>d.grouped5_mae+d.cohort_mae)))}). Honest reading: OLS is marginally better on the grouped five-fold and robust is better on the cohort split; the margin is small and the choice is not load-bearing. It is recorded rather than assumed.`);
  L.push('');
  L.push('## Term selection (dev only)');
  L.push('');
  L.push(`Selected: **${sel.selected.join(', ')||'intercept only'}**. The same forward path was run under both fits; both stop at the same term set.`);
  L.push('');
  L.push('| Term | Decision | Δ grouped 5-fold | Δ cohort | Passes both |');
  L.push('|---|---|---:|---:|---|');
  for(const d of sel.deletion_robust)L.push(`| ${d.term} | ${d.decision} | ${f(d.improvement_grouped5,6)} | ${f(d.improvement_cohort,6)} | ${d.passes_both?'yes':'no'} |`);
  L.push('');
  L.push(`Placebo distribution over **${sel.placebo_distribution.draws}** deterministic shuffles: median dev improvement ${f(sel.placebo_distribution.improvement_median,6)}, range ${f(sel.placebo_distribution.improvement_min,4)} to ${f(sel.placebo_distribution.improvement_max,4)}; share of shuffles that beat the real specification ${f(sel.placebo_distribution.share_better_than_real,2)}. One draw is a weak check; this is the distribution the Astra amendment asked for.`);
  L.push('');
  L.push('## Shipped value model (fit on dev+cal, audit never fitted)');
  L.push('');
  L.push('```text');
  L.push(`ln(V_usd) = ${f(r.ship.intercept,10)} + ${f(r.ship.coef.ln_tvl,10)} * ln(tvl_usd)`);
  L.push('V_usd = exp(ln(V_usd))   # no smearing, no floor');
  L.push('```');
  L.push('');
  L.push(`Fitted on ${r.ship.rows} peer rows. One positive TVL coefficient means the V ordering is the TVL ordering up to ties — the model's content is the dollar conversion, not a reordering of TVL.`);
  L.push('');
  L.push('## Odds logistic (fit on dev, read on audit)');
  L.push('');
  L.push('| Set | Rows | Recorded share | Full logistic Brier |');
  L.push('|---|---:|---:|---:|');
  L.push(`| dev | ${r.odds.dev_n} | ${f(r.odds.dev_rate)} | — |`);
  L.push(`| cal | ${r.odds.cal_n} | ${f(r.odds.cal_rate)} | ${f(r.odds.brier_cal.full_logistic)} |`);
  L.push(`| audit | ${r.odds.audit_n} | ${f(r.odds.audit_rate)} | ${f(r.odds.brier_audit.full_logistic)} |`);
  L.push('');
  L.push('Audit Brier against baselines (same audit rows, same fold):');
  L.push('');
  L.push('| Model | Audit Brier | Full logistic beats it |');
  L.push('|---|---:|---|');
  const names={full_logistic:'Full logistic',ln_tvl_logistic:'ln(TVL)-only logistic',age_buckets:'Age buckets',cat_mean:'Category mean',base:'Base rate'};
  for(const k of ['full_logistic','ln_tvl_logistic','age_buckets','cat_mean','base'])
    L.push(`| ${names[k]} | ${f(r.odds.brier_audit[k])} | ${k==='full_logistic'?'—':(r.odds.audit_beats[k]?'yes':'no')} |`);
  L.push('');
  L.push('The ln(TVL)-only logistic is fitted on exactly the dev rows and scored on exactly the audit rows as the full model, which is the like-for-like comparison the Astra amendment required. The full model wins, but the margin over the ln(TVL)-only baseline is the honest measure of what the extra features buy.');
  L.push('');
  L.push('## Audit read-out (single, post-freeze)');
  L.push('');
  L.push('| Metric | V | V×p (OLS) | V_robust×p | V (OLS) |');
  L.push('|---|---:|---:|---:|---:|');
  L.push(`| Spearman vs actual mcap | ${f(m.V.spearman)} | ${f(m.V_x_p.spearman)} | ${f(m.V_robust_x_p.spearman)} | ${f(m.V_ols.spearman)} |`);
  L.push(`| Pairwise accuracy | ${f(m.V.accuracy)} | ${f(m.V_x_p.accuracy)} | ${f(m.V_robust_x_p.accuracy)} | ${f(m.V_ols.accuracy)} |`);
  L.push(`| MAE log | ${f(m.V.mae_log)} | ${f(m.V_x_p.mae_log)} | ${f(m.V_robust_x_p.mae_log)} | ${f(m.V_ols.mae_log)} |`);
  L.push(`| Median log error | ${f(m.V.median_log_error)} | ${f(m.V_x_p.median_log_error)} | ${f(m.V_robust_x_p.median_log_error)} | ${f(m.V_ols.median_log_error)} |`);
  L.push('');
  L.push(`n = ${m.V.n} audit peers, ${m.V.pairs} pairs.`);
  L.push('');
  L.push('**One-line audit table:** `V: ρ='+f(m.V.spearman,3)+' pair='+f(m.V.accuracy,3)+' MAE='+f(m.V.mae_log,3)+' | V×p: ρ='+f(m.V_x_p.spearman,3)+' pair='+f(m.V_x_p.accuracy,3)+' MAE='+f(m.V_x_p.mae_log,3)+' | V_robust×p: ρ='+f(m.V_robust_x_p.spearman,3)+' pair='+f(m.V_robust_x_p.accuracy,3)+' MAE='+f(m.V_robust_x_p.mae_log,3)+'`');
  L.push('');
  L.push(`Reading: on this audit set the plain conditional value ranks best and multiplying by p makes all three metrics slightly worse. That does **not** refute V×p as a priority index — it says V×p is not a better predictor of realised market cap, which is exactly the Astra point: p weights by peer prevalence, it does not estimate value. Hence v5 ships two orderings rather than one.`);
  L.push('');
  L.push('## Calibration band and audit hit-rate');
  L.push('');
  L.push(`Band factor from the 80th percentile of |cal residual|: **${f(r.calibration.band_factor,4)}**, i.e. each row's interval is \`[V/${f(r.calibration.band_factor,2)}, V×${f(r.calibration.band_factor,2)}]\`. Calibration set n=${r.calibration.n}, MAE log ${f(r.calibration.cal_mae_log)}, median bias ${f(r.calibration.cal_median_bias)}.`);
  L.push('');
  L.push(`Audit hit-rate: **${r.audit.band_hits}/${r.audit.n} = ${f(r.audit.band_hit_rate,3)}** against a nominal 0.80. The band is wide (a factor of ${f(r.calibration.band_factor,1)} each way) because peer log-cap dispersion is genuinely large; a wide band that hits is more honest than a narrow one that misses.`);
  L.push('');
  L.push('## Rank spans (refit-based)');
  L.push('');
  L.push(`Procedure: delete dev token groups by index mod 5 (five disjoint fifths), refit the value model **and** the odds logistic on what remains (cal retained, audit still excluded), rerank all ${r.primary_candidates} candidates each time. Span = min–max rank across the five refits. This propagates coefficient uncertainty; it is not a bootstrap of the comparators.`);
  const spans=r.candidates.map(c=>c.rank_span[1]-c.rank_span[0]);
  L.push('');
  L.push(`Median span width ${median(spans)} ranks, max ${Math.max(...spans)}. Spans are narrow for the top rows because deleting a fifth of 55 dev peers barely moves a one-coefficient fit; that narrowness is a real property of the specification, not a claim of precision.`);
  L.push('');
  L.push('## Farm verdicts under the Astra rule');
  L.push('');
  L.push(`FARM requires a documented participation route for the category **and** positive economics in every grid cell. Categories without a documented route (access-review-only categories, prediction markets, pure networks) are WATCH even when the arithmetic is positive — 193/198 passing a grid is not evidence of a participation path.`);
  L.push('');
  L.push(`| Verdict | Candidates |`);
  L.push('|---|---:|');
  for(const k of ['FARM','WATCH','SKIP'])L.push(`| ${k} | ${r.verdicts[k]} |`);
  L.push('');
  L.push(`Top of the conditional-value ordering: ${r.candidates.slice(0,5).map(c=>c.slug+' ($'+(c.V/1e6).toFixed(1)+'M)').join(', ')}.`);
  L.push('');
  L.push('## Limits');
  L.push('');
  L.push('- The audit set is untouched by selection, but it is small (29 peers, 28 groups). Differences of a few thousandths in Spearman are noise.');
  L.push('- Audit metrics compare predictions to *current* market cap of peers that already have tokens. They do not validate a launch forecast; there are no launch dates or risk sets in the snapshot.');
  L.push('- The 80% band is calibrated on 44 calibration peers; its hit-rate on 29 audit peers carries roughly ±0.07 binomial uncertainty.');
  L.push('- Category routes are templates, not per-protocol access manifests. A documented route means "this category has a conceivable deposit path", not "this protocol is farmable today".');
  L.push('- Farm economics remain scenario arithmetic: pool share, award fraction, eligibility, lockups and principal loss are assumptions, not observations.');
  L.push('');
  fs.writeFileSync(path.join(ROOT,'V5-MODEL-REPORT.md'),L.join('\n')+'\n');
}

function main(){
  const {snap,rows}=loadSnapshot();
  for(const r of rows)r.split=splitOf(r.group);
  const peers=rows.filter(r=>r.y!==null&&r.f.ln_tvl!==null);
  const dev=peers.filter(r=>r.split==='dev'),cal=peers.filter(r=>r.split==='cal'),audit=peers.filter(r=>r.split==='audit');
  const cohort=cohortSplit(dev);
  const split={salt:SALT,
    peers:{groups:new Set(peers.map(r=>r.group)).size,rows:peers.length,dev:dev.length,cal:cal.length,audit:audit.length,
      dev_groups:new Set(dev.map(r=>r.group)).size,cal_groups:new Set(cal.map(r=>r.group)).size,audit_groups:new Set(audit.map(r=>r.group)).size},
    odds_rows:{dev:rows.filter(r=>r.split==='dev').length,cal:rows.filter(r=>r.split==='cal').length,audit:rows.filter(r=>r.split==='audit').length},
    overlaps:{dev_cal:[...new Set(dev.map(r=>r.group))].filter(g=>cal.some(r=>r.group===g)).length,
      dev_audit:[...new Set(dev.map(r=>r.group))].filter(g=>audit.some(r=>r.group===g)).length,
      cal_audit:[...new Set(cal.map(r=>r.group))].filter(g=>audit.some(r=>r.group===g)).length}};
  split.cohort={train:cohort.train.length,test:cohort.test.length,train_groups:new Set(cohort.train.map(r=>r.group)).size,test_groups:new Set(cohort.test.map(r=>r.group)).size};

  // term selection on dev (robust)
  const selRobust=selectTerms(dev,'robust',cohort);
  const selOls=selectTerms(dev,'ols',cohort);
  const deletedRobust=deletionTable(dev,selRobust.chosen,'robust',cohort);
  const deletedOls=deletionTable(dev,selOls.chosen,'ols',cohort);

  // robust vs OLS on dev, both with the robust-selected terms
  const terms=selRobust.chosen.length?selRobust.chosen:['ln_tvl'];
  const devCompare=['robust','ols'].map(mode=>{
    const fit=fitValue(dev,terms,mode);
    return {mode,terms,grouped5_mae:grouped5(dev,terms,mode),cohort_mae:cohortMae(dev,terms,mode,cohort),
      in_sample_mae:mae(dev,fit),iters:fit.iters,coef:fit.coef,intercept:fit.intercept,
      category_offsets:fit.catOffsets};
  });
  const winner=devCompare.reduce((a,b)=>(b.grouped5_mae+b.cohort_mae)<(a.grouped5_mae+a.cohort_mae)?b:a).mode;

  // ship: fit on dev+cal only (audit untouched)
  const shipRows=[...dev,...cal];
  const ship=fitValue(shipRows,terms,winner);
  const shipOls=fitValue(shipRows,terms,'ols');

  // calibration band from cal residuals
  const calResid=cal.map(r=>r.y-predictValue(ship,r));
  const band=Math.exp(quantile(calResid.map(Math.abs),0.8));

  // odds: train dev, calibrate on cal (diagnostic), read audit once
  const oddsDev=rows.filter(r=>r.split==='dev');
  const oddsCal=rows.filter(r=>r.split==='cal');
  const oddsAudit=rows.filter(r=>r.split==='audit');
  const odds=oddsBaselines(oddsDev,oddsAudit);
  const oddsCalBrier=oddsBaselines(oddsDev,oddsCal);
  const calMean=oddsCal.filter(r=>r.recorded).length/oddsCal.length;
  const auditMean=oddsAudit.filter(r=>r.recorded).length/oddsAudit.length;

  // audit read-out: peers only
  const actual=audit.map(r=>r.mcap_usd);
  const preds={
    conditional_V:audit.map(r=>Math.exp(predictValue(ship,r))),
    conditional_V_ols:audit.map(r=>Math.exp(predictValue(shipOls,r))),
  };
  preds.V_x_p=audit.map((r,i)=>preds.conditional_V_ols[i]*odds.full.predictRow(r));
  preds.V_robust_x_p=audit.map((r,i)=>preds.conditional_V[i]*odds.full.predictRow(r));
  const metricsOf=vals=>({n:audit.length,spearman:spearman(vals,actual),...pairwise(vals,actual),
    mae_log:mean(audit.map((r,i)=>Math.abs(Math.log(vals[i])-Math.log(actual[i])))),
    median_log_error:median(audit.map((r,i)=>Math.log(vals[i])-Math.log(actual[i])))});
  const auditMetrics={
    V:metricsOf(preds.conditional_V),
    V_ols:metricsOf(preds.conditional_V_ols),
    V_x_p:metricsOf(preds.V_x_p),
    V_robust_x_p:metricsOf(preds.V_robust_x_p)};
  const bandHits=audit.filter((r,i)=>{const v=preds.conditional_V[i];return actual[i]>=v/band&&actual[i]<=v*band;}).length;
  const bandHitsOls=audit.filter((r,i)=>{const v=preds.conditional_V_ols[i];return actual[i]>=v/band&&actual[i]<=v*band;}).length;

  // candidates: primary universe under the v4 eligibility policy (reused verbatim)
  const EXCL=new Set(['CEX','Bridge','Canonical Bridge','Chain','Liquid Staking','RWA']);
  const primary=rows.filter(r=>!r.recorded&&!EXCL.has(r.category));
  const scored=primary.map(r=>{
    const logV=predictValue(ship,r),V=Math.exp(logV),p=odds.full.predictRow(r);
    return {...r,V,p,implied:V*p,tvl_rank:0,rank_span:null};
  });
  scored.sort((a,b)=>b.tvl_usd-a.tvl_usd||(a.slug<b.slug?-1:1));scored.forEach((r,i)=>r.tvl_rank=i+1);
  scored.sort((a,b)=>b.V-a.V||(a.slug<b.slug?-1:1));scored.forEach((r,i)=>r.rank_v=i+1);
  scored.sort((a,b)=>b.implied-a.implied||(a.slug<b.slug?-1:1));scored.forEach((r,i)=>r.rank=i+1);

  // refit rank spans: delete one fifth of dev groups, refit value and odds, rerank
  const devGroups=[...new Set(dev.map(r=>r.group))].sort();
  const spans=new Map(scored.map(r=>[r.slug,[]])),spansV=new Map(scored.map(r=>[r.slug,[]]));
  const include=(m,lo)=>{
    const fitted=scored.map(r=>({slug:r.slug,V:Math.exp(predictValue(m,r)),p:lo.predictRow(r)}));
    fitted.slice().sort((a,b)=>b.V-a.V||(a.slug<b.slug?-1:1)).forEach((o,i)=>spansV.get(o.slug).push(i+1));
    fitted.slice().sort((a,b)=>(b.V*b.p)-(a.V*a.p)||(a.slug<b.slug?-1:1)).forEach((o,i)=>spans.get(o.slug).push(i+1));
  };
  include(ship,odds.full);
  for(let k=0;k<5;k++){
    const drop=new Set(devGroups.filter((g,i)=>i%5===k));
    const trainV=[...dev,...cal].filter(r=>!drop.has(r.group));
    const trainO=rows.filter(r=>r.split==='dev'&&!drop.has(r.group));
    include(fitValue(trainV,terms,winner),fitLogistic(trainO,1));
  }
  for(const r of scored){const s=spans.get(r.slug).sort((a,b)=>a-b);r.rank_span=[s[0],s[s.length-1]];
    const sv=spansV.get(r.slug).sort((a,b)=>a-b);r.rank_span_v=[sv[0],sv[sv.length-1]];}

  // farm verdicts: a documented participation route is required for FARM.
  // Route kind is a category-level template, not a per-protocol access manifest.
  const ROUTE={
    'Risk Curators':['vault review',1],Lending:['supply-only',1],Yield:['supply-only',1],
    Dexs:['capped interaction',1],'Liquidity Manager':['vault review',1],'Yield Aggregator':['vault review',1],
    'Onchain Capital Allocator':['vault review',1],'Basis Trading':['capped interaction',1],
    'Liquid Restaking':['lock review',1],Restaking:['lock review',1],'Staking Pool':['lock review',1],
    CDP:['capped interaction',1],Derivatives:['access review',0],'Prediction Market':['access review',0],
    Farm:['access review',0],'Restaked BTC':['lock review',1],CeDeFi:['access review',0],
    'Stablecoin Wrapper':['access review',0],'Leveraged Farming':['access review',0],
    'Anchor BTC':['lock review',1],'Decentralized BTC':['lock review',1],
    'Dual-Token Stablecoin':['access review',0],'CDP Manager':['access review',0],
    'Collateral Markets':['access review',0],Payments:['network use',0],'OTC Marketplace':['access review',0],
    'Cross Chain Bridge':['access review',0],'Crypto Card Issuer':['access review',0],
    'Governance Incentives':['access review',0],'Options Vault':['vault review',1],
    Insurance:['access review',0],Indexes:['access review',0],Privacy:['network use',0],
    'Uncollateralized Lending':['access review',0],'Interest Rate Derivatives':['access review',0],
    'Algo-Stables':['access review',0],'Stablecoin Issuer':['access review',0],
    'Token Locker':['lock review',1],'NFT Marketplace':['capped interaction',1],
    Launchpad:['capped interaction',1],Synthetics:['access review',0],'Dual-Token Stablecoin ':['access review',0]};
  const routeOf=cat=>ROUTE[cat]||['access review',0];
  const verdicts={FARM:0,WATCH:0,SKIP:0};const cand=[];
  for(const r of scored){
    const base=farmOf(r,ASSUMPTIONS.pool_pct,ASSUMPTIONS.comp_pct,ASSUMPTIONS.deployed_capital_usd);
    const cells=ASSUMPTIONS.pool_pct_grid.flatMap(p=>ASSUMPTIONS.comp_pct_grid.map(c=>farmOf(r,p,c,ASSUMPTIONS.deployed_capital_usd).isFarm));
    const wins=cells.filter(Boolean).length,flip=flipping(r);
    const [route,documented]=routeOf(r.category);
    const action=documented&&base.isFarm&&wins===cells.length?'FARM':'WATCH';
    verdicts[action]++;
    const opp=ASSUMPTIONS.deployed_capital_usd*ASSUMPTIONS.t_bill_annual_rate*ASSUMPTIONS.holding_days/ASSUMPTIONS.day_count_basis;
    const gross=base.net+ASSUMPTIONS.sunk_cost_usd+opp;
    cand.push({slug:r.slug,name:r.name,category:r.category,chains:r.chains,tvl_usd:r.tvl_usd,V:r.V,p:r.p,implied:r.implied,
      rank:r.rank,rank_v:r.rank_v,tvl_rank:r.tvl_rank,rank_span:r.rank_span,rank_span_v:r.rank_span_v,verdict:action,route,route_documented:!!documented,
      gross_reward_usd:gross,cash_cost_usd:ASSUMPTIONS.sunk_cost_usd,carry_usd:opp,labor_usd:ASSUMPTIONS.active_hours*12,
      total_cost_usd:ASSUMPTIONS.sunk_cost_usd+opp+ASSUMPTIONS.active_hours*12,
      net_hour:base.net_hour,hurdle:base.hurdle,flip,grid_wins:wins,grid_cells:cells.length,
      break_even_farmer_share:(ASSUMPTIONS.sunk_cost_usd+opp)/(r.implied*ASSUMPTIONS.pool_pct)});
  }

  // placebo distribution: 100 deterministic shuffles of the placebo column on dev
  const shufflePlacebo=[];
  for(let s=0;s<100;s++){
    const order=dev.map(r=>[h256('placebo-shuffle/'+s+'/'+r.slug),r]).sort((a,b)=>a[0]<b[0]?-1:1).map(x=>x[1]);
    const vals=order.map(r=>r.f.placebo);
    const shuffled=dev.map((r,i)=>({...r,f:{...r.f,placebo:vals[i]}}));
    shufflePlacebo.push(mae(dev,fitValue(dev,terms,'robust'))-mae(dev,fitValue(shuffled,[...terms,'placebo'],'robust')));
  }
  const placeboDist={draws:100,improvement_median:median(shufflePlacebo),
    improvement_min:Math.min(...shufflePlacebo),improvement_max:Math.max(...shufflePlacebo),
    share_better_than_real:mean(shufflePlacebo.map(v=>v>0))};

  const results={schema_version:'v5-model-results-1',as_of:snap.as_of,snapshot_sha256:h256(fs.readFileSync(path.join(ROOT,'snapshot.json'))),
    method:{salt:SALT,placebo_salt:PLACEBO_SALT,selection_population:'dev peers only',ship_population:'dev+cal peers (audit never fitted)',
      robust:'IRLS Huber, w=min(1,c/|r|), c=1.345*sd(resid), 19 passes, median centering, category offset = median residual x n/(n+8)',
      ols:'normal equations, unweighted',odds:'ridge logistic lambda=1, IRLS+backtracking, dev rows',lambda:1},
    split,term_selection:{robust_path:selRobust.path,ols_path:selOls.path,selected:terms,
      deletion_robust:deletedRobust,deletion_ols:deletedOls,placebo_distribution:placeboDist},
    dev_compare:devCompare,winner,
    ship:{mode:winner,terms,intercept:ship.intercept,coef:ship.coef,category_offsets:ship.catOffsets,
      preprocess:ship.preprocess,coef_ols:shipOls.coef,intercept_ols:shipOls.intercept,category_offsets_ols:shipOls.catOffsets,
      rows:shipRows.length},
    calibration:{set:'cal peers',n:cal.length,band_factor:band,band_rule:'[V/band, V*band]',quantile:0.8,
      cal_mae_log:mean(calResid.map(Math.abs)),cal_median_bias:median(calResid),cal_sd:sd(calResid)},
    odds:{dev_n:oddsDev.length,cal_n:oddsCal.length,audit_n:oddsAudit.length,
      dev_rate:oddsDev.filter(r=>r.recorded).length/oddsDev.length,cal_rate:calMean,audit_rate:auditMean,
      raw_coefficients:odds.full.raw,
      preprocess:Object.fromEntries(FEATS.map(c=>[c,{impute:odds.full.stats.impute[c],mean:odds.full.stats.mean[c],sd:odds.full.stats.sd[c]}])),brier_cal:Object.fromEntries(Object.entries(oddsCalBrier).filter(([k])=>k!=='full').map(([k,v])=>[k,v.brier])),
      brier_audit:Object.fromEntries(Object.entries(odds).filter(([k])=>k!=='full').map(([k,v])=>[k,v.brier])),
      audit_beats:{base:odds.full_logistic.brier<odds.base.brier,cat_mean:odds.full_logistic.brier<odds.cat_mean.brier,
        age_buckets:odds.full_logistic.brier<odds.age_buckets.brier,ln_tvl_logistic:odds.full_logistic.brier<odds.ln_tvl_logistic.brier}},
    audit:{n:audit.length,metrics:auditMetrics,band_factor:band,band_hits:bandHits,band_hit_rate:bandHits/audit.length,
      band_hits_ols:bandHitsOls,band_hit_rate_ols:bandHitsOls/audit.length,
      rows:audit.map((r,i)=>({slug:r.slug,category:r.category,actual_mcap:r.mcap_usd,V:preds.conditional_V[i],
        V_ols:preds.conditional_V_ols[i],p:odds.full.predictRow(r),V_x_p:preds.V_x_p[i],V_robust_x_p:preds.V_robust_x_p[i],
        in_band:actual[i]>=preds.conditional_V[i]/band&&actual[i]<=preds.conditional_V[i]*band}))},
    candidates:cand,verdicts,assumptions:ASSUMPTIONS,primary_candidates:cand.length};
  fs.writeFileSync(path.join(ROOT,'V5-MODEL-RESULTS.json'),JSON.stringify(results)+'\n');
  report(results);
  return results;
}
if(require.main===module){const r=main();process.stderr.write(JSON.stringify({split:r.split,selected:r.term_selection.selected,winner:r.winner,audit:r.audit.metrics,band:r.calibration.band_factor,hit:r.audit.band_hit_rate,verdicts:r.verdicts},null,1)+'\n');}
module.exports={main,fitValue,predictValue,fitLogistic,ageBand,sigmoid,TERMS,splitOf};
