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

Each draft's immutable CREATED audit detail records the basket reference, original NAV, target instrument weight/quantity and target cash weight. JSON exports and restoration retain these notes and normal order lifecycle evidence. Preview results are transient. Saved model versions and account assignments are durable and included in version-5 and later snapshots.

## Saved models and pinned assignments

Open **Saved models & account assignment** inside Construction. Enter target percentages below the library, a stable lowercase model ID, a display name and a reason, then choose **Save current targets as model**. Reusing a model ID appends the next immutable version; it never edits an earlier definition. An empty instrument list is a valid all-cash model. The server rejects a save based on an outdated latest-version number.

The version selector lists every saved version. **Load selected targets for editing** copies that exact version into editable target fields and fills its ID/name. Saving those targets creates a new version of the same model. Loading alone changes neither the model nor an account assignment.

To assign a model, select the exact saved version and provide an assignment reason. Assignments are per account and append history. They pin the selected version: publishing version 2 never silently changes an account assigned to version 1. Reassignment and removal retain prior evidence. Stale assignment changes are rejected.

Choose **Pinned account model** as the allocation source to preview the assigned version. Its weights become read-only. The server resolves the assignment itself and rejects requests that mix assigned-model mode with custom targets. Draft provenance records model ID, version, name and assignment-history ID. Assignment/model changes invalidate existing previews. The normal existing-order guard and individual submission/fill checks still apply.

Version-5 and later exports preserve model definitions, original timestamps, assignments and draft provenance. Restore checks per-model version sequences, normalized weight arithmetic, referenced accounts/instruments/versions and the link from model drafts to the pinned assignment and sizing terms. Versions 1–4 remain restorable without model history. A valid snapshot is consistency evidence, not proof of authenticity.

Models have no automatic execution, automatic upgrades, optimizer, scheduled rebalance or deletion workflow. To retire a model from an account, remove its assignment; immutable model versions remain available as evidence.
