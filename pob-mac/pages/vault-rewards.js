import { guideImage } from './catalog.js';
import { locale, t } from './i18n.js';
import { icon } from './icons.js';
import { artwork, loadItems, loadRecipes, uniqueCard, uniqueRows } from './runeforging.js';
import { loadNodes } from './tree.js';

const version='1.0';
const notes={
  World:'황혼 열쇠 4,000회 개봉 기록에서 확인한 147종과 별도 자료의 예시 2종입니다. 전체 목록이나 확률을 뜻하지 않습니다.',
  Sanctum4:'기존 열쇠의 지정 보상입니다. 열쇠를 얻는 데 필요한 유물은 현재 드롭되지 않습니다.',
  Sanctum5:'세케마의 결의는 장착할 수 있는 주얼에 따라 반지 이름이 다릅니다. 주얼 종류와 저항 조건을 비교하세요.'
};
const named=id=>id.startsWith('Sanctum')||id==='Azmeri';
export function vaultButton(icon) {
  const id=icon.replace('TwilightOrderReliquaryKey','');
  if (id==='Sanctum1') return '';
  const label=id==='World'?'개봉 예시 보기':named(id)?'보상 옵션 보기':'보상 후보 보기';
  return `<button type="button" class="vault-open" data-rewards="${id}" aria-haspopup="dialog">
    <span class="vault-preview" aria-hidden="true"></span><span>${label}</span><small></small>
  </button>`;
}

function summary(id) {
  if (notes[id]) return notes[id];
  return named(id)?'열쇠에 지정된 고유 아이템입니다.':
    '해당 콘텐츠의 전용 고유 아이템 후보입니다. 후원자가 포일로 등록한 항목만 상자에서 나올 수 있습니다.';
}

export function mountVaultRewards(root) {
  if (!root) return;
  const buttons=[...root.querySelectorAll('[data-rewards]')];
  const dialog=document.createElement('dialog');
  dialog.className='vault-dialog';
  dialog.setAttribute('aria-labelledby','vault-title');
  dialog.innerHTML=`<header><button type="button" class="square" data-close aria-label="닫기" autofocus>${icon('close',18)}</button>
      <h2 id="vault-title"></h2><p></p>
      <label>${icon('search',16)}<input type="search" placeholder="이름 · 기본 유형 · 옵션" aria-label="이름 · 기본 유형 · 옵션"><output aria-live="polite"></output></label>
    </header><div class="vault-results"></div>
    <footer>이미지는 게임 내 기본 아이콘입니다. 포일 색상과 실제 옵션 수치는 달라질 수 있습니다.</footer>`;
  document.body.append(dialog);
  const search=dialog.querySelector('input'),list=dialog.querySelector('.vault-results');
  const count=dialog.querySelector('output');
  dialog.onclose=()=>{
    search.oninput=null;
    list.replaceChildren();
  };

  let active,pending,disposed;
  const pools=new Map();
  function draw({recipes,tips,examples}) {
    const id=active.dataset.rewards;
    const pool=pools.get(id);
    const rows=uniqueRows(pool,recipes,{q:search.value});
    count.textContent=rows.length+' / '+pool.size;
    const cards=rows.map(row=>{
      const card=uniqueCard(row,row.versions[0],version);
      if (id==='World') {
        const tag=document.createElement('small');
        tag.className='vault-source';
        tag.textContent=t(examples[row.item.id]||'개봉 기록');
        card.querySelector('.unique-head small').append(tag);
      }
      if (locale()==='ko' && tips[row.item.id]) {
        const tip=document.createElement('p');
        tip.className='vault-tip';
        tip.textContent=tips[row.item.id];
        card.querySelector('.unique-head').after(tip);
      }
      return card;
    });
    list.replaceChildren(...cards);
    if (!cards.length) list.textContent=t('일치하는 고유 아이템이 없습니다.');
    list.scrollTop=0;
  }
  async function load() {
    const [data,items,recipes]=await Promise.all([
      loadNodes(guideImage(version,'vault-rewards.json')),loadItems(version),loadRecipes(version)
    ]);
    if (disposed) return;
    const catalog=new Map([...items,...data.legacy].map(i=>[i.id,i]));
    for (const button of buttons) {
      const id=button.dataset.rewards;
      const ids=data.groups[id];
      const pool=new Map(ids.map(key=>[key,catalog.get(key)]));
      pools.set(id,pool);
      const preview=button.querySelector('.vault-preview');
      preview.replaceChildren(...ids.slice(0,3).map(key=>{
        const item=pool.get(key);
        return artwork({item,name:item[locale()].name},version);
      }));
      button.querySelector('small').textContent=ids.length+'종';
    }
    return {...data,recipes};
  }
  function prepare() {
    return pending??=load().catch(error=>{pending=null;throw error;});
  }
  async function open(button) {
    active=button;
    const id=button.dataset.rewards;
    dialog.querySelector('h2').textContent=button.closest('.vault-key').querySelector('strong').textContent;
    dialog.querySelector('header p').textContent=t(summary(id));
    dialog.classList.toggle('single',pools.get(id)?.size===1);
    search.closest('label').hidden=true;
    search.value='';
    list.textContent=t('고유 아이템을 불러오는 중입니다.');
    if (!dialog.open) dialog.showModal();
    try {
      const data=await prepare();
      if (disposed||!dialog.open||active!==button) return;
      const size=pools.get(id).size;
      dialog.classList.toggle('single',size===1);
      search.closest('label').hidden=size<4;
      search.oninput=()=>draw(data);
      draw(data);
    } catch {
      if (disposed||!dialog.open||active!==button) return;
      list.textContent=t('고유 아이템을 불러오지 못했습니다.');
      const retry=document.createElement('button');
      retry.textContent=t('다시 시도');
      retry.onclick=()=>open(button);
      list.append(retry);
    }
  }
  for (const button of buttons) button.onclick=()=>open(button);
  // The same map also appears on other tabs. Load artwork only near the key list.
  const observer=new IntersectionObserver(entries=>{
    if (!entries.some(entry=>entry.isIntersecting)) return;
    observer.disconnect();
    prepare().catch(()=>{}); // The button retries with a visible error if still offline.
  },{rootMargin:'300px'});
  observer.observe(root);
  return ()=>{
    disposed=true;
    observer.disconnect();
    if (dialog.open) dialog.close();
    dialog.remove();
  };
}
