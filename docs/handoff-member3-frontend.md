# Handoff: Member 3 (Gautham), frontend

**Goal:** a judge files a roadwork job, sees the clash on a map, and gets better dates, the rupees saved and who to call.

**You own:** everything in `frontend/`

**Already done:** page layout, road list, weekly schedule, conflicts page and the New project form, all using sample data.

**You don't need to wait for the backend.** Build with the sample answer in section 3, then switch to the API.

## 1. Start

Your frontend is already merged into `ashhh/scheduler`. Bring your branch up to date:

```
git checkout gautham/frontend
git pull origin ashhh/scheduler
```

## 2. Form changes

| Field | Input | Send as |
| --- | --- | --- |
| Road | Select, filled from `GET /api/roads` | `road_id` (number) |
| Department | Select: Corporation, Metrowater, Electricity | `dept` |
| **Work type (new)** | Select: Dig a trench, Lay new road | `kind`: `dig` or `lay` |
| Start date | Date | `start_date` |
| End date | Date | `days` = end - start + 1 |
| **From metre (new)** | Number | `from_m` |
| **To metre (new)** | Number, more than From, at most the road's `length_m` | `to_m` |
| **Emergency (new)** | Checkbox | `emergency`: `true` or `false` |
| **Must finish by (new)** | Date, optional | `finish_by`, or `null` when empty |

## 3. API

| Call | Returns |
| --- | --- |
| `GET /api/roads` | List of `id`, `name`, `length_m` |
| `GET /api/jobs` | List of saved jobs, with `id` and the fields above |
| `POST /api/jobs` | `job`, `conflicts`, `recommendation` |

`POST /api/jobs` with this body:

```json
{"road_id": 1, "dept": "Metrowater", "kind": "dig", "start_date": "2027-02-15", "days": 5,
 "from_m": 100, "to_m": 300, "emergency": false, "finish_by": null}
```

gives this answer. Fields the page doesn't need are left out:

```json
{
  "job": {"id": 5, "road_id": 1, "dept": "Metrowater", "kind": "dig", "start_date": "2027-02-15",
          "days": 5, "from_m": 100, "to_m": 300, "emergency": 0, "finish_by": null},
  "conflicts": [{"type": "road_cut", "job_id": 1, "dept": "Corporation", "from_m": 100, "to_m": 300}],
  "recommendation": {
    "status": "reschedule",
    "message": "Best candidate schedule: Corporation starts 2027-02-24, 23 days later.",
    "contact": ["Corporation"],
    "one_call": null,
    "restoration_saving": 462000,
    "net_saving": 416000,
    "waiting_price_range": {"from": 0, "to": 20086},
    "jobs": [
      {"id": 5, "dept": "Metrowater", "original_start": "2027-02-15", "original_end": "2027-02-19",
       "recommended_start": "2027-02-15", "recommended_end": "2027-02-19", "waiting_days": 0},
      {"id": 1, "dept": "Corporation", "original_start": "2027-02-01", "original_end": "2027-02-03",
       "recommended_start": "2027-02-24", "recommended_end": "2027-02-26", "waiting_days": 23},
      {"id": 2, "dept": "Electricity", "original_start": "2027-02-22", "original_end": "2027-02-23",
       "recommended_start": "2027-02-22", "recommended_end": "2027-02-23", "waiting_days": 0}
    ]
  }
}
```

Your page uses `road`, `dept`, `start`, `end` and `status`. This turns an API job into that shape:

```js
function toPageJob(job, roads) {
  const end = new Date(Date.parse(job.start_date) + (job.days - 1) * 86400000);
  return {
    ...job,
    road: roads.find(road => road.id === job.road_id).name,
    start: job.start_date,
    end: end.toISOString().slice(0, 10),
    status: 'Planned'
  };
}
```

The API has no `status`. After a submit, mark the new job and every `job_id` in `conflicts` as `Conflict`. These marks disappear on refresh, which is fine for the demo.

Bad input returns status 422 with `detail`. It is either a sentence or a list whose items have a `msg`. Show it next to the form and keep what the user typed.

## 4. Show the result

| Show | From `recommendation` |
| --- | --- |
| Main sentence | `message` |
| Big number | `net_saving`, as Rs 4,16,000: `toLocaleString('en-IN')` |
| Who to call | `contact`. Hide it when the list is empty |
| Before and after timeline | `original_start` to `original_end`, and `recommended_start` to `recommended_end`, for each item in `jobs` |
| Extra suggestion | `one_call`, when it isn't null: ask `dept` to start `days_earlier` days earlier, on `start`, to save `extra_saving` more |

| `status` | What to show |
| --- | --- |
| `reschedule` | New dates, savings and who to call |
| `keep` | "Keep the filed dates" |
| `manual` | The message and who to call. **Savings and new dates are null**, so hide them |

| Conflict `type` | Words on the page |
| --- | --- |
| `crews_overlap` | Two crews on the same stretch on the same day |
| `road_cut` | A new road would be cut |
| `coordinate` | Two departments could dig together |

`net_saving` can be negative when keeping two crews apart costs money. Then show it as "Extra cost", not "Saved".

## 5. Map

The plan lists an interactive map as essential. The page now has a drawing marked "not to scale".

- Use Leaflet with OpenStreetMap, and keep the OpenStreetMap credit visible.
- Take each road's coordinates from OpenStreetMap. Don't guess them.
- Colour the shared stretch from `conflicts` (`from_m` to `to_m`).
- The map background needs internet. Keep your drawing as the backup for an offline demo.

## 6. Fix in `app.js`

- "3 Feb · Both crews are scheduled here" and the Conflicts page sentence are fixed text. Build them from the data.
- "projects across 5 roads" is also fixed text.
- Show text from the API with `textContent`, not `innerHTML`.
- Remove "Conflict checks are simulated" once the API is connected. Keep "Sample data only".

## 7. Checklist

- [ ] The new form fields work
- [ ] The Anna Nagar job in section 3 shows Rs 4,16,000 saved, 24 February and "Corporation"
- [ ] `keep`, `manual`, a negative saving and a 422 error all show properly
- [ ] The conflict shows on the map
- [ ] The page works on a phone and with the keyboard
- [ ] The page says jobs are simulated and savings are estimates
- [ ] Pull request opened into `ashhh/scheduler`, or `main` once the team has updated it

## Optional: 3D opening screen

Only after everything above works. A 3D cutaway of the 500 m road, with a February timeline under it. The user drags the road crew's 3-day job:

| Road crew starts | What happens | Cost |
| --- | --- | --- |
| 1 to 12 Feb | The new road is laid, then cut for 300 m | Rs 4,62,000 + Rs 2,000 for each day after 1 Feb |
| 13 to 23 Feb | Blocked: two crews on the same stretch | None |
| 24 Feb or later | Trenches first, then smooth new road | Rs 2,000 for each day after 1 Feb (24 Feb = Rs 46,000) |
