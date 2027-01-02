# Publishing DigOnce

One program, `app/website.py`, serves the pages, `/site` and `/api`. It saves nothing: a visitor's projects stay in
their browser tab and are sent with each request. So any host that runs Python works, and no database is needed.

## Who uses which address

| Address | Used by |
|---|---|
| `POST /site/state` | Every page of the website. Sends the visitor's projects, returns roads, jobs, conflicts and plans |
| `GET /site/state` | Nothing on the website. Handy for a quick look at the sample data |
| `GET /api/planning-date`, `/api/roads`, `/api/jobs`, `POST /api/jobs` | The team's older pages in `frontend/`. The website doesn't need them. On the public site, `POST` answers but saves nothing |
| `openstreetmap.org` | Only when someone opens the online map |

If the server can't be reached, the page uses the same scheduler in `netlify-site/scheduler.js` and says so.

## Vercel

Live at <https://digonce-five.vercel.app>. From the repo folder:

```powershell
npx vercel deploy --project digonce
```

That gives a private test link. When it looks right, publish it:

```powershell
npx vercel deploy --prod --project digonce
```

**Undo a bad update:** go back to the version before it.

```powershell
npx vercel rollback --project digonce
```

If the tool adds `services` or `rewrites` to `vercel.json`, undo that edit before committing.

## Render

`render.yaml` has the settings. In Render, choose New, then Blueprint, pick this repo and apply it.
Render can only deploy code that is on GitHub, in the branch named in `render.yaml`.

**Undo a bad update:** open the service, then Events, and choose Rollback next to the last good deploy.

The free plan sleeps after 15 minutes without visitors and takes about a minute to wake, so open the link
before you show it.

## Demo day without internet

- **Simplest:** double-click `digonce-offline.html`. Everything works except the online map.
- **With the real Python scheduler:** follow "Run the full website" in the README.

## After changing the pages

```powershell
python -m pytest -q
```

```powershell
python tests/parity.py 5000
```

The second one checks that the page and the server still give the same answers. If you changed `street-3d-src`, run
`npm run build` there first; it also rebuilds `digonce-offline.html`.
