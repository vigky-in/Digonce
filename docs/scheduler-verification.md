# Scheduler verification

Checked on 1 January 2027, starting from `integration/frontend-backend` at `26b0169`, with Python 3.14 on Windows. All jobs are simulated.

```powershell
.\.venv\Scripts\python.exe -m pytest -q
```

Before: 50 passed. After: 65 passed (15 new, in `tests/test_scheduler_boundaries.py`).

## Results

All cases use `today = 2027-01-01`.

| Case | Status | Result |
| --- | --- | --- |
| Anna Nagar | `reschedule` | Corporation moves to 24–26 Feb. Net saving ₹4,16,000. Same advice from ₹0 to ₹20,086 a day |
| Water job a year later | `keep` | Net saving ₹0. Same advice from ₹803 a day, no upper limit |
| Road must finish by 10 Feb | `keep` | Optional call: Metrowater starts 12 days earlier, on 3 Feb, for an estimated ₹2,94,000 more |
| Two deadlines that clash | `manual` | Names both deadlines. Savings, dates and price range are null |
| Seven linked digs | `keep` | Seven different days, no crews together |
| Seven digs filed for one day | `reschedule` | Spread over seven days, extra cost ₹42,000 |
| Eight linked digs | `manual` | "at most 7 can be compared". The dates themselves are possible |
| Emergency | `reschedule` | The emergency keeps its date, the road crew moves |

### The ₹20,086 limit

| Waiting price | Move the road crew | Keep the filed dates | Advice |
| --- | --- | --- | --- |
| ₹20,086 a day | 23 days = ₹4,61,978 | ₹4,62,000 | Move, ₹22 cheaper |
| ₹20,087 a day | 23 days = ₹4,62,001 | ₹4,62,000 | Keep, ₹1 cheaper |

So the 24 February plan is no longer the cheapest at ₹20,087.

## One fix

Seven digs filed for the same day took 2.3 seconds. The scheduler tried 210 earlier starts to save a new road, but no road job was involved, so none could help. It now skips that search, and the case takes 0.14 seconds. No result changes. Across 572 random seven-job cases the slowest took 0.74 seconds.

## Judge questions

**How do you get ₹4,16,000?** Moving the paving avoids repairing 300 m of new road at ₹1,540 a metre, which is ₹4,62,000. The road crew waits 23 days at ₹2,000, which is ₹46,000. The difference is ₹4,16,000.

**Where does ₹1,540 come from?** ₹440 per m² × 3.5 m width, from the Corporation's 2020–21 rate list. It is a historical rate, so the saving is an estimate.

**Is ₹2,000 a day official?** No. It is our assumption. The Anna Nagar advice stays the same up to ₹20,086 a day, about ten times higher.

**Why does it sometimes say "manual"?** There are two reasons. Fixed dates or deadlines clash, so no order works. Or more than seven jobs are linked, which is more than we compare. The message says which.

**Has a department agreed to this?** No. Every result is a suggestion. Filed dates never change by themselves.

**Does the phone call suggestion save the most money?** Not always. It is the shortest earlier start that gets at least 80% of the best extra saving, because a small request is easier to accept.

## Still open

- The team has not agreed on ₹2,000 a day. Suggestion: keep it, call it an assumption, and show the price range beside it.
- The rates are from 2020–21. Ask the Corporation for current ones before quoting savings outside the demo.
