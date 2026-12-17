'use strict';
const assert=require('node:assert/strict');
const {setup,cash,seat,balances,propose}=require('./smoke-referee-intake');
const cp=x=>JSON.parse(JSON.stringify(x));
const source='test:custody:original';
function world(){
  const c=setup(),g=c.GM,R=c.TM.Referee;
  c.load('tm-seat.js');c.load('tm-referee-custody.js');
  const current={id:'player-ruler',name:'领君',faction:'甲国',factionId:'fa',role:'headOfState',alive:true,isPlayer:true};
  const other={id:'other-head',name:'他君',faction:'乙国',factionId:'fb',role:'headOfState',alive:true,isPlayer:false};
  g.chars.push(current,other);
  g.facs.forEach(o=>o.isPlayer=o.id==='fa');
  c.fa.leaderId=current.id;c.fa.leader=current.name;c.fb.leaderId=other.id;c.fb.leader=other.name;
  g.running=true;g.playerCharacterId=current.id;g.playerInfo={characterId:current.id,factionId:'fa'};
  const p=()=>g._npcActionState.politicalPending.find(q=>q.sourceId===source);
  async function enroll(){
    c.callAI=async()=>JSON.stringify({actions:[cash]});
    return R.Pending.planForTrial('甲国',{actorId:'a',actingPositionId:'pa',sourceId:source,maxAttempts:1});
  }
  return {c,g,R,current,other,p,enroll};
}
async function holdThenCancel(){
  const {c,g,R,p,enroll}=world();
  const start=await enroll();
  assert.equal(start.reviewReady,true,JSON.stringify(start));
  assert.ok(R.Pending.originWitness(p()));
  assert.equal(R.Custody.list().length,0);
  assert.equal(R.Custody.needsReview(),false,'new draft is not a due case');
  g.turn+=2;
  const beforeReminder=JSON.stringify(g);
  assert.equal(R.Custody.needsReview(),true,'original expired case is visible to the holder');
  assert.equal(JSON.stringify(g),beforeReminder,'reminder issues no ticket and touches no book');
  const all=R.Custody.list();
  assert.equal(all.length,1);
  assert.match(all[0].reason,/过原复核期/);
  assert.doesNotMatch(JSON.stringify(all),/甲州|州库|test:custody|经办/);
  assert.equal(R.Custody.apply({},'hold').ok,false);
  assert.equal(R.Custody.apply(all[0].token,'arbitrary').ok,false);
  const h=R.Custody.apply(R.Custody.list()[0].token,'hold');
  assert.equal(h.ok,true,JSON.stringify(h));
  assert.equal(p().status,'referee_held');assert.equal(p()._refereeCustody,'referee-turn/1');
  assert.equal(R.Custody.needsReview(),false);
  assert.equal(R.Custody.stored(g,p()).receiptId,h.receipt);
  assert.equal(c.TM.PoliticalActions.flush(),0);assert.deepEqual(balances(c),[100,70,80]);
  g._npcActionState=cp(g._npcActionState);
  const current=R.Custody.list()[0];assert.equal(current.receipt,h.receipt);assert.deepEqual(cp(current.actions),['cancel']);
  const z=R.Custody.apply(current.token,'cancel');assert.equal(z.ok,true,JSON.stringify(z));assert.notEqual(z.receipt,h.receipt);
  assert.equal(R.Custody.apply(current.token,'cancel').ok,false);
  const old=g._npcActionState;g._npcActionState=cp(old);
  assert.equal(p().status,'referee_cancelled');assert.equal(R.Custody.list()[0].receipt,z.receipt);
  const replay={sourceId:source,actorId:'a',actingPositionId:'pa'};
  c.TM.PoliticalActions.submit(c.fa,cash,replay);
  assert.equal(c.TM.PoliticalActions.flush(),0);assert.deepEqual(balances(c),[100,70,80]);
  delete g._npcActionState.receipts[JSON.stringify([z.receipt,'execute'])];
  assert.equal(R.Custody.stored(g,p()),null);
  assert.equal(R.Custody.list().length,0);
  assert.equal(c.TM.PoliticalActions.flush(),0);
  // Bad save remnants still have a durable source reservation. Neither route rediscovers its powers.
  p().status='waiting';
  delete p()._refereeCustody;delete p()._refereeOrigin;delete p()._reviewProof;
  c.TM.PoliticalActions.submit(c.fa,cash,replay);
  assert.equal(c.TM.PoliticalActions.flush(),0);assert.deepEqual(balances(c),[100,70,80]);
}
async function visibilityAndAuthority(){
  const {c,g,R,p,current,other,enroll}=world();
  await enroll();g.turn++;
  assert.equal(R.Custody.needsReview(),false,'healthy due case is ready to review, not a warning');
  const busy=R.Custody.list()[0].token;
  c.isWorldTransactionActive=()=>true;
  assert.equal(R.Custody.list().length,0);assert.equal(R.Custody.apply(busy,'cancel').ok,false);
  c.isWorldTransactionActive=()=>false;
  const token=R.Custody.list()[0].token;current._captured=true;
  assert.equal(R.Custody.list().length,0);assert.equal(R.Custody.apply(token,'cancel').ok,false);
  delete current._captured;
  const turn=R.Custody.list()[0].token;g.turn++;
  assert.equal(R.Custody.apply(turn,'hold').ok,false);assert.equal(p().status,'waiting');
  assert.equal(R.Custody.needsReview(),true);
  current.isPlayer=false;other.isPlayer=true;g.playerCharacterId=other.id;g.playerInfo={characterId:other.id,factionId:'fb'};
  assert.equal(R.Custody.list().length,0);assert.equal(R.Custody.needsReview(),false,'no hint to another office or faction');
  current.isPlayer=true;other.isPlayer=false;g.playerCharacterId=current.id;g.playerInfo={characterId:current.id,factionId:'fa'};
  const fromSave=R.Custody.list()[0].token;c._tmLoadGen=3;
  assert.equal(R.Custody.apply(fromSave,'hold').ok,false);
  p().private=true;
  const redacted=R.Custody.list()[0];
  assert.doesNotMatch(JSON.stringify(redacted),/甲州|州库|test:custody|经办/);
  const decision=p().decision.actions[0];decision.amounts.money=61;
  assert.equal(R.Custody.apply(redacted.token,'cancel').ok,false);
  assert.equal(R.Custody.list().length,0);
  decision.amounts.money=60;
  delete p()._refereeOrigin;
  assert.ok(R.Pending.originWitness(p()),'older v8 original proof can witness an unaltered original');
  delete p()._reviewProof;
  assert.equal(R.Custody.list().length,0,'a custody marker by itself must not identify an owner');
  assert.equal(c.TM.PoliticalActions.flush(),0);
  const untouched=await propose(c,cash,'test:not-protected');g.turn++;
  assert.equal(untouched._refereeCustody,undefined);assert.equal(c.TM.PoliticalActions.flush(),1);
  assert.deepEqual(balances(c),[40,130,80]);
}
async function exactRecheck(){
  const {c,g,p,R,enroll}=world();await enroll();g.turn++;
  const original=p()._reviewProof;
  const h=R.Custody.apply(R.Custody.list()[0].token,'hold');assert(h.ok);
  assert.equal(R.Pending.view(source),null);
  assert.equal(R.Pending.canResume(source),true);
  const ticket=R.Custody.list()[0].token;
  g.adminHierarchy.fa.divisions[0].private=true;
  assert.equal(R.Pending.canResume(source),false);
  assert.equal(R.Custody.apply(ticket,'resume').ok,false);
  delete g.adminHierarchy.fa.divisions[0].private;
  const r=R.Custody.apply(R.Custody.list()[0].token,'resume');
  assert.equal(r.ok,true,JSON.stringify(r));
  assert.equal(p().status,'waiting');assert.equal(p()._reviewProof,original);
  assert.equal(R.Pending.view(source).id,source+':0');
  assert.deepEqual(balances(c),[100,70,80]);assert.equal(c.TM.PoliticalActions.flush(),0);
  assert.deepEqual(cp(R.Custody.list()[0].actions),['cancel']);
  // A later date cannot silently refresh the old one-window return.
  g.turn++;assert.equal(R.Pending.view(source),null);
  const z=R.Custody.apply(R.Custody.list()[0].token,'cancel');assert(z.ok);
  assert.equal(R.Custody.stored(g,p()).decision,'cancel');
  assert.deepEqual(balances(c),[100,70,80]);
}
async function officerCaseJurisdiction(){
  const {c,g,R,p,enroll}=world();await enroll();g.turn++;
  c.load('tm-player-possess.js');
  assert.equal(c.TM.Player.possess('a').ok,true);
  assert.equal(c.TM.Seat.of(null,g).ruler,false);
  const dept=c.fa.officeTree[0],post=dept.positions[0],a=g.chars.find(x=>x.id==='a');
  for(const [object,property,value] of [
    [post.treasuryBinding,'accountRefs',[]],
    [post.authorityScope,'accountRefs',['region:甲州']],
    [dept,'enabled',false],
    [a,'_status','retired'],
    [c.fa,'destroyed',true],
    [g.adminHierarchy.fa.divisions[1],'controllerFactionId','fb']
  ]){
    const before=R.Custody.list();
    assert.equal(before.length,1,property);
    const own=Object.prototype.hasOwnProperty.call(object,property),previous=object[property];
    object[property]=value;
    assert.equal(R.Custody.list().length,0,property);
    assert.equal(R.Custody.apply(before[0].token,'cancel').ok,false,property);
    if(own)object[property]=previous;else delete object[property];
    assert.equal(p().status,'waiting');
  }
  g.adminHierarchy.fa.divisions[0].publicTreasury.money.quota=0;
  g.adminHierarchy.fa.divisions[0].private=true;
  const d=R.Custody.list()[0];assert(d);
  assert.doesNotMatch(JSON.stringify(d),/州库|甲州|乙州|test:custody/);
  assert.equal(R.Custody.apply(d.token,'cancel').ok,true,'jurisdiction does not depend on ability to spend or disclose');
  assert.deepEqual(balances(c),[100,70,80]);
}
async function currentOfficerEvidence(){
  const {c,g,R,p,enroll}=world();await enroll();g.turn+=2;
  c.load('tm-player-possess.js');
  assert.equal(c.TM.Player.possess('a').ok,true);
  assert.equal(c.TM.Seat.of(null,g).ruler,false);
  const node=c.fa.officeTree[0],post=node.positions[0],a=g.chars.find(ch=>ch.id==='a');
  assert.equal(R.Custody.needsReview(),true,'ordinary legacy holderId needs no synthetic appointment number');
  post.actualHolders=[{characterId:'a',appointmentId:'fixture:tenure'}];
  const h=post.actualHolders[0],state=()=>JSON.stringify(g);
  for(const [row,key,value] of [
    [h,'enabled',false],[h,'disabled',true],[h,'hidden',true],[h,'private',true],[h,'status','revoked'],
    [h,'appointedTurn',g.turn+1],[h,'appointedTurn','unknown'],[h,'expiresTurn',g.turn],
    [h,'expiresTurn','unknown'],[post,'appointedTurn',g.turn+1],[post,'appointedTurn','unknown'],
    [node,'expiresTurn',g.turn],[a,'status','retired'],[a,'status','captured'],[a,'missing',true]
  ]){
    const granted=R.Custody.list();assert.equal(granted.length,1,key);
    row[key]=value;const unchanged=state();
    assert.equal(R.Custody.needsReview(),false,key);
    assert.equal(R.Custody.count(),0,key);assert.equal(R.Custody.list().length,0,key);
    assert.equal(R.Custody.apply(granted[0].token,'hold').ok,false,key);
    assert.equal(state(),unchanged,key);assert.equal(p().status,'waiting',key);
    delete row[key];
  }
  const accepted=R.Custody.apply(R.Custody.list()[0].token,'hold');
  assert.equal(accepted.ok,true);assert.equal(p().status,'referee_held');
  assert.equal(R.Custody.stored(g,p()).receiptId,accepted.receipt);
  assert.deepEqual(balances(c),[100,70,80]);
}
async function oldDeskCost(){
  const {c,g,R,enroll,p}=world();await enroll();g.turn++;
  const real=c.TM.Seat.of;
  let seats=0;
  c.TM.Seat.of=(...args)=>{seats++;return real(...args);};
  const base=g._npcActionState.politicalPending;
  let sourceReads=0;
  const old=Array.from({length:2500},(_,i)=>({get sourceId(){sourceReads++;return 'history:'+i;},
    status:'completed',organizationId:'fa'}));
  g._npcActionState.politicalPending=old;
  assert.equal(R.Custody.count(),0);assert.equal(seats,0,'untagged histories never trigger a seat/world scan');
  assert.equal(sourceReads,0);
  g._npcActionState.politicalPending=old.concat(base);
  assert.equal(R.Custody.count(),1);assert.equal(seats,1);assert.equal(sourceReads,old.length);
  g._npcActionState.politicalPending.push({sourceId:p().sourceId,status:'waiting'});
  assert.equal(R.Custody.count(),0,'a duplicate ordinary row must not be mistaken for unique custody');
}
async function originalOfficeEvidenceSurvives(){
  const {c,g,R,other}=world();
  const ref='test:custody:appointed',id=ref+':0',L=c.TM.PoliticalActions;
  for(const f of ['tm-endturn-mode-contract','tm-endturn-apply','tm-referee-turn','tm-player-possess'])c.load(f+'.js');
  c.TM.SimTime={read:()=>({pending:{fromTurn:g.turn,fromDay:30,toDay:60,kind:'turn'}})};
  c.P.ai={key:'offline-only'};
  c.callAI=async()=>JSON.stringify({actions:[seat]});
  assert.equal((await R.Pending.planForTrial('乙国',{actorId:'b',actingPositionId:'pb',sourceId:ref,maxAttempts:1})).reviewReady,true);
  const st=g._npcActionState,i=st.politicalPending.findIndex(x=>x.sourceId===ref);
  const paper=cp(st.politicalPending[i]);g.turn++;
  let txn;c._tmEndTurnTransactionCurrent=t=>t===txn;
  const model=require('./verify-referee-turn-official').scripted(c,{source:ref,tool:'fillVacancy',own:false});
  c.callAIConversation=model.judge;
  c._endTurnInternal=async({refereeTrial})=>{
    txn={gmRef:g,pRef:c.P,turn:g.turn,refereeTrial:true};
    const permission=R.Turn.claim(refereeTrial);permission.txn=txn;
    const ctx={input:{edicts:{},edictActions:{}},results:{},meta:{transaction:txn}};
    R.Turn.bind(ctx,permission);
    await R.Turn.run(ctx);txn.committed=true;
  };
  assert.equal((await R.Turn.start()).state,'committed');
  assert.equal(c.TM.FactionOffices.seat(g,{faction:'fb',positionId:'vb'}).seat.holders[0].appointmentId,id);
  // This is a damaged legacy save fixture, not an attainable normal double-slot commit.
  st.politicalPending[i]=paper;
  delete st.receipts[JSON.stringify([id,'execute'])];delete st.politicalSources[id];
  for(const k of ['_npcActionLedger','_npcExecutionResults'])g[k]=g[k].filter(x=>x.actionId!==id);
  assert.equal(c.TM.Player.possess(other.id).ok,true);
  assert.equal(R.Pending.neverExecuted(g,paper),false);
  assert.equal(R.Custody.list().length,0);
  assert.equal(L.flush(),0);
  const row=c.TM.OfficeHolderState.position(g,{organizationId:'fb',positionId:'vb'});
  assert.equal(c._offVacatePersonSlot(row.pos,seat.targetId,'test-vacancy',g).ok,true);
  assert.equal(R.Pending.neverExecuted(g,paper),false,'uncertain authoritative later history cannot attest no action');
  assert.equal(paper.status,'waiting');
}
(async()=>{await oldDeskCost();await originalOfficeEvidenceSurvives();await holdThenCancel();await visibilityAndAuthority();await exactRecheck();await officerCaseJurisdiction();await currentOfficerEvidence();console.log('PASS referee custody human original hold/withdraw with durable, scoped, idempotent receipts');})().catch(e=>{console.error(e.stack);process.exitCode=1;});
