// The opening view of the Roads page: the 3D street, its headline, the money and the timeline.
import { dayOf, roadPlan, cutsRoad, clash, LAYER } from './plan.js';

const $ = id => document.getElementById(id), root = document.documentElement, still = matchMedia('(prefers-reduced-motion:reduce)');
const esc = s => String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;');
const date = d => new Date(d * 86400000).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const money = n => '₹' + Math.round(n).toLocaleString('en-IN'), times = n => n === 1 ? 'once' : n === 2 ? 'twice' : n + ' times';
const ease = k => k < .5 ? 2 * k * k : 1 - (2 - 2 * k) ** 2 / 2, clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
// dips before it leaves and overshoots a little before it settles
const spring = k => { const c = 1.9; return k <= 0 ? 0 : k >= 1 ? 1 : k < .5 ? (2 * k) ** 2 * ((c + 1) * 2 * k - c) / 2 : ((2 * k - 2) ** 2 * ((c + 1) * (2 * k - 2) + c) + 2) / 2; };
// follows the finger inside its limit, then gives less and less
const band = (v, max) => Math.abs(v) <= max ? v : Math.sign(v) * (max + (1 - 1 / ((Math.abs(v) - max) * 2.2 / max + 1)) * max * .35);
// the streets, the buildings and the 3D code; the page is readable and usable before they arrive. async = false runs them in this order
let loading;
const add = src => new Promise((done, fail) => { const s = document.createElement('script'); s.src = src; s.async = false; s.onload = done; s.onerror = () => fail(Error(src)); document.head.append(s); });
const city = () => loading ??= Promise.all([window.DIGONCE_STREETS || add('streets-data.js'), window.DIGONCE_SCENE || add('street-scene.js')]);
let onward = null, seenBy = true, idle = 0, from = [0, 0]; // onward = the next road with a conflict
let view, failed = false, road, plan, key = 'filed', day = 0, first = 0, last = 1, moves = [], dirty = false, ticking = false, then = 0;
let point = [0, 0], lean = [0, 0], orbit = [0, 0], held = null, back = false;

