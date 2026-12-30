import random
from datetime import date, timedelta
from itertools import permutations, product

from app.services.costs import RATES, overlap_m, schedule_cost
from app.services.scheduler import recommend

TODAY = date(2027, 1, 1)


def job(id, dept, kind, start, days, from_m, to_m, road_id=1, **extra):
    return dict(id=id, dept=dept, kind=kind, start_date=start, days=days,
                from_m=from_m, to_m=to_m, road_id=road_id, **extra)


ROAD = job(1, "Road crew", "lay", "2027-02-01", 3, 0, 500)
WATER = job(2, "Metrowater", "dig", "2027-02-15", 5, 100, 300)
POWER = job(3, "Electricity", "dig", "2027-02-22", 2, 350, 450)


def run(new, *others, **kw):
    return recommend(new, list(others), today=TODAY, **kw)


def start_of(result, id):
    return next(j["recommended_start"] for j in result["jobs"] if j["id"] == id)


def test_anna_nagar_road_goes_last():
    r = run(WATER, ROAD, POWER)  # POWER is only linked to WATER through ROAD
    assert r["status"] == "reschedule"
    assert start_of(r, 1) == "2027-02-24"
    assert r["restoration_saving"] == 462_000
    assert r["recommended"]["waiting_cost"] == 46_000
    assert r["net_saving"] == 416_000
    assert r["contact"] == ["Road crew"]


def test_different_roads_keep_dates():
    r = run(WATER, {**ROAD, "road_id": 2})
    assert r["status"] == "keep" and len(r["jobs"]) == 1 and r["contact"] == []


def test_different_sections_and_touching_sections_keep_dates():
    r = run(WATER, POWER, job(4, "Gas", "dig", "2027-02-15", 5, 300, 350))
    assert r["status"] == "keep" and len(r["jobs"]) == 1


def test_simultaneous_crews_are_separated():
    r = run(WATER, job(4, "Gas", "dig", "2027-02-17", 4, 200, 400))
    assert r["status"] == "reschedule"
    assert start_of(r, 4) == "2027-02-20"
    assert r["net_saving"] == -6_000  # separating a clash can cost money; say so


def test_waiting_that_costs_more_than_the_repair_is_not_recommended():
    r = run({**WATER, "start_date": "2028-02-15"}, ROAD)
    assert r["status"] == "keep" and r["net_saving"] == 0


def test_emergency_is_never_delayed():
    burst = job(5, "Metrowater", "dig", "2027-02-02", 2, 100, 200, emergency=True)
    r = run(burst, ROAD)
    assert start_of(r, 5) == "2027-02-02"
    assert start_of(r, 1) == "2027-02-04"


def test_work_under_way_is_not_moved_and_finished_work_is_ignored():
    r = recommend(WATER, [ROAD], today=date(2027, 2, 2))
    assert r["status"] == "keep"
    r = recommend(WATER, [ROAD], today=date(2027, 2, 4))
    assert len(r["jobs"]) == 1


def test_no_feasible_schedule_explains_why():
    r = run({**WATER, "start_date": "2027-02-01", "finish_by": "2027-02-05"},
            {**ROAD, "finish_by": "2027-02-03"})
    assert r["status"] == "manual"
    assert "must finish by 2027-02-03" in r["message"]
    assert r["contact"] == ["Road crew"]
    assert r["recommended"] is None and r["net_saving"] is None


def test_finish_by_day_itself_is_allowed():
    assert run({**WATER, "finish_by": "2027-02-19"})["status"] == "keep"
    assert run({**WATER, "finish_by": "2027-02-18"})["status"] == "manual"


def test_more_than_seven_linked_jobs_goes_to_manual():
    digs = [job(i, f"D{i}", "dig", "2027-03-01", 2, 0, 100) for i in range(10, 17)]
    assert run(ROAD, *digs[:6])["status"] == "reschedule"
    assert run(ROAD, *digs)["status"] == "manual"


