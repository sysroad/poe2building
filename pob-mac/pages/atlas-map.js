import { t } from './i18n.js';
import { icon } from './icons.js';
import { guideImage } from './catalog.js';
import { bindTreeInput, loadAtlas } from './tree.js';
import { mountVaultRewards, vaultButton } from './vault-rewards.js';
import { atlasRefuge, coreGuides, leagueRoute, masterRoutes, questRoutes } from './endgame.js';

// Pixel coordinates on the 5120 × 3000 orthographic render. Entry and summit
// share a landmark. Gates and chambers on each side share a quest step.
const pins=[
  [atlasRefuge.x,atlasRefuge.y,atlasRefuge.name],[2506,1698,'선도자 탑'],
  [1417,1490,'서쪽 관문'],[2399,869,'동쪽 관문'],
  [1970,1240,'불타는 거석'],[1662,1069,'기원의 탑'],
  [1295,945,'가부장의 전당'],[1480,778,'가모장의 전당'],[1710,816,'신성의 중재자'],
  [2373,1465,'고대 관문',2],[795,1183,'서쪽 수수께끼 석실',3],[1835,526,'동쪽 수수께끼 석실',4]
];
// Shift each label by a fraction of its translated width to keep arrowheads visible.
const labelShift=[.12,-.25,0,.42,0,-.42,-.34,-.18,.15,-.56,-.48,0];
// From, to, quadratic control point, return trip. These show objectives, not map connections.
const paths=[
  [1,2,2640,1810],[2,10,2380,1640],[10,5,2250,1285],
  [5,3,1730,1485],[3,11,1100,1500],[11,5,1320,1110,true],
  [5,4,2230,1160],[4,12,2220,510],[12,5,2050,820,true],
  [5,6,1795,1210],[6,7,1440,1090],[7,8,1310,815],[8,9,1610,688,true]
];
// Siege order is illustrative. The last curve returns to Varric after Sevira.
const leaguePaths=[
  [1,2,3550,1770],[2,3,3950,1510],[3,4,4140,1900],
  [4,5,4350,2080],[5,1,3720,935,true]
];
const routes=new Map([{
  ...leagueRoute,paths:leaguePaths,fit:[1850,1190,3980,1740],
  above:[2,3,5],shift:[0,.18,.48,0,.34],key:'공략 예시',back:'세비라 처치 후 복귀'
},...questRoutes].map(route=>[route.id,{
  ...route,pins:route.places.map(p=>[p.x,p.y,p.name])
}]));
const gold='#ffcf70',blue='#88defe';
const colors={core:'#8ee8cf',masters:'#a9cfff',vault:'#efbfef',league:'#ffba78'};

const atlasLink='?version=1.0&act=endgame&chapter=story#';
const tipLink=topic=>'?version=1.0&tip='+topic;

