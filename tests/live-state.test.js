import test from 'node:test';
import assert from 'node:assert/strict';
import {seededRandom,clockSample,bestClock,logoIndex,visiblePlayer,validSnapshot,reduceSnapshot,timeline,nextBoundary,drawAllowed,revealTargets} from '../services/live-state.js';

const iso=t=>new Date(t).toISOString(), player=(g,i)=>({id:g+i,name:g+' '+i});
const snapshot=(version=1,round=null,status='active')=>({version,eventStatus:status,roster:{male:[player('male',1),player('male',2)],female:[player('female',1),player('female',2)]},totals:{male:2,female:2},history:[],round});
const round=()=>({id:'round-1',number:1,status:'pending',shuffleSeed:123,shuffleAt:iso(1000),faceDownAt:iso(3000),deckCounts:{male:2,female:2},male:{player:null,revealAt:null},female:{player:null,revealAt:null},confirmedAt:null});
test('visual PRNG deterministic and bounded',()=>{const a=seededRandom(42),b=seededRandom(42),c=seededRandom(43);const x=Array.from({length:100},a);assert.deepEqual(x,Array.from({length:100},b));assert.ok(x.every(n=>n>=0&&n<1));assert.notDeepEqual(x,Array.from({length:100},c));});
test('clock midpoint and lowest RTT',()=>{const a=clockSample(100,300,iso(1200)),b=clockSample(100,120,iso(1100));assert.equal(a.offset,1000);assert.equal(bestClock([a,b,null]),b);assert.equal(clockSample(10,5,iso(20)),null);});
test('snapshot rejects stale and duplicate versions, detects gaps',()=>{const s=snapshot(4);assert.equal(reduceSnapshot(s,snapshot(3)).accepted,false);assert.equal(reduceSnapshot(s,snapshot(4)).accepted,false);assert.equal(reduceSnapshot(s,snapshot(5)).gap,false);assert.equal(reduceSnapshot(s,snapshot(8)).gap,true);});
test('hidden identity cannot pass contract',()=>{const r=round();assert.equal(validSnapshot(snapshot(1,r)),true);r.female.player=player('female',1);assert.equal(validSnapshot(snapshot(1,r)),false);assert.equal(visiblePlayer(r,'female'),null);});
test('canonical shuffle boundaries and no automatic reveal',()=>{const r=round();assert.equal(timeline(r,999).phase,'scheduled');assert.equal(timeline(r,1000).phase,'shuffling');assert.equal(timeline(r,3000).phase,'face-down');assert.deepEqual(timeline(r,999999).sides,['hidden','hidden']);assert.equal(nextBoundary(r,1000),3000);});
test('female first and independent reveal times',()=>{const r=round();r.female={player:player('female',1),revealAt:iso(3500)};assert.deepEqual(timeline(r,3499).sides,['hidden','hidden']);assert.deepEqual(timeline(r,3500).sides,['hidden','revealing']);assert.deepEqual(timeline(r,4500).sides,['hidden','revealed']);assert.equal(timeline(r,4500).confirmAt,null);r.male={player:player('male',1),revealAt:iso(5000)};assert.equal(timeline(r,5999).phase,'revealing');assert.equal(timeline(r,6000).phase,'awaiting-confirm');assert.equal(timeline(r,6000).confirmAt,6000);});
test('both reveal same tick and confirmation only after server acknowledgement',()=>{const r=round();for(const g of ['male','female'])r[g]={player:player(g,1),revealAt:iso(4000)};assert.deepEqual(timeline(r,4000).sides,['revealing','revealing']);assert.equal(timeline(r,5000).phase,'awaiting-confirm');r.status='confirmed';r.confirmedAt=iso(5000);assert.equal(validSnapshot(snapshot(1,r)),true);assert.equal(timeline(r,5000).phase,'confirmed');});
test('role and draw guards',()=>{const s=snapshot();assert.equal(drawAllowed(s,true,true),true);assert.equal(drawAllowed(s,false,true),false);assert.equal(drawAllowed(s,true,false),false);assert.equal(drawAllowed(s,true,true,true),false);s.round=round();assert.equal(drawAllowed(s,true,true),false);s.round=null;s.roster.female=[];assert.equal(drawAllowed(s,true,true),false);});
test('ignore repeated reveal and allow other side while first in flight',()=>{const r=round();assert.deepEqual(revealTargets(r,'both',2999),[]);assert.deepEqual(revealTargets(r,'both',3000),['male','female']);assert.deepEqual(revealTargets(r,'both',3000,new Set(['female'])),['male']);r.male={player:player('male',1),revealAt:iso(3300)};assert.deepEqual(revealTargets(r,'male',3500),[]);assert.deepEqual(revealTargets(r,'both',3500),['female']);});
test('logo sequence persists by round rather than local history',()=>{assert.equal(logoIndex(1),1);assert.equal(logoIndex(20),20);assert.equal(logoIndex(21),1);const r=round();r.number=21;r.male={player:player('male',1),revealAt:iso(4000)};assert.equal(visiblePlayer(r,'male').avatarUrl,'assets/cards/male/1.webp');});
test('draft has no public participant identities',()=>{const s={version:3,eventStatus:'draft',roster:{male:[],female:[]},totals:{male:0,female:0},history:[],round:null};assert.equal(validSnapshot(s),true);s.roster.male.push(player('male',1));s.totals.male=1;assert.equal(validSnapshot(s),false);});

test('revealed real avatar carries per-player crop metadata and repository fallback',()=>{
 const r=round(),id='00000000-0000-4000-8000-000000000001';
 r.male={player:{...player('male',1),avatarPath:'participants/'+id+'/avatar.webp',avatarScale:1.35,avatarOffsetX:-10,avatarOffsetY:8},revealAt:iso(4000)};
 assert.equal(validSnapshot(snapshot(1,r)),true);
 const shown=visiblePlayer(r,'male');
 assert.equal(shown.avatarKind,'photo');
 assert.equal(shown.avatarUrl,null);
 assert.equal(shown.avatarFallbackUrl,'assets/cards/male/1.webp');
 assert.equal(shown.avatarScale,1.35);
 assert.equal(shown.avatarOffsetX,-10);
 r.female={player:player('female',1),revealAt:iso(4000)};
 assert.equal(visiblePlayer(r,'female').avatarKind,'emblem');
});
test('invalid revealed avatar path and crop metadata are rejected',()=>{
 const r=round();
 r.male={player:{...player('male',1),avatarPath:'participants/not-a-uuid/avatar.webp',avatarScale:4},revealAt:iso(4000)};
 assert.equal(validSnapshot(snapshot(1,r)),false);
});

test('public roster and history never carry unrevealed avatar metadata',()=>{
 const s=snapshot();s.roster.male[0].avatarPath='participants/00000000-0000-4000-8000-000000000001/avatar.webp';
 assert.equal(validSnapshot(s),false);
});