// Each word is its own piece, so a word that both headlines share travels instead of being replaced.
export function spell(el, text) {
  const end = /[,.]$/.test(text) ? text.slice(-1) : '', seen = {};
  const piece = w => `<span class="word" data-word="${esc(w)}" style="view-transition-name:w-${w === ',' ? 'comma' : w === '.' ? 'stop' : w.replace(/\W/g, '_')}${seen[w] = (seen[w] || 0) + 1};view-transition-class:word">${esc(w)}</span>`;
  const all = (end ? text.slice(0, -1) : text).split(' ').map(piece), last = all.pop();
  el.innerHTML = [...all, end ? `<span style="white-space:nowrap">${last}${piece(end)}</span>` : last].join(' '); // the comma never wraps alone
}
// Moves elements from where they are now to where a change puts them. Starts from mid-flight if it is interrupted.
function glide(find, change, frames, options) {
  const was = new Map(find().map(([k, e]) => [k, e.getBoundingClientRect()])); find().forEach(([, e]) => e.getAnimations().forEach(a => a.id === 'glide' && a.cancel())); change();
  if (still.matches) return;
  for (const [k, e] of find()) { const b = e.getBoundingClientRect(), a = was.get(k), f = frames(a && [a.left - b.left, a.top - b.top], e); if (f) e.animate(f, { id: 'glide', fill: 'backwards', ...options(e) }); }
}
const CROSS = 'cubic-bezier(.77,0,.175,1)', OUT = 'cubic-bezier(.23,1,.32,1)';
const left = d => (d - first) / (last - first) * 100;
function rows() {
  $('rows').innerHTML = plan.jobs.map((j, i) => `<div class="row" data-row="${j.id}" style="--i:${i}"><button title="Go to this job">${esc(j.dept)}</button><div class="track"><s style="left:${left(j.filed)}%;width:${left(first + j.days)}%"></s><i class="${j.kind === 'lay' ? 'road' : LAYER[j.dept]}" data-bar="${j.id}" style="view-transition-name:job-${j.id};view-transition-class:job j${i};width:${left(first + j.days)}%"></i><span data-dates="${j.id}"></span></div></div>`).join('');
  for (const r of $('rows').children) { const id = +r.dataset.row; r.onpointerenter = () => glow(id); r.onpointerleave = () => glow(null); r.firstChild.onclick = () => window.DIGONCE_STAGE.focus(id); r.firstChild.onfocus = () => glow(id); r.firstChild.onblur = () => glow(null); }
  const step = [1, 2, 7, 14, 28, 91, 182, 365, 3650].find(s => (last - first) / s <= 7), ticks = []; for (let d = first; d < last - step * .5; d += step) ticks.push(`<span style="left:${left(d)}%">${date(d)}</span>`);
  $('axis').innerHTML = ticks.join('');
  $('calls').innerHTML = plan.jobs.filter(j => j.kind === 'dig').map(j => `<div class="call" id="c-${j.id}" data-say="Cut by ${esc(j.dept)}">Cut by ${esc(j.dept)}</div>`).join('');
  const on = (l, names, none) => [...new Set(plan.jobs.filter(j => j.kind === 'dig' && LAYER[j.dept] === l).map(j => names[j.dept]))].join(', ') || none;
  $('l-power').textContent = on('power', { Electricity: 'Power', Telecom: 'Telecom' }, 'Power'); $('l-water').textContent = on('water', { Metrowater: 'Water', Gas: 'Gas', Corporation: 'Drain' }, 'Water');
}
const number = $('result'); let counting;
function count(to, text) {
  cancelAnimationFrame(counting); if (still.matches) { number.textContent = text(to); return; }
  const t0 = performance.now(), go = now => { const k = clamp((now - t0) / 550); number.textContent = text(to * (1 - (1 - k) ** 3)); if (k < 1) counting = requestAnimationFrame(go); }; go(t0);
}
function words(quiet) {
  const cuts = plan.jobs.filter(j => cutsRoad(j, plan.jobs, key)).length, fixed = key === 'proposed', bad = cuts > 0 || clash(plan.jobs, key) || plan.manual;
  root.classList.toggle('fixed', fixed); root.classList.toggle('bad', bad);
  const say = () => { spell($('road'), road.name + ','); $('road').parentElement.classList.toggle('long', road.name.length > 13); spell($('verdict'), cuts ? `cut ${times(cuts)}` : clash(plan.jobs, key) ? 'two crews at once' : fixed ? 'never cut' : plan.jobs.length ? 'no conflicts' : 'nothing planned'); };
  // the same word slides to its new place; a new one comes up out of the line
  quiet ? say() : glide(() => [...document.querySelectorAll('#stage h1 .word')].map(e => [e.dataset.word, e]), say, d => d ? (d[0] || d[1]) && [{ translate: `${d[0]}px ${d[1]}px` }, { translate: '0 0' }] : [{ opacity: 0, translate: '0 .35em', filter: 'blur(4px)' }, { opacity: 1, translate: '0 0', filter: 'blur(0)' }], () => ({ duration: 420, easing: OUT }));
  const show = fixed ? [plan.saving, n => money(n) + ' saved'] : [plan.repair, money]; quiet ? number.textContent = show[1](show[0]) : count(...show);
  $('cost').textContent = fixed ? `if ${plan.jobs.filter(j => j.filed !== j.proposed).map(j => `${j.dept} starts on ${date(j.proposed)}`).join(' and ')}` : plan.manual ? 'No dates fit every deadline. The crews need to talk.' : cuts ? `to repair ${cuts === 1 ? 'the cut' : 'the cuts'} in a new road` : plan.repair ? 'to restore the road after this work' : 'in repairs. These dates already work.';
  $('onward').hidden = !onward || (plan.moves && !fixed); if (onward) $('onward').textContent = `Next conflict: ${onward.name}`;
  $('fix').hidden = !plan.moves; $('fix').classList.toggle('primary', !fixed); $('fix').textContent = fixed ? 'Filed dates' : 'Fix the schedule'; $('fix').setAttribute('aria-pressed', fixed);
  const place = () => { for (const j of plan.jobs) { const b = document.querySelector(`[data-bar="${j.id}"]`), d = document.querySelector(`[data-dates="${j.id}"]`); const a = left(j[key]), z = left(j[key] + j.days), before = z > (innerWidth < 861 ? 50 : 62) && a > 34; b.style.left = a + '%'; d.style.left = (before ? a : z) + '%'; d.classList.toggle('before', before); d.textContent = `${date(j[key])} to ${date(j[key] + j.days - 1)}`; }
    $('rows').append(...[...plan.jobs].sort((a, b) => a[key] - b[key] || a.id - b.id).map(j => document.querySelector(`[data-row="${j.id}"]`))); };
  if (quiet) place(); else {
    // the crews queue again in the new order: rows change lanes while bars change dates, so a moved job swings past the others
    const bars = () => [...$('rows').querySelectorAll('[data-bar],[data-dates]')].map(e => [e.dataset.bar ? 'b' + e.dataset.bar : 'd' + e.dataset.dates, e]);
    glide(bars, () => glide(() => [...$('rows').children].map(e => [e.dataset.row, e]), place, d => d?.[1] && [{ translate: `0 ${d[1]}px` }, { translate: '0 0' }], () => ({ duration: 620, easing: CROSS })),
      (d, e) => d && Math.abs(d[0]) > 1 && [{ translate: `${d[0]}px 0`, scale: 1 }, { scale: e.dataset.bar ? '1 1.25' : 1, offset: .5 }, { translate: '0 0', scale: 1 }], () => ({ duration: 620, easing: OUT }));
  }
  const lay = plan.jobs.filter(j => j.kind === 'lay').sort((a, b) => a[key] - b[key])[0]; $('zone').hidden = !lay; if (lay) $('zone').style.left = `calc(var(--l) + (100% - var(--l))*${left(lay[key] + lay.days) / 100})`;
  dispatchEvent(new Event('digonce-plan'));
  $('zone').textContent = cuts ? 'New road is open. Any dig here cuts it' : 'New road is open';
}
function show(d) {
  day = clamp(d, first, last); const at = Math.min(last - 1, Math.floor(day)), busy = plan.jobs.filter(j => day >= j[key] && day < j[key] + j.days), scars = plan.jobs.filter(j => day >= j[key] + j.days && cutsRoad(j, plan.jobs, key)).length;
  const say = busy.length ? busy.map(j => j.dept).join(' and ') + (busy.length > 1 ? ' on site together' : busy[0].kind === 'lay' ? ' laying the road' : ' digging') : scars ? `New road cut ${times(scars)}` : plan.jobs.length ? 'No work today' : 'No work planned';
  $('day').textContent = date(at); if ($('what').textContent !== say) $('what').textContent = say;
  $('t').value = left(day); $('t').setAttribute('aria-valuetext', `${date(at)}. ${say}`); $('when').style.setProperty('--p', left(day) / 100);
  for (const j of plan.jobs) $('c-' + j.id)?.classList.toggle('on', day > j[key] && cutsRoad(j, plan.jobs, key));
  view?.update(day); dirty = true;
}
// a queue of timed moves; any click or drag on the timeline replaces it at once
function run(list) { moves = list; $('play').textContent = moves.length ? 'Pause' : 'Play'; wake(); }
const timed = (ms, f) => { let t = 0; return dt => { t += dt; const k = Math.min(1, t / ms); f(k); return k === 1; }; };
const travel = (to, ms, curve = k => k) => { let from; return timed(ms, k => { from ??= day; show(from + (to - from) * curve(k)); }); };
const wait = ms => timed(ms, () => {});
const lift = (from, ms) => timed(ms + 240, k => { const t = k * (ms + 240), one = d => from + (1 - from) * spring(clamp((t - d) / ms)); view?.raise(one(0), one(120), one(240)); dirty = true; });
const glint = () => timed(1000, k => { if (key === 'proposed') view?.glint(ease(k)); dirty = true; });
const pull = ms => timed(ms, k => { view?.pull(1 - (1 - k) ** 3); root.classList.toggle('near', k < .75); dirty = true; });
const settle = () => { view?.raise(1); view?.pull(1); root.classList.remove('near'); view?.glint(0); dirty = true; };

