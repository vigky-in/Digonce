// One road lifted off its real streets as road, power and water layers. Units are scaled metres; the picture depends only on what is set here.
// A dig opens the road over its own metres: the surface lifts, an earth-walled shaft goes down to the pipe, then it is filled and patched.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { LEN, place, ribbon, streets, buildings, traffic } from './city.js';
import { createFilm } from './film.js';
import { cutsRoad, LAYER } from './plan.js';

const WIDE = 84, TRENCH = 50, HOLES = 4, // shortcut: four trenches open on one day, raise HOLES for more
   Y = { road: 330, power: 205, water: 85, map: 0 };
const THEMES = {
  light: { ground: '#c2ccd7', bed: '#f3f6f9', stone: '#b9afa3', old: '#98a3ae', kerb: '#dde3e9', road: '#272c33', mark: '#ffffff', soil: '#9c7a60', pipe: '#949fab', water: '#1668dc', power: '#ee8a00', cut: '#dc3318', patch: '#c9ab8c', lead: '#74818f', shade: .3, env: .62, sun: 3.2, key: '#fff0da', rim: '#ffffff', edge: .5, bg: '#dfe6ed', glow: '#ffffff', core: '#ffe6cc', city: '#edf1f5', car: '#2d3b4b', street: '#51606f', grain: .014 },
  dark: { ground: '#2b3643', bed: '#27313d', stone: '#8c8177', old: '#5d6874', kerb: '#8d98a4', road: '#1d2229', mark: '#f5f7f9', soil: '#80604b', pipe: '#a3adb8', water: '#3b93ff', power: '#ffa92e', cut: '#e8331a', patch: '#a8876a', lead: '#8796a6', shade: .7, env: .5, sun: 4.4, key: '#ffead0', rim: '#e3edf8', edge: 1.5, bg: '#0b1017', glow: '#5c748f', core: '#c8a184', city: '#212b37', car: '#ffe7b5', street: '#7389a2', grain: .022 },
};
const clamp = v => Math.min(1, Math.max(0, v));

