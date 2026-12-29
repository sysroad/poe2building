import { icon } from './icons.js';
import { chargeResult, matchCombatTerm, rageAfter, tailwindStats } from './combat.js';
import { craftSprite, guideImage } from './catalog.js';
import { craftStages, craftingExample, picturePath, lightningExample, fireExample, alteredFleshExample, beidatExample } from './tips.js';

export const pictureUrl=(version,id)=>guideImage(version,picturePath(id));

// Schematics are explanatory UI, kept independent of any console button layout.
const diagrams={
  weaponPoints:{
    title:'공통 4점 + 무기별 2점 = 총 6점',
    caption:'하늘색 4점은 두 세트에서 모두 적용됩니다. 나머지 2점은 무기 Ⅰ을 들면 노란색, 무기 Ⅱ를 들면 초록색 경로로 적용됩니다.',
    art:`<svg viewBox="0 0 480 178" aria-hidden="true" font-size="20" font-weight="600">
      <g fill="var(--path-common)">
        <text x="100" y="53">공통 4점</text>
        <path d="M31 89H169" stroke="var(--path-common)" stroke-width="4"/>
        ${[31,77,123].map(x=>`<circle cx="${x}" cy="89" r="10"/>`).join('')}
      </g>
      ${['Ⅰ','Ⅱ'].map((label,i)=>`
        <g transform="translate(0 ${i?137:41})" fill="var(--path-${i+1})">
          <path d="M169 ${i?-48:48}L227 0H279" stroke="var(--path-${i+1})" stroke-width="4" fill="none"/>
          <circle cx="227" r="10"/><circle cx="279" r="10"/>
          <text x="382" y="7">무기 ${label} 전용 2점</text>
        </g>`).join('')}
      <circle cx="169" cy="89" r="10" fill="var(--path-common)"/>
    </svg>`
  },
  weaponSets:{
    title:'체크 상태에 따른 무기 세트 전환',
    caption:'양쪽을 체크하면 현재 세트를 우선 사용합니다. Ⅰ 또는 Ⅱ만 체크하면 그 스킬을 쓸 때 선택한 세트로 자동 전환됩니다.',
    art:`<svg viewBox="0 0 480 240" aria-hidden="true" font-size="22" font-weight="600">
      <path d="M16 50H464M16 112H464M16 174H464M216 8V234" stroke="#36404e"/>
      <text x="340" y="33" fill="#e8ecf2">스킬 사용 시</text>
      ${['#ffdc73','#70e6a2'].map((color,i)=>`
        <g transform="translate(${66+i*100} 0)">
          <text y="33" fill="${color}">무기 ${i?'Ⅱ':'Ⅰ'}</text>
          ${[81,143,205].map((y,row)=>{
            const checked=row===0||row===i+1;
            return `<g transform="translate(0 ${y})" stroke="${checked?color:'#617082'}">
              <circle r="19" stroke-width="2" fill="${checked?color:'#0c1016'}" fill-opacity="${checked?0.13:1}"/>
              ${checked?'<path d="M-9 0l6 6L10-7" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" fill="none"/>':''}
            </g>`;
          }).join('')}
        </g>`).join('')}
      <text x="340" y="89" fill="#e8ecf2">현재 세트 우선</text>
      <text x="340" y="151" fill="#ffdc73">Ⅰ로 자동 전환</text>
      <text x="340" y="213" fill="#70e6a2">Ⅱ로 자동 전환</text>
    </svg>`
  },
  targeting:{
    title:'보스가 적을 소환했을 때의 조준 예시',
    caption:'왕관은 보스, 작은 원은 주변 적입니다. 동적에서는 가까운 적으로 조준이 바뀔 수 있고, 집중 사격에서는 선택한 보스를 계속 조준할 수 있습니다.',
    art:`<svg viewBox="0 0 480 210" aria-hidden="true">
      <path d="M240 14V198" stroke="#36404e"/>
      ${[
        ['동적','주변 적으로 전환','#9cdafb',65,102,18],
        ['집중 사격','보스 조준 유지','#e3bf7c',162,78,28]
      ].map(([mode,hint,color,x,y,r],i)=>`
        <g transform="translate(${i*240} 0)">
          <text x="120" y="30" font-size="21" font-weight="700" fill="${color}">${mode}</text>
          <path d="M120 156L${x} ${y}" stroke="${color}" stroke-width="2" stroke-dasharray="5 4"/>
          <g fill="#743b40" stroke="#f19b91" stroke-width="2">
            <circle cx="65" cy="102" r="9"/><circle cx="101" cy="63" r="9"/><circle cx="185" cy="129" r="9"/>
            <path d="M143 68l11 8 8-14 8 14 11-8-5 21h-28zM148 94h28"/>
          </g>
          <g transform="translate(${x} ${y})" stroke="${color}" stroke-width="2.5" fill="none">
            <circle r="${r}"/>
            <path d="M0 -${r+6}v10M0 ${r+6}v-10M-${r+6} 0h10M${r+6} 0h-10"/>
          </g>
          <path transform="translate(120 156) rotate(${i?28:-46})" d="M0-14 11 10 0 6-11 10Z" fill="#e8ecf2"/>
          <text x="120" y="196" font-size="18" fill="#e8ecf2">${hint}</text>
        </g>`).join('')}
    </svg>`
  },
  controller:{
    title:'스틱 조작 예시',
    caption:'왼쪽 스틱으로 이동하고 오른쪽 스틱으로 조준합니다. 집중 사격 중에는 오른쪽 스틱을 다른 적 쪽으로 기울여 대상을 바꿉니다.',
    art:`<svg viewBox="0 0 480 196" aria-hidden="true">
      <g stroke="#737f90" stroke-width="2">
        <path fill="#1d2431" d="M154 42Q171 21 206 34H274Q309 21 326 42C345 65 369 154 344 163Q320 173 293 121H187Q160 173 136 163C111 154 135 65 154 42Z"/>
        <rect x="209" y="43" width="62" height="34" rx="7" fill="#10151e"/>
        <path d="M166 50h12v12h12v12h-12v12h-12V74h-12V62h12z" fill="#0e131b"/>
        <g fill="#121925"><circle cx="308" cy="52" r="6"/><circle cx="308" cy="83" r="6"/><circle cx="292" cy="68" r="6"/><circle cx="324" cy="68" r="6"/></g>
      </g>
      ${[['#9cdafb',201,66,'왼쪽 스틱','이동'],['#e3bf7c',279,414,'오른쪽 스틱','조준·변경']].map(([ink,x,label,a,b])=>
        `<g stroke="${ink}" stroke-width="2" fill="#0c1016">
          <circle cx="${x}" cy="105" r="20"/><circle cx="${x}" cy="105" r="13" fill="${ink}" fill-opacity=".22"/>
          <path d="M${label} 96v17L${x} 105" fill="none"/><circle cx="${x}" cy="105" r="3" fill="${ink}"/>
          <text x="${label}" y="59" stroke="none" fill="#c2c8d0" font-size="18">${a}</text>
          <text x="${label}" y="86" stroke="none" fill="${ink}" font-weight="700" font-size="22">${b}</text>
        </g>`).join('')}
    </svg>`
  },
  formation:{
    title:'병력 배치 예시',
    caption:'전열이 적을 붙잡는 동안 측면으로 돌아 후방의 강한 적을 먼저 노립니다.',
    art:`<svg viewBox="0 0 480 204" aria-hidden="true">
      ${[['적 후방','#f19b91',32,3],['적 전열','#f19b91',75,5],['아군 전열','#9cdafb',129,5],['원거리','#9cdafb',172,3]].map(([a,color,y,n])=>
        `<g fill="${color}"><text x="77" y="${y+6}" font-size="18">${a}</text>
         ${Array.from({length:n},(_,i)=>`<rect x="${223+(i-(n-1)/2)*42}" y="${y-12}" width="24" height="24" rx="4" fill-opacity=".22" stroke="${color}" stroke-width="2"/>`).join('')}</g>`).join('')}
      <path d="M24 102H340" stroke="#526070" stroke-dasharray="6 5"/>
      <path d="M346 171C426 128 409 24 310 32m15 -11 -15 11 15 10" fill="none" stroke="#e3bf7c" stroke-width="3"/>
      <circle cx="346" cy="171" r="9" fill="#e3bf7c"/><text x="402" y="178" fill="#e3bf7c" font-size="18">나</text>
    </svg>`
  }
};

