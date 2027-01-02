const $ = selector => document.querySelector(selector);
let firstMonday = Date.UTC(2027, 1, 1);
const day = 86400000;
let offset = 0;

function dateAt(index) {
  return new Date(firstMonday + index * day).toISOString().slice(0, 10);
}

function shortDate(date) {
  return new Date(date).toLocaleDateString('en-GB', {
    day: 'numeric', month: 'short', timeZone: 'UTC'
  });
}
function renderWeek() {
  const start = dateAt(offset);
  const end = dateAt(offset + 6);
  const days = ['Mon','Tue','Wed','Thu','Fri','Sat','Sun'];
  const cells = header => days.map((name,i) =>
    `<div class="cell ${i > 4 ? 'weekend' : ''}" style="grid-column:${i+2}">${header ? name + ' ' + dateAt(offset+i).slice(-2) : ''}</div>`).join('');
  const inWeek = (job,a,b) => job.start <= b && job.end >= a;
  const busy = jobs.filter(job => inWeek(job,start,end)), on = new Set(busy.map(job => job.road_id)).size;
  headline(period(start,end), busy.length ? `${some(busy.length,'job')} on ${some(on,'road')}` : 'no work');
  const rows = busy.map(job => {
    // Clip each job to the visible week. The road name occupies column one.
    const left = Math.max(0, (Date.parse(job.start) - Date.parse(start)) / day);
    const right = Math.min(6, (Date.parse(job.end) - Date.parse(start)) / day);
    return `<div class="row"><div class="road-name"><span data-title="${job.road_id}">${esc(job.road)}</span><small>${esc(job.dept)}</small></div>${cells(false)}
      <button class="bar ${stage.tone(job)}" data-id="${job.id}" style="${moving(job)}grid-column:${left+2}/${right+3}">${shortDate(job.start)} to ${shortDate(job.end)}${job.status==='Planned'?'':`<b>${job.status}</b>`}</button></div>`;
  });
  $('#grid').innerHTML = `<div class="row head"><div class="road-name">Road and crew</div>${cells(true)}</div>`
    + (rows.join('') || '<p class="empty">No work this week. Pick a week above that has some.</p>');
  opens($('#grid'));
  // one button per week that matters, with how many jobs it holds
  const last = Math.max(offset, ...jobs.map(job => Math.floor((Date.parse(job.end) - firstMonday) / day / 7) * 7));
  const weeks = []; for (let o = Math.min(0,offset); o <= last && weeks.length < 8; o += 7) weeks.push(o);
  if (!weeks.includes(offset)) weeks[weeks.length-1] = offset;
  $('#weeks').replaceChildren(...weeks.map(o => {
    const b = document.createElement('button'), n = jobs.filter(job => inWeek(job,dateAt(o),dateAt(o+6))).length;
    b.innerHTML = `${shortDate(dateAt(o))}<small>${n}</small>`;
    b.setAttribute('aria-label', `Week of ${shortDate(dateAt(o))}, ${n} project${n===1?'':'s'}`);
    b.setAttribute('aria-pressed', String(o === offset));
    b.onclick = () => toWeek(o);
    return b;
  }));
}
function toWeek(o) {
  if (o === offset) return;
  const way = o > offset ? 'on' : 'back';
  swap(() => { offset = o; renderWeek(); }, 'week-' + way);
}