// nothing is drawn while the street is out of sight; drawing it anyway piles up work and freezes the page
const ready = () => view?.built && seenBy && road && window.DIGONCE_STREETS.routes[road.id] && $('scene').offsetWidth > 0;
function wake() { if (!ticking) { ticking = true; then = 0; requestAnimationFrame(frame); } }
function frame(now) {
  const dt = then ? Math.min(64, now - then) : 16; then = now;
  if (moves.length && moves[0](dt)) { moves.shift(); if (!moves.length) $('play').textContent = 'Play'; }
  const k = 1 - Math.exp(-dt / 170), to = held ? point : [point[0], point[1]]; let moving = false;
  for (const i of [0, 1]) { const d = to[i] - lean[i]; if (Math.abs(d) > .003) { lean[i] += d * k; moving = true; } }
  if (back) { back = false; for (const [i, max] of [[0, .62], [1, .2]]) { const d = clamp(orbit[i], -max, max) - orbit[i]; if (Math.abs(d) > .0005) { orbit[i] += d * (1 - Math.exp(-dt / 90)); back = true; } } moving = true; }
  if (moving || held) { root.style.setProperty('--lx', lean[0].toFixed(3)); root.style.setProperty('--ly', lean[1].toFixed(3)); view?.turn(orbit[0] + lean[0] * .06, orbit[1] + lean[1] * .03); dirty = true; }
  // the street is only redrawn when something changes; in between, the traffic moves over the last picture
  const busy = moves.length > 0 || moving || back || !!held;
  if (ready()) {
    idle += dt; if (busy || dirty) view.soft();
    if (dirty) { if (!still.matches) view.idle(idle / 1000); idle = 0; labels(); view.render(); }
    else if (!busy && !view.sharp) view.sharpen();
    else if (idle > 32 && !still.matches) { view.idle(idle / 1000, true); idle = 0; }
  }
  if (seenBy) dirty = false; ticking = busy || (ready() && (!still.matches || !view.sharp));
  if (ticking) requestAnimationFrame(frame);
}
function labels() {
  const put = (e, p) => { e.style.translate = `${p[0].toFixed(1)}px ${p[1].toFixed(1)}px`; };
  // names sit just past the far end, or on the last visible stretch where the screen edge crops the street
  const wide = $('scene').offsetWidth, edge = wide - (innerWidth > 860 ? 64 : 0);
  for (const l of ['road', 'power', 'water']) { const a = view.at(1, l, 1), b = view.at(0, l, 1), k = clamp((a[0] - edge) / (a[0] - b[0])); put($('l-' + l), [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k + (k ? 22 : 0)]); }
  // Labels that would cover each other become one that counts the cuts; one that would cover the headline hangs below the road instead.
  const box = $('scene').getBoundingClientRect(), heads = innerWidth > 860 ? [$('road'), $('verdict')].flatMap(e => [...e.getClientRects()]) : [], groups = [];
  const wideOf = g => g.n > 1 ? 104 : g.e.offsetWidth;
  for (const j of plan.jobs) { const e = $('c-' + j.id); if (!e) continue; if (e.classList.contains('on')) { const [x, y] = view.at((j.from_m + j.to_m) / 2 / road.length_m, 'road', -1); groups.push({ e, x, y, lo: x, hi: x, n: 1, all: [e] }); } else e.classList.remove('in'); }
  groups.sort((a, b) => a.x - b.x);
  for (let i = 1; i < groups.length;) {
    const a = groups[i - 1], b = groups[i]; if (b.x - a.x > (wideOf(a) + wideOf(b)) / 2 + 8 || Math.abs(a.y - b.y) > 72) { i++; continue; }
    a.hi = b.hi; const k = (a.lo + a.hi) / 2, t = b.x === a.x ? 0 : (k - a.x) / (b.x - a.x); a.y += (b.y - a.y) * t; a.x = k; a.n += b.n; a.all.push(...b.all); groups.splice(i, 1); i = Math.max(1, i - 1);
  }
  for (const g of groups) {
    g.all.forEach(e => e.classList.toggle('in', e !== g.e)); const say = g.n > 1 ? `Cut ${times(g.n)}` : g.e.dataset.say; if (g.e.textContent !== say) g.e.textContent = say;
    const w = g.e.offsetWidth / 2, x = clamp(g.x, w + 8, wide - w - 8), near = heads.filter(h => x + w > h.left - box.left - 8 && x - w < h.right - box.left + 8 && g.y - 46 < h.bottom - box.top && g.y > h.top - box.top);
    // the menu is 64 px high, and a notice may sit under it
    const under = near.length > 0 || (heads.length > 0 && g.y < 112 + $('notice').offsetHeight); g.e.classList.toggle('under', under); put(g.e, [x, Math.max(g.y, ...near.map(h => h.bottom - box.top - 8))]);
  }
}
function size() { const b = $('scene').getBoundingClientRect(); if (!b.width || !view) return; view.resize(b.width, b.height, innerWidth > 860 ? $('dock').getBoundingClientRect().top - b.top : b.height, devicePixelRatio); dirty = true; wake(); }

