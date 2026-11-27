# Valuation archive and performance

Performance begins with observations you record. Appolon does not invent earlier NAV from today's marks.

## Record observations

Select an account, open Performance, enter a unique reference and a source/reason, then archive its current valuation. Each immutable observation retains current trade-date cash, held whole units, per-unit reference marks, marked values, total NAV, the ledger boundary, the settings-audit boundary and capture timestamp. It changes neither holdings nor orders. Captures use current time and book state; the API rejects caller-supplied backdating or archived payloads.

Update reference prices through Book setup before a later observation. Historical observations keep their original marks. The archive exposes the saved holdings and marks as well as the original book boundaries. Capture regularly and around material external flows if you want a useful performance history. There are no automatic closing prices, historical price downloads or scheduled observations.

## Return method

For adjacent observations, the implementation uses a Modified Dietz estimate:

`return = (ending NAV - beginning NAV - net external flows) / (beginning NAV + sum(flow × remaining interval fraction))`

Flow weights use each recorded ledger timestamp at millisecond resolution within the interval. This is an explicit implementation convention; the [GIPS Standards Handbook for Firms](https://www.gipsstandards.org/standards/gips-standards-for-firms/gips-standards-handbook-for-firms/) describes the Modified Dietz method and the importance of flow timing. Appolon does not claim GIPS compliance or exact time-weighted returns.

Deposits and transfer receipts are positive external account flows. Withdrawals and transfer payments are negative external account flows. An internal transfer is external to each individual account; no combined-book performance is calculated. Purchases and sales exchange cash for holdings and are not external flows. Dividends and bond coupons remain investment income. Supported stock splits change units and reference marks without introducing an external flow.

Investment gain excludes net external flows. Flow timing enters weighted capital in the denominator. Intermediate money/time products use exact integers; ratios use floating point for presentation. Monetary aggregates outside the safe integer display range show unavailable amounts rather than rounded integers. Displayed dollars and percentages are rounded; calculations use their unrounded values.

Adjacent valid interval returns link geometrically. Observed drawdown is the largest fall from a prior peak in this linked return index. It is distinct from a decline in raw NAV after withdrawals. The NAV chart includes external flows and is labeled accordingly.

## Availability and limits

Two observations are required for an interval. A positive weighted-capital denominator and consistent flow timestamps are required for a return. Invalid intervals stay visible with their reason. The linked return and drawdown are unavailable if any included interval cannot be calculated; the implementation does not bridge missing evidence. Returns below -100% are outside the supported geometric linking range.

Sparse observations, stale/manual marks, large external flows and volatile prices can make Modified Dietz materially different from exact time-weighted returns. The archive is a record of the application's marks, not an independently priced valuation. Intraperiod gains/losses and drawdowns between observations are unobserved. No annualization, benchmark comparison, regulatory reporting, fee calculation or forecast is provided. [Historical return risk](HISTORICAL_RISK.md) uses a separate comparable daily window with explicit sample thresholds.

## Snapshot integrity

Version-6 and later exports include the valuation archive. Restore validates sequence, timestamps, monotonic account boundaries, historical ledger quantities, cash and marks reconstructed from the settings audit. Changing today's price does not rewrite a saved observation. An internally inconsistent archived NAV or price is rejected atomically. Versions 1–5 remain restorable without valuation history.

A consistent snapshot does not prove provenance or fair value. Keep exports and price-source evidence from sources you trust. All observations remain local.