// A fixed 5:3 window keeps the route and both labels visible on narrow screens.
export function coreMap(atlas,place,external) {
  const [x,y,refuge]=pins[0];
  const dx=place?place.x-x:0,dy=place?place.y-y:0;
  const w=place?Math.max(1570,Math.abs(dx)*1.65,Math.abs(dy)*4.5):4080,h=w*.6;
  const left=place?x+dx/2-w/2:380,top=place?y+dy/2-h/2:320;
  const position=(u,v)=>`data-x="${100*(u-left)/w}" data-y="${100*(v-top)/h}"`;
  const url=guideImage('1.0','mapping/'+atlas+'.webp');
  const image=`<img alt="" width="5120" height="3000" src="${url}" data-width="${512000/w}" ${position(0,0)}>`;
  const credit=`<figcaption>${external('https://topmeta.gg/ko/poe2/atlas-map/','TopMETA')} © Grinding Gear Games
    ${place?`<a href="${atlasLink}place-${place.id}">${icon('expand',14)}지도에서 보기</a>`:`<span>${refuge}</span>`}
  </figcaption>`;
  if (!place) {
    return `<figure class="core-overview">
      <div class="core-window">${image}
        <i class="core-origin" title="${refuge}" ${position(x,y)}></i>
        ${coreGuides.map(({place:p,quest},i)=>`<a href="${tipLink(quest.topic)}" ${position(p.x,p.y)} aria-label="${p.name}">
          <b>${i+1}</b><span>${p.topic}</span></a>`).join('')}
      </div>
      <nav>${coreGuides.map(({place:p,quest},i)=>`<a href="${tipLink(quest.topic)}"><b>${i+1}</b><span>${p.topic}</span><strong>${p.name}</strong></a>`).join('')}</nav>
      ${credit}
    </figure>`;
  }
  const distance=Math.hypot(dx,dy)*600/w;
  const angle=Math.atan2(dy,dx)*180/Math.PI;
  return `<figure class="core-location">
    <a class="core-window" href="${atlasLink}place-${place.id}">
      ${image}
      <svg viewBox="0 0 600 360" aria-hidden="true"><g transform="translate(300 180) rotate(${angle})" fill="${gold}">
        <path d="M${15-distance/2} 0 H${distance/2-30}" stroke="${gold}" stroke-width="4" stroke-dasharray="9 5"/>
        <path d="M${distance/2-16} 0 l-20 -10 4 10 -4 10 Z"/>
      </g></svg>
      <span class="core-origin${dy>0?' above':''}" ${position(x,y)}><strong>${refuge}</strong></span>
      <span class="core-target${dy<=0?' above':''}" ${position(place.x,place.y)}><strong>${place.name}</strong></span>
    </a>
    ${credit}
  </figure>`;
}

export function positionCoreMap(article) {
  for (const item of article.querySelectorAll('.core-window [data-x]')) {
    item.style.left=item.dataset.x+'%';
    item.style.top=item.dataset.y+'%';
    if (item.dataset.width) item.style.width=item.dataset.width+'%';
  }
}

function landmarkPanel(groups) {
  return `<div class="story-info story-places" hidden>
    <div class="place-detail" aria-live="polite" aria-atomic="true"></div>
    <div class="place-groups">${groups.map(g=>`
      <button data-group="${g.id}"><span>${g.label}</span> <small>${g.places.length}</small></button>`).join('')}</div>
    ${groups.map(g=>`<div class="place-list" data-list="${g.id}" hidden>
      ${g.places.map(p=>`<button data-place="${p.id}"><span>${p.topic}</span><strong>${p.name}</strong></button>`).join('')}
    </div>`).join('')}
  </div>`;
}

function routeSteps(route) {
  const attr=route.master?'master-step':route.id==='league'?'siege':'vault-step';
  return route.places.map(({name,topic,body,signet},i)=>`<button data-${attr}="${i+1}" aria-pressed="${i===0}">
      <span class="siege-number">${i+1}</span>
      <span><strong>${name}</strong><small>${signet?`<img src="${guideImage('1.0','tips/'+signet+'.webp')}" width="24" height="24" alt="">`:''}${topic}</small><span>${body}</span></span>
    </button>`).join('')+`<p>${icon('flag',16)}<span>${route.note}</span></p>`;
}

function keyGuide({keys,keyGroups,keyHint},hidden) {
  const groupOf=k=>k.group||'regular';
  return `<div class="vault-keys"${hidden?' hidden':''}>
    <strong>${icon('lock',17)}<span>열쇠별 획득처와 보상</span></strong>
    <p>${keyHint}</p>
    <div class="vault-filters">${keyGroups.map(([id,label])=>`<button data-keys="${id}" aria-pressed="${id==='all'}">
      <span>${label}</span><small>${keys.filter(k=>id==='all'||groupOf(k)===id).length}</small>
    </button>`).join('')}</div>
    <div class="vault-list">${keys.map(k=>`<div class="vault-key" data-key-group="${groupOf(k)}">
      <div><img width="52" height="52" loading="lazy" alt="" src="${guideImage('1.0','tips/'+k.icon+'.webp')}"><strong>${k.name}</strong></div>
      ${k.status?`<small>${k.status}</small>`:''}
      <dl><dt>얻는 법</dt><dd>${k.drop}</dd><dt>상자 보상</dt><dd>${k.reward}</dd></dl>
      ${vaultButton(k.icon)}
    </div>`).join('')}</div>
  </div>`;
}

