/* UK app references are pinned in docs/reviews/uk-app-source-manifest.json. */
(function(root,factory){const C=typeof module==='object'&&module.exports?require('./mortgage-tools-core'):root.MortgageToolCore,a=factory(C);if(typeof module==='object'&&module.exports)module.exports=a;else root.CountryMortgageTools=a;})(typeof globalThis!=='undefined'?globalThis:this,function(C){
'use strict';
const {m,result,table,payment}=C;
function breakdown(price,region,buyer='standard',nonresident='no'){
 C.check(price,'Dutiable price');
 if(!['england','scotland','wales'].includes(region)||!['standard','first','additional'].includes(buyer)||!['yes','no'].includes(nonresident))throw Error('Choose the correct jurisdiction and buyer category.');
 if(region!=='england'&&nonresident==='yes')throw Error('The 2% non-resident SDLT surcharge is England/Northern Ireland only. Select no for Scottish/Welsh tax scenarios.');
 if(region==='wales'&&buyer==='first')throw Error('Wales has no separate first-time-buyer LTT rate. Select standard or confirmed higher rates.');
 const higher=buyer==='additional'&&price>=40000,first=buyer==='first',rows=[];
 function bands(steps){
  let lower=0;
  for(const [upper,rate] of steps){
   const portion=Math.min(upper,price)-lower;
   if(portion>0)rows.push(['Band '+(rows.length+1),portion,rate,portion*rate/100]);
   if(price<=upper)break;
   lower=upper;
  }
 }
 if(region==='scotland'){
  bands([[first?175000:145000,0],[250000,2],[325000,5],[750000,10],[Infinity,12]]);
  if(higher)rows.push(['ADS',price,8,price*.08]);
 }else if(region==='wales'){
  bands(higher?[[180000,5],[250000,8.5],[400000,10],[750000,12.5],[1500000,15],[Infinity,17]]:[[225000,0],[400000,6],[750000,7.5],[1500000,10],[Infinity,12]]);
 }else{
  bands(first&&price<=500000?[[300000,0],[500000,5]]:[[125000,0],[250000,2],[925000,5],[1500000,10],[Infinity,12]]);
  if(higher)rows.push(['Additional property',price,5,price*.05]);
  if(nonresident==='yes'&&price>=40000)rows.push(['Non-resident',price,2,price*.02]);
 }
 return {rows,total:rows.reduce((sum,row)=>sum+row[3],0)};
}
function tax(...args){return breakdown(...args).total;}

// Value the remaining scheduled payments directly. Rolling a rounded balance
// forward can amplify a tiny early error over 2,600 weekly payments.
function repayment(loan,rate,years,f=12){
 const regular=payment(loan,rate,years,f),r=C.periodic(rate,f),n=years*f;
 const balanceAt=k=>r?regular*(-Math.expm1(-(n-k)*Math.log1p(r)))/r:regular*(n-k);
 return {regular,r,n,balanceAt};
}
function amortization(x){
 const f=Number(x.frequency||12),{regular,r,n,balanceAt}=repayment(x.loan,x.rate,x.years,f);
 const accelerated=x.accelerated==='yes',period=x.lumpPeriod??1;
 if(!Number.isInteger(period)||period<1||period>n)throw Error('Lump-sum period must fall within the schedule.');
 if(accelerated&&![26,52].includes(f))throw Error('Accelerated payments require weekly or biweekly frequency.');
 for(const value of [x.extra,x.lump,x.annualLump])C.check(value??0,'Extra principal');
 const scheduled=accelerated?payment(x.loan,x.rate,x.years)/(f===26?2:4):regular;
 function run(extra,lump,annual){
  const rows=[];
  let balance=x.loan,interest=0,credit=0;
  for(let k=1;k<=n&&balance>0;k++){
   const charge=balance*r;
   if(r)credit+=credit*r+(scheduled-regular)+extra+(k===period?lump:0)+(k%f===0?annual:0);
   // At zero interest use total principal paid, avoiding repeated additions
   // of fractional weekly payments that could create a phantom final row.
   const owed=r?balanceAt(k)-credit:x.loan-k*(scheduled+extra)-(k>=period?lump:0)-Math.floor(k/f)*annual;
   const next=owed<=Math.max(1e-7,8*Number.EPSILON*x.loan)?0:owed,principal=balance-next;
   rows.push({period:k,paid:principal+charge,principal,interest:charge,balance:next});
   interest+=charge;
   balance=next;
  }
  return {rows,interest,balance,periods:rows.length};
 }
 const s=run(x.extra??0,x.lump??0,x.annualLump??0),base=run(0,0,0);
 return result([
  m('payment','Scheduled principal & interest per payment',scheduled),
  m('interest','Projected interest with entered extras',s.interest),
  m('saved','Interest saved versus the same plan without extras',Math.max(0,base.interest-s.interest)),
  m('periods','Payments until payoff',s.periods,'integer'),
  m('yearsSaved','Repayment years saved',(base.periods-s.periods)/f,'number'),
  m('balance','Ending balance',s.balance)
 ],C.scheduleTables(s,f));
}
function compare(x){
 const h=x.horizon;
 if(!Number.isInteger(h)||h<1||h>Math.min(x.years,x.newYears)*12)throw Error('Horizon must fit both remaining amortizations.');
 const a=repayment(x.loan,x.oldRate,x.years),b=repayment(x.loan,x.rate,x.newYears);
 const old=a.balanceAt(h),next=b.balanceAt(h),cost=x.fees+x.penalty+x.repayCashback-x.cashback;
 const saving=a.regular-b.regular,cash=h*saving-cost;
 // Compare cumulative cash at each month including the last selected month.
 let month=cost<=0?0:null;
 for(let i=1;i<=h&&month===null&&saving>0;i++){
  if(i*saving>=cost-8*Number.EPSILON*Math.max(cost,a.regular*i,b.regular*i))month=i;
 }
 return result([
  m('oldPayment','Existing / first quote monthly P&I',a.regular),
  m('newPayment','New / second quote monthly P&I',b.regular),
  m('saving','Monthly payment reduction',saving),
  m('cost','Net upfront cost paid in cash',cost),
  m('cashSaving','Cash-flow saving at selected horizon',cash),
  m('oldBalance','Existing balance at horizon',old),
  m('newBalance','New balance at horizon',next),
  m('economic','Interest-cost difference after cash fees',cash+old-next),
  m('breakEven','Months to recover upfront cost within comparison period',month,'integer')
 ],[],[month===null?'Monthly savings do not recover the upfront cost within '+h+' months.':month===0?'No net upfront cost to recover. Check for higher monthly payments.':'This payback calculation uses payment savings only.',
 'A longer term can lower payments while leaving a larger balance. Check both balances and the interest difference. The comparison assumes constant rates, cash fees and no cash-out or tax effects.']);
}
function calculate(id,x){switch(id){
 case'amortization':case'overpayment':return amortization(x);
 case'remortgage':case'rate-comparison':return compare(x);
 case'interest-only':{
  if(x.ioYears>=x.years)throw Error('Interest-only years must be below total repayment years.');
  const plan=repayment(x.loan,x.rate,x.years);
  return result([m('io','Interest-only monthly payment',x.loan*x.rate/1200),m('repayment','Repayment payment from outset',plan.regular),m('ioBalance','Interest-only principal after entered period',x.loan),m('repaymentBalance','Repayment-model balance at same point',plan.balanceAt(x.ioYears*12)),m('after','P&I after interest-only period, at unchanged rate',payment(x.loan,x.rate,x.years-x.ioYears))]);
 }
 case'affordability':{
  const deficit=Math.round(x.living*100)+Math.round(x.debts*100)-Math.round(x.net*100);
  if(deficit>0)throw Error('Monthly costs exceed take-home income by £'+(deficit/100).toFixed(2)+'. No purchase budget fits these figures. Check expenses and debt payments.');
  const estimate=C.calculate(id,{...x,net:-deficit/100,living:0,debts:0});
  if(deficit===0)estimate.notices.unshift('No monthly payment capacity remains. The price shown is limited to your cash deposit.');
  return estimate;
 }
 case'sdlt':case'lbtt':case'ltt':{
  const {rows,total}=breakdown(x.price,{sdlt:'england',lbtt:'scotland',ltt:'wales'}[id],x.buyer,x.nonresident);
  const notes=['Residential estimate before filing adjustments or rounding. Confirm eligibility with your conveyancer. Excludes corporate, trust, linked, mixed-use, lease-rent and transitional transactions.'];
  if(id==='sdlt'&&x.buyer==='first'&&x.price>500000)notes.unshift('The price exceeds £500,000. First-time buyer relief does not apply to any part of this purchase.');
  return result([m('tax','Modeled residential purchase tax',total),m('cash','Price plus purchase tax',x.price+total)],
   [table('How the tax adds up',['Charge','Amount taxed','Rate','Tax'],rows,['text','money','percent','money'])],notes);
 }
 case'shared-ownership':{const share=x.price*x.share/100;if(x.down>share)throw Error('Deposit cannot exceed the purchased share.');const loan=share-x.down,p=payment(loan,x.rate,x.years),rent=(x.price-share)*x.rentRate/1200;return result([m('share','Purchased equity share value',share),m('loan','Mortgage on purchased share',loan),m('payment','Monthly mortgage P&I',p),m('rent','Monthly rent on unsold share at entered rate',rent),m('service','Entered monthly service / ground / other charges',x.service),m('monthly','Mortgage + modeled rent + entered charges',p+rent+x.service),m('upfront','Deposit + confirmed transaction tax / other cash costs',x.down+x.tax+x.fees)],[],['Service charges can apply to the whole property. Tax depends on elections, rent, staircasing and relief conditions; enter the conveyancer-confirmed tax rather than applying ordinary SDLT to the share. No scheme/income eligibility, rent inflation or future staircasing is inferred.']);}
 case'help-to-buy':{
  const repaid=x.repaid??0,sale=x.sale??0,remaining=x.equity-repaid;
  if(remaining<=0)throw Error('Enter a positive outstanding share. The share already repaid must be smaller than the original equity share.');
  const original=x.originalPrice*x.equity/100,base=Math.max(x.currentValue,sale);
  const redemption=base*remaining/100,fee=x.originalPrice*remaining/100*x.feeRate/1200;
  return result([
   m('original','Original equity-loan amount',original),
   m('remaining','Equity share still owed',remaining,'percent'),
   m('basis','Value used for redemption',base),
   m('redemption','Indicative full redemption of the remaining share',redemption),
   m('fee','Monthly interest on the remaining share of the original price',fee),
   m('management','Entered monthly management fee',x.management),
   m('monthly','Equity-loan interest + management fee',fee+x.management)
  ],[],[sale>x.currentValue?'The agreed sale price exceeds the valuation, so the sale price sets the repayment amount.':'The provider-approved valuation sets the repayment amount.',
   'England Help to Buy is closed to new applications. Confirm the outstanding percentage and final redemption statement with the administrator. The estimate excludes arrears, administration, valuation and legal costs.']);
 }
 default:return C.calculate(id,x);
}}
return{tax,calculate};});
