'use strict';
// Only model replies/infrastructure are fixed. Both prior appointments and
// the nominated dismissal are performed by their existing game entry points.
const assert=require('node:assert/strict');
const {enter}=require('./lib-referee-rehearsal-storage');
const {balances,cash}=require('./smoke-referee-intake');
const answer=(text='',calls=[])=>({ok:true,text,assistant:{role:'assistant',text,toolCalls:calls},stop:calls.length?'tool_use':'end_turn'});
const source='fixture:original-dismiss', actionId=source+':0', tool='dismissOfficeHolder';
const cashSource='fixture:own-execution', cashRef=cashSource+':0:execute';
const titles=(ch)=>copy(Object.fromEntries(['officialTitle','officialTitles','concurrentTitles','concurrentTitle','position','title'].map(k=>[k,ch[k]])));
const order={type:'office_change',kind:'dismiss',targetId:'l',positionId:'va',actingPositionId:'pa'};
const recordKey=JSON.stringify([actionId,'execute']);
const copy=x=>JSON.parse(JSON.stringify(x));
async function fixture(kind){
 const w=await enter({partial:'original-dismissal'}),{c,game:g,R,enroll}=w;
 const F=c.TM.FactionOffices;
 const seat=(id,world=g)=>F.seat(world,{faction:{id:'fa'},positionId:id}).seat;
 const dept=()=>g.facs.find(f=>f.id==='fa').officeTree[0];
 const pos=()=>dept().positions.find(p=>p.id==='va');
 dept().positions.push({id:'concurrent',name:'修书官',actualHolders:[],headCount:1});
 for(const id of ['concurrent','va']){
  const a=c.NpcBehaviorRegistry.execute(c.a,{behaviorType:'appoint',actionId:'fixture:prior:'+id,actorId:'a',organizationId:'fa',actingPositionId:'pa',targetId:'l',positionId:id});
  assert.equal(a.outcome,'completed',JSON.stringify(a));
 }
 assert.equal(seat('va').holders[0].appointmentId,'fixture:prior:va');
 assert.equal(seat('va').holders[0].characterId,'l');
 if(kind==='bound')pos().treasuryBinding={role:'custodian',accountRef:'region:甲州'};
 if(kind==='powered')pos().powers={appointment:true};
 if(kind==='prior-unknown')delete g._npcActionState.receipts[JSON.stringify(['fixture:prior:va','execute'])];
 await enroll(R.Pending.planForTrial,'甲国','a',order,source,!['bound','powered','prior-unknown'].includes(kind));
 const original=()=>g._npcActionState.politicalPending.find(q=>q.sourceId===source);
 assert.ok(R.Pending.originWitness(original()));
 return {...w,seat,pos,original};
}
function judge(w,posted,fault,carry=false){
 const {game:g}=w;
 let steps, serial=0, state, proof, cashState, cashProof, audited=0;
 const read=(conv,opt)=>{
  if(opt.id==='referee-chronicle'){
   const rows=JSON.parse(conv.messages[0].text).rows;
   assert.equal(rows.length,posted||fault?1:0);
   if(posted||fault)assert.equal(rows[0].fact,posted?state:cashState);
   return answer(JSON.stringify({order:rows.map(x=>x.id),style:'annal'}));
  }
  if(!steps){
   const ids=Array.from(conv.messages[0].text.matchAll(/^- (p\/\S+?)「/gm),m=>m[1]);
   const matter=ids.find(x=>x.endsWith(encodeURIComponent(source)));
   assert.equal(!!matter,posted||fault||carry,'an office decision must exist only with genuine current term evidence');
   const args={matter,source};
   steps=matter?[
    ['wrong-tool','fillVacancy',args],
    ['unseen',tool,args],
    ['inspect','inspectMatter',{matter}],
    ['execute',tool,args],
    ['again',tool,args],
    ['close',posted?'closeMatter':'deferMatter',{matter,...(posted?{}:{reason:'原任职簿仍未确核，留本案'})}]
   ]:[];
   const payment=ids.find(x=>x.endsWith(encodeURIComponent(cashSource)));
   assert.equal(!!payment,fault,'the faulty-office run has a separate original payment');
   if(carry)steps=[['inspect','inspectMatter',{matter}],['close','deferMatter',{matter,reason:'原案先留在候办，下一期仍核同号'}]];
   if(payment)steps.push(['pay-inspect','inspectMatter',{matter:payment}],['pay','transferPublic',{matter:payment,source:cashSource}],['pay-close','closeMatter',{matter:payment}]);
   for(const matter of ids.filter(x=>x.includes('/facet/')))steps.push(['facet','@facet',{matter}]);
  }
  const p=conv.messages.at(-1),r=p.role==='tool'?p.results[0]:null;
  if(serial>0&&r){
   if(['wrong-tool','unseen','again'].includes(w.last))assert(r.isError,r.content);
   if(w.last==='unseen')assert.match(r.content,/先看/);
   if(w.last==='inspect')assert.match(r.content,/现任.*原任职号 fixture:prior:va.*免去这一席/);
   if(w.last==='execute'){
    if(posted){
     assert(!r.isError,r.content);assert.match(r.content,/·已落/);
     const line=r.content.split('\n')[0];
     proof=line.match(/r[1-9]\d*/)[0];state=line.slice(line.indexOf('】')+1,line.lastIndexOf('（行动号 '));
     audited++;
    }else assert(r.isError&&/原经办权、实账或行动凭据未通过/.test(r.content),r.content);
   }
   if(w.last==='pay'){
    assert(!r.isError,r.content);assert.match(r.content,/·已落/);
    const line=r.content.split('\n')[0];
    cashProof=line.match(/r[1-9]\d*/)[0];cashState=line.slice(line.indexOf('】')+1,line.lastIndexOf('（行动号 '));
   }
  }
  if(!steps.length)return answer('依原在任及回执收工。');
  const [step,raw,input]=steps.shift();let name=raw;
  if(name==='closeMatter'&&step==='close')input.account=state;
  if(name==='closeMatter'&&step==='pay-close')input.account=cashState;
  if(name==='@facet'){
   const office=input.matter.endsWith('facet%3A4');
   name=office&&(fault||carry)?'deferMatter':'closeMatter';
   if(office&&(fault||carry))input.reason='本面原决定未有执行证据，留待核实';
   else if(input.matter.endsWith('facet%3A2')&&cashProof)input.account='本面以实账为准：'+cashProof;
   else input.account=office&&posted?'本面以实账为准：'+proof:'本期无事，因本面未见可核新账';
  }
  w.last=step;
  return answer('',[{name,input,id:'dismiss-fixture-'+(++serial)}]);
 };
 return {read,audited:()=>audited};
}
async function main(){
 for(const kind of ['native','fault','bound','powered','prior-unknown','different-holder','missing-seat']){
  const w=await fixture(kind),{B,c,game:g,db,seat,pos,original,online,errors}=w;
  const run=()=>B.run(B.request().ticket), native=kind==='native', fault=kind==='fault';
  const beforeBalances=balances(c), concurrent=copy(seat('concurrent'));
  const opening=await run();
  assert.equal(opening.state,'committed',errors.join('\n'));
  assert.equal(g.turn,2);
  if(fault){
   await w.enroll(w.R.Pending.planForTrial,'甲国','a',cash,cashSource);
   w.hook(judge(w,false,false,true).read);
   assert.equal((await run()).state,'committed',errors.join('\n'));
   assert.equal(g.turn,3);
  }
  const executionTurn=g.turn;
  const originalRoster=copy(pos()), originalTitles=titles(g.chars.find(ch=>ch.id==='l'));
  const due=original().readyTurn;
  const vacate=c._offVacatePersonSlot;
  if(fault){
   const real=vacate;
   c._offVacatePersonSlot=(...args)=>{
    const got=real(...args);
    if(got.ok&&args[0].id==='va')args[0].holderHistory.pop();
    return got;
   };
  }
  if(kind==='different-holder'){
   // Superseding genuine office changes do not transfer the authorized removal
   // to the other person, nor carry an earlier receipt to the new term.
   const dispatch=(type,targetId,id)=>c.NpcBehaviorRegistry.execute(c.a,{behaviorType:type,actionId:id,
    actorId:'a',organizationId:'fa',actingPositionId:'pa',targetId,positionId:'va'});
   assert.equal(dispatch('dismiss','l','fixture:different-dismiss').outcome,'completed');
   assert.equal(dispatch('appoint','a','fixture:different-hire').outcome,'completed');
  }
  if(kind==='missing-seat'){
   const positions=g.facs.find(f=>f.id==='fa').officeTree[0].positions;
   positions.splice(positions.findIndex(pos=>pos.id==='va'),1);
  }
  const plan=judge(w,native,fault);
  w.hook(plan.read);
  const result=await run();
  assert.equal(result.state,'committed',errors.join('\n'));
  assert.equal(g.turn,executionTurn+1);
  assert.equal(plan.audited(),native?1:0);
  assert.deepEqual(copy(seat('concurrent')),concurrent);
  assert.deepEqual(balances(c),fault?[40,130,80]:beforeBalances);
  const p=original();
  assert.equal(p.status,native?'completed':'waiting');assert.equal(p.readyTurn,due);
  if(fault){
   assert.deepEqual(copy(pos()),originalRoster);
   assert.deepEqual(titles(g.chars.find(ch=>ch.id==='l')),originalTitles);
  }
  assert.deepEqual(copy(p.decision.actions),[order]);
  const saved=[g,...await Promise.all(['autosave','slot_0'].map(id=>db.api.load(id).then(r=>r.gameState.GM)))];
  for(const world of saved){
   assert.equal(world.turn,executionTurn+1);
   const receipt=world._npcActionState.receipts[recordKey]?.result;
   const history=JSON.stringify(world.shijiHistory.at(-1));
   assert.equal(world._publicTreasuryTransfers?.filter(x=>x.id===cashRef).length||0,fault?1:0);
   if(fault){
    assert.deepEqual(copy(world.facs.find(f=>f.id==='fa').officeTree[0].positions.find(p=>p.id==='va')),originalRoster);
    assert.deepEqual(titles(world.chars.find(ch=>ch.id==='l')),originalTitles);
    assert.equal(world._npcActionState.politicalPending.find(q=>q.sourceId===source).readyTurn,due);
   }
   if(native){
    assert(receipt);assert.equal(receipt.outcome,'completed');assert.equal(receipt.targetId,'l');
    assert.equal(receipt.operationRefs[0].positionId,'va');assert.equal(receipt.operationRefs[0].actionId,actionId);
    assert.equal(seat('va',world).status,'vacant');
    assert.deepEqual(titles(world.chars.find(ch=>ch.id==='l')).officialTitles,['修书官']);
    const row=world.facs.find(f=>f.id==='fa').officeTree[0].positions.find(p=>p.id==='va').holderHistory.at(-1);
    assert.deepEqual(copy(row),{characterId:'l',name:'联络人',until:executionTurn,reason:'npc-dismiss'});
    assert.equal(world.shijiHistory.at(-1).shizhengji,c.TM.Referee.PublicHistory.text);
    assert.doesNotMatch(history,/联络人|修书官|已卸任/); // named results remain in the entitled original book
   }else{
    assert(!receipt);assert.doesNotMatch(history,/已卸任/);
    assert.equal(seat('va',world)?.holders[0]?.characterId,kind==='missing-seat'?undefined:kind==='different-holder'?'a':'l');
   }
  }
  if(native){
   assert.match(c.TM.Referee.Pending.officeDossier(g,'va')?.status||'',/原册空缺/);
   w.hook(null);assert.equal((await run()).state,'committed',errors.join('\n'));
   assert.equal(g.turn,4);
   assert.equal(pos().holderHistory.filter(h=>h.reason==='npc-dismiss').length,1);
   assert.equal(Object.values(g._npcActionState.receipts).filter(x=>x.result?.actionId===actionId).length,1);
  }
  if(fault){
   c._offVacatePersonSlot=vacate;
   const retry=judge(w,true,false); w.hook(retry.read);
   assert.equal((await run()).state,'committed',errors.join('\n'));
   assert.equal(g.turn,executionTurn+2);assert.equal(retry.audited(),1);
   assert.equal(pos().holderHistory.filter(h=>h.reason==='npc-dismiss').length,1);
   assert.equal(g._npcActionState.receipts[recordKey].result.turn,executionTurn+1);
   assert.deepEqual(copy(seat('concurrent')),concurrent);
   assert.equal(original().readyTurn,due);
   assert.equal(g._publicTreasuryTransfers.filter(x=>x.id===cashRef).length,1);
   assert.deepEqual(balances(c),[40,130,80]);
  }
  assert.equal(online(),0);
 }
 console.log('PASS original narrow dismissal: opened from original appointment and decision, exact one native seat, verified archive and history, companion seat preserved, native rollback and unresolved guard, dual slots + later turn once');
}
main().catch(e=>{console.error(e);process.exitCode=1;});
