'use strict';
// Check published decisions independently of the seven rolling observations.
// Never infer a decision date, or a new policy, from a changed web page.
const {day, validObservation, latestObservation} = require('./rate-data.cjs');
const sources = {
  uk: ['boe','https://www.bankofengland.co.uk/boeapps/database/Bank-Rate.asp'],
  australia: ['rba','https://www.rba.gov.au/statistics/cash-rate/'],
  newzealand: ['ocr','https://www.rbnz.govt.nz/monetary-policy/monetary-policy-decisions'],
  india: ['repo','https://www.rbi.org.in/'],
  europe: ['ecb','https://www.ecb.europa.eu/stats/policy_and_exchange_rates/key_ecb_interest_rates/html/index.en.html']
};
const months = 'jan feb mar apr may jun jul aug sep oct nov dec'.split(' ');
function iso(text) {
  const m = /^(\d{1,2})\s+([a-z]{3,9})\.?\s+(\d{2}|\d{4})$/i.exec(text);
  if (!m) return '';
  const month = months.indexOf(m[2].slice(0,3).toLowerCase())+1;
  return [m[3].padStart(4,'20'), String(month).padStart(2,'0'), m[1].padStart(2,'0')].join('-');
}
function plain(s) {
  return s.replace(/<sup\b[^>]*>[\s\S]*?<\/sup>/gi,'').replace(/<[^>]*>/g,' ')
    .replace(/&nbsp;|&#160;|&#xA0;/gi,' ').replace(/\s+/g,' ').trim();
}
function readPolicy(country, html, now) {
  if (!html || typeof html !== 'string') return null;
  if (country === 'india') {
    const m = /\bPolicy Repo Rate\s*:?\s*(\d+\.\d+)\s*%/i.exec(plain(html));
    return m && validObservation(m[1],day(now),now) ? {value:Number(m[1])} : null;
  }
  if (country === 'newzealand') {
    const m = /Official Cash Rate\s+(\d+\.\d+)\s*%\s*Updated:\s*[^,]{1,24},\s*(\d{1,2} \w+ \d{4})/i.exec(plain(html));
    if (m && validObservation(m[1],iso(m[2]),now)) return {value:Number(m[1]),date:iso(m[2])};
  }
  const marker = {uk:/Date Changed/i,australia:/cash rate target/i,
    newzealand:/\bOCR\b/i,europe:/fixed rate tenders/i}[country];
  for (const [table] of html.matchAll(/<table\b[^>]*>[\s\S]*?<\/table>/gi)) {
    if (!marker?.test(plain(table))) continue;
    for (const [row] of table.matchAll(/<tr\b[^>]*>[\s\S]*?<\/tr>/gi)) {
      const cells = Array.from(row.matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi), m => plain(m[1]));
      let date = iso(cells[0]), value = cells[1];
      if (country === 'australia') value = cells[2];
      if (country === 'europe') {
        // Deposit facility, fixed MRO, variable tenders and lending facility are distinct.
        if (!/^20\d\d$/.test(cells[0])) continue;
        date = iso(cells[1]+' '+cells[0]);
        value = cells[3];
      }
      if (!date) continue;
      // Never substitute the preceding decision for a malformed or future first row.
      if (!validObservation(value,date,now)) return null;
      return {value:Number(value),date};
    }
  }
  return null;
}
// BIS daily policy observations can lag a decision. Never compare a pre-decision reading.
function bisOcr(csv, now) {
  if (typeof csv !== 'string') return null;
  const [header,...lines] = csv.trim().split(/\r?\n/);
  const fields = line => Array.from(line.matchAll(/(?:^|,)(?:"((?:[^"]|"")*)"|([^,]*))/g),m=>m[1]??m[2]);
  const columns = fields(header);
  const rows = lines.map(fields).map(values=>Object.fromEntries(columns.map((k,i)=>[k,values[i]])))
    .filter(r=>r.REF_AREA==='NZ' && r.FREQ==='D');
  const row = latestObservation(rows,r=>r.OBS_VALUE,r=>r.TIME_PERIOD,now);
  if (!row || Date.parse(day(now))-Date.parse(row.TIME_PERIOD)>10*86400000) return null;
  return {value:Number(row.OBS_VALUE),date:row.TIME_PERIOD};
}
function targetRange(low, high, now) {
  const latest = rows => latestObservation(rows,r=>r.value,r=>r.date,now);
  const a = latest(low), b = latest(high);
  if (!a || !b || a.date !== b.date || Number(a.value) >= Number(b.value)) return null;
  return {date:a.date,value:Number(a.value).toFixed(2)+'% – '+Number(b.value).toFixed(2)+'%'};
}
function reconcile(item, reading, now) {
  if (!reading || (reading.date && reading.date < item.effectiveDate)) return 'unavailable';
  // A disagreement stays flagged until a dated decision is reviewed, even after a failed fetch.
  if (reading.value !== item.rate) item.needsReview = true;
  if (item.needsReview || day(now) >= item.reviewAfter) return 'review due';
  return 'matched';
}
async function monitor(rates, now, getText, fred) {
  const checks = Object.entries(sources).map(async ([country,[key,url]]) => {
    let reading = readPolicy(country,await getText(url),now);
    if (!reading && country==='newzealand') {
      const ocr = 'https://www.rbnz.govt.nz/monetary-policy/about-monetary-policy/the-official-cash-rate';
      reading = readPolicy(country,await getText(ocr),now);
    }
    if (!reading && country==='newzealand') {
      const urlBIS = 'https://stats.bis.org/api/v1/data/WS_CBPOL/D.NZ?lastNObservations=1&format=csvfile';
      const fallback = bisOcr(await getText(urlBIS),now);
      if (fallback) return ['newzealand (BIS)',reconcile(rates[country][key],fallback,now)];
    }
    return [country,reconcile(rates[country][key],reading,now)];
  });
  if (fred) checks.push((async () => {
    const [a,b] = await Promise.all([fred('DFEDTARL'),fred('DFEDTARU')]);
    return ['usa',reconcile(rates.usa.fed,targetRange(a,b,now),now)];
  })());
  return Object.fromEntries(await Promise.all(checks));
}
module.exports = {bisOcr, monitor, readPolicy, targetRange, reconcile};