// Every page shows the same jobs, so the jobs carry the change: each one travels to its place on the next page
// and takes that page's shape, in the order the crews go out. Without support, or with reduced motion, it is instant.
const moving = job => `view-transition-name:job-${job.id};view-transition-class:job j${Math.min(8,[...jobs].sort((a,b)=>a.start.localeCompare(b.start)||a.id-b.id).findIndex(j=>j.id===job.id))};`;
const pages = ['Dashboard','Projects','Schedule','Conflicts'];
let shown = null;
function swap(change, way) {
  if (!document.startViewTransition || matchMedia('(prefers-reduced-motion: reduce)').matches) return change();
  const root = document.documentElement;
  root.dataset.way = way;
  const move = document.startViewTransition(change);
  move.ready.catch(() => {});
  move.finished.finally(() => { if (root.dataset.way === way) delete root.dataset.way; });
}
const pageNow = () => { const h = location.hash.slice(1); return pages.includes(h) ? h : 'Dashboard'; };
// anything that names a project opens its road; the words of the road's name become the headline
function opens(host) {
  host.querySelectorAll('[data-id]').forEach(b => b.onclick = () => {
    const job = jobById(+b.dataset.id);
    choose(job.road_id, job.id, b.closest('.row, tbody')?.querySelector(`[data-title="${job.road_id}"]`) ?? b);
  });
}
// The same two-line answer as the street's headline: the fact, then what it means.
function headline(fact, so, bad) {
  $('#records h1').innerHTML = `<span>${esc(fact)},</span> <span class="${bad?'Conflict':'so'}">${esc(so)}</span>`;
}
const some = (n, word) => `${n} ${word}${n===1?'':'s'}`;
// A road from 0 m to its end. Each job is drawn as what it is: tarmac, a pipe or a cable, red where two jobs meet.
function strip(road, list, {extra, flags=[], pick, move} = {}) {
  const at = j => `left:${j.from_m/road.length_m*100}%;width:${(j.to_m-j.from_m)/road.length_m*100}%`;
  const lanes = [...list].sort((a,b) => (b.kind==='lay')-(a.kind==='lay') || a.start.localeCompare(b.start)).map(j => {
    const cuts = j.kind==='lay' ? flags.filter(w => w.ids.includes(j.id) && !w.reason.includes('opportunity')) : [];
    const tag = pick ? 'button' : 'div';
    return `<${tag} class="lane"${pick?` data-job="${j.id}" aria-pressed="false"`:''}><span class="who"><b>${esc(j.dept)}</b><small>${j.kind==='lay'?'Lays':'Digs'} ${j.from_m} to ${j.to_m} m${j.emergency?', emergency':''}</small><small>${period(j.start,j.end)}</small></span>
      <span class="bed"><i class="${stage.tone(j)}" style="${move?moving(j):''}${at(j)}"></i>${cuts.map(w=>`<i class="cut" style="${at(w)}"></i>`).join('')}</span></${tag}>`;
  }).join('');
  return `<div class="strip">${lanes}${extra?`<div class="lane"><span class="who"><b>New job</b></span><span class="bed"><i class="new" style="${at(extra)}"></i></span></div>`:''}
    <p><span>0 m</span><span>${road.length_m} m</span></p></div>`;
}
const reasons = flags => `<ul>${flags.map(w=>`<li><b>${esc(w.reason)}</b> ${w.from_m} to ${w.to_m} m, ${w.ids.map(id=>esc(jobById(id).dept)).join(' and ')}</li>`).join('')}</ul>`;

const esc = value => String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const money = n => new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',maximumFractionDigits:0}).format(n);
const iso = ms => new Date(ms).toISOString().slice(0,10);
const period = (a,b) => shortDate(a)+(a.slice(0,4)!==b.slice(0,4)?' '+a.slice(0,4):'')+' – '+shortDate(b)+' '+b.slice(0,4);
const form = $('form'), fields = form.elements;
let filter = '', state, jobs, current, focusJob, redraw;
const geo = window.DIGONCE_STREETS, stage = window.DIGONCE_STAGE;
const roadById = id => state.roads.find(r=>r.id===id);
const jobById = id => jobs.find(j=>j.id===id);

const demo = window.DIGONCE_DEMO;
async function request(path, data) {
  if (demo) return demo.request(path,data);
  if (!window.DIGONCE_API) throw Error('Missing deployment configuration.');
  const response = await fetch(window.DIGONCE_API.replace(/\/$/,'') + path, data ? {
    method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(data)
  } : {});
  const result = await response.json().catch(()=>null);
  if (!response.ok) throw new Error(result?.error || 'API error ' + response.status);
  if (!result?.roads?.length || !Array.isArray(result.jobs) || !Array.isArray(result.conflicts)
      || !result.plans || !result.today || !result.rates || (data && !result.created_id)) {
    throw new Error('Unexpected API response. Check the integration guide.');
  }
  return result;
}

