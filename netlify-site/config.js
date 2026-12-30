const DEMO_SEED = {"today": "2027-01-01", "roads": [{"id": 1, "name": "2nd Avenue", "area": "Anna Nagar", "length_m": 500}, {"id": 2, "name": "3rd Avenue", "area": "Anna Nagar", "length_m": 500}, {"id": 3, "name": "Usman Road", "area": "T. Nagar", "length_m": 500}, {"id": 4, "name": "Dr. Muthulakshmi Road", "area": "Chennai", "length_m": 500}, {"id": 5, "name": "100 Feet Road", "area": "Chennai", "length_m": 500}], "jobs": [{"road_id": 1, "from_m": 0, "to_m": 500, "days": 3, "dept": "Corporation", "kind": "lay", "start_date": "2027-02-01", "finish_by": null, "emergency": false, "id": 1}, {"road_id": 1, "from_m": 100, "to_m": 300, "days": 5, "dept": "Metrowater", "kind": "dig", "start_date": "2027-02-15", "finish_by": null, "emergency": false, "id": 2}, {"road_id": 1, "from_m": 350, "to_m": 450, "days": 2, "dept": "Electricity", "kind": "dig", "start_date": "2027-02-22", "finish_by": null, "emergency": false, "id": 3}, {"road_id": 2, "from_m": 20, "to_m": 185, "days": 4, "dept": "Electricity", "kind": "dig", "start_date": "2027-02-02", "finish_by": null, "emergency": false, "id": 4}, {"road_id": 3, "from_m": 0, "to_m": 400, "days": 4, "dept": "Corporation", "kind": "lay", "start_date": "2027-02-04", "finish_by": "2027-02-07", "emergency": false, "id": 5}, {"road_id": 3, "from_m": 150, "to_m": 260, "days": 3, "dept": "Electricity", "kind": "dig", "start_date": "2027-02-05", "finish_by": "2027-02-07", "emergency": false, "id": 6}, {"road_id": 4, "from_m": 100, "to_m": 210, "days": 2, "dept": "Metrowater", "kind": "dig", "start_date": "2027-02-01", "finish_by": null, "emergency": false, "id": 7}, {"road_id": 4, "from_m": 10, "to_m": 380, "days": 3, "dept": "Corporation", "kind": "lay", "start_date": "2027-02-10", "finish_by": null, "emergency": false, "id": 8}, {"road_id": 5, "from_m": 0, "to_m": 170, "days": 3, "dept": "Electricity", "kind": "dig", "start_date": "2027-02-08", "finish_by": null, "emergency": false, "id": 9}], "rates": {"restoration_per_m": 1540, "waiting_per_day": 2000}};
// This module is bundled only in the static build. All dates are UTC day numbers.
function createSimulator(seed, storage) {
  const key = 'digonce.demo.v1';
  const ms = 86400000;
  const dayOf = value => Date.parse(value) / ms;
  const isoDate = d => new Date(d * ms).toISOString().slice(0, 10);
  const departments = ['Metrowater', 'Electricity', 'Corporation', 'Gas', 'Telecom'];
  const limit = 30;
  const overlaps = (a,b) => a.road_id === b.road_id && a.from_m < b.to_m && b.from_m < a.to_m;
  const validDate = s => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s)
    && Number.isInteger(dayOf(s)) && isoDate(dayOf(s)) === s;

  // Treat restored browser data as untrusted. Only return known, validated fields.
  function clean({road_id,dept,kind,from_m,to_m,start_date,days,emergency,finish_by}) {
    const road = seed.roads.find(r => r.id === road_id);
    if (!road || !departments.includes(dept) || !['lay','dig'].includes(kind)
        || typeof emergency !== 'boolean') throw Error('Invalid project details.');
    if (![from_m,to_m].every(Number.isInteger) || from_m < 0 || from_m >= to_m || to_m > road.length_m)
      throw Error('Check section distances.');
    if (!validDate(start_date) || start_date < seed.today || start_date > '2099-12-31'
        || !Number.isInteger(days) || days < 1 || days > 365
        || (finish_by !== null && (!validDate(finish_by) || dayOf(finish_by) < dayOf(start_date)+days-1)))
      throw Error('Check the project dates and duration.');
    return {road_id,dept,kind,from_m,to_m,start_date,days,emergency,finish_by};
  }

  function conflicts(jobs) {
    const warnings = [];
    jobs.forEach((job,i) => {
      for (const other of jobs.slice(i+1)) {
        if (!overlaps(job,other)) continue;
        const [a,b] = job.start_date <= other.start_date ? [job,other] : [other,job];
        let reason;
        if (dayOf(a.start_date)+a.days > dayOf(b.start_date)) reason='Crews overlap in time';
        else if (a.kind==='lay' && b.kind==='dig') reason='Excavation after resurfacing';
        else if (a.kind==='dig' && b.kind==='dig') reason='Utility coordination opportunity';
        else continue;
        warnings.push({reason,road_id:a.road_id,ids:[a.id,b.id],
          from_m:Math.max(a.from_m,b.from_m),to_m:Math.min(a.to_m,b.to_m)});
      }
    });
    return warnings;
  }

  // Subtract the union of later resurfacing from each excavation.
  function price(group, starts) {
    let metres=0, waiting_days=0;
    for (const a of group) {
      waiting_days += starts[a.id]-dayOf(a.start_date);
      if (a.kind !== 'dig') continue;
      let pieces=[[a.from_m,a.to_m]];
      for (const b of group) {
        if (b.kind !== 'lay' || starts[b.id] < starts[a.id]+a.days) continue;
        pieces=pieces.flatMap(([lo,hi])=>[[lo,Math.min(hi,b.from_m)],[Math.max(lo,b.to_m),hi]])
          .filter(([lo,hi])=>hi>lo);
      }
      metres+=pieces.reduce((sum,[lo,hi])=>sum+hi-lo,0);
    }
    const restoration_cost=metres*seed.rates.restoration_per_m;
    const waiting_cost=waiting_days*seed.rates.waiting_per_day;
    return {restoration_cost,waiting_cost,waiting_days,total:restoration_cost+waiting_cost};
  }

  function recommend(job,jobs) {
    // The demo rejects starts before the fixed planning day, so all jobs are unfinished.
    const group=[job];
    for (const a of group) {
      for (const b of jobs) if (!group.includes(b) && overlaps(a,b)) group.push(b);
    }
    const filed=Object.fromEntries(group.map(j=>[j.id,dayOf(j.start_date)]));
    const original=price(group,filed);
    let best=null;
    function visit(placed,starts,moved) {
      if (placed.length===group.length) {
        const cost=price(group,starts);
        if (!best || cost.total<best.cost.total || (cost.total===best.cost.total && moved<best.moved))
          best={cost,starts,moved};
        return;
      }
      for (const a of group) {
        if (placed.includes(a)) continue;
        let start=filed[a.id];
        for (const b of placed) if (overlaps(a,b)) start=Math.max(start,starts[b.id]+b.days);
        if (a.emergency && start!==filed[a.id]) continue;
        if (a.finish_by && start+a.days-1>dayOf(a.finish_by)) continue;
        visit([...placed,a],{...starts,[a.id]:start},moved+Number(start!==filed[a.id]));
      }
    }
    if (group.length<=4) visit([],{},0);
    const rows=group.map(a=>({
      id:a.id,dept:a.dept,original_start:a.start_date,original_end:isoDate(filed[a.id]+a.days-1),
      recommended_start:best?isoDate(best.starts[a.id]):null,
      recommended_end:best?isoDate(best.starts[a.id]+a.days-1):null,
      waiting_days:best?best.starts[a.id]-filed[a.id]:null
    }));
    const moved=rows.filter(r=>r.waiting_days);
    const contact=[...new Set((best?moved:rows).map(r=>r.dept).filter(d=>d!==job.dept))].sort();
    const status=!best?'manual':moved.length?'reschedule':'keep';
    const message=!best ? (group.length>4?'More than four linked jobs. Coordinate manually.':
      'No dates fit the deadlines or fixed emergency work. Coordinate manually.')
      : moved.length ? moved.map(r=>r.dept+' starts '+r.recommended_start+' (+'+r.waiting_days+' days)').join('. ')
      : 'Keep the filed dates. No cheaper schedule was found.';
    return {status,message,contact,jobs:rows,original,recommended:best?.cost??null,
      net_saving:best?original.total-best.cost.total:null,
      restoration_saving:best?original.restoration_cost-best.cost.restoration_cost:null};
  }

  let additions=[];
  try {
    const raw=storage.getItem(key);
    const saved=JSON.parse(raw || '[]');
    if (!Array.isArray(saved) || saved.length>limit) throw Error('Invalid demo session');
    additions=saved.map(clean);
    // Firefox privacy policies can allow reads but reject writes.
    try { storage.setItem(key,JSON.stringify(additions)); }
    catch { storage=null; }
  } catch {
    try { storage.removeItem(key); } catch { storage=null; }
  }
  function save() {
    if (!storage) return;
    try { storage.setItem(key,JSON.stringify(additions)); }
    catch { try { storage.removeItem(key); } catch {} storage=null; }
  }
  function request(path,data) {
    if (path==='/jobs') {
      if (additions.length>=limit) throw Error('Demo limit reached. Reset the demo to start again.');
      additions.push(clean(data));
      save();
    } else if (path!=='/state') throw Error('Unknown demo operation.');
    const maxId=Math.max(...seed.jobs.map(j=>j.id));
    const jobs=seed.jobs.concat(additions.map((j,i)=>({...j,id:maxId+i+1})));
    return {...seed,mode:'browser-demo',jobs,created_id:path==='/jobs'?jobs.at(-1).id:null,
      conflicts:conflicts(jobs),plans:Object.fromEntries(jobs.map(j=>[j.id,recommend(j,jobs)]))};
  }
  return { request, reset(){ additions=[]; save(); return request('/state'); },
    get persistence(){return storage?'This tab only · Refresh keeps edits':'Memory only · Refresh clears edits';} };
}

// The static demo never sends project data over HTTP.
(() => {
  let storage=null;
  try { storage=window.sessionStorage; } catch {}
  if (!window.DIGONCE_API) window.DIGONCE_DEMO=createSimulator(DEMO_SEED,storage);
})();
