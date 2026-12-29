"""One order opportunity per SKU over a 28-day replenishment cycle."""

from dataclasses import dataclass, replace
import csv
from pathlib import Path
from math import isfinite
from statistics import NormalDist
import numpy as np
from scipy.optimize import milp, Bounds, LinearConstraint
from scipy.sparse import csr_matrix
from pydantic import BaseModel, ConfigDict, Field


class Scenario(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True, allow_inf_nan=False)
    lead_shift: int = Field(0, ge=-2, le=14)
    demand_factor: float = Field(1, ge=0.5, le=2)
    penalty: float = Field(6, ge=0.1, le=100)
    holding: float = Field(0.28, ge=0.01, le=2)
    order_fee: float = Field(18, ge=0, le=500)
    service: float = Field(0.95, ge=0.5, le=0.999)
    supplier_limit: int = Field(3500, ge=0, le=10_000_000)

    budget: int = Field(29000, ge=0, le=1_000_000_000)
    capacity: int = Field(12000, ge=1, le=100_000_000)


@dataclass(frozen=True)
class Item:
    stock: int
    price: float
    lead: int
    pack: int
    minimum: int
    maximum: int
    supplier: int


def read_terms(source, skus):
    """Optional snapshot for the current plan. Supplier numbers are one-based in CSV."""
    if source == "demo":
        return None
    path = Path(source)
    path = (
        path / "inventory.csv" if path.is_dir() else path.with_suffix(".inventory.csv")
    )
    if not path.is_file():
        return None
    rows = {}
    with path.open(encoding="utf-8-sig", newline="") as f:
        reader = csv.DictReader(f)
        for row in reader:
            try:
                sku = row["sku"].strip()
                if not sku or sku in rows:
                    raise ValueError
                item = Item(
                    int(row["stock"]),
                    float(row["price"]),
                    int(row["lead"]),
                    int(row["pack"]),
                    int(row["minimum"]),
                    int(row["maximum"]),
                    int(row["supplier"]) - 1,
                )
                if (
                    item.stock < 0
                    or not isfinite(item.price)
                    or not 0 < item.price <= 1e6
                    or not 1 <= item.lead <= 27
                    or not 1 <= item.pack <= item.minimum <= item.maximum <= 10**7
                    or item.minimum % item.pack
                    or item.maximum % item.pack
                    or item.supplier < 0
                    or (item.maximum - item.minimum) // item.pack >= 500
                ):
                    raise ValueError
            except (ValueError, KeyError, TypeError, AttributeError) as exc:
                raise ValueError(
                    f"Invalid inventory snapshot at line {reader.line_num}. Check SKU, price, lead time and order bounds."
                ) from exc
            rows[sku] = item
    if not set(skus) <= rows.keys():
        raise ValueError("Inventory snapshot must include every selected SKU.")
    return [rows[k] for k in skus]


def catalog(history, config, snapshot=None):
    """Illustrative terms even for historical sales. Opening stock uses past sales only."""
    if snapshot is not None:
        return [
            replace(i, lead=max(1, min(i.lead + config.lead_shift, 27)))
            for i in snapshot
        ]
    coverage = [4, 5, 13, 31, 5, 15, 24, 6, 3, 18, 7, 32]
    terms = []
    for i, rate in enumerate(history[-28:].mean(0)):
        pack = max(1, int(np.ceil(rate * 0.45)))
        stock = int(np.ceil(rate * coverage[i % 12]))
        terms.append(
            Item(
                stock,
                [7, 4, 3, 12, 5, 8, 9, 6, 10, 5, 4, 11][i % 12],
                3 + i % 5 + config.lead_shift,
                pack,
                2 * pack,
                80 * pack,
                i % 3,
            )
        )
    return terms


def controls(item, mean, sigma, c):
    buffer = NormalDist().inv_cdf(c.service) * sigma * np.sqrt(item.lead)
    return dict(
        safety=int(np.ceil(buffer)),
        reorder=int(np.ceil(mean * item.lead + buffer)),
        eoq=int(
            np.ceil(np.sqrt(2 * 365 * mean * c.order_fee / (item.price * c.holding)))
        ),
    )


def options(item):
    return np.r_[0, np.arange(item.minimum, item.maximum + 1, item.pack)]


def expected_cost(demand, item, orders, c):
    """Vectorized sample averages for every permissible order size."""
    cumulative = demand.cumsum(1)
    before = cumulative[:, : item.lead]
    pre_hold = np.maximum(item.stock - before, 0).sum(1)
    remaining = (item.stock - before[:, -1]).clip(0)
    pre_loss = (before[:, -1] - item.stock).clip(0)
    after = cumulative[:, item.lead :] - before[:, [-1]] - remaining[:, None]
    balance = orders[:, None, None] - after
    stock_days = pre_hold.mean() + np.maximum(balance, 0).sum(2).mean(1)
    lost = pre_loss.mean() + np.maximum(-balance[:, :, -1], 0).mean(1)
    return (
        stock_days * (item.price * c.holding / 365)
        + lost * c.penalty
        + (orders > 0) * c.order_fee
    )


def resources(items, c):
    space = c.capacity - sum(i.stock for i in items)
    if space < 0:
        raise ValueError(
            f"Capacity below opening inventory. Set at least {c.capacity - space} units."
        )
    suppliers = sorted({i.supplier for i in items})
    rates = np.array(
        [[i.price, 1, *[int(i.supplier == s) for s in suppliers]] for i in items]
    ).T
    return rates, np.array(
        [c.budget, space, *[c.supplier_limit for _ in suppliers]], float
    )


def optimize(demand, items, c):
    rates, limits = resources(items, c)
    grid = [options(i) for i in items]
    costs = np.concatenate(
        [expected_cost(demand[:, :, j], i, grid[j], c) for j, i in enumerate(items)]
    )
    sku = np.repeat(np.arange(len(items)), [len(g) for g in grid])
    quantities = np.concatenate(grid)
    # Exactly one option per SKU, including the zero-order choice.
    choices = csr_matrix(
        (np.ones(len(sku)), (sku, np.arange(len(sku)))), shape=(len(items), len(sku))
    )
    constraints = [
        LinearConstraint(choices, 1, 1),
        LinearConstraint(csr_matrix(rates[:, sku] * quantities), -np.inf, limits),
    ]
    result = milp(
        costs,
        integrality=1,
        bounds=Bounds(0, 1),
        constraints=constraints,
        options={"time_limit": 15, "mip_rel_gap": 0.0001},
    )
    if not result.success:
        raise RuntimeError(f"Allocation solver failed: {result.message}")
    q = np.asarray(choices @ (quantities * np.rint(result.x))).astype(int)
    if np.any(rates @ q > limits + 1e-7) or any(v not in g for v, g in zip(q, grid)):
        raise RuntimeError("Solver returned an infeasible allocation")
    return q, float(result.fun)


def baseline(items, targets, c):
    """Greedy by SKU, always round down if resources are exhausted."""
    rates, left = resources(items, c)
    chosen = []
    for j, (i, target) in enumerate(zip(items, targets)):
        quantities = options(i)
        feasible = quantities[(rates[:, [j]] * quantities <= left[:, None]).all(0)]
        q = int(feasible[np.argmin(abs(feasible - target))])
        left -= rates[:, j] * q
        chosen.append(q)
    return np.array(chosen)
