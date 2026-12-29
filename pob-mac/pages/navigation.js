import { atlasGroup, tipSearchText } from './tips.js';
import { searchTerms } from './i18n.js';
import { pageKey } from './guide-pages.js';
import { atlasBasics, farms, farmStages } from './farming.js';
import { actTitle, actLink } from './campaign.js';
import { chapters, endgameTitle } from './endgame.js';
import { icon } from './icons.js';

export const tipLink = (version,id) => '?'+new URLSearchParams({version,tip:id});
function rowGroups(rows) {
  const groups=new Map();
  for (const row of rows) {
    if (!groups.has(row.subgroup)) groups.set(row.subgroup,[]);
    groups.get(row.subgroup).push(row);
  }
  return [...groups];
}

export function patchLink(version='',post='all') {
  return '?'+new URLSearchParams(version?{version,patches:post}:{patches:post});
}

function directoryGroups(v,version,topics,campaign) {
  const link=(key,id)=>'?'+new URLSearchParams({version:v,[key]:id});
  const direct=(id,title,glyph,url)=>({id,title,glyph,url});
  const topic=t=>({id:t.id,title:t.title,url:tipLink(v,t.id),subgroup:t.subgroup,tool:t.tool});
  const group=(id,title,glyph)=>({id,title,glyph,rows:topics.filter(t=>t.group===title).map(topic)});
  const farmOrder=Object.values(farmStages);
  const farmingRows=[
    {id:'mapping',title:atlasBasics,url:link('mapping','core'),subgroup:farmStages.basic},
    ...(v==='1.0'?farms.map(f=>({id:'farm-'+f.id,title:f.title,url:link('farm',f.id),subgroup:f.subgroup})):[]),
    ...topics.filter(t=>t.group===atlasGroup).map(topic)
  ].sort((a,b)=>farmOrder.indexOf(a.subgroup)-farmOrder.indexOf(b.subgroup));
  const shortcuts=[
    ...(v==='1.0'?[direct('craft','제작 시뮬레이터','gem',link('craft','1'))]:[]),
    direct('sites','추천 사이트','book',tipLink(v,'sites')),
    ...(v==='1.0'?[direct('streamers','추천 스트리머','stream',link('streamers','kr'))]:[]),
    direct('patches','패치 히스토리','calendar',patchLink(version))
  ];
  const sections=[
    {id:'campaign',title:'액트 가이드',glyph:'compass',rows:campaign.filter(act=>act.id!=='endgame').map(act=>({
      id:'campaign-'+act.id,title:actTitle(act),url:actLink(v,act)
    }))},
    ...(topics.some(t=>t.id==='ascendancy')?[direct('ascendancy','전직 가이드','tree',tipLink(v,'ascendancy'))]:[]),
    {id:'endgame',title:endgameTitle,glyph:'route',rows:v==='1.0'?chapters.map(chapter=>({
      id:'endgame-'+chapter.id,title:chapter.label,
      url:link('act','endgame')+(chapter.id==='start'?'':'&chapter='+chapter.id)
    })):[]},
    direct('hideout','개인 은신처','home',tipLink(v,'hideout')),
    {id:'bosses',title:'보스 공략',glyph:'swords',rows:[
      ...[1,2,3,4,5,6].map(n=>[String(n),n+'장 보스']),
      ['maps','지도 보스'],['deadly','강력한 지도 보스'],['fortress','성채·요새']
    ].map(([key,title])=>({
      id:Number(key)?'act'+key:key,title,url:link('bosses',key)
    }))},
    group('rewards','캠페인 보상','flag'),
    group('league','리그 콘텐츠','layers'),
    group('core-content','상시 콘텐츠','gem'),
    {id:'farming',title:atlasGroup,glyph:'compass',rows:farmingRows},
    group('crafting','장비 제작','anvil'),
    ...topics.filter(t=>t.id==='uniques').map(t=>direct(t.id,t.title,t.icon,tipLink(v,t.id))),
    group('combat','전투와 조작','target')
  ].filter(item=>item.url||item.rows.length);
  return {shortcuts,sections};
}

const compact=value=>value.normalize('NFKC').toLowerCase().replace(/[\s·._-]+/g,'');
const searchable=values=>compact(values.flat(Infinity).filter(Boolean).flatMap(searchTerms).join('|'));

