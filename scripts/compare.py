"""Compare fresh evidence with a reference run, excluding machine-dependent timings."""

import json
import math
import sys
from pathlib import Path


def compare(a, b, key):
    if isinstance(a, dict) and isinstance(b, dict):
        if a.keys() != b.keys():
            raise ValueError(f"{key} keys differ")
        for k, v in a.items():
            compare(v, b[k], f"{key}.{k}")
    elif isinstance(a, list) and isinstance(b, list):
        for i, (v, w) in enumerate(zip(a, b, strict=True)):
            compare(v, w, f"{key}[{i}]")
    elif isinstance(a, (float, int)) and isinstance(b, (float, int)):
        if not math.isclose(a, b, abs_tol=1e-6, rel_tol=1e-6):
            raise ValueError(f"{key} changed from {a} to {b}")
    elif a != b:
        raise ValueError(f"{key} changed from {a} to {b}")


def read(path):
    data = json.loads(Path(path).read_text(encoding="utf8"))
    del data["benchmark"]
    return data


if __name__ == "__main__":
    compare(read(sys.argv[1]), read(sys.argv[2]), "run")
    print("Benchmark reproduced within tolerance.")
