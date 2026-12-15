'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {validObservation,freshness} = require('../lib/rate-data.cjs');
const {targetRange,readPolicy,reconcile} = require('../lib/policy-monitor.cjs');
const {refresh} = require('../scripts/fetch_live_rates.js');
const {validate} = require('../scripts/validate_rates.js');
const snapshot = require('../data/rates.json');
const now = new Date('2026-12-15T23:59:59Z');
function table(marker,...cells) {
  return '<table><tr><th>'+marker+'</th></tr><tr>'+cells.map(x=>'<td>'+x+'</td>').join('')+'</tr></table>';
}
for (const [market,html,value,date] of [
  ['europe',table('Fixed rate tenders','2026','16 Sep.','2.50','2.65','-','2.90'),2.65,'2026-09-16'],
  ['uk',table('Date Changed','05 Nov 26','4.00'),4,'2026-11-05'],
  ['australia',table('Cash rate target %','9 Dec 2026','0.00','4.85'),4.85,'2026-12-09'],
  ['newzealand',table('OCR','9&nbsp;December 2026','3.0','Statement'),3,'2026-12-09'],
  ['india','<div>Policy Repo Rate</div><span> : 6.00%</span> Bank Rate : 6.25%',6]
]) {
  test(market+' policy comparison selects only the intended instrument',()=>{
    assert.deepEqual(readPolicy(market,html,now),date?{date,value}:{value});
    assert.equal(readPolicy(market,'<h1>Unavailable</h1>',now),null);
  });
}
test('only match both Fed bounds from one published day',()=>{
  const low=[{date:'2026-12-11',value:'4.00'}], high=[{date:'2026-12-11',value:'4.25'}];
  assert.deepEqual(targetRange(low,high,now),{date:'2026-12-11',value:'4.00% – 4.25%'});
  assert.equal(targetRange(high,low,now),null);
  assert.equal(targetRange(low,[{date:'2026-12-10',value:'4.25'}],now),null);
  assert.equal(targetRange(null,high,now),null);
});
test('cross-checks flag discrepancies without silently changing or renewing decisions',()=>{
  const a={kind:'policy',rate:4,lastVerified:'2026-12-15',effectiveDate:'2026-11-05',reviewAfter:'2026-12-17'};
  const before={...a};
  assert.equal(reconcile(a,{date:'2026-10-10',value:3.75},now),'unavailable');
  assert.equal(reconcile(a,{date:'2026-11-05',value:4},now),'matched');
  assert.deepEqual(a,before);
  assert.equal(reconcile(a,{date:'2026-12-15',value:4.25},now),'review due');
  assert.deepEqual(a,{...before,needsReview:true});
  assert.equal(freshness(a,now).status,'stale');
  assert.equal(freshness(before,new Date('2026-12-17T00:00:00Z')).status,'stale');
});
test('reject tomorrow and non-decimal values, respect the full last calendar day',()=>{
  assert.equal(validObservation(1,'2026-12-16',now),false);
  for (const v of ['0x10','1e1',false,'4%']) assert.equal(validObservation(v,'2026-12-15',now),false);
  const daily={kind:'observation',cadence:'daily',effectiveDate:'2026-12-11'};
  assert.equal(freshness(daily,now).isLive,true);
  assert.equal(freshness(daily,new Date('2026-12-16')).isLive,false);
});
test('failed providers keep existing dates, successful series update independently',async()=>{
  const data=structuredClone(snapshot);
  const at=new Date(Date.parse(data.generatedAt)+86400000),today=at.toISOString().slice(0,10);
  const json=async url=>String(url).includes('V39079')?
    {observations:[null,{d:today,V39079:{v:'3.25'}}]}:{observations:'unexpected'};
  await refresh(data,at,'fixture',json,async()=>null);
  assert.equal(data.rates.canada.boc.rate,3.25);
  assert.equal(data.rates.canada.boc.lastVerified,today);
  for(const [country,items] of Object.entries(data.rates))for(const [key,a] of Object.entries(items)){
    if(key==='boc')continue;
    for(const field of ['lastVerified','effectiveDate','rate','reviewAfter'])assert.equal(a[field],snapshot.rates[country][key][field]);
  }
  validate(data);
});
test('reject missing, misdated, mislabeled, unsourced and inconsistent published data',()=>{
  validate(snapshot);
  for(const patch of [{sourceUrl:'https://example.com/'},{effectiveDate:'2026-11-31'},
    {lastVerified:'2099-01-01'},{formatted:'1%'},{rate:'???'},{isLive:true},{reviewAfter:null}]){
    const data=structuredClone(snapshot);
    Object.assign(data.rates.uk.boe,patch);
    assert.throws(()=>validate(data));
  }
  const incomplete=structuredClone(snapshot);
  delete incomplete.rates.canada.prime;
  assert.throws(()=>validate(incomplete));
});
