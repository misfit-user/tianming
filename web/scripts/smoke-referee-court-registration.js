'use strict';
// Drive the normal approve and close handlers with only presentation/latency
// stubbed. No replacement for the write path, original court record or turn.
const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const {enter}=require('./lib-referee-rehearsal-storage');
const {tick}=require('./lib-storage-read-deadlines');
const copy=x=>JSON.parse(JSON.stringify(x)),rows=g=>g._courtResolutions||[];
const title='核对乡仓',body='复核乡仓原册，转承办回奏',secret='私册哨兵';
function court(w){
 const {c}=w;
 for(const file of ['tm-tax-policy.js','tm-imperial-orders.js','tm-edict-parser.js','tm-chaoyi.js','tm-chaoyi-changchao-adapter.js','tm-chaoyi-changchao.js','tm-chaoyi-changchao-flows.js','tm-referee-write-public-ledger.js'])c.load(file);
 Object.assign(c,{delay:async()=>{},addBubble(){},holdActions(){},runActionReactions:async()=>{},updateProgress(){},runNextItem:async()=>{},CY:{open:true}});
 if(!c.document.querySelectorAll)c.document.querySelectorAll=()=>[];
 const [state,agenda]=vm.runInContext('[state,AGENDA]',c);
 function prepare({extraItem={},post=false,second=false}={}){
  agenda.splice(0,agenda.length,{title,detail:body,presenter:'甲代表',dept:'仓司',type:'routine',controversial:1,...extraItem});
  if(second)agenda.push({...agenda[0],title:'另一项尚未办'});
  Object.assign(state,{_isPostTurn:post,_transcript:[],attendees:['甲代表'],currentIdx:0,done:false,decisions:[],_settling:null});
  c.CY.open=true;
  return state;
 }
 async function approve(action='approve',opts={},close=true){
  prepare(opts);
  await c.doAction(action);
  assert.equal(state.decisions.length,1);
  assert.equal(state.decisions[0].action,action);
  if(close)c._cc3_close();
  return w.game._courtRecords?.at(-1);
 }
 return {approve,prepare,state,agenda};
}
function judgment(w,pendingTurn,source,restrictedText=''){
 let reads=0,serial=0,actions;
 w.hook((conv,opt)=>{
  if(opt.id==='referee-chronicle'){
   assert.deepEqual(JSON.parse(conv.messages[0].text).rows,[]);
   return {ok:true,text:'{"order":[],"style":"annal"}',stop:'end_turn',assistant:{role:'assistant',text:'{"order":[],"style":"annal"}',toolCalls:[]}};
  }
  const last=conv.messages.at(-1);
  const material=JSON.stringify(conv.messages);
  assert.doesNotMatch(material,new RegExp(title+'|'+body+'|'+secret),'only status reaches the scoped judge');
  if(restrictedText)assert(!material.includes(restrictedText.slice(-32)),'the last words of the original are withheld even when the agenda exceeds 100 characters');
  if(conv.messages.length===1){
   const raw=conv.messages[0].text;
   actions=[];
   const items=Array.from(raw.matchAll(/^- (p\/\S+?)「([^\n]+?)」〔/gm),m=>m[1]);
   const newCase=items.find(id=>id.includes('/court-followup/'));
   assert.equal(!!newCase,w.game.turn===pendingTurn);
   assert(!conv.tools.some(x=>x.name==='courtStall'),'registering an approval does not expose another write port');
   if(newCase){
    assert(newCase.includes(encodeURIComponent(source)));
    actions.push(['inspectMatter',{matter:newCase}],['deferMatter',{matter:newCase,reason:'准奏原事仍待跟进'}]);
   }
   for(const matter of items.filter(id=>id.includes('/facet/')))
    actions.push(['closeMatter',{matter,account:'本期无事，因未见可核的新实账'}]);
  }else if(last.role==='tool'){
   const recv=last.results[0];
   assert(!recv.isError,recv.content);
   if(recv.name==='inspectMatter'){assert.match(recv.content,/原常朝已准奏.*待跟进/);reads++;}
  }
  const pending=actions.shift();
  const calls=pending?[{name:pending[0],input:pending[1],id:'court-source-'+(++serial)}]:[];
  return {ok:true,text:calls.length?'':'只依可核实账收束。',stop:calls.length?'tool_use':'end_turn',
   assistant:{role:'assistant',text:calls.length?'':'只依可核实账收束。',toolCalls:calls}};
 });
 return ()=>reads;
}
async function positive({abort=false,linked=false,late=false}={}){
 const w=await enter({partial:'court-source'}),{game,B,R,c,db}=w;
 const native=court(w);
 let agendaOpts={};
 if(linked){
  const task={id:'fixture-public-court-task',title,description:'请核乡仓',proposer:'甲代表',category:'仓司',status:'pending'};
  game.currentIssues=[task];
  const sources=c._cc2_collectAgendaSources({max:12,includeHeld:true});
  const row=sources.find(x=>x.ref===task.id);
  assert(row&&row.source==='御案时政');
  agendaOpts={extraItem:c._cc2_agendaSourceToItem(row,0)};
 }
 const call=await native.approve('approve',agendaOpts);
 assert(call.id&&call.decisions[0].approved===true,'normal approve and close write a real source id and the original approval flag');
 assert.equal(game._edictTracker.length,1);
 assert.equal(game._chaoyiPolicyActions[0].ok,false,'normal native approval had no deterministic policy effect in this fixture');
 assert.equal(rows(game).length,0,'at close, awaiting registration is not an implemented decision');
 const trackers=copy(game._edictTracker),origin=copy(call);
 const read=judgment(w,2,call.id);
 const decision=linked?agendaOpts.extraItem.detail:body;
 const expected={id:'cr_1_0',topic:title,forum:'常朝',decision,adoptedByEmperor:true,requiredActions:[decision],turn:1,status:'pending',sourceCourtId:call.id};
 const verify=(g,n)=>{
  assert.equal(g.turn,n);assert.equal(c.TM.SimTime.now(g),30*(n-1));
  assert.deepEqual(copy(rows(g)),[expected],'the only new entry is the genuine approval awaiting follow-up');
  assert.deepEqual(copy(g._courtRecords),[origin]);assert.deepEqual(copy(g._edictTracker),trackers);
  assert.doesNotMatch(JSON.stringify(g.shijiHistory),new RegExp(title+'|'+body));
  assert(!g._publicTreasuryTransfers?.length);
 };
 if(late){
  const update=c._endTurn_updateSystems;
  c._endTurn_updateSystems=async(...args)=>{
   await update(...args);
   verify(game,2);
   game._edictTracker[0].content+='；临写盘改原签';
  };
  assert.equal((await B.run(B.request().ticket)).state,'rolled-back',w.errors.join('\n'));
  assert.match(w.errors.join('\n'),/常朝准奏的新登记未能核对原正册与原命令凭据/);
  assert.equal(game.turn,1);
  assert.deepEqual(copy(rows(game)),[]);
  assert.deepEqual(copy(game._edictTracker),trackers);
  for(const key of ['autosave','slot_0'])assert.equal(await db.api.load(key),null);
 }else if(abort){
  const ledger=[...w.worldBooks.backings.values()][0];ledger.options.holdWrites=true;
  const waiting=()=>ledger.transactions.find(x=>x.mode==='readwrite'&&!x.aborted&&!x.finished);
  const attempt=B.run(B.request().ticket);
  await tick();assert(waiting());waiting().complete();await tick();
  assert(waiting());verify(game,2);waiting().abort();await tick();
  assert.equal((await attempt).state,'rolled-back',w.errors.join('\n'));
  assert.equal(game.turn,1);assert.deepEqual(copy(rows(game)),[]);
  assert.deepEqual(copy(game._courtRecords),[origin]);
  for(const slot of ['autosave','slot_0'])assert.equal(await db.api.load(slot),null);
  assert.equal(rows((await db.api.load('pre_endturn')).gameState.GM).length,0);
 }else{
  for(const n of [2,3]){
   const request=B.request(),res=await B.run(request.ticket);
   assert.equal(res.state,'committed',w.errors.join('\n'));
   verify(game,n);
   for(const slot of ['autosave','slot_0'])verify((await db.api.load(slot)).gameState.GM,n);
   assert.equal((await B.run(request.ticket)).state,'blocked','one turn ticket cannot register the same accepted approval again');
  }
  assert.equal(read(),1,'the next normal docket is able to consult the original case once, without claiming it was done');
 }
 assert.equal(w.online(),0);
}
async function excluded(flaw){
 const w=await enter({partial:'court-source-negative'}),{game,B,db,c}=w,native=court(w);
 let stamp;
 if(flaw==='forged'){
  const state=native.prepare();
  state.decisions.push({action:'approve',label:'准奏',item:{title,detail:body,presenter:'甲代表'}});
  state.currentIdx=1;
  c._cc3_close();
  stamp=game._courtRecords[0];
  assert.equal(stamp.decisions[0].approved,true,'a shaped court record alone cannot prove the native approval');
 }else{
  const opts=flaw==='private'?{extraItem:{private:true,detail:secret}}:
    flaw==='incomplete'?{second:true}:
    flaw==='post'?{post:true}:
    ['linked-private','linked-changed'].includes(flaw)?{extraItem:{_fallback:true,_source:'御案时政',_sourceRef:'private-origin'}}:
    flaw==='empty-fallback'?{extraItem:{_fallback:true}}:{};
  if(['linked-private','linked-changed'].includes(flaw))
   game.currentIssues=[{id:'private-origin',title:secret,visibility:flaw==='linked-private'?'hidden':'public',status:'pending'}];
  stamp=await native.approve(flaw==='held'?'hold':'approve',opts);
  if(flaw==='incomplete')assert(stamp.id,'interrupted meeting can still write the record but cannot register');
  if(flaw==='linked-private')assert(stamp.id,'the legacy agenda projection had dropped the original privacy field');
  if(flaw==='linked-changed')game.currentIssues[0].visibility='hidden';
  if(flaw==='changed-record')stamp.adopted[0].content+='；改接了原文';
  if(flaw==='duplicate-source')game._courtRecords.push(copy(stamp));
  if(flaw==='duplicate-tracker')game._edictTracker.push(copy(game._edictTracker[0]));
  if(flaw==='already-registered'){
   game._courtResolutions=[{id:'cr_1_0',topic:title,forum:'常朝',decision:body,adoptedByEmperor:true,
    requiredActions:[body],turn:1,status:'pending',sourceCourtId:stamp.id}];
  }
 }
 const prior=copy(rows(game));
 judgment(w,0,'');
 const result=await B.run(B.request().ticket);
 assert.equal(result.state,'committed',w.errors.join('\n'));
 assert.equal(game.turn,2);
 for(const saved of [game,...(await Promise.all(['autosave','slot_0'].map(k=>db.api.load(k)))).map(x=>x.gameState.GM)])
  assert.deepEqual(copy(rows(saved)),prior,flaw);
 assert.equal(w.online(),0);
}
// Use the bundled late-Tang source verbatim and the production agenda, not a
// short replacement or invented extension. Only the world/presentation are small.
function realAgenda(w){
 const {game,c}=w;
 const dir=path.resolve(__dirname,'../../scenarios');
 const file=fs.readdirSync(dir).find(x=>x.startsWith('晚唐')&&x.endsWith('（官方）.json'));
 const source=JSON.parse(fs.readFileSync(path.join(dir,file),'utf8'));
 assert.equal(source.id,game.sid);
 const row=source.currentIssues.find(x=>x.id==='tang21-issue-spring-exam');
 assert(row,'unmodified original official matter exists');
 game.currentIssues=[row];
 const src=c._cc2_collectAgendaSources({max:12,includeHeld:true}).find(x=>x.ref===row.id);
 assert(src,'actual source collector sees the official issue');
 const a=c._cc2_agendaSourceToItem(src,0);
 a.presenter='甲代表'; // the local active NPC used by the existing fixture
 assert(a.detail.length>100&&a.detail.length<=128,a.detail.length);
 return a;
}
async function officialLong(kind='good'){
 const w=await enter({partial:'court-long-official'}),{game,B,db,c,R}=w;
 const native=court(w),item=realAgenda(w),exact=item.title+'：'+item.detail;
 c.P.conf.courtResolutionMaxAge=2;
 if(kind==='normal')R.Rehearsal.retire();
 await native.approve('approve',{extraItem:item},false);
 assert.equal(game._edictTracker.at(-1).content,exact,'native approval carries the exact longer document before close');
 assert.equal(game._chaoyiPolicyActions.at(-1).ok,false);
 if(kind==='wrong')game._edictTracker.at(-1).content+='改';
 if(kind==='renamed')native.state.decisions[0].item.title+='误题';
 if(kind==='missing')game._edictTracker.length=0;
 c._cc3_close();
 const record=game._courtRecords.at(-1);
 if(kind==='normal'){
  assert.equal(record.adopted[0].content,item.title+'：'+item.detail.slice(0,100));
  assert.equal(record.id,undefined,'ordinary long court record and its old projection policy stay unchanged');
  return;
 }
 if(kind!=='good'){
  assert.equal(record.id,undefined,'a long source cannot be recovered from a truncated or wrong original');
  judgment(w,0,'',item.detail);
  assert.equal((await B.run(B.request().ticket)).state,'committed',w.errors.join('\n'));
  for(const slot of ['autosave','slot_0'])assert.equal(rows((await db.api.load(slot)).gameState.GM).length,0);
  assert.equal(w.online(),0);
  return;
 }
 assert.match(record.id,/^cc3_1_\d+$/);
 assert.equal(record.adopted[0].content,exact,'sealed genuine approval survives native close without truncation');
 const count=judgment(w,2,record.id,item.detail);
 for(const n of [2,3,4]){
  assert.equal((await B.run(B.request().ticket)).state,'committed',w.errors.join('\n'));
  for(const slot of ['autosave','slot_0']){
   const g=(await db.api.load(slot)).gameState.GM;
   assert.equal(g.turn,n);
   assert.equal(rows(g).length,1);
   assert.equal(rows(g)[0].sourceCourtId,record.id);
   assert.equal(rows(g)[0].decision,item.detail);
   assert.deepEqual(copy(rows(g)[0].requiredActions),[item.detail]);
   assert.equal(rows(g)[0].status,n===4?'lapsed':'pending');
   assert.equal(g._courtRecords[0].adopted[0].content,exact);
   assert.equal(g._edictTracker[0].content,exact);
   assert.doesNotMatch(JSON.stringify(g.shijiHistory),new RegExp(item.title));
  }
  if(n===2){
   // Old generic court-stall policy must not be widened along with read-only intake.
   assert(R.CourtStall.view('cr_1_0').error);
  }
 }
 assert.equal(count(),1);assert.equal(w.online(),0);
 console.log('PASS original late-Tang court item of '+item.detail.length+' characters: exact native approval, original two slots, status-only follow-up and expiry');
}
async function multiCourt(mode='good'){
 const w=await enter({partial:'court-multi-official'}),{game,B,db,c,R}=w,native=court(w);
 const approved=realAgenda(w);
 const skip={title:mode==='same-title'?approved.title:secret,detail:'同殿另一项',dept:'户部',presenter:'甲代表',controversial:1,private:true};
 const rejected={...skip,title:mode==='two-same'?approved.title:'另议漕册',detail:'此项尚须核卷',
  presenter:mode==='two-different'?'联络人':skip.presenter,private:false};
 const held={...rejected,title:'候原卷再议'};
 if(mode==='normal')R.Rehearsal.retire();
 c.P.conf.courtResolutionMaxAge=2;
 native.prepare();
 native.state.attendees.push('联络人');
 native.agenda.splice(0,native.agenda.length,skip,approved,rejected,held);
 if(mode==='private-only')approved.private=true;
 await c.onAnnounceChoice('skip');
 await c.doAction('approve');
 if(mode!=='incomplete'){
  await c.doAction(['two-different','two-same'].includes(mode)?'approve':'reject');
  await c.onAnnounceChoice('hold');
  assert.equal(native.state.currentIdx,native.agenda.length);
 }
 c._cc3_close();
 const record=game._courtRecords.at(-1);
 assert.deepEqual(Array.from(record.decisions,x=>x.action),mode==='incomplete'?['skip','approve']:
   ['skip','approve',['two-different','two-same'].includes(mode)?'approve':'reject','hold']);
 if(mode==='normal'){assert.equal(record.id,undefined,'ordinary mixed court has exactly the old record shape');return;}
 if(!['good','altered','aborted'].includes(mode)){
  assert.equal(record.id,undefined,'no unique completed public approval matching this court');
  judgment(w,0,'',approved.detail);
  assert.equal((await B.run(B.request().ticket)).state,'committed',w.errors.join('\n'));
  assert.equal(rows(game).length,0,mode);
  for(const slot of ['autosave','slot_0'])assert.equal(rows((await db.api.load(slot)).gameState.GM).length,0);
  return;
 }
 assert.match(record.id,/^cc3_1_\d+$/,'the actual whole mixed meeting seals only its one genuine approval');
 assert.deepEqual(Array.from(record.decisions,x=>x.approved===true),[false,true,false,false]);
 assert.equal(record.decisions[1].source_court_id,record.id);
 assert.equal(record.adopted[0].content,approved.title+'：'+approved.detail);
 const count=judgment(w,mode==='altered'?0:2,record.id,approved.detail);
 if(mode==='altered'){
  record.decisions[0].action='approve';
  assert.equal((await B.run(B.request().ticket)).state,'committed',w.errors.join('\n'));
  assert.equal(rows(game).length,0,'tampering with the other decision to create ambiguity cannot reuse the one seal');
 }else{
  const verify=(state,n)=>{
   assert.equal(state.turn,n);assert.equal(c.TM.SimTime.now(state),30*(n-1));
   assert.equal(rows(state).length,1);
   assert.equal(rows(state)[0].sourceCourtId,record.id);
   assert.equal(rows(state)[0].topic,approved.title);
   assert.equal(rows(state)[0].decision,approved.detail);
   assert.equal(rows(state)[0].status,n===4?'lapsed':'pending');
   assert.doesNotMatch(JSON.stringify(state.shijiHistory),new RegExp(approved.title+'|'+secret));
  };
  if(mode==='aborted'){
   const ledger=[...w.worldBooks.backings.values()][0];ledger.options.holdWrites=true;
   const waiting=()=>ledger.transactions.find(x=>x.mode==='readwrite'&&!x.aborted&&!x.finished);
   const pending=B.run(B.request().ticket);
   await tick();assert(waiting());waiting().complete();await tick();assert(waiting());
   verify(game,2);waiting().abort();await tick();
   assert.equal((await pending).state,'rolled-back',w.errors.join('\n'));
   assert.equal(game.turn,1);assert.equal(rows(game).length,0);
   assert.equal(game._courtRecords[0].id,record.id,'the genuine approved agenda survives withdrawal of the speculative round');
   for(const slot of ['autosave','slot_0'])assert.equal(await db.api.load(slot),null);
  }else{
   for(const n of [2,3,4]){
    assert.equal((await B.run(B.request().ticket)).state,'committed',w.errors.join('\n'));
    verify(game,n);
    for(const slot of ['autosave','slot_0'])verify((await db.api.load(slot)).gameState.GM,n);
    assert(R.CourtStall.view('cr_1_0').error,'generic writing is not opened for a mixed court');
   }
   assert.equal(count(),1);
  }
 }
 assert.equal(w.online(),0);
}

