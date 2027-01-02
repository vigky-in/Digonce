"""The website's own routes: the same jobs, conflicts and plans the pages draw."""
import sqlite3
from datetime import date

import pytest
from fastapi.testclient import TestClient

from app import database, main, website
from app.services import scheduler

TODAY = date(2027, 1, 1)


class FixedDate(date):
    @classmethod
    def today(cls):
        return cls(TODAY.year, TODAY.month, TODAY.day)


@pytest.fixture
def site(tmp_path, monkeypatch):
    monkeypatch.setattr(database, "PATH", tmp_path / "site.db")
    monkeypatch.setattr(database, "SEED", database.ROOT / "data" / "website.sql")
    for module in (website, scheduler):
        monkeypatch.setattr(module, "date", FixedDate)
    return TestClient(website.app)


def job(**changes):
    return {"road_id": 1, "dept": "Gas", "kind": "dig", "start_date": "2027-03-10", "days": 2,
            "from_m": 0, "to_m": 50, "emergency": False, "finish_by": None, **changes}


def test_state_matches_the_story_on_the_page(site):
    state = site.get("/site/state").json()
    assert len(state["jobs"]) == 9 and len(state["conflicts"]) == 3
    assert {c["reason"] for c in state["conflicts"] if c["road_id"] == 1} == {"Excavation after resurfacing"}
    plan = state["plans"]["2"]
    assert (plan["original"]["total"], plan["recommended"]["total"], plan["net_saving"]) == (462000, 46000, 416000)
    assert plan["contact"] == ["Corporation"]
    assert state["plans"]["5"]["status"] == "manual"


def test_shared_plans_equal_the_schedulers_own(site):
    state = site.get("/site/state").json()
    for j in state["jobs"]:
        own = scheduler.recommend(j, state["jobs"])
        assert state["plans"][str(j["id"])]["contact"] == own["contact"]
        assert state["plans"][str(j["id"])]["net_saving"] == own["net_saving"]


def test_a_submitted_job_is_saved_and_returned(site):
    made = site.post("/site/jobs", json=job())
    assert made.status_code == 201
    state = made.json()
    assert state["created_id"] == 10 and len(state["jobs"]) == 10
    assert len(site.get("/site/state").json()["jobs"]) == 10


@pytest.mark.parametrize("bad", [job(to_m=900), job(dept="Someone"), job(road_id=99), job(from_m=60)])
def test_errors_are_one_line_and_save_nothing(site, bad):
    refused = site.post("/site/jobs", json=bad)
    assert refused.status_code == 422 and refused.json()["error"].endswith(".")
    assert len(site.get("/site/state").json()["jobs"]) == 9


def test_the_pages_are_served_with_the_server_config(site):
    assert "DigOnce" in site.get("/").text
    assert site.get("/config.js").text == "window.DIGONCE_API = '/site';"
