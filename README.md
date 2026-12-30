# DigOnce

## Access the website

Open the live demo in your browser: [https://digonce.netlify.app](https://digonce.netlify.app/)

This is a browser-only demo, not a shared backend. The published demo files are in netlify-site/.

## Run the backend locally

Use Python 3.11 or newer. From the repository root in Windows PowerShell, run

```powershell
py -3 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -m pytest -q
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload
```

On macOS or Linux use `python3` for the first command and `.venv/bin/python` for the rest.
Open [Swagger UI](http://127.0.0.1:8000/docs) to exercise the API.
The [home page](http://127.0.0.1:8000/) serves the files in `frontend/`.
The original scheduler branch's page uses sample data. To test the API-enabled
frontend, use Gautham's build with `DIGONCE_MODE` set to `'team'` and
`DIGONCE_API` set to `'/api'`. You can set `DIGONCE_FRONTEND` to the absolute
path of that build's static folder before launching the server. Only point it
at a folder containing files meant to be served.

## API and demo

The five road lengths and four initial jobs are simulated. Savings are estimates.
SQLite creates `digonce.db` on the first API request. Each valid submission persists
even if there is a conflict. Recommendations leave the filed dates unchanged.

| Request | Result |
| --- | --- |
| GET /api/roads | Road IDs, names and lengths in metres |
| GET /api/jobs | Saved jobs ordered by start date |
| POST /api/jobs | HTTP 201 with `job`, `conflicts` and `recommendation`. Invalid requests return 422 without saving. |

In Swagger UI, choose **POST /api/jobs**, **Try it out**, then submit this once.

```json
{
  "road_id": 1, "dept": "Metrowater", "kind": "dig",
  "start_date": "2027-02-15", "days": 5, "from_m": 100, "to_m": 300,
  "emergency": false, "finish_by": null
}
```

With fresh data before 1 February 2027, expect a `road_cut` on metres 100–300.
The scheduler suggests moving Corporation paving to 24 February, for estimated
net savings of ₹4,16,000. The other conflict types are `crews_overlap` for
overlapping work dates and `coordinate` for separate digs sharing a stretch.
See the [backend contract](docs/handoff-member1-backend.md) and
[scheduler rules](docs/scheduler.md).

To rehearse again without overwriting saved jobs, stop the server, set
`$env:DIGONCE_DB = "rehearsal-2.db"` to a new filename and restart.
The live scheduler respects today's date, so advance the sample dates together
once the first job starts. Tests use a fixed planning date and temporary databases.
Keep this demo on localhost. There is no login or access control.
