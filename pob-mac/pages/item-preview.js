import {guideImage} from './catalog.js';
function el(tag,text,cls) {
  const node=document.createElement(tag);
  if (text!=null) node.textContent=text;
  if (cls) node.className=cls;
  return node;
}
function sprite({sheet,index,side}) {
  const n=index%(side*side);
  const picture=el('span',null,'pb-sprite');
  picture.style.backgroundImage='url("'+guideImage('1.0',sheet+'-'+Math.floor(index/(side*side))+'.webp')+'")';
  picture.style.backgroundSize=(side*100)+'% '+(side*100)+'%';
  picture.style.backgroundPosition=(n%side*100/(side-1))+'% '+(Math.floor(n/side)*100/(side-1))+'%';
  return picture;
}
const itemSheets=new Map();
export function itemPicture(picture,label) {
  function fallback() {
    const node=sprite(picture);
    const file=guideImage('1.0',picture.sheet+'-'+Math.floor(picture.index/picture.side**2)+'.webp');
    if (!itemSheets.has(file)) {
      const sheet=new Image();
      sheet.src=file;
      itemSheets.set(file,sheet.decode().catch(()=>{itemSheets.delete(file);return false;}));
    }
    itemSheets.get(file).then(loaded=>{
      if (loaded===false && node.isConnected) node.replaceWith(el('span',label,'pb-empty'));
    });
    return node;
  }
  if (!picture.source) return fallback();
  const image=el('img',null,'pb-sprite');
  image.alt=label;
  image.onerror=()=>image.replaceWith(fallback());
  image.src=picture.source;
  return image;
}
export function mountHoverCards(root,selector,preview,anchor=node=>node) {
  const events=new AbortController(),{signal}=events;
  const tip=el('div',null,'pb-hover');
  tip.id='pb-hover';
  tip.setAttribute('role','tooltip');
  let target,timer;
  const find=node=>node?.closest?.(selector);
  function hide() {
    clearTimeout(timer);
    target?.removeAttribute('aria-describedby');
    target=null;
    tip.remove();
  }
  function position(node) {
    const rect=node.getBoundingClientRect(),w=tip.offsetWidth,h=tip.offsetHeight;
    const side=rect.right+12+w<=innerWidth-8?rect.right+12:rect.left-12-w;
    const x=side>=8?side:(rect.left+rect.right-w)/2;
    const y=side>=8?(rect.top+rect.bottom-h)/2:rect.top>h+12?rect.top-h-10:rect.bottom+10;
    tip.style.left=Math.max(8,Math.min(x,innerWidth-w-8))+'px';
    tip.style.top=Math.max(8,Math.min(y,innerHeight-h-8))+'px';
  }
  async function show(node) {
    const body=await preview(node);
    if (!body || target!==node || !node.isConnected || !node.getClientRects().length) return;
    tip.replaceChildren(body);
    (node.closest('dialog')||document.body).append(tip);
    node.setAttribute('aria-describedby',tip.id);
    position(anchor(node));
  }
  function enter(e) {
    if (e.pointerType==='touch' || e.type==='focusin' && !e.target.matches(':focus-visible')) return;
    const node=find(e.target);
    if (!node || target===node) return;
    hide();
    target=node;
    timer=setTimeout(()=>show(node),160);
  }
  function leave(e) {
    if (target && find(e.target)===target && !target.contains(e.relatedTarget)) hide();
  }
  for (const type of ['pointerover','focusin']) root.addEventListener(type,enter,{signal});
  for (const type of ['pointerout','focusout']) root.addEventListener(type,leave,{signal});
  root.addEventListener('pointerdown',hide,{signal});
  document.addEventListener('keydown',e=>{if (e.key==='Escape') hide();},{signal});
  document.addEventListener('guide-language',hide,{signal});
  document.addEventListener('scroll',()=>{
    if (tip.isConnected || target && !target.matches(':hover,:focus-visible')) hide();
  },{capture:true,signal});
  window.addEventListener('resize',hide,{signal});
  return ()=>{events.abort();hide();};
}
