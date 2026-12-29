import { localizedUrl } from './i18n.js';
import { icon } from './icons.js';
import { pictureUrl, showPicture } from './tip-art.js';
import { guideImage } from './catalog.js';
import { tipsFor, streamerGroups10 } from './tips.js';
import { atlasBasics, economyBase, farmAllocation, farmFor, farms } from './farming.js';
import { bosses, bossGroups, bossMatches } from './bosses.js';
import { mountAtlas } from './atlas.js';
import { coreMap, positionCoreMap, mountStoryMap, storyMap } from './atlas-map.js';
import { campaignFor, actLink, actTitle, atlasPath } from './campaign.js';
import { chapters, selectedChapter, endgameTitle, questScene, coreGuides, mapEvents, masterRoutes } from './endgame.js';
import { commonPlans, plans, progression, routeSelection } from './mapping.js';

const routeLink=params=>'?'+new URLSearchParams({version:'1.0',...params});
const bossImage=file=>guideImage('1.0','bosses/'+file);

function clipTime(start) {
  if (!start) return '';
  const minutes=Math.floor(start/60);
  const seconds=String(start%60).padStart(2,'0');
  if (minutes<60) return `${minutes}:${seconds}`;
  return `${Math.floor(minutes/60)}:${String(minutes%60).padStart(2,'0')}:${seconds}`;
}

function videoPlayer(name,{id,start=0,channel,label='보스 전투',edition},external,sourceLabel='YouTube') {
  const title=name+' · '+label+' · '+channel;
  const time=clipTime(start);
  const url='https://www.youtube.com/watch?v='+id+(start?'&amp;t='+start+'s':'');
  return `<div class="guide-video">
    <div class="video-row">
      <button type="button" data-clip="${id}" data-start="${start}" aria-expanded="false" aria-label="${title} 영상">
        <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true"><path d="M5 3v14l12-7Z" fill="currentColor"/></svg>
        <span><strong>${label}${time?`<span> · ${time}</span>`:''}</strong><small>${channel}${edition?' · '+edition:''}</small></span>
      </button>
      ${external(url,sourceLabel)}
    </div>
  </div>`;
}

function closeVideo(block) {
  block.querySelector('iframe')?.remove();
  block.querySelector('[data-clip]').setAttribute('aria-expanded','false');
}

function bindVideos(root) {
  for (const button of root.querySelectorAll('[data-clip]')) button.onclick=()=>{
    const block=button.closest('.guide-video');
    const open=button.getAttribute('aria-expanded')==='true';
    const previous=root.querySelector('.guide-video iframe');
    if (previous) closeVideo(previous.parentElement);
    if (open) return;
    const frame=document.createElement('iframe');
    const {clip,start}=button.dataset;
    frame.title=button.getAttribute('aria-label');
    frame.allow='autoplay; encrypted-media; picture-in-picture; fullscreen';
    frame.referrerPolicy='strict-origin-when-cross-origin';
    frame.src=`https://www.youtube-nocookie.com/embed/${clip}?autoplay=1&playsinline=1&start=${start}`;
    block.append(frame);
    button.setAttribute('aria-expanded','true');
    if (frame.getBoundingClientRect().bottom>innerHeight) block.scrollIntoView({block:'nearest'});
  };
}

export function renderStreamers(app,params,external,onNavigate) {
  document.title='추천 스트리머 · 1.0 | POE2 Beginner’s Guide';
  app.innerHTML=`<div class="wrap catalog field-guide streamers">
    <div class="catalog-heading"><h1>추천 스트리머</h1>
      <div class="site-filters" role="group" aria-label="스트리머 지역">
        ${streamerGroups10.map(g=>`<button type="button" data-region="${g.id}"><span>${g.title}</span><small>${g.channels.length}</small></button>`).join('')}
      </div>
    </div>
    <div class="streamer-grid"></div>
  </div>`;
  const grid=app.querySelector('.streamer-grid');
  const buttons=app.querySelectorAll('[data-region]');
  function show(group) {
    for (const button of buttons) button.setAttribute('aria-pressed',String(button.dataset.region===group.id));
    grid.innerHTML=group.channels.map(({name,youtube,live,focus,description,language,video,start,label})=>{
      const platform=live?.startsWith('https://chzzk.naver.com/')?'치지직':'Twitch';
      const channel='https://www.youtube.com/channel/'+youtube;
      return `<article class="streamer-card">
        <div class="streamer-title"><h2>${name}</h2><span>${focus}</span></div>
        <p>${description}</p>
        <div class="streamer-links">${external(channel,'유튜브 채널')}${live?external(live,platform):''}</div>
        ${videoPlayer(name,{id:video,start,label,channel:language||'한국어',edition:'1.0'},external,'원본 영상')}
      </article>`;
    }).join('');
    bindVideos(grid);
  }
  for (const [index,button] of buttons.entries()) button.onclick=()=>{
    if(button.getAttribute('aria-pressed')==='true') return;
    const group=streamerGroups10[index];
    history.replaceState(history.state,'',localizedUrl(routeLink({streamers:group.id})));
    show(group);
    onNavigate();
  };
  show(streamerGroups10.find(g=>g.id===params.get('streamers'))||streamerGroups10[0]);
}

function encounter(boss,external) {
  const {act,area,final,maps,group,name,source,cues,window,pictures,video}=boss;
  const region=act?[act+'장'+(final?' 최종 보스':''),area].filter(Boolean).join(' · '):bossGroups[group];
  return `<article class="encounter">
    <header>
      <button class="boss-media" aria-haspopup="dialog" aria-label="${name} 이미지 ${pictures.length}장 확대">
        <img src="${bossImage(pictures[0].file)}" alt="" loading="lazy" decoding="async">
        <small>${icon('search',13)}${pictures.length>1?pictures.length+'장':''}</small>
      </button>
      <div><span>${region}</span><h2>${name}</h2></div>
      ${external(source,'공략 출처')}
    </header>
    ${maps?`<p class="map-names">${icon('compass',15)}${maps.join(' · ')}</p>`:''}
    <div class="boss-cues">${cues.map(([signal,action])=>
      `<p><strong>${signal}</strong>${action}</p>`).join('')}</div>
    <p class="boss-window"><strong>공격 타이밍</strong> ${window}</p>
    ${videoPlayer(name,video,external)}
  </article>`;
}

function showBossPictures({name,pictures},external,dialog,dialogHeader) {
  const slides=pictures.map(({file,label,source,credit})=>[
    file,label,`<span class="boss-credit">${external(source,credit)} © Grinding Gear Games</span>`,
    `<img class="boss-photo" src="${bossImage(file)}" alt="${name} · ${label}">`
  ]);
  showPicture(dialog,dialogHeader,slides,0,'1.0',true,name);
}

