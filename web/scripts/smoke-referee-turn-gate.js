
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
  c.TM.Seat={of:()=>({isPlayer:true,ruler:true,channels:{pi:{open:true,level:'full'}},character:{id:ruler.id,alive:true},faction:{id:'fa'}})};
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
  Object.assign(g,{_campaignId:'original-campaign',_timelineId:'tml_original-timeline'});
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
  // An explicitly public, unresolved issue travels beside a real, once-only
  // public transfer. Its long tail is not in Matters' shortened summary.
  const issue={id:'fixture-canal',visibility:'public',raisedTurn:g.turn,status:'pending',
    title:'查东渠工簿',description:'沿渠逐段核人功。'.repeat(95)+'本日另附尾页。'};
  g.currentIssues=[issue];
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
    const original=g._refereeDeferred;
    delete g._refereeDeferred;
    assert.throws(()=>R.Turn.assertCommit(current),/留案标记/);
    g._refereeDeferred=original;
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
  const marker=g._refereeDeferred;
  assert.equal(marker?.turn,g.turn-1,'an unresolved original survives the turn boundary');
  assert.equal(marker.proofs.length,1);
  assert.match(marker.proofs[0],/^[a-f0-9]{64}$/);
  assert.doesNotMatch(JSON.stringify(marker),/fixture|东渠|留给复核|财计|original|地区|周转/);
  const check=async id=>{
    const read=await R.Intake.deferredPublic();
    assert.deepEqual(read&&Array.from(read.issues),id?[id]:null);
  };
  await check(issue.id);
  for(const [obj,key,value] of [[issue,'description',issue.description+'添一字'],[issue,'title','另册'],
    [issue,'visibility','private'],[issue,'status','resolved'],[issue,'raisedTurn',0],
    [g,'_timelineId','other'],[g,'_campaignId','elsewhere'],[g,'playerCharacterId','b'],[g,'turn',g.turn+1],
    [g,'currentIssues',[issue,{...issue}]],[g,'_refereeDeferred',{...marker,proofs:['unreadable']}],
    [g,'memorials',[{id:'linked',title:'新来报单',content:'河渠复勘。',reply:'准查',relatedTo:issue.id,visibility:'public'}]],
    [c,'crypto',null]]){
    const old=obj[key];
    obj[key]=value;await check(null);obj[key]=old;
  }
  await check(issue.id);
  const matching=R.Intake.deferredPublic();
  issue.visibility='private';
  assert.equal(await matching,null,'an async hint cannot survive loss of the original');
  issue.visibility='public';
  const resume=scripted(c,{source:'already-settled',tool:''});
  let resumed=false;
  c.callAIConversation=(conv,opt)=>{
    if(opt.id==='referee-turn'&&!resumed){
      const rows=conv.messages[0].text.split('\n').filter(x=>x.includes('fixture-canal'));
      assert.equal(rows.length,1,'same original is not a second case');
      assert.match(rows[0],/上次留案/);resumed=true;
    }
    if(opt.id==='referee-chronicle')assert.deepEqual(JSON.parse(conv.messages[0].text).rows,[]);
    return resume.judge(conv,opt);
  };
  // Full slot round-trip is exercised separately with the original catalogue.
  const saved=JSON.parse(JSON.stringify(g));c.GM=saved;c._tmLoadGen=(c._tmLoadGen||0)+1;
  c.TM.SimTime.read=()=>({pending:{fromTurn:saved.turn,fromDay:60,toDay:90,kind:'turn'}});
  await check(issue.id);
  c._endTurnInternal=async({refereeTrial})=>{
    txn={gmRef:saved,pRef:c.P,turn:saved.turn,refereeTrial:true};
    const approval=R.Turn.claim(refereeTrial);approval.txn=txn;
    const ctx={input:{edicts:{},edictActions:{}},results:{},meta:{transaction:txn}};
    R.Turn.bind(ctx,approval);await R.Turn.run(ctx);saved.turn++;
    R.Turn.assertCommit(ctx);txn.committed=true;
  };
  assert.equal((await R.Turn.start()).state,'committed');
  assert(resumed);assert.equal(resume.writes(),0);
  assert.equal(saved._refereeDeferred.turn,saved.turn-1);
  assert.notEqual(saved._refereeDeferred.proofs[0],marker.proofs[0]);
  assert.deepEqual(balances(c),[40,130,80]);
  assert.equal(saved._npcActionState.politicalPending.filter(p=>p.sourceId===s&&p.status==='completed').length,1);
  await check(issue.id);
  // Actual fork operation; the loader installs only the verified replacement.
  c.load('tm-world-identity.js');
  const parent=saved._timelineId, original=saved._refereeDeferred;
  c._tmForkTimeline(saved,'original-reload');
  await check(null);
  assert.equal(await R.Intake.forkDeferred(saved,'unrelated-line'),undefined);
  const rebound=await R.Intake.forkDeferred(saved,parent);
  assert.equal(saved._refereeDeferred,original,'the reader cannot overwrite the save');
  assert.notEqual(rebound.proofs[0],original.proofs[0]);
  saved._refereeDeferred=rebound;
  await check(issue.id);
  c.GM=g;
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
