import { loadMaterials, maxSteps } from './craft-saves.js';
import { locale } from './i18n.js';
import { bindItemPaste, chooseFractures, ownedText } from './craft-import.js';
import { pobItem } from './craft-pob.js';
import { equipment, replay, methods } from './finish-plan.js';
import { renderFinish, orbButtons, percentage } from './finishing.js';
import { icon } from './icons.js';
import { craftSprite, guideImage } from './catalog.js';
import { sides, rarities, startingError, capacity, currency, blocked, inspect, plan, validLevel, fill, rangeText, groupRolls, bestTier, emptySlots, loadSlots } from './craft-plan.js';

const db=(slug,name)=>`<a href="https://poe2db.tw/kr/${encodeURIComponent(slug)}" target="_blank" rel="noopener noreferrer">${name}${icon('external',12)}</a>`;
const option=(value,label,selected,disabled=false)=>`<option value="${value}" ${selected?'selected':''} ${disabled?'disabled':''}>${label}</option>`;
const image=file=>guideImage('1.0',file);
const sprite=index=>craftSprite('1.0',index);
const materialIcon=mat=>mat.picture?`<img alt="" src="${image('tips/'+mat.picture+'.webp')}">`:sprite(mat.icon);
const priceText=n=>Number(n.toFixed(3)).toLocaleString('ko-KR');
const itemName=base=>base.name+' · Lv. '+base.level+(base.slug==='Two-Stone_Ring'?' · '+base.stats[0].split(' 저항')[0]:'');
const modName=mod=>locale()==='en'?mod.english.replace(/# to # /g,'').replace(/\+?#%? /g,'').trim():mod.text.replace(/\+?#(?:~#)?%?/g,'').replace(/ +/g,' ').trim();

function stepText(step) {
  const {kind:id,goal,side,omen,free}=step,sideName=sides[side];
  if (id==='Orb_of_Transmutation') return goal?
    ['일반 장비를 마법으로 바꿔 첫 속성을 확인하세요.','다른 목표가 먼저 붙으면 순서를 바꿔도 됩니다. 맞는 줄이 없다면 새 베이스로 시작하세요.']:
    ['일반 장비를 마법으로 바꾸세요. '+sideName+' 한 줄이 있는 마법 장비로 시작해도 됩니다.','에센스로 붙일 계열이 이미 있다면 수치를 먼저 확인하세요. 같은 계열을 다시 붙일 수 없습니다.'];
  if (id==='Orb_of_Augmentation') return [
    '마법 장비의 빈 '+sideName+' 자리에 한 줄을 추가하세요.',
    '목표를 놓쳤다면 두 줄이 맞는 마법 베이스를 구하거나 처음부터 다시 시작하세요.'];
  if (id==='Regal_Orb') return [
    '마법 장비를 희귀로 올리면서 속성 하나를 추가하세요.',
    '제왕의 오브는 희귀 장비에 다시 쓸 수 없습니다. 다음 재료를 쓰기 전에 빈자리를 세세요.'];
  if (id==='Exalted_Orb') return [
    omen?'해당 징조를 소지품에서 활성화한 뒤 오브를 쓰세요. '+sideName+'만 나오며 종류와 수치는 무작위입니다.':
      '희귀 장비에 속성을 한 줄 추가하세요. 한 번 쓸 때마다 결과를 확인하세요.',
    free?'다른 계열이 붙어도 필요한 자리가 남으면 재시도할 수 있습니다.':'이 목표에 남겨 둔 '+sideName+' 자리입니다. 빗나가면 빈자리와 남은 목표 수를 비교하세요.'];
  return ['마법 장비를 희귀로 올리며 '+fill(goal.mod,goal.essence[1].map(rangeText))+' 속성을 붙입니다.',
    '사용 전 '+sideName+' 빈자리와 같은 계열이 없는지 확인하세요. 이 에센스는 희귀 장비에 다시 쓸 수 없습니다.'];
}

const poolWeight=n=>n==null?'—':n.toLocaleString('en-US');
const poolChance=p=>p==null?'—':percentage(p);

function tierValues(mod,ranges) {
  const units=Array.from(mod.text.matchAll(/#(%?)/g),m=>m[1]);
  return ranges.map((range,j)=>rangeText(range)+units[j]).join(' / ')||'고정';
}

function showPool(panel,step,previous) {
  const {sections,total}=groupRolls(step.pool,step.goal);
  const expanded=new Set(Array.from(previous?.querySelectorAll('[data-mod-index][open]')||[],d=>d.dataset.modIndex));
  const allOpen=previous?.querySelector('.cs-expand-pool')?.getAttribute('aria-pressed')==='true';
  const table=({mod,index,rows,target,weight,probability})=>{
    const open=previous?allOpen || expanded.has(String(index)):target;
    const share=target && probability?step.chosen.probability/probability:null;
    return `<details class="cs-pool-mod${target?' is-target':''}" data-mod-index="${index}" ${open?'open':''}>
      <summary>${icon('down',13)}<span>${mod.text}</span><span>${poolWeight(weight)}</span>
        <b>${target?'<small>등급 합산</small>':''}${poolChance(probability)}</b></summary>
      <table aria-label="${mod.text}">
        <thead><tr><th scope="col">등급</th><th scope="col">수치 범위</th><th scope="col" title="요구 아이템 레벨">Lv.</th>
          <th scope="col">가중치</th><th scope="col">확률</th></tr></thead>
        <tbody>${rows.map(({tier,weight,probability})=>{
          const [level,ranges]=mod.tiers[tier-1];
          const hit=target && tier===step.goal.tier;
          return `<tr${hit?' class="is-hit"':''}><th scope="row">T${tier}${hit?'<small>목표</small>':''}</th>
            <td>${tierValues(mod,ranges)}</td><td>${level}</td><td>${poolWeight(weight)}</td><td>${poolChance(probability)}</td></tr>`;
        }).join('')}</tbody>
      </table>
      ${share==null?'':`<div class="cs-tier-share"><span>이 옵션이 붙었을 때 T${step.goal.tier} 비중</span><b>${percentage(share)}</b></div>`}
    </details>`;
  };
  const body=panel.querySelector('.cs-pool-body');
  body.innerHTML=`<div class="cs-pool-tools">
      <span>가중치 합계 · ${poolWeight(total)}</span><button type="button" class="cs-expand-pool"></button>
    </div>
    <div class="cs-pool-list" tabindex="0" role="region" aria-label="옵션별 확률표">
      ${sections.map(({side,mods,weight,probability})=>`<section class="cs-pool-side side-${side}">
        <div class="cs-pool-heading"><b>${sides[side]} · ${mods.length}종</b><span>${poolWeight(weight)}</span><b>${poolChance(probability)}</b></div>
        ${mods.map(table).join('')}</section>`).join('')}
    </div>
    <p>${total==null?'— 표시는 가중치 정보가 부족해 계산할 수 없는 값입니다.':'옵션명 옆은 모든 등급을 합한 확률입니다. 각 등급의 확률도 전체 후보를 기준으로 합니다.'}</p>`;
  const list=body.querySelector('.cs-pool-list');
  const toggle=body.querySelector('.cs-expand-pool');
  const mods=Array.from(list.querySelectorAll('details'));
  function sync() {
    const all=mods.every(d=>d.open);
    if (toggle.getAttribute('aria-pressed')===String(all)) return;
    toggle.setAttribute('aria-pressed',String(all));
    toggle.textContent=all?'등급 모두 접기':'등급 모두 펼치기';
  }
  toggle.onclick=()=>{
    const open=!mods.every(d=>d.open);
    for (const d of mods) d.open=open;
    list.scrollTop=0;
    sync();
  };
  list.addEventListener('toggle',sync,true);
  sync();
  panel.open=true;
  panel.ontoggle=null;
}

function compareOrbs({choices,chosen,goal,side,pool,key}) {
  if (!chosen) return '<div class="cs-assured">목표 등급 확정 · 100%</div>';
  const {tiers,minimum,probability}=chosen;
  const range=tiers.length>1?'T'+tiers[0]+'–T'+tiers.at(-1):'T'+tiers[0];
  const label=goal?'오브 1개당 T'+goal.tier+' 부여 확률 (추정)':sides[side]+' 확률 (추정)';
  const exception=goal && goal.needed<minimum;
  return `<div class="cs-roll-info"><b>${label}</b></div>
    ${orbButtons(choices,chosen.id,true)}
    <div class="cs-roll-info cs-limits">
      ${goal?`<span>가능 등급 · ${range}</span>`:''}
      ${minimum?`<span>최소 속성 레벨 ${minimum}</span>`:''}
      ${exception?'<span>최고 등급 예외</span>':''}
      ${probability==null?'<span>일부 가중치가 없어 확률을 표시하지 않습니다.</span>':''}
    </div>
    <details class="cs-pool" data-pool="${key}">
      <summary>${icon('down',14)}옵션별 확률표 <span>${new Set(pool.map(r=>r.index)).size}종</span></summary>
      <div class="cs-pool-body"></div>
    </details>`;
}

function instructions(route,mats,prices,version) {
  if (!route.steps.length) return '<p class="cs-note">보유 옵션만 설정했습니다. 새 목표를 선택하거나 지금 장비 그대로 추가 가공을 시작하세요.</p>';
  const rows=[...route.materials];
  const odds=route.steps.filter(s=>s.chosen).map(s=>s.chosen.probability);
  const allKnown=route.steps.length>1 && odds.length>0 && odds.every(p=>p!=null);
  const joint=allKnown?odds.reduce((chance,p)=>chance*p,1):null;
  const steps=route.steps.map((step,i)=>{
    const {id,goal,omen,side}=step,mat=mats[id],fixed=!step.chosen;
    const [action,warning]=stepText(step);
    return `<li data-step="${i}">
      <span class="cs-number">${i+1}</span><div>
        <h3>${omen?`<span>${mats[omen].name}</span> + `:''}${mat.name}${fixed?'':`<small>${omen?sides[side]+' 한정':'무작위'}</small>`}</h3>
        <strong class="cs-target">${goal?goal.label:'마법 장비 준비 · '+sides[side]+' 한 줄'}</strong>
        ${compareOrbs(step)}
        <p>${action}</p><details><summary>${icon('down',13)}${fixed?'사용 조건':'결과가 다르다면'}</summary><p>${warning}</p></details>
      </div></li>`;
  }).join('');
  return `<div class="cs-cost">
      <div class="cs-row"><h3>재료 · 1회분</h3><strong data-cost></strong></div>
      <div class="cs-materials">${rows.map(([key,n])=>`<span title="${mats[key].name}">${materialIcon(mats[key])}<b>${mats[key].name}</b> ×${n}</span>`).join('')}</div>
      ${allKnown?`<div class="cs-joint"><span>표시 순서대로 한 번에 성공할 확률 (추정)</span><b>${joint<.0001 && joint>0?(joint*100).toLocaleString('ko-KR',{maximumSignificantDigits:3})+'%':percentage(joint)}</b></div>`:''}
      <details class="cs-prices"><summary>${icon('down',14)}단가 조정 · 엑잘티드 오브 기준</summary>
        ${rows.map(([key,n])=>`<div>${db(key,mats[key].name)}<span>${n}개 ×</span><input aria-label="${mats[key].name} 단가" data-price="${key}" type="number" min="0" step="any" value="${prices[key]??''}"></div>`).join('')}
        <p>PoE2DB 24시간 교환비 기준입니다. 상위·완벽한 오브는 2026.12.23, 그 외 재료는 2026.12.18 참고값입니다. 베이스와 재시도 비용은 제외합니다.</p>
      </details>
    </div>
    <details class="cs-odds-help">
      <summary>${icon('down',14)}오브 등급과 확률 읽는 법</summary>
      <p>각 버튼은 앞 단계까지 성공했을 때 오브 한 개로 목표 등급이 붙을 추정 확률입니다. 옵션별 확률표에서 모든 등급의 합산 확률과 해당 옵션 안에서 목표 등급이 차지하는 비중을 확인하세요.</p>
      <p>한 번에 성공할 확률은 단계별 확률을 곱한 값입니다. 다른 순서로 붙거나 재시도하는 경우는 제외합니다.</p>
      <p>붙을 수 있는 모든 속성의 가중치 합으로 목표 속성의 가중치를 나눕니다. 실제 확률은 다를 수 있습니다.</p>
      <p>상위·완벽한 오브는 새 속성의 낮은 등급을 제외합니다. 한 종류가 전부 빠지면 그 장비에 가능한 최고 등급만 남습니다.</p>
      <a href="?version=${version}&amp;tip=craft-bases" target="_blank" rel="noopener">완벽한 오브 사용 예시${icon('external',13)}</a>
    </details>
    <ol class="cs-steps">${steps}</ol>
    <div class="cs-note">${route.magic?'마법 등급에서 목표를 채우면 멈추세요. 희귀가 필요할 때만 제왕의 오브로 한 줄을 더합니다.':'목표를 모두 채우면 멈추세요. 빈자리를 모두 채울 필요는 없습니다.'}
      같은 계열이 이미 붙으면 등급만 바꿔 다시 붙일 수 없습니다. 필요한 자리가 부족하면 새 베이스로 다시 시작하세요.</div>`;
}

function tierList(mod,tier,level,fractured) {
  return mod.tiers.map(([lv,ranges],i)=>{
    const stats=tierValues(mod,ranges);
    if (fractured) return i+1===tier?option(tier,'T'+tier+' · '+stats,true):'';
    const label='T'+(i+1)+' · '+stats+' · Lv. '+lv+(lv>level?' 필요':'');
    return option(i+1,label,i+1===tier,lv>level);
  }).join('');
}

async function craftingData(version) {
  const response=await fetch(guideImage(version,'crafting.json'));
  if (!response.ok) throw new Error('Crafting data unavailable');
  const data=await response.json();
  if (data.version!==version) throw new Error('Crafting version mismatch');
  return data;
}

// Keep the guide readable if a connection drops. Resolve the live simulator's
// indices from the matching release, never from translated text or saved slots.
export async function mountBaseExamples(article,version,sections) {
  const lists=article.querySelectorAll('[data-base-examples]');
  function render(index) {
    for (const list of lists) {
      const rows=sections[list.dataset.baseExamples].bases;
      list.innerHTML=rows.map(([name,levels,hint],i)=>{
        const item=index?.get(name);
        const key='base-'+list.dataset.baseExamples+'-'+i;
        const choices=levels.map(level=>{
          if (!item) return `<span>Lv. ${level}</span>`;
          const params=new URLSearchParams({version,craft:1,base:item.key,ilvl:level});
          return `<a id="${key}-${level}" aria-labelledby="${key} ${key}-${level}" href="?${params}">Lv. ${level}</a>`;
        });
        return `<div class="base-example">
          <strong id="${key}">${item?sprite(item.icon):''}<span>${name}</span></strong>
          <span class="base-levels">${choices.join('')}</span><span>${hint}</span>
        </div>`;
      }).join('');
    }
  }
  render();
  let data;
  try { data=await craftingData(version); }
  catch {
    if (article.isConnected) lists[0].insertAdjacentHTML('beforebegin','<p class="tip-note">장비 목록을 불러오지 못해 시뮬레이터 링크만 비활성화했습니다.</p>');
    return;
  }
  if (!article.isConnected) return;
  const index=new Map();
  data.groups.forEach((group,g)=>group.bases.forEach(({name,icon},i)=>index.set(name,{key:g+'.'+i,icon})));
  render(index);
}

// Use the same editable input as a pasted item, with all six original rolls.
export function bootsExample(groups) {
  const group=groups.find(g=>g.slug==='Boots_str');
  const base=group.bases.find(b=>b.slug==='Totemic_Greaves');
  const goals=[['IncreasedLife',126],['DefencesPercent',84],['IncreasedMana',77],
    ['ColdResistance',44],['ChaosResistance',26],['StunThreshold',257]].map(([family,value])=>{
    const mod=group.mods.find(m=>m.family===family);
    const tier=mod.tiers.findIndex(([,[[lo,hi]]])=>value>=lo && value<=hi)+1;
    return inspect(mod,tier,82,true,[value]);
  });
  return {group,base,level:82,goals,rarity:'rare',quality:0};
}

export async function mountCraft(app,version,params,ctx) {
  document.title='제작 시뮬레이터 | POE2 Beginner’s Guide';
  if (version!=='1.0') {
    app.innerHTML='<p class="empty">이 리그에는 제작 자료가 없습니다.</p>';
    return;
  }
  app.innerHTML='<div class="wrap craft-sim"><p class="loading">장비와 옵션을 불러오는 중입니다.</p></div>';
  const root=app.firstElementChild;
  let data;
  try {
    data=await craftingData(version);
  } catch {
    root.innerHTML='<p class="empty">제작 자료를 불러올 수 없습니다. <a href="">다시 불러오기</a></p>';
    return;
  }
  if (!root.isConnected) return;
  const {groups}=data,mats={...currency,...data.essences};
  const prices=Object.fromEntries(Object.entries(mats).map(([key,m])=>[key,m.price==null?'':Number(m.price.toFixed(4))]));
  const find=selector=>root.querySelector(selector);
  const initial=groups[0].bases.findIndex(b=>b.slug==='Drakeskin_Boots');
  const [groupKey,baseKey]=(params.get('base')||'').split('.');
  let group=groups.find((_,i)=>String(i)===groupKey)||groups[0];
  let base=group.bases.find((_,i)=>String(i)===baseKey)||group.bases[group===groups[0]?initial:0];
  const types=[...new Set(groups.map(g=>g.type))];
  const level=validLevel(Number(params.get('ilvl')))?Number(params.get('ilvl')):82;
  let slots=loadSlots(group,base,params,level),route,orbs={};
  let rarity=Object.hasOwn(rarities,params.get('rarity'))?params.get('rarity'):'normal';
  root.innerHTML=`<div class="cs-header cs-row">
    <div><h1>${icon('anvil',28)}제작 시뮬레이터</h1><div class="cs-info">${version} ${ctx.league}<span class="cs-current" translate="no"></span></div></div>
    <div class="cs-actions">
      <button class="cs-btn cs-import" aria-haspopup="dialog" aria-keyshortcuts="Control+V Meta+V" title="이 화면에서 Ctrl+V로 바로 붙여넣을 수 있습니다.">${icon('paste',15)}장비 붙여넣기</button>
      <div class="cs-export">
        <select class="cs-roll" aria-label="PoB 복사 수치">
          <option value="low">최솟값</option><option value="mid" selected>중간값</option><option value="high">최댓값</option>
        </select>
        <button class="cs-pob" title="현재 화면의 장비를 PoB용 영문 텍스트로 복사">${icon('copy',15)}PoB용 복사</button>
      </div>
    </div></div>
    <div class="cs-start"><div class="cs-controls">
      <label>장비 종류<select id="cs-type">${types.map(t=>option(t,t,t===group.type)).join('')}</select></label>
      <label>방어 유형<select id="cs-defense"></select></label>
      <label>베이스 아이템<select id="cs-base"></select></label>
      <label>아이템 레벨<input id="cs-level" type="number" inputmode="numeric" min="1" max="100" step="1" value="${level}"></label>
    </div>
    <div class="cs-grid">
      <section class="cs-card cs-item" aria-label="목표 장비">
        <div class="cs-preview"></div>
        <div class="cs-row cs-starting">
          <span>시작 장비</span>
          <div class="cs-rarity" role="group" aria-label="시작 장비 등급">
            ${Object.entries(rarities).map(([key,name])=>`<button data-rarity="${key}">${name}</button>`).join('')}
          </div>
        </div>
        <div class="cs-lock-note cs-manual-note" hidden>
          <span>거래소 복사문에는 분열 표시가 없을 수 있습니다.</span>
          <button class="cs-designate">분열 옵션 지정</button>
        </div>
        <p class="cs-existing-hint" hidden>이미 붙은 옵션은 모두 <b>보유</b>에 체크하세요. 나머지 줄만 새로 제작합니다.</p>
        <div class="cs-lock-note cs-fixed-note" hidden>
          <span>분열 옵션은 고정됩니다. 나머지 옵션만 변경할 수 있습니다.</span>
          <button class="cs-new">새 제작</button>
        </div>
        <details class="cs-missing" hidden open>
          <summary>인식하지 못한 옵션</summary>
          <p>아래 줄은 빈자리 계산에서 빠져 있습니다. 실제 장비와 비교해 보유 옵션을 직접 설정하세요.</p>
          <ul translate="no"></ul>
        </details>
        <div class="cs-linehead cs-row"><h2>목표 옵션</h2><button class="cs-clear">옵션 비우기</button></div>
        <div class="cs-slots"></div>
        <p class="cs-hint">T1이 가장 높은 등급입니다. 등급 옆에는 수치 범위와 필요한 아이템 레벨이 표시됩니다.</p>
      </section>
      <section class="cs-card cs-result">
        <div class="cs-row"><h2>제작 순서</h2><span class="cs-status" role="status"></span></div>
        <div class="cs-balance" hidden></div>
        <label class="cs-omens"><input type="checkbox" ${params.get('omens')==='1'?'checked':''}> 엑잘티드 오브 사용 시 접두어·접미어 지정 징조 사용</label>
        <div class="cs-output"></div>
      </section>
    </div>
    <div class="cs-footer"><span></span>분열 옵션은 유지한 채 제작합니다. 타락·복제 장비와 고유 장비는 지원하지 않습니다.</div></div>
    <div class="cs-finish" hidden></div>`;
  const ilvl=find('#cs-level'),defence=find('#cs-defense'),bases=find('#cs-base');
  const omens=find('.cs-omens input'),output=find('.cs-output');

  const start=find('.cs-start'),finish=find('.cs-finish');
  let initialItem,quality=0,path=[],materials,revision=0;
  function showMissing(lines=[]) {
    const notice=find('.cs-missing');
    notice.hidden=!lines.length;
    notice.open=true;
    notice.querySelector('ul').replaceChildren(...lines.map(text=>{
      const li=document.createElement('li');
      li.textContent=text;
      return li;
    }));
  }
  function drawBase() {
    const variants=groups.filter(g=>g.type===group.type);
    defence.parentNode.hidden=!group.defence;
    defence.innerHTML=variants.map(g=>option(groups.indexOf(g),g.defence,g===group)).join('');
    bases.innerHTML=group.bases.map((b,i)=>option(i,itemName(b),b===base)).join('');
    find('.cs-preview').innerHTML=`${sprite(base.icon)}<div><h2>${base.name}</h2>
      <small>착용 Lv. ${base.level}${group.defence?' · '+group.defence:''}${quality?' · 퀄리티 +'+quality+'%':''}</small>
      <p>${base.stats.join('　')}</p></div>`;
    find('.cs-footer span').innerHTML='PoE2DB 1.0　'+db(group.slug,group.type+' 옵션')+'　'+db('Essence','에센스')+'　'+db('Omens','징조');
    drawSlots();
  }

  function drawSlots() {
    const existing=rarity!=='normal';
    const locked=slots.some(s=>s.fractured);
    find('.cs-fixed-note').hidden=!locked;
    find('.cs-clear').textContent=locked?'나머지 옵션 비우기':'옵션 비우기';
    root.querySelectorAll('[data-rarity]').forEach(el=>{
      el.setAttribute('aria-pressed',el.dataset.rarity===rarity);
      el.disabled=locked && el.dataset.rarity!==rarity;
    });
    find('.cs-linehead h2').textContent=existing?'보유 및 목표 옵션':'목표 옵션';
    find('.cs-slots').innerHTML=sides.map((name,side)=>{
      const count=slots.filter(s=>s.side===side && s.mod).length;
      return `<div class="cs-side side-${side}">
        <div class="cs-labels"><b>${name} <span>${count} / ${capacity(base)[side]}</span></b><span>등급 · 수치 · 요구 레벨</span></div>
        ${slots.map(({side:s,mod,owned,rolls,fractured},i)=>{
          if (side!==s) return '';
          const label=name+' '+(i+1-(side?capacity(base)[0]:0));
          const wide=mod && (mod.tiers[0][1].length>1 || modName(mod).length>18);
          const flag=existing && mod;
          const disabled=fractured?'disabled':'';
          return `<div class="cs-line${wide?' cs-wide':''}${flag?' cs-markable':''}${fractured?' cs-fractured':''}" data-slot="${i}">
            ${fractured?`<span class="cs-locked">${icon('lock',14)}분열</span>`:flag?`<label class="cs-owned"><input type="checkbox" aria-label="${label} 보유" ${owned?'checked':''}>보유</label>`:''}
            <select class="cs-mod" ${disabled} aria-label="${label}"></select>
            ${mod?`<select class="cs-tier" ${disabled} aria-label="${label} 등급"></select><small class="cs-error"></small>`:''}
            ${rolls?.length?`<small class="cs-actual">${ownedText({mod,rolls})}</small>`:''}
          </div>`;
        }).join('')}</div>`;
    }).join('');
    update(true);
  }

  function update(refresh=false,keepFinish=false) {
    revision++;
    if (!keepFinish) {path=[];materials=null;}
    const level=ilvl.valueAsNumber,ok=validLevel(level),goals=[];
    ilvl.setAttribute('aria-invalid',String(!ok));
    slots.forEach((slot,i)=>{
      const {mod,side,tier}=slot;
      const row=find('[data-slot="'+i+'"]');
      if (refresh) {
        const select=row.querySelector('.cs-mod');
        const others=slots.filter(s=>s!==slot && s.mod).map(s=>s.mod);
        select.innerHTML=option('',mod?'선택 해제':'+ '+sides[side]+' 선택',!mod)+
          group.mods.map((m,index)=>{
            if (m.side!==side) return '';
            const reason=slot.fractured && m===mod?'':blocked(m,others,ok?level:100);
            return option(index,modName(m)+(reason?' · '+reason:''),m===mod,!!reason && mod!==m);
          }).join('');
        select.title=mod?modName(mod):'';
        if (mod) row.querySelector('.cs-tier').innerHTML=tierList(mod,tier,ok?level:100,slot.fractured);
      }
      if (!mod) return;
      const goal=inspect(mod,tier,ok?level:100,!!slot.owned,slot.rolls,slot.fractured);
      goals.push(goal);
      row.classList.toggle('invalid',!!goal.error);
      row.querySelector('.cs-error').textContent=goal.error||'';
      row.querySelector('.cs-tier').setAttribute('aria-invalid',String(!!goal.error));
    });
    const errors=goals.filter(g=>g.error);
    const issue=startingError(rarity,goals);
    route=plan(base,level,goals,omens.checked,rarity,{group,orbs});
    if (route) {
      if (route.steps.some(s=>s.chosen && orbs[s.key] && s.id!==orbs[s.key])) {
        ctx.toast('조건이 달라진 단계는 일반 오브로 변경했습니다.');
      }
      orbs=route.orbs;
    }
    const owned=goals.filter(g=>g.owned);
    const balance=find('.cs-balance');
    balance.hidden=rarity==='normal';
    if (!balance.hidden) {
      const free=capacity(base).map((limit,side)=>(rarity==='magic'?1:limit)-owned.filter(g=>g.mod.side===side).length);
      balance.innerHTML=`<b>${rarities[rarity]} · 보유 ${owned.length}개</b><span>추가 목표 ${goals.length-owned.length}개</span>
        ${issue?'':`<small>현재 빈자리　접두어 ${free[0]}개 · 접미어 ${free[1]}개${rarity==='magic' && route && !route.magic?'　→ 희귀 승급 예정':''}</small>`}`;
    }
    find('.cs-status').textContent=route?(route.steps.length?`${route.steps.length}단계 · ${owned.length?'추가 목표':'필요 아이템'} Lv. ${route.needed} 이상`:'보유 장비로 시작'):
      !ok?'아이템 레벨 확인':errors.length?'옵션 '+errors.length+'개 확인':issue?'보유 옵션 확인':'옵션 선택 대기';
    find('.cs-omens').hidden=rarity!=='normal' && !route?.steps.some(s=>s.kind==='Exalted_Orb');
    initialItem=route && equipment(group,base,level,goals,route,quality);
    copyFor(initialItem);
    const imported=slots.some(s=>s.owned && s.rolls);
    find('.cs-manual-note').hidden=!imported || slots.some(s=>s.fractured);
    find('.cs-existing-hint').hidden=rarity==='normal' || imported;
    find('.cs-clear').disabled=!slots.some(s=>s.mod && !s.fractured);
    if (!route) {
      const note=!ok?'아이템 레벨을 1~100 사이의 정수로 입력하세요.':errors.length?
        errors.map(g=>modName(g.mod)+' · '+g.error).join('<br>'):issue || '원하는 접두어 또는 접미어를 고르면 여기에 제작 순서와 재료가 표시됩니다.';
      const example=!goals.length && rarity==='normal'?
        '<a class="cs-btn" href="?version=1.0&amp;craft=1&amp;example=boots&amp;finish=1">희귀 장화 예제로 시작하기</a>':'';
      output.innerHTML=`<div class="cs-wait">${icon('anvil',36)}<p>${note}</p>${example}</div>`;
      return;
    }
    const pricesOpen=output.querySelector('.cs-prices')?.open;
    const helpOpen=output.querySelector('.cs-odds-help')?.open;
    const opened=new Map(Array.from(output.querySelectorAll('.cs-pool[open]'),el=>[el.dataset.pool,el]));
    const extras=methods(initialItem).filter(([key])=>key==='reforge'||key==='hysteria');
    output.innerHTML=instructions(route,mats,prices,version)+`
      ${extras.length?`<p class="cs-hint"><strong>추가 가공</strong> · ${extras.map(([,name])=>name).join(' / ')}</p>`:''}
      <div class="cs-actions cs-continue"><button class="cs-primary cs-next">추가 가공하기 ${icon('right',16)}</button></div>`;
    find('.cs-next').onclick=()=>openFinish(path.map(s=>s.raw));
    if (route.steps.length) {
      if (pricesOpen) output.querySelector('.cs-prices').open=true;
      if (helpOpen) output.querySelector('.cs-odds-help').open=true;
      // Build tier tables on demand. Retain open modifiers when changing orbs.
      for (const panel of output.querySelectorAll('.cs-pool')) {
        const step=route.steps[Number(panel.closest('[data-step]').dataset.step)];
        if (opened.has(step.key)) showPool(panel,step,opened.get(step.key));
        else panel.ontoggle=()=>{if (panel.open) showPool(panel,step);};
      }
      total();
    }
  }

  function total() {
    let sum=0;
    for (const [key,n] of route.materials) {
      if (prices[key]==='' || prices[key]<0 || !Number.isFinite(+prices[key])) {
        find('[data-cost]').textContent='단가 확인 필요';
        return;
      }
      sum+=n*prices[key];
    }
    find('[data-cost]').textContent='약 '+priceText(sum)+' 엑잘티드';
  }

  function changeBase(nextGroup,nextBase) {
    showMissing();
    const prev=slots.filter(s=>s.mod && !s.fractured).sort((a,b)=>Number(!!b.owned)-Number(!!a.owned));
    quality=0;orbs={};
    group=nextGroup;
    base=nextBase;
    slots=emptySlots(base);
    // Keep compatible targets on a base change within the same equipment class.
    for (const old of prev) {
      const mod=group.mods.find(m=>m.family===old.mod.family && m.side===old.side && m.text===old.mod.text);
      const slot=slots.find(s=>s.side===old.side && !s.mod);
      if (slot && mod) Object.assign(slot,{mod,owned:old.owned,tier:Math.min(old.tier,mod.tiers.length)});
    }
    drawBase();
  }

  find('.cs-rarity').onclick=e=>{
    const next=e.target.closest('[data-rarity]')?.dataset.rarity;
    if (!next || next===rarity || slots.some(s=>s.fractured)) return;
    rarity=next;
    if (rarity==='normal') for (const slot of slots) {slot.owned=false;delete slot.rolls;}
    drawSlots();
  };
  find('#cs-type').onchange=e=>{
    const next=groups.find(g=>g.type===e.target.value);
    slots=[];
    changeBase(next,next.bases[0]);
  };
  defence.onchange=()=>changeBase(groups[defence.value],groups[defence.value].bases[0]);
  bases.onchange=()=>changeBase(group,group.bases[bases.value]);
  ilvl.oninput=()=>update(true);
  omens.onchange=()=>update();
  find('.cs-clear').onclick=()=>{
    showMissing();orbs={};
    slots=slots.map(slot=>slot.fractured?slot:{side:slot.side});
    drawSlots();
  };
  find('.cs-designate').onclick=()=>{
    const {detail,dialogHeader}=ctx;
    const imported=slots.filter(s=>s.owned && s.rolls && !s.fractured);
    detail.innerHTML=dialogHeader('분열 옵션 지정')+
      '<div class="cs-dialog cs-importer"><div class="cs-choose-lock"></div>'+
      '<div class="cs-actions"><button class="cs-primary">선택한 옵션 고정</button></div></div>';
    chooseFractures(detail.querySelector('.cs-choose-lock'),imported,ilvl.valueAsNumber,
      detail.querySelector('.cs-primary'),locked=>{
        for (const slot of locked) slot.fractured=true;
        detail.close();
        drawSlots();
      });
    detail.showModal();
  };
  find('.cs-new').onclick=()=>{
    detachSave();
    rarity='normal';slots=[];omens.checked=false;
    changeBase(group,base);
  };
  find('.cs-slots').onchange=e=>{
    const i=e.target.closest('.cs-line').dataset.slot;
    if (slots[i].fractured) return;
    if (e.target.matches('.cs-owned input')) {
      slots[i].owned=e.target.checked;
      delete slots[i].rolls;
      return drawSlots();
    }
    if (e.target.matches('.cs-tier')) {
      slots[i].tier=Number(e.target.value);
      delete slots[i].rolls;
      e.target.closest('.cs-line').querySelector('.cs-actual')?.remove();
      return update();
    }
    const mod=group.mods[e.target.value];
    slots[i]={side:slots[i].side,mod,owned:!!mod && !!slots[i].owned,tier:mod && bestTier(mod,validLevel(ilvl.valueAsNumber)?ilvl.valueAsNumber:100)};
    drawSlots();
    find('[data-slot="'+i+'"] .cs-mod').focus({preventScroll:true});
  };
  output.onclick=e=>{
    const button=e.target.closest('[data-grade]');
    if (!button || button.disabled || button.getAttribute('aria-pressed')==='true') return;
    const index=Number(button.closest('[data-step]').dataset.step);
    const step=route.steps[index];
    orbs={...orbs,[step.key]:step.choices[Number(button.dataset.grade)].id};
    // Only the pending, unspecified transmutation can change a finishing pool.
    update(false,!!step.goal);
    find(`[data-step="${index}"] [aria-pressed=true]`).focus({preventScroll:true});
  };
  output.oninput=e=>{
    if (!e.target.matches('[data-price]')) return;
    prices[e.target.dataset.price]=e.target.value;
    total();
  };
  function page(isFinish) {
    start.hidden=isFinish;finish.hidden=!isFinish;
    if (!isFinish) copyFor(initialItem);
    document.title=(isFinish?'추가 가공':'제작 시뮬레이터')+' | POE2 Beginner’s Guide';
    find('h1').innerHTML=icon('anvil',28)+(isFinish?'추가 가공':'제작 시뮬레이터');
    window.scrollTo({top:0,behavior:'instant'});
  }

  function showResult(state) {
    copyFor(state.item);
    renderFinish(finish,state,materials,{sprite,db,move,prices,back:()=>page(false)});
  }

  function move(steps) {
    const state=replay(initialItem,steps.slice(0,maxSteps),materials);
    path=state.path;
    if (path.length!==steps.length) ctx.toast('적용 가능한 가공 단계까지만 불러왔습니다.');
    showResult(state);
    if (!finish.hidden) {
      const target=matchMedia('(max-width:760px)').matches?find('.cs-work'):find('.cs-stage');
      target.scrollIntoView({block:'nearest',behavior:'instant'});
      find('.cs-method')?.focus({preventScroll:true});
    }
  }
  async function openFinish(steps) {
    const current=++revision;
    const btn=find('.cs-next');
    btn.disabled=true;
    try {
      const data=materials || await loadMaterials(version,group);
      if (current!==revision || !root.isConnected) return;
      materials=data;
      move(steps);page(true);
    } catch {
      ctx.toast('가공 자료를 불러오지 못했습니다. 다시 시도하세요.');
    } finally {btn.disabled=false;}
  }
  function setItem(item,useOmens) {
    showMissing(item.unmatched);
    quality=item.quality;orbs=item.orbs||{};
    group=item.group;base=item.base;rarity=item.rarity;
    find('#cs-type').value=group.type;
    ilvl.value=item.level;omens.checked=useOmens;
    slots=emptySlots(base);
    for (const {mod,tier,owned,rolls,fractured} of item.goals) {
      Object.assign(slots.find(s=>!s.mod && s.side===mod.side),{mod,tier,owned,rolls,fractured});
    }
    drawBase();
  }
  function apply(model) {
    setItem(model.initial,model.omens);
    path=model.path;materials=model.data;
    if (model.finish) showResult(model);
    page(model.finish);
  }
  const detachSave=()=>{};
  bindItemPaste(root,ctx,groups,()=>!!path.length || slots.some(s=>s.mod) || !!quality,item=>{
    detachSave();
    finish.replaceChildren();
    setItem(item,false);
    page(false);
  });

  function copyFor(item) {
    const button=find('.cs-pob'),roll=find('.cs-roll');
    button.disabled=roll.disabled=!item || item.corrupt?.id==='replace';
    button.onclick=async()=>{
      const text=pobItem(item,roll.value);
      try {
        await navigator.clipboard.writeText(text);
        ctx.toast(item.pending===null?'PoB용 장비를 복사했습니다.':'미정 속성을 제외하고 복사했습니다.');
      } catch {
        if (!root.isConnected || ctx.detail.open) return;
        ctx.detail.innerHTML=ctx.dialogHeader('PoB용 복사')+
          '<p>선택된 장비 텍스트를 직접 복사하세요.</p><textarea class="cs-pob-text" translate="no" aria-label="PoB 장비 텍스트" readonly></textarea>';
        const field=ctx.detail.querySelector('textarea');
        field.value=text;
        ctx.detail.showModal();
        field.select();
      }
    };
  }
  if (params.get('example')==='boots' && !params.has('base')) {
    setItem(bootsExample(groups),false);
  } else drawBase();
  if (route && (params.get('finish')==='1' || params.has('step'))) {
    await openFinish(params.getAll('step'));
    if (params.get('finish')!=='1') page(false);
  }
}
