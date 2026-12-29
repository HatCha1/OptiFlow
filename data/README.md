# Local inputs

Run `python scripts/fetch_m5.py` from the project root for the M5 sample. Restart the app to refresh the dataset menu. The fetcher verifies the archive and extracts only the sales and calendar tables. Alternatively put your own files here. Git ignores data files in this directory.

## Retail panel

Use ISO dates, a stable SKU identifier and nonnegative daily demand. Place the following columns in `data/sales.csv`. Supply at least 280 calendar days of data and at most 100 SKUs per run. Aggregate transactions before importing. Blank demand denotes an unknown observation. Use 0 for known zero demand.

```csv
date,sku,demand
2025-01-01,COFFEE-1,12
2025-01-02,COFFEE-1,0
2025-01-03,COFFEE-1,9
```

For Compose, put `OPTIFLOW_SOURCE=data/sales.csv` in a root `.env` file and run `docker compose up -d --force-recreate app`. For the CLI, use `python -m optiflow.benchmark --source data/sales.csv --output .cache/retail.json`. The UI retains the demo as a separate dataset.

## Optional current inventory

Place `sales.inventory.csv` next to `sales.csv`, or `inventory.csv` inside your M5 folder. Every selected SKU needs one row. M5 keys combine item and store, for example `HOBBIES_1_001_CA_1`. The following example only illustrates the schema.

```csv
sku,stock,price,lead,pack,minimum,maximum,supplier
COFFEE-1,72,4.50,4,6,12,300,1
```

Use integer stock units, a positive dollar price per unit, a lead time of 1–27 days, a positive case size, positive minimum and maximum order quantities divisible by that size and a positive integer supplier number. At most 500 positive options per SKU. Lead adjustments clamp to 1–27 days. Order limits can be equal. Without a file, OptiFlow generates illustrative terms. Historical replay always derives opening inventory and terms from the pre-test period, independent of today's snapshot.

The current plan and historical replay both reserve space for opening inventory. Set `OPTIFLOW_CAPACITY=50000` or another appropriate limit in `.env` if either inventory exceeds 12,000 units. Limits and costs can subsequently be adjusted in the scenario form. Restart the API after changing input files.

## M5 variants

Supply `calendar.csv` and one of `sales_train_evaluation.csv`, `sales_train_validation.csv` or `sales_train.csv`, in that precedence order. Keyed calendars use `d` and `date`. Unkeyed calendars must start on 2011-01-29 and be contiguous. Set `OPTIFLOW_STORE` and `OPTIFLOW_LIMIT` to change the store and first N rows in file order. For example set `OPTIFLOW_SOURCE=data/m5` to open M5 first. The standard sample uses CA_1 and N = 12.