function routeKey(route,embedded) {
  return `<span>${route.key}</span>${route.back?`<span class="return-path">${route.back}</span>`:''}
    ${route.places.some(p=>p.example)?'<span class="sample-pin">위치 예시</span>':''}
    ${embedded?`<a href="${atlasLink+route.id}">${icon('expand',14)}지도에서 보기</a>`
      :route.id==='league'?`<a href="${tipLink('stronghold')}">요새와 공성전 ${icon('right',14)}</a>`
      :`<a href="?version=1.0&act=endgame&chapter=quests#quest-${route.id}">공략 보기 ${icon('right',14)}</a>`}`;
}

const posterUrl=(chapter,route)=>guideImage('1.0','mapping/'+(route?route.poster||chapter.siegePoster:chapter.atlas+'-ko')+'.webp');

export function storyMap(chapter,external,embedded=false) {
  const route=routes.get(typeof embedded==='string'?embedded:'league');
  const help='story-help'+(embedded?'-'+route.id:'');
  const vault=routes.get('reliquary');
  let credit='';
  if (embedded) {
    if (route.keys) credit=external('https://poe2db.tw/kr/The_Reliquary_Vault','PoE2DB');
    else if (route.master) credit=external('https://vulkk.com/2026/06/17/path-of-exile-2-atlas-masters-'+route.source+'/','실제 지도 화면');
    else credit=external('https://poe2source.com/learn/poe2/endgame/storyline/silas','실라스의 군주');
  }
  return `<section class="story-map${embedded?' siege-only':''}" data-route="${embedded?route.id:''}">
    <div class="tree-header">
      ${embedded?(route.id!=='league'?`<h3>${icon(route.keys?'lock':'compass',20)}<span>${route.title}</span></h3>`:`<h2>${icon('swords',18)}<span>${route.title}</span></h2>`):`<div class="story-layers">
        <button data-layer="route" aria-pressed="true">${icon('route',17)}<span>${chapter.label}</span></button>
        <button data-layer="places" aria-pressed="false">${icon('compass',17)}<span>성벽 밖 거점</span></button>
        <button data-layer="league" aria-pressed="false">${icon('swords',17)}<span>${leagueRoute.label}</span></button>
        <button data-layer="masters" aria-pressed="false">${icon('flag',17)}<span>아틀라스 대가</span></button>
        <button data-layer="reliquary" aria-pressed="false">${icon('lock',17)}<span>성유물 금고</span></button>
      </div>`}
      <div class="tree-framing">
        <button data-view="fit">경로 맞춤</button>
        <button data-view="all">전체 보기</button>
        <button data-toggle-path aria-pressed="true">경로 표시</button>
      </div>
    </div>
    ${embedded?'':`<div class="story-layers master-switch" hidden>
      ${masterRoutes.map(r=>`<button data-master="${r.id}" aria-pressed="false">${r.label}</button>`).join('')}
    </div>`}
    <p class="place-help" hidden>성벽 밖 거점은 메인 퀘스트와 별도로 진행합니다. 지도에서 마름모를 누르거나 아래 목록에서 거점을 고르세요.</p>
    <p class="place-help siege-help" hidden>${route.intro}</p>
    <div class="story-layout">
    <div class="story-view">
    <div class="story-viewport">
      <canvas tabindex="0" aria-label="아틀라스 메인 퀘스트 지도" aria-describedby="${help}"></canvas>
      <div class="tree-tools">
        <button data-zoom="1.5" aria-label="확대">+</button>
        <button data-zoom="0.6667" aria-label="축소">−</button>
      </div>
    </div>
    <div class="siege-key" hidden>${routeKey(route,embedded)}</div>
    </div>
    <div class="siege-steps">${routeSteps(route)}</div>
    </div>
    ${!embedded||route.keys?keyGuide(vault,!embedded):''}
    ${embedded?'':`<div class="story-info story-route">
      <div class="story-steps">${pins.slice(0,9).map(([,,name],i)=>
        `<button data-go="${i+1}" aria-label="${i+1}번 ${name}" title="${name}">${i+1}</button>`).join('')}</div>
      <div aria-live="polite" aria-atomic="true" class="story-detail"></div>
    </div>
    ${landmarkPanel(chapter.landmarks)}`}
  </section>
  <div class="story-credit"><span id="${help}">${route.keys?'번호를 눌러 단계를 확인하세요. 금색은 파밍 경로, 하늘색 점선은 금고로 바로 가는 경로입니다.':embedded?'번호를 누르면 해당 퀘스트가 강조됩니다. 실제 이동은 아틀라스 연결선을 따라가세요.':'드래그로 이동하고 휠이나 두 손가락으로 확대하세요. 번호나 거점을 누르면 설명이 열립니다.'}</span>
    <a class="out" href="${posterUrl(chapter,embedded&&route)}" download>한글 경로 지도 저장</a>
    ${credit}
    ${external('https://topmeta.gg/ko/poe2/atlas-map/','TopMETA')} © Grinding Gear Games
  </div>`;
}

