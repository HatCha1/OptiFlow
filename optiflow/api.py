"""Same-origin planning API. Only server-configured datasets are addressable."""

from contextlib import asynccontextmanager
from functools import lru_cache
from hashlib import sha256
from pathlib import Path
import os
from threading import Lock
from datetime import datetime, timezone

from fastapi import FastAPI, HTTPException
from fastapi.staticfiles import StaticFiles
from sqlalchemy import (
    JSON,
    Column,
    DateTime,
    MetaData,
    String,
    Table,
    create_engine,
    select,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.exc import IntegrityError

from .data import load
from .forecast import evaluate
from .inventory import Scenario, read_terms
from .simulation import analyze

metadata = MetaData()
runs = Table(
    "planning_runs",
    metadata,
    Column("id", String(64), primary_key=True),
    Column("dataset", String(100), nullable=False),
    Column("created", DateTime(timezone=True), nullable=False),
    Column("result", JSON().with_variant(JSONB(), "postgresql"), nullable=False),
)


def create_app(url=None):
    db = create_engine(
        url or os.getenv("DATABASE_URL", "sqlite:///optiflow.db"), pool_pre_ping=True
    )
    source = os.getenv("OPTIFLOW_SOURCE", "demo")
    sources = {"demo": "demo"}
    if Path("data/m5/calendar.csv").exists():
        sources["m5"] = "data/m5"
    if source not in sources.values():
        sources["custom"] = source
    default = next(k for k, value in sources.items() if value == source)
    lock = Lock()

    @asynccontextmanager
    async def lifespan(app):
        metadata.create_all(db)
        yield
        db.dispose()

    app = FastAPI(title="OptiFlow", version="1.0.0", lifespan=lifespan)

    @lru_cache(maxsize=3)
    def prepare(dataset):
        panel = load(
            sources[dataset],
            os.getenv("OPTIFLOW_STORE", "CA_1"),
            int(os.getenv("OPTIFLOW_LIMIT", "12")),
        )
        fingerprint = sha256(panel.values.to_csv().encode() + panel.observed.tobytes())
        snapshot = read_terms(sources[dataset], panel.values.columns)
        fingerprint.update(str((panel.source, panel.names, snapshot)).encode())
        for module in ["data", "forecast", "inventory", "simulation"]:
            fingerprint.update(Path(__file__).with_name(module + ".py").read_bytes())
        return panel, evaluate(panel), fingerprint.hexdigest(), snapshot

    @app.get("/api/health")
    def health():
        with db.connect() as conn:
            conn.execute(select(1))
        return dict(
            status="ok",
            database=db.dialect.name,
            datasets=list(sources),
            default=default,
        )

    @app.post("/api/plan")
    def calculate(config: Scenario, dataset: str = default):
        if dataset not in sources:
            raise HTTPException(404, "Unknown dataset.")
        try:
            with lock:
                panel, fc, key, snapshot = prepare(dataset)
                if (
                    dataset != "demo"
                    and "capacity" not in config.model_fields_set
                    and os.getenv("OPTIFLOW_CAPACITY")
                ):
                    config = Scenario(
                        **(
                            config.model_dump()
                            | {"capacity": os.environ["OPTIFLOW_CAPACITY"]}
                        )
                    )
                run_id = sha256((key + config.model_dump_json()).encode()).hexdigest()
                with db.connect() as conn:
                    saved = conn.scalar(
                        select(runs.c.result).where(runs.c.id == run_id)
                    )
                if saved:
                    return saved
                result = analyze(panel, fc, config, snapshot)
                result.update(id=run_id, dataset=dataset)
                try:
                    with db.begin() as conn:
                        conn.execute(
                            runs.insert().values(
                                id=run_id,
                                dataset=panel.source,
                                created=datetime.now(timezone.utc),
                                result=result,
                            )
                        )
                except IntegrityError:
                    # A parallel worker may have saved the same immutable result.
                    with db.connect() as conn:
                        if (
                            conn.scalar(select(runs.c.id).where(runs.c.id == run_id))
                            is None
                        ):
                            raise
                return result
        except (ValueError, FileNotFoundError) as exc:
            raise HTTPException(422, str(exc)) from exc
        except RuntimeError as exc:
            raise HTTPException(503, str(exc)) from exc

    @app.get("/api/runs/{run_id}")
    def read(run_id: str):
        with db.connect() as conn:
            data = conn.scalar(select(runs.c.result).where(runs.c.id == run_id))
        if data is None:
            raise HTTPException(404, "Unknown run.")
        return data

    dist = Path(__file__).resolve().parents[1] / "web" / "dist"
    if dist.is_dir():
        app.mount("/", StaticFiles(directory=dist, html=True), name="dashboard")
    return app


app = create_app()
