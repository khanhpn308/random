// Airdrop V4.5 — approved environment. Pairing and cards are independent.
import './airdrop-smoke.css';

export function mountAirdrop(root,{asset=(p)=>'./assets/'+p,mode:initialMode=null,forceMotion=false}={}) {
  const media=matchMedia('(max-width: 1023px)');
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const query=new URLSearchParams(location.search);
  let requestedMode=initialMode,mode='',paused=query.get('motion')==='off',loadToken=0;
  const frame=document.createElement('div');
  frame.className='environment__frame';
  root.querySelectorAll('picture,.environment__frame,[data-env-layer]').forEach(el=>el.remove());
  root.prepend(frame);root.dataset.scene='airdrop';
  function pic(key,cls=''){
    const el=document.createElement('img');el.className=cls;el.alt='';el.draggable=false;
    const path=key.includes('/')?key:'overlays/'+key+'.webp';
    el.src=asset(path);
    el.addEventListener('error',()=>{if(cls!=='environment__background')el.hidden=true});
    return el;
  }
function vars(el,o){for(const [k,v] of Object.entries(o)) el.style.setProperty('--'+k,v)}
function addMist(spec){const el=pic('overlays/fog-bluegray.webp','environment__layer mist'); el.dataset.type=spec.type||'ridge'; vars(el,{...spec,duration:(parseFloat(spec.duration)/1.25)+'s',delay:(parseFloat(spec.delay)/1.25)+'s'}); frame.append(el)}
function addGrass(spec, key){const box=document.createElement('div'); box.className='grass-wrap'; vars(box,spec); const img=pic(key); vars(img,{duration:spec.duration, delay:spec.delay, a1:spec.a1, a2:spec.a2, r1:spec.r1, r2:spec.r2}); box.append(img); frame.append(box)}
function addDrop(spec,key){const box=document.createElement('div'); box.className='drop-track'; vars(box,spec); box.append(pic(key)); frame.append(box)}

  function render(next){
    if(next===mode){fit();return}
    mode=next;root.dataset.mode=mode;root.classList.remove('is-loaded','clean-airdrop');
    frame.replaceChildren();const m=mode==='mobile',token=++loadToken;
    const bg=pic('backgrounds/airdrop-clean-'+mode+'.webp','environment__background');
    bg.fetchPriority='high';frame.append(bg);
    function loaded(){if(token===loadToken)root.classList.add('is-loaded','clean-airdrop')}
    bg.onload=loaded;
    bg.onerror=()=>{
      if(token!==loadToken)return;
      root.classList.remove('clean-airdrop','is-loaded');
      bg.onload=()=>{if(token===loadToken)root.classList.add('is-loaded')};
      bg.onerror=()=>{if(token===loadToken)root.classList.remove('is-loaded')};
      bg.src=asset('backgrounds/airdrop-'+mode+'.webp');
    };
    if(bg.complete&&bg.naturalWidth)loaded();
const drops = m ? [{x:'24%',y:'5%',w:'12%',duration:'19s',delay:'-4s',o:.94,drift:'-9%'},{x:'47%',y:'3%',w:'18%',duration:'17s',delay:'-8s',o:.98,drift:'8%'},{x:'66%',y:'1%',w:'8%',duration:'23s',delay:'-13s',o:.88,drift:'-12%'}] : [{x:'43%',y:'3%',w:'3.7%',duration:'23s',delay:'-13s',o:.88,drift:'-12%'},{x:'55%',y:'2%',w:'7.7%',duration:'17s',delay:'-6s',o:.98,drift:'8%'},{x:'70%',y:'1%',w:'5.1%',duration:'19s',delay:'-9s',o:.94,drift:'-9%'}];
['drop1','drop2','drop3'].forEach((k,i)=>addDrop(Object.assign(drops[i],{fall:'90px'}),k));
const mists = m ? [
{x:'-5%',y:'42%',w:'39%',h:'7%',o:.36,z:2,blur:'.6px',duration:'17s',delay:'-4s',fromx:'-13%',tox:'13%',fromy:'0%',toy:'-3%',froms:'1',tos:'1.04'},
{x:'15%',y:'39%',w:'52%',h:'4.5%',o:.28,z:2,blur:'.4px',duration:'24s',delay:'-6s',fromx:'9%',tox:'-9%',fromy:'0%',toy:'0%',froms:'1',tos:'1.03'},
{x:'51%',y:'44%',w:'46%',h:'5.5%',o:.30,z:2,blur:'.6px',duration:'20s',delay:'-7s',fromx:'-10%',tox:'10%',fromy:'0%',toy:'0%',froms:'1',tos:'1.02'},
{x:'34%',y:'61%',w:'37%',h:'7%',o:.28,z:4,blur:'1px',duration:'14s',delay:'-5s',fromx:'12%',tox:'-12%',fromy:'0%',toy:'-2%',froms:'1',tos:'1.04',type:'foreground'}
] : [
{x:'7%',y:'47%',w:'24%',h:'11%',o:.37,z:2,blur:'.8px',duration:'17s',delay:'-4s',fromx:'-12%',tox:'12%',fromy:'0%',toy:'-3%',froms:'1',tos:'1.04'},
{x:'18%',y:'38%',w:'32%',h:'9%',o:.31,z:2,blur:'.5px',duration:'24s',delay:'-7s',fromx:'8%',tox:'-8%',fromy:'0%',toy:'0%',froms:'1',tos:'1.02'},
{x:'53%',y:'45%',w:'31%',h:'8%',o:.28,z:2,blur:'.6px',duration:'20s',delay:'-4s',fromx:'-10%',tox:'10%',fromy:'0%',toy:'0%',froms:'1',tos:'1.03'},
{x:'70%',y:'56%',w:'15%',h:'9%',o:.33,z:4,blur:'1px',duration:'14s',delay:'-5s',fromx:'10%',tox:'-10%',fromy:'0%',toy:'-2%',froms:'1',tos:'1.04',type:'foreground'}
]; mists.forEach(addMist);
const grasses = m ? [
{x:'-2%',y:'91%',w:'24%',o:.95,duration:'3.7s',delay:'-1s',a1:'-6deg',a2:'7deg',r1:'-1.2deg',r2:'1.2deg',key:'grass1'},
{x:'64%',y:'78%',w:'16%',o:.88,duration:'4.5s',delay:'-2.2s',a1:'-5deg',a2:'6deg',r1:'-1deg',r2:'1deg',key:'grass2'},
{x:'46%',y:'98%',w:'21%',o:.91,duration:'4.8s',delay:'-3.5s',a1:'-6deg',a2:'7deg',r1:'-1.2deg',r2:'1.2deg',key:'grass3'},
{x:'60%',y:'95%',w:'18%',o:.88,duration:'4.1s',delay:'-2.5s',a1:'-5deg',a2:'6deg',r1:'-1deg',r2:'1deg',key:'grass2'},
{x:'74%',y:'92%',w:'20%',o:.91,duration:'4.6s',delay:'-.9s',a1:'-6deg',a2:'7deg',r1:'-1deg',r2:'1deg',key:'grass3'},
{x:'87%',y:'89%',w:'17%',o:.87,duration:'5.1s',delay:'-3s',a1:'-5deg',a2:'6deg',r1:'-1deg',r2:'1deg',key:'grass2'}
] : [
{x:'-1%',y:'94%',w:'14%',o:.95,duration:'3.7s',delay:'-1s',a1:'-6deg',a2:'7deg',r1:'-1.2deg',r2:'1.2deg',key:'grass1'},
{x:'79%',y:'83%',w:'10%',o:.88,duration:'4.5s',delay:'-2s',a1:'-5deg',a2:'6deg',r1:'-1deg',r2:'1deg',key:'grass2'},
{x:'73%',y:'99%',w:'12%',o:.91,duration:'4.8s',delay:'-3.2s',a1:'-6deg',a2:'7deg',r1:'-1.2deg',r2:'1.2deg',key:'grass3'},
{x:'80%',y:'98%',w:'11%',o:.93,duration:'4.1s',delay:'-1.6s',a1:'-5deg',a2:'6deg',r1:'-1deg',r2:'1deg',key:'grass2'},
{x:'87%',y:'96%',w:'12%',o:.91,duration:'4.6s',delay:'-.8s',a1:'-6deg',a2:'7deg',r1:'-1deg',r2:'1deg',key:'grass3'},
{x:'94%',y:'94%',w:'10%',o:.88,duration:'5.1s',delay:'-3s',a1:'-5deg',a2:'6deg',r1:'-1deg',r2:'1deg',key:'grass2'}
]; grasses.forEach(g=>addGrass(g,g.key));
const rockLayout = {"desktop": [["rock-desktop-left", 0.0, 78.71900826446281, 20.78125, 21.280991735537192], ["rock-desktop-right", 84.375, 84.50413223140497, 15.625, 15.495867768595042]], "mobile": [["rock-mobile-left", 0.0, 82.23958333333333, 44.70588235294118, 17.760416666666668], ["rock-mobile-right", 63.74331550802139, 80.83333333333333, 36.25668449197861, 19.166666666666668]]};
for(const [key,x,y,w,h] of rockLayout[mode]){const el=pic(key,'rock-occluder');vars(el,{x:x+'%',y:y+'%',w:w+'%',h:h+'%'});frame.append(el)}
const emitter=document.createElement('div'); emitter.className='environment__emitter'; frame.append(emitter); const source=pic('overlays/smoke-puff-1.webp','environment__source-puff'); emitter.append(source); const n=m?13:19, life=m?8:7; for(let i=0;i<n;i++){const puff=pic('overlays/smoke-puff-'+(i%3+1)+'.webp','environment__puff'); vars(puff,{delay:(-life*i/n)+'s',turn:((i*47%83)-41)+'deg',drift:((i*17%67)-18+(m?8:24))+'px'}); emitter.append(puff)}

    fit();sync();
  }
  function fit(){
    // Preserve the approved image-space geometry for all overlays and occluders.
    // Cover the viewport without stretching; keep the crate side visible on portrait.
    const m=mode==='mobile',aspect=m?935/1920:1920/968;
    const w=Math.max(root.clientWidth,root.clientHeight*aspect),h=w/aspect;
    frame.style.width=w+'px';frame.style.height=h+'px';
    frame.style.left=((root.clientWidth-w)*(m?1:.5))+'px';
    frame.style.top=((root.clientHeight-h)*(m?1:.5))+'px';
    frame.querySelector('.environment__emitter')?.style.setProperty('--rise',(h*(m?.57:.58))+'px');
    frame.querySelectorAll('.drop-track').forEach(el=>el.style.setProperty('--fall',(h*(m?.30:.33))+'px'));
  }
  function sync(){
    root.classList.toggle('motion-paused',paused||document.hidden||(!forceMotion&&reduced.matches));
    root.classList.toggle('environment-off',query.get('environment')==='off');
  }
  function load(){render(requestedMode||(media.matches?'mobile':'desktop'))}
  const ro=new ResizeObserver(fit);ro.observe(root);
  media.addEventListener('change',load);reduced.addEventListener('change',sync);
  document.addEventListener('visibilitychange',sync);load();sync();
  return {setMode(v){requestedMode=v;load()},setPaused(v){paused=!!v;sync()},get mode(){return mode},get paused(){return root.classList.contains('motion-paused')},dispose(){ro.disconnect();media.removeEventListener('change',load);reduced.removeEventListener('change',sync);document.removeEventListener('visibilitychange',sync);frame.remove()}};
}
const root=document.getElementById('environment');if(root)mountAirdrop(root);
