'use strict';
const assert=require('node:assert/strict');
const {enter}=require('./lib-referee-rehearsal-storage');
const {tick}=require('./lib-storage-read-deadlines');
const answer=(text='',calls=[])=>({ok:true,text,assistant:{role:'assistant',text,toolCalls:calls},stop:calls.length?'tool_use':'end_turn'});
const text='诏准下科取士名额由350人调至370人。',fact='每科取士名额 350 → 370，尚未开科。',write='settleExamPlaces';
const clone=x=>JSON.parse(JSON.stringify(x));
const row=(g,id)=>(g._edictTracker||[]).find(t=>t.id===id);
async function setup({alter,fault=false}={}){
 const w=await enter({partial:'exam-quota-ruling'}),{c,game}=w;
 for(const f of ['tm-qiju-ledger.js','tm-edict-outcomes.js','tm-hongyan-edict-ui.js','tm-referee-write-civic.js'])c.load(f);
 const a=game.chars.find(x=>x.id===game.playerCharacterId);
 Object.assign(game.playerInfo,{factionName:'甲国',playerRole:'君主',leaderIsPlayer:true,factionLeader:a.name,characterName:a.name});
 c.P.playerInfo=clone(game.playerInfo);
 c.P.keju={enabled:true,quotaPerExam:350,_quotaBaseline:350};
 c.getTSText=()=> '开成五年正月';
 c._edictEl=k=>k==='edict-polished-text'?{value:text}:null;
 c._applyPolishedEdict('replace');
 const e=game.edicts.at(-1),id=e.id;
 assert.equal(e.status,'promulgated');
 assert.deepEqual(clone(e._examPlacesOrigin),{actor:a.id,side:'fa',ref:id,from:350,to:370});
 assert(!row(game,id),'original button and context produce actual origin, not yet its application');
 if(alter)alter(w,e);
 const st={P:clone(c.P.keju),raw:clone(game.edicts),notes:clone(game.qijuHistory.filter(q=>q._edictRef)),balance:game.guoku.money,letters:clone(game.letters||[])};
 let oldDispatcher=0;
 c.applyAITurnChanges=()=>{oldDispatcher++;throw Error('ordinary write dispatcher must not run');};
 if(fault){
  const api=c.TM.Endturn.AI.apply,native=api.landExamPlaces;
  api.landExamPlaces=(...args)=>{native(...args);game.guoku.money--;}; // the atomic case must leave neither effect
 }
 return {...w,id,st,oldDispatcher:()=>oldDispatcher};
}
function judge(w,{apply=true,offered=apply,extra=true,following=false,missing=false,liveQuotaChange=false}={}){
 const {id,c}=w;
 let serial=0,queue,prior,done=false;
 function stub(conv,opt){
  if(opt.id==='referee-chronicle'){
   const facts=JSON.parse(conv.messages[0].text).rows;
   assert.deepEqual(facts.map(x=>x.fact),apply?[fact]:[],'historian gets only the one actual permitted institutional amount');
   return answer(JSON.stringify({order:facts.map(x=>x.id),style:'annal'}));
  }
  if(!queue){
   const ids=Array.from(conv.messages[0].text.matchAll(/^- (p\/\S+?)「/gm),m=>m[1]);
   const item=ids.find(m=>m.includes('/order/')),faces=ids.filter(m=>m.includes('/facet/'));
   const has=conv.tools.some(t=>t.name===write);
   assert.equal(has,offered,'actual held referee turn lacks this existing institution writer');
   assert.equal(!!item,!following&&!missing);assert.equal(faces.length,5);
   const close=matter=>['closeMatter',{matter,account:'本期无事，因未见其他新成实账'},/已结/,false];
   queue=[];
   if(item){
    const args={matter:item,source:id};
    if(offered&&extra)queue.push([write,args,/调卷|先看/,true]);
    queue.push(['inspectMatter',{matter:item},offered?/取士/:/公开诏令待核/,false]);
    if(offered&&extra)queue.push(
     [write,args,/先.*读|先.*看/,true],
     [write,{matter:faces[0],source:id},/本件|本案/,true],close(faces.shift()));
    queue.push([offered&&extra?'@same':'readPublishedEdict',{...args,page:'1'},/原颁行正文.*350.*370/s,false]);
    if(offered&&extra)queue.push([write,{...args,source:'edict-other'},/本件|本案/,true],close(faces.shift()));
    if(offered)queue.push([write,args,apply?/已落.*350 → 370/s:/原诏|旁账|拒绝/,!apply]);
    if(apply){
     if(extra)queue.push([write,args,/已落|不可重办|本案/,true],
      ['closeMatter',{matter:item,account:'新科已经开考并录取370人'},/原.*回执|按实账/,true]);
     queue.push(['closeMatter',{matter:item,account:fact},/已结/,false]);
    }else queue.push(['deferMatter',{matter:item,reason:'原诏未形成制度实据，留待继续办理'},/留案/,false]);
   }
   queue.push(...faces.map(close));
  }else if(conv.messages.at(-1).role==='tool'){
   const res=conv.messages.at(-1).results[0];
   if(prior[0]==='@same'){
    const next=conv.messages.at(-1).results[1];
    assert(next?.isError&&next.name===write);assert.match(next.content,/另轮先读/);assert.equal(c.P.keju.quotaPerExam,350);
   }
   assert.equal(res.name,prior[0]==='@same'?'readPublishedEdict':prior[0]);assert.match(res.content,prior[2]);assert.equal(!!res.isError,prior[3],res.content);
   if(liveQuotaChange&&res.name==='readPublishedEdict'&&!res.isError)c.P.keju.quotaPerExam=360;
   if(res.name===write&&!res.isError){
    assert(!done,'the same order must not execute a second time');done=true;
    assert.equal(c.P.keju.quotaPerExam,370);
   }
  }
  prior=queue.shift();
  if(!prior)return answer('按可核制度原账收束。');
  const next=(name,input)=>({name,input,id:'exam-quota-'+(++serial)});
  if(prior[0]==='@same'){
   const {matter,source}=prior[1];
   return answer('',[next('readPublishedEdict',prior[1]),next(write,{matter,source})]);
  }
  return answer('',[next(prior[0],prior[1])]);
 }
 w.hook((...args)=>{try{return stub(...args);}catch(err){console.error(err.stack);throw err;}});
}
function check(w,g,turn,changed,{saved=false,tracker=true}={}){
 const {c,id,st}=w,k=saved?g._savedKeju:c.P.keju;
 assert.equal(g.turn,turn);
 if(saved)assert(g._savedKeju,'native slot retains the actual settings owner');
 if(changed){
  assert.deepEqual(clone(k),{...st.P,quotaPerExam:370,_lastQuotaRuling:1});
  assert(row(g,id),'the old tracking owner carries a durable receipt');
  const t=row(g,id),r=t.outcomes[0];
  assert.equal(t.status,'completed');assert.equal(t.outcomes.length,1);
  assert.equal(r.source,'exam-places-ledger');assert.equal(r.coverage,'reported');assert.equal(r.edictId,id);
  assert.equal(r.effects[0].ref,id+':exam-places');
  assert.equal(r.effects[0].before,350);assert.equal(r.effects[0].after,370);
 }else{
  assert.deepEqual(clone(k),st.P);
  assert.equal(!!row(g,id),tracker);
  if(tracker){assert.equal(row(g,id).status,'pending');assert(!row(g,id).outcomes?.some(r=>r.coverage==='reported'));}
 }
 assert.deepEqual(clone(g.edicts),st.raw);assert.deepEqual(clone(g.qijuHistory.filter(q=>q._edictRef)),st.notes);
 assert.equal(g.guoku.money,st.balance);assert.deepEqual(clone(g.letters||[]),st.letters);assert(!g._kejuPendingAssignment?.length);
 assert.doesNotMatch(JSON.stringify(g.shijiHistory),/开考|录取|支出|诏准下科/);
}
(async()=>{
 const w=await setup(),notices=[];judge(w);
 const run=()=>w.B.run(w.B.request().ticket,{onCommitted:(turn,_locate,count)=>notices.push([turn,count()])});
 assert.equal((await run()).state,'committed',w.errors.join('\n'));
 check(w,w.game,2,true);
 for(const slot of ['autosave','slot_0'])check(w,(await w.db.api.load(slot)).gameState.GM,2,true,{saved:true});
 judge(w,{apply:false,offered:false,following:true});
 assert.equal((await run()).state,'committed',w.errors.join('\n'));
 assert.deepEqual(notices,[[2,1],[3,0]],'count only verified, committed own-view original results');
 check(w,w.game,3,true);
 for(const slot of ['autosave','slot_0'])check(w,(await w.db.api.load(slot)).gameState.GM,3,true,{saved:true});
 assert.equal(w.online(),0);assert.equal(w.oldDispatcher(),0);
 for(const setupOpts of [
  {alter:(w,e)=>{delete e._examPlacesOrigin;}},
  {alter:(w,e)=>{e._examPlacesOrigin.actor='a';}},
  {alter:w=>{w.c.P.keju.currentExam={id:'active-exam'};}},
  {missing:true,alter:(w,e)=>{w.game.letters=[{_edictId:e.id,id:'ambiguous-dispatch',status:'traveling'}];}},
  {alter:w=>{w.c.P.keju.quotaPerExam=360;}},
  {fault:true}
 ]){
  const x=await setup(setupOpts);judge(x,{apply:false,offered:!!setupOpts.fault,extra:false,missing:!!setupOpts.missing});
  assert.equal((await x.B.run(x.B.request().ticket)).state,'committed',x.errors.join('\n'));
  check(x,x.game,2,false,{tracker:!setupOpts.missing});
  assert.equal(x.online(),0);assert.equal(x.oldDispatcher(),0);
 }
 const stale=await setup();judge(stale,{apply:false,offered:true,extra:false,liveQuotaChange:true});
 assert.equal((await stale.B.run(stale.B.request().ticket)).state,'committed',stale.errors.join('\n'));
 stale.st.P.quotaPerExam=360;check(stale,stale.game,2,false);assert.equal(stale.oldDispatcher(),0);
 const x=await setup();judge(x,{extra:false});
 const db=[...x.worldBooks.backings.values()][0];db.options.holdWrites=true;
 const pending=()=>db.transactions.find(t=>t.mode==='readwrite'&&!t.aborted&&!t.finished);
 const running=x.B.run(x.B.request().ticket);await tick();
 assert(pending());pending().complete();await tick();assert(pending(),'real final dual-slot write');
 assert.equal(x.c.P.keju.quotaPerExam,370);pending().abort();await tick();
 assert.equal((await running).state,'rolled-back',x.errors.join('\n'));
 check(x,x.game,1,false,{tracker:false});
 assert.equal(await x.db.api.load('autosave'),null);assert.equal(await x.db.api.load('slot_0'),null);
 assert.equal(x.online(),0);assert.equal(x.oldDispatcher(),0);
 console.log('PASS sovereign original exam edict, actual named-rule write and same-id outcome retained twice; wrong evidence, local writer fault and save abort preserve prior institution');
})().catch(e=>{console.error(e.stack);process.exitCode=1;});
