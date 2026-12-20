'use strict';
// Real official input, compatibility 鸿雁 control and real native calendar.
// Each local fixed-process case uses a new storage origin; no provider calls.
const assert=require('node:assert/strict');
const {bootOfficial,stop}=require('./lib-referee-native-official-ui');
const original='char_jianyan1_01',worker='char_jianyan1_31';

function sendOriginal(U,recipient){
  const checks=Array.from({length:5},(_,i)=>({value:String(i),checked:true,dataset:{dailyMaterial:'new'}}));
  const els={details:{open:true,addEventListener(){}},'#daily-target':{value:recipient.id},'#daily-third':{value:''},'#daily-feedback':{}};
  const panel={querySelector:k=>els[k]||null,querySelectorAll:k=>k==='input[data-daily-material]'?checks:[],contains:()=>true};
  U.render(panel);
  assert.match(panel.innerHTML,/请求协助整理材料/);
  const button={dataset:{dailyNew:'assistance'},closest:what=>what==='button'?button:null};
  panel.onclick({target:button});
}

async function run(mode){
  const {c,TM,out,stepTo,db}=await bootOfficial('绍宋·建炎元年八月（官方）.json',{actor:original,
    source:{characters:513,factions:39,officeTree:32,memorials:9,openingLetters:13,rigidHistoryEvents:23}});
  const {DailyActivities:D,DailyUI:U}=TM.NPC,K=TM.Clock;
  const next=()=>K.stepDay(c.GM,{silent:true,hasKey:false});
  await stepTo(1);
  sendOriginal(U,D.person(worker));
  const id=D.plans().find(p=>p.actorId===original&&p.targetId===worker&&p.localActivity.kind==='assistance')?.id;
  assert(id);
  const plan=()=>D.get(id),docs=()=>plan().localActivity.documents||[];
  const response=plan().messages.find(m=>m.phase==='respond');
  assert.equal(plan().status,'working');
  assert.deepEqual([plan().localActivity.acceptedDay,plan().localActivity.readyDay],[1,3]);
  assert.equal(response.status,'delivered');assert(response.deliveryRef);
  const expected=JSON.parse(JSON.stringify(plan().localActivity.task.materials));assert.equal(expected.length,5);
  await stepTo(29);
  assert.equal(D.view(plan(),D.person(worker)).nextPhase,'');assert.equal(docs().length,0);
  if(mode==='human')assert(TM.Player.possess(worker).ok);
  if(mode==='missing-acceptance')delete c.GM._npcActionState.receipts[JSON.stringify([response.actionId,response.phase])];
  let day30;
  if(mode==='retry'){
    const collect=c.FixedExpense.collect;
    c.FixedExpense.collect=()=>{throw Error('fixed monthly stop before the original month can commit');};
    try{await assert.rejects(next(),/fixed monthly stop/);}
    finally{c.FixedExpense.collect=collect;}
    assert.equal(D.day(),30);assert.equal(c.GM.turn,1);assert.equal(c.GM.clock.monthlySeq,0);
    assert.equal(plan().status,'working');assert.equal(docs().length,0);
    day30=await next();
    assert(day30.monthlyRetried);assert.deepEqual([day30.fromDay,day30.toDay],[30,30]);
  }else day30=await next();
  assert(day30.ok&&day30.monthlyRan&&day30.toDay===30);
  assert.deepEqual([c.GM.turn,c.GM.clock.monthlySeq],[2,1]);
  const month=c.GM._tmTime.receipts['monthly:1:30'];
  assert.deepEqual([month.fromTurn,month.toTurn,month.fromDay,month.toDay,month.days],[1,2,30,30,30]);
  if(mode==='human'||mode==='missing-acceptance'){
    assert.equal(D.view(plan(),D.person(worker)).nextPhase,'perform','the original work remains possible through its existing owner');
    assert.equal(plan().status,'working');assert.equal(docs().length,0);
    await stepTo(31);assert.equal(docs().length,0);
  }else{
    assert(day30.newMailArrived,'normal clock signals receipt from the existing inbox');
    const check=()=>{
      assert.equal(plan().status,'awaiting_feedback','no fictional player acknowledgement');
      assert.equal(docs().length,1);
      const [doc]=docs(),sent=plan().messages.filter(m=>m.kind==='delivery'),entry=plan().steps.filter(s=>s.phase==='perform');
      assert.equal(sent.length,1);assert.equal(entry.length,1);
      assert.deepEqual([doc.createdDay,doc.receivedDay,doc.authorId,doc.receivedBy,doc.status],[30,30,worker,original,'received']);
      assert.deepEqual(JSON.parse(JSON.stringify(doc.sources)),expected);
      assert.equal(sent[0].data.documentId,doc.id);
      const receipt=c.GM._npcActionState.receipts[JSON.stringify([entry[0].actionId,'perform'])]?.result;
      assert.equal(receipt.planId,id);assert.equal(receipt.deliveryRefs[0].sourceMessageId,sent[0].id);
      const inbox=c.GM.letters.filter(l=>l.npcPlanId===id&&l.npcMessageId===sent[0].id);
      assert.equal(inbox.length,1);assert.equal(inbox[0]._playerRead,false);
    };
    check();
    for(const d of [30,31]){
      if(d===31)await stepTo(d);
      assert(await c.SaveManager.saveToSlot(2,'fixture ordinary assistance'));
      const raw=await db.load('slot_2');assert.equal(raw.gameState.GM._tmTime.currentDay,d);
      assert(await c.SaveManager.loadFromSlot(2));check();
      assert.equal(c.GM.clock.monthlySeq,1);
    }
  }
  assert.deepEqual(out,{external:0,legacy:0,fixed:0});
  console.log('PASS real Shaosong ordinary inbox and native day continue accepted original local assistance only',mode);
}
run(process.argv[2]||'normal').catch(error=>{console.error(error);process.exitCode=1;}).finally(stop);
