// Pure timeline/contract helpers. Never selects a real participant.
export const FLIP_MS=1000;
export const GENDERS=['male','female'];
export function seededRandom(seed){
 let s=seed>>>0;
 return ()=>{s=(s+0x6D2B79F5)>>>0;let t=s;t=Math.imul(t^(t>>>15),t|1);t^=t+Math.imul(t^(t>>>7),t|61);return ((t^(t>>>14))>>>0)/4294967296;};
}
export const millis=value=>typeof value==='string'?Date.parse(value):NaN;
export function clockSample(sent,received,serverNow){const t=millis(serverNow);if(!Number.isFinite(t)||!Number.isFinite(sent)||!Number.isFinite(received)||received<sent)return null;return {rtt:received-sent,offset:t-(sent+received)/2};}
export function bestClock(samples){return samples.filter(Boolean).sort((a,b)=>a.rtt-b.rtt)[0]||null;}
export const logoIndex=round=>((round-1)%20)+1;
export function visiblePlayer(round,gender){
 const side=round?.[gender];if(!side?.revealAt||!side.player)return null;
 const fallback='assets/cards/'+gender+'/'+logoIndex(round.number)+'.webp';
 return side.player.avatarPath
  ? {...side.player,avatarUrl:null,avatarKind:'photo',avatarFallbackUrl:fallback}
  : {...side.player,avatarUrl:fallback,avatarKind:'emblem'};
}
function validPlayer(p){
 if(!p||typeof p.id!=='string'||typeof p.name!=='string')return false;
 if(p.avatarPath!==undefined&&p.avatarPath!==null&&
   (typeof p.avatarPath!=='string'||!/^participants\/[0-9a-f-]{36}\/avatar\.webp$/i.test(p.avatarPath)))return false;
 if(p.avatarScale!==undefined&&(!Number.isFinite(p.avatarScale)||p.avatarScale<1||p.avatarScale>3))return false;
 for(const key of ['avatarOffsetX','avatarOffsetY'])if(p[key]!==undefined&&(!Number.isFinite(p[key])||p[key]<-50||p[key]>50))return false;
 if(p.avatarPath===null&&((p.avatarScale!==undefined&&p.avatarScale!==1)||(p.avatarOffsetX!==undefined&&p.avatarOffsetX!==0)||(p.avatarOffsetY!==undefined&&p.avatarOffsetY!==0)))return false;
 return true;
}
const hasAvatarFields=p=>['avatarPath','avatarScale','avatarOffsetX','avatarOffsetY'].some(key=>p?.[key]!==undefined);
export function validSnapshot(s){
 if(!s||!Number.isSafeInteger(s.version)||s.version<0||!['draft','active','completed'].includes(s.eventStatus)||!Array.isArray(s.history))return false;
 for(const g of GENDERS){if(!Array.isArray(s.roster?.[g])||!s.roster[g].every(p=>validPlayer(p)&&!hasAvatarFields(p))||!Number.isSafeInteger(s.totals?.[g])||s.totals[g]<s.roster[g].length)return false;}
 if(!s.history.every(p=>Number.isSafeInteger(p.number)&&p.number>0&&GENDERS.every(g=>validPlayer(p[g])&&!hasAvatarFields(p[g]))))return false;
 if(s.eventStatus==='draft'&&(s.round!==null||s.history.length||GENDERS.some(g=>s.roster[g].length||s.totals[g])))return false;
 if(s.round===null)return true;
 const r=s.round;
 if(!r||typeof r.id!=='string'||!Number.isSafeInteger(r.number)||r.number<1||!['pending','confirmed'].includes(r.status)||!Number.isInteger(r.shuffleSeed)||!Number.isFinite(millis(r.shuffleAt))||!Number.isFinite(millis(r.faceDownAt))||millis(r.faceDownAt)<millis(r.shuffleAt))return false;
 for(const g of GENDERS){const side=r[g];if(!side||!Number.isSafeInteger(r.deckCounts?.[g])||r.deckCounts[g]<1)return false;
 if(side.revealAt===null){if(side.player!==null)return false;}else if(!Number.isFinite(millis(side.revealAt))||millis(side.revealAt)<millis(r.faceDownAt)||!validPlayer(side.player))return false;}
 return r.status==='pending'?r.confirmedAt===null:GENDERS.every(g=>r[g].player)&&Number.isFinite(millis(r.confirmedAt))&&millis(r.confirmedAt)>=Math.max(...GENDERS.map(g=>millis(r[g].revealAt)))+FLIP_MS;
}
export function reduceSnapshot(current,incoming){
 if(!validSnapshot(incoming))return {state:current,accepted:false,invalid:true,gap:false};
 if(current&&incoming.version<=current.version)return {state:current,accepted:false,invalid:false,gap:false};
 return {state:incoming,accepted:true,invalid:false,gap:!!current&&incoming.version>current.version+1};
}
export function timeline(round,now){
 if(!round)return {phase:'idle',sides:['hidden','hidden'],confirmAt:null};
 const start=millis(round.shuffleAt),face=millis(round.faceDownAt);
 if(now<start)return {phase:'scheduled',sides:['hidden','hidden'],confirmAt:null};
 if(now<face)return {phase:'shuffling',sides:['hidden','hidden'],confirmAt:null};
 const sides=GENDERS.map(g=>{const t=millis(round[g].revealAt);return !Number.isFinite(t)||now<t?'hidden':now<t+FLIP_MS?'revealing':'revealed';});
 const confirmAt=GENDERS.every(g=>round[g].revealAt)?Math.max(...GENDERS.map(g=>millis(round[g].revealAt)))+FLIP_MS:null;
 return {phase:round.status==='confirmed'&&sides.every(s=>s==='revealed')?'confirmed':sides.every(s=>s==='revealed')?'awaiting-confirm':sides.includes('revealing')?'revealing':'face-down',sides,confirmAt};
}
export function nextBoundary(round,now){
 if(!round)return null;
 const times=[millis(round.shuffleAt),millis(round.faceDownAt),...GENDERS.flatMap(g=>{const t=millis(round[g].revealAt);return [t,t+FLIP_MS];})].filter(t=>Number.isFinite(t)&&t>now);
 return times.length?Math.min(...times):null;
}
export function drawAllowed(snapshot,authorized,connected,busy=false){return !!(snapshot&&authorized&&connected&&!busy&&snapshot.eventStatus==='active'&&snapshot.round?.status!=='pending'&&snapshot.roster.male.length&&snapshot.roster.female.length);}
export function revealTargets(round,target,now,inflight=new Set()){
 if(!round||round.status!=='pending'||now<millis(round.faceDownAt))return [];
 return GENDERS.filter(g=>(target==='both'||g===target)&&!round[g].revealAt&&!inflight.has(g));
}
