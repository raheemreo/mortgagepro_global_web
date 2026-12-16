'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const M=require('../js/canada-tools-models'),C=require('../js/canada-tools-catalog'),fixtures=require('./fixtures/canada-tools-inputs.json');
const near=(a,b,t=.005)=>assert.ok(Math.abs(a-b)<t,`${a} != ${b}`);
for(const c of C.catalog){
 test(c.id+': validated inputs yield finite estimates',()=>{const r=M.calculate(c.id,C.validate(c.id,fixtures[c.id]));assert.ok(r.metrics.length);for(const v of Object.values(r.values))assert.ok(v===null||Number.isFinite(v));for(const t of r.tables)for(const row of t.rows)for(const v of row)assert.ok(typeof v==='string'||Number.isFinite(v));});
 test(c.id+': personal amounts are required, with no rate fabrication',()=>{assert.throws(()=>C.validate(c.id,C.defaults(c.id)));const f=c.fields.find(f=>f.type==='number'&&f.value==='');assert.throws(()=>C.validate(c.id,{...fixtures[c.id],[f.key]:''}));assert.throws(()=>C.validate(c.id,{...fixtures[c.id],[f.key]:-1}));});
}
test('known Canadian semiannual payment and true periodic rate',()=>{near(M.payment(520000,3.99,25),2732.4868651629213);near(M.periodic(3.99),.0032976932136625503,1e-12);near(M.payment(300000,0,25),1000);assert.throws(()=>M.periodic(4,12,'daily'));assert.throws(()=>M.payment(1,4,2.5));});
for(const f of [12,26,52])test('full '+f+'-payment schedule conserves principal and interest, including long schedules',()=>{const s=M.schedule(520000,3.99,25,{frequency:f});assert.equal(s.rows.length,25*f);near(s.balance,0);near(s.rows.reduce((a,r)=>a+r.principal,0),520000);near(s.rows.reduce((a,r)=>a+r.paid,0),520000+s.interest);assert.ok(s.rows.at(-1).paid<=s.payment+.000001);const z=M.schedule(300000,0,25,{frequency:f});near(z.interest,0);near(z.balance,0);});
test('equivalent rates compound to same annual effective rate',()=>{for(const f of [12,24,26,52])near((1+M.periodic(5,f))**f,1.025**2,1e-12);});
test('extras cap final payment, skip unused lump dates and accelerate payoff',()=>{const b=M.schedule(520000,5,25),s=M.schedule(520000,5,25,{extra:200,annualLump:5000,lump:10000,lumpPeriod:12});assert.ok(s.interest<b.interest&&s.periods<b.periods);near(s.balance,0);const one=M.schedule(1000,0,25,{lump:10000,lumpPeriod:1});near(one.rows[0].paid,1000);assert.equal(one.periods,1);assert.throws(()=>M.schedule(1,5,25,{lump:1,lumpPeriod:301}));assert.throws(()=>M.schedule(1,5,25,{accelerated:true}));});
test('CMHC strict purchase bands, minimum deposits and 30-year surcharge',()=>{for(const[d,r]of[[100000,0],[75000,2.8],[50000,3.1],[25000,4]])near(M.insurance(500000,d,25).rate,r);near(M.insurance(700000,70000,25).premium,19530);near(M.insurance(700000,70000,30,true,8).cashTax,1663.2);near(M.insurance(700000,70000,30,true).premium,20790);assert.throws(()=>M.insurance(700000,70000,30));assert.throws(()=>M.insurance(1500000,125000,25));near(M.insurance(1500000,300000,30).premium,0);near(M.minimumDown(600000),35000);assert.throws(()=>M.insurance(600000,30000,25));});
test('qualifying-rate floor and buffer apply independently',()=>{for(const[r,q]of[[0,5.25],[3.25,5.25],[3.99,5.99],[5,7]])near(M.qualifyingRate(r),q);});
test('ratios use annual property tax, half condo and full ground rent',()=>{const a=M.calculate('gds-tds',{income:10000,mortgage:2000,tax:2400,heat:100,condo:400,ground:500,debts:1000}).values;near(a.housing,3000);near(a.gds,30);near(a.tds,40);});
test('affordability respects deposits, premiums, stressed payment and budgets',()=>{for(const down of [25000,70000,175000,300000]){const x={...fixtures.affordability,down},r=M.calculate('affordability',C.validate('affordability',x)).values;assert.ok(M.minimumDown(r.price)<=down+.01);assert.ok(r.stress<=r.allowance+.001);assert.ok(r.gds<=39+.001&&r.tds<=44+.001);}assert.throws(()=>M.calculate('affordability',{...fixtures.affordability,debts:1000000}),/No purchase price fits/);assert.throws(()=>M.calculate('affordability',{...fixtures.affordability,down:0}));});
test('renewal cash flow and economic cost account for different balances and fees',()=>{const x=C.validate('renewal',fixtures.renewal),r=M.calculate('renewal',x).values;near(r.oldPayment,2732.4868651629213);near(r.cashSaving,(r.oldPayment-r.newPayment)*60-r.cost);const s1=M.schedule(x.loan,x.oldRate,x.years),s2=M.schedule(x.loan,x.rate,x.newYears);near(r.economic,s1.rows.slice(0,60).reduce((s,r)=>s+r.interest,0)-s2.rows.slice(0,60).reduce((s,r)=>s+r.interest,0)-r.cost);assert.throws(()=>M.calculate('renewal',{...x,horizon:301}));});
for(const[v,region,expected]of[[700000,'ON',10475],[700000,'TO',20950],[700000,'QC-MTL',9349],[700000,'BC',12000],[4000000,'BC',118000],[500000,'MB',7650],[700000,'AB',750],[5001,'AB',60],[4000000,'TO',191950],[700000,'NB',7000],[700000,'NS',10500]])test(region+' official-bracket fixture '+v,()=>near(M.transferTax(v,region,1.5),expected));
test('manual jurisdiction quotes and confirmed rebates never infer eligibility',()=>{assert.throws(()=>C.validate('land-transfer-tax',{...fixtures['land-transfer-tax'],region:'QC',confirmedTax:0}));const x=C.validate('land-transfer-tax',{...fixtures['land-transfer-tax'],region:'SK',confirmedTax:2100,rebate:500,surcharge:1000,registration:200}),r=M.calculate('land-transfer-tax',x).values;near(r.total,2800);assert.throws(()=>C.validate('land-transfer-tax',{...x,region:'NS',localRate:0}));});
test('first-buyer budget uses graduated deposit and avoids artificial FHSA balance cap',()=>{const x={...fixtures['first-home-buyer'],fhsa:50000,hbp:60000,savings:30000,cobuyer:0,closing:10000},r=M.calculate('first-home-buyer',x).values;near(r.available,130000);near(r.ceiling,1499999.99);assert.throws(()=>M.calculate('first-home-buyer',{...x,hbp:60001}));near(M.calculate('first-home-buyer',{...x,fhsa:0,hbp:0,savings:35000,closing:0}).values.ceiling,600000);});
test('15 pages trace to all 11 mathematical app sources without publishing private Dart',()=>{const manifest=require('../docs/reviews/canada-app-source-manifest.json');assert.equal(new Set(C.catalog.map(c=>c.source)).size,11);for(const c of C.catalog){assert.ok(manifest.files.some(f=>f.path===c.source));assert.ok(fs.existsSync('tools/canada/'+c.id+'.html'));assert.equal(fs.existsSync(c.source),false);}});

