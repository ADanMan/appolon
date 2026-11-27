# Compliance alert review

Alert review records operational handling of control evidence. It does not create regulatory rules, grant execution waivers or replace the current portfolio monitor.

## Capture a control check

Select an account, open Alert review, enter a reason and run an account control check. The explicit check captures:

- Historical REJECTED and BLOCKED order-audit events for that account that do not already have a case.
- Current restricted holdings, position concentration and available-cash floor breaches that do not already have an unresolved case with the same account, condition and symbol.

Each check is recorded, even when it opens no cases. Checks do not change the ledger, orders or rules. They are explicit actions, not background scans: current violations remain visible in Compliance immediately, while the review queue represents evidence captured by a check. Run a new check after relevant activity to add new evidence.

Order cases retain the source audit ID and its original rejection/block explanation. Their BLOCKING severity describes a prevented order action. Portfolio cases retain a WARNING severity and the original monitor explanation. A saved explanation is historical evidence; the separate current-condition label reports whether the portfolio condition remains active now.

## Respond and resolve

OPEN cases can be acknowledged or resolved with a nonempty response reason. ACKNOWLEDGED cases can be resolved. Responses append immutable history and require the latest event ID, so stale concurrent responses are rejected. RESOLVED cases are terminal.

Acknowledgment records investigation. It never changes reservations, investment rules or order eligibility. A portfolio case can be resolved only after its current condition is absent. Clear the actual holding/reservation condition or make an explicitly audited policy correction, then record resolution evidence.

Resolving an order case means that the historical rejection has been handled. It does not approve a future submission or fill. A repeat rejected action creates a new order-audit event and can produce a new case on the next check. The same historical audit event is never duplicated, even after its case is resolved.

If a portfolio condition clears, is resolved, and later recurs, the next check creates a new case. An acknowledged case still counts as unresolved and is not duplicated by repeated checks. There is no automatic close, suppression, snooze, approval override, reassignment or notification service. The workspace is single-user and does not claim reviewer identity or separation of duties.

## Evidence and restoration

Checks and responses record original ledger, settings, order-audit and rule-history boundaries. Historical portfolio checks reconstruct quantities and marks at those boundaries, use the then-current rule profile and include working BUY reservations as they existed then. Later cancellations or price/rule changes do not rewrite the evidence.

Version-7 and later snapshots contain immutable check records, case definitions and response events. Restore validates IDs, source-account linkage, source audit details or historical portfolio conditions, state transitions and original opening evidence. It rechecks that a saved portfolio resolution had no matching breach at its recorded boundary. Mixed order/ledger boundaries that claim future fills against earlier cash are rejected. Versions 1–6 remain restorable without alert metadata.

Snapshot validation checks internal consistency, not authenticity or a claim that every possible past incident was captured. Retain trusted exports and supporting source evidence. All records stay local.
