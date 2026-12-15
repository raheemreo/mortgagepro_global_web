# Financial Data Sources

**Meta description:** Find the primary sources behind MortgagePro Global's policy references and published observations, with dates and limits on how to use them.

A central bank's policy rate, a published mortgage survey and a personal lender quote are different kinds of information. The site labels references and observations so you can see what a number represents before using it.

## Policy references and source dates

If your lender quotes 5.4% and a central bank lists 4%, which figure belongs in the calculator? Use the lender's rate for the matching loan period. A central bank sets policy for the financial system. Your contract determines how a change reaches your payment, if it reaches it at all.

POLICY_RATE_TABLE

An **effective** date marks the start of a policy setting. An **observed** date identifies one reading in a series, such as Canada's overnight target. A central bank can leave a rate unchanged for months. The date we checked the source can therefore be much later than the date the setting took effect.

A review date is our deadline for checking a decision. It is not a forecast. A **Review due** label means you should confirm the figure at the linked source before using it. The US target range has two limits. The effective federal funds rate below is a separate observation of overnight trading. For the euro area we show the main refinancing rate, which differs from the ECB deposit facility rate and from Euribor.

## Published mortgage and banking observations

MARKET_RATE_TABLE

The US 15-year and 30-year figures come from [Freddie Mac's weekly mortgage survey](https://www.freddiemac.com/pmms) via FRED. Compare like terms and ask how points and fees affect the offer. In Canada, the [five-year posted rate](https://www.bankofcanada.ca/rates/banking-and-financial-statistics/posted-interest-rates-offered-by-chartered-banks/) can differ from a negotiated rate. Five years describes the term, while the amortization period can be much longer.

## When a source changes or goes offline

We check the US and Canadian series on a schedule. Each series keeps its own date. If a feed is unavailable, we keep its last accepted reading. After four UTC calendar days for daily data or ten for weekly data, we flag the figure for review. Opening the page does not renew an observation.

For the six separately reviewed policy decisions, we check for discrepancies against official publications, including the [lower limit](https://fred.stlouisfed.org/series/DFEDTARL) and [upper limit](https://fred.stlouisfed.org/series/DFEDTARU) of the US range. If the New Zealand decision page is unavailable, we can cross-check the OCR against the [Bank for International Settlements policy series](https://data.bis.org/topics/CBPOL). We skip readings that predate the recorded decision. An automated comparison cannot change the decision date or renew a review. If a value differs, we flag the saved figure until the dated decision is checked. You can [report a discrepancy](/corrections-policy).

## Rules, taxes and insurance

Use [CFPB](https://www.consumerfinance.gov/owning-a-home/) for US consumer explanations, [CMHC](https://www.cmhc-schl.gc.ca/) and [OSFI](https://www.osfi-bsif.gc.ca/) for the applicable Canadian frameworks, and [HMRC](https://www.gov.uk/stamp-duty-land-tax) for England/Northern Ireland SDLT.

Australian transfer-duty assessments come from the relevant state or territory revenue office. [APRA](https://www.apra.gov.au/) explains prudential lending settings. [RBNZ](https://www.rbnz.govt.nz/) explains New Zealand's lending-flow restrictions, while [IRD](https://www.ird.govt.nz/) and [Kāinga Ora](https://kaingaora.govt.nz/) provide tax, KiwiSaver and housing-support information.

Indian tax treatment should be checked for the relevant tax year through the [Income Tax Department](https://www.incometax.gov.in/). A broad European repayment example cannot replace a country's tax assessment or a notary's quote.

## Calculator defaults and updates

Editable loan rates, prices and costs are scenario inputs unless explicitly identified as dated source observations. They are not silently set equal to policy rates. Read the [methodology](/methodology) and the individual tool's limitations, and obtain a lender quote before a decision.

Source links can change. Report a broken link or a discrepancy through the [corrections policy](/corrections-policy). Source selection and automated checks do not constitute a guarantee that all information remains current at every moment.
