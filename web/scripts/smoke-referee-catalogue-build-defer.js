'use strict';
// The original build button, catalogue, promulgation, whole turn transaction and two original save slots.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {enter}=require('./lib-referee-rehearsal-storage');
const {tick}=require('./lib-storage-read-deadlines');
const {buildingSystem}=JSON.parse(fs.readFileSync(path.resolve(__dirname,'../../scenarios/天启七年·九月（官方）.json'),'utf8').replace(/^\uFEFF/,''));
const school=buildingSystem.buildingTypes.find(x=>x.name==='书院');
const noon=()=>{};
const holder=x=>x.adminHierarchy.fa.divisions[0];
const slots=['autosave','slot_0'];
const stock=g=>JSON.stringify([g.guoku,g.neitang,g._publicTreasuryTransfers,holder(g).publicTreasury,holder(g).buildings,g._pendingCustomBuilds]);
const answer=(text='',calls=[])=>({ok:true,text,assistant:{role:'assistant',text,toolCalls:calls},stop:calls.length?'tool_use':'end_turn'});
async function start(sovereign=true){
 const w=await enter({partial:'native-civic-build',sovereign}),{c,game:g}=w;
 const paint=Object.fromEntries(['showLoading','hideLoading','showTurnResult','closeTurnResult','_$','toast','_dbg'].map(k=>[k,c[k]||noon]));
 for(const f of ['tm-utils','tm-player-core','tm-building-orders','tm-building-works','tm-fiscal-engine','tm-custom-build-agent','tm-qiju-ledger','tm-edict-outcomes','tm-hongyan-edict-ui'])
  c.load(f+'.js');
 Object.assign(c,paint);
 c.P.buildingSystem={buildingTypes:[structuredClone(school)]};
 const modal={isConnected:true,_dfBuildContext:{divName:'甲州',lease:c._tmCaptureWorldLease()},remove(){}};
 c.document.getElementById=k=>k==='_dfBuildModal'?modal:null;
 c._dfSubmitBuild(encodeURIComponent('甲州'),0,false);
 const p=g._buildingOrders?.at(-1);
 assert(p,w.notices.join(' / '));assert.equal(p.status,'draft');
 assert.equal(p.appraisal.costActual,6000);assert.equal(p.appraisal.timeActual,6);
 function publish(kind='replace',text=p.content){
  c.getTSText=()=> '正月';
  c._edictEl=k=>k==='edict-polished-text'?{value:text}:null;
  c._applyPolishedEdict(kind);
  const e=g.edicts.at(-1);
  assert.deepEqual([...e.buildingOrderRefs],[p.id]);
  assert(g.qijuHistory.some(x=>x._edictRef===e.id));
  return e;
 }
 const order=x=>x._buildingOrders.find(o=>o.id===p.id);
 return {...w,publish,order,source:p.id};
}
function tell(w,{shown=true,execute=false,repeat=false}={}){
 let i=0,packages=0,reads=0,receipts=0,last,steps;
 w.hook((conv,opts)=>{
  if(opts.id==='referee-chronicle'){
   packages++;
   const input=JSON.parse(conv.messages[0].text);
   assert.deepEqual(input.rows,[]);
   assert.doesNotMatch(conv.messages[0].text,/6000|书院|开工|build-/);
   return answer('{"order":[],"style":"annal"}');
  }
  if(!steps){
   const first=conv.messages[0].text,ids=Array.from(first.matchAll(/^- (p\/\S+?)「/gm),m=>m[1]);
   const cases=ids.filter(x=>x.includes('/civic-build/'));
   assert.equal(cases.length,shown?1:0,first);
   const tool=conv.tools.find(t=>t.name==='deferCivicBuild');
   assert.equal(!!tool,shown);
   assert(!conv.tools.some(t=>/approve.*Build|construct|building_project/i.test(t.name)));
   steps=[];
   if(shown){
    const matter=cases[0],source=w.source;
    if(execute)steps.push(['deferCivicBuild',{matter,source},/先调/]);
    steps.push(['inspectMatter',{matter},undefined,repeat?/原册已有缓议回执（第 1 回）.*未开工/:/书院.*6000 两／6 回.*待核，未开工/]);
    if(execute)steps.push(
      ['deferCivicBuild',{matter,source:'build-000-not-it'},/不是本件/],
      ['deferCivicBuild',{matter,source,decision:'approve'},/参数|不收/],
      ['deferCivicBuild',{matter,source},undefined,/本案缓议，未开工，未拨银/],
      ['closeMatter',{matter,account:'书院开工且已付款'},/只供调卷/],
      ['deferCivicBuild',{matter,source},/已.*原缓议回执/]);
    if(repeat)steps.push(['deferCivicBuild',{matter,source},/已.*原缓议回执/]);
    steps.push(['deferMatter',{matter,reason:'年内仍缓，不开工'},undefined,execute?/已缓议，未开工、未拨银/:/留案/]);
   }
   for(const matter of ids.filter(x=>!cases.includes(x)))steps.push(['closeMatter',{matter,account:'本期无事，因本面未见新落账'}]);
  }
  const tail=conv.messages.at(-1);
  if(tail.role==='tool'){
   const r=tail.results[0];assert.equal(r.name,last[0]);
   if(last[2])assert(r.isError,r.content);
   else assert(!r.isError,r.content);
   if(last[2]||last[3])assert.match(r.content,last[2]||last[3]);
   if(r.name==='inspectMatter')reads++;
   if(r.name==='deferCivicBuild'&&!r.isError)receipts++;
  }
  last=steps.shift();
  return last?answer('',[{name:last[0],input:last[1],id:'native-catalogue-'+(++i)}]):answer('按原营造册留卷。');
 });
 return ()=>({packages,reads,receipts});
}
const all=async w=>[w.game,...await Promise.all(slots.map(k=>w.db.api.load(k).then(x=>x.gameState.GM)))];
function verify(w,x,turn,prev,receipt){
 assert.equal(x.turn,turn);assert.equal(stock(x),prev,'no project, expense, deficit or other transfer was created');
 const o=w.order(x);assert(o);
 assert.equal(o.status,receipt?'deferred':'draft');
 assert.deepEqual(JSON.parse(JSON.stringify(o.receipt)),receipt);
 assert.equal(o.issue,undefined,'no legacy batch was started');
 assert.equal(x._edictSuggestions.find(s=>s.buildingOrderId===o.id).used,false);
 assert.doesNotMatch(JSON.stringify(x.shijiHistory),/6000|书院|未开工|build-/);
}
async function positive(){
 const w=await start(),{c,game:g,B}=w,e=w.publish();
 assert(e._refereeCivicBuildOrigin);
 assert(w.c.TM.BuildingOrders.refereeCatalogue(g,c.P,e));
 assert(!c.TM.Referee.Intake.prepare().tools.some(t=>t.name==='deferCivicBuild'));
 assert.equal(c.TM.BuildingOrders.refereeDeferCatalogue({},e,'ignored').ok,false);
 assert.equal(w.order(g).receipt,null);
 const prev=stock(g),m=tell(w,{execute:true});
 assert.equal((await B.run(B.request().ticket)).state,'committed',w.errors.join('\n'));
 assert.deepEqual(m(),{packages:1,reads:1,receipts:1});
 const receipt={requestId:w.source,name:'书院',region:'甲州',status:'deferred',reason:'本案缓议，未开工，未拨银。',
  turn:1,committed:false,refereeEdict:e.id};
 for(const world of await all(w))verify(w,world,2,prev,receipt);
 const again=tell(w,{repeat:true});
 assert.equal((await B.run(B.request().ticket)).state,'committed',w.errors.join('\n'));
 assert.deepEqual(again(),{packages:1,reads:1,receipts:0});
 for(const world of await all(w))verify(w,world,3,prev,receipt);
 assert.equal(w.online(),0);
}
async function noWrite(kind){
 const w=await start(kind!=='other-seat'),{game:g,B}=w,e=w.publish(kind==='unpublished'?'keep':'replace');
 if(kind==='missing-qiju')g.qijuHistory=[];
 if(kind==='private')e.visibility='private';
 if(kind==='changed-terms')w.order(g).appraisal.costActual=1;
 if(kind==='foreign')holder(g).controllerFactionId='fb';
 if(kind==='ambiguous')g._buildingOrders.push(structuredClone(w.order(g)));
 if(kind==='dual-edict'){const newer=w.publish();assert(newer._refereeCivicBuildOrigin);e.status='promulgated';}
 const m=tell(w,{shown:kind==='no-choice'}),prev=stock(g);
 assert.equal((await B.run(B.request().ticket)).state,'committed',w.errors.join('\n'));
 assert.equal(m().packages,1);assert.equal(m().reads,kind==='no-choice'?1:0);
 for(const world of await all(w))verify(w,world,2,prev,null);
 assert.equal(w.online(),0);
}
async function legacy(){
 const w=await start(),{c,game:g}=w,e=w.publish(),BO=c.TM.BuildingOrders;
 assert(e._refereeCivicBuildOrigin);
 g.guoku.ledgers.money.stock=g.guoku.money=g.guoku.balance=10000;
 const batch=BO.collect(g,c.P,{decree:e.text});
 assert.deepEqual([...batch.ids],[w.source]);
 const ordinary=()=>BO.apply(g,c.P,batch,{building_decisions:[{requestId:w.source,decision:'approve'}]},false)[0];
 const r=ordinary();assert(r.ok&&r.changed);assert.equal(r.receipt.spent.money,6000);
 assert.equal(g.guoku.money,4000);assert.equal(holder(g).buildings.length,1);
 assert.equal(holder(g).buildings[0]._buildingOrderId,w.source);
 assert(!ordinary().changed);assert.equal(g.guoku.money,4000);
}
async function abort(){
 const w=await start(),{game:g,db,B}=w;w.publish();const prev=stock(g);
 const m=tell(w,{execute:true});
 const disk=[...w.worldBooks.backings.values()][0];disk.options.holdWrites=true;
 const writing=()=>disk.transactions.find(t=>t.mode==='readwrite'&&!t.aborted&&!t.finished);
 const r=B.run(B.request().ticket);await tick();assert(writing());writing().complete();await tick();
 assert(writing(),'native dual-slot checkpoint was reached');
 assert.equal(w.order(g).receipt.status,'deferred');
 writing().abort();await tick();
 assert.equal((await r).state,'rolled-back',w.errors.join('\n'));
 assert.equal(m().receipts,1);
 verify(w,g,1,prev,null);
 for(const k of slots)assert.equal(await db.api.load(k),null);
 assert.equal(w.order((await db.api.load('pre_endturn')).gameState.GM).receipt,null);
}
(async()=>{
 await positive();
 for(const flaw of ['unpublished','no-choice','missing-qiju','private','changed-terms','foreign','other-seat','ambiguous','dual-edict'])await noWrite(flaw);
 await abort();
 await legacy();
 console.log('PASS actual Tianqi catalogue -> in-game proposal and promulgation -> optional original referee deferral -> original receipt, two slots and no charge/build or duplicate');
})().catch(e=>{console.error(e);process.exitCode=1;});