$('t').oninput = () => { settle(); run([]); show(first + $('t').value / 100 * (last - first)); wake(); };
$('play').onclick = () => { settle(); if (moves.length) return run([]); if (still.matches) { show(last); return wake(); } if (day >= last) show(first); run([travel(last, 7000 * (last - day) / (last - first)), glint()]); };
$('fix').onclick = () => {
  settle(); key = key === 'filed' ? 'proposed' : 'filed'; view?.plan(key); words(); show(last);
  still.matches ? wake() : run([wait(1100), travel(first, 700, ease), wait(200), travel(last, 5200), glint()]);
};
const canvas = $('view'), tip = $('tip');
function glow(id) { if (!view?.glow(id)) return; for (const r of $('rows').children) r.classList.toggle('lit', +r.dataset.row === id); dirty = true; wake(); }
// point at a pipe or a stretch of road to read it, click to go to its dates
canvas.addEventListener('pointermove', e => {
  if (e.pointerType !== 'mouse' || held || !ready()) return; const b = canvas.getBoundingClientRect(), x = e.clientX - b.left, y = e.clientY - b.top, id = view.pick(x, y), j = plan.jobs.find(j => j.id === id);
  glow(id); canvas.classList.toggle('on', !!j); tip.hidden = !j; if (!j) return;
  tip.innerHTML = `<b>${esc(j.dept)}</b>${j.kind === 'lay' ? 'New road' : 'Dig'}, ${j.from_m} to ${j.to_m} m<br>${date(j[key])} to ${date(j[key] + j.days - 1)}`; tip.style.translate = `${Math.min(x + 16, b.width - 210)}px ${y + 18}px`;
});
canvas.addEventListener('pointerleave', () => { tip.hidden = true; glow(null); });
canvas.addEventListener('click', e => { if (Math.hypot(e.clientX - from[0], e.clientY - from[1]) > 5 || !ready()) return; const b = canvas.getBoundingClientRect(), id = view.pick(e.clientX - b.left, e.clientY - b.top); if (id !== null) window.DIGONCE_STAGE.focus(id); });
$('onward').onclick = () => window.DIGONCE_CHOOSE(onward.id);
canvas.onpointerdown = e => { from = [e.clientX, e.clientY]; tip.hidden = true; held = [e.clientX, e.clientY, ...orbit]; back = false; canvas.setPointerCapture(e.pointerId); wake(); };
canvas.onpointermove = e => { if (held) orbit = [band(held[2] - (e.clientX - held[0]) / innerWidth * 1.9, .62), e.pointerType === 'mouse' ? band(held[3] + (e.clientY - held[1]) / innerHeight * .9, .2) : held[3]]; };
canvas.onpointerup = canvas.onpointercancel = () => { held = null; back = true; wake(); };
$('stage').addEventListener('pointermove', e => { if (e.pointerType === 'mouse' && !still.matches && !held) { point = [e.clientX / innerWidth * 2 - 1, 1 - e.clientY / innerHeight * 2]; wake(); } });

