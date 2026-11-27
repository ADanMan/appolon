# Book setup and manual reference prices

## Start a separate empty book

```sh
APPOLON_DB=data/my-book.sqlite APPOLON_SEED_DEMO=0 npm start
```

This creates a book with no accounts, instruments or activity. The default `npm start` still creates the synthetic demo when its database has no accounts. Use a different PORT to run both books at the same time. Never point the demo launcher at a production investment database.

## Build your book through the GUI

1. Open Book setup, enter a stable lowercase account ID, a display name and a setup reason. The new account becomes selected.
2. Add an uppercase instrument symbol, a name, a manual USD reference price and its source/reason.
3. Record funding with a unique reference in the selected account. This records an accounting deposit; it does not transfer money.
4. Select the new instrument in the order ticket and continue through draft, submission and simulated execution.
5. Update manual reference prices with a source/reason as needed. Cash and quantities do not change when a price changes.

The accounting model supports whole-unit, long-only USD cash securities. Use Asset master to classify equities, ETFs or fixed-coupon bonds after creating an instrument. Bonds use full dirty USD per whole bond; typing a percentage-of-par quote is not a conversion. [Asset contracts, coupon workflow and unsupported bond analytics](ASSETS_AND_BONDS.md). FX, derivatives, shorts, fractional units and automatic accrued-interest accounting remain unsupported.

## Audit and restoration

Account and instrument definitions and manual price changes append immutable settings-audit rows. Failed changes roll back their audit and data together. A price update that would produce unsafe monetary values is rejected. Snapshot exports include this optional version-2 extension, and restore checks each price-change chain against the exported final instrument prices. Older snapshots without settings history remain restorable.

Prices are manual reference marks with audit timestamps, not a historical market time series. As-of cash and quantities still use current reference prices for valuation. Scenario results are invalidated when the selected portfolio's cash, units or reference prices change. The system does not infer TWR, VaR or market returns from missing prices.

Use Cash movements for reviewed withdrawal records and transfers between accounts in the same book. [Cash workflow](CASH_MOVEMENTS.md). Account/instrument deletion and renaming are not implemented yet. A funding entry is immutable; use a separate test database when experimenting with samples.
