import { gsap } from 'gsap';

const $ = id => document.getElementById(id);


const players = {
  male: Array.from({length: 6}, (_, i) => ({id: 'm'+i, name: 'Nam '+String(i+1).padStart(2,'0')})),
  female: Array.from({length: 6}, (_, i) => ({id: 'f'+i, name: 'Nữ '+String(i+1).padStart(2,'0')}))
};
let pairs = [], busy = false;
const cards = [$('male-card'), $('female-card')];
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
    const active = new Set(available(gender).map(p=>p.id));
    $(gender+'-count').textContent = active.size+' / '+players[gender].length;
    $(gender+'-list').replaceChildren(...players[gender].map(p=>{
      const li=document.createElement('li');
      li.textContent=p.name;
      if(!active.has(p.id)) li.classList.add('matched');
      return li;
    }));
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
  $('draw').textContent=empty?'HOÀN TẤT GHÉP ĐÔI':'RÚT THẺ GHÉP ĐÔI';
  $('reset').disabled=busy;
}

function reveal(pair) {
  const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
  gsap.set(cards,{rotationY:0,x:0,y:0,scale:1});
  $('male-name').textContent=pair.male.name;
  $('female-name').textContent=pair.female.name;
  if(reduced){gsap.set(cards,{rotationY:180});return Promise.resolve();}
  return new Promise(resolve=>{
    gsap.timeline({onComplete:resolve})
      .to(cards,{y:-12,rotationZ:3,duration:.18,yoyo:true,repeat:3,stagger:.05})
      .set(cards,{rotationZ:0,y:0})
      .to(cards[0],{rotationY:180,duration:.75,ease:'power2.inOut'})
      .call(()=>{$('status').textContent='ĐÃ RÚT THẺ NAM';$('result').textContent=pair.male.name+' + ?';})
      .to(cards[0].querySelector('.foil'),{backgroundPosition:'100% 50%',duration:.65},'<.3')
      .to(cards[1],{rotationY:180,duration:.75,ease:'power2.inOut'})
      .to(cards[1].querySelector('.foil'),{backgroundPosition:'100% 50%',duration:.65},'<.3')
      .to(cards,{scale:1.04,duration:.2,yoyo:true,repeat:1});
  });
}

$('draw').addEventListener('click',async()=>{
  if(busy)return;
  busy=true;render();
  try{
    const pair=await drawPair();
    if(!pair)return;
    $('status').textContent='ĐANG RÚT THẺ';
    $('result').textContent='? + ?';
    gsap.set(document.querySelectorAll('.foil'),{backgroundPosition:'0% 50%'});
    await reveal(pair);
    pairs.push(pair);
    $('status').textContent='GHÉP ĐÔI THÀNH CÔNG';
    $('result').textContent=pair.male.name+' + '+pair.female.name;
  }catch(err){
    $('status').textContent='LỖI DEMO — THỬ LẠI';
    console.error(err);
  }finally{busy=false;render();}
});

$('reset').addEventListener('click',()=>{
  if(busy)return;
  pairs=[];
  gsap.set(cards,{rotationY:0,rotationZ:0,x:0,y:0,scale:1});
  $('male-name').textContent=$('female-name').textContent='—';
  $('status').textContent='SẴN SÀNG GHÉP ĐÔI';
  $('result').textContent='? + ?';
  render();
});
render();
