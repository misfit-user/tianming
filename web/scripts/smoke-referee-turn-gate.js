
'use strict';
const assert=require('node:assert/strict');
const {setup,propose,balances,cash,seat}=require('./smoke-referee-intake');
const {scripted}=require('./verify-referee-turn-official');
async function main(){
  const c=setup(),g=c.GM,R=c.TM.Referee;
  c.load('tm-endturn-mode-contract.js');
  c.load('tm-endturn-validity.js');
  c.load('tm-endturn-apply.js');
  c.TM.SimTime={read:()=>({pending:{fromTurn:g.turn,fromDay:30,toDay:60,kind:'turn'}})};
  const ruler={id:'fixture-ruler',name:'甲君',factionId:'fa',faction:'甲国',alive:true,isPlayer:true,role:'headOfState'};
  g.chars.push(ruler);c.fa.leaderId=ruler.id;c.fa.leader=ruler.name;
  c.load('tm-seat.js');
  c.TM.Seat.of=()=>({isPlayer:true,ruler:true,channels:{pi:{open:true,level:'full'}},character:{id:ruler.id,alive:true},faction:{id:'fa'}});
  g.playerCharacterId='fixture-ruler';g.running=true;
  c.P.ai={key:'offline-only'};
  c.P.conf.experimentalEnabled=true;
  c.P.conf.experimentalMode='referee';
  c.load('tm-referee-turn.js');
  assert.equal(c.TM.Endturn.ModeContract.selectedMode(c.P),'llm');
  assert.throws(()=>R.Turn.claim({}),/许可缺失/);
  let requests=0;
  c.callAIConversation=async()=>{requests++;throw Error('blocked entry called model');};
  g.clock={enabled:true};
  assert.equal((await R.Turn.start()).state,'blocked');
  assert.equal(requests,0);
  g.clock.enabled=false;
  const s='fixture:referee8:cash',o='fixture:referee8:legacy';
  c.callAI=async()=>JSON.stringify({actions:[cash]});
  assert.equal((await R.Pending.planForTrial('甲国',{actorId:'a',actingPositionId:'pa',sourceId:s,maxAttempts:1})).queued,true);
  await propose(c,seat,o,true);
  g.turn++;
  const leaf=g.adminHierarchy.fa.divisions[0];
  leaf.hiddenCount=42;leaf.hidden=42; // Real Huji writes both numeric aliases at turn close.
  assert.ok(R.Pending.view(s));
  for(const bad of [true,43,0,'0','42',-1]){leaf.hidden=bad;assert.equal(R.Pending.view(s),null);}
  leaf.hidden=0;leaf.hiddenCount=0;assert.ok(R.Pending.view(s));
  delete leaf.hiddenCount;assert.equal(R.Pending.view(s),null);
  delete leaf.hidden;leaf.hiddenCount=42;assert.ok(R.Pending.view(s),'legacy absent privacy flag is allowed');
  leaf.hidden=42;leaf.private=true;assert.equal(R.Pending.view(s),null);delete leaf.private;
  leaf.public=false;assert.equal(R.Pending.view(s),null);delete leaf.public;
  const shop=leaf.publicTreasury;shop.hidden=42;shop.hiddenCount=42;
  assert.equal(R.Pending.view(s),null,'the numeric exception is only for the official region leaf');
  delete shop.hidden;delete shop.hiddenCount;assert.ok(R.Pending.view(s));
  leaf.fiscal={ledgers:{money:{stock:100+1e-9,available:100+1e-9}}};
  assert.ok(R.Pending.view(s),'only the native four-decimal amount is compared');
  leaf.fiscal.ledgers.money.stock=100.0001;
  assert.equal(R.Pending.view(s),null,'a real accounting unit mismatch is rejected');
  delete leaf.fiscal;
  leaf.publicTreasury.money.quota=0;
  assert.equal(R.Pending.view(s),null,'a zero quota is not an unbudgeted grant');
  assert.equal(c.TM.PublicTreasury.transfer({game:g,from:cash.fromAccount,to:cash.toAccount,
    amounts:{money:1},enforceQuota:true,allowUnbudgetedInternalTransfer:true}).reason,'quota-unavailable:money');
  leaf.publicTreasury.money.quota=59.99998;
  assert.equal(R.Pending.view(s),null,'display rounding does not confer spending authority');
  leaf.publicTreasury.money.quota=100;
  leaf.publicTreasury.money.available=59.99998;
  assert.equal(R.Pending.view(s),null,'display rounding does not provide cash');
  leaf.publicTreasury.money.available=100;
  assert.ok(R.Pending.view(s));
  assert.throws(()=>R.Intake.prepare(null,true),/未授权/);
  assert(!R.Intake.prepare().docket.items().some(x=>x.kind==='decision'));
  const packet=()=>g._npcActionState.politicalPending.find(x=>x.sourceId===s);
  assert.ok(R.Pending.trialOwned(packet()));
  assert.equal(JSON.parse(packet()._reviewProof)[1]._refereeCustody,packet()._refereeCustody);
  assert.equal(c.TM.PoliticalActions.flush(),1,'an unmarked legacy action proceeds; the marked one does not');
  assert.equal(packet().status,'waiting');
  assert.deepEqual(balances(c),[100,70,80]);
  assert.equal(R.Pending.view(o),null);
  const model=scripted(c,{source:s,tool:'transferPublic',rejectFacet:true,own:true});
  c.callAIConversation=(conv,opt)=>{
    if(opt.id==='referee-chronicle')assert.match(JSON.parse(conv.messages[0].text).rows[0].fact,/实存 100→40、70→130/);
    return model.judge(conv,opt);
  };
  // The shell is synthetic here; the separate official tests enter the real
  // transaction, systems and canonical autosave. All action writers are real.
  let txn,current;
  c._tmEndTurnTransactionCurrent=t=>t===txn;
  c._endTurnInternal=async({refereeTrial})=>{
    txn={gmRef:g,pRef:c.P,turn:g.turn,refereeTrial:true};
    const permission=R.Turn.claim(refereeTrial);
    current={input:{edicts:{},edictActions:{}},results:{},meta:{transaction:txn}};
    permission.txn=txn;
    assert.throws(()=>R.Turn.bind(current,{...permission}),/不是本回合/);
    R.Turn.bind(current,permission);
    assert.throws(()=>R.Turn.bind({...current},permission),/不是本回合/);
    assert.equal(c.TM.Endturn.ModeContract.selectedMode(c.P,current),'referee');
    assert.throws(()=>R.Turn.claim(refereeTrial),/许可缺失/);
    await R.Turn.run(current);
    assert.equal(c.TM.Endturn.Validity.validateBeforeCommit(current).mode,'referee');
    const p=current.results.aiResult;
    assert.equal(p.mode,'referee');assert.equal(p.agentMode,false);
    assert.equal(p.shizhengji,R.PublicHistory.text);
    assert.doesNotMatch(p.shizhengji,/实存|100→40|audit:/);
    assert(!p.shizhengji.includes(o));
    assert.deepEqual(JSON.parse(JSON.stringify(R.Turn.publicRefs(current))),[]);
    assert.throws(()=>R.Turn.assertCommit(current),/唯一进位/);
    g.turn++;
    R.Turn.assertCommit(current);
    for(const [t,k,v] of [[packet(),'organizationId','fb'],[packet(),'private',true],[packet().decision.actions[0].amounts,'money',16]]){
      const before=t[k];t[k]=v;
      assert.throws(()=>R.Turn.assertCommit(current),/重新对照/);
      if(before===undefined)delete t[k];else t[k]=before;
    }
    const row=g._npcActionState.politicalSources[s+':0'];
    row.invalid=true;assert.throws(()=>R.Turn.assertCommit(current),/重新对照/);delete row.invalid;
    delete g._npcActionState.politicalSources[s+':0'];
    assert.throws(()=>R.Turn.assertCommit(current),/重新对照/);
    g._npcActionState.politicalSources[s+':0']=row;
    R.Turn.assertCommit(current);
    txn.committed=true;
  };
  const out=await R.Turn.start();
  assert.equal(out.state,'committed');
  assert.equal(model.storyCalls(),1);assert.equal(model.writes(),1);
  assert.deepEqual(balances(c),[40,130,80]);
  assert.equal(c.TM.FactionOffices.seat(g,{faction:'fb',positionId:'vb'}).seat.holders[0].appointmentId,o+':0');
  assert.equal(c.TM.PoliticalActions.flush(),0);
  for(const id of [s,o])assert.equal(g._npcActionState.politicalPending.find(x=>x.sourceId===id).status,'completed');
  assert.equal(c.TM.Endturn.ModeContract.selectedMode(c.P),'llm');
  assert.throws(()=>R.Turn.assertCommit({meta:{transaction:txn}}),/不再属于/);
  let attempts=0;
  c._endTurnInternal=async({refereeTrial})=>{
    attempts++;const permission=R.Turn.claim(refereeTrial);
    permission.txn={saveWriteUnconfirmed:true};
  };
  assert.equal((await R.Turn.start()).state,'unconfirmed');
  assert.equal(attempts,1,'no second write on an unconfirmed save');
  c._endTurnInternal=async({refereeTrial})=>{
    const permission=R.Turn.claim(refereeTrial);
    permission.txn={rolledBack:true};c._tmLoadGen=(c._tmLoadGen||0)+1;
  };
  assert.equal((await R.Turn.start()).state,'rolled-back','the actual rollback advances the generation');
  c._endTurnInternal=async({refereeTrial})=>{
    R.Turn.claim(refereeTrial);
    c._tmLoadGen++;
  };
  assert.equal((await R.Turn.start()).state,'world-changed','a changed lease is not itself proof of rollback');
  const cancel=new AbortController();cancel.abort();
  assert.equal((await R.Turn.start({signal:cancel.signal})).state,'blocked');
  console.log('PASS closed trial selection, one-use owner, old + reserved lanes, strict receipts, own chronicle and commit gates');
}
main().catch(e=>{console.error(e.stack);process.exitCode=1;});
