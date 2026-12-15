/* Daily observation refresh and independent central-bank decision checks. */
'use strict';
const fs = require('node:fs'), path = require('node:path');
const {applyObservation, freshness, latestObservation} = require('../lib/rate-data.cjs');
const {monitor} = require('../lib/policy-monitor.cjs');

async function read(url, type) {
  try {
    const r = await fetch(url, {signal:AbortSignal.timeout(18000),redirect:'error'});
    if (r.ok) return await r[type]();
    console.warn('Source responded HTTP '+r.status+' at '+new URL(url).hostname);
  } catch {
    console.warn('Source unavailable at '+new URL(url).hostname);
  }
  return null; // Do not log query strings or exception details containing credentials.
}
const fetchJson = url => read(url,'json');
const seriesIds = ['MORTGAGE30US','MORTGAGE15US','DPRIME','DFF','DFEDTARL','DFEDTARU'];
function publicFred(csv) {
  const result = new Map(seriesIds.map(k=>[k,[]]));
  if (typeof csv !== 'string') return result;
  const [header,...rows] = csv.trim().split(/\r?\n/);
  const [label,...ids] = header.split(',');
  if (!['observation_date','DATE'].includes(label) || new Set(ids).size!==ids.length ||
      ids.some(id=>!result.has(id))) return result;
  for (const row of rows) {
    const [date,...values] = row.split(',');
    if (values.length===ids.length) ids.forEach((id,i)=>result.get(id).push({date,value:values[i]}));
  }
  return result;
}
async function refresh(data, now, key, json = fetchJson, text = url => read(url,'text')) {
  // Keep frequencies separate and isolate failures in the credential-free FRED export.
  const fred = async series => {
    if (!key) {
      const csv = await text('https://fred.stlouisfed.org/graph/fredgraph.csv?id='+series);
      return publicFred(csv).get(series);
    }
    const url = new URL('https://api.stlouisfed.org/fred/series/observations');
    url.search = new URLSearchParams({series_id:series, api_key:key, file_type:'json', sort_order:'desc', limit:'5'});
    return (await json(url))?.observations;
  };
  async function update(country, series, name, cadence) {
    const us = country === 'usa';
    const sourceUrl = us ? 'https://fred.stlouisfed.org/series/'+series :
      'https://www.bankofcanada.ca/valet/observations/'+series+'/json';
    const rows = us ? await fred(series) : (await json(sourceUrl+'?recent=5'))?.observations;
    const value = o => us ? o.value : o[series]?.v;
    const date = o => us ? o.date : o.d;
    const obs = latestObservation(rows,value,date,now);
    const item = data.rates[country][name];
    if (obs && applyObservation(item,value(obs),date(obs),now)) {
      Object.assign(item,{sourceUrl,cadence});
    } else console.warn('::warning::No valid refresh for '+country+'.'+name+'. Dated fallback retained.');
  }
  const [report] = await Promise.all([
    monitor(data.rates,now,text,fred),
    update('usa','MORTGAGE30US','fixed30','weekly'), update('usa','MORTGAGE15US','fixed15','weekly'),
    update('usa','DPRIME','prime','daily'), update('usa','DFF','fedEffective','daily'),
    update('canada','V39079','boc','daily'), update('canada','V80691335','fixed5','weekly'),
    update('canada','V80691311','prime','weekly')
  ]);
  for (const [country,result] of Object.entries(report)) {
    console.log((result==='matched' ? '' : '::warning::')+'Policy cross-check '+country+' — '+result);
  }
  for (const [country,items] of Object.entries(data.rates)) {
    for (const [name,item] of Object.entries(items)) {
      Object.assign(item,freshness(item,now));
      if (item.status === 'stale') console.warn('::warning::Review required for '+country+'.'+name);
    }
  }
  data.generatedAt = now.toISOString();
  return data;
}
async function run() {
  const file = path.resolve(__dirname,'../data/rates.json');
  const data = await refresh(JSON.parse(fs.readFileSync(file,'utf8')),new Date(),process.env.FRED_API_KEY);
  require('./validate_rates.js').validate(data);
  if (process.argv.includes('--check-only')) {
    for (const [country,items] of Object.entries(data.rates)) {
      for (const [key,item] of Object.entries(items)) {
        if (item.kind==='observation') console.log(country+'.'+key,item.effectiveDate,item.formatted);
      }
    }
    return;
  }
  fs.writeFileSync(file,JSON.stringify(data,null,2)+'\n');
  require('./build_rate_assets.cjs').build();
}
if (require.main === module) run().catch(()=>{console.error('Rate synchronization failed.');process.exitCode=1;});
module.exports = {run,fetchJson,refresh,publicFred};