// Index only the public directory. Never read saved builds, notes or account data.
export function directorySearch(v,topics,campaign,pages) {
  const {shortcuts,sections}=directoryGroups(v,v,topics,campaign);
  const entries=[];
  function add({title,url},group='',extra=[],aliases=[]) {
    const params=new URLSearchParams(url);
    const page=pages.get(pageKey(params));
    const topic=topics.find(t=>t.id===params.get('tip'));
    const titles=searchTerms(title).map(compact);
    const label=searchable([title,group,extra]);
    const text=[label,compact([page?.description,...(page?.rows||[]).flatMap(([a,b])=>[a,b])].join('|'))];
    if (topic) {
      text.push(compact(tipSearchText(topic)));
      if (topic.terms) text.push(searchable(topic.terms.map(t=>[t.name,t.english,t.aliases,t.description])));
    }
    entries.push({title,url,group,titles,aliases:aliases.map(compact),label,body:text.join('|')});
  }
  for (const item of [...shortcuts,...sections]) {
    if (!item.rows) {
      add(item);
      continue;
    }
    for (const row of item.rows) {
      // Also match compact Korean queries such as "초반파밍".
      const group=row.subgroup?item.title+' · '+row.subgroup:item.title;
      add(row,group,row.subgroup?[row.subgroup.split(' ')[0]+item.title]:[]);
    }
  }
  return query=>{
    const words=query.trim().split(/\s+/).map(compact).filter(Boolean);
    if (!words.length) return [];
    const phrase=words.join('');
    const score=e=>e.titles.includes(phrase)?0:e.titles.some(t=>t.includes(phrase))?1:
      e.aliases.includes(phrase)?2:words.every(w=>e.label.includes(w))?3:e.body.includes(phrase)?4:5;
    return entries.filter(e=>words.every(w=>e.body.includes(w))).sort((a,b)=>score(a)-score(b));
  };
}

export function toolLink(tool,compact=false,labelText=x=>x) {
  if (!tool) return '';
  const label=compact?labelText(tool.title):`<span><strong>${tool.title}</strong> · ${tool.site}<small>${tool.hint}</small></span>`;
  return `<a class="tip-tool" href="${tool.url}" target="_blank" rel="noopener noreferrer"
    title="${tool.site} · ${labelText('새 탭에서 열기')}">${icon('search',18)}${label}${icon('external',15)}</a>`;
}

// All group headings link to their first page, including without JavaScript.
export function directoryMenu(v,version,page,topics,campaign,labelText=x=>x,href=x=>x) {
  const {shortcuts,sections}=directoryGroups(v,version,topics,campaign);
  const items=[...shortcuts,...sections];
  const current=items.find(item=>item.rows?.some(r=>r.id===page)||item.id===page);
  const active=id=>id===page?' aria-current="page"':'';
  function mainLink({id,title,glyph,url,rows}) {
    const label=`${icon(glyph,17)}<span>${labelText(title)}</span>`;
    if (url) return `<a data-main="${id}" href="${href(url)}"${active(id)}>${label}</a>`;
    const open=current?.id===id;
    const children=rowGroups(rows).map(([subgroup,entries])=>{
      const links=entries.map(row=>
        `<a data-destination="${row.id}" href="${href(row.url)}"${active(row.id)}>${labelText(row.title)}</a>`+toolLink(row.tool,true,labelText)
      ).join('');
      return subgroup?`<div class="nav-group"><h3 class="nav-divider">${labelText(subgroup)}</h3>${links}</div>`:links;
    }).join('');
    return `<a data-main="${id}" href="${href(rows[0].url)}" aria-controls="sub-${id}" aria-expanded="${open}">${label}${icon('right',14)}</a>
      <div class="section-entries" id="sub-${id}"${open?'':' hidden'}>${children}</div>`;
  }
  const option=entry=>`<option value="${entry.id}"${entry.id===page?' selected':''}>${labelText(entry.title)}</option>`;
  function picker(item) {
    if (!item.rows) return option(item);
    return rowGroups(item.rows).map(([subgroup,entries])=>{
      const label=labelText(item.title)+(subgroup?' · '+labelText(subgroup):'');
      return `<optgroup label="${label}">${entries.map(option).join('')}</optgroup>`;
    }).join('');
  }
  return `<label class="tip-search directory-search">${icon('search',16)}
      <input type="search" placeholder="${labelText('검색')}" aria-label="${labelText('가이드 검색')}" aria-controls="directory-results" autocomplete="off" maxlength="100">
    </label>
    <div class="section-scroll" id="section-scroll" tabindex="0">
      <div class="section-content">
        <div id="directory-results" hidden></div>
        <div class="section-links"><div>${shortcuts.map(mainLink).join('')}</div>
        <div>${sections.map(mainLink).join('')}</div></div>
      </div>
    </div>
    ${scrollHint('section','section-scroll','메뉴 아래로 스크롤')}
    <label class="section-picker">${icon(current?.glyph||'menu',17)}
      <select aria-label="${labelText('분류 선택')}">
        <option value="" hidden disabled${page==='bosses'?' selected':''}>${labelText('보스 공략')}</option>
        ${items.map(picker).join('')}
      </select>${icon('down',16)}
    </label>`;
}

export function scrollHint(name,controls,label) {
  return `<button type="button" class="scroll-hint ${name}-more" aria-label="${label}" aria-controls="${controls}" hidden>
    <svg width="44" height="24" viewBox="0 0 44 24" aria-hidden="true" fill="currentColor">
      <path d="M0 10l3-3 3 3-3 3zm38 0 3-3 3 3-3 3z"/>
      <g><path d="M11 5l11 6 11-6-11 9z"/><path opacity=".75" d="M14 13l8 4 8-4-8 7z"/></g>
    </svg>
  </button>`;
}

export function homeMarkup(contents,image,alt='POE2 Beginner’s Guide') {
  return `<div class="guide-home">
      <h1 class="home-art"><img src="${image}" alt="${alt}" fetchpriority="high"></h1>
      <div class="guide-index">${contents}</div>
    </div>`;
}
