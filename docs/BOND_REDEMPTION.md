# Confirmed bond principal receipts

A principal receipt is a manual confirmation that a matured fixed-principal USD bond has paid its full face amount. It is local accounting evidence, not a bank or custodian instruction. It closes the instrument to new trading in this book.

## Preconditions

- The instrument must have an immutable BOND definition and must not already be redeemed.
- The principal amount per whole bond must equal the defined USD face value.
- The declared receipt date must be on or after contractual maturity and no later than the current UTC date. It identifies the confirmation, not a backdated ledger valuation.
- Every prior BUY and SELL for the instrument must be SETTLED, including trades whose net quantity offsets another trade. Unsettled or failed deliveries block principal posting.
- Eligibility uses the complete current settled holding snapshot. Trade-date and settled whole-bond quantities must agree.

This is full principal at maturity. Early calls, partial amortization, haircuts, default recovery, FX, fees, tax withholding and automatically triggered maturity processing are unsupported. Until an explicit receipt is recorded, the system does not automatically close trading merely because the calendar maturity date has passed. That permits manual operational catch-up and is not a statement that a live market would accept the trade.

## Workflow

1. Record any supported final coupon receipt before principal closure. This release does not support later cash actions on a closed instrument.
2. Match and settle all prior trades for the bond in Operations.
3. Open Corporate actions and select the bond. Choose Bond principal receipt when its maturity is due. Zero-coupon matured bonds select that eligible action automatically.
4. Enter a unique reference, receipt date and confirmation source/reason. Full face amount and SETTLED basis are fixed by the contract/workflow.
5. Preview affected accounts, units, principal cash and each outstanding order remainder that will be cancelled.
6. Commit the reviewed receipt. Changed terms or book revisions require a new preview.

All eligible units are removed and each account receives `units × face_cents` in cash. Principal is immediately included in settled cash; it does not create another pending trade or book an additional aggregate payment. The last reference mark is retained for evidence. No zero price is fabricated.

Every DRAFT, OPEN or PARTIAL order for the instrument is cancelled in the same transaction. Original fills remain unchanged. No replacement order is created. Failure in any account rolls back cash, quantity changes, cancellations and the registry record together. An empty holding snapshot can still record maturity closure, but posts no cash or position event.

## Closed instrument behavior

A successful receipt is the immutable retirement marker. New trades, new order creation, positive rebalance targets and manual price changes reject for that instrument. Current holdings and bond-face exposure become zero. Historical orders, prices, trades, settlements, coupons and model versions remain available. A model still targeting the closed bond must be revised explicitly before another rebalance preview.

The instrument cannot be redeemed twice, even under a different reference. There is no reopen, trade bust, cancellation of a principal receipt or late coupon-adjustment workflow. Use trusted exports and synthetic books for experimentation.

Principal is internal investment activity, not an external funding flow. The change from the last marked holding value to face cash affects observed investment gain. It is not tax classification, amortized-cost accounting or performance attribution.

## Historical evidence and restoration

Version-10 snapshots preserve the REDEMPTION action, exact account postings, original book/settlement/order/settings boundaries and cancellation audit linkage. Restore validates full-face arithmetic, all prior settlement statuses, complete account coverage, order-state/cancellation evidence and the absence of later trades or order creation for the retired instrument. Older snapshots remain supported without redemption semantics.

Saved settlement and valuation views before principal continue to show their original positions. Current settled quantities show the bonds removed. Snapshot validation establishes consistency, not authenticity or an independently verified issuer payment.
