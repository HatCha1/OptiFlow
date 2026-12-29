"""Day-by-day lost-sales simulator independent of the optimizer cost kernel."""

from datetime import timedelta
import numpy as np
from .inventory import Scenario, catalog, optimize, controls, baseline
from .forecast import paths, H


def simulate(demand, items, q, c):
    stock = np.tile([i.stock for i in items], (len(demand), 1)).astype(float)
    lead = np.array([i.lead for i in items])
    price = np.array([i.price for i in items])
    lost = np.zeros(len(demand))
    holding = 0
    stockouts = 0
    levels = []
    daily_service = []
    daily_cost = []
    for day, sales in enumerate(demand.transpose(1, 0, 2)):
        stock += q * (lead == day)
        short = (sales - stock).clip(0)
        lost += short.sum(1)
        stockouts += np.count_nonzero(short > 1e-8)
        stock = (stock - sales).clip(0)
        carrying = (stock * price * c.holding / 365).sum(1)
        holding += carrying
        daily_service.append(
            float(100 * (1 - short.sum() / sales.sum())) if sales.sum() else 100.0
        )
        daily_cost.append(float(carrying.mean() + short.sum(1).mean() * c.penalty))
        levels.append(stock.sum(1).mean())
    ordering = np.count_nonzero(q) * c.order_fee
    daily_cost[0] += float(ordering)
    cost = holding + ordering + lost * c.penalty
    volume = demand.sum((1, 2)).mean()
    avg = np.mean(levels)
    return dict(
        cost=float(cost.mean()),
        holding=float(holding.mean()),
        ordering=float(ordering),
        stockout_cost=float(lost.mean() * c.penalty),
        lost=float(lost.mean()),
        service=float(100 * (1 - lost.mean() / volume)) if volume else 100.0,
        stockout_rate=100 * stockouts / demand.size,
        turnover=float((volume - lost.mean()) / avg) if avg else None,
        average_stock=float(avg),
        levels=np.round(levels, 2).tolist(),
        daily_service=daily_service,
        daily_cost=daily_cost,
        p90=float(np.quantile(cost, 0.9)),
        spend=float(price @ q),
        units=int(sum(q)),
    )


def plan(history, point, errors, c, actual=None, snapshot=None):
    items = catalog(history, c, snapshot)
    forecast = point * c.demand_factor
    training = paths(point, errors, 73) * c.demand_factor
    q, objective = optimize(training, items, c)
    settings = [
        controls(i, mean, sd, c)
        for i, mean, sd in zip(
            items, forecast.mean(0), np.nanstd(errors, axis=0) * c.demand_factor
        )
    ]
    rules = [
        s["eoq"] if i.stock <= s["reorder"] else 0 for s, i in zip(settings, items)
    ]
    target = (
        history[-H:].mean(0) * H * c.demand_factor - [i.stock for i in items]
    ).clip(0)
    policies = {
        "Optimized": q,
        "Order up to": baseline(items, target, c),
        "Reorder + EOQ": baseline(items, rules, c),
    }
    evaluation = (
        actual[None]
        if actual is not None
        else paths(point, errors, 101, 512) * c.demand_factor
    )
    outcomes = {key: simulate(evaluation, items, v, c) for key, v in policies.items()}
    rows = []
    for j, (i, s) in enumerate(zip(items, settings)):
        cover = i.stock / forecast[:, j].mean() if forecast[:, j].mean() else None
        status = (
            "Critical"
            if i.stock < forecast[: i.lead, j].sum()
            else "Low stock"
            if i.stock <= s["reorder"]
            else "Excess"
            if i.stock > forecast[:, j].sum()
            else "Healthy"
        )
        rows.append(
            dict(
                **vars(i),
                **s,
                cover=float(cover) if cover is not None else None,
                status=status,
                order=int(q[j]),
                spend=float(q[j] * i.price),
                forecast=float(forecast[:, j].sum()),
            )
        )
    return dict(items=rows, objective=objective, outcomes=outcomes)


def analyze(panel, fc, c, snapshot=None):
    y = panel.values.to_numpy()
    future = plan(y, fc.future, fc.errors, c, snapshot=snapshot)
    # Current stock cannot be used to initialize the test period.
    historical = plan(y[:-H], fc.test, fc.errors, c, y[-H:])
    sensitivity = []
    for label, change in [
        ("Budget −20%", {"budget": round(c.budget * 0.8)}),
        ("Current plan", {}),
        ("Budget +20%", {"budget": min(1_000_000_000, round(c.budget * 1.2))}),
        ("Lead time +2 days", {"lead_shift": min(14, c.lead_shift + 2)}),
        ("Demand +10%", {"demand_factor": min(2, c.demand_factor * 1.1)}),
    ]:
        variant = Scenario(**(c.model_dump() | change))
        result = (
            plan(y, fc.future, fc.errors, variant, snapshot=snapshot)
            if change
            else future
        )
        sensitivity.append(
            dict(
                label=label,
                config=variant.model_dump(),
                **result["outcomes"]["Optimized"],
            )
        )
    simulated = paths(fc.future, fc.errors, 101, 512) * c.demand_factor
    timeline = []
    for day, date in enumerate(panel.values.index):
        timeline.append(
            dict(
                date=str(date.date()),
                actual=y[day].tolist(),
                imputed=(~panel.observed[day]).tolist(),
            )
        )
    lower, upper = np.quantile(paths(fc.test, fc.errors, 101, 512), [0.1, 0.9], axis=0)
    covered = (y[-H:] >= lower) & (y[-H:] <= upper)
    for t in range(H):
        samples = simulated[:, t, :]
        lo, hi = np.quantile(
            np.column_stack([samples.sum(1), samples]), [0.1, 0.9], axis=0
        )
        timeline.append(
            dict(
                date=str((panel.values.index[-1] + timedelta(days=t + 1)).date()),
                forecast=(fc.future[t] * c.demand_factor).tolist(),
                low=lo.tolist(),
                high=hi.tolist(),
            )
        )
    return dict(
        config=c.model_dump(),
        profile=panel.profile(),
        selected=fc.selected,
        scores=fc.scores,
        folds=fc.folds,
        timeline=timeline,
        plan=future,
        history=historical,
        sensitivity=sensitivity,
        simulated=True,
        inventory_source="Imported snapshot" if snapshot else "Illustrative terms",
        test_coverage=float(100 * covered[panel.observed[-H:]].mean()),
        horizon=H,
        test_imputed=int((~panel.observed[-H:]).sum()),
    )
