import { GoldDust } from './gold-dust.js';

const motion=matchMedia('(any-pointer:fine) and (prefers-reduced-motion:no-preference) and (forced-colors:none)');
const quiet='canvas,dialog,input,textarea,select,[contenteditable]';
const burstKey='poe2:cursor-burst';
const dust=document.createElement('canvas');
dust.className='cursor-dust';
dust.setAttribute('aria-hidden','true');
const ctx=dust.getContext('2d');
let field,frame,last,press;

// Cache the fine, soft edges once instead of drawing a glow for each grain each frame.
function fleck(color) {
  const tile=document.createElement('canvas');
  tile.width=tile.height=24;
  const brush=tile.getContext('2d');
  const gold=brush.createRadialGradient(12,12,0,12,12,12);
  gold.addColorStop(0,color);
  gold.addColorStop(.19,color);
  gold.addColorStop(.33,'#f8b74c54');
  gold.addColorStop(1,'#d9892100');
  brush.fillStyle=gold;
  brush.fillRect(0,0,24,24);
  return tile;
}
const shades=ctx && ['#dda447','#f2bd5b','#ffdc85','#fff2c1'].map(fleck);

function resize() {
  const w=Math.max(1,dust.clientWidth),h=Math.max(1,dust.clientHeight);
  const scale=Math.min(devicePixelRatio,2,Math.sqrt(5500000/(w*h)));
  dust.width=Math.round(w*scale);
  dust.height=Math.round(h*scale);
  ctx.setTransform(dust.width/w,0,0,dust.height/h,0,0);
  if (field) field.resize(w,h);
  else field=new GoldDust(w,h);
}

function draw(now) {
  field.step(now);
  ctx.clearRect(0,0,field.width,field.height);
  for (const p of field.flying) {
    if (now<p.start || p.y<0) continue;
    const light=.5+.5*Math.sin(p.phase+now*.012);
    const size=p.size*(3.8+.7*light);
    ctx.globalAlpha=p.alpha*p.brightness*(.86+.14*light);
    ctx.drawImage(shades[p.tone],p.x-size/2,p.y-size/2,size,size);
  }
  if (field.count) frame=requestAnimationFrame(draw);
  else stop();
}

function start() {
  if (field) return;
  document.body.append(dust);
  resize();
  window.addEventListener('resize',resize);
  frame=requestAnimationFrame(draw);
}

function stop() {
  if (!field) return;
  cancelAnimationFrame(frame);
  window.removeEventListener('resize',resize);
  field=null;
  dust.remove();
  dust.width=dust.height=1;
}

function burst(x,y,time) {
  const age=Date.now()-time;
  if (age<0 || age>1500) return;
  start();
  field.burst(x,y,performance.now()-age,time);
}

function down(event) {
  press=event.pointerType==='mouse' && event.button===0 && !event.target.closest(quiet)
    ? {x:event.clientX,y:event.clientY} : null;
}
function click(event) {
  const origin=press;
  press=null;
  const {clientX:x,clientY:y}=event;
  if (!origin || !event.detail || event.button!==0 || Math.hypot(x-origin.x,y-origin.y)>5) return;
  const start=Date.now();
  burst(x,y,start);

  // Let internal links open immediately. Carry only the remaining frames to the next page.
  const link=event.target.closest('a[href]');
  if (!link || link.target || link.download || link.origin!==location.origin || link.pathname!==location.pathname ||
      link.hash || event.defaultPrevented || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  try { sessionStorage.setItem(burstKey,JSON.stringify({x,y,start})); } catch {}
}

function move(event) {
  if (press && Math.hypot(event.clientX-press.x,event.clientY-press.y)>5) press=null;
  if (event.pointerType!=='mouse' || event.buttons || event.target.closest(quiet)) {
    last=null;
    return;
  }
  // CSS pins the arrow point and each gauntlet fingertip to the event hotspot.
  const {clientX:x,clientY:y,timeStamp:time}=event;
  if (last && time-last.time<100) {
    const distance=Math.hypot(x-last.x,y-last.y);
    if (distance<1 || (distance<2 && time-last.time<30)) return;
    start();
    field.trail(last,x,y,performance.now());
  }
  last={x,y,time};
}

function release() {
  last=press=null;
}

function sync() {
  release();
  stop();
  if (motion.matches && !document.hidden && ctx) {
    document.addEventListener('pointermove',move,{passive:true});
    document.addEventListener('pointerdown',down,{passive:true});
    document.addEventListener('pointercancel',release);
    document.addEventListener('click',click);
  } else {
    document.removeEventListener('pointermove',move);
    document.removeEventListener('pointerdown',down);
    document.removeEventListener('pointercancel',release);
    document.removeEventListener('click',click);
  }
}
motion.addEventListener('change',sync);
document.addEventListener('visibilitychange',sync);
document.documentElement.addEventListener('pointerleave',release);
sync();
try {
  const pending=sessionStorage.getItem(burstKey);
  if (pending) {
    sessionStorage.removeItem(burstKey);
    const {x,y,start}=JSON.parse(pending);
    if (motion.matches && !document.hidden && ctx && [x,y,start].every(Number.isFinite)) burst(x,y,start);
  }
} catch {}
