import { createCardReveal } from './cards/card-motion.js';
import { CARD_ASSETS } from './cards/card-view.js';
import { playShuffle } from './cards/card-shuffle.js';

const $ = id => document.getElementById(id);


const players = {
  male: Array.from({length: 6}, (_, i) => ({id: 'm'+i, name: 'Nam '+String(i+1).padStart(2,'0'), avatarUrl: CARD_ASSETS.emblem.male, avatarKind: 'emblem'})),
  female: Array.from({length: 6}, (_, i) => ({id: 'f'+i, name: 'Nữ '+String(i+1).padStart(2,'0'), avatarUrl: CARD_ASSETS.emblem.female, avatarKind: 'emblem'}))
};
let pairs = [], busy = false;

const available = gender => players[gender].filter(p => !pairs.some(pair => pair[gender].id === p.id));
const pick = pool => pool[Math.floor(Math.random()*pool.length)];

// Mock adapter: replace with one backend request returning the committed pair.
// No private rules or real participant data in this public UI prototype.
async function drawPair() {
  const male = available('male'), female = available('female');
  if (!male.length || !female.length) return null;
  return {male: pick(male), female: pick(female)};
}

function render() {
  for (const gender of ['male','female']) {
    const remaining = available(gender);
    $(gender+'-count').textContent = remaining.length+' / '+players[gender].length;
    const rows = remaining.map(p=>{
      const li=document.createElement('li');
      li.textContent=p.name;
      return li;
    });
    if (!remaining.length) {
      const empty=document.createElement('li');
      empty.className='roster-empty';
      empty.textContent='KHÔNG CÒN NGƯỜI CHỜ GHÉP';
      rows.push(empty);
    }
    $(gender+'-list').replaceChildren(...rows);
  }
  $('history').replaceChildren(...pairs.map((p,i)=>{
    const li=document.createElement('li');
    li.textContent=String(i+1).padStart(2,'0')+' // '+p.male.name+' + '+p.female.name;
    return li;
  }));
  $('pair-count').textContent=pairs.length+' CẶP';
  $('round').textContent='ROUND '+String(Math.min(pairs.length+1,Math.min(players.male.length,players.female.length))).padStart(2,'0');
  const empty=!available('male').length||!available('female').length;
  $('draw').disabled=busy||empty;
  $('draw').textContent=empty?'HOÀN TẤT GHÉP ĐÔI':busy?'CHỜ MỞ THẺ':'RÚT THẺ GHÉP ĐÔI';
  $('reset').disabled=busy;
}

const reveal = createCardReveal({
  stage: $('duo-stage'), slots: [$('slot0'), $('slot1')],
  onProgress(states,pair) {
    $('result').textContent = states.map((s,i)=>s==='revealed'?pair[i?'female':'male'].name:'?').join(' + ');
    $('both').disabled = !states.includes('hidden');
    $('status').textContent = states.every(s=>s==='revealed')?'GHÉP ĐÔI THÀNH CÔNG':states.includes('revealing')?'ĐANG MỞ THẺ':'CHỜ MỞ THẺ';
    $('reveal-hint').textContent = states.every(s=>s==='revealed')?'Cặp đôi đã được xác nhận.':'Chạm từng thẻ hoặc vùng trống để mở các thẻ còn úp.';
  },
  onComplete(pair) {
    pairs.push(pair);
    busy=false;
    render();
  }
});

$('draw').addEventListener('click',async()=>{
  if(busy || !available('male').length || !available('female').length)return;
  busy=true;render();
  try{
    const pair=await drawPair();
    if(!pair){busy=false;render();return;}
    reveal.reset();
    $('both').disabled=true;
    $('result').textContent='? + ?';
    $('status').textContent='ĐANG XÀO BÀI';
    $('draw').textContent='ĐANG RÚT THẺ...';
    $('reveal-hint').textContent='Hai bộ thẻ đang được xào đồng thời.';
    await playShuffle({
      stage: $('duo-stage'), rosters: [$('roster-male'), $('roster-female')],
      slots: [$('slot0'), $('slot1')],
      counts: [available('male').length,available('female').length],
      onPhase: label => { $('status').textContent=label; }
    });
    $('draw').textContent='CHỜ MỞ THẺ';
    reveal.begin(pair);
  }catch(err){
    reveal.reset();busy=false;render();
    $('status').textContent='LỖI DEMO — THỬ LẠI';
    $('result').textContent='? + ?';
    $('both').disabled=true;
    console.error(err);
  }
});
$('both').addEventListener('click',reveal.both);
$('reset').addEventListener('click',()=>{
  if(busy)return;
  pairs=[];reveal.reset();
  $('status').textContent='SẴN SÀNG GHÉP ĐÔI';
  $('result').textContent='? + ?';
  $('reveal-hint').textContent='Nhấn rút thẻ để bắt đầu.';
  $('both').disabled=true;render();
});
const tabs=[...document.querySelectorAll('[data-tab]')];
function selectTab(tab){
  document.querySelector('.layout').dataset.mobileTab=tab;
  tabs.forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.tab===tab)));
}
tabs.forEach(button=>button.addEventListener('click',()=>selectTab(button.dataset.tab)));
selectTab('male');
render();
