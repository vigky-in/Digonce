// Real streets and building outlines around one road, turned so the road runs left to right.
import * as THREE from 'three';
const { DIGONCE_STREETS: geo, DIGONCE_BUILDINGS: outlines } = window;
export const LEN = 845;

export function place(road) {
  const pts = geo.routes[road.id], n = road.length_m, line = [pts[0]]; let left = n;
  for (let i = 1; i < pts.length && left > 0; i++) { const [a, b] = [pts[i - 1], pts[i]], d = Math.hypot(b[0] - a[0], b[1] - a[1]); if (!d) continue; const k = Math.min(1, left / d); line.push([a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k]); left -= d; }
  const [a, b] = [line[0], line.at(-1)], cx = (a[0] + b[0]) / 2, cy = (a[1] + b[1]) / 2, l = Math.hypot(b[0] - a[0], b[1] - a[1]), c = (b[0] - a[0]) / l, s = (b[1] - a[1]) / l, k = LEN / n;
  return { k, line, to: (x, y) => [((x - cx) * c + (y - cy) * s) * k, ((y - cy) * c - (x - cx) * s) * k] };
}
export function ribbon(lines, at, half, y, reach = Infinity) {
  const pos = [], nor = [];
  for (const line of lines) for (let i = 1; i < line.length; i++) {
    const [ax, az] = at.to(...line[i - 1]), [bx, bz] = at.to(...line[i]), l = Math.hypot(bx - ax, bz - az); if (!l || Math.min(Math.hypot(ax, az), Math.hypot(bx, bz)) > reach) continue;
    const ox = -(bz - az) / l * half, oz = (bx - ax) / l * half, ex = (bx - ax) / l * half * .6, ez = (bz - az) / l * half * .6;
    for (const [x, z] of [[ax + ox - ex, az + oz - ez], [bx + ox + ex, bz + oz + ez], [bx - ox + ex, bz - oz + ez], [ax + ox - ex, az + oz - ez], [bx - ox + ex, bz - oz + ez], [ax - ox - ex, az - oz - ez]]) { pos.push(x, y, z); nor.push(0, 1, 0); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); return g;
}
export const streets = at => ribbon(geo.streets, at, 5, .6, 1100);
export function buildings(at) {
  const pos = [], nor = [], col = [];
  for (const b of outlines) {
    if (Math.hypot(...at.to(b[0] / 2, b[1] / 2)) > 1050) continue;
    const pts = []; let x = 0, y = 0; for (let i = 0; i < b.length; i += 2) { const [px, pz] = at.to((x += b[i]) / 2, (y += b[i + 1]) / 2); pts.push(new THREE.Vector2(px, -pz)); }
    const area = THREE.ShapeUtils.area(pts); if (area < 0) pts.reverse();
    const luck = Math.abs(Math.sin(b[0] * 12.9898 + b[1] * 78.233) * 43758.5453) % 1;
    // shortcut: heights are guessed from footprint size, use real floor counts once the map has them
    const h = 9 + Math.min(14, Math.sqrt(Math.abs(area)) * .3) + luck * 9, tone = .8 + luck * .2;
    const put = (p, z, nx, ny, nz) => { pos.push(p.x, z, -p.y); nor.push(nx, ny, nz); col.push(tone, tone, tone); };
    for (const f of THREE.ShapeUtils.triangulateShape(pts, [])) for (const i of f) put(pts[i], h, 0, 1, 0);
    pts.forEach((a, i) => { const c = pts[(i + 1) % pts.length], l = Math.hypot(c.x - a.x, c.y - a.y) || 1, nx = (c.y - a.y) / l, nz = (c.x - a.x) / l; for (const [p, z] of [[a, 0], [c, 0], [c, h], [a, 0], [c, h], [a, h]]) put(p, z, nx, 0, nz); });
  }
  const g = new THREE.BufferGeometry(); for (const [k, v] of [['position', pos], ['normal', nor], ['color', col]]) g.setAttribute(k, new THREE.Float32BufferAttribute(v, 3)); return g;
}

// The one thing that never stops: small traffic on the real streets, keeping left. It waits on the chosen road while a crew is digging.
export function traffic(at, road) {
  const own = new Set(geo.routes[road.id].map(String)), lanes = [], cars = []; let total = 0;
  for (const line of geo.streets) {
    const p = line.map(q => at.to(...q)); if (!p.some(q => Math.hypot(...q) < 900)) continue;
    const len = [0]; for (let i = 1; i < p.length; i++) len.push(len[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]));
    if (len.at(-1) > 90) { lanes.push({ p, len, own: line.filter(q => own.has(String(q))).length > 1 }); total += len.at(-1); }
  }
  const gap = Math.max(170, total / 150); let next = 0;
  for (const lane of lanes) { const end = lane.len.at(-1); for (; next < end; next += gap) cars.push({ lane, s: next, way: cars.length % 2 ? 1 : -1, v: 15 + (cars.length * 7 % 11) }); next -= end; }
  const m = new THREE.Matrix4(), up = new THREE.Vector3(0, 1, 0), q = new THREE.Quaternion(), pos = new THREE.Vector3(), size = new THREE.Vector3();
  return { count: cars.length, move(dt, digging, mesh) {
    cars.forEach((c, i) => {
      const { p, len, own } = c.lane, end = len.at(-1); if (!(own && digging)) c.s = (c.s + c.v * dt * c.way + end) % end;
      let n = 1; while (len[n] < c.s) n++; const [ax, az] = p[n - 1], [bx, bz] = p[n], l = len[n] - len[n - 1] || 1, k = (c.s - len[n - 1]) / l, ux = (bx - ax) / l * c.way, uz = (bz - az) / l * c.way;
      const show = Math.min(1, c.s / 25, (end - c.s) / 25); // grows in and shrinks out at the ends of a street
      m.compose(pos.set(ax + (bx - ax) * k + uz * 3.4, 6, az + (bz - az) * k - ux * 3.4), q.setFromAxisAngle(up, Math.atan2(-uz, ux)), size.set(9, 4, 4).multiplyScalar(Math.max(.001, show))); mesh.setMatrixAt(i, m);
    }); mesh.instanceMatrix.needsUpdate = true;
  } };
}
