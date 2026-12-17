'use strict';
// 只替换联网答复；原 decideFor、权属、动作账、财政与官树都走生产入口。
const assert=require('node:assert/strict');
const {politicalFixture}=require('./lib-political-action-fixture');
const {install}=require('./lib-faction-views-runtime');
const copy=o=>JSON.parse(JSON.stringify(o));
function setup(){
  const c=politicalFixture(),g=c.GM;
  g.facs.push({id:'orig',name:'朝廷',isPlayer:true});
  install(c);
  Object.assign(c,{Math:Object.create(Math),crypto:require("node:crypto").webcrypto,TextEncoder,AbortController,AbortSignal,setTimeout,clearTimeout});
  c.P.conf.npcAiPrecision=true;
  ['tm-faction-books','tm-faction-offices','tm-faction-npc-settings','tm-faction-npc-llm-decision',
    'tm-agent-kernel','tm-referee-docket','tm-referee-context','tm-referee-journal','tm-referee-loop','tm-referee-writes',
    'tm-referee-write-project','tm-matters','tm-timeline','tm-turn-recorder','tm-referee-pending','tm-referee-intake','tm-referee-history'].forEach(f=>c.load(f+'.js'));
  const area=(id,n)=>({id,name:id,factionId:'fa',publicTreasury:{money:{stock:n,available:n,used:0,quota:n}}});
  g.adminHierarchy={fa:{factionId:'fa',factionName:'甲国',divisions:[area('甲州',100),area('乙州',70),area('丙州',80)]}};
  const accounts=g.adminHierarchy.fa.divisions.map(x=>({id:'region:'+x.id,kind:'physical',factionId:'fa',source:{kind:'region',id:x.id}}));
  g.publicTreasuryConfig={schema:'tm-public-treasury/2',accounts};
  const accountRefs=accounts.map(x=>x.id);
  Object.assign(c.fa.officeTree[0].positions[0],{treasuryBinding:{accountRefs,role:'custodian'},authorityScope:{accountRefs}});
  return c;
}
const cash={type:'fiscal_policy',fromAccount:'region:甲州',toAccount:'region:乙州',amounts:{money:60},purpose:'州库周转',actingPositionId:'pa'};
const seat={type:'office_change',kind:'appoint',targetId:'s',positionId:'vb',actingPositionId:'pb'};
async function propose(c,a,sourceId,legacy=false,extra={}){
  c.callAI=async()=>JSON.stringify({actions:[a],rationale:'旧账交办',...extra});
  const actorId=a.type==='office_change'?'b':'a', opts={actorId,actingPositionId:a.actingPositionId,sourceId,maxAttempts:1};
  const api=c.TM.Referee.Pending;
  const r=await (legacy?c.TM.FactionNpcLlmDecision.decideFor:api.plan)(actorId==='b'?'乙国':'甲国',opts);
  assert.equal(r.queued,true,JSON.stringify(r));
  return c.GM._npcActionState.politicalPending.find(x=>x.sourceId===sourceId);
}
function review(c,source,tool,params={}){
  const R=c.TM.Referee,intake=R.Intake.create(),docket=intake.docket,w=R.Writes.create({intake}),seen=R.seenBook(()=>true);
  const id=docket.items().find(x=>R.Intake.matches(intake,{docket},x.id,source,c.GM._npcActionState.politicalPending.find(p=>p.sourceId===source)._reviewProof))?.id;
  let n=0;
  const ctx=()=>({docket,round:++n,receiptId:'r'+n,seen:seen.bind('r'+n,n)});
  return {w,docket,id,intake,ctx,show:()=>R.Writes.show(ctx(),'queuedAction:'+source),
    write:(fields={})=>w.tools.find(t=>t.name===tool).handler({matter:id,source,...params,...fields},ctx()),
    close:account=>w.closeMatter(ctx(),id,{account})};
}
function balances(c){return c.GM.adminHierarchy.fa.divisions.map(d=>d.publicTreasury.money.stock);}
function answer(name,input,n){
  return {ok:true,assistant:{role:'assistant',text:'',toolCalls:[{name,input,id:'t'+n}]},stop:'tool_use'};
}
function scriptRun(c,assembly,steps,opts={}){
  let pos=0;
  const {docket,tools}=assembly;
  return c.TM.Referee.createRun({docket,tools,firstMessage:'逐件调卷；核验原始回执。',limits:{calls:steps.length},
    call:async()=>{const row=steps[pos++];return answer(row[0],row[1],pos);},...opts});
}
async function gaps(){
  const c=setup(),g=c.GM,R=c.TM.Referee;
  await propose(c,cash,'m:gap');g.turn++;
  g.minxin={trueIndex:36};g.population={national:{mouths:1555}};
  const snapshot=JSON.stringify(g);
  const a=R.Intake.prepare(),matter=a.docket.items().find(x=>x.kind==='decision').id;
  const journal={store:R.Journal.memoryStore(),fingerprint:'before',world:g.sid||'testing'};
  const tr=c.TM.TurnRecorder;
  assert.ok(tr.begin({refereeDeveloper:true}));
  const report=['reportGap',{matter,kind:'support'}],read=['readAggregate',{matter,kind:'support'}];
  const run=scriptRun(c,a,[report,read,report,['reportGap',{matter,kind:'appropriation'}]],{journal});
  const out=await run.go(),receipts=run.receipts();
  assert.equal(receipts.length,4,JSON.stringify(out));
  assert(!receipts[0].ok&&!receipts[0].gap);
  assert.match(receipts[2].content,/聚合量.*地块/);
  assert(receipts.every(r=>!r.changed));
  assert(tr.finish('cancelled'));
  const saved=await R.Journal.find(journal.store,journal),rows=R.Intake.gaps(a.intake);
  assert.equal(rows.length,2);
  assert.deepEqual(copy(rows),copy(tr.last().refereeGaps));
  assert.deepEqual(copy(rows),copy(saved.receipts.filter(r=>r.gap).map(r=>r.gap)));
  assert.doesNotMatch(JSON.stringify(rows),/36|1555|甲州|周转|甲代表/);
  assert(!tr.refereeGap({gap:rows[0]}));
  const how=R.seenBook(()=>true),ctx=i=>({docket:a.docket,receiptId:'r'+i,seen:how.bind('r'+i,i)});
  const tool=(name,input,n)=>a.tools.find(t=>t.name===name).handler(input,ctx(n));
  const m={matter,kind:'mouths'};
  assert.ok(tr.begin({}));
  assert.ok(tool('readAggregate',m,5).ok);
  assert.match(tool('reportGap',m,5).reason,/先看/);
  g.population.national.mouths++;
  assert.match(tool('reportGap',m,6).reason,/先看/);
  g.population.national.mouths--;
  assert.match(tool('reportGap',m,7).reason,/叶州/);
  assert(!tool('reportGap',{matter,kind:'GM.playerInfo'},8).ok);
  assert(!tool('reportGap',{...m,value:10},9).ok);
  assert.equal(R.Intake.gaps(a.intake).length,3);
  tr.finish('cancelled');assert.equal(tr.last().refereeGaps,undefined);
  assert.equal(JSON.stringify(g),snapshot);
  assert.equal(a.book.list().length,0);
  console.log('PASS 先看后报、同轮和过期拒绝、聚合量不改、开发录制及推演日志');
}
async function docketTests(){
  const c=setup(),R=c.TM.Referee,g=c.GM;
  const id='edict-'+g.turn+'-2-1',text='复核河道银两',time='正月';
  g._edictTracker=[{turn:g.turn,lastSubmittedTurn:g.turn,id,content:text,category:'诏书',status:'pending'}];
  g.edicts=[{id,text,time,turn:g.turn,source:'polish',status:'promulgated',styleLabel:'典雅',polishVersion:1}];
  g.qijuHistory=[{turn:g.turn,time,category:'诏令',_edictRef:id,content:'【诏书·颁行天下·第1次润色·典雅】\n'+text}];
  g._npcCommitments={甲代表:[{id:'promise:1',task:'查河道原案',edictId:'edict:1'}]};
  g.currentIssues=Array.from({length:24},(_,i)=>({id:'issue:'+i,title:'相同标题',description:'河道经费细目',status:'pending',visibility:'public'}));
  g.memorials=[{id:'request:1',title:'勘河',content:'河道民夫',reply:'交议',relatedTo:'issue:2',visibility:'public'},
    {id:'request:2',title:'河道核账',content:'查原案',reply:'交议',relatedTo:id,visibility:'public'}];
  g._savedEdictDrafts={general:'未颁行、未采入'};
  for(const visibility of ['public','hidden']){
    const ok=c.TM.Timeline.schedule(g,{id:'t:'+visibility,title:'仅存于原册',kind:'deadline',afterDays:1,visibility});
    assert(ok.ok);
  }
  c.TM.Timeline.advanceToDay(g,10000);
  const hidden='非公开哨兵';
  g.currentIssues.push({id:'blind:1',title:hidden,description:hidden,status:'pending'});
  g.memorials.push({id:'blind:2',title:hidden,content:hidden,reply:hidden,relatedTo:id,hidden:true,visibility:'public'});
  g.activeSchemes=[{id:'blind:3',title:hidden,progress:100,status:'active',method:hidden}];
  g._npcCommitments.甲代表[0].task=hidden;
  const before=JSON.stringify(g);
  const assembly=R.Intake.prepare(),{docket,intake,tools}=assembly;
  const rows=docket.items(),faces=rows.filter(x=>x.kind==='facet');
  assert.equal(JSON.stringify(g),before,'只读立案、旧开关、原账不变');
  assert.equal(faces.length,5);
  assert.equal(rows.filter(x=>x.keys.some(k=>k.startsWith('currentIssue:'))).length,24,'同名不并，不套旧择办上限');
  assert(rows.some(x=>x.kind==='order'&&x.keys.includes('memorial:request:2')));
  assert(rows.some(x=>x.keys.includes('currentIssue:issue:2')&&x.keys.includes('memorial:request:1')));
  assert.equal(rows.filter(x=>x.kind==='review').length,1);
  assert(rows.some(x=>x.keys.includes('timeline:t:public')));
  assert(!rows.some(x=>x.keys.some(k=>/blind|npcCommitment|activeScheme/.test(k))));
  assert(!rows.some(x=>x.optional));
  assert.doesNotMatch(JSON.stringify(rows),/仅存于原册|非公开哨兵|未颁行、未采入|回奏内容/);
  const order=rows.find(x=>x.kind==='order');
  const journal={store:R.Journal.memoryStore(),world:'test',fingerprint:'public'};
  const run=scriptRun(c,assembly,[['inspectMatter',{matter:order.id}]],{journal});
  await run.go();
  assert.match(run.progress().text,/诸方动向/);
  assert.match(run.receipts()[0].content,/复核河道银两/);
  assert.doesNotMatch(JSON.stringify(run.receipts()),/非公开哨兵/);
  assert.doesNotMatch(run.progress().text,/河道|原案|甲代表/);
  const fire=(name,matter,extra={})=>tools.find(t=>t.name===name).handler({matter,...extra},{docket});
  const resume=await R.Journal.find(journal.store,journal);
  assert.match(resume.entries[0].intakeProof,/^[0-9a-f]{64}$/);
  for(const x of [g._edictTracker[0],g.edicts[0],g.qijuHistory[0],g.memorials[1]]){
    x.private=true;
    const denied=fire('inspectMatter',order.id);
    assert(!denied.ok);
    assert.doesNotMatch(JSON.stringify(denied),/河道|查原案/);
    let calls=0;
    const revoked=scriptRun(c,R.Intake.prepare(),[],{resume,limits:{calls:1},call:async()=>{calls++;}});
    await assert.rejects(revoked.go(),/不能续办/);
    assert.equal(calls,0);assert.equal(revoked.receipts().length,0);
    assert.doesNotMatch(JSON.stringify(revoked.conversation()),/复核河道银两|查原案/);
    delete x.private;
  }
  assert(!fire('closeMatter',faces[0].id,{account:'本期无事'}).ok);
  assert(fire('closeMatter',faces[0].id,{account:'本期无事，因各方没有新增公文'}).ok);
  assert(!fire('closeMatter',order.id,{account:'已经办妥'}).ok);
  assert(fire('deferMatter',order.id,{reason:'尚缺经办复命'}).ok);
  g.turn++;
  assert(!fire('deferMatter',faces[1].id,{reason:'另案待办'}).ok);
  const next=R.Intake.create(intake).docket.items();
  assert(next.some(x=>x.keys.includes('edictTracker:'+id)&&x.note.includes('上次留案')));
  assert(!R.Intake.create({docket}).docket.items().some(x=>x.note.includes('上次留案')));
  g._campaignId='new-game';
  assert(!R.Intake.create(intake).docket.items().some(x=>x.note.includes('上次留案')));
  const left=setup(),right=setup();
  await propose(left,cash,'competing:1');
  const other=await propose(right,{...cash,toAccount:'region:丙州'},'competing:2');
  // 两个独立决策夹具模拟旧档双重占用同一库；只能拒办，不能替任一方新造授权。
  left.GM._npcActionState.politicalPending.push(copy(other));
  left.GM.turn++;
  const contested=left.TM.Referee.Intake.prepare();
  const clashes=contested.docket.items().filter(x=>x.title.includes('撞车'));
  assert.equal(clashes.length,1);
  for(const source of ['competing:1','competing:2']){
    const r=contested.tools.find(t=>t.name==='transferPublic').handler({matter:clashes[0].id,source},{docket:contested.docket});
    assert.match(r.reason,/非本案/);
  }
  assert.deepEqual(balances(left),[100,70,80]);
  console.log('PASS 只读立案、明确原号并案、同题分件、冲突拒办、回案脱敏、五面、次轮留案不续权');
}
async function replayTests(){
  const source='case:replay:1',id=source+':0',key=JSON.stringify([id,'execute']);
  for(const a of [cash,seat]){
    const pre=setup(),tool=a===cash?'transferPublic':'fillVacancy';
    await propose(pre,a,source);pre.GM.turn++;
    const R=pre.TM.Referee,assembly=R.Intake.prepare(),initial=copy(pre.GM);
    const matter=assembly.docket.items().find(x=>x.kind==='decision').id;
    const facet=assembly.docket.items().find(x=>x.kind==='facet').id;
    const steps=[['inspectMatter',{matter}],[tool,{matter,source}],[tool,{matter,source}],
      ['closeMatter',{matter:facet,account:'本期无事，因各方未有新事'}],['deferMatter',{matter,reason:'原案复核'}]];
    const journal={store:R.Journal.memoryStore(),world:'testing',fingerprint:'from-start'};
    const run=scriptRun(pre,assembly,steps,{journal});
    const out=await run.go(),receipts=run.receipts();
    assert.equal(receipts.length,5,JSON.stringify(out));
    assert.equal(receipts.filter(r=>r.changed).length,1,JSON.stringify(receipts));
    assert.match(receipts[1].content,/行动号 case:replay:1:0/);
    const saved=await R.Journal.find(journal.store,journal);
    assert.equal(saved.entries.length,5);
    assert.equal(assembly.book.list()[0].receipt,receipts[1].id);
    function confirm(c){
      const g=c.GM,st=g._npcActionState;
      assert.equal(st.politicalSources[id].actionId,id);
      assert.equal(st.politicalPending[0].status,'completed');
      assert.equal(st.politicalPending[0].result.review.receipt,receipts[1].id);
      assert.equal(st.receipts[key].result.outcome,'completed');
      assert.equal(Object.values(st.receipts).filter(r=>r.result.actionId===id).length,1);
      if(a===cash){assert.deepEqual([...balances(c)],[40,130,80]);assert.equal(g._publicTreasuryTransfers.length,1);}
      else assert.equal(c.TM.FactionOffices.seat(g,{faction:'fb',positionId:'vb'}).seat.holders[0].appointmentId,id);
    }
    confirm(pre);
    // 真续办：还原按键前快照，答案来自日志，不再次调模型；旧行动号不改。
    for(const [already,gm] of [[false,initial],[true,pre.GM]]){
      const c=setup();c.GM=copy(gm);
      const b=c.TM.Referee.Intake.prepare();
      let calls=0;
      const replay=scriptRun(c,b,[],{resume:saved,limits:{calls:5},call:async()=>{calls++;throw Error('不应再问');}});
      if(already){
        await assert.rejects(replay.go(),/不能续办/);
        assert.equal(calls,0);assert.equal(replay.receipts().length,0);
        assert(b.docket.items().every(x=>x.status==='open'));
        confirm(c);continue;
      }
      await replay.go();
      assert.equal(replay.status().resume.used,5);
      assert.equal(b.docket.get(facet).title,'必审·各方势力');
      assert.equal(b.docket.get(facet).status,'closed');
      assert.equal(b.docket.items().filter(x=>x.status==='deferred').length,0);
      assert.equal(b.docket.items().find(x=>x.title==='必审·边事军情').status,'open');
      assert.equal(calls,0);
      assert.equal(replay.receipts().filter(r=>r.changed).length,already?0:1);
      confirm(c);
      assert.equal(c.TM.PoliticalActions.flush(),0);
      confirm(c);
    }
    // 截断展示行不能恢复已消费权；同号改内容也不能据原回执结案。
    pre.GM._npcActionLedger=[];pre.GM._npcExecutionResults=[];
    const p=pre.GM._npcActionState.politicalPending[0],action=p.decision.actions[0],orig=copy(action);
    action.type='swapped';
    const finish=()=>assembly.tools.find(t=>t.name==='closeMatter').handler({matter,account:assembly.book.list()[0].summary},{docket:assembly.docket});
    assert(!finish().ok);
    p.decision.actions[0]=orig;
    assert(finish().ok);
    p.status='waiting';delete p.result;
    assert(!R.Pending.view(source));
    assert.equal(pre.TM.PoliticalActions.flush(),1);
    if(a===cash)assert.deepEqual(balances(pre),[40,130,80]);
    else assert.equal(pre.TM.FactionOffices.seat(pre.GM,{faction:'fb',positionId:'vb'}).seat.holders.length,1);
    // 原队列先办以及默认不登记的普通决定，各自只落一次。
    for(const legacy of [false,true]){
      const c=setup(),p=await propose(c,a,source,legacy);
      assert.equal(!!p._reviewProof,!legacy);c.GM.turn++;
      const d=review(c,source,tool);
      if(!legacy)d.show();
      assert.equal(c.TM.PoliticalActions.flush(),1);
      assert.equal(p.status,'completed');
      assert(!d.write().ok);
      assert.equal(c.TM.PoliticalActions.flush(),0);
      assert(!c.TM.Referee.Pending.view(source));
      if(a===cash)assert.deepEqual(balances(c),[40,130,80]);
    }
  }
  console.log('PASS 真循环、日志续办、回执互证、截断展示、原队列先后均只办一次');
}
async function rejectionTests(){
  for(const a of [cash,seat]){
    const c=setup(),g=c.GM,R=c.TM.Referee,source='case:interrupt';
    const tool=a===cash?'transferPublic':'fillVacancy';
    const p=await propose(c,a,source);g.turn++;
    const d=review(c,source,tool);d.show();
    const check=(obj,k,v)=>{
      const prior=obj[k],has=Object.hasOwn(obj,k);obj[k]=v;
      const before=JSON.stringify(g);assert(!d.write().ok,k);assert.equal(JSON.stringify(g),before,k);
      if(has)obj[k]=prior;else delete obj[k];
    };
    check(g,'turn',g.turn+1);check(g,'_campaignId','alien');check(g,'_timelineId','old');
    check(p,'sourceId','other');check(p,'readyTurn',g.turn+1);check(p,'actorId','l');check(p,'_reviewProof','');
    check(p.decision,'actions',[a,a]);check(p.decision,'proposals',[{type:'fake'}]);
    check(g._npcActionState,'politicalPending',[p,copy(p)]);
    check(g._npcActionState,'politicalSources',{[source+':0']:{actionId:source+':0'}});
    const authority=(a===cash?c.fa:c.fb).officeTree[0].positions[0];
    check(authority.powers,a===cash?'treasurySpend':'appointment',false);
    check(authority,'holderId','l');
    check(a===cash?c.a:c.b,'factionId','alien');
    check(g,'playerCharacterId',a===cash?'a':'b');
    for(const person of a===cash?[c.a]:[c.b,c.subject]){
      for(const flag of ['_captured','_fled','_fakeDeath','_retired','retired','_banished','banished','isHidden','private','_secret'])check(person,flag,true);
      check(person,'factionName','别方');
    }
    for(const pos of [authority,...(a===seat?[c.fb.officeTree[0].positions[1]]:[])]){
      check(pos,'visibility','secret');check(pos,'private',true);
    }
    if(a===cash){
      check(p.decision.actions[0].amounts,'money',1);
      const [x,y]=c.GM.adminHierarchy.fa.divisions;
      check(x.publicTreasury.money,'available',0);check(y,'publicTreasury',x.publicTreasury);
      check(x,'controller','fb');
      check(c.GM.adminHierarchy.fa,'factionName','乙国');
      check(c.GM.adminHierarchy.fa.divisions[2],'publicTreasury',x.publicTreasury);
      check(c.GM.adminHierarchy,'fb',[x]);
    }else{
      check(p.decision.actions[0],'targetId','l');
      check(c.subject,'factionId','fa');check(c.subject,'_dead',true);
      check(c.fb.officeTree[0].positions[1],'holderId','l');
    }
    let called=0;
    const P=c.TM.PoliticalActions,old=P.onReceipt;
    P.onReceipt=(...args)=>{old(...args);called++;throw Error('写后中断');};
    const failed=d.write();P.onReceipt=old;
    assert.equal(called,1,JSON.stringify(failed));
    assert(!failed.ok&&!failed.changed);
    assert.equal(d.w.book.list().length,0);
    assert.equal(c.GM._npcActionState.politicalPending[0].status,'waiting');
    assert.equal(c.GM._npcActionState.politicalPending[0].result,undefined);
    assert.equal(Object.keys(c.GM._npcActionState.receipts).length,0);
    assert.deepEqual([...balances(c)],[100,70,80]);
    assert.equal(c.TM.FactionOffices.seat(c.GM,{faction:'fb',positionId:'vb'}).seat.status,'vacant');
    const retry=review(c,source,tool);retry.show();const ok=retry.write();
    assert.ok(ok.changed,JSON.stringify(ok));
  }
  console.log('PASS 两种待办均拒绝换号/混批/过期/越权，原子写末端中断同退且可重办');
}
async function authoritativeShortfall(){
 const c=setup(),g=c.GM,action={...cash,amounts:{money:800}};
 const source='fixture:ruling-800',office='fixture:earlier-appointment';
 const [x,y]=g.adminHierarchy.fa.divisions;
 Object.assign(x.publicTreasury.money,{stock:1000,available:1000,quota:1000});
 Object.assign(y.publicTreasury.money,{stock:700,available:700,quota:700});
 await propose(c,action,source);await propose(c,seat,office);
 g.turn++;
 const first=review(c,office,'fillVacancy');first.show();assert(first.write().changed);
 assert(first.close(first.w.book.list()[0].summary).ok);
 const toReview=review(c,source,'transferPublic');toReview.show();
 const treasury=c.TM.PublicTreasury,base=treasury.transfer;
 let witnessed=false;
 treasury.transfer=opts=>{
   assert.equal(opts.transactionId,source+':0:execute');
   assert.equal(opts.amounts.money,800);
   // This writer has no official installment contract: use the real
   // transfer to produce a provisional, unproved 600 effect.
   const r=base({...opts,amounts:{money:600}});
   assert.equal(r.paid.money,600);
   assert.deepEqual(balances(c),[400,1300,80],'the unproved partial effect exists inside the atomic scope');
   witnessed=true;
   return r;
 };
 try{
   const failed=toReview.write();
   assert(witnessed);assert(!failed.ok&&!failed.changed);
 }finally{treasury.transfer=base;}
 const original=g._npcActionState.politicalPending.find(p=>p.sourceId===source);
 assert.equal(original.status,'waiting');
 assert.equal(original.decision.actions[0].amounts.money,800,'never rewrite the authoritative ruling to 600 or invent an outstanding duty');
 assert.equal(toReview.w.book.list().length,0);
 assert.deepEqual(balances(c),[1000,700,80]);
 assert.equal(g._publicTreasuryTransfers?.length||0,0);
 assert.equal(c.TM.FactionOffices.seat(g,{faction:'fb',positionId:'vb'}).seat.holders[0].appointmentId,office+':0',
   'the failed mutation’s atomic writer leaves the earlier verified appointment intact');
 assert(g._npcActionState.receipts[JSON.stringify([office+':0','execute'])]);
 assert(!g._npcActionState.receipts[JSON.stringify([source+':0','execute'])]);
 console.log('PASS formal ruling remains 800 when an unproved 600 report is rejected within its own atomic writer');
}
async function perimeter(){
  const source='edge:test',tool='transferPublic';
  for(const legacy of [false,true]){
    const c=setup(),g=c.GM,[x]=g.adminHierarchy.fa.divisions;
    Object.assign(x.publicTreasury.money,{stock:61.01,available:61.01,quota:70});
    x.publicTreasury.grain={stock:90,available:80,thisTurnIn:6};
    x.publicTreasury.accounting={turnKey:'old:1'};
    await propose(c,cash,source,legacy);g.turn++;
    if(legacy)assert.equal(c.TM.PoliticalActions.flush(),1);
    else{
      const d=review(c,source,tool);d.show();
      const r=d.write();assert(r.changed,JSON.stringify(r));
      assert(d.close(d.w.book.list()[0].summary).ok);
    }
    assert.deepEqual(balances(c),[1.01,130,80]);
    assert.equal(x.publicTreasury.grain.stock,90);
    assert.equal(x.publicTreasury.grain.lastTurnIn,6);
    assert.equal(x.publicTreasury.grain.thisTurnIn,0);
  }
  for(const alias of ['mirror','grain','detail','other-currency']){
    const c=setup(),g=c.GM,[x,,z]=g.adminHierarchy.fa.divisions;
    if(alias==='mirror'){
      x.fiscal={ledgers:{money:{stock:100,available:100,used:0}}};
      z.fiscal={ledgers:{money:x.fiscal.ledgers.money}};
    }else if(alias==='grain'){
      x.publicTreasury.grain=z.publicTreasury.grain={stock:90,available:80,thisTurnIn:6};
      x.publicTreasury.accounting={turnKey:'old:1'};
    }else if(alias==='other-currency'){
      const sinks=x.publicTreasury.money.sinks={};
      x.publicTreasury.grain={stock:120,available:110,sinks};
      x.publicTreasury.accounting={turnKey:g.sid+':'+(g.turn+1)};
      x.publicTreasury.flowBasis='actual';
    }else x.publicTreasury.money.sinks=z.publicTreasury.money.sinks={};
    const prior=JSON.stringify(z),p=await propose(c,cash,source);
    assert(!p._reviewProof);
    g.turn++;
    assert(!c.TM.Referee.Pending.view(source));
    assert.equal(JSON.stringify(z),prior);
    if(alias==='other-currency')assert.deepEqual(x.publicTreasury.grain.sinks,{});
  }
  for(const cross of ['shared-id','bound','plain']){
    const c=setup(),g=c.GM;c.load('tm-fiscal-engine.js');
    const x=g.adminHierarchy.fa.divisions[0];
    const binding={role:'custodian',accountRefs:['region:甲州']};
    if(cross==='shared-id')c.fa.officeTree[0].positions.push({id:'vb',name:'甲簿',treasuryBinding:binding});
    if(cross==='bound')c.fb.officeTree[0].positions[1].treasuryBinding=binding;
    const p=await propose(c,seat,source);g.turn++;
    assert.equal(!!p._reviewProof,cross==='plain');
    const d=review(c,source,'fillVacancy');d.show();
    assert.equal(!!d.write().changed,cross==='plain');
    assert.equal(x.publicTreasury.handoverLog,undefined);
  }
  for(const change of ['power','binding','scope']){
    const c=setup(),auth=c.fa.officeTree[0].positions[0];
    if(change==='power')auth.powers.treasurySpend=false;
    if(change==='scope')auth.authorityScope={accountRefs:[cash.fromAccount]};
    if(change==='binding')auth.treasuryBinding={role:'none'};
    c.callAI=async()=>{
      auth.powers.treasurySpend=true;
      if(change==='scope')auth.authorityScope.accountRefs.push(cash.toAccount);
      if(change==='binding')auth.treasuryBinding={role:'custodian',accountRefs:[cash.fromAccount]};
      return JSON.stringify({actions:[cash]});
    };
    const r=await c.TM.Referee.Pending.plan('甲国',{actorId:'a',actingPositionId:'pa',sourceId:source,maxAttempts:1});
    assert(r.queued);assert(!c.GM._npcActionState.politicalPending[0]._reviewProof);
  }
  const c=setup(),g=c.GM;
  await propose(c,cash,source);g.turn++;
  const d=review(c,source,tool);d.show();
  g.nativeWorld={revokedAuthorityCharacters:['a']};
  assert(!d.write().ok);
  assert.deepEqual(balances(c),[100,70,80]);
  console.log('PASS 四位精度、财期、旧镜像和旁币种别名、交割全局唯一、请求前后同权与吊销');
}
async function liveChecks(){
  // 纯本地哨兵：只断言变更后绝不进入下一次调用，不采集对话内容。
  for(const mode of ['plain','journal','digest','no-crypto','summary']){
    const c=setup(),g=c.GM,R=c.TM.Referee;
    const doc={id:'control',title:'公文',description:'核原案',status:'pending',visibility:'public'};
    g.currentIssues=[doc];
    const a=R.Intake.prepare(),matter=a.docket.items().find(x=>x.kind==='signal').id;
    const opts={limits:{calls:2}};
    if(mode!=='plain')opts.journal={store:R.Journal.memoryStore(),world:'test',fingerprint:'live'};
    if(mode==='no-crypto')delete c.crypto;
    if(mode==='digest'){
      const old=c.crypto.subtle;let count=0;
      c.crypto={subtle:{digest:(...xs)=>{
        if(++count===2)doc.visibility='private';
        return old.digest(...xs);
      }}};
    }
    let calls=0;
    if(mode==='summary')Object.assign(opts,{context:{window:100000,reserve:1000},limits:{calls:3}});
    opts.call=async()=>({...answer('inspectMatter',{matter},++calls),usage:{context:100000}});
    opts.onEvent=e=>{
      if(mode!=='digest'&&e.type===(mode==='summary'?'summary':'request')&&calls===1)doc.visibility='private';
    };
    const run=scriptRun(c,a,[],opts);
    await assert.rejects(run.go(),/不能续办/);
    assert.equal(calls,1);
    assert.equal(run.receipts()[0].ok,true);
  }
  for(const action of [cash,seat]){
    const c=setup(),g=c.GM,R=c.TM.Referee,source='case:live';
    await propose(c,action,source);g.turn++;
    const a=R.Intake.prepare(),matter=a.docket.items().find(x=>x.kind==='decision').id;
    let calls=0;
    const run=scriptRun(c,a,[],{
      limits:{calls:3},call:async()=>{
        if(++calls===1)return answer('inspectMatter',{matter},calls);
        return answer(action===cash?'transferPublic':'fillVacancy',{matter,source},calls);
      },
      onEvent:e=>{
        if(e.type==='request'&&calls===2)(action===cash?c.a:c.subject).isHidden=true;
      }
    });
    await assert.rejects(run.go(),/不能续办/);
    assert.equal(calls,2);
    assert.equal(run.receipts()[1].changed,true);
    assert.equal(a.book.list().length,1);
  }
  console.log('PASS 同一会话每次发问前复核原案，实办后仍验当事人与权属');
}
async function main(){
  await liveChecks();await perimeter();await authoritativeShortfall();
  await replayTests();await rejectionTests();
  await docketTests();
  await gaps();
  for(const a of [cash,seat]){
    const c=setup(),g=c.GM,source='office:test:13',tool=a===cash?'transferPublic':'fillVacancy';
    const p=await propose(c,a,source);
    assert.ok(p._reviewProof,'原决定须有实证 '+tool);
    assert(!c.TM.Referee.Pending.view(source));
    g.turn++;
    const d=review(c,source,tool);
    assert.ok(d.id,tool+'未选案');
    assert.match(d.write().reason,/先看/);
    assert(!d.close('已经办妥').ok);
    assert(!d.write({amounts:{money:50}}).ok);
    const r=d.write();
    assert(r.changed,JSON.stringify(r));
    assert(!d.write().ok);
    const row=d.w.book.list()[0];
    assert.equal(row.actionId,source+':0');
    assert.equal(p.result.results[0].actionId,row.actionId);
    assert.equal(p.status,'completed');
    assert.equal(c.TM.PoliticalActions.flush(),0);
    assert(d.close(row.summary).ok);
    if(a===cash)assert.deepEqual(balances(c),[40,130,80]);
    else assert.equal(c.TM.FactionOffices.seat(g,{faction:'fb',positionId:'vb'}).seat.holders[0].appointmentId,row.actionId);
    console.log('PASS',tool,row.summary);
  }
}
if(require.main===module)main().catch(e=>{console.error(e);process.exitCode=1;});
module.exports={setup,propose,review,balances,cash,seat};
