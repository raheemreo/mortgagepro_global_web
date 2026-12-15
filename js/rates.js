/* Dated references never set calculator inputs. */
(function(){
'use strict';
const baseline = window.MPG_RATE_SNAPSHOT || {version:2,rates:{}};
function ageStatus(item) {
  const today = new Date().toISOString().slice(0,10);
  if (item.kind === 'historical' || item.needsReview) return 'stale';
  if (item.kind === 'policy') return today < item.reviewAfter ? 'reference' : 'stale';
  const days = (Date.parse(today)-Date.parse(item.effectiveDate))/86400000;
  return days >= 0 && days <= (item.cadence === 'weekly' ? 10 : 4) ? 'live' : 'stale';
}
function render(data) {
  window.RATES_DETAIL = data;
  window.RATES = {lastUpdated:(data.generatedAt||'').slice(0,10)};
  for (const [c,items] of Object.entries(data.rates)) {
    window.RATES[c] = {};
    for (const [k,item] of Object.entries(items)) {
      item.status = ageStatus(item);
      item.isLive = item.status === 'live';
      window.RATES[c][k] = item.formatted;
    }
  }
  function find(key) {
    const [c,k] = key.split('.');
    return data.rates[c]?.[k];
  }
  function link(item) {
    const a = document.createElement('a');
    a.href = item.sourceUrl;
    a.textContent = item.source;
    return a;
  }
  const date = item => (item.kind==='policy' ? 'Effective ' : 'Observed ')+item.effectiveDate;
  document.querySelectorAll('[data-rate]').forEach(el=>{
    const item = find(el.dataset.rate);
    if (item) el.textContent = item.formatted;
  });
  document.querySelectorAll('[data-rate-meta]').forEach(el=>{
    const item = find(el.dataset.rateMeta);
    if (!item) return;
    const badge = document.createElement('span');
    badge.className = 'rate-badge rate-badge-'+(item.status==='reference'?'ref':item.status);
    const review = item.kind==='policy' ? ' · Review by '+item.reviewAfter : '';
    badge.append(link(item),' · '+date(item)+' · Source checked '+item.lastVerified+review+
      (item.status==='stale'?' · Review due':''));
    el.replaceChildren(badge);
  });
  document.querySelectorAll('[data-source-row]').forEach(row=>{
    const item = find(row.dataset.sourceRow);
    if (!item) return;
    const [,rate,asOf,checked,status,source] = row.cells;
    rate.textContent = item.formatted;
    asOf.textContent = date(item);
    checked.textContent = item.lastVerified;
    status.textContent = item.status==='stale' ? 'Review due' : item.kind==='policy' ?
      'Review by '+item.reviewAfter : item.cadence==='weekly' ? 'Weekly series' : 'Daily series';
    source.replaceChildren(link(item));
  });
  document.dispatchEvent(new CustomEvent('ratesUpdated',{detail:{rates:window.RATES,detail:data}}));
}
// Prefer the deployed fallback over older edge versions, incomplete payloads or changed source hosts.
function compatible(data) {
  if (data?.version !== 2 || !data.rates || !Number.isFinite(Date.parse(data.generatedAt)) ||
      Date.parse(data.generatedAt) < Date.parse(baseline.generatedAt)) return false;
  if (!Object.keys(baseline.rates).length) return false;
  for (const [country,items] of Object.entries(baseline.rates)) {
    for (const [key,base] of Object.entries(items)) {
      const item = data.rates[country]?.[key];
      if (!item || item.kind !== base.kind || new URL(item.sourceUrl).origin !== new URL(base.sourceUrl).origin ||
          !(item.effectiveDate >= base.effectiveDate) || !(item.lastVerified >= base.lastVerified) ||
          typeof item.formatted !== 'string' || !item.formatted) return false;
      if (item.kind === 'policy' && (item.formatted !== base.formatted || item.rate !== base.rate ||
          item.reviewAfter !== base.reviewAfter || item.effectiveDate !== base.effectiveDate ||
          item.lastVerified !== base.lastVerified || item.sourceUrl !== base.sourceUrl ||
          (base.needsReview && !item.needsReview))) return false;
      if (item.kind === 'observation' && (!Number.isFinite(item.rate) || item.rate<0 || item.rate>50 ||
          item.formatted !== item.rate.toFixed(2)+'%' || item.cadence !== base.cadence)) return false;
    }
  }
  return true;
}
async function hydrate() {
  for (const url of ['/api/rates','/data/rates.json']) {
    try {
      const r = await fetch(url,{headers:{Accept:'application/json'}});
      if (!r.ok) continue;
      const d = await r.json();
      if (!compatible(d)) continue;
      render(d);
      return;
    } catch { /* Keep the dated fallback visible. */ }
  }
}
function init(){render(baseline);hydrate();}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
})();
