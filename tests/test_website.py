"""The public website: what it answers, what it refuses, and that visitors share nothing."""
import json
import shutil

import pytest
from fastapi.testclient import TestClient

from app import database, main, sample, website
from app.services import scheduler
from tests import parity


@pytest.fixture
def site(tmp_path, monkeypatch):
    monkeypatch.setattr(database, "PATH", tmp_path / "team.db")
    return TestClient(website.app, client=(str(tmp_path), 1))  # its own address, so limits start fresh


def job(**changes):
    return {"road_id": 1, "dept": "Gas", "kind": "dig", "start_date": "2027-03-10", "days": 2,
            "from_m": 0, "to_m": 50, "emergency": False, "finish_by": None, **changes}


def ask(site, *jobs):
    return site.post("/site/state", json={"jobs": list(jobs)})


def test_state_matches_the_story_on_the_page(site):
    state = site.get("/site/state").json()
    assert len(state["jobs"]) == 9 and len(state["conflicts"]) == 3
    plan = state["plans"]["2"]
    assert (plan["original"]["total"], plan["recommended"]["total"], plan["net_saving"]) == (462000, 46000, 416000)
    assert plan["contact"] == ["Corporation"]
    assert state["plans"]["5"]["status"] == "manual"


def test_shared_plans_equal_the_schedulers_own(site):
    state = ask(site, job(), job(from_m=40, to_m=120)).json()
    for j in state["jobs"]:
        own = scheduler.recommend(j, state["jobs"], today=sample.PLANNING_DAY)
        assert state["plans"][str(j["id"])]["contact"] == own["contact"]
        assert state["plans"][str(j["id"])]["net_saving"] == own["net_saving"]


def test_two_visitors_never_see_each_others_projects(site):
    first = ask(site, job(dept="Gas")).json()["jobs"]
    second = ask(site, job(dept="Telecom", from_m=60, to_m=90)).json()["jobs"]
    assert [j["dept"] for j in first[9:]] == ["Gas"]
    assert [j["dept"] for j in second[9:]] == ["Telecom"]
    assert len(site.get("/site/state").json()["jobs"]) == 9
    # the team's own route answers here too, and keeps nothing either
    made = site.post("/api/jobs", json=job())
    assert made.status_code == 201 and made.json()["recommendation"]["status"]
    assert len(site.get("/api/jobs").json()) == 9
    assert not database.PATH.exists()


def test_samples_do_not_expire(site, monkeypatch):
    class Later(main.date):
        @classmethod
        def today(cls):
            return cls(2031, 6, 1)
    for module in (main, scheduler, website.main):
        monkeypatch.setattr(module, "date", Later)
    monkeypatch.setattr("app.models.date", Later)
    assert site.get("/api/planning-date").json() == {"today": "2027-01-01"}
    assert ask(site, job()).json()["plans"]["2"]["net_saving"] > 0


@pytest.mark.parametrize("bad", [job(to_m=900), job(dept="Someone"), job(road_id=99), job(from_m=60),
                                 job(start_date="2026-12-31"), job(days="2"), {**job(), "id": 1}])
def test_bad_projects_are_refused_in_one_line(site, bad):
    refused = ask(site, bad)
    assert refused.status_code == 422 and refused.json()["error"].endswith(".")


def test_size_and_request_limits(site, monkeypatch):
    assert ask(site, *[job()] * 30).status_code == 200
    assert ask(site, *[job()] * 31).status_code == 422
    assert site.post("/site/state", content=b"x" * 20_000).status_code == 413
    assert site.post("/site/state", content=iter([b"{}"])).status_code == 411
    monkeypatch.setattr(website, "MAX_REQUESTS", 6)
    assert [site.get("/site/state").status_code for _ in range(3)][-1] == 429
    assert site.get("/").status_code == 200


def test_pages_errors_and_security_headers(site):
    home, lost = site.get("/"), site.get("/nothing-here")
    assert "DigOnce" in home.text and lost.status_code == 404 and "page not found" in lost.text
    for answer in (home, lost, site.get("/site/state"), ask(site, job(road_id=99))):
        assert answer.headers["x-content-type-options"] == "nosniff"
        assert "frame-ancestors 'none'" in answer.headers["content-security-policy"]


@pytest.mark.skipif(not shutil.which("node"), reason="needs Node.js")
def test_the_page_and_the_server_schedule_alike():
    wrong, kinds = parity.compare(500, seed=900_000)
    assert wrong == []
    assert all(kinds[k] for k in ("manual", "one call", "emergency", "deadline", "tied best", "7 linked", "more than 7"))


def test_vercel_sends_the_same_headers():
    sent = json.loads((database.ROOT / "vercel.json").read_text())["headers"][0]["headers"]
    assert [(h["key"].lower().encode(), h["value"].encode()) for h in sent] == website._headers()


def test_pages_on_another_host_can_ask(site, monkeypatch):
    origin = {"Origin": "https://digonce-five.vercel.app"}
    asked = site.options("/site/state", headers={**origin, "Access-Control-Request-Method": "POST",
                                                 "Access-Control-Request-Headers": "content-type"})
    assert asked.status_code == 200
    monkeypatch.setattr(website, "MAX_REQUESTS", 1)
    answers = [site.post("/site/state", json={"jobs": []}, headers=origin) for _ in range(2)]
    assert [a.status_code for a in answers] == [200, 429]
    assert all(a.headers["access-control-allow-origin"] == "*" for a in answers)