window.DIGONCE_STAGE = {
  plan: roadPlan,
  spell,
  marks: () => plan.jobs.map(j => ({ ...j, tone: j.kind === 'lay' ? 'road' : LAYER[j.dept], cut: cutsRoad(j, plan.jobs, key) })),
  tone: j => j.kind === 'lay' ? 'road' : LAYER[j.dept],
  show(r, state) {
    const same = road?.id === r.id; road = r; plan = roadPlan(r.id, state); key = 'filed'; if (!same) { orbit = [0, 0]; back = true; }
    const all = plan.jobs.flatMap(j => [j.filed, j.filed + j.days, j.proposed, j.proposed + j.days]); first = all.length ? Math.min(...all) : dayOf(state.today); last = (all.length ? Math.max(...all) : first + 14); last += Math.max(2, Math.ceil((last - first) * .22));
    const ring = state.roads, i = ring.findIndex(q => q.id === r.id), bad = q => { const p = roadPlan(q.id, state); return p.jobs.some(j => cutsRoad(j, p.jobs, 'filed')) || clash(p.jobs, 'filed'); };
    onward = [...ring.slice(i + 1), ...ring.slice(0, i)].find(bad) ?? null; tip.hidden = true;
    rows(); words(true);
    show(last);
    // the first time, let the words appear before building the 3D
    if (view || failed) this.open(); else {
      let go = () => { go = () => {}; setTimeout(async () => {
        // in separate steps, so a click in between is answered at once
        const rest = () => new Promise(r => setTimeout(r));
        try { await city(); await rest(); start(); await rest(); await view.light(); await rest(); } catch { failed = true; }
        this.open(); await rest(); dispatchEvent(new Event('digonce-city'));
      }, 60); };
      // a phone shows a picture of the street until it is touched or scrolled, which saves its data and battery
      if (innerWidth <= 860 && !loading) {
        root.classList.toggle('waiting', r.id === 1 && plan.jobs.length === 3); let once = () => { once = () => {}; go(); };
        for (const e of ['pointerdown', 'touchstart', 'scroll', 'wheel', 'keydown']) addEventListener(e, () => once(), { once: true, passive: true, capture: true });
        return;
      }
      // the words must be on the screen before the graphics chip is kept busy preparing the street
      try { new PerformanceObserver(l => { if (l.getEntriesByName('first-contentful-paint').length) go(); }).observe({ type: 'paint', buffered: true }); } catch {}
      setTimeout(() => go(), 700);
    }
  },
  open() {
    const known = window.DIGONCE_STREETS?.routes[road.id]; root.classList.remove('waiting'); root.classList.toggle('flat', !known || failed);
    if (known) view?.road(road, plan.jobs, key); show(last); let seen; try { seen = sessionStorage.getItem('digonce.seen'); sessionStorage.setItem('digonce.seen', '1'); } catch {}
    size(); if (still.matches || !view) return settle(), wake();
    if (!known) return;
    // the full opening plays once a visit; after that a road change is quick
    if (seen) { run([lift(.8, 380)]); return; }
    show(first); view.raise(1); view.pull(0); root.classList.add('near'); run([wait(500), pull(1500), travel(last, 6000)]);
  },
  // jump to the middle of one job
  focus(id) { const j = plan.jobs.find(j => j.id === id); if (!j) return; settle(); const d = j[key] + j.days * .6; still.matches ? (show(d), wake()) : run([travel(d, 600, ease)]); },
};
function start() {
  try { view = window.DIGONCE_SCENE(canvas, () => { dirty = true; wake(); }); } catch { failed = true; root.classList.add('flat'); return; }
  view.theme(root.dataset.theme); size();
  new ResizeObserver(size).observe($('stage')); new IntersectionObserver(([e]) => { seenBy = e.isIntersecting; if (seenBy) { dirty = true; wake(); } }).observe($('scene')); canvas.addEventListener('webglcontextrestored', () => { dirty = true; wake(); });
  new MutationObserver(() => { view.theme(root.dataset.theme); show(day); wake(); }).observe(root, { attributeFilter: ['data-theme'] });
}
