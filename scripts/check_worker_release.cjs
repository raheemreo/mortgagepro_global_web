'use strict';
// Verify the production Worker release independently of custom-domain crawler access.
const {execFileSync} = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const {verify, verifyControls, verifyRouting, verifyPages} = require('./verify_rate_publication.cjs');
const worker = 'https://mortgagepro-global.reobgm.workers.dev';
const domain = 'https://mortgageproglobal.com';
const uuid = /^Version ID: ([a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})\s*$/mi;
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

function buildVersion(checks, sha) {
  const builds = checks.filter(c => c.head_sha === sha && c.name === 'Workers Builds: mortgagepro-global'
    && c.app?.slug === 'cloudflare-workers-and-pages' && c.app.id === 85455).sort((a,b) => b.id-a.id);
  const build = builds[0];
  if (!build || build.status !== 'completed') return null;
  if (build.conclusion !== 'success') throw Error('Primary Cloudflare build: ' + build.conclusion);
  const summary = build.output?.summary || '';
  const match = summary.match(uuid);
  if (!match || /Preview URL:/i.test(summary)) throw Error('Missing production version or preview-only build');
  return match[1];
}

async function waitForBuild(sha) {
  if (!/^[a-f0-9]{40}$/.test(sha)) throw Error('Expected the checked-out full commit SHA');
  for (let attempt=1; attempt<=40; attempt++) {
    // Only the GitHub CLI reads GH_TOKEN. No credentials are forwarded to the website.
    const data = JSON.parse(execFileSync('gh', ['api',
      'repos/raheemreo/mortgagepro_global_web/commits/'+sha+'/check-runs?per_page=100'],
      {encoding:'utf8',timeout:15000}));
    const id = buildVersion(data.check_runs, sha);
    if (id) return id;
    if (attempt < 40) await sleep(10000);
  }
  throw Error('Timed out waiting for the primary Worker build for '+sha);
}

async function checkVersion(id, fetcher=fetch) {
  const response = await fetcher(worker + '/robots.txt?release=' + id, {
    method:'HEAD', redirect:'manual', cache:'no-store', signal:AbortSignal.timeout(15000)
  });
  if (response.status !== 200 || response.headers.has('cf-mitigated')) throw Error('Worker version probe failed: HTTP '+response.status);
  if (response.headers.get('x-mpg-version') !== id) throw Error('Running Worker does not match Cloudflare build version');
}

function deployedAsset(url, options) {
  const target = new URL(url);
  if (target.origin !== domain || target.username || target.password) throw Error('Unexpected publication origin');
  target.host = new URL(worker).host;
  return fetch(target, options);
}

// These are immutable browser assets. Check the versioned URLs used by
// calculator pages and guides, including their bodies, before signing off.
async function verifyCalculatorAssets(fetcher=deployedAsset) {
  for (const file of ['us-tools-ui','canada-tools-ui','country-tools-ui','us-blog-calculators','global-blog-calculators']) {
    const asset = '/js/' + file + '.js';
    const expected = fs.readFileSync(path.join(__dirname,'..',asset.slice(1)));
    const hash = require('node:crypto').createHash('sha256').update(expected).digest('hex').slice(0,12);
    const response = await fetcher(domain + asset + '?v=' + hash, {
      cache:'no-store',redirect:'manual',signal:AbortSignal.timeout(15000)
    });
    if (response.status !== 200 || response.headers.has('cf-mitigated') ||
        !Buffer.from(await response.arrayBuffer()).equals(expected)) {
      throw Error('Calculator script does not match release: ' + asset);
    }
  }
  console.log('Verified five versioned calculator scripts.');
}

async function main() {
  const sha = execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim();
  const version = await waitForBuild(sha);
  console.log('Primary production build for ' + sha + ' reports version ' + version);
  await checkVersion(version);
  const read = name => fs.readFileSync(path.resolve(__dirname,'..',name),'utf8');
  await verify(JSON.parse(read('data/rates.json')),read('js/rate-snapshot.js'),deployedAsset);
  await verifyControls(deployedAsset);
  await verifyCalculatorAssets();
  await verifyRouting(deployedAsset,worker);
  await verifyPages(deployedAsset);
  await checkVersion(version);
  console.log('Verified active Worker, static rate data, script, home, crawler files, routes and sitemap pages.');
  console.log('Public custom-domain access and Google indexing require independent checks.');
}
if (require.main === module) main().catch(err=>{console.error(err.message);process.exitCode=1;});
module.exports = {verifyCalculatorAssets,buildVersion, checkVersion, deployedAsset};
