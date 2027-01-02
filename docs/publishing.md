# Publishing DigOnce

- **Pages:** Vercel, <https://digonce-five.vercel.app>
- **API:** Render, <https://digonce-k6r0.onrender.com>. Its address is set in `netlify-site/config.js`, `_headers`, `index.html` and `vercel.json`.

The API is `app/website.py`. It saves nothing: a visitor's projects stay in their browser tab and are sent with each
request, so no database is needed. It can also serve the pages itself, which is how the site runs on a laptop.

## Who uses which address

| Address | Used by |
|---|---|
| `POST /site/state` | Every page of the website. Sends the visitor's projects, returns roads, jobs, conflicts and plans |
| `GET /site/state` | Nothing on the website. Handy for a quick look at the sample data |
| `GET /api/planning-date`, `/api/roads`, `/api/jobs`, `POST /api/jobs` | The team's older pages in `frontend/`. The website doesn't need them. On the public site, `POST` answers but saves nothing |
| `openstreetmap.org` | Only when someone opens the online map |

If the server doesn't answer, the page uses the same scheduler in `netlify-site/scheduler.js`, says so, and removes
the message once the server is back.

## Vercel

Only the pages go here. From the repo folder:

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

After a push, open the service and choose Manual Deploy. It can't update by itself until the repo's owner gives
Render access to it.

The free plan sleeps after 15 minutes without visitors and takes about a minute to wake. The pages still work
meanwhile, but open the site a few minutes before you show it. Update Render before Vercel when both change.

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
