// In-app guide directory and navigation.
import { tipsFor, streamerGroups10 } from './tips.js';
import { campaignFor, actTitle } from './campaign.js';
import { chapters, endgameTitle, leagueRoute, localEvents, mapEvents } from './endgame.js';
import { bosses, bossGroups, bossMatches } from './bosses.js';
import { patches } from './patches.js';
import { atlasBasics, farms } from './farming.js';
import { plans } from './mapping.js';

export const languages=['ko','en','ja'];
export const brand='POE2 Beginner’s Guide';
const version='1.0';
const query=params=>new URLSearchParams(params).toString();
const intro={
  ko:['패스 오브 엑자일 2 초보자 가이드','액트 동선과 영구 보상, 보스 패턴, 장비 제작, 아틀라스 분배와 파밍 방법을 확인하세요.',
    '장비 부위와 베이스를 선택하고 원하는 옵션과 등급을 지정하면 제작 순서와 재료를 확인할 수 있습니다.'],
  en:['Path of Exile 2 Beginner’s Guide','Explore campaign routes, permanent rewards, boss mechanics, equipment crafting and Atlas farming strategies.',
    'Choose a base item, modifiers and tiers to see the crafting steps and required materials.'],
  ja:['パス・オブ・エグザイル2 初心者ガイド','各章の進め方と永続報酬、ボス攻略、装備クラフト、アトラスの振り方とファーミングを紹介します。',
    '装備のベース、欲しいモッドとティアを選ぶと、クラフトの手順と必要な素材を確認できます。']
};

