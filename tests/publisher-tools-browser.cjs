/* Local release QA with external traffic blocked and explicit test-only fixtures. */
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),http=require('node:http'),{chromium}=require('playwright');
const aliases=require('../data/tool-redirects.json'),root=path.resolve(__dirname,'..'),base='http://127.0.0.1:8893';
const fixtures={usa:require('./fixtures/us-tools-inputs.json'),canada:require('./fixtures/canada-tools-inputs.json'),...require('./fixtures/country-tools-inputs.json')};
const countries={usa:['us','USMortgageTools'],canada:['canada','CanadaMortgageTools'],uk:['uk','CountryMortgageTools'],australia:['australia','CountryMortgageTools'],newzealand:['newzealand','CountryMortgageTools'],india:['india','CountryMortgageTools'],europe:['europe','CountryMortgageTools']};
// Use normal motion and the published CSS. A scroll animation after submit
// must not move the next control while a reader taps Keep or Reset.
async function checkImmediateActions(browser){
 const context=await browser.newContext({viewport:{width:1360,height:820},reducedMotion:'no-preference'});
 try{
  await context.route('**/*',r=>new URL(r.request().url()).origin===base?r.continue():r.abort());
  const page=await context.newPage();
  await page.goto(base+'/tools/usa/term-comparison');
  const form=page.locator('main form'),compare=page.locator('.compare-results');
  const rate=form.locator('[name=rate]');
  await form.locator('[name=price]').fill('450000');
  await rate.fill('7.23');
  const submit=form.locator('[type=submit]');
  await submit.click();
  const keep=compare.getByRole('button',{name:'Keep for comparison'});
  await keep.click({timeout:4000});
  assert.equal(await compare.locator('thead th').count(),2);
  await rate.fill('6.51');
  await submit.click();
  assert.deepEqual(await compare.locator('tbody tr').first().locator('td').allTextContents(),['7.23','6.51']);
  await form.locator('[type=reset]').click({timeout:4000});
  await page.locator('[data-result-panel]').waitFor({state:'hidden',timeout:2500});
  assert.equal(await rate.inputValue(),'');
  assert.equal(await compare.locator('table').count(),0);
  console.log('PASS: normal motion, immediate Keep, second calculation and one-click reset.');
 }finally{await context.close();}
}
(async()=>{
 const server=http.createServer((req,res)=>{let u=new URL(req.url,base),f=path.resolve(root,'.'+decodeURIComponent(u.pathname));if(f!==root&&!f.startsWith(root+'/'))return res.writeHead(403).end();if(fs.existsSync(f)&&fs.statSync(f).isDirectory())f=path.join(f,'index.html');if(!fs.existsSync(f)&&!path.extname(f))f+='.html';if(!fs.existsSync(f))return res.writeHead(404).end();res.setHeader('Content-Type',({'.js':'text/javascript','.css':'text/css','.json':'application/json','.html':'text/html','.svg':'image/svg+xml'})[path.extname(f)]||'application/octet-stream');fs.createReadStream(f).pipe(res);});await new Promise(r=>server.listen(8893,'127.0.0.1',r));
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH});let count=0;
 try{await checkImmediateActions(browser);for(const width of[320,390,1280]){
  const context=await browser.newContext({viewport:{width,height:900},reducedMotion:'reduce'});await context.route('**/*',r=>{assert.equal(r.request().method(),'GET');return new URL(r.request().url()).origin===base?r.continue():r.abort();});
  for(const[country,[file,model]]of Object.entries(countries)){
   const C=require('../js/'+file+'-tools-catalog');for(const c of C.catalog.filter(x=>!aliases[country]?.[x.id]&&(width===320||x.id==='mortgage'||country==='canada'||country==='uk'))){
    const p=await context.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));await p.goto(base+'/tools/'+country+'/'+c.id,{waitUntil:'domcontentloaded'});await p.addStyleTag({content:'*{scroll-behavior:auto!important;transition:none!important;animation:none!important}'});
    const form=p.locator('main form'),panel=p.locator('[data-result-panel]'),out=p.locator('[data-results]');await form.locator('[type=submit]').waitFor();assert.equal(await panel.isVisible(),false);
    await p.evaluate(m=>{window.__calls=0;const f=window[m].calculate;window[m].calculate=(...args)=>{window.__calls++;return f(...args);};},model);
    const values={...fixtures[country][c.id],...(country==='usa'&&c.id==='tax-deduction'?{standard:33000.25,saltLimit:10000.50}:{})};
    for(const f of c.fields){const e=form.locator('[name="'+f.key+'"]');if(f.type==='select')await e.selectOption(String(values[f.key]));else await e.fill(String(values[f.key]));}
    if(country==='usa'&&c.id==='tax-deduction'){
     for(const [key,guide] of [['saltLimit','Schedule A'],['standard','Form 1040'],['debtLimit','Publication 936']]){
      const input=form.locator('#input-'+key);
      assert.equal(await input.getAttribute('step'),'any');
      assert.equal(await input.getAttribute('aria-describedby'),'input-'+key+'-help');
      assert.ok((await form.locator('#input-'+key+'-help').innerText()).includes(guide));
      assert.ok(await input.evaluate(el=>el.checkValidity()));
     }
     assert.equal(await p.getByText('The example assumes a single filer',{exact:false}).count(),0);
    }
    assert.equal(await panel.isVisible(),false);assert.equal(await p.evaluate(()=>__calls),0,'typing calculation');await form.locator('[type=submit]').click();await out.locator('dl').waitFor();assert.equal(await p.evaluate(()=>__calls),1);assert.doesNotMatch(await out.innerText(),/NaN|Infinity/);
    const compare=p.locator('.compare-results');
    await compare.getByRole('button',{name:'Keep for comparison'}).click({timeout:5000});
    const kept=await compare.locator('tbody td').first().textContent();
    assert.equal(kept,await out.locator('dl dd').first().textContent());
    await form.locator('[type=submit]').click();
    assert.equal(await compare.locator('thead th').count(),3);
    assert.equal(await compare.locator('tbody tr').first().locator('td').last().textContent(),kept);
    if(country==='canada'&&c.id==='payment-frequency'){
     for(const plan of ['Monthly plan','Biweekly','Weekly','Accelerated biweekly','Accelerated weekly']){
      const row=compare.getByRole('rowheader',{name:plan+' total interest',exact:true});
      assert.equal(await row.count(),1);
     }
    }
    if(['canada','uk'].includes(country)&&c.id==='amortization'){
     await out.getByText('Full payment schedule (300 rows)',{exact:true}).click();
     const download=p.waitForEvent('download',{timeout:10000});
     await out.getByRole('button',{name:'Download payment schedule (CSV)'}).click();
     const file=await download;
     assert.equal(file.suggestedFilename(),country+'-amortization-schedule.csv');
     const csv=fs.readFileSync(await file.path(),'utf8').trim().split(/\r?\n/);
     assert.equal(csv.length,301);
     assert.equal(Number(csv.at(-1).split(',')[4]),0);
     assert.ok(Math.abs(csv.slice(1).reduce((sum,r)=>sum+Number(r.split(',')[2]),0)-values.loan)<.005);
    }
    for(const d of await out.locator('details').all())await d.evaluate(e=>e.open=true);assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false,country+'/'+c.id+' overflow '+width);
    await form.locator('input').first().fill('');assert.equal(await compare.locator('thead th').count(),2);assert.equal(await panel.isVisible(),false);await form.locator('[type=submit]').click();assert.equal(await p.evaluate(()=>__calls),2);assert.equal(await panel.isVisible(),false);
    await form.locator('[type=reset]').click();assert.equal(await compare.locator('table').count(),0);assert.equal(await panel.isVisible(),false);assert.equal(await out.locator('dl').count(),0);for(const f of c.fields)assert.equal(await form.locator('[name="'+f.key+'"]').inputValue(),String(C.defaults(c.id)[f.key]));
    if(country==='canada'&&['affordability','first-home-buyer','renewal'].includes(c.id)){
     const cases={
      'affordability':{income:60000,down:70000,tax:6000,heat:150,debts:3000,rate:3.99},
      'first-home-buyer':{price:500000,savings:5000,closing:12000},
      'renewal':{loan:520000,oldRate:3.99,rate:3.49,fees:100000,horizon:60}
     };
     for(const [key,value] of Object.entries(cases[c.id]))await form.locator('[name="'+key+'"]').fill(String(value));
     await form.locator('[type=submit]').click();
     const metric=key=>out.locator('[data-metric="'+key+'"] dd').innerText({timeout:3000});
     if(c.id==='affordability'){
      assert.equal(await panel.isVisible(),false);
      assert.match(await form.locator('[data-error]').innerText(),/No purchase price fits/);
     }else if(c.id==='first-home-buyer'){
      assert.match(await metric('closingGap'),/7,000\.00$/);
      assert.match(await metric('totalGap'),/32,000\.00$/);
     }else assert.match(await metric('breakEven'),/Not reached/);
     assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);
     await form.locator('[type=reset]').click();
     await panel.waitFor({state:'hidden',timeout:2500});
    }
    if(country==='uk'&&['affordability','remortgage','help-to-buy','sdlt','lbtt','ltt'].includes(c.id)){
     const cases={
      'affordability':{net:5000,living:5150,down:87500,rate:4.48},
      'remortgage':{loan:262500,oldRate:4.75,rate:4.48,fees:50000},
      'help-to-buy':{originalPrice:200000,equity:20,repaid:10,currentValue:300000,sale:320000,feeRate:1.75,management:1},
      'sdlt':{price:295000},'lbtt':{price:235000},'ltt':{price:280000}
     };
     for(const [key,value] of Object.entries(cases[c.id]))await form.locator('[name="'+key+'"]').fill(String(value));
     await form.locator('[type=submit]').click();
     const metric=key=>out.locator('[data-metric="'+key+'"] dd').innerText({timeout:3000});
     if(c.id==='affordability'){
      assert.equal(await panel.isVisible(),false);
      assert.match(await form.locator('[data-error]').innerText(),/exceed.*£150.00/);
     }else if(c.id==='remortgage')assert.match(await metric('breakEven'),/Not reached/);
     else if(c.id==='help-to-buy'){
      assert.equal(await metric('redemption'),'£32,000.00');
      assert.equal(await metric('monthly'),'£30.17');
     }else{
      assert.equal(await metric('tax'),{sdlt:'£4,750.00',lbtt:'£1,800.00',ltt:'£3,300.00'}[c.id]);
      await out.locator('summary').click();
      assert.ok(await out.locator('tbody tr').count()>=2);
     }
     assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);
     await form.locator('[type=reset]').click();
     await panel.waitFor({state:'hidden',timeout:2500});
    }
    assert.deepEqual(errors,[],country+'/'+c.id);await p.close();count++;
   }console.log('Passed '+country+' at '+width+'px; cumulative '+count);
  }
  const p=await context.newPage();await p.goto(base+'/privacy-settings');assert.equal(await p.evaluate(()=>adsbygoogle.pauseAdRequests),1);assert.equal(await p.locator('meta[name=mpg-ad-eligible]').getAttribute('content'),'false');assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);await p.close();await context.close();
 }console.log('PASS: '+count+' tool/viewport checks; all 143 surviving tools at 320px and seven principal tools and every Canadian and UK tool also at 390px/1280px; submit-only, invalidation/reset, no overflow/JS errors; permanently paused privacy settings. External network blocked.');}finally{await browser.close();await new Promise(r=>server.close(r));}
})().catch(e=>{console.error(e);process.exitCode=1});