function conversionPanel(root) {
  root.innerHTML=`<div class="demo-choices" role="group" aria-label="번개 화살의 피해 구간">
      <button data-part="arrow">첫 화살 · 80% 전환</button><button data-part="beam">광선 · 100% 전환</button>
    </div>
    <div class="demo-choices" role="group" aria-label="패시브의 피해 증가 효과">
      <button data-bonus="none">기본</button><button data-bonus="physical">물리 +50%</button>
      <button data-bonus="lightning">번개 +50%</button>
    </div>
    <div class="demo-meter" aria-hidden="true"><i class="physical"></i><i class="lightning"></i></div>
    <output class="demo-readout"></output>`;
  let beam=false,bonus='none';
  const parts=root.querySelectorAll('[data-part]'),bonuses=root.querySelectorAll('[data-bonus]');
  function update() {
    parts.forEach(b=>b.setAttribute('aria-pressed',(b.dataset.part==='beam')===beam));
    bonuses.forEach(b=>b.setAttribute('aria-pressed',b.dataset.bonus===bonus));
    const {physical,lightning,total}=lightningExample(beam,bonus);
    root.querySelector('.physical').style.width=physical/150*100+'%';
    root.querySelector('.lightning').style.width=lightning/150*100+'%';
    root.querySelector('output').innerHTML=`<span>물리 ${physical}</span> + <span>번개 ${lightning}</span><strong>합계 ${total}</strong>`;
  }
  parts.forEach(b=>b.onclick=()=>{beam=b.dataset.part==='beam';update();});
  bonuses.forEach(b=>b.onclick=()=>{bonus=b.dataset.bonus;update();});
  update();
}

