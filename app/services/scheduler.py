"""Best candidate schedule for a new job and the jobs it affects. See docs/scheduler.md."""

import math
from datetime import date, timedelta
from fractions import Fraction
from heapq import heappop, heappush

from app.sample import planning_day
from app.services.costs import RATES, overlap_m, schedule_cost, unrestored_m

# shortcut: 7 linked jobs usually take under 0.5 s and rarely up to 0.9 s, speed up _one_call before raising this.
MAX_JOBS = 7
MAX_COMPARED = 5
MAX_DAYS_EARLIER = 30


def recommend(new_job, other_jobs, rates=RATES, today=None):
    today = today or planning_day(date.today())
    jobs = _affected(new_job, other_jobs, today)
    filed = [_start(j) for j in jobs]
    original = schedule_cost(jobs, filed, filed, rates)

    if len(jobs) > MAX_JOBS:
        return _result(new_job, jobs, filed, None, original, None,
                       f"{len(jobs)} jobs are linked here; at most {MAX_JOBS} can be compared.")

    schedules = _cheapest(jobs, filed, rates, today, MAX_COMPARED)
    if not schedules:
        return _result(new_job, jobs, filed, None, original, None,
                       _why_infeasible(jobs, filed, today))
    starts, cost = schedules[0]
    return _result(new_job, jobs, filed, starts, original, cost, None,
                   _one_call(jobs, filed, cost, rates, today), schedules,
                   _price_range(jobs, filed, cost, rates, today))


def _cheapest(jobs, filed, rates, today, count=1):
    """The cheapest distinct (starts, cost) pairs, cheapest first. Empty if no order fits.

    Best-first branch and bound: always extend the part-built schedule with the lowest
    possible final cost, so the first one completed is the cheapest.
    """
    everyone = range(len(jobs))
    lengths = [timedelta(days=j["days"]) for j in jobs]
    latest = [_latest_start(j, f, today) for j, f in zip(jobs, filed)]
    shares = [[k for k in everyone if k != i and overlap_m(jobs[i], jobs[k]) > 0] for i in everyone]
    lays = [[k for k in shares[i] if jobs[k]["kind"] == "lay"] for i in everyone]
    found, heap, seen, metres = [], [], set(), {}

    def cut_metres(i, covers):
        if (i, covers) not in metres:
            metres[i, covers] = unrestored_m(jobs[i], [jobs[k] for k in covers])
        return metres[i, covers]

    def push(starts):
        """Queue a part-built schedule under the least it can cost, unless it breaks a limit."""
        if starts in seen:
            return
        seen.add(starts)
        earliest = [
            starts[i] or max([filed[i]] + [starts[k] + lengths[k] for k in shares[i] if starts[k]])
            for i in everyone
        ]
        if any(e > last for e, last in zip(earliest, latest)):
            return
        # A road not placed yet may still cover a dig. One already placed can only do so
        # if the dig was placed before it.
        cut = sum(
            cut_metres(i, tuple(k for k in lays[i] if not starts[k] or (starts[i] and starts[k] > starts[i])))
            for i in everyone if jobs[i]["kind"] == "dig"
        )
        waits = [(e - f).days for e, f in zip(earliest, filed)]
        cost = cut * rates["restoration_per_m"] + sum(waits) * rates["waiting_per_day"]
        heappush(heap, (cost, sum(w > 0 for w in waits), starts.count(None), len(seen), starts, earliest))

    push((None,) * len(jobs))
    while heap and len(found) < count:
        *_, starts, earliest = heappop(heap)
        waiting = [i for i in everyone if starts[i] is None]
        if not waiting:
            found.append((starts, schedule_cost(jobs, starts, filed, rates)))
            continue
        # A job that shares no metres with the others still waiting can go in right away.
        free = [i for i in waiting if not any(starts[k] is None for k in shares[i])]
        for i in free[:1] or waiting:
            push(starts[:i] + (earliest[i],) + starts[i + 1:])
    return found


def _latest_start(job, filed, today):
    if _is_fixed(job, today):
        return filed
    if job.get("finish_by"):
        return date.fromisoformat(job["finish_by"]) - timedelta(days=job["days"] - 1)
    return date.max


def _price_range(jobs, filed, best, rates, today):
    """Waiting prices per day between which the recommended schedule stays the cheapest."""
    def limit(price):
        # Start from an extreme price and step back to where the best rival only ties.
        while True:
            rival = _cheapest(jobs, filed, {**rates, "waiting_per_day": price}, today)[0][1]
            if rival["total"] >= best["restoration_cost"] + best["waiting_days"] * price:
                return price
            price = (Fraction(rival["restoration_cost"] - best["restoration_cost"])
                     / (best["waiting_days"] - rival["waiting_days"]))

    # Above this price one waiting day costs more than every possible repair.
    extreme = rates["restoration_per_m"] * sum(j["to_m"] - j["from_m"] for j in jobs) + 1
    high = limit(extreme)
    return {"from": math.ceil(limit(0)), "to": None if high == extreme else math.floor(high)}


def _one_call(jobs, filed, now, rates, today):
    """The shortest move earlier, by one utility, that gets 80% of the best extra saving.

    Only offered when it avoids cutting a new road. The utility has to agree, so it is
    a request and never part of the recommended schedule.
    """
    if not now["restoration_cost"] or all(j["kind"] == "dig" for j in jobs):
        return None
    options = []
    for i, job in enumerate(jobs):
        if job["kind"] != "dig" or _is_fixed(job, today):
            continue
        for days in range(1, min(MAX_DAYS_EARLIER, (filed[i] - today).days) + 1):
            start = filed[i] - timedelta(days=days)
            schedules = _cheapest(jobs, filed[:i] + [start] + filed[i + 1:], rates, today)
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


def _result(new_job, jobs, filed, starts, original, recommended, problem, one_call=None,
            schedules=(), price_range=None):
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
        "waiting_price_range": price_range,
        "original": original,
        "recommended": recommended,
        "restoration_saving": recommended and original["restoration_cost"] - recommended["restoration_cost"],
        "net_saving": recommended and original["total"] - recommended["total"],
    }
