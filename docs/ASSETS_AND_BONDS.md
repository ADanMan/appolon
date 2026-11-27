# Asset classes, exposures and fixed-coupon bonds

Appolon supports explicit EQUITY, ETF and BOND classifications in a single USD, long-only, whole-unit cash book. Existing instruments without a classification remain LEGACY_UNIT. Names and symbols do not determine accounting type: the demo symbol BOND is an ETF, not a bond contract.

## Define a contract

Create an instrument with a manual reference mark in Book setup, then classify it once in Asset master with a source/reason. Classification changes neither the existing price scale nor past cash/quantity postings. Definitions are immutable; a different contract or correction requires a new instrument ID. Keep a trusted export before setup changes.

Equities and ETFs use USD per whole share/unit. A bond uses **full dirty USD cash consideration per whole bond**, including any accrued interest already present in the supplied quote. For example, two bonds priced at $1,012 cost $2,024. The system does not interpret 101.2 as 101.2% of face value and does not automatically add accrued interest. Enter the already converted full cash price.

A bond definition requires USD face value per bond in integer cents, annual fixed coupon in whole basis points from 0 to 10,000, payment frequency 1/2/4/12 per year and a valid maturity date. Zero-coupon contracts can be held and traded but have no periodic coupon action. Contract terms are metadata for this explicit unit model; they do not activate a valuation curve or a full bond accounting engine.

Prior stock dividend or split postings prevent reclassification as a bond. Typed bonds cannot use equity dividend or stock-split actions. Unsupported currencies, derivatives, fractional quantities and implicit contract multipliers are rejected or remain outside the implemented model.

## Trade and settle

Use ordinary order tickets, account controls, allocation, simulated fills and settlement for whole bonds at full USD-per-bond prices. Cash notional equals quantity times full unit price. Manual reference marks value holdings using that same convention. Normal reservations and no-short/no-negative-cash rules remain in force.

Maturity is retained as a contract term. Automatic maturity processing, maturity-date trading restrictions before an explicit receipt, amortization, calls, defaults, coupon schedules, business-day adjustment, accrued-interest calculations, clean-price conversion, yield-to-maturity, duration, convexity and curve/rate risk are not implemented. Do not infer those capabilities from the asset label.

## Record a fixed coupon

Select a typed bond in Corporate actions. The GUI selects Fixed bond coupon and displays the read-only regular contractual amount per bond:

`face_cents × annual_coupon_bps / (10,000 × payments_per_year)`

The result must be an exact positive whole-cent amount; fractional cents are rejected without rounding. Enter a unique action reference, a payment date and source/reason, then choose current TRADE or SETTLED holdings as the eligibility snapshot. Review the affected accounts and commit explicitly.

Each eligible account receives one COUPON cash event. It is immediately included in settled cash and counted as investment income, not external funding. The reference mark is not changed automatically. Update the dirty mark separately from an actual price source when needed.

A symbol/payment-date pair can be posted only once, even with a different action reference. The payment date must be a valid date no later than maturity or the current UTC date. It identifies the declared payment; it does not backdate ledger activity or reconstruct a past issuer record-date holding. There is no automatically validated issuer schedule: the operator supplies evidence that the chosen snapshot and payment correspond to a real or deliberately synthetic receipt. Irregular, floating, inflation-linked or stub coupons are unsupported.

Preview rolls back every posting. Reviewed commits bind the action terms, including payment date and eligibility basis, as well as book revisions. Changed payment dates or other terms require another preview. A repeated payment date, wrong contract amount or unsupported stock action rejects atomically.

## Full principal at maturity

[Confirmed principal receipts](BOND_REDEMPTION.md) redeem all settled units at full face, cancel remaining orders and close the instrument to trading. All prior trades must be settled. This is an explicit manual action, not an automatic schedule or an early-call model.

## Exposure views

Asset master reports marked exposure by explicit asset class, manually assigned sector bucket and currency, plus total bond face value. Weights use total account NAV; cash is a separate class. Sector buckets cover held instruments, not cash. Funds have no look-through holdings analysis. Currency exposure is USD only and does not provide FX risk. Unclassified holdings remain visibly unclassified.

## Evidence and restoration

Version-9 and later snapshots preserve immutable definitions, classification reasons/boundaries/timestamps and coupon action evidence. Restore validates contract fields, historical boundaries, stock-action incompatibilities, coupon arithmetic, payment-date uniqueness and corporate-action account allocations. Earlier formats remain restorable with unclassified unit semantics. Historical price marks and old quantities remain intact; classification is not a retroactive price conversion.

All workflows are local accounting/simulation records. No payments, brokerage trades or paid data services are initiated.

Bond classification checks the corporate-action registry as well as ledger postings. Even an earlier order-only stock split prevents new bond classification. Snapshots produced before this guard may contain a zero-allocation split followed by a bond definition: restoration accepts this narrow legacy history only when the definition follows the split price audit, event boundary and timestamp. Original cancelled/replacement orders and audit records remain intact; a classified bond still rejects new stock actions.
