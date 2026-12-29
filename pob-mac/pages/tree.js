const snapshots = new Map();
const atlases = new Map();
export function loadAtlas(url) {
  if (!atlases.has(url)) {
    const image=new Image();
    image.src=url;
    atlases.set(url,image.decode().then(()=>image).catch(()=>{
      atlases.delete(url);
      return null; // Keep the route and tooltips usable without the icon sheet.
    }));
  }
  return atlases.get(url);
}

export function loadNodes(url) {
  if (!snapshots.has(url)) {
    snapshots.set(url,fetch(url).then(response => {
      if (!response.ok) throw new Error('패시브 트리 로딩 실패');
      return response.json();
    }).catch(error=>{
      snapshots.delete(url);
      throw error;
    }));
  }
  return snapshots.get(url);
}

const clamp = (value, low, high) => Math.max(low,Math.min(value,high));
export function bindTreeInput(canvas,{fit,zoom,pan,hit,describe,select=hit,undo}) {
  canvas.addEventListener('keydown', e => {
    if (e.key === 'Escape') return describe(null);
    if (e.key === '0') return fit();
    if (e.key === 'Home') { e.preventDefault(); return fit('all'); }
    if (['+','=','-'].includes(e.key)) return zoom(e.key==='-'?1/1.5:1.5);
    if (!e.key.startsWith('Arrow')) return;
    e.preventDefault();
    describe(null);
    pan(e.key==='ArrowLeft' ? 48 : e.key==='ArrowRight' ? -48 : 0,
        e.key==='ArrowUp' ? 48 : e.key==='ArrowDown' ? -48 : 0);
  });
  canvas.addEventListener('wheel', e => {
    e.preventDefault();
    zoom(Math.exp(clamp(-e.deltaY*.0025,-.6,.6)),e.offsetX,e.offsetY);
  },{passive:false});

  const pointers = new Map();
  let tap;
  function position(e) {
    const rect = canvas.getBoundingClientRect();
    return {x:e.clientX-rect.left,y:e.clientY-rect.top};
  }
  function gesture() {
    const [a,b] = pointers.values();
    if (!b) return a;
    return {x:(a.x+b.x)/2,y:(a.y+b.y)/2,span:Math.hypot(a.x-b.x,a.y-b.y)};
  }
  if (undo) canvas.addEventListener('contextmenu',e=>{
    if (e.pointerType==='touch') return;
    e.preventDefault();
    tap=null;
    undo(position(e));
  });
  canvas.addEventListener('pointerdown', e => {
    if (e.button!==0) return;
    canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId,position(e));
    tap = pointers.size===1 ? position(e) : null;
    describe(null);
  });
  canvas.addEventListener('pointermove', e => {
    const pos = position(e);
    if (!pointers.has(e.pointerId)) {
      if (e.pointerType==='mouse' && !pointers.size) hit(pos);
      return;
    }
    const before = gesture();
    pointers.set(e.pointerId,pos);
    const after = gesture();
    if (tap && Math.hypot(tap.x-pos.x,tap.y-pos.y)>4) tap=null;
    if (before.span && after.span) zoom(after.span/before.span,before.x,before.y);
    pan(after.x-before.x,after.y-before.y,!!tap);
  });
  canvas.addEventListener('pointerup', e => {
    if (!pointers.delete(e.pointerId)) return;
    if (tap) select(position(e));
    tap=null;
  });
  canvas.addEventListener('pointercancel', e => { pointers.delete(e.pointerId); tap=null; });
  canvas.addEventListener('pointerleave', e => { if (e.pointerType==='mouse') describe(null); });
}
