'use strict';
// This independent smoke test never solves a challenge, sends credentials,
// or contacts ad, measurement or third-party endpoints.
const {verifyPages} = require('./verify_rate_publication.cjs');

async function checkDocument(page, url) {
  // Capture the initial document status before any browser redirect. A
  // challenge must stay a failed check even if a later page renders normally.
  let challenge;
  const observe = response => {
    if (response.request().resourceType() !== 'document') return;
    const headers = response.headers();
    if (headers['cf-mitigated'] !== 'challenge') return;
    const ray = headers['cf-ray'] || '';
    const id = /^[-a-zA-Z0-9]{1,48}$/.test(ray) ? ' cf-ray=' + ray : '';
    challenge = new Error('Cloudflare challenge on public document. HTTP ' + response.status() + id, {cause:'access'});
  };
  page.on('response', observe);
  try {
    const response = await page.goto(url,{waitUntil:'domcontentloaded',timeout:20000});
    if (challenge) throw challenge;
    if (!response) throw Error('No public document response');
    const headers = await response.allHeaders();
    if (headers['cf-mitigated']==='challenge') throw new Error('Cloudflare challenge on public document', {cause:'access'});
    if (response.url()!==url || response.request().redirectedFrom() || page.url()!==url) {
      throw Error('Unexpected public URL or redirect. Final HTTP ' + response.status());
    }
    if (response.status()===200 && await page.locator('h1').count()!==1) throw Error('Expected a single page heading');
    return {headers:new Headers(headers),status:response.status(),text:()=>response.text()};
  } catch (error) {
    throw challenge || error;
  } finally {
    page.off('response',observe);
  }
}

async function main() {
  const {chromium} = require('playwright');
  const browser = await chromium.launch();
  try {
    const context = await browser.newContext({serviceWorkers:'block'});
    const origin = 'https://mortgageproglobal.com';
    await context.route('**/*',route=>{
      const req=route.request();
      if (new URL(req.url()).origin !== origin || req.resourceType() !== 'document') return route.abort();
      return route.continue();
    });
    const page = await context.newPage();
    await verifyPages(url=>checkDocument(page,url));
    console.log('Public browser verified the sitemap pages on mortgageproglobal.com. No ad requests were made.');
  } finally {
    await browser.close();
  }
}
if (require.main===module) main().catch(error=>{console.error(error.message);process.exitCode=1;});
module.exports={checkDocument};