function resistancePanel(root) {
  root.innerHTML=`<label for="fire-resistance">화염 저항 <strong></strong></label>
    <input id="fire-resistance" type="range" min="0" max="75" step="1" value="50">
    <div class="demo-choices" role="group" aria-label="화염 저항 예시">
      ${[0,25,50,75].map(n=>`<button data-resistance="${n}">${n}%</button>`).join('')}
    </div>
    <div class="demo-meter" aria-hidden="true"><i class="taken"></i><i class="prevented"></i></div>
    <output class="demo-readout" for="fire-resistance"></output>`;
  const input=root.querySelector('input');
  const buttons=root.querySelectorAll('[data-resistance]');
  function update() {
    const value=input.valueAsNumber;
    const {taken,prevented}=fireExample(value);
    input.setAttribute('aria-valuetext',value+'%');
    root.querySelector('label strong').textContent=value+'%';
    buttons.forEach(b=>b.setAttribute('aria-pressed',b.dataset.resistance===input.value));
    root.querySelector('.taken').style.width=100-value+'%';
    root.querySelector('.prevented').style.width=value+'%';
    root.querySelector('output').innerHTML=`<strong>받는 피해 ${taken.toLocaleString('ko-KR')}</strong><span>줄어든 피해 ${prevented}</span>`;
  }
  input.oninput=update;
  buttons.forEach(b=>b.onclick=()=>{input.value=b.dataset.resistance;update();});
  update();
}