function useState(data) {
  state=data;
  jobs=state.jobs.map(j=>{
    const flags=state.conflicts.filter(c=>c.ids.includes(j.id));
    const status=flags.some(c=>!c.reason.includes('opportunity'))?'Conflict':flags.length?'Coordination':'Planned';
    return {...j, status, road:roadById(j.road_id).name, start:j.start_date,
      end:iso(Date.parse(j.start_date)+(j.days-1)*day)};
  });
  const anchor=Date.parse(jobs.map(j=>j.start).sort()[0]||state.today);
  firstMonday=anchor-((new Date(anchor).getUTCDay()+6)%7)*day;
  offset=0;
  current=jobById(state.created_id)?.road_id || state.roads[0].id;
  focusJob=state.created_id;
  if (demo) {
    const reset=document.createElement('button');
    reset.textContent='Reset demo';
    reset.onclick=()=>{
      if (!confirm('Clear the projects added in this demo tab?')) return;
      useState(demo.reset());
      form.reset();
      $('#grid').replaceChildren();
      filter='';
      $('#search').value='';
      location.hash='Dashboard';
      render();
    };
    $('#mode').replaceChildren('Demo with fictional work orders. '+demo.persistence.replace(' · ','. ')+'. Planning date '+shortDate(state.today)+' '+state.today.slice(0,4)+'. ',reset);
    $('#form-title').textContent='New demo project';
    $('#submit').textContent='Check demo schedule';
  } else $('#mode').textContent=state.mode==='local-mock'
    ? 'Local mock · Simulated roadworks · Planning date '+state.today+' · Saved on this Mac'
    : 'Fictional work orders, saved on this computer. Planning date '+shortDate(state.today)+' '+state.today.slice(0,4);
  $('#foot').textContent='Estimates: '+money(state.rates.restoration_per_m)+' per metre to restore, '+
    money(state.rates.waiting_per_day)+' per day of waiting. '+'The repair rate is from 2020–21 and the waiting price is assumed. '+'Streets and buildings © OpenStreetMap contributors; building heights are estimated.';
  fields.road_id.replaceChildren(...state.roads.map(r=>new Option(r.name,r.id)));
  fields.start_date.min=state.today;
  fields.start_date.max='2099-12-31';
  $('#new').disabled=false;
  $('main').hidden=false;
}

function roadButton(r) {
  const b=document.createElement('button'), list=jobs.filter(j=>j.road_id===r.id);
  b.setAttribute('aria-pressed',String(current===r.id));
  b.onclick=()=>choose(r.id);
  return {b,list,clash:list.some(j=>j.status==='Conflict')};
}
function indexRoads() {
  const key=$('#search').value.trim().toLowerCase();
  const index=$('#roads'), tabs=$('#tabs'), focused=document.activeElement?.parentElement===tabs;
  index.replaceChildren();
  tabs.replaceChildren(...state.roads.map(r=>{
    const {b,clash}=roadButton(r);
    b.innerHTML=esc(r.name)+(clash?'<i></i><span class="sr">, has a conflict</span>':'');
    return b;
  }));
  if (focused) tabs.querySelector('[aria-pressed=true]').focus();
  for (const r of state.roads) {
    if (!(r.name+' '+r.area+((demo || state.mode==='local-mock') && r.id===4?' LB Road':'')).toLowerCase().includes(key)) continue;
    const {b,list}=roadButton(r);
    b.innerHTML=`<b>${r.id}. ${esc(r.name)}</b><small>${esc(r.area)}, ${list.length} project${list.length===1?'':'s'}</small>`;
    index.append(b);
  }
  if(!index.children.length) index.textContent='No matching roads';
}

function choose(id, jobId, origin) {
  const go = () => {
    current=id;
    focusJob=jobId;
    $('#search').value='';
    if (pageNow()!=='Dashboard') { history.pushState(null,'','#Dashboard'); render(); }
    else showRoad();
    scrollTo({top:0,behavior:'instant'});
  };
  if (origin) stage?.spell(origin, roadById(id).name);
  swap(go, 'road');
}
window.DIGONCE_CHOOSE = choose;