// Place labels clear of nearby markers. Keep the selected label at small scales.
function drawPlaces(ctx,points,width,height,scale,selected,hover) {
  const r=Math.min(11,Math.max(5,scale*40));
  const font=Math.max(12,Math.min(16,scale*60));
  const boxes=[];
  const visible=points.filter(p=>p.x>=0&&p.x<=width&&p.y>=0&&p.y<=height);
  const intersects=(a,b)=>Math.abs(a.x-b.x)<(a.w+b.w)/2+3&&Math.abs(a.y-b.y)<(a.h+b.h)/2+3;
  ctx.save();
  ctx.font='650 '+font+'px Pretendard,sans-serif';
  ctx.textAlign='center';ctx.textBaseline='middle';
  for (const {x,y,id,group} of visible) {
    const lit=id===selected||id===hover;
    const size=r+(lit?3:0);
    ctx.beginPath();ctx.moveTo(x,y-size);ctx.lineTo(x+size,y);
    ctx.lineTo(x,y+size);ctx.lineTo(x-size,y);ctx.closePath();
    ctx.lineWidth=5;ctx.strokeStyle='#08090d';ctx.stroke();
    ctx.fillStyle=lit?colors[group.id]:'#10151b';ctx.fill();
    ctx.strokeStyle=lit?'#fff':colors[group.id];ctx.lineWidth=2;ctx.stroke();
    boxes.push({x,y,w:size*2,h:size*2});
  }
  const priority=p=>p.id===hover?2:p.id===selected?1:0;
  for (const p of visible.sort((a,b)=>priority(b)-priority(a))) {
    const lit=priority(p);
    if (!lit&&scale<.137) continue;
    const label=t(p.name),w=ctx.measureText(label).width+12,h=font*1.65;
    const x=Math.max(w/2+2,Math.min(width-w/2-2,p.x));
    const candidates=[1,-1].map(sign=>({x,y:p.y+sign*(r+h/2+7),w,h}));
    for (const sign of [-1,1]) candidates.push({x:x+sign*(r+w/2+7),y:p.y,w,h});
    const box=candidates.find(b=>b.x>=w/2&&b.x<width-w/2&&b.y>=h/2&&b.y<height-h/2&&!boxes.some(a=>intersects(a,b)));
    if (!box) continue;
    boxes.push(box);p.box=box;
    ctx.fillStyle='#090d11f2';ctx.beginPath();ctx.roundRect(x-w/2,box.y-h/2,w,h,4);ctx.fill();
    ctx.fillStyle=lit?colors[p.group.id]:'#f7efdf';ctx.fillText(label,x,box.y+.5);
  }
  ctx.restore();
}

