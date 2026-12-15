'use strict';
// Build static, accessible tables with the same model the reader runs.
const {model}=require('../js/global-blog-calculators');
const changes=require('../contents/Tools/blog-comparisons.json');
const inputs={...require('../tests/fixtures/canada-blog-inputs.json'),...require('../tests/fixtures/country-blog-inputs.json')};
const models=JSON.parse(require('node:fs').readFileSync(0,'utf8'));
const assert=require('node:assert/strict');
assert.deepEqual(Object.keys(changes).sort(),Object.keys(models).sort());
const tables={};
for (const [slug,[type,comp,currency,labels]] of Object.entries(models)) {
 const a=inputs[slug],b={...a,...changes[slug]};
 assert.deepEqual(Object.keys(labels).sort(),Object.keys(b).sort(),slug);
 assert.equal(Object.keys(changes[slug]).length,1);
 const run=x=>{
  const {money={},text={}}=model(type,x,comp);
  const out={...text};
  for (const [key,v] of Object.entries(money)){
   assert(Number.isFinite(v),slug);
   out[key]=v.toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2});
  }
  return out;
 };
 const x=run(a),y=run(b);
 assert.notDeepEqual(x,y,slug);
 const display=v=>typeof v==='number'?v.toLocaleString('en-US',{maximumFractionDigits:6}):v;
 const rows=['| Illustrative inputs ('+currency+') | Scenario A | Scenario B |','|---|---|---|'];
 for (const [key,label] of Object.entries(labels)) {
  const line=[label.split(' — ')[0],display(a[key]),display(b[key])];
  rows.push('| '+line.map(v=>a[key]===b[key]?v:'**'+v+'**').join(' | ')+' |');
 }
 rows.push('','| Results ('+currency+') | Scenario A | Scenario B |','|---|---|---|');
 for (const key in x) {
  assert(y[key]!==undefined);
  rows.push('| '+[key,x[key],y[key]].join(' | ')+' |');
 }
 tables[slug]=rows.join('\n');
}
process.stdout.write(JSON.stringify(tables));
