// Node 22.18+; only the supplied snapshot and frozen v5 results determine numbers.
import fs,{readFileSync,writeFileSync,readdirSync,mkdirSync,copyFileSync,statSync,existsSync} from 'node:fs';
import {resolve,join,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {buildDossier} from './vendor/makefun-board.ts';
const root=dirname(fileURLToPath(import.meta.url)),require=createRequire(import.meta.url);
const {derive}=require('./lib/build.js');
const hash=(b:any)=>createHash('sha256').update(b).digest('hex');
const opt=(k:string,f:string)=>{const n=process.argv.indexOf('--'+k);return n<0?f:process.argv[n+1];};
const inputArg=process.argv.indexOf('--input');
const input=resolve(inputArg>=0?process.argv[inputArg+1]:(process.env.MAKEFUN_INPUT_DIR?join(process.env.MAKEFUN_INPUT_DIR,'snapshot.json'):existsSync('/input/snapshot.json')?'/input/snapshot.json':join(root,'snapshot.json'))),output=resolve(opt('output',process.env.MAKEFUN_OUTPUT_DIR||join(root,'out-a')));
const raw=readFileSync(input),vraw=readFileSync(join(root,'V5-MODEL-RESULTS.json')),v=JSON.parse(vraw.toString()),snapshot=JSON.parse(raw.toString());
if(hash(raw)!==v.snapshot_sha256)throw Error('Snapshot does not match frozen v5 results');
const snapshotPath=join(root,'snapshot.json');
let restoreRead:any;
if(!existsSync(snapshotPath)){
  const originalReadFileSync=fs.readFileSync;
  fs.readFileSync=((p:any,...args:any[])=>originalReadFileSync(resolve(String(p))===resolve(snapshotPath)?input:p,...args)) as any;
  restoreRead=()=>{fs.readFileSync=originalReadFileSync;};
}
const {data,evidence}=derive(snapshot,v);
if(restoreRead)restoreRead();
data.snapshot_sha256=hash(raw);evidence.snapshot_sha256=hash(raw);evidence.results_sha256=hash(vraw);
const js=(x:any)=>JSON.stringify(x).replace(/</g,'\\u003c').replace(/\u2028/g,'\\u2028').replace(/\u2029/g,'\\u2029');
mkdirSync(join(output,'dashboard'),{recursive:true});
for(const name of readdirSync(join(root,'dashboard')).sort()){
  if(!/\.(js|html|css)$/.test(name)||name==='evidence.js')continue;
  writeFileSync(join(output,'dashboard',name),readFileSync(join(root,'dashboard',name),'utf8').replace(/^[ \t]+/gm,''));
}
writeFileSync(join(output,'dashboard','evidence.js'),'window.LEDGER_EVIDENCE='+js(evidence)+';\n');
writeFileSync(join(output,'data.js'),'window.SIGNAL_LEDGER='+js(data)+';\n');
const boardRows=data.rows.map((r:any)=>({...r,implied_value_usd:Math.max(1,Math.round(r.implied_value_usd))}));
writeFileSync(join(output,'board.json'),JSON.stringify({project:'Signal Ledger v5',as_of:data.as_of,snapshot_sha256:data.snapshot_sha256,
  value_definition:'Full-precision conditional geometric-scale cap × raw logistic snapshot peer prevalence; conditional scenario index, not a forward launch probability or reward promise',rows:boardRows,excluded:data.excluded,recorded:data.recorded})+'\n');
const keys=['rank','name','slug','category','tvl_usd','change_7d','age_days','odds','conditional_value_usd','implied_value_usd','tier'];
const quote=(v:any)=>'"'+String(v??'').replace(/"/g,'""')+'"';
writeFileSync(join(output,'board.csv'),keys.join(',')+'\n'+boardRows.map((r:any)=>keys.map(k=>quote(r[k])).join(',')).join('\n')+'\n');
const files=readdirSync(join(output,'dashboard')).sort().map(name=>({name,bytes:statSync(join(output,'dashboard',name)).size}));
const bytes=files.reduce((n,f)=>n+f.bytes,0);
if(bytes>65536)throw Error('Counted dashboard source exceeds 65,536 bytes: '+bytes);
writeFileSync(join(output,'source-size.json'),JSON.stringify({bytes,headroom:65536-bytes,files},null,2)+'\n');
if(!process.argv.includes('--preview')){
  mkdirSync(join(output,'screenshots'),{recursive:true});
  const shots=readdirSync(join(root,'screenshots')).filter(n=>/\.(png|jpg)$/.test(n)).sort();
  if(shots.length!==3)throw Error('Exactly three screenshots required');
  for(const n of shots)copyFileSync(join(root,'screenshots',n),join(output,'screenshots',n));
  const dossier=buildDossier(output,{text_max_bytes:65536,screenshots:{max:3,max_bytes:350000},dashboard:{max_files:8,max_bytes:65536}});
  const text=JSON.parse(Buffer.from(dossier).toString()).text;
  if(text.includes('[Cut at ')||text.includes('not shown'))throw Error('Dossier source was truncated');
  if(dossier.byteLength>1572864)throw Error('Dossier exceeds 1.5 MiB');
  writeFileSync(join(output,'dossier.json'),dossier);
}
console.log(JSON.stringify({rows:data.rows.length,source_bytes:bytes,headroom:65536-bytes,preview:process.argv.includes('--preview')}));
