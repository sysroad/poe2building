// Model natural explicit affixes only. Existing rolls occupy slots before any new step.
export const rarities={normal:'일반',magic:'마법',rare:'희귀'};
export const sides=['접두어','접미어'];
export const capacity=base=>base.cap||[3,3];
export const validLevel=level=>Number.isInteger(level) && level>=1 && level<=100;
export const rangeText=([lo,hi])=>lo===hi?String(lo):lo+'–'+hi;

export function fill(mod,values) {
  let i=0;
  return mod.text.replaceAll('#',()=>values[i++]||'무관');
}

export function bestTier(mod,level) {
  return mod.tiers.findIndex(([lv])=>lv<=level)+1;
}

export function sharedTier(mod,fields,level) {
  if (fields.length===1 && /^T[1-9]\d*$/.test(fields[0])) {
    const tier=Number(fields[0].slice(1));
    return tier<=mod.tiers.length?tier:0;
  }
  // Older links used one numeric threshold per stat. Restore the tier shown
  // in that UI, including for hybrid modifiers with multiple ranges.
  if (fields.length!==mod.tiers[0][1].length ||
      fields.some(v=>v!=='' && !/^\d{1,8}(?:\.\d{1,6})?$/.test(v))) return 0;
  if (fields.every(v=>v==='')) return bestTier(mod,level);
  return mod.tiers.findLastIndex(([,ranges])=>ranges.every(([,hi],i)=>hi>=Number(fields[i])))+1;
}

export const emptySlots=base=>capacity(base).flatMap((n,side)=>Array.from({length:n},()=>({side})));

export function loadSlots(group,base,params,level) {
  const slots=emptySlots(base);
  if (!params.has('base')) return slots;
  for (const line of params.getAll('mod').slice(0,slots.length)) {
    const [key,...fields]=line.split(',');
    const mod=group.mods.find((_,i)=>String(i)===key);
    if (!mod || slots.some(s=>s.mod?.family===mod.family)) continue;
    const slot=slots.find(s=>!s.mod && s.side===mod.side);
    if (!slot) continue;
    const owned=fields.at(-1)==='owned';
    if (owned) fields.pop();
    const tier=sharedTier(mod,fields,level);
    if (tier) Object.assign(slot,{mod,tier,owned});
  }
  return slots;
}

export function inspect(mod,tier,level,owned=false,rolls,fractured=false) {
  if (!Number.isInteger(tier) || tier<1 || tier>mod.tiers.length) {
    return {mod,tier,owned,error:'등급을 선택하세요.'};
  }
  const [needed,ranges]=mod.tiers[tier-1];
  // An existing, verified fracture can be above the natural roll limit of its base.
  if (needed>level && !fractured) return {mod,tier,needed,owned,error:'T'+tier+' · 아이템 레벨 '+needed+' 이상 필요'};
  const essence=mod.essences?.find(([,bounds])=>bounds.length===ranges.length &&
    bounds.every(([lo,hi],i)=>lo===ranges[i][0] && hi===ranges[i][1]));
  if (typeof fractured!=='boolean' || (fractured && !rolls) ||
      rolls!==undefined && (!owned || !Array.isArray(rolls) || rolls.length!==ranges.length ||
      ranges.some(([lo,hi],i)=>!Number.isFinite(rolls[i]) || rolls[i]<lo || rolls[i]>hi))) {
    return {mod,tier,owned,error:'보유 수치를 확인하세요.'};
  }
  const label='T'+tier+' · '+fill(mod,rolls?rolls.map(String):ranges.map(rangeText));
  return {mod,tier,needed,essence,label,owned,...(rolls && {rolls}),...(fractured && {fractured})};
}

export function blocked(mod,others,level) {
  const conflict=others.find(m=>m.family===mod.family);
  if (conflict) return conflict===mod?'이미 선택':'같은 계열 선택됨';
  const minimum=mod.tiers.at(-1)[0];
  return minimum>level?'아이템 Lv. '+minimum+' 필요':'';
}

export const currency={
  Orb_of_Transmutation:{name:'진화의 오브',picture:'CurrencyUpgradeToMagic',price:1/5.55},
  Orb_of_Augmentation:{name:'확장의 오브',picture:'CurrencyAddModToMagic',price:1/5.76},
  Regal_Orb:{name:'제왕의 오브',picture:'CurrencyUpgradeMagicToRare',price:1/1.15},
  Chaos_Orb:{name:'카오스 오브',picture:'CurrencyRerollRare',price:11.5},
  Exalted_Orb:{name:'엑잘티드 오브',picture:'CurrencyAddModToRare',price:1},
  Omen_of_Sinistral_Exaltation:{name:'좌측 찬미의 징조',picture:'Omen_of_Sinistral_Exaltation',price:7.87},
  Omen_of_Dextral_Exaltation:{name:'우측 찬미의 징조',picture:'Omen_of_Dextral_Exaltation',price:16.9}
};

