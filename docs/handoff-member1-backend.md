# Handoff: Member 1, backend and database

**Goal:** the page can list jobs, submit a new one, and get back its conflicts and better dates.

**You own:** `app/main.py`, `app/database.py`, `app/models.py`, `app/services/conflicts.py`, `data/seed.sql`, `tests/test_api.py`, `requirements.txt`, `.gitignore`, `README.md`

**Please don't change:** `app/services/scheduler.py` and `app/services/costs.py` (Ashhh), `frontend/` (Gautham). Ask them first.

**Already done:** the scheduler. You only call `recommend()`. Its data format is in [scheduler.md](scheduler.md).

## 1. Start

```
git clone -b ashhh/scheduler https://github.com/vigky-in/Digonce
cd Digonce
git checkout -b member1/backend
```

Branch from `ashhh/scheduler`, not `main`. `main` is older and has no frontend.

## 2. API

Gautham builds against exactly this, so tell him before changing it.

| Call | Returns |
| --- | --- |
| `GET /api/roads` | List of `id`, `name`, `length_m` |
| `GET /api/jobs` | List of jobs, with `id` and all the fields below |
| `POST /api/jobs` | Saves the job, then returns `job`, `conflicts`, `recommendation` |

`POST` body:

```json
{"road_id": 1, "dept": "Metrowater", "kind": "dig", "start_date": "2027-02-15", "days": 5,
 "from_m": 100, "to_m": 300, "emergency": false, "finish_by": null}
```

- `recommendation` is what `recommend()` returns, unchanged.
- `conflicts` is a list of `type`, `job_id`, `dept`, `from_m`, `to_m`. The metres are the shared stretch.
- Bad input returns status 422.

| Conflict `type` | Meaning |
| --- | --- |
| `crews_overlap` | Two crews on the same metres on the same day |
| `road_cut` | A dig starts after a new road is finished on the same metres |
| `coordinate` | Two digs on the same metres on different days, so the departments could work together |

## 3. Starter code

This code has been run and passes the tests below. Read it before you use it, because judges may ask you about it.

### `requirements.txt`

```text
fastapi
uvicorn
httpx
pytest
```

### `.gitignore`

```text
__pycache__/
.pytest_cache/
.venv/
*.db
graphify-out/
```

### `data/seed.sql`

```sql
-- Simulated jobs. Road lengths are demo sections, not surveyed lengths.
CREATE TABLE roads (id INTEGER PRIMARY KEY, name TEXT NOT NULL, length_m INTEGER NOT NULL);
CREATE TABLE jobs (
    id INTEGER PRIMARY KEY,
    road_id INTEGER NOT NULL REFERENCES roads(id),
    dept TEXT NOT NULL,
    kind TEXT NOT NULL CHECK (kind IN ('dig', 'lay')),
    start_date TEXT NOT NULL,
    days INTEGER NOT NULL CHECK (days > 0),
    from_m INTEGER NOT NULL,
    to_m INTEGER NOT NULL CHECK (to_m > from_m),
    emergency INTEGER NOT NULL DEFAULT 0,
    finish_by TEXT
);
INSERT INTO roads VALUES
    (1, '2nd Avenue', 500), (2, '3rd Avenue', 500), (3, 'Usman Road', 500),
    (4, 'LB Road', 500), (5, '100 Feet Road', 500);
INSERT INTO jobs (road_id, dept, kind, start_date, days, from_m, to_m) VALUES
    (1, 'Corporation', 'lay', '2027-02-01', 3, 0, 500),
    (1, 'Electricity', 'dig', '2027-02-22', 2, 350, 450),
    (2, 'Electricity', 'dig', '2027-02-02', 4, 0, 200),
    (4, 'Corporation', 'lay', '2027-02-10', 3, 0, 300);
```

### `app/database.py`

```python
import sqlite3
from pathlib import Path

ROOT = Path(__file__).parent.parent
PATH = ROOT / "digonce.db"


def connect():
    """Open the database, creating it from the sample data the first time."""
    new = not PATH.exists()
    db = sqlite3.connect(PATH)
    db.row_factory = sqlite3.Row
    if new:
        db.executescript((ROOT / "data" / "seed.sql").read_text(encoding="utf-8"))
    return db
```

### `app/models.py`

```python
from datetime import date
from typing import Literal

from pydantic import BaseModel, Field, model_validator


class NewJob(BaseModel):
    road_id: int
    dept: Literal["Corporation", "Metrowater", "Electricity"]
    kind: Literal["dig", "lay"]
    start_date: date
    days: int = Field(ge=1, le=365)
    from_m: int = Field(ge=0)
    to_m: int
    emergency: bool = False
    finish_by: date | None = None

    @model_validator(mode="after")
    def check(self):
        if self.to_m <= self.from_m:
            raise ValueError("The end metre must be greater than the start metre")
        if self.start_date < date.today():
            raise ValueError("The start date is in the past")
        if self.finish_by and self.finish_by < self.start_date:
            raise ValueError("The finish-by date is before the start date")
        return self
```

### `app/services/conflicts.py`

