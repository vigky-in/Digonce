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
  $('#week').textContent = period(start,end);
  const days = ['Mon','Tue','Wed','Thu','Fri','Sat','Sun'];
  const cells = header => days.map((name,i) =>
    `<div class="cell ${i > 4 ? 'weekend' : ''}" style="grid-column:${i+2}">
      ${header ? name + ' ' + dateAt(offset+i).slice(-2) : ''}
    </div>`).join('');

  const visible = jobs.filter(job => job.start <= end && job.end >= start);
  const rows = visible.map(job => {
    // Clip each job to the visible week. The road name occupies column one.
    const left = Math.max(0, (Date.parse(job.start) - Date.parse(start)) / day);
    const right = Math.min(6, (Date.parse(job.end) - Date.parse(start)) / day);
    return `<div class="row">
      <div class="road">${esc(job.road)}<small>${esc(job.dept)}</small></div>
      ${cells(false)}
      <div class="bar ${job.status}" style="grid-column:${left+2}/${right+3}">
        ${job.status} · ${shortDate(job.start)} – ${shortDate(job.end)}
      </div>
    </div>`;
  });
  $('#grid').innerHTML = `<div class="row"><div class="road">Road / crew</div>${cells(true)}</div>`
    + (rows.join('') || '<div class="road">No projects this week</div>');
}

const esc = value => String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const money = n => new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',maximumFractionDigits:0}).format(n);
const iso = ms => new Date(ms).toISOString().slice(0,10);
const period = (a,b) => shortDate(a)+(a.slice(0,4)!==b.slice(0,4)?' '+a.slice(0,4):'')+' – '+shortDate(b)+' '+b.slice(0,4);
const form = $('form'), fields = form.elements;
let state, jobs, geo, current, focusJob, redraw;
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
      $('tbody').replaceChildren();
      $('#grid').replaceChildren();
      $('#filter').value='';
      $('#search').value='';
      location.hash='Dashboard';
      render();
    };
    $('#mode').replaceChildren('Browser demo · Fictional work orders · '+demo.persistence+' · Planning date '+state.today+' ',reset);
    $('#form-title').textContent='New demo project';
    $('#submit').textContent='Check demo schedule';
  } else $('#mode').textContent=state.mode==='local-mock'
    ? 'Local mock · Simulated roadworks · Planning date '+state.today+' · Saved on this Mac'
    : 'Configured API · Planning date '+state.today;
  $('#foot').textContent='Estimated rates · '+money(state.rates.restoration_per_m)+'/m restoration · '+
    money(state.rates.waiting_per_day)+'/waiting day. '+(demo || state.mode==='local-mock'?'2020–21 estimate and assumed waiting price.':'');
  fields.road_id.replaceChildren(...state.roads.map(r=>new Option(r.name,r.id)));
  fields.start_date.min=state.today;
  fields.start_date.max='2099-12-31';
  $('#new').disabled=false;
  $('main').hidden=false;
}

function indexRoads() {
  const key=$('#search').value.trim().toLowerCase();
  const index=$('#roads');
  index.replaceChildren();
  for (const r of state.roads) {
    if (!(r.name+' '+r.area+((demo || state.mode==='local-mock') && r.id===4?' LB Road':'')).toLowerCase().includes(key)) continue;
    const b=document.createElement('button');
    b.setAttribute('aria-pressed',String(current===r.id));
    const count=jobs.filter(j=>j.road_id===r.id).length;
    b.innerHTML=`<b>${r.id} · ${esc(r.name)}</b><small>${esc(r.area)} · ${count} project${count===1?'':'s'}</small>`;
    b.onclick=()=>choose(r.id);
    index.append(b);
  }
  if(!index.children.length) index.textContent='No matching roads';
}

function choose(id, jobId) {
  current=id;
  focusJob=jobId;
  $('#search').value='';
  if (location.hash!=='#Dashboard') location.hash='Dashboard';
  else showRoad();
}

function timeline(plan) {
  if (!plan) return '<p>No scheduled work for this road.</p>';
  const dates=plan.jobs.flatMap(j=>[j.original_start,j.original_end,j.recommended_end]).filter(Boolean).map(Date.parse);
  const start=Math.min(...dates), span=Math.max(...dates)-start+day;
  function lane(a,b,type) {
    const left=(Date.parse(a)-start)*100/span;
    const width=(Date.parse(b)-Date.parse(a)+day)*100/span;
    return `<div class="lane"><span>${type}</span><div><i style="left:${left}%;width:${width}%"></i></div>
      <small>${esc(period(a,b))}</small></div>`;
  }
  const rows=plan.jobs.map(j=>`<div class="comparison">
    <b>${esc(j.dept)} · P-${j.id}</b> ${j.waiting_days?' · +'+j.waiting_days+' days':''}
    ${lane(j.original_start,j.original_end,'Filed')}
    ${j.recommended_start?lane(j.recommended_start,j.recommended_end,'Proposed'):''}
    </div>`).join('');
  const totals=plan.recommended?`<p>Filed ${money(plan.original.total)} → Proposed ${money(plan.recommended.total)}
    (includes ${money(plan.recommended.waiting_cost)} waiting cost)</p>
    <b>${plan.net_saving<0?'Estimated extra cost':'Estimated net saving'} · ${money(Math.abs(plan.net_saving))}</b>`:'';
  return `<h2>${({manual:'Manual coordination',keep:'Keep filed dates',reschedule:'Best candidate schedule'})[plan.status]}</h2>
    <p>${esc(plan.message)}</p>${rows}${totals}
    <p>${plan.contact.length?'Contact '+esc(plan.contact.join(', ')):'No other department listed for contact.'}</p>`;
}

