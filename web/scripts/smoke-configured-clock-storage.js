'use strict';
// Actual clock, paired SaveDB writer and physical source tokens, with synthetic
// local IDB documents only. No ordinary network or provider participates.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {pages}=require('./lib-referee-rehearsal-storage');
const campaign='tmc_clock_boundary',rootTimeline='tml_clock_month_origin',slots=['autosave','slot_0'];
const allow=()=>true,plain=r=>structuredClone(r);
function native(tab,state){
 const c=tab.c;
 c.GM=plain(state?.GM||{turn:1,running:true,_tmTurnTiming:'daily',sid:'synthetic-office-calendar',
   _campaignId:campaign,_timelineId:rootTimeline,summary:'原本位日序。'.repeat(16000)});
 c.P=plain(state?.P||{time:{daysPerTurn:30},conf:{}});
 for(const f of ['tm-sim-time.js','tm-clock.js'])
   vm.runInContext(fs.readFileSync(path.join(__dirname,'..',f),'utf8'),c,{filename:f});
 const clock=c.TM.Clock;
 clock.enable(c.GM);
 return {c,api:tab.api,g:c.GM,clock,turn:()=>c.GM.turn,day:()=>c.TM.SimTime.now(c.GM),
   state:()=>plain({GM:c.GM,P:c.P}),window:()=>clock.captureInferenceWindow(c.GM),
   async step(to){while(c.TM.SimTime.now(c.GM)<to)assert((await clock.stepDay(c.GM)).ok);}};
}
const meta=w=>({type:'auto',turn:w.turn(),campaignId:w.g._campaignId,timelineId:w.g._timelineId});
const saved=async api=>Promise.all(slots.map(id=>api.load(id)));
async function pair(w,id,opt={}){
 let committed;
 const state=w.state(), result=await w.api.saveManyAtomic(slots.map(id=>({id,gameState:state,meta:meta(w)})),
   {transactionId:id,writeGuard:allow,...opt,onCommitted:r=>{committed=r;}});
 return {result,committed};
}
function expectation(w,win,parent,source){
 return {campaignId:w.g._campaignId,timelineId:w.g._timelineId,turn:w.turn(),archiveParent:parent,
   archiveSource:source,clockWindow:win};
}
async function prepare(w,win,token,id,state=w.state()){
 const click={snapshotId:id,turn:w.turn(),commitState:'committed'};
 state._preEndturn=click;
 return w.api.save('pre_endturn',state,{...meta(w),...click,type:'pre_endturn'},
   {writeGuard:allow,configuredFence:{token}});
}
async function initial(useGzip=false){
 const shared=pages({archiveDigest:true,compression:useGzip});
 const a=shared.tab();await a.api.open();
 const w=native(a);
 await w.step(30);
 assert.deepEqual([w.turn(),w.day(),w.g.clock.monthlySeq,w.g.clock.inferenceSeq],[2,30,1,0]);
 // The existing native ordinary inference provides the first actual same-month pair.
 // Go one additional day and seal it without artificially moving the month.
 await w.step(31);const opened=w.window();assert(opened);
 assert(w.clock.stageInferenceCompletion(w.g,opened));
 const {result,committed}=await pair(w,'turn-fixture-first',{clockWindow:opened});
 assert.equal(result,true);assert(committed?.configuredClockSource,'a normal native clock pair must issue a physical predecessor witness');
 const first=await saved(a.api);
 assert.deepEqual(first.map(r=>r.gameState.GM.clock.inferenceSeq),[1,1]);
 assert.equal(first[0].gameState.GM._tmTime.currentDay,31);
 return {shared,w,first,source:committed.configuredClockSource};
}
async function original(useGzip){
 const {shared,w,first,source}=await initial(useGzip);
 await w.step(34);const window=w.window();assert(window);
 const token=await w.api.captureConfiguredTurnFence(expectation(w,window,rootTimeline,source));
 assert(token);assert(await prepare(w,window,token,'clock-original'));
 assert(w.clock.stageInferenceCompletion(w.g,window));
 const durable=await pair(w,'turn-fixture-clock-same',{clockWindow:window,configuredFence:{token,click:'clock-original'}});
 assert(durable.result);assert(durable.committed.configuredClockSource);
 const rows=await saved(w.api);
 assert.deepEqual(rows[0].gameState,rows[1].gameState);
 assert.deepEqual([rows[0].turn,rows[0].gameState.GM._tmTime.currentDay,rows[0].gameState.GM.clock.lastInferenceDay,rows[0].gameState.GM.clock.inferenceSeq],[2,34,34,2]);
 assert.notEqual(rows[0].archiveWriteVersion,first[0].archiveWriteVersion);
 const pre=await w.api.load('pre_endturn');
 assert.deepEqual([pre.turn,pre.snapshotId,pre.gameState.GM._tmTime.currentDay,pre.gameState.GM.clock.lastInferenceDay,pre.gameState.GM.clock.inferenceSeq],
   [2,'clock-original',34,31,1]);
 const reopening=shared.tab();await reopening.api.open();
 const loaded=await reopening.api.load('slot_0'),parent=reopening.api.configuredSourceFromRecord(loaded);
 const fork=native(reopening,loaded.gameState);
 fork.g._timelineId='tml_clock_month_reopened';
 await fork.step(36);const next=fork.window();
 const later=await reopening.api.captureConfiguredTurnFence(expectation(fork,next,rootTimeline,parent));
 assert(later);assert(await prepare(fork,next,later,'clock-reopened'));
 assert(fork.clock.stageInferenceCompletion(fork.g,next));
 const changed=await pair(fork,'turn-fixture-clock-reopened',{clockWindow:next,configuredFence:{token:later,click:'clock-reopened'}});
 assert(changed.result&&changed.committed.configuredClockSource);
 await fork.step(37);const newest=fork.window();
 assert.equal(await reopening.api.captureConfiguredTurnFence(expectation(fork,newest,rootTimeline,parent)),null,
   'the old parent witness does not authorise overwriting the newly committed child');
 const own=await reopening.api.captureConfiguredTurnFence(expectation(fork,newest,fork.g._timelineId,changed.committed.configuredClockSource));
 assert(own,'a genuine terminal pair advances the exact same-date-frame owner');
 assert.deepEqual((await saved(reopening.api)).map(r=>[r.turn,r.gameState.GM.clock.inferenceSeq]),[[2,3],[2,3]]);
 console.log('PASS native same-month paired clock writes, original checkpoint, exact reopen and own-source advance',useGzip?'gzip':'plain');
}
async function stale(checkpointOnly){
 const {shared,w,source}=await initial();
 const tab=shared.tab();await tab.api.open();
 const record=await tab.api.load('slot_0'),peer=native(tab,record.gameState);
 const peerSource=tab.api.configuredSourceFromRecord(record);
 await w.step(33);
 const old=w.window(),selected=await w.api.captureConfiguredTurnFence(expectation(w,old,rootTimeline,source));
 assert(selected);assert(await prepare(w,old,selected,'clock-loser'));
 await peer.step(35);
 const replacement=peer.window(),chosen=await peer.api.captureConfiguredTurnFence(expectation(peer,replacement,rootTimeline,peerSource));
 assert(chosen);assert(await prepare(peer,replacement,chosen,'clock-winner'));
 if(!checkpointOnly){
   assert(peer.clock.stageInferenceCompletion(peer.g,replacement));
   assert((await pair(peer,'turn-fixture-clock-winner',{clockWindow:replacement,configuredFence:{token:chosen,click:'clock-winner'}})).result);
 }
 const winner=await saved(peer.api),pre=await peer.api.load('pre_endturn');
 assert(w.clock.stageInferenceCompletion(w.g,old));
 try{
   await pair(w,'turn-fixture-clock-loser',{clockWindow:old,configuredFence:{token:selected,click:'clock-loser'}});
   assert.fail('stale native twin writer must stop');
 }catch(e){
   assert.equal(w.api.turnWriteFailure(e,allow)?.reason,checkpointOnly?'configured-recovery-advanced':'configured-archive-advanced');
 }
 assert.deepEqual(await saved(peer.api),winner);
 assert.deepEqual(await peer.api.load('pre_endturn'),pre);
 console.log('PASS genuine same-turn CAS protects '+(checkpointOnly?'the newer original checkpoint':'another document’s committed twin pair'));
}
async function stalePrepare(){
 const {shared,w,source}=await initial();
 const tab=shared.tab();await tab.api.open();
 const record=await tab.api.load('slot_0'),peer=native(tab,record.gameState);
 await w.step(33);await peer.step(36);
 const old=w.window(),selected=await w.api.captureConfiguredTurnFence(expectation(w,old,rootTimeline,source));
 const replacement=peer.window(),chosen=await peer.api.captureConfiguredTurnFence(
   expectation(peer,replacement,rootTimeline,tab.api.configuredSourceFromRecord(record)));
 assert(selected&&chosen);
 assert(await prepare(peer,replacement,chosen,'clock-pre-winner'));assert(peer.clock.stageInferenceCompletion(peer.g,replacement));
 assert((await pair(peer,'turn-fixture-clock-pre-winner',{clockWindow:replacement,configuredFence:{token:chosen,click:'clock-pre-winner'}})).result);
 const output=await saved(peer.api), point=await peer.api.load('pre_endturn');
 await assert.rejects(prepare(w,old,selected,'clock-pre-loser'),e=>
   w.api.turnWriteFailure(e,allow)?.reason==='configured-archive-advanced');
 assert.deepEqual(await saved(peer.api),output);assert.deepEqual(await peer.api.load('pre_endturn'),point);
 console.log('PASS another same-turn commit blocks the original recovery-point transaction before any model call');
}
async function divergentArchive(){
 const {w}=await initial(true),left=w.state(),right=w.state();
 right.GM.summary='合法同一期但不是同一个原案';
 assert(await w.api.saveManyAtomic([{id:'slot_0',gameState:left,meta:meta(w)},{id:'autosave',gameState:right,meta:meta(w)}]));
 const one=await w.api.load('slot_0'),two=await w.api.load('autosave');
 assert(one.archiveWriteVersion);assert.equal(one.archiveWriteVersion,two.archiveWriteVersion);
 await w.step(33);
 assert.equal(await w.api.captureConfiguredTurnFence(expectation(w,w.window(),rootTimeline,w.api.configuredSourceFromRecord(one))),null);
 console.log('PASS a shared physical write generation alone does not turn disagreeing same-month slots into a predecessor');
}
async function invalid(){
 const {w,source}=await initial();
 await w.step(32);const win=w.window(),before=await saved(w.api);
 assert.equal(await w.api.captureConfiguredTurnFence(expectation(w,win,rootTimeline,null)),null,'no local witness, no fresh implicit adoption');
 const fence=await w.api.captureConfiguredTurnFence(expectation(w,win,rootTimeline,source));assert(fence);
 const unsupported=w.state();unsupported.GM._tmTime.currentDay++;
 await assert.rejects(prepare(w,win,fence,'clock-invalid-pre',unsupported),/日窗|原日钟/);
 assert.equal(await w.api.load('pre_endturn'),null);
 assert(await prepare(w,win,fence,'clock-valid-pre'));
 const result={clockWindow:win,configuredFence:{token:fence,click:'clock-valid-pre'}};
 await assert.rejects(pair(w,'turn-fixture-clock-invalid',result),/日窗|原日钟/,'must actually stage the native completion');
 assert(w.clock.stageInferenceCompletion(w.g,win));
 const advanced=w.state();advanced.GM.turn++;
 await assert.rejects(w.api.saveManyAtomic(slots.map(id=>({id,gameState:advanced,meta:{...meta(w),turn:w.turn()+1}})),
  {...result,transactionId:'turn-fixture-clock-plus-one',writeGuard:allow}),/档|原日钟/);
 assert.deepEqual(await saved(w.api),before);
 console.log('PASS no unproved pairing, wrong native day, unstaged completion or invented turn');
}
(async()=>{const selected=process.argv[2];if(!selected||selected==='original')await original(false);
 if(!selected){await original(true);await stale(true);await stale(false);await stalePrepare();await divergentArchive();await invalid();}
})().catch(e=>{console.error(e.stack);process.exitCode=1;});
