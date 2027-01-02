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
    </div><figcaption><span class="legend-light">Blue</span><span class="legend-dark">Green</span>: selected road · Orange: shared work section · Select a numbered road or use the index.</figcaption>`;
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
    const path = add('path',{d,fill:'none',stroke:active?'var(--accent)':'var(--route)',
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
    g.append(add('circle',{r:15,stroke:'var(--pin-label)','stroke-width':2,fill:active?'var(--pin)':'var(--pin-other)'}));
    g.append(add('text',{'text-anchor':'middle',y:5,fill:'var(--pin-label)','font-size':14},road.id));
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
    for (const {g,point,active} of markers) {
      // Lift the selected pin off the road so it never covers the shared section.
      const lift=active && warnings.length?' translate(0 -30)':'';
      g.setAttribute('transform',`translate(${point.x} ${point.y}) scale(${width/svg.clientWidth})${lift}`);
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
  return onlineOption(host, routes, roads, selected, warnings, choose, paint);
}

// Convert the bundled OSM extract back to lat/lon using its documented projection.
function section(points,from,to) {
  const result=[];
  let distance=0;
  for(let i=1;i<points.length && distance<to;i++) {
    const [x,y]=points[i-1], dx=points[i][0]-x, dy=points[i][1]-y;
    const length=Math.hypot(dx,dy);
    if(!length) continue;
    function at(m) {
      const t=(m-distance)/length;
      return [13.05-(y+dy*t)/111150,80.2+(x+dx*t)/108460];
    }
    if(distance+length>from) {
      if(!result.length) result.push(at(Math.max(from,distance)));
      result.push(at(Math.min(to,distance+length)));
    }
    distance+=length;
  }
  return result;
}

let leafletReady;
function loadLeaflet() {
  if(!leafletReady) {
    function asset(tag,file,hash) {
      return new Promise((resolve,reject)=>{
        const el=document.createElement(tag);
        el.crossOrigin='anonymous';
        el.integrity='sha256-'+hash;
        el.onload=resolve;
        el.onerror=reject;
        const url='https://unpkg.com/leaflet@1.9.4/dist/leaflet.'+file;
        if(tag==='link') { el.rel='stylesheet'; el.href=url; }
        else el.src=url;
        document.head.append(el);
      });
    }
    leafletReady=Promise.all([
      asset('link','css','p4NxAoJBhIIN+hmNHrzRCf9tD/miZyoHS5obTRR9BMY='),
      asset('script','js','20nQCchB9co0qIjJZRGuk2/Z9VM+kNiyxNV1lvTlZBo=')
    ]).catch(e=>{leafletReady=null;throw e;});
  }
  return leafletReady;
}

function onlineOption(host,routes,roads,selected,warnings,choose,paint) {
  const offline=host.querySelector('.map'), live=document.createElement('div');
  const caption=host.querySelector('figcaption');
  const original=Array.from(caption.childNodes);
  const toggle=document.createElement('button'), note=document.createElement('small');
  live.className='live-map';
  live.hidden=true;
  toggle.textContent='Load online map';
  note.setAttribute('role','status');
  host.prepend(live);
  host.append(toggle,note);
  let map,disposed=false,timer;
  function clear() {
    clearTimeout(timer);
    map?.remove();
    map=null;
  }
  function fallback(message='') {
    clear();
    live.hidden=true;
    offline.hidden=false;
    caption.replaceChildren(...original);
    toggle.textContent='Load online map';
    note.textContent=message;
    paint();
  }
  toggle.onclick=async()=>{
    if(map) return fallback();
    toggle.disabled=true;
    note.textContent=' Loading OpenStreetMap…';
    try {
      await loadLeaflet();
      if(disposed) return;
      live.hidden=false;
      offline.hidden=true;
      caption.textContent='Green: selected road · Orange: shared work section · Select a road or use the index.';
      toggle.textContent='Use offline map';
      map=L.map(live,{preferCanvas:true});
      const tiles=L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{
        maxZoom:19,attribution:'© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>'
      });
      const instance=map;
      let loaded=false;
      function check() {
        if(!loaded && map===instance) fallback(' Tiles unavailable. Showing offline streets.');
      }
      timer=setTimeout(check,12000);
      tiles.on('tileload',()=>{loaded=true;clearTimeout(timer);note.textContent='';});
      tiles.on('load',()=>queueMicrotask(check));
      tiles.addTo(map);
      for(const r of roads) {
        if(!routes[r.id]) continue;
        const points=section(routes[r.id],0,r.length_m);
        const active=r.id===selected.id;
        const line=L.polyline(points,{color:active?'#006854':'#355498',weight:active?9:6}).addTo(map);
        line.on('click',()=>choose(r.id));
        if(active) map.fitBounds(line.getBounds(),{padding:[22,22],maxZoom:18});
      }
      for(const w of warnings) L.polyline(section(routes[selected.id],w.from_m,w.to_m),
        {color:'#d94a00',weight:10,interactive:false}).addTo(map);
    } catch {
      if(!disposed) fallback(' Online map unavailable. Showing offline streets.');
    } finally {toggle.disabled=false;}
  };
  const resize=()=>map?map.invalidateSize():paint();
  resize.dispose=()=>{disposed=true;clear();};
  return resize;
}
