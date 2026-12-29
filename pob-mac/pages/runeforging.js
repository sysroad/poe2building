import { itemPicture, mountHoverCards } from './item-preview.js';
import { locale, searchTerms, t } from './i18n.js';
import { guideImage } from './catalog.js';
import { loadNodes } from './tree.js';
import { icon } from './icons.js';
import { forgeIcon, forgeMaterials, picturePath } from './tips.js';

const compact = text => text.normalize('NFKC').toLowerCase()
  .replace(/[\s'’_():]+/g,'').replace(/[~〜–—−]/g,'-').replace(/-(?!\d)/g,'');
const esc = value => String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const option=(key,label)=>`<option value="${esc(key)}">${esc(label)}</option>`;

// Normalize each line separately so adjacent values cannot form a spurious number.
// Also index the wording without rolls, e.g. "공격속도증가" for "공격 속도 100% 증가".
function indexLines(lines) {
  return lines.map(line=>{
    const text=compact(line);
    const words=text.replace(/[+\-]?\d+(?:\.\d+)?%?/g,'');
    return words===text?text:text+'\n'+words;
  }).filter(Boolean);
}

function statLines(stats) {
  return Object.entries(stats||{}).flatMap(([key,value])=>key==='고정 속성'
    ?value.flatMap(searchTerms)
    :searchTerms(key).map(label=>label+' '+value));
}

// Build once per catalogue entry and language, not on each keystroke. Keep
// alternative implicits separate: two exclusive rolls must not satisfy one query.
const searchIndexes=new WeakMap();
function searchIndex(item,unique) {
  const key=item.steps.length?item:unique||item;
  const cached=searchIndexes.get(key);
  if (cached && cached.unique===unique && cached.lang===locale()) return cached;
  const cards=unique?.ko?[unique.ko,unique.en,unique.ja]:[];
  const identity=indexLines([
    ...[item.name,decodeURIComponent(item.id),item.type,item.before.name,
      ...item.steps.flatMap(s=>[...Object.keys(s.cost),...s.outcomes.map(o=>o.name)])].flatMap(searchTerms),
    ...cards.flatMap(c=>[c.name,c.base,c.type])
  ]).join('\n');
  const shared=indexLines(cards.flatMap(c=>[c.corrupted,...c.mods]));
  const base=indexLines([...cards.flatMap(c=>[c.requires,...c.implicit]),...statLines(item.before.stats)]);
  const outcomes=item.steps.flatMap(s=>s.outcomes.map(o=>indexLines(statLines(o.stats))));
  const index={unique,lang:locale(),identity,versions:[base,...outcomes].map(lines=>shared.concat(lines))};
  searchIndexes.set(key,index);
  return index;
}

export function recipeMatches(item,{q='',type='',material='',mode=''}={},unique) {
  if (type && item.type!==type) return false;
  if (material && !item.steps.some(s=>Object.hasOwn(s.cost,material))) return false;
  if (mode==='multi' && item.steps.length<2) return false;
  if (mode==='variants' && item.steps[0].outcomes.length<2) return false;
  if (mode==='special' && !item.status) return false;
  if (mode==='normal' && item.status) return false;
  if (!q.trim()) return true;
  const {identity,versions}=searchIndex(item,unique);
  const words=q.trim().split(/\s+/).map(compact).filter(word=>!identity.includes(word));
  if (!words.length) return true;
  // A value must belong to the requested modifier, not an unrelated line.
  if (words.some(word=>/^[+-]?\d[\d.%+-]*$/.test(word))) {
    return versions.some(lines=>lines.some(line=>words.every(word=>line.includes(word))));
  }
  return versions.some(lines=>words.every(word=>lines.some(line=>line.includes(word))));
}

// Consecutive upgrades consume the preceding result. Alternative results share a single cost.
export function comparisons(item) {
  const {steps,before}=item;
  if (steps.length===1) {
    return steps[0].outcomes.map((after,i)=>({label:'결과 '+(i+1),before,after,cost:steps[0].cost}));
  }
  const total={};
  for (const step of steps) {
    for (const [mat,n] of Object.entries(step.cost)) total[mat]=(total[mat]||0)+n;
  }
  const mid=steps[0].outcomes[0], after=steps[1].outcomes[0];
  return [
    {label:'1단계',before,after:mid,cost:steps[0].cost},
    {label:'2단계',before:mid,after,cost:steps[1].cost},
    {label:'처음 → 2단계',before,after,cost:total}
  ];
}

const materials = (cost,version) => Object.entries(cost).map(([name,n])=>{
  const id=forgeMaterials.get(name);
  const img=id?`<img alt="" loading="lazy" src="${guideImage(version,picturePath(id))}">`:'';
  return `<span>${img}${esc(t(name))} <b>×${n.toLocaleString(locale())}</b></span>`;
}).join('');

// Give otherwise identical random outcomes a distinguishing roll. Prefer a
// unique implicit, then a numeric stat not shared by any of the other rolls.
function rollHint(stats,entries) {
  const others=entries.map(e=>e.after.stats).filter(s=>s!==stats);
  const implicit=(stats['고정 속성']||[]).find(line=>others.every(s=>!s['고정 속성']?.includes(line)));
  if (implicit) return t(implicit);
  const fields=Object.keys(stats).filter(k=>k!=='고정 속성' && !k.startsWith('요구 '));
  const key=fields.find(k=>others.every(s=>s[k]!==stats[k]))||fields.find(k=>others.some(s=>s[k]!==stats[k]));
  return key?t(key)+' '+stats[key]:'';
}

// A guide recommends the base item. Some base stats are stored only in the recipe.
export function uniqueBase(item,recipe,forge=false) {
  const info=item[locale()];
  const basic={base:info?.base||t(recipe.before.name),stats:recipe?.before.stats||item.stats,
    choice:-1,label:forge?t('기본 장비'):''};
  return {item,recipe,info,name:info?.name||t(recipe.name),type:info?.type||t(recipe.type),versions:[basic]};
}

// Keep alternative rolls together. The cumulative comparison in an old share
// link (choice 2) refers to the same item as the second upgrade.
export function uniqueRows(catalog,recipes,{forge=false,...filters}={}) {
  const query=compact(filters.q||'');
  const byId=new Map(recipes.map(r=>[r.id,r]));
  const source=forge?recipes.map(r=>catalog.get(r.id) || {id:r.id}):catalog.values();
  const rows=[];
  for (const item of source) {
    const recipe=byId.get(item.id);
    const row=uniqueBase(item,recipe,forge);
    const {name,versions}=row;
    const [basic]=versions;
    const record=forge?recipe:{id:item.id,name,type:item.ko.type,before:{name:basic.base,stats:basic.stats},steps:[]};
    if (!recipeMatches(record,filters,item)) continue;
    if (forge) {
      const multi=recipe.steps.length>1;
      const entries=comparisons(recipe);
      const random=!multi && entries.length>1;
      for (const [i,{after,cost}] of entries.entries()) {
        if (multi && i===2) continue;
        const label=multi?t((i+1)+'단계'):random?t('무작위 결과 '+(i+1)):t('룬벼림 결과');
        versions.push({base:t(after.name),stats:after.stats,choice:i,label,cost,random,
          hint:random?rollHint(after.stats,entries):'',total:multi && i===1?entries[2].cost:undefined});
      }
    }
    const exact=!!query && [name,item.ko?.name,item.en?.name,item.ja?.name].some(n=>n && compact(n)===query);
    rows.push({...row,exact});
  }
  return rows.sort((a,b)=>Number(b.exact)-Number(a.exact)||Number(!!a.recipe?.status)-Number(!!b.recipe?.status)||a.name.localeCompare(b.name,locale()));
}

export function artwork({item,recipe,name},version) {
  if (item.icon!=null) return itemPicture({index:item.icon,sheet:'pob-items',side:10},name);
  if (item.baseIcon!=null) return itemPicture({index:item.baseIcon,sheet:'crafting',side:8},name);
  const key=item.picture||forgeIcon(recipe);
  if (!key) {
    const missing=document.createElement('span');
    missing.innerHTML=icon('armor',32);
    return missing;
  }
  const img=new Image();
  img.alt='';
  img.src=guideImage(version,picturePath('items/'+key));
  return img;
}

function tile({name,recipe},v) {
  const isUpgrade=v.choice>=0;
  return `<button type="button" class="unique-tile" aria-haspopup="dialog" data-choice="${v.choice}">
    <span class="unique-art"></span><span class="unique-label">
      ${v.label?`<small>${esc(v.label)}</small>`:''}
      <strong>${esc(name)}</strong><span>${esc(v.base)}</span>
      ${v.hint?`<span class="unique-hint">${esc(v.hint)}</span>`:''}
      ${recipe?.status&&!isUpgrade?`<em>${esc(t(recipe.status))}</em>`:''}
    </span>${!v.label && recipe?icon('anvil',15):''}
  </button>`;
}

function rowMarkup(row,i) {
  const [base,...outcomes]=row.versions;
  return `<div class="unique-row" data-row="${i}">${tile(row,base)}
    ${outcomes.length?`${icon('right',16)}<div class="unique-results">${outcomes.map(v=>tile(row,v)).join('')}</div>`:''}
  </div>`;
}

export function itemDetails({name,info,recipe,type},v,version) {
  const basic=v.choice<0;
  const stats=Object.entries(v.stats||{});
  const implicit=basic && info?info.implicit:(v.stats?.['고정 속성']||[]).map(t);
  const props=stats.filter(([key])=>key!=='고정 속성' && !key.startsWith('요구 '));
  const requires=basic && info?info.requires:stats.filter(([k])=>k.startsWith('요구 ')).map(([k,val])=>t(k)+' '+val).join(' · ');
  const lines=values=>values.map(line=>`<div>${esc(line)}</div>`).join('');
  const cost=(label,values)=>`<div class="unique-cost"><b>${esc(t(label))}</b><div class="forge-mats">${materials(values,version)}</div></div>`;
  return `<div class="unique-head"><span class="unique-art"></span>
      <div><small>${esc(type)}${v.label?' · '+esc(v.label):''}</small><strong>${esc(name)}</strong>${esc(v.base)}</div></div>
    ${recipe?.status?`<div class="unique-warning">${esc(t(recipe.status))}</div>`:''}
    ${requires?`<div class="unique-requires">${esc(requires)}</div>`:''}
    ${props.length?`<div class="unique-stats"><small>${esc(t('기본 수치'))}</small>
      ${props.map(([key,val])=>`<span>${esc(t(key))} <b>${esc(val)}</b></span>`).join('')}</div>`:''}
    ${implicit.length?`<div class="unique-mods">${lines(implicit)}</div>`:''}
    ${info?`<div class="unique-mods">${lines(info.mods)}</div>`:`<div>${esc(t('고유 옵션 미확인'))}</div>`}
    ${info?.corrupted?`<div class="unique-warning">${esc(info.corrupted)}</div>`:''}
    ${v.cost?cost('필요 재료',v.cost):''}
    ${v.total?cost('누적 재료',v.total):''}
    ${v.random?`<div class="unique-note">${esc(t('같은 재료로 여러 결과 중 하나가 나옵니다.'))}</div>`:''}`;
}

export function uniqueCard(row,v,version,art=artwork(row,version)) {
  const body=document.createElement('div');
  body.className='unique-card';
  body.translate=false;
  body.innerHTML=itemDetails(row,v,version);
  body.querySelector('.unique-art').append(art);
  return body;
}

export const loadItems=version=>loadNodes(guideImage(version,'uniques.json'));
export const loadRecipes=version=>loadNodes(guideImage(version,'runeforging.json'));

export async function guideUniquePreview(version,recommendation,source) {
  const [items,recipes]=await Promise.all([loadItems(version).catch(()=>[]),loadRecipes(version).catch(()=>[])]);
  const {id,name,slot,when,effect}=recommendation;
  // If the catalogue is unavailable, keep the build's own explanation readable.
  const item=items.find(i=>i.id===id) || {id,[locale()]:{
    name:t(name),base:t(slot),type:t('추천 유니크'),requires:t(when),implicit:[],mods:[t(effect)]
  }};
  const row=uniqueBase(item,recipes.find(r=>r.id===id));
  const art=new Image();
  art.alt='';
  art.src=source;
  return uniqueCard(row,row.versions[0],version,art);
}

export async function mountUniques(root,version,share,signal) {
  root.innerHTML='<p role="status">고유 아이템을 불러오는 중입니다.</p>';
  let items,recipes;
  try {
    [items,recipes]=await Promise.all([loadItems(version),loadRecipes(version)]);
  } catch {
    if (signal.aborted) return;
    root.innerHTML='<p role="alert">고유 아이템을 불러오지 못했습니다. <button>다시 시도</button></p>';
    root.querySelector('button').onclick=()=>mountUniques(root,version,share,signal);
    return;
  }
  if (signal.aborted || !root.isConnected) return;
  const catalog=new Map(items.map(item=>[item.id,item]));
  root.innerHTML=`<div class="forge-controls">
      <label class="tip-search">${icon('search',16)}<input type="search" aria-label="고유 아이템 이름 및 옵션 검색"></label>
      <select class="unique-type" aria-label="장비 종류"></select>
      <button class="forge-switch" type="button" aria-pressed="false">${icon('anvil',17)}룬벼림</button>
      <div class="forge-options" hidden>
        <select aria-label="제작 재료"><option value="">전체 재료</option>${[...forgeMaterials.keys()].map(k=>option(k,k)).join('')}</select>
        <select aria-label="제작 방식"><option value="">전체 제작</option><option value="normal">중단·미확인 제외</option>
          <option value="multi">2단계 강화</option><option value="variants">결과 여러 개</option><option value="special">중단·미확인</option></select>
      </div>
      <div class="forge-count"><span role="status"></span><button type="button">필터 초기화</button></div>
    </div>
    <div class="unique-list" translate="no"></div>
    <dialog class="unique-dialog" aria-labelledby="unique-name"></dialog>`;
  const controls=root.querySelector('.forge-controls');
  const [search,type,material,mode]=controls.querySelectorAll('input,select');
  const toggle=controls.querySelector('.forge-switch');
  const extra=controls.querySelector('.forge-options');
  const list=root.querySelector('.unique-list');
  const status=root.querySelector('[role=status]');
  const dialog=root.querySelector('dialog');
  const params=new URLSearchParams(location.search);
  let forge=params.get('forge')==='1',rows;
  function setTypes() {
    const previous=type.value;
    const allowed=forge?new Set(recipes.map(r=>r.type)):null;
    const types=new Map(items.filter(i=>!allowed||allowed.has(i.ko.type)).map(i=>[i.ko.type,i[locale()].type]));
    type.innerHTML=option('',t('전체 장비'))+[...types].sort((a,b)=>a[1].localeCompare(b[1],locale())).map(([key,name])=>option(key,name)).join('');
    type.value=types.has(previous)?previous:'';
  }
  function render(scroll=true) {
    rows=uniqueRows(catalog,recipes,{forge,q:search.value,type:type.value,
      material:forge?material.value:'',mode:forge?mode.value:''});
    list.classList.toggle('forge-active',forge);
    const refs=rows.filter(row=>row.recipe?.status).length;
    status.textContent=`${rows.length-refs}종`+(refs?` · 참고 ${refs}건`:'');
    list.innerHTML=rows.map(rowMarkup).join('')||`<p class="empty">${esc(t('조건에 맞는 유니크가 없습니다.'))}</p>`;
    for (const node of list.querySelectorAll('[data-row]')) {
      for (const slot of node.querySelectorAll('.unique-art')) slot.append(artwork(rows[node.dataset.row],version));
    }
    if (scroll && root.getBoundingClientRect().top<0) root.scrollIntoView({block:'start',behavior:'instant'});
  }
  function displayMode(scroll=true) {
    toggle.setAttribute('aria-pressed',String(forge));
    extra.hidden=!forge;
    search.placeholder=forge?'이름 · 기본 유형 · 옵션 · 재료':'이름 · 기본 유형 · 옵션';
    setTypes();
    render(scroll);
  }
  function syncMode() {
    const url=new URL(location.href);
    if (forge) url.searchParams.set('forge','1');
    else url.searchParams.delete('forge');
    url.searchParams.delete('item');
    url.searchParams.delete('choice');
    history.replaceState(history.state,'',url);
    displayMode();
  }
  toggle.onclick=()=>{forge=!forge;syncMode();};
  controls.oninput=()=>render();
  root.querySelector('.forge-count button').onclick=()=>{
    search.value=type.value=material.value=mode.value='';
    forge=false;
    syncMode();
    search.focus({preventScroll:true});
  };

  function preview(node) {
    const row=rows[node.closest('[data-row]').dataset.row];
    const v=row.versions.find(v=>v.choice===Number(node.dataset.choice));
    return uniqueCard(row,v,version);
  }
  function openItem(node) {
    const row=rows[node.closest('[data-row]').dataset.row];
    const slug=row.recipe?.status==='미확인 원자료'?'Runeforging':row.item.id;
    const region={ko:'kr',en:'us',ja:'jp'}[locale()];
    const body=preview(node);
    body.querySelector('strong').id='unique-name';
    dialog.innerHTML=`<button class="square" data-close aria-label="닫기">${icon('close',17)}</button>
      <div class="forge-links"><a href="https://poe2db.tw/${region}/${esc(slug)}" target="_blank" rel="noopener">PoE2DB ${icon('external',14)}</a>
      <button type="button">${icon('share',15)}공유</button></div>`;
    dialog.prepend(body);
    dialog.querySelector('.forge-links button').onclick=()=>share({id:row.item.id,name:row.name},Number(node.dataset.choice));
    dialog.showModal();
    dialog.scrollTop=0;
  }
  const dispose=mountHoverCards(list,'.unique-tile',node=>!dialog.open && preview(node));
  signal.addEventListener('abort',dispose,{once:true});
  document.addEventListener('guide-language',()=>{
    if (dialog.open) dialog.close();
    displayMode(false);
  },{signal});
  list.onclick=e=>{
    const node=e.target.closest('.unique-tile');
    if (node) openItem(node);
  };
  displayMode(false);
  const index=rows.findIndex(row=>row.item.id===params.get('item'));
  if (index!==-1) {
    const row=list.children[index];
    const requested=Number(params.get('choice'));
    const i=requested===2 && rows[index].recipe?.steps.length===2?1:requested;
    const node=(params.has('choice') && row.querySelector(`[data-choice="${i}"]`))||row.querySelector('button');
    node.scrollIntoView({block:'center',behavior:'instant'});
    openItem(node);
  }
}
