import { searchTerms } from './i18n.js';
// One encounter can appear in the campaign and on several maps.
const vault=act=>'https://www.poe-vault.com/poe2/guides/act-'+act+'-boss-guide';
const anomalies='https://conquestcapped.com/guides/path-of-exile-2/anomaly-maps/';
const act5='https://pathofexile.gg/path-of-exile-2-act-5-walkthrough/';
// File pages retain the uploader and the original game art attribution.
const shot=(file,key,author,label='전투 화면')=>({
  file,label,credit:'PoE2 Wiki · '+author,source:'https://www.poe2wiki.net/wiki/File:'+key
});
const model=(key,subject)=>({
  file:key+'.webp',label:subject?subject+' · 게임 모델':'게임 모델',
  credit:'Gaming with DaOpa',source:'https://gamingwithdaopa.ellatha.com/poe2/wiki/bosses/'+key+'/'
});

export const bossGroups={all:'전체',1:'1장',2:'2장',3:'3장',4:'4장',5:'5장',6:'6장',maps:'지도',deadly:'강력한 지도 보스',fortress:'성채·요새'};
export const bosses=await (await fetch('api/guide/bosses')).json();
export function bossMatches(boss,group,query='') {
  const norm=s=>s.toLowerCase().replace(/\s+/g,'');
  if (group==='maps' && !boss.maps) return false;
  if ((group==='deadly'||group==='fortress') && boss.group!==group) return false;
  if (/^[1-6]$/.test(group) && String(boss.act)!==group) return false;
  return norm([boss.name,boss.area,...(boss.maps||[]),boss.act && boss.act+'장',boss.window,...boss.cues.flat()].flatMap(searchTerms).join(' ')).includes(norm(query));
}
