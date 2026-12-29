# Methods and design decisions

[Return to OptiFlow](../README.md) · [Data contract](../data/README.md) · [Synthetic report](../reports/demo.json) · [M5 report](../reports/m5.json)

## Forecast experiment

Each column is one daily SKU series. Rows are sorted by date and aligned to a complete calendar. The pipeline rejects duplicate keys, malformed dates, nonnumeric values, negative units, infinities and values above one million. It carries the previous observation forward, with zero before the first observation. An independent mask excludes filled targets from gradient boosting, error estimation, accuracy metrics and descriptive statistics. Forecast inputs and historical inventory replay still use filled values. Long gaps and late launches can therefore bias estimates. Explicit zero sales remain observations.

The data explorer reports observed counts, missingness, zeros, means, population standard deviations and weekday patterns. Weekday means average SKU means equally. Older records appear in the profile even when they fall outside the model windows.

### Time axis

Each block represents one 28-day period. Positions count back from the last observed date. Windows advance by a full block.

```text
Block             1  2  3  4  5  6  7  8  9 10 | 11
Validation 1      T  T  T  T  T  T  V  .  .  . |
Validation 2      .  T  T  T  T  T  T  V  .  . |
Validation 3      .  .  T  T  T  T  T  T  V  . |
Holdout           .  .  .  T  T  T  T  T  T  H |
Forward plan      .  .  .  .  T  T  T  T  T  T | F
```

T is a fitting block, V a validation block, H the held-out test and F a new forecast. At least 280 calendar days are required. All methods use the same 168-day training window at each origin. One global winner is frozen using the smallest pooled validation MAE. Ties follow method order below. Refitting through the final date serves the forward plan only. Historical replay uses the earlier holdout forecast. A regression test changes all test labels and verifies unchanged folds, selection and selected test predictions.

| Method | Prediction rule |
|---|---|
| Seasonal naive | Repeat the final seven observations four times. |
| Moving average | Use the preceding 28-day mean for the whole horizon. |
| Exponential smoothing | Initialize at the first observation and update level with weight 0.25 on each new value. Forecast the last level. |
| Gradient boosting | Pool all observed SKU targets after a 28-day warm-up. Fit 60 depth-three regression trees with at least eight observations per leaf, learning rate 0.1 and seed 42. |

The tree model uses lags 1, 7, 14 and 28, trailing 7- and 28-day means, the mean of four prior matching weekdays, 28-day standard deviation and the target weekday. During rollout it appends nonnegative predictions recursively. It has no access to horizon sales, future prices, promotions or realized inventory.

For observed SKU-days $j$ and residuals $e_j=y_j-\hat y_j$, the scores are

$$
\mathrm{MAE}=\frac{\sum_j |e_j|}{n},\qquad
\mathrm{RMSE}=\sqrt{\frac{\sum_j e_j^2}{n}},\qquad
\mathrm{WAPE}=100\frac{\sum_j |e_j|}{\sum_j y_j}.
$$

WAPE returns null for zero demand. Scores pool individual SKU-days, so aggregate cancellation cannot hide SKU errors. A high-volume item can dominate absolute error. No hierarchy reconciliation or M5 leaderboard scoring is performed.

### Uncertainty

Resample the selected model's validation residuals by whole date across SKUs. Replace a missing residual with a draw from that SKU's finite errors. Require some validation observations for every SKU. For each day in a path, add a sampled vector to the point forecast, floor at zero and scale by the scenario demand multiplier. Real-valued demand represents a unit approximation, including for low volumes. No rounding takes place in scoring or simulation. Orders are integer quantities.

Use 128 paths with seed 73 to estimate the cost coefficients. Evaluate the fixed allocation on 512 new paths with seed 101. All policies and sensitivity variants share evaluation draws. Their errors come from the same 84-day pool, so this is a conditional simulation. The second sample controls Monte Carlo reuse and cannot address distribution shift. Independent draws across dates omit serial dependence. Clipping at zero may bias low-volume demand upward.

The chart displays empirical P10 and P90. Aggregate bands use quantiles of path totals. Coverage measures the fraction of observed holdout SKU-days inside inclusive bounds around the unscaled test forecast. Reusing validation folds for selection and residual estimation can give optimistic intervals. Coverage is measured, with no calibration guarantee.

## Inventory model

A planner places at most one order per SKU before day 1. Lead time $L_i$ means that $L_i$ full days elapse before delivery at the start of day $L_i+1$. Unmet demand is lost immediately. There are no returns, backorders, initial pipeline orders, substitutions, salvage payments or end-of-cycle replenishments.

A supplied stock snapshot applies only to forward planning. Otherwise illustrative stock is the last 28-day mean times a deterministic number of coverage days rounded up. The demo deliberately spans critical, low, healthy and excess coverage. The same generator supplies pre-test terms for historical replay. Default prices, coverage, case packs, three supplier groups and 3–7 day lead times are explicit in [inventory.py](../optiflow/inventory.py). They are illustrative even on real sales.

### Reference controls

