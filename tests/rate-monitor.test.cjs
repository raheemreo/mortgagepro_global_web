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
test('RBNZ current rate panel reads the update date instead of its next meeting',()=>{
  const html='<h3>Official Cash Rate</h3>3.0 % Updated: 2:00pm, 09 Dec 2026 Next update: 2:00pm, 10 Feb 2027';
  assert.deepEqual(readPolicy('newzealand',html,now),{date:'2026-12-09',value:3});
});
test('the public FRED export maps shuffled series by header and rejects unexpected columns',()=>{
  const {publicFred}=require('../scripts/fetch_live_rates.js');
  const rows=publicFred('observation_date,DFEDTARU,DFEDTARL\r\n2026-12-14,4.25,4.00\r\n2026-12-15,,4.00');
  assert.equal(rows.get('DFEDTARU')[0].value,'4.25');
  assert.equal(rows.get('DFEDTARL')[0].value,'4.00');
  assert.equal(targetRange(rows.get('DFEDTARL'),rows.get('DFEDTARU'),now),null);
  assert.equal(publicFred('DATE,DFF,UNKNOWN\n2026-12-14,7,2').get('DFF').length,0);
});
test('secondary OCR check accepts only recent daily NZ data and excludes pre-decision readings',()=>{
  const {bisOcr}=require('../lib/policy-monitor.cjs');
  const header='REF_AREA,FREQ,TIME_PERIOD,OBS_VALUE,NOTE\n';
  const reading=bisOcr(header+'NZ,D,2026-12-08,2.75,"test, example"\nAU,D,2026-12-10,4.85,other',now);
  assert.deepEqual(reading,{date:'2026-12-08',value:2.75});
  assert.equal(reconcile({effectiveDate:'2026-12-09',rate:3},reading,now),'unavailable');
  for (const row of ['NZ,M,2026-12-10,3,','NZ,D,2026-11-15,2.75,','AU,D,2026-12-09,4.85,']) assert.equal(bisOcr(header+row,now),null);
});