export function guidePages(t,lang) {
  const pages=new Map();
  const [home,about,craft]=intro[lang];
  const phrase=(ko,en,ja)=>({ko,en,ja})[lang];
  const route=params=>query({version,...params});
  const names=items=>items.map(t).join(' · ');
  const wispRows=localEvents.wisps.colors.map(([,name,effect,gear])=>[t(name),names([effect,gear])]);
  function add(key,heading,description,rows=[],image='home/horizon.webp') {
    const title=key?heading+' | '+brand:home+' | POE2';
    pages.set(key,{heading,title,description,image,rows});
  }
  add('',home,about);
  add(route({craft:1}),t('제작 시뮬레이터'),craft);
  const tips=tipsFor(version);
  for (const tip of tips) {
    const rows=tip.sections.flatMap(s=>{
      const text=t(s.text||s.steps?.[0]||s.note);
      const data=typeof text==='string'?[[t(s.title),text]]:[];
      if (tip.id==='core-content') for (const [id,hint] of s.links) {
        data.push([t(tips.find(topic=>topic.id===id).title),t(hint),route({tip:id})]);
      }
      return data;
    });
    if (tip.siegeMap) rows.unshift(...leagueRoute.places.map((p,i)=>[(i+1)+'. '+names([p.name,p.topic]),t(p.body)]));
    if (tip.citadels) rows.unshift(...tip.citadels.map(c=>[names([c.name,c.light]),names([c.landmark,c.boss,c.fragment])]));
    if (tip.id===localEvents.topic) rows.unshift(...wispRows);
    const event=mapEvents.find(e=>e.topic===tip.id);
    if (event) rows.unshift([t(event.title),event.steps.map(t).join(' ')]);
    add(route({tip:tip.id}),names([tip.title,tip.group]),t(tip.summary),rows);
  }
  for (const act of campaignFor(version)) {
    if (act.id==='endgame') continue;
    add(route({act:act.id}),names([actTitle(act),'액트 가이드']),t(act.intro),
      act.stops.map(s=>[t(s.name),t(s.action)]));
  }
  for (const chapter of chapters) {
    add(route({act:'endgame',...(chapter.id==='start'?{}:{chapter:chapter.id})}),
      names([endgameTitle,chapter.label]),t(chapter.intro),
      chapter.atlas ? [
        ...chapter.sections.flatMap(s=>s.steps.map(([name,body],i)=>[(s.firstStep+i)+'. '+t(name),t(body)])),
        ...chapter.landmarks.flatMap(g=>g.places.map(p=>[names([g.label,p.name,p.topic]),t(p.body)]))
      ] :
      [...(chapter.sections||[]).map(s=>s.summary
         ?[names([s.name,s.reward]),t(s.summary)]
         :[t(s.title),t(s.steps?.[0]?.[1]||s.caption)]),
       ...(chapter.events||[]).flatMap(e=>[
         [t(e.title),t(e.steps[0])],
         ...(e.wisps?wispRows:[]),
         ...(e.map?.keys||[]).map(k=>[t(k.name),t(k.drop)+' '+t(k.reward)])
       ])]);
  }
  for (const [id,label] of Object.entries(bossGroups)) {
    const group=bosses.filter(b=>bossMatches(b,id));
    const examples=group.slice(0,3).map(b=>t(b.name)).join(lang==='ja'?'、':', ');
    add(route({bosses:id}),names([label,'보스 공략']),phrase(
      t(label)+' · '+examples+' 등 주요 보스의 위치, 위험한 공격의 전조와 회피 타이밍을 확인하세요.',
      t(label)+' · Learn where to find '+examples+' and other bosses, how to spot their attack cues and when to dodge.',
      t(label)+' · '+examples+'などの出現場所、攻撃の予兆と回避のタイミングを解説します。'),
      group.map(b=>[t(b.name),t(b.window||b.cues[0][1])]));
  }
  add(route({mapping:'core'}),t(atlasBasics),phrase(
    '경로석 유지부터 파밍 콘텐츠별 전용 트리까지, 전체 포인트를 1점씩 움직이며 추천 노드와 해금 조건을 확인하세요.',
    'Explore the Atlas tree one point at a time. See how to sustain Waystones, choose farming nodes and unlock dedicated trees.',
    'ウェイストーンの維持からコンテンツ別の専用ツリーまで、1ポイントずつ動かしておすすめのノードと解放条件を確認できます。'),
    Object.values(plans).map(p=>[t(p.title),t(p.play)]));
  for (const f of farms) add(route({farm:f.id}),names([f.title,'파밍']),t(f.goal),
    [['준비',f.prep],['진행',f.run],['보상 정리',f.cash],...f.notes||[],['아틀라스 포인트 분배',f.focus]].map(row=>row.map(t)));
  for (const group of streamerGroups10) add(route({streamers:group.id}),names([group.title,'추천 스트리머']),
    phrase('채널별 전문 분야와 추천 영상','Creator specialties and featured videos','配信者ごとの得意分野とおすすめ動画')+' · '+
    names(group.channels.slice(0,3).map(c=>c.name)),group.channels.map(c=>[t(c.name),t(c.description)]));
  const posts=patches.filter(p=>p.version===version);
  add(route({patches:'all'}),version+' '+t('패치 히스토리'),names([posts[0].title,posts[0].summary]),
    posts.map(p=>[t(p.title),t(p.summary),route({patches:p.post})]));
  for (const p of posts) add(route({patches:p.post}),names([p.title,'패치 히스토리']),t(p.summary),
    (p.items||[]).map(([name,text])=>[t(name),t(text)]));
  return pages;
}

export function pageKey(params) {
  if (params.has('version') && params.get('version')!==version) return null;
  const routes=['craft','streamers','act','bosses','farm','mapping','patches','tip'];
  const key=routes.find(k=>params.has(k));
  if (!key) return [...params.keys()].every(k=>/^(lang|version)$/.test(k))?'':null;
  const value=params.get(key);
  if (key==='craft' && ['base','mod','finish','step'].some(k=>params.has(k))) return null;
  if (key==='mapping') return Object.hasOwn(plans,value)?query({version,mapping:'core'}):null;
  if (key==='act' && value==='endgame') {
    const chapter=params.get('chapter')||(params.has('step')?'expand':'start');
    if (chapter!=='start') return query({version,act:value,chapter});
  }
  return query({version,[key]:value});
}