function arrow(ctx,a,b,cx,cy,r,back) {
  const angle=(p)=>Math.atan2(p.y-cy,p.x-cx);
  const start=angle(a),end=angle(b);
  const x=b.x-(r+3)*Math.cos(end),y=b.y-(r+3)*Math.sin(end);
  const size=r*.82;
  ctx.save();
  ctx.strokeStyle=ctx.fillStyle=back?blue:gold;
  ctx.lineWidth=Math.max(2,r*.2);
  ctx.shadowColor='black';ctx.shadowBlur=4;
  if (back) ctx.setLineDash([size*.55,size*.4]);
  ctx.beginPath();
  ctx.moveTo(a.x-(r+3)*Math.cos(start),a.y-(r+3)*Math.sin(start));
  ctx.quadraticCurveTo(cx,cy,x-size*.67*Math.cos(end),y-size*.67*Math.sin(end));
  ctx.stroke();
  ctx.translate(x,y);ctx.rotate(end);
  ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(-size,size*.55);ctx.lineTo(-size*.7,0);ctx.lineTo(-size,-size*.55);
  ctx.fill();ctx.restore();
}

// Schematic roots identify example Nexus locations even against dark terrain.
function drawNexus(ctx,x,y,r) {
  ctx.save();
  ctx.translate(x,y);ctx.scale(r/20,r/20);
  const glow=ctx.createRadialGradient(0,0,10,0,0,83);
  glow.addColorStop(0,'#ff3b1ba8');glow.addColorStop(1,'#9c0b1400');
  ctx.fillStyle=glow;ctx.fillRect(-83,-83,166,166);
  for (let i=0;i<7;i++) {
    ctx.rotate(.9);
    ctx.beginPath();ctx.moveTo(12,4);
    ctx.bezierCurveTo(37,-17,40,17,60,2);
    ctx.lineTo(80,-6);ctx.lineTo(61,5);ctx.lineTo(48,8);
    ctx.lineTo(53,19);ctx.lineTo(67,25);ctx.lineTo(50,21);ctx.lineTo(42,8);
    ctx.quadraticCurveTo(27,1,16,14);
    ctx.fillStyle='#8a1d23';ctx.fill();ctx.strokeStyle='#fc7459';ctx.lineWidth=.95;ctx.stroke();
  }
  ctx.restore();
}