test('qualifying calculations support the full 40% quote input range plus the 2-point buffer',()=>{for(const id of ['stress-test','affordability']){const x=C.validate(id,{...fixtures[id],rate:40}),r=M.calculate(id,x);for(const value of Object.values(r.values))assert.ok(Number.isFinite(value));if(id==='stress-test')near(r.values.qualifyingRate,42);}assert.throws(()=>C.validate('stress-test',{...fixtures['stress-test'],rate:40.01}));});

// NB Real Property Transfer Tax Act 2(3): nearest dollar, half a dollar rounds up.
test('New Brunswick transfer tax rounds the assessed tax to whole dollars',()=>{
 for(const [value,expected] of [[123449,1234],[123450,1235],[123451,1235],[700000,7000]]) near(M.transferTax(value,'NB'),expected);
});

function scenario(id, overrides) {
 const x = C.validate(id, {...fixtures[id], ...overrides});
 return M.calculate(id, x);
}
test('fixed obligations above either ratio have no feasible purchase', () => {
 const x = {income:60000,tax:6000,heat:150,debts:3000};
 assert.throws(()=>scenario('affordability',x),/No purchase price fits/);
 assert.throws(()=>scenario('affordability',{...x,debts:0,heat:1450.01}),/No purchase price fits/);
 // A boundary amount can still fund a cash-only purchase.
 const r=scenario('affordability',{...x,debts:1550}).values;
 near(r.tds,44);near(r.loan,0);near(r.price,70000);
});
test('affordability handles the uninsured threshold and the exact insured price cap', () => {
 const x={income:600000,down:125000};
 near(scenario('affordability',x).values.price,1499999.99);
 near(scenario('affordability',{...x,years:30,eligible:'no'}).values.price,625000);
 near(scenario('affordability',{...x,down:300000}).values.price,1500000);
 assert.throws(()=>scenario('affordability',{down:.01}),/No supported purchase/);
});
test('first-home funds cover reserves first and report the combined shortage once', () => {
 const x={price:500000,savings:5000,closing:12000};
 const r=scenario('first-home-buyer',x).values;
 near(r.closingGap,7000);near(r.shortfall,25000);near(r.totalGap,32000);
 for(const [savings,gap] of [[12000,25000],[15000,22000],[37000,0],[50000,0]]){
  const a=scenario('first-home-buyer',{...x,savings}).values;
  near(a.closingGap,0);near(a.totalGap,gap);
 }
});
test('renewal payment break-even is bounded by the common horizon', () => {
 const x={loan:120000,oldRate:0,rate:0,years:10,newYears:20,horizon:12};
 near(scenario('renewal',{...x,fees:6000}).values.breakEven,12);
 assert.equal(scenario('renewal',{...x,fees:6000.01}).values.breakEven,null);
 assert.equal(scenario('renewal',{fees:100000,horizon:60}).values.breakEven,null);
 assert.equal(scenario('renewal',{...x,fees:100,newYears:10}).values.breakEven,null);
 near(scenario('renewal',{...x,fees:100,cashback:200}).values.breakEven,0);
});
test('all five payment plans expose comparable payments and total interest', () => {
 const result=scenario('payment-frequency',{loan:300000,rate:0,years:25});
 const keys=['monthly','biweekly','weekly','acceleratedBiweekly','acceleratedWeekly'];
 for(const [i,k] of keys.entries()){
  near(result.values[k],[1000,300000/650,300000/1300,500,250][i]);
  near(result.values[k+'Interest'],0);
 }
 assert.equal(result.values.acceleratedBiweeklyCount,600);
 assert.equal(result.values.acceleratedWeeklyCount,1200);
 const second=scenario('payment-frequency',{rate:5});
 for(const [i,k] of keys.entries()){
  near(second.values[k],second.tables[0].rows[i][1]);
  near(second.values[k+'Interest'],second.tables[0].rows[i][3]);
 }
});
test('the final schedule row settles fractional residuals at the input limits',()=>{
 const s=scenario('amortization',{loan:100000000,rate:40,years:40,frequency:'26',comp:'monthly'}).schedule;
 assert.equal(s.rows.length,1040);
 assert.equal(s.rows.at(-1).balance,0);
 near(s.rows.at(-1).principal,s.rows.at(-2).balance);
 near(s.rows.reduce((v,r)=>v+r.principal,0),100000000);
});
