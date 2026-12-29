import { languageReady, locale, localizedUrl, sourceText, t } from './i18n.js';

import { icon } from './icons.js';
import { directoryMenu, directorySearch, homeMarkup, patchLink, scrollHint, tipLink, toolLink } from './navigation.js';
import { tipsFor } from './tips.js';
import { farmFor } from './farming.js';
import { guidePages, pageKey } from './guide-pages.js';
import { matchesPatch, patches, patchTypes } from './patches.js';
import { entryGuide, mountTipMedia, renderBosses, renderCampaign, renderMapping, renderStreamers } from './guides.js';
import { selectedChapter } from './endgame.js';
import { campaignFor, rewardLocations } from './campaign.js';
import { guideUniquePreview, mountUniques } from './runeforging.js';
import { mountTipArt, pictureUrl } from './tip-art.js';
import { markGuideTerms, setupTermTooltip } from './term-tooltip.js';

import { mountCraft, mountBaseExamples } from './crafting.js';

import { guideImage } from './catalog.js';
import { localSearch } from './desktop.js';
const $ = selector => document.querySelector(selector);
const all = selector => [...document.querySelectorAll(selector)];
const app = $('#app');
const detail = $('#detail');
const hideTermTooltip=setupTermTooltip();

let toastTimer,disposeSidebar,disposeDirectory,disposePanel,pageEvents,directorySearchBox;
const external = (href, text) => `<a class="out" target="_blank" rel="noopener" href="${href}">${text}${icon('external',15)}</a>`;

const closeButton = `<button class="square" data-close aria-label="닫기">${icon('close')}</button>`;
const dialogHeader = name => `<div class="dialog-head"><h2 id="detailTitle">${name}</h2>${closeButton}</div>`;

function toast(msg) {
  $('#toast').textContent = msg;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $('#toast').textContent = '', 2300);
}

function bindDirectorySearch(nav,v,topics,campaign) {
  const field=nav.querySelector('.directory-search input');
  const results=nav.querySelector('#directory-results');
  const links=nav.querySelector('.section-links');
  const scroll=nav.querySelector('.section-scroll');
  let find,language,position=0;
  function clear() {
    field.value='';
    if (results.hidden) return;
    results.hidden=true;
    results.replaceChildren();
    links.hidden=false;
    scroll.scrollTop=position;
  }
  function search() {
    if (!field.value.trim()) return clear();
    if (!find||language!==locale()) {
      language=locale();
      find=directorySearch(v,topics,campaign,pageDirectory());
    }
    if (results.hidden) position=scroll.scrollTop;
    const matches=find(field.value);
    const status=document.createElement('p');
    status.setAttribute('role','status');
    status.textContent=matches.length?t('검색 결과')+' · '+matches.length:t('일치하는 글이 없습니다.');
    results.replaceChildren(status,...matches.map(({title,url,group})=>{
      const link=document.createElement('a');
      link.setAttribute('href',url);
      link.textContent=title;
      if (group) {
        const label=document.createElement('small');
        label.textContent=group;
        link.prepend(label);
      }
      return link;
    }));
    links.hidden=true;
    results.hidden=false;
    scroll.scrollTop=0;
  }
  field.oninput=search;
  nav.onkeydown=e=>{
    if (results.hidden||e.isComposing||e.keyCode===229) return;
    const item=e.target.closest('#directory-results a');
    if (e.target!==field&&!item) return;
    if (e.key==='Escape') {
      e.preventDefault();
      clear();
      field.focus();
    } else if (e.key==='Enter'&&!item) {
      e.preventDefault();
      results.querySelector('a')?.click();
    } else if (e.key==='ArrowDown'||e.key==='ArrowUp') {
      e.preventDefault();
      if (e.key==='ArrowDown') (item?item.nextElementSibling:results.querySelector('a'))?.focus();
      else if (item) (item.previousElementSibling.matches('a')?item.previousElementSibling:field).focus();
    }
  };
  const outside=e=>{if (!results.hidden&&!nav.contains(e.target)) clear();};
  document.addEventListener('pointerdown',outside);
  document.addEventListener('guide-language',clear);
  return {clear,dispose(){
    document.removeEventListener('pointerdown',outside);
    document.removeEventListener('guide-language',clear);
  }};
}

