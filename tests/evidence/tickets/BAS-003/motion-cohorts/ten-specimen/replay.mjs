/** Adapt the reviewed BAS-005 checkpoint instrument, not the physics code. */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, mkdtempSync, mkdirSync, readdirSync, existsSync, rmSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const here = fileURLToPath(new URL('.', import.meta.url));
const source = resolve(process.argv[2] ?? '.');
const revision = '6c3604f3b660f96d1cb708fa9261b44c0e8a78d5';
const git = (...args) => execFileSync('git', ['-C', source, ...args], {encoding:'utf8'}).trim();
assert.equal(git('rev-parse','HEAD'),revision);
assert.equal(git('status','--porcelain','--untracked-files=no'),'','tracked baseline changed');
const bench = readFileSync(join(source,'scripts/benchmark-petal-physics.ts'),'utf8');
const names = ['hellebore','primrose','petunia','lily-of-the-valley','snowdrop','gladiolus','delphinium','alstroemeria','gerbera','zinnia'];
const entries = names.map(slug => {
  const match = [...bench.matchAll(/^import \{ (\w+_MODEL) \} from "\.\.\/(components\/flowers\/([^/]+)\/\w+Geometry)";$/gm)].find(m=>m[3]===slug);
  assert.ok(match, slug+' model must be imported by the frozen benchmark');
  return {slug,model:match[1],path:match[2]};
});
const helper = readFileSync(resolve(here,'../../../BAS-005/checkpoints.ts'),'utf8');
assert.equal(createHash('sha256').update(helper).digest('hex'),'7018cf37211033fa38585e0577e7cf60c9ecbaff590b92622a4ab0665b0fb3c8','checkpoint instrument changed');
const replace = (s,from,to) => {assert.equal(s.split(from).length,2,'unexpected checkpoint helper: '+from);return s.replace(from,()=>to);};
// Same path depth as the original instrument: its production imports remain unchanged.
const parent = resolve(source,'tests/evidence/tickets');
mkdirSync(parent,{recursive:true});
const tmp = mkdtempSync(join(parent,'motion-'));
try {
  const output = join(tmp,'results'); mkdirSync(output);
  let script = replace(helper,'import { FIVE_FLORAL_MODELS } from "../../../five-floral-forms-models";',
    entries.map(e=>'import { '+e.model+' } from "../../../../'+e.path+'";').join('\n')+
    '\nconst FIVE_FLORAL_MODELS = ['+entries.map(e=>'{slug:'+JSON.stringify(e.slug)+',model:'+e.model+'}').join(',')+'];');
  script = replace(script,'"tests/evidence/tickets/BAS-005/equivalence"', JSON.stringify(output));
  script = replace(script,'`components/flowers/${slug}/${slug}Geometry.ts`',JSON.stringify(Object.fromEntries(entries.map(e=>[e.slug,e.path+'.ts'])))+'[slug]');
  script = replace(script,'"tests/five-floral-forms-models.ts", ','');
  const runner = join(tmp,'checkpoints.ts'); writeFileSync(runner,script);
  function capture(){
    execFileSync(process.execPath,['--import','tsx',runner],{cwd:source,stdio:'inherit'});
    assert.equal(readdirSync(output).length,20);
    return entries.flatMap(({slug})=>['desktop','constrained'].map(budget=>{
      const r=JSON.parse(readFileSync(join(output,slug+'-'+budget+'.json'),'utf8'));
      assert.deepEqual(r.checkpoints.map(c=>c.completedSteps),[0,1,30,60,90]);
      assert.equal(new Set(r.checkpoints.map(c=>c.positionsSHA256)).size,5,slug+' static state');
      return r;
    }));
  }
  const first=capture(); assert.deepEqual(capture(),first,'fresh processes diverged');
  const data=JSON.stringify({node:process.version,platform:process.platform,arch:process.arch,revision,helperSha256:createHash('sha256').update(helper).digest('hex'),records:first},null,2)+'\n';
  const target=join(here,'checkpoints.json');
  if(process.argv[3]==='--record' && !existsSync(target))writeFileSync(target,data,{flag:'wx'});
  else assert.equal(data,readFileSync(target,'utf8'),'recorded baseline mismatch');
  console.log('Verified ten specimens x two cage tiers x five checkpoints in two independent processes');
} finally {rmSync(tmp,{recursive:true,force:true});}
