import {portraits} from './portraits.js';
const $=selector=>document.querySelector(selector);
const send=(action,extra={})=>window.webkit.messageHandlers.guide.postMessage({action,...extra});
const step={account:0,authorizing:0,exchanging:0,loading:1,list:1,settings:2,importing:2,done:3};
const busy={
  authorizing:['브라우저에서 로그인을 완료하세요','승인 후 캐릭터 목록을 불러옵니다.'],
  exchanging:['브라우저 응답을 받았습니다','로그인 서버에서 계정 연결을 확인하고 있습니다.'],
  loading:['캐릭터 목록을 불러오는 중입니다','계정에 있는 PoE 2 캐릭터를 확인하고 있습니다.'],
  importing:['새 빌드를 만드는 중입니다','선택한 항목을 PoB 형식으로 변환하고 있습니다.']
};
let model={},chosen;
const profession=c=>portraits[c.class]?.label||c.class;
function card(c,selectable=false){
  const node=document.createElement(selectable?'button':'article');
  node.className='hero';
  const portrait=portraits[c.class];
  if(portrait){
    const img=new Image();
    img.alt='';img.src='portraits/'+portrait.file;
    node.append(img);
  }
  const info=document.createElement('span'),level=document.createElement('b');
  level.textContent='Lv. '+c.level;
  info.append(level,profession(c));
  const name=document.createElement('strong'),league=document.createElement('small');
  name.textContent=c.name;league.textContent=c.league;
  node.append(info,name,league);
  if(selectable)node.onclick=()=>{chosen=c;display('settings');};
  return node;
}
function filter(){
  const normal=s=>s.normalize('NFC').toLocaleLowerCase().replaceAll(' ','');
  const q=normal($('#search').value),league=$('#league').value;
  const matches=model.rows.filter(c=>(!league||league===c.league)&&normal(c.name+profession(c)+c.class).includes(q));
  $('#count').textContent=matches.length+' / '+model.rows.length;
  $('#empty').hidden=!!matches.length||!model.rows.length;
  $('#cards').replaceChildren(...matches.map(c=>card(c,true)));
}
function check(){
  $('#prepare').disabled=!['tree','gear','skills'].some(id=>$('#'+id).checked);
  $('#skipSwap').disabled=!$('#gear').checked&&!$('#skills').checked;
}
function display(phase){
  const complete=phase==='done';
  $('main').dataset.phase=phase;
  document.querySelectorAll('li').forEach((item,i)=>{
    item.className=i<step[phase]?'complete':i===step[phase]?'active':'';
    if(i===step[phase])item.setAttribute('aria-current','step');else item.removeAttribute('aria-current');
  });
  const section=busy[phase]?'busy':phase==='list'?'roster':phase==='account'?'account':'review';
  document.querySelectorAll('section').forEach(el=>el.hidden=el.id!==section);
  $('#notice').textContent=phase===model.phase&&model.message||'';
  $('#notice').hidden=!$('#notice').textContent;
  if(section==='busy'){
    $('#busy h2').textContent=busy[phase][0];
    $('#busy p').textContent=busy[phase][1];
    $('#cancel').textContent=(phase==='authorizing'||phase==='exchanging')?'연결 취소':'취소하고 로그아웃';
  }else if(section==='roster'){
    $('#provider').textContent=model.provider==='kakao'?'카카오게임즈':'글로벌 GGG';
    const old=$('#league').value;
    const options=[...new Set(model.rows.map(c=>c.league))].sort();
    $('#league').replaceChildren(new Option('전체 리그',''),...options.map(v=>new Option(v,v)));
    if(options.includes(old))$('#league').value=old;
    filter();
  }else if(section==='review'){
    $('#chosen').replaceChildren(card(chosen));
    $('#settings').hidden=$('#prepare').hidden=complete;
    $('#done').hidden=$('#open').hidden=!complete;
    $('#save').hidden=!complete||!!model.saved;
    $('#save').disabled=false;
    $('#library').hidden=!complete||!model.saved;
    $('#done h2').textContent=model.saved?'보관함에 저장했습니다':'가져오기를 완료했습니다';
    $('#done p').textContent=model.saved?'‘'+model.saved+'’ 카드를 보관함에서 확인할 수 있습니다.':'아직 저장되지 않았습니다. 편집기에서 열거나 보관함에 저장하세요.';
    check();
  }
  window.scrollTo(0,0);
}
window.renderCharacter=state=>{
  const retain=state.revision===model.revision&&state.phase==='list'&&model.phase==='list'&&$('main').dataset.phase==='settings';
  model=state;
  if(!Array.isArray(model.rows))model.rows=[];
  model.rows.sort((a,b)=>b.level-a.level||a.name.localeCompare(b.name,'ko'));
  if(!retain)chosen=model.selected;
  if(model.phase==='account'){
    $('#search').value='';$('#league').replaceChildren();$('#chosen').replaceChildren();$('#cards').replaceChildren();
    $('#done p').textContent='';
  }
  display(retain?'settings':state.phase);
};
for(const b of document.querySelectorAll('[data-provider]'))b.onclick=()=>send('login',{provider:b.dataset.provider});
$('#logout').onclick=$('#cancel').onclick=()=>send('logout');
$('#refresh').onclick=()=>send('refresh');
$('#league').onchange=$('#search').oninput=filter;
$('#settings').onchange=check;
$('#back').onclick=()=>model.phase==='done'?send('back'):display('list');
$('#prepare').onclick=()=>{
  const flags=Object.fromEntries(['tree','gear','skills','skipSwap'].map(id=>[id,$('#'+id).checked]));
  send('prepare',{revision:model.revision,id:chosen.id,...flags});
};
$('#save').onclick=()=>{ $('#save').disabled=true;send('save'); };
$('#open').onclick=()=>send('open');
$('#library').onclick=()=>send('library');
display('account');
send('status');
