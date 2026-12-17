'use strict';
// Two real registered decisions become due against the same physical treasury.
// The regular turn, original appointment writer and storage are not mocked here.
const assert=require('node:assert/strict');
const {enter}=require('./lib-referee-rehearsal-storage');
const {cash,seat}=require('./smoke-referee-intake');
const left='fixture:canal-cash',right='fixture:storehouse-cash',independent='fixture:original-appointment';
const originals=[left,right];
const key=x=>JSON.stringify([x+':0','execute']);
const response=(text='',toolCalls=[])=>({ok:true,text,assistant:{role:'assistant',text,toolCalls},stop:toolCalls.length?'tool_use':'end_turn'});
const funds=g=>Array.from(g.adminHierarchy.fa.divisions,x=>x.publicTreasury.money.stock);
const packet=(g,id)=>g._npcActionState.politicalPending.find(x=>x.sourceId===id);
function install(w){
 const {game}=w;
 let round,queue,previous,appointmentText,appointmentReceipt,serial=0,collisionCalls=0;
 const reply=(conv,opts)=>{
  if(opts.id==='referee-chronicle'){
   // The independent appointment is foreign in this fixture. No real
   // receipt for the two local cash originals may be invented.
   assert.deepEqual(JSON.parse(conv.messages[0].text).rows,[]);
   if(game.turn===3)assert.match(appointmentText,/实缺→候选者/);
   return response('{"order":[],"style":"annal"}');
  }
  const last=conv.messages.at(-1);
  if(last.role==='tool'){
   const received=last.results[0];
   assert.equal(received.name,previous.name);
   assert.equal(!!received.isError,!!previous.error,received.content);
   assert.match(received.content,previous.match);
   if(previous.name==='fillVacancy'){
    appointmentReceipt=received.content.match(/【回执 (r[0-9]+)/)?.[1];
    assert(appointmentReceipt);
    appointmentText=received.content.split('】')[1].split('（行动号')[0];
   }
  }
  if(game.turn!==round){
   round=game.turn;queue=[];
   const s=conv.messages[0].text;
   const sections=Array.from(s.matchAll(/^- (p\/\S+?)「([^\n]+?)」〔/gm),m=>({matter:m[1],title:m[2]}));
   const deal=sections.filter(x=>x.matter.includes('/decision/'));
   const collision=deal.filter(x=>x.title.includes('撞车'));
   assert.equal(collision.length,round>=3?1:0,s);
   const add=(name,input,match,error=false)=>queue.push({name,input,match,error});
   if(round>=3){
    const {matter}=collision[0];
    assert(originals.every(x=>matter.includes(encodeURIComponent(x))));
    collisionCalls++;
    add('inspectMatter',{matter},/待辨/);
    if(round===3){
     for(const source of originals)add('transferPublic',{matter,source},/非本案/,true);
     add('closeMatter',{matter,account:'两部都已照额实拨'},/同一标的待辨/,true);
     add('deferMatter',{matter,reason:'共用原库，两个原决定均留案核明'},/留案/);
    }else{
     // Bad prose remains rejected even after the wording limit. It must
     // never turn "both originally waiting" into executed or auto-cancelled.
     for(let i=0;i<3;i++)add('closeMatter',{matter,account:'两部都已照额实拨'},/同一标的待辨/,true);
    }
   }
   const app=deal.find(x=>x.matter.endsWith(encodeURIComponent(independent)));
   assert.equal(!!app,round===3);
   if(app){
    const {matter}=app;
    add('inspectMatter',{matter},/当前实缺/);
    add('fillVacancy',{matter,source:independent},/实缺→候选者/);
    add('closeMatter',()=>({matter,account:appointmentText}),/已结/);
   }
   for(const {matter} of sections.filter(x=>x.matter.includes('/facet/'))){
    if(round===3&&matter.endsWith('facet%3A4'))add('closeMatter',()=>({matter,account:'本面以实账为准：'+appointmentReceipt}),/已结/);
    else if(round>=2&&matter.endsWith('facet%3A2'))
     add('deferMatter',{matter,reason:'本期原公库未落实；继续待核'},/留案/);
    else add('closeMatter',{matter,account:'本期无事，因本面没有新增可核实账'},/已结/);
   }
  }
  if(!queue.length)return response('只按原回执收工。');
  previous=queue.shift();
  const {name,input}=previous;
  return response('',[{name,input:typeof input==='function'?input():input,id:'collision-'+(++serial)}]);
 };
 w.hook((...args)=>{try{return reply(...args);}catch(e){console.error(e.stack);throw e;}});
 return {summary:()=>({collisionCalls,appointmentText})};
}
async function run({alter=false}={}){
 const w=await enter({partial:'collision'}),{c,game,db,B,R}=w,port=install(w);
 const appoint=(g)=>c.TM.FactionOffices.seat(g,{faction:'fb',positionId:'vb'}).seat;
 const transfer=(from,to,label)=>{
  const r=c.TM.PublicTreasury.transfer({game,from:'region:'+from,to:'region:'+to,amounts:{money:55},transactionId:label});
  assert(r.ok,JSON.stringify(r));
 };
 const round=()=>B.run(B.request().ticket);
 await w.enroll(R.Pending.planForTrial,'甲国','a',cash,left);
 assert.equal((await round()).state,'committed',w.errors.join('\n'));
 transfer('甲州','乙州','fixture-temporary-outflow');
 assert.deepEqual(funds(game),[45,125,80]);
 assert.equal(R.Pending.view(left),null,'the authentic earlier decision does not have enough stock on its first due turn');
 // At most one original NPC plan per faction per turn: the overlapping plan
 // arrives from the same real source mechanism on the following turn.
 await w.enroll(R.Pending.planForTrial,'甲国','a',{...cash,toAccount:'region:丙州',amounts:{money:30}},right);
 await w.enroll(R.Pending.planForTrial,'乙国','b',seat,independent);
 assert.equal((await round()).state,'committed',w.errors.join('\n'));
 transfer('乙州','甲州','fixture-temporary-return');
 assert.deepEqual(funds(game),[100,70,80]);
 const witness=Object.fromEntries(originals.map(id=>[id,c.TM.PoliticalActions.signature(packet(game,id))]));
 const verify=(g,advanced)=>{
  assert.equal(g.turn,advanced);
  assert.equal(c.TM.SimTime.now(g),30*(advanced-1));
  assert.deepEqual(funds(g),[100,70,80]);
  for(const id of originals){
   assert.equal(packet(g,id).status,'waiting');
   assert.equal(c.TM.PoliticalActions.signature(packet(g,id)),witness[id]);
   assert(!g._npcActionState.receipts[key(id)]);
   assert(!g._publicTreasuryTransfers.some(x=>x.id===id+':0:execute'));
  }
  if(advanced>=4){
   assert.equal(appoint(g).holders[0].appointmentId,independent+':0');
   assert.equal(g._npcActionState.receipts[key(independent)].result.actionId,independent+':0');
   assert.equal(g._npcActionState.politicalPending.filter(x=>x.status==='completed').length,1);
   assert(g._refereeUnresolvedFacets.facets.includes(2));
   assert.doesNotMatch(JSON.stringify(g.shijiHistory),/两部都已照额实拨|canal-cash|storehouse-cash|original-appointment/);
  }else assert.equal(appoint(g).vacancyCount,1);
 };
 if(alter){
  const native=c._endTurn_updateSystems;
  c._endTurn_updateSystems=async(...args)=>{
   await native(...args);
   packet(game,left).decision.actions[0].purpose='试验：原据意外改写';
  };
  assert.equal((await round()).state,'rolled-back',w.errors.join('\n'));
  verify(game,3);
  assert.match(w.errors.join('\n'),/留待复核的原决定或其凭据在本期发生不明变化/);
  for(const slot of ['autosave','slot_0']){
   const loaded=(await db.api.load(slot)).gameState.GM;
   assert.equal(loaded.turn,3);
   assert.equal(appoint(loaded).vacancyCount,1);
   assert(!loaded._npcActionState.receipts[key(independent)]);
  }
 }else{
  for(const advanced of [4,5]){
   const result=await round();
   assert.equal(result.state,'committed',w.errors.join('\n'));
   verify(game,advanced);
   for(const slot of ['autosave','slot_0'])verify((await db.api.load(slot)).gameState.GM,advanced);
   assert.equal(c.TM.PoliticalActions.flush(),0,'the original old queue must not execute either waiting decision');
  }
  assert.equal(port.summary().collisionCalls,2);
 }
 assert.equal(w.online(),0);
}
(async()=>{
 await run();console.log('PASS colliding registered cash decisions stay pending across two canonical commits; independent appointment settles once');
 await run({alter:true});console.log('PASS post-settlement corruption of either original still fails the original atomic integrity gate');
})().catch(e=>{console.error(e.stack);process.exitCode=1;});
