import { fill } from './craft-plan.js';
import { adjustedRanges, isFractured } from './finish-plan.js';

export function baseName({base,group}) {
  if (base.slug==='Energy_Blade') return group.slug==='Two_Hand_Swords'?'Energy Blade Two Handed':'Energy Blade One Handed';
  // The catalogue's URL slugs omit possessive apostrophes.
  return base.slug.replaceAll('_',' ').replace(/\b(Scout|Hexer|Scholar|Cursespeaker|Adherent|Scalper|Hawker|Falconer|Arsonist)s\b/g,"$1's");
}

function value([a,b],roll) {
  if (roll==='low') return Math.min(a,b);
  if (roll==='high') return Math.max(a,b);
  const digits=n=>String(n).split('.')[1]?.length||0;
  const scale=10**Math.max(digits(a),digits(b));
  return Math.round((Math.round(a*scale)+Math.round(b*scale))/2)/scale;
}

// Use PoB's English raw item format independently of the display language.
export function pobItem(item,roll='mid') {
  const {magic,base,level,goals,runes,quality,catalyst,anoint,corrupt}=item;
  if (corrupt?.id==='replace') return null; // No known set of surviving affixes.
  const lines=['Rarity: '+(magic?'Magic':'Rare')];
  if (!magic) lines.push('Crafted Item');
  lines.push(baseName(item),'Item Level: '+level);
  if (catalyst) {
    lines.push('Catalyst: '+catalyst.id.split('_')[0].replace(/s$/,"'s"),'CatalystQuality: '+quality);
  } else if (item.martial || item.armour || item.caster) {
    const q=corrupt?.id==='quality'?value(corrupt.range,roll):quality;
    // PoB auto-raises quality on modifiable items with no ID. Give each
    // unfinished copy a fresh, local ID unrelated to accounts or save keys.
    if (!corrupt && q===0) {
      const id=Array.from(crypto.getRandomValues(new Uint32Array(4)),n=>n.toString(16).padStart(8,'0')).join('');
      lines.push('Unique ID: '+id);
    }
    lines.push('Quality: +'+q+'%');
  }
  // PoB reconstructs rune modifiers from their names. Do not add them again as explicits.
  const sockets=runes.map(r=>r.id.replaceAll('_',' '));
  if (corrupt?.id==='socket') sockets.push('None');
  if (sockets.length) lines.push('Sockets: '+sockets.map(()=>'S').join(' '),...sockets.map(name=>'Rune: '+name));

  const resolve=line=>line.replace(/\(([\d.]+)—([\d.]+)\)/g,(_,a,b)=>value([Number(a),Number(b)],roll));
  const implicits=[];
  if (anoint) implicits.push('{enchant}Allocates '+anoint.english);
  for (const line of base.implicit||[]) {
    for (const stat of line.split(' / ')) if (!stat.startsWith('local weapon implicit hidden')) implicits.push(resolve(stat));
  }
  if (corrupt?.english) {
    for (const stat of corrupt.english.split(' / ')) implicits.push('{implicit}'+resolve(stat));
  }
  lines.push('Implicits: '+implicits.length,...implicits);
  for (const goal of goals) {
    const values=adjustedRanges(goal,item).map(range=>String(value(range,roll)));
    const stats=fill({text:goal.mod.english},values).split(' / ');
    for (const stat of stats) lines.push((isFractured(item,goal)?'{fractured}':'')+stat);
  }
  if (corrupt) lines.push('Corrupted');
  return lines.join('\n');
}
