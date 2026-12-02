// Two consecutive complete builds; no timestamps are written inside either output.
import {spawnSync} from 'node:child_process';
import {writeFileSync,mkdirSync} from 'node:fs';
mkdirSync('.work',{recursive:true});
const runtime=process.argv[2]||process.execPath,timing=[];
for(const output of ['out-a','out-b']){
  const start=process.hrtime.bigint();
  const run=spawnSync(runtime,['main.ts','--input','snapshot.json','--output',output],{encoding:'utf8',timeout:119000});
  if(run.error||run.status!==0)throw Error(run.error?.message||run.stderr||'Build failed');
  timing.push({output,seconds:Number(process.hrtime.bigint()-start)/1e9,stdout:run.stdout.trim()});process.stdout.write(run.stdout);
}
const check=spawnSync(runtime,['verify.mjs'],{encoding:'utf8',timeout:30000});
if(check.error||check.status!==0)throw Error(check.error?.message||check.stderr||'Verification failed');
process.stdout.write(check.stdout);writeFileSync('.work/build-timing.json',JSON.stringify({runtime,runs:timing},null,2)+'\n');
