import { mountCards, setCardAvatar } from './card-view.js';

// Motion V3: preserve the approved CSS keyframes, 1 s flip, easing and particle geometry.
// The caller owns pairing; this controller never draws or changes a result.
export function createCardReveal({stage, slots, onProgress, onComplete}) {
  mountCards(slots);
  const cards=slots.map(slot=>slot.querySelector('.card'));
  const genders=['male','female'], pref=matchMedia('(prefers-reduced-motion: reduce)');
  let states=['hidden','hidden'], pair=null, epoch=0, pointer=null;
  const updateMotion=()=>stage.classList.toggle('motion-paused',document.hidden);
  document.addEventListener('visibilitychange',updateMotion);
  updateMotion();
  function reset() {
    epoch++; pair=null; pointer=null; states=['hidden','hidden'];
    stage.dataset.phase='idle'; stage.classList.remove('confirmed');
    cards.forEach((card,i)=>{
      const rotor=card.querySelector('.rotor');
      rotor.style.transition='none'; card.classList.remove('open');
      slots[i].classList.remove('revealing','revealed');
      slots[i].querySelector('.tilt').style.cssText='';
      slots[i].querySelector('.name').textContent='—';
      setCardAvatar(slots[i]);
      card.querySelector('.front').setAttribute('aria-hidden','true');
      card.querySelector('.back').setAttribute('aria-hidden','false');
      card.setAttribute('aria-label','Mở thẻ '+(i?'nữ':'nam'));
      card.disabled=true;
      void rotor.offsetWidth; rotor.style.transition='';
    });
  }
  function begin(result) {
    reset(); pair=result; stage.dataset.phase='waiting';
    cards.forEach(card=>card.disabled=false);
    onProgress(states.slice(),pair);
  }
  function reveal(i) {
    if (!pair || stage.dataset.phase!=='waiting' || states[i]!=='hidden') return;
    const token=epoch, current=pair[genders[i]], card=cards[i], slot=slots[i];
    states[i]='revealing';
    slot.querySelector('.name').textContent=current.name;
    setCardAvatar(slot,current.avatarUrl ?? null,{emblem:current.avatarKind==='emblem',alt:current.avatarKind==='emblem'?'Huy hiệu đại diện': ''});
    slot.classList.add('revealing'); card.classList.add('open');
    onProgress(states.slice(),pair);
    setTimeout(()=>{
      if(token!==epoch || states[i]!=='revealing') return;
      states[i]='revealed'; slot.classList.remove('revealing'); slot.classList.add('revealed');
      card.querySelector('.front').setAttribute('aria-hidden','false');
      card.querySelector('.back').setAttribute('aria-hidden','true');
      card.setAttribute('aria-label',(i?'Nữ: ':'Nam: ')+current.name+', đã mở');
      if(states.every(s=>s==='revealed')){
        stage.dataset.phase='done'; stage.classList.add('confirmed');
        onProgress(states.slice(),pair); onComplete(pair);
      }else onProgress(states.slice(),pair);
    },pref.matches?0:1000);
  }
  const both=()=>{reveal(0);reveal(1)};
  cards.forEach((card,i)=>{
    card.addEventListener('click',e=>{e.stopPropagation();reveal(i)});
    card.addEventListener('pointermove',e=>{
      if(e.pointerType!=='mouse'||!pair||states[i]!=='hidden'||pref.matches||document.hidden)return;
      const r=slots[i].getBoundingClientRect(), t=slots[i].querySelector('.tilt');
      t.style.setProperty('--rx',((.5-(e.clientY-r.top)/r.height)*18)+'deg');
      t.style.setProperty('--ry',(((e.clientX-r.left)/r.width-.5)*22)+'deg');
    });
    card.addEventListener('pointerleave',()=>slots[i].querySelector('.tilt').style.cssText='');
  });
  const control='button,a,input,select,textarea,label,summary,[role="button"],[role="tab"],.panel,.mobile-tabs,header,footer';
  document.addEventListener('pointerdown',e=>{pointer=e.isPrimary&&e.button===0&&!e.target.closest(control)?[e.clientX,e.clientY,e.pointerId]:null;});
  document.addEventListener('pointermove',e=>{if(pointer&&(e.pointerId!==pointer[2]||Math.hypot(e.clientX-pointer[0],e.clientY-pointer[1])>=10))pointer=null;});
  document.addEventListener('pointercancel',()=>pointer=null);
  document.addEventListener('scroll',()=>pointer=null,true);
  document.addEventListener('click',e=>{
    const start=pointer; pointer=null;
    if(!start||e.target.closest(control)||Math.hypot(e.clientX-start[0],e.clientY-start[1])>=10)return;
    both();
  });
  reset();
  return {begin,reset,both};
}
