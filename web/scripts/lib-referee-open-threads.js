'use strict';
const assert=require('node:assert/strict');
const {configuredDayJudge}=require('./smoke-referee-turn-wire');
const local=x=>x?.type==='referee-open-thread';
const facts='甲州赈银60两已从太仓实拨',header='【伏笔簿·未结原赈运】';

async function verify({c,mode,original,id,order,stock,open,desk,label,read,setJudge,observe,unexpected}){
  const gm=()=>c.GM,n=original._aiMemory.at(-1)._refereeDayCloseout,old='旧卷普通伏笔，不受裁判留查替换。',
    markers=world=>(world._foreshadows||[]).filter(local),only=mode.endsWith('-receipt-only'),late=mode.endsWith('-late-private');
  assert(original._foreshadows.some(row=>row.text===old));
  assert(gm()._foreshadows.some(row=>row.text===old));
  if(only){
    assert.equal(markers(original).length,0);assert(!n.pendingRelief);assert(!n.openThread);
    assert.equal(order(gm()).status,'pending');
    return console.log('PASS receipts-only preserves the actual pending game order without creating a threaded memory');
  }
  assert.equal(markers(original).length,1);
  const marker=markers(original)[0];
  assert.equal(marker.sequence,1);assert.equal(marker.witness,n.recordedBy);
  assert.equal(n.openThread,'relief-unresolved');
  assert(!JSON.stringify(marker).includes(order(gm()).id)&&!JSON.stringify(marker).includes(id));
  const portable=c.TM.Referee.PublicHistory.portableWorld(original);
  assert.equal(markers(portable).length,0);assert(portable._foreshadows.some(row=>row.text===old));
  assert.deepEqual(JSON.parse(JSON.stringify(c.TM.Referee.StateBoard.ordinaryThreads(gm()._foreshadows))),[{turn:1,text:old}]);
  const steward=c.TM.MemorySteward,capacity=c.getCompressionParams().foreCompressThreshold;
  assert(Number.isSafeInteger(capacity)&&capacity>0&&capacity<3000);
  const compressionWorld={turn:gm().turn,_foreshadows:[marker,...Array.from({length:capacity+2},(_,i)=>
    ({turn:1,text:'普通可压旧伏笔 '+i}))]};
  const work=steward.scan(compressionWorld),prepared=steward.buildConsolidationRequest(work,compressionWorld);
  assert(work.tasks.some(t=>t.layer==='foreshadows'));
  assert(!prepared.user.includes('referee-open-thread')&&!prepared.user.includes(order(gm()).id));
  assert(prepared.user.includes('普通可压旧伏笔'));
  const stored=steward.applyConsolidation(compressionWorld,work,{foreshadows_active:'普通原伏笔压缩结果。'});
  assert(stored.applied.includes('foreshadows'));
  assert.equal(markers(compressionWorld)[0],marker,'ordinary consolidation cannot replace the actual native thread');
  const shape=()=>[gm().transferOrders.length,order(gm()).id,order(gm()).deliveredAmount,stock(gm())];
  const baseline=shape();
  for(let d=2;d<=3;d++){
    assert((await c.TM.Clock.stepDay(gm(),{silent:true,hasKey:false})).ok);
    const shots=[];
    observe((body,wire)=>{if(body.tools?.length)shots.push(wire);});
    if(late&&d===3){
      const db=c.TM_SaveDB,verify=db.verifyConfiguredOpenReliefThread;
      db.verifyConfiguredOpenReliefThread=async function(...args){
        const approved=await verify.apply(this,args);
        if(approved?.length)gm().qijuHistory.find(row=>row._edictRef===id).accessPolicy='ruler';
        return approved;
      };
    }
    setJudge(configuredDayJudge(c,d-1,d,'',1));
    const sheet=open();assert(desk.select(sheet,label));await desk.click(sheet,label);
    assert.equal(shots.length,6);
    const accessible=!(late&&d===3);
    assert.equal(shots[0].includes(header),accessible);
    assert.equal(shots[0].includes(facts),accessible);
    assert(shots.every(w=>!w.includes(order(gm()).id)&&!w.includes(id)));
    assert(shots.slice(1).every(w=>!w.includes(header)&&!w.includes(facts)));
    assert.deepEqual(shape(),baseline,'only carry pending, not a second payment');
    const pair=await read();assert.deepEqual(pair[0].gameState,pair[1].gameState);
    assert.equal(pair[0].gameState.GM.clock.inferenceSeq,d);assert.equal(markers(pair[0].gameState.GM).length,1);
    assert(await c.SaveManager.loadFromSlot(0));assert.deepEqual(shape(),baseline);
  }
  if(!late){
    for(let d=4;d<=30;d++)assert((await c.TM.Clock.stepDay(gm(),{silent:true,hasKey:false})).ok);
    assert(order(gm()).deliveredAmount>0);assert(order(gm()).processedAmount>0);
    assert.equal(order(gm()).id,baseline[1]);assert.equal(gm().transferOrders.length,1);
    assert(!c.TM.Referee.PublicHistory.hasOpenReliefThreads(gm()));
    assert.equal(markers(gm()).length,1,'automatic resolution is not rewriting the recorded choice');
  }
  assert.equal(unexpected(),0);
  return console.log('PASS a genuine pending relief thread survives neutral saves and stops being read when no longer pending or authorized');
}
module.exports={verify};
