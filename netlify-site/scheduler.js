// The team's Python scheduler (app/services/scheduler.py, costs.py and conflicts.py), line for line, so the page
// gives the same answer when there is no server. tests/parity.py compares the two. Days are whole days since 1970.
(() => {
const MAX_JOBS = 7, MAX_COMPARED = 5, MAX_DAYS_EARLIER = 30, LAST_DAY = 2932896; // 31 December 9999
const dayOf = s => Date.parse(s) / 86400000, iso = d => new Date(d * 86400000).toISOString().slice(0, 10);
const overlap = (a, b) => Math.min(a.to_m, b.to_m) - Math.max(a.from_m, b.from_m);
const byText = (a, b) => a < b ? -1 : a > b ? 1 : 0;

function unrestored(dig, lays) {
  let pieces = [[dig.from_m, dig.to_m]];
  for (const lay of lays) pieces = pieces.flatMap(([a, b]) => [[a, Math.min(b, lay.from_m)], [Math.max(a, lay.to_m), b]]).filter(([lo, hi]) => hi > lo);
  return pieces.reduce((n, [a, b]) => n + b - a, 0);
}
// A waiting price can be a fraction n/d. Costs are then kept multiplied by d, so every comparison is exact.
function cost(jobs, starts, filed, rates) {
  let metres = 0, waiting_days = 0; const d = rates.d ?? 1;
  jobs.forEach((job, i) => {
    waiting_days += starts[i] - filed[i];
    if (job.kind === 'dig') metres += unrestored(job, jobs.filter((o, k) => o.kind === 'lay' && starts[k] - starts[i] >= job.days));
  });
  const restoration_cost = metres * rates.restoration_per_m * d, waiting_cost = waiting_days * rates.waiting_per_day;
  return { restoration_cost, waiting_days, waiting_cost, total: restoration_cost + waiting_cost };
}
// smallest first, compared item by item
function heap() {
  const q = [], less = (a, b) => { for (let i = 0; i < 4; i++) if (a[i] !== b[i]) return a[i] < b[i]; return false; };
  return {
    get size() { return q.length; },
    push(v) { let i = q.push(v) - 1; while (i && less(q[i], q[(i - 1) >> 1])) { const p = (i - 1) >> 1; [q[i], q[p]] = [q[p], q[i]]; i = p; } },
    pop() {
      const top = q[0], end = q.pop(); if (!q.length) return top; q[0] = end;
      for (let i = 0; ;) { let m = i; for (const c of [2 * i + 1, 2 * i + 2]) if (c < q.length && less(q[c], q[m])) m = c; if (m === i) return top; [q[i], q[m]] = [q[m], q[i]]; i = m; }
    },
  };
}
const fixed = (job, today) => job.emergency || dayOf(job.start_date) < today;
const latest = (job, filed, today) => fixed(job, today) ? filed : job.finish_by ? dayOf(job.finish_by) - (job.days - 1) : LAST_DAY;

function cheapest(jobs, filed, rates, today, count = 1) {
  const all = jobs.map((_, i) => i), last = jobs.map((j, i) => latest(j, filed[i], today)), d = rates.d ?? 1;
  const shares = all.map(i => all.filter(k => k !== i && overlap(jobs[i], jobs[k]) > 0)), lays = shares.map(s => s.filter(k => jobs[k].kind === 'lay'));
  const found = [], queue = heap(), seen = new Set(), metres = new Map();
  const cutMetres = (i, covers) => { const key = i + ':' + covers; if (!metres.has(key)) metres.set(key, unrestored(jobs[i], covers.map(k => jobs[k]))); return metres.get(key); };
  function push(starts) {
    const key = starts.join(); if (seen.has(key)) return; seen.add(key);
    const earliest = all.map(i => starts[i] ?? Math.max(filed[i], ...shares[i].filter(k => starts[k] !== null).map(k => starts[k] + jobs[k].days)));
    if (earliest.some((e, i) => e > last[i])) return;
    let cut = 0; for (const i of all) if (jobs[i].kind === 'dig') cut += cutMetres(i, lays[i].filter(k => starts[k] === null || (starts[i] !== null && starts[k] > starts[i])));
    const waits = earliest.map((e, i) => e - filed[i]);
    queue.push([cut * rates.restoration_per_m * d + waits.reduce((a, b) => a + b, 0) * rates.waiting_per_day, waits.filter(w => w > 0).length, starts.filter(s => s === null).length, seen.size, starts, earliest]);
  }
  push(all.map(() => null));
  while (queue.size && found.length < count) {
    const [, , , , starts, earliest] = queue.pop(), waiting = all.filter(i => starts[i] === null);
    if (!waiting.length) { found.push([starts, cost(jobs, starts, filed, rates)]); continue; }
    const free = waiting.filter(i => !shares[i].some(k => starts[k] === null));
    for (const i of free.length ? free.slice(0, 1) : waiting) push(starts.map((s, k) => k === i ? earliest[i] : s));
  }
  return found;
}
const divisor = (a, b) => b ? divisor(b, a % b) : a;
function priceRange(jobs, filed, best, rates, today) {
  function limit(n, d = 1) {
    for (;;) {
      const rival = cheapest(jobs, filed, { ...rates, waiting_per_day: n, d }, today)[0][1];
      if (rival.total >= best.restoration_cost * d + best.waiting_days * n) return [n, d];
      let top = rival.restoration_cost / d - best.restoration_cost, low = best.waiting_days - rival.waiting_days; if (low < 0) { top = -top; low = -low; }
      const g = divisor(Math.abs(top), low); n = top / g; d = low / g;
    }
  }
  const extreme = rates.restoration_per_m * jobs.reduce((n, j) => n + j.to_m - j.from_m, 0) + 1, [hn, hd] = limit(extreme), [ln, ld] = limit(0);
  return { from: Math.ceil(ln / ld), to: hn === extreme && hd === 1 ? null : Math.floor(hn / hd) };
}
function oneCall(jobs, filed, now, rates, today) {
  if (!now.restoration_cost || jobs.every(j => j.kind === 'dig')) return null;
  const options = [];
  jobs.forEach((job, i) => {
    if (job.kind !== 'dig' || fixed(job, today)) return;
    for (let days = 1; days <= Math.min(MAX_DAYS_EARLIER, filed[i] - today); days++) {
      const start = filed[i] - days, best = cheapest(jobs, filed.map((f, k) => k === i ? start : f), rates, today)[0];
      if (best && best[1].restoration_cost < now.restoration_cost) options.push({ id: job.id, dept: job.dept, days_earlier: days, start: iso(start), extra_saving: now.total - best[1].total });
    }
  });
  const top = Math.max(0, ...options.map(o => o.extra_saving)); if (top <= 0) return null;
  return options.filter(o => o.extra_saving >= .8 * top).reduce((a, b) => b.days_earlier < a.days_earlier || (b.days_earlier === a.days_earlier && b.extra_saving > a.extra_saving) ? b : a);
}
function affected(job, others, today) {
  let left = others.filter(j => j.id !== job.id && j.road_id === job.road_id && dayOf(j.start_date) + j.days > today); const group = [job];
  for (const a of group) { const linked = left.filter(j => overlap(a, j) > 0); group.push(...linked); left = left.filter(j => !linked.includes(j)); }
  return group;
}
function whyNot(jobs, today) {
  return 'No dates fit: ' + [...jobs.filter(j => j.finish_by && !fixed(j, today)).map(j => `${j.dept} must finish by ${j.finish_by}`),
    ...jobs.filter(j => fixed(j, today)).map(j => `${j.dept} cannot move (${j.emergency ? 'emergency' : 'already started'})`)].join('; ') + '.';
}
function recommend(job, others, rates, day) {
  const today = dayOf(day), jobs = affected(job, others, today), filed = jobs.map(j => dayOf(j.start_date)), original = cost(jobs, filed, filed, rates);
  let problem = null, starts = null, recommended = null, one_call = null, schedules = [], range = null;
  if (jobs.length > MAX_JOBS) problem = `${jobs.length} jobs are linked here; at most ${MAX_JOBS} can be compared.`;
  else if (!(schedules = cheapest(jobs, filed, rates, today, MAX_COMPARED)).length) problem = whyNot(jobs, today);
  else { [starts, recommended] = schedules[0]; one_call = oneCall(jobs, filed, recommended, rates, today); range = priceRange(jobs, filed, recommended, rates, today); }
  const rows = jobs.map((j, i) => ({ id: j.id, dept: j.dept, original_start: iso(filed[i]), original_end: iso(filed[i] + j.days - 1),
    recommended_start: starts && iso(starts[i]), recommended_end: starts && iso(starts[i] + j.days - 1), waiting_days: starts && starts[i] - filed[i] }));
  let status, contact, message;
  if (problem) { status = 'manual'; contact = jobs; message = problem + ' Coordinate manually with the departments listed.'; }
  else {
    const moved = jobs.filter((_, i) => starts[i] !== filed[i]); status = moved.length ? 'reschedule' : 'keep'; contact = moved;
    message = moved.length ? 'Best candidate schedule: ' + rows.filter(r => r.waiting_days).map(r => `${r.dept} starts ${r.recommended_start}, ${r.waiting_days} days later`).join('; ') + '.' : 'Keep the filed dates. No cheaper schedule was found.';
    if (one_call) { contact = [...contact, ...jobs.filter(j => j.id === one_call.id)]; message += ` Or ask ${one_call.dept} to start ${one_call.days_earlier} days earlier, on ${one_call.start}, to save more.`; }
  }
  return { status, message, contact: [...new Set(contact.map(j => j.dept).filter(d => d !== job.dept))].sort(byText), jobs: rows, one_call,
    compared: schedules.map(([s, c]) => ({ starts: s.map(iso), ...c })), waiting_price_range: range, original, recommended,
    restoration_saving: recommended && original.restoration_cost - recommended.restoration_cost, net_saving: recommended && original.total - recommended.total };
}
function conflicts(jobs) {
  const found = [];
  jobs.forEach((job, i) => { for (const other of jobs.slice(i + 1)) {
    if (job.road_id !== other.road_id || overlap(job, other) <= 0) continue;
    const [a, b] = job.start_date <= other.start_date ? [job, other] : [other, job];
    const reason = dayOf(a.start_date) + a.days > dayOf(b.start_date) ? 'Crews overlap in time' : a.kind === 'dig' && b.kind === 'dig' ? 'Utility coordination opportunity' : a.kind === 'lay' && b.kind === 'dig' ? 'Excavation after resurfacing' : null;
    if (reason) found.push({ reason, road_id: a.road_id, from_m: Math.max(a.from_m, b.from_m), to_m: Math.min(a.to_m, b.to_m), ids: [a.id, b.id] });
  } });
  return found;
}
// one recommendation for each group of linked jobs, as app/website.py does
function plans(jobs, rates, day) {
  const out = {};
  for (const job of jobs) {
    if (out[job.id]) continue;
    const plan = recommend(job, jobs, rates, day), call = new Set(plan.jobs.filter(r => r.waiting_days || plan.status === 'manual').map(r => r.dept)); if (plan.one_call) call.add(plan.one_call.dept);
    for (const row of plan.jobs) out[row.id] = { ...plan, contact: [...call].filter(d => d !== row.dept).sort(byText) };
  }
  return out;
}
globalThis.DIGONCE_SCHEDULER = { recommend, conflicts, plans };
})();
