'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {enter}=require('./lib-referee-rehearsal-storage');
const plain=x=>JSON.parse(JSON.stringify(x));
async function run(){
 const w=await enter(),{c,B,game:g,db}=w,T=c.TM,P=T.PoliticalActions,L=T.NPC.ActionLedger;
 for(const f of ['tm-faction-npc-memorial.js','tm-hongyan-office.js'])c.load(f);
 c.renderLetterPanel=()=>{};
 const adapter=fs.readFileSync(path.join(__dirname,'../ui/adapter/letters.js'),'utf8').replace(/^import .*$/gm,'').replace(/^export /gm,'');
 const letters=vm.runInContext('(()=>{'+adapter+'\nreturn {letter,inbox,planChoices};})()',c);
 const body='请核对卷仓名册，并将缺页另行列报。';
 w.hook(conv=>assert(!JSON.stringify(conv).includes(body),'private original must not be sent to judge or history'));
 const settle=async()=>assert.equal((await B.run(B.request().ticket)).state,'committed',w.errors.join('\n'));
 await settle();
 const p=g._npcPlans.find(n=>n.sourceId==='local:memorial:fa:2'),negative=g._npcPlans.find(n=>n.sourceId==='local:memorial:fb:2');
 assert(p&&negative,'same original candidate from the real previous settlement');
 const own=g.chars.find(x=>x.id===g.playerCharacterId),actor=P.resolve('character',{id:p.actorId}),position=c.fa.officeTree[0].positions[0];
 const args={type:'memorial',sourcePlanId:p.id,targetId:own.id,content:body};
 const send=(op,org=c.fa,actorId=actor.id,source='offline:original-paper')=>
   T.FactionActionEngine.applyDecision(org,{actions:[op]},{actorId,sourceId:source}).results[0];
 const refuse=(op,org,actorId,source)=>{
   const before=plain(L.state(g).receipts);
   assert.equal(send(op,org,actorId,source).outcome,'blocked');
   assert.deepEqual(plain(L.state(g).receipts),before);
   assert((g._npcPlans||[]).every(q=>!q.messages?.length));
   assert(!g.letters.length&&!g.memorials.length);
 };
 refuse({...args,type:'edict'});
 refuse({...args,content:undefined,summary:'只是摘要'});
 refuse({...args,content:'   '});
 refuse({...args,content:p.intent});
 refuse({...args,planId:'previous-unrelated-letter'});
 position.expiresTurn=g.turn;
 refuse(args);
 delete position.expiresTurn;
 const review=(x,decision,org,source='review:'+x.id,extra={})=>
   send({type:'memorial',sourcePlanId:x.id,decision,reason:'原材料仍待核对',...extra},org,x.actorId,source);
 const refuseReview=(x,decision,org,source,extra)=>{
   const before=plain(L.state(g).receipts),plans=plain(g._npcPlans);
   const r=review(x,decision,org,source,extra);
   assert.equal(r.outcome,'blocked',source+': '+JSON.stringify(r));
   assert.deepEqual(plain(L.state(g).receipts),before);
   assert.deepEqual(plain(g._npcPlans),plans);
 };
 assert.equal(review(negative,'reject',c.fb).outcome,'submitted');assert.equal(negative.status,'cancelled');
 assert.equal(review(negative,'reject',c.fb).duplicate,true);
 refuse({...args,sourcePlanId:negative.id},c.fb,negative.actorId,'cancelled-original');
 const defer=review(p,'defer',c.fa);
 assert.equal(defer.outcome,'submitted');assert.equal(p.nextTurn,3);refuse(args);
 assert.equal(review(p,'defer',c.fa).duplicate,true);
 refuseReview(p,'defer',c.fa,'review:too-early');
 refuseReview(p,'reject',c.fa,'review:too-early-reject');
 await settle();
 const currentOffices=T.OfficeHolderState.activeAssignments(g,P.resolve('character',{id:actor.id}),{organizationId:c.fa.id});
 assert(currentOffices.length);
 const expiry=currentOffices.map(({pos})=>[pos.id,pos.expiresTurn]);
 for(const {pos} of currentOffices)pos.expiresTurn=g.turn;
 refuseReview(p,'reject',c.fa,'review:expired-office');
 for(const [id,until] of expiry){
   const {pos}=T.OfficeHolderState.position(g,{organizationId:c.fa.id,positionId:id});
   if(until==null)delete pos.expiresTurn;else pos.expiresTurn=until;
 }
 g._npcPlans.push({...p});
 refuseReview(p,'reject',c.fa,'review:ambiguous-original');
 g._npcPlans.pop();
 g._npcPlans.unshift({id:p.id,kind:'unrelated',actorId:p.actorId,status:'active'});
 refuseReview(p,'defer',c.fa,'review:non-candidate-with-same-id');
 g._npcPlans.shift();
 const sent=send(args);
 assert.equal(sent.outcome,'submitted',JSON.stringify(sent));
 assert.equal(sent.actionId,'political-plan:'+p.id);
 const exact=send(args,c.fa,actor.id,'offline:explicit-exact-retry');
 assert.equal(exact.duplicate,true);assert.equal(exact.actionId,sent.actionId);
 assert.equal(send({...args,content:'不同的原文'}).reason,'action_id_conflict');
 assert.equal(send({...args,targetId:'l'}).reason,'action_id_conflict');
 const canonical=g._npcPlans.find(x=>x.id===sent.planId),id=sent.operationRefs[0].id;
 const check=(world,arrived)=>{
   const orig=world._npcPlans.find(x=>x.id===canonical.id),msg=orig.messages[0];
   assert.equal(orig.messages.length,1);assert.equal(msg.id,id);
   assert.equal(msg.content,body);assert.equal(msg.toId,own.id);assert.equal(msg.fromId,actor.id);
   assert.equal(msg.status,arrived?'delivered':'in_transit');
   const same=world.letters.filter(l=>l.id===id);
   assert.equal(same.length,arrived?1:0);
   assert.equal(orig.knowledge[own.id]?.lastMessageId,arrived?id:undefined);
   assert.equal(world._npcPlans.find(x=>x.id===p.id).linkedPlanId,orig.id);
   assert.equal(Object.values(world._npcActionState.receipts).filter(e=>e.result?.actionId===sent.actionId).length,1);
   assert.equal(world.memorials.length,0,'actual political correspondence never creates a second formal memorial');
   assert(!JSON.stringify(world.shijiHistory).includes(body));
 };
 assert.equal(letters.letter(id),null);check(g,false);
 refuseReview(p,'reject',c.fa,'review:already-in-transit');
 refuseReview(p,'defer',c.fa,'review:resent-deferral');
 const replay=review(p,'defer',c.fa);
 assert.equal(replay.duplicate,true);assert.equal(replay.actionId,defer.actionId,'the original review receipt is still replayable');
 const installed=()=>g._npcPlans.find(x=>x.id===p.id),proof=()=>L.state(g).receipts,slot=JSON.stringify([sent.actionId,'execute']);
 const {status,linkedPlanId,lastActionId,receiptPhase}=installed();
 // A stale active-looking candidate cannot discard either independent sign of the real dispatch.
 const changed=installed();
 changed.status='active';delete changed.linkedPlanId;delete changed.lastActionId;delete changed.receiptPhase;
 refuseReview(p,'reject',c.fa,'review:dispatch-receipt-alone');
 installed().linkedPlanId=linkedPlanId;
 const prior=proof()[slot];delete proof()[slot];
 refuseReview(p,'defer',c.fa,'review:dispatch-link-alone');
 proof()[slot]=prior;Object.assign(installed(),{status,linkedPlanId,lastActionId,receiptPhase});
 check(g,false);
 assert(await c.SaveManager.saveToSlot(1,'原候文·在途'));
 check((await db.api.load('slot_1')).gameState.GM,false);
 await settle();check(g,true);
 assert.equal(letters.letter(id).content,body);
 assert.deepEqual(Array.from(letters.inbox().fresh,v=>v.id),[id],'actual delivered paper is the unique ordinary inbox row');
 assert.equal(letters.planChoices(id),null,'isolated trial remains read-only for this private reply; no permission expansion');
 await settle();check(g,true);
 for(const key of ['autosave','slot_0'])check((await db.api.load(key)).gameState.GM,true);
 const attempts=w.asks();
 c.fullLoadGame=async ({gameState})=>{c.GM=gameState.GM;c.P=gameState.P;c._tmLoadGen++;return true;};
 c.closeSaveManager=()=>{};
 assert(await c.SaveManager.loadFromSlot(0));check(c.GM,true);
 assert.equal(B.request().ready,false);assert.equal(letters.letter(id).content,body);
 assert.equal(w.asks(),attempts);assert.equal(w.online(),0);
 const saved=c.GM._npcPlans.find(x=>x.id===canonical.id);
 const withdraw=c.NpcBehaviorRegistry.execute(P.resolve('character',{id:actor.id}),{
   behaviorType:'private_correspondence',actionId:'offline:formal-withdrawal',actorId:actor.id,
   planId:saved.id,phase:'cancel',content:'前函请暂缓办理。'
 });
 assert.equal(withdraw.outcome,'submitted',JSON.stringify(withdraw));
 assert.equal(withdraw.operationRefs[0].planId,saved.id);
 assert.equal(saved.messages[1].kind,'cancel');
 assert.equal(saved.messages[0].status,'delivered','the formal notice does not rewrite the dispatched original');
 console.log('PASS due and unique candidacy, reject/defer without new receipts on stale inputs, authored dispatch, exact replay, archive and formal withdrawal.');
}
run().catch(e=>{console.error(e);process.exitCode=1;});
