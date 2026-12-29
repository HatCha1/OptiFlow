"""Run with python -m optiflow.benchmark --source data/m5 --output reports/m5.json"""

import argparse
import json
import platform
from pathlib import Path
from time import perf_counter

from .data import load
from .forecast import evaluate
from .inventory import Scenario, read_terms
from .simulation import analyze


def run(source, store, limit, config):
    t = perf_counter()
    panel = load(source, store, limit)
    snapshot = read_terms(source, panel.values.columns)
    t1 = perf_counter()
    fc = evaluate(panel)
    t2 = perf_counter()
    result = analyze(panel, fc, config, snapshot)
    t3 = perf_counter()
    del result["timeline"]
    result["benchmark"] = dict(
        python=platform.python_version(),
        os=platform.system(),
        architecture=platform.machine(),
        seconds={
            "load": t1 - t,
            "forecast": t2 - t1,
            "planning_and_simulation": t3 - t2,
            "total": t3 - t,
        },
    )
    return result


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", default="demo")
    parser.add_argument("--store", default="CA_1")
    parser.add_argument("--limit", type=int, default=12)
    parser.add_argument("--config", default="{}", help="JSON scenario object")
    parser.add_argument("--output", type=Path, default=Path("reports/demo.json"))
    args = parser.parse_args()
    result = run(
        args.source, args.store, args.limit, Scenario.model_validate_json(args.config)
    )
    args.output.parent.mkdir(exist_ok=True, parents=True)
    args.output.write_text(
        json.dumps(result, indent=2, allow_nan=False, ensure_ascii=False) + "\n",
        encoding="utf8",
    )
    print(result["selected"], result["scores"], result["benchmark"])
    for name in ["plan", "history"]:
        print(
            name,
            result[name]["objective"],
            {k: (v["cost"], v["service"]) for k, v in result[name]["outcomes"].items()},
        )
    print([(v["status"], v["stock"], v["order"]) for v in result["plan"]["items"]])
