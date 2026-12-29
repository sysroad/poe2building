import { locale, t } from './i18n.js';
import { capacity, fill, inspect, validLevel, rarities as raritiesLabel, sides } from './craft-plan.js';
import { baseName } from './craft-pob.js';

const rarityLine=/^(?:아이템\s*)?(?:희귀도|등급|rarity|レアリティ)\s*:\s*(.+)$/i;
const levelLine=/^(?:아이템\s*레벨|item level|アイテムレベル)\s*:\s*(\d+)$/i;
const rarities={일반:'normal',마법:'magic',희귀:'rare',normal:'normal',magic:'magic',rare:'rare',
  ノーマル:'normal',マジック:'magic',レア:'rare'};
const badInput='게임에서 장비에 마우스를 올리고 Ctrl+C로 복사한 전체 내용을 붙여넣으세요.';
const unsupported='일반·마법·희귀 장비만 지원합니다. 미확인, 타락, 복제 장비는 가져올 수 없습니다.';
const complex='옵션을 구분하기 어렵습니다. 고급 속성 설명이 포함된 텍스트를 붙여넣으세요.';
const unknownFracture='분열 옵션을 이 리그의 제작 자료와 맞출 수 없습니다. 장비와 옵션 수치를 확인하세요.';
const fractureFlag=/^(?:분열된?\s*(?:아이템|장비)|분열됨|fractured item|フラクチャー(?:された)?アイテム)$/i;
const fractureTag=/\((?:fractured|분열(?:됨|된(?: 속성(?: 부여)?)?)?|フラクチャー)\)|\[(?:fractured|분열)\]|\{\s*(?:fractured|분열|フラクチャー)[^}]*\}/i;
const tidy=s=>s.normalize('NFKC').replace(/[\u200b-\u200f\ufeff]/g,'').replace(/[’‘]/g,"'").replace(/\s+/g,' ').trim();
const key=s=>tidy(s).toLowerCase().replace(/\s/g,'').replace(/[,](?=\d{3}\b)/g,'').replace(/[–—〜～-]/g,'~');
const templates=(ko,en,t)=>[...new Set([ko,en,t(ko)])];
const separator=/^-{3,}$/;
const lowHigh=/\((\d+(?:\.\d+)?)[-–—~](\d+(?:\.\d+)?)\)/g;

function findBases(groups,name,lines,level,t) {
  let longest=0,choices=[];
  const title=' '+name.toLowerCase()+' ';
  for (const group of groups) for (const base of group.bases) {
    for (const label of templates(base.name,baseName({group,base}),t)) {
      const n=tidy(label).toLowerCase();
      if (n.length<longest || !(title.includes(' '+n+' ') || /[ァ-ヿ]/.test(n) && title.includes(n))) continue;
      if (n.length>longest) {longest=n.length;choices=[];}
      choices.push({group,base});
      break;
    }
  }
  // Some bases share a name but have different requirements or implicit resistances.
  if (choices.length>1) {
    const narrow=predicate=>{const hits=choices.filter(predicate);if (hits.length) choices=hits;};
    const req=lines.join('\n').match(/(?:요구 사항|requirements|要求)[^\n]*?\s*(?:레벨|level|レベル)\s*:?\s*(\d+)/i);
    if (req) narrow(({base})=>base.level===Number(req[1]));
    narrow(({base})=>base.level<=level);
    const itemClass=lines[0].split(':')[1]?.trim();
    narrow(({group})=>[group.type,group.slug.replaceAll('_',' '),t(group.type)].includes(itemClass));
    const shape=s=>key(s).replace(lowHigh,'#').replace(/\d+(\.\d+)?/g,'#');
    const seen=lines.map(s=>shape(s.replace(/\s*\((?:implicit|고정[^)]*)\)$/i,'')));
    narrow(({base})=>[...base.stats,...base.implicit||[]].some(s=>seen.includes(shape(s))));
  }
  return choices;
}

