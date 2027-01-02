import os
from contextlib import closing
from datetime import date

from fastapi import FastAPI, HTTPException
from fastapi.staticfiles import StaticFiles

from app import database
from app.models import NewJob
from app.sample import planning_day
from app.services.conflicts import find_conflicts
from app.services.scheduler import recommend

app = FastAPI(title="DigOnce", description="Simulated roadworks and estimated savings.")


@app.get("/api/planning-date")
def planning_date():
    return {"today": planning_day(date.today()).isoformat()}


@app.get("/api/roads")
def list_roads():
    with closing(database.connect()) as db:
        return [dict(row) for row in db.execute("SELECT * FROM roads ORDER BY id")]


@app.get("/api/jobs")
def list_jobs():
    with closing(database.connect()) as db:
        return [dict(row) for row in db.execute("SELECT * FROM jobs ORDER BY start_date, id")]


def save_job(db, new):
    road = db.execute("SELECT length_m FROM roads WHERE id = ?", (new.road_id,)).fetchone()
    if not road:
        raise HTTPException(422, "Unknown road")
    if new.to_m > road["length_m"]:
        raise HTTPException(422, f"This road is only {road['length_m']} m long")
    return db.execute(
        "INSERT INTO jobs (road_id, dept, kind, start_date, days, from_m, to_m, emergency, finish_by)"
        " VALUES (:road_id, :dept, :kind, :start_date, :days, :from_m, :to_m, :emergency, :finish_by)",
        new.model_dump(mode="json"),
    ).lastrowid


@app.post("/api/jobs", status_code=201)
def add_job(new: NewJob):
    with closing(database.connect()) as db, db:
        job_id = save_job(db, new)
        rows = db.execute("SELECT * FROM jobs WHERE road_id = ? ORDER BY id", (new.road_id,))
        jobs = [dict(row) for row in rows]
        job = next(j for j in jobs if j["id"] == job_id)
        return {
            "job": job,
            "conflicts": find_conflicts(db, job_id),
            "recommendation": recommend(job, jobs),
        }


# Keep this last, or it hides the API.
frontend = os.getenv("DIGONCE_FRONTEND", database.ROOT / "frontend")
app.mount("/", StaticFiles(directory=frontend, html=True))
