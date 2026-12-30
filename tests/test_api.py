from concurrent.futures import ThreadPoolExecutor
from datetime import date

import pytest
from fastapi.testclient import TestClient

from app import database, models
from app.main import app
from app.services import scheduler


class DemoDate(date):
    """Keep the February fixtures in the future regardless of the test runner's clock."""
    @classmethod
    def today(cls):
        return cls(2027, 1, 1)

WATER = {"road_id": 1, "dept": "Metrowater", "kind": "dig", "start_date": "2027-02-15",
         "days": 5, "from_m": 100, "to_m": 300}


@pytest.fixture
def api(tmp_path, monkeypatch):
    monkeypatch.setattr(database, "PATH", tmp_path / "test.db")
    monkeypatch.setattr(models, "date", DemoDate)
    monkeypatch.setattr(scheduler, "date", DemoDate)
    monkeypatch.setattr("app.main.date", DemoDate)
    with TestClient(app) as client:
        yield client


def test_page_and_sample_data_load(api):
    assert "DigOnce" in api.get("/").text
    assert len(api.get("/api/roads").json()) == 5
    assert len(api.get("/api/jobs").json()) == 4


def test_planning_date_matches_api_validation(api):
    assert api.get("/api/planning-date").json() == {"today": "2027-01-01"}
    response = api.post("/api/jobs", json={**WATER, "start_date": "2027-01-01"})
    assert response.status_code == 201


def test_anna_nagar_demo(api):
    r = api.post("/api/jobs", json=WATER)
    assert r.status_code == 201
    assert [(c["type"], c["dept"], c["from_m"], c["to_m"]) for c in r.json()["conflicts"]] == [
        ("road_cut", "Corporation", 100, 300)]
    assert r.json()["recommendation"]["net_saving"] == 416_000
    assert r.json()["recommendation"]["contact"] == ["Corporation"]
    assert next(j["recommended_start"] for j in r.json()["recommendation"]["jobs"]
                if j["id"] == 1) == "2027-02-24"
    assert len(api.get("/api/jobs").json()) == 5


@pytest.mark.parametrize("change, expected", [
    ({"start_date": "2027-02-02"}, ["crews_overlap"]),
    ({"from_m": 360, "to_m": 400}, ["road_cut", "coordinate"]),
    ({"road_id": 3}, []),
    ({"road_id": 2, "from_m": 200, "to_m": 300}, []),
    ({"road_id": 4, "start_date": "2027-02-12", "days": 1}, ["crews_overlap"]),
    ({"road_id": 4, "start_date": "2027-02-13", "days": 1}, ["road_cut"]),
])
def test_conflict_types(api, change, expected):
    r = api.post("/api/jobs", json={**WATER, **change})
    assert [c["type"] for c in r.json()["conflicts"]] == expected


@pytest.mark.parametrize("change", [
    {"to_m": 100}, {"to_m": 501}, {"days": 0}, {"start_date": "2020-01-01"},
    {"start_date": "soon"}, {"finish_by": "2027-02-01"}, {"road_id": 99}, {"dept": "Someone"},
    {"days": 366}, {"kind": "unknown"}, {"from_m": -1}, {"days": True},
    {"start_date": "2027-02-30"}, {"road_id": 2**64}, {"emergency": "false"},
])
def test_bad_input_is_rejected_and_not_saved(api, change):
    assert api.post("/api/jobs", json={**WATER, **change}).status_code == 422
    assert len(api.get("/api/jobs").json()) == 4


def test_shared_metres_and_reverse_submission(api):
    new = {**WATER, "road_id": 3}
    dig = api.post("/api/jobs", json=new).json()["job"]
    earlier = {**new, "dept": "Corporation", "kind": "lay", "start_date": "2027-02-01",
               "from_m": 200, "to_m": 450}
    result = api.post("/api/jobs", json=earlier).json()
    assert result["conflicts"] == [{"type": "road_cut", "job_id": dig["id"],
                                     "dept": "Metrowater", "from_m": 200, "to_m": 300}]


def test_rollback_if_scheduler_fails(api, monkeypatch):
    def fail(*args):
        raise RuntimeError("scheduling failed")

    monkeypatch.setattr("app.main.recommend", fail)
    with pytest.raises(RuntimeError, match="scheduling failed"):
        api.post("/api/jobs", json=WATER)
    assert len(api.get("/api/jobs").json()) == 4


def test_concurrent_initial_requests_seed_only_once(api):
    with ThreadPoolExecutor(max_workers=4) as pool:
        sizes = list(pool.map(lambda _: len(api.get("/api/jobs").json()), range(4)))
    assert sizes == [4, 4, 4, 4]


def test_emergency_and_deadline_round_trip(api):
    body = {**WATER, "road_id": 3, "emergency": True, "finish_by": "2027-02-19"}
    response = api.post("/api/jobs", json=body)
    assert response.status_code == 201
    saved = response.json()["job"]
    assert saved["emergency"] == 1 and saved["finish_by"] == "2027-02-19"
    assert saved in api.get("/api/jobs").json()
