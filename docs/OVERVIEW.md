# Book overview and model drift

The Whole book section aggregates trade-date NAV, cash and current marked holdings across every account. AUM is the sum of account NAVs, including cash. Shared instruments combine into one holding. The allocation ring includes cash and every held security; after six displayed categories, remaining holdings combine as Other holdings. Top holdings show the five largest security values. Current portfolio control conditions and unresolved review cases are separate counts.

All current values use manually stored reference prices. These are not live quotes. Aggregate integer amounts outside JavaScript's safe integer range remain unavailable instead of rounding money. Account values remain independently visible.

Use **Archive all accounts now** to save a current valuation for every account at one shared timestamp. Enter a unique archive reference and reason. The operation is atomic; an invalid or duplicate account record rolls back the complete batch. Repeat on the next UTC date at a comparable time after reviewing manual marks. Individual account capture remains available in Performance. No automatic or backdated observations are created.

## Archived daily gain

Daily gain is an observed investment gain between archived valuations, after external cash flows. It is not a live daily P&L inferred from current marks. Each account requires:

- Last archived observation per UTC date, on today and yesterday.
- A capture interval between 22 and 26 hours, ending no later than now.
- Flow timestamps inside the interval, positive Modified Dietz weighted capital, and supported monetary results.

The global figure additionally requires identical opening and closing timestamps across every account. Incomplete or misaligned account histories leave the global figure unavailable. Exact dates appear when a global interval is available. New books correctly show unavailable until enough observations exist. The product does not backfill missing prices or create automatic valuation records.

Deposits, withdrawals and account transfers are external flows. Dividends, coupons and confirmed principal receipts remain within investment results under the documented accounting model. Later manual price changes affect current NAV but do not rewrite archived daily gain. See [performance conventions](PERFORMANCE.md).

## Assigned model drift

The selected account compares current holdings and cash against its exact pinned model version. Saving a newer version does not move an existing assignment. Held instruments omitted from the model have zero target weight. Unheld target instruments have zero actual weight. The cash target is the unallocated remainder of model weights.

Actual weight is current marked value divided by current NAV. Drift is actual minus target, displayed in percentage points. Zero NAV has no meaningful actual weight or drift. Working orders do not count as holdings. A comparison does not create orders or change a model; use Construction for reviewed rebalance drafts.

These views derive from existing book evidence and do not add records to exports. Snapshot format remains version 10.
