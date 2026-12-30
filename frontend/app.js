const $ = selector => document.querySelector(selector);
const firstMonday = Date.UTC(2027, 1, 1);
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

// Sample records. Replace with the team's project API when ready.
const jobs = [
  ['2nd Avenue', 'Corporation', 0, 2, 'Conflict'],
  ['2nd Avenue', 'Metrowater', 2, 5, 'Conflict'],
  ['3rd Avenue', 'Electricity', 1, 4, 'Planned'],
  ['Usman Road', 'Corporation', 3, 6, 'Cleared'],
  ['LB Road', 'Metrowater', 0, 1, 'Cleared'],
  ['100 Feet Road', 'Electricity', 7, 9, 'Planned'],
  ['LB Road', 'Corporation', 9, 11, 'Planned'],
  ['Usman Road', 'Electricity', 14, 17, 'Planned']
].map(([road, dept, start, end, status]) => ({
  road, dept, start: dateAt(start), end: dateAt(end), status
}));

function renderWeek() {
  const start = dateAt(offset);
  const end = dateAt(offset + 6);
  $('#week').textContent = shortDate(start) + ' – ' + shortDate(end) + ' ' + end.slice(0,4);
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
      <div class="road">${job.road}<small>${job.dept}</small></div>
      ${cells(false)}
      <div class="bar ${job.status}" style="grid-column:${left+2}/${right+3}">
        ${job.status} · ${shortDate(job.start)} – ${shortDate(job.end)}
      </div>
    </div>`;
  });
  $('#grid').innerHTML = `<div class="row"><div class="road">Road / crew</div>${cells(true)}</div>`
    + (rows.join('') || '<div class="road">No projects this week</div>');
}

// Each road has a stable index, independent of the search results.
const roads = [...new Set(jobs.map(job => job.road))];
let currentRoad = roads[0];
const number = n => String(n).padStart(2,'0');
const period = job => shortDate(job.start) + ' – ' + shortDate(job.end) + ' ' + job.end.slice(0,4);

function roadIndex() {
  const key = $('#search').value.trim().toLowerCase();
  $('#roads').innerHTML = roads.map((road, index) => {
    if (!road.toLowerCase().includes(key)) return '';
    const count = jobs.filter(job => job.road === road).length;
    return `<button data-road="${index}" aria-pressed="${road === currentRoad}">
      <b>${road}</b><small>${count} project${count === 1 ? '' : 's'}</small>
    </button>`;
  }).join('') || '<p>No matching roads</p>';
}

// The drawing is illustrative. The team has not supplied survey coordinates.
function diagram(overlap) {
  return `<figure><div class="scroll">
    <svg viewBox="0 0 820 224" role="img" aria-label="Illustrative road plan with a marked work area">
      <defs>
        <pattern id="dots" width="15" height="15" patternUnits="userSpaceOnUse">
          <circle cx="2" cy="2" r="0.9" fill="#c8d1de"/>
        </pattern>
        <pattern id="hatch" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(35)">
          <rect width="7" height="7" fill="#ffece4"/><path d="M0 0V7" stroke="#c24d29" stroke-width="3"/>
        </pattern>
      </defs>
      <rect width="820" height="224" fill="url(#dots)"/>
      <g fill="#edf0f4" stroke="#c0cad7">
        <path d="M0 0H115V65H0M135 0H178V65H135ZM236 0V65H365V0M379 0V65H480V0M495 0V65H596L619 0M676 0L653 65H820V0"/>
        <path d="M0 224V158H177V224M236 224V158H300V224M314 224V158H437V224M452 224V158H563L540 224M597 224L621 158H753V224M766 224V158H820V224"/>
      </g>
      <path d="M0 112H820M206 0V224M648 0L570 224" stroke="#8996a5" stroke-dasharray="10 8" fill="none"/>
      <path d="M42 91H780V133H42Z" fill="#164bc822" stroke="#164bc8" stroke-width="2"/>
      <path d="M42 83V141M780 83V141" stroke="#164bc8" stroke-width="3"/>
      ${overlap ? '<rect x="336" y="91" width="145" height="42" fill="url(#hatch)" stroke="#bb391e"/><path d="M408 90V48" stroke="#bb391e"/><text x="408" y="38" text-anchor="middle" fill="#a53717" font-size="16">Shared work area</text>' : ''}
      <g font-size="14" fill="#164bc8" font-family="monospace"><text x="36" y="78">A</text><text x="775" y="78">B</text></g>
    </svg></div><figcaption>Illustrative section A–B · Not to scale${overlap ? ' · Hatching marks the sample overlap' : ''}</figcaption></figure>`;
}

function showRoad() {
  roadIndex();
  const list = jobs.filter(j => j.road === currentRoad).sort((a,b) => a.start.localeCompare(b.start));
  const overlap = list.some(j => j.status === 'Conflict');
  $('#sheet').innerHTML = `
    <div class="caption">Chennai &nbsp; / &nbsp; Road ${number(roads.indexOf(currentRoad)+1)}</div>
    <h1>${currentRoad}</h1>
    ${diagram(overlap)}
    <div class="tools"><h2>Scheduled work</h2><a href="#Schedule">Weekly view →</a></div>
    ${list.map(j => `<div class="job">
      <span class="code">P-${number(j.id)}</span><b>${j.dept}</b>
      <span class="dates">${period(j)}</span><span class="status ${j.status}">${j.status}</span>
    </div>`).join('')}
    ${overlap ? '<a class="review" href="#Conflicts">3 Feb · Both crews are scheduled here on the same day. Review →</a>' : ''}`;
}

jobs.forEach((job,i) => job.id = i+1);
$('#roads').onclick = event => {
  const button = event.target.closest('button');
  if (!button) return;
  currentRoad = roads[Number(button.dataset.road)];
  showRoad();
};
$('#search').oninput = roadIndex;

function render() {
  const hash = location.hash.slice(1);
  const page = ['Projects','Schedule','Conflicts'].includes(hash) ? hash : 'Dashboard';
  document.querySelectorAll('nav a').forEach(link => {
    if (link.hash === '#' + page) link.setAttribute('aria-current','page');
    else link.removeAttribute('aria-current');
  });
  $('#desk').hidden = page !== 'Dashboard';
  $('#records').hidden = page === 'Dashboard';
  if (page === 'Dashboard') return showRoad();
  const conflicts = page === 'Conflicts';
  $('#records h1').textContent = page;
  $('#summary').textContent = conflicts
    ? '2nd Avenue · Corporation and Metrowater both plan to work on 3 February 2027.'
    : jobs.length + ' projects across 5 roads in Chennai';
  $('#planner').hidden = page !== 'Schedule';
  $('#register').hidden = page === 'Schedule';
  $('#filter').hidden = page !== 'Projects';
  $('#listTitle').textContent = conflicts ? 'Projects to review' : 'Project register';
  const status = conflicts ? 'Conflict' : $('#filter').value;
  $('tbody').innerHTML = jobs.filter(j => !status || j.status === status).map(j =>
    `<tr><td>${j.road}</td><td>${j.dept}</td><td>${period(j)}</td>
    <td class="${j.status}">${j.status}</td></tr>`).join('');
  renderWeek();
}

$('#prev').onclick = () => { offset -= 7; renderWeek(); };
$('#next').onclick = () => { offset += 7; renderWeek(); };
$('#reset').onclick = () => { offset = 0; renderWeek(); };
$('#new').onclick = () => {
  $('form').elements.road.value = currentRoad;
  $('dialog').showModal();
};
$('#close').onclick = () => $('dialog').close();
$('#filter').onchange = render;
$('form').onsubmit = event => {
  event.preventDefault();
  const job = Object.fromEntries(new FormData(event.target));
  if (job.end < job.start) return alert('Choose an end date on or after the start date.');
  jobs.unshift({ ...job, status: 'Planned', id: jobs.length + 1 });
  currentRoad = job.road;
  $('#search').value = '';
  $('#filter').value = '';
  $('dialog').close();
  location.hash = 'Dashboard';
  render();
};
window.onhashchange = render;
render();
