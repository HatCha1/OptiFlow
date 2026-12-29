"""Daily SKU panels. Missing records are unknown, explicit zeroes are sales observations."""

from dataclasses import dataclass
from pathlib import Path
import csv
import re
import numpy as np
import pandas as pd

PRODUCTS = [
    "House Blend Coffee",
    "Organic Oat Milk",
    "Sparkling Water",
    "Matcha Powder",
    "Sea Salt Chips",
    "Cold Brew Coffee",
    "Almond Butter",
    "Granola Clusters",
    "Jasmine Green Tea",
    "Dark Chocolate",
    "Coconut Water",
    "Wildflower Honey",
]


@dataclass
class Panel:
    source: str
    values: pd.DataFrame
    observed: np.ndarray
    names: list[str]

    def profile(self):
        frame = self.values
        raw = frame.where(self.observed)
        return dict(
            source=self.source,
            days=len(frame),
            skus=len(frame.columns),
            start=str(frame.index[0].date()),
            end=str(frame.index[-1].date()),
            missing=int((~self.observed).sum()),
            observed=int(self.observed.sum()),
            zeros=int((raw == 0).sum().sum()),
            weekday=[
                None if pd.isna(v) else round(v, 3)
                for v in raw.groupby(frame.index.weekday).mean().mean(axis=1)
            ],
            items=[
                dict(
                    sku=k,
                    name=self.names[i],
                    mean=float(s.mean()),
                    sd=float(s.std(ddof=0)),
                    zero_days=int((s == 0).sum()),
                    missing=int(s.isna().sum()),
                )
                for i, (k, s) in enumerate(raw.items())
            ],
        )


def clean(rows: pd.DataFrame, source="Retail CSV", names=None):
    required = ["date", "sku", "demand"]
    if rows.empty or not set(required) <= set(rows):
        raise ValueError(
            "Expected daily date, sku, demand columns and at least one record."
        )
    df = rows[required].copy()
    df["sku"] = df.sku.astype("string").str.strip()
    df["date"] = pd.to_datetime(df.date, format="%Y-%m-%d", errors="raise")
    if df.sku.isna().any() or (df.sku == "").any() or df.date.isna().any():
        raise ValueError("Missing SKU or date.")
    if df.sku.nunique() > 100:
        raise ValueError("Select at most 100 SKUs for one planning run.")
    if df.duplicated(["sku", "date"]).any():
        raise ValueError(
            "Duplicate SKU-day. Aggregate transactions to daily units first."
        )
    df["demand"] = pd.to_numeric(df.demand, errors="raise")
    if not df.demand.dropna().between(0, 1_000_000).all():
        raise ValueError(
            "Demand must be finite, nonnegative and at most one million per day."
        )
    data = df.pivot(index="date", columns="sku", values="demand").astype(float)
    data = data.reindex(pd.date_range(data.index.min(), data.index.max()))
    if data.count().min() == 0:
        raise ValueError("Each SKU needs observed demand.")
    # No backwards fills. Preserve a separate mask so imputed labels never enter scores.
    filled = data.ffill().fillna(0)
    return Panel(
        source, filled, data.notna().to_numpy(), [(names or {}).get(k, k) for k in data]
    )


def demo(seed=42):
    rng = np.random.default_rng(seed)
    dates = pd.date_range(end="2026-09-30", periods=420)
    t = np.arange(len(dates))
    weekly = np.array([0.85, 0.94, 1.02, 0.91, 1.19, 1.38, 0.8])[dates.weekday]
    common = (
        1 + 0.12 * np.sin(t / 6) + 0.07 * np.cos(t / 13) + rng.normal(0, 0.048, len(t))
    )
    names = {}
    parts = []
    for i, name in enumerate(PRODUCTS):
        sku = f"SKU-{1001 + i}"
        names[sku] = name
        promo = 1 + 0.38 * ((t + 5 * i) % 43 < 4)
        rate = (12 + i % 5 * 4) * (1 + 0.0009 * t) * weekly * common * promo
        parts.append(pd.DataFrame(dict(date=dates, sku=sku, demand=rng.poisson(rate))))
    return clean(pd.concat(parts), "Synthetic demo", names)


def m5(folder, store="CA_1", limit=12):
    """Read only the requested item/store slice, without melting all 30k rows."""
    root = Path(folder)
    sales = next(
        (
            p
            for p in (
                root / n
                for n in (
                    "sales_train_evaluation.csv",
                    "sales_train_validation.csv",
                    "sales_train.csv",
                )
            )
            if p.is_file()
        ),
        None,
    )
    if not sales:
        raise ValueError("M5 sales_train file missing.")
    calendar = pd.read_csv(root / "calendar.csv")
    if "date" not in calendar:
        raise ValueError("Missing calendar date.")
    if "d" not in calendar:
        # Nixtla's archive omits the key and starts with day 1.
        expected = pd.date_range("2011-01-29", periods=len(calendar))
        if not expected.equals(pd.DatetimeIndex(calendar["date"])):
            raise ValueError("Unkeyed M5 calendar must be contiguous from 2011-01-29.")
        calendar["d"] = [f"d_{i + 1}" for i in range(len(calendar))]
    calendar = calendar.set_index("d", verify_integrity=True)
    parts = []
    names = {}
    with sales.open(encoding="utf-8-sig", newline="") as f:
        reader = csv.DictReader(f)
        columns = reader.fieldnames or []
        days = sorted(
            (d for d in columns if re.fullmatch(r"d_\d+", d)), key=lambda d: int(d[2:])
        )
        if (
            not days
            or len(set(columns)) != len(columns)
            or not {"item_id", "store_id"} <= set(columns)
            or not set(days) <= set(calendar.index)
        ):
            raise ValueError("Invalid sales columns or missing calendar mapping.")
        dates = calendar.loc[days, "date"].values
        for row in reader:
            if row["store_id"] != store:
                continue
            if not row["item_id"] or None in row or None in row.values():
                raise ValueError("Malformed sales row.")
            sku = f"{row['item_id']}_{store}"
            names[sku] = row["item_id"]
            parts.append(
                pd.DataFrame(dict(date=dates, sku=sku, demand=[row[d] for d in days]))
            )
            if len(parts) == limit:
                break
    if not parts:
        raise ValueError("No matching M5 store.")
    return clean(pd.concat(parts), f"M5 · {store}", names)


def load(source="demo", store="CA_1", limit=12):
    if not 1 <= limit <= 100:
        raise ValueError("Select 1 to 100 M5 series.")
    if source == "demo":
        return demo()
    if Path(source).is_dir():
        return m5(source, store, limit)
    return clean(pd.read_csv(source, dtype={"sku": str}))