function showRoad() {
  indexRoads();
  const road=roadById(current);
  const list=jobs.filter(j=>j.road_id===current).sort((a,b)=>a.start.localeCompare(b.start));
  const warnings=state.conflicts.filter(w=>w.road_id===current);
  focusJob=focusJob || warnings[0]?.ids[1] || list[0]?.id;
  $('#sheet').innerHTML=`<div class="caption">${esc(road.area)} / Section 0–${road.length_m} m</div>
    <h1>${esc(road.name)}</h1><figure></figure>
    <div class="tools"><h2>Scheduled work</h2><a href="#Schedule">Weekly view →</a></div>
    ${list.map(j=>`<button class="job" data-job="${j.id}" aria-pressed="${j.id===focusJob}">
      <span class="code">P-${j.id}</span><b>${esc(j.dept)}<small>${j.kind==='dig'?'Dig':'Lay'} · ${j.from_m}–${j.to_m} m${j.emergency?' · Emergency':''}</small></b>
      <span class="dates">${period(j.start,j.end)}</span><span class="status ${j.status}">${j.status}</span>
    </button>`).join('')}
    ${warnings.map(w=>`<a class="review" href="#Conflicts">${esc(w.reason)} · ${w.from_m}–${w.to_m} m · P-${w.ids.join(' / P-')} →</a>`).join('')}
    <section id="plan" aria-live="polite"></section>`;
  redraw=geo?roadMap($('figure'),geo,state.roads,road,warnings,choose):null;
  if (!geo) $('figure').textContent='Street layer unavailable. Select a road from the index.';
  function showPlan(id) {
    focusJob=id;
    document.querySelectorAll('[data-job]').forEach(b=>b.setAttribute('aria-pressed',String(+b.dataset.job===id)));
    $('#plan').innerHTML=timeline(state.plans[id]);
  }
  document.querySelectorAll('[data-job]').forEach(b=>b.onclick=()=>showPlan(+b.dataset.job));
  showPlan(focusJob);
}

function render() {
  if(!state) return;
  const hash=location.hash.slice(1);
  const page=['Projects','Schedule','Conflicts'].includes(hash)?hash:'Dashboard';
  document.querySelectorAll('nav a').forEach(a=>{
    if(a.hash==='#'+page) a.setAttribute('aria-current','page');
    else a.removeAttribute('aria-current');
  });
  $('#desk').hidden=page!=='Dashboard';
  $('#records').hidden=page==='Dashboard';
  redraw=null;
  if(page==='Dashboard') {showRoad();return;}
  const conflicts=page==='Conflicts';
  $('#records h1').textContent=page;
  $('#summary').textContent=conflicts?state.conflicts.length+' shared sections to review. Select a project for its schedule.':
    jobs.length+' projects across '+state.roads.length+' roads in Chennai';
  $('#planner').hidden=page!=='Schedule';
  $('#register').hidden=page==='Schedule';
  $('#filter').hidden=page!=='Projects';
  $('#listTitle').textContent=conflicts?'Work requiring review':'Project register';
  $('tbody').innerHTML=jobs.filter(j=>conflicts?j.status!=='Planned':!$('#filter').value||j.status===$('#filter').value)
    .map(j=>`<tr><td><button data-id="${j.id}">P-${j.id} · ${esc(j.road)}</button></td><td>${esc(j.dept)}</td>
      <td>${period(j.start,j.end)}</td><td class="${j.status}">${j.status}</td></tr>`).join('');
  document.querySelectorAll('[data-id]').forEach(b=>b.onclick=()=>{
    const job=jobById(+b.dataset.id);
    choose(job.road_id,job.id);
  });
  renderWeek();
}

form.oninput=()=>$('#error').textContent='';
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
  $('#error').textContent='';
  $('dialog').showModal();
};
fields.road_id.onchange=limits;
$('#close').onclick=()=>$('dialog').close();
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
    useState(await request('/jobs',job));
    $('#search').value='';
    $('#filter').value='';
    $('dialog').close();
    location.hash='Dashboard';
    render();
    $('#plan').scrollIntoView({block:'nearest'});
  } catch(e) {
    error.textContent=e.message+' Check the register before retrying.';
  } finally { $('#submit').disabled=false; }
};
$('#search').oninput=indexRoads;
$('#prev').onclick=()=>{offset-=7;renderWeek();};
$('#next').onclick=()=>{offset+=7;renderWeek();};
$('#reset').onclick=()=>{offset=0;renderWeek();};
$('#filter').onchange=render;
window.onresize=()=>redraw?.();
window.onhashchange=render;
async function load() {
  try {
    const [data,streets]=await Promise.all([request('/state'),fetch('streets.json').then(r=>r.json()).catch(()=>null)]);
    geo=streets;
    useState(data);
    render();
  } catch(e) {
    $('#mode').textContent='Unable to load · '+e.message+(!window.DIGONCE_API?' · Reload the demo.':' · Start local_demo.py and open http://127.0.0.1:8787/');
  }
}
load();