async function splitOfficial(mode='good'){
 const w=await enter({partial:'court-split-official'}),{game,B,db,c,R}=w,native=court(w);
 const dir=path.resolve(__dirname,'../../scenarios');
 const original=JSON.parse(fs.readFileSync(path.join(dir,fs.readdirSync(dir).find(x=>x.startsWith('晚唐')&&x.endsWith('（官方）.json'))),'utf8'));
 const executed=mode==='executed-sibling';
 const refs=['tang21-issue-spring-exam',executed?'tang21-issue-jianghan':'tang21-issue-religious-land',
  'tang21-issue-south-sea',executed?'tang21-issue-religious-land':'tang21-issue-jianghan'];
 assert.equal(original.id,game.sid);
 game.currentIssues=refs.map(id=>original.currentIssues.find(row=>row.id===id));
 assert(game.currentIssues.every(Boolean),'four unmodified same-book official opening originals exist');
 const chars=vm.runInContext('CHARS',c);
 Object.assign(chars,{'甲代表':{dept:'贡举'},'联络人':{dept:game.currentIssues[1].category}});
 const agenda=Array.from(await c._cc3_buildAgendaFromGM());
 assert.equal(agenda.length,4,'the actual no-model agenda generator should see the four unmodified sources');
 const [first,second]=refs.slice(0,2).map(id=>agenda.find(row=>row._sourceRef===id));
 assert(first&&second&&first.title!==second.title&&first.detail!==second.detail&&first.presenter!==second.presenter);
 assert([first,second].every(row=>row._source==='御案时政'&&row.detail.length>100&&row.detail.length<=128));
 c.P.conf.courtResolutionMaxAge=2;
 c.Math.random=()=>0.5;
 native.prepare();
 native.state.attendees.push('联络人');
 native.agenda.splice(0,native.agenda.length,...agenda);
 if(mode==='normal')R.Rehearsal.retire();
 if(mode==='same-origin')second._sourceRef=first._sourceRef;
 if(mode==='duplicate-original')game.currentIssues.push({...game.currentIssues[1]});
 if(mode==='private-source')game.currentIssues[1].private=true;
 for(const row of agenda){
  if(row===first||row===second)await c.doAction('approve');
  else await c.onAnnounceChoice(row._sourceRef===refs[2]?'skip':'hold');
 }
 assert.equal(native.state.currentIdx,agenda.length);
 const trackers=[first,second].map(row=>game._edictTracker.find(t=>t.content===row.title+'：'+row.detail&&t.assignee===row.presenter));
 assert.equal(trackers.length,2);
 assert(trackers[0]?.status==='pending'&&trackers[0]._policyApplied===false);
 assert.equal(trackers[1]?.status,executed?'executed':'pending',JSON.stringify(game._edictTracker));
 assert.equal(trackers[1]._policyApplied,executed);
 assert.notEqual(trackers[0].id,trackers[1].id,'each approval has its own native order receipt');
 c._cc3_close();
 const source=game._courtRecords.at(-1);
 assert.equal(source.decisions.filter(d=>d.action==='approve').length,2);
 assert.equal(source.adopted.length,2);
 if(['normal','same-origin','duplicate-original','private-source','executed-sibling'].includes(mode)){
  assert.equal(source.id,undefined,'two unchecked or overlapping entries do not receive an official follow-up link');
  if(mode==='normal'){
   for(const row of [first,second])assert(source.adopted.some(a=>a.content===row.title+'：'+row.detail.slice(0,100)));
   assert.equal(w.online(),0);return;
  }
  judgment(w,0,'');
  assert.equal((await B.run(B.request().ticket)).state,'committed',w.errors.join('\n'));
  for(const g of [game,(await db.api.load('autosave')).gameState.GM,(await db.api.load('slot_0')).gameState.GM]){
   assert.equal(rows(g).length,0,mode);
   if(executed)assert.equal(g._edictTracker.find(t=>t.id===trackers[1].id).status,'executed','the native already executed approval is not undone or re-opened');
  }
  assert.equal(w.online(),0);return;
 }
 assert.match(source.id,/^cc3_1_\d+$/,'two independent public original approvals can be registered from one closed meeting');
 for(const row of [first,second]){
  assert(source.adopted.some(a=>a.content===row.title+'：'+row.detail));
  const entry=source.decisions.find(x=>x.title===row.title);
  assert.equal(entry.source_court_id,source.id);
  assert.equal(entry.source_court_item_id,row._sourceRef);
 }
 if(mode==='same-closed-id')source.decisions.find(x=>x.title===second.title).source_court_item_id=first._sourceRef;
 if(mode==='source-replaced')game.currentIssues[1]={...game.currentIssues[1],description:'同号更换的材料不另准奏'};
 const results=[],seen=new Set();
 let queue=[],serial=0;
 const expected=mode==='same-closed-id'?[]:mode==='source-replaced'?[first]:[first,second];
 w.hook((conv,opt)=>{
  if(opt.id==='referee-chronicle'){
   assert.deepEqual(JSON.parse(conv.messages[0].text).rows,[]);
   return {ok:true,text:'{"order":[],"style":"annal"}',stop:'end_turn',assistant:{role:'assistant',text:'{"order":[],"style":"annal"}',toolCalls:[]}};
  }
  if(conv.messages.length===1){
   const items=Array.from(conv.messages[0].text.matchAll(/^- (p\/\S+?)「([^\n]+?)」〔/gm),m=>m[1]);
   const own=items.filter(key=>key.includes('/court-followup/'));
   assert.equal(own.length,game.turn===2?expected.length:0,'same court ID does not merge the independent case keys or append a false case');
   assert.equal(new Set(own).size,own.length);
   assert(!conv.tools.some(t=>t.name==='courtStall'));
   queue=own.flatMap(matter=>[['inspectMatter',{matter}],['deferMatter',{matter,reason:'原准奏待跟进'}]]).concat(
    items.filter(id=>id.includes('/facet/')).map(matter=>['closeMatter',{matter,account:'本期无事，因未见可核的新实账'}]));
  }else if(conv.messages.at(-1).role==='tool'){
   const result=conv.messages.at(-1).results[0];assert(!result.isError,result.content);
   if(result.name==='inspectMatter'){
    assert.match(result.content,/原常朝已准奏.*待跟进.*不作已执行/);
    const id=result.content.match(/cr_1_\d+/)?.[0];assert(id);assert(!seen.has(id));seen.add(id);results.push(id);
    for(const row of agenda){
     assert(!result.content.includes(row.title));assert(!result.content.includes(row.detail));assert(!result.content.includes(row._sourceRef));
    }
   }
  }
  const next=queue.shift(),toolCalls=next?[{name:next[0],input:next[1],id:'split-court-'+(++serial)}]:[];
  return {ok:true,text:'',stop:next?'tool_use':'end_turn',assistant:{role:'assistant',text:next?'':'依可核实账户收束。',toolCalls}};
 });
 if(mode==='aborted'){
  const ledger=[...w.worldBooks.backings.values()][0];ledger.options.holdWrites=true;
  const waiting=()=>ledger.transactions.find(x=>x.mode==='readwrite'&&!x.aborted&&!x.finished);
  const promise=B.run(B.request().ticket);
  await tick();assert(waiting());waiting().complete();await tick();assert(waiting());
  assert.equal(rows(game).length,2);waiting().abort();await tick();
  assert.equal((await promise).state,'rolled-back',w.errors.join('\n'));
  assert.equal(game.turn,1);assert.equal(rows(game).length,0);assert.equal(game._courtRecords[0].id,source.id);
  for(const slot of ['autosave','slot_0'])assert.equal(await db.api.load(slot),null);
  assert.equal(w.online(),0);return;
 }
 for(const n of [2,3,4]){
  assert.equal((await B.run(B.request().ticket)).state,'committed',w.errors.join('\n'));
  for(const g of [game,(await db.api.load('autosave')).gameState.GM,(await db.api.load('slot_0')).gameState.GM]){
   assert.equal(g.turn,n);assert.equal(c.TM.SimTime.now(g),30*(n-1));
   assert.equal(rows(g).length,expected.length);
   for(const item of expected){
    const row=rows(g).find(x=>x.sourceCourtItemId===item._sourceRef);assert(row);
    assert.equal(row.sourceCourtId,source.id);assert.equal(row.title,undefined);assert.equal(row.topic,item.title);
    assert.equal(row.decision,item.detail);assert.equal(row.status,n===4?'lapsed':'pending');
   }
   for(const item of agenda)assert(!JSON.stringify(g.shijiHistory).includes(item.title));
   assert.equal(g._publicTreasuryTransfers?.length||0,0);
  }
  for(const row of rows(game))assert(R.CourtStall.view(row.id).error,'ordinary case writing is not expanded');
 }
 assert.deepEqual(results.sort(),Array.from(rows(game),r=>r.id).sort(),'two case keys each read exactly one distinct source');
 assert.equal(w.online(),0);
}
if(require.main===module)(async()=>{
 if(process.argv.includes('--split-only')){await splitOfficial();console.log('PASS distinct original approvals under one native scene');return;}
 await positive();
 await positive({linked:true});
 await positive({abort:true});
 await positive({late:true});
 for(const flaw of ['private','linked-private','linked-changed','empty-fallback','incomplete','post','held','forged','changed-record','duplicate-source','duplicate-tracker','already-registered'])
  await excluded(flaw);
 console.log('PASS original approve and complete close register once; next-turn docket reads only the pending status');
 for(const kind of ['good','wrong','renamed','missing','normal'])await officialLong(kind);
 console.log('PASS canonical write abort, incomplete/private meetings, fabricated or changed sources and duplicates do not publish a new entry');
 for(const mode of ['good','same-title','two-same','two-different','private-only','incomplete','altered','aborted','normal'])await multiCourt(mode);
 console.log('PASS complete mixed court follows the sole genuine visible approval; ordinary rounds, ambiguous, private, rejected and retained decisions are unchanged');
 for(const mode of ['good','normal','same-origin','duplicate-original','private-source','executed-sibling','same-closed-id','source-replaced','aborted'])await splitOfficial(mode);
 console.log('PASS two distinct genuine public originals each retain exactly one status-only follow-up under the same closed scene');
})().catch(e=>{console.error(e.stack);process.exitCode=1;});
