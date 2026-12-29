import { searchTerms } from './i18n.js';
import { methods, outcomes, statLine, isFractured, finishGrades, forgeMarks, forgeOptions, forgeOutcome, speedRolls } from './finish-plan.js';
import { currency, sides } from './craft-plan.js';
import { maxSteps } from './craft-saves.js';
import { icon } from './icons.js';

const hints={
  hysteria:'좌측 결정화의 징조를 먼저 켜세요. 발작의 에센스는 접미어를 유지하고 무작위 접두어를 이동 속도 30%로 교체합니다. 사라진다고 가정할 줄을 고르세요. 표시는 균등 확률 가정입니다.',
  reforge:'남길 줄은 유지하세요. 바꿀 줄마다 재료를 사용하고 바릭에게서 한 번에 재련합니다. 새 속성은 무작위로 정해져 분열됩니다. 결과 선택은 시뮬레이션용입니다.',
  initial:'첫 마법 속성이 정해지지 않았습니다. 실제로 붙은 한 줄을 골라야 다음 가공을 계산할 수 있습니다.',
  anoint:'원하는 주요 패시브를 고르세요. 액체 감정을 표시된 순서대로 사용합니다. 새 주입은 이전 주입을 대체합니다.',
  catalyst:'현재 명시 속성에 영향을 주는 기폭제만 표시합니다. 최대 퀄리티 기준 근삿값이며 종류를 바꾸면 이전 효과는 사라집니다.',
  quality:'일반 장비의 기본 수치를 기준으로 최대 퀄리티까지 올린 결과입니다.',
  rune:'홈이 없다면 숙련공의 오브로 먼저 만드세요. 일반 홈 한도 안에서 장착할 룬을 선택하세요.',
  vaal:'타락하면 이 경로의 가공은 종료됩니다. 확률은 결과 유형별 추정치이며 개별 효과의 확률은 알려져 있지 않습니다.',
  fracture:'고정할 수 있는 속성 중 한 줄이 무작위로 선택됩니다. 같은 확률로 가정한 값입니다.',
  annul:'고정되지 않은 속성 중 한 줄이 무작위로 사라집니다. 같은 확률로 가정한 값입니다.'
};
export const percentage=p=>p==null?'가중치 부족':p===0?'0%':p<.0001?'<0.01%':p<1 && p>=.99995?'>99.99%':Number((p*100).toFixed(2))+'%';
export function orbButtons(choices,selected,compare=false) {
  const names=['일반 오브','상위 오브','완벽한 오브'];
  return `<div class="cs-orbs" role="group" aria-label="오브 등급">${choices.map(({id,reason,minimum,probability},i)=>{
    const floor=minimum?'최소 속성 레벨 '+minimum:'레벨 제한 없음';
    const detail=reason==='레벨 부족'?'Lv. '+minimum+' 필요':reason || (compare?percentage(probability):floor);
    return `<button type="button" data-grade="${i}" aria-pressed="${id===selected}" ${reason?'disabled':''}
      title="${currency[id].name} · ${floor}"><span>${names[i]}</span><b>${detail}</b></button>`;
  }).join('')}</div>`;
}
const recipe=o=>o.recipe?`<small>${o.recipe.join(' → ')}</small>`:'';
// Stage every mark locally. Only a validated bench operation changes the
// item or its history, so undo never leaves a partially fractured batch.
function renderBench(root,item,commit) {
  const batch=item.goals.map(()=>({}));
  const options=(rows,value)=>rows.map(([id,label])=>
    `<option value="${id}" ${id===value?'selected':''}>${label}</option>`).join('');
  function draw(focus) {
    const single=batch.filter(b=>b.mark).length===1;
    const fields=item.goals.map((goal,i)=>{
      const entry=batch[i],name=statLine(goal,item);
      const marks=forgeMarks(item,goal).filter(m=>m.id!=='b'||!batch.some((b,j)=>j!==i && b.mark==='b'));
      const choices=marks.map(m=>[m.id,m.material+' · '+m.name+(m.minimum?' · Lv. '+m.minimum+'+':'')]);
      const rows=forgeOptions(item,batch,i);
      const chosen=rows.find(o=>o.id===entry.id);
      if (!chosen) {delete entry.id;delete entry.rolls;}
      const results=rows.map(o=>[o.id,statLine(o.goal,item)+(single && o.probability!=null?' · ≈ '+percentage(o.probability):'')]);
      const ranges=chosen?.goal.mod.tiers[chosen.goal.tier-1][1]||[];
      const inputs=ranges.map(([lo,hi],n)=>lo===hi?'':`<label>${lo}–${hi}
        <input type="number" data-roll="${n}" min="${lo}" max="${hi}" step="any" placeholder="자동" value="${entry.rolls?.[n]??''}"></label>`).join('');
      return `<div class="cs-forge-line side-${goal.mod.side}${entry.mark?' marked':''}" data-slot="${i}">
        <label><strong>${sides[goal.mod.side]}</strong> ${name}
          <select data-mark>${options([['','유지'],...choices],entry.mark)}</select></label>
        ${entry.mark?`<label>재련 결과 가정
          <select data-result>${options([['','결과 선택'],...results],entry.id)}</select></label>
          ${inputs?`<div class="cs-forge-values"><span>수치 지정 · 선택</span>${inputs}</div>`:''}`:''}
      </div>`;
    });
    root.innerHTML=fields.join('')+`<div class="cs-hint" aria-live="polite"></div>
      <div class="cs-actions cs-continue"><button class="cs-primary" disabled>한 번에 재련하기</button></div>`;
    const submit=root.querySelector('button'),status=root.querySelector('[aria-live]');
    function update() {
      const result=forgeOutcome(item,batch);
      submit.disabled=!result;
      status.textContent=result?result.recipe.join(' · '):!batch.some(b=>b.mark)?'교체할 줄에 징표를 붙이세요.':
        batch.some(b=>b.mark && !b.id)?'모든 징표의 예상 결과를 고르세요.':'같은 계열의 중복이나 입력 수치를 확인하세요.';
      submit.onclick=()=>{if (result) commit(result.id);};
    }
    root.querySelectorAll('[data-slot]').forEach((line,i)=>{
      const mark=line.querySelector('[data-mark]'),result=line.querySelector('[data-result]');
      mark.onchange=()=>{batch[i]={mark:mark.value};draw(`[data-slot="${i}"] [data-mark]`);};
      if (!result) return;
      result.onchange=()=>{batch[i]={mark:mark.value,id:result.value};draw(`[data-slot="${i}"] [data-result]`);};
      const inputs=Array.from(line.querySelectorAll('input'));
      for (const input of inputs) input.oninput=()=>{
        const entry=batch[i];
        if (inputs.every(el=>!el.value && !el.validity.badInput)) delete entry.rolls;
        else {
          const {goal}=forgeOptions(item,batch,i).find(o=>o.id===entry.id);
          entry.rolls=goal.mod.tiers[goal.tier-1][1].map(([lo,hi],n)=>lo===hi?lo:
            line.querySelector(`[data-roll="${n}"]`).valueAsNumber);
        }
        update();
      };
    });
    update();
    if (focus) root.querySelector(focus)?.focus({preventScroll:true});
  }
  draw();
}

