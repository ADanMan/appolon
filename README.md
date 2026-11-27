# Appolon

An open-source, local-first investment management product in development. Inspired by the publicly documented workflows of Charles River IMS and BlackRock Aladdin, with independent implementation and no vendor affiliation.

## Status

The first implemented component is a durable SQLite transaction ledger. It supports accounts, instruments, deposits, purchases, sales, event history, and reconstruction of cash and quantities at an event boundary. It rejects insufficient cash, overselling, duplicate references, and invalid quantities. Cash and prices use integer cents, quantities use whole units, and the initial accounting model uses one base currency.

The dashboard, order management, compliance workspace, risk analytics, imports, and operations modules are planned and are **not implemented yet**. Historical reconstruction currently uses current instrument prices for valuation; it does not claim historical NAV or certified investment accounting.

## Run

Requires Node.js 24.15+ with built-in SQLite support. No package installation, account, external service, or API key is needed.

```sh
npm run demo
npm test
```

The demo runs entirely in memory with synthetic data. Application data belongs in the ignored `data/` directory. Do not commit personal portfolios or credentials.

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
