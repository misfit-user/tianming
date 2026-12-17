
'use strict';
const assert=require('node:assert/strict');
const {setup,propose,balances,cash}=require('./smoke-referee-intake');
const {scripted}=require('./verify-referee-turn-official');
function world(){
  const c=setup(),g=c.GM,R=c.TM.Referee;
  c.load('tm-endturn-mode-contract.js');
  c.load('tm-endturn-apply.js');
  c.load('tm-referee-turn.js');
  g.running=true;g.playerCharacterId='fixture-ruler';c.P.ai={key:'offline'};
  let side='fb',work;
  const ruler={id:'fixture-ruler',name:'乙君',factionId:'fb',faction:'乙国',alive:true,isPlayer:true,role:'headOfState'};
  g.chars.push(ruler);c.fb.leaderId=ruler.id;c.fb.leader=ruler.name;
  c.TM.Seat={of:()=>({isPlayer:true,ruler:true,channels:{pi:{open:true,level:'full'}},character:{id:ruler.id,alive:true},faction:{id:side}})};
  c.TM.SimTime={read:()=>({pending:{fromTurn:g.turn,toTurn:g.turn+1,fromDay:30,toDay:60,kind:'turn'}})};
  c._tmEndTurnTransactionCurrent=t=>t===work;
  function run(body){
    c._endTurnInternal=async({refereeTrial})=>{
      work={gmRef:g,pRef:c.P,turn:g.turn,refereeTrial:true};
      const ref=R.Turn.claim(refereeTrial);
      ref.txn=work;
      const ctx={input:{edicts:{},edictActions:{}},snapshots:{},results:{},meta:{transaction:work}};
      R.Turn.bind(ctx,ref);
      await body(ctx);
      work.committed=true; // Only the actual official tests also run the real canonical store.
    };
    return R.Turn.start();
  }
  const register=async(source)=>{
    c.callAI=async()=>JSON.stringify({actions:[cash]});
    return R.Pending.planForTrial('甲国',{actorId:'a',actingPositionId:'pa',sourceId:source,maxAttempts:1});
  };
  return {c,g,R,run,register,side:x=>{side=x;}};
}
async function custody(){
  const {c,g,R,register,run}=world(),source='fixture:marked:loss';
  assert.equal((await register(source)).queued,true);
  const p=()=>g._npcActionState.politicalPending.find(x=>x.sourceId===source);
  g.turn++;
  assert.ok(R.Pending.view(source));
  assert.throws(()=>R.Intake.create(null,true),/未授权/);
  assert.equal(R.Intake.create().docket.items().filter(x=>x.kind==='decision').length,0);
  g.adminHierarchy.fa.divisions[0].private=true;
  assert.equal(R.Pending.view(source),null);
  const model=scripted(c,{});
  c.callAIConversation=(conv,opt)=>{
    assert.doesNotMatch(JSON.stringify(conv.messages),/marked(%3A|:)loss|甲州|乙州|州库周转/,'a newly private original is never sent with unrelated case work');
    return model.judge(conv,opt);
  };
  assert.equal((await run(ctx=>R.Turn.run(ctx))).state,'committed');
  assert.equal(model.storyCalls(),1);assert.equal(model.writes(),0);assert.equal(p().status,'waiting');
  g._npcActionState=JSON.parse(JSON.stringify(g._npcActionState));
  assert.ok(R.Pending.trialOwned(p()));
  assert.equal(c.TM.Endturn.ModeContract.selectedMode(c.P),'llm');
  assert.equal(c.TM.PoliticalActions.flush(),0);assert.deepEqual(balances(c),[100,70,80]);
  const same={sourceId:p().sourceId,actorId:p().actorId,actingPositionId:p().actingPositionId};
  const P=c.TM.PoliticalActions;
  P.submit(c.fa,p().decision.actions[0],same);
  c.TM.FactionActionEngine.applyDecision(c.fa,p().decision,same);
  P.applyPacket(c.fa,p().decision,P.bind(c.fa,p().actorId,same));
  assert.equal(p().status,'waiting');assert.deepEqual(balances(c),[100,70,80]);
  const owner=p()._refereeCustody;delete p()._refereeCustody;
  assert.equal(c.TM.PoliticalActions.flush(),0,'a surviving signed custody still protects a partially damaged save');
  p()._refereeCustody=owner;
  c.P.conf.agentModeEnabled=true;g.turn++;
  delete g.adminHierarchy.fa.divisions[0].private;
  p()._reviewProof='damaged proof';
  assert.equal(c.TM.Endturn.ModeContract.selectedMode(c.P),'agent');
  assert.equal(c.TM.PoliticalActions.flush(),0);assert.equal(p().status,'waiting');
  assert.deepEqual(balances(c),[100,70,80]);

  const old=world(),oldSource='fixture:legacy-proof';
  const legacy=await propose(old.c,cash,oldSource);
  assert.ok(legacy._reviewProof);assert.equal(legacy._refereeCustody,undefined);
  old.g.turn++;
  const duplicate=await old.register(oldSource);
  assert.equal(duplicate.queued,false);assert.equal(duplicate.trialOwner,undefined);
  assert.equal(old.c.TM.PoliticalActions.flush(),1);
  assert.deepEqual(balances(old.c),[40,130,80]);
}
async function noUnbudgetedAuthority(){
  const {c,g,R,run,register}=world(),source='fixture:cash:no-quota-and-no-authority';
  const book=g.adminHierarchy.fa.divisions[0].publicTreasury.money;
  delete book.quota;
  const binding=c.fa.officeTree[0].positions[0].treasuryBinding;
  assert.notEqual(binding.allowUnbudgetedInternalTransfer,true);
  assert.equal((await register(source)).queued,true);g.turn++;
  const view=c.TM.PublicTreasury.getAccountView({game:g,ref:cash.fromAccount}).resources.money;
  assert.equal(view.quota,null);assert(view.available>=cash.amounts.money);
  assert.equal(R.Pending.view(source),null);
  const model=scripted(c,{});
  c.callAIConversation=(conv,opt)=>{
    assert.doesNotMatch(JSON.stringify(conv.messages),/no-quota-and-no-authority|州库周转/);
    return model.judge(conv,opt);
  };
  assert.equal((await run(ctx=>R.Turn.run(ctx))).state,'committed');
  assert.equal(model.storyCalls(),1);assert.equal(model.writes(),0);
  assert.equal(g._npcActionState.politicalPending.find(p=>p.sourceId===source).status,'waiting');
  assert.equal(c.TM.PoliticalActions.flush(),0);
  assert.deepEqual(balances(c),[100,70,80]);
}
async function changeView(){
  const w=world(),{c,g,R,run,register}=w,source='fixture:seat:shift';
  assert.equal((await register(source)).queued,true);g.turn++;
  const model=scripted(c,{source,tool:'transferPublic',own:false});
  let chronicles=0;
  c.callAIConversation=async(conv,opt)=>{
    if(opt.id==='referee-chronicle')chronicles++;
    const reply=model.judge(conv,opt);
    if(opt.id==='referee-turn'&&reply.stop==='end_turn')w.side('fa');
    return reply;
  };
  await assert.rejects(run(ctx=>R.Turn.run(ctx)),/视角身份已改变/);
  assert.equal(model.writes(),1);
  assert.equal(chronicles,0,'do not send newly eligible material after viewpoint changes');
}
async function liveRulerAndRevocation(){
  for(const fault of ['leadership','revoked','ordinary']){
    const {c,g,R,run,register}=world(),source='fixture:live:seat:'+fault;
    assert.equal((await register(source)).queued,true);g.turn++;
    const ruler=g.chars.find(ch=>ch.id===g.playerCharacterId);
    const replacement=g.chars.find(ch=>ch.id==='b');
    // Nominal head-of-state label and Seat.ruler stay true after replacement.
    if(fault==='ordinary'){c.fb.leaderId=replacement.id;c.fb.leader=replacement.name;}
    const model=scripted(c,{source,tool:'transferPublic',own:false});
    let chronicles=0;
    c.callAIConversation=async(conv,opt)=>{
      if(opt.id==='referee-chronicle'){
        chronicles++;
        assert.equal(JSON.parse(conv.messages[0].text).rows.length,0);
      }
      const out=model.judge(conv,opt);
      if(opt.id==='referee-turn'&&out.stop==='end_turn'){
        if(fault==='leadership'){
          const change=c.TM.AIChange.Narrative?.setFactionLeader;
          if(typeof change==='function')assert.ok(change(c.fb,replacement.id,g,'独立换位'));
          else {c.fb.leaderId=replacement.id;c.fb.leader=replacement.name;}
          assert.equal(ruler.role,'headOfState');
        }else if(fault==='revoked')g.nativeWorld={revokedAuthorityCharacters:[ruler.id]};
      }
      return out;
    };
    if(fault==='ordinary'){
      assert.equal((await run(ctx=>R.Turn.run(ctx))).state,'committed');assert.equal(chronicles,1);
    }else{
      await assert.rejects(run(ctx=>R.Turn.run(ctx)),/视角身份已改变/);
      assert.equal(chronicles,0);
    }
  }
}
async function publicEdict(){
  const {c,g,R,run}=world();
  for(const mod of ['tm-endturn-pipeline-steps','tm-endturn-edict','tm-endturn-prep','tm-guoku-engine'])
    c.load(mod+'.js');
  const form={};
  Object.assign(c,{_$:k=>form[k]||null,_isSameLocation:()=>true,recordPlayerDecision(){},
    resetTurnChanges(){},generateChancellorSuggestions:()=>[],_endTurn_init:()=>({})});
  const id='edict-'+g.turn+'-2-1',time='正月',text='将兴修河道定为国策。加派辽饷二成。';
  g._edictTracker=[{turn:g.turn,lastSubmittedTurn:g.turn,id,content:text,category:'诏书',status:'pending'}];
  g.edicts=[{id,text,time,turn:g.turn,source:'polish',status:'promulgated',styleLabel:'典雅',polishVersion:1}];
  g.qijuHistory=[{turn:g.turn,time,category:'诏令',_edictRef:id,content:'【诏书·颁行天下·第1次润色·典雅】\n'+text}];
  g.guoku={};g.vars={};
  const buffers=['_turnMoveCommands','_turnFiscalReforms','_turnFiscalActions','_turnDiploActions'];
  buffers.forEach(key=>{g[key]=[{old:true}];});
  const prep=ctx=>c.TM.Endturn.PipelineSteps.list.find(x=>x.name==='prep').fn(ctx);
  assert.ok(R.Intake.coversDrafts(g,{decree:text}));
  await run(async ctx=>{
    await prep(ctx);
    assert.deepEqual(JSON.parse(JSON.stringify(ctx.input.edicts)),{});
    buffers.forEach(key=>assert.equal(g[key].length,0,'do not carry stale requests from '+key));
    const a=R.Intake.prepare(null,ctx);
    const item=a.docket.items().find(x=>x.kind==='order');assert.ok(item);
    const r=a.tools.find(x=>x.name==='inspectMatter').handler({matter:item.id},{docket:a.docket,round:1,receiptId:'r1'});
    assert.ok(r.ok);assert.ok(r.text.includes(text));
  });
  assert.equal(g.guoku.emergency,undefined);assert(!g.customPolicies?.length);
  form['edict-pol']={value:'另拟一件无原号的新草诏'};
  assert.equal((await run(prep)).state,'blocked');assert.equal(form['edict-pol'].value,'另拟一件无原号的新草诏');
  form['edict-pol']={value:''};
  await assert.rejects(run(async ctx=>{
    form['xinglu-prv']={value:'后来写下的行止'};
    await prep(ctx);
  }),/草稿保留/);
  assert.equal(form['xinglu-prv'].value,'后来写下的行止');form['xinglu-prv']={value:''};
  c._tmNewUiEdictBridge={exportForSave:()=>({'edict-pol':'新界面尚未提交文本'})};
  assert.equal((await run(prep)).state,'blocked');
  delete c._tmNewUiEdictBridge;
  c._tmNewUiMemorialBridge={exportForSave:()=>({'m1':'批答草稿'})};
  assert.equal((await run(prep)).state,'blocked');
  delete c._tmNewUiMemorialBridge;
  form['edict-pol']={value:''};
  c._endTurn_collectInput(); // Exact old route still applies its original language-owned effects.
  assert.equal(g.guoku.emergency.extraTax.active,true);
  assert.equal(g.guoku.emergency.extraTax.rate,0.2);
  assert.equal(g._turnFiscalActions[0].type,'extraTax');
  assert(g.customPolicies?.length);
}
function desktop(){
  const {c,g}=world();
  c.load('tm-endturn-render.js');
  c.load('tm-memory-trace.js');
  Object.assign(c,{getTSText:()=>'正月',escHtml:s=>s,tianming:{isDesktop:true},deepClone:structuredClone,
    ChronicleSystem:{addMonthDraft(){}},generateMemorials(){}});
  c.P.time={year:840};
  g.saveName='fixture';g.turn=5;g.vars={};g.shijiHistory=[];
  const old={subcall1:{secret:'OLD-SENTINEL'}};
  let legacyReads=0;
  Object.defineProperty(g,'_turnAiResults',{configurable:true,get(){legacyReads++;return old;}});
  g._lastAIDiagnostics={failedWrites:[{code:'old'}]};
  const trace=c.TM.MemoryTrace.ensureTurnTrace(g,{source:'old'});
  c.TM.MemoryTrace.recordSubcall(g,{id:'sc0',usage:{total_tokens:9},ok:true});
  legacyReads=0;
  function out(line){return c._endTurn_finalizeRecords('审','','','',{},'',{},'',null,[],null,'述','录','题','提',[],'',line);}
  const one={receipt:'r2',actionId:'world:0',other:'not for desktop'};
  const trial=out({source:'referee-receipts',refereeReceipts:[one]});
  assert.deepEqual(JSON.parse(JSON.stringify(trial.turnData.aiResults)),{refereeReceipts:[]});
  assert.equal(g.shijiHistory.at(-1).shizhengji,c.TM.Referee.PublicHistory.text);
  assert(!JSON.stringify(g.shijiHistory.at(-1)).includes('world:0'));
  assert.equal(trial.aiDiagnosticSummary,'');assert.equal(g._lastAIDiagnostics._announced,undefined);
  assert(!trace.completedAt);assert.equal(legacyReads,0,'trial does not even read or complete the old AI trace');
  const ordinary=out();
  assert.equal(ordinary.turnData.aiResults.subcall1.secret,'OLD-SENTINEL');
  assert.equal(ordinary.turnData.aiResults.memoryTrace,trace);
  assert.ok(trace.completedAt);assert.equal(trace.summary.totalTokens,9);
  assert.equal(ordinary.aiDiagnosticSummary,'write_gate=1, warnings=0, json_repair=0');
  c.TM.PerspectiveInfer={isSovereignMode:()=>false,applyPerspectiveOutcome(){}};
  assert.equal(out({source:'referee-receipts',refereeReceipts:[]}).shijiIndex,-1);
}
(async()=>{
  await custody();await noUnbudgetedAuthority();await changeView();await liveRulerAndRevocation();await publicEdict();desktop();
  console.log('PASS explicit custody, current viewpoint, actual legacy/readonly prep, and desktop history separation');
})().catch(e=>{console.error(e.stack);process.exitCode=1;});
