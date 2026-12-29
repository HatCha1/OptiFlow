from itertools import product
import numpy as np
import pytest
from optiflow.inventory import (
    Item,
    Scenario,
    controls,
    expected_cost,
    optimize,
    options,
    resources,
    baseline,
)
from optiflow.simulation import simulate

a = Item(3, 4, 2, 2, 4, 10, 0)
b = Item(1, 3, 1, 1, 2, 6, 0)
c = Scenario(budget=29, capacity=13, supplier_limit=7, order_fee=2)


def test_exact_lost_sales():
    result = simulate(np.array([[[2], [3], [4], [1]]]), [a], np.array([4]), c)
    assert result["levels"] == [1, 0, 0, 0]
    assert result["lost"] == 3
    assert result["service"] == 70
    assert result["stockout_rate"] == 50
    assert result["cost"] == pytest.approx(2 + 18 + 4 * 0.28 / 365)


@pytest.mark.parametrize(
    "config", [c, Scenario(budget=0), Scenario(capacity=6), Scenario(supplier_limit=2)]
)
def test_milp_matches_exhaustive_simulator(config):
    d = np.random.default_rng(3).poisson(2, size=(8, 9, 2))
    items = [a, b]
    rates, bounds = resources(items, config)
    q, cost = optimize(d, items, config)
    feasible = [
        np.array(t)
        for t in product(options(a), options(b))
        if (rates @ t <= bounds).all()
    ]
    assert cost == pytest.approx(
        min(simulate(d, items, t, config)["cost"] for t in feasible)
    )
    assert simulate(d, items, q, config)["cost"] == pytest.approx(cost)
    assert (rates @ baseline(items, [30, 30], config) <= bounds).all()


def test_inventory_controls_and_invalid_space():
    assert controls(a, 10, 2, c) == {"safety": 5, "reorder": 25, "eoq": 115}
    with pytest.raises(ValueError, match="opening"):
        resources([a], Scenario(capacity=2))
    assert expected_cost(np.zeros((1, 28)), a, np.array([0]), c)[0] > 0
