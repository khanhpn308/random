import {createCardReveal} from './cards/card-motion.js';
import {playShuffle} from './cards/card-shuffle.js';
import {motionEnabled,onMotionChange} from './motion.js';
import {GENDERS,FLIP_MS,millis,visiblePlayer,reduceSnapshot,timeline,nextBoundary,drawAllowed,revealTargets} from './services/live-state.js';
import {participantAvatarUrl} from './services/supabase.js';

const mode=new URLSearchParams(location.search).get('mode');
function startupFailed(){
 const button=document.getElementById('draw');button.disabled=true;button.textContent='CHỜ ĐỒNG BỘ';
 document.getElementById('status').textContent='KHÔNG KHỞI TẠO ĐƯỢC SÂN KHẤU';
 document.querySelector('footer').textContent='KIỂM TRA CẤU HÌNH // TẢI LẠI TRANG';
}
if(mode==='demo')void import('./demo-stage.js').catch(startupFailed);
else void startStage().catch(startupFailed);

async function startStage(){
 const rehearsal=mode==='rehearsal',hostRequested=mode==='host';
 const $=id=>document.getElementById(id),stage=$('duo-stage'),slots=[$('slot0'),$('slot1')];
 const badge=document.querySelector('.header .demo'),footer=document.querySelector('footer');
 let snapshot=null,connection,conn={configured:true,joined:false,hydrated:false,clockReady:false,host:false,connected:false};
 let roundId=null,roundReady=false,shuffleAttempted=false,shuffleAbort=null,seenPending=false,confirmedRound=null;
 let timer=null,drawBusy=false,confirmBusy=false,confirmRetryAt=0,renderedVersion=-1,errorText='',errorUntil=0;
 let inFlight=new Set();const storageKey=rehearsal?'xn-rehearsal-draw':'xn-live-draw';
 let savedRequest=null;
 try{savedRequest=JSON.parse(sessionStorage.getItem(storageKey)||'null');}catch{}
 const remember=value=>{savedRequest=value;try{if(value)sessionStorage.setItem(storageKey,JSON.stringify(value));else sessionStorage.removeItem(storageKey);}catch{}};
 const canControl=()=>conn.host&&conn.connected&&document.visibilityState==='visible';
 function reportError(e){
  const safe={STALE_VERSION:'TRẠNG THÁI ĐÃ THAY ĐỔI',PENDING_ROUND:'ĐANG CÓ LƯỢT CHỜ MỞ',ROUND_NOT_READY:'LƯỢT CHƯA SẴN SÀNG',POOL_EXHAUSTED:'KHÔNG CÒN CẶP HỢP LỆ',FORBIDDEN:'KHÔNG CÓ QUYỀN HOST',UNAUTHENTICATED:'CẦN ĐĂNG NHẬP LẠI'};
  errorText=safe[e?.code]||'MẤT KẾT NỐI — ĐỒNG BỘ LẠI';
  errorUntil=Date.now()+3500;
 }
 function renderRoster(){
  if(!snapshot||renderedVersion===snapshot.version)return;
  renderedVersion=snapshot.version;
  for(const g of GENDERS){
   const list=snapshot.roster[g];$(g+'-count').textContent=list.length+' / '+snapshot.totals[g];
   const rows=list.map(p=>{const li=document.createElement('li');li.textContent=p.name;return li;});
   if(!rows.length){const li=document.createElement('li');li.className='roster-empty';li.textContent=snapshot.eventStatus==='draft'?'CHỜ BẮT ĐẦU SỰ KIỆN':'KHÔNG CÒN NGƯỜI CHỜ GHÉP';rows.push(li);}
   $(g+'-list').replaceChildren(...rows);
  }
  $('history').replaceChildren(...snapshot.history.map(p=>{const li=document.createElement('li');li.textContent=String(p.number).padStart(2,'0')+' // '+p.male.name+' + '+p.female.name;return li;}));
  $('pair-count').textContent=snapshot.history.length+' CẶP';
  const n=snapshot.round?.status==='pending'?snapshot.round.number:Math.max(1,Math.min(snapshot.history.length+1,Math.min(snapshot.totals.male,snapshot.totals.female)));
  $('round').textContent='ROUND '+String(n).padStart(2,'0');
 }
 function renderConnection(){
  badge.textContent=rehearsal?'REHEARSAL':!conn.configured?'OFFLINE':!conn.connected?'SYNC...':hostRequested?(conn.host?'LIVE HOST':'VIEWER'):'LIVE VIEWER';
  footer.textContent=rehearsal?'REHEARSAL // DỮ LIỆU GIẢ // KHÔNG GHI DATABASE':!conn.configured?'CHƯA CẤU HÌNH SUPABASE':!conn.connected?'ĐANG ĐỒNG BỘ // KHÔNG THỂ ĐIỀU KHIỂN':hostRequested&&!conn.host?'VIEWER // ĐĂNG NHẬP TẠI /admin.html ĐỂ ĐIỀU HÀNH':'GHÉP ĐÔI XÓM NGHÈO // LIVE';
 }
 function progress(states,pair){
  $('result').textContent=states.map((s,i)=>s==='revealed'?(pair?.[GENDERS[i]]?.name||'?'):'?').join(' + ');
  queueMicrotask(tick);
 }
 const reveal=createCardReveal({stage,slots,onIntent:requestReveal,onProgress:progress,onComplete:()=>queueMicrotask(tick)});
 function playerForReveal(round,gender){
  const player=visiblePlayer(round,gender);
  if(player?.avatarPath)player.avatarUrl=participantAvatarUrl(player.avatarPath);
  return player;
 }
 function prepareRoundAvatars(round){
  if(!round||!roundReady||round.id!==roundId)return;
  GENDERS.forEach((gender,index)=>{
   if(round[gender]?.revealAt&&round[gender]?.player)reveal.prepare(index,playerForReveal(round,gender));
  });
 }
 function clearRound(id){
  shuffleAbort?.abort();shuffleAbort=null;roundId=id;inFlight=new Set();roundReady=false;shuffleAttempted=false;seenPending=false;confirmedRound=null;
  reveal.setInteractive(false);reveal.reset();$('result').textContent='? + ?';confirmRetryAt=0;
 }
 function accept(incoming){
  const reduced=reduceSnapshot(snapshot,incoming);
  if(reduced.invalid){reportError({});return;}
  if(!reduced.accepted)return;
  const old=snapshot;snapshot=reduced.state;
  if(savedRequest&&Object.prototype.hasOwnProperty.call(savedRequest,'baseRoundId')&&snapshot.version>savedRequest.version&&snapshot.round?.id&&snapshot.round.id!==savedRequest.baseRoundId)remember(null);
  if(old?.round?.id!==snapshot.round?.id)clearRound(snapshot.round?.id||null);
  if(snapshot.round?.status==='pending')seenPending=true;
  if(roundReady)prepareRoundAvatars(snapshot.round);
  // Keep an ambiguous draw request until replay resolves it. A new pending round
  // already prevents a second draw; retry later uses the original expected version.
  tick();
  if(reduced.gap&&!rehearsal)void connection?.refresh();
 }
 function setConnection(next){conn=next;renderConnection();if(!conn.connected)reveal.setInteractive(false);tick();}
 function scheduleAt(time){
  if(!Number.isFinite(time))return;
  const delay=Math.max(0,time-connection.now());
  timer=setTimeout(tick,Math.min(2147483647,delay+8));
 }
 function beginShuffle(r,now){
  if(shuffleAttempted)return;
  shuffleAttempted=true;
  // A late join cannot seek the approved imperative WAAPI sequence; skip its
  // elapsed portion and land face-down at the canonical server deadline.
  if(now-millis(r.shuffleAt)>250||!motionEnabled()||document.hidden)return;
  const abort=new AbortController();shuffleAbort=abort;
  const id=r.id;
  void playShuffle({stage,rosters:[$('roster-male'),$('roster-female')],slots,counts:GENDERS.map(g=>r.deckCounts[g]),seed:r.shuffleSeed,externalSignal:abort.signal,onPhase:label=>{if(roundId===id&&!abort.signal.aborted&&!roundReady)$('status').textContent=label;}}).finally(()=>{if(shuffleAbort===abort){shuffleAbort=null;queueMicrotask(tick);}});
 }
 function tick(){
  clearTimeout(timer);timer=null;
  if(!connection||!snapshot||!conn.clockReady){
   $('draw').disabled=true;$('draw').textContent='CHỜ ĐỒNG BỘ';$('status').textContent=conn.configured?'ĐANG KẾT NỐI':'CHƯA CẤU HÌNH SUPABASE';return;
  }
  const now=connection.now(),r=snapshot.round,t=timeline(r,now);
  if(r&&r.id!==roundId)clearRound(r.id);
  if(r?.status==='pending')seenPending=true;
  if(r&&(t.phase==='scheduled'||t.phase==='shuffling')){
   if(t.phase==='shuffling')beginShuffle(r,now);
   reveal.setInteractive(false);
   if(!shuffleAbort)$('status').textContent='ĐANG XÀO BÀI';
  }else if(r){
   if(!roundReady){shuffleAbort?.abort();shuffleAbort=null;roundReady=true;reveal.begin({});}
   prepareRoundAvatars(r);
   for(let i=0;i<2;i++){
    const g=GENDERS[i],desired=t.sides[i],actual=reveal.getStates()[i],player=playerForReveal(r,g);
    if(desired!=='hidden'&&actual==='hidden'&&player){
     // A pending round must still play the full flip after its avatar decodes,
     // even when the server revealAt boundary has already passed.
     const lateJoinConfirmed=r.status==='confirmed'&&!seenPending;
     reveal.revealAuthorized(i,player,{instant:lateJoinConfirmed||document.hidden||!motionEnabled()});
    }else if(desired==='revealed'&&actual==='revealing')reveal.settle(i);
   }
   const allOpen=reveal.getStates().every(s=>s==='revealed');
   if(r.status==='confirmed'&&allOpen&&confirmedRound!==r.id){
    confirmedRound=r.id;reveal.confirmRound(seenPending&&!document.hidden&&motionEnabled());
   }
   reveal.setInteractive(canControl()&&r.status==='pending'&&!drawBusy&&!confirmBusy);
   if(r.status==='pending'&&allOpen&&Number.isFinite(t.confirmAt)&&now>=t.confirmAt&&canControl()&&!confirmBusy&&now>=confirmRetryAt)void requestConfirm(r.id);
  }else reveal.setInteractive(false);
  // The server removes roster entries only after confirm. Never push local history.
  const visualReady=r?.status!=='confirmed'||reveal.getStates().every(s=>s==='revealed');
  if(visualReady)renderRoster();
  const empty=!snapshot.roster.male.length||!snapshot.roster.female.length;
  const status=snapshot.eventStatus;
  $('draw').disabled=!drawAllowed(snapshot,conn.host,canControl(),drawBusy||confirmBusy||!visualReady);
  if(status==='draft'){$('status').textContent='CHỜ BẮT ĐẦU SỰ KIỆN';$('draw').textContent='CHỜ BẮT ĐẦU';}
  else if(status==='completed'){$('status').textContent='SỰ KIỆN ĐÃ KẾT THÚC';$('draw').textContent='HOÀN TẤT GHÉP ĐÔI';}
  else if(r?.status==='pending'){
   if(t.phase==='scheduled'||t.phase==='shuffling'){$('draw').textContent='ĐANG RÚT THẺ...';}
   else if(t.phase==='awaiting-confirm'){$('status').textContent='CHỜ XÁC NHẬN';$('draw').textContent='CHỜ XÁC NHẬN';}
   else{$('status').textContent=t.phase==='revealing'?'ĐANG MỞ THẺ':'CHỜ MỞ THẺ';$('draw').textContent='CHỜ MỞ THẺ';}
  }else{
   $('status').textContent=r?'GHÉP ĐÔI THÀNH CÔNG':'SẴN SÀNG GHÉP ĐÔI';
   $('draw').textContent=empty?'HOÀN TẤT GHÉP ĐÔI':drawBusy?'ĐANG RÚT THẺ...':conn.host?'RÚT THẺ GHÉP ĐÔI':'CHỜ HOST RÚT THẺ';
  }
  if(!conn.connected){$('draw').disabled=true;if(!rehearsal)$('draw').textContent='CHỜ ĐỒNG BỘ';}
  if(Date.now()<errorUntil&&errorText)$('status').textContent=errorText;
  const next=nextBoundary(r,now),retry=r?.status==='pending'&&t.phase==='awaiting-confirm'&&confirmRetryAt>now?confirmRetryAt:null;
  const expiry=errorUntil>Date.now()?now+(errorUntil-Date.now()):null;
  const candidates=[next,retry,expiry].filter(Number.isFinite);
  if(candidates.length)scheduleAt(Math.min(...candidates));
 }
 async function command(path,body){
  const data=await connection.command(path,body);
  const checked=reduceSnapshot(null,data.snapshot);if(checked.invalid)throw Error('Invalid snapshot');
  accept(data.snapshot);return data;
 }
 async function draw(){
  if(!drawAllowed(snapshot,conn.host,canControl(),drawBusy||confirmBusy)||$('draw').disabled)return;
  drawBusy=true;tick();
  if(!savedRequest?.id||!Number.isSafeInteger(savedRequest.version))remember({id:crypto.randomUUID(),version:snapshot.version,baseRoundId:snapshot.round?.id||null});
  const req=savedRequest;
  try{await command('/draw',{request_id:req.id,expected_version:req.version});remember(null);}
  catch(e){reportError(e);if(e?.status===409||e?.status===400)remember(null);if(e?.snapshot)accept(e.snapshot);void connection.refresh();}
  finally{drawBusy=false;tick();}
 }
 async function requestReveal(target){
  const r=snapshot?.round;
  if(!canControl()||drawBusy||confirmBusy||!roundReady||!r)return;
  const targets=revealTargets(r,target,connection.now(),inFlight);
  if(!targets.length)return;
  const id=r.id,flight=inFlight;for(const g of targets)flight.add(g);
  try{await command('/reveal',{pair_id:id,target:targets.length===2?'both':targets[0]});}
  catch(e){reportError(e);if(e?.snapshot)accept(e.snapshot);void connection.refresh();}
  finally{for(const g of targets)flight.delete(g);tick();}
 }
 async function requestConfirm(id){
  if(confirmBusy||!canControl()||snapshot?.round?.id!==id)return;
  confirmBusy=true;
  try{await command('/confirm',{pair_id:id});confirmRetryAt=0;}
  catch(e){reportError(e);confirmRetryAt=connection.now()+2500;if(e?.snapshot)accept(e.snapshot);void connection.refresh();}
  finally{confirmBusy=false;tick();}
 }
 $('draw').addEventListener('click',draw);
 const tabs=[...document.querySelectorAll('[data-tab]')];
 function selectTab(tab){document.querySelector('.layout').dataset.mobileTab=tab;tabs.forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.tab===tab)));}
 tabs.forEach(b=>b.addEventListener('click',()=>selectTab(b.dataset.tab)));selectTab('male');
 for(const g of GENDERS)$(g+'-count').textContent='—';
 $('draw').disabled=true;renderConnection();
 const options={hostRequested,onSnapshot:accept,onConnection:setConnection};
 if(rehearsal){const {createRehearsalConnection}=await import('./services/rehearsal.js');connection=createRehearsalConnection(options);}
 else{const {createLiveConnection}=await import('./services/live-connection.js');connection=createLiveConnection(options);}
 document.addEventListener('visibilitychange',()=>{if(document.hidden)shuffleAbort?.abort();tick();});
 onMotionChange(()=>{if(!motionEnabled())shuffleAbort?.abort();tick();});
 window.addEventListener('pagehide',e=>{if(!e.persisted)connection.stop();});
 connection.start();tick();
}