function damageShiftPanel(root) {
  root.innerHTML=`<label for="shift-resistance">화염 저항 <strong></strong></label>
    <input id="shift-resistance" type="range" min="0" max="75" value="75" step="1">
    <div class="demo-choices" role="group" aria-label="화염 저항 예시">
      ${[25,50,75].map(n=>`<button data-fire="${n}">${n}%</button>`).join('')}
    </div>
    <div class="demo-readout"><span>전환 전 · 냉기 500</span><strong>합계 500</strong></div>
    <div class="demo-meter" aria-hidden="true"><i class="prevented"></i></div>
    <output for="shift-resistance">
      <span class="demo-readout"><span></span><strong></strong></span>
      <span class="demo-meter" aria-hidden="true"><i class="prevented"></i><i class="taken"></i></span>
      <span class="shift-result"></span>
    </output>`;
  const input=root.querySelector('input');
  const buttons=root.querySelectorAll('[data-fire]');
  function update() {
    const {cold,fire,taken,saved}=alteredFleshExample(input.valueAsNumber);
    input.setAttribute('aria-valuetext',input.value+'%');
    root.querySelector('label strong').textContent=input.value+'%';
    buttons.forEach(b=>b.setAttribute('aria-pressed',b.dataset.fire===input.value));
    root.querySelector('output .demo-readout span').textContent=`전환 후 · 냉기 ${cold} + 화염 ${fire}`;
    root.querySelector('output strong').textContent='합계 '+taken;
    root.querySelector('.taken').style.width=fire/10+'%';
    const result=root.querySelector('.shift-result');
    result.textContent=saved===0?'받는 피해 동일':`받는 피해 ${Math.abs(saved)} ${saved>0?'감소':'증가'}`;
    result.classList.toggle('worse',saved<0);
  }
  input.oninput=update;
  buttons.forEach(b=>b.onclick=()=>{input.value=b.dataset.fire;update();});
  update();
}

function reservationPanel(root) {
  root.innerHTML=`<label for="max-life">최대 생명력 <strong></strong></label>
    <input id="max-life" type="range" min="1000" max="6000" step="200" value="3000">
    <div class="demo-choices" role="group" aria-label="사용할 전직 패시브">
      <button aria-pressed="true">베이다트의 의지</button>
      <button aria-pressed="true">베이다트의 손</button>
    </div>
    <div class="demo-meter" aria-hidden="true"><i class="taken"></i></div>
    <output for="max-life">
      <span class="demo-readout"><span></span><strong></strong></span>
      <span class="life-threshold"></span>
      <span class="life-bonus"></span>
    </output>`;
  const input=root.querySelector('input');
  const [will,hand]=root.querySelectorAll('button');
  const enabled=button=>button.getAttribute('aria-pressed')==='true';
  function update() {
    const max=input.valueAsNumber;
    const {reserved,life,threshold,low,spirit,shield}=beidatExample(max,enabled(will),enabled(hand));
    const format=n=>n.toLocaleString('ko-KR');
    input.setAttribute('aria-valuetext',format(max));
    root.querySelector('label strong').textContent=format(max);
    root.querySelector('.taken').style.width=100-reserved+'%';
    root.querySelector('.demo-readout span').textContent=`남은 생명력 ${format(life)} (${100-reserved}%)`;
    root.querySelector('output strong').textContent=low?'로우라이프':'로우라이프 아님';
    root.querySelector('output strong').classList.toggle('active',low);
    root.querySelector('.life-threshold').textContent=`점유 ${reserved}% · 35% 기준선 ${format(threshold)}`;
    root.querySelector('.life-bonus').textContent=`정신력 +${spirit} · 최대 보호막 +${shield}`;
  }
  input.oninput=update;
  for (const button of [will,hand]) {
    button.onclick=()=>{button.setAttribute('aria-pressed',!enabled(button));update();};
  }
  update();
}

function craftComparison(root,version,{name,icon:baseIcon,stages}) {
  root.innerHTML=`<div class="craft-bases" role="group" aria-label="장비 제작 단계">
    ${stages.map(stage=>`<button type="button">${stage.label}</button>`).join('')}
    </div><div class="craft-result" aria-live="polite"></div>
    <a class="out" href="?version=${version}&amp;craft=1&amp;example=boots&amp;finish=1">희귀 장화 예제로 시작하기 ${icon('right',14)}</a>`;
  const buttons=root.querySelectorAll('button');
  const result=root.querySelector('.craft-result');
  function select(index) {
    const stage=stages[index],previous=stages[index-1];
    buttons.forEach((button,i)=>button.setAttribute('aria-pressed',i===index));
    const group=(key,label)=>`<div class="craft-affix"><strong>${label}</strong>
      ${stage[key].map((line,i)=>previous && line!==previous[key][i] ?
        `<span class="craft-changed">${icon('right',14)}${line}</span>`:`<span>${line}</span>`).join('')}</div>`;
    result.innerHTML=`<div class="craft-item">${craftSprite(version,baseIcon)}<strong>${name}</strong>
      ${stage.extra?`<small class="craft-changed">${stage.extra}</small>`:''}</div>
      ${group('prefixes','접두어')}${group('suffixes','접미어')}
      <p>${icon('info',16)}${stage.hint}</p>`;
  }
  buttons.forEach((button,index)=>button.onclick=()=>select(index));
  select(0);
}