function planText(plan) {
  if (!plan) return '<h2>Nothing planned</h2><p>Add a project to check it against this road.</p>';
  const most=Math.max(plan.original.total,plan.recommended?.total??0,1);
  const bar=(name,cost)=>`<div class="cost"><span>${name}</span><b>${money(cost.total)}</b>
    <div style="width:${cost.total/most*100}%"><i style="flex:${cost.restoration_cost}"></i><u style="flex:${cost.waiting_cost}"></u></div></div>`;
  const totals=plan.recommended?`<div>${bar('Filed dates',plan.original)}${bar('Proposed dates',plan.recommended)}
    <p class="key"><i></i>Repairs<u></u>Waiting</p></div>`:'';
  // only the full scheduler works out how wrong the waiting price can be before the advice changes
  const r=plan.waiting_price_range;
  const holds=r && plan.status==='reschedule' ? `<p>${r.to===null?`Still the cheapest at any waiting price from ${money(r.from)} a day`:`Still the cheapest if a day of waiting costs ${money(r.from)} to ${money(r.to)}`}</p>`:'';
  return `<div><h2>${({manual:'The crews need to talk',keep:'Keep the filed dates',reschedule:'Best schedule we found'})[plan.status]}</h2>
    <p>${esc(plan.message).replace(/\d{4}-\d\d-\d\d/g,shortDate)}</p>
    ${plan.contact.length?`<p class="contact">Call <b>${esc(plan.contact.join(' and '))}</b></p>`:''}
    ${plan.recommended?`<p class="total">${plan.net_saving<0?'Extra cost':'Saves'} <b>${money(Math.abs(plan.net_saving))}</b></p>`:''}${holds}</div>${totals}`;
}

function showRoad() {
  indexRoads();
  const road=roadById(current);
  const list=jobs.filter(j=>j.road_id===current).sort((a,b)=>a.start.localeCompare(b.start));
  const warnings=state.conflicts.filter(w=>w.road_id===current);
  focusJob=focusJob || warnings[0]?.ids[1] || list[0]?.id;
  $('#where').textContent=road.area+', 0 to '+road.length_m+' m';
  $('#jobs').innerHTML=list.length?strip(road,list,{flags:warnings,pick:true})+reasons(warnings):'<p>Nothing filed on this road yet.</p>';
  redraw=null;
  stage?.show(road,state);
  redraw=geo?roadMap($('figure'),geo,state.roads,road,()=>stage?.marks()??[],id=>state.conflicts.some(c=>c.road_id===id),choose):null;
  if (!geo) $('figure').textContent='Street layer unavailable. Select a road from the index.';
  function showPlan(id) {
    focusJob=id;
    document.querySelectorAll('[data-job]').forEach(b=>b.setAttribute('aria-pressed',String(+b.dataset.job===id)));
    $('#plan').innerHTML=planText(state.plans[id]);
  }
  document.querySelectorAll('[data-job]').forEach(b=>b.onclick=()=>{showPlan(+b.dataset.job);stage?.focus(+b.dataset.job);});
  showPlan(focusJob);
}