export function createScene(canvas, ready) {
  const renderer = new THREE.WebGLRenderer({ canvas, powerPreference: 'high-performance' });
  renderer.debug.checkShaderErrors = false; // the check stops the page until the GPU catches up, 2 s on a laptop; turn on when editing shaders
  // browsers free a closed page's graphics memory late, and many reloads in a row could crash the tab
  addEventListener('pagehide', e => { if (!e.persisted) renderer.forceContextLoss(); });
  renderer.setClearColor(0, 0); renderer.shadowMap.enabled = true; renderer.shadowMap.autoUpdate = false; // thousands of buildings: redraw shadows only when the layers change
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(18, 1, 500, 9000);
  // the light sits behind the street, up and to the left, so every top edge catches it
  const sun = new THREE.DirectionalLight('#ffffff', 3); sun.position.set(-520, 900, -620); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.radius = 4; sun.shadow.normalBias = 1.5;
  Object.assign(sun.shadow.camera, { left: -640, right: 640, top: 560, bottom: -560, near: 200, far: 2400 }); scene.add(sun);
  const fill = new THREE.DirectionalLight('#ffffff', .5); fill.position.set(300, 500, 900); scene.add(fill);
  const film = createFilm(renderer), rim = { value: new THREE.Color() }, unit = new THREE.BoxGeometry(1, 1, 1).translate(.5, 0, 0), rod = new THREE.CylinderGeometry(1, 1, 1, 48, 1, true).rotateZ(Math.PI / 2).translate(.5, 0, 0);
  const box = new THREE.BoxGeometry(1, 1, 1), ray = new THREE.Raycaster(), spot = new THREE.Vector2();
  let world, work, t, road, jobs = [], key = 'filed', lift = [1, 1, 1], turn = [0, 0], frame = [1, 1, 1], cars, dig = false, over = null, dpr = 1, ratio = 0, tick = 0; const STRIPS = 12, fit = px => Math.sqrt(px / (frame[0] * frame[1])); let strips = 0, built = false;
  const pose = new THREE.Object3D(), mouth = new THREE.Vector3(-300, 150, 20); let back = 1;

  const flat = (color, o = {}) => new THREE.MeshBasicMaterial({ color, toneMapped: false, ...o });
  const solid = (color, roughness = .8, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness });
  // stone, concrete and tarmac get a fine speckle, fixed to the ground so it does not swim
  const grit = (color, much, size = 3) => { const m = solid(color, .95); m.onBeforeCompile = s => { s.uniforms.uGrit = { value: new THREE.Vector2(much, size) }; s.vertexShader = 'varying vec3 vG;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvG=(modelMatrix*vec4(position,1.)).xyz+.37;');
    s.fragmentShader = 'varying vec3 vG; uniform vec2 uGrit; float speck(vec3 p){return fract(sin(dot(floor(p),vec3(12.9898,78.233,37.719)))*43758.5453);}\n' + s.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb*=1.+uGrit.x*(speck(vG/uGrit.y)+speck(vG/uGrit.y/2.6)-1.);'); }; return m; };
  // pipes get a soft bright line where they turn away from us towards the light
  const round = (...a) => { const m = solid(...a); m.onBeforeCompile = s => { s.uniforms.uRim = rim; s.fragmentShader = 'uniform vec3 uRim;\n' + s.fragmentShader.replace('#include <opaque_fragment>', 'outgoingLight+=uRim*pow(1.-saturate(dot(normal,normalize(vViewPosition))),2.6)*smoothstep(.1,.95,dot(normal,vec3(-.28,.92,-.27)));\n#include <opaque_fragment>'); }; return m; };
  // open trenches: start, end along the road; whatever is made holey is not drawn there. Water digs also go through the power bed
  const gaps = { road: { value: Array.from({ length: HOLES }, () => new THREE.Vector2()) }, power: { value: Array.from({ length: HOLES }, () => new THREE.Vector2()) } };
  const inGap = (p, k = 'road') => Math.abs(p.z) < TRENCH / 2 && gaps[k].value.some(g => p.x > g.x && p.x < g.y);
  const holey = (m, k = 'road') => { const first = m.onBeforeCompile; m.onBeforeCompile = s => { first(s); s.uniforms.uGaps = gaps[k]; s.vertexShader = 'varying vec3 vH;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvH=(modelMatrix*vec4(position,1.)).xyz;');
    s.fragmentShader = `varying vec3 vH; uniform vec2 uGaps[${HOLES}];\n` + s.fragmentShader.replace('#include <clipping_planes_fragment>', `for(int i=0;i<${HOLES};i++) if(abs(vH.z)<${(TRENCH / 2).toFixed(1)}&&vH.x>uGaps[i].x&&vH.x<uGaps[i].y) discard;`); }; m.customProgramCacheKey = () => 'holey' + first; return m; };
  // cut earth: uneven bands with stones in them
  const earth = color => { const m = grit(color, .2, 4), first = m.onBeforeCompile; m.side = THREE.BackSide; m.onBeforeCompile = s => { first(s); s.fragmentShader = s.fragmentShader.replace('#include <map_fragment>', 'float band=vG.y+sin(vG.x*.045)*5.+sin(vG.x*.13+1.)*2.; diffuseColor.rgb*=.84+.16*sin(band*.16)+.1*sin(band*.43); if(speck(vG/vec3(7.,4.,7.))>.93) diffuseColor.rgb*=1.45;'); }; m.customProgramCacheKey = () => 'earth'; return m; };
  // four walls without a lid or floor; seen from inside only, so the side towards us is open
  const walls = new THREE.BoxGeometry(1, 1, 1).translate(.5, -.5, 0); walls.setIndex([...walls.index.array].filter((_, i) => i < 12 || i >= 24)); walls.clearGroups(); const wire = new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1).translate(.5, -.5, 0));
  const shared = [unit, rod, walls, wire];
  const drop = g => g && (g.removeFromParent(), g.traverse(o => { if (o.geometry && !shared.includes(o.geometry)) o.geometry.dispose(); o.material?.dispose(); }));
  const solo = (geo, mat, into) => { const m = new THREE.Mesh(geo, mat); m.castShadow = m.receiveShadow = true; into.add(m); return m; };
  const bar = (into, mat, y, h, w, z = 0, geo = unit) => { const m = solo(geo, mat, into); m.position.set(0, y, z); m.scale.set(1, h, w); return m; };
  const span = (m, u0, u1) => { m.visible = u1 - u0 > .0005; m.position.x = (u0 - .5) * LEN; m.scale.x = Math.max(.001, (u1 - u0) * LEN); };
  const full = (...a) => { const m = bar(...a); span(m, 0, 1); return m; };

  // shapes for the fixed parts, merged so each layer stays a few draw calls
  const ring = (r, w, x, y, z = 0, n = 40) => new THREE.CylinderGeometry(r, r, w, n).rotateZ(Math.PI / 2).translate(x, y, z);
  const post = (r, h, x, y, z = 0, n = 32) => new THREE.CylinderGeometry(r, r, h, n).translate(x, y, z);
  const slabAt = (l, h, w, x, y, z = 0) => new THREE.BoxGeometry(l, h, w).translate(x, y, z);
  const all = (list, mat, into) => solo(mergeGeometries(list), mat, into);
  const HALF = LEN / 2;
  function waterMain(into) {
    const iron = () => round(t.pipe, .3, .4), parts = [], cradles = [], bolts = [];
    // an open end with a real wall thickness: outside, then the rim, with a dark bore set just inside
    const wall = [[0, HALF], [20, HALF], [20, -HALF - 9], [16, -HALF - 9]].map(p => new THREE.Vector2(...p));
    solo(new THREE.LatheGeometry(wall, 56).rotateZ(-Math.PI / 2).translate(0, 20, 0), Object.assign(iron(), { side: THREE.DoubleSide }), into);
    solo(ring(16.1, 1, -HALF - 8.2, 20), flat(t.road), into).castShadow = false;
    for (let i = 0; i <= 12; i++) {
      const x = (i / 12 - .5) * (LEN - 12);
      parts.push(ring(26, 3.4, x - 2.3, 20), ring(26, 3.4, x + 2.3, 20), ring(22.6, 13, x, 20));
      for (let b = 0; b < 12; b++) { const a = (b + .5) / 12 * Math.PI * 2; bolts.push(ring(1.5, 12, x, 20 + Math.cos(a) * 24, Math.sin(a) * 24, 6)); }
      if (i < 12) cradles.push(slabAt(16, 9, 46, x + (LEN - 12) / 24, 4));
    }
    all(parts, iron(), into); all(bolts, solid(t.old, .5, .3), into); all(cradles, grit(t.stone, .14), into);
    // gate valve on the ninth joint; it folds down when the layers are stacked, or it would poke through the road
    const valve = new THREE.Group(), x = (9.5 / 12 - .5) * (LEN - 12); valve.position.set(x, 20, 0); into.add(valve);
    all([ring(25, 26, 0, 0), post(13, 34, 0, 17), post(18, 3.4, 0, 33), post(18, 3.4, 0, 37.2), post(9, 12, 0, 44), post(2.2, 26, 0, 58), new THREE.TorusGeometry(15, 1.9, 10, 40).rotateX(Math.PI / 2).translate(0, 68, 0), slabAt(29, 2, 2.6, 0, 68), slabAt(2.6, 2, 29, 0, 68), post(3.6, 5, 0, 68)], iron(), valve);
    return valve;
  }
  function cables(into) {
    const cleats = [], sleeves = [], core = [], metal = [];
    for (const z of [-22, 0, 22]) {
      full(into, round(t.pipe, .4, .25), 7, 7, 7, z, rod);
      // the near end is stripped back in steps, the way a cable is prepared for a joint: sheath, insulation, conductor
      sleeves.push(ring(7, 1, -HALF + .4, 7, z), ring(7, 1, HALF - .4, 7, z)); core.push(ring(4.9, 14, -HALF - 6, 7, z)); metal.push(ring(2.7, 13, -HALF - 18, 7, z, 20));
      sleeves.push(ring(10.4, 40, z * 1.6, 7, z), ring(8.8, 54, z * 1.6, 7, z));
    }
    for (let i = 0; i < 12; i++) { const x = ((i + .5) / 12 - .5) * LEN; cleats.push(slabAt(7, 5, 66, x, 1.6)); for (const z of [-22, 0, 22]) cleats.push(ring(9.6, 5, x, 7, z)); for (const z of [-11, 11]) cleats.push(post(1.8, 5, x, 5.5, z, 6)); }
    all(sleeves, round(t.pipe, .45, .2), into); all(cleats, solid(t.old, .6, .2), into); all(core, round(t.mark, .5), into); all(metal, round('#b5713a', .35, .6), into);
  }
  function build() {
    const old = world?.root, root = new THREE.Group(), layer = {}, at = place(road);
    for (const k of ['road', 'power', 'water', 'map']) root.add(layer[k] = new THREE.Group());
    root.add(new THREE.Mesh(streets(at), flat(t.ground)));
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(3200, 3200).rotateX(-Math.PI / 2), new THREE.ShadowMaterial({ opacity: t.shade })); ground.position.y = 1.5; ground.receiveShadow = true; root.add(ground);
    solo(buildings(at), new THREE.MeshStandardMaterial({ color: t.city, roughness: .95, vertexColors: true }), root);
    const real = solo(ribbon([at.line], at, 13, 3), new THREE.MeshStandardMaterial({ color: t.street, roughness: .9 }), layer.map); real.castShadow = false;
    const lead = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineDashedMaterial({ color: t.lead, dashSize: 7, gapSize: 7 })); lead.frustumCulled = false; root.add(lead);
    full(layer.power, holey(grit(t.bed, .1), 'power'), -4, 8, WIDE); full(layer.water, grit(t.bed, .1), -4, 8, WIDE);
    cables(layer.power); const valve = waterMain(layer.water);
    // the road in section: coarse stone, finer base, then the old surface
    full(layer.road, holey(grit(t.stone, .3, 4)), -13.5, 9, WIDE); full(layer.road, holey(grit(t.stone, .14, 2)), -6.5, 5, WIDE - 1).material.color.multiplyScalar(1.16); full(layer.road, holey(grit(t.old, .1, 2)), -.5, 7, WIDE);
    const kerbs = []; for (let i = 0; i < 26; i++) for (const z of [-1, 1]) kerbs.push(slabAt(LEN / 26 - 1.2, 9, 6, ((i + .5) / 26 - .5) * LEN, 3, z * (WIDE / 2 + 4.4)));
    all(kerbs, grit(t.kerb, .08, 2), layer.road);
    // the lit back edge of each slab, and the glint that runs along the road when a plan ends clean
    const edges = [['road', 8, 7], ['power', .4, 0], ['water', .4, 0]].map(([k, y, out]) => { const m = full(layer[k], flat(t.rim, { transparent: true, opacity: Math.min(1, t.edge * .6) }), y, 1.4, 1.4, -WIDE / 2 - .4 - out); m.castShadow = m.receiveShadow = false; return m; });
    const glint = bar(layer.road, flat(t.rim, { transparent: true, opacity: .55, depthWrite: false }), 14, 1, WIDE); glint.castShadow = glint.receiveShadow = false; glint.visible = false;
    sun.intensity = t.sun; sun.color.set(t.key); fill.intensity = t.env; scene.environmentIntensity = t.env; rim.value.set(t.rim).multiplyScalar(t.edge);
    film.u.uBg.value.set(t.bg); film.u.uGlow.value.set(t.glow); film.u.uCore.value.set(t.core); film.u.uGrain.value = t.grain;
    film.cars.children.forEach(m => m.dispose()); film.cars.clear(); film.carMat.uniforms.uCar.value.set(t.car); cars = traffic(at, road);
    cars.mesh = new THREE.InstancedMesh(box, film.carMat, cars.count); cars.mesh.frustumCulled = false; film.cars.add(cars.mesh); cars.move(0, false, cars.mesh);
    scene.add(root); world = { root, layer, lead, glint, edges, valve }; old?.removeFromParent(); work = null; dress(); raise(...lift);
    film.ready(scene, camera).then(() => { built = true; ready(); }); drop(old); // the new street is prepared before the old one goes, so its shaders are reused and no trench stutters when it first opens
  }
  // each job's own meshes; later work sits a hair higher, so it covers whatever came before it
  function dress() {
    over = null; const old = work, n = road.length_m, { layer } = world;
    work = [...jobs].sort((a, b) => a[key] - b[key] || a.id - b.id).map((job, i) => {
      const from = job.from_m / n, to = job.to_m / n, top = 4.5 + i * 1.4, wide = WIDE + .8 + i * .3, slab = (mat) => bar(layer.road, mat, top / 2, top, wide);
      if (job.kind === 'lay') {
        const paint = [], iron = [], len = (to - from) * LEN, x0 = (from - .5) * LEN, dashes = Math.max(1, Math.round(len / 33)), on = u => u > from + .04 && u < to - .04;
        const zebra = [.92, .08].find(on), zx = (zebra - .5) * LEN; // a crossing near one end, where this job reaches it
        for (let d = 0; d < dashes; d++) { const x = x0 + (d + .5) / dashes * len; if (!(Math.abs(x - zx) < 30)) paint.push(slabAt(17, .5, 2.6, x, top + .2)); }
        for (const z of [-1, 1]) paint.push(slabAt(len, .5, 1.8, x0 + len / 2, top + .2, z * (WIDE / 2 - 5)));
        if (zebra) for (let b = 0; b < 7; b++) paint.push(slabAt(30, .5, 5, zx, top + .3, (b - 3) * 10));
        for (const u of [.1, .3, .5, .7].filter(on)) { iron.push(post(6.4, .6, (u - .5) * LEN, top + .3, 20), ...[-3, 0, 3].map(z => slabAt(7, .5, 1, (u - .5) * LEN, top + .8, 20 + z))); }
        const laid = slab(holey(grit(t.road, .22, 2))), mark = all(paint, holey(flat(t.mark)), layer.road); mark.castShadow = false; if (iron.length) all(iron, holey(solid(t.street, .5, .3)), mark).castShadow = false; return { job, from, to, laid, mark, parts: [laid, mark] };
      }
      const k = LAYER[job.dept], tint = () => round(t[k], .34, .05), pipes = k === 'water' ? [bar(layer[k], tint(), 20, 21.6, 21.6, 0, rod)] : [-22, 0, 22].map(z => bar(layer[k], tint(), 7, 8.6, 8.6, z, rod));
      const fresh = cutsRoad(job, jobs, key), x0 = (from - .5) * LEN, len = (to - from) * LEN, quiet = m => { m.castShadow = m.receiveShadow = false; m.visible = false; return m; };
      // the shaft: cut edges of surface, base and stone, then earth down to the pipe, with the crew's colour along its edges
      const wall = (mat, y, h) => { const m = quiet(solo(walls, mat, layer.road)); m.position.y = y; m.scale.set(1, h, TRENCH); mat.side = THREE.BackSide; return m; };
      const sides = [wall(grit(fresh ? t.road : t.old, .2, 2), top, top + 4), wall(grit(t.stone, .14, 2), -4, 5), wall(grit(t.stone, .3, 4), -9, 9)], shaft = wall(earth(t.soil), -18, 1);
      const floor = quiet(bar(layer.road, grit(t.soil, .3, 4), 0, 2, TRENCH)), frame = quiet(new THREE.LineSegments(wire, flat(t[k]))); layer.road.add(frame); frame.scale.z = TRENCH;
      // what came out of it: lifted pieces of road, and a heap along the far kerb
      const count = Math.max(2, Math.round(len / 26)), lifted = new THREE.InstancedMesh(box, grit(fresh ? t.road : t.old, .2, 2), count); lifted.castShadow = true; lifted.frustumCulled = false; layer.road.add(lifted);
      const lumps = []; for (let n = 0, c = Math.max(4, Math.floor(len / 5)); n < c; n++) { const a = Math.sin(n * 12.9898) * 43758.5453 % 1, b = Math.sin(n * 78.233) * 43758.5453 % 1, end = Math.min(1, .45 + Math.min(n, c - 1 - n) * .2), r = (9 + a * 4) * end; lumps.push(new THREE.IcosahedronGeometry(1, 1).scale(r * 1.3, r * (.95 + b * .3), r).rotateY(n * 1.9).translate(x0 + 6 + (n + .5) / c * (len - 12), 0, -WIDE / 2 + 7 + b * 5)); }
      const mud = grit(t.soil, .3, 3); mud.flatShading = true; mud.customProgramCacheKey = () => 'mud'; const heap = all(lumps, mud, layer.road); heap.position.y = top;
      const posts = [], boards = []; for (const x of [x0 + 4, x0 + len - 4]) for (const z of [-15, 15]) { boards.push(slabAt(1.6, 6, 24, x, 13, z)); for (const a of [-9, 9]) posts.push(slabAt(2, 14, 2, x, 7, z + a)); for (const a of [-7, 1, 9]) posts.push(slabAt(1.9, 6.1, 4, x, 13, z + a)); }
      const fence = all(boards, solid(t.mark, .6), layer.road), legs = all(posts, solid(t.road, .6), fence); fence.position.y = top;
      // the scar: a seam of tar around a patch that sits a little proud of the road
      const scar = (mat, h, out) => { const m = bar(layer.road, holey(mat), h / 2, h, TRENCH + out); m.visible = false; return m; }, seam = scar(solid(t.road, .6), top - .5, 7), patch = scar(grit(fresh ? t.cut : t.patch, .16, 3), top, 2);
      return { job, from, to, k, top, pipes, sides, shaft, floor, frame, lifted, count, heap, fence, seam, patch, down: 0, parts: [...pipes, ...sides, shaft, floor, frame, lifted, heap, fence, seam, patch] };
    });
    old?.forEach(w => w.parts.forEach(drop));
  }
  // 0 = layers stacked on the street, 1 = spread apart; one value each for road, power and water
  function raise(r, p = r, w = r) {
    renderer.shadowMap.needsUpdate = true; lift = [r, p, w]; const { layer, lead } = world, s = { road: .14 + .86 * r, power: .14 + .86 * p, water: .14 + .86 * w };
    for (const n in s) layer[n].position.y = Y[n] * s[n];
    world.valve.scale.y = Math.max(.01, clamp(w));
    sink();
    lead.geometry.setFromPoints([-1, 1].flatMap(a => [-1, 1].flatMap(b => [[a * LEN / 2, 4, b * WIDE / 2], [a * LEN / 2, Y.road * s.road, b * WIDE / 2]])).map(p => new THREE.Vector3(...p))); lead.computeLineDistances();
  }
  function update(day) {
    if (++tick % 3 === 0) renderer.shadowMap.needsUpdate = true;
    dig = work.some(w => day > w.job[key] && day < w.job[key] + w.job.days);
    for (const w of work) {
      const p = clamp((day - w.job[key]) / w.job.days), reach = w.from + (w.to - w.from) * p, busy = p > 0 && p < 1;
      if (w.laid) { span(w.laid, w.from, reach); w.mark.visible = p === 1; continue; }
      // a job's days: lift and dig, work on the pipe, fill, seal
      const ease = (a, b) => THREE.MathUtils.smoothstep(p, a, b), open = w.from + (w.to - w.from) * ease(0, .24), fill = ease(.7, .93), x0 = (w.from - .5) * LEN, len = (w.to - w.from) * LEN;
      w.down = busy ? ease(.06, .34) * (1 - fill) : 0; w.open = busy && p < .95 ? open : w.from;
      w.pipes.forEach(m => span(m, w.from, w.from + (w.to - w.from) * ease(.2, .7)));
      for (const m of [...w.sides, w.shaft, w.floor, w.frame]) span(m, w.from, w.open);
      for (const m of [w.seam, w.patch]) span(m, w.from, w.from + (w.to - w.from) * ease(.93, 1));
      const heap = ease(.08, .36) * (1 - fill); w.heap.visible = heap > .01; w.heap.scale.y = Math.max(.01, heap); w.fence.visible = busy;
      w.lifted.visible = p > 0 && p < .42; if (w.lifted.visible) for (let i = 0; i < w.count; i++) {
        const a = (i + .5) / w.count, q = clamp((p - a * .2) / .2), up = q * q * (3 - 2 * q), size = q < .6 ? 1 : 1 - (q - .6) / .4, held = w.from + (w.to - w.from) * a < w.open ? size : 0;
        pose.position.set(x0 + a * len, w.top + up * 62, -up * 26); pose.rotation.set(up * .5, 0, up * (i % 2 ? .3 : -.24)); pose.scale.set(held * (len / w.count - 1), held * 6, held * (TRENCH - 2)); pose.updateMatrix(); w.lifted.setMatrixAt(i, pose.matrix);
      }
      w.lifted.instanceMatrix.needsUpdate = true;
    }
    sink();
  }
  // how deep each shaft is, and where the ground is open; depends on the lift as well as the day
  function sink() {
    const at = k => world.layer[k].position.y, digs = work.filter(w => w.shaft), bare = digs.filter(w => w.open > w.from), x = u => (u - .5) * LEN;
    for (const w of digs) {
      const deep = Math.max(1, (at('road') - 18 - at(w.k)) * w.down); w.shaft.scale.y = deep; w.floor.position.y = -18 - deep; w.frame.position.y = w.top + .4; w.frame.scale.y = w.top + 18 + deep;
      w.through = w.k === 'water' && at('road') - 18 - deep < at('power');
    }
    for (const [k, list] of [['road', bare], ['power', bare.filter(w => w.through)]]) gaps[k].value.forEach((g, i) => list[i] ? g.set(x(list[i].from), x(list[i].open)) : g.set(0, 0));
  }
  function aim() {
    const [w, h, top] = frame, small = w < 861, across = Math.max(small ? 900 : 1120, (small ? 640 : 560) * w / top), dist = across / 2 / (Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * w / h);
    const yaw = -.53 + turn[0], tilt = .52 + turn[1], c = new THREE.Vector3(0, 172, 0).lerp(mouth, 1 - back);
    camera.aspect = w / h; camera.setViewOffset(w, h, (small ? 0 : -w * .112) * back, small ? 0 : (h - top) / 2 - top * .085 * back, w, h); film.u.uSmall.value = small ? 1 : 0; film.u.uFocus.value.set((small ? .45 : .5) + turn[0] * .5, .88 - turn[1] * .5);
    camera.position.set(Math.sin(yaw) * Math.cos(tilt), Math.sin(tilt), Math.cos(yaw) * Math.cos(tilt)).multiplyScalar(dist * (.36 + .64 * back)).add(c); camera.lookAt(c); camera.updateMatrixWorld();
  }
  const v = new THREE.Vector3();
  return {
    // 0 = close on the open end of the pipe, 1 = the whole street
    pull(k) { back = k; aim(); },
    update, raise,
    // the reflections, as a step of its own
    async light() {
      const room = new RoomEnvironment(), like = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType });
      renderer.setRenderTarget(like); const done = renderer.compileAsync(room, camera); renderer.setRenderTarget(null); await done; like.dispose();
      const pmrem = new THREE.PMREMGenerator(renderer); scene.environment = pmrem.fromScene(room, 0, .1, 100, { size: 128 }).texture; pmrem.dispose();
    },
    // false until the graphics chip has prepared the first street in the background
    get built() { return built; },
    road(r, list, k) { road = r; jobs = list; key = k; if (t) build(); },
    plan(k) { key = k; dress(); raise(...lift); },
    theme(name) { t = THEMES[name]; if (road) build(); },
    turn(x, y) { turn = [x, y]; aim(); },
    glint(k) { const g = world.glint; span(g, clamp(k * 1.25 - .25), clamp(k * 1.25)); g.visible = k > 0 && k < 1; },
    // top = height above the floating timeline, where the street sits
    resize(w, h, top, r) { frame = [w, h, top]; dpr = r; ratio = 0; this.soft(); aim(); },
    // drawn lighter while it moves; once still, a sharp picture is built strip by strip and then shown
    soft() { strips = 0; const r = Math.min(dpr, Math.max(.5, fit(5.6e5))); if (r === ratio) return; ratio = r; const [w, h] = frame; renderer.setPixelRatio(r); renderer.setSize(w, h, false); film.resize(Math.floor(w * r), Math.floor(h * r)); },
    get sharp() { return strips === STRIPS; },
    sharpen() {
      const [w, h] = frame, r = Math.min(dpr, Math.max(1, fit(2.2e6))); if (r === ratio) { strips = STRIPS; return; }
      if (!strips) renderer.shadowMap.needsUpdate = true;
      film.strip(scene, camera, Math.floor(w * r), Math.floor(h * r), strips++, STRIPS);
      if (strips === STRIPS) { ratio = r; renderer.setPixelRatio(r); renderer.setSize(w, h, false); film.finish(camera); }
    },
    // screen position in pixels of a point u along the road on a layer
    at(u, layer, side = 0) { const g = world.layer[layer]; g.updateWorldMatrix(true, false); v.set((u - .5) * LEN, 6, side * WIDE / 2).applyMatrix4(g.matrixWorld).project(camera); return [(v.x + 1) / 2 * frame[0], (1 - v.y) / 2 * frame[1]]; },
    render() { film.render(scene, camera); },
    // moves the traffic over the last finished picture; much cheaper than a full redraw
    idle(dt, draw) { cars.move(dt, dig, cars.mesh); if (draw) film.again(camera); },
    // the job under the pointer, from its pipes or its stretch of road
    pick(x, y) { ray.setFromCamera(spot.set(x / frame[0] * 2 - 1, 1 - y / frame[1] * 2), camera); const hit = ray.intersectObjects(work.flatMap(w => w.parts).filter(m => m.visible && m.material.emissive)).find(h => ![h.object].some(m => work.some(w => w.laid === m || w.patch === m || w.seam === m)) || !inGap(h.point)); return hit ? work.find(w => w.parts.includes(hit.object)).job.id : null; },
    glow(id) { if (id === over) return false; over = id; for (const w of work) for (const m of w.parts) m.material.emissive?.copy(m.material.color).multiplyScalar(w.job.id === id ? .45 : 0); return true; },
  };
}