// 1.0 minimum modifier levels. Prices are PoE2DB 24h exchange ratios in exalts, 2026-12-23.
const graded={
  Orb_of_Transmutation:[[44,1/2.5],[70,18.2]],
  Orb_of_Augmentation:[[44,1/2.68],[70,54.9]],
  Regal_Orb:[[35,1.98],[50,29.6]],
  Exalted_Orb:[[35,8.73],[50,713]],
  Chaos_Orb:[[35,29.1],[50,715]]
};
for (const [id,variants] of Object.entries(graded)) {
  variants.forEach(([minimum,price],i)=>{
    currency[(i?'Perfect_':'Greater_')+id]={...currency[id],minimum,price,name:(i?'완벽한 ':'상위 ')+currency[id].name};
  });
}

// Exclude low tiers only after applying the item-level ceiling. Keep the best
// available tier if the minimum would otherwise eliminate the modifier.
export function rollTiers(mod,level,minimum=0) {
  const first=bestTier(mod,level);
  if (!first || level<minimum) return [];
  const tiers=[first];
  for (let i=first;i<mod.tiers.length && mod.tiers[i][0]>=minimum;i++) tiers.push(i+1);
  return tiers;
}

// The planner and finishing screen must use the same denominator. Future goals
// are still eligible rolls. Only occupied families and unavailable sides block.
export function rollPool({group,base,level,goals},onlySide,minimum=0) {
  const room=capacity(base).map((n,s)=>n-goals.filter(g=>g.mod.side===s).length);
  const taken=new Set(goals.map(g=>g.mod.family));
  const rows=[];
  group.mods.forEach((mod,index)=>{
    if ((onlySide!==undefined && mod.side!==onlySide) || room[mod.side]<=0 || taken.has(mod.family)) return;
    for (const tier of rollTiers(mod,level,minimum)) rows.push({mod,index,tier,weight:mod.tiers[tier-1][2]});
  });
  if (rows.every(r=>r.weight>0)) {
    const total=rows.reduce((sum,r)=>sum+r.weight,0);
    for (const row of rows) row.probability=row.weight/total;
  }
  return rows;
}

export function orbChoices(kind,level,goal) {
  if (!Object.hasOwn(graded,kind)) return [];
  return [kind,'Greater_'+kind,'Perfect_'+kind].map(id=>{
    const {minimum=0}=currency[id];
    const tiers=goal?rollTiers(goal.mod,level,minimum):[];
    const reason=level<minimum?'레벨 부족':goal && !tiers.includes(goal.tier)?'목표 등급 제외':'';
    return {id,minimum,tiers,reason};
  });
}

// Group by modifier, not family. Mutually exclusive modifiers can still be
// distinct outcomes (e.g. reduced chill, freeze or shock duration).
export function groupRolls(pool,goal) {
  const options=new Map();
  const weightOf=rows=>rows.every(r=>r.weight>0)?rows.reduce((s,r)=>s+r.weight,0):null;
  const total=weightOf(pool);
  const summarize=rows=>{
    const weight=weightOf(rows);
    return {weight,probability:total?weight/total:null};
  };
  for (const row of pool) {
    if (!options.has(row.index)) options.set(row.index,[]);
    options.get(row.index).push(row);
  }
  const sections=sides.map((_,side)=>{
    const mods=[];
    for (const rows of options.values()) {
      const {mod,index}=rows[0];
      if (mod.side===side) mods.push({mod,index,rows,target:mod===goal?.mod,...summarize(rows)});
    }
    mods.sort((a,b)=>Number(b.target)-Number(a.target) || b.probability-a.probability);
    return {side,mods,...summarize(mods)};
  }).filter(s=>s.mods.length);
  if (goal && sections[1]?.side===goal.mod.side) sections.reverse();
  return {sections,total};
}

function odds(choice,goal,side,pool) {
  if (pool[0]?.probability==null) return;
  const hits=pool.filter(r=>goal?r.mod===goal.mod:r.mod.side===side);
  choice.any=hits.reduce((sum,r)=>sum+r.weight,0)/pool.reduce((sum,r)=>sum+r.weight,0);
  choice.probability=goal?hits.find(r=>r.tier===goal.tier)?.probability:choice.any;
}