export function mountStoryMap(app,chapter) {
  const root=app.querySelector('.story-map'),canvas=root.querySelector('canvas'),ctx=canvas.getContext('2d');
  const embedded=root.dataset.route;
  const disposeRewards=mountVaultRewards(root.querySelector('.vault-keys'));
  const steps=chapter.sections.flatMap(s=>s.steps);
  const detail=root.querySelector('.story-detail');
  const toggle=root.querySelector('[data-toggle-path]');
  const places=chapter.landmarks.flatMap(group=>group.places.map(p=>({...p,group})));
  for (const button of root.querySelectorAll('[data-group]')) button.style.setProperty('--pin',colors[button.dataset.group]);
  let outside=false,route,routeStep=1,selected=places[0],targets=[];
  let width,height,left,top,scale,min,frame,image,disposed,active,hover,mode='fit';
  const radius=()=>Math.min(20,Math.max(10,scale*46),scale*100);
  function project([x,y,name,step],i) {
    // Keep the pyramid visible. Both the building and the offset badge are clickable.
    const offset=route?.places[i]?.id==='reliquary'&&scale>=.2 ? radius()+50*scale : 0;
    return {x:x*scale+left,y:y*scale+top,name:t(name),step:step||i+1,offset};
  }
  function schedule() {
    if (!frame&&!disposed) frame=requestAnimationFrame(draw);
  }
  function draw() {
    frame=null;
    if (!width) return;
    ctx.clearRect(0,0,width,height);
    if (!image) return;
    ctx.drawImage(image,left,top,image.width*scale,image.height*scale);
    if (outside) {
      targets=places.map(p=>({...p,x:p.x*scale+left,y:p.y*scale+top}));
      drawPlaces(ctx,targets,width,height,scale,selected.id,hover);
      return;
    }
    if (toggle.getAttribute('aria-pressed')==='false') return;
    const points=(route?.pins||pins).map(project),r=radius();
    if (route?.id==='doryani') for (const p of points.slice(0,3)) drawNexus(ctx,p.x,p.y,r);
    if (route?.id==='hilda') {
      const {x,y,name}=project(pins[0],0);
      ctx.fillStyle=blue;ctx.strokeStyle='#10151b';ctx.lineWidth=3;
      ctx.beginPath();ctx.arc(x,y,r*.46,0,2*Math.PI);ctx.stroke();ctx.fill();
      if (scale>=.29) {
        ctx.textAlign='center';ctx.font='650 13px Pretendard,sans-serif';
        ctx.strokeText(name,x,y-r);ctx.fillText(name,x,y-r);
      }
    }
    for (const [from,to,cx,cy,back] of route?.paths||paths) {
      arrow(ctx,points[from-1],points[to-1],cx*scale+left,cy*scale+top,r,back);
    }
    ctx.textAlign='center';ctx.textBaseline='middle';
    const hunt=route?.id==='hilda',vault=route?.id==='jado';
    const labelScale=vault ? .14 : route ? .23 : .28;
    points.forEach(({x,y,name,step,offset},i)=>{
      if (x < -r || x > width+r || y < -r || y > height+r) return;
      const lit=hover===step||(route?routeStep:active)===step;
      const target=route?.places[i];
      const color=step===9?blue:gold;
      if (offset) {
        ctx.beginPath();ctx.arc(x,y,offset-r-3,0,Math.PI*2);
        ctx.strokeStyle='#130f09';ctx.lineWidth=4;ctx.stroke();
        ctx.strokeStyle=lit?'#fff4d8':gold;ctx.lineWidth=1.5;ctx.stroke();
        x+=offset;
      }
      if (target?.example) {
        ctx.save();ctx.beginPath();ctx.arc(x,y,r+4,0,2*Math.PI);
        ctx.strokeStyle='#090b0e';ctx.lineWidth=3;ctx.stroke();
        ctx.setLineDash([4,3]);ctx.strokeStyle=blue;ctx.lineWidth=2;ctx.stroke();ctx.restore();
      }
      ctx.shadowBlur=lit?14:6;ctx.shadowColor=lit?color:'#000';
      ctx.beginPath();ctx.arc(x,y,(i>=9 ? .49 : 1)*r,0,2*Math.PI);
      ctx.strokeStyle='#110c05';ctx.lineWidth=5;ctx.stroke();
      ctx.shadowBlur=0;
      ctx.fillStyle=lit?color:'#161510';ctx.fill();
      ctx.strokeStyle=lit?'#fff4d8':color;ctx.lineWidth=2;ctx.stroke();
      if (i<9) {
        ctx.fillStyle=lit?'#171107':color;
        ctx.font='800 '+Math.round(r*1.14)+'px Pretendard,sans-serif';
        ctx.fillText(step,x,y+.7);
      }
      const compact=scale<labelScale;
      // Keep short tier labels on phones. Leave room for the zoom controls.
      if (compact && !lit && !(mode==='fit'&&(vault||hunt&&i))) return;
      if (hunt&&i) name=target.topic;
      const font=Math.max(12,Math.min(16,scale*41));
      ctx.font='650 '+font+'px Pretendard,sans-serif';
      const w=ctx.measureText(name).width+12;
      let shift=(route?.shift||labelShift)[i];
      if (compact&&vault&&step===3) shift=-.4;
      if (compact&&hunt&&step===1) shift=.09;
      const above=route?route.above.includes(i+1):i===6||i===7||i===11;
      const dx=Math.max(w/2+2,Math.min(width-w/2-2,x+w*shift));
      const dy=y+(above?-1:1)*(r+font*.85+(target?.example?8:4));
      ctx.fillStyle='#080b0eed';ctx.beginPath();ctx.roundRect(dx-w/2,dy-font*.79,w,font*1.58,4);ctx.fill();
      ctx.fillStyle=lit?color:'#fff4d9';ctx.fillText(name,dx,dy+.5);
    });
  }
  function position(view) {
    const margin=40;
    left=Math.min(width-margin,Math.max(margin-5120*scale,left));
    top=Math.min(height-margin,Math.max(margin-3000*scale,top));
    mode=view;
    root.querySelectorAll('[data-view]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.view===mode));
    schedule();
  }
  function fit(view='fit') {
    const all=outside||view==='all';
    const [w,h,x,y]=all?[5120,3000,2560,1500]:route?.fit||[2750,1940,1700,1090];
    scale=Math.min(width/w,height/h);
    left=width/2-x*scale;
    top=height/2-y*scale;
    position(all?'all':view);
  }
  function zoom(factor,x=width/2,y=height/2) {
    const next=Math.max(min,Math.min(2,scale*factor));
    left=x+(left-x)*next/scale;top=y+(top-y)*next/scale;scale=next;
    position();
  }
  function center(x,y) {
    scale=Math.max(scale,Math.min(width/1180,.68));
    left=width/2-x*scale;top=height/2-y*scale;
    position();
  }
  function choosePlace(p,focus=false) {
    selected=p;
    const {group,id,name,topic,body,tip,event}=p;
    const topicId=tip||coreGuides.find(g=>g.place.id===id)?.quest.topic;
    const href=topicId?tipLink(topicId):'?version=1.0&act=endgame&chapter=quests#quest-'+event;
    const panel=root.querySelector('.story-places');
    panel.style.setProperty('--pin',colors[group.id]);
    panel.querySelector('.place-detail').innerHTML=`
      <div><strong>${name}</strong><span>${group.label}</span><span>${topic}</span>
        ${event||tip?`<a href="${href}">공략 보기 ${icon('right',14)}</a>`:''}</div>
      <p>${body}</p>`;
    panel.querySelectorAll('[data-group]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.group===group.id));
    panel.querySelectorAll('[data-list]').forEach(list=>list.hidden=list.dataset.list!==group.id);
    panel.querySelectorAll('[data-place]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.place===id));
    if (focus) center(p.x,p.y);
    schedule();
  }
  function openPlace(id,focus=false) {
    const place=places.find(p=>p.id===id);
    if (!place) return;
    choosePlace(place,focus);
    history.replaceState(history.state,'','#place-'+place.id);
  }
  function layer(name) {
    outside=name==='places';
    route=routes.get(name);
    routeStep=1;
    describe(null);
    root.classList.toggle('show-siege',!!route);
    const tab=route?.master?'masters':name;
    const keys=root.querySelector('.vault-keys');
    if (keys) keys.hidden=!route?.keys;
    root.querySelectorAll('[data-layer]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.layer===tab));
    root.querySelectorAll('.siege-steps,.siege-help,.siege-key').forEach(el=>el.hidden=!route);
    if (!embedded) {
      root.querySelector('.master-switch').hidden=tab!=='masters';
      root.querySelectorAll('[data-master]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.master===name));
      if (route) {
        root.querySelector('.siege-help').textContent=route.intro;
        root.querySelector('.siege-key').innerHTML=routeKey(route,false);
        root.querySelector('.siege-steps').innerHTML=routeSteps(route);
      }
      root.querySelector('.story-route').hidden=name!=='route';
      root.querySelector('.story-places').hidden=root.querySelector('.place-help').hidden=!outside;
      app.querySelector('.story-credit [download]').href=posterUrl(chapter,route);
    }
    root.querySelector('[data-view=fit]').hidden=toggle.hidden=outside;
    toggle.setAttribute('aria-pressed','true');
    canvas.setAttribute('aria-label',outside?'성벽 밖 거점':route?route.title:'아틀라스 메인 퀘스트 지도');
    if (outside) choosePlace(selected);
    fit();
  }
  function select(step,focus=false) {
    toggle.setAttribute('aria-pressed','true');
    if (route) {
      routeStep=step;
      root.querySelectorAll('.siege-steps button').forEach((b,i)=>b.setAttribute('aria-pressed',i+1===step));
      const point=project(route.pins[step-1],step-1);
      if (focus&&(scale<width/route.fit[0]||point.x<20||point.x>width-20||point.y<30||point.y>height-30)) fit();
      schedule();
      return;
    }
    active=step;
    const [title,body]=steps[step-1];
    detail.innerHTML=`<strong>${step}. <span>${title}</span></strong> <span>${body}</span>`;
    root.querySelectorAll('[data-go]').forEach(b=>b.setAttribute('aria-pressed',Number(b.dataset.go)===step));
    if (focus) center(...pins[step-1]);
    schedule();
  }
  function describe(step) {
    if (hover===step) return;
    hover=step;canvas.classList.toggle('on-pin',!!hover);schedule();
  }
  function hit(pos,tap=false) {
    if (!outside&&toggle.getAttribute('aria-pressed')==='false') return;
    let near,dist=Math.max(tap?19:13,radius()+3);
    const points=outside?targets:(route?.pins||pins).map(project);
    points.forEach(({x,y,step,id,box,offset})=>{
      const label=box&&Math.abs(pos.x-box.x)<=box.w/2&&Math.abs(pos.y-box.y)<=box.h/2;
      let delta=label?0:Math.hypot(x-pos.x,y-pos.y);
      if (offset) delta=Math.min(Math.max(0,delta-(offset-radius())),Math.hypot(x+offset-pos.x,y-pos.y));
      if (delta<dist) {near=id||step;dist=delta;}
    });
    if (tap&&near&&outside) openPlace(near);
    else if (tap&&near) select(near);
    else describe(near);
  }
  function resize() {
    const w=canvas.clientWidth,h=canvas.clientHeight;
    if (!w||!h||w===width&&h===height) return;
    const dpr=Math.min(window.devicePixelRatio||1,2);
    canvas.width=w*dpr;canvas.height=h*dpr;ctx.setTransform(dpr,0,0,dpr,0,0);
    width=w;height=h;min=Math.min(w/5120,h/3000);
    fit(mode);
  }
  bindTreeInput(canvas,{fit,zoom,hit,select:p=>hit(p,true),describe,pan(dx,dy,tap){
    if (!tap) {left+=dx;top+=dy;position();}
  }});
  root.onclick=e=>{
    const button=e.target.closest('button');
    if (!button) return;
    const {view,zoom:factor,go,group,place,layer:tab,master,masterStep,siege,vaultStep}=button.dataset;
    if (button.dataset.keys) {
      const filter=button.dataset.keys;
      root.querySelectorAll('[data-keys]').forEach(b=>b.setAttribute('aria-pressed',b===button));
      root.querySelectorAll('[data-key-group]').forEach(card=>card.hidden=filter!=='all'&&card.dataset.keyGroup!==filter);
      return;
    }
    if (tab||master) {
      layer(tab==='masters'?(route?.master?route.id:masterRoutes[0].id):master||tab);
      history.replaceState(history.state,'',outside?'#landmarks':route?'#'+route.id:location.pathname+location.search);
    }
    if (group||place) openPlace(place||places.find(p=>p.group.id===group)?.id,true);
    if (view) fit(view);
    if (factor) zoom(Number(factor));
    const step=go||siege||masterStep||vaultStep;
    if (step) select(Number(step),true);
    if (button===toggle) {
      toggle.setAttribute('aria-pressed',toggle.getAttribute('aria-pressed')!=='true');
      describe(null);schedule();
    }
  };
  resize();
  if (!embedded) select(1);
  const requested=places.find(p=>location.hash==='#place-'+p.id);
  const hash=location.hash.slice(1);
  layer(embedded||(routes.has(hash)?hash:requested||hash==='landmarks'?'places':'route'));
  if (requested&&outside) choosePlace(requested,true);
  const observer=new ResizeObserver(resize);
  observer.observe(canvas);
  document.addEventListener('guide-language',schedule);
  loadAtlas(guideImage('1.0','mapping/'+chapter.atlas+'.webp')).then(bitmap=>{
    if (disposed) return;
    if (!bitmap) {
      root.querySelector('.story-viewport').hidden=true;
      root.querySelector('.tree-framing').hidden=true;
      return;
    }
    image=bitmap;schedule();
  });
  return ()=>{
    disposed=true;observer.disconnect();cancelAnimationFrame(frame);
    disposeRewards?.();
    document.removeEventListener('guide-language',schedule);
  };
}
