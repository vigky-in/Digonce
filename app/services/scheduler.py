"""Best candidate schedule for a new job and the jobs it affects. See docs/scheduler.md."""

from datetime import date, timedelta
from itertools import permutations

from app.services.costs import RATES, overlap_m, schedule_cost

# shortcut: tries every order (4 jobs = 24), use a smarter search before raising this.
MAX_JOBS = 4


def recommend(new_job, other_jobs, rates=RATES, today=None):
    today = today or date.today()
    jobs = _affected(new_job, other_jobs, today)
    filed = [_start(j) for j in jobs]
    original = schedule_cost(jobs, filed, filed, rates)

    if len(jobs) > MAX_JOBS:
        return _result(new_job, jobs, filed, None, original, None,
                       f"{len(jobs)} jobs are linked here; at most {MAX_JOBS} can be compared.")

    best = None
    for order in permutations(range(len(jobs))):
        starts = _place(jobs, filed, order, today)
        if starts is None:
            continue
        cost = schedule_cost(jobs, starts, filed, rates)
        moved = sum(s != f for s, f in zip(starts, filed))
        if best is None or (cost["total"], moved) < best[0]:
            best = (cost["total"], moved), starts, cost

    if best is None:
        return _result(new_job, jobs, filed, None, original, None,
                       _why_infeasible(jobs, filed, today))
    return _result(new_job, jobs, filed, best[1], original, best[2], None)


def _start(job):
    return date.fromisoformat(job["start_date"])


def _is_fixed(job, today):
    """Emergencies are never delayed, and work already under way cannot be moved."""
    return bool(job.get("emergency")) or _start(job) < today


def _affected(new_job, other_jobs, today):
    """The new job plus every unfinished job linked to it by shared metres, even indirectly."""
    left = [
        j for j in other_jobs
        if j["id"] != new_job["id"] and j["road_id"] == new_job["road_id"]
        and _start(j) + timedelta(days=j["days"]) > today
    ]
    group = [new_job]
    for job in group:  # grows while we walk it
        linked = [j for j in left if overlap_m(job, j) > 0]
        group += linked
        left = [j for j in left if j not in linked]
    return group


def _place(jobs, filed, order, today):
    """Earliest dates that respect this order, or None if a constraint breaks."""
    starts = [None] * len(jobs)
    for i in order:
        job = jobs[i]
        earliest = max([filed[i]] + [
            starts[k] + timedelta(days=jobs[k]["days"])
            for k in range(len(jobs))
            if starts[k] is not None and overlap_m(job, jobs[k]) > 0
        ])
        if _is_fixed(job, today):
            if earliest != filed[i]:
                return None
        elif job.get("finish_by") and _last_day(earliest, job) > date.fromisoformat(job["finish_by"]):
            return None
        starts[i] = earliest
    return starts


def _last_day(start, job):
    return start + timedelta(days=job["days"] - 1)


def _why_infeasible(jobs, filed, today):
    reasons = [
        f"{j['dept']} must finish by {j['finish_by']}"
        for j in jobs if j.get("finish_by") and not _is_fixed(j, today)
    ] + [
        f"{j['dept']} cannot move ({'emergency' if j.get('emergency') else 'already started'})"
        for j in jobs if _is_fixed(j, today)
    ]
    return "No dates fit: " + "; ".join(reasons) + "."


def _result(new_job, jobs, filed, starts, original, recommended, problem):
    rows = []
    for i, job in enumerate(jobs):
        row = {
            "id": job["id"],
            "dept": job["dept"],
            "original_start": filed[i].isoformat(),
            "original_end": _last_day(filed[i], job).isoformat(),
            "recommended_start": None,
            "recommended_end": None,
            "waiting_days": None,
        }
        if starts:
            row["recommended_start"] = starts[i].isoformat()
            row["recommended_end"] = _last_day(starts[i], job).isoformat()
            row["waiting_days"] = (starts[i] - filed[i]).days
        rows.append(row)

    if problem:
        status = "manual"
        to_contact = jobs
        message = problem + " Coordinate manually with the departments listed."
    else:
        moved = [j for i, j in enumerate(jobs) if starts[i] != filed[i]]
        status = "reschedule" if moved else "keep"
        to_contact = moved
        message = (
            "Best candidate schedule: "
            + "; ".join(f"{r['dept']} starts {r['recommended_start']}, {r['waiting_days']} days later"
                        for r in rows if r["waiting_days"]) + "."
            if moved else "Keep the filed dates. No cheaper schedule was found."
        )
    return {
        "status": status,
        "message": message,
        "contact": sorted({j["dept"] for j in to_contact if j["dept"] != new_job["dept"]}),
        "jobs": rows,
        "original": original,
        "recommended": recommended,
        "restoration_saving": recommended and original["restoration_cost"] - recommended["restoration_cost"],
        "net_saving": recommended and original["total"] - recommended["total"],
    }