export function renderBosses(app,params,external,dialog,dialogHeader,onNavigate) {
  document.title='보스 공략 · 1.0 | POE2 Beginner’s Guide';
  let group=Object.hasOwn(bossGroups,params.get('bosses'))?params.get('bosses'):'all';
  const groups=['all','1','2','3','4','5','6','maps','deadly','fortress'];
  app.innerHTML=`<div class="wrap catalog field-guide">
    <div class="catalog-heading"><h1>보스 공략</h1></div>
    <div class="boss-query">
      <p>1.0 · 주요 전투 <span role="status"></span></p>
      <label class="tip-search">${icon('search',17)}<input type="search" aria-label="보스 검색" placeholder="보스, 지도, 패턴 검색"></label>
    </div>
    <div class="site-filters" role="group" aria-label="보스 출현 지역">${groups.map(k=>
      `<button data-boss-group="${k}">${bossGroups[k]}</button>`).join('')}</div>
    <p class="map-warning" hidden>같은 보스도 지도 속성에 따라 공격 속도와 피해가 달라집니다. 강력한 지도 보스 4곳과 가부장·가모장의 전당은 사망하면 지도에 실패합니다.
      ${external('https://poe2.kakaogames.com/kr/community/post/1278','1.0 변경 사항')}</p>
    <div class="boss-feed">${bosses.map(b=>encounter(b,external)).join('')}</div>
    <p class="empty" role="status" hidden>이 분류에 맞는 전투가 없습니다. 전체에서 검색하거나 다른 이름을 입력하세요.</p>
    ${external('https://poe2db.tw/kr/Waystones','PoE2DB 지도 목록')}
  </div>`;
  bindVideos(app);
  const input=app.querySelector('.boss-query input');
  const tabs=app.querySelectorAll('[data-boss-group]');
  const cards=app.querySelectorAll('.encounter');
  cards.forEach((card,i)=>{
    card.querySelector('.boss-media').onclick=()=>showBossPictures(bosses[i],external,dialog,dialogHeader);
  });
  function filter() {
    let count=0;
    tabs.forEach(b=>b.setAttribute('aria-pressed',b.dataset.bossGroup===group));
    cards.forEach((card,i)=>{
      card.hidden=!bossMatches(bosses[i],group,input.value);
      if (!card.hidden) count++;
      else if (card.querySelector('iframe')) closeVideo(card.querySelector('.guide-video'));
    });
    app.querySelector('.boss-query span').textContent=count+'건';
    app.querySelector('.map-warning').hidden=!['maps','deadly','fortress'].includes(group);
    app.querySelector('.empty').hidden=!!count;
  }
  tabs.forEach(b=>b.onclick=()=>{
    group=b.dataset.bossGroup;
    history.replaceState(history.state,'',localizedUrl(routeLink({bosses:group})));
    filter();
    onNavigate();
  });
  input.oninput=filter;
  filter();
}

const mapImage=id=>guideImage('1.0','mapping/'+id+'.webp');
const chapterLink=id=>routeLink({act:'endgame',chapter:id});

function tierGuide() {
  return `<div class="map-progression">${progression.map(([tier,title,text,id])=>{
    const {sections}=chapters.find(c=>c.id===id);
    return `<a href="${chapterLink(id)}">
      <img src="${mapImage(sections[0].image)}" alt="">
      <h2><span>${tier}</span>${title}${icon('right',14)}</h2><p>${text}</p>
    </a>`;
  }).join('')}</div>`;
}

export function entryGuide(version,topic) {
  if (!topic?.access) return '';
  const {route,action,pin,tip,atlasPoints,farm,chapter,event}=topic.access;
  const destination=chapters.find(c=>c.id===(event?'quests':chapter));
  const [actId,step]=pin||[];
  const act=pin && campaignFor(version).find(c=>c.id===String(actId));
  const next=tip && tipsFor(version).find(t=>t.id===tip);
  const strategy=farm && farms.find(f=>f.id===farm);
  const link=act ? `<a href="${actLink(version,act,step)}">${icon('compass',15)}지도에서 보기</a>` :
    strategy ? `<a href="${routeLink({version,farm})}">${strategy.title}${icon('right',15)}</a>` :
    atlasPoints ? `<a href="${routeLink({version,mapping:'core',points:atlasPoints})}">${icon('tree',15)}아틀라스 포인트 분배</a>` :
    destination ? `<a href="${routeLink({version,act:'endgame',chapter:destination.id,...(event?{event}:{})})}">${event?destination.events.find(e=>e.id===event).label:destination.label}${icon('right',15)}</a>` :
    next ? `<a href="?${new URLSearchParams({version,tip})}">${next.title}${icon('right',15)}</a>` : '';
  return `<div class="guide-access">
    <div>${icon('route',18)}<strong>${route}</strong>${link}</div>
    <p>${action}</p>
  </div>`;
}

function farmTopic(id) {
  const topicId=id==='boxes'?'strongboxes':id;
  return tipsFor('1.0').find(t=>t.id===topicId);
}

function farmPage(app,params,farm,external,dialog,dialogHeader) {
  const {title,author,date,market,plan,second,video,ref}=farm;
  const allocation=farmAllocation(farm,params);
  const scenes=chapters.find(c=>c.id==='farm').sections;
  const scene=scenes.find(s=>(s.plan||s.image)===plan);
  const topics=[plan,second].filter(Boolean).map(farmTopic);
  const craft=farm.craft&&farmTopic(farm.craft);
  const [clip,start,label]=video||[];
  const prices={expedition:'탐험',essences:'에센스',omens:'징조',currency:'화폐',
    'liquid-emotions':'액체 감정','breach-catalyst':'기폭제'};
  const reference=new URL(ref).hostname.replace(/^www\./,'');
  const original=video?'https://www.youtube.com/watch?v='+clip:author==='poe.ninja'?economyBase+market:ref;
  const credit=author==='poe.ninja'?'시세 참고':author==='PoE2DB'?'자료 참고':'전략 참고';
  document.title=title+' · 1.0 | POE2 Beginner’s Guide';
  app.innerHTML=`<article class="wrap catalog field-guide farm-page" data-farm="${farm.id}">
    <div class="catalog-heading">
      <h1>${title}</h1>
      <div class="guide-caption"><button data-jump-plan>포인트 분배 바로가기 ${icon('down',15)}</button></div>
    </div>
    <div class="farm-byline"><span>1.0</span><span>${farm.subgroup}</span><small>${credit}</small>${external(original,author)}${date?`<time datetime="${date}">${date.replaceAll('-','.')}</time>`:''}</div>
    <p class="map-intro">${farm.goal}</p>
    <section class="map-lesson farm-method">
      <div class="farm-media">
        ${screenshot(scene,external)}
        ${video?[[start,label],...farm.clips||[]].map(([at,caption])=>
          videoPlayer(title,{id:clip,start:at,label:caption,channel:author,edition:'1.0'},external)).join(''):''}
      </div>
      <div class="map-instructions">
        ${[['준비',farm.prep],['진행',farm.run],['보상 정리',farm.cash]].map(([name,body],i)=>
          `<p><b>${i+1}</b><strong>${name}</strong> ${body}</p>`).join('')}
        <div class="guide-refs">
          ${external(economyBase+market,'poe.ninja · '+prices[market]+' 시세')}
          ${external(ref,reference)}
          ${(farm.sources||[]).map(([name,url])=>external(url,name)).join('')}
        </div>
        <div class="farm-links">${topics.map(t=>`<a href="${routeLink({tip:t.id})}">${t.title} 기초 ${icon('right',13)}</a>`).join('')}
          ${craft?`<a href="${routeLink({tip:craft.id})}">${craft.title} ${icon('right',13)}</a>`:''}</div>
      </div>
    </section>
    ${farm.notes?`<dl class="farm-notes">${farm.notes.map(([heading,body])=>
      `<div><dt>${heading}</dt><dd>${body}</dd></div>`).join('')}</dl>`:''}
    <h2 id="farming-plans" tabindex="-1">${icon('tree',22)}아틀라스 포인트 분배</h2>
    <p class="plan-intro">아래 투자 순서는 이 가이드에서 파밍 목표에 맞춰 구성한 예시입니다. 전체 포인트를 1점씩 조절하거나 추천 구간을 선택하세요.</p>
    <section class="plan-detail">
      <p class="farm-focus">${farm.focus}</p>
      <div class="atlas-root"></div>
    </section>
    <div class="guide-refs">
      <a href="${routeLink({mapping:plan})}">${icon('compass',15)}${atlasBasics}</a>
      ${external('https://poe2db.tw/kr/Atlas_passive_skill','노드 효과와 해금 조건')}
    </div>
  </article>`;
  bindWalkthrough(app,{label:title,sections:[scene]},external,dialog,dialogHeader);
  bindPlanJump(app);
  const atlas=mountAtlas(app.querySelector('.atlas-root'),allocation);
  return ()=>atlas.destroy();
}

