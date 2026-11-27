# Settlement and reconciliation

Appolon keeps trade-date accounting and manually confirmed settled balances separate. Executions update trade-date cash and units once. A settlement status change appends operational evidence; it never posts a second trade.

## Settlement workflow

Every BUY/SELL ledger event begins PENDING. In Operations, select the trade reference, choose an allowed next status, and enter an evidence note.

- PENDING permits MATCHED or FAILED.
- MATCHED permits SETTLED or FAILED.
- FAILED permits MATCHED after correction.
- SETTLED is terminal.

The settled view includes deposits and posted cash dividends immediately, trades currently marked SETTLED, and applicable split adjustments. A settlement that would create negative settled cash or positions is rejected atomically. For example, a sale cannot settle before enough underlying units have settled. The trade-date view may already contain those trades; its cash and quantities remain unchanged.

This is manual simulation and evidence tracking. It has no custodian connection, settlement instructions, calendar, contractual due dates, fees, partial-settlement support or automatic clearing. Original trade quantities in the history table do not change when a later split adjusts delivered units. Imported historical trades begin PENDING too; the importer does not invent confirmation data.

## Statement comparison

Choose the TRADE or SETTLED balance view, a unique statement reference, expected cash in USD and the complete instrument/whole-unit snapshot. Omitted instruments mean zero. Unknown instruments and duplicate input lines are rejected. A BREAK means at least one cash or position difference; MATCH means all supplied account-level balances agree.

Each immutable comparison stores the book event boundary, settlement-history boundary, expected values, actual values and differences. Later trading or settlement does not rewrite old evidence. A comparison never makes balancing entries. Investigate differences and record a new statement comparison; corrections to the immutable trade ledger are not implemented yet.

## Export and restoration

Version-10 snapshots include cash-movement, corporate-action and original settlement-boundary data in addition to settlement history and reconciliation evidence. Restore replays valid state transitions, verifies that historical comparisons reproduce their saved results at their recorded boundaries, and preserves original timestamps and IDs. Version-1 snapshots remain supported with empty operational history; version-2 snapshots remain supported without corporate-action history.

Withdrawals and internal transfers affect both trade-date and settled cash immediately. Movable cash protects pending purchase obligations and working buy reservations. Legacy settlement rows without an original ledger boundary are validated before the earliest recorded corporate action or cash movement; their exact historical boundary cannot be recovered.

Allocated simulated executions create one pending settlement item per account fill. Their shared block reference is retained in the execution registry; no second aggregate posting is made. [Execution allocation](EXECUTION_ALLOCATION.md).

Bond coupons are immediate settled cash receipts. Bond trades retain whole-bond quantities and full dirty USD unit prices; settlement does not add accrued interest or change quote scale.

Confirmed full-face principal requires every prior bond trade to be SETTLED. Redemption removes all settled units and immediately credits principal cash. Original settlement history remains visible at its original event boundaries. [Principal receipt workflow](BOND_REDEMPTION.md).
