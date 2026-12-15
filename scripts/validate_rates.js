'use strict';
const assert = require('node:assert/strict');
const {validDate, validObservation, freshness, day} = require('../lib/rate-data.cjs');
const expected = {
  usa:{fed:'policy',fixed30:'weekly',fixed15:'weekly',prime:'daily',fedEffective:'daily'},
  canada:{boc:'daily',fixed5:'weekly',prime:'weekly'}, uk:{boe:'policy'},
  australia:{rba:'policy'},newzealand:{ocr:'policy'},india:{repo:'policy'},europe:{ecb:'policy'}
};
const hosts = {
  usa:'www.federalreserve.gov',uk:'www.bankofengland.co.uk',australia:'www.rba.gov.au',
  newzealand:'www.rbnz.govt.nz',india:'www.rbi.org.in',europe:'www.ecb.europa.eu',canada:'www.bankofcanada.ca'
};
function validate(data) {
  const at = new Date(data.generatedAt);
  assert.equal(at.toISOString(),data.generatedAt);
  assert.equal(data.version,2);
  assert.deepEqual(Object.keys(data.rates).sort(),Object.keys(expected).sort());
  for (const [market,keys] of Object.entries(expected)) {
    const group = data.rates[market];
    assert.deepEqual(Object.keys(group).sort(),Object.keys(keys).sort(),market);
    for (const [k,cadence] of Object.entries(keys)) {
      const a = group[k],id = market+'.'+k;
      const policy = cadence === 'policy';
      assert.equal(a.kind,policy?'policy':'observation',id);
      assert.equal(a.unit,'%',id);
      assert.ok(a.source?.trim() && a.instrument?.trim(),id);
      const url = new URL(a.sourceUrl);
      const host = market==='usa' && !policy ? 'fred.stlouisfed.org' : hosts[market];
      assert.ok(url.origin==='https://'+host && !url.username && !url.password && !url.searchParams.has('api_key'),id);
      assert.ok(validDate(a.effectiveDate) && validDate(a.lastVerified) &&
        a.effectiveDate<=a.lastVerified && a.lastVerified<=day(at),id);
      if (policy) {
        assert.ok(validDate(a.reviewAfter) && a.reviewAfter>a.lastVerified,id);
        if (a.needsReview!==undefined) assert.equal(typeof a.needsReview,'boolean',id);
      } else assert.equal(a.cadence,cadence,id);
      if (id==='usa.fed') {
        const parts = /^(\d+\.\d{2})% – (\d+\.\d{2})%$/.exec(a.rate);
        assert.ok(parts && +parts[1]<+parts[2] && +parts[2]<=50,id);
        assert.equal(a.formatted,a.rate,id);
      } else {
        assert.ok(typeof a.rate==='number' && validObservation(a.rate,a.effectiveDate,at),id);
        assert.equal(a.formatted,a.rate.toFixed(2)+'%',id);
      }
      assert.deepEqual({status:a.status,isLive:a.isLive},freshness(a,at),id);
    }
  }
}
if (require.main === module) {
  validate(require('../data/rates.json'));
  console.log('PASS: 13 rate records, sources, dates, display values and snapshot statuses across seven markets.');
}
module.exports = {validate};
