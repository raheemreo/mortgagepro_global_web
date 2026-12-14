const{test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const code=fs.readFileSync(__dirname+'/../_worker.js','utf8').replace('export default','globalThis.worker ='),context=vm.createContext({URL,Request,Response,console});vm.runInContext(code,context);
const aliases=require('../data/tool-redirects.json'),env={ASSETS:{fetch:async()=>new Response('asset',{status:200})}};
for(const[country,map]of Object.entries(aliases))for(const[from,to]of Object.entries(map))test(`Permanent redirect preserves query: ${country}/${from}`,async()=>{
 for(const suffix of['','.html','/']){const r=await context.worker.fetch(new Request(`https://mortgageproglobal.com/tools/${country}/${from}${suffix}?state=TX`),env);assert.equal(r.status,301);assert.equal(r.headers.get('location'),`https://mortgageproglobal.com/tools/${country}/${to}?state=TX`);}
 assert.equal((await context.worker.fetch(new Request(`https://mortgageproglobal.com/tools/${country}/${to}`),env)).status,200);
});
test('Canonical protocol/host and advertising control files',async()=>{
 for(const url of['http://mortgageproglobal.com/about','http://www.mortgageproglobal.com/about','https://www.mortgageproglobal.com/about']){const r=await context.worker.fetch(new Request(url+'?a=1'),env);assert.equal(r.status,301);assert.equal(r.headers.get('location'),'https://mortgageproglobal.com/about?a=1');}
 const r=await context.worker.fetch(new Request('https://mortgageproglobal.com/ads.txt'),env);assert.equal(r.status,200);assert.match(r.headers.get('content-type'),/^text\/plain/);assert.equal((await r.text()).trim(),fs.readFileSync(__dirname+'/../ads.txt','utf8').trim());
 const robots=await context.worker.fetch(new Request('https://mortgageproglobal.com/robots.txt'),env);assert.match(await robots.text(),/User-agent: Mediapartners-Google\nAllow: \//);
});

const base = 'https://mortgageproglobal.com';
const serve = (route,envOverride=env,init={}) => context.worker.fetch(new Request(base+route,init),envOverride);
test('www + alias and blog/index variants have one canonical destination', async () => {
  for (const [from,to] of [['/tools/usa/ho1.html','/tools/usa/homeowner-insurance'],['/blog','/blog/'],['/blog/index.html','/blog/'],['/index.html','/']]) {
    const response = await context.worker.fetch(new Request('http://www.mortgageproglobal.com'+from+'?src=a%20b'),env);
    assert.equal(response.status,301);
    assert.equal(response.headers.get('location'),base+to+'?src=a%20b');
    assert.equal((await serve(to)).status,200);
  }
});
test('every sitemap path reaches the intended asset binding once', async () => {
  const urls=Array.from(fs.readFileSync(__dirname+'/../sitemap.xml','utf8').matchAll(/<loc>([^<]+)<\/loc>/g),m=>m[1]);
  assert.ok(urls.length);
  for (const url of urls) {
    const seen=[];
    const response=await context.worker.fetch(new Request(url),{ASSETS:{fetch:async req=>{seen.push(req.url);return new Response('ok');}}});
    assert.equal(response.status,200);
    assert.deepEqual(seen,[url]);
  }
});
test('internal files excluded from upload and inaccessible via routing', async () => {
  for (const name of ['audit','.github','.wrangler','scripts','tests','node_modules']) {
    for (const conf of ['.assetsignore','.wranglerignore']) assert.ok(fs.readFileSync(__dirname+'/../'+conf,'utf8').split(/\r?\n/).includes(name+'/'));
    assert.equal((await serve('/'+name+'/file.json')).status,404);
  }
});
test('temporary binding failures stay distinct from missing pages', async () => {
  const down=await serve('/about',{ASSETS:{fetch:async()=>{throw Error('offline');}}});
  assert.equal(down.status,503);
  assert.ok(down.headers.get('retry-after'));
  const missing=await serve('/missing',{ASSETS:{fetch:async()=>new Response(null,{status:404})}},{headers:{Accept:'text/html'}});
  assert.equal(missing.status,404);
  assert.equal(missing.headers.get('x-robots-tag'),'noindex');
  assert.match(await missing.text(),/Find a calculator/);
});
test('control files support HEAD and robots text matches the static copy', async () => {
  for (const file of ['robots.txt','ads.txt']) {
    const r=await serve('/'+file,env,{method:'HEAD'});
    assert.equal(r.status,200);
    assert.equal(r.body,null);
    assert.equal((await (await serve('/'+file)).text()).trim(),fs.readFileSync(__dirname+'/../'+file,'utf8').trim());
  }
});
test('conditional requests and HEAD survive, mutable assets revalidate',async()=>{
  for(const path of ['/sitemap.xml','/data/rates.json','/js/rate-snapshot.js?v=abc','/components/header.html']){
    const response=await serve(path,{ASSETS:{fetch:async req=>{
      assert.equal(req.method,'HEAD');
      assert.equal(req.headers.get('if-none-match'),'"v1"');
      return new Response(null,{status:304,headers:{ETag:'"v1"'}});
    }}},{method:'HEAD',headers:{'If-None-Match':'"v1"'}});
    assert.equal(response.status,304);
    assert.match(response.headers.get('cache-control'),/must-revalidate/);
    assert.equal(response.headers.get('etag'),'"v1"');
  }
});
test('a binding redirect back to the same clean route never loops', async () => {
  for (const ok of [true,false]) {
    const response=await serve('/about?ref=1',{ASSETS:{fetch:async req=>
      ok && req.url === base+'/about.html?ref=1' ? new Response('about') : Response.redirect(base+'/about?ref=1',307)}});
    assert.equal(response.status,ok ? 200 : 503);
    assert.equal(response.headers.get('location'),null);
  }
});
test('file-only tools resolve on missing clean paths and preserve HEAD and query', async () => {
  for (const throws of [true,false]) {
    const response = await serve('/tools/canada/mortgage?ref=1',{ASSETS:{fetch:async req=>{
      assert.equal(req.method,'HEAD');
      if (req.url === base+'/tools/canada/mortgage.html?ref=1') return new Response(null,{status:200});
      if (throws) throw Error('File unavailable');
      return new Response(null,{status:404});
    }}},{method:'HEAD'});
    assert.equal(response.status,200);
  }
});
test('release HEAD reports the running version without changing robots instructions',async()=>{
  const bound={CF_VERSION_METADATA:{id:'worker-version'}};
  const head=await serve('/robots.txt?release=expected',bound,{method:'HEAD'});
  assert.equal(head.headers.get('x-mpg-version'),'worker-version');
  assert.equal(head.headers.get('cache-control'),'no-store');
  assert.equal(head.body,null);
  const robots=await serve('/robots.txt',bound);
  assert.equal(robots.headers.has('x-mpg-version'),false);
  assert.equal((await robots.text()).trim(),fs.readFileSync(__dirname+'/../robots.txt','utf8').trim());
});
