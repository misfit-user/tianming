'use strict';
const assert=require('node:assert/strict');
const {enter}=require('./lib-referee-rehearsal-storage');
const {tick}=require('./lib-storage-read-deadlines');
const answer=(text='',calls=[])=>({ok:true,text,assistant:{role:'assistant',text,toolCalls:calls},stop:calls.length?'tool_use':'end_turn'});
const novel='「校定州县水册」\n'+Array.from({length:25},(_,i)=>
 '第'+(i+1)+'款。各州府据旧牍校记沟渠、津梁、里程、河滨修养与乡学授课，原牍及重样各自收存，不作既成。').join('\n')+'\n末条照原文收存，不得径报见成。';
const end='末条照原文收存';
const draftText='藏密未颁的誊稿标记',oldText='换成后稿不得重立的原句';
const plain=x=>JSON.parse(JSON.stringify(x));
const rows=g=>g._edictTracker||[];
async function prepare(kind='good'){
 const w=await enter({partial:'published-edict-first-play',sovereign:kind!=='nonruler'}),{c,game,R}=w;
 c.load('tm-qiju-ledger.js');c.load('tm-edict-outcomes.js');c.load('tm-hongyan-edict-ui.js');
 c.getTSText=()=> '开成五年正月';
 const publish=(txt,keep)=>{c._edictEl=k=>k==='edict-polished-text'?{value:txt}:null;c._applyPolishedEdict(keep?'keep':'replace');return game.edicts.at(-1).id;};
 const replaced=publish(oldText),draft=publish(draftText,true),id=publish(novel);
 const edict=game.edicts.find(x=>x.id===id),ink=game.qijuHistory.find(q=>q._edictRef===id);
 assert.equal(edict.status,'promulgated');assert.equal(edict.text,novel);assert(ink.content.endsWith(novel));assert(novel.length>1000);
 assert.equal(game.edicts.find(x=>x.id===replaced).status,'draft');assert.equal(game.edicts.find(x=>x.id===draft).status,'draft');
 assert(!rows(game).some(x=>x.id===id),'the ordinary publish button leaves the tracker to ordinary turn collection');
 const old={id:'fixture:unrelated',turn:1,status:'completed',category:'政令',content:'不应被重新收件'};
 const waiting={id:'fixture:unrelated-pending',turn:1,status:'pending',category:'政令',content:'旧类仍待回报'};
 game._edictTracker=[old,waiting];
 if(kind==='dup')game.qijuHistory.push({...ink});
 if(kind==='private')ink._private=true;
 if(kind==='conflict')game._edictTracker.push({id,turn:1,lastSubmittedTurn:1,category:'诏书',status:'pending',content:'旧号原文相冲'});
 if(kind==='malformed')game._edictTracker={keep:old};
 assert(!R.Intake.prepare().tools.some(t=>t.name==='readPublishedEdict'));
 return {...w,id,edict,ink,replaced,draft,old,beforeEdicts:plain(game.edicts),beforeInk:plain(game.qijuHistory.filter(q=>q._edictRef)),beforeTracker:plain(game._edictTracker)};
}
function script(w,{valid=true,change=false,pages=true}={}){
 const {game,id,replaced,draft}=w;
 let queue,round=-1,previous,serial=0,seen=[],historian=0,firstPage;
 function model(conv,opt){
  if(opt.id==='referee-chronicle'){
   assert.deepEqual(JSON.parse(conv.messages[0].text).rows,[],'reading or registering a pending original must not produce executed receipts');
   assert.doesNotMatch(JSON.stringify(conv),/水册|末条照原文收存|藏密未颁|不得重立/);
   historian++; return answer('{"order":[],"style":"annal"}');
  }
  if(round!==game.turn){
   round=game.turn;const raw=conv.messages[0].text;seen=[];
   const ids=Array.from(raw.matchAll(/^- (p\/\S+?)「/gm),m=>m[1]);
   const order=ids.find(k=>k.includes('/order/')),faces=ids.filter(k=>k.includes('/facet/'));
   assert.equal(!!order,valid,'real publication is currently missing from the native referee docket');
   assert.equal(conv.tools.some(t=>t.name==='readPublishedEdict'),valid);
   assert(!raw.includes(end));assert(!raw.includes(draft));assert(!raw.includes(replaced));
   assert.equal(faces.length,5);
   const close=matter=>['closeMatter',{matter,account:'本期无事，因本面未见新成的实账'},/已结/,false];
   const read=(page,source=id,rx=/^原颁行正文/s,err=false,matter=order)=>['readPublishedEdict',{matter,source,page:String(page)},rx,err];
   queue=valid&&pages?[
    read(1,id,/先调/,true),['inspectMatter',{matter:order},/公开诏令待核.*readPublishedEdict/s,false],
    read(1,id,/原颁行正文.*第 1 页/s),...(!change?[read(1,id,/与第 \d+ 轮所得相同，见完整回执 r\d+/)]:[]),close(faces[0]),
    read(1,draft,/不是本件可查的原诏号/,true),read(1,replaced,/不是本件可查的原诏号/,true),close(faces[1]),
    read(2,id,/原颁行正文.*第 2 页/s),read(1,id,/先调/,true,faces[2]),close(faces[2]),read(0,id,/页码/,true),read(19,id,/没有这一页/,true),
    close(faces[3]),read(3,id,new RegExp(end)),close(faces[4]),
    ['deferMatter',{matter:order,reason:'原诏尚待经办回报，不能当作已施行'},/留案/,false]
   ]:faces.map(close);
   if(valid&&!pages)queue.unshift(['inspectMatter',{matter:order},/readPublishedEdict/,false],['deferMatter',{matter:order,reason:'原诏待行，不假作已办'},/留案/,false]);
   if(valid){
    const t=rows(game).filter(x=>x.id===id);assert.equal(t.length,1);assert.equal(t[0].status,'pending');
    assert.equal(t[0].turn,1);assert.equal(t[0].lastSubmittedTurn,1);assert.equal(t[0].progressPercent,0);assert(!t[0].outcomes?.length,JSON.stringify(t[0]));
   }
  }else if(conv.messages.at(-1).role==='tool'){
   const res=conv.messages.at(-1).results[0];
   assert.equal(res.name,previous[0]);assert.match(res.content,previous[2]);assert.equal(!!res.isError,previous[3],res.content);
   assert.doesNotMatch(res.content,/藏密未颁的誊稿标记|换成后稿不得重立的原句|旧号原文相冲/);
   if(previous[0]==='inspectMatter')assert(!res.content.includes(end),'initial docket only tells the judge where the exact original is');
   if(previous[0]==='readPublishedEdict'&&!previous[3]&&res.sameReadAs){
    assert.equal(res.sameReadAs,firstPage.receipt);
    assert(res.content.length<firstPage.content.length-440);
    assert(!res.content.includes(firstPage.content.slice(-200)));
   }else if(previous[0]==='readPublishedEdict'&&!previous[3]){
    if(previous[1].page==='1')firstPage=res;
    const start=res.content.indexOf('\n\n');
    assert(start>0);seen.push(res.content.slice(start+2));
    if(change){
     const changed=novel.replace(end,'已经换写了末条');
     const liveEdict=game.edicts.find(x=>x.id===id),liveInk=game.qijuHistory.find(x=>x._edictRef===id);
     liveEdict.text=changed;liveInk.content=liveInk.content.replace(novel,changed);rows(game).find(x=>x.id===id).content=changed;
    }
   }
  }
  previous=queue.shift();
  if(!previous&&valid&&pages)assert.equal(seen.join(''),novel,'same content and line breaks reassembled, including its final material clause');
  return previous?answer('',[{name:previous[0],input:previous[1],id:'published-edict-'+(++serial)}]):answer('仅记这件原颁行，尚待实办。');
 }
 w.hook((...args)=>{try{return model(...args);}catch(e){console.error(e.stack);throw e;}});
 return {historian:()=>historian};
}
function check(w,g,turn,{valid=true}={}){
 const {id,beforeEdicts,beforeInk,beforeTracker,c}=w;
 assert.equal(g.turn,turn);assert.equal(c.TM.SimTime.now(g),(turn-1)*30);
 assert.deepEqual(plain(g.edicts),beforeEdicts);assert.deepEqual(plain(g.qijuHistory.filter(q=>q._edictRef)),beforeInk);
 const t=Array.isArray(g._edictTracker)?rows(g).filter(t=>t.id===id):[];
 if(valid){assert.equal(t.length,1);assert.equal(t[0].status,'pending');assert.equal(t[0].lastSubmittedTurn,1);assert(!t[0].outcomes?.length,JSON.stringify(t[0]));}
 const untouched=valid?plain(rows(g).filter(x=>x.id!==id)):plain(g._edictTracker);
 if(Array.isArray(untouched))for(const row of untouched){
  if(row.id!==id&&row.id!=='fixture:unrelated-pending')continue;
  if(turn>1&&[id,'fixture:unrelated-pending'].includes(row.id)){
   assert.deepEqual(row.outcomes.map(x=>[x.turn,x.coverage,x.status,x.effects.length]),Array.from({length:turn-1},(_,n)=>[n+1,'missing','pending',0]));
   delete row.outcomes;
  }else assert(!row.outcomes);
 }
 assert.deepEqual(untouched,beforeTracker);
 assert.equal(g.letters?.length||0,0);assert(!g.customPolicies?.length);assert(!g._publicTreasuryTransfers?.length);
 assert.doesNotMatch(JSON.stringify(g.shijiHistory),/水册|末条照原文收存|藏密未颁|不得重立/);
}
(async()=>{
 const w=await prepare(),run=()=>w.B.run(w.B.request().ticket),s=script(w);
 for(const turn of [2,3]){
  assert.equal((await run()).state,'committed',w.errors.join('\n'));
  check(w,w.game,turn);
  for(const slot of ['autosave','slot_0'])check(w,(await w.db.api.load(slot)).gameState.GM,turn);
 }
 assert.equal(s.historian(),2);assert.equal(w.online(),0);
 for(const flaw of ['dup','private','conflict','malformed','nonruler']){
  const x=await prepare(flaw);script(x,{valid:false});
  assert.equal((await x.B.run(x.B.request().ticket)).state,'committed',x.errors.join('\n'));
  check(x,x.game,2,{valid:false});assert.equal(x.online(),0);
 }
 const normal=await prepare(),legacyInput={decree:novel};
 normal.c.TM.EdictOutcomes.collect(normal.game,legacyInput,1);
 normal.game.turn=2;
 normal.game.shijiHistory=[];
 normal.c._endTurn_finalizeRecords('实录','','','',legacyInput,'',{},'',null,[],null,'','','','',[],'');
 const report=rows(normal.game).find(t=>t.id===normal.id).outcomes;
 assert.equal(report.length,1);assert.equal(report[0].coverage,'missing');assert.equal(report[0].status,'pending');
 assert.deepEqual(plain(report[0].effects),[]);
 assert.equal(normal.online(),0);
 const y=await prepare(),r=script(y,{change:true});
 assert.equal((await y.B.run(y.B.request().ticket)).state,'rolled-back',y.errors.join('\n'));
 assert.equal(r.historian(),0);check(y,y.game,1,{valid:false});assert.equal(y.online(),0);
 const z=await prepare();script(z,{pages:false});
 const disk=[...z.worldBooks.backings.values()][0];
 disk.options.holdWrites=true;
 const pending=()=>disk.transactions.find(t=>t.mode==='readwrite'&&!t.aborted&&!t.finished);
 const running=z.B.run(z.B.request().ticket);
 await tick();assert(pending(),'native prior-state write');pending().complete();await tick();
 assert(pending(),'native final two-slot write');assert(rows(z.game).some(x=>x.id===z.id));
 pending().abort();await tick();
 assert.equal((await running).state,'rolled-back',z.errors.join('\n'));
 check(z,z.game,1,{valid:false});
 for(const slot of ['autosave','slot_0'])assert.equal(await z.db.api.load(slot),null);
 assert.equal(z.online(),0);
 console.log('PASS original publish → referee pending docket → exact paged original → next date and both slots, no execution, no duplicates or bad source admission');
})().catch(e=>{console.error(e.stack);process.exitCode=1;});
