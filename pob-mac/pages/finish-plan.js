import {capacity,currency,fill,inspect,orbChoices,rangeText,rollPool,sides} from './craft-plan.js';

const catalysts={Flesh:'life',Neural:'mana',Carapace:'defences','Uul-Netols':'physical',Xophs:'fire',
  Tuls:'cold',Eshs:'lightning',Chayulas:'chaos',Reaver:'attack',Sibilant:'caster',
  Skittering:'speed',Adaptive:'attribute',Necrotic:'minion'};
const emotions={
  DilutedLiquidIre:'희석된 액체 진노',DilutedLiquidGuilt:'희석된 액체 죄책감',DilutedLiquidGreed:'희석된 액체 탐욕',
  LiquidParanoia:'액체 집착',LiquidEnvy:'액체 선망',LiquidDisgust:'액체 혐오',LiquidDespair:'액체 절망',
  ConcentratedLiquidFear:'농축된 액체 두려움',ConcentratedLiquidSuffering:'농축된 액체 고통',
  ConcentratedLiquidIsolation:'농축된 액체 고립',PotentLiquidMelancholy:'위력적인 액체 우울',
  PotentLiquidFerocity:'위력적인 액체 흉포함',PotentLiquidContempt:'위력적인 액체 경멸'
};

export function equipment(group,base,level,goals,route,quality=0) {
  const {slug}=group;
  const jewellery=['Rings','Amulets'].includes(slug);
  const armour=!!group.defence || ['Foci','Bucklers','Targes','Tower_Shields','Crest_Shields'].includes(slug);
  const caster=['Wands','Staves','Sceptres'].includes(slug);
  const martial=!armour && !jewellery && !caster && !['Belts','Quivers'].includes(slug);
  const two=slug.startsWith('Two_Hand_') || ['Bows','Crossbows','Staves','Quarterstaves','Talismans'].includes(slug);
  const sockets=armour?(group.type==='갑옷'?2:1):martial || ['Wands','Staves'].includes(slug)?(two?2:1):0;
  const maxQuality=20+Number(base.stats.join(' ').match(/최대 퀄리티 \+(\d+)%/)?.[1]||0);
  const initial=route.steps[0];
  return {group,base,level,goals,armour,caster,martial,jewellery,sockets,maxQuality,lock:goals.find(g=>g.fractured),
    rarity:route.rarity,orbs:route.orbs,pending:initial && !initial.goal?initial.side:null,magic:route.magic,runes:[],quality};
}

// Imported fractures belong to the base. A simulated fracture belongs to its step.
export const isFractured=(item,goal)=>goal.fractured || item.lock===goal;

export function adjustedRanges({mod,tier,rolls},item) {
  const ranges=rolls?rolls.map(n=>[n,n]):mod.tiers[tier-1][1];
  if (!item.catalyst || !mod.tags.includes(item.catalyst.tag)) return ranges;
  return ranges.map(range=>range.map(n=>{
    const unit=Number.isInteger(n)?1:100;
    return Math.floor(n*unit*(100+item.quality)/100+1e-7)/unit;
  }));
}

export function statLine(goal,item) {
  if (!item.catalyst || !goal.mod.tags.includes(item.catalyst.tag)) return goal.label;
  const ranges=adjustedRanges(goal,item);
  return 'T'+goal.tier+' · '+fill(goal.mod,ranges.map(rangeText))+' ≈';
}

function pool(item,onlySide,minimum) {
  const list=rollPool(item,onlySide,minimum).map(({mod,index,tier,weight,probability})=>{
    const goal=inspect(mod,tier,item.level);
    return {id:index+'.'+tier,title:goal.label,detail:sides[mod.side]+' · 아이템 Lv. '+goal.needed,weight,goal,probability};
  });
  if (list[0]?.probability!=null) list.sort((a,b)=>b.probability-a.probability);
  return list;
}

