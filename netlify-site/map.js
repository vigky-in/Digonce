// The city from above, drawn like the 3D street. Coordinates are local metres, north up, so it needs no network.
// Everything is grouped by square kilometre, so what is out of view is never drawn.
let squares;
function cityOnce(geo) {
  if (squares) return squares;
  const found = new Map();
  const add = (kind, pts) => {
    const x = Math.floor(pts[0][0] / 1000) * 1000, y = Math.floor(pts[0][1] / 1000) * 1000, key = x + ',' + y;
    if (!found.has(key)) found.set(key, { x, y, streets: new Path2D(), blocks: new Path2D() });
    const path = found.get(key)[kind];
    pts.forEach((p, i) => i ? path.lineTo(p[0], p[1]) : path.moveTo(p[0], p[1]));
    if (kind === 'blocks') path.closePath();
  };
  for (const line of geo.streets) add('streets', line);
  // outlines are stored in half metres, as a first corner and then steps
  for (const b of window.DIGONCE_BUILDINGS || []) {
    const pts = [];
    for (let i = 0, x = 0, y = 0; i < b.length; i += 2) pts.push([(x += b[i]) / 2, (y += b[i + 1]) / 2]);
    add('blocks', pts);
  }
  return squares = [...found.values()];
}
// the part of a line between two distances along it, moved sideways by a few metres
function stretch(pts, from, to, side = 0) {
  const out = [];
  for (let i = 1, at = 0; i < pts.length; i++) {
    const [a, b] = [pts[i-1], pts[i]], d = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (d && at + d > from && at < to) {
      const nx = -(b[1] - a[1]) / d * side, ny = (b[0] - a[0]) / d * side;
      for (const k of [Math.max(0, (from - at) / d), Math.min(1, (to - at) / d)]) out.push([a[0] + (b[0] - a[0]) * k + nx, a[1] + (b[1] - a[1]) * k + ny]);
    }
    at += d;
  }
  return out;
}
console.assert(JSON.stringify(stretch([[0,0],[10,0],[10,10]], 5, 15)) === '[[5,0],[10,0],[10,0],[10,5]]', 'map stretch check failed');

