const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const read=file=>fs.readFileSync(path.join(__dirname,'..',file),'utf8');
const checks=require('../contents/Tools/document-checks.json'), answers=require('../contents/Tools/reading-results.json');
const aliases=require('../data/tool-redirects.json');
const plain=s=>s.replaceAll('&#39;',"'").replaceAll('&amp;','&').replaceAll('&quot;','"').replaceAll('&gt;','>').replaceAll('&lt;','<');
test('every canonical tool has distinct, visible document guidance and a working local destination',()=>{
 const seen=new Set(), intros=new Set();
 assert.equal(Object.keys(checks).length,143);
 for(const [key,[tip,target,label]] of Object.entries(checks)){
  const html=plain(read('tools/'+key+'.html'));
  const intro=html.match(/<p class="tool-intro">(.*?)<\/p>/)[1];
  assert.ok(!intros.has(intro),key);intros.add(intro);
  assert.ok(!html.split('aria-label="Related calculators"')[1].split('</nav>')[0].includes('href="/tools/'+key+'"'),key);
  assert.ok(!seen.has(tip),key);seen.add(tip);
  assert.ok(html.includes(tip)&&html.includes('href="'+target+'">'+label+'</a>'),key);
  assert.ok(/href="https:\/\/[^"]+"/.test(html.split('id="method-heading"')[1].split('<!-- EDITORIAL CONTENT -->')[0]),key);
  if(answers[key])for(const line of answers[key])assert.ok(html.includes(line),key);
  assert.notEqual('/tools/'+key,target);assert.doesNotMatch(read(target.slice(1)+'.html'),/name="robots" content="noindex/);
  assert.ok(html.includes('/js/compare-results.js')&&html.includes('data-results'),key);
  assert.doesNotMatch(html,/class="worked-example"|Alternative calculation|Published mortgage reference:|zero explicitly excludes/,key);
  const [market,id]=key.split('/');assert.ok(!aliases[market]?.[id],key);
 }
});
test('guides keep source attribution and support comparison exactly where calculators are available',()=>{
 const guides=fs.readdirSync(path.join(__dirname,'../blog')).filter(x=>x.endsWith('.html')&&x!=='index.html');
 let calculators=0;
 for(const name of guides){
  const html=read('blog/'+name), article=html.split('<article')[1].split('</article>')[0];
  assert.match(article,/href="https:\/\//);assert.match(article,/href="\/tools\//);
  assert.match(article,/\/authors\/abdul-raheem/);assert.match(article,/\/editorial-policy/);
  assert.doesNotMatch(article,/Scenario [AB]\b|Reset example|worked example below|<!-- comparison -->/i,name);
  const interactive=article.includes('data-results');
  assert.equal((html.match(/\/js\/compare-results.js/g)||[]).length,Number(interactive),name);
  if(interactive){assert.match(article,/<form /);calculators++;}
 }
 assert.equal(guides.length,45);assert.equal(calculators,38);
 assert.doesNotMatch(read('js/compare-results.js'),/localStorage|sessionStorage|fetch\(|XMLHttpRequest|innerHTML|sendBeacon/);
});

test('public navigation reflects the published inventory and the visible instructions',()=>{
 const home=read('index.html'), ca=read('canada-mortgage-calculator.html');
 const listed=new Set(Array.from(read('blog/index.html').matchAll(/href="(\/blog\/[a-z0-9-]+)" class="blog-card"/g),m=>m[1]));
 assert.equal(listed.size,45);
 assert.ok(home.includes('data-guide-count>'+listed.size+' guides<'));
 assert.doesNotMatch(ca,/\d+\+ calculators/);
 const tools=new Set(Array.from(ca.matchAll(/href="\/tools\/canada\/([a-z0-9-]+)"/g),m=>m[1]));
 assert.deepEqual(tools,new Set(Object.keys(checks).filter(k=>k.startsWith('canada/')).map(k=>k.split('/')[1])));
 const how=Array.from(home.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g),m=>JSON.parse(m[1])).find(x=>x['@type']==='HowTo');
 for(const step of how.step)assert.ok(home.includes('<h2>'+step.position+'. '+step.name+'</h2>')&&home.includes('<p>'+step.text+'</p>'),step.name);
 assert.ok(home.includes('At zero interest, EMI = P / n.'));
});