// Match only templates from the local catalogue. A copied line never becomes a pattern.
function pattern(template) {
  const escape=s=>s.replace(/[.*+?^$(){}|[\]\\]/g,'\\$&');
  return new RegExp('^'+key(template).split('#').map(escape).join('(\\d+(?:\\.\\d+)?)')+'$');
}

function modifiers(lines,start) {
  const rows=[],fracturedBlocks=[];
  let block=null,skip=false,extras=false,implicit=0,flag=false;
  for (const line of lines.slice(start+1)) {
    if (separator.test(line)) {block=null;skip=false;continue;}
    if (/^(?:메모|note|備考|참고|가격|제시 가격|price|buyout)\s*:/i.test(line) || /^~(?:b\/o|price)\b/i.test(line)) break;
    if (fractureFlag.test(line)) {flag=true;continue;}
    if (/^(?:활 (?:장착|착용)|can only be equipped|스킬 부여:|grants skill:|付与スキル:)/i.test(line)) continue;
    if (/^Implicits: \d+$/i.test(line)) {implicit=Number(line.split(':')[1]);continue;}
    if (implicit>0) {implicit--;if (/^\{enchant\}/i.test(line)) extras=true;continue;}
    if (/^(?:Quality|퀄리티|品質|Sockets|홈|ソケット|Unique ID|Item Class|요구 사항|Requirements|Requires|Level|레벨|아이템 종류)\s*:/i.test(line)) continue;
    if (/^(?:Rune|룬|ルーン):/i.test(line)) {extras=true;continue;}
    if (/^\{.+\}$/.test(line)) {
      skip=/^\{\s*(?:implicit|고정|인챈트|enchant|rune|룬|증강물|暗黙)/i.test(line);
      if (skip && !/implicit|고정 속성|暗黙/i.test(line)) extras=true;
      block={side:/접두|prefix|プレフィックス/i.test(line)?0:/접미|suffix|サフィックス/i.test(line)?1:null,
        fractured:/fractured|분열|フラクチャー/i.test(line)};
      if (block.fractured) fracturedBlocks.push(block);
      continue;
    }
    if (skip || /\((?:implicit|고정(?: 속성(?: 부여)?)?|暗黙)\)$/i.test(line)) continue;
    if (/\((?:rune|룬|enchant|인챈트|증강물|augment|ルーン|エンチャント)(?: 속성(?: 부여)?)?\)$/i.test(line)) {extras=true;continue;}
    const bounds=[];
    const tagged=fractureTag.test(line);
    if (tagged && block) block.fractured=true;
    let plain=line.replace(lowHigh,(_,a,b)=>{bounds.push([+a,+b]);return '';});
    if (tagged) plain=plain.replace(fractureTag,'').replace(/\s*\((?:crafted|제작)\)$/i,'').trim();
    for (const part of plain.split(' / ')) rows.push({line:part,block,stat:key(part),bounds,fractured:tagged});
  }
  // A fracture applies to the entire affix, including every line of a hybrid.
  if (fracturedBlocks.some(b=>!rows.some(row=>row.block===b))) throw Error(unknownFracture);
  for (const row of rows) if (row.block?.fractured) row.fractured=true;
  return {rows,extras,flag};
}

// A hybrid consumes several stat lines but only one affix slot. Advanced
// descriptions explicitly group those lines. Otherwise compare all legal fits.
function combinations({base,group},rows,level,rarity,t,pickFracture) {
  if (rarity==='normal') return [{goals:[],unmatched:rows.map(r=>r.line)}];
  const candidates=rows.map(()=>[]);
  let budget=12000;
  for (const mod of group.mods) {
    for (const tpl of templates(mod.text,mod.english,t)) {
      const parts=tpl.split(/\s*\/\s*/).map(pattern);
      function match(i,indexes,values,bounds) {
        if (--budget<0) throw Error(complex);
        if (i<parts.length) {
          for (const [j,row] of rows.entries()) {
            if (indexes.includes(j) || indexes.length && (row.block!==rows[indexes[0]].block ||
                row.fractured!==rows[indexes[0]].fractured) ||
                row.block?.side!=null && row.block.side!==mod.side) continue;
            const found=row.stat.match(parts[i]);
            if (found) match(i+1,[...indexes,j],[...values,...found.slice(1).map(Number)],[...bounds,...row.bounds]);
          }
          return;
        }
        const block=rows[indexes[0]].block;
        if (block && rows.some((row,j)=>row.block===block && !indexes.includes(j))) return;
        const fractured=rows[indexes[0]].fractured;
        const fits=[];
        mod.tiers.forEach(([lv,ranges],k)=>{
          if ((lv<=level || fractured || pickFracture) && values.length===ranges.length && ranges.every(([a,b],j)=>a<=values[j] && values[j]<=b)) fits.push(k);
        });
        const exact=fits.filter(k=>JSON.stringify(mod.tiers[k][1])===JSON.stringify(bounds));
        for (const k of exact.length?exact:fits) {
          const mask=indexes.reduce((m,j)=>m|(1<<j),0);
          const list=candidates[Math.min(...indexes)];
          if (!list.some(c=>c.mask===mask && c.goal.mod===mod && c.goal.tier===k+1)) {
            // For unmarked trade copies, over-level matches are only candidates.
            // They must be explicitly confirmed as fractured before applying.
            const goal=inspect(mod,k+1,pickFracture?Math.max(level,mod.tiers[k][0]):level,true,values,fractured);
            list.push({mask,goal});
          }
        }
      }
      match(0,[],[],[]);
    }
  }
  const cap=capacity(base).map(n=>rarity==='magic'?Math.min(1,n):n);
  let best=Infinity,results=[];
  function visit(i,mask,goals,unmatched) {
    if (--budget<0) throw Error(complex);
    if (unmatched.length>best) return;
    if (i===rows.length) {
      if (unmatched.length<best) {best=unmatched.length;results=[];}
      if (results.length<33) results.push({goals,unmatched});
      return;
    }
    if (mask&(1<<i)) return visit(i+1,mask,goals,unmatched);
    for (const c of candidates[i]) {
      const {side,family}=c.goal.mod;
      if (!(mask&c.mask) && goals.filter(g=>g.mod.side===side).length<cap[side] &&
          !goals.some(g=>g.mod.family===family)) visit(i+1,mask|c.mask,[...goals,c.goal],unmatched);
    }
    // A partial match may omit ordinary lines, never a known fracture.
    if (!rows[i].fractured) visit(i+1,mask,goals,[...unmatched,rows[i].line]);
  }
  visit(0,0,[],[]);
  if (results.length>32) throw Error(complex);
  return results;
}

export function parseItem(text,groups,t=s=>s,choice=0,{assumedRarity='rare',itemLevel,manual=false}={}) {
  if (!text || text.length>16384) throw Error(badInput);
  const lines=text.split(/\r\n?|\n/).map(tidy).filter(Boolean);
  // Some trade copies omit rarity. Require a review before using such a copy.
  const missingRarity=!lines.some(s=>rarityLine.test(s));
  if (missingRarity) {
    const offset=/^(?:item class|아이템 종류|アイテムクラス)\s*:/i.test(lines[0])?1:0;
    lines.splice(offset,0,'Rarity: '+assumedRarity);
  }
  if (validLevel(itemLevel) && !lines.some(s=>levelLine.test(s))) {
    const headerEnd=lines.findIndex(s=>separator.test(s));
    if (headerEnd>0) lines.splice(headerEnd,0,'Item Level: '+itemLevel);
  }
  const r=lines.findIndex(s=>rarityLine.test(s)),l=lines.findIndex(s=>levelLine.test(s));
  if (r<0 || r>2 || lines.filter(s=>rarityLine.test(s)).length!==1 || lines.length>160) throw Error(badInput);
  const nameOfRarity=lines[r].match(rarityLine)[1].toLowerCase();
  const invalidState=/^(?:타락|미확인|복제(?:됨)?|거울 복제|corrupted|unidentified|mirrored|コラプト|未鑑定|ミラー済み)$/i;
  if (!Object.hasOwn(rarities,nameOfRarity) || lines.some(s=>invalidState.test(s))) throw Error(unsupported);
  const rarity=rarities[nameOfRarity];
  const level=Number(lines[l]?.match(levelLine)?.[1]);
  if (l<=r || !validLevel(level) || lines.filter(s=>levelLine.test(s)).length!==1) throw Error('아이템 레벨을 확인하세요. 착용 레벨과 다릅니다.');
  const title=[];
  for (const s of lines.slice(r+1,l)) {
    if (fractureFlag.test(s)) continue;
    if (separator.test(s) || s.includes(':')) break;
    title.push(s);
  }
  const name=title.at(-1);
  if (!name) throw Error(badInput);
  let bases=findBases(groups,name,lines,level,t);
  // Some trade exports put a bare item class (e.g. Gloves) below the base.
  if (!bases.length && title.length>1) {
    bases=findBases(groups,title.at(-2),lines,level,t).filter(({group})=>{
      const type=group.slug.replace(/_(?:str|dex|int).*$/,'').replaceAll('_',' ');
      return [group.type,t(group.type),type,type.replace(/s$/,'')].some(label=>key(label)===key(name));
    });
  }
  if (!bases[choice]) throw Error('이 리그의 제작 목록에서 베이스를 찾지 못했습니다.');
  const quality=Number(lines.join('\n').match(/^(?:퀄리티|quality|品質):\s*\+?(\d+)%/im)?.[1]||0);
  if (quality>100) throw Error(badInput);
  const jewellery=quality && ['Rings','Amulets','Belts','Quivers'].includes(bases[choice].group.slug);
  if (jewellery || lines.some(s=>/^(?:퀄리티|quality|品質)\s*\(|^Catalyst(?:Quality)?:/i.test(s))) {
    throw Error('기폭제로 수치가 바뀐 장비는 원래 등급을 확인할 수 없습니다.');
  }
  const {rows,extras,flag}=modifiers(lines,l);
  if (rows.length>18 || rows.some(row=>row.line.length>360)) throw Error(complex);
  const marked=rows.some(row=>row.fractured);
  const pickFracture=!marked && (flag || lines.slice(0,l).some(s=>fractureFlag.test(s)));
  if ((pickFracture || marked) && rarity==='normal') throw Error(unknownFracture);
  const results=combinations(bases[choice],rows,level,rarity,t,pickFracture || manual && !marked && rarity!=='normal');
  if (!results.length || ((pickFracture || manual && rarity!=='normal') && !results.some(r=>r.goals.length))) throw Error(unknownFracture);
  return {bases,...bases[choice],rarity,level,quality,results,extras,missingRarity,pickFracture,marked};
}

function append(parent,tag,text,cls='') {
  const el=document.createElement(tag);
  el.className=cls;
  el.textContent=text;
  parent.append(el);
  return el;
}

export function ownedText({mod,rolls}) {
  return fill(locale()==='en'?{text:mod.english}:mod,rolls.map(String));
}

function rollLabel(g) {
  return 'T'+g.tier+' · '+ownedText(g);
}

// Trade extensions can strip the colour that distinguishes fractures. Never
// infer a lock from the position, price or tier of a modifier.
export function chooseFractures(parent,goals,level,confirm,commit) {
  const required=goals.filter(g=>g.mod.tiers[g.tier-1][0]>level);
  const locked=new Set();
  append(parent,'p','거래소에서 금색으로 표시된 분열 옵션을 모두 선택하세요.');
  if (required.length) append(parent,'p','일반 제작 한도를 넘는 옵션은 분열 여부를 확인해야 합니다.','cs-alert');
  for (const g of goals) {
    const label=append(parent,'label','','cs-lock-choice');
    const input=append(label,'input','');
    input.type='checkbox';
    append(label,'span',sides[g.mod.side]+' · '+rollLabel(g));
    if (required.includes(g)) append(label,'small','확인 필요');
    input.onchange=()=>{
      if (input.checked) locked.add(g);
      else locked.delete(g);
      confirm.disabled=!locked.size || required.some(goal=>!locked.has(goal));
    };
  }
  confirm.disabled=true;
  confirm.onclick=()=>{if (!confirm.disabled) commit(locked);};
}

export function bindItemPaste(root,{detail,dialogHeader,toast,signal},groups,hasWork,apply) {
  function open(text='') {
    const replacing=hasWork();
    detail.innerHTML=dialogHeader('장비 붙여넣기')+
      '<div class="cs-dialog cs-importer"><p>게임에서 Ctrl+C로 복사하거나 거래소에서 아이템을 복사한 뒤 아래에 붙여넣으세요.</p>'+
      '<label class="cs-manual"><input type="checkbox">분열 표시가 없을 때 직접 지정</label>'+
      '<textarea class="cs-pob-text" aria-label="복사한 장비" maxlength="16384" spellcheck="false" placeholder="Ctrl+V"></textarea>'+
      '<label class="cs-level-fallback" hidden>복사문에 없는 아이템 레벨을 입력하세요. 착용 요구 레벨과 다릅니다.<input type="number" min="1" max="100" step="1" inputmode="numeric"></label>'+
      '<div class="cs-parsed" aria-live="polite"></div></div>';
    const input=detail.querySelector('textarea'),box=detail.querySelector('.cs-parsed'),manual=detail.querySelector('.cs-manual input');
    const levelField=detail.querySelector('.cs-level-fallback input');
    let fallback='';
    function render(auto=false,choice=0) {
      box.replaceChildren();
      manual.disabled=false;
      if (!input.value.trim()) {levelField.parentElement.hidden=true;return;}
      const lines=input.value.split(/\r\n?|\n/).map(tidy);
      const missingLevel=!lines.some(s=>levelLine.test(s)) && lines.some(s=>separator.test(s)) &&
        lines.some(s=>rarityLine.test(s) || /^(?:item class|아이템 종류|アイテムクラス)\s*:/i.test(s));
      levelField.parentElement.hidden=!missingLevel;
      if (missingLevel && !validLevel(levelField.valueAsNumber)) return;
      let item;
      try {item=parseItem(input.value,groups,t,choice,{assumedRarity:fallback||'rare',
        itemLevel:levelField.valueAsNumber,manual:manual.checked});}
      catch (err) {append(box,'p',err.message,'cs-alert');return;}
      // A trade copy may omit the fracture colour. If that alone explains a
      // missing line, show the confirmation list instead of silently dropping it.
      if (auto && !manual.checked && !item.marked && !item.pickFracture && item.results[0].unmatched.length) {
        try {
          const review=parseItem(input.value,groups,t,choice,{manual:true});
          if (review.results[0].unmatched.length<item.results[0].unmatched.length) {
            item=review;
            manual.checked=true;
            auto=false;
          }
        } catch { /* Keep the ordinary preview if the wider search is ambiguous. */ }
      }
      const {bases,base,rarity,level,results,extras,marked,pickFracture,missingRarity}=item;
      const chooseLock=rarity!=='normal' && !marked && (pickFracture || manual.checked);
      manual.disabled=marked || pickFracture || rarity==='normal' && !missingRarity;
      const commit=(result,locked=new Set())=>{
        if (!root.isConnected || signal.aborted) return;
        const goals=result.goals.map(g=>locked.has(g)?{...g,fractured:true}:g);
        apply({...item,...result,goals});
        detail.close();
        toast('장비를 불러왔습니다.');
      };
      if (auto && !missingLevel && !replacing && !chooseLock && !missingRarity && bases.length===1 && !extras && results.length===1 &&
          !results[0].unmatched.length && (rarity==='normal' || results[0].goals.length)) return commit(results[0]);
      if (missingRarity) {
        const select=append(box,'select','');
        select.setAttribute('aria-label','시작 장비 등급');
        append(select,'option','복사문에 없는 장비 등급 선택').value='';
        for (const [key,name] of Object.entries(raritiesLabel)) {
          if (key!=='normal' || !marked && !chooseLock) append(select,'option',name).value=key;
        }
        select.value=fallback;
        select.onchange=()=>{fallback=select.value;render(false,choice);};
        if (!fallback) return;
      }
      append(box,'p',raritiesLabel[rarity]+' · '+base.name+' · Lv. '+level,'cs-import-name');
      if (bases.length>1) {
        const select=append(box,'select','');
        select.setAttribute('aria-label','베이스 아이템');
        bases.forEach(({base,group},i)=>{
          const opt=append(select,'option',group.type+' · '+base.name+' · Lv. '+base.level+' · '+base.stats.join(' / '));
          opt.value=i;
        });
        select.selectedIndex=choice;
        select.onchange=()=>render(false,select.selectedIndex);
      }
      if (extras) append(box,'p','룬·주입 등 별도 가공은 제외됩니다.','cs-alert');
      if (replacing) append(box,'p','현재 편집 내용과 가공 기록을 교체합니다. 저장한 제작은 유지됩니다.');
      if (results.length>1) append(box,'p','가능한 조합이 여러 개입니다. 실제 장비와 맞는 조합을 고르세요.');
      const choices=append(box,'div','','cs-matches');
      let selected=results.length===1?results[0]:null;
      for (const result of results) {
        const hideRolls=chooseLock && results.length===1;
        if ((hideRolls || !result.goals.length) && !result.unmatched.length) continue;
        const label=append(choices,results.length>1?'label':'div','','cs-match');
        if (results.length>1) {
          const radio=append(label,'input','');
          radio.type='radio';radio.name='cs-combination';
          radio.onchange=()=>{selected=result;updateLock();};
        }
        const list=append(label,'div','');
        if (!hideRolls) for (const g of result.goals) {
          const row=append(list,'div','');
          append(row,'small',sides[g.mod.side],'side-'+g.mod.side);
          if (g.fractured) append(row,'small','분열','cs-locked');
          append(row,'span',rollLabel(g));
        }
        if (result.unmatched.length) {
          append(list,'p','자동으로 설정할 수 없는 줄입니다. 적용 후 직접 확인하세요.','cs-alert');
          for (const line of result.unmatched) append(list,'div',line,'cs-unmatched').translate=false;
        }
      }
      if (!results[0].goals.length && rarity!=='normal') append(box,'p','베이스만 불러옵니다. 보유 옵션을 직접 선택하세요.','cs-alert');
      const lock=append(box,'div','','cs-choose-lock');
      const actions=append(box,'div','','cs-actions');
      const confirm=append(actions,'button',results.some(r=>r.unmatched.length)?'인식한 항목만 적용':'장비 적용','cs-primary');
      function updateLock() {
        lock.replaceChildren();
        confirm.disabled=!selected;
        if (chooseLock && selected) {
          chooseFractures(lock,selected.goals,level,confirm,locked=>commit(selected,locked));
        } else confirm.onclick=()=>commit(selected);
      }
      updateLock();
    }
    levelField.oninput=()=>render();
    input.oninput=e=>{fallback='';levelField.value='';render(e.inputType==='insertFromPaste');};
    manual.onchange=()=>{if (manual.checked && fallback==='normal') fallback='';render();};
    input.value=text;
    detail.addEventListener('close',()=>{input.value='';box.replaceChildren();},{once:true});
    detail.showModal();
    input.focus();
    if (text) render(true);
  }
  root.querySelector('.cs-import').onclick=()=>open();
  document.addEventListener('paste',e=>{
    if (e.defaultPrevented || !root.isConnected || document.querySelector('dialog[open]') ||
        e.target.closest?.('input,textarea,[contenteditable]')) return;
    const text=e.clipboardData?.getData('text/plain');
    if (!text || !text.slice(0,1500).split(/\r\n?|\n/).some(s=>rarityLine.test(tidy(s)) || levelLine.test(tidy(s)))) return;
    e.preventDefault();
    open(text);
  },{signal});
}