function bindPlanJump(app) {
  const heading=app.querySelector('#farming-plans');
  app.querySelector('[data-jump-plan]').onclick=()=>{
    heading.focus({preventScroll:true});
    heading.scrollIntoView();
  };
}

export function renderMapping(app,params,external,dialog,dialogHeader) {
  const farm=farmFor(params);
  if (farm) return farmPage(app,params,farm,external,dialog,dialogHeader);
  document.title=atlasBasics+' · 1.0 | POE2 Beginner’s Guide';
  const topics=tipsFor('1.0');
  const options=shared=>Object.entries(plans).filter(([id])=>commonPlans.includes(id)===shared)
    .map(([id,{title}])=>{
      const marker=topics.find(t=>t.id===id)?.marker;
      return `<button data-plan="${id}">${marker?`<img alt="" src="${pictureUrl('1.0',marker)}">`:''}${title}</button>`;
    }).join('');
  app.innerHTML=`<div class="wrap catalog field-guide">
    <div class="catalog-heading"><h1>${atlasBasics}</h1></div>
    <div class="guide-caption">1.0 · 티어를 선택하면 게임 화면과 진행 방법을 볼 수 있습니다.
      <button data-jump-plan>포인트 분배 바로가기 ${icon('down',15)}</button>
    </div>
    ${tierGuide()}
    <h2 id="farming-plans" tabindex="-1">${icon('tree',22)}파밍 목표별 포인트 분배</h2>
    <p class="plan-intro">파밍 목표와 전체 포인트를 정하면 추천 순서대로 트리에 표시됩니다. 선택형 노드에서는 추천 효과도 확인할 수 있습니다.</p>
    <div class="plan-options">
      <div class="site-filters" role="group" aria-label="공통 트리 경로"><strong>공통 트리</strong>${options(true)}</div>
      <div class="site-filters" role="group" aria-label="콘텐츠별 전용 트리"><strong>전용 트리</strong>${options(false)}</div>
    </div>
    <details class="atlas-help"><summary>${icon('info',16)}포인트 획득과 잠금 해제 조건${icon('down',16)}</summary>
      <p><b>공통 75점</b> · 선도자 요새에서 포인트 아이콘이 붙은 지도와 퀘스트 목표를 완료합니다. 경로석·금고·에센스는 같은 트리의 출발 예시입니다. 겹치는 노드는 한 번만 찍습니다. 최종 75점은 주요 노드 45개와 선택형 30개입니다. 선택형은 한 가지 효과만 적용됩니다. 녹색 고유 지도 노드 5개는 해당 지도에 들어가면 열리며 포인트를 쓰지 않습니다.</p>
      <p><b>전용 6개 트리</b> · 콘텐츠별 보상 아이콘을 확인하세요. 리그 최종 보스를 잡으면 해당 트리에 3점을 받습니다. 탐험은 예외로, 킹스마치의 폐허에서 퀘스트 일지를 진행하고 보스 4명을 잡아 6점씩 총 24점을 얻습니다.</p>
      <p><b>잠긴 노드</b> · 동서 관문이나 재의 중재자 처치가 필요한 노드는 해당 목표를 먼저 끝내세요. 일부 효과는 지역 레벨 70 또는 75부터 적용됩니다. 경로석과 노드 설명의 지역 레벨을 확인하세요.</p>
    </details>
    <section class="plan-detail"><div class="plan-description"></div><div class="atlas-root"></div></section>
    <div class="guide-refs">
      ${external('https://poe2.kakaogames.com/kr/community/post/1278','GGG 1.0 변경 사항')}
      ${external('https://poe2db.tw/kr/Atlas_passive_skill','노드 효과와 해금 조건')}
      ${external('https://poe2db.tw/kr/atlas-skill-tree/','전체 아틀라스 트리')}
      ${external('https://onlyfarms.gg/guides/path-of-exile-2-atlas-tree-guide/','요새 진행')}
      ${external('https://conquestcapped.com/guides/path-of-exile-2/atlas-tree/','리그별 포인트')}
      ${external('https://begchi.com/27182','탐험 퀘스트')}
      ${external('https://poexile.com/news/2026-12-15-fubgun-atlas-tree-1-0/','파밍 참고')}
    </div>
  </div>`;
  bindPlanJump(app);
  return mountPlan(app,routeSelection(params));
}

// The Atlas page and the in-place farming panels share the same plan and controls.
function mountPlan(root,initial) {
  const detail=root.querySelector('.plan-description');
  const buttons=root.querySelectorAll('[data-plan]');
  const atlas=mountAtlas(root.querySelector('.atlas-root'),initial);
  function show(id) {
    const plan=plans[id];
    buttons.forEach(b=>b.setAttribute('aria-pressed',b.dataset.plan===id));
    detail.innerHTML=`<div class="plan-overview">
      <h3>${plan.title} <span>${commonPlans.includes(id)?'공통 75점':'공통 75점 + 전용 '+plan.steps.at(-1)[0]+'점'}</span></h3>
      <p>${plan.goal}</p>
    </div>
    ${initial.inline?'':entryGuide('1.0',farmTopic(id))}
    <div class="farm-links">${farms.filter(f=>f.plan===id||f.second===id).map(f=>
      `<a href="${routeLink({farm:f.id})}">${f.title} ${icon('right',13)}</a>`).join('')}</div>
    <p class="plan-play">${plan.play}</p>
    <p class="plan-pair"><strong>${commonPlans.includes(id)?'투자 팁':'함께 찍는 공통 노드'}</strong> ${plan.pairing}</p>`;
    atlas.show(id);
  }
  buttons.forEach(b=>b.onclick=()=>show(b.dataset.plan));
  show(initial.id);
  return ()=>atlas.destroy();
}

function sceneImage(scene) {
  if (scene.picture) return pictureUrl('1.0',scene.picture);
  return scene.stop?guideImage('1.0','acts/screens/'+scene.image+'.webp'):mapImage(scene.image);
}
function shotButton(scene,markers='',lazy=false) {
  const {caption,size:[width,height]=[800,450]}=scene;
  return `<button class="map-shot" data-frame="${scene.picture||scene.image}" aria-label="${caption} 확대" aria-haspopup="dialog">
      <img src="${sceneImage(scene)}" alt="${caption}" width="${width}" height="${height}" loading="${lazy?'lazy':'eager'}" decoding="async">
      <span aria-hidden="true">${markers}</span>
      <small>${icon('expand',15)}확대</small>
    </button>`;
}
function screenshot(scene,external,markers='',lazy=false) {
  const {caption,credit}=scene;
  return `<figure>
    ${shotButton(scene,markers||sceneMarkers(scene),lazy)}
    <figcaption>${caption} ${external(credit[1],credit[0])}</figcaption>
  </figure>`;
}

