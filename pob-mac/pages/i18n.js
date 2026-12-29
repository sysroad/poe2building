import { assetUrl } from './asset-url.js';
// Korean is the canonical content language. Translate only the presentation
// layer so URL filters and account records keep their keys.
const languages={ko:'언어',en:'Language',ja:'言語'};
const storageKey='poe2:lang';
const hasKorean=/[가-힣]/;
const normalize=s=>s.trim().replace(/\s+/g,' ');
const dictionaries=new Map();
let language='ko';
export const locale=()=>language;
export function preferredLanguage(query,stored) {
  return [query,stored].find(code=>Object.hasOwn(languages,code))||'ko';
}
export function localizedUrl(url) {
  const target=new URL(url,location.href);
  if (language!=='ko') target.searchParams.set('lang',language);
  else target.searchParams.delete('lang');
  return target;
}

const count=/^(\d+(?:[–~/-]\d+)?)\s*(장|개|종|건|점|레벨|단계|회|개 선택|장 보스|장 초반|장 후반|초|분|일|명|티어|포인트)$/;
const counters={
  '장':['Act #','第#章'],'장 보스':['Act # Bosses','第#章のボス'],
  '장 초반':['Early Act #','第#章前半'],'장 후반':['Late Act #','第#章後半'],
  '개 선택':['# selected','#件選択'],'개':['#','#個'],'종':['#','#種'],'건':['#','#件'],
  '점':['# pts','#ポイント'],'포인트':['# points','#ポイント'],'레벨':['Level #','レベル#'],
  '단계':['Step #','ステップ#'],'회':['# times','#回'],'초':['#s','#秒'],'분':['# min','#分'],
  '일':['# days','#日'],'명':['#','#人'],'티어':['Tier #','ティア#']
};
const delimiters=/(\s+[·|→/›]\s+|\n+|\s+·$|^·\s+)/;
// Dynamic labels and stats combine translatable fields with player-selected
// tiers, numbers and punctuation. Resolve complete fields before splitting.
export function translator(language, dictionary) {
  function phrase(s) {
    const key=normalize(s);
    const m=count.exec(key);
    if (m) return counters[m[2]][language==='ja'?1:0].replace('#',m[1]);
    if (dictionary.has(key)) return dictionary.get(key);
    if (delimiters.test(s)) return s.split(delimiters).map(t).join('');
    if (/\d/.test(key)) {
      const numbers=[];
      const pattern=key.replace(/\d+(?:\.\d+)?(?:[–~]\d+(?:\.\d+)?)?/g,n=>{numbers.push(n);return '#';});
      if (dictionary.has(pattern)) return dictionary.get(pattern).replace(/#/g,()=>numbers.shift()??'#');
    }
    const wrapped=key.match(/^([^\p{L}]*)(.+?)([^\p{L}]*)$/u);
    if (wrapped && dictionary.has(wrapped[2])) return wrapped[1]+dictionary.get(wrapped[2])+wrapped[3];
    const numbered=key.match(/^(\d+)번 (.+)$/);
    if (numbered) return numbered[1]+'. '+t(numbered[2]);
    for (const suffix of [' 위치 보기',' 조건 설명',' 확대',' 단가',' 즐겨찾기',' 보유',' 공유',' 등급']) {
      if (key.endsWith(suffix)) return t(key.slice(0,-suffix.length))+' · '+t(suffix.trim());
    }
    const split=key.match(/^([^\s]+)\s+(.+)$/);
    if (split) {
      const words=key.split(' ');
      for (let n=words.length-1;n>1;n--) {
        const left=words.slice(0,n).join(' '),right=words.slice(-n).join(' ');
        if (dictionary.has(left)) return t(left)+' '+t(words.slice(n).join(' '));
        if (dictionary.has(right)) return t(words.slice(0,-n).join(' '))+' '+t(right);
      }
      const [,first,rest]=split;
      if (!hasKorean.test(first) || dictionary.has(first) || count.test(first)) return t(first)+' '+t(rest);
      const pos=key.lastIndexOf(' '),last=key.slice(pos+1);
      if (!hasKorean.test(last) || dictionary.has(last) || count.test(last)) return t(key.slice(0,pos))+' '+t(last);
    }
    return s;
  }
  function t(value) {
    if (language==='ko' || typeof value!=='string' || !hasKorean.test(value)) return value;
    return value.replace(/\S(?:[\s\S]*\S)?/,phrase);
  }
  return t;
}

export let t=translator('ko',new Map());
export function searchTerms(value) {
  const display=t(value);
  return value===display?[value]:[value,display];
}

// Reversible text/attribute updates for both declarative templates and
// widgets that insert content later. Never interpret a translation as HTML.
const originals=new WeakMap();
const attributes=['alt','title','label','placeholder','aria-label','aria-description','aria-valuetext'];
const ignore='script,style,textarea,code,pre,[translate="no"],[contenteditable]';
export function sourceText(element) {
  const text=element.firstChild;
  return originals.get(text)?.get('data')?.source??element.textContent;
}
function renderValue(node,field,value) {
  const fields=originals.get(node);
  const prior=fields?.get(field);
  const source=prior?.display===value?prior.source:value;
  if (!source || !hasKorean.test(source)) return;
  const display=t(source);
  if (display===value) return;
  if (!fields) originals.set(node,new Map());
  originals.get(node).set(field,{source,display});
  if (field==='data') {
    const option=node.parentElement;
    if (option?.tagName==='OPTION' && !option.hasAttribute('value')) option.value=option.textContent;
    node.data=display;
  } else node.setAttribute(field,display);
}
function renderNode(node) {
  if (node.nodeType===3) return renderValue(node,'data',node.data);
  for (const attr of attributes) if (node.hasAttribute(attr)) renderValue(node,attr,node.getAttribute(attr));
  if (node.matches('meta[name="description"]')) renderValue(node,'content',node.content);
  if (node.matches('a[href]') && /^(\?|\.\/$|\/\?|\/$)/.test(node.getAttribute('href'))) {
    const target=localizedUrl(node.href);
    if (target.href!==node.href) {
      const path=node.getAttribute('href').startsWith('/')?target.pathname:'';
      node.setAttribute('href',path+target.search+target.hash||'./');
    }
  }
}
function renderBranch(root) {
  if (!root.isConnected || (root.nodeType!==1 && root.nodeType!==3)) return;
  if ((root.nodeType===3?root.parentElement:root)?.closest(ignore)) return;
  renderNode(root);
  if (root.nodeType===3) return;
  const walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT|NodeFilter.SHOW_ELEMENT,{
    acceptNode:n=>n.nodeType===1 && n.matches(ignore)?NodeFilter.FILTER_REJECT:NodeFilter.FILTER_ACCEPT
  });
  while (walker.nextNode()) renderNode(walker.currentNode);
}
async function init() {
  const picker=document.getElementById('language');
  if (!picker) return;
  const observer=new MutationObserver(records=>{
    for (const record of records) {
      if (record.type==='childList') for (const node of record.addedNodes) renderBranch(node);
      else if (record.type==='attributes') {
        const el=record.target,attr=record.attributeName;
        if (el.isConnected && !el.closest(ignore)) renderValue(el,attr,el.getAttribute(attr));
      } else renderBranch(record.target);
    }
  });
  async function switchTo(code,writeUrl) {
    picker.disabled=true;
    try {
      if (code!=='ko' && !dictionaries.has(code)) {
        const url=assetUrl('assets/game/1.0/lang/'+code+'.json');
        const res=await fetch(url,{signal:AbortSignal.timeout(15000)});
        if (!res.ok) throw Error('Language data unavailable');
        dictionaries.set(code,new Map(Object.entries(await res.json())));
      }
      observer.disconnect();
      language=code;
      t=translator(code,dictionaries.get(code)||new Map());
      document.documentElement.lang=language;
      if (writeUrl) history.replaceState(history.state,'',localizedUrl(location.href));
      try { localStorage.setItem(storageKey,language); } catch { /* Storage is optional. */ }
      renderBranch(document.documentElement);
      if (code!=='ko') observer.observe(document.documentElement,{
        subtree:true,childList:true,characterData:true,attributeFilter:attributes
      });
      document.dispatchEvent(new Event('guide-language'));
    } catch(error) {
      console.warn('Language switch failed',error);
      const message=document.querySelector('#toast, #status');
      if (message) message.textContent=code==='ja'?'翻訳を読み込めませんでした。':'Could not load translations. Please retry.';
    } finally {
      picker.disabled=false;
      picker.value=language;
      picker.setAttribute('aria-label',languages[language]);
      picker.parentElement.querySelector('span').textContent=language.toUpperCase();
    }
  }
  picker.onchange=()=>switchTo(preferredLanguage(picker.value),true);
  let stored;
  try {stored=localStorage.getItem(storageKey);} catch {}
  const choice=preferredLanguage(new URLSearchParams(location.search).get('lang'),stored);
  if (choice!=='ko' || location.search.includes('lang=')) await switchTo(choice,false);
}
export const languageReady=typeof document==='undefined'?Promise.resolve():init();
