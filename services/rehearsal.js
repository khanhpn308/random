import {GENDERS,millis,FLIP_MS,drawAllowed,revealTargets} from './live-state.js';

// Explicit local-only rehearsal. No Supabase client, API calls or real data.
// Use the same live stage reducer and renderer; not a network load test.
export function createRehearsalConnection({onSnapshot,onConnection}){
 const key='xn-rehearsal-v1';
 const fakeRoster={male:[1,2,3].map(i=>({id:'demo-m'+i,name:'Nam demo '+i})),female:[1,2,3].map(i=>({id:'demo-f'+i,name:'Nữ demo '+i}))};
 const initial=()=>({version:1,eventStatus:'active',roster:structuredClone(fakeRoster),totals:{male:3,female:3},history:[],round:null});
 let stored;
 try{stored=JSON.parse(sessionStorage.getItem(key)||'null');}catch{}
 let s=stored?.snapshot||initial(),held=stored?.held||null,lastRequest=stored?.lastRequest||null;
 const now=()=>Date.now(),iso=t=>new Date(t).toISOString();
 const persist=()=>{try{sessionStorage.setItem(key,JSON.stringify({snapshot:s,held,lastRequest}));}catch{}};
 const emit=()=>{persist();onSnapshot(structuredClone(s));};
 const commit=()=>{s.version++;emit();return {snapshot:structuredClone(s),version:s.version,serverNow:iso(now())};};
 function error(code){return Object.assign(new Error(code),{status:409,code});}
 async function command(path,body){
  if(path==='/draw'){
   if(lastRequest===body.request_id)return {snapshot:structuredClone(s),version:s.version};
   if(body.expected_version!==s.version||!drawAllowed(s,true,true))throw error('INVALID_STATE');
   const n=Math.max(1,Math.min(6,Math.max(s.roster.male.length,s.roster.female.length)));
   const start=now()+500,pass=n>=2?1010+92*(n-1):0;
   held=Object.fromEntries(GENDERS.map(g=>[g,structuredClone(s.roster[g][Math.floor(Math.random()*s.roster[g].length)])]));
   s.round={id:crypto.randomUUID(),number:s.history.length+1,status:'pending',shuffleSeed:Math.floor(Math.random()*2147483648),shuffleAt:iso(start),faceDownAt:iso(start+2*pass+180+240+850),deckCounts:{male:s.roster.male.length,female:s.roster.female.length},male:{player:null,revealAt:null},female:{player:null,revealAt:null},confirmedAt:null};
   lastRequest=body.request_id;return commit();
  }
  const r=s.round;
  if(!r||r.id!==body.pair_id)throw error('INVALID_STATE');
  if(path==='/reveal'){
   if(r.status!=='pending'||now()<millis(r.faceDownAt))throw error('ROUND_NOT_READY');
   const targets=revealTargets(r,body.target,now());
   if(!targets.length)return {snapshot:structuredClone(s),version:s.version};
   const t=iso(now()+300);for(const g of targets)r[g]={player:held[g],revealAt:t};return commit();
  }
  if(path==='/confirm'){
   if(r.status==='confirmed')return {snapshot:structuredClone(s),version:s.version};
   if(!GENDERS.every(g=>r[g].player&&now()>=millis(r[g].revealAt)+FLIP_MS))throw error('ROUND_NOT_READY');
   r.status='confirmed';r.confirmedAt=iso(now());s.history.push({id:r.id,number:r.number,male:r.male.player,female:r.female.player,confirmedAt:r.confirmedAt});
   for(const g of GENDERS)s.roster[g]=s.roster[g].filter(p=>p.id!==r[g].player.id);
   held=null;
   if(!s.roster.male.length||!s.roster.female.length)s.eventStatus='completed';
   return commit();
  }
  throw error('INVALID_INPUT');
 }
 const report=()=>onConnection({configured:true,joined:true,hydrated:true,clockReady:true,host:true,connected:document.visibilityState==='visible'});
 const refresh=async()=>{emit();report();};
 const visibility=()=>{report();emit();};
 return {start(){document.addEventListener('visibilitychange',visibility);emit();report();},stop(){document.removeEventListener('visibilitychange',visibility);},now,refresh,command};
}
