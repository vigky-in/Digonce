// Offline street layer. Coordinates are local metres, north up.
function roadMap(host, geo, roads, selected, warnings, choose) {
  const routes = geo.routes;
  if (!routes[selected.id]) {
    host.textContent = 'No geometry for this road. Use the road index.';
    return;
  }
  host.innerHTML = `<div class="map">
    <svg role="group" aria-label="Chennai road selection"></svg>
    <div class="zoom"><button aria-label="Zoom in">+</button><button aria-label="Zoom out">−</button>
      <button>All roads</button><button>Focus</button></div>
    <small>© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a> · ODbL</small>
    </div><figcaption>Blue: selected road · Orange: shared work section · Select a numbered road or use the index.</figcaption>`;
  const svg = host.querySelector('svg');
  const ns = 'http://www.w3.org/2000/svg';
  function add(tag, attrs, label) {
    const node = document.createElementNS(ns, tag);
    for (const [k,v] of Object.entries(attrs)) node.setAttribute(k,v);
    if (label) node.textContent = label;
    svg.append(node);
    return node;
  }
  const line = points => 'M' + points.join('L');
  add('path',{d:geo.streets.map(line).join(''), stroke:'var(--street)', fill:'none',
    'stroke-width':2, 'vector-effect':'non-scaling-stroke'});
  const pins = [];
  const scaled = [];
  for (const road of roads) {
    const pts = routes[road.id];
    if (!pts) continue;
    const active = road.id === selected.id;
    const d = line(pts);
    const path = add('path',{d,fill:'none',stroke:active?'var(--blue)':'var(--route)',
      'stroke-width':active?9:5,'vector-effect':'non-scaling-stroke'});
    const length = path.getTotalLength();
    if (active) {
      path.removeAttribute('vector-effect');
      scaled.push([path,9]);
      path.setAttribute('stroke-dasharray',road.length_m+' '+length);
      for (const w of warnings) {
        const segment = add('path',{d,fill:'none',stroke:'var(--overlap)','stroke-width':10,
          'vector-effect':'non-scaling-stroke',
          'stroke-dasharray':`0 ${w.from_m} ${w.to_m-w.from_m} ${length}`});
        segment.removeAttribute('vector-effect');
        scaled.push([segment,10]);
      }
    }
    const hit = add('path',{d,fill:'none',stroke:'transparent','stroke-width':22,
      'vector-effect':'non-scaling-stroke',cursor:'pointer'});
    hit.removeAttribute('vector-effect');
    hit.setAttribute('stroke-dasharray',road.length_m+' '+length);
    scaled.push([hit,22]);
    hit.onclick = () => choose(road.id);
    pins.push({road, active, point:path.getPointAtLength(road.length_m/2)});
  }
  const markers = pins.map(({road,active,point}) => {
    const g = add('g',{role:'button',tabindex:0,'aria-label':road.name,cursor:'pointer'});
    g.append(add('circle',{r:15,stroke:'white','stroke-width':2,fill:active?'var(--pin)':'#344963'}));
    g.append(add('text',{'text-anchor':'middle',y:5,fill:'white','font-size':14},road.id));
    g.onclick = () => choose(road.id);
    g.onkeydown = e => { if (e.key==='Enter' || e.key===' ') {e.preventDefault();choose(road.id);} };
    return {g,point,active};
  });
  const focus = markers.find(m=>m.active).point;
  let x=focus.x, y=focus.y, span=820;
  function paint() {
    const aspect = svg.clientWidth / svg.clientHeight;
    const width = span * Math.max(1,aspect);
    const height = width/aspect;
    svg.setAttribute('viewBox',[x-width/2,y-height/2,width,height].join(' '));
    for (const [node,px] of scaled) node.setAttribute('stroke-width',px*width/svg.clientWidth);
    for (const {g,point} of markers) {
      g.setAttribute('transform',`translate(${point.x} ${point.y}) scale(${width/svg.clientWidth})`);
    }
    if (span > 6500) separatePins();
  }
  const [plus,minus,all,home] = host.querySelectorAll('button');
  plus.onclick = () => {span=Math.max(180,span/1.8);paint();};
  minus.onclick = () => {span=Math.min(25000,span*1.8);paint();};
  home.onclick = () => {x=focus.x;y=focus.y;span=820;paint();};
  all.onclick = () => {
    const xs=pins.map(p=>p.point.x), ys=pins.map(p=>p.point.y);
    x=(Math.min(...xs)+Math.max(...xs))/2;
    y=(Math.min(...ys)+Math.max(...ys))/2;
    span=1.28*Math.max(Math.max(...xs)-Math.min(...xs), Math.max(...ys)-Math.min(...ys),820);
    paint();
  };
  function separatePins() {
    // Separate neighbouring Anna Nagar markers at city scale.
    for (const {g,point} of markers) {
      const other=markers.find(m=>m.g!==g && Math.hypot(m.point.x-point.x,m.point.y-point.y)<900);
      if (other) g.setAttribute('transform',g.getAttribute('transform')+' translate('+(point.x<other.point.x?-16:16)+' 0)');
    }
  };
  let drag;
  svg.onpointerdown = e => {
    if (e.target.closest('g')) return;
    drag=[e.clientX,e.clientY,x,y];
  };
  svg.onpointermove = e => {
    if (!drag || !e.buttons || Math.hypot(e.clientX-drag[0],e.clientY-drag[1]) < 4) return;
    svg.setPointerCapture(e.pointerId);
    const scale=svg.viewBox.baseVal.width/svg.clientWidth;
    x=drag[2]-(e.clientX-drag[0])*scale;
    y=drag[3]-(e.clientY-drag[1])*scale;
    paint();
  };
  svg.onpointerup = svg.onpointercancel = () => {drag=null;};
  paint();
  return paint;
}
