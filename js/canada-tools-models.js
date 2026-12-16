/* Canada tools; read-only Dart reference 9f79ea9. Correct equivalent-period
 * compounding and dated rules: see docs/reviews/canada-tools-port.md. */
(function(root,factory){const a=factory();if(typeof module==='object'&&module.exports)module.exports=a;else root.CanadaMortgageTools=a;})(typeof globalThis!=='undefined'?globalThis:this,function(){
'use strict';
function check(v,label,min=0,max=1e9){if(!Number.isFinite(v)||v<min||v>max)throw Error(label+' is outside the supported range.');return v;}
function periodic(rate,frequency=12,comp='semiannual'){check(rate,'Annual rate',0,42);if(!['semiannual','monthly'].includes(comp))throw Error('Unsupported compounding convention.');if(![12,24,26,52].includes(frequency))throw Error('Unsupported payment frequency.');return Math.expm1(Math.log1p(rate/(comp==='semiannual'?200:1200))*(comp==='semiannual'?2:12)/frequency);}
function payment(loan,rate,years,frequency=12,comp='semiannual'){check(loan,'Principal');check(years,'Amortization',1,40);if(!Number.isInteger(years))throw Error('Enter whole amortization years.');const r=periodic(rate,frequency,comp),n=years*frequency;return r?loan*r/-Math.expm1(-n*Math.log1p(r)):loan/n;}
function schedule(loan,rate,years,{frequency=12,comp='semiannual',extra=0,lump=0,lumpPeriod=0,annualLump=0,accelerated=false}={}){
 if(accelerated&&![26,52].includes(frequency))throw Error('Accelerated plans require 26 or 52 payments per year.');
 [extra,lump,annualLump].forEach(v=>check(v,'Extra principal'));const n=years*frequency;if(!Number.isInteger(lumpPeriod)||lumpPeriod<0||lumpPeriod>n||lump>0&&lumpPeriod<1)throw Error('Choose a valid lump-sum payment period.');
 const p=accelerated?payment(loan,rate,years,12,comp)/(frequency===26?2:4):payment(loan,rate,years,frequency,comp),r=periodic(rate,frequency,comp);let balance=loan,interest=0;const rows=[];
 // Clear the exact outstanding principal at maturity, including any accumulated floating-point residual.
 for(let period=1;period<=n&&balance>1e-7;period++){const charge=balance*r,scheduled=period===n?balance+charge:Math.min(balance+charge,p+extra),additional=Math.min(Math.max(0,balance+charge-scheduled),(period===lumpPeriod?lump:0)+(period%frequency===0?annualLump:0)),paid=scheduled+additional,principal=paid>=balance+charge?balance:paid-charge;balance=Math.max(0,balance-principal);if(balance<1e-7)balance=0;interest+=charge;rows.push({period,paid,principal,interest:charge,balance,extra:additional});}
 return {payment:p,interest,periods:rows.length,balance,rows};
}
function minimumDown(price){check(price,'Purchase price');return price>=1500000?price*.2:price<=500000?price*.05:25000+(price-500000)*.1;}
function insurance(price,down,years,eligible30=false,taxRate=0){check(price,'Price',1);check(years,'Amortization',1,40);if(!Number.isInteger(years))throw Error('Enter whole amortization years.');check(down,'Cash down',0,price);check(taxRate,'Provincial premium tax rate',0,30);const minimum=minimumDown(price),base=price-down,ltv=base/price*100;if(down+1e-7<minimum)throw Error('Cash down is below the minimum for this standard owner-occupied 1–2 unit purchase model.');if(ltv>80+1e-8&&years>25&&(!eligible30||years>30))throw Error('Insured amortization above 25 years requires confirmed first-time-buyer/new-build eligibility and no more than 30 years.');const rate=ltv<=80+1e-8?0:(ltv<=85+1e-8?2.8:ltv<=90+1e-8?3.1:4)+(years>25?.2:0),premium=base*rate/100;return {minimum,base,ltv,rate,premium,financed:base+premium,cashTax:premium*taxRate/100};}
const qualifyingRate=rate=>Math.max(5.25,rate+2);
function purchase(x){const a=insurance(x.price,x.down,x.years,x.eligible==='yes',x.premiumTax),loan=x.finance==='yes'?a.financed:a.base;return {...a,loan};}
const costs=x=>x.tax/12+x.heat+x.condo*.5+x.ground;
const R=(metrics,tables=[],notices=[])=>({values:Object.fromEntries(metrics.map(m=>[m.key,m.value])),metrics,tables,notices});
const m=(key,label,value,unit='money')=>({key,label,value,unit});
const table=(title,headers,rows,units)=>({title,headers,rows,units});
function scheduleTable(s,frequency){return table('Full payment schedule',['Period','Payment','Principal','Interest','Ending balance'],s.rows.map(r=>[r.period,r.paid,r.principal,r.interest,r.balance]),['integer','money','money','money','money']);}
function annualTable(s,frequency){const rows=[];for(const r of s.rows){const y=Math.floor((r.period-1)/frequency);rows[y]??=[y+1,0,0,0];rows[y][1]+=r.principal;rows[y][2]+=r.interest;rows[y][3]=r.balance;}return table('Annual repayment summary',['Year','Principal','Interest','Ending balance'],rows,['integer','money','money','money']);}
function bands(value,steps){let previous=0,tax=0;for(const [upper,rate]of steps){tax+=Math.max(0,Math.min(value,upper)-previous)*rate;previous=upper;if(value<=upper)break;}return tax;}
const on=[[55000,.005],[250000,.01],[400000,.015],[2000000,.02],[Infinity,.025]],to=[...on.slice(0,4),[3000000,.025],[4000000,.044],[5000000,.0545],[10000000,.065],[20000000,.0755],[Infinity,.086]];
function transferTax(value,region,localRate=0,confirmed=0){check(value,'Taxable value');switch(region){case'ON':return bands(value,on);case'TO':return bands(value,on)+bands(value,to);case'BC':return bands(value,[[200000,.01],[2000000,.02],[Infinity,.03]])+Math.max(0,value-3000000)*.02;case'MB':return bands(value,[[30000,0],[90000,.005],[150000,.01],[200000,.015],[Infinity,.02]]);case'AB':return value>0?50+Math.ceil(value/5000)*5:0;case'QC-MTL':return bands(value,[[62900,.005],[315000,.01],[552300,.015],[1104700,.02],[2136500,.025],[3113000,.035],[Infinity,.04]]);case'NB':return Math.round(value/100);case'NS':return value*localRate/100;case'QC':case'SK':case'OTHER':return confirmed;default:throw Error('Choose a supported jurisdiction.');}}
function calculate(id,x){
 switch(id){
 case'mortgage':{
  const a=purchase(x),f=Number(x.frequency),p=payment(a.loan,x.rate,x.years,f,x.comp),monthly=p*f/12;
  return R([m('payment','Scheduled principal & interest per payment',p),m('frequency','Payments per year',f,'integer'),m('monthly','Monthly equivalent P&I budget',monthly),m('base','Base purchase loan',a.base),m('premium','CMHC premium',a.premium),m('loan','Principal after selected premium treatment',a.loan),m('premiumTax','Premium tax paid in cash',a.cashTax),m('cash','Down payment + cash premium/tax',x.down+a.cashTax+(x.finance==='yes'?0:a.premium)),m('interest','Constant-rate amortization interest',Math.max(0,p*x.years*f-a.loan))]);}
 case'cmhc':{
  const a=purchase(x);return R([m('minimum','Minimum cash down in modeled purchase',a.minimum),m('base','Base loan',a.base),m('ltv','Base-loan LTV',a.ltv,'percent'),m('rate','CMHC premium rate',a.rate,'percent'),m('premium','Insurance premium',a.premium),m('loan','Principal after selected premium treatment',a.loan),m('cashTax','Provincial premium tax paid in cash',a.cashTax)]);}
 case'gds-tds':{
  const housing=x.mortgage+x.tax/12+x.heat+x.condo*.5+x.ground;return R([m('housing','Monthly housing included in ratios',housing),m('gds','Gross debt service ratio',housing/x.income*100,'percent'),m('tds','Total debt service ratio',(housing+x.debts)/x.income*100,'percent'),m('remaining','Gross income less modeled obligations',x.income-housing-x.debts)]);}
 case'stress-test':{
  const a=purchase(x),q=qualifyingRate(x.rate),contract=payment(a.loan,x.rate,x.years,12,x.comp),stress=payment(a.loan,q,x.years,12,x.comp),housing=stress+costs(x),income=x.income/12;
  return R([m('qualifyingRate','Standard qualifying-rate scenario',q,'percent'),m('contract','Monthly P&I at contract rate',contract),m('stressed','Monthly P&I at qualifying rate',stress),m('housing','Qualifying monthly housing costs',housing),m('gds','Scenario GDS',housing/income*100,'percent'),m('tds','Scenario TDS',(housing+x.debts)/income*100,'percent')],[],['This standard qualifying illustration does not determine approval. Insured and uninsured rules have separate sources; qualifying uninsured straight switches at renewal may be exempt from the prescribed MQR.']);}
 case'affordability':{
  if(x.down<=0)throw Error('Enter cash down available after closing reserves; a zero-down purchase is outside this model.');
  const monthly=x.income/12,allowance=Math.max(0,Math.min(monthly*x.gds/100,monthly*x.tds/100-x.debts)-costs(x)),q=qualifyingRate(x.rate);let lo=x.down,hi=100000000;
  // Even an all-cash purchase cannot meet the selected ratios if fixed costs already exceed them.
  const overBudget=costs(x)>monthly*x.gds/100+1e-8||costs(x)+x.debts>monthly*x.tds/100+1e-8;
  if(overBudget)throw Error('Housing costs or other debts already exceed the selected GDS or TDS limit before any mortgage payment. No purchase price fits these limits. Check the income, costs and debts.');
  const fits=price=>{try{const a=insurance(price,x.down,x.years,x.eligible==='yes');return payment(a.financed,q,x.years,12,x.comp)<=allowance;}catch(_){return false;}};
  for(let i=0;i<90;i++){const mid=(lo+hi)/2;if(fits(mid))lo=mid;else hi=mid;}
  const price=Math.max(x.down,Math.floor(lo*100)/100);
  if(price<1||!fits(price))throw Error('No supported purchase fits the cash down and payment limits. Check the available down payment and costs.');
  const a=insurance(price,x.down,x.years,x.eligible==='yes'),loan=a.financed,p=payment(loan,x.rate,x.years,12,x.comp),stress=payment(loan,q,x.years,12,x.comp);
  return R([m('price',loan>0?'Purchase-price ceiling in this budget model':'Cash-only budget at these limits',price),m('loan','Principal including modeled insurance',loan),m('premium','Modeled CMHC premium',a.premium),m('allowance','Monthly qualifying P&I allowance',allowance),m('contract','Contract-rate monthly P&I',p),m('stress','Qualifying monthly P&I',stress),m('gds','Modeled GDS',(stress+costs(x))/monthly*100,'percent'),m('tds','Modeled TDS',(stress+costs(x)+x.debts)/monthly*100,'percent')],[],['Cash down must be available after closing reserves and any cash premium taxes. The modeled ceiling is not an approval, appraisal or live property valuation.']);}
 case'amortization':case'prepayment':case'payment-frequency':{
  if(id==='payment-frequency'){
   const rows=[12,26,52].map(f=>{const a=schedule(x.loan,x.rate,x.years,{frequency:f,comp:x.comp});return [f,a.payment,a.periods,a.interest];});
   for(const f of [26,52]){const a=schedule(x.loan,x.rate,x.years,{frequency:f,comp:x.comp,accelerated:true});rows.push([f===26?'Accelerated biweekly':'Accelerated weekly',a.payment,a.periods,a.interest]);}
   // The comparison panel captures summary metrics, while the full table belongs to the latest run.
   const metrics=[m('monthly','Monthly baseline P&I',rows[0][1]),m('monthlyInterest','Monthly plan total interest',rows[0][3])];
   for(const [index,key,label] of [[1,'biweekly','Biweekly'],[2,'weekly','Weekly'],[3,'acceleratedBiweekly','Accelerated biweekly'],[4,'acceleratedWeekly','Accelerated weekly']]){
    const [,amount,count,interest]=rows[index];
    metrics.push(m(key,label+' P&I per payment',amount),m(key+'Interest',label+' total interest',interest));
    if(index>=3)metrics.push(m(key+'Count',label+' payments until payoff',count,'integer'));
   }
   return R(metrics,[table('Regular and accelerated payment comparison',['Payments/year or plan','Payment','Payoff periods','Total interest'],rows,['number','money','integer','money'])]);
  }
  const f=Number(x.frequency),accel=x.accelerated==='yes';if(accel&&![26,52].includes(f))throw Error('Accelerated payments require weekly or biweekly frequency.');
  const base=schedule(x.loan,x.rate,x.years,{frequency:f,comp:x.comp,accelerated:accel}),s=schedule(x.loan,x.rate,x.years,{frequency:f,comp:x.comp,accelerated:accel,extra:x.extra,lump:x.lump,lumpPeriod:x.lumpPeriod,annualLump:x.annualLump});
  const r=R([m('payment','Scheduled P&I per payment',s.payment),m('interest','Interest with entered prepayments',s.interest),m('saved','Interest saved versus the same plan without extras',Math.max(0,base.interest-s.interest)),m('periods','Payments until payoff',s.periods,'integer'),m('yearsSaved','Amortization years saved',(base.periods-s.periods)/f,'number'),m('balance','Ending balance',s.balance)],[annualTable(s,f),scheduleTable(s,f)]);r.schedule=s;return r;}
 case'renewal':case'refinance':case'credit-quote':case'rate-comparison':{
  const old=schedule(x.loan,x.oldRate,x.years,{comp:x.comp}),next=schedule(x.loan,x.rate,x.newYears,{comp:x.comp}),h=x.horizon;if(h>Math.min(x.years,x.newYears)*12)throw Error('Comparison horizon cannot exceed either amortization.');
  const oldRows=old.rows.slice(0,h),newRows=next.rows.slice(0,h),oldPaid=oldRows.reduce((s,r)=>s+r.paid,0),newPaid=newRows.reduce((s,r)=>s+r.paid,0),oldBalance=oldRows.at(-1)?.balance||0,newBalance=newRows.at(-1)?.balance||0,cost=x.fees+x.penalty+x.repayCashback-x.cashback,saving=old.payment-next.payment,interestOld=oldRows.reduce((s,r)=>s+r.interest,0),interestNew=newRows.reduce((s,r)=>s+r.interest,0);
  // Do not extrapolate a payment saving beyond the period covered by both quotes.
  const recovery=cost<=0?0:saving>0?Math.ceil(cost/saving):null;
  return R([m('oldPayment','Existing / first-quote monthly P&I',old.payment),m('newPayment','New / second-quote monthly P&I',next.payment),m('saving','Monthly payment reduction',saving),m('cost','Net upfront costs (paid in cash)',cost),m('cashSaving','Cash-flow saving over selected horizon',oldPaid-newPaid-cost),m('oldBalance','Existing balance at horizon',oldBalance),m('newBalance','New balance at horizon',newBalance),m('economic','Interest-cost difference after fees at horizon',interestOld-interestNew-cost),m('breakEven','Payment-based break-even within selected horizon (months)',recovery!==null&&recovery<=h?recovery:null,'integer')],[],['Balances as well as payments matter when amortizations differ. Fees are modeled as cash paid; no cash-out, capitalized fees or future rate changes are assumed. Break penalties and cashback conditions must come from the lender.']);}
 case'compounding':{
  const semi=payment(x.loan,x.rate,x.years,12,'semiannual'),monthly=payment(x.loan,x.rate,x.years,12,'monthly');return R([m('semi','Monthly P&I with semiannual compounding',semi),m('monthly','Monthly P&I with monthly compounding',monthly),m('difference','Monthly-compounding payment minus semiannual',monthly-semi),m('effectiveSemi','Effective annual rate (semiannual)',Math.expm1(2*Math.log1p(x.rate/200))*100,'percent'),m('effectiveMonthly','Effective annual rate (monthly)',Math.expm1(12*Math.log1p(x.rate/1200))*100,'percent')]);}
 case'first-home-buyer':{
  if(x.hbp>60000)throw Error('HBP amount exceeds the CAD 60,000 per-person limit in this budget model.');const funds=x.fhsa+x.hbp+x.savings+x.cobuyer,available=Math.max(0,funds-x.closing),minimum=minimumDown(x.price);let ceiling=available<25000?available/.05:available<125000?500000+(available-25000)/.1:available<300000?1499999.99:available/.2;
  return R([m('funds','Confirmed purchase funds available',funds),m('closing','Entered closing-cost reserve',x.closing),m('available','Funds remaining for down payment',available),m('minimum','Minimum down for target price',minimum),m('shortfall','Down-payment funding shortfall',Math.max(0,minimum-available)),
    m('closingGap','Unfunded closing reserve',Math.max(0,x.closing-funds)),
    m('totalGap','Total cash still needed for minimum down and closing reserve',Math.max(0,minimum+x.closing-funds)),m('ceiling','Deposit-only price ceiling (not affordability)',ceiling)],[],['FHSA input is a provider-confirmed qualifying withdrawal balance, not annual contribution room. HBP is a repayable RRSP withdrawal, not a grant. Do not count the same savings twice.']);}
 case'land-transfer-tax':{
  const base=transferTax(x.value,x.region,x.localRate,x.confirmedTax),gross=base+x.surcharge+x.registration,rebate=Math.min(x.rebate,base);return R([m('base','Base transfer tax / title levy',base),m('surcharge','Confirmed additional taxes',x.surcharge),m('registration','Other registration / legal costs',x.registration),m('rebate','Confirmed rebate applied',rebate),m('total','Transfer-cost budget',gross-rebate)],[],['Use the legally applicable tax base, which may differ from sale price. Special transactions, non-resident taxes, exemptions and rebate eligibility are not inferred. Enter confirmed additional taxes and rebates separately. Quebec outside Montreal and Saskatchewan use a confirmed local assessment/fee rather than an invented province-wide rate.']);}
 default:throw Error('Unknown Canada tool.');
 }
}
return {periodic,payment,schedule,minimumDown,insurance,qualifyingRate,transferTax,calculate};
});
