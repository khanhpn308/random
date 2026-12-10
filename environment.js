// Airdrop selected by the owner; other concepts remain archived as assets.
import './airdrop-smoke.css';
export function mountAirdrop(root,{asset=(p)=>'./assets/'+p,mode=null,forceMotion=false}={}){
  const mobile=matchMedia('(max-width: 1023px)'), reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const query=new URLSearchParams(location.search);
  const frame=document.createElement('div');frame.className='environment__frame';
  const photo=document.createElement('img');photo.className='environment__background';photo.alt='';frame.append(photo);
  root.querySelectorAll('picture, .environment__frame, [data-env-layer]').forEach(e=>e.remove());
  root.prepend(frame);root.dataset.scene='airdrop';
  const fog=document.createElement('img');fog.alt='';fog.className='environment__layer environment__fog';fog.src=asset('overlays/fog-bluegray.webp');frame.append(fog);
  const grass=document.createElement('img');grass.alt='';grass.className='environment__layer environment__grass';grass.src=asset('overlays/grass-golden.webp');frame.append(grass);
  // No duplicate parachute overlays: mobile background already contains parachutes.
  const drops=document.createElement('img');drops.alt='';drops.className='environment__layer environment__drops';frame.append(drops);
  const emitter=document.createElement('div');emitter.className='environment__emitter';frame.append(emitter);
  let currentMode='',paused=query.get('motion')==='off',loadToken=0;
  function fit(){const aspect=currentMode==='mobile'?9/16:16/9;const w=Math.max(root.clientWidth,root.clientHeight*aspect);frame.style.width=w+'px';frame.style.height=w/aspect+'px';emitter.style.setProperty('--rise',(w/aspect*(currentMode==='mobile'?.56:.49))+'px')}
  function sync(){root.classList.toggle('motion-paused',paused||document.hidden||(!forceMotion&&reduced.matches));root.classList.toggle('reduced-motion',!forceMotion&&reduced.matches);}
  function particles(){emitter.replaceChildren();const n=currentMode==='mobile'?13:19;const life=currentMode==='mobile'?8:7;
    const source=document.createElement('img');source.className='environment__source-puff';source.alt='';source.src=asset('overlays/smoke-puff-1.webp');emitter.append(source);
    for(let i=0;i<n;i++){const puff=document.createElement('img');puff.className='environment__puff';puff.alt='';puff.src=asset('overlays/smoke-puff-'+(i%3+1)+'.webp');puff.style.setProperty('--delay',(-life*i/n)+'s');puff.style.setProperty('--turn',((i*47%83)-41)+'deg');puff.style.setProperty('--drift',((i*17%67)-18+(currentMode==='mobile'?8:24))+'px');emitter.append(puff)}
  }
  function load(){const next=mode|| (mobile.matches?'mobile':'desktop');if(next===currentMode){fit();return}currentMode=next;root.dataset.mode=next;root.classList.remove('is-loaded','clean-airdrop');const token=++loadToken;
    const m=next==='mobile';Object.assign(fog.style,{left:'-10%',top:m?'42%':'48%',width:'120%'});fog.style.setProperty('--base-opacity',m?'.13':'.17');Object.assign(grass.style,{left:'-3%',top:m?'80%':'78%',width:m?'65%':'46%'});grass.style.setProperty('--base-opacity','.27');drops.hidden=m;if(!m){drops.src=asset('overlays/supply-drops.webp');Object.assign(drops.style,{left:'62%',top:'5%',width:'15%'});drops.style.setProperty('--base-opacity','.65')}else{drops.removeAttribute('src')}particles();fit();
    photo.onload=()=>{if(token!==loadToken)return;root.classList.add('is-loaded','clean-airdrop')};photo.onerror=()=>{if(token!==loadToken)return;root.classList.remove('clean-airdrop');photo.onload=()=>{if(token===loadToken)root.classList.add('is-loaded')};photo.onerror=()=>{if(token===loadToken)root.classList.remove('is-loaded')};photo.src=asset('backgrounds/airdrop-'+next+'.webp')};photo.src=asset('backgrounds/airdrop-clean-'+next+'.webp');sync();}
  const ro=new ResizeObserver(fit);ro.observe(root);mobile.addEventListener('change',load);reduced.addEventListener('change',sync);document.addEventListener('visibilitychange',sync);load();sync();
  return {setMode(v){mode=v;load()},setPaused(v){paused=v;sync()},get mode(){return currentMode},get paused(){return root.classList.contains('motion-paused')},dispose(){ro.disconnect();mobile.removeEventListener('change',load);reduced.removeEventListener('change',sync);document.removeEventListener('visibilitychange',sync)}};
}
const root=document.getElementById('environment');if(root)mountAirdrop(root);
