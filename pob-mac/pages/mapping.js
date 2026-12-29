export const {plans,progression}=await (await fetch('api/atlas')).json();
export const commonPlans=['core','boxes','essence'];

// One entry per paid node. The two pools are earned separately in game.
// Finish the common Waystone branches, then alternate the existing route milestones.
function makeOrder(id) {
  const plan=plans[id],limit=plan.steps.at(-1)[0];
  if (commonPlans.includes(id)) return Array(limit).fill(id);
  const order=[];
  const milestones=[plan.steps[0][0],plan.steps[1][0],plan.starter,
    ...plan.steps.filter(([end])=>end>plan.starter).map(([end])=>end)];
  const shared=plans.core.steps.map(([end])=>end).filter(end=>end>=9);
  let common=0,special=0;
  for (const [index,end] of shared.entries()) {
    while (common<end) { order.push('core'); common++; }
    const target=milestones[index]??limit;
    while (special<target) { order.push(id); special++; }
  }
  return order;
}
export const allocationOrder=Object.fromEntries(Object.keys(plans).map(id=>[id,makeOrder(id)]));

export function pathCounts(order,total,paths) {
  const counts=Object.fromEntries(paths.map(path=>[path,0]));
  for (let i=0;i<total;i++) counts[order[i]]++;
  return counts;
}

export function allocationAt(id,total) {
  const order=allocationOrder[id];
  const counts=pathCounts(order,total,[id,'core']);
  const points=counts[id];
  const common=commonPlans.includes(id)?points:counts.core;
  return {points,common,next:order[total]};
}

// A click on a route entry jumps the total to the point where that node is earned.
export function totalForNode(id,path,n,order=allocationOrder[id]) {
  if (n===0) return 0;
  let count=0;
  return order.findIndex(key=>key===path && ++count===n)+1;
}

export function routeSelection(params) {
  const key=params.get('mapping');
  const id=Object.hasOwn(plans,key)?key:'core';
  const limit=plans[id].steps.at(-1)[0];
  const count=(name,cap)=>/^\d+$/.test(params.get(name))?Math.min(Number(params.get(name)),cap):null;
  const total=count('total',allocationOrder[id].length);
  if (total!==null) return {id,total};
  // Old shared links store two counts. Retain their sum, or the requested node
  // for single-route links, and always display the same recommendation for it.
  const points=count('points',limit)??plans[id].steps[0][0];
  if (commonPlans.includes(id)) return {id,total:points};
  const common=count('common',plans.core.steps.at(-1)[0]);
  if (common!==null) return {id,total:common+points};
  return {id,total:points===limit?allocationOrder[id].length:totalForNode(id,id,points)};
}
