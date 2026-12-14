import { mountCards, setCardAvatar } from './card-view.js';
import { motionEnabled } from '../motion.js';

// Approved Motion V3: CSS keyframes/easing/1s flip unchanged.
// Legacy demo owns local intent. Live mode renders only server-authorized data.
export function createCardReveal({stage,slots,onProgress=()=>{},onComplete=()=>{},onIntent=null}) {
 mountCards(slots);
 const cards=slots.map(slot=>slot.querySelector('.card')),genders=['male','female'],live=typeof onIntent==='function';
 let states=['hidden','hidden'],pair=null,epoch=0,pointer=null,interactive=!live,completed=false;
 let loading=[false,false],pendingInstant=[false,false],preparedKeys=[null,null],preparedPromises=[null,null],revealStartedAt=[null,null];
 const updateMotion=()=>stage.classList.toggle('motion-paused',document.hidden);
 document.addEventListener('visibilitychange',updateMotion);updateMotion();
 function controls(){cards.forEach((card,i)=>card.disabled=!pair||stage.dataset.phase!=='waiting'||!interactive||states[i]!=='hidden'||loading[i]);}
 function prepare(i,current){
  if(!current)return Promise.resolve(null);
  const key=JSON.stringify([current.id,current.avatarUrl,current.avatarFallbackUrl,current.avatarKind,current.avatarScale,current.avatarOffsetX,current.avatarOffsetY]);
  if(preparedKeys[i]===key&&preparedPromises[i])return preparedPromises[i];
  preparedKeys[i]=key;
  preparedPromises[i]=setCardAvatar(slots[i],current.avatarUrl??null,{
   emblem:current.avatarKind==='emblem',
   alt:current.avatarKind==='emblem'?'Huy hiệu đại diện':'Ảnh đại diện',
   scale:current.avatarScale??1,
   offsetX:current.avatarOffsetX??0,
   offsetY:current.avatarOffsetY??0,
   fallbackUrl:current.avatarFallbackUrl??null
  });
  return preparedPromises[i];
 }
 function progress(){onProgress(states.slice(),pair);}
 function reset(){
  epoch++;pair=null;pointer=null;states=['hidden','hidden'];completed=false;
  loading=[false,false];pendingInstant=[false,false];preparedKeys=[null,null];preparedPromises=[null,null];revealStartedAt=[null,null];
  stage.dataset.phase='idle';stage.classList.remove('confirmed');
  cards.forEach((card,i)=>{
   const rotor=card.querySelector('.rotor');
   rotor.style.transition='none';card.classList.remove('open');
   slots[i].classList.remove('revealing','revealed');
   slots[i].querySelector('.tilt').style.cssText='';
   slots[i].querySelector('.name').textContent='—';void setCardAvatar(slots[i]);
   card.querySelector('.front').setAttribute('aria-hidden','true');
   card.querySelector('.back').setAttribute('aria-hidden','false');
   card.setAttribute('aria-label','Mở thẻ '+(i?'nữ':'nam'));
   card.disabled=true;void rotor.offsetWidth;rotor.style.transition='';
  });
 }
 function begin(result={}){
  reset();pair={...result};stage.dataset.phase='waiting';controls();progress();
 }
 function finish(i){
  if(!pair||states[i]!=='revealing')return;
  const card=cards[i],slot=slots[i],current=pair[genders[i]];
  states[i]='revealed';revealStartedAt[i]=null;slot.classList.remove('revealing');slot.classList.add('revealed');
  card.querySelector('.front').setAttribute('aria-hidden','false');card.querySelector('.back').setAttribute('aria-hidden','true');
  card.setAttribute('aria-label',(i?'Nữ: ':'Nam: ')+current.name+', đã mở');
  controls();
  if(states.every(s=>s==='revealed')&&!completed){
   completed=true;
   if(!live){stage.dataset.phase='done';stage.classList.add('confirmed');}
   progress();onComplete(pair);
  }else progress();
 }
 function reveal(i,authorizedPlayer=null,{instant=false}={}){
  if(!pair||stage.dataset.phase!=='waiting'||states[i]!=='hidden')return;
  const current=live?authorizedPlayer:pair[genders[i]];
  if(!current)return;
  if(loading[i]){if(instant)pendingInstant[i]=true;return;}
  pair[genders[i]]=current;
  const token=epoch,card=cards[i],slot=slots[i],rotor=card.querySelector('.rotor');
  loading[i]=true;pendingInstant[i]=Boolean(instant);controls();
  void prepare(i,current).then(()=>{
   if(token!==epoch||!pair||stage.dataset.phase!=='waiting'||states[i]!=='hidden')return;
   loading[i]=false;
   const snap=pendingInstant[i];
   pendingInstant[i]=false;
   states[i]='revealing';slot.querySelector('.name').textContent=current.name;
   if(snap){rotor.style.transition='none';card.classList.add('open');void rotor.offsetWidth;rotor.style.transition='';finish(i);return;}
   revealStartedAt[i]=Date.now();
   slot.classList.add('revealing');card.classList.add('open');controls();progress();
   setTimeout(()=>{if(token===epoch)finish(i);},motionEnabled()?1000:0);
  }).catch(()=>{
   if(token===epoch){loading[i]=false;controls();}
  });
 }
 // Server time may pass the nominal flip boundary while an avatar is decoding.
 // Never cut a locally-started flip short; let its full 1s Motion V3 transition finish.
 function settle(i){
  if(states[i]!=='revealing')return;
  if(revealStartedAt[i]!==null&&Date.now()-revealStartedAt[i]<1000)return;
  const rotor=cards[i].querySelector('.rotor');rotor.style.transition='none';void rotor.offsetWidth;finish(i);rotor.style.transition='';
 }
 function confirmRound(animate=true){
  if(!live||!completed||stage.dataset.phase==='done')return;
  stage.dataset.phase='done';if(animate)stage.classList.add('confirmed');controls();
 }
 function setInteractive(value){interactive=Boolean(value);controls();}
 const intent=target=>{
  if(!interactive||!pair||stage.dataset.phase!=='waiting')return;
  if(live){if(target==='both'?states.includes('hidden'):states[genders.indexOf(target)]==='hidden')onIntent(target);}
  else if(target==='both'){reveal(0);reveal(1);}else reveal(genders.indexOf(target));
 };
 const both=()=>intent('both');
 cards.forEach((card,i)=>{
  card.addEventListener('click',e=>{e.stopPropagation();intent(genders[i]);});
  card.addEventListener('pointermove',e=>{
   if(e.pointerType!=='mouse'||!pair||states[i]!=='hidden'||!motionEnabled()||document.hidden)return;
   const r=slots[i].getBoundingClientRect(),t=slots[i].querySelector('.tilt');
   t.style.setProperty('--rx',((.5-(e.clientY-r.top)/r.height)*18)+'deg');t.style.setProperty('--ry',(((e.clientX-r.left)/r.width-.5)*22)+'deg');
  });
  card.addEventListener('pointerleave',()=>slots[i].querySelector('.tilt').style.cssText='');
 });
 const control='button,a,input,select,textarea,label,summary,[role="button"],[role="tab"],.panel,.mobile-tabs,header,footer';
 document.addEventListener('pointerdown',e=>{pointer=e.isPrimary&&e.button===0&&!e.target.closest(control)?[e.clientX,e.clientY,e.pointerId]:null;});
 document.addEventListener('pointermove',e=>{if(pointer&&(e.pointerId!==pointer[2]||Math.hypot(e.clientX-pointer[0],e.clientY-pointer[1])>=10))pointer=null;});
 document.addEventListener('pointercancel',()=>pointer=null);document.addEventListener('scroll',()=>pointer=null,true);
 document.addEventListener('click',e=>{
  const start=pointer;pointer=null;
  if(!start||e.target.closest(control)||Math.hypot(e.clientX-start[0],e.clientY-start[1])>=10)return;
  both();
 });
 reset();
 return {begin,reset,both,prepare,revealAuthorized:reveal,settle,confirmRound,setInteractive,getStates:()=>states.slice()};
}
