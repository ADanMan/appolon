# Data and scenario contracts

## Executed activity import

Paste CSV in Book data or upload a local file, then choose Validate & preview. This runs the same accounting path as commit inside a transaction that is always rolled back. Review resulting balances, then choose Commit validated import. Changing the input invalidates its preview. Commit revalidates against current balances and reservations. Every row succeeds together or the entire file rolls back.

The exact header is:

```csv
reference,account,kind,symbol,quantity,price_cents,amount_cents
```

Supported kinds are DEPOSIT, BUY and SELL. Account IDs and instrument symbols must already exist. The default demo has accounts global and income, and instruments ACME, NORTH and BOND. Deposits use amount_cents and leave symbol, quantity and price_cents empty. Trades use symbol, whole-unit quantity and positive integer price_cents; leave amount_cents empty. Fields may be quoted and double quotes escaped by doubling. File size is limited to 256 KiB. Empty lines are ignored.

References are globally unique, including manual executions. A duplicate reference rejects the file. Trade imports respect cash/position reservations but represent already executed activity: they do not create orders or apply configured pre-trade rules. Events are recorded at import time in file order. This format does not import historical dates, fees, FX, tax lots or settlements.

[Example activity](../examples/activity.csv) uses only synthetic data and should be previewed before commit. The references deliberately prevent accidentally importing it twice.

## Portable JSON export

Export JSON downloads a consistent version-10 snapshot containing account and instrument definitions, immutable ledger events, orders, order limits, order audit, settlement history and reconciliation evidence. Version-1 through version-9 exports remain restorable. Exports also include master-data creation and manual price-change audit, account compliance profiles, rule history the corporate-action registry and paired cash-movement records, immutable model versions and pinned account assignments archived valuations and alert check/case/response history and allocated execution blocks and immutable asset contracts. It does not include credentials or runtime configuration. It may contain financial information you imported; keep it private. Restore to a new database with:

```sh
npm run restore -- /absolute/path/appolon-book.json data/restored.sqlite
APPOLON_DB=data/restored.sqlite npm start
```

Stop an existing server on port 3100 first, or set a different PORT. Restore never overwrites an existing file and creates the new SQLite file with owner-only permissions. It validates ledger arithmetic by replay, exact order/fill/audit linkage, final cash/position reservations, timestamps and schema version. Invalid input leaves no restored file. Original event IDs, timestamps and audit entries are preserved. A consistent snapshot is not proof of authenticity; retain exports from sources you trust. The application never uploads exports.

## Scenario analysis

Select an instrument or all held instruments, enter a percent price shock, and run the scenario. The server accepts integer basis points from -10,000 to 100,000 (-100% to +1,000%). A symbol-specific shock leaves other instruments unchanged.

Per holding, scenario P&L equals stored market value multiplied by the shock. Calculations use integer cents with BigInt intermediates; each holding rounds to the nearest cent, halves away from zero. Cash remains unchanged. Projected portfolio value is cash plus shocked holdings. Open orders, future cash flows, fees, taxes, nonlinear instruments and FX are excluded.

This is deterministic sensitivity analysis, not a probability estimate, VaR model, investment recommendation or forecast. Current instrument prices are synthetic seed prices unless explicitly changed in Book setup. The application does not download market prices. Historical performance and return-distribution risk use the separate immutable valuation archive. [Historical risk policy](HISTORICAL_RISK.md) requires sufficient comparable observations and never fabricates missing data.

For typed bonds, CSV price_cents means full dirty USD cents per whole bond. Import does not convert percentage-of-par quotes or calculate accrued interest. Fixed coupons use the separate reviewed corporate-action workflow.
