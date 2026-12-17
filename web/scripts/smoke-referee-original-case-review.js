'use strict';
// Real isolated traditional turn, original case generator/writer, local fixed responses only.
const assert=require('node:assert/strict');
const {reviewWorld}=require('./lib-referee-rehearsal-storage');
const {tick}=require('./lib-storage-read-deadlines');
const copy=x=>JSON.parse(JSON.stringify(x));
const answer=(text='',calls=[])=>({ok:true,text,assistant:{role:'assistant',text,toolCalls:calls},stop:calls.length?'tool_use':'end_turn'});
function scripted(w,chosen,forbidden,relatedDays,{probes=false,other=null}={}){
 const {game}=w;
 let priorRound,steps,serial=0,stories=0,sawNext=0,observed=[];
 const rowRef=x=>encodeURIComponent('caseReview:'+x.id);
 const reply=(conv,opts)=>{
  if(opts.id==='referee-chronicle'){
    const p=JSON.parse(conv.messages[0].text);
    assert.deepEqual(p.rows,[],'setting a deadline must not be presented to the historian as an executed ruling');
    stories++;return answer(JSON.stringify({style:'annal',order:[]}));
  }
  const last=conv.messages.at(-1);
  if(game.turn!==priorRound){
   priorRound=game.turn;steps=[];
   const listing=conv.messages[0].text;
   assert(!listing.includes('HIDDEN_W08_FIXTURE'));
   for(const row of forbidden)assert(!listing.includes(rowRef(row)));
   const items=Array.from(listing.matchAll(/^- (p\/\S+?)「([^\n]+?)」〔/gm),m=>m[1]);
   const target=items.find(x=>x.endsWith(rowRef(chosen)));
   if(game.turn===1){
    assert(target,'the authentic unresolved original impeachment must be offered in the normal docket');
    assert(conv.tools.some(x=>x.name==='case_review'),'the existing W08 tool must be available');
    const exact={caseId:chosen.id,afterDays:relatedDays,matter:target};
    const facet=items.find(x=>x.includes('/facet/'));
    if(probes){
     const unrelated=items.find(x=>x.endsWith(rowRef(other)));
     assert(unrelated);
     steps.push(['case_review',exact,/先调卷/],['inspectMatter',{matter:target},/待决弹章/],
       ['case_review',{...exact,matter:facet},/不属/],
       ['case_review',{...exact,matter:unrelated},/不属/],
       ['case_review',{...exact,caseId:'forged-original'},/不属/],
       ['case_review',{...exact,afterDays:0},/1 至/],
       ['case_review',{...exact,payload:{run:'NOT_A_REAL_EFFECT'}},/没有这个参数/]);
    }else steps.push(['inspectMatter',{matter:target},/待决弹章/]);
    steps.push(['case_review',exact,/未处置原案/]);
    if(probes)steps.push(['case_review',exact,/不重复立限/],
      ['closeMatter',{matter:target,account:'此案已定谳，涉案者已领罚'},/原案仍未处置/],
      ['deferMatter',{matter:target,reason:'等原案复核'},/原案未处置/]);
   }else{
    assert.equal(target,undefined,'an enrolled one-time deadline must not be offered for a second write');
    assert(!conv.tools.some(x=>x.name==='case_review')||items.some(x=>x.includes('/case-review-plan/')));
    const arrived=items.find(x=>x.endsWith(encodeURIComponent('timeline:case-review:'+chosen.id)));
    if(2*(game.turn-1)>=relatedDays){
     assert(arrived,'on first eligible day the exact original arrives as pending review');sawNext++;
    }else assert(!arrived);
   }
   for(const matter of items){
    if(matter.includes('/case-review-plan/'))continue; // optional; leave unscheduled cases pending
    if(matter.includes('/facet/'))steps.push(matter.endsWith('facet%3A4')&&game.turn===1&&probes?
      ['deferMatter',{matter,reason:'只立限，尚未查实原案'},/留案/]:
      ['closeMatter',{matter,account:'本期无事，因本面未见可核新账'},/已结/]);
    else steps.push(['deferMatter',{matter,reason:'等待原案复核，不做处置'},/留案/]);
   }
  }
  if(last.role==='tool'){
   const got=last.results[0];
   const expected=observed.at(-1);
   assert.equal(got.name,expected[0]);assert.match(got.content,expected[2]);
   const reject=expected[0]==='case_review'&&!expected[2].source.includes('未处置原案')||
                expected[0]==='closeMatter'&&expected[1].account.includes('已定谳');
   assert.equal(!!got.isError,reject,got.content);
  }
  if(!steps.length)return answer('其余留案，不添原案处理结果。');
  const cmd=steps.shift();observed.push(cmd);
  return answer('',[{name:cmd[0],input:cmd[1],id:'w08-'+(++serial)}]);
 };
 w.hook((...args)=>{try{return reply(...args);}catch(e){console.error(e.stack);throw e;}});
 return {stories:()=>stories,sawNext:()=>sawNext};
}
async function main(){
 const w=await reviewWorld(),{c,game,B,t,db,makeCase}=w;
 const due=makeCase(),other=makeCase(),hidden=makeCase(),missing=makeCase(),closed=makeCase();
 const savedOriginal=copy(due),eventQueue=[],otherOriginal=copy(other);
 game.evtLog.find(x=>x.ref===hidden.id).audience='private';
 game.evtLog.find(x=>x.ref===hidden.id).text='HIDDEN_W08_FIXTURE';
 game.evtLog=game.evtLog.filter(x=>x.ref!==missing.id);
 closed.status='resolved';
 const ordinary=t.schedule(game,{id:'unrelated-case-calendar',kind:'arrival',visibility:'public',afterDays:1,payload:{eventText:'DO_NOT_RUN'}});
 assert(ordinary.ok);
 let effects=0;t.registerHandler('arrival',()=>{effects++;return {ok:true};});
 c.GameEventBus={emit(name,data){if(name.startsWith('timeline:'))eventQueue.push([name,data]);}};
 const progress=scripted(w,due,[hidden,missing,closed],3,{probes:true,other});
 const key='case-review:'+due.id;
 for(const round of [1,2,3]){
  assert.equal((await B.run(B.request().ticket)).state,'committed',w.errors.join('\n'));
  for(const world of [game,...(await Promise.all(['autosave','slot_0'].map(id=>db.api.load(id)))).map(x=>x.gameState.GM)]){
   assert.equal(world.turn,round+1);assert.equal(c.TM.SimTime.now(world),round*2);
   const tl=world.timeline,p=tl.entries.filter(x=>x.id===key),q=tl.pendingReview.filter(x=>x.id===key),h=tl.history.filter(x=>x.id===key);
   assert.equal(p.length,round===1?1:0);assert.equal(q.length,round>=2?1:0);assert.equal(h.length,q.length);
   if(round===1){
    assert.equal(p[0].day,3);assert.equal(p[0].payload,null);
    assert.equal(p[0].source.matterId,'p/1/case-review-plan/'+encodeURIComponent('caseReview:'+due.id));
   }else{
    assert.equal(q[0].resolvedDay,4);assert.match(q[0].reason,/未作原案处置/);assert.equal(h[0].receipt,null);
   }
   assert.deepEqual(copy(world.corruption.activeCases.find(x=>x.id===due.id)),savedOriginal);
   assert.deepEqual(copy(world.corruption.activeCases.find(x=>x.id===other.id)),otherOriginal);
   assert.deepEqual(copy(tl.entries.find(x=>x.id===ordinary.id)),copy(ordinary.entry));
   assert.deepEqual(Object.keys(tl.caseReviewOnce),[key]);
   assert.doesNotMatch(JSON.stringify(world.shijiHistory),/定谳|领罚|HIDDEN_W08_FIXTURE|限期复核/);
   const before=JSON.stringify(tl);
   assert.equal(t.advanceCaseReviewDeadlines(world,round*2).dueCount,0);
   assert.equal(JSON.stringify(tl),before,'exact date on saved bytes has no additional arrival');
  }
 }
 assert.equal(progress.stories(),3);assert.equal(progress.sawNext(),1);
 assert.equal(effects,0);assert.equal(eventQueue.length,0);assert.equal(w.online(),0);
 console.log('PASS original W08 normal turn sets only a valid impeachment deadline once and never claims an adjudication');
}
async function sameRound({hidden=false,abort=false}={}){
 const w=await reviewWorld(),{c,game,B,t,db,makeCase}=w;
 const row=makeCase(),key='case-review:'+row.id,events=[];
 const original=copy(row);
 scripted(w,row,[],1);
 c.GameEventBus={emit(name){if(name.startsWith('timeline:'))events.push(name);}};
 if(hidden){
  const update=c._endTurn_updateSystems;
  c._endTurn_updateSystems=async(...args)=>{
   await update(...args);
   game.evtLog.find(x=>x.ref===row.id).visibility='hidden';
  };
 }
 const verify=world=>{
  assert.equal(world.turn,2);assert.equal(c.TM.SimTime.now(world),2);
  assert.deepEqual(copy(world.corruption.activeCases.find(x=>x.id===row.id)),original);
  const tl=world.timeline,p=tl.entries.filter(x=>x.id===key),q=tl.pendingReview.filter(x=>x.id===key),h=tl.history.filter(x=>x.id===key);
  assert.equal(p.length,0);assert.equal(h.length,1);assert.equal(q.length,1);
  assert.equal(tl.caseReviewOnce[key],true);
  assert.equal(h[0].status,hidden?'invalidated':'executed');
  assert.equal(h[0].visibility,hidden?'hidden':'public');assert.equal(h[0].day,1);assert.equal(h[0].resolvedDay,2);
  assert.equal(h[0].receipt,null);
  if(hidden){assert.equal(q[0].status,'invalidated');assert.equal(q[0].summary,'');}
  else assert.match(q[0].reason,/未作原案处置/);
 };
 const ledger=[...w.worldBooks.backings.values()][0];
 if(abort)ledger.options.holdWrites=true;
 const run=B.run(B.request().ticket);
 if(abort){
  const pending=()=>ledger.transactions.find(x=>x.mode==='readwrite'&&!x.aborted&&!x.finished);
  await tick();assert(pending(),'original pre-turn save begins');pending().complete();await tick();
  assert(pending(),'final dual-slot save begins only after native date and handoff');
  verify(game);assert.deepEqual(events,[]);
  pending().abort();await tick();
  assert.equal((await run).state,'rolled-back',w.errors.join('\n'));
  assert.equal(game.turn,1);assert.equal(c.TM.SimTime.now(game),0);
  assert.deepEqual(copy(game.corruption.activeCases.find(x=>x.id===row.id)),original);
  for(const world of [game,(await db.api.load('pre_endturn')).gameState.GM]){
   assert(!world.timeline?.caseReviewOnce?.[key]);
   assert(!t.listPending(world).some(x=>x.id===key)&&!t.listPendingReview(world).some(x=>x.id===key));
  }
  for(const slot of ['autosave','slot_0'])assert.equal(await db.api.load(slot),null);
 }else{
  assert.equal((await run).state,'committed',w.errors.join('\n'));
  verify(game);
  for(const slot of ['autosave','slot_0'])verify((await db.api.load(slot)).gameState.GM);
 }
 assert.deepEqual(events,[]);assert.equal(w.online(),0);
}
(async()=>{
 await main();
 await sameRound();
 await sameRound({hidden:true});
 await sameRound({abort:true});
 console.log('PASS same-turn W08 maturity, hidden-source invalidation, and atomic rollback leave no false settlement');
})().catch(e=>{console.error(e.stack);process.exitCode=1;});
