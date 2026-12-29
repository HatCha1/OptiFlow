# OptiFlow

**Demand forecasting and constrained inventory planning for retail.** OptiFlow turns daily SKU sales into a 28-day purchase plan. Compare four forecasting methods, inspect shortage risk and test how a different budget, lead time or demand assumption changes the orders.

[Quick start](#quick-start) · [Benchmark evidence](#benchmark-evidence) · [Mathematics and assumptions](docs/methods.md) · [Import sales and inventory](data/README.md) · [Mobile view](docs/mobile.png)

![OptiFlow dashboard with the synthetic demo, daily forecast, simulated service level and purchase quantities](docs/overview.png)

## Quick start

Install Docker with Compose v2 and run from the repository root.

```sh
docker compose up -d --build --wait
```

Open [OptiFlow](http://127.0.0.1:8080) or [FastAPI documentation](http://127.0.0.1:8080/docs). The first request trains the models. The seeded **Synthetic demo** works without retail files. The database runs on the private Compose network. The dashboard is intended for local use and uses a development password by default.

1. Choose **Demand forecast** and select a product to inspect its sales and uncertainty band.
2. Open **Inventory** and select an item to inspect stock, lead time, safety stock and supplier terms.
3. In **Adjust scenario**, change the purchase budget to $17,500. Run it and inspect the limits in **Purchasing**. The URL points to the saved result.
4. Compare the simulated policies in **Simulations**. Switch to **Historical replay** to use the last 28 days of observed sales.
5. Use **Export CSV** for the inventory plan, demand history and forecasts, model scores or simulated outcomes. No orders are transmitted.

Stop with `docker compose down`. PostgreSQL keeps runs in the named volume. Do not publish a database containing private sales.

### Enable real M5 sales

With Python 3.12 or 3.13, run the following from the root. The download script uses only the standard library.

```sh
python scripts/fetch_m5.py
docker compose restart app
```

Choose **Dataset → M5 retail sales** in the sidebar. The script uses the [archive referenced by Nixtla](https://github.com/Nixtla/datasetsforecast/blob/main/datasetsforecast/m5.py), verifies its SHA-256 and extracts only the evaluation training table and calendar. Alternatively supply the [competition files](https://github.com/Mcompetitions/M5-methods) locally. Raw sales are excluded from Git and Docker images. Review applicable dataset terms before redistribution.

The included experiment selects the first 12 CA_1 series in file order, HOBBIES_1_001 through HOBBIES_1_012. Change `OPTIFLOW_STORE` or `OPTIFLOW_LIMIT` in `.env` and recreate the app to study another slice. [Input formats and examples](data/README.md) cover long-format sales and optional stock, price, lead time, pack and supplier constraints.

## Benchmark evidence

The reports are outputs from the executable pipeline. [Synthetic demo JSON](reports/demo.json) and [M5 sample JSON](reports/m5.json) include per-fold scores, scenario parameters, item decisions, cost components, daily trajectories, sensitivity runs and timings.

### Forecast accuracy

Three rolling 28-day validation windows each follow a 168-day fit. The smallest pooled validation MAE selects a single method per panel. The final 28 days remain held out until scoring. Both runs have 1,008 validation and 336 test SKU-days.

| Data | Model | Validation MAE | Test MAE | Test RMSE | Test WAPE |
|---|---|---:|---:|---:|---:|
| M5 · CA_1 | Seasonal naive | 1.596 | 1.824 | 5.463 | 114.58% |
| M5 · CA_1 | **Moving average** | **1.373** | **1.398** | **3.765** | **87.77%** |
| M5 · CA_1 | Exponential smoothing | 1.375 | 1.447 | 4.180 | 90.88% |
| M5 · CA_1 | Gradient boosting | 1.470 | 1.537 | 4.023 | 96.50% |
| Synthetic | Seasonal naive | 6.684 | 7.217 | 9.496 | 26.42% |
| Synthetic | Moving average | 6.426 | 6.300 | 8.355 | 23.06% |
| Synthetic | Exponential smoothing | 6.605 | 6.771 | 8.573 | 24.78% |
| Synthetic | **Gradient boosting** | **5.281** | **5.304** | **6.939** | **19.42%** |

The moving average won on the M5 slice, where 14,942 of 23,292 records were zero. Its 87.77% WAPE leaves substantial error. The nominal 80% interval covered **72.02%** of held-out M5 observations and **78.57%** on synthetic demand. These numbers describe two small panels. They do not establish full M5 leaderboard performance or reliable calibration.

<details>
<summary>View the M5 validation and test dashboard</summary>

![M5 model comparison and rolling validation windows](docs/m5.png)

</details>

### Inventory results

**All inventory outcomes are simulated.** M5 supplies actual recorded sales. Opening stock, supplier contracts, prices and cost parameters in these benchmarks are illustrative. Sales can understate demand when items are unavailable.

The default scenario allows $29,000 of purchases, 12,000 units of storage and 3,500 units from each supplier. It charges $18 per SKU ordered, 28% annual holding and $6 per unmet unit. Operating cost excludes purchase spend. Both baselines face the same case, budget, storage, supplier and lead-time restrictions.

| Demand experiment | Policy | Operating cost | Fill rate | Stockout rate | Cycle turnover | Purchase spend |
|---|---|---:|---:|---:|---:|---:|
| M5 historical replay | Optimized | $276.58 | 97.20% | 1.19% | 1.84× | $2,776 |
| M5 historical replay | Order up to | $853.28 | 78.13% | 7.44% | 2.74× | $1,726 |
| M5 historical replay | Reorder + EOQ | $461.41 | 90.65% | 6.25% | 1.35× | $3,322 |
| Synthetic forward paths | Optimized | $4,407.07 | 93.85% | 6.79% | 2.56× | $28,993 |
| Synthetic forward paths | Order up to | $5,864.65 | 91.39% | 10.60% | 2.61× | $28,997 |
| Synthetic forward paths | Reorder + EOQ | $20,673.99 | 65.97% | 39.44% | 3.16× | $12,412 |

The M5 replay covers April 25 through May 22, 2016. The optimized policy spent $1,050 more on purchasing than the order-up-to rule and lost fewer sales under the assumed penalties. It had lower inventory turnover. A single replay does not estimate realized business savings.

In the synthetic forward run, the solver chose **4,927 units** across 10 SKUs with a 128-path objective of **$4,425.62**. The independent 512-path evaluation averaged **$4,407.07**. Reducing the budget by 20% raised simulated cost to $7,844.59 and reduced fill to 87.98%. Two extra lead days yielded $4,930.72 and 92.93% fill. Each variant was reoptimized using matched random draws.

![Policy comparison, inventory trajectory and simulated cost breakdown](docs/simulation.png)

## Architecture

```mermaid
flowchart LR
    A["M5 / daily CSV / demo"] --> B["Validate and align days"]
    B --> C["Rolling forecast evaluation"]
    C --> D["Forecast and bootstrap residuals"]
    D --> E["SciPy MILP"]
    D --> F["Baseline rules"]
    G["Stock and supplier terms"] --> E
    G --> F
    E --> H["Daily inventory simulation"]
    F --> H
    H --> I["FastAPI"]
    I <--> J[("PostgreSQL runs")]
    I <--> K["React dashboard"]
    K --> L["CSV exports"]
```

```mermaid
sequenceDiagram
    participant P as Planner
    participant A as FastAPI
    participant M as Planning engine
    participant DB as PostgreSQL
    P->>A: Request a dataset and scenario
    A->>M: Prepare or reuse forecasts
    A->>DB: Look up inputs and settings digest
    alt New run
        A->>M: Optimize, replay and stress test
        M-->>A: Decisions and simulated metrics
        A->>DB: Persist immutable JSONB snapshot
    else Saved run
        DB-->>A: Return snapshot
    end
    A-->>P: Dashboard data and run ID
```

The optimizer enumerates feasible case quantities and selects one per SKU through a multiple-choice mixed-integer program. A separate simulator verifies inventory balances day by day. The [technical guide](docs/methods.md) explains equations, feature timing, uncertainty, the conservative capacity rule and tradeoffs. The design supports one purchase decision per SKU over a 28-day cycle and up to 100 SKUs per run. It does not model continuous replenishment.

| Module | Responsibility |
|---|---|
| [data.py](optiflow/data.py) | Input validation, cleaning, observation masks, EDA and seeded demo |
| [forecast.py](optiflow/forecast.py) | Lag features, chronological evaluation, residual paths |
| [inventory.py](optiflow/inventory.py) | Inventory controls, supplier terms, baselines and constrained allocation |
| [simulation.py](optiflow/simulation.py) | Daily accounting, uncertainty coverage and sensitivity |
| [api.py](optiflow/api.py) | Scenario validation, persistence and HTTP endpoints |
| [web/src](web/src) | React views, SVG charts, filters and local CSV creation |

## Reproduce the results

The CLI runs without a web server. Use Python 3.12 or 3.13. On Windows PowerShell replace the activation line with `.\.venv\Scripts\Activate.ps1`, or invoke `.venv\Scripts\python.exe` directly. Use `npm.cmd` if PowerShell restricts script execution.

```sh
python -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements-dev.txt
python scripts/fetch_m5.py
python -m optiflow.benchmark --output .cache/demo.json
python -m optiflow.benchmark --source data/m5 --store CA_1 --limit 12 --output .cache/m5.json
python scripts/compare.py reports/demo.json .cache/demo.json
python scripts/compare.py reports/m5.json .cache/m5.json
```

The checked-in runs used Windows AMD64 and Python 3.13.9. Elapsed times in seconds cover data loading through analysis, excluding Python imports and report writing. These are single runs, so hardware and workload will affect timings.

| Run | Load | Forecast | Plan and simulate | Total |
|---|---:|---:|---:|---:|
| Demo | 0.019 | 0.962 | 0.927 | 1.907 |
| M5 slice | 0.076 | 0.751 | 0.424 | 1.251 |

A Linux Docker rerun with Python 3.12 matched both JSON reports within absolute and relative tolerances of 0.000001, excluding the machine and timing block. Seeds are 42 for demo generation and boosting, 73 for optimization paths and 101 for evaluation. Use a clean dataset directory without a custom inventory snapshot for the reference comparison.

### Development and verification

```sh
python -m pytest -q
ruff check optiflow tests scripts
ruff format --check optiflow tests scripts
npm --prefix web ci
npm --prefix web run build
python -m uvicorn optiflow.api:app --reload
```

The last command serves the built UI at [localhost:8000](http://127.0.0.1:8000). For live edits run `npm --prefix web run dev` in another terminal. Vite proxies the API to port 8000. The standalone server uses local SQLite unless `DATABASE_URL` is set to a `postgresql+psycopg://` connection string. Compose uses PostgreSQL 17. Node 24 is used for frontend development.

With the default Compose stack running, run `npm --prefix web test` with Chrome installed. To refresh screenshots, set `SCREENSHOTS=1` and enable M5 first. [GitHub Actions](.github/workflows/ci.yml) installs Chromium, runs lint and formatting checks, tests on SQLite and PostgreSQL, compares the demo report, builds the containers and tests desktop and mobile workflows. It does not require downloading M5.

The API exposes `GET /api/health`, `POST /api/plan?dataset=demo` with an optional set of overrides in a JSON object such as `{"budget":17500}`, and `GET /api/runs/{id}`. Available dataset keys come from the health response. The browser stores the run ID in the URL. Reuse the link on the same deployment to retrieve that snapshot.