function craftPanel(root,version,examples) {
  root.innerHTML=`<div class="craft-bases" role="group" aria-label="제작할 장비">
    ${examples.map(item=>`<button>${item.slot}</button>`).join('')}
    </div><div class="craft-buttons" role="group" aria-label="장비 제작 단계">
    ${craftStages.map(({icon,label})=>`<button><img src="${pictureUrl(version,icon??examples[0].icon)}" alt="">${label}</button>`).join('')}
    </div><div class="craft-result" aria-live="polite"></div>`;
  const bases=root.querySelectorAll('.craft-bases button');
  const stages=root.querySelectorAll('.craft-buttons button');
  let item=examples[0],stage=2;
  function render() {
    bases.forEach((b,j)=>b.setAttribute('aria-pressed',item===examples[j]));
    stages.forEach((b,j)=>b.setAttribute('aria-pressed',stage===j));
    const image=pictureUrl(version,item.icon);
    stages[0].querySelector('img').src=image;
    const {rarity,capacity,hint,prefixes,suffixes}=craftingExample(item,stage);
    const group=(label,values)=>`<div class="craft-affix"><strong>${label} <b>${values.length} / ${capacity}</b></strong>
      ${Array.from({length:capacity},(_,j)=>values[j]?`<span>${values[j]}</span>`:'<span class="craft-empty">빈자리</span>').join('')||'<span class="craft-empty">마법부터 사용</span>'}</div>`;
    root.querySelector('.craft-result').innerHTML=`<div class="craft-item">
      <img src="${image}" alt=""><strong>${rarity} ${item.name}</strong><small>아이템 레벨 18</small></div>
      ${group('접두어',prefixes)}${group('접미어',suffixes)}
      <p>${icon('info',16)}${hint}</p>`;
  }
  bases.forEach((b,i)=>b.onclick=()=>{item=examples[i];render()});
  stages.forEach((b,i)=>b.onclick=()=>{stage=i;render()});
  render();
}

export function showPicture(dialog,header,pictures,index,version,large,heading='참고 이미지') {
  const multiple=pictures.length>1;
  dialog.innerHTML=header(heading)+`<div class="tip-view${large?' tip-example-view':''}" aria-live="polite"></div>
    ${multiple?`<div class="tip-pager"><button aria-label="이전 이미지">${icon('right',16)}이전</button>
      <span></span><button aria-label="다음 이미지">다음${icon('right',16)}</button></div>`:''}`;
  function change(by) {
    index=(index+by+pictures.length)%pictures.length;
    const [key,title,text,art]=pictures[index];
    const body=art||`<img src="${pictureUrl(version,key)}" alt="${title}">`;
    dialog.querySelector('.tip-view').innerHTML=`${body}<h3>${title}</h3><p>${text}</p>`;
    if (multiple) dialog.querySelector('.tip-pager span').textContent=`${index+1} / ${pictures.length}`;
  }
  const onKey=e=>{
    if (!['ArrowLeft','ArrowRight'].includes(e.key)) return;
    e.preventDefault();
    change(e.key==='ArrowLeft'?-1:1);
  };
  if (multiple) {
    const [prev,next]=dialog.querySelectorAll('.tip-pager button');
    prev.onclick=()=>change(-1);
    next.onclick=()=>change(1);
    dialog.addEventListener('keydown',onKey);
    dialog.addEventListener('close',()=>dialog.removeEventListener('keydown',onKey),{once:true});
  }
  change(0);
  dialog.showModal();
}

