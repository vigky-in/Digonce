"""The full website: the 3D pages in netlify-site/ on the real database and scheduler.

Run it with: python -m app.website
"""
import os
from contextlib import closing
from datetime import date, timedelta

from fastapi import FastAPI, Response
from fastapi.exceptions import HTTPException, RequestValidationError
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles

from app import database
from app.main import add_job
from app.models import NewJob
from app.services.conflicts import find_conflicts
from app.services.costs import RATES
from app.services.scheduler import recommend

app = FastAPI(title="DigOnce website")

REASONS = {
    "crews_overlap": "Crews overlap in time",
    "road_cut": "Excavation after resurfacing",
    "coordinate": "Utility coordination opportunity",
}


def _plans(jobs):
    """Each job's recommendation. Linked jobs share one, so each group is solved once."""
    plans = {}
    for job in jobs:
        if job["id"] in plans:
            continue
        plan = recommend(job, jobs)
        moved = [r for r in plan["jobs"] if r["waiting_days"] or plan["status"] == "manual"]
        call = {r["dept"] for r in moved} | ({plan["one_call"]["dept"]} if plan["one_call"] else set())
        for row in plan["jobs"]:
            plans[row["id"]] = {**plan, "contact": sorted(call - {row["dept"]})}
    return plans


def _state(created_id=None):
    today = date.today()
    with closing(database.connect()) as db:
        roads = [dict(r) for r in db.execute("SELECT * FROM roads ORDER BY id")]
        # Finished work is left out, as the scheduler does.
        jobs = [
            {**dict(r), "emergency": bool(r["emergency"])} for r in db.execute("SELECT * FROM jobs ORDER BY id")
            if date.fromisoformat(r["start_date"]) + timedelta(days=r["days"]) > today
        ]
        by_id = {j["id"]: j for j in jobs}
        conflicts = [
            {
                "reason": REASONS[c["type"]], "road_id": job["road_id"], "from_m": c["from_m"], "to_m": c["to_m"],
                "ids": sorted((job["id"], c["job_id"]), key=lambda i: (by_id[i]["start_date"], i)),
            }
            for job in jobs for c in find_conflicts(db, job["id"])
            if c["job_id"] > job["id"] and c["job_id"] in by_id
        ]
    return {
        "mode": "server", "today": today.isoformat(), "rates": RATES, "roads": roads, "jobs": jobs,
        "conflicts": conflicts, "plans": _plans(jobs), "created_id": created_id,
    }


@app.get("/site/state")
def state():
    return _state()


@app.post("/site/jobs", status_code=201)
def submit(new: NewJob):
    return _state(add_job(new)["job"]["id"])


# The pages show one line of text, so errors are sent as one.
@app.exception_handler(RequestValidationError)
def invalid(_, error):
    first = error.errors()[0]
    field = str(first["loc"][-1]).replace("_", " ")
    text = first["msg"].removeprefix("Value error, ")
    return JSONResponse({"error": (text if first["type"] == "value_error" else f"{field}: {text}") + "."}, 422)


@app.exception_handler(HTTPException)
def refused(_, error):
    return JSONResponse({"error": error.detail + "."}, error.status_code)


# Replaces the online demo's config.js, which carries its own small scheduler.
@app.get("/config.js")
def config():
    return Response("window.DIGONCE_API = '/site';", media_type="text/javascript", headers={"Cache-Control": "no-cache"})


# Keep this last, or it hides the routes above.
app.mount("/", StaticFiles(directory=database.ROOT / "netlify-site", html=True))

if __name__ == "__main__":
    import threading
    import webbrowser

    import uvicorn

    database.SEED = database.ROOT / "data" / "website.sql"
    if "DIGONCE_DB" not in os.environ:
        database.PATH = database.ROOT / "website.db"
    port = int(os.getenv("PORT", 8000))
    if "NO_BROWSER" not in os.environ:
        threading.Timer(1.5, webbrowser.open, [f"http://127.0.0.1:{port}"]).start()
    uvicorn.run(app, port=port)
