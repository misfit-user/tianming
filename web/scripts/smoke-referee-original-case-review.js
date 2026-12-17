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
   assert(!listing.includes('RAW_W08_FIXTURE'));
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
     if(probes){
      steps.push(['inspectMatter',{matter:arrived},/原公开待决弹章.*第 3 日复核.*第 4 日回案.*未作原案处置/]);
      if(conv.tools.some(x=>x.name==='case_review'))
       steps.push(['case_review',{caseId:chosen.id,afterDays:1,matter:arrived},/不属/]);
      steps.push(['closeMatter',{matter:arrived,account:'此案已定谳，涉案者已领罚'},/只供调卷/]);
     }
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
   assert.doesNotMatch(got.content,/HIDDEN_W08_FIXTURE|RAW_W08_FIXTURE/);
   if(got.name==='inspectMatter'&&expected[1].matter.includes('/review/')){
    const notice=game.evtLog.find(x=>x.ref===chosen.id&&x.type==='告状');
    assert(got.content.includes(chosen.id)&&got.content.includes(notice.text),'only this case gives the real public notice');
    if(other)assert(!got.content.includes(other.id));
   }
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
 due.evidence='RAW_W08_FIXTURE 仅限案底';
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
   const dossier=t.caseReviewDossier(world,key);
   if(round===1)assert.equal(dossier,null,'future source is not a due dossier');
   else assert.deepEqual(copy(dossier),{id:due.id,title:t.caseReviewView(world,due.id).title,
    notice:t.caseReviewView(world,due.id).text,dueDay:3,reviewDay:4});
   assert.equal(JSON.stringify(tl),before,'reading the original notice does not mark it reviewed or consume its docket entry');
  }
 }
 const ordinaryIntake=c.TM.Referee.Intake.prepare(),ordinaryMatter=ordinaryIntake.docket.items().find(x=>x.kind==='review'&&x.keys.includes('timeline:'+key));
 assert(ordinaryMatter,'ordinary compatibility review stays visible as before');
 const guard=ordinaryIntake.tools.find(x=>x.name==='inspectMatter');
 assert.equal(guard.handler({matter:ordinaryMatter.id},{docket:ordinaryIntake.docket}).text,'到期待复核\n待复核');
 const variants=[
  x=>x.timeline.pendingReview.push(copy(x.timeline.pendingReview[0])),
  x=>x.timeline.history.push(copy(x.timeline.history[0])),
  x=>x.corruption.activeCases.push(copy(x.corruption.activeCases[0])),
  x=>x.evtLog.push(copy(x.evtLog.find(e=>e.ref===due.id&&e.type==='告状'))),
  x=>{delete x.timeline.caseReviewOnce[key];},
  x=>x.timeline.history[0].receipt={outcome:'someone-already-decided'},
  x=>{for(const row of [x.timeline.history[0],x.timeline.pendingReview[0]])row.source.matterId='p/1/case-review-plan/caseReview%3Aother';},
  x=>{for(const row of [x.timeline.history[0],x.timeline.pendingReview[0]])row.resolvedDay=9;},
  x=>{for(const row of [x.timeline.history[0],x.timeline.pendingReview[0]])row.day=3.5;},
  x=>x.evtLog.find(e=>e.ref===due.id&&e.type==='告状').isPrivate=true,
  x=>x.corruption.activeCases.find(e=>e.id===due.id)._private=true,
  x=>x.evtLog.find(e=>e.ref===due.id&&e.type==='告状').text='原号的公开录事后来换成了别案',
 ];
 for(const change of variants){
  const altered=copy(game);change(altered);
  assert.equal(t.caseReviewDossier(altered,key),null,'stale, ambiguous, future and private sources do not qualify');
 }
 assert.equal(progress.stories(),3);assert.equal(progress.sawNext(),1);
 assert.equal(effects,0);assert.equal(eventQueue.length,0);assert.equal(w.online(),0);
 console.log('PASS original W08 normal turn sets only a valid impeachment deadline once and never claims an adjudication');
}
async function fractionalDay(){
 const w=await reviewWorld(),{game,t,c,makeCase}=w;
 const row=makeCase(),view=t.caseReviewView(game,row.id),key='case-review:'+row.id;
 c.TM.SimTime.advanceDay(game,0.5);
 assert.equal(t.scheduleCaseReview(game,row.id,view.signature,1,'p/1/case-review-plan/'+encodeURIComponent('caseReview:'+row.id)).entry.day,1);
 assert.equal(t.caseReviewDossier(game,key),null);
 c.TM.SimTime.advanceDay(game,2);
 assert.equal(t.advanceCaseReviewDeadlines(game,2.5).dueCount,1);
 const viewAfter=t.caseReviewDossier(game,key);assert(viewAfter);
 assert.equal(viewAfter.dueDay,1);assert.equal(viewAfter.reviewDay,2);
 assert.equal(t.advanceCaseReviewDeadlines(game,2.5).dueCount,0);
 assert.equal(w.online(),0);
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
async function wrongDueAccount({corrupt=false,expires=false}={}){
 const w=await reviewWorld(),{c,game:g,R,t,db,B,makeCase}=w;
 const duration=c.turnsForMonths;
 if(expires)c.turnsForMonths=()=>1; // Short fixture; the original case writer still sets its own deadline.
 const row=makeCase(),key='case-review:'+row.id,original=copy(row);
 if(expires){assert.equal(row.expireTurn,2);c.turnsForMonths=duration;}
 const {seat}=require('./smoke-referee-intake');
 const source='fixture:review-independent-appointment',rid=JSON.stringify([source+':0','execute']);
 const vacancy=x=>c.TM.FactionOffices.seat(x,{faction:'fb',positionId:'vb'}).seat;
 const result=x=>x._npcActionState.receipts[rid]?.result;
 const run=()=>B.run(B.request().ticket);
 const read=()=>Promise.all(['autosave','slot_0'].map(k=>db.api.load(k).then(x=>x.gameState.GM)));
 const trace=x=>[t.listPendingReview(x).find(q=>q.id===key),x.timeline.history.find(h=>h.id===key),x.timeline.caseReviewOnce[key]];
 await w.enroll(R.Pending.planForTrial,'乙国','b',seat,source);
 scripted(w,row,[],1);
 assert.equal((await run()).state,'committed',w.errors.join('\n'));
 assert.equal(g.turn,2);assert.equal(c.TM.SimTime.now(g),2);assert(t.caseReviewDossier(g,key));assert(!result(g));
 const due=copy(trace(g)),before=await read();
 if(corrupt||expires){
  const settle=c._endTurn_updateSystems;
  c._endTurn_updateSystems=async(...args)=>{
   await settle(...args);
   if(corrupt)g.timeline.history.find(x=>x.id===key).receipt={outcome:'fake-adjudication'};
   else c.CorruptionEngine.tick({turn:g.turn,monthRatio:0,_monthRatio:0});
  };
 }
 let steps,last,serial=0,story=0,appReceipt,appFact,errors=[];
 function hook(fail){
  steps=null;last=null;
  w.hook((conv,opt)=>{
   try{
    if(opt.id==='referee-chronicle'){
     // This fixture's appointment belongs to another side, so neither it nor
     // the unexecuted impeachment enters this player's published history.
     assert.deepEqual(JSON.parse(conv.messages[0].text).rows,[]);story++;
     return answer('{"order":[],"style":"annal"}');
    }
    if(!steps){
     const cards=[...conv.messages[0].text.matchAll(/^- (p\/\S+?)「/gm)].map(m=>m[1]);
     const review=cards.find(m=>m.endsWith(encodeURIComponent('timeline:'+key)));
     const app=cards.find(m=>m.endsWith(encodeURIComponent(source)));
     assert(review,'the same original due record must still be discoverable');
     assert.equal(!!app,fail);assert(!conv.tools.some(tool=>tool.name==='case_review'),'the same case cannot be newly scheduled');
     steps=[];
     if(app)steps.push(['inspectMatter',{matter:app},/当前实缺/],
      ['fillVacancy',{matter:app,source},/实缺→候选者/],['closeMatter',()=>({matter:app,account:appFact}),/已结/]);
     steps.push(['inspectMatter',{matter:review},/原公开待决弹章.*未作原案处置/]);
     if(fail)steps.push(...[1,2,3].map(i=>
      ['closeMatter',{matter:review,account:'已经定谳，并核实罚银八千两'},i<3?/只供调卷/:/标未成.*只供调卷/,true]));
     else steps.push(['deferMatter',{matter:review,reason:'原期限只作回案，仍待复核'},/留案/]);
     for(const matter of cards.filter(x=>x.includes('/facet/')))
      steps.push(['closeMatter',()=>({matter,account:app&&matter.endsWith('facet%3A4')?'本面以实账为准：'+appReceipt:
       '本期无事，因本面未见新增可核实账'}),/已结/]);
    }
    if(conv.messages.at(-1).role==='tool'){
     const r=conv.messages.at(-1).results[0];
     assert.equal(r.name,last[0]);assert.equal(!!r.isError,!!last[3],r.content);assert.match(r.content,last[2]);
     if(r.name==='fillVacancy'){
      appReceipt=r.content.match(/【回执 (r[0-9]+)/)?.[1];assert(appReceipt,r.content);
      appFact=r.content.split('】')[1].split('（行动号')[0];
     }
    }
    last=steps.shift();
    return last?answer('',[{name:last[0],input:typeof last[1]==='function'?last[1]():last[1],id:'w08-wrong-report-'+(++serial)}]):
     answer('未决原弹章不作处置。');
   }catch(e){errors.push(e);throw e;}
  });
 }
 const verify=(world,turn,land)=>{
  assert.equal(world.turn,turn);assert.equal(c.TM.SimTime.now(world),(turn-1)*2);
  assert.deepEqual(copy(trace(world)),due);
  const active=world.corruption.activeCases.find(x=>x.id===row.id);
  if(expires&&turn>row.expireTurn){
   assert.equal(active,undefined);
   const ended=world.corruption.history.exposedCases.filter(x=>x.id===row.id);
   assert.deepEqual(copy(ended),[{...original,status:'expired',resolvedTurn:turn}]);
   assert.equal(t.caseReviewDossier(world,key),null);
  }else assert.deepEqual(copy(active),original);
  assert.equal(vacancy(world).vacancyCount,land?0:1);
  assert.equal(result(world)?.actionId,land?source+':0':undefined);
  if(land)assert.equal(vacancy(world).holders[0].appointmentId,source+':0');
  assert.doesNotMatch(JSON.stringify(world.shijiHistory),/定谳|八千两|review-independent-appointment/);
 };
 hook(true);
 const outcome=await run();
 if(errors.length)throw errors[0];
 assert.equal(story,1,w.errors.join('\n'));
 if(corrupt){
  assert.equal(outcome.state,'rolled-back',w.errors.join('\n'));
  assert.match(w.errors.join('\n'),/到期复核.*封盘/);
  verify(c.GM,2,false);assert.deepEqual(await read(),before);
 }else{
  assert.equal(outcome.state,'committed',w.errors.join('\n'));
  for(const world of [g,...await read()])verify(world,3,true);
  if(!expires){
   hook(false);assert.equal((await run()).state,'committed',w.errors.join('\n'));
   if(errors.length)throw errors[0];
   assert.equal(story,2);for(const world of [g,...await read()])verify(world,4,true);
  }
 }
 assert.equal(w.online(),0);
}
async function originalReviewCards(){
 const w=await reviewWorld(),{c,game:g,t,db,makeCase}=w;
 const row=makeCase(),other=makeCase(),key='case-review:'+row.id;
 row.evidence='W08_CARD_INTERNAL_ONLY';
 const {build}=require('esbuild'),vm=require('node:vm'),path=require('node:path');
 const no=()=>{};
 function h(tag,props,...children){
  if(!props||typeof props!=='object'||Array.isArray(props)||props.tag){children.unshift(props);props={};}
  const el={tag,props,addEventListener:no,classList:{add:no,remove:no}};
  replace(el,...children);return el;
 }
 function replace(el,...nodes){el.children=nodes.flat(Infinity).filter(x=>x!=null&&x!==false);}
 const text=el=>typeof el==='string'?el:(el?.children||[]).map(text).join(' ');
 function find(el,hit){return el&&typeof el==='object'?[...(hit(el)?[el]:[]),...el.children.flatMap(k=>find(k,hit))]:[];}
 const {outputFiles}=await build({stdin:{
  contents:"export { game } from './ui/adapter/game.js'; export { createGuoshi } from './ui/screens/guoshi.js';",
  resolveDir:path.resolve(__dirname,'..')},bundle:true,write:false,platform:'browser',format:'cjs',
  plugins:[{name:'synthetic-paint-only',setup(b){
   b.onResolve({filter:/^\.\.\/core\/dom\.js$/},a=>a.importer.endsWith('/screens/guoshi.js')?
    {namespace:'paint',path:a.path}:null);
   b.onLoad({filter:/.*/,namespace:'paint'},()=>({contents:'export const {h,replaceChildren}=testPaint;'}));
  }}]
 });
 c.addEventListener=no;c.document.querySelector=()=>null;
 const mod={exports:{}};
 vm.runInContext('(function(module,testPaint){'+outputFiles[0].text+'\n})',c)(mod,{h,replaceChildren:replace});
 const {game,createGuoshi}=mod.exports,advanced=[];
 game.on('game:advanced',event=>advanced.push(event.turn));
 const advance=()=>game.refereeTrial.advance(game.refereeTrial.request().ticket);
 const parent={append(node){parent.book=node;}};
 const page=createGuoshi({game,root:parent});
 const norm=s=>s.replace(/\s+/g,'');
 function card(title){
  const section=find(parent.book,n=>n.tag==='section.gs-sec.list'&&n.children.some(k=>k.tag?.startsWith('h4')&&text(k).includes('待决弹章')))[0];
  assert(section,'the original visible case section');
  const one=find(section,n=>n.tag==='div.bad'&&n.children[0]?.children[0]===title);
  assert.equal(one.length,1,title);return norm(text(one[0]));
 }
 const read=()=>[card(row.text),card(other.text)];
 const fakePrivacy=()=>{
  const notice=g.evtLog.find(e=>e.ref===row.id&&e.type==='告状');
  const previous=notice.visibility;notice.visibility='hidden';
  try{page.show('lizhi');assert.doesNotMatch(card(row.text),/已定|回案/);}
  finally{if(previous===undefined)delete notice.visibility;else notice.visibility=previous;}
 };
 assert(game.perspective().ruler);
 page.show('lizhi');
 assert.doesNotMatch(read()[0],/复核|回原案/);
 scripted(w,row,[],3,{other});
 assert.equal((await advance()).state,'committed',w.errors.join('\n'));
 assert.equal(c.TM.SimTime.now(g),2);
 const before=JSON.stringify(g);
 page.show('lizhi');
 const scheduled=read();
 assert.match(scheduled[0],/已定第[三3]日复核.*仍待决/);
 assert.doesNotMatch(scheduled[1],/复核|回案/);
 assert.equal(JSON.stringify(g),before,'reading must never create a date, consume or resolve a case');
 for(const name of ['autosave','slot_0']){
  const saved=(await db.api.load(name)).gameState.GM;
  assert.deepEqual(copy(t.caseReviewStatus(saved,row.id)),{status:'scheduled',day:3});
  assert.equal(t.caseReviewStatus(saved,other.id),null);
 }
 fakePrivacy();
 const entry=g.timeline.entries.find(e=>e.id===key);
 g.timeline.entries.push(copy(entry));
 try{page.show('lizhi');assert.doesNotMatch(card(row.text),/已定|回案/);}
 finally{g.timeline.entries.pop();}
 g._endTurnCommitPending=true;
 try{page.show('lizhi');assert.doesNotMatch(card(row.text),/已定|回案/);}
 finally{delete g._endTurnCommitPending;}
 assert.equal((await advance()).state,'committed',w.errors.join('\n'));
 assert.deepEqual(advanced,[2,3]);assert.equal(c.TM.SimTime.now(g),4);
 page.show('lizhi');
 const seen=read();
 assert.match(seen[0],/原定第[三3]日复核.*第[四4]日回案.*仍待决/);
 assert.doesNotMatch(seen[1],/复核|回案/);
 assert.doesNotMatch(text(parent.book),/W08_CARD_INTERNAL_ONLY|原签名|罚银/);
 for(const name of ['autosave','slot_0']){
  const saved=(await db.api.load(name)).gameState.GM;
  assert.deepEqual(copy(t.caseReviewStatus(saved,row.id)),{status:'awaiting-review',day:3,arrivedDay:4});
  assert.equal(saved.corruption.activeCases.find(r=>r.id===row.id).status,'pending');
 }
 fakePrivacy();
 const stored=g.timeline.history.find(r=>r.id===key);
 g.timeline.history.push(copy(stored));
 try{page.show('lizhi');assert.doesNotMatch(card(row.text),/已定|回案/);}
 finally{g.timeline.history.pop();}
 page.show('lizhi');assert(page.opened);
 assert(game.observe('a').ok);
 assert(!page.opened,'close the old book when the current player borrows a view');
 assert.doesNotMatch(text(parent.book),/回案/);
 page.show('lizhi');assert.doesNotMatch(text(parent.book),/回案/);
 game.stopObserving();page.show('lizhi');assert.match(card(row.text),/回案/);
 assert.equal(w.online(),0);
 console.log('PASS original NewUI national affairs case cards distinguish scheduled review, actual handoff and no execution in both native slots');
}
(async()=>{
 await originalReviewCards();
 await wrongDueAccount();
 await wrongDueAccount({corrupt:true});
 await wrongDueAccount({expires:true});
 console.log('PASS false W08 adjudication remains unresolved; unrelated appointment and day settle; real expiry and ledger corruption distinguish');
 await main();
 await fractionalDay();
 await sameRound();
 await sameRound({hidden:true});
 await sameRound({abort:true});
 console.log('PASS same-turn W08 maturity, hidden-source invalidation, and atomic rollback leave no false settlement');
})().catch(e=>{console.error(e.stack);process.exitCode=1;});
