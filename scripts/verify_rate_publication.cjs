/* Compare public, static assets to the commit. /api/rates can enrich the snapshot. */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const {isDeepStrictEqual} = require('node:util');
const root = path.resolve(__dirname, '..');
const read = name => fs.readFileSync(path.join(root, name), 'utf8');
const origin = 'https://mortgageproglobal.com';

async function checkRoutes(checks, fetcher) {
  // Log all failing routes together, without echoing HTML, credentials or cookies.
  const results = await Promise.allSettled(checks.map(async ([route, accept, check, expectedStatus = 200]) => {
    const response = await fetcher(origin + route, {
      cache: 'no-store', redirect: 'manual', signal: AbortSignal.timeout(15000),
      headers: {'User-Agent': 'MortgageProGlobal-PublicationCheck/1.0 (+https://mortgageproglobal.com/contact)', Accept: accept}
    });
    const challenged = response.headers.get('cf-mitigated') === 'challenge';
    if (response.status !== expectedStatus || challenged) {
      const ray = response.headers.get('cf-ray') || '';
      const detail = /^[-a-zA-Z0-9]{1,48}$/.test(ray) ? ' cf-ray=' + ray : '';
      throw new Error('HTTP ' + response.status + (challenged ? ' Cloudflare challenge' : '') + detail,
        {cause: challenged || [401,403,429].includes(response.status) ? 'access' : 'response'});
    }
    check(await response.text(), response.headers);
  }));
  const failures = results.flatMap((r, i) => r.status === 'rejected'
    ? [checks[i][0] + ': ' + (r.reason instanceof SyntaxError ? 'Invalid JSON' : r.reason.message)] : []);
  if (failures.length) {
    const blocked = results.some(r => r.status === 'rejected' && r.reason.cause === 'access');
    throw new Error(failures.join(' | '), {cause: blocked ? 'access' : 'publication'});
  }
}

async function verify(snapshot, script, fetcher = fetch) {
  const hash = crypto.createHash('sha256').update(script).digest('hex').slice(0,12);
  const asset = '/js/rate-snapshot.js?v=' + hash;
  await checkRoutes([
    ['/data/rates.json', 'application/json', body => {
      if (!isDeepStrictEqual(JSON.parse(body), snapshot)) throw Error('Deployed rate JSON does not match the committed snapshot');
    }],
    [asset, 'application/javascript, text/javascript', body => {
      if (body !== script) throw Error('Deployed browser snapshot does not match the committed asset');
    }],
    ['/', 'text/html', (body, headers) => {
      if (!body.includes(asset)) throw Error('Homepage still references a different snapshot version');
      if (/\b(noindex|none)\b/i.test(headers.get('x-robots-tag') || '')) throw Error('Homepage indexing blocked by header');
    }]
  ], fetcher);
}

async function verifyControls(fetcher = fetch) {
  const locations = xml => Array.from(xml.matchAll(/<loc>\s*([^<]+?)\s*<\/loc>/g), m => m[1]).sort();
  const expected = locations(read('sitemap.xml'));
  await checkRoutes([
    ['/robots.txt', 'text/plain', body => {
      const normalize = s => s.replace(/\r/g, '').trim();
      if (normalize(body) !== normalize(read('robots.txt'))) throw Error('Public crawl instructions differ from repository');
    }],
    ['/ads.txt', 'text/plain', body => {
      if (body.trim() !== read('ads.txt').trim()) throw Error('Unexpected publisher record');
    }],
    ['/sitemap.xml', 'application/xml, text/xml', body => {
      if (!expected.length || !isDeepStrictEqual(locations(body), expected)) throw Error('Public sitemap URLs differ from release');
    }]
  ], fetcher);
}

async function verifyRouting(fetcher = fetch, redirectOrigin = origin) {
  await checkRoutes([
    ['/blog/index.html?ref=release', 'text/html', (_, headers) => {
      if (headers.get('location') !== redirectOrigin + '/blog/?ref=release') throw Error('Blog redirect lost canonical or query');
    }, 301],
    ['/missing-publication-check', 'text/html', (body, headers) => {
      if (!body.includes('Find a calculator') || headers.get('x-robots-tag') !== 'noindex') throw Error('Expected release 404 page');
    }, 404]
  ], fetcher);
}

async function verifyPages(fetcher = fetch) {
  const urls = Array.from(read('sitemap.xml').matchAll(/<loc>([^<]+)<\/loc>/g), match => match[1]);
  if (!urls.length) throw Error('Empty sitemap');
  for (const url of urls) {
    if (new URL(url).origin !== origin) throw Error('Unexpected sitemap origin');
    const route = new URL(url).pathname;
    await checkRoutes([[route, 'text/html', (body, headers) => {
      const canonical = body.match(/<link\b(?=[^>]*\brel=["']canonical["'])[^>]*\bhref=["']([^"']+)["']/i);
      const blocked = /<meta\b(?=[^>]*\bname=["'](?:robots|googlebot)["'])[^>]*\bcontent=["'][^"']*\b(?:noindex|none)\b/i;
      if (canonical?.[1] !== url || !/<h1\b/i.test(body) || blocked.test(body) ||
          /\b(noindex|none)\b/i.test(headers.get('x-robots-tag') || '')) throw Error('Check H1, canonical and indexing directives');
    }]], fetcher);
  }
  console.log('Checked ' + urls.length + ' sitemap routes.');
}

async function main() {
  const snapshot = JSON.parse(read('data/rates.json'));
  const script = read('js/rate-snapshot.js');
  for (let attempt = 1; attempt <= 20; attempt++) {
    try {
      if (process.argv.includes('--check-routing')) await verifyRouting();
      await verify(snapshot, script);
      await verifyControls();
      console.log('Public JSON, script, homepage reference, robots, ads and sitemap match the release.');
      break;
    } catch (e) {
      console.error(new Date().toISOString(), 'Publication check ' + attempt + '/20:', e.message);
      if (e.cause === 'access') throw Error('Access denied or rate limited. Check Cloudflare events at the logged UTC time and Ray ID. Publication remains unverified.');
      if (attempt === 20) throw Error('Publication unconfirmed. Check the domain binding, production revision and build logs.');
      await new Promise(resolve => setTimeout(resolve, 30000));
    }
  }
  if (process.argv.includes('--check-routing')) await verifyPages();
}
if (require.main === module) main().catch(e => { console.error(e.message); process.exitCode = 1; });
module.exports = {verify, verifyControls, verifyRouting, verifyPages};