def test_rates_are_configurable():
    r = run(WATER, ROAD, POWER, rates={**RATES, "restoration_per_m": 100})
    assert r["status"] == "keep"


def test_one_call_asks_a_utility_to_come_earlier():
    # The road cannot wait for the water job, so it gets cut unless water moves up.
    road = {**ROAD, "finish_by": "2027-02-10"}
    r = run(road, WATER)
    assert r["status"] == "keep"
    assert r["one_call"] == {"id": 2, "dept": "Metrowater", "days_earlier": 12,
                             "start": "2027-02-03", "extra_saving": 294_000}
    assert r["contact"] == ["Metrowater"]
    # Doing what it says gives exactly the saving it promised.
    after = run(road, {**WATER, "start_date": "2027-02-03"})
    assert r["recommended"]["total"] - after["recommended"]["total"] == 294_000


def test_no_call_when_it_would_not_save_a_road_or_would_start_in_the_past():
    assert run(WATER, ROAD, POWER)["one_call"] is None
    assert run(WATER)["one_call"] is None
    road = {**ROAD, "finish_by": "2027-02-10"}
    assert recommend(road, [WATER], today=date(2027, 2, 1))["one_call"]["start"] == "2027-02-03"
    assert recommend(road, [{**WATER, "days": 9}], today=date(2027, 2, 1))["one_call"] is None
    assert run(road, {**WATER, "emergency": True})["one_call"] is None


def test_one_call_is_the_shortest_request_worth_most_of_the_saving():
    road = {**ROAD, "finish_by": "2027-02-10"}
    call = lambda water, **kw: run(road, {**WATER, "start_date": water}, **kw)["one_call"]
    assert call("2027-02-04")["days_earlier"] == 1
    assert call("2027-03-05")["days_earlier"] == 30
    assert call("2027-03-06") is None  # more than 30 days is too much to ask
    # Twelve days would be enough, but gets only 55% of the saving at this price.
    pricey = call("2027-02-15", rates={**RATES, "waiting_per_day": 20_000})
    assert (pricey["days_earlier"], pricey["extra_saving"]) == (16, 248_000)


def test_one_call_can_ask_for_today():
    road = {**ROAD, "start_date": "2027-01-05", "finish_by": "2027-01-08"}
    assert run(road, {**WATER, "start_date": "2027-01-10"})["one_call"]["start"] == "2027-01-01"


def test_exactly_four_jobs_are_compared_and_one_shared_metre_links_them():
    digs = [job(i, f"D{i}", "dig", "2027-03-01", 2, i, i + 101) for i in (100, 200, 300)]
    r = run(digs[0], *digs[1:], ROAD)
    assert r["status"] == "reschedule" and len(r["jobs"]) == 4
    assert len(run(digs[0], digs[1])["jobs"]) == 2


def test_saving_counts_only_the_metres_the_road_covers():
    r = run(ROAD, {**WATER, "from_m": 400, "to_m": 600})
    assert r["recommended"]["restoration_cost"] == 154_000
    assert r["restoration_saving"] == 154_000


def test_nothing_moves_when_moving_gains_nothing():
    later = job(4, "Gas", "dig", "2027-03-01", 2, 100, 300)
    assert run(later, WATER, rates={**RATES, "waiting_per_day": 0})["status"] == "keep"


def random_jobs(rng, count=3):
    jobs = []
    for i in range(count):
        a = rng.randrange(0, 4)
        start = TODAY + timedelta(days=rng.randrange(5))
        extra = {}
        if rng.random() < .25:
            extra["emergency"] = True
        elif rng.random() < .3:
            extra["finish_by"] = (start + timedelta(days=rng.randrange(8))).isoformat()
        jobs.append(job(i, f"D{i}", rng.choice(["dig", "lay"]), start.isoformat(),
                        rng.randint(1, 3), a, a + rng.randint(1, 4), **extra))
    return jobs