export function startingError(rarity,goals) {
  const owned=goals.filter(g=>g.owned);
  if (typeof rarity!=='string' || !Object.hasOwn(rarities,rarity)) return '시작 장비를 선택하세요.';
  if (rarity==='normal') return owned.length?'보유 옵션이 있으면 마법 또는 희귀 장비를 선택하세요.':'';
  if (!owned.length) return '이미 붙은 옵션을 선택한 뒤 해당 줄의 ‘보유’에 체크하세요.';
  if (rarity==='magic' && sides.some((_,side)=>owned.filter(g=>g.mod.side===side).length>1)) {
    return '마법 장비는 접두어와 접미어를 하나씩만 보유할 수 있습니다. 보유 표시나 시작 장비를 확인하세요.';
  }
  return '';
}

export function plan(base,level,goals,useOmens=false,rarity='normal',{group,orbs={}}={}) {
  const cap=capacity(base);
  if (!validLevel(level) || !goals.length || goals.some(g=>g.error || g.needed>level && !g.fractured) || startingError(rarity,goals) ||
      new Set(goals.map(g=>g.mod.family)).size!==goals.length ||
      cap.some((n,s)=>goals.filter(g=>g.mod.side===s).length>n)) return null;
  const targets=goals.filter(g=>!g.owned);
  const steps=[],materials=new Map(),used=cap.map((_,side)=>goals.filter(g=>g.owned && g.mod.side===side).length);
  let magic=rarity!=='rare';
  const occupied=goals.filter(g=>g.owned),selected={};
  let needed=Math.max(1,...targets.map(g=>g.needed));
  function add(kind,goal,side,omen) {
    const key=goal?.mod.family??'_initial';
    const choices=orbChoices(kind,level,goal);
    // A saved preference is specific to the action AND the target, even if
    // several Exalted Orbs are used in the same craft.
    const chosen=choices.find(c=>!c.reason && c.id===orbs[key]) || choices[0];
    const id=chosen?.id??kind;
    if (id!==kind) {
      selected[key]=id;
      needed=Math.max(needed,chosen.minimum);
    }
    let pool;
    if (group) {
      const onlySide=omen || kind==='Orb_of_Augmentation'?side:undefined;
      for (const choice of choices) {
        if (choice.reason) continue;
        const rows=rollPool({group,base,level,goals:occupied},onlySide,choice.minimum);
        odds(choice,goal,side,rows);
        if (choice===chosen) pool=rows;
      }
      if (goal) occupied.push(goal);
    }
    for (const key of [omen,id]) if (key) materials.set(key,(materials.get(key)||0)+1);
    used[side]++;
    steps.push({id,kind,key,choices,chosen,pool,goal,side,omen,free:cap[side]-used[side]-
      targets.filter(g=>g.mod.side===side && !steps.some(s=>s.goal===g) && g!==goal).length});
  }
  // Reserve the promotion for a guaranteed roll. Prefer keeping one of each side for magic.
  const count=cap.map((_,s)=>goals.filter(g=>g.mod.side===s).length);
  const reserve=magic && targets.filter(g=>g.essence).sort((a,b)=>
    Number(count[a.mod.side]===1)-Number(count[b.mod.side]===1))[0];
  const rest=targets.filter(g=>g!==reserve).sort((a,b)=>b.needed-a.needed);
  if (rarity==='normal') {
    const first=rest.shift();
    add('Orb_of_Transmutation',first,first?.mod.side ?? (1-reserve.mod.side));
  }
  if (magic) {
    const opposite=rest.findIndex(g=>!used[g.mod.side]);
    if (opposite>=0) {
      const [second]=rest.splice(opposite,1);
      add('Orb_of_Augmentation',second,second.mod.side);
    }
    if (reserve || rest.length) {
      const next=reserve || rest.shift();
      add(reserve?reserve.essence[0]:'Regal_Orb',next,next.mod.side);
      magic=false;
    }
  }
  for (const goal of rest) {
    const side=goal.mod.side;
    const omen=useOmens && used[1-side]<cap[1-side] ?
      (side?'Omen_of_Dextral_Exaltation':'Omen_of_Sinistral_Exaltation'):null;
    add('Exalted_Orb',goal,side,omen);
  }
  return {steps,materials,rarity,needed,magic,orbs:selected};
}
