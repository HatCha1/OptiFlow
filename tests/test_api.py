import os
from fastapi.testclient import TestClient
from optiflow.api import create_app


def test_scenario_round_trip(tmp_path):
    url = os.getenv("TEST_DATABASE_URL", f"sqlite:///{tmp_path}/test.db")
    with TestClient(create_app(url)) as client:
        assert client.get("/api/health").json()["status"] == "ok"
        assert client.post("/api/plan?dataset=unknown", json={}).status_code == 404
        assert client.post("/api/plan", json={"budget": -1}).status_code == 422
        assert (
            client.post("/api/plan?dataset=demo", json={"capacity": 1}).status_code
            == 422
        )
        payload = {"budget": 24000}
        res = client.post("/api/plan?dataset=demo", json=payload)
        assert res.status_code == 200
        r = res.json()
        assert len(r["timeline"]) == 448 and r["simulated"]
        assert r["plan"]["outcomes"]["Optimized"]["spend"] <= 24000
        assert r["sensitivity"][1]["cost"] == r["plan"]["outcomes"]["Optimized"]["cost"]
        assert client.post("/api/plan?dataset=demo", json=payload).json() == r
    with TestClient(create_app(url)) as client:
        assert client.get("/api/runs/" + r["id"]).json() == r