function header(version='') {
  const versions=[['1.0','1.0']];
  const v=version||versions[0][0], topics=tipsFor(v), params=new URLSearchParams(location.search);
  const campaign=campaignFor(v);
  const act=campaign.find(a=>a.id===params.get('act'))||campaign[0];
  const farm=farmFor(params);
  const actPage=act?.id==='endgame'?'endgame-'+selectedChapter(params).id:'campaign-'+act?.id;
  const page=params.has('craft')?'craft':params.has('act')?actPage:params.has('bosses')?bossDestination(params):farm?'farm-'+farm.id:params.has('mapping')||params.has('farm')?'mapping':
    params.has('streamers')?'streamers':params.has('patches')?'patches':topics.find(t=>t.id===params.get('tip'))?.id||'campaign-1';
  const nav=$('#section-nav');
  const key=versions.length===1?v:version;
  if (nav.dataset.version!==key) {
    nav.dataset.version=key;
    disposeSidebar?.();
    nav.innerHTML=directoryMenu(v,version,page,topics,campaign);
    disposeSidebar=watchScroll($('#section-scroll'),$('.section-content'),$('.section-more'));
    directorySearchBox?.dispose();
    directorySearchBox=bindDirectorySearch(nav,v,topics,campaign);
    nav.onclick=event=>{
      const heading=event.target.closest('[data-main][aria-expanded]');
      if (!heading||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey) return;
      const open=heading.getAttribute('aria-expanded')==='true';
      if (!open && heading.href!==location.href) return;
      event.preventDefault();
      heading.setAttribute('aria-expanded',String(!open));
      heading.nextElementSibling.hidden=open;
      if (!open) requestAnimationFrame(revealSelection);
    };
    nav.querySelector('select').onchange=event=>{
      const picker=event.target;
      const target=[...nav.querySelectorAll('[data-destination],[data-main]:not([aria-expanded])')]
        .find(a=>(a.dataset.destination||a.dataset.main)===picker.value);
      if (!target || target.target==='_blank') {
        picker.value=nav.dataset.page;
        target?.click();
        return;
      }
      openPage(target.href);
    };
  } else {
    directorySearchBox.clear();
    // Overview links can share their key with their parent group.
    const link=nav.querySelector(`[data-destination="${page}"]`) || nav.querySelector(`[data-main="${page}"]`);
    const heading=link.closest('.section-entries')?.previousElementSibling||link;
    nav.querySelector('[aria-current]')?.removeAttribute('aria-current');
    if (link!==heading || !link.hasAttribute('aria-expanded')) link.setAttribute('aria-current','page');
    for (const group of nav.querySelectorAll('[aria-expanded]')) {
      group.setAttribute('aria-expanded',String(group===heading));
      group.nextElementSibling.hidden=group!==heading;
    }
    nav.querySelector('select').value=page==='bosses'?'':page;
    nav.querySelector('.section-picker .icon').replaceWith(heading.querySelector('.icon').cloneNode(true));
  }
  nav.dataset.page=page==='bosses'?'':page;
  requestAnimationFrame(revealSelection);
}

function revealSelection() {
  const nav=$('#section-scroll');
  const link=nav.querySelector('[aria-current]')||nav.querySelector('[aria-expanded="true"]');
  if (!link?.offsetHeight) return;
  const {top,bottom}=nav.getBoundingClientRect();
  const visibleHeight=Math.min(bottom,innerHeight)-top;
  const y=link.getBoundingClientRect().top-top;
  if (y<0 || y+link.offsetHeight+44>visibleHeight)
    nav.scrollTop+=y-visibleHeight/2;
}