function sceneNav(chapter) {
  return `<nav class="scene-nav" aria-label="게임 화면 바로가기">${chapter.sections.map(s=>
    `<a href="#scene-${s.image}">${s.name||s.stop+' · '+chapter.stops[s.stop-1].name}</a>`).join('')}</nav>`;
}

// Keep labels on the same source pixels when the viewer letterboxes the image.
function sceneMarkers(scene) {
  if (scene.image==='citadels') return fogMarkers();
  if (scene.point) return wispMarker(scene);
  if (!scene.callouts) return '';
  const [width,height]=scene.size,h=600*height/width;
  return `<svg class="quest-route scene-markers" viewBox="0 0 600 ${h}" aria-hidden="true">
    ${scene.callouts.map(([x,y,rx,ry,label])=>`<g transform="translate(${6*x} ${h*y/100})">
      <ellipse rx="${rx*6}" ry="${h*ry/100}"/>
      <path d="M${rx*6} 0h22"/>
      <text x="${rx*6+28}" y="7" text-anchor="start">${label}</text>
    </g>`).join('')}
  </svg>`;
}

// The SVG and the image share an aspect ratio, including in the zoom viewer.
function routeOverlay(scene,zoom=false) {
  if (!scene.arrows) return '';
  const {image,steps,firstStep,size:[w,h]}=scene;
  const height=600*h/w;
  function arrows(paths,back=false) {
    if (!paths) return '';
    const id=image+(zoom?'-zoom':'')+(back?'-return':'-go');
    const color=back?'#88defe':'#ffcf70';
    return `<defs><marker id="${id}" markerWidth="5" markerHeight="5" refX="4.5" refY="2.5" orient="auto">
      <path fill="${color}" d="M0 0 5 2.5 0 5 1.4 2.5Z"/></marker></defs>
      <g fill="none" stroke="${color}" stroke-width="3.6" stroke-linecap="round" ${back?'stroke-dasharray="6 8"':''}>
        ${paths.map(d=>`<path d="${d}" marker-end="url(#${id})"/>`).join('')}
      </g>`;
  }
  return `<svg class="quest-route" aria-hidden="true" viewBox="0 0 600 ${height}" text-anchor="middle">
    ${arrows(scene.arrows)}${arrows(scene.returns,true)}
    ${steps.map(([,,x,y],i)=>`<g transform="translate(${x*6} ${y*height/100})">
      <circle r="17" fill="#ffcf70" stroke="#241809" stroke-width="2"/>
      <text y="7" fill="#241809" font-size="21" font-weight="800">${firstStep+i}</text>
    </g>`).join('')}
  </svg>`;
}

function lessons(chapter,external) {
  return chapter.sections.map((scene,i)=>{
    const {title,steps,note,stop,image}=scene;
    const markers=[];
    const instructions=steps.map(([action,body,x])=>{
      const badge=x==null?'':`<b>${markers.length+(scene.firstStep||1)}</b>`;
      if (badge) markers.push(badge);
      return `<p>${badge}<strong>${action}</strong> ${body}</p>`;
    });
    return `<section class="map-lesson" id="scene-${image}" tabindex="-1">
      <h2>${title}</h2>
      ${screenshot(scene,external,routeOverlay(scene)||markers.join(''),i>0||!!stop||!!chapter.atlas)}
      <div class="map-instructions">
        ${instructions.join('')}${note?`<aside>${note}</aside>`:''}
        ${stop?`<button class="scene-pin" data-show-pin="${stop}">${icon('compass',15)} 지도에서 ${stop}번 보기</button>`:''}
      </div>
    </section>`;
  }).join('');
}

function wispGuide(wisps,external) {
  const {title,intro,colors,shots,advice,sources}=wisps;
  return `<section class="wisp-guide">
    <h3>${title}</h3>
    <p>${intro}</p>
    <div class="wisp-colors">${colors.map(([id,name,effect,gear])=>
      `<div class="${id}"><strong>${name}</strong><span>${effect}</span><b>${gear}</b></div>`).join('')}</div>
    <div class="wisp-shots">${shots.map(shot=>screenshot(shot,external,'',true)).join('')}</div>
    <p class="wisp-advice">${icon('light',17)}<span>${advice}</span></p>
    <div class="wisp-links">${sources.map(([label,url])=>external(url,label)).join('')}</div>
  </section>`;
}

// The marker follows the original, uncropped game frame at any viewport size.
function wispMarker({size:[width,height],point:[x,y]}) {
  return `<svg class="quest-route wisp-marker" viewBox="0 0 ${width} ${height}" aria-hidden="true"><circle cx="${x}%" cy="${y}%" r="5%"/></svg>`;
}

function fogMarkers() {
  return `<svg class="quest-route fog-markers" viewBox="0 0 620 541" aria-hidden="true">
    <g fill="#ffc084"><path d="M380 73h36v-7l16 10-16 10v-7h-36Z"/><text x="370" y="84" text-anchor="end">구리의 성채</text></g>
    <g fill="#ff928d"><path d="M264 456h-36v-7l-16 10 16 10v-7h36Z"/><text x="274" y="467" text-anchor="start">돌의 성채</text></g>
  </svg>`;
}

// The walkthrough viewer follows the images in document order.
function questShots(quest,detail=false) {
  const scene=questScene(quest);
  const sites=quest.topic&&farmTopic(quest.topic)?.citadels;
  if (!sites) return [scene];
  const shots=sites.map(c=>({
    ...c,picture:'atlas-cit-'+c.id,size:[1280,720],credit:scene.credit,
    caption:[c.name,c.light,c.landmark,c.boss,c.fragment].join(' · ')
  }));
  return detail?[...shots,scene]:shots;
}

function citadelComparison(quest,external,lazy=false) {
  const shots=questShots(quest);
  const [label,url]=shots[0].credit;
  return `<div class="citadel-comparison">
    <div class="citadel-grid">${shots.map(c=>`<div class="citadel-card ${c.id}">
      <div class="citadel-name"><strong>${c.name}</strong><span>${c.light}</span></div>
      ${shotButton(c,'',lazy)}
      <div class="citadel-terrain">${c.landmark}</div>
      <button class="citadel-loot" aria-haspopup="dialog" aria-label="${c.fragment} 확대">
        <img src="${pictureUrl('1.0',c.key)}" width="42" height="42" alt="" loading="lazy">
        <span>${c.boss}<strong>${c.fragment}</strong></span>${icon('expand',15)}
      </button>
    </div>`).join('')}</div>
    <div class="citadel-credit">${external(url,label)}</div>
  </div>`;
}

function bindCitadelLoot(root,dialog,dialogHeader) {
  const sites=farmTopic('citadels').citadels;
  const pictures=sites.map(c=>[c.key,c.fragment,c.name+' · '+c.boss]);
  root.querySelectorAll('.citadel-loot').forEach((button,index)=>{
    button.onclick=()=>showPicture(dialog,dialogHeader,pictures,index,'1.0',false,'세 성채와 위기 조각');
  });
}