// PoE2DB 1.0 /Forgemarks and /Bloodmarks. Keep special results out of
// the ordinary exalt pool. The same source line may be rolled again.
const forgeMaterials={
  armour:['다홍색 가죽','보존 불가능한 가죽','죽지 않는 가죽'],
  jewellery:['주홍빛 골드','금빛 골드','영원의 골드'],
  weapon:['진홍철','핏빛철','군왕철']
};
const bloodPools={
  장화:['엘드라의 피 약병',[
    ['GrantedSkill','스킬 부여: 부패','Grants Skill: Decompose'],
    ['ImmuneToChill','냉각에 면역','Immune to Chill'],
    ['CannotBeFrozen','동결될 수 없음','Cannot be Frozen']
  ]],
  반지:['리트바의 피 약병',[
    ['IncreaseSocketedGemLevel','모든 바람 스킬 젬 레벨 +1','+1 to Level of all Wind Skill Gems'],
    ['EnemyElementalResistanceInStorms','플레이어의 폭풍 안에 있는 적들의 모든 원소 저항 #%','Enemies in your Storms have #% to all Elemental Resistances',[-25,-15]],
    ['IncreasedSkillSpeed','직접 사용하는 폭풍 스킬 안에 있는 동안 스킬 속도 #% 증가','#% increased Skill Speed while in Storm Skills you use yourself',[10,12]],
    ['ArmourBreak','적 강력 기절 시 방어구의 #% 파괴','Break #% of Armour on Heavy Stunning an Enemy',[10,25]],
    ['ReducedManaReservationsCost','스킬의 점유 효율 #% 증가','#% increased Reservation Efficiency of Skills',[5,10]]
  ]]
};
export function forgeMarks(item,goal) {
  if (!goal || item.magic || item.corrupt || item.lock || item.pending!==null || !item.goals.includes(goal)) return [];
  const kind=item.jewellery?'jewellery':item.armour || item.group.slug==='Belts'?'armour':'weapon';
  const marks=[['n','제련의 징표',0],['g','상위 제련의 징표',35],['p','완벽한 제련의 징표',50]]
    .map(([id,name,minimum],i)=>({id,name,minimum,material:forgeMaterials[kind][i]}));
  const blood=bloodPools[item.group.type];
  if (blood && goal.mod.side===1) marks.push({id:'b',name:'피의 징표',minimum:65,material:blood[0]});
  return marks.filter(m=>m.minimum<=item.level);
}

// A batch is atomic. Remove all selected families before constructing pools.
// No probabilities for joint rolls: their resolution order is not known.
export function forgeOptions(item,batch,slot) {
  const source=item.goals[slot],mark=forgeMarks(item,source).find(m=>m.id===batch[slot]?.mark);
  if (!mark) return [];
  const kept=item.goals.filter((_,i)=>!batch[i]?.mark);
  if (mark.id==='b') {
    return bloodPools[item.group.type][1].map(([family,text,english,range],index)=>{
      const mod={family,text,english,side:1,tags:[],tiers:[[65,range?[range]:[]]]};
      return {id:String(index),goal:{mod,tier:1,needed:65,label:fill(mod,range?[rangeText(range)]:[])}};
    });
  }
  return pool({...item,goals:kept},source.mod.side,mark.minimum)
    .map(row=>kept.length===item.goals.length-1?row:{...row,probability:undefined});
}

function validRolls(ranges,rolls) {
  return Array.isArray(rolls) && rolls.length===ranges.length && ranges.every(([lo,hi],i)=>{
    const n=rolls[i],places=Math.max(...[lo,hi].map(v=>String(v).split('.')[1]?.length||0));
    return Number.isFinite(n) && n>=lo && n<=hi && Number(n.toFixed(places))===n;
  });
}

export function forgeOutcome(item,batch) {
  if (batch.length!==item.goals.length || batch.filter(s=>s?.mark==='b').length>1) return;
  const changes=[],recipe=[],tokens=[],goals=item.goals.slice();
  for (const [slot,entry] of batch.entries()) {
    if (!entry?.mark) continue;
    const source=item.goals[slot],mark=forgeMarks(item,source).find(m=>m.id===entry.mark);
    if (!mark) return;
    const row=forgeOptions(item,batch,slot).find(o=>o.id===entry.id);
    if (!row) return;
    const goal={...row.goal,fractured:true};
    const {mod,tier}=goal;
    const {rolls}=entry;
    if (rolls!==undefined) {
      if (!validRolls(mod.tiers[tier-1][1],rolls) || !rolls.length) return;
      goal.rolls=rolls;
      goal.label=(mark.id==='b'?'':'T'+tier+' · ')+fill(mod,rolls.map(String));
    }
    goals[slot]=goal;
    recipe.push(mark.material);
    changes.push(statLine(source,item)+' → '+statLine(goal,item));
    tokens.push(slot+mark.id+entry.id+(rolls?'@'+rolls.join('_'):''));
  }
  if (!changes.length || new Set(goals.map(g=>g.mod.family)).size!==goals.length) return;
  return {id:tokens.join(','),goals,recipe,changes,title:changes.join(' / '),detail:'재련한 속성은 모두 분열로 고정됩니다.'};
}

