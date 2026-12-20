'use strict';
const assert=require('node:assert/strict');
const {configuredDayJudge,openNormalDesk}=require('./smoke-referee-turn-wire');
const local=x=>x?.type==='referee-open-thread';
const facts='甲州赈银60两已从太仓实拨',header='【伏笔簿·未结原赈运】';

async function verify({c,mode,original,id,order,stock,open,desk,label,read,setJudge,observe,offlineAsset,checkOutward,unexpected}){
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
  if(mode.includes('-legacy-')){
    const retry=mode.endsWith('-retry-private'),arrived=mode.endsWith('-delivered');
    for(let d=4;d<=(arrived?31:4);d++)assert((await c.TM.Clock.stepDay(gm(),{silent:true,hasKey:false})).ok);
    assert.equal(c.TM.Referee.PublicHistory.hasOpenReliefThreads(gm()),!arrived);
    const originalPair=(await read()).slice(0,2),physicalShape=shape(),oldDesk=openNormalDesk(c),shots=[],other=[];
    const sentinel='旧状态板仍走原推演';
    gm()._stateBoard={turn:gm().turn-1,mood:sentinel};
    c.P.ai={key:'fixture-only',url:'http://localhost/never-called',model:'gpt-4o-mini',stream_sc1:false};
    Object.assign(c.P.conf,{agentModeEnabled:false,analysisDepth:'lite'});
    c._runPreSubmitPartyClassCalibration=async()=>{};
    c.__newui={game:{perspective:oldDesk.perspective}};
    c.fetch=async(url,req)=>{
      const asset=offlineAsset(url,req);if(asset)return asset;
      if(!String(url).startsWith('http://localhost/never-called'))checkOutward(url);
      else{
        const wire=JSON.stringify(JSON.parse(req.body).messages);
        if(wire.includes(sentinel)){
          shots.push(wire);
          if(retry&&shots.length===1){
            gm().qijuHistory.find(row=>row._edictRef===id).accessPolicy='ruler';
            return new Response('fixture retry',{status:503});
          }
        }else other.push(wire);
      }
      throw Object.assign(Error('stop after actual ordinary SC1 packet'),{name:'AbortError',code:'AI_ABORTED'});
    };
    await oldDesk.normalAdvance({court:false});
    assert.equal(shots.length,retry?2:1,'only the original SC1 request and its ordinary retry');
    assert(other.every(wire=>!wire.includes(header)&&!wire.includes('referee-open-thread')));
    if(!arrived)assert.equal(other.length,3,'same three ordinary preparation calls as before optional native memory');
    for(const [i,wire] of shots.entries()){
      assert.equal(wire.split(header).length-1,!arrived&&i===0?1:0);
      if(!arrived&&i===0){assert(wire.includes(facts));assert(wire.includes('不另立案、不重拨、不报到账'));}
      assert(wire.includes(sentinel)&&wire.includes(old));
      assert(!wire.includes('referee-open-thread')&&!wire.includes('_refereeDayCloseout'));
    }
    assert.deepEqual((await read()).slice(0,2),originalPair);
    assert.deepEqual(shape(),physicalShape);
    assert.equal(unexpected(),0);
    return console.log('PASS actual ordinary SC1 reads only proven original outstanding relief',mode);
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
