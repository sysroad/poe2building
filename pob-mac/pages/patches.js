import { searchTerms } from './i18n.js';
// GGG 게시 시각(한국 시간) 순. post는 원문, ko는 별도로 발행된 한국어 공지 번호입니다.
// 후속 패치가 나와도 당시 예고를 유지하고 새 공지를 위에 추가합니다.
export const patchTypes = {patch:'패치 노트',preview:'개발 예고',hotfix:'핫픽스'};
export const patches=await (await fetch('api/guide/patches')).json();
const normalize = s => s.toLowerCase().replace(/\s/g,'');
export function matchesPatch(entry,kind,query) {
  if (kind && kind!==entry.type) return false;
  const [date,time]=entry.published.split('T');
  const [,month,day]=date.split('-');
  const fields=[entry.version,entry.title,entry.summary,date,date.replaceAll('-','.'),time,
    Number(month)+'월 '+Number(day)+'일',patchTypes[entry.type],...(entry.items||[]).flat(),entry.note];
  const text=fields.filter(Boolean).flatMap(searchTerms).map(normalize).join(' ');
  const terms=query.trim().toLowerCase().replace(/핫픽스\s+(?=\d)/g,'핫픽스').split(/\s+/);
  return terms.every(term=>text.includes(term));
}