function readForge(item,id) {
  if (!id || id.length>112) return;
  const batch=item.goals.map(()=>null);
  for (const token of id.split(',')) {
    const match=/^([0-5])([ngpb])(\d+(?:\.\d+)?)(?:@([\d._-]+))?$/.exec(token);
    if (!match || batch[match[1]]) return;
    const [,slot,mark,result,rolls]=match;
    batch[slot]={mark,id:result,rolls:rolls?.split('_').map(Number)};
  }
  const outcome=forgeOutcome(item,batch);
  if (outcome?.id===id) return outcome;
}

function hysteria(item) {
  if (item.group.type!=='장화' || item.magic || item.goals.some(g=>g.mod.family==='MovementVelocity')) return [];
  const eligible=item.goals.filter(g=>g.mod.side===0 && !isFractured(item,g));
  const mod=item.group.mods.find(m=>m.family==='MovementVelocity');
  const tier=mod.tiers.findIndex(([,[[lo,hi]]])=>lo===30 && hi===30)+1;
  if (!tier) return [];
  // This is the fixed essence roll, independent of the natural T2 ilvl.
  const goal={mod,tier,rolls:[30],label:'발작의 에센스 · 이동 속도 30% 증가'};
  return eligible.map(removed=>({id:String(item.group.mods.indexOf(removed.mod)),removed,goal,
    title:goal.label,detail:statLine(removed,item),probability:1/eligible.length}));
}

const finishOrbs={augment:'Orb_of_Augmentation',regal:'Regal_Orb',exalt:'Exalted_Orb',chaos:'Chaos_Orb'};
export function finishGrades(item,method) {
  return orbChoices(finishOrbs[method],item.level);
}

function improved(item) {
  const {armour,caster,maxQuality,base}=item;
  if (caster) return '장비가 부여하는 스킬 퀄리티 +'+maxQuality+'% · 세부 효과는 스킬에 따라 달라집니다.';
  const stats=[];
  for (const line of base.stats) {
    const match=line.match(/^(방어도|회피|에너지 보호막|룬 수호|물리 피해): ([\d,]+)(?:-([\d,]+))?$/);
    if (!match) continue;
    const raw=match.slice(2).filter(Boolean).map(n=>Number(n.replaceAll(',','')));
    const after=raw.map(n=>Number((n*(100+maxQuality)/100).toFixed(2)));
    stats.push(match[1]+' '+raw.join('~')+' → '+after.join('~'));
  }
  return stats.length?'베이스 기준 · '+stats.join(' / ')+' (명시 속성과 반올림 전)':
    (armour?'기본 방어 수치':'무기 물리 피해')+' '+maxQuality+'% 증폭';
}

function enchantments(item,passives) {
  const terms=item.goals.map(g=>g.mod.text.split('#')[0].replace(/[+~ ]+$/,'')).filter(s=>s.length>1);
  return passives.map(p=>{
    const detail=p.stats.join(' · ');
    return {id:p.id,title:p.name,detail,recipe:p.recipe.map(k=>emotions[k]),english:p.english,
      related:terms.filter(t=>detail.includes(t)).length};
  }).sort((a,b)=>b.related-a.related);
}

export function speedRolls(item,row) {
  return item.group.type==='장화' && row[2]==='(3—5)% increased Movement Speed'?[3,4,5]:[];
}

function corruption(item) {
  const socket=item.martial||item.armour;
  const list=[
    {id:'same',title:'타락 표시만 추가',detail:'기존 옵션 유지'},
    {id:'replace',title:'기존 옵션 1~3개 무작위 교체',detail:'교체 대상과 새 수치 미확정 · 이전 옵션을 보장할 수 없습니다.'},
    {id:'enchant',title:'타락 전용 효과 추가',detail:'부위에 맞는 후보 중 하나를 선택해 결과를 확인하세요.'}
  ];
  if (socket) list.push({id:'socket',title:'증강물 홈 +1',detail:'일반 홈 한도 '+item.sockets+'개 → 최대 '+(item.sockets+1)+'개'});
  if (item.caster) {
    const range=[Math.max(0,item.quality-10),Math.min(23,item.quality+10)];
    list.push({id:'quality',title:'무기 퀄리티 무작위 변경',range,detail:'변동 후 '+range.join('~')+'%'});
  }
  if (list.length===4) for (const row of list) row.probability=0.25;
  return list;
}