function citadelFog(quest,external) {
  return `<details class="citadel-fog">
    <summary>안개 속 빛줄기 위치 보기 ${icon('down',16)}</summary>
    <div>${screenshot(questScene(quest),external,'',true)}
      <p>오른쪽 위의 주황빛은 구리의 성채, 왼쪽 아래의 붉은빛은 돌의 성채입니다. 철의 성채는 이 화면에 보이지 않습니다. 푸른빛을 찾으세요.</p>
    </div>
  </details>`;
}

export function coreQuestGuide(tip,external) {
  const story=chapters.find(c=>c.atlas);
  if (tip.id==='core-content') {
    return `<section class="core-directory" id="core-map"><h2>${icon('compass',20)}상시 콘텐츠 거점 지도</h2>
      ${coreMap(story.atlas,null,external)}</section>`;
  }
  const guide=coreGuides.find(g=>g.quest.topic===tip.id);
  const local=mapEvents.find(e=>e.topic===tip.id);
  const quest=local||guide?.quest;
  if (!quest) return '';
  const encounter=tip.citadels?citadelComparison(quest,external):screenshot(questScene(quest),external);
  return `<section class="core-quest">
    <h2>${icon('compass',20)}<span>${quest.title}</span></h2>
    <div class="${tip.citadels?'citadel-walk':guide?'core-hub':'core-columns'}">
      ${guide?`<div class="core-columns core-pair">
        ${encounter}
        <div>${coreMap(story.atlas,guide.place,external)}
          <p>화살표는 피난처에서 거점까지의 방향입니다. 실제 이동은 아틀라스 연결선을 따라가세요.</p>
        </div>
      </div>`:encounter}
      <div><ol>${quest.steps.map(step=>`<li>${step}</li>`).join('')}</ol>
        <p class="tip-note">${icon('light',18)}<span>${quest.tip}</span></p>
      </div>
    </div>
    ${tip.citadels?citadelFog(quest,external):''}
  </section>${quest.wisps?wispGuide(quest.wisps,external):''}`;
}

export function mountTipMedia(root,version,tip,external,dialog,dialogHeader) {
  const article=root.querySelector('.tip-article');
  const farm=version==='1.0'?chapters.find(c=>c.id==='farm').sections:[];
  if (tip.video) article.querySelector('header').insertAdjacentHTML('beforeend',videoPlayer(tip.title,tip.video,external));
  for (const holder of article.querySelectorAll('[data-section-video]')) {
    const {title,clip}=tip.sections[holder.dataset.sectionVideo];
    holder.innerHTML=videoPlayer(title,clip,external);
  }
  bindVideos(article);
  if (version==='1.0'&&tip.siegeMap&&!article.closest('.tip-inline')) {
    const story=chapters.find(c=>c.atlas);
    const header=article.querySelector('header');
    header.insertAdjacentHTML('afterend',storyMap(story,external,true));
    return mountStoryMap(article,story);
  }
  for (const holder of article.querySelectorAll('[data-scene]')) {
    const {scene:image,preview}=tip.sections[holder.dataset.scene];
    const source=farm.find(s=>s.image===image)||
      campaignFor(version).flatMap(act=>act.sections||[]).find(s=>s.image===image);
    if (!source) continue;
    const scene=preview?{...source,...source.preview}:source;
    holder.innerHTML=screenshot(scene,external,'',true);
    bindWalkthrough(holder,{label:tip.title,sections:[scene]},external,dialog,dialogHeader);
  }
  if (version==='1.0'&&(tip.id==='core-content'||tip.parent==='core-content')) {
    const header=article.querySelector('header');
    if (tip.id==='core-content') {
      const groups=article.querySelectorAll(':scope > section:not(.tip-more)');
      const last=groups[groups.length-1];
      last.insertAdjacentHTML('afterend',coreQuestGuide(tip,external));
      header.insertAdjacentHTML('beforeend',`<nav class="scene-nav" aria-label="${tip.title}">
        ${tip.sections.map(({anchor,title},i)=>{
          groups[i].id=anchor;
          return `<a href="#${anchor}">${title}</a>`;
        }).join('')}
        <a href="#core-map">${icon('compass',15)}거점 지도</a>
      </nav>`);
    } else header.insertAdjacentHTML('afterend',coreQuestGuide(tip,external));
    positionCoreMap(article);
    const quest=mapEvents.find(e=>e.topic===tip.id)||coreGuides.find(g=>g.quest.topic===tip.id)?.quest;
    if (quest) {
      bindWalkthrough(article.querySelector('.core-quest'),{label:tip.title,sections:questShots(quest,true)},external,dialog,dialogHeader);
      if (tip.citadels) bindCitadelLoot(article,dialog,dialogHeader);
      if (quest.wisps) bindWalkthrough(article.querySelector('.wisp-guide'),{label:tip.title,sections:quest.wisps.shots},external,dialog,dialogHeader);
    }
  }
  const scene=farm.find(s=>s.image===tip.id&&s.videos);
  if (!scene) return;
  const media=document.createElement('div');
  media.className='league-media';
  media.innerHTML=scene.videos.map(v=>videoPlayer(scene.name,v,external)).join('')+
    '<p>출시 전이나 이전 리그 영상은 진행 방식 위주로 보세요. 보상과 아틀라스 구성은 1.0과 다를 수 있습니다.</p>';
  (article.querySelector('.core-quest')||article.querySelector('header')).after(media);
  bindVideos(media);
}

const vaultMaps=masterRoutes.find(r=>r.id==='jado').places
  .map(p=>bosses.find(b=>b.group==='deadly'&&b.maps.includes(p.name)));

function questMapGuide(event,external) {
  const story=chapters.find(c=>c.atlas);
  const gallery=event.id!=='jado'?'':`<figure class="quest-vault">
    <div>${vaultMaps.map((b,i)=>`<button data-anomaly="${i}" aria-haspopup="dialog">
      <img src="${bossImage(b.pictures[0].file)}" loading="lazy" alt="">
      <strong>${b.maps[0]}</strong><span>${b.name}</span>
    </button>`).join('')}</div>
    <figcaption>지도별 보스</figcaption>
  </figure>`;
  return `<article class="quest-walk map-walk ${event.diagram?'master-walk':'vault-walk'}" id="quest-${event.id}" tabindex="-1">
    ${storyMap(story,external,event.id)}
    ${gallery}
  </article>`;
}

export function questGuide(chapter,external) {
  const groups=new Map();
  for (const event of chapter.events) {
    if (!groups.has(event.group)) groups.set(event.group,[]);
    groups.get(event.group).push(event);
  }
  return `<nav class="quest-index" aria-label="아틀라스 퀘스트 목차">
    ${[...groups].map(([label,events])=>`<div><strong>${label}</strong>
      ${events.map(e=>`<a href="#quest-${e.id}">${e.label}</a>`).join('')}</div>`).join('')}
    </nav>
    ${[...groups].map(([label,events])=>`<section class="quest-group">
      <h2>${label}</h2>
      ${events[0].diagram?`<p>${chapter.masters}</p>`:''}
      ${events.map(e=>{
        if (e.map) return questMapGuide(e,external);
        const tip=e.topic&&farmTopic(e.topic);
        const marker=tip?.marker;
        return `<article class="quest-walk${tip?.citadels?' citadel-walk':''}" id="quest-${e.id}" tabindex="-1">
          <h3>${marker?`<img width="25" height="25" alt="" src="${pictureUrl('1.0',marker)}">`:icon('compass',20)}${e.title}</h3>
          ${tip?.citadels?citadelComparison(e,external,true):screenshot(questScene(e),external,'',true)}
          <div>${e.route?`<a class="siege-link" href="${chapterLink('story')}#${e.route}">${icon('route',16)}정복자 리그 경로 보기 ${icon('right',15)}</a>`:''}
          <ol>${e.steps.map(step=>`<li>${step}</li>`).join('')}</ol>
          <aside>${icon('light',16)}<span>${e.tip}</span></aside>
          ${tip?`<a class="quest-detail" href="${routeLink({tip:e.topic})}">${tip.title} · 상세 공략 ${icon('right',15)}</a>`:''}</div>
          ${e.wisps?wispGuide(e.wisps,external):''}
        </article>`;
      }).join('')}
    </section>`).join('')}`;
}

