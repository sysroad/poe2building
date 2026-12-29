import {portraits} from './portraits.js';
const $=selector=>document.querySelector(selector);
const send=(action,extra={})=>window.webkit.messageHandlers.guide.postMessage({action,...extra});
const number=new Intl.NumberFormat('ko-KR');
const date=new Intl.DateTimeFormat('ko-KR',{year:'numeric',month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'});
const normalize=s=>s.normalize('NFC').toLocaleLowerCase().replaceAll(' ','');
const label=name=>portraits[name]?.label||name;
const leagueName=row=>row.league?.trim().normalize('NFC')||'리그 미지정';
const ascName=row=>row.asc&&row.asc!=='None'?row.asc:'전직 전';
const leagueFilter=$('#league'), jobFilter=$('#job'), ascFilter=$('#ascendancy');
let saved=[],timer;
function choices(select,values,display){
  const previous=select.value;
  const options=[...new Set(values)].sort((a,b)=>display(a).localeCompare(display(b),'ko',{numeric:true}));
  select.replaceChildren(select.options[0],...options.map(value=>new Option(display(value),value)));
  select.value=options.includes(previous)?previous:'';
}
function updateAscendancies(){
  const jobs=saved.filter(row=>!jobFilter.value||row.base===jobFilter.value);
  choices(ascFilter,jobs.map(ascName),label);
}
function clearFilters(){
  $('#search').value=leagueFilter.value=jobFilter.value=ascFilter.value='';
  updateAscendancies();
}
function node(tag,value,style){
  const el=document.createElement(tag);
  el.textContent=value;
  if(style)el.className=style;
  return el;
}
function card(row){
  const box=node('article','','card');
  const asc=row.asc && row.asc!=='None'?row.asc:'';
  const hero=portraits[asc]||portraits[row.base];
  if(hero){
    const art=new Image();
    art.alt='';
    art.src='portraits/'+hero.file;
    box.append(art);
  }
  const role=node('div','','role');
  const job=node('span',label(row.base)+(asc?' / '+label(asc):''),'job');
  job.title=job.textContent;
  role.append(job);
  role.prepend(node('b','Lv. '+row.level));
  const name=node('h2',row.title);
  name.title=row.title;
  const league=node('span',leagueName(row),'league');
  const extra=node('div',[row.skill,row.creator].filter(Boolean).join(' · '),'folder');
  extra.title=extra.textContent;
  if(!extra.textContent && row.folder)extra.textContent=row.folder;
  if(row.note)name.title+='\n'+row.note;
  const stats=node('div','','stats');
  for(const [key,title] of [['Life','생명력'],['Mana','마나'],['EnergyShield','보호막']]){
    if(row.stats[key])stats.append(node('span',title+' '+number.format(row.stats[key]),key));
  }
  const open=node('button','편집기에서 열기','open');
  open.setAttribute('aria-label',row.title+' 편집기에서 열기');
  open.onclick=()=>send('open',{id:row.id});
  const edit=node('button','정보 편집','edit');
  edit.onclick=()=>editInfo(row);
  const trash=node('button','삭제','trash');
  trash.setAttribute('aria-label',row.title+' 삭제');
  trash.onclick=()=>confirmTrash(row);
  const bottom=node('div','','time');
  const caption=node('span',new Date(row.modified).toLocaleDateString('ko-KR'));
  caption.title=date.format(row.modified);
  bottom.append(caption,trash,edit,open);
  league.title=league.textContent;
  role.append(league);
  box.append(role,name,extra,stats,bottom);
  return box;
}
function render(){
  const query=normalize($('#search').value);
  const rows=saved.filter(r=>
    (!leagueFilter.value||leagueName(r)===leagueFilter.value)&&
    (!jobFilter.value||r.base===jobFilter.value)&&
    (!ascFilter.value||ascName(r)===ascFilter.value)&&
    (!query||normalize([r.title,r.fileTitle,r.folder,leagueName(r),r.skill,r.creator,r.editor,r.note,r.base,r.asc,label(r.base),label(ascName(r))].join(' ')).includes(query)));
  if($('#order').value==='modified')rows.sort((a,b)=>b.modified-a.modified);
  if($('#order').value==='title')rows.sort((a,b)=>a.title.localeCompare(b.title,'ko',{numeric:true}));
  if($('#order').value==='level')rows.sort((a,b)=>b.level-a.level);
  const selectors=[leagueFilter,jobFilter,ascFilter];
  for(const select of selectors)select.classList.toggle('active',!!select.value);
  const filtered=query||selectors.some(select=>select.value);
  $('#reset').disabled=!filtered;
  $('#count').textContent=filtered?rows.length+' / '+saved.length:String(saved.length);
  $('#empty').hidden=!!saved.length;
  $('#none').hidden=!saved.length||!!rows.length;
  $('#cards').replaceChildren(...rows.map(card));
}
window.renderCards=(cards,message,success)=>{
  const previousCount=saved.length;
  saved=cards;
  choices(leagueFilter,cards.map(leagueName),name=>name);
  choices(jobFilter,cards.map(row=>row.base),label);
  updateAscendancies();
  const dialog=$('#import[open],#edit[open]');
  if(message && dialog){
    if(!success){
      dialog.querySelector('.error').textContent=message;
      return;
    }
    dialog.close();
    dialog.querySelector('form').reset();
  }
  if(message){
    if(success&&(dialog===$('#import')||cards.length>previousCount))clearFilters();
    $('#toast').textContent=message;
    $('#toast').hidden=false;
    clearTimeout(timer);
    timer=setTimeout(()=>$('#toast').hidden=true,3600);
  }
  render();
};
function confirmTrash(row){
  const dialog=$('#trash');
  dialog.querySelector('strong').textContent=row.title;
  dialog.querySelector('.target div').textContent=[row.folder,row.fileTitle+'.xml'].filter(Boolean).join(' / ');
  dialog.querySelector('form').onsubmit=event=>{
    event.preventDefault();
    dialog.close();
    send('trash',{id:row.id,modified:row.modified});
  };
  dialog.showModal();
}
$('#trash button[type=button]').onclick=()=>$('#trash').close();
function editInfo(row){
  const dialog=$('#edit'),form=$('#edit form');
  $('#filename').textContent=[row.folder,row.fileTitle+'.xml'].filter(Boolean).join(' / ')+(row.editor?' · 편집 '+row.editor:'');
  dialog.querySelector('.error').textContent='';
  for(const input of form.querySelectorAll('[name]'))input.value=row[input.name]||'';
  const source=form.elements.source, visit=$('#visit');
  source.oninput=()=>{
    visit.hidden=!source.value.startsWith('https://')||!source.validity.valid;
    if(!visit.hidden)visit.href=source.value;
  };
  source.oninput();
  form.onsubmit=event=>{
    event.preventDefault();
    send('edit',{id:row.id,fields:Object.fromEntries(new FormData(form))});
  };
  dialog.showModal();
}
$('#discard').onclick=()=>$('#edit').close();
jobFilter.onchange=()=>{updateAscendancies();render();};
leagueFilter.onchange=ascFilter.onchange=render;
$('#reset').onclick=$('#show-all').onclick=()=>{clearFilters();render();};
$('#order').onchange=$('#search').oninput=render;
$('#paste').onclick=()=>{$('#import .error').textContent='';$('#import').showModal();$('#import textarea').focus();};
$('#cancel').onclick=()=>$('#import').close();
$('#import form').onsubmit=event=>{
  event.preventDefault();
  send('code',{title:$('#title').value.trim(),code:$('#import textarea').value.trim()});
};
$('#file').onclick=()=>send('file');
$('#create').onclick=$('#first').onclick=()=>send('new');
$('#refresh').onclick=()=>send('list');
send('list');
