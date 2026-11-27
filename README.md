# Appolon

An open-source, local-first investment management product in development. Inspired by the publicly documented workflows of Charles River IMS and BlackRock Aladdin, with independent implementation and no vendor affiliation.

## Status

A working local product connects portfolio construction, order simulation, investment controls, settlement, reconciliation, corporate actions, performance and audit history through a durable SQLite ledger. Cash and prices use integer cents; quantities use whole units and USD is the supported currency. Equities, ETFs and fixed-coupon bonds have explicit accounting conventions.

A local English-language web workspace now connects portfolios, holdings, cash, order drafts/submissions, partial and full simulated executions, cancellation, balance reservations, per-account maximum order notionals, and order audit history. Validated CSV activity import with rollback preview, portable JSON export/restore and deterministic price-shock scenarios are also implemented. Restore creates a separate database without overwriting the running book. Archived manual valuations and flow-adjusted performance estimates are implemented. Historical observed-return risk metrics are available when their explicit sample requirements are met. Regulatory rule libraries are **not implemented yet**. Arbitrary event-boundary portfolio reconstruction uses current instrument marks; saved valuation observations retain their original marks. Neither view claims certified investment accounting.

Local acceptance: **153 automated tests passed**, clean-checkout launch/export/restore passed, and principal workflows were checked in the browser. Independent reviews identified accounting, restore and API defects; regression fixes and review evidence are recorded in the acceptance report. GitHub Actions is configured but its hosted runs are blocked by account billing. [Acceptance evidence and boundaries](docs/ACCEPTANCE.md).

## Run

Requires Node.js 24.15+ with built-in SQLite support. No package installation, account, external service, or API key is needed.

```sh
npm start
# Open http://127.0.0.1:3100

# Optional in-memory web workspace
npm run sandbox

# Optional in-memory CLI example and automated checks
npm run demo
npm test
```

The web app listens only on 127.0.0.1 and creates a persistent synthetic book at data/demo.sqlite. Set PORT to change port and APPOLON_DB to choose a different demo database file. Use the printed 127.0.0.1 URL, not localhost. The CLI demo runs entirely in memory with synthetic data. Application data belongs in the ignored `data/` directory. Do not commit personal portfolios or credentials.

Reviewed withdrawals and internal cash transfers include atomic postings, reservation checks and immutable history. These are local accounting records. [Cash workflow and limits](docs/CASH_MOVEMENTS.md).

Manual cash dividends and stock splits include rollback-only preview, book-revision checks, immutable action postings and reviewable replacement order drafts. [Corporate-action workflow and limits](docs/CORPORATE_ACTIONS.md).

## Explore safely

Use **Start fresh demo** in Book data to create a separate synthetic in-memory workspace, then open its link. Current and earlier books remain unchanged. Up to four demo sandboxes share one owner server. Export JSON before stopping that server; sandbox books are temporary. `npm run sandbox` also starts the main web workspace entirely in memory. [Demo lifecycle and export guide](docs/DEMO_SANDBOX.md).

## Set up your own book

Start with `APPOLON_DB=data/my-book.sqlite APPOLON_SEED_DEMO=0 npm start`, then use Book setup to create accounts, add instruments, record funding and maintain manual reference prices. Definitions and price changes are audited and included in exports. [Setup guide and supported accounting model](docs/BOOK_SETUP.md).

## Local workspace workflow

1. Select a demo account and review its holdings and available cash.
2. Enter whole-unit quantity and USD limit price, then create a draft.
3. Submit the draft in the blotter. Pre-trade checks reserve cash or units.
4. Choose Simulate fill to record a full or partial execution at a valid limit price.
5. Review updated holdings, book activity and audit events, or cancel a working order to release its remaining reservation.