function termsPanel(root,{terms}) {
  const groups=['전체',...new Set(terms.map(t=>t.group))];
  root.innerHTML=`<div class="term-controls">
    <label class="tip-search">${icon('search',18)}<input type="search" aria-label="전투 용어 검색" placeholder="순풍, 냉기 주입, Rage…" autocomplete="off"></label>
    <div class="site-filters" role="group" aria-label="용어 분류">${groups.map(group=>`<button>${group}</button>`).join('')}</div>
    <div class="term-count"><span role="status"></span><button hidden>초기화</button></div>
  </div><dl class="term-list"></dl>`;
  const search=root.querySelector('input');
  const tabs=root.querySelectorAll('.site-filters button');
  const reset=root.querySelector('.term-count button');
  const list=root.querySelector('dl');
  const params=new URLSearchParams(location.search);
  let filter=Math.max(0,groups.indexOf(params.get('termGroup')));
  // Only the static guide entries enter the HTML below. The query is never markup.
  const rows=terms.map(term=>{
    const entry=document.createElement('div');
    entry.innerHTML=`<dt>${term.name}<small lang="en">${term.english}</small></dt><dd>${term.description}</dd>`;
    list.append(entry);
    return {term,entry};
  });
  function update(){
    const query=search.value.trim();
    let count=0;
    tabs.forEach((tab,index)=>tab.setAttribute('aria-pressed',filter===index));
    for(const {term,entry} of rows){
      entry.hidden=(filter!==0 && term.group!==groups[filter]) || !matchCombatTerm(term,query);
      if(!entry.hidden) count++;
    }
    list.hidden=count===0;
    root.querySelector('[role=status]').textContent=count?`${count}개 용어`:'일치하는 용어가 없습니다.';
    reset.hidden=!query && filter===0;
  }
  tabs.forEach((tab,index)=>tab.onclick=()=>{filter=index;update();});
  reset.onclick=()=>{filter=0;search.value='';update();search.focus();};
  search.value=params.get('term')||'';
  search.oninput=update;
  update();
}

function tailwindPanel(root) {
  root.innerHTML=`<div class="demo-readout"><span>순풍</span><strong></strong></div>
    <div class="stack-meter" aria-hidden="true">${'<i></i>'.repeat(10)}</div>
    <div class="demo-choices"><button>스킬 사용 +1</button><button>10중첩</button><button>피격</button></div>
    <output class="stack-stats"></output>`;
  const [use,full,hit]=root.querySelectorAll('button');
  function show(stacks) {
    const {movement,speed,evasion,prevented}=tailwindStats(stacks);
    root.querySelector('strong').textContent=stacks+' / 10중첩';
    root.querySelectorAll('.stack-meter i').forEach((dot,i)=>dot.classList.toggle('filled',i<stacks));
    root.querySelector('output').innerHTML=[
      ['이동 속도',movement],['스킬 속도',speed],['회피 수치',evasion],['튕겨낸 명중 피해 예방',prevented]
    ].map(([title,n])=>`<span>${title}<b>+${n}%</b></span>`).join('');
    use.onclick=()=>show(Math.min(10,stacks+1));
  }
  full.onclick=()=>show(10);
  hit.onclick=()=>show(0);
  show(1);
}

function chargesPanel(root,topic,version) {
  const {pictures}=topic.sections[root.dataset.art];
  const kinds=['격분','인내','권능'];
  const notes=[
    '동결 등으로 얻은 격분 충전을 연발 사격에 씁니다. 반복 횟수와 실제 피해 배율은 다릅니다.',
    '방금 함성을 썼다고 가정합니다. 기본 대기시간은 8초입니다. 인내 충전은 이 대기시간을 무시할 때 씁니다.',
    '육척봉으로 지면을 내려찍고 소모한 권능 충전 하나당 번개 투사체 3개를 추가합니다.'
  ];
  root.innerHTML=`<div class="demo-choices" role="group" aria-label="충전 종류">
    ${kinds.map(k=>`<button>${k} 충전</button>`).join('')}
    </div>
    <div class="charge-pair"></div>
    <div class="demo-choices" role="group" aria-label="보유 충전">
      ${[0,1,2,3].map(n=>`<button>${n}개</button>`).join('')}
    </div>
    <output class="charge-output"></output>`;
  const [types,counts]=root.querySelectorAll('.demo-choices');
  let kind=0,count=1;
  function update(){
    root.dataset.charge=kind;
    const type=kinds[kind];
    const base=chargeResult(type,0);
    const result=chargeResult(type,count);
    root.querySelector('output').innerHTML=`<span>0개일 때 · ${base}</span>
      <strong>${type} ${count}개 · ${result}</strong>
      <small>${notes[kind]}</small>`;
    [...types.children].forEach((b,i)=>b.setAttribute('aria-pressed',i===kind));
    [...counts.children].forEach((b,i)=>b.setAttribute('aria-pressed',i===count));
  }
  function select(index){
    kind=index;
    root.querySelector('.charge-pair').innerHTML=pictures.slice(index*2,index*2+2).map(([id,name,hint],i)=>
      `<div><small>${i?'소모':'획득'}</small><img src="${pictureUrl(version,id)}" alt=""><b>${name}</b><span>${hint}</span></div>`
    ).join(icon('right',20));
    update();
  }
  [...types.children].forEach((b,i)=>b.onclick=()=>select(i));
  [...counts.children].forEach((b,i)=>b.onclick=()=>{count=i;update();});
  select(0);
}

