# DigOnce

## Access the website

Open the live demo in your browser: [https://digonce-five.vercel.app](https://digonce-five.vercel.app/)

Vercel serves the pages in `netlify-site/`. They ask the API on Render, `https://digonce-k6r0.onrender.com`, for every schedule.

## Run the full website

The 3D website and the real scheduler, in one program. Use Python 3.11 or newer, in Windows PowerShell:

```powershell
py -3 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -m app.website
```

It opens [http://127.0.0.1:8000](http://127.0.0.1:8000/). Nothing is saved on the server: projects you add stay in
your browser tab. The nine starting jobs are fictional, and the site plans as if today were 1 January 2027, so they
never expire. The code is `app/website.py`, and the pages are in `netlify-site/`.
[docs/publishing.md](docs/publishing.md) covers Vercel, Render, undoing an update and running offline.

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
The home page at [http://127.0.0.1:8000](http://127.0.0.1:8000/) serves Gautham's
API-enabled UI from `frontend/` and the FastAPI backend from the same server.
No separate frontend server is required.

The UI is configured in `frontend/config.js` with `DIGONCE_API = '/api'` and
`DIGONCE_MODE = 'team'`. Keep that mode for local and team API testing. The UI
loads `/api/roads`, `/api/jobs`, and `/api/planning-date`, submits new work to
`POST /api/jobs`, and shows the returned conflicts and recommended schedule.
The `DIGONCE_FRONTEND` environment variable can point the server at another
static frontend folder when needed; only point it at a folder containing the
files intended to be served.

To keep local rehearsal data separate, set `DIGONCE_DB` before starting the
server:

```powershell
$env:DIGONCE_DB = "C:\path\to\digonce-rehearsal.db"
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload
```

## API and demo

The five road lengths and four initial jobs are simulated. Savings are estimates.
SQLite creates `digonce.db` on the first API request. Each valid submission persists
even if there is a conflict. Recommendations leave the filed dates unchanged.

| Request | Result |
| --- | --- |
| GET /api/planning-date | Today's planning date, used to set the frontend default |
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

## Team workflow

Start personal work from `integration/frontend-backend`:

```text
git switch integration/frontend-backend
git pull
git switch -c <personal-name>/<frontend-or-backend>
```

- Frontend contributors edit `frontend/` and keep `DIGONCE_MODE = 'team'` and
  `DIGONCE_API = '/api'`.
- Backend contributors edit `app/`, `data/`, or `tests/` as needed.
- Run the relevant tests and verify the local page at
  `http://127.0.0.1:8000/` plus the API at `http://127.0.0.1:8000/docs`.
- Push the personal branch to its origin remote and open a pull request back
  to `integration/frontend-backend`. Do not merge or push integration changes
  directly to the default branch.
