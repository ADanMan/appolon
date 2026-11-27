# Cash movements

Cash movements record activity inside a single-user USD accounting book. They do not send bank or broker instructions.

## Workflow

1. Select the source account in the workspace header.
2. Open Cash movements. Choose an internal transfer or withdrawal record.
3. Enter a unique reference, a positive USD amount with at most two decimal places, and a reason. Transfers require a different destination account in the same book.
4. Preview the source and destination balances. Preview posts nothing.
5. Commit the reviewed record. Any intervening ledger, settlement, order-audit or settings change requires another preview.

A withdrawal posts one negative cash event. A transfer posts a negative source event and an equal positive destination event in one database transaction. Both legs and the movement registry roll back together on failure. References cannot be reused. Posted movements and ledger entries are immutable.

## Available funds

Maximum movable cash is the nonnegative minimum of:

- Trade-date cash less working BUY reservations.
- Settled cash less unsettled BUY obligations and working BUY reservations.

Unreceived sale proceeds cannot fund a movement. Pending purchase obligations remain protected even when trade-date cash already reflects them. Reservations use each working order's remaining quantity at its limit price. Partial fills move commitments from order reservation to settlement obligation. A movement never releases another order's reservation.

Deposits, dividends, withdrawals and internal transfers enter settled cash immediately. The workflow records an externally completed withdrawal or internal allocation; it does not model bank payment initiation, pending bank transfers, currency conversion, fees, approvals or reversals. Account investment-control profiles are order checks; cash movements do not apply an investment cash-floor policy.

## Evidence and restoration

Version-4 and later snapshots include movement references, reasons, paired event IDs, before/after balances and original ledger, settlement, order-audit and settings boundaries. Restore validates linkage, arithmetic, conservation for transfers and available funds at the original order/settlement boundaries. Later order cancellations cannot hide an invalid earlier withdrawal.

Amounts use integer cents. Movements that exceed safe integer accounting limits are rejected atomically. If an aggregate commitment cannot be safely displayed, the GUI reports “Outside display range”; the movable amount still uses exact integer comparisons.

Use synthetic books for experiments. To correct a mistaken immutable record, retain the evidence and record the corresponding real-world compensating activity with a new reference. There is no automatic reversal workflow.

Preview review tokens bind the normalized movement type, amount, source, destination, reference and reason as well as book revision counters. Changing any effective term requires a new preview. Tokens created before this binding change must be previewed again. Incoming transfers also validate the resulting settled cash range atomically with both postings.