// Each action returns only the outcomes possible from the current item.
// Choices are evaluated again when replaying a saved or shared URL.
export function methods(item) {
  if (item.corrupt) return [];
  if (item.pending!==null) return [['initial','첫 마법 속성 확인']];
  const list=[];
  if (hysteria(item).length) list.push(['hysteria','좌측 결정화의 징조 + 발작의 에센스']);
  const forge=forgeMarks(item,item.goals[0]).length && ['reforge','바릭의 재련 작업대 · 징표 선택'];
  const featured=['장화','반지'].includes(item.group.type);
  if (forge && featured) list.push(forge);
  if (item.group.slug==='Amulets') list.push(['anoint','목걸이 주입 · 성유 바르기']);
  if (item.jewellery) list.push(['catalyst','기폭제 · 장신구 퀄리티']);
  if ((item.armour||item.caster||item.martial) && item.quality<item.maxQuality) list.push(['quality','퀄리티 올리기']);
  if (item.runes.length<item.sockets) list.push(['rune','증강물 홈 · 룬 장착']);
  if (item.magic) {
    if (item.goals.length===1) list.push(['augment','확장의 오브 · 마법 속성 추가']);
    list.push(['regal','제왕의 오브 · 희귀로 승급']);
  } else {
    if (item.goals.length<capacity(item.base).reduce((a,b)=>a+b)) list.push(['exalt','엑잘티드 오브 · 속성 추가']);
    if (forge && !featured) list.push(forge);
    if (item.goals.some(g=>!isFractured(item,g))) list.push(['chaos','카오스 오브 · 무작위 속성 교체']);
    if (!item.lock && item.goals.length>=4) list.push(['fracture','분열의 오브 · 속성 고정']);
  }
  if ((!item.magic || item.goals.length>1) && item.goals.some(g=>!isFractured(item,g))) list.push(['annul','소멸의 오브 · 속성 제거']);
  list.push(['vaal','바알 오브 · 타락']);
  return list;
}

export function outcomes(item,method,data,grade=0,remove) {
  if (!methods(item).some(([id])=>id===method)) return [];
  const orb=finishGrades(item,method)[grade];
  if (!Number.isInteger(grade) || (grade && !orb) || orb?.reason) return [];
  switch(method) {
    case 'hysteria': return hysteria(item);
    case 'initial': return pool(item,item.pending,currency[item.orbs?._initial]?.minimum);
    case 'augment': return pool(item,1-item.goals[0].mod.side,orb.minimum);
    case 'exalt': case 'regal': return pool(item,undefined,orb.minimum);
    case 'fracture': case 'annul': case 'chaos': {
      if (method==='fracture' && item.lock) return [];
      const eligible=item.goals.filter(g=>!isFractured(item,g));
      const index=g=>String(item.group.mods.indexOf(g.mod));
      if (method==='chaos' && remove!==undefined) {
        // Conditional on the chosen loss. The removed family may roll again.
        const removed=eligible.find(g=>index(g)===remove);
        if (!removed) return [];
        const after=applyOutcome(item,'annul',{goal:removed});
        return pool(after,undefined,orb.minimum).map(o=>({...o,id:remove+','+o.id,removed}));
      }
      return eligible.map(g=>({id:index(g),title:statLine(g,item),goal:g,
        detail:method==='fracture'?'이 줄을 고정해 제거와 변경을 방지합니다.':
          method==='chaos'?'이 속성이 사라진 경우의 결과 보기':sides[g.mod.side]+' 한 자리 확보',
        probability:1/eligible.length}));
    }
    case 'quality': return [{id:'max',title:(item.armour?'방어구 장인의 고철':item.caster?'신비학자의 식각기':'대장장이의 숫돌')+
      ' · '+item.quality+'% → '+item.maxQuality+'%',detail:improved(item)}];
    case 'rune': {
      const kind=item.armour?'방어구':item.martial?'무도 무기':'마법봉 또는 지팡이';
      return data.materials.filter(r=>r[0]==='rune').flatMap(([,name,id,lv,stats])=>{
        const line=stats.find(([key])=>key===kind || key==='모든 장비');
        if (!line) return [];
        const effect=line[1];
        const related=item.goals.some(g=>effect.startsWith(g.mod.text.split('#')[0]) && g.mod.text.indexOf('#')>1);
        return [{id,title:name,detail:effect,requirement:lv,related:Number(related)}];
      }).sort((a,b)=>b.related-a.related || b.requirement-a.requirement);
    }
    case 'catalyst': return data.materials.filter(r=>r[0]==='catalyst').flatMap(([,name,id,,stat])=>{
      const tag=catalysts[id.split('_')[0]];
      const changed=item.goals.filter(g=>g.mod.tags.includes(tag));
      if (!changed.length || item.catalyst?.tag===tag) return [];
      const next={...item,quality:item.maxQuality,catalyst:{tag}};
      return [{id,title:name,tag,related:changed.length,detail:stat+' 퀄리티 '+item.maxQuality+'%',
        changes:changed.map(g=>statLine(g,item)+' → '+statLine(g,next))}];
    }).sort((a,b)=>b.related-a.related);
    case 'anoint': return enchantments(item,data.passives).filter(o=>o.id!==item.anoint?.id);
    case 'vaal': return corruption(item);
  }
  return [];
}

