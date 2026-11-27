# Portfolio construction

The Construction workspace converts explicit target weights into a reviewable basket of equity/ETF order drafts. It uses the selected account's current trade-date NAV and manual reference prices. It does not submit orders, record executions, optimize investments or connect to a broker.

## Workflow

1. Select an account with no existing DRAFT, OPEN or PARTIAL orders. Finish or cancel those orders before generating another allocation. Orders in other accounts do not block this account.
2. Enter a unique rebalance reference and target percentages. Instrument percentages must total at most 100%. The remaining weight targets cash. All fields start at zero; a zero weight sells an existing holding.
3. Optionally use current weights as an editable starting point. This floors displayed weights to two decimal places, so a new preview may propose a small reduction caused by rounding.
4. Preview target units, draft actions, hypothetical final cash and portfolio controls. Nothing is posted.
5. Create the reviewed drafts. The whole basket is inserted atomically. Holdings, cash and working reservations stay unchanged.
6. Review individual drafts in Orders. Submit and simulate fills explicitly. When buys depend on sale proceeds, execute the sales first. Every submission and fill applies the current account controls again.

The preview identifies orders that fail current submission checks and separately evaluates final cash floor, concentration and restricted holdings. Individual order checks use the current book; they do not assume earlier sales have filled. A basket can be saved as drafts despite warnings, because drafts neither reserve money nor authorize execution. A final allocation with no portfolio alerts can still fail intermediate order checks.

## Arithmetic and assumptions

For each instrument, target whole units are the floor of `NAV × weight_bps / (10,000 × price_cents)`. Target notional is whole units times reference price. Omitted held instruments target zero. Delta is target units less current units. Negative deltas generate SELL drafts; positive deltas generate BUY drafts, both with a limit equal to the current reference mark.

Hypothetical final cash equals current cash plus proposed sales less proposed purchases. Since weights total at most 100% and target units round down, residual cash includes both target cash and rounding leftovers. Exact integer intermediates avoid floating-point sizing errors; unsafe final values are rejected. No fees, taxes, slippage, fractional units, shorts, leverage, FX, tax lots or historical pricing are modeled.

Reference limits do not guarantee fills. Partial or differently priced executions leave a different realized allocation. Cancel or finish outstanding orders and preview again from the resulting actual book.

## Review and evidence

The review token binds the account, reference, normalized target weights, ledger revision, instrument marks, order state, master-data audit and investment-rule state. Changed terms or book data require another preview. Repeated basket references in the same account are rejected after drafts have been created, including after cancellation.

Each draft's immutable CREATED audit detail records the basket reference, original NAV, target instrument weight/quantity and target cash weight. JSON exports and restoration retain these notes and normal order lifecycle evidence. Preview results are transient. Reusable named model definitions, model version history and model-to-account assignments are planned and are not implemented yet.