Let $\mu_i$ denote average daily forecast demand and $\sigma_i$ the population standard deviation of validation residuals, both adjusted for the demand multiplier. Let $z_\alpha$ be the standard normal quantile, $K$ the order fee, $p_i$ the unit price and $h$ the annual carrying rate.

$$
SS_i=\lceil z_\alpha \sigma_i\sqrt{L_i}\rceil,\quad
ROP_i=\lceil L_i\mu_i+z_\alpha\sigma_i\sqrt{L_i}\rceil,\quad
EOQ_i=\left\lceil\sqrt{\frac{2(365\mu_i)K}{hp_i}}\right\rceil.
$$

The safety stock calculation assumes independent daily errors. A service quantile changes the reorder rule and risk labels. It does not impose a fill-rate constraint on the optimizer. Critical means stock is below forecast demand before receipt. Low stock means remaining items at or below ROP. Excess means remaining items above full-cycle demand. All others are healthy. Coverage divides opening stock by daily forecast and is undefined at zero.

### Sample-average mixed-integer program

For each SKU $i$, enumerate $Q_i$ containing zero and every case multiple between its minimum and maximum. For candidate $q$, scenario $s$ and day $t$, begin with $I_{is0}$ equal to opening stock and use

$$
A_{ist}=I_{is,t-1}+q\mathbf{1}_{t=L_i+1},\quad
I_{ist}=\max(0,A_{ist}-D_{ist}),\quad
U_{ist}=\max(0,D_{ist}-A_{ist}).
$$

The candidate cost includes holding on closing stock, a fixed fee if ordered and penalty $b$ per unmet unit.

$$
c_{iq}=K\mathbf{1}_{q>0}+\frac{1}{S}\sum_{s=1}^{S}\sum_{t=1}^{28}
\left(\frac{hp_i}{365} I_{ist}+bU_{ist}\right).
$$

Binary variables $x_{iq}$ select one candidate and $u_i$ denotes the selected quantity.

$$
\min_x \sum_i\sum_{q\in Q_i} c_{iq} x_{iq}
\quad\text{with}\quad
\sum_{q\in Q_i}x_{iq}=1,\quad u_i=\sum_{q\in Q_i}q x_{iq}.
$$

$$
\sum_i p_i u_i\le B,\qquad
\sum_i (I_{i0}+u_i)\le C,\qquad
\sum_{i:\,g(i)=g}u_i\le M\quad\forall g.
$$

Here $B$ is purchase budget, $C$ warehouse capacity in equivalent units, $g(i)$ the supplier and $M$ a common cap applied separately to each supplier. Purchase spend consumes budget. The cost objective excludes acquisition spend and revenue. This study measures inventory policy costs, so comparisons are sensitive to the assumed lost-sale charge. The capacity rule conservatively reserves all receipts before any sales, regardless of delivery time. Both the historical and current opening inventories must fit.

The cost kernel uses cumulative sales before and after the receipt to evaluate options in parallel. SciPy MILP delegates to HiGHS with a relative gap tolerance of 0.0001 and a 15-second limit per solve. Unsuccessful solves surface errors. The application validates selected options and resource use. Small instances are independently checked against a brute-force enumeration using the daily simulator.

### Comparators and outcomes

* **Order up to** targets the previous 28 days of sales multiplied by the scenario factor, less opening stock and floored at zero.
* **Reorder + EOQ** requests one EOQ if opening stock is at or below ROP, otherwise zero.

Both baselines choose the nearest feasible option in sorted SKU order, taking the smaller quantity on ties and deducting shared resources after every SKU. Allocation order can disadvantage later SKUs. EOQ is usually associated with repeated orders and is a weak comparator in this single-decision setting. Repeated review would require a different experiment.

The simulator separately tracks each day's receipts, sales, closing stock, lost units and costs. Fill rate is total units sold divided by total requested across paths, set to 100% for zero demand. Stockout rate counts SKU-days with positive lost sales across paths. Turnover divides expected units sold by expected mean closing units over one 28-day cycle, returning null at zero mean stock. Cost P90 is a path percentile. Historical replay has one path. Scaling a scenario changes planning inputs while recorded test sales stay fixed.

Sensitivity reoptimizes one change at a time, using budget ±20%, lead time +2 days and demand +10%. Inputs clamp to the valid scenario range. JSON records the actual applied config. The historical replay uses the user scenario and the forward simulation uses the same settings unless varied.

## Serving decisions

* React and FastAPI share an origin. Vite builds static assets in a Node stage. Python serves the bundle and JSON endpoints. Only the app port binds to localhost.
* PostgreSQL holds immutable JSONB run snapshots keyed by a digest of the cleaned panel, masks, names, current terms, analysis source and settings. GET retrieves a run without fitting. An in-process lock serializes calculations and the API caches prepared datasets. Restart on input changes. SQLite supports local development with no database daemon.
* A run contains demand history and per-SKU decisions. This local application has no user authentication, tenant isolation, retention policy or purchasing integration. Keep it private. A public service would require access controls, durable jobs and a data retention design.
* Inputs are capped at 100 SKUs to bound interactive solves. Large catalogs need partitioning or an alternative formulation that coordinates shared limits across partitions. One store's first rows cannot establish performance across stores or categories.
