"""Download a pinned public archive and extract only the two inputs we need."""

from hashlib import file_digest
from pathlib import Path
from urllib.request import urlretrieve
from zipfile import ZipFile

archive = Path(".cache/m5.zip")
archive.parent.mkdir(exist_ok=True)
if not archive.exists():
    urlretrieve(
        "https://github.com/Nixtla/m5-forecasts/raw/main/datasets/m5.zip", archive
    )
with archive.open("rb") as f:
    if (
        file_digest(f, "sha256").hexdigest()
        != "cc704ba15d6802f8262e6ec7d4c6041e4ad6366a94365e8c84f721e450eed774"
    ):
        raise SystemExit(
            "Archive checksum mismatch. Check the source before continuing."
        )
with ZipFile(archive) as z:
    for name in ["calendar.csv", "sales_train_evaluation.csv"]:
        z.extract(name, "data/m5")
print("M5 inputs available under data/m5")