function bossDestination(params) {
  const id=params.get('bosses');
  if (/^[1-6]$/.test(id)) return 'act'+id;
  return ['maps','deadly','fortress'].includes(id)?id:'bosses';
}


function renderTip(version,topics,tip,root=app) {
  const inline=root!==app;
  if (!inline) header(version);
  const uniques=tip.id==='uniques';
  if (!inline) document.title=`${tip.title} · ${version} ${tip.group} | POE2 Beginner’s Guide`;
  function related(links) {
    return `<div class="tip-related">${links.map(([id,hint,filters])=>{
      const target=topics.find(t=>t.id===id);
      const image=target.marker?`<img src="${pictureUrl(version,target.marker)}" loading="lazy" alt="">`:icon(target.icon,20);
      const href=tipLink(version,id)+(filters?'&'+new URLSearchParams(filters):'');
      return `<a href="${href}">${image}
        <span><strong>${target.title}</strong><small>${hint}</small></span>${icon('right',16)}</a>`;
    }).join('')}</div>`;
  }
  function siteList(sites) {
    return `<div class="tip-related site-list">${sites.map(([name,url,language,hint])=>
      `<a href="${url}" target="_blank" rel="noopener noreferrer" title="${new URL(url).hostname} · 새 탭에서 열기">
        <span><strong>${name}<span>${language}</span></strong><small>${hint}</small></span>${icon('external',16)}
      </a>`).join('')}</div>`;
  }
  const categories=tip.sections.filter(part=>part.sites);
  const further=tip.sources.filter(([, ,hint])=>hint).map(([name,url,hint])=>
    [name,url,new URL(url).hostname.replace(/^www\./,''),hint]);
  const credits=tip.sources.filter(([, ,hint])=>!hint);
  const filters=categories.length?`<div class="site-filters" role="group" aria-label="사이트 분류">
    <button aria-pressed="true">전체 ${categories.flatMap(part=>part.sites).length}</button>
    ${categories.map(part=>`<button aria-pressed="false">${part.title}</button>`).join('')}
  </div>`:'';
  function table([columns,...rows]) {
    return `<table><thead><tr>${columns.map(col=>`<th scope="col">${col}</th>`).join('')}</tr></thead>
      <tbody>${rows.map(([label,...cells])=>`<tr><th scope="row">${label}</th>${cells.map(c=>`<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
  }
  function mapLinks(keys) {
    const locations=rewardLocations(version,keys);
    if (!locations.length) return '';
    return `<nav class="reward-locations" aria-label="보상 위치 지도">
      <strong>${icon('compass',16)}지도에서 보기</strong>
      ${locations.map(({label,href})=>`<a href="${href}">${label}</a>`).join('')}
    </nav>`;
  }
  const sections=tip.sections.map((part,i)=>{
    const heading=`<h2>${part.item?`<img class="item-icon" alt="" src="${guideImage(version,'items/'+part.item+'.webp')}">`:'<i class="ornament"></i>'}${part.title}</h2>`;
    const body=`${part.text?`<p>${part.text}</p>`:''}
    ${part.scene?`<div class="league-media" data-scene="${i}"></div>`:''}
    ${part.pictures||part.diagram?`<div data-art="${i}"></div>`:''}
    ${part.steps?`<ol>${part.steps.map(step=>`<li>${step}</li>`).join('')}</ol>`:''}
    ${part.table?table(part.table):''}
    ${part.bases?`<div class="base-examples" data-base-examples="${i}"></div>`:''}
    ${part.maps?mapLinks(part.maps):''}
    ${part.links?related(part.links):''}
    ${part.sites?siteList(part.sites):''}
    ${part.note?`<p class="tip-note">${icon('light',18)}${part.note}</p>`:''}
    ${part.clip?`<div data-section-video="${i}"></div>`:''}`;
    if (part.fold) return `<details class="overview-fold"${part.open?' open':''}><summary>${heading}${icon('down',18)}</summary>${body}</details>`;
    return `<section>${heading}${body}</section>`;
  }).join('');
  root.innerHTML=`<div class="${inline?'tip-inline':'wrap tip-layout'}">
    <article class="tip-article" data-tip-id="${tip.id}">
      <header>
        <div class="tip-meta">${version} ${tip.parent?`<a href="${tipLink(version,tip.parent)}">${tip.group} 목록</a>`:`<span>${tip.group}</span>`}
          ${tip.subgroup?`<span>${tip.subgroup}</span>`:''}
        </div>
        ${inline?`<h3>${tip.title}</h3>`:`<h1>${tip.title}</h1>`}
        <p>${tip.summary}</p>
        ${entryGuide(version,tip)}
        ${filters}
      </header>
      ${uniques?'<div id="uniques"></div>':''}
      ${sections}
      ${tip.tool||further.length?`<section class="tip-more">
        <h2>더 알아보기</h2>
        ${toolLink(tip.tool)}
        ${further.length?siteList(further):''}
      </section>`:''}
      ${credits.length?`<details class="tip-references"><summary>참고 자료 ${credits.length}개 ${icon('down',14)}</summary>
        <div>${credits.map(([label,url])=>external(url,label)).join('')}</div></details>`:''}
    </article>
  </div>`;
  const shareTip=()=>{};
  mountTipArt(root,tip,version,detail,dialogHeader);
  const disposeMedia=mountTipMedia(root,version,tip,external,detail,dialogHeader);
  if (!inline&&disposeMedia) disposePanel=disposeMedia;
  if (tip.sections.some(s=>s.bases)) mountBaseExamples(root.querySelector('.tip-article'),version,tip.sections);
  if (uniques) {
    pageEvents=new AbortController();
    mountUniques(root.querySelector('#uniques'),version,shareTip,pageEvents.signal);
  }
  if (categories.length) {
    const buttons=[...root.querySelectorAll('.site-filters button')];
    const lists=root.querySelectorAll('.site-list');
    buttons.forEach((button,index)=>{
      button.onclick=()=>{
        for (const other of buttons) other.setAttribute('aria-pressed',String(other===button));
        lists.forEach((list,i)=>list.closest('section').hidden=index!==0 && i+1!==index);
      };
    });
  }
}

function renderPatches(version,post) {
  header(version);
  const entries=patches.filter(p=>(!version || p.version===version) && (post==='all' || String(p.post)===post));
  const single=post!=='all';
  document.title=(single && entries.length ? entries[0].title+' · ' : '')+'패치 히스토리 | POE2 Beginner’s Guide';
  const kinds=[['','전체'],...Object.entries(patchTypes)];
  function record(entry) {
    const {published,title,summary,type,post,ko,maintenance,items,note}=entry;
    const [date,time]=published.split('T');
    return `<article class="patch-entry ${type}">
      <time datetime="${published}+09:00">${date.replaceAll('-','.')}<span>${time}</span></time>
      <div class="patch-body">
        <div class="patch-title"><span>${patchTypes[type]}</span><h2>${title}</h2>
          <button data-share-patch="${post}" aria-label="${title} 공유">${icon('share',16)}공유</button></div>
        <p>${summary}</p>
        ${items?`<dl>${items.map(([name,text])=>`<div><dt>${name}</dt><dd>${text}</dd></div>`).join('')}</dl>`:''}
        ${note?`<p class="patch-note">${icon('info',17)}${note}</p>`:''}
        <div class="patch-sources">${external('https://pathofexile2.com/community/post/'+post,'GGG 원문')}
          ${ko?external('https://poe2.kakaogames.com/kr/community/post/'+ko,'한국어 공지'):''}
          ${maintenance?external('https://poe2.kakaogames.com/kr/community/post/'+maintenance,'점검 완료 공지'):''}</div>
      </div>
    </article>`;
  }
  app.innerHTML=`<div class="wrap catalog patch-history">
    <div class="catalog-heading"><h1>패치 히스토리</h1>
      ${single?`<a href="${patchLink(version)}">전체 기록 보기</a>`:''}</div>
    <p class="patch-caption">GGG 발표 시각 · 한국 시간 기준${single?'':'<span role="status"></span>'}</p>
    ${single?'':`<div class="patch-tools">
      <div class="site-filters" role="group" aria-label="발표 유형">${kinds.map(([key,label])=>
        `<button data-kind="${key}" aria-pressed="${!key}">${label}</button>`).join('')}</div>
      <label class="tip-search">${icon('search',17)}<input type="search" aria-label="패치 검색" placeholder="버전, 날짜, 스킬, 콘텐츠 검색"></label>
    </div>`}
    <div class="patch-feed">${entries.map(record).join('')}</div>
    <p class="empty" role="status" ${entries.length?'hidden':''}>${single?'해당 공지를 찾을 수 없습니다.':'일치하는 패치가 없습니다.'}</p>
  </div>`;
  if (single) return;
  const input=$('.patch-tools input'), buttons=all('.patch-tools button'), rows=all('.patch-entry');
  function filter() {
    const kind=buttons.find(b=>b.getAttribute('aria-pressed')==='true').dataset.kind;
    rows.forEach((row,i)=>row.hidden=!matchesPatch(entries[i],kind,input.value));
    const count=rows.filter(row=>!row.hidden).length;
    $('.patch-caption span').textContent=' · '+count+'건';
    $('.patch-history .empty').hidden=count>0;
  }
  for (const button of buttons) button.onclick=()=>{
    for (const b of buttons) b.setAttribute('aria-pressed',b===button);
    filter();
  };
  input.oninput=filter;
  filter();
}

// The sidebar sticks to the viewport after the site header scrolls out.
const siteHeader=$('.top');
const sidebar=$('#section-nav');
function fitSidebar() {
  const offset=Math.max(0,siteHeader.getBoundingClientRect().bottom)+'px';
  if (sidebar.style.getPropertyValue('--header-offset')!==offset)
    sidebar.style.setProperty('--header-offset',offset);
}
window.addEventListener('scroll',fitSidebar,{passive:true});
new ResizeObserver(fitSidebar).observe(siteHeader);
fitSidebar();

function watchScroll(scroll,content,more) {
  const page=scroll===document.scrollingElement;
  const events=page?document:scroll;
  let frame;
  function stopHover() {
    cancelAnimationFrame(frame);
  }
  more.onpointerenter = event => {
    if (event.pointerType !== 'mouse') return;
    // Ignore brief passes over the arrow. Accumulate subpixels on high-refresh displays.
    const start = performance.now() + 150;
    const top = scroll.scrollTop;
    function advance(now) {
      if (now > start) scroll.scrollTop = top + (now - start) * .09;
      frame = requestAnimationFrame(advance);
    }
    frame = requestAnimationFrame(advance);
  };
  more.onpointerleave = more.onpointercancel = stopHover;
  more.onwheel = event => {
    stopHover();
    if (page || event.ctrlKey || !event.deltaY) return;
    event.preventDefault();
    const unit=event.deltaMode===1?16:event.deltaMode===2?scroll.clientHeight:1;
    scroll.scrollTop+=event.deltaY*unit;
  };
  window.addEventListener('blur',stopHover);
  function update() {
    const atEnd = !scroll.clientHeight || scroll.scrollHeight - scroll.clientHeight - scroll.scrollTop <= 1;
    if (atEnd) {
      stopHover();
      if (document.activeElement === more) (page?app:scroll).focus({preventScroll:true});
    }
    more.hidden = atEnd;
  }
  more.onclick = () => {
    stopHover();
    scroll.scrollBy({
      top:scroll.clientHeight * .85,
      behavior:matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth'
    });
  };
  events.addEventListener('scroll',update,{passive:true});
  const observer = new ResizeObserver(update);
  if (page) window.addEventListener('resize',update);
  else observer.observe(scroll);
  observer.observe(content);
  update();
  return () => {
    stopHover();
    more.hidden=true;
    events.removeEventListener('scroll',update);
    if (page) window.removeEventListener('resize',update);
    window.removeEventListener('blur',stopHover);
    observer.disconnect();
  };
}


let directory, directoryLanguage;
function pageDirectory() {
  if (directoryLanguage!==locale()) {
    directoryLanguage=locale();
    directory=guidePages(t,locale());
  }
  return directory;
}

function renderCatalog(params) {
  const version="1.0";
  if (params.has('craft')) {
    header(version);
    const v=version||'1.0';
    pageEvents=new AbortController();
    return mountCraft(app,v,params,{signal:pageEvents.signal,detail,dialogHeader,toast,league:'레이클라스트의 정복자들'});
  }
  if (params.has('act') || params.has('bosses') || params.has('mapping') || params.has('farm') || params.has('streamers')) {
    header(version);
    if (version && version!=='1.0') {
      document.title='공략 | POE2 Beginner’s Guide';
      app.innerHTML='<p class="empty">이 버전의 공략은 아직 없습니다.</p>';
      return;
    }
    if (params.has('streamers')) return renderStreamers(app,params,external,onPageShown);
    if (params.has('act')) {
      const v=version||'1.0';
      disposePanel=renderCampaign(app,params,external,detail,dialogHeader,
        (root,tip)=>renderTip(v,tipsFor(v),tip,root));
      return;
    }
    if (params.has('bosses')) return renderBosses(app,params,external,detail,dialogHeader,()=>{
      header(version);
      onPageShown();
    });
    disposePanel=renderMapping(app,params,external,detail,dialogHeader);
    return;
  }
  if (params.has('patches')) return renderPatches(version,params.get('patches')||'all');
  if (params.has('tip')) {
    const v=version || '1.0';
    const topics=tipsFor(v);
    const tip=topics.find(t=>t.id===params.get('tip'));
    if (tip) return renderTip(v,topics,tip);
  }

  params.delete('tip');params.set('act','1');return renderCatalog(params);
}
function openArchive() {
  const version = '1.0';
  detail.innerHTML = dialogHeader(version+' 스킬·패시브 검색')+`
    <p class="archive-count"></p>
    <div class="archive-filter">
      <select aria-label="자료 분류"><option value="skill">스킬</option><option value="support">보조 젬</option><option value="passive">패시브</option></select>
      <input aria-label="자료 검색" placeholder="한글 또는 영문 이름" autofocus>
    </div>
    <div class="archive-title" role="status"></div>
    <div class="archive-results"></div>
    <button class="archive-more" hidden>더 보기</button>`;
  const select = $('.archive-filter select'), query = $('.archive-filter input');
  const results = $('.archive-results'), more = $('.archive-more'), title = $('.archive-title');
  const count = $('.archive-count');
  const base = 'api/versions/'+version;
  let request, timer;
  async function list(append=false) {
    request?.abort();
    const current = request = new AbortController();
    const passive = select.value==='passive';
    const params = new URLSearchParams({q:query.value.trim(),limit:20,offset:append?results.childElementCount:0});
    if (!passive) params.set('kind',select.value);
    more.hidden=true;
    try {
      const data=await localSearch(base,passive,params,current.signal);
      if (!append) results.replaceChildren();
      for (const item of data.items) {
        const article = document.createElement('article');
        const name = document.createElement('b'), description = document.createElement('p');
        const clean = s => s.replace(/\[([^\]|]+)\|([^\]]+)\]/g,'$2').replace(/<[^>]+>|[\[\]{}]/g,'');
        name.textContent = clean(item.name||'이름 없음')+(item.tier?' · '+item.tier+'등급':'');
        const text = passive ? [...(item.stats||[]), ...(item.variantEffects||[]).flatMap(v=>v.stats||[]),item.grantedSkill?.secDescrText].filter(Boolean).join('\n') : item.description;
        description.textContent = clean(text || (item.isJewelSocket?'주얼 슬롯':'원본에 별도 설명이 없습니다.'));
        article.append(name,description);
        results.append(article);
      }
      title.textContent = `검색 결과 ${data.total.toLocaleString('ko-KR')}개`;
      more.hidden = results.childElementCount>=data.total;
    } catch (error) {
      if (!current.signal.aborted) title.textContent='자료를 불러올 수 없습니다.';
    }
  }
  fetch(base).then(r=>r.json()).then(({counts})=>{
    count.textContent=`스킬 ${counts.skills} · 보조 젬 ${counts.supports} · 패시브 ${counts.nodes.toLocaleString('ko-KR')}`;
  }).catch(()=>{ count.textContent=''; });
  select.onchange = ()=>list();
  query.oninput = ()=>{ clearTimeout(timer); timer=setTimeout(()=>list(),160); };
  more.onclick = ()=>list(true);
  detail.addEventListener('close',()=>{ clearTimeout(timer); request?.abort(); },{once:true});
  detail.showModal();
  list();
}


let entryIndex=history.state?.entryIndex??0;
function navigate(params,{replace=false,...state}={}) {
  const url = new URL(location.href);
  url.hash='';
  url.search = new URLSearchParams(params);
  if (replace) return history.replaceState({...state,entryIndex},'',localizedUrl(url));
  history.replaceState({...history.state,entryIndex},'');
  history.pushState({...state,entryIndex:++entryIndex},'',localizedUrl(url));
}
function openPage(href) {
  const url=localizedUrl(href);
  if (url.href!==location.href) {
    navigate(url.searchParams);
    renderPage();
  }
  window.scrollTo({top:0,behavior:'instant'});
  return true;
}
function closeMenus(except) {
  all('.menu[open]').forEach(m => { if (m!==except) m.open=false; });
}
document.addEventListener('click', e => {
  closeMenus(e.target.closest('summary')?.closest('.menu'));
  const link=e.target.closest('#section-nav a[href],#app a[href],a.brand');
  if (link && !e.defaultPrevented && e.button===0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey &&
      !link.target && !link.hasAttribute('download') && /^(\?|\.\/)/.test(link.getAttribute('href'))) {
    const url=new URL(link.href);
    if (url.origin===location.origin && url.pathname===location.pathname && !url.hash) {
      e.preventDefault();
      const inArticle=app.contains(link);
      const result=link.closest('#directory-results');
      if (openPage(url) && (inArticle||result)) {
        if (result) directorySearchBox.clear();
        app.focus({preventScroll:true});
      }
      return;
    }
  }
  if (e.target.matches('dialog')) {
    const r=e.target.getBoundingClientRect();
    if(e.clientX<r.left||e.clientY<r.top||e.clientX>r.right||e.clientY>r.bottom) e.target.close();
  }
  const button=e.target.closest('button');
  if (!button) return;
  const d=button.dataset;
  if ('close' in d) return button.closest('dialog').close();

  if ('archive' in d) return openArchive();
});
app.tabIndex=-1;
app.insertAdjacentHTML('afterend',scrollHint('page','app','본문 아래로 스크롤'));

function onPageShown(){
  const page=pageDirectory().get(pageKey(new URLSearchParams(location.search)));
  if(page)document.title=page.title;
}
function renderPage(){
  hideTermTooltip();
  disposeDirectory?.();
  disposePanel?.();
  disposePanel=undefined;
  pageEvents?.abort();
  pageEvents=undefined;
  renderCatalog(new URLSearchParams(location.search));
  disposeDirectory=watchScroll(document.scrollingElement,document.body,$('.page-more'));
  onPageShown();
}
window.addEventListener('popstate',event=>{
  entryIndex=event.state?.entryIndex??0;
  detail.close();
  renderPage();
});
await languageReady;
document.addEventListener('guide-language',onPageShown);
renderPage();