function ragePanel(root) {
  root.innerHTML=`<label for="rage-time">마지막 획득 후 <strong></strong></label>
    <input type="range" min="0" max="10" step="1" value="0" id="rage-time">
    <div class="demo-choices" role="group" aria-label="격노 경과 시간">
      ${[0,4,6,10].map(n=>`<button data-seconds="${n}">${n}초</button>`).join('')}
    </div>
    <div class="demo-meter" aria-hidden="true"><i class="taken"></i></div>
    <output for="rage-time" class="demo-readout"></output>`;
  const input=root.querySelector('input');
  const buttons=root.querySelectorAll('[data-seconds]');
  function update(){
    const seconds=input.valueAsNumber;
    const rage=rageAfter(30,seconds);
    input.setAttribute('aria-valuetext',seconds+'초');
    root.querySelector('strong').textContent=seconds+'초';
    buttons.forEach(b=>b.setAttribute('aria-pressed',b.dataset.seconds===input.value));
    root.querySelector('.taken').style.width=rage/30*100+'%';
    root.querySelector('output').innerHTML=`<span>격노 ${rage} / 30</span><strong>공격 피해 ${100+rage}</strong>`;
  }
  input.oninput=update;
  buttons.forEach(b=>b.onclick=()=>{input.value=b.dataset.seconds;update();});
  update();
}

const combatPanels={terms:termsPanel,tailwind:tailwindPanel,charges:chargesPanel,rage:ragePanel,
  conversion:conversionPanel,resistance:resistancePanel,damageShift:damageShiftPanel,lifeReservation:reservationPanel};

export function mountTipArt(article,topic,version,dialog,header) {
  for (const root of article.querySelectorAll('[data-art]')) {
    const {pictures,diagram,examples,comparison,screenshots,gallery}=topic.sections[root.dataset.art];
    if (Object.hasOwn(combatPanels,diagram)) {
      root.className='combat-demo '+diagram;
      combatPanels[diagram](root,topic,version);
      continue;
    }
    if (diagram==='craft-comparison') {
      root.className='craft-panel';
      craftComparison(root,version,comparison);
      continue;
    }
    if (diagram==='crafting') {
      root.className='craft-panel';
      craftPanel(root,version,examples);
      continue;
    }
    const data=diagrams[diagram];
    const images=[...(pictures||[])];
    if (data) images.push([diagram,data.title,data.caption,data.art]);
    root.className=diagram?'tip-diagram':'tip-pictures';
    if (diagram && pictures) root.classList.add('tip-examples');
    if (screenshots) root.classList.add('tip-screenshots');
    if (gallery) root.classList.add('tip-gallery');
    root.innerHTML=images.map(([id,label,hint,art])=>{
      const image=art||`<img loading="lazy" decoding="async" src="${pictureUrl(version,id)}" alt="">`;
      const frame=gallery&&topic.parent==='core-content'?`<span data-frame="${id}">${image}</span>`:image;
      return `<button aria-haspopup="dialog" aria-label="${label} · ${hint} 확대">
        ${frame}<strong>${label}</strong>${art?'':`<small>${hint}</small>`}${icon('expand',14)}</button>`;
    }).join('');
    root.querySelectorAll('button').forEach((button,i)=>{
      button.onclick=()=>showPicture(dialog,header,images,i,version,diagram||screenshots);
    });
  }
}
