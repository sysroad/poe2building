import { searchTerms } from './i18n.js';
import { farmStages } from './farming.js';
import { combatTerms10, matchCombatTerm } from './combat.js';

// Curated per release. Keep links to the mechanics and the quest text beside each tip.
export const atlasGroup = '파밍';
const db = (name, slug, hint) => [name, 'https://poe2db.tw/kr/'+slug, hint];
const thglHome = 'https://pathofexile2.th.gl/ko';
const simulator=['myPoe2Forge','https://mypoe2forge.com/ko/craft','실제 화폐를 쓰기 전에 오브를 순서대로 적용해 남은 자리와 다음 선택지를 확인하세요.'];
const calculator=['Craft of Exile','https://www.craftofexile.com/?game=poe2','원하는 속성과 티어를 지정해 제작 성공 확률과 예상 비용을 가늠합니다.'];
const rewards = ['POE2GG · 캠페인 영구 보상', 'https://poe2gg.com/campaign/rewards/','받은 보상을 장별로 체크하고 빠뜨린 퀘스트와 남은 포인트를 확인하세요.'];
const locations = ['장별 영구 보상 위치', 'https://begchi.com/29980','보상을 주는 지역과 보스를 장별로 찾아보세요.'];

// Image names are scoped to the release. Reuse skill art with the skills/ prefix.
export const picturePath = id => (id.includes('/')?id:'tips/'+id)+(/\.(?:png|jpg)$/.test(id)?'':'.webp');
export const forgeIcon = item => item.status && item.status!=='드롭 중단' ? null :
  (item.id==='Mj%C3%B6lner'?'Mjolner':item.id);
const verisium=[['RefinedVerisium','베리시움','기본 재료'],['PerfectVerisium','특출난 베리시움','일부 상위 제작']];
// The two crest filenames are reversed in the game data. Match the recipe links.
const crests=[['UhtredCrest','메드베드','원 문양'],['MedvedCrest','우트레드','성배 문양'],
  ['VoranaCrest','보라나','낫 문양'],['OlrothCrest','올로스','태양 문양']];
export const forgeMaterials=new Map([...verisium.map(([id,name])=>[name,id]),
  ...crests.map(([id,name,shape])=>[name+'의 '+shape,id])]);

export const craftStages = [
  {label:'베이스',rarity:'일반'},
  {label:'진화',icon:'CurrencyUpgradeToMagic',rarity:'마법',hint:'이 예에서는 첫 속성이 접두어로 붙었습니다. 마법 장비의 남은 한 자리는 접미어입니다.'},
  {label:'확장',icon:'CurrencyAddModToMagic',rarity:'마법',hint:'접두어와 접미어가 하나씩 찼습니다. 두 속성을 모두 남기고 싶다면 제왕의 오브로 희귀 등급을 만드세요.'},
  {label:'제왕',icon:'CurrencyUpgradeMagicToRare',rarity:'희귀',hint:'희귀로 바뀌면서 접두어가 하나 더 붙었습니다. 접두어 한 자리와 접미어 두 자리가 남았습니다.'},
  {label:'엑잘티드',icon:'CurrencyAddModToRare',rarity:'희귀',hint:'이번에는 접미어가 붙었습니다. 양쪽에 한 자리씩 남지만 필요한 속성을 얻었다면 여기서 멈춰도 됩니다.'}
];
export function craftingExample(item,index) {
  const {rarity,hint}=craftStages[index];
  const capacity={일반:0,마법:1,희귀:3}[rarity];
  return {rarity,capacity,hint:hint??item.base,
    prefixes:item.prefixes.slice(0,Math.ceil(index/2)),suffixes:item.suffixes.slice(0,Math.floor(index/2))};
}

// 1.0 Lightning Arrow examples start with 100 physical damage before conversion.
export function lightningExample(beam,bonus) {
  const converted=beam?100:80;
  const physical=(100-converted)*(bonus==='physical'?1.5:1);
  const lightning=converted*(bonus==='lightning'?1.5:1);
  return {physical,lightning,total:physical+lightning};
}

// Isolate resistance from penetration, damage taken modifiers and other defences.
export function fireExample(resistance) {
  const prevented=resistance*10;
  return {prevented,taken:1000-prevented};
}

// Altered Flesh shifts 20% of a 1,000 cold hit to fire before either resistance.
export function alteredFleshExample(fireResistance) {
  const baseline=500; // Cold resistance is fixed at 50%.
  const cold=800/2;
  const fire=2*(100-fireResistance);
  return {cold,fire,taken:cold+fire,saved:baseline-cold-fire};
}

// The slider steps by 200 so both 33% reservations and both grants are integral.
export function beidatExample(maxLife,will,hand) {
  const reserved=(Number(will)+Number(hand))*33;
  const life=maxLife*(100-reserved)/100;
  const threshold=maxLife*35/100;
  return {reserved,life,threshold,low:life<=threshold,spirit:will?maxLife/25:0,shield:hand?maxLife/8:0};
}

export const streamerGroups10=await (await fetch('api/guide/streamers')).json();
export const tipsByVersion={'1.0':await (await fetch('api/guide/tips')).json()};
export const tipsFor = version => Object.hasOwn(tipsByVersion,version) ? tipsByVersion[version] : [];

const compact = text => text.replaceAll(/\s/g,'').toLowerCase();
export function tipSearchText(topic) {
  const parts=topic.sections.flatMap(s=>[s.title,s.text,s.steps,s.table,s.bases,s.note,s.sites,s.examples?.map(e=>[e.name,e.base,e.prefixes,e.suffixes]),s.comparison?.stages.map(stage=>[stage.label,stage.prefixes,stage.suffixes,stage.extra,stage.hint]),s.links?.map(([,desc])=>desc),s.pictures?.map(([,name,hint])=>[name,hint])]);
  for (const c of topic.citadels||[]) parts.push(c.name,c.light,c.landmark,c.boss,c.fragment);
  const reading=topic.sources.filter(([, ,hint])=>hint).map(([name,,hint])=>[name,hint]);
  const text=[topic.group,topic.subgroup,topic.title,topic.summary,topic.access?.route,topic.access?.action,topic.keywords,topic.tool?.title,topic.tool?.site,topic.tool?.hint,topic.video?.channel,topic.video?.label,...topic.sections.flatMap(s=>[s.clip?.channel,s.clip?.label]),reading,...parts].flat(Infinity).flatMap(searchTerms).join(' ');
  return text;
}

export function matchesTip(topic,query) {
  return topic.terms?.some(term=>matchCombatTerm(term,query)) || compact(tipSearchText(topic)).includes(compact(query));
}