def test_compares_every_order_and_says_how_wrong_the_waiting_price_can_be():
    r = run(WATER, ROAD, POWER)
    assert [c["total"] for c in r["compared"]] == [46_000, 194_000, 378_000, 462_000]
    assert r["compared"][0]["starts"] == [j["recommended_start"] for j in r["jobs"]]
    road = next(j for j in r["jobs"] if j["id"] == ROAD["id"])
    assert (road["original_end"], road["recommended_end"]) == ("2027-02-03", "2027-02-26")
    # 4,62,000 of repairs / 23 days: ten times our guess before the advice changes.
    assert r["waiting_price_range"] == {"from": 0, "to": 20_086}


def test_advice_changes_exactly_outside_the_waiting_price_range():
    rng = random.Random(2)
    edges = 0
    for _ in range(600):
        jobs = random_jobs(rng)
        at = lambda price: run(jobs[0], *jobs[1:], rates={"restoration_per_m": 100, "waiting_per_day": price})
        got = at(60)
        if got["status"] == "manual":
            continue
        plan, span = got["recommended"], got["waiting_price_range"]
        still_best = lambda price: at(price)["recommended"]["total"] == (
            plan["restoration_cost"] + plan["waiting_days"] * price)
        assert span["from"] <= 60 and still_best(span["from"])
        if span["from"]:
            edges += 1
            assert not still_best(span["from"] - 1)
        if span["to"] is None:
            assert still_best(10**9)
        else:
            edges += 1
            assert span["to"] >= 60 and still_best(span["to"]) and not still_best(span["to"] + 1)
    assert edges > 50


def test_skipping_orders_gives_the_same_answer_as_trying_them_all():
    rng = random.Random(3)
    rates = {"restoration_per_m": 100, "waiting_per_day": 60}
    for _ in range(60):
        jobs = random_jobs(rng, 5)
        got = run(jobs[0], *jobs[1:], rates=rates)
        group = [next(j for j in jobs if j["id"] == row["id"]) for row in got["jobs"]]
        filed = [date.fromisoformat(j["start_date"]) for j in group]
        schedules = {}
        for order in permutations(range(len(group))):
            starts = {}
            for i in order:
                starts[i] = max([filed[i]] + [starts[k] + timedelta(days=group[k]["days"])
                                              for k in starts if overlap_m(group[i], group[k]) > 0])
            in_order = tuple(starts[i] for i in range(len(group)))
            if all(s == f if j.get("emergency") else
                   (s + timedelta(days=j["days"] - 1)).isoformat() <= j.get("finish_by", "9999")
                   for s, f, j in zip(in_order, filed, group)):
                schedules[in_order] = schedule_cost(group, in_order, filed, rates)["total"]
        assert [c["total"] for c in got["compared"]] == sorted(schedules.values())[:5]


def test_matches_trying_every_day():
    rng = random.Random(1)
    rates = {"restoration_per_m": 100, "waiting_per_day": 60}
    for _ in range(150):
        jobs = random_jobs(rng)
        got = run(jobs[0], *jobs[1:], rates=rates)
        group = [next(j for j in jobs if j["id"] == row["id"]) for row in got["jobs"]]
        filed = [date.fromisoformat(j["start_date"]) for j in group]
        totals = []
        for delays in product(range(13), repeat=len(group)):
            starts = [f + timedelta(days=d) for f, d in zip(filed, delays)]
            ends = [s + timedelta(days=j["days"]) for s, j in zip(starts, group)]
            if any(d and j.get("emergency") for d, j in zip(delays, group)):
                continue
            if any(j.get("finish_by") and (e - timedelta(days=1)).isoformat() > j["finish_by"]
                   for e, j in zip(ends, group)):
                continue
            if any(overlap_m(group[x], group[y]) > 0 and starts[x] < ends[y] and starts[y] < ends[x]
                   for x in range(len(group)) for y in range(x)):
                continue
            totals.append(schedule_cost(group, starts, filed, rates)["total"])
        assert (got["recommended"] and got["recommended"]["total"]) == min(totals, default=None)
