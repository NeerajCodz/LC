import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read = p => JSON.parse(readFileSync(new URL(p, import.meta.url)));
const data=read('cpu-baseline.json');
assert.equal(data.warmupFrames,30);
assert.equal(data.framesPerSample,60);
const expected=new Set(['gazania','salvia','nicotiana','lantana','echinacea'].flatMap(s=>['desktop','constrained'].map(b=>s+'-'+b)));
assert.equal(data.results.length,10);
for (const r of data.results) {
 const id=r.name+'-'+r.device;
 assert.ok(expected.delete(id),id);
 assert.equal(r.samplesMs.length,60);
 assert.ok(r.samplesMs.every(x=>Number.isFinite(x)&&x>=0));
 const s=r.samplesMs.toSorted((a,b)=>a-b);
 assert.equal(r.p95Ms,+s[56].toFixed(3));
 assert.equal(r.medianMs,+((s[29]+s[30])/2).toFixed(3));
 assert.equal(r.meanMs,+(r.samplesMs.reduce((a,b)=>a+b,0)/60).toFixed(3));
 const eq=read('equivalence/'+id+'.json');
 assert.equal(eq.slug,r.name); assert.equal(eq.budget,r.device); assert.ok(Number.isInteger(r.nodes)&&r.nodes>0);
 assert.equal(eq.nodes,r.nodes); assert.equal(eq.steps,90); assert.deepEqual(eq.checkpoints.map(c=>c.completedSteps),[0,1,30,60,90]);
 for(const c of eq.checkpoints){for(const k of ['positionsSHA256','previousSHA256','velocitySHA256'])assert.match(c[k],/^[0-9a-f]{64}$/);}
}
assert.equal(expected.size,0);
console.log('10 unique cases, 600 retained finite samples; recomputed summaries and linked checkpoints match.');