The application is a single-user loopback demo. It has no authentication or broker connections and must not be exposed to a network. All money changes are synthetic. Account rules cover maximum order notional, restricted purchases, position concentration and cash floors. These are explicit investment controls, not a regulatory compliance library. [Rule semantics and lifecycle](docs/COMPLIANCE.md).

## Asset classes and fixed coupons

Classify equities, ETFs and fixed-coupon USD bonds, review class/sector/currency exposures and record exact contract coupons and confirmed full-face principal receipts at maturity. Bonds use full dirty USD prices per whole bond; accrued-interest engines and curve analytics remain unsupported. [Accounting conventions and limits](docs/ASSETS_AND_BONDS.md) · [Principal receipt workflow](docs/BOND_REDEMPTION.md).

## Whole-book overview

Review aggregate NAV and cash, allocation, top holdings, account alerts and drift from pinned model targets. Archived daily gain remains unavailable without comparable daily valuations. [Calculation and availability rules](docs/OVERVIEW.md).

## Execution allocation

Preview and record one simulated common-price execution across working orders in multiple portfolios. Each account retains its own controls, reservations, fills and settlements; a failed leg rolls back the complete block. [Allocation workflow and restoration](docs/EXECUTION_ALLOCATION.md).

## Alert review

Run explicit account control checks, acknowledge cases and resolve corrected portfolio breaches with immutable response history. Responses never waive investment controls. [Queue semantics and historical evidence](docs/ALERT_REVIEW.md).

## Operations

The Operations workspace tracks manual settlement transitions and compares complete external statements against trade-date or settled cash/units. Settlement never posts money twice. Comparisons retain discrepancies without changing the book. [Workflow and limits](docs/OPERATIONS.md).

## Portfolio construction

Save immutable model versions, pin exact versions to accounts, or enter custom target weights. Preview whole-unit allocations and create an atomic basket of drafts. Current order checks and hypothetical final portfolio alerts remain visible. Orders require separate submission and execution. [Sizing, funding and review semantics](docs/PORTFOLIO_CONSTRUCTION.md).

## Valuation history and performance

Archive current valuations with their original prices and book boundaries, review the NAV history and estimate flow-adjusted returns between observations. Deposits and withdrawals are excluded from investment gain. [Modified Dietz convention, availability and limitations](docs/PERFORMANCE.md).

## Historical return risk

Review sample daily volatility and empirical loss-tail percentages from a contiguous archived daily history. Insufficient observations remain unavailable. These describe realized account returns, not a forecast for current holdings. [Window policy, statistics and limitations](docs/HISTORICAL_RISK.md).

## Data and scenarios

Use the Scenarios section for deterministic holdings price shocks; the result does not alter the book. Use Book data to preview and commit executed-activity CSV or export the current book as JSON. [Data format, assumptions and limitations](docs/DATA_AND_RISK.md) · [Synthetic import example](examples/activity.csv).

## Product direction

- Portfolios, positions, cash and transaction history
- Order tickets, pre-trade checks, partial fills and allocations
- Compliance events, limits and audit history
- Exposure analysis, stress scenarios and risk metrics with documented assumptions
- IBOR, settlement, reconciliation and corporate actions
- Validated import/export and reproducible local deployment

[Product scope and reference projects](research/PRODUCT_SCOPE.md) · [Implementation plan](docs/superpowers/plans/2026-11-27-appolon.md)

## References and provenance

Charles River IMS and Aladdin are product references based on public material only. MainSequenceMarkets, Open Source Risk Engine, openexch OMS, Wealthfolio and other projects are research references, not bundled dependencies. No source code from those projects is included. REA runtime analysis of the vendor products has not been performed: no vendor artifact or live instance is available.

## Contributing

Keep UI, documentation, source comments and diagnostics in English. Changes to accounting must include tests for cash/position conservation and rejected-operation rollback. Use synthetic fixtures. Describe supported instruments and assumptions explicitly.

## License

Apache License 2.0. See [LICENSE](LICENSE). Third-party product names belong to their respective owners.
