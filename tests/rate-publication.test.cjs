const {test}=require('node:test'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const {verify}=require('../scripts/verify_rate_publication.cjs');
const snapshot={version:2,generatedAt:'2026-10-27T11:00:00Z',rates:{example:{rate:2}}},script='window.MPG_RATE_SNAPSHOT = '+JSON.stringify(snapshot)+';';
const hash=crypto.createHash('sha256').update(script).digest('hex').slice(0,12);
function fetcher(overrides={}){const bodies={'/data/rates.json':JSON.stringify(snapshot),['/js/rate-snapshot.js?v='+hash]:script,'/':'<script src="/js/rate-snapshot.js?v='+hash+'"></script>',...overrides};return async url=>new Response(bodies[new URL(url).pathname+new URL(url).search]||'',{status:200});}
test('matching deployed snapshot and referenced asset pass',()=>verify(snapshot,script,fetcher()));
test('old deployed JSON fails even when the browser asset is current',()=>assert.rejects(verify(snapshot,script,fetcher({'/data/rates.json':JSON.stringify({...snapshot,generatedAt:'old'})})),/JSON does not match/));
test('changed values cannot hide behind matching generation time',()=>assert.rejects(verify(snapshot,script,fetcher({'/data/rates.json':JSON.stringify({...snapshot,rates:{}})})),/JSON does not match/));
test('old browser asset fails',()=>assert.rejects(verify(snapshot,script,fetcher({['/js/rate-snapshot.js?v='+hash]:'old'})),/browser snapshot/));
test('old homepage reference fails',()=>assert.rejects(verify(snapshot,script,fetcher({'/':'<script src="/js/rate-snapshot.js?v=old"></script>'})),/Homepage/));
test('HTTP failure cannot report successful publication',()=>assert.rejects(verify(snapshot,script,async()=>new Response('',{status:503})),/HTTP 503/));

const {verifyControls} = require('../scripts/verify_rate_publication.cjs');
const readControl = url => require('node:fs').readFileSync(__dirname + '/..' + new URL(url).pathname, 'utf8');
test('control files must match the publisher and exact canonical URL set', async () => {
  await verifyControls(async url => new Response(readControl(url)));
  await assert.rejects(verifyControls(async () => new Response('<html>placeholder</html>')), /robots.*ads.*sitemap/);
});
test('access denial is terminal, reports every route and never logs response bodies', async () => {
  await assert.rejects(verify(snapshot, script, async (url, opts) => {
    assert.equal(opts.redirect, 'manual');
    assert.match(opts.headers['User-Agent'], /^MortgageProGlobal-PublicationCheck/);
    return new Response('private-body', {status:403, headers:{'cf-ray':'123-XYZ','cf-mitigated':'challenge'}});
  }), e => e.cause === 'access' && /rates.json.*challenge cf-ray=123-XYZ.*rate-snapshot.*\/: HTTP 403/.test(e.message)
    && !e.message.includes('private-body'));
});
test('an HTTP 200 challenge cannot pass as public content', async () => {
  await assert.rejects(verify(snapshot, script, async () => new Response('',{headers:{'cf-mitigated':'challenge'}})), /Cloudflare challenge/);
});
test('homepage indexing header overrides otherwise matching assets', async () => {
  await assert.rejects(verify(snapshot, script, async url => new URL(url).pathname === '/'
    ? new Response('/js/rate-snapshot.js?v='+hash, {headers:{'X-Robots-Tag':'noindex'}}) : fetcher()(url)), /indexing blocked/);
});
const {verifyRouting, verifyPages} = require('../scripts/verify_rate_publication.cjs');
test('routing probe requires the new redirect and a genuine noindex 404', async () => {
  await verifyRouting(async url => url.includes('blog') ? Response.redirect('https://mortgageproglobal.com/blog/?ref=release',301)
    : new Response('Find a calculator',{status:404,headers:{'X-Robots-Tag':'noindex'}}));
  await assert.rejects(verifyRouting(async () => new Response('fallback page')), /HTTP 200/);
});
test('release probe checks every local sitemap document and rejects noindex and wrong canonicals', async () => {
  const page = url => {
    const route=new URL(url).pathname;
    return require('node:fs').readFileSync(__dirname+'/..'+route+(route.endsWith('/')?'index.html':'.html'),'utf8');
  };
  await verifyPages(async url => new Response(page(url)));
  await assert.rejects(verifyPages(async url => new Response('<meta name="robots" content="noindex">'+page(url))), /indexing/);
  await assert.rejects(verifyPages(async url => new Response(page(url).replace(/rel="canonical"/g,'rel="other"'))), /canonical/);
});

const {buildVersion,checkVersion,deployedAsset}=require('../scripts/check_worker_release.cjs');
const releaseId='12345678-abcd-1234-bcde-abcdef123456';
const primary={id:5,head_sha:'commit',name:'Workers Builds: mortgagepro-global',
  app:{slug:'cloudflare-workers-and-pages',id:85455},status:'completed',conclusion:'success',
  output:{summary:'Build ID: example\nVersion ID: '+releaseId+'\n'}};
test('verification requires the exact Cloudflare app, worker and commit',()=>{
  assert.equal(buildVersion([primary],'commit'),releaseId);
  for(const other of [{head_sha:'old'},{name:'Workers Builds: mortgageproglobal'},{app:{id:1}},{status:'queued'}]){
    assert.equal(buildVersion([{...primary,...other}],'commit'),null);
  }
  assert.throws(()=>buildVersion([primary,{...primary,id:6,conclusion:'failure'}],'commit'),/failure/);
  assert.throws(()=>buildVersion([{...primary,output:{summary:primary.output.summary+'Preview URL: example'}}],'commit'),/preview/);
  assert.throws(()=>buildVersion([{...primary,output:{}}],'commit'),/version/);
});
test('deployment version must match and probe errors stay failures',async()=>{
  const reply=(id,status=200)=>async (url,options)=>{
    assert.equal(options.method,'HEAD');
    assert.equal(options.redirect,'manual');
    assert.equal(options.headers,undefined);
    return new Response(null,{status,headers:{'x-mpg-version':id}});
  };
  await checkVersion(releaseId,reply(releaseId));
  await assert.rejects(checkVersion(releaseId,reply('stale')),/does not match/);
  await assert.rejects(checkVersion(releaseId,reply(releaseId,403)),/403/);
  assert.throws(()=>deployedAsset('https://example.net/'),/origin/);
});

const {checkDocument}=require('../scripts/check_public_browser.cjs');
const {EventEmitter}=require('node:events');
test('a challenged first document cannot pass through a later navigation or hide as a redirect',async()=>{
  const url='https://mortgageproglobal.com/';
  const page=new EventEmitter();
  const response=(headers={},redirect=false)=>({
    url:()=>url, request:()=>({resourceType:()=>'document',redirectedFrom:()=>redirect}),status:()=>headers['cf-mitigated']?403:200,
    headers:()=>headers,allHeaders:async()=>headers,text:async()=>'<h1>Home</h1>'
  });
  page.url=()=>url;
  page.locator=()=>({count:async()=>1});
  page.goto=async()=>{page.emit('response',response({'cf-mitigated':'challenge','cf-ray':'abc-123'}));return response({},true);};
  await assert.rejects(checkDocument(page,url),/Cloudflare challenge.*403 cf-ray=abc-123/);
  assert.equal(page.listenerCount('response'),0);
  page.goto=async()=>response({},true);
  await assert.rejects(checkDocument(page,url),/redirect/);
  page.goto=async()=>response();
  assert.equal((await checkDocument(page,url)).status,200);
  page.locator=()=>({count:async()=>0});
  await assert.rejects(checkDocument(page,url),/heading/);
  assert.equal(page.listenerCount('response'),0);
});

test('versioned calculator assets are required and stale or challenged scripts fail',async()=>{
  const {verifyCalculatorAssets}=require('../scripts/check_worker_release.cjs');
  const seen=new Set();
  await verifyCalculatorAssets(async url=>{
    const u=new URL(url);
    const body=require('node:fs').readFileSync(require('node:path').join(__dirname,'..',u.pathname.slice(1)));
    assert.equal(u.searchParams.get('v'),crypto.createHash('sha256').update(body).digest('hex').slice(0,12));
    seen.add(u.pathname);
    return new Response(body);
  });
  assert.equal(seen.size,5);
  await assert.rejects(verifyCalculatorAssets(async()=>new Response('stale')),/does not match/);
  await assert.rejects(verifyCalculatorAssets(async()=>new Response('',{status:403,headers:{'cf-mitigated':'challenge'}})),/does not match/);
});
