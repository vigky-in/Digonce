# Ashhh: Algorithm & Optimization framework

**Goal:** given a new roadwork job, return better dates, the estimated rupees saved, and who to call.

**Owns:** `app/services/scheduler.py`, `app/services/costs.py`, `tests/test_scheduler.py`, `docs/scheduler.md`

**Does not own:** database, API, input checks and conflict warnings (Member 1); form, map and timeline (Member 3).

## How it works

1. Take the new job and find every unfinished job linked to it by shared metres.
2. Search the orders of those jobs, up to seven. Always continue the order with the lowest possible cost.
3. Give each job its earliest allowed date in that order. Skip orders that cannot win, and drop orders that break a finish-by date or move an emergency.
4. Price each order: restoration cost + waiting cost.
5. Return the cheapest as the "best candidate schedule", or explain why none fits.
6. If a new road would still be cut, suggest the one phone call that avoids it.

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
- [x] The shortest phone call that gets most of the extra saving
- [x] The cheapest orders compared, and how wrong the waiting price can be

### Day 3: Integration
- [x] Emergencies, finish-by dates and "no dates fit"
- [x] With Member 1: the API calls `recommend()` and returns its result
- [ ] With Member 3: the timeline, savings and contact show the same numbers as the tests
- [ ] Freeze features

### Day 4: Launch
- [ ] Run all tests on the merged code
- [ ] Try the deployed app with the demo cases below
- [ ] Practise the judge questions

### P1: only after the whole app works
- [ ] Monsoon ban as blocked dates
- [ ] Shared-trench savings, marked "needs engineering approval"

## Demo cases

| Case | Expected result |
| --- | --- |
| Road 1 Feb, water 15 Feb, power 22 Feb (2027) | Road moves to 24 Feb, net saving Rs 4,16,000 |
| Water job a year after the road | Keep dates: waiting costs more than the repair |
| Road 1 Feb that must finish by 10 Feb, water 15 Feb (2027) | Call Metrowater: start 12 days earlier, saves Rs 2,94,000 more |
| Two crews who both must finish the same week | No dates fit, coordinate manually |

## Judge questions

- **Is this the best schedule?** It is the best candidate under our rules and rates. Tests compare it with trying every day on 150 random cases.
- **Do you try every order?** We don't need to. We know the least each part-built order can cost, so we skip the ones that cannot win (best-first branch and bound). Tests get the same answers from trying every order.
- **Why would a department wait?** Waiting has a price. If waiting costs more than the repair, we say keep the dates.
- **Are the savings real?** They are estimates. The repair rate is item 8 of the Corporation's 2020-21 list (Rs 440 per m2) x 3.5 m width. The waiting price is our assumption.
- **What if your waiting price is wrong?** In the Anna Nagar example the advice stays the same up to Rs 20,086 a day, ten times our guess. The app works this limit out for every case.
- **What about a burst pipe?** Emergencies are never delayed. Other jobs move around them.

## Done when

The merged app gives the demo results above, all tests pass, and Ashhh can explain the six steps without notes.