function render() {
  if(!state) return;
  const page=pageNow();
  shown=page;
  document.querySelectorAll('nav a').forEach(a=>{
    if(a.hash==='#'+page) a.setAttribute('aria-current','page');
    else a.removeAttribute('aria-current');
  });
  const clashing=jobs.filter(j=>j.status==='Conflict').length;
  $('#count').textContent=clashing||'';
  $('#desk').hidden=page!=='Dashboard';
  $('#records').hidden=page==='Dashboard';
  redraw=null;
  if(page==='Dashboard') {showRoad();return;}
  const plans=state.roads.map(r=>({road:r,plan:stage.plan(r.id,state),flags:state.conflicts.filter(c=>c.road_id===r.id)}));
  $('#planner').hidden=page!=='Schedule';
  $('.pager').hidden=page!=='Schedule';
  $('#register').hidden=$('#tiles').hidden=page!=='Projects';
  $('#clashes').hidden=page!=='Conflicts';
  if(page==='Projects') showProjects(plans,clashing);
  else if(page==='Conflicts') showConflicts(plans.filter(p=>p.flags.length).sort((a,b)=>b.plan.repair-a.plan.repair));
  else { $('#summary').textContent='Click any job to see it on its road'; renderWeek(); }
}
function showProjects(plans,clashing) {
  const sum=f=>plans.reduce((n,p)=>n+f(p.plan),0), best=[...plans].sort((a,b)=>b.plan.saving-a.plan.saving)[0];
  headline(some(jobs.length,'project'),clashing?clashing+' in conflict':'no conflicts',clashing);
  $('#summary').textContent='On '+some(state.roads.length,'road')+' in Chennai';
  $('#tiles').innerHTML=`<button data-road="${best.road.id}"><strong class="saving">${money(sum(p=>p.saving))}</strong><span>saved by moving dates, most of it on <span data-title>${esc(best.road.name)}</span></span></button>
    <p><strong>${money(sum(p=>p.repair))}</strong><span>in repairs if nothing moves</span></p>`;
  $('#tiles').querySelectorAll('[data-road]').forEach(b=>b.onclick=()=>choose(+b.dataset.road,undefined,b.querySelector('[data-title]')));
  $('#filter').replaceChildren(...['','Conflict','Coordination','Planned'].map(s=>{
    const n=jobs.filter(j=>!s||j.status===s).length, b=document.createElement('button');
    b.innerHTML=(s||'All')+`<small>${n}</small>`;
    b.disabled=!n;
    b.setAttribute('aria-pressed',String(filter===s));
    b.onclick=()=>swap(()=>{filter=s;showProjects(plans,clashing);},'filter');
    return b;
  }));
  const from=Math.min(...jobs.map(j=>Date.parse(j.start))), span=Math.max(...jobs.map(j=>Date.parse(j.end)))+day-from;
  $('table').querySelectorAll('tbody').forEach(t=>t.remove());
  $('table').insertAdjacentHTML('beforeend',plans.map(({road})=>{
    const list=jobs.filter(j=>j.road_id===road.id&&(!filter||j.status===filter));
    return list.length?`<tbody><tr class="group"><th colspan="5" scope="rowgroup"><span data-title="${road.id}">${esc(road.name)}</span> <small>${esc(road.area)}</small></th></tr>${list.map(j=>`<tr style="--row:row-${j.id}"><td><button data-id="${j.id}">${esc(j.dept)}</button></td><td>${j.from_m} to ${j.to_m} m</td>
      <td class="season"><i class="${stage.tone(j)}" style="${moving(j)}left:${(Date.parse(j.start)-from)/span*100}%;width:${j.days*day/span*100}%"></i></td>
      <td>${period(j.start,j.end)}</td><td class="${j.status}">${j.status}</td></tr>`).join('')}</tbody>`:'';
  }).join(''));
  opens($('table'));
  $('table').querySelectorAll('tbody tr:not(.group)').forEach(tr=>tr.addEventListener('click',e=>{ if(!e.target.closest('button')) tr.querySelector('button').click(); }));
}
function showConflicts(list) {
  const n=state.conflicts.length;
  headline(n?some(n,'conflict'):'No conflicts',n?'on '+some(list.length,'road'):'every road is clear',n);
  $('#summary').textContent=n?'Red marks the metres where two jobs meet':'No jobs share the same metres';
  $('#clashes').innerHTML=list.map(({road,plan,flags},i)=>`<article>
    <div class="what"><h2 data-title>${esc(road.name)}</h2><p>${esc(road.area)}</p>
      <p class="total ${plan.manual?'Conflict':''}">${plan.manual?'No dates fit every deadline':'<b class="'+(i?'':'saving')+'">'+money(plan.saving)+'</b> saved by moving dates'}</p>
      <button class="${i?'':'primary'}" data-road="${road.id}">See it on the road</button></div>
    <div>${strip(road,plan.jobs.map(j=>jobById(j.id)),{flags,move:true})}${reasons(flags)}</div></article>`).join('');
  $('#clashes').querySelectorAll('[data-road]').forEach(b=>b.onclick=()=>choose(+b.dataset.road,undefined,b.closest('article').querySelector('[data-title]')));
}

