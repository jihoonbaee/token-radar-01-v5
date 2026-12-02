import {readFileSync,readdirSync,writeFileSync,mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {buildDossier} from './vendor/makefun-board.ts';
mkdirSync('.work',{recursive:true});
const hash=b=>createHash('sha256').update(b).digest('hex');
function manifest(root,prefix=''){
  return readdirSync(join(root,prefix),{withFileTypes:true}).sort((a,b)=>a.name<b.name?-1:a.name>b.name?1:0).flatMap(e=>{
    const p=prefix?prefix+'/'+e.name:e.name;assert(!e.isSymbolicLink());
    return e.isDirectory()?manifest(root,p):[{path:p,bytes:readFileSync(join(root,p)).length,sha256:hash(readFileSync(join(root,p)))}];
  });
}
const a=manifest('out-a'),b=manifest('out-b');assert.deepEqual(a,b,'Every output file must byte-match');
const size=JSON.parse(readFileSync('out-a/source-size.json'));assert(size.bytes<=65536,'Source cap');
assert(readFileSync('out-a/dossier.json').equals(Buffer.from(buildDossier('out-a',{text_max_bytes:65536}))),'Dossier must match unmodified vendor writer');
const dossier=JSON.parse(readFileSync('out-a/dossier.json'));assert.equal(dossier.images.length,3);assert(!dossier.text.includes('[Cut at '));
assert(!a.some(f=>f.path.includes('V4-RESULTS')||f.path.includes('V5-MODEL-RESULTS')),'Raw model results must not ship');
const report={deterministic:true,algorithm:'SHA-256',file_count:a.length,manifest_sha256:hash(JSON.stringify(a)),source_bytes:size.bytes,headroom:size.headroom,files:a};
writeFileSync('.work/determinism.json',JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify({deterministic:true,files:a.length,manifest_sha256:report.manifest_sha256,source_bytes:size.bytes,headroom:size.headroom,dossier_bytes:readFileSync('out-a/dossier.json').length}));
