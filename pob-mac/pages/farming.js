// 1.0 · Sources describe the farming method. Milestones and choices are our
// progression examples, using the connected paths in atlas-routes.js.
// Rows in stages are cumulative: common, primary mechanic, optional second mechanic.
import { commonPlans, plans } from './mapping.js';

export const atlasBasics='아틀라스 포인트 분배 기본 설명';
// Suggested tiers for the repeatable strategy, independent of game unlocks.
export const farmStages={
  basic:'기본 가이드',
  early:'초반 (T1–5)',
  mid:'중반 (T6–14)',
  high:'고티어 (T15–16)'
};
export const economyBase='https://poe.ninja/poe2/economy/conquerorsofwraeclast/';
const fubgun='https://mobalytics.gg/poe-2/atlas-trees/fubgun-atlas-tree-strats';
const fourEasy='https://www.youtube.com/channel/UCDVJ2prqR725q28ETkF0pvw';
export const farms=await (await fetch('api/guide/farms')).json();
export function farmFor(params) {
  return farms.find(f=>f.id===params.get('farm'));
}

export function farmAllocation(farm,params) {
  const id=farm.plan;
  const paths=commonPlans.includes(id)?[id]:['core',id,...(farm.second?[farm.second]:[])];
  const order=[],jumps=[],counts=paths.map(()=>0);
  const limits=paths.map(path=>plans[path].steps.at(-1)[0]);
  for (const stage of [...farm.stages,limits]) {
    paths.forEach((path,i)=>{
      for (;counts[i]<stage[i];counts[i]++) order.push(path);
    });
    jumps.push(order.length);
  }
  // Open on the third milestone unless the link specifies an exact point.
  const query=params.get('total');
  const total=/^\d+$/.test(query)?Math.min(Number(query),order.length):jumps[2];
  // The main strategy owns the shared choices. Only copy the secondary tree's
  // dedicated choices, never overwrite the shared tree with a second route.
  const choices={...plans[farm.second]?.choices,...plans[id].choices,...farm.choices};
  return {id,total,paths,order,choices,jumps,stepNotes:farm.stepNotes};
}
