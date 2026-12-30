"""Estimated cost of a schedule. All rates are estimates, not current government prices."""

RATES = {
    # 3.5 m relaid width x Rs 440 per m2: item 8 (interior roads, with milling) of
    # https://chennaicorporation.gov.in/RoadCut/Rates.pdf, 2020-21.
    "restoration_per_m": 1540,
    # A guess, so that waiting is never treated as free. Agree on a value before the demo.
    "waiting_per_day": 2000,
}


def overlap_m(a, b):
    """Metres shared by two jobs on the same road. Zero or less means none."""
    return min(a["to_m"], b["to_m"]) - max(a["from_m"], b["from_m"])


def unrestored_m(dig, later_lays):
    """Metres of a dig that no later road-laying job will cover."""
    pieces = [(dig["from_m"], dig["to_m"])]
    for lay in later_lays:
        pieces = [
            (lo, hi)
            for a, b in pieces
            for lo, hi in ((a, min(b, lay["from_m"])), (max(a, lay["to_m"]), b))
            if hi > lo
        ]
    return sum(b - a for a, b in pieces)


def schedule_cost(jobs, starts, filed, rates=RATES):
    """Cost of running jobs[i] from starts[i], when it was filed for filed[i] (dates).

    Trench refilling is left out: it is paid in every order, so it is never a saving.
    """
    metres = 0
    for i, job in enumerate(jobs):
        if job["kind"] == "dig":
            later = [
                other for k, other in enumerate(jobs)
                if other["kind"] == "lay" and (starts[k] - starts[i]).days >= job["days"]
            ]
            metres += unrestored_m(job, later)
    waiting_days = sum((s - f).days for s, f in zip(starts, filed))
    restoration = metres * rates["restoration_per_m"]
    waiting = waiting_days * rates["waiting_per_day"]
    return {
        "restoration_cost": restoration,
        "waiting_days": waiting_days,
        "waiting_cost": waiting,
        "total": restoration + waiting,
    }