// jobs() gives the work on the selected road as it stands now; bad(id) says whether a road has a conflict
function roadMap(host, geo, roads, selected, jobs, bad, choose) {
  const routes = geo.routes;
  if (!routes[selected.id]) {
    host.textContent = 'No geometry for this road. Use the road index.';
    return;
  }
  host.innerHTML = `<div class="map"><canvas aria-hidden="true"></canvas><div class="pins"></div>
    <div class="zoom"><button aria-label="Zoom in">+</button><button aria-label="Zoom out">−</button>
      <button>All roads</button><button>This road</button></div>
    <small>© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>, ODbL</small></div>
    <figcaption><span><i class="road"></i>New road</span><span><i class="water"></i>Water, gas or drain</span><span><i class="power"></i>Power or telecom</span><span><i class="cut"></i>Cut</span></figcaption>`;
  const canvas = host.querySelector('canvas'), ctx = canvas.getContext('2d'), city = cityOnce(geo);
  const lines = roads.filter(r => routes[r.id]).map(r => {
    const pts = stretch(routes[r.id], 0, r.length_m), path = new Path2D(), mid = stretch(routes[r.id], 0, r.length_m / 2).at(-1);
    pts.forEach((p, i) => i ? path.lineTo(p[0], p[1]) : path.moveTo(p[0], p[1]));
    const pin = document.createElement('button');
    pin.className = 'pin'; pin.textContent = r.name;
    if (bad(r.id)) pin.insertAdjacentHTML('beforeend', '<i></i><span class="sr">, has a conflict</span>');
    if (r.id === selected.id) pin.setAttribute('aria-current', 'true');
    pin.onclick = () => choose(r.id);
    host.querySelector('.pins').append(pin);
    return { road: r, pts, path, mid, pin };
  });
  const own = lines.find(l => l.road.id === selected.id);
  const fit = (pts, room) => {
    const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]), wide = canvas.clientWidth / canvas.clientHeight || 2;
    const [l, r, t, b] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    // on wide screens the road list covers the left 312 px, so the road is centred in what is left
    const full = canvas.clientWidth || 1, covered = innerWidth > 860 ? 312 / full : 0, span = Math.max((r - l) * room / (1 - covered), (b - t) * room * wide, 300);
    return [(l + r) / 2 - span * covered / 2, (t + b) / 2, span];
  };
  let view = fit(own.pts, 1.7), flying;
  function paint() {
    const w = canvas.clientWidth, h = canvas.clientHeight, dpr = Math.min(2, devicePixelRatio);
    if (!w) return;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); }
    const style = getComputedStyle(host), color = n => style.getPropertyValue('--' + n), [x, y, wide] = view, s = w / wide, least = px => px / s;
    const draw = (path, stroke, width) => { ctx.strokeStyle = stroke; ctx.lineWidth = width; ctx.stroke(path); };
    const part = (from, to, side) => { const p = new Path2D(); stretch(own.pts, from, to, side).forEach((q, i) => i ? p.lineTo(q[0], q[1]) : p.moveTo(q[0], q[1])); return p; };
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = color('canvas'); ctx.fillRect(0, 0, canvas.width, canvas.height);
    const center = (dx, dy) => ctx.setTransform(s * dpr, 0, 0, s * dpr, (w / 2 - (x - dx) * s) * dpr, (h / 2 - (y - dy) * s) * dpr);
    center(0, 0); ctx.lineCap = s > .3 ? 'round' : 'butt'; ctx.lineJoin = s > .3 ? 'round' : 'bevel'; ctx.setLineDash([]);
    const near = city.filter(b => Math.abs(b.x + 500 - x) < wide / 2 + 1000 && Math.abs(b.y + 500 - y) < h / s / 2 + 1000);
    const street = color('street');
    for (const b of near) draw(b.streets, street, Math.max(8, least(1)));
    if (s > .3) { // blocks are too small to see further out, and thousands of them are slow to draw
      center(3, 4); ctx.fillStyle = color('block-shade'); for (const b of near) ctx.fill(b.blocks);
      center(0, 0); ctx.fillStyle = color('block'); for (const b of near) ctx.fill(b.blocks);
    }
    for (const l of lines) if (l !== own) draw(l.path, color('route'), Math.max(12, least(4)));
    // the chosen road looks like the slab in the 3D view: tarmac, lane paint, and red where new road is cut
    const half = Math.max(8, least(6));
    if (s > .1) {
      draw(own.path, color('canvas'), half * 2 + least(8));
      ctx.lineCap = 'butt';
      const list = jobs(), digs = list.filter(j => j.kind === 'dig');
      draw(own.path, color('route'), half * 2);
      for (const j of list) if (j.kind === 'lay') draw(part(j.from_m, j.to_m), '#363c44', half * 2);
      for (const j of digs) if (j.cut) draw(part(j.from_m, j.to_m), color('cut'), half * 2);
      if (s > .3) { ctx.setLineDash([10, 9]); draw(own.path, '#f5f7f9', least(1.5)); ctx.setLineDash([]); }
      // each dig runs beside the road, one lane out per job
      digs.forEach((j, i) => { const side = half + least(9 + i * 8), p = part(j.from_m, j.to_m, side); draw(p, color('canvas'), least(8)); draw(p, color(j.tone), least(5)); });
    } else draw(own.path, color('ink'), least(5)); // the whole city: just show where the road is
    const at = lines.map(l => [(l.mid[0] - x) * s + w / 2, (l.mid[1] - y) * s + h / 2]);
    lines.forEach((l, i) => {
      // two roads close together lean away from each other
      const other = at.find((p, k) => k !== i && Math.hypot(p[0] - at[i][0], p[1] - at[i][1]) < 130);
      l.pin.style.translate = `${at[i][0].toFixed(1)}px ${at[i][1].toFixed(1)}px`;
      l.pin.style.setProperty('--lean', !other ? '-50%' : at[i][0] < other[0] ? '-97%' : '-3%');
    });
  }
  // glides to a new view; a drag or another click takes over at once
  function go(to) {
    cancelAnimationFrame(flying);
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) { view = to; return paint(); }
    const from = view, t0 = performance.now();
    const step = now => {
      const t = Math.min(1, Math.max(0, (now - t0) / 700)), k = 1 - (1 - t) ** 4, wide = from[2] * (to[2] / from[2]) ** k;
      // keeps the target still on screen while the scale changes
      const m = Math.abs(to[2] - from[2]) < 1 ? k : (wide - from[2]) / (to[2] - from[2]);
      view = [from[0] + (to[0] - from[0]) * m, from[1] + (to[1] - from[1]) * m, wide];
      paint();
      if (t < 1) flying = requestAnimationFrame(step);
    };
    flying = requestAnimationFrame(step);
  }
  const zoom = by => go([view[0], view[1], Math.min(30000, Math.max(180, view[2] * by))]);
  const [plus, minus, all, home] = host.querySelectorAll('.zoom button');
  plus.onclick = () => zoom(1 / 1.8);
  minus.onclick = () => zoom(1.8);
  home.onclick = () => go(fit(own.pts, 1.7));
  all.onclick = () => go(fit(lines.map(l => l.mid), 1.8));
  const under = e => {
    const b = canvas.getBoundingClientRect(), s = canvas.width / view[2];
    ctx.lineWidth = 24 * canvas.width / b.width / s;
    return lines.find(l => l !== own && ctx.isPointInStroke(l.path, (e.clientX - b.left) * canvas.width / b.width, (e.clientY - b.top) * canvas.height / b.height));
  };
  let drag;
  canvas.onpointerdown = e => { cancelAnimationFrame(flying); drag = [e.clientX, e.clientY, ...view]; canvas.setPointerCapture(e.pointerId); };
  canvas.onpointermove = e => {
    if (!drag) { canvas.style.cursor = under(e) ? 'pointer' : ''; return; }
    const m = view[2] / canvas.clientWidth;
    view = [drag[2] - (e.clientX - drag[0]) * m, drag[3] - (e.clientY - drag[1]) * m, view[2]];
    paint();
  };
  canvas.onpointerup = e => {
    if (drag && Math.hypot(e.clientX - drag[0], e.clientY - drag[1]) < 5) { const l = under(e); if (l) choose(l.road.id); }
    drag = null;
  };
  canvas.onpointercancel = () => { drag = null; };
  canvas.ondblclick = () => zoom(1 / 1.8);
  paint();
  return paint;
}
