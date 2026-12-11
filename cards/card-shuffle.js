import { motionEnabled, onMotionChange } from '../motion.js';
import './card-shuffle.css';

// Approved Riffle V4: purely visual packets. Never receives player identities or picks a pair.
const FLIGHT_MS = 850;
const ease = 'cubic-bezier(.18,.76,.2,1)';
const pose = (x=0,y=0,r=0,s=1) =>
  'translate(-50%,-50%) translate3d('+x+'px,'+y+'px,0) rotate('+r+'deg) scale('+s+')';
import { seededRandom } from '../services/live-state.js';

function riffleOrder(left,right,rng) {
  const randomIndex=n=>Math.floor(rng()*n);
  const a=[...left], b=[...right], out=[];
  let side=randomIndex(2);
  while(a.length || b.length) {
    const source=(side===0?a:b).length?(side===0?a:b):(side===0?b:a);
    const count=Math.min(source.length,rng()<.32?2:1);
    for(let i=0;i<count;i++) out.push(source.pop());
    side=1-side;
  }
  return out;
}

export async function playShuffle({stage, rosters, slots, counts, seed, externalSignal, onPhase=()=>{}}) {
  if(!motionEnabled() || document.hidden || !Element.prototype.animate || externalSignal?.aborted) return;
  const rng=Number.isInteger(seed)?seededRandom(seed):Math.random;
  const randomIndex=n=>Math.floor(rng()*n);
  const abort=new AbortController(), signal=abort.signal;
  const nodes=[], animations=new Set(), timers=new Set(), decks=[];
  let flying=false;
  const stop=()=>abort.abort();
  externalSignal?.addEventListener('abort',stop,{once:true});
  const check=()=>{if(signal.aborted) throw new Error('Shuffle interrupted');};
  const visibility=()=>{if(document.hidden) stop();};
  const scroll=()=>{if(flying) stop();};
  const unsubscribe=onMotionChange(()=>{if(!motionEnabled()) stop();});
  window.addEventListener('resize',stop);
  window.addEventListener('scroll',scroll,true);
  document.addEventListener('visibilitychange',visibility);
  const timeout=setTimeout(stop,8000);
  function wait(ms) {
    return new Promise((resolve,reject)=>{
      if(signal.aborted){reject(new Error('Shuffle interrupted'));return;}
      const cancel=()=>{clearTimeout(id);timers.delete(id);reject(new Error('Shuffle interrupted'));};
      const id=setTimeout(()=>{timers.delete(id);signal.removeEventListener('abort',cancel);resolve();},ms);
      timers.add(id);signal.addEventListener('abort',cancel,{once:true});
    });
  }
  async function animate(el,frames,options) {
    check();
    const anim=el.animate(frames,{fill:'forwards',...options});
    animations.add(anim);
    const cancel=()=>anim.cancel();
    signal.addEventListener('abort',cancel,{once:true});
    try {
      await anim.finished;check();
      Object.assign(el.style,frames[frames.length-1]);
    } finally {
      signal.removeEventListener('abort',cancel);
      animations.delete(anim);anim.cancel();
    }
  }
  function makeCard(slot) {
    const card=document.createElement('div');
    card.className='shuffle-card';
    // Keep the exact shared back-face DOM, including foil and scan layers.
    // The gender class preserves the same phase offset as the live card.
    card.classList.add(slot.classList.contains('female') ? 'female' : 'male');
    const back=slot.querySelector('.back').cloneNode(true);
    card.append(back);
    return card;
  }
  function pile(deck,i,total=deck.cards.length) {
    const mid=(total-1)/2;
    return pose((i-mid)*.9,(i-mid)*1.6,(i-mid)*.22);
  }
  async function move(card,to,ms,z,arc=0) {
    check();card.style.zIndex=String(z);
    const from=card.style.transform;
    // The arc is an extra vertical displacement halfway through the continuous flight.
    const frames=arc?[{transform:from},{transform:to+' translateY('+arc+'px)',offset:.6},{transform:to}]:[{transform:from},{transform:to}];
    await animate(card,frames,{duration:ms,easing:ease});
  }
  async function square(deck,ms=210) {
    await Promise.all(deck.cards.map((c,i)=>move(c,pile(deck,i),ms,i+1)));
  }
  async function riffle(deck) {
    if(deck.cards.length<2) return;
    const n=deck.cards.length;
    const rng=deck.rng, randomIndex=n=>Math.floor(rng()*n);
    const cut=n===2?1:Math.max(1,Math.min(n-1,Math.floor(n/2)+randomIndex(3)-1));
    const left=deck.cards.slice(0,cut),right=deck.cards.slice(cut);
    await Promise.all([left,right].flatMap((packet,j)=>packet.map((card,i)=>{
      const side=j===0?-1:1, offset=i-(packet.length-1)/2;
      return move(card,pose(side*deck.split+offset*1.15,offset*2,side*7.5),380,20+i);
    })));
    await wait(120);
    const merged=riffleOrder(left,right,rng);
    await Promise.all(merged.map(async(card,i)=>{
      await wait(i*92);
      await move(card,pile(deck,i,n),300,100+i,left.includes(card)?-13:13);
    }));
    deck.cards=merged;
    await square(deck);
  }
  try {
    const mobile=matchMedia('(max-width:1023px)').matches;
    let holder;
    if(mobile) {
      holder=document.createElement('div');holder.className='shuffle-mobile';
      holder.setAttribute('aria-hidden','true');
      stage.querySelector('.cards').append(holder);nodes.push(holder);
    }
    for(let i=0;i<2;i++){
      const panel=document.createElement('div');
      panel.className='shuffle-deck'+(mobile?' shuffle-deck-mobile':'');
      panel.setAttribute('aria-hidden','true');
      if(mobile) holder.append(panel);else rosters[i].append(panel);
      nodes.push(panel);
      if(mobile){
        const label=document.createElement('span');
        label.className='shuffle-label';label.textContent=i?'BẢNG NỮ':'BẢNG NAM';panel.append(label);
      }
      const area=document.createElement('div');area.className='shuffle-area';panel.append(area);
      const width=area.clientWidth,height=area.clientHeight;
      if(width<32||height<50) throw new Error('Shuffle area unavailable');
      // Responsive sizing: split packets remain centered and clear of panel edges.
      const size=Math.min(96,width*.30,height*.48/1.5);
      const deck={cards:[],split:width*.215,slot:slots[i],rng:Number.isInteger(seed)?seededRandom((seed^(i?0x9e3779b9:0x85ebca6b))>>>0):Math.random};
      const n=Math.max(1,Math.min(6,counts[i]));
      for(let k=0;k<n;k++){
        const card=makeCard(slots[i]);
        card.style.width=size+'px';card.style.height=size*1.5+'px';
        card.style.transform=pile(deck,k,n);card.style.zIndex=String(k+1);
        area.append(card);deck.cards.push(card);
      }
      decks.push(deck);
    }
    for(let pass=1;pass<=2;pass++){
      onPhase('ĐANG XÀO BÀI — '+pass+'/2');
      await Promise.all(decks.map(riffle));
      if(pass===1) await wait(180);
    }
    onPhase('ĐANG RÚT THẺ');
    // Choose a visual card only; this index has no relationship to the held pair.
    const picked=decks.map(d=>d.cards[randomIndex(d.cards.length)]);
    await Promise.all(decks.map((d,i)=>{
      const card=picked[i];
      return move(card,pose((i===0?1:-1)*d.split*.66,-18,0,1),240,200);
    }));
    check();flying=true;
    // Capture both source and target rects in one frame, then launch together.
    const flights=decks.map((d,i)=>{
      const from=picked[i].getBoundingClientRect(), to=d.slot.getBoundingClientRect();
      const el=makeCard(d.slot);el.classList.add('shuffle-flight');
      // Lay out the flight clone at its final slot size, then scale it down
      // to the packet size. Container typography therefore matches the real card
      // throughout the flight instead of staying miniature until it lands.
      const sx=from.width/to.width,sy=from.height/to.height;
      Object.assign(el.style,{left:from.left+'px',top:from.top+'px',width:to.width+'px',height:to.height+'px',transform:'scale('+sx+','+sy+')'});
      document.body.append(el);nodes.push(el);picked[i].style.visibility='hidden';
      const dx=to.left-from.left,dy=to.top-from.top;
      return {el,frames:[
        {transform:'scale('+sx+','+sy+')'},
        {transform:'translate3d('+dx*.55+'px,'+(dy*.55-18)+'px,0) scale('+(sx+(1-sx)*.55)+','+(sy+(1-sy)*.55)+')',offset:.55},
        {transform:'translate3d('+dx+'px,'+dy+'px,0) scale(1,1)'}
      ]};
    });
    await Promise.all(flights.map(f=>animate(f.el,f.frames,{duration:FLIGHT_MS,easing:'cubic-bezier(.16,.84,.2,1)'})));
  } catch(error) {
    if(!signal.aborted) console.warn('Shuffle visual fallback:',error);
  } finally {
    stop();externalSignal?.removeEventListener('abort',stop);clearTimeout(timeout);timers.forEach(clearTimeout);
    animations.forEach(a=>a.cancel());nodes.reverse().forEach(n=>n.remove());
    unsubscribe();window.removeEventListener('resize',stop);window.removeEventListener('scroll',scroll,true);
    document.removeEventListener('visibilitychange',visibility);
  }
}
