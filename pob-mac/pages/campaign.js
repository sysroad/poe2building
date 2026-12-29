const campaign=await (await fetch('api/guide/campaign')).json();
const endgame=campaign.at(-1);
export const campaignFor=v=>v==='1.0'?campaign:[];
export function atlasPath(target) {
  const path=[];
  for(let n=target;n>0;n=endgame.stops[n-1].from??n-1) path.unshift(n);
  return path;
}
export const actTitle=act=> (act.id==='endgame'?'엔드게임':act.id+'장')+' · '+act.name;
export const actLink=(version,act,step=1)=>'?'+new URLSearchParams({version,act:act.id,...(step>1?{step}:{})});

export function rewardLocations(version,keys) {
  return campaignFor(version).filter(a=>a.id!=='endgame').flatMap(act=>
    act.stops.flatMap((point,i)=>keys.some(key=>Object.hasOwn(point.rewards,key))
      ? [{label:act.id+'장 · '+point.name,href:actLink(version,act,i+1)}]:[]));
}
