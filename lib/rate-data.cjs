'use strict';
const WINDOWS = { daily: 4, weekly: 10 };
const day = now => now.toISOString().slice(0, 10);
function validDate(value) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(Date.parse(value)) && day(new Date(value)) === value;
}
function validObservation(value, date, now = new Date()) {
  return ['number','string'].includes(typeof value) && /^\d+(?:\.\d+)?$/.test(String(value)) &&
    Number(value) <= 50 && validDate(date) && date <= day(now);
}
// Calendar dates in UTC. A daily Friday observation can remain usable through Tuesday.
function freshness(item, now = new Date()) {
  const stale = {status: 'stale', isLive: false};
  if (item.kind === 'historical' || item.needsReview) return stale;
  if (item.kind === 'policy') {
    return validDate(item.reviewAfter) && day(now) < item.reviewAfter
      ? {status:'reference', isLive:false} : stale;
  }
  const cadence = item.cadence || (/Mortgage|5-Year/.test(item.instrument) ? 'weekly' : 'daily');
  const age = (Date.parse(day(now)) - Date.parse(item.effectiveDate)) / 86400000;
  return age >= 0 && age <= WINDOWS[cadence] ? {status:'live', isLive:true} : stale;
}
function applyObservation(item, value, date, now = new Date()) {
  if (!validObservation(value,date,now) || item.kind === 'policy' ||
      date < item.effectiveDate || day(now) < item.lastVerified) return false;
  Object.assign(item, {rate:Number(value), formatted:Number(value).toFixed(2)+'%',
    effectiveDate:date, lastVerified:day(now), kind:'observation'});
  Object.assign(item, freshness(item,now));
  return true;
}
function latestObservation(observations, valueOf, dateOf, now = new Date()) {
  if (!Array.isArray(observations)) return null;
  return observations.filter(o => o && validObservation(valueOf(o),dateOf(o),now))
    .reduce((latest,o) => !latest || dateOf(o) > dateOf(latest) ? o : latest, null);
}
module.exports = {day, validDate, validObservation, freshness, applyObservation, latestObservation};
