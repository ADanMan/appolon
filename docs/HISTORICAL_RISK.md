# Historical return risk

Historical risk describes the observed distribution of an account's realized, flow-adjusted returns. It does not reprice the current portfolio against old market moves or forecast its next loss. Open Historical risk in the workspace navigation.

## Observation window

The source is the immutable valuation archive. The last observation on each UTC calendar day is selected. Modified Dietz returns are recalculated directly between those selected observations, including all recorded external flows between their book boundaries; intraday returns are not simply averaged.

The calculation takes the latest contiguous window of at most 252 daily intervals. Adjacent observations must fall on consecutive UTC dates and be 22–26 hours apart. A missing date, inconsistent capture cadence or unavailable return ends the window. Older observations beyond that boundary are not spliced in. Multiple captures on one day provide one daily observation, not more independent evidence.

This is a calendar-day convention, not an exchange or business-day calendar. Weekends and holidays are not automatically filled or skipped. If you omit those dates, the contiguous window restarts after the gap. A mark carried unchanged across a closure is still your manual input and may understate economic uncertainty. The window dates are displayed in UTC, including the year.

## Measures and minimum data

The sample policy is a product safeguard, not a guarantee of statistical accuracy:

- Mean return, worst observed return and sample daily volatility require at least 20 comparable daily returns.
- The empirical 95% loss quantile and historical 95% tail mean require at least 100 comparable daily returns.
- Missing or insufficient data produce unavailable fields with an explicit count and reason. No history is generated to make a metric appear.

Volatility is the sample standard deviation of daily returns, using the `n−1` denominator. See [NIST: Measures of Scale](https://www.itl.nist.gov/div898/handbook/eda/section3/eda356.htm) for the statistical definition. Mean and variance use a numerically stable incremental calculation. Results are not annualized.

For the loss quantile, negate each return, sort losses ascending, and select rank `ceil(0.95 × n)` using one-based ranks. This nearest-rank convention is explicit because different quantile conventions can produce different estimates.

For the tail mean, integrate exactly the worst 5% of the equally weighted empirical observations. Whole observations carry full weight; a boundary observation carries fractional weight when 5% of the sample is not an integer. This avoids silently averaging more than 5% of the empirical distribution. The loss quantile and tail mean have a zero floor when the selected historical outcomes are gains.

The engine's `var95` and `es95` field names identify these empirical percentages. The GUI uses descriptive historical labels. They are not current-holdings historical-simulation VaR/ES, regulatory capital values, loss limits or probability guarantees. For context on the distinction between a return-distribution percentile and a risk model, see the [Bank of England paper on historical-simulation VaR models](https://www.bankofengland.co.uk/working-paper/2015/filtered-historical-simulation-value-at-risk-models-and-their-competitors).

## Limits and reproducibility

The realized account strategy can change during the window. A distribution of its past returns does not describe a fixed position held today. Manual marks, missing observations, Modified Dietz approximation, large flows, small samples and dependence between observations limit interpretation. The minimum count alone does not establish predictive reliability.

No annualization, market-calendar inference, resampling, distribution fitting, current-NAV monetary projection, covariance model or risk forecast is provided. The deterministic Scenarios workspace remains a separate current-holdings price-shock calculation.

Risk results are derived without changing the book. Version-6 and later snapshots contain the source valuations, marks, ledger flows and boundaries; no new snapshot version is needed. Restoring that evidence reproduces the same derived window and statistics under the same calculation policy. Test fixtures cover complete and sparse histories, intraday deduplication, funding adjustment, sample thresholds, fractional tail mass and the 252-return limit. Synthetic test history is not inserted into the running demo book.