function bindQuests(app,chapter,external,dialog,dialogHeader) {
  const shots=chapter.events.filter(e=>e.image).flatMap(e=>[...questShots(e),...(e.wisps?.shots||[])]);
  bindWalkthrough(app,{label:chapter.label,sections:shots},external,dialog,dialogHeader);
  bindCitadelLoot(app,dialog,dialogHeader);
  for (const btn of app.querySelectorAll('[data-anomaly]')) {
    btn.onclick=()=>showBossPictures(vaultMaps[btn.dataset.anomaly],external,dialog,dialogHeader);
  }
  const story=chapters.find(c=>c.atlas);
  const dispose=[...app.querySelectorAll('.map-walk')].map(walk=>mountStoryMap(walk,story));
  // Keep existing shared links and the destinations from the routes chapter.
  const params=new URLSearchParams(location.search);
  const hash=location.hash;
  const id=hash.startsWith('#quest-')?hash.slice(7):params.get('event');
  if (chapter.events.some(e=>e.id===id)) {
    const target=app.querySelector('#quest-'+id);
    requestAnimationFrame(()=>{
      if (target.isConnected) target.scrollIntoView({block:'start',behavior:'instant'});
    });
  }
  return ()=>dispose.forEach(cleanup=>cleanup());
}

export function farmingTabs(chapter) {
  return `<div class="scene-nav" role="tablist" aria-label="${chapter.label}">
    ${chapter.sections.map(s=>`<button id="farm-tab-${s.image}" role="tab" data-farm-tab="${s.image}"
      aria-controls="farm-panel">${s.name}</button>`).join('')}
    </div><section id="farm-panel" role="tabpanel" tabindex="0"></section>
    <aside class="farm-yield">${chapter.note}</aside>`;
}

export function farmingPanel(scene) {
  const {image,topic=image,plan=image,name,reward,summary}=scene;
  const tip=farmTopic(topic);
  const badge=tip.marker?`<img width="28" height="28" src="${pictureUrl('1.0',tip.marker)}" alt="">`:icon(tip.icon,24);
  return `<div class="farm-intro" id="scene-${image}">
      <h2>${badge}${name}<small>${reward}</small></h2>
      <p>${summary}</p>
    </div>
    <div class="farm-folds">
      <button type="button" id="show-farm-guide" data-fold="guide" aria-controls="farm-guide">${icon('book',17)}콘텐츠 설명${icon('down',17)}</button>
      <button type="button" id="show-farm-points" data-fold="points" aria-controls="farm-points">${icon('tree',17)}아틀라스 포인트 분배${icon('down',17)}</button>
    </div>
    <div class="farm-fold" id="farm-guide" aria-labelledby="show-farm-guide" role="region" data-inline-tip hidden></div>
    <div class="farm-fold plan-detail" id="farm-points" aria-labelledby="show-farm-points" role="region" hidden>
        ${plan==='core'||!plans[plan]?'<p class="plan-intro">이 콘텐츠에는 경로석을 꾸준히 확보하는 데 도움이 되는 공통 트리를 표시합니다.</p>':''}
        <div class="plan-description"></div><div class="atlas-root"></div>
    </div>
    ${image==='conquerors'?`<div class="farm-links">
      <a href="${routeLink({tip:'commanders'})}">지휘관 파견 ${icon('right',13)}</a>
      <a href="${routeLink({tip:'sevira'})}">인장 파밍 ${icon('right',13)}</a>
      <a href="${routeLink({tip:'rathmire'})}">라트마이어 성 · 첫 인장 파밍 ${icon('right',13)}</a>
      <a href="${routeLink({tip:'betrayal'})}">${farmTopic('betrayal').title} ${icon('right',13)}</a>
    </div>`:''}`;
}

function bindFarming(app,chapter,showTip) {
  bindVideos(app);
  const panel=app.querySelector('#farm-panel');
  const tabs=[...app.querySelectorAll('[data-farm-tab]')];
  const saved=new Map();
  let current,disposePlan;
  function show(scene,updateUrl=true) {
    if (scene===current) return;
    if (current) {
      saved.set(current.image,{
        fold:panel.querySelector('[data-fold][aria-expanded=true]')?.dataset.fold,
        total:panel.querySelector('#atlas-points')?.valueAsNumber??saved.get(current.image)?.total
      });
      disposePlan?.();
      disposePlan=undefined;
    }
    current=scene;
    const {image,topic=image,plan=image}=scene;
    for (const tab of tabs) {
      const active=tab.dataset.farmTab===image;
      tab.setAttribute('aria-selected',active);
      tab.tabIndex=active?0:-1;
      if (active) panel.setAttribute('aria-labelledby',tab.id);
    }
    if (updateUrl) history.replaceState(history.state,'','#scene-'+image);
    panel.innerHTML=farmingPanel(scene);
    const state=saved.get(image)??{fold:'guide'};
    const folds=panel.querySelectorAll('[data-fold]');
    const guide=panel.querySelector('#farm-guide');
    const points=panel.querySelector('#farm-points');
    function reveal(key) {
      for (const button of folds) button.setAttribute('aria-expanded',button.dataset.fold===key);
      guide.hidden=key!=='guide';
      points.hidden=key!=='points';
      if (!guide.hidden && !guide.firstElementChild) showTip(guide,farmTopic(topic));
      const playing=guide.querySelector('.guide-video iframe');
      if (guide.hidden && playing) closeVideo(playing.parentElement);
      if (!points.hidden && !disposePlan) {
        const initial=routeSelection(new URLSearchParams({mapping:plan}));
        disposePlan=mountPlan(points,{...initial,inline:true,total:state.total??initial.total});
      }
    }
    for (const button of folds) {
      button.onclick=()=>reveal(button.getAttribute('aria-expanded')==='true'?null:button.dataset.fold);
    }
    reveal(state.fold);
  }
  tabs.forEach((tab,i)=>{
    tab.onclick=()=>show(chapter.sections[i]);
    tab.onkeydown=e=>{
      const next={ArrowLeft:i-1,ArrowRight:i+1,Home:0,End:tabs.length-1}[e.key];
      if (next===undefined) return;
      e.preventDefault();
      const target=tabs[(next+tabs.length)%tabs.length];
      target.click();
      target.focus();
    };
  });
  show(chapter.sections.find(s=>location.hash==='#scene-'+s.image)||chapter.sections[0],false);
  return ()=>disposePlan?.();
}

