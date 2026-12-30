"""Best candidate schedule for a new job and the jobs it affects. See docs/scheduler.md."""

from datetime import date, timedelta
from itertools import permutations

from app.services.costs import RATES, overlap_m, schedule_cost

# shortcut: tries every order (4 jobs = 24), use a smarter search before raising this.
MAX_JOBS = 4
MAX_DAYS_EARLIER = 30


def recommend(new_job, other_jobs, rates=RATES, today=None):
    today = today or date.today()
    jobs = _affected(new_job, other_jobs, today)
    filed = [_start(j) for j in jobs]
    original = schedule_cost(jobs, filed, filed, rates)

    if len(jobs) > MAX_JOBS:
        return _result(new_job, jobs, filed, None, original, None,
                       f"{len(jobs)} jobs are linked here; at most {MAX_JOBS} can be compared.")

    schedules = _schedules(jobs, filed, rates, today)
    if not schedules:
        return _result(new_job, jobs, filed, None, original, None,
                       _why_infeasible(jobs, filed, today))
    starts, cost = schedules[0]
    return _result(new_job, jobs, filed, starts, original, cost, None,
                   _one_call(jobs, filed, cost, rates, today), schedules)


def _schedules(jobs, filed, rates, today):
    """Every order that fits, as distinct (starts, cost) pairs, cheapest first."""
    found = {}
    for order in permutations(range(len(jobs))):
        starts = _place(jobs, filed, order, today)
        if starts:
            found[tuple(starts)] = schedule_cost(jobs, starts, filed, rates)
    return sorted(found.items(), key=lambda item: (
        item[1]["total"], sum(s != f for s, f in zip(item[0], filed))))


def _price_range(schedules):
    """Waiting prices per day between which the first schedule stays the cheapest."""
    best = schedules[0][1]
    low, high = 0, None
    for _, other in schedules[1:]:
        repair = other["restoration_cost"] - best["restoration_cost"]
        days = best["waiting_days"] - other["waiting_days"]
        if days > 0:
            high = repair // days if high is None else min(high, repair // days)
        elif days < 0:
            low = max(low, -(-repair // days))
    return {"from": low, "to": high}


def _one_call(jobs, filed, now, rates, today):
    """The shortest move earlier, by one utility, that gets 80% of the best extra saving.

    Only offered when it avoids cutting a new road. The utility has to agree, so it is
    a request and never part of the recommended schedule.
    """
    options = []
    for i, job in enumerate(jobs):
        if job["kind"] != "dig" or _is_fixed(job, today):
            continue
        for days in range(1, min(MAX_DAYS_EARLIER, (filed[i] - today).days) + 1):
            start = filed[i] - timedelta(days=days)
            schedules = _schedules(jobs, filed[:i] + [start] + filed[i + 1:], rates, today)
            if schedules and schedules[0][1]["restoration_cost"] < now["restoration_cost"]:
                options.append({
                    "id": job["id"],
                    "dept": job["dept"],
                    "days_earlier": days,
                    "start": start.isoformat(),
                    "extra_saving": now["total"] - schedules[0][1]["total"],
                })
    top = max((o["extra_saving"] for o in options), default=0)
    if top <= 0:
        return None
    return min((o for o in options if o["extra_saving"] >= 0.8 * top),
               key=lambda o: (o["days_earlier"], -o["extra_saving"]))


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


def _result(new_job, jobs, filed, starts, original, recommended, problem, one_call=None, schedules=()):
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
        if one_call:
            to_contact = to_contact + [j for j in jobs if j["id"] == one_call["id"]]
            message += (f" Or ask {one_call['dept']} to start {one_call['days_earlier']} days earlier,"
                        f" on {one_call['start']}, to save more.")
    return {
        "status": status,
        "message": message,
        "contact": sorted({j["dept"] for j in to_contact if j["dept"] != new_job["dept"]}),
        "jobs": rows,
        "one_call": one_call,
        "compared": [{"starts": [s.isoformat() for s in starts], **cost} for starts, cost in schedules],
        "waiting_price_range": _price_range(schedules) if schedules else None,
        "original": original,
        "recommended": recommended,
        "restoration_saving": recommended and original["restoration_cost"] - recommended["restoration_cost"],
        "net_saving": recommended and original["total"] - recommended["total"],
    }