// shows where the new job lands on the road, and who is already there
function preview() {
  const road=roadById(+fields.road_id.value), a=+fields.from_m.value, b=+fields.to_m.value, list=jobs.filter(j=>j.road_id===road.id);
  const ok=b>a && b<=road.length_m && a>=0, meets=ok?[...new Set(list.filter(j=>j.from_m<b && a<j.to_m).map(j=>j.dept))]:[];
  $('#preview').innerHTML=strip(road,list,{extra:ok?{from_m:a,to_m:b}:null})+`<p>${!ok?'Set a start and end inside the road.':meets.length?'Shares metres with '+esc(meets.join(' and ')):'No other job on these metres'}</p>`;
}
form.oninput=()=>{$('#error').textContent='';preview();};
function limits() {
  const limit=roadById(+fields.road_id.value).length_m;
  fields.from_m.max=limit-1;
  fields.to_m.max=limit;
  $('#limits').textContent='Distances along the selected road, 0–'+limit+' m';
}
$('#new').onclick=()=>{
  form.reset();
  fields.road_id.value=current;
  fields.start_date.value=state.today;
  fields.from_m.value=0;
  fields.to_m.value=Math.min(100,roadById(current).length_m);
  limits();
  preview();
  $('#error').textContent='';
  reshape($('#new'),$('dialog'),()=>$('dialog').showModal());
};
// the button becomes the form, and the form goes back to being the button
function reshape(from,to,change) {
  from.style.viewTransitionName='form';
  swap(()=>{from.style.viewTransitionName='';to.style.viewTransitionName='form';change();},'form');
}
const shut=()=>reshape($('dialog'),$('#new'),()=>$('dialog').close());
$('dialog').oncancel=e=>{e.preventDefault();shut();};
fields.road_id.onchange=()=>{limits();preview();};
$('#close').onclick=shut;
form.onsubmit=async event=>{
  event.preventDefault();
  const job=Object.fromEntries(new FormData(form));
  for(const k of ['road_id','days','from_m','to_m']) job[k]=Number(job[k]);
  job.emergency=fields.emergency.checked;
  job.finish_by=job.finish_by||null;
  const error=$('#error');
  if(job.to_m<=job.from_m) {error.textContent='End distance must exceed start distance.';return;}
  if(job.finish_by && iso(Date.parse(job.start_date)+(job.days-1)*day)>job.finish_by) {
    error.textContent='The work ends after its deadline.';return;
  }
  $('#submit').disabled=true;
  error.textContent='Checking schedule…';
  try {
    const saved=await request('/jobs',job);
    // the striped block from the form becomes the job on the timeline
    const block=$('#preview .new');
    if(block) block.style.cssText+=`;view-transition-name:job-${saved.created_id};view-transition-class:job j0`;
    $('dialog').style.viewTransitionName='form';
    swap(()=>{
      $('dialog').close();
      useState(saved);
      $('#search').value='';
      filter='';
      history.replaceState(null,'','#Dashboard');
      render();
      scrollTo({top:0,behavior:'instant'});
    },'road');
  } catch(e) {
    error.textContent=e.message+' Check the register before retrying.';
  } finally { $('#submit').disabled=false; }
};
$('#search').oninput=indexRoads;
$('#prev').onclick=()=>toWeek(offset-7);
$('#next').onclick=()=>toWeek(offset+7);
window.onresize=()=>redraw?.();
// the map follows the Fix button and the theme
addEventListener('digonce-plan',()=>redraw?.());
new MutationObserver(()=>redraw?.()).observe(document.documentElement,{attributeFilter:['data-theme']});
window.onhashchange=()=>{
  const to=pageNow();
  if(!state || to===shown) return render();
  swap(()=>{render();scrollTo({top:0,behavior:'instant'});}, 'page');
};
addEventListener('scroll',()=>document.documentElement.classList.toggle('scrolled',scrollY>24),{passive:true});
async function load() {
  try {
    useState(await request('/state'));
    render();
  } catch(e) {
    $('#mode').textContent='Unable to load · '+e.message+(!window.DIGONCE_API?' · Reload the demo.':' · Start it again with python -m app.website');
  }
}
load();

(()=>{const button=document.getElementById('live-map-toggle'),panel=document.getElementById('live-map-panel'),frame=document.getElementById('live-map-frame');if(!button||!panel||!frame)return;button.addEventListener('click',()=>{const open=panel.hidden;panel.hidden=!open;button.setAttribute('aria-expanded',String(open));button.textContent=open?'Hide online map':'Load online map';if(open&&!frame.hasAttribute('src'))frame.src='https://www.openstreetmap.org/export/embed.html?bbox=80.10%2C12.94%2C80.36%2C13.17&layer=mapnik';});})();
