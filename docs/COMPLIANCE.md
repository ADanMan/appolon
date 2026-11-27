# Account investment controls

Each account has an independently configurable rule profile. Blank numeric fields disable that rule. Saving a profile requires a reason and records immutable before/after values and a timestamp. The current implementation supports four explicit investment controls, not a jurisdiction-specific regulatory rule library.

## Controls

- Maximum order notional: original order units multiplied by its limit price, on both buys and sells. A smaller partial fill does not bypass an order-level limit.
- Restricted purchase symbols: new buys and remaining buy fills are blocked. Sales are allowed so a held position can be exited. A current restricted holding remains visible as a portfolio alert until sold.
- Maximum position concentration: for the buy instrument, current units plus remaining units of all working buys and the candidate order are valued conservatively at the highest current reference/buy-limit price for that instrument. The exposure is compared to current account NAV, not a forecast NAV. Working sales are not assumed to execute. A sell can reduce a breach without being blocked by the concentration rule.
- Minimum cash: current trade-date cash minus all remaining working buy notionals and the candidate buy notional, compared to the configured percentage of current account NAV. Unexecuted sale proceeds do not finance a new buy. This is an available-cash control, not a settled-cash or liquidity model.

Percentages are stored as integer basis points in [0,10000]. Monetary/exposure comparisons use BigInt intermediates. Reference prices are manual marks, so these controls depend on the data supplied.

## Lifecycle and monitoring

Submission checks cash/position availability and the current profile. A failed submission stays DRAFT, with a REJECTED audit entry explaining the failure.

Working orders are checked again before each simulated fill. A new profile can therefore block the remaining fill of an earlier accepted order. A blocked fill keeps the existing order state, fill count, reservation and book unchanged, and appends a BLOCKED explanation. Cancel the order or explicitly correct the rule/data; changing rules does not silently release existing reservations.

The current portfolio alert list flags restricted holdings, marked concentration breaches and cash-floor breaches including open-buy commitments. It is recalculated on state refresh. Imported executed activity is validated by the accounting engine but does not pretend to have passed historical pre-trade rules; the resulting portfolio is still monitored.

## Export and scope

Version-2 exports include optional complianceProfiles and complianceAudit arrays. Restore validates rule values, known instruments, profile/audit chains and agreement with the legacy maximum-notional table. Old exports containing only that legacy table remain supported. Existing working orders may violate a subsequently tightened rule; restoration preserves them and the next fill rechecks the current policy.

This module does not implement regulatory interpretation, legal rule updates, derivative look-through, multi-currency exposure, sanctions screening, approval delegation or an external notification service. Rule-history timestamps are audit evidence, not a complete historical market-data replay.

## Operational review

[Alert review](ALERT_REVIEW.md) captures explicit checks, current portfolio breaches and order rejection/block evidence. Acknowledgment and resolution record handling without changing the rules or approving executions.
