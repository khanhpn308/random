import { gsap } from 'gsap';

const $ = id => document.getElementById(id);

function initEnvironment() {
  const root = $('environment');
  if (!root) return;

  const scenes = {
    airdrop: {
      desktop: './assets/backgrounds/airdrop-desktop.webp',
      mobile: './assets/backgrounds/airdrop-mobile.webp',
      layers: ['fog', 'smoke', 'grass', 'drops']
    },
    outpost: {
      desktop: './assets/backgrounds/outpost-desktop.webp',
      mobile: './assets/backgrounds/outpost-mobile.webp',
      layers: ['fog', 'searchlight']
    },
    'final-zone': {
      desktop: './assets/backgrounds/final-zone-desktop.webp',
      mobile: './assets/backgrounds/final-zone-mobile.webp',
      layers: ['fog', 'grass', 'dust']
    }
  };
  const overlayFiles = {
    fog: 'fog-bluegray.webp',
    smoke: 'smoke-red.webp',
    grass: 'grass-golden.webp',
    drops: 'supply-drops.webp',
    searchlight: 'searchlight-amber.webp',
    dust: 'dust-khaki.webp'
  };
  const requestedScene = new URLSearchParams(window.location.search).get('scene');
  const sceneName = Object.hasOwn(scenes, requestedScene) ? requestedScene : 'airdrop';
  const scene = scenes[sceneName];
  root.dataset.scene = sceneName;

  const background = $('environment-background');
  const mobileSource = $('environment-mobile');
  const mobileQuery = window.matchMedia('(max-width: 1023px)');

  function setBackground() {
    const path = mobileQuery.matches ? scene.mobile : scene.desktop;
    if (mobileQuery.matches) mobileSource.srcset = path;
    else mobileSource.removeAttribute('srcset');
    if (background.getAttribute('src') !== path) background.src = path;
  }

  background.addEventListener('load', () => root.classList.add('is-loaded'));
  background.addEventListener('error', () => root.classList.add('is-fallback'));
  setBackground();
  mobileQuery.addEventListener?.('change', setBackground);

  const layers = {};
  for (const name of scene.layers) {
    const element = root.querySelector('[data-env-layer="' + name + '"]');
    if (!element) continue;
    layers[name] = element;
    element.src = './assets/overlays/' + overlayFiles[name];
    element.addEventListener('error', () => element.remove(), { once: true });
  }

  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    root.classList.add('reduced-motion');
    return;
  }

  const tweens = [];
  const animate = (element, vars) => {
    if (element) tweens.push(gsap.to(element, vars));
  };

  animate(layers.smoke, {
    x: 12, y: -22, scale: 1.07, rotation: 1.4, opacity: 0.78,
    duration: 7.5, ease: 'sine.inOut', repeat: -1, yoyo: true
  });
  animate(layers.fog, {
    xPercent: 11, duration: 19, ease: 'sine.inOut', repeat: -1, yoyo: true
  });
  animate(layers.grass, {
    rotation: 0.7, skewX: 1.1, duration: 3.8, ease: 'sine.inOut',
    repeat: -1, yoyo: true, transformOrigin: '50% 100%'
  });
  animate(layers.drops, {
    x: -12, y: 24, duration: 27, ease: 'none', repeat: -1, yoyo: true
  });
  animate(layers.searchlight, {
    rotation: 7, opacity: 0.55, duration: 8, ease: 'sine.inOut',
    repeat: -1, yoyo: true, transformOrigin: '5% 4%'
  });
  animate(layers.dust, {
    xPercent: 12, opacity: 0.26, duration: 15, ease: 'sine.inOut',
    repeat: -1, yoyo: true
  });

  const syncVisibility = () => {
    for (const tween of tweens) {
      if (document.hidden) tween.pause();
      else tween.resume();
    }
  };
  document.addEventListener('visibilitychange', syncVisibility);
  syncVisibility();
}

initEnvironment();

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