export function applyOutcome(item,method,outcome) {
  const next={...item};
  switch(method) {
    case 'initial': case 'augment': case 'exalt': case 'regal':
      next.goals=[...item.goals,outcome.goal];
      next.pending=null;
      if (method==='regal') next.magic=false;
      break;
    case 'reforge':
      next.goals=outcome.goals;
      next.lock=next.goals.find(g=>g.fractured);
      break;
    case 'hysteria': case 'chaos':
      if (outcome.removed && !isFractured(item,outcome.removed)) {
        next.goals=item.goals.map(g=>g===outcome.removed?outcome.goal:g);
      }
      break;
    case 'fracture': if (!item.lock) next.lock=outcome.goal; break;
    case 'annul':
      next.goals=item.goals.filter(g=>g!==outcome.goal || isFractured(item,g));
      break;
    case 'quality': next.quality=item.maxQuality; next.boost=outcome.detail; break;
    case 'rune': next.runes=[...item.runes,outcome];break;
    case 'catalyst': next.quality=item.maxQuality;next.catalyst=outcome;break;
    case 'anoint': next.anoint=outcome;break;
    case 'vaal': next.corrupt=outcome;break;
  }
  return next;
}

export function replay(item,steps,data) {
  const path=[];
  for (const raw of steps) {
    const [key,id,extra,...invalid]=raw.split(':');
    const chosen=methods(item).find(([method])=>method===key);
    if (!chosen || invalid.length) break;
    const enchant=key==='vaal' && id==='enchant';
    if (!enchant && extra!==undefined && extra!=='1' && extra!=='2') break;
    const grade=enchant || extra===undefined?0:Number(extra);
    const remove=key==='chaos'?id?.split(',')[0]:undefined;
    if ((key==='reforge' || key==='hysteria') && extra!==undefined) break;
    let outcome=key==='reforge'?readForge(item,id):outcomes(item,key,data,grade,remove).find(o=>o.id===id);
    if (!outcome || key==='chaos' && !outcome.removed) break;
    if (enchant) {
      const [index,value,...rest]=(extra||'').split('@');
      const row=item.group.corruption.find(([lv],i)=>String(i)===index && lv<=item.level);
      if (!row || rest.length) break;
      if (value!==undefined) {
        if (!speedRolls(item,row).includes(Number(value)) || value!==String(Number(value))) break;
        outcome={...outcome,detail:row[1].replace('(3—5)',value),english:row[2].replace('(3—5)',value)};
      } else outcome={...outcome,detail:row[1],english:row[2]};
    }
    const orb=finishGrades(item,key)[grade]?.id;
    if (outcome.removed) outcome={...outcome,title:statLine(outcome.removed,item)+' → '+outcome.title};
    path.push({raw,method:key,name:grade?currency[orb].name:chosen[1],orb,outcome});
    item=applyOutcome(item,key,outcome);
  }
  return {item,path};
}
