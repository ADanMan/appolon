# Local product acceptance

Verified on 2026-11-27, macOS, Node.js 26.13.0. The supported minimum is Node.js 24.15. No package installation, external account, API key or paid service is needed.

## Automated and clean-checkout checks

- Full test suite: 153 passed, zero failed or skipped.
- Clean source archive: tests, CLI demo and loopback web startup passed without installing dependencies.
- Fresh synthetic book: two accounts, NAV $150,000, five original ledger events.
- JSON export restored into a separate database successfully; exclusive destination creation remains enforced.
- Fresh web demo used a separate in-memory database and loopback port.
- Owner shutdown closed temporary demo listeners. No temporary acceptance database remains in the project.

GitHub Actions is configured for Node 24 and 26. Hosted execution is blocked by account billing; hosted CI success is not claimed. The verified local runtime is Node 26.13.0.

## Integrated browser evidence

The live local workspace used only synthetic data. Earlier workflow evidence is recorded in the implementation ledger: account/instrument setup, order drafting/submission/partial fills, rules and alert responses, settlement/reconciliation, cash movements, corporate actions, models/rebalancing, valuation history, scenario/risk views, execution allocation, fixed coupons and principal receipt.

Final checks verified:

- Original persistent book survives fresh demos and server restart. First sandbox retained its synthetic $1 deposit while the next sandbox started with original sample balances.
- Whole-book NAV $151,525.30 and cash $66,963.80 across three accounts. Combined ACME holding: 423 units.
- Income model stays pinned to version 1 despite version 2 existing. BOND actual weight 61.13%, target 50%, drift +11.13 percentage points. Cash drift −15.38 points.
- Current allocation SVG renders under the existing CSP. Desktop and 390px checks showed no document overflow; wide tables scroll within their containers.
- Whole-book archive saved three valuations at exactly 2026-11-27T02:31:50.226Z. Ledger remained at 19 events and account balances were unchanged.
- Runtime JSON round trip matched every exported record exactly, apart from export-generation time. It retained five archived valuations, corporate actions, model history, alert history, execution allocation and operations evidence.
- Daily gain remains unavailable with same-day archives. Positive daily calculations, external-flow exclusion, later mark independence and interval guards are covered by automated fixtures. Historical risk requires its separately documented sample policy.

## Independent review

A fresh reviewer inspected accounting, order reservations, cash, snapshot replay, security, lifecycle and analytical views. One Important issue was found: splits omitted settled-only positions after complete pending sales. The fix records zero-unit ratio markers for accounts with unsettled prior trades and validates the same coverage on restore.

The reviewer rechecked 25 corporate-action/operations/restore cases and found the issue resolved. The final batch-archive increment received a separate scoped review with 20 targeted performance/overview checks. No remaining Critical or Important findings were reported. This is a code review and local acceptance record, not external certification.

## Product boundaries

Appolon is a single-user loopback product for local USD whole-unit investment records and simulated executions. It supports equities, ETFs and fixed-coupon bonds under explicit accounting conventions. It does not connect to a broker, bank, venue or live market feed.

FX, derivatives, curve analytics, tax lots, collateral, certified performance attribution, multi-user access controls and regulatory rule libraries remain outside the implemented product. Vendor references establish advertised workflows; proprietary vendor internals and runtime behavior were not inspected. REA tools and original vendor artifacts were unavailable. Slide Studio was clarified as GUI guidance, not a presentation deliverable.

See [README](../README.md), [product scope](../research/PRODUCT_SCOPE.md) and [execution ledger](superpowers/plans/2026-11-27-appolon.md) for detailed conventions and evidence.

## Astra review corrections

A subsequent GPT-6.2 Astra review of commit `1295eaf` found six additional defects that the original 140 tests did not cover. The earlier acceptance statement did not establish these cases. The corrections add thirteen automated regression cases, plus a browser reproduction and verification of the scenario selector.

- Stock-action classification checks include registry-only splits. A genuine synthetic export from `1295eaf` in `test/fixtures/legacy-order-split-bond.json` restores with exact record equality; changing the classification boundary/time to precede the split rejects atomically.
- Cash preview binds every effective movement term. HTTP attempts to change a reviewed withdrawal into a different transfer reject; the original movement still commits.
- The public order API rejects internal `creationNote` data and passes only public ticket fields. Ordinary tickets and internal rebalance creation remain supported.
- Selecting ticker `ALL` in the GUI shocks only that instrument. With ALL $100 and XYZ $200, −10% produces −$10 and NAV $290. Selecting All held instruments produces −$30 and $270. The defect was observed before the change in the same temporary in-memory book.
- Archived valuation timestamps cannot precede the settings/price evidence included by their boundaries. Tampered snapshots reject without leaving records.
- Deposits and incoming transfers protect settled cash as well as trade-date balances. Overflow rejects atomically and `/api/state` remains readable. Legitimate near-limit deposits after settlement still restore; legacy snapshots with an overflowing settled balance reject.

All fixture activity is synthetic. No real financial transaction or paid service was used. Hosted CI remains blocked by account billing. Astra's scoped recheck confirmed the six original fixes and found one further historical split chronology gap. Split price audit must now be the next settings record and cannot postdate the action. Both tampered legacy variants reject; the genuine legacy export still restores exactly. Final Astra recheck confirmed all findings closed and 153/153 tests passed, including thirteen regression checks. The primary runtime book also restored exactly with three accounts and 19 ledger events.
