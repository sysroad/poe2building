import { t, searchTerms } from './i18n.js';
import { guideImage } from './catalog.js';
import { icon } from './icons.js';
import { bindTreeInput, loadAtlas } from './tree.js';
import { atlasRoutes } from './atlas-routes.js';
import { plans, commonPlans, allocationOrder, pathCounts, totalForNode } from './mapping.js';

const treeName=key=>key==='core'?'공통':plans[key].title;
const colors={core:'#81d6ff',league:'#f5c872',free:'#91d8ae',next:'#ff7369'};
const kindName={free:'고유 지도 · 무료',start:'시작점',choice:'선택형',major:'주요',small:'소형'};
const text=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const normalize=s=>s.toLowerCase().replace(/\s+/g,'');
const viewPath=name=>guideImage('1.0','trees/atlas-'+name);

function treePanel(paths) {
  return `<div class="atlas-view tree">
    <div class="tree-header">
      <label class="tip-search">${icon('search',16)}<input type="search" aria-label="아틀라스 노드 검색" placeholder="노드명·효과 검색"></label>
      <div class="atlas-results" hidden></div>
      <div class="tree-framing">
        <button data-tool="all" title="Home">${icon('compass',15)}전체 보기</button>
        <button data-tool="core">공통</button>
        ${paths.slice(1).map(path=>`<button data-tool="${path}">${treeName(path)}</button>`).join('')}
        <button data-tool="fit" title="추천 경로 맞춤 (0)">경로 맞춤</button>
      </div>
    </div>
    <div class="viewport">
      <canvas tabindex="0" aria-label="전체 아틀라스. 방향키로 이동, 더하기와 빼기로 확대 축소, Home으로 전체 보기, 0으로 추천 경로 맞춤. 노드명과 효과는 검색할 수 있습니다."></canvas>
      <div class="tree-tools">
        <button data-tool="plus" aria-label="확대">+</button>
        <button data-tool="minus" aria-label="축소">−</button>
      </div>
      <div class="tooltip" hidden><strong></strong><div></div></div>
    </div>
    <div class="tree-legend"><span>공통</span><span class="atlas-allocated">전용</span>
      <span class="new-route">다음</span><span class="atlas-free">고유 지도</span><span class="unallocated">미배분</span>
      <small>클릭·터치로 상세 효과 확인</small>
    </div>
  </div>
  <div class="atlas-inspect" hidden></div>`;
}