function mapGoals(goals) {
  return `<nav class="map-goals" aria-label="목적별 추천 경로">${goals.map(([goal,detail,target])=>
    `<a href="${routeLink({act:'endgame',...target})}"><strong>${goal}${icon('right',14)}</strong><span>${detail}</span></a>`).join('')}</nav>`;
}

export function walkthrough(chapter,external) {
  const {examples}=chapter;
  const story=chapters.find(c=>c.atlas);
  return `<p class="map-intro">${chapter.intro}</p>
    ${['start','quests','fortress','arbiters'].includes(chapter.id)?`<a class="story-link" href="${chapterLink(story.id)}">
      ${icon('route',20)}<strong>${story.label}</strong><span>6막 완료부터 신성의 중재자까지</span>${icon('right',16)}</a>`:''}
    ${chapter.atlas?`${storyMap(chapter,external)}
      <p class="map-caption">게임 지점을 바탕으로 재구성한 쿼터뷰 지도입니다. 금색 화살표는 진행 방향, 하늘색 점선은 복귀 방향입니다. 실제 이동은 게임에 표시된 연결선을 따라가세요.</p>
      ${sceneNav(chapter)}`:''}
    ${chapter.video?`<div class="chapter-video">${videoPlayer(chapter.label,chapter.video,external)}
      ${chapter.videoNote?`<aside class="farm-yield">${chapter.videoNote}</aside>`:''}</div>`:''}
    ${chapter.destinations?`<h2 class="route-heading">메인 퀘스트 추천 순서</h2>${mapGoals(chapter.destinations)}
      <h2 class="route-heading">목표별 선택 콘텐츠</h2>${mapGoals(chapter.sideTrips)}`:''}
    ${chapter.events?questGuide(chapter,external):chapter.id==='farm'?farmingTabs(chapter):lessons(chapter,external)}
    ${chapter.nextSteps?`<h2 class="route-heading">${chapter.nextTitle}</h2>${mapGoals(chapter.nextSteps)}`:''}
    ${examples?`<section class="map-examples"><h2>${examples.title}</h2>
      ${examples.rows.map(([picture,action,body])=>`<div><img src="${pictureUrl('1.0',picture)}" alt="" width="46" height="46">
        <h3>${action}</h3><p>${body}</p></div>`).join('')}</section>`:''}
    ${chapter.id==='expand'?'<h2 class="route-heading">탑으로 갈까, 경로석을 보충할까?</h2>':''}`;
}

function bindWalkthrough(app,chapter,external,dialog,dialogHeader) {
  bindVideos(app);
  const slides=chapter.sections.map(scene=>[
    scene.image,scene.caption,`<span class="boss-credit">${external(scene.credit[1],scene.credit[0])} © Grinding Gear Games</span>`,
    `<div class="map-closeup"><button aria-label="세부 확대" aria-pressed="false"><img src="${sceneImage(scene)}" alt="${scene.caption}">${routeOverlay(scene,true)||sceneMarkers(scene)}</button></div>
     <small class="map-zoom-hint">이미지에서 자세히 볼 곳을 누르면 확대되고, 다시 누르면 축소됩니다.</small>`
  ]);
  app.querySelectorAll('.map-shot').forEach((shot,i)=>{
    const positions=(chapter.sections[i].steps||[]).filter(row=>row.length===4);
    shot.querySelectorAll('b').forEach((marker,j)=>{
      const [,,x,y]=positions[j];
      marker.style.left=x+'%';
      marker.style.top=y+'%';
    });
    shot.onclick=()=>{
      showPicture(dialog,dialogHeader,slides,i,'1.0',true,(chapter.label||actTitle(chapter))+' · 게임 화면');
      const viewer=dialog.querySelector('.tip-view');
      viewer.onclick=e=>{
        const photo=e.target.closest('.map-closeup button');
        if (!photo) return;
        const rect=photo.getBoundingClientRect();
        const x=e.detail?(e.clientX-rect.left)/rect.width:0.5;
        const y=e.detail?(e.clientY-rect.top)/rect.height:0.5;
        const zoom=photo.getAttribute('aria-pressed')!=='true';
        photo.setAttribute('aria-pressed',zoom);
        photo.setAttribute('aria-label',zoom?'원래 크기':'세부 확대');
        const box=photo.parentElement;
        box.scrollLeft=x*photo.offsetWidth-box.clientWidth/2;
        box.scrollTop=y*photo.offsetHeight-box.clientHeight/2;
      };
    };
  });
}

function chapterLinks(chapter) {
  if (chapter.id==='farm') return '';
  const index=chapters.indexOf(chapter);
  const prev=chapters[index-1],next=chapters[index+1];
  return `<p class="map-caption">영문판과 이전 버전의 화면이 일부 포함되어 있습니다. 화면의 표시 위치를 참고하고 입장 조건과 부활 횟수는 현재 게임에서 확인하세요.</p>
    <nav class="journey-links" aria-label="이어 보기">
      ${prev?`<a class="chapter-prev" href="${chapterLink(prev.id)}">${icon('right',14)}${prev.label}</a>`:''}
      ${(chapter.links||[]).map(([title,params])=>`<a href="${routeLink(params)}">${title}</a>`).join('')}
      ${next?`<a href="${chapterLink(next.id)}">다음 · ${next.label} ${icon('right',14)}</a>`:''}
    </nav>`;
}

