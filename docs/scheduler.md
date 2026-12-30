# Scheduler and costs (Ashhh)

Call this from the API after a job is submitted:

```python
from app.services.scheduler import recommend

result = recommend(new_job, other_jobs)  # plain dicts, e.g. dict(sqlite_row)
```

`other_jobs` can be every job in the database. The scheduler picks out the linked ones.

## Job fields

| Field | Type | Notes |
| --- | --- | --- |
| `id`, `road_id` | integer | `id` must be unique, including the new job's |
| `dept` | text | Shown as the department to contact |
| `kind` | text | `dig` (utility) or `lay` (road surface) |
| `start_date` | text | `YYYY-MM-DD` |
| `days` | integer | Above 0 |
| `from_m`, `to_m` | integer | Metres along the road, `to_m` above `from_m` |
| `emergency` | boolean | Optional |
| `finish_by` | text | Optional, `YYYY-MM-DD`, last allowed working day |

The API must validate these before calling. The scheduler does not check them again.

## Result

| Field | Meaning |
| --- | --- |
| `status` | `keep`, `reschedule` or `manual` (no dates fit, or more than seven linked jobs) |
| `message` | One sentence to show the user |
| `contact` | Other departments to call |
| `one_call` | Null, or the one request worth making: `id`, `dept`, `days_earlier`, `start`, `extra_saving` |
| `compared` | Up to five cheapest schedules, cheapest first: `starts` (same order as `jobs`) plus the four cost fields. Empty for `manual` |
| `waiting_price_range` | `from` and `to`: rupees per waiting day between which the advice stays the cheapest. `to` is null when there is no upper limit. Null for `manual` |
| `jobs` | Original and recommended start, end and waiting days, for the timeline |
| `original`, `recommended` | `restoration_cost`, `waiting_days`, `waiting_cost`, `total` |
| `restoration_saving`, `net_saving` | Rupees. Net saving includes waiting, and is negative when separating two crews costs money |

For `manual`, `recommended`, both savings and the recommended dates are null. End dates are the last working day.

## Rules

- Jobs only move later. Emergencies and work already under way never move.
- `one_call` asks one utility to start up to 30 days earlier, so a new road is not cut. It is a request, not part of the recommended dates, and `extra_saving` comes on top of `net_saving`.
- Two jobs on the same metres never run at once.
- A dig pays for surface restoration unless a later road-laying job covers those metres.
- Up to seven linked jobs. The search builds the most promising order first and skips orders that cannot win, and tests check it against trying every order. Call the result the "best candidate schedule".
- Rates are in `app/services/costs.py` and are estimates: Rs 1,540 per metre is 3.5 m x Rs 440 (item 8, interior roads) in the [2020-21 rate list](https://chennaicorporation.gov.in/RoadCut/Rates.pdf), and Rs 2,000 per waiting day is a guess. `waiting_price_range` shows how wrong that guess can be before the advice changes.

Conflict warnings, including "new road gets cut" and "two utilities could coordinate", belong to `conflicts.py`.

## Tests

```
python -m pytest
```
