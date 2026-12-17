'use strict';
// Real promulgation, original turn transaction and the real task scheduler.
const assert=require('node:assert/strict');
const {enter}=require('./lib-referee-rehearsal-storage');
const reply=(text='',calls=[])=>({ok:true,text,assistant:{role:'assistant',text,toolCalls:calls},stop:calls.length?'tool_use':'end_turn'});
const prior='旧牍载：昔日令甲代表校录乡学籍册。今只存照，不另交办。';
const direct='令甲代表校录乡学陈年书册。';
const faceCommand='核对两份乡学书目是否同名';
const finance=g=>JSON.stringify([g.guoku,g.neitang,g.fiscalConfig,g._publicTreasuryTransfers]);
const tasks=(c,g)=>c.TM.ImperialOrders.all(g).map(x=>x.c);
const byId=(g,id)=>g._edictTracker?.filter(t=>t.id===id)||[];
async function setup(){
 const w=await enter({partial:'edict-docket-not-dispatch'}),{c,game:g}=w;
 ['tm-qiju-ledger.js','tm-edict-outcomes.js','tm-tax-policy.js','tm-imperial-orders.js','tm-hongyan-edict-ui.js','tm-wendui.js'].forEach(c.load);
 c.getTSText=()=> '开成五年正月';
 const publish=text=>{
  c._edictEl=k=>k==='edict-polished-text'?{value:text}:null;
  c._applyPolishedEdict('replace');
  const e=g.edicts.at(-1);
  assert.equal(e.text,text);assert.equal(e.status,'promulgated');
  assert(g.qijuHistory.some(q=>q._edictRef===e.id&&q.content.endsWith(text)));
  return e;
 };
 return {...w,publish};
}
function installJudge(w,id){
 const {game:g}=w;let serial=0,round,steps,stories=0,origins=0;
 w.hook((conv,opt)=>{
  if(opt.id==='referee-chronicle'){
   stories++;
   assert.deepEqual(JSON.parse(conv.messages[0].text).rows,[],'no successful outcome from lookup or pending material');
   assert.doesNotMatch(JSON.stringify(conv),/乡学|校录|甲代表/);
   return reply('{"order":[],"style":"annal"}');
  }
  if(round!==g.turn){
   round=g.turn;
   const ids=Array.from(conv.messages[0].text.matchAll(/^- (p\/\S+?)「/gm),m=>m[1]);
   const order=ids.find(x=>x.includes('/order/'));
   assert(order);
   steps=[
    ['inspectMatter',{matter:order}],
    ['readPublishedEdict',{matter:order,source:id,page:'1'}],
    ['deferMatter',{matter:order,reason:'仅保留原文，未派出任何新差事'}],
    ...ids.filter(x=>x!==order).map(matter=>['closeMatter',{matter,account:'本期无事，因本面未见可核新账'}])
   ];
  }
  const last=conv.messages.at(-1);
  if(last.role==='tool'){
   const result=last.results[0];
   assert(!result.isError,result.content);
   if(result.name==='readPublishedEdict'){origins++;assert.match(result.content,/校录乡学/);}
  }
  const next=steps.shift();
  return next?reply('',[{name:next[0],input:next[1],id:'edict-dispatch-fixture-'+(++serial)}]):reply('依原稿留卷，未见实办。');
 });
 return {stories:()=>stories,origins:()=>origins};
}

async function pending(original,other=true){
 const w=await setup(),{c,game:g,B,db,publish}=w;
 let namedTask;
 if(other){
  g.wenduiTarget='甲代表';
  const get=c._$;
  c._$=k=>k==='wd-order-task'?{value:faceCommand}:k==='wd-order-deadline'?{value:'8'}:get(k);
  assert.equal(c._wdDoDirectOrder(),true,'actual direct command button');
  c._$=get;
  namedTask=tasks(c,g).find(x=>x.task===faceCommand);
  assert(namedTask&&namedTask.sourceType==='direct-order'&&namedTask.status==='pending');
 }
 const e=publish(original),m=installJudge(w,e.id);
 const keep=finance(g), run=()=>B.run(B.request().ticket), effects=x=>tasks(c,x).filter(t=>t.sourceId==='edict:'+e.id);
 const uiMemory=()=>JSON.stringify(g.chars.find(x=>x.id==='a')._memory||[]);
 const beforeMemory=uiMemory();
 assert.equal((await run()).state,'committed',w.errors.join('\n'));
 assert.equal(effects(g).length,0,'published historic wording/docket-only instruction must not produce an actual task');
 assert.equal(uiMemory(),beforeMemory,'no fabricated experience of having been commanded');
 for(const date of [2,3]){
  if(date===3)assert.equal((await run()).state,'committed',w.errors.join('\n'));
  for(const x of [g,(await db.api.load('autosave')).gameState.GM,(await db.api.load('slot_0')).gameState.GM]){
   assert.equal(x.turn,date);assert.equal(finance(x),keep);
   const row=byId(x,e.id);
   assert.equal(row.length,1);
   assert(c.TM.EdictOutcomes.isRefereeDocketOriginal(row[0]));
   assert.equal(row[0].status,'pending');assert.equal(row[0].content,original);
   assert.equal(row[0].outcomes?.length||0,0);
   assert.equal(effects(x).length,0);
   assert.equal(x._imperialReports?.length||0,0);assert.equal(x.letters?.length||0,0);
   assert.doesNotMatch(JSON.stringify(x.shijiHistory),/校录乡学|甲代表/);
   if(other){
    const old=tasks(c,x).filter(t=>t.id===namedTask.id);
    assert.equal(old.length,1);assert.equal(old[0].status,'pending');assert.equal(old[0].dueDay,namedTask.dueDay);
   }
  }
 }
 const saved=(await db.api.load('autosave')).gameState.GM;
 c.GM=saved;
 c.TM.ImperialOrders.ingestEdicts(saved); c.TM.ImperialOrders.tick(saved); c.TM.ImperialOrders.ingestEdicts(saved);
 assert.equal(effects(saved).length,0,'restored older source stays docket-only even if the native parser is run again');
 assert.equal(m.stories(),2);assert.equal(m.origins(),2);assert.equal(w.online(),0);
}

async function ordinary(){
 const {c,game:g,publish}=await setup(),e=publish(direct);
 const O=c.TM.EdictOutcomes;
 assert(!O.collectRefereePending(g,{...e}),'a matching display copy is not the original warrant');
 const registered=O.collect(g,{decree:direct},g.turn)[0];
 assert.equal(registered.id,e.id);assert(!O.isRefereeDocketOriginal(registered));
 assert(!O.collectRefereePending(g,e),'referee pending may not take or relabel a previous ordinary registration');
 const before=finance(g);
 c.TM.ImperialOrders.ingestEdicts(g);c.TM.ImperialOrders.ingestEdicts(g);
 const t=tasks(c,g).filter(x=>x.sourceId==='edict:'+e.id);
 assert.equal(t.length,1);assert.equal(t[0].task,direct);assert.equal(t[0].actorId,'a');
 assert.equal(t[0].verificationStatus,'pending');
 assert.equal(finance(g),before);
 const another=publish('令甲代表校录乡学册后题记。');
 g.turn++;assert(!O.collectRefereePending(g,another),'an old, previously unregistered warrant receives no new custody retroactively');
 assert.equal(byId(g,another.id).length,0);
}
(async()=>{
 await pending(prior);
 await pending(direct,false);
 await ordinary();
 console.log('PASS published referee material stays exact and pending across two rounds/saves; no fabricated duty, report or memory; explicit face command and ordinary edict intake remain native');
})().catch(e=>{console.error(e);process.exitCode=1;});
