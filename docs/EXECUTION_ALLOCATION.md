# Execution allocation

Execution allocation records one simulated common-price execution across existing working orders in the local book. It is a book-wide workflow and can include different accounts. It does not send orders to a broker or transfer a previously booked trade between accounts.

## Workflow

1. Create and submit individual account orders using the normal ticket and blotter. Submission reserves each account's cash or units and applies its rules.
2. Open Execution allocation. Select the shared instrument and BUY or SELL side.
3. Enter a unique execution reference, total whole-unit execution quantity, common USD execution price and source/reason.
4. Allocate positive whole units to the selected working order legs. Zero entries are excluded. Allocated units must exactly equal the declared quantity; an order cannot appear twice.
5. Preview every account leg, resulting filled quantities, statuses, cash and NAV. The preview runs the same fill logic and rolls back every side effect.
6. Record the reviewed allocation. All legs post in one database transaction. Review the updated blotter, account activity and pending settlements.

The execution price must satisfy every selected order's limit. Each leg must fit its remaining quantity. Current account controls, available balances and other working reservations apply through the existing order-fill engine. A failed leg identifies the account/order and rolls back the entire execution, including prior legs and their audit events. A successful leg can leave an order PARTIAL or FILLED. Remaining reservations stay attached to its original account order.

Terms, order state, prices, ledger boundaries and investment-rule state are bound into the review hash. Changed terms or book state require another preview. Repeated execution references are rejected. Execution quantities and total notional must remain within supported integer limits.

## Accounting and evidence

Each allocated leg creates one ordinary account BUY/SELL ledger event and one FILLED order-audit event. No additional aggregate cash or position posting is made, so the block is not counted twice. Every leg uses the same integer-cent price, making aggregate notional exactly equal to total units times that price. Settlement begins pending separately for each account event.

The immutable execution registry retains the shared reference, instrument, side, quantity, price, reason, original ledger/order/settings/rule boundaries and each leg's source order, account, units, event/audit IDs and before/after filled state. Human-readable block references appear in account activity; exact ledger references remain available in tooltips and exports.

Existing single-account fill simulation remains available. Fills already posted by that workflow cannot be retrospectively reallocated. This release has no omnibus account, broker execution ingestion, average-price splitting, pro-rata allocator, fractional units, fees, FX, cancel/correct, trade bust or live routing. Explicit order quantities provide the allocation instruction; the application does not choose accounts for the user.

## Restoration

Version-8 and later exports include execution blocks. Restore validates total quantity/notional, deterministic leg references, shared instrument/side, original order state, contiguous event/audit linkage and unchanged common-price ledger amounts. It checks consistency of the original order/ledger boundaries.

Historical account cash, units and reference marks are reconstructed at the original boundary. The normal order-fill engine then replays the allocation in an isolated scratch book with the original working reservations and rule profiles. Later rule changes cannot invalidate a legitimate older execution, and a snapshot cannot use later permissive rules to hide an invalid original allocation.

Original ledger and audit timestamps remain preserved by the main restoration workflow. Registry definitions are immutable. Version 1–7 exports remain restorable without execution-block metadata. Snapshot validation establishes internal consistency, not authenticity or a broker confirmation.
