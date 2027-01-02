"""The public website: the pages in netlify-site/, /site for them and /api for everyone else.

It keeps nothing. A visitor's own projects stay in their browser and come with each request,
so nobody can see or change anyone else's. Run it with: python -m app.website
"""
import os
import time
from contextlib import closing

from fastapi import FastAPI
from fastapi.exceptions import HTTPException, RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, ConfigDict, Field

from app import database, main, sample
from app.models import NewJob
from app.services.conflicts import find_conflicts
from app.services.costs import RATES
from app.services.scheduler import recommend

PAGES = database.ROOT / "netlify-site"
MAX_JOBS = 30
MAX_BODY = 16_384
MAX_REQUESTS = 120  # a minute, for each visitor

REASONS = {
    "crews_overlap": "Crews overlap in time",
    "road_cut": "Excavation after resurfacing",
    "coordinate": "Utility coordination opportunity",
}


class Visitor(BaseModel):
    model_config = ConfigDict(extra="forbid")
    jobs: list[NewJob] = Field(max_length=MAX_JOBS)


def _headers():
    """The same security headers the static site sends, from the same file."""
    lines = (PAGES / "_headers").read_text(encoding="utf-8").splitlines()
    pairs = (line.split(":", 1) for line in lines if line.startswith("  "))
    return [(k.strip().lower().encode(), v.strip().encode()) for k, v in pairs]


class Guard:
    """Sample mode, security headers, and limits on size and on requests from one address."""

    def __init__(self, app):
        self.app, self.headers, self.seen = app, _headers(), {}
        # Behind a host's proxy, the header in which the host itself puts the visitor's address.
        self.address = os.getenv("DIGONCE_ADDRESS_HEADER", "").lower().encode()

    def refuse(self, scope):
        if not scope["path"].startswith(("/api", "/site")):
            return None
        sent = dict(scope["headers"])
        who = sent.get(self.address) or (scope["client"] or ("",))[0]
        now = time.monotonic()
        # shortcut: counted in this process only, use the host's own limiter if it runs several.
        if len(self.seen) > 10_000:
            self.seen = {k: v for k, v in self.seen.items() if now - v[0] < 60} if len(self.seen) < 20_000 else {}
        start, count = self.seen.get(who, (now, 0))
        if now - start >= 60:
            start, count = now, 0
        self.seen[who] = (start, count + 1)
        if count >= MAX_REQUESTS:
            return 429, "Too many requests. Wait a minute and try again."
        if scope["method"] == "POST":
            size = sent.get(b"content-length", b"")
            if not size.isdigit():
                return 411, "The request has no length."
            if int(size) > MAX_BODY:
                return 413, "The request is too large."
        return None

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            return await self.app(scope, receive, send)

        async def secured(message):
            if message["type"] == "http.response.start":
                message["headers"] = [*message["headers"], *self.headers]
            await send(message)

        sample.on.set(True)
        refused = self.refuse(scope)
        answer = JSONResponse({"error": refused[1]}, refused[0]) if refused else self.app
        await answer(scope, receive, secured)


app = FastAPI(title="DigOnce website", docs_url=None, redoc_url=None, openapi_url=None)
app.add_middleware(GZipMiddleware, minimum_size=1000)
app.add_middleware(Guard)
# The pages may be on another host. Any site may ask: there are no cookies, and nothing here is private.
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["GET", "POST"], allow_headers=["Content-Type"], max_age=86_400)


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


def _state(added=()):
    with closing(database.connect()) as db:
        for new in added:
            main.save_job(db, new)
        roads = [dict(r) for r in db.execute("SELECT * FROM roads ORDER BY id")]
        jobs = [{**dict(r), "emergency": bool(r["emergency"])} for r in db.execute("SELECT * FROM jobs ORDER BY id")]
        filed = {j["id"]: (j["start_date"], j["id"]) for j in jobs}
        conflicts = [
            {
                "reason": REASONS[c["type"]], "road_id": job["road_id"], "from_m": c["from_m"], "to_m": c["to_m"],
                "ids": sorted((job["id"], c["job_id"]), key=filed.get),
            }
            for job in jobs for c in sorted(find_conflicts(db, job["id"]), key=lambda c: c["job_id"])
            if c["job_id"] > job["id"]
        ]
    return {
        "today": sample.PLANNING_DAY.isoformat(), "rates": RATES, "roads": roads, "jobs": jobs,
        "conflicts": conflicts, "plans": _plans(jobs),
    }


@app.get("/site/state")
def samples():
    return _state()


@app.post("/site/state")
def with_mine(visitor: Visitor):
    return _state(visitor.jobs)


# The team's API, on the sample jobs. Adding a job answers as usual but saves nothing.
app.get("/api/planning-date")(main.planning_date)
app.get("/api/roads")(main.list_roads)
app.get("/api/jobs")(main.list_jobs)
app.post("/api/jobs", status_code=201)(main.add_job)


# The pages show one line of text, so errors are sent as one.
@app.exception_handler(RequestValidationError)
def invalid(_, error):
    first = error.errors()[0]
    field = str(first["loc"][-1]).replace("_", " ")
    text = first["msg"].removeprefix("Value error, ")
    return JSONResponse({"error": (text if first["type"] == "value_error" else f"{field}: {text}") + "."}, 422)


@app.exception_handler(HTTPException)
def refused(_, error):
    return JSONResponse({"error": str(error.detail) + "."}, error.status_code)


# Keep this last, or it hides the routes above.
app.mount("/", StaticFiles(directory=PAGES, html=True))

if __name__ == "__main__":
    import threading
    import webbrowser

    import uvicorn

    port = int(os.getenv("PORT", 8000))
    if "NO_BROWSER" not in os.environ:
        threading.Timer(1.5, webbrowser.open, [f"http://127.0.0.1:{port}"]).start()
    uvicorn.run(app, port=port)
