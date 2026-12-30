# Ashhh: Algorithm & Optimization framework

**Goal:** given a new roadwork job, return better dates, the estimated rupees saved, and who to call.

**Owns:** `app/services/scheduler.py`, `app/services/costs.py`, `tests/test_scheduler.py`, `docs/scheduler.md`

**Does not own:** database, API, input checks and conflict warnings (Member 1); form, map and timeline (Member 3).

## How it works

1. Take the new job and find every unfinished job linked to it by shared metres.
2. Try every order of those jobs, up to four.
3. Give each job its earliest allowed date in that order. Drop orders that break a finish-by date or move an emergency.
4. Price each order: restoration cost + waiting cost.
5. Return the cheapest as the "best candidate schedule", or explain why none fits.

## Tasks

### Day 1: Foundation
- [x] Work out expected results for the test cases
- [x] Write the data format (`docs/scheduler.md`)
- [ ] Get both teammates to agree to the data format
- [ ] Agree on the waiting price as a team (now Rs 2,000 a day, a guess)

### Day 2: Core
- [x] Schedule generation
- [x] Restoration cost and waiting days
- [x] Recommendation and department to contact

### Day 3: Integration
- [x] Emergencies, finish-by dates and "no dates fit"
- [ ] With Member 1: the API calls `recommend()` and returns its result
- [ ] With Member 3: the timeline, savings and contact show the same numbers as the tests
- [ ] Freeze features

### Day 4: Launch
- [ ] Run all tests on the merged code
- [ ] Try the deployed app with the three demo cases below
- [ ] Practise the judge questions

### P1: only after the whole app works
- [ ] Monsoon ban as blocked dates
- [ ] Shared-trench savings, marked "needs engineering approval"

## Demo cases

| Case | Expected result |
| --- | --- |
| Road 1 Feb, water 15 Feb, power 22 Feb (2027) | Road moves to 24 Feb, net saving Rs 4,16,000 |
| Water job a year after the road | Keep dates: waiting costs more than the repair |
| Two crews who both must finish the same week | No dates fit, coordinate manually |

## Judge questions

- **Is this the best schedule?** It is the best candidate under our rules and rates. Tests compare it with trying every day on 150 random cases.
- **Why would a department wait?** Waiting has a price. If waiting costs more than the repair, we say keep the dates.
- **Are the savings real?** They are estimates. The repair rate comes from the 2020-21 list, and the waiting price is our assumption.
- **What about a burst pipe?** Emergencies are never delayed. Other jobs move around them.

## Done when

The merged app gives the three demo results above, all tests pass, and Ashhh can explain the five steps without notes.
