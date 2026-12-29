import numpy as np
import pandas as pd
import pytest
from optiflow.data import clean, demo, load
from optiflow.forecast import H, evaluate, features, paths, score


def test_causal_fill():
    rows = pd.DataFrame(
        {
            "date": ["2025-01-01", "2025-01-03", "2025-01-04"],
            "sku": [" a", "a", "a"],
            "demand": [2, None, 8],
        }
    )
    p = clean(rows)
    assert p.values.a.tolist() == [2, 2, 2, 8]
    assert p.profile()["missing"] == 2
    with pytest.raises(ValueError, match="Duplicate"):
        clean(pd.concat([rows, rows]))
    for bad in [-1, np.inf, "oops"]:
        with pytest.raises(ValueError):
            clean(rows.assign(demand=bad))


def test_m5_calendar(tmp_path):
    (tmp_path / "calendar.csv").write_text("d,date\nd_2,2021-01-02\nd_1,2021-01-01\n")
    (tmp_path / "sales_train_validation.csv").write_text(
        "item_id,store_id,d_2,d_1\nx,CA_2,1,1\ny,CA_1,6,4\n"
    )
    assert load(tmp_path).values.y_CA_1.tolist() == [4, 6]
    with pytest.raises(ValueError):
        load(tmp_path, "absent")


def test_m5_unkeyed_calendar(tmp_path):
    calendar = tmp_path / "calendar.csv"
    calendar.write_text("date\n2011-01-29\n2011-01-30\n")
    (tmp_path / "sales_train_evaluation.csv").write_text(
        "item_id,store_id,d_1,d_2\na,CA_1,9,4\n"
    )
    assert load(tmp_path).values.a_CA_1.tolist() == [9, 4]
    calendar.write_text("date\n2011-01-29\n2011-02-01\n")
    with pytest.raises(ValueError, match="contiguous"):
        load(tmp_path)


def test_sparse_retail_with_snapshot(tmp_path):
    from optiflow.benchmark import run
    from optiflow.inventory import Scenario, read_terms
    import json

    path = tmp_path / "retail.csv"
    dates = pd.date_range("2025-01-01", periods=280)
    rows = pd.DataFrame(dict(date=dates, sku="003", demand=0))
    rows[dates.weekday != 0].to_csv(path, index=False)
    terms = tmp_path / "retail.inventory.csv"
    header = "sku,stock,price,lead,pack,minimum,maximum,supplier\n"
    terms.write_text(header + "003,19,5.50,7,4,8,24,1\n")
    report = run(path, "", 1, Scenario())
    json.dumps(report, allow_nan=False)
    assert report["profile"]["weekday"][0] is None
    assert report["plan"]["items"][0]["stock"] == 19
    assert report["history"]["items"][0]["stock"] == 0
    assert report["test_coverage"] == 100
    assert report["scores"]["Moving average"]["test"]["n"] == 24
    terms.write_text(header + "003,19,5.50,7,4,9,24,1\n")
    with pytest.raises(ValueError, match="line 2"):
        read_terms(path, ["003"])


def test_metrics():
    y = np.array([4, 0, 99])
    mask = np.array([True, True, False])
    s = score(y, np.array([3, 2, 0]), mask)
    assert s == dict(mae=1.5, rmse=np.sqrt(2.5), wape=75, n=2)
    assert score(y * 0, y, mask)["wape"] is None
    assert features(np.arange(28)[:, None], 5)[0, :4].tolist() == [27, 21, 14, 0]


def test_future_labels_cannot_change_selection_or_test_forecast():
    p = demo()
    a = evaluate(p)
    p.values.iloc[-H:] += 1000
    b = evaluate(p)
    assert a.selected == b.selected and a.folds == b.folds
    assert all(x["train_end"] < x["start"] for x in a.folds)
    np.testing.assert_array_equal(a.test, b.test)
    assert a.scores != b.scores
    assert paths(a.future, a.errors, 0).min() >= 0
