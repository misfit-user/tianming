'use strict';
// Full authored official scenario, real local month and NewUI mail. All provider replies are fixed offline.
const assert=require('node:assert/strict');
const {bootOfficial,stop}=require('./lib-referee-native-official-ui');
const {stationery,text}=require('./smoke-referee-courier-original-link');
const {pick}=require('./smoke-referee-native-edict-archive');
const body='请校核来往文书中的册籍，复明具体缺项。';

(async()=>{
  const mode=process.argv[2]||'normal',old=mode==='old-document',kind=old?'court_alignment':'memorial';
  const {c,TM,db,stepTo,seal,out}=await bootOfficial('天启七年·九月（官方）.json',{
    actor:'char_mp3yvbcal6op0',source:{characters:217,factions:22,officeTree:37,openingLetters:1,rigidHistoryEvents:0},privateText:[body]
  });
  await stepTo(1);await seal(1,1);await stepTo(2);
  const g=c.GM,B=TM.PoliticalActions,seat=TM.Referee.Pending.playerSeat(g),recipient=seat.a.id;
  const lead=B.principals(seat.f,null).find(r=>r.assignment.pos&&r.actor.id!==recipient);
  assert(lead);assert.equal(lead.actor.name,'魏忠贤');
  const candidate=B.offer(seat.f,lead.actor,{type:kind,intent:'按本人所知决定是否提出文书'},'official-quiet-courier-2');
  assert(candidate);
  const r=TM.FactionActionEngine.applyDecision(seat.f,{actions:[{
    type:kind,sourcePlanId:candidate.id,targetId:recipient,content:body
  }]},{actorId:lead.actor.id,actingPositionId:lead.assignment.pos.id,sourceId:'official-quiet-document'}).results[0];
  assert.equal(r.outcome,'submitted');assert.equal(r.actorId,lead.actor.id);assert.equal(r.targetId,recipient);
  assert.equal(r.actionId,'political-plan:'+candidate.id);
  assert.equal(candidate.linkedPlanId,r.planId);
  const plan=w=>w._npcPlans.find(p=>p.id===r.planId),message=plan(g).messages[0].id;
  assert.deepEqual(JSON.parse(JSON.stringify(r.operationRefs)),[{kind:'npc_message',id:message,planId:r.planId}]);
  const key=JSON.stringify([r.actionId,'execute']);
  const nativeSource=g._npcActionState.receipts[key];assert(nativeSource);
  const papers=w=>w.facs.find(f=>f.id===seat.f.id)[old?'npcChaoyi':'npcMemorials'];
  assert(papers(g).some(x=>x.id===r.actionId&&x.planId===r.planId&&x.fromId===lead.actor.id&&x.targetId===recipient&&x.content===body));
  if(mode==='missing-source')delete g._npcActionState.receipts[key];
  if(mode==='unmatched-paper')papers(g).find(x=>x.id===r.actionId).content='该号原纸并非眼前这一份';
  const pending=w=>{
    const p=plan(w),m=p.messages[0];
    assert.equal(p.status,'in_transit');assert.equal(m.status,'in_transit');
    assert.deepEqual([m.sentTurn,m.deliveryTurn,m.deliveredDay,m.deliveredTurn],[1,2,undefined,undefined]);
    assert(!p.knowledge[recipient]);assert(!w.letters.some(x=>x.id===message));
  };
  pending(g);
  await stepTo(29);pending(c.GM);
  if(mode==='reopen'){
    assert(await c.SaveManager.saveToSlot(2));assert(await c.SaveManager.loadFromSlot(2));pending(c.GM);
    assert(await c.SaveManager.saveToSlot(2));assert(await c.SaveManager.loadFromSlot(2));pending(c.GM);
  }
  await stepTo(30);
  assert.equal(c.GM.turn,2);assert.equal(c.GM.clock.monthlySeq,1);
  if(old||mode==='missing-source'||mode==='unmatched-paper'){
    pending(c.GM);await seal(30,2,pending);
    if(old){
      TM.Endturn.AI.apply.advancePoliticalLedger(true);
      assert.equal(plan(c.GM).messages[0].status,'delivered','unrelated ordinary document stays with its actual ordinary writer');
      assert.equal(c.GM.letters.filter(x=>x.id===message).length,1);
    }
    assert.deepEqual([out.external,out.legacy],[0,0]);
    return console.log('PASS real native month does not invent proof, substitute another original or process an unrelated ordinary document',mode);
  }
  const due=w=>{
    const p=plan(w),m=p.messages[0],letters=w.letters.filter(x=>x.id===message);
    assert.equal(m.status,'delivered','the original native month actually delivers the existing memorial');
    assert.equal(p.status,'awaiting_response');assert.equal(p.nextActorId,recipient);
    assert.equal(p.messages.length,1,'no simulated answer');
    assert.deepEqual([m.sentTurn,m.deliveryTurn,m.deliveredTurn,m.deliveredDay],[1,2,2,30]);
    assert.equal(p.knowledge[recipient].lastMessageId,message);assert.equal(letters.length,1);
    assert.deepEqual([letters[0].npcMessageId,letters[0].fromId,letters[0].toId,letters[0].deliveryDay,letters[0].content],
      [message,lead.actor.id,recipient,30,body]);
    assert(papers(w).some(x=>x.id===r.actionId&&x.content===body));
  };
  due(c.GM);
  if(mode==='reopen'){
    assert(await c.SaveManager.saveToSlot(2));assert(await c.SaveManager.loadFromSlot(2));due(c.GM);
  }else{
    await seal(30,2,due);
    for(const slot of ['autosave','slot_0'])due((await db.load(slot)).gameState.GM);
  }
  const engineTimer=c.setTimeout,ui=stationery(c);c.setTimeout=engineTimer;
  await ui.book.open(lead.actor.name);
  assert.equal(ui.letters.letter(message).content,body);
  assert(ui.letters.letter(message).can.reply);
  const row=pick(ui.root,n=>n.tag?.startsWith('button.lt-mi')&&text(n).includes(body));
  if(row)row.props.onclick();
  assert(text(ui.root).includes(body),'real Hongyan draws the received original');
  const reply=pick(ui.root,n=>n.tag?.startsWith('button')&&n.children.includes('回书'));
  assert(reply,'the original real reply control, not an automatic answer');
  assert(!pick(ui.root,n=>n.tag?.startsWith('button.q-yapai.lt-new')),'same-place NPCs do not regain unrestricted new compose');
  reply.props.onclick();
  assert(pick(ui.root,n=>n.tag?.startsWith('button')&&n.children.includes('遣使')),'bound response opens the existing original composer');
  assert(text(ui.root).includes('回应'));
  assert.equal(plan(c.GM).messages.length,1,'merely opening the original response does not submit one');
  await stepTo(31);due(c.GM);
  assert.deepEqual([out.external,out.legacy],[0,0]);
  console.log('PASS original issued NPC memorial actually arrives once, private and usable from normal Hongyan',mode,out.fixed);
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(stop);