function viewer(root,data,select,choices) {
  const $=s=>root.querySelector(s);
  const canvas=$('canvas'),ctx=canvas.getContext('2d'),tip=$('.tooltip');
  const nodes=Object.entries(data.nodes).map(([id,n])=>({id:Number(id),...n}));
  const byId=new Map(nodes.map(n=>[n.id,n]));
  const links=data.links.map(([a,b])=>[byId.get(a),byId.get(b)]);
  const bounds=ns=>{
    const xs=ns.map(n=>n.xy[0]),ys=ns.map(n=>n.xy[1]);
    return [Math.min(...xs),Math.max(...xs),Math.min(...ys),Math.max(...ys)];
  };
  const trees=[...new Set(nodes.map(n=>n.tree))].map(key=>{
    const [a,b,c]=bounds(nodes.filter(n=>n.tree===key));
    return {key,x:(a+b)/2,y:c};
  });
  let width,height,scale,left,top,minScale,frame,sheet,dead=false,framing='all';
  let paid,order,upcoming,hover;
  const x=n=>n.xy[0]*scale+left, y=n=>n.xy[1]*scale+top;
  const radius=n=>{
    const size={start:86,choice:77,major:66,free:60,small:46}[n.kind];
    return Math.min(n.kind==='small'?21:34,Math.max(n.kind==='small'?1.55:2.1,size*scale));
  };
  const stroke=n=>n.tree==='core'?colors.core:colors.league;
  const option=n=>n.options?.[choices[n.id]];
  function schedule() {
    if (!dead && !frame) frame=requestAnimationFrame(draw);
  }
  function draw() {
    frame=null;
    if (!width||!height) return;
    ctx.clearRect(0,0,width,height);
    for (const [a,b] of links) {
      const active=paid.has(a.id)&&paid.has(b.id);
      ctx.strokeStyle=active?stroke(a):'#495567';
      ctx.lineWidth=active?Math.max(1.7,Math.min(5,scale*25)):Math.max(.8,Math.min(3,scale*12));
      ctx.beginPath();ctx.moveTo(x(a),y(a));ctx.lineTo(x(b),y(b));ctx.stroke();
    }
    for (const tree of trees) {
      const tx=tree.x*scale+left,ty=tree.y*scale+top-Math.min(24,scale*340);
      if (ty<6||ty>height) continue;
      ctx.font='600 '+(scale<.035?10:width<460?11:14)+'px Pretendard,sans-serif';
      ctx.fillStyle=tree.key==='core'?colors.core:order.has(atlasRoutes[tree.key][0])?colors.league:'#c4cdd8';
      ctx.textAlign='center';ctx.textBaseline='middle';
      ctx.fillText(t(treeName(tree.key)),tx,ty);
    }
    for (const node of nodes) {
      const nx=x(node),ny=y(node),r=radius(node);
      if (nx<-r||ny<-r||nx>width+r||ny>height+r) continue;
      const selected=paid.has(node.id),next=upcoming.has(node.id),start=node.kind==='start';
      const color=next?colors.next:node.kind==='free'?colors.free:selected?stroke(node):start?'#c8c1af':'#748294';
      ctx.beginPath();ctx.arc(nx,ny,r,0,2*Math.PI);
      ctx.fillStyle=selected?'#244057':'#111822';ctx.fill();
      if (sheet&&!start&&r>=2) {
        const [ix,iy,w]=node.icon;
        ctx.save();ctx.clip();ctx.globalAlpha=selected||next||hover===node?1:.53;
        ctx.drawImage(sheet,ix,iy,w,w,nx-r,ny-r,r*2,r*2);
        ctx.restore();
      }
      ctx.strokeStyle=color;ctx.lineWidth=selected||next?Math.min(3,r*.35):Math.min(1.6,r*.2);ctx.stroke();
      if (start || next || hover===node) {
        ctx.beginPath();ctx.arc(nx,ny,r+(scale<.04?1.5:3),0,2*Math.PI);
        ctx.strokeStyle=hover===node?'#fff':color;ctx.lineWidth=1.6;ctx.stroke();
      }
      if (start || (r>=13 && order.has(node.id))) {
        const num=start?'◆':String(order.get(node.id));
        const font=Math.min(15,Math.round(r*.93));
        ctx.font='700 '+font+'px Pretendard,sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';
        ctx.strokeStyle='#07090c';ctx.lineWidth=3;ctx.strokeText(num,nx,ny);
        ctx.fillStyle=selected||start?'#fff':'#c2cbd5';ctx.fillText(num,nx,ny);
      }
    }
  }
  function meta(n) {
    const at=order.get(n.id);
    return [treeName(n.tree),kindName[n.kind],at?at+'점 · '+(paid.has(n.id)?'배분 완료':upcoming.has(n.id)?'다음':'예정'):''].filter(Boolean).join(' · ');
  }
  function describe(node) {
    hover=node;
    tip.hidden=!node;
    schedule();
    if (!node) return;
    tip.querySelector('strong').textContent=node.name+' · '+treeName(node.tree);
    tip.querySelector('div').textContent=[meta(node),option(node)?'추천  '+option(node):'',...(node.requirements||[]),...node.stats].filter(Boolean).join('\n');
    const gap=radius(node)+9;
    tip.style.left=Math.max(5,Math.min(width-tip.offsetWidth-5,x(node)+gap+tip.offsetWidth>width?x(node)-gap-tip.offsetWidth:x(node)+gap))+'px';
    tip.style.top=Math.max(5,Math.min(height-tip.offsetHeight-5,y(node)-tip.offsetHeight/2))+'px';
  }
  function hit(pos,tap=false) {
    let found=null,dist=Infinity;
    for (const n of nodes) {
      const d=Math.hypot(x(n)-pos.x,y(n)-pos.y);
      if (d<dist && d<=Math.max(radius(n)+3,tap?14:6)) { found=n;dist=d; }
    }
    if (hover!==found) describe(found);
    if (tap) select(found);
  }
  function setMode(mode) {
    framing=mode;
    root.querySelectorAll('.tree-framing button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.tool===mode));
  }
  function fit(mode='fit') {
    const subset=nodes.filter(n=>mode==='all'||(mode==='fit'?paid.has(n.id)||upcoming.has(n.id):n.tree===mode));
    const [l,r,t,b]=bounds(subset);
    const pad=mode==='all'?45:80;
    scale=Math.min(.38,(width-pad)/Math.max(1,r-l),(height-94)/Math.max(1,b-t));
    left=(width-(l+r)*scale)/2;top=(height-(t+b)*scale)/2+9;
    if (mode==='all') minScale=scale*.85;
    setMode(mode);
    describe(null);
  }
  function zoom(factor,px=width/2,py=height/2) {
    const next=Math.max(minScale,Math.min(scale*factor,.85));
    left=px+(left-px)*next/scale;top=py+(top-py)*next/scale;scale=next;
    setMode('');describe(null);
  }
  function focus(id) {
    const node=byId.get(id);
    scale=Math.max(.25,scale);left=width/2-node.xy[0]*scale;top=height/2-node.xy[1]*scale;
    setMode('');describe(node);select(node);
  }
  function resize() {
    const w=canvas.clientWidth,h=canvas.clientHeight;
    if (!w||!h||w===width&&h===height) return;
    width=w;height=h;
    const ratio=Math.min(window.devicePixelRatio||1,2);
    canvas.width=w*ratio;canvas.height=h*ratio;ctx.setTransform(ratio,0,0,ratio,0,0);
    const mode=framing;
    fit('all');
    if (mode && mode!=='all') fit(mode);
  }
  bindTreeInput(canvas,{zoom,fit,hit,describe,pan(dx,dy) {
    left+=dx;top+=dy;setMode('');schedule();
  }});
  const grid=$('.atlas-view');
  grid.onclick=e=>{
    const tool=e.target.closest('[data-tool]')?.dataset.tool;
    if (tool==='plus'||tool==='minus') zoom(tool==='plus'?1.5:1/1.5);
    else if (tool) fit(tool);
  };
  const input=$('.tip-search input'),results=$('.atlas-results');
  input.oninput=()=>{
    const query=normalize(input.value);
    results.hidden=!query;
    if (!query) return;
    const hits=nodes.filter(n=>normalize([n.name,...n.stats,...(n.options||[]),...(n.requirements||[])].flatMap(searchTerms).join(' ')).includes(query));
    results.innerHTML=hits.map(n=>`<button data-focus="${n.id}">${text(n.name)}<span>${treeName(n.tree)}</span></button>`).join('')||'<p>일치하는 노드가 없습니다.</p>';
  };
  input.onfocus=input.oninput;
  input.onkeydown=e=>{
    if (e.key==='Enter'||e.key==='ArrowDown') { e.preventDefault(); results.querySelector('button')?.focus(); }
    if (e.key==='Escape') results.hidden=true;
  };
  results.onclick=e=>{
    const button=e.target.closest('[data-focus]');
    if (button) { results.hidden=true; focus(Number(button.dataset.focus)); canvas.focus({preventScroll:true}); }
  };
  grid.onfocusout=e=>{if(!grid.contains(e.relatedTarget)||e.relatedTarget===canvas)results.hidden=true;};
  const observer=new ResizeObserver(resize);
  observer.observe(canvas);
  document.addEventListener('guide-language',schedule);
  loadAtlas(viewPath('icons.webp')).then(image=>{sheet=image;schedule();});
  return {
    update(allocations,next) {
      paid=new Set();upcoming=new Set();order=new Map();
      for (const [key,count] of allocations) {
        atlasRoutes[key].forEach((node,i)=>{
          order.set(node,i);
          if (i<=count) paid.add(node);
          if (key===next && i===count+1) upcoming.add(node);
        });
      }
      resize();
      if (framing==='fit') fit('fit');
      else describe(null);
    },
    focus,meta,option,
    destroy(){dead=true;observer.disconnect();document.removeEventListener('guide-language',schedule);cancelAnimationFrame(frame);}
  };
}

function panel(paths,limit,jumps) {
  const paired=paths.length>1;
  return `${jumps?`<div class="farm-jumps"><strong>추천 구간</strong>${jumps.map(n=>
    `<button type="button" data-total="${n}">${n}점</button>`).join('')}</div>`:''}
    <div class="atlas-total">
      <label for="atlas-points">전체 포인트 <output for="atlas-points"></output></label>
      <div class="total-control">
        <button type="button" data-adjust="-1" aria-label="전체 포인트 1점 줄이기">−</button>
        <input type="range" id="atlas-points" min="0" max="${limit}" step="1">
        <button type="button" data-adjust="1" aria-label="전체 포인트 1점 늘리기">+</button>
      </div>
    </div>
    ${paired?`<div class="atlas-sliders">
      ${paths.map(path=>`<div class="atlas-range" data-range="${path}">
        <label for="points-${path}">${path==='core'?'공통':treeName(path)+' 전용'} <span></span></label>
        <progress id="points-${path}" value="0" max="${atlasRoutes[path].length-1}"></progress>
      </div>`).join('')}
    </div>`:''}
    <div class="allocation-hint">
      <button class="next-node"></button>
      ${paired?'<small>공통과 전용 포인트는 따로 얻습니다. 각 트리에 실제로 보유한 만큼만 투자하세요.</small>':''}
    </div>
    <div class="atlas-layout">
      <div class="atlas-map">${treePanel(paths)}</div>
      <div class="atlas-order">
        <div class="order-controls">
          ${paired?paths.map(path=>`<button data-order="${path}">${treeName(path)}</button>`).join(''):'<strong>공통 추천 순서</strong>'}
          <button data-choices>선택 효과</button>
        </div>
        <div class="order-body"></div>
      </div>
    </div>`;
}

function planner(root,data,initial) {
  const $=s=>root.querySelector(s);
  let chart,id,total,paths,order,counts,next,key,selected,choices=false;
  let requested=initial.total;
  const nodeTotal=n=>totalForNode(id,key,n,order);
  function inspect(node) {
    const box=$('.atlas-inspect');
    selected=node;
    box.hidden=!node;
    if (!node) return;
    const recommended=chart.option(node);
    box.innerHTML=`<button data-dismiss aria-label="노드 설명 닫기">${icon('close',16)}</button>
      <small>${chart.meta(node)}</small><h4>${text(node.name)}</h4>
      ${node.requirements?`<p class="atlas-condition">${text(node.requirements.join(' · '))}</p>`:''}
      ${node.stats.map(s=>`<p>${text(s)}</p>`).join('')}
      ${node.options?`<ul>${node.options.map(s=>`<li class="${s===recommended?'recommended':''}">${s===recommended?'추천 · ':''}${text(s)}</li>`).join('')}</ul>`:''}`;
  }
  function entry(n) {
    const nodeId=atlasRoutes[key][n],node=data.nodes[nodeId];
    const effect=chart.option({...node,id:nodeId});
    return `<div class="order-entry" data-index="${n}">
      <button data-spend="${n}" title="전체 ${nodeTotal(n)}점으로 이동"><span>${n}</span>${text(node.name)}</button>
      <button data-locate="${nodeId}" aria-label="${text(node.name)} 위치 보기">${icon('target',15)}</button>
      ${node.requirements?`<small>${text(node.requirements.join(' · '))}</small>`:''}
      ${effect?`<p>${text(effect)}</p>`:''}
    </div>`;
  }
  function orderPanel() {
    const route=atlasRoutes[key], plan=plans[key], count=counts[key];
    root.querySelectorAll('[data-order]').forEach(el=>el.setAttribute('aria-pressed',el.dataset.order===key));
    $('[data-choices]').setAttribute('aria-pressed',choices);
    let start=0;
    const rows=plan.steps.map(([end,baseNote])=>{
      const why=key===initial.id?initial.stepNotes?.[end]??baseNote:baseNote;
      const begin=start+1;
      start=end;
      const list=route.slice(begin,end+1).map((_,i)=>begin+i).filter(n=>!choices||data.nodes[route[n]].options);
      if (!list.length) return '';
      const open=choices||count>=begin-1&&(count<end||end===route.length-1);
      return `<details ${open?'open':''}>
        <summary>${begin}–${end}점${icon('down',14)}</summary>
        ${choices?'':`<p>${why}</p>`}
        ${list.map(entry).join('')}
      </details>`;
    }).join('');
    const complete=choices && count===route.length-1;
    $('.order-body').scrollTop=0;
    $('.order-body').innerHTML=(complete?`<div class="last-step"><strong>최종 ${count}점</strong> ${text(plan.steps.at(-1)[1])}</div>`:'')+`<p>${choices?'노드마다 추천 효과 하나를 표시합니다. ‘선택 효과’를 다시 누르면 전체 순서가 보입니다.':'노드를 누르면 해당 노드까지 필요한 전체 포인트로 이동합니다. 잠긴 노드는 아래 조건을 충족한 뒤 찍으세요.'}</p>${rows}`;
    mark();
  }
  function mark() {
    const count=counts[key];
    root.querySelectorAll('.order-entry').forEach(el=>{
      const n=Number(el.dataset.index);
      el.classList.toggle('allocated',n<=count);
      el.classList.toggle('upcoming',key===next && n===count+1);
      el.firstElementChild.setAttribute('aria-pressed',n<=count);
    });
  }
  function syncLink() {
    if (initial.inline) return;
    const url=new URL(location.href);
    if (initial.paths) url.searchParams.delete('mapping');
    else url.searchParams.set('mapping',id);
    url.searchParams.set('total',total);
    url.searchParams.delete('points');
    url.searchParams.delete('common');
    if (url.href!==location.href) history.replaceState(history.state,'',url);
  }
  function update() {
    const paired=paths.length>1;
    const slider=$('#atlas-points');
    const limit=order.length;
    total=Math.min(limit,Math.max(0,requested));
    counts=pathCounts(order,total,paths);
    next=order[total];
    // Writing value while dragging can suppress the native change event.
    if (slider.valueAsNumber!==total) slider.value=total;
    $('.atlas-total output').textContent=total+' / '+limit+'점';
    slider.setAttribute('aria-valuetext',total+'점'+(paired?paths.map(p=>' · '+treeName(p)+' '+counts[p]+'점').join(''):''));
    for (const jump of root.querySelectorAll('[data-total]')) jump.setAttribute('aria-pressed',Number(jump.dataset.total)===total);
    $('[data-adjust="-1"]').disabled=total===0;
    $('[data-adjust="1"]').disabled=total===limit;
    const values=Object.entries(counts);
    chart.update(values,next);
    if (paired) for (const [path,n] of values) {
      const area=$(`[data-range="${path}"]`);
      const bar=area.querySelector('progress');
      bar.value=n;
      area.querySelector('span').textContent=n+' / '+bar.max+'점';
    }
    const hint=$('.next-node');
    if (next) {
      const n=counts[next]+1;
      const node=atlasRoutes[next][n];
      hint.dataset.locate=node;
      hint.innerHTML=`${icon('target',15)}다음 1점 · ${paired?treeName(next)+' ':''}${n}점 · ${text(data.nodes[node].name)}`;
    } else {
      delete hint.dataset.locate;
      hint.textContent='배분 완료 · 선택 효과 보기';
    }
    if (selected) inspect(selected);
  }
  function locate(index) {
    chart.focus(index);
    const canvas=$('canvas');
    const rect=canvas.getBoundingClientRect();
    if (rect.top<0||rect.bottom>innerHeight) canvas.scrollIntoView({block:'center'});
  }
  function open(plan,sync=true) {
    chart?.destroy();
    id=plan;
    selected=null;
    choices=false;
    paths=initial.paths??(commonPlans.includes(id)?[id]:['core',id]);
    order=initial.order??allocationOrder[id];
    root.innerHTML=panel(paths,order.length,initial.jumps);
    chart=viewer(root,data,inspect,initial.choices??plans[id].choices);
    update();
    key=initial.paths?id:next||id;
    orderPanel();
    if (sync) syncLink();
  }
  function move(value,follow=true) {
    requested=value;
    update();
    const target=follow?next||id:key;
    if (key!==target) {
      key=target;
      orderPanel();
    } else mark();
    if (follow && !choices) {
      const row=$('.order-entry.upcoming')||$('.order-body details:last-child .order-entry:last-child');
      if (!row) return;
      const panel=$('.order-body');
      for (const group of panel.querySelectorAll('details')) group.open=group.contains(row);
      const bounds=panel.getBoundingClientRect(),item=row.getBoundingClientRect();
      if (item.top<bounds.top||item.bottom>bounds.bottom)
        panel.scrollTop+=item.top-bounds.top-panel.clientHeight/2;
    }
  }
  root.oninput=e=>{
    if (e.target.id==='atlas-points') move(e.target.valueAsNumber);
  };
  root.onchange=e=>{
    if (e.target.id==='atlas-points') syncLink();
  };
  root.onclick=e=>{
    const button=e.target.closest('button');
    if (!button) return;
    const d=button.dataset;
    if (d.total) {
      move(Number(d.total));syncLink();
    } else if (d.adjust) {
      move(total+Number(d.adjust));syncLink();
    } else if (d.order) {
      key=d.order;orderPanel();
    } else if ('choices' in d) {
      choices=!choices;orderPanel();
    } else if (d.spend) {
      move(nodeTotal(Number(d.spend)),false);syncLink();
    } else if (d.locate) locate(Number(d.locate));
    else if (button.classList.contains('next-node')) {
      choices=true;key=id;orderPanel();
    } else if ('dismiss' in d) inspect(null);
  };
  open(initial.id,false);
  return {
    show(next) {if(next!==id) open(next);},
    destroy() {chart.destroy();}
  };
}

export function mountAtlas(root,initial) {
  const controller=new AbortController();
  let view,pending=initial.id;
  function load() {
    root.innerHTML='<p class="tree-loading">아틀라스를 불러오는 중입니다.</p>';
    fetch(viewPath('tree.json'),{signal:controller.signal}).then(r=>{
      if (!r.ok) throw new Error('Atlas HTTP '+r.status);
      return r.json();
    }).then(data=>{
      if (controller.signal.aborted) return;
      view=planner(root,data,initial);
      view.show(pending);
    }).catch(err=>{
      if (controller.signal.aborted) return;
      console.error(err);
      root.innerHTML='<p class="empty">아틀라스를 불러오지 못했습니다. <button>다시 시도</button></p>';
      root.querySelector('button').onclick=load;
    });
  }
  load();
  return {
    show(id){pending=id;view?.show(id);},
    destroy(){controller.abort();view?.destroy();}
  };
}