```python
SQL = """
WITH spans AS (
    SELECT *, date(start_date, '+' || (days - 1) || ' days') AS end_date FROM jobs
)
SELECT
    CASE
        WHEN a.start_date <= b.end_date AND b.start_date <= a.end_date THEN 'crews_overlap'
        WHEN a.kind = 'dig' AND b.kind = 'dig' THEN 'coordinate'
        ELSE 'road_cut'
    END AS type,
    b.id AS job_id, b.dept, max(a.from_m, b.from_m) AS from_m, min(a.to_m, b.to_m) AS to_m
FROM spans a
JOIN spans b ON b.road_id = a.road_id AND b.id != a.id AND b.from_m < a.to_m AND a.from_m < b.to_m
WHERE a.id = ? AND (
    (a.start_date <= b.end_date AND b.start_date <= a.end_date)
    OR (a.kind = 'dig' AND b.kind = 'dig')
    OR (a.kind = 'dig' AND b.kind = 'lay' AND a.start_date > b.end_date)
    OR (a.kind = 'lay' AND b.kind = 'dig' AND b.start_date > a.end_date)
)
ORDER BY b.start_date
"""


def find_conflicts(db, job_id):
    return [dict(row) for row in db.execute(SQL, (job_id,))]
```

### `app/main.py`

```python
from contextlib import closing

from fastapi import FastAPI, HTTPException
from fastapi.staticfiles import StaticFiles

from app import database
from app.models import NewJob
from app.services.conflicts import find_conflicts
from app.services.scheduler import recommend

app = FastAPI(title="DigOnce")


@app.get("/api/roads")
def list_roads():
    with closing(database.connect()) as db:
        return [dict(row) for row in db.execute("SELECT * FROM roads ORDER BY id")]


@app.get("/api/jobs")
def list_jobs():
    with closing(database.connect()) as db:
        return [dict(row) for row in db.execute("SELECT * FROM jobs ORDER BY start_date")]


@app.post("/api/jobs", status_code=201)
def add_job(new: NewJob):
    with closing(database.connect()) as db, db:
        road = db.execute("SELECT length_m FROM roads WHERE id = ?", (new.road_id,)).fetchone()
        if not road:
            raise HTTPException(422, "Unknown road")
        if new.to_m > road["length_m"]:
            raise HTTPException(422, f"This road is only {road['length_m']} m long")
        job_id = db.execute(
            "INSERT INTO jobs (road_id, dept, kind, start_date, days, from_m, to_m, emergency, finish_by)"
            " VALUES (:road_id, :dept, :kind, :start_date, :days, :from_m, :to_m, :emergency, :finish_by)",
            new.model_dump(mode="json"),
        ).lastrowid
        jobs = [dict(row) for row in db.execute("SELECT * FROM jobs WHERE road_id = ?", (new.road_id,))]
        job = next(j for j in jobs if j["id"] == job_id)
        return {
            "job": job,
            "conflicts": find_conflicts(db, job_id),
            "recommendation": recommend(job, jobs),
        }


# Keep this last, or it hides the API.
app.mount("/", StaticFiles(directory=database.ROOT / "frontend", html=True))
```

### `tests/test_api.py`

```python
import pytest
from fastapi.testclient import TestClient

from app import database
from app.main import app

WATER = {"road_id": 1, "dept": "Metrowater", "kind": "dig", "start_date": "2027-02-15",
         "days": 5, "from_m": 100, "to_m": 300}


@pytest.fixture
def api(tmp_path, monkeypatch):
    monkeypatch.setattr(database, "PATH", tmp_path / "test.db")
    return TestClient(app)


def test_page_and_sample_data_load(api):
    assert "DigOnce" in api.get("/").text
    assert len(api.get("/api/roads").json()) == 5
    assert len(api.get("/api/jobs").json()) == 4


def test_anna_nagar_demo(api):
    r = api.post("/api/jobs", json=WATER)
    assert r.status_code == 201
    assert [(c["type"], c["dept"], c["from_m"], c["to_m"]) for c in r.json()["conflicts"]] == [
        ("road_cut", "Corporation", 100, 300)]
    assert r.json()["recommendation"]["net_saving"] == 416_000
    assert r.json()["recommendation"]["contact"] == ["Corporation"]
    assert len(api.get("/api/jobs").json()) == 5


@pytest.mark.parametrize("change, expected", [
    ({"start_date": "2027-02-02"}, ["crews_overlap"]),
    ({"from_m": 360, "to_m": 400}, ["road_cut", "coordinate"]),
    ({"road_id": 3}, []),
])
def test_conflict_types(api, change, expected):
    r = api.post("/api/jobs", json={**WATER, **change})
    assert [c["type"] for c in r.json()["conflicts"]] == expected


@pytest.mark.parametrize("change", [
    {"to_m": 100}, {"to_m": 501}, {"days": 0}, {"start_date": "2020-01-01"},
    {"start_date": "soon"}, {"finish_by": "2027-02-01"}, {"road_id": 99}, {"dept": "Someone"},
])
def test_bad_input_is_rejected_and_not_saved(api, change):
    assert api.post("/api/jobs", json={**WATER, **change}).status_code == 422
    assert len(api.get("/api/jobs").json()) == 4
```

## 4. Run it

```
python -m venv .venv
.venv\Scripts\activate
python -m pip install -r requirements.txt
python -m pytest
python -m uvicorn app.main:app --reload
```

Open http://localhost:8000 for the page and http://localhost:8000/docs to try the API. To reset the demo data, delete `digonce.db`.

## 5. Checklist

- [ ] All tests pass
- [ ] The Anna Nagar job in section 2 gives a net saving of Rs 4,16,000
- [ ] README says how to run the app and that the data is simulated
- [ ] Pull request opened into `ashhh/scheduler`, or `main` once the team has updated it
- [ ] App online on one small server, with `digonce.db` on storage that survives a restart

## Watch out

- **Demo dates:** the scheduler treats jobs that started before today as already under way, so they never move. If the demo is on or after 1 February 2027, move all the sample dates later.
- **Saved jobs:** every submitted job is saved, so submitting the demo job twice changes the answer. Reset before each demo.
- **No login:** anyone with the link can add jobs. That is fine for a demo, not for real use.
