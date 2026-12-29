// 1.0. Screenshot callouts use percentages of the uncropped frame.
const factory=['Guides Factory · AsmodeusClips','https://guides-factory.com/guides/poe2-endgame-guide?league=Standard'];
const inven=['인벤 · 아틀라스 패시브 포인트','https://www.inven.co.kr/board/poe/6317/40613'];
const forge=['PoE2 Forge','https://www.poe2forge.com/guides/path-of-exile-2-endgame-atlas/'];
const fortress=['All Things How','https://allthings.how/path-of-exile-2-atlas-endgame-guide/'];
const db=page=>'https://poe2db.tw/kr/'+page;
const uniqueMapsCredit=['GameSteed','https://www.gamesteed.org/guide/path-of-exile-2-all-unique-maps'];
const wispCredit=['DVING · Ensigame','https://ensigame.com/articles/gaming/azmerian-wisps-in-path-of-exile-2'];

// PoEasy's chapters introduce the mechanics. Farming examples use separate footage.
const intro=start=>({id:'A8hQrQIrrBQ',channel:'포이지 · 4Easy',label:'기본 원리',edition:'출시 전',start});
const hakgu=(start,label)=>({id:'VfdA2veLrww',channel:'김학구 HAKGU',label,edition:'출시 전',start});
const atlasCorrection=['김학구 · 1.0 포인트 정정','https://www.youtube.com/watch?v=VfdA2veLrww&lc=UgwLO9tTXPJxR2xP5vN4AaABAg'];

export const atlasRefuge={name:'지구라트 피난처',x:2793,y:1775};
export const endgameTitle='엔드게임 · 매핑';
export const chapters=await (await fetch('api/guide/chapters')).json();
const story=chapters.find(c=>c.atlas);
export const leagueRoute=story.landmarks.find(g=>g.id==='league');
const core=story.landmarks.find(g=>g.id==='core').places;
const quests=chapters.find(c=>c.id==='quests').events;
// Only named landmarks are fixed. Dashed example pins never enter the landmark index.
const landmarks=story.landmarks.flatMap(g=>g.places);
export const questRoutes=quests.filter(q=>q.map).map(({id,title,label,diagram,steps,tip,map})=>({
  ...map,id,title,label,master:!!diagram,note:tip,
  places:map.targets.map((target,i)=>({
    ...(target.id&&landmarks.find(p=>p.id===target.id)),...target,body:steps[i]
  }))
}));
export const masterRoutes=questRoutes.filter(r=>r.master);
export const coreGuides=core.map(place=>({place,quest:quests.find(q=>q.id===place.event)}));
export const localEvents=quests.find(q=>q.id==='local');
export const mapEvents=quests.filter(q=>q.group===localEvents.group||q.shot);

// Atlas destinations and trials have their own shots. Other encounters share farming media.
export function questScene(event) {
  if (event.shot) return {image:event.image,...event.shot};
  const scene=chapters.find(c=>c.id==='farm').sections.find(s=>s.image===event.image);
  if (!scene) throw new Error('Missing encounter image for '+event.id);
  const preview=event.photo||scene.preview;
  return preview?{...scene,...preview}:scene;
}

// Old shared links use step alone to open a pin on the interactive route.
export function selectedChapter(params) {
  return chapters.find(c=>c.id===params.get('chapter'))||
    chapters.find(c=>c.id===(params.has('step')?'expand':'start'));
}
