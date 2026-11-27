# Manual corporate actions

Corporate actions apply across the book, not only the currently selected account. Use a unique action reference, an instrument and a source/reason. The GUI requires a preview listing affected accounts before commit. Preview rolls back all simulated postings, price updates, cancellations and replacements. Commit rechecks book, settlement, order, settings and reference-price revisions and the reviewed action terms; stale previews must be reviewed again.

## Cash dividends

Enter a positive USD amount per whole unit and choose TRADE or SETTLED holdings as the record basis. Eligible quantities are captured at the current book and settlement boundaries. Each eligible account receives one immutable DIVIDEND ledger event. It changes cash once and is included immediately in settled cash. It is income, not an external funding deposit.

This is a manual payment on a recorded snapshot. It does not reconstruct an earlier issuer record/ex-date, calculate withholding/taxes, reinvest payments or adjust the reference price automatically. A separate manual mark may be needed to reflect a new reference price. Repeating an action reference is rejected.

## Fixed bond coupons

Typed USD bonds use a separate COUPON cash action at their exact regular contractual amount. Payment dates are unique per instrument, cannot be in the future, and do not backdate the ledger or infer historical eligibility. [Full coupon and quote conventions](ASSETS_AND_BONDS.md). Bonds cannot use stock DIVIDEND or SPLIT actions.

## Confirmed bond principal

A matured typed bond can receive full-face principal against all settled units. The action cancels every outstanding order remainder and permanently closes new trading in that instrument. All prior trades must already be SETTLED. [Principal confirmation, guards and evidence](BOND_REDEMPTION.md).

## Stock splits

Enter new units for old units, such as 2 for 1. Held quantities scale by that ratio; the manual reference price scales by the inverse ratio. The monetary holding value is conserved when quantities and cents divide exactly. Current cash is unchanged.

Old fills and original order quantities remain immutable. Each DRAFT/OPEN/PARTIAL order for the instrument is cancelled, and its remaining quantity becomes a new DRAFT with the adjusted unit count and limit price. The journal links originals and replacements. Those drafts are not automatically resubmitted: review their current mandate checks and reservations before submitting them.

Settled quantities also reflect applicable splits. A trade recorded before a split but settled afterward delivers the adjusted units in the settled view while retaining its original recorded quantity in the trade/settlement history table. Successive splits retain their full history and replacement lineage.

The current whole-unit, whole-cent model rejects fractional holdings, order quantities or price cents atomically. No rounding or cash-in-lieu is invented. A non-integer split ratio, including a reverse split, requires existing trades for the instrument to be fully settled first. Equivalent whole-unit ratios such as 4 for 2 do not require this extra restriction. Split ratios use positive integer terms no greater than 100,000 and must differ from 1:1.

## History and restoration

Version-3 and later JSON exports include the immutable corporate-action registry, allocation evidence, price-audit links and order replacement links. Restore validates per-account ledger postings, record-basis quantities, arithmetic, replacement coverage and price history. Versions 1 and 2 remain restorable without corporate actions.

New settlement statuses retain the book-event boundary at which they were recorded. Restore validates settlement balances at those original boundaries so a later reverse split does not introduce fractional units into earlier settlement checks. Legacy statuses without a boundary remain explicitly null; restoration uses the pre-corporate book prefix for those legacy checks rather than claiming to know their exact old boundary.

Manual actions do not send instructions to an issuer, bank, broker or custodian. Merger elections, spinoffs, rights issues, tender offers, fractional shares and tax accounting require additional models and are not implemented here.

Split markers also cover accounts with unsettled prior trades, even when net trade-date units are zero. A zero-unit marker changes no trade-date position or cash; it preserves the split ratio for settled-only holdings and later delivery of earlier trades. Restoration requires this coverage. An older snapshot missing a required marker is rejected rather than silently inventing audit evidence.
