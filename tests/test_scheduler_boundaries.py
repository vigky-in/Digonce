"""Demo cases, limits and price edges for the scheduler. See docs/scheduler-verification.md."""
import random
from datetime import date, timedelta

import pytest

from app.services import scheduler
from app.services.costs import RATES, overlap_m
from app.services.scheduler import recommend

TODAY = date(2027, 1, 1)


def job(id, dept, kind, start, days, from_m, to_m, **extra):
    return dict(id=id, road_id=1, dept=dept, kind=kind, start_date=start, days=days,
                from_m=from_m, to_m=to_m, **extra)


def road(**extra):
    return {**job(1, "Corporation", "lay", "2027-02-01", 3, 0, 500), **extra}


def water(**extra):
    return {**job(2, "Metrowater", "dig", "2027-02-15", 5, 100, 300), **extra}


def power():
    return job(3, "Electricity", "dig", "2027-02-22", 2, 350, 450)


def digs(count, same_day=False):
    return [job(i, "Metrowater", "dig",
                (date(2027, 2, 1) + timedelta(days=0 if same_day else i)).isoformat(), 1, 100, 200)
            for i in range(count)]


def run(new, *others, **kw):
    return recommend(new, list(others), today=TODAY, **kw)


def dates(result):
    return {j["id"]: (j["recommended_start"], j["recommended_end"]) for j in result["jobs"]}


def test_anna_nagar():
    r = run(water(), road(), power())
    assert r["status"] == "reschedule" and r["contact"] == ["Corporation"]
    assert dates(r) == {1: ("2027-02-24", "2027-02-26"), 2: ("2027-02-15", "2027-02-19"),
                        3: ("2027-02-22", "2027-02-23")}
    assert r["net_saving"] == 300 * 1540 - 23 * 2000 == 416_000
    assert r["waiting_price_range"] == {"from": 0, "to": 20_086}


def test_long_delay_keeps_dates_and_has_no_upper_price():
    r = run(water(start_date="2028-02-15"), road())
    assert r["status"] == "keep" and r["net_saving"] == 0
    assert r["waiting_price_range"] == {"from": 803, "to": None}


def test_deadline_offers_a_call_without_booking_it():
    r = run(road(finish_by="2027-02-10"), water())
    assert r["status"] == "keep" and r["net_saving"] == 0
    assert r["one_call"] == {"id": 2, "dept": "Metrowater", "days_earlier": 12,
                             "start": "2027-02-03", "extra_saving": 294_000}
    assert dates(r)[2] == ("2027-02-15", "2027-02-19")


def test_impossible_deadlines_return_nulls_not_zeros():
    r = run(water(start_date="2027-02-01", finish_by="2027-02-05"), road(finish_by="2027-02-03"))
    assert r["status"] == "manual"
    assert "Metrowater must finish by 2027-02-05" in r["message"]
    assert "Corporation must finish by 2027-02-03" in r["message"]
    for field in ("recommended", "restoration_saving", "net_saving", "waiting_price_range", "one_call"):
        assert r[field] is None, field


@pytest.mark.parametrize("price, status, total", [
    (20_086, "reschedule", 23 * 20_086),  # Rs 22 cheaper than the repair
    (20_087, "keep", 462_000),            # waiting would cost Rs 1 more than the repair
])
def test_advice_flips_at_the_price_limit(price, status, total):
    before = dict(RATES)
    r = run(water(), road(), power(), rates={**RATES, "waiting_per_day": price})
    assert r["status"] == status and r["recommended"]["total"] == total
    assert RATES == before


@pytest.mark.parametrize("same_day", [False, True])
def test_seven_linked_jobs_get_separate_days(same_day):
    r = run(*digs(7, same_day))
    assert r["status"] == ("reschedule" if same_day else "keep")
    assert len({j["id"] for j in r["jobs"]}) == 7
    assert len({start for start, _ in dates(r).values()}) == 7  # one-day jobs, so no crews overlap


def test_eight_linked_jobs_hit_the_search_limit_not_a_date_clash():
    r = run(*digs(8))
    assert r["status"] == "manual" and len(r["jobs"]) == 8
    assert "at most 7 can be compared" in r["message"] and "No dates fit" not in r["message"]
    assert r["recommended"] is None and r["net_saving"] is None


def test_unlinked_jobs_do_not_count_towards_the_limit():
    far = [{**j, "id": j["id"] + 100, "from_m": 300, "to_m": 400} for j in digs(5)]
    assert run(*digs(7), *far)["status"] == "keep"


@pytest.mark.parametrize("start", ["2027-02-02", "2027-02-15"])
def test_emergency_date_is_fixed(start):
    r = run(water(start_date=start, emergency=True), road(), power())
    assert dates(r)[2][0] == start and r["one_call"] is None


def test_two_clashing_emergencies_need_manual_coordination():
    r = run(water(emergency=True), {**water(emergency=True), "id": 4, "dept": "Electricity"})
    assert r["status"] == "manual" and "cannot move (emergency)" in r["message"]


def test_no_search_for_an_earlier_start_when_there_is_no_road_to_save(monkeypatch):
    # Seven same-day digs spent 2.1 of 2.3 s here, though the repair cost could not change.
    calls = []
    search = scheduler._cheapest
    monkeypatch.setattr(scheduler, "_cheapest", lambda *a: calls.append(1) or search(*a))
    assert run(*digs(7, same_day=True))["one_call"] is None
    assert len(calls) < 10


def test_random_seven_job_schedules_respect_every_limit():
    rng = random.Random(7)
    for _ in range(25):
        jobs = []
        for i in range(7):
            start = date(2027, 2, 1) + timedelta(days=rng.randrange(20))
            extra = {}
            if rng.random() < .15:
                extra["emergency"] = True
            elif rng.random() < .3:
                extra["finish_by"] = (start + timedelta(days=rng.randrange(10, 40))).isoformat()
            a = rng.randrange(300)
            jobs.append(job(i, f"D{i}", rng.choice(["dig", "dig", "lay"]), start.isoformat(),
                            rng.randint(1, 6), a, a + rng.randint(50, 200), **extra))
        r = run(*jobs)
        if r["status"] == "manual":
            continue
        by_id = {j["id"]: j for j in jobs}
        booked = dates(r)
        for id, (start, end) in booked.items():
            filed = by_id[id]
            assert start >= filed["start_date"] and end <= filed.get("finish_by", "9999")
            assert not filed.get("emergency") or start == filed["start_date"]
            for other, (start2, end2) in booked.items():
                if other != id and overlap_m(filed, by_id[other]) > 0:
                    assert end < start2 or end2 < start
        assert r["net_saving"] == r["original"]["total"] - r["recommended"]["total"]
