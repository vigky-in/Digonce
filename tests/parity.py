"""Compare the Python scheduler with the page's copy in netlify-site/scheduler.js on random cases.

python tests/parity.py [cases] [seed]   needs Node.js
"""
import json
import random
import subprocess
import sys
from collections import Counter
from concurrent.futures import ProcessPoolExecutor
from datetime import date, timedelta
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
from app.services.costs import RATES  # noqa: E402
from app.services.scheduler import recommend  # noqa: E402

TODAY = date(2027, 1, 1)
NODE = """
const fs = require('fs'); require(process.argv[1]); const { rates, today, cases } = JSON.parse(fs.readFileSync(0));
console.log(JSON.stringify(cases.map(jobs => DIGONCE_SCHEDULER.recommend(jobs[0], jobs, rates, today))));
"""


def case(seed):
    """One new job and up to eight others. Small grids make ties and impossible dates common."""
    r = random.Random(seed)
    step = r.choice([1, 50, 100])
    window = r.choice([3, 12, 40, 400])
    jobs = []
    for i in range(r.choice([1, 2, 2, 3, 3, 3, 4, 4, 5, 6, 7, 8, 9])):
        a, b = sorted(r.sample(range(0, 501, step), 2))
        days = r.choice([1, 2, 3, 5, r.randint(1, 30)])
        start = TODAY + timedelta(days=r.randint(-3 if r.random() < .15 else 0, window))
        end = start + timedelta(days=days - 1)
        jobs.append({
            "id": i + 1, "road_id": 1 if r.random() < .95 else 2,
            "dept": r.choice(["Corporation", "Metrowater", "Electricity", "Gas", "Telecom"]),
            "kind": r.choice(["dig", "dig", "lay"]), "start_date": start.isoformat(), "days": days,
            "from_m": a, "to_m": b, "emergency": r.random() < .1,
            "finish_by": (end + timedelta(days=r.randint(-1, 15))).isoformat() if r.random() < .25 else None,
        })
    return jobs


def chunk(seeds):
    cases = [case(s) for s in seeds]
    ours = [recommend(jobs[0], jobs, today=TODAY) for jobs in cases]
    sent = json.dumps({"rates": RATES, "today": TODAY.isoformat(), "cases": cases})
    done = subprocess.run(["node", "-e", NODE, str(ROOT / "netlify-site" / "scheduler.js")], input=sent,
                          capture_output=True, text=True, encoding="utf-8", check=True)
    theirs = json.loads(done.stdout)
    wrong = [s for s, a, b in zip(seeds, ours, theirs, strict=True) if a != b]
    kinds = Counter()
    for jobs, a in zip(cases, ours):
        kinds[a["status"]] += 1
        kinds["one call"] += bool(a["one_call"])
        kinds["emergency"] += any(j["emergency"] for j in jobs)
        kinds["deadline"] += any(j["finish_by"] for j in jobs)
        kinds["tied best"] += len(a["compared"]) > 1 and a["compared"][0]["total"] == a["compared"][1]["total"]
        kinds["7 linked"] += len(a["jobs"]) == 7
        kinds["more than 7"] += len(a["jobs"]) > 7
    return wrong, kinds


def compare(count, seed=0, workers=1):
    seeds = list(range(seed, seed + count))
    parts = [seeds[i:i + 50] for i in range(0, count, 50)]
    if workers == 1:
        results = list(map(chunk, parts))
    else:
        with ProcessPoolExecutor(workers) as pool:
            results = list(pool.map(chunk, parts))
    return sum((w for w, _ in results), []), sum((k for _, k in results), Counter())


if __name__ == "__main__":
    count, seed = (int(a) for a in (sys.argv[1:] + ["5000", "0"][len(sys.argv) - 1:]))
    wrong, kinds = compare(count, seed, workers=4)
    print(f"{count} cases, {len(wrong)} different", wrong[:10])
    print(dict(kinds))
    sys.exit(bool(wrong))
