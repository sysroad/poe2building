// Positions are in viewport CSS pixels. Times passed by the browser are in ms.
const limit=2400;
const burstSize=320;
const tau=2*Math.PI;
const clamp=(x,min,max)=>Math.max(min,Math.min(max,x));

export class GoldDust {
  flying=[];

  constructor(width,height) {
    this.resize(width,height);
  }

  get count() {
    return this.flying.length;
  }

  resize(width,height) {
    for (const p of this.flying) {
      p.ox*=width/this.width;
      p.oy*=height/this.height;
    }
    this.width=width;
    this.height=height;
  }

  add(ox,oy,dx,dy,drag,start,random) {
    const size=random();
    this.flying.push({
      ox,oy,dx,dy,drag,start,
      speed:clamp(this.height*.42,230,550)*(.72+.4*size+.13*random()),
      sway:3+random()*11,phase:tau*random(),
      size:.8+size**2*.98,tone:Math.floor(random()*4),
      brightness:.55+.45*random(),fadeDistance:48+random()*32
    });
  }

  trail(from,x,y,now) {
    const dx=x-from.x,dy=y-from.y;
    const distance=Math.hypot(dx,dy);
    // Reserve room for clicks even during sustained fast motion.
    const capacity=Math.max(0,limit-2*burstSize-this.count);
    const n=Math.min(16,Math.ceil(distance/1.4),Math.ceil(capacity/80));
    for (let i=0;i<n;i++) {
      const t=i===n-1?1:(i+Math.random())/n;
      this.add(from.x+t*dx,from.y+t*dy,
        Math.random()*62-31,Math.random()*36-23,1.7+Math.random()*.8,now,Math.random);
    }
  }

  burst(x,y,now,seed) {
    // Recreate the same trajectories if a link opens another guide mid-flight.
    function random() {
      seed=(Math.imul(seed,1664525)+1013904223)>>>0;
      return seed/0x100000000;
    }
    const spread=clamp(this.width*.24,175,310)/2;
    const n=Math.min(burstSize,Math.ceil((limit-this.count)/4));
    // Loose grains scatter immediately. Denser sprays follow in uneven directions.
    const loose=.24+random()*.15;
    const lift=spread*(.12+.18*random());
    const sprays=Array.from({length:4+Math.floor(random()*4)},()=>({
      angle:tau*random(),width:.23+.65*random(),reach:.55+.6*random(),
      drag:3+random()*2.6,delay:random()**2*60
    }));
    for (let i=0;i<n;i++) {
      const spray=random()<loose ? null : sprays[Math.floor(random()**1.5*sprays.length)];
      const angle=spray ? spray.angle+(random()-random())*spray.width : tau*random();
      const radius=spread*(spray ? spray.reach*(.12+random()) : .08+1.1*random());
      const drag=spray ? spray.drag*(.8+.4*random()) : 3+random()*3;
      const delay=spray ? spray.delay+random()*18 : 0;
      this.add(x,y,Math.cos(angle)*radius,Math.sin(angle)*radius-lift*(.5+random()),
        drag,now+delay,random);
    }
  }

  step(now) {
    let moving=0;
    for (const p of this.flying) {
      // Integrated linear air resistance and gravity, independent of the refresh rate.
      const t=Math.max(0,now-p.start)/1000;
      const travel=1-Math.exp(-p.drag*t);
      const x=p.ox+travel*(p.dx+p.sway*Math.sin(p.phase+3*t));
      p.x=clamp(x<0?-x*.4:x>this.width?this.width-(x-this.width)*.4:x,0,this.width-1);
      p.y=p.oy+travel*p.dy+p.speed*(t-travel/p.drag);
      if (p.y>=this.height) continue;
      p.alpha=Math.min(1,(this.height-p.y)/p.fadeDistance);
      this.flying[moving++]=p;
    }
    this.flying.length=moving;
  }
}