function movementTotal(item) {
  const goal=item.goals.find(g=>g.mod.family==='MovementVelocity');
  const added=item.corrupt?.english?.match(/^(\d+)% increased Movement Speed$/);
  if (!goal || !added || item.group.type!=='장화') return '';
  const speed=goal.rolls?.[0]??goal.mod.tiers[goal.tier-1][1][0][0];
  return '이동 속도 합계 · '+speed+'% + '+added[1]+'% = '+(speed+Number(added[1]))+'%';
}

export function renderFinish(container,model,data,{sprite,db,move,back,prices}) {
  const {item,path}=model;
  const {group,base,level,goals,quality,corrupt}=item;
  const choices=methods(item),totalSpeed=movementTotal(item);
  const keys=path.map(s=>s.raw);
  const done=!choices.length || path.length>=maxSteps;
  const own=sel=>container.querySelector(sel);
  container.innerHTML=`
    <div class="cs-row cs-stage"><button class="cs-btn cs-back">← 기본 제작</button>
      ${path.length?`<div class="cs-actions">
        <button class="cs-btn cs-undo">한 단계 되돌리기</button>
        <button class="cs-btn cs-reset" title="기본 장비와 목표 옵션을 유지하고 추가 가공만 초기화">리셋</button>
      </div>`:''}</div>
    <div class="cs-grid">
      <section class="cs-card cs-summary">
        <div class="cs-preview">${sprite(base.icon)}<div><h2>${base.name}</h2>
          <small>${item.magic?'마법':'희귀'} · 아이템 Lv. ${level} · 착용 Lv. ${Math.max(base.level,...item.runes.map(r=>Number(r.requirement)||0))}
          ${quality && corrupt?.id!=='quality'?' · 퀄리티 +'+quality+'%':''}</small>
          <p>${base.stats.join('　')}</p></div></div>
        ${corrupt?`<div class="cs-corrupt"><strong>타락 · ${corrupt.title}</strong><p>${corrupt.detail}</p></div>`:''}
        ${corrupt?.id==='replace'?'<p class="cs-hint">교체 결과가 미정입니다. 한 단계 되돌리면 타락 전 장비를 복사할 수 있습니다.</p><h3>교체 전 옵션</h3>':''}
        ${sides.map((name,side)=>`<div class="cs-stat side-${side}"><strong>${name}</strong>
          ${goals.filter(g=>g.mod.side===side).map(g=>`<p>${g.owned?'<span class="cs-kept">보유</span>':''}${isFractured(item,g)?'<span class="cs-locked">분열</span> ':''}${statLine(g,item)}</p>`).join('')||'<p>—</p>'}
          ${item.pending===side?'<p>첫 마법 속성 미정</p>':''}</div>`).join('')}
        ${totalSpeed?
          `<p class="cs-extra">${totalSpeed}</p>`:''}
        ${item.boost && corrupt?.id!=='quality'?`<p class="cs-extra">${item.boost}</p>`:''}
        ${item.catalyst?`<p class="cs-extra">${item.catalyst.title} · ${quality}%</p>`:''}
        ${item.anoint?`<div class="cs-extra"><strong>주입 · ${item.anoint.title}</strong><p>${item.anoint.detail}</p>${recipe(item.anoint)}</div>`:''}
        ${item.runes.map(r=>`<p class="cs-extra">${r.title} · ${r.detail}</p>`).join('')}
        ${path.length?`<h3 class="cs-log-title">가공 기록</h3>
          <ol class="cs-log">${path.map(({name,outcome:o},i)=>`<li>
            <span class="cs-number">${i+1}</span><div><strong>${name}</strong><p>${o.title}</p>${recipe(o)}</div>
            <button class="cs-truncate" data-index="${i}">여기부터 변경</button></li>`).join('')}</ol>`:''}
      </section>
      <section class="cs-card cs-work">
        ${done?`<h2>${corrupt?'타락 완료':'가공 기록 한도 도달'}</h2>
          <p class="cs-hint">${corrupt?'타락 전으로 되돌리면 다른 결과를 비교할 수 있습니다.':'제작 한 건에 '+maxSteps+'단계까지 기록할 수 있습니다.'}</p>`:`
        <h2>추가 가공 <span>${path.length+1}단계</span></h2>
        <select aria-label="가공 방법" class="cs-method">${choices.map(([id,name])=>`<option value="${id}">${name}</option>`).join('')}</select>
        <div class="cs-finish-orbs"></div>
        <p class="cs-hint cs-method-note"></p>
        <div class="cs-forge" hidden></div>
        <div class="cs-candidates">
        <div class="cs-row cs-result-title"><h3>결과 선택</h3><small aria-live="polite"></small></div>
        <input class="cs-search" type="search" aria-label="가공 결과 검색" placeholder="이름, 속성 또는 재료 검색">
        <div class="cs-options"></div></div>`}
      </section>
    </div>
    <div class="cs-footer"><span>${db(group.slug,group.type+' 옵션')}　${db('Quality','퀄리티')}　${group.slug==='Amulets'?db('Liquid_Emotions','주입'):''}
      <a href="https://mobalytics.gg/poe-2/guides/vaal-corrupting" target="_blank" rel="noopener noreferrer">타락 확률 참고${icon('external',12)}</a></span>
      결과를 선택하면 해당 가정으로 다음 단계를 계산합니다. 실제 제작 성공을 보장하지 않습니다.</div>`;
  own('.cs-back').onclick=back;
  if (path.length) {
    own('.cs-undo').onclick=()=>move(keys.slice(0,-1));
    own('.cs-reset').onclick=()=>move([]);
  }
  container.querySelectorAll('[data-index]').forEach(btn=>btn.onclick=()=>move(keys.slice(0,Number(btn.dataset.index))));
  if (done) return;
  const method=own('.cs-method'),search=own('.cs-search'),list=own('.cs-options');
  const grades=own('.cs-finish-orbs');
  let grade=0,removed;
  function show(enchant=false) {
    const key=method.value;
    const choices=finishGrades(item,key),orb=choices[grade]?.id;
    grades.innerHTML=orb?orbButtons(choices,orb)+`<div class="cs-roll-info">${db(orb,currency[orb].name)}
      <span>${prices[orb]!=='' && Number(prices[orb])>=0?'약 '+prices[orb]+' 엑잘티드':'단가 확인 필요'}</span></div>`:'';
    const bench=own('.cs-forge');
    bench.hidden=key!=='reforge';
    own('.cs-candidates').hidden=!bench.hidden;
    if (!bench.hidden) {
      grades.innerHTML=`<div class="cs-roll-info">${db('Forgemarks','제련의 징표')} ${db('Bloodmarks','피의 징표')}</div>`;
      own('.cs-method-note').innerHTML=`<span>${hints.reforge}</span>
        <span>한 줄 재련만 일반 속성 가중치로 확률을 추정합니다. 여러 줄과 피의 징표는 확률 미상입니다.</span>
        ${['장화','반지'].includes(group.type)?'<span>피의 징표는 아이템 레벨 65부터 접미어 한 줄에만 넣을 수 있습니다.</span>':''}`;
      return renderBench(bench,item,id=>move([...keys,'reforge:'+id]));
    }
    if (key==='hysteria') grades.innerHTML=`<div class="cs-roll-info">${db('Omen_of_Sinistral_Crystallisation','좌측 결정화의 징조')} ${db('Essence_of_Hysteria','발작의 에센스')}</div>`;
    const rows=enchant?group.corruption.flatMap((row,i)=>{
      const [lv,text]=row;
      if (lv>level) return [];
      const detail='타락 전용 · 아이템 Lv. '+lv+' 이상';
      const rolls=speedRolls(item,row);
      return rolls.length?rolls.map(n=>({id:'enchant:'+i+'@'+n,title:text.replace('(3—5)',n),detail})):
        [{id:'enchant:'+i,title:text,detail}];
    }):outcomes(item,key,data,grade,removed?.id);
    if (key==='hysteria') for (const row of rows) {
      row.title=row.detail+' → '+row.title;
      row.detail='접미어 유지';
    }
    const weighted=rows[0]?.probability!=null;
    const random=key==='initial'||!!orb;
    const odds=weighted?'후보 가중치를 합산한 추정 확률순입니다.':'일부 가중치가 없어 확률을 표시하지 않습니다.';
    const note=own('.cs-method-note');
    const pendingOrb=key==='initial' && item.orbs?._initial;
    const chaos=key==='chaos';
    note.innerHTML=chaos && !removed?'분열되지 않은 속성 하나가 무작위로 사라집니다. 사라졌다고 가정할 속성을 먼저 고르세요.':
      [pendingOrb?currency[pendingOrb].name+' · 최소 속성 레벨 '+currency[pendingOrb].minimum:'',hints[key],removed?'선택한 속성이 사라진 뒤의 조건부 확률입니다. 같은 속성이 다시 붙을 수도 있습니다.':'',
        random?odds:''].filter(Boolean).map(text=>`<span>${text}</span>`).join(' ');
    if (item.lock && !item.magic) note.insertAdjacentHTML('beforeend',' <span>분열된 장비에는 징표를 추가할 수 없습니다.</span>');
    search.value='';search.hidden=rows.length<=6;
    function filter() {
      const term=search.value.trim().toLowerCase();
      const results=term?rows.filter(o=>[o.title,o.detail,o.english,...o.recipe||[]].flatMap(searchTerms).join(' ').toLowerCase().includes(term)):rows;
      own('.cs-result-title small').textContent=results.length+'개'+(weighted?' · 추정 확률':'');
      list.innerHTML=enchant?'<button class="cs-btn cs-cancel">← 타락 결과 유형</button>':'';
      if (enchant) own('.cs-cancel').onclick=()=>show();
      if (removed) {
        list.innerHTML=`<button class="cs-btn cs-cancel">← 제거할 속성 다시 선택</button><p class="cs-loss">${removed.title}</p>`;
        own('.cs-cancel').onclick=()=>{removed=undefined;show();};
      }
      list.scrollTop=0;
      if (!results.length) list.insertAdjacentHTML('beforeend','<p class="cs-hint">조건에 맞는 결과가 없습니다.</p>');
      for (const row of results) {
        const button=document.createElement('button');
        button.className='cs-outcome';
        button.innerHTML=`<span class="cs-row"><b>${row.title}</b>${row.probability!=null?`<em>약 ${percentage(row.probability)}</em>`:
          row.requirement?`<em>착용 Lv. ${row.requirement}</em>`:''}</span>
          <span>${row.detail}</span>${recipe(row)}${(row.changes||[]).map(c=>`<small>${c}</small>`).join('')}`;
        button.onclick=()=>{
          if (key==='vaal' && row.id==='enchant') return show(true);
          if (chaos && !removed) {removed=row;return show();}
          move([...keys,key+':'+row.id+(grade?':'+grade:'')]);
        };
        list.append(button);
      }
    }
    search.oninput=filter;
    filter();
  }
  method.onchange=()=>{grade=0;removed=undefined;show();};
  grades.onclick=e=>{
    const button=e.target.closest('[data-grade]');
    if (!button || button.disabled || grade===+button.dataset.grade) return;
    grade=+button.dataset.grade;
    const term=search.value;
    show();
    if (term && !search.hidden) {search.value=term;search.oninput();}
    grades.querySelector('[aria-pressed=true]').focus({preventScroll:true});
  };
  show();
}
