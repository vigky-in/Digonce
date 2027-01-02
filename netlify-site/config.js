// Vercel and Netlify only hold the pages, so they ask the server on Render. A page opened from a file has none to ask.
const STATIC = location.protocol === 'file:';
const SERVER = /\.(vercel|netlify)\.app$/.test(location.hostname) ? 'https://digonce-k6r0.onrender.com' : '';
const SAMPLE = {"today": "2027-01-01", "roads": [{"id": 1, "name": "2nd Avenue", "area": "Anna Nagar", "length_m": 500}, {"id": 2, "name": "3rd Avenue", "area": "Anna Nagar", "length_m": 500}, {"id": 3, "name": "Usman Road", "area": "T. Nagar", "length_m": 500}, {"id": 4, "name": "Dr. Muthulakshmi Road", "area": "Chennai", "length_m": 500}, {"id": 5, "name": "100 Feet Road", "area": "Chennai", "length_m": 500}], "jobs": [{"road_id": 1, "from_m": 0, "to_m": 500, "days": 3, "dept": "Corporation", "kind": "lay", "start_date": "2027-02-01", "finish_by": null, "emergency": false, "id": 1}, {"road_id": 1, "from_m": 100, "to_m": 300, "days": 5, "dept": "Metrowater", "kind": "dig", "start_date": "2027-02-15", "finish_by": null, "emergency": false, "id": 2}, {"road_id": 1, "from_m": 350, "to_m": 450, "days": 2, "dept": "Electricity", "kind": "dig", "start_date": "2027-02-22", "finish_by": null, "emergency": false, "id": 3}, {"road_id": 2, "from_m": 20, "to_m": 185, "days": 4, "dept": "Electricity", "kind": "dig", "start_date": "2027-02-02", "finish_by": null, "emergency": false, "id": 4}, {"road_id": 3, "from_m": 0, "to_m": 400, "days": 4, "dept": "Corporation", "kind": "lay", "start_date": "2027-02-04", "finish_by": "2027-02-07", "emergency": false, "id": 5}, {"road_id": 3, "from_m": 150, "to_m": 260, "days": 3, "dept": "Electricity", "kind": "dig", "start_date": "2027-02-05", "finish_by": "2027-02-07", "emergency": false, "id": 6}, {"road_id": 4, "from_m": 100, "to_m": 210, "days": 2, "dept": "Metrowater", "kind": "dig", "start_date": "2027-02-01", "finish_by": null, "emergency": false, "id": 7}, {"road_id": 4, "from_m": 10, "to_m": 380, "days": 3, "dept": "Corporation", "kind": "lay", "start_date": "2027-02-10", "finish_by": null, "emergency": false, "id": 8}, {"road_id": 5, "from_m": 0, "to_m": 170, "days": 3, "dept": "Electricity", "kind": "dig", "start_date": "2027-02-08", "finish_by": null, "emergency": false, "id": 9}], "rates": {"restoration_per_m": 1540, "waiting_per_day": 2000}};
// Where the pages get their data. A visitor's own projects stay in this tab and go with each question to the server.
// Without a server, or if it stops answering, the page works the schedule out itself with scheduler.js.
window.DIGONCE = (() => {
  const key = 'digonce.demo.v1', limit = 30, ms = 86400000, dayOf = v => Date.parse(v) / ms;
  const departments = ['Metrowater', 'Electricity', 'Corporation', 'Gas', 'Telecom'];
  const validDate = s => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && Number.isInteger(dayOf(s)) && new Date(s).toISOString().slice(0, 10) === s;
  let storage = null, added = [], offline = false;

  // Restored browser data is not trusted. Only known, checked fields are kept.
  function clean({road_id, dept, kind, from_m, to_m, start_date, days, emergency, finish_by}) {
    const road = SAMPLE.roads.find(r => r.id === road_id);
    if (!road || !departments.includes(dept) || !['lay','dig'].includes(kind) || typeof emergency !== 'boolean') throw Error('Choose a road, department and work type.');
    if (![from_m, to_m].every(Number.isInteger) || from_m < 0 || from_m >= to_m || to_m > road.length_m) throw Error(`Use whole metres between 0 and ${road.length_m}, with the end after the start.`);
    if (!Number.isInteger(days) || days < 1 || days > 365) throw Error('The duration must be 1 to 365 whole days.');
    if (!validDate(start_date) || start_date < SAMPLE.today || start_date > '2099-12-31') throw Error('The start date must be on or after 1 January 2027.');
    if (finish_by !== null && (!validDate(finish_by) || dayOf(finish_by) < dayOf(start_date) + days - 1)) throw Error('The work ends after its finish-by date.');
    return {road_id, dept, kind, from_m, to_m, start_date, days, emergency, finish_by};
  }
  try {
    storage = window.sessionStorage;
    const saved = JSON.parse(storage.getItem(key) || '[]');
    if (!Array.isArray(saved) || saved.length > limit) throw Error();
    added = saved.map(clean);
    storage.setItem(key, JSON.stringify(added)); // some privacy settings allow reading but not writing
  } catch {
    added = [];
    try { storage.removeItem(key); } catch { storage = null; }
  }
  function save() { try { storage?.setItem(key, JSON.stringify(added)); } catch { storage = null; } }

  function here(list) {
    const first = Math.max(...SAMPLE.jobs.map(j => j.id)) + 1, jobs = SAMPLE.jobs.concat(list.map((j, i) => ({...j, id: first + i}))), engine = window.DIGONCE_SCHEDULER;
    return {...SAMPLE, jobs, conflicts: engine.conflicts(jobs), plans: engine.plans(jobs, SAMPLE.rates, SAMPLE.today)};
  }
  // the server sleeps when nobody visits and takes a minute to wake: wait for it in the background, then say it is back
  let waiting = false;
  async function wake() {
    if (waiting) return;
    waiting = true;
    try {
      const answer = await fetch(SERVER + '/api/planning-date', {signal: AbortSignal.timeout(90000)});
      if (answer.ok) { offline = false; dispatchEvent(new Event('digonce-server')); }
    } catch {}
    waiting = false;
  }
  async function ask(list, patience = 4000) {
    offline = false;
    if (STATIC) return here(list);
    let response, body;
    try {
      response = await fetch(SERVER + '/site/state', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({jobs: list}), signal: AbortSignal.timeout(patience)});
      body = await response.json();
    } catch {}
    if (response?.status === 422 && body?.error) throw Error(body.error);
    if (response?.ok && body?.jobs?.length === SAMPLE.jobs.length + list.length && body.plans && body.conflicts && body.rates) return body;
    offline = true; wake();
    return here(list);
  }
  return {
    state: () => ask(added, 2000),
    async add(project) {
      if (added.length >= limit) throw Error(`You can add ${limit} projects. Reset the demo to start again.`);
      const next = [...added, clean(project)], state = await ask(next);
      added = next; save();
      return {...state, created_id: state.jobs.at(-1).id};
    },
    reset() { added = []; save(); return ask(added); },
    get offline() { return offline; },
    get kept() { return storage ? 'Projects you add stay in this tab and nobody else sees them' : 'Projects you add are lost when you refresh, and nobody else sees them'; },
  };
})();