export function renderCampaign(app,params,external,dialog,dialogHeader,showTip) {
  const version=params.get('version')||'1.0';
  const acts=campaignFor(version);
  const act=acts.find(a=>a.id===params.get('act'))||acts[0];
  const {id,stops,map}=act;
  const endgame=id==='endgame', next=acts[acts.indexOf(act)+1];
  const title=endgame?endgameTitle:actTitle(act);
  const chapter=endgame?selectedChapter(params):null;
  const journey=!endgame||chapter.id==='expand';
  document.title=title+' · '+(chapter?chapter.label:'액트 가이드')+' | POE2 Beginner’s Guide';
  const sources=chapter?chapter.sources:[
    ['지역과 퀘스트','https://poe2db.tw/kr/Act_'+id],
    ['지도와 지역 연결 · Gaming with DaOpa','https://gamingwithdaopa.ellatha.com/poe2/campaign-map/'],
    ['지도 위치 대조 · Guides of Exile','https://guidesofexile.com/poe2/kampagne'],
    ...(['1','2','3','4'].includes(id)?[['진행 순서 · POE2WAY','https://www.poe2way.com/act-guide/'+id+'?lang=ko']]:[]),
    ...(id==='5'||id==='6'?[['인벤 지역 공략','https://m.inven.co.kr/board/poe/6317/'+(id==='5'?'40484':'40485')]]:[])
  ];
  const edges=stops.slice(1).map((point,i)=>{
    const origin=stops[(point.from??i+1)-1];
    return `<line x1="${origin.x}%" y1="${origin.y}%" x2="${point.x}%" y2="${point.y}%"/>`;
  });
  const benefits=point=>Object.values(point.rewards).join(' · ');
  app.innerHTML=`<div class="wrap campaign">
    ${endgame?'':`<nav class="act-tabs" aria-label="액트 가이드">
      ${acts.filter(a=>a.id!=='endgame').map(a=>`<a href="${actLink(version,a)}" ${a===act?'aria-current="page"':''}>${a.id}장</a>`).join('')}
    </nav>`}
    <header${chapter?' class="mapping-title"':''}><h1>${chapter?`<small>${title}</small>${chapter.label}`:title}</h1>${chapter?
      external('https://pathofmuffins.com/atlas/map','아틀라스 전체 지도 · Path of Muffins (비공식)'):`<p>${act.intro}</p>`}</header>
    ${chapter?walkthrough(chapter,external):sceneNav(act)}
    ${journey?`<div class="journey">
      <div class="journey-map">
        <div class="map-frame" role="group" aria-label="${title} ${endgame?'확장 예시':'지역 지도'}">
          <div class="map-paper ${endgame?'atlas-example':''}">
            <img src="${guideImage(version,'acts/'+map)}" alt="" width="900" height="480" draggable="false">
            <svg aria-hidden="true" width="100%" height="100%">${edges.join('')}</svg>
            ${stops.map((point,i)=>`<button type="button" class="act-pin ${benefits(point)?'reward-pin':''}" data-stop="${i}"
              title="${point.name}" aria-label="${i+1}번 ${point.name}">${i+1}</button>`).join('')}
          </div>
        </div>
        <div class="map-key"><span>${endgame?'확장 예시':id==='5'||id==='6'?'가이드 삽화':'추천 순서'} · <b>${endgame?'번호를 눌러 길 확인':'금색은 보상 지점'}</b></span>
          <button class="act-zoom" aria-pressed="false">${icon('expand',15)}확대</button>
        </div>
        <article class="stop-card">
          <div aria-live="polite" aria-atomic="true" class="stop-detail"></div>
          <div class="stop-controls"><button data-prev>이전 위치</button><span></span><button data-next>다음 위치</button></div>
        </article>
      </div>
      <div class="route-index">
        <h2>${icon('flag',17)}${endgame?'아틀라스 확장 순서':'추천 동선'}</h2>
        <div class="stop-list">${stops.map((point,i)=>`<button data-stop="${i}"><span>${i+1}</span>
          <span>${point.name}${benefits(point)?`<small>${benefits(point)}</small>`:''}</span></button>`).join('')}</div>
      </div>
    </div>
    <p class="map-caption">${endgame?'아틀라스 확장을 설명하는 가이드 삽화입니다. ④를 눌러 탑 주변을 밝히거나 ⑦을 눌러 경로석을 보충하는 길을 확인하세요. 실제 위치는 게임 내 아틀라스를 확인하세요.':
    (id==='5'||id==='6'?'지역 연결을 바탕으로 그린 가이드 삽화입니다.':'게임 월드맵에 대표 지역을 표시했습니다.')+
    ' 점선은 진행 구간을 잇습니다. 지도 배치와 방향은 달라질 수 있으니 지역 이름으로 대조하세요.'}</p>
    `:''}
    ${chapter?'':lessons(act,external)}
    ${chapter?chapterLinks(chapter):`<nav class="journey-links" aria-label="이어 보기">
      <a href="${routeLink({tip:'permanent-rewards'})}">영구 능력치 보상</a><a href="${routeLink({bosses:id})}">${id}장 보스 공략</a>
      <a href="${actLink(version,next)}">${actTitle(next)} ${icon('right',14)}</a>
    </nav>`}
    <details class="tip-references"><summary>참고 자료 ${icon('down',14)}</summary>
      <div>${sources.map(([label,url])=>external(url,label)).join('')}</div></details>
  </div>`;

  if (chapter?.id==='farm') return bindFarming(app,chapter,showTip);
  if (chapter?.events) return bindQuests(app,chapter,external,dialog,dialogHeader);
  bindWalkthrough(app,chapter||act,external,dialog,dialogHeader);
  if (chapter?.atlas) return mountStoryMap(app,chapter);
  if (!journey) return;
  const find=selector=>app.querySelector(selector);
  const pins=[...app.querySelectorAll('.act-pin')],list=find('.stop-list');
  const frame=find('.map-frame'),zoom=find('.act-zoom');
  const prev=find('[data-prev]'),forward=find('[data-next]');
  const controls=app.querySelectorAll('[data-stop]');
  const lines=frame.querySelectorAll('svg line');
  let index=0;
  function centerPin() {
    const pin=pins[index];
    frame.scrollLeft=pin.offsetLeft-frame.clientWidth/2;
    frame.scrollTop=pin.offsetTop-frame.clientHeight/2;
  }
  function select(i,update=true) {
    index=i;
    const point=stops[i],reward=benefits(point);
    if (endgame) {
      const path=atlasPath(i+1);
      frame.classList.toggle('unexplored',!path.includes(4));
      lines.forEach((line,j)=>line.classList.toggle('traversed',path.includes(j+2)));
      find('.map-key b').textContent=i?'실선은 선택 경로':'번호를 눌러 길 확인';
      prev.textContent=point.from?point.from+'번 갈림길로':'이전 위치';
      forward.textContent=stops[i+1]?.from?'예비 경로 보기':'다음 위치';
    }
    for (const b of controls) b.setAttribute('aria-pressed',String(Number(b.dataset.stop)===i));
    const topics=tipsFor(version).filter(({access})=>
      (access?.pin?.[0]===Number(id) && access.pin[1]===i+1) ||
      (access?.reward && Object.hasOwn(point.rewards,access.reward)));
    find('.stop-detail').innerHTML=`<h2><span>${i+1}</span>${point.name}</h2>
      ${reward?`<strong>${reward}</strong>`:''}<p>${point.action}</p>
      ${topics.map(t=>`<a class="stop-guide" href="?${new URLSearchParams({version,tip:t.id})}">${t.title}${icon('right',14)}</a>`).join('')}`;
    prev.disabled=i===0;
    forward.disabled=i===stops.length-1;
    find('.stop-controls span').textContent=(i+1)+' / '+stops.length;
    const row=list.children[i];
    if (row.offsetTop<list.scrollTop||row.offsetTop+row.offsetHeight>list.scrollTop+list.clientHeight)
      list.scrollTop=row.offsetTop-(list.clientHeight-row.offsetHeight)/2;
    centerPin();
    if (update) history.replaceState(history.state,'',localizedUrl(endgame&&i===0?chapterLink('expand'):actLink(version,act,i+1)));
  }
  for (const jump of app.querySelectorAll('[data-show-pin]')) jump.onclick=()=>{
    select(Number(jump.dataset.showPin)-1);
    frame.scrollIntoView({block:'start'});
    pins[index].focus({preventScroll:true});
  };
  pins.forEach((pin,i)=>{
    pin.style.left=stops[i].x+'%';
    pin.style.top=stops[i].y+'%';
  });
  for (const b of controls) b.onclick=()=>{
    select(Number(b.dataset.stop));
    if (list.contains(b)&&frame.getBoundingClientRect().bottom<110)
      frame.scrollIntoView({block:'start'});
  };
  prev.onclick=()=>select(endgame&&stops[index].from?stops[index].from-1:index-1);
  forward.onclick=()=>select(index+1);
  zoom.onclick=()=>{
    const expanded=frame.classList.toggle('zoomed');
    zoom.setAttribute('aria-pressed',String(expanded));
    zoom.innerHTML=expanded?icon('collapse',15)+'축소':icon('expand',15)+'확대';
    centerPin();
  };
  const requested=Number(params.get('step'))-1;
  const valid=Number.isInteger(requested)&&stops[requested];
  select(valid?requested:0,false);
  if (endgame&&valid) frame.scrollIntoView({block:'start'});
}
