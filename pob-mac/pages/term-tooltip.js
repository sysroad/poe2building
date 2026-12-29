import { t, locale } from './i18n.js';
const key=name=>name.toLowerCase().replace(/\s+/g,'');
const escapeRegex=text=>text.replace(/[.*+?^$(){}|[\]\\]/g,'\\$&');

// These phrases refer to distinct skills, movement or ordinary prose.
const exceptions=/격노의\s*유령|격노벼림|정수\s*흡수|기폭제|회피\s*구르기|회피하세요|고정(?:됩니다|된?\s*보스)|강화\s*반사신경|갈래(?:로\s*(?:향|넘어)|\s*\d+점)/;

export function termMatcher(terms) {
  const index=new Map();
  for(const term of terms) {
    for(const name of [term.name,t(term.name),term.english,...term.mentions||[]]) index.set(key(name),term);
  }
  if(!index.size) return ()=>[];
  // Keep Korean particles outside the trigger. Prefer 어둠의 장악 over 어둠.
  const names=[...index.keys()].sort((a,b)=>b.length-a.length);
  const choices=names.map(name=>[...name].map(escapeRegex).join('\\s*')).join('|');
  const boundary=locale()==='ja'?'(?<![a-z_])':'(?<![\\p{L}\\d_])';
  const pattern=new RegExp(boundary+'(?:'+exceptions.source+'|('+choices+')(?![a-z_]))','giu');
  return text=>{
    const hits=[];
    for(const match of text.matchAll(pattern)) {
      if(match[1]) hits.push({start:match.index,text:match[1],term:index.get(key(match[1]))});
    }
    return hits;
  };
}

// Only decorate prose. Never replace an existing control, tree, or outgoing link.
const excluded='button,a,label,select,summary,svg,canvas,.tree,.dialog-head,.sources,.weapon-rows,[hidden]';
const prose='p,li,h3,td,th,.hint,.gear b,.swap b,.subhead small';
const matchers=new WeakMap();
const definitions=new WeakMap();

export function markGuideTerms(root,terms) {
  if(!terms?.length) return;
  if(matchers.get(terms)?.language!==locale()) matchers.set(terms,{language:locale(),find:termMatcher(terms)});
  const {find}=matchers.get(terms);
  const walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);
  const nodes=[];
  while(walker.nextNode()) {
    const node=walker.currentNode;
    if(node.parentElement.closest(prose) && !node.parentElement.closest(excluded)) nodes.push(node);
  }
  for(const node of nodes) {
    const text=t(node.data),hits=find(text);
    if(!hits.length) continue;
    const fragment=document.createDocumentFragment();
    let offset=0;
    for(const hit of hits) {
      const button=document.createElement('button');
      button.className='guide-term';
      button.type='button';
      button.textContent=hit.text;
      definitions.set(button,hit.term);
      fragment.append(text.slice(offset,hit.start),button);
      offset=hit.start+hit.text.length;
    }
    fragment.append(text.slice(offset));
    node.replaceWith(fragment);
  }
}

export function setupTermTooltip() {
  const tip=document.createElement('div');
  tip.id='combat-tooltip';
  tip.setAttribute('role','tooltip');
  const title=document.createElement('strong'),english=document.createElement('small');
  const description=document.createElement('div');
  english.lang='en';
  tip.append(title,english,description);
  let active,timer;
  function hide() {
    clearTimeout(timer);
    if(!active) return;
    active.removeAttribute('aria-describedby');
    active=null;
    tip.remove();
  }
  function show(button) {
    clearTimeout(timer);
    if(button===active) return;
    hide();
    const term=definitions.get(button);
    if(!term) return;
    active=button;
    title.textContent=t(term.name);
    english.hidden=locale()==='en';
    english.textContent=term.english;
    description.textContent=t(term.description);
    // A modal dialog is in the browser's top layer, above any z-index on body.
    (button.closest('dialog')||document.body).append(tip);
    button.setAttribute('aria-describedby',tip.id);
    const rect=button.getBoundingClientRect(), gap=9;
    const {offsetWidth:w,offsetHeight:h}=tip;
    const x=rect.left+(rect.width-w)/2;
    const y=rect.bottom+h+2*gap<=innerHeight?rect.bottom+gap:rect.top-h-gap;
    tip.style.left=Math.max(gap,Math.min(x,document.documentElement.clientWidth-w-gap))+'px';
    tip.style.top=Math.max(gap,Math.min(y,innerHeight-h-gap))+'px';
  }
  document.addEventListener('pointerover',e=>{
    if(e.pointerType==='touch') return;
    if(tip.contains(e.target)) clearTimeout(timer);
    else if(definitions.has(e.target)) show(e.target);
  });
  document.addEventListener('pointerout',e=>{
    if(e.pointerType==='touch' || !active) return;
    if(e.target===active || tip.contains(e.target)) timer=setTimeout(hide,140);
  });
  document.addEventListener('focusin',e=>{
    if(definitions.has(e.target) && e.target.matches(':focus-visible')) show(e.target);
  });
  document.addEventListener('focusout',e=>{if(e.target===active) hide();});
  document.addEventListener('pointerdown',e=>{
    if(active && e.target!==active && !tip.contains(e.target)) hide();
  });
  document.addEventListener('click',e=>{
    if(!definitions.has(e.target)) return;
    if(e.pointerType==='touch' && e.target===active) hide();
    else show(e.target);
  });
  document.addEventListener('keydown',e=>{
    if(active && e.key==='Escape') {
      e.preventDefault();
      hide();
    }
  });
  window.addEventListener('scroll',e=>{if(active && e.target!==tip) hide();},true);
  window.addEventListener('resize',hide);
  window.addEventListener('blur',hide);
  document.addEventListener('close',hide,true);
  return hide;
}
