'use strict';
// Independent browser smoke test of public HTML. Never interact with a challenge,
// send credentials or contact ad, measurement or third-party endpoints.
const {chromium} = require('playwright');
const {verifyPages} = require('./verify_rate_publication.cjs');

async function main() {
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
    await verifyPages(async url=>{
      const response = await page.goto(url,{waitUntil:'domcontentloaded',timeout:20000});
      if (!response || response.url() !== url || response.request().redirectedFrom()) throw Error('Unexpected public URL or redirect');
      const headers=await response.allHeaders();
      if (response.status()===200 && !headers['cf-mitigated'] && await page.locator('h1').count()!==1) {
        throw Error('Expected a single page heading');
      }
      return {headers:new Headers(headers),status:response.status(),text:()=>response.text()};
    });
    console.log('Public browser verified the sitemap pages on mortgageproglobal.com. No ad requests were made.');
  } finally {
    await browser.close();
  }
}
main().catch(error=>{console.error(error.message);process.exitCode=1;});
