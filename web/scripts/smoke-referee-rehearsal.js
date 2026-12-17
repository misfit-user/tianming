'use strict';
const assert=require('node:assert/strict');
const {setup}=require('./smoke-referee-intake');
const {isolatedArchive,cancelled,startupProfile,ordinaryHandoffs,staleTicketOnShelfWait,stopBeforeOpening,restoredLate,committedLateRecord,accountingFeedback,partialRound,nonSovereign,classSettlement,softEndings,caseReviewDeadline,caseReviewDeadlineRollback,caseReviewDeadlineCapacity,unresolvedOriginal,unresolvedWithoutEnrollmentProof,unresolvedIntegrity,draftAndCustody,previewFailureNotStop}=require('./lib-referee-rehearsal-storage');
const {scripted}=require('./verify-referee-turn-official');
const {main:budgetRuling}=require('./lib-referee-budget-ruling');
const sid='sc-tang840-840';
function world(){
  const c=setup(),g=c.GM,R=c.TM.Referee;
  c.__tmRefereeOfflineShelf='a'.repeat(32);
  c.location={protocol:'http:',hostname:'tm-referee-'+c.__tmRefereeOfflineShelf+'.localhost',port:'8243'};
  for(const f of ['tm-referee-rehearsal-storage.js','tm-endturn-mode-contract.js','tm-endturn-apply.js','tm-referee-turn.js','tm-referee-rehearsal.js'])c.load(f);
  c.P.ai={key:'',secondary:{key:''}};
  g.running=false;g.sid=sid;g.turn=1;g._campaignId='test-campaign';g._timelineId='test-timeline';
  const ruler={id:'rehearsal-ruler',name:'演练君主',factionId:'fa',faction:'甲国',alive:true,isPlayer:true,role:'headOfState'};
  g.chars.push(ruler);c.fa.leaderId=ruler.id;c.fa.leader=ruler.name;g.playerCharacterId=ruler.id;
  c.TM.Seat={of:()=>({isPlayer:true,ruler:true,channels:{pi:{open:true,level:'full'}},character:ruler,faction:{id:'fa'}})};
  c.TM.SimTime={read:()=>({pending:{fromTurn:c.GM.turn,kind:'turn',fromDay:0,toDay:30}})};
  let list=[], wire=0;
  c.callAIConversation=async()=>{wire++;throw Error('offline rehearsal may not use an old transport');};
  c.TM_SaveDB={async isolationShelf(identity){return !list.length||!!identity&&list.every(r=>r.campaignId===identity.campaignId&&r.timelineId===identity.timelineId);},assertWritable(){}};
  return {c,g,R,B:R.Rehearsal,records:rows=>{list=rows;},wire:()=>wire};
}
async function grant(a,factory){
  const {c,g,B}=a;
  assert.equal(B.isWorld(),false);
  assert.equal((await B.stage(sid,factory)).ok,true);
  const t=await B.begin(sid);
  assert(t);
  assert.equal(await B.begin(sid),null);
  assert(B.expect(t));c._tmStartRequestEpoch=1;
  c.GM={...g,running:true,_isFreshNewGame:true,_campaignId:'new-campaign',_timelineId:'new-timeline'};
  B.constructed(sid,1,c.GM);
  assert(await B.bind(t));assert(!await B.bind(t));
  assert(B.isWorld());assert(B.state().ready);
}
async function isolation(){
  const a=world(),{c,B,R}=a;
  const factory=()=>async()=>{throw Error('not executed by preflight');};
  c.location.hostname='misfit-user.github.io';assert.equal((await B.stage(sid,factory)).ok,false);
  c.location.hostname='127.0.0.1';assert.equal((await B.stage(sid,factory)).ok,false);
  c.location.hostname='tm-referee-'+c.__tmRefereeOfflineShelf+'.localhost';c.tianming={isDesktop:true};assert.equal((await B.stage(sid,factory)).ok,false);
  delete c.tianming;c.P.ai.secondary.key='old';assert.equal((await B.stage(sid,factory)).ok,false);c.P.ai.secondary.key='';
  assert.equal((await B.stage('third-party-made-volume',factory)).ok,false);
  a.records([{id:'autosave'}]);assert.equal((await B.stage(sid,factory)).ok,false);
  a.records([]);assert((await B.stage(sid,factory)).ok);
  a.records([{id:'slot_0'}]);assert.equal(await B.begin(sid),null,'check actual shelf again at click');
  a.records([]);const tt=await B.begin(sid);assert(tt);
  c.GM={...a.g,running:true,_isFreshNewGame:false};assert(!await B.bind(tt),'loaded save is never the new rehearsal');
  assert.equal((await R.Turn.startOffline(null,{model(){},valid:()=>true})).state,'blocked');
  assert.equal(a.wire(),0);
}
async function cancelBeforeBind(){
  const factory=()=>()=>{};
  for(const phase of ['stage','begin','claim','started','bind']){
    const {c,g,B}=world();
    let resolve, waiting;
    const pause=()=>new Promise(r=>{resolve=r;});
    if(phase==='stage'){
      c.TM_SaveDB.isolationShelf=pause;waiting=B.stage(sid,factory);
    }else{
      assert((await B.stage(sid,factory)).ok);
      if(phase==='begin'){
        c.TM_SaveDB.isolationShelf=pause;waiting=B.begin(sid);
      }else{
        const token=await B.begin(sid);
        assert(token);if(phase!=='claim')assert(B.expect(token));
        c._tmStartRequestEpoch=1;
        c.GM={...g,running:true,_isFreshNewGame:true,_campaignId:'other',_timelineId:'first-open'};
        if(phase==='bind'){
          B.constructed(sid,1,c.GM);
          c.TM_SaveDB.isolationShelf=pause;waiting=B.bind(token);
        }else waiting=()=>{
          B.constructed(sid,1,c.GM);
          return B.bind(token);
        };
      }
    }
    B.retire();resolve?.(true);
    const res=await (typeof waiting==='function'?waiting():waiting);
    assert.equal(!!(res?.ok??res),false,phase);
    assert(!B.offered(sid));assert(!B.request().ready);
    assert.equal(B.isWorld(),phase==='bind');
  }
}
function appointmentPreflight(){
  // 合成官簿只测试原权限读口；不代表任何官卷自带这条人事授权。
  const {c,g,R}=world(),check=R.Pending.appointmentPreflight;
  g.playerInfo={characterId:g.playerCharacterId,factionId:'fa'};
  const pure=expected=>{
    const snapshot=JSON.stringify([c.GM,c.P]);
    assert.equal(check(g),expected);
    assert.equal(JSON.stringify([c.GM,c.P]),snapshot,'preflight neither records nor appoints');
  };
  pure('no-proven-authority'); // 实在位也不等于有明授原任职。
  const post=c.fa.officeTree[0].positions[0],vacancy=c.fa.officeTree[0].positions[1];
  delete post.holderId;delete post.holder;
  post.actualHolders=[{characterId:g.playerCharacterId,appointmentId:'fixture:original-tenure'}];
  pure('scope-and-vacancy');
  const other=structuredClone(post);
  other.id='fixture-second-office';other.name='合成兼任';other.actualHolders[0].appointmentId='fixture:second-tenure';
  c.fa.officeTree[0].positions.push(other);
  pure('ambiguous-authority');
  other.actualHolders[0].enabled=false;pure('scope-and-vacancy');
  delete other.actualHolders[0].enabled;
  other.id=post.id;pure('no-proven-authority');
  assert.equal(c.fa.officeTree[0].positions.pop(),other);
  delete post.actualHolders[0].appointmentId;pure('no-proven-authority');
  post.actualHolders[0].appointmentId='fixture:original-tenure';
  const holder=post.actualHolders[0],player=g.chars.find(ch=>ch.id===g.playerCharacterId);
  for(const row of [post,holder]){
    for(const [key,value] of [['appointedTurn',g.turn+1],['appointedTurn','unknown'],['expiresTurn',g.turn],['expiresTurn','unknown']]){
      row[key]=value;pure('no-proven-authority');delete row[key];
    }
  }
  post.appointedTurn=g.turn+1;holder.appointedTurn=g.turn;pure('no-proven-authority');
  delete post.appointedTurn;delete holder.appointedTurn;
  for(const [key,value] of [['hidden',true],['private',true],['disabled',true],['enabled',false],['status','revoked']]){
    holder[key]=value;pure('no-proven-authority');delete holder[key];
  }
  for(const status of ['retired','captured']){
    for(const key of ['status','_status']){player[key]=status;pure('unverified');delete player[key];}
  }
  player.missing=true;pure('unverified');delete player.missing;
  pure('scope-and-vacancy');
  post.authorityScope={positionIds:['a-different-seat']};pure('no-proven-vacancy');delete post.authorityScope;
  post.powers.appointment=false;pure('no-proven-authority');post.powers.appointment=true;
  c.fa.officeTree[0].enabled=false;pure('no-proven-authority');delete c.fa.officeTree[0].enabled;
  post.expiresTurn=g.turn;pure('no-proven-authority');delete post.expiresTurn;
  for(const [field,val] of [['disabled',true],['status','disabled'],['status','destroyed'],['expiresTurn',g.turn],['expiresTurn',String(g.turn+1)]]){
    for(const ref of [c.fa.officeTree[0],post]){
      ref[field]=val;pure('no-proven-authority');delete ref[field];
    }
  }
  const from=c.fa.officeTree[0], targetDept={id:'target-dept',name:'另署',positions:[vacancy]};
  from.positions.pop();c.fa.officeTree.push(targetDept);
  post.authorityScope={departmentIds:[targetDept.id]};
  pure('scope-and-vacancy');
  for(const ref of [targetDept,vacancy]){
    ref.disabled=true;pure('no-proven-vacancy');delete ref.disabled;
    ref.status='destroyed';pure('no-proven-vacancy');delete ref.status;
    ref.expiresTurn=g.turn;pure('no-proven-vacancy');delete ref.expiresTurn;
  }
  c.fa.officeTree.pop();from.positions.push(vacancy);delete post.authorityScope;
  vacancy.private=true;pure('no-proven-vacancy');delete vacancy.private;
  vacancy.treasuryBinding={role:'custodian',accountRefs:['region:甲州']};pure('no-proven-vacancy');delete vacancy.treasuryBinding;
  vacancy.vacantByRule=true;pure('no-proven-vacancy');delete vacancy.vacantByRule;
  c.fb.officeTree[0].positions.push({...vacancy});pure('no-proven-vacancy');c.fb.officeTree[0].positions.pop();
  c.GM={...g};assert.equal(check(g),'unverified');c.GM=g;
  g.nativeWorld={revokedAuthorityCharacters:[g.playerCharacterId]};pure('unverified');
}
async function draftPreparation(){
  const a=world(),{c,R,B}=a;
  let factories=0;
  await grant(a,()=>{factories++;return ()=>{};});
  const g=c.GM,marker='synthetic uninterpreted draft body';
  const fields={'edict-pol':{value:marker},'xinglu-prv':{value:marker}};
  c._$=id=>fields[id];
  c.TMPhase8FormalBridge={getEdictDraftSnapshot:()=>({political:marker,xingluPub:marker})};
  c._tmNewUiEdictBridge={exportForSave:()=>({'edict-eco':marker,'xinglu-pub':marker})};
  c._tmNewUiLetterBridge={exportForSave:()=>({fixtureRecipient:marker})};
  c._tmNewUiMemorialBridge={exportForSave:()=>({fixtureReply:marker})};
  g._savedTyrantSelected=[{intent:marker}];
  g._personDrafts={unrelatedViewer:{letters:{x:marker}}};
  const before=JSON.stringify(g),blocked=B.request();
  assert.equal(blocked.ready,false);assert.equal(blocked.ticket,undefined);
  assert.deepEqual([...blocked.draftKinds],['order','conduct','letter','reply','activity']);
  assert.doesNotMatch(JSON.stringify(blocked),/synthetic|fixtureRecipient|fixtureReply/);
  assert.equal(JSON.stringify(g),before);assert.equal(factories,0);assert.equal(a.wire(),0);
  delete c.TMPhase8FormalBridge;delete c._tmNewUiEdictBridge;delete c._tmNewUiLetterBridge;
  delete c._tmNewUiMemorialBridge;delete g._savedTyrantSelected;delete fields['edict-pol'];delete fields['xinglu-prv'];
  g._savedEdictDrafts={unexpectedOldForm:marker};
  assert.deepEqual([...B.request().draftKinds],['other'],'unknown older draft blocks without a guessed channel');
  delete g._savedEdictDrafts;
  c._tmNewUiEdictBridge={exportForSave(){throw Error(marker);}};
  const unknown=B.request();assert(!unknown.ready);assert.equal(unknown.draftKinds,undefined);
  assert.doesNotMatch(unknown.reason,/synthetic/);
  delete c._tmNewUiEdictBridge;
  assert(B.request().ready,'after original editors are resolved, a new request can be confirmed');
  assert.equal(factories,0);
  g._memorialDrafts={fixtureReply:marker};B.retire();
  assert.equal(B.request().draftKinds,undefined);
  assert.equal(R.Turn.readiness(g,c.P,true).draftKinds,undefined,'unbranded/stale viewers get no draft types');
}
async function originalPort(){
  const a=world(),{c,R,B}=a;
  let factoryCalls=0;
  await grant(a,()=>{factoryCalls++;return scripted(c,{}).judge;});
  const g=c.GM,turn=g.turn;
  let txn,commits=0;
  c._tmEndTurnTransactionCurrent=t=>t===txn;
  c._endTurnInternal=async({refereeTrial,onCommitted})=>{
    const grant=R.Turn.claim(refereeTrial);
    txn={gmRef:g,pRef:c.P,turn:g.turn,refereeTrial:true};
    const ctx={input:{edicts:{},edictActions:{}},results:{},meta:{transaction:txn}};
    grant.txn=txn;R.Turn.bind(ctx,grant);
    await R.Turn.run(ctx);
    assert.equal(R.Turn.mainResult(ctx).referee.shizhengji,R.PublicHistory.text);
    g.turn++;R.Turn.assertCommit(ctx);txn.committed=true;onCommitted();
  };
  assert.equal((await R.Turn.start()).state,'blocked');
  const before=JSON.stringify(g);
  const pick=B.request();
  assert(pick.ready&&pick.ticket);assert.equal(pick.appointment,'no-proven-authority');assert.equal(JSON.stringify(g),before);assert.equal(factoryCalls,0);
  g._savedEdictDrafts={xinglu:'保留此稿'};
  assert.equal((await B.run(pick.ticket)).state,'blocked');assert.equal(g._savedEdictDrafts.xinglu,'保留此稿');
  delete g._savedEdictDrafts;
  const next=B.request();
  assert.equal((await B.run(next.ticket,{onCommitted:t=>{assert.equal(t,turn+1);commits++;}})).state,'committed');
  assert.equal((await B.run(next.ticket)).state,'blocked');
  assert.equal(commits,1);assert.equal(factoryCalls,1);assert.equal(a.wire(),0);
  const persisted=JSON.stringify(g);assert.doesNotMatch(persisted,/Rehearsal|tmRehearsal|factory|fixture-no-network/);
  const stale=B.request();
  c.GM=JSON.parse(persisted);c._tmLoadGen=1;B.changed();
  assert.equal(B.isWorld(),false);assert.equal((await B.run(stale.ticket)).state,'blocked');
  assert.equal(B.request().appointment,undefined,'loaded saves acquire no aptitude display or eligibility');
  assert.equal(R.Turn.readiness(c.GM,c.P,false).ok,false);
  assert.equal(R.Turn.readiness(c.GM,{...c.P,conf:{agentModeEnabled:true}},true).ok,false);
}
async function stopOnlyOwnWait(){
  const a=world(),{c,R,B}=a;
  await grant(a,()=>()=>new Promise(()=>{}));
  const switcher=B.request(), active=B.request();
  let enter, finish;
  const started=new Promise(r=>{enter=r;});
  const mayFinish=new Promise(r=>{finish=r;});
  c._endTurnInternal=async opts=>{
    const ctrl=R.Turn.claim(opts.refereeTrial);
    enter(ctrl.signal);await mayFinish;
  };
  const run=B.run(active.ticket),signal=await started;
  assert(!B.stop(switcher.ticket),'another confirmation cannot stop this wait');
  assert(!B.stop({}));assert(!signal.aborted);
  assert(B.stop(active.ticket));assert(signal.aborted);
  finish();await run;
  assert(!B.stop(active.ticket));
}
async function stopAndSaveBoundary(){
  const a=world(),{c,R,B}=a;
  await grant(a,()=>()=>new Promise(()=>{}));
  const g=c.GM,before=g.turn;
  let onCommitted,signal,txn,callbacks=0;
  c._endTurnInternal=async opts=>{
    const ctl=R.Turn.claim(opts.refereeTrial);
    ctl.txn=txn={refereeTrial:true,saveWriteUnconfirmed:true};signal=ctl.signal;onCommitted=opts.onCommitted;
  };
  const pending=B.request();
  assert.equal((await B.run(pending.ticket,{onCommitted:()=>{callbacks++;}})).state,'unconfirmed');
  assert.equal(g.turn,before);assert.equal(callbacks,0);assert(!B.state().ready);
  assert.equal(B.stop(),false,'settled unknown save is no longer cancellable by the rehearsal');
  g.turn++;txn.saveWriteUnconfirmed=false;onCommitted();onCommitted();
  assert.equal(callbacks,1);assert(B.state().ready);assert(!signal.aborted);
  const next=B.request();
  assert.equal((await B.run(next.ticket,{onCommitted:()=>{callbacks++;}})).state,'unconfirmed');
  assert(!B.state().ready);
  B.retire();g.playerCharacterId='different-possession';
  g.turn++;txn.saveWriteUnconfirmed=false;
  onCommitted();
  assert.equal(callbacks,1,'a real late acknowledgement from the old lease cannot update the new player');
  assert.equal((await B.run(next.ticket)).state,'blocked');
  assert.equal(a.wire(),0);
}
(async()=>{
  startupProfile();appointmentPreflight();await isolation();await cancelBeforeBind();await draftPreparation();await originalPort();await stopOnlyOwnWait();await stopAndSaveBoundary();await staleTicketOnShelfWait();await stopBeforeOpening();await restoredLate();await committedLateRecord();await accountingFeedback();await partialRound();await nonSovereign();await classSettlement();await softEndings();await caseReviewDeadline();await caseReviewDeadlineRollback();await caseReviewDeadlineCapacity();await unresolvedOriginal();await unresolvedWithoutEnrollmentProof();await unresolvedIntegrity();await budgetRuling();await draftAndCustody();await previewFailureNotStop();await isolatedArchive();await cancelled();await ordinaryHandoffs();
  console.log('PASS isolated official rehearsal lease, original referee call and actual commit notification boundary without existing credentials');
})().catch(e=>{console.error(e.stack);process.exitCode=1;});
