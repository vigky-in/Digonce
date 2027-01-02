// What happens on one road, from the same plans the rest of the site shows. Days are whole days since 1970.
export const LAYER = { Metrowater: 'water', Gas: 'water', Corporation: 'water', Electricity: 'power', Telecom: 'power' };
export const dayOf = s => Date.parse(s) / 86400000;
export const meets = (a, b) => a.from_m < b.to_m && b.from_m < a.to_m;
export function roadPlan(id, state) {
  const jobs = [], plans = [];
  for (const j of state.jobs.filter(j => j.road_id === id)) {
    if (jobs.some(d => d.id === j.id)) continue;
    const plan = state.plans[j.id]; plans.push(plan);
    for (const r of plan.jobs) jobs.push({ ...state.jobs.find(d => d.id === r.id), filed: dayOf(r.original_start), proposed: dayOf(r.recommended_start ?? r.original_start) });
  }
  const sum = f => plans.reduce((n, p) => n + f(p), 0);
  return { jobs: jobs.sort((a, b) => a.filed - b.filed || a.id - b.id), manual: plans.some(p => p.status === 'manual'), moves: jobs.some(j => j.filed !== j.proposed),
    repair: sum(p => p.original.restoration_cost), saving: sum(p => p.net_saving ?? 0), waiting: sum(p => p.recommended?.waiting_cost ?? 0), left: sum(p => (p.recommended ?? p.original).restoration_cost) };
}
// a dig cuts a new road when it starts after a surface it shares metres with was finished
export const cutsRoad = (dig, jobs, key) => dig.kind === 'dig' && jobs.some(l => l.kind === 'lay' && meets(l, dig) && l[key] + l.days <= dig[key]);
export const clash = (jobs, key) => jobs.some((a, i) => jobs.slice(i + 1).some(b => meets(a, b) && a[key] < b[key] + b.days && b[key] < a[key] + a.days));
const t = [{ kind: 'lay', from_m: 0, to_m: 500, days: 3, a: 0, b: 9 }, { kind: 'dig', from_m: 100, to_m: 300, days: 5, a: 14, b: 0 }];
console.assert(cutsRoad(t[1], t, 'a') && !cutsRoad(t[1], t, 'b') && !clash(t, 'a') && clash([t[0], { ...t[1], a: 2 }], 'a'), 'road plan check failed');
