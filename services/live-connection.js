import { supabase,url,publishableKey } from './supabase.js';
import { pairingApi } from './pairing-api.js';
import { clockSample,bestClock,validSnapshot } from './live-state.js';

// One channel per stage. Supabase SDK owns socket reconnect; rebuild closed channels.
// Never subscribe to private tables. No polling while socket + hydration are healthy.
export function createLiveConnection({hostRequested,onSnapshot,onConnection}){
 let channel=null,generation=0,joined=false,hydrated=false,clock=null,host=false,closed=false,refreshing=false,queued=false,retry=null,retryMs=5000,authRevision=0,buffer=null;
 const listeners=[];
 const report=()=>onConnection({joined,hydrated,clockReady:!!clock,host,connected:joined&&hydrated&&!!clock&&navigator.onLine&&document.visibilityState==='visible',configured:!!supabase});
 const listen=(el,event,handler)=>{el.addEventListener(event,handler);listeners.push(()=>el.removeEventListener(event,handler));};
 const now=()=>Date.now()+(clock?.offset||0);
 function accept(s){if(!validSnapshot(s))return false;onSnapshot(s);return true;}
 async function readClock(){
  const samples=[];
  for(let i=0;i<3;i++){
   const start=Date.now();
   try{
    const res=await fetch(url+'/functions/v1/pairing/time',{headers:{apikey:publishableKey},cache:'no-store',signal:AbortSignal.timeout(5000)});
    const data=await res.json(),end=Date.now();
    if(res.ok)samples.push(clockSample(start,end,data.serverNow));
   }catch{}
  }
  const best=bestClock(samples);
  if(!best)throw Error('Không đồng bộ được đồng hồ server.');
  return best;
 }
 async function verifyHost(){
  if(!hostRequested)return false;
  try{const result=await pairingApi('/admin/state');return validSnapshot(result.snapshot);}
  catch{return false;}
 }
 // Use the builder's abortSignal before executing; SDK query remains read-only.
 async function readSnapshot(){
  const query=supabase.from('live_state').select('version,payload').eq('id',1);
  const {data,error}=await query.abortSignal(AbortSignal.timeout(8000)).single();
  if(error||!data||data.version!==data.payload?.version||!validSnapshot(data.payload))throw Error('Không tải được snapshot.');
  return data.payload;
 }
 function schedule(){
  clearTimeout(retry);retry=null;
  if(closed||document.visibilityState!=='visible'||!navigator.onLine||(joined&&hydrated&&clock))return;
  const delay=retryMs+Math.floor(Math.random()*500);retryMs=Math.min(10000,retryMs*1.5);
  retry=setTimeout(()=>{if(!joined&&!channel)subscribe();void refresh();},delay);
 }
 async function refresh({reclock=false,preserveReady=false}={}){
  if(!supabase||closed||!navigator.onLine||document.visibilityState!=='visible')return;
  if(refreshing){queued=true;return;}
  refreshing=true;if(!preserveReady){hydrated=false;host=false;report();}
  const g=generation,a=authRevision;
  try{
   const [s,c,h]=await Promise.all([readSnapshot(),(!clock||reclock)?readClock():Promise.resolve(clock),verifyHost()]);
   if(closed||g!==generation||a!==authRevision){queued=true;return;}
   clock=c;host=h;const newest=buffer&&buffer.version>s.version?buffer:s;buffer=null;
   hydrated=true;accept(newest);retryMs=5000;report();
  }catch{
   if(g===generation&&!closed){hydrated=false;host=false;report();}
  }finally{
   refreshing=false;if(closed)return;
   if(queued){queued=false;queueMicrotask(()=>refresh({reclock:true}));}else schedule();
  }
 }
 function subscribe(){
  if(!supabase||closed||channel)return;
  const g=++generation;joined=false;hydrated=false;report();
  const ch=supabase.channel('stage-live-state');
  channel=ch;
  ch.on('postgres_changes',{event:'UPDATE',schema:'public',table:'live_state',filter:'id=eq.1'},({new:row})=>{
   if(closed||g!==generation||!row||row.version!==row.payload?.version||!validSnapshot(row.payload))return;
   if(!hydrated||refreshing){if(!buffer||row.version>buffer.version)buffer=row.payload;return;}
   accept(row.payload);
  }).subscribe(status=>{
   if(closed||g!==generation)return;
   if(status==='SUBSCRIBED'){
    joined=true;hydrated=false;report();clearTimeout(retry);retry=null;void refresh({reclock:true});
   }else if(['CHANNEL_ERROR','TIMED_OUT','CLOSED'].includes(status)){
    joined=false;hydrated=false;host=false;report();
    // SDK automatically rejoins errored channels. A CLOSED channel needs recreation.
    if(status==='CLOSED'){channel=null;generation++;void supabase.removeChannel(ch).catch(()=>{});}
    schedule();
   }
  });
 }
 function recover({force=false}={}){
  if(closed||!supabase)return;
  if(!navigator.onLine||document.visibilityState!=='visible'){
   report();clearTimeout(retry);retry=null;return;
  }
  if(!channel)subscribe();
  // Focus events are frequent and do not imply a lost Realtime session.
  // Rehydrate only after a network/visibility transition or when unhealthy.
  if(refreshing)return;
  if(joined&&hydrated&&clock){
   if(force)void refresh({preserveReady:true});
   else report();
   return;
  }
  void refresh({reclock:!clock});
 }
 function start(){
  if(!supabase){report();return;}
  listen(window,'online',()=>recover({force:true}));
  listen(window,'offline',recover);
  listen(document,'visibilitychange',()=>recover({force:document.visibilityState==='visible'}));
  listen(window,'focus',recover);
  if(hostRequested){
   const {data}=supabase.auth.onAuthStateChange((event)=>{
    if(!['INITIAL_SESSION','SIGNED_IN','SIGNED_OUT','USER_UPDATED'].includes(event))return;
    authRevision++;host=false;hydrated=false;report();setTimeout(recover,0);
   });
   listeners.push(()=>data.subscription.unsubscribe());
  }
  subscribe();schedule();
 }
 function stop(){closed=true;generation++;clearTimeout(retry);listeners.forEach(fn=>fn());if(channel)void supabase?.removeChannel(channel).catch(()=>{});channel=null;}
 return {start,stop,now,refresh,command:(path,body)=>pairingApi(path,{method:'POST',body})};
}
