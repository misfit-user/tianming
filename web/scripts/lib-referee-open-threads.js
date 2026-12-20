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
  const aged=mode.includes('-aged'),beforePrivate=mode.endsWith('-before-private'),finale=aged?(mode.includes('-legacy-')?21:29):3;
  for(let d=2;d<=finale;d++){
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
    if(aged&&d===20&&beforePrivate)
      gm()._aiMemory.find(row=>row._refereeDayCloseout?.sequence===1).accessPolicy='ruler';
    if(aged&&d===23&&mode.endsWith('-private')&&!beforePrivate)
      gm().qijuHistory.find(row=>row._edictRef===id).accessPolicy='ruler';
    if(aged&&d===23&&mode.endsWith('-tampered')){
      const ix=gm()._foreshadows.findIndex(local);
      gm()._foreshadows[ix]={...gm()._foreshadows[ix],witness:'r999'};
    }
    setJudge(configuredDayJudge(c,d-1,d,'',1));
    const sheet=open();assert(desk.select(sheet,label));await desk.click(sheet,label);
    assert.equal(shots.length,6);
    const accessible=!(late&&d===3||
      aged&&(beforePrivate?d>=20:d>=23&&(mode.endsWith('-private')||mode.endsWith('-tampered'))));
    assert.equal(shots[0].includes(header),accessible,'eligible or withheld on original day '+d);
    assert.equal(shots[0].includes(facts),accessible);
    assert(shots.every(w=>!w.includes(order(gm()).id)&&!w.includes(id)));
    assert(shots.slice(1).every(w=>!w.includes(header)&&!w.includes(facts)));
    assert.deepEqual(shape(),baseline,'only carry pending, not a second payment');
    const pair=await read();assert.deepEqual(pair[0].gameState,pair[1].gameState);
    assert.equal(pair[0].gameState.GM.clock.inferenceSeq,d);assert.equal(markers(pair[0].gameState.GM).length,1);
    if(aged){
      const bank=pair[0].gameState.GM._aiMemory.filter(r=>r?._refereeDayCloseout);
      assert.equal(bank.length,Math.min(20,d));
      assert.equal(bank.some(r=>r._refereeDayCloseout.sequence===1),d<21);
      const saved=pair[0].gameState.GM,source=saved._edictTracker.find(t=>t.id===id),w=source._nativeDayGrantThread;
      assert.equal(!!w,d>=21&&!beforePrivate);
      if(d===21&&w){
        assert.equal(w.at,21);assert.equal(w.source._refereeDayCloseout.sequence,1);
        assert(!Object.hasOwn(w.source,'content')&&!Object.hasOwn(w.source,'text'));
        const copied=c.TM.Referee.PublicHistory.portableWorld(saved);
        assert(!copied._edictTracker.find(t=>t.id===id)._nativeDayGrantThread);
        assert.equal(markers(copied).length,0);
        assert.equal(order(copied).deliveredAmount,0);
      }
    }
    assert(await c.SaveManager.loadFromSlot(0));assert.deepEqual(shape(),baseline);
  }
  if(mode.includes('-legacy-')){
    const retry=mode.endsWith('-retry-private'),arrived=mode.endsWith('-delivered');
    for(let d=finale+1;d<=(arrived?31:finale+1);d++)assert((await c.TM.Clock.stepDay(gm(),{silent:true,hasKey:false})).ok);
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
    // The only prior supplementary recall was triggered by the
    // referee-only closeout text. This small ordinary cue needs no SC05;
    // the separate real main fixture covers substantive ordinary synthesis.
    if(!arrived)assert.equal(other.length,2,'ordinary preparation has no synthesis for isolated closeout text');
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
  if(mode.includes('-aged-arrival')){
    assert.equal(finale,29);
    assert((await c.TM.Clock.stepDay(gm(),{silent:true,hasKey:false})).ok);
    const tracker=world=>world._edictTracker.find(t=>t.id===id),
      credit=tracker(gm())._nativeDayGrantArrival,arrivals=()=>c.TM.Referee.ReliefGrant.readArrivalAnnals(gm()),
      afterMonth=JSON.stringify([gm().guoku,gm().neitang,gm().adminHierarchy,gm().transferOrders]),
      sealPrivate=mode.endsWith('-private-at-seal'),withheld=beforePrivate||mode.endsWith('-tampered')||sealPrivate,
      lateStamp=mode.endsWith('-late-witness');
    if(sealPrivate)gm().qijuHistory.find(row=>row._edictRef===id).accessPolicy='ruler';
    assert.equal(gm().turn,2);
    assert(credit?.net>0&&credit.gross>credit.net);
    assert.equal(credit.order,baseline[1]);assert.equal(order(gm()).deliveredAmount,credit.net);
    assert(!gm()._aiMemory.some(r=>r._refereeDayCloseout?.sequence===1));
    assert(!tracker(gm())._nativeDayGrantArrival.annal);assert.equal(arrivals().length,0);
    const routine=configuredDayJudge(c,29,30,'',2);
    let stories=0;
    setJudge((packet,opts)=>{
      if(opts.id!=='referee-chronicle')return routine(packet,opts);
      const body=JSON.parse(packet.messages[0].text);
      if(!body.rows.length)return routine(packet,opts);
      stories++;
      assert.equal(body.rows.length,1);assert(!withheld);
      assert.equal(body.rows[0].id,'first-credit:'+credit.order+':30');
      assert(body.rows[0].fact.includes('首期净入 '+Number(credit.net.toFixed(8))+' 两'));
      assert(body.rows[0].fact.includes('原尚未处理款仍在途'));
      if(lateStamp)tracker(gm())._nativeDayGrantThread={...tracker(gm())._nativeDayGrantThread,day:22};
      const reply=JSON.stringify({order:[body.rows[0].id],style:'annal'});
      return {ok:true,text:reply,assistant:{role:'assistant',text:reply,toolCalls:[]}};
    });
    const next=open();assert(desk.select(next,label));await desk.click(next,label);
    assert.equal(stories,withheld?0:1,'one actual historian shares only the native first-credit receipt after old memo eviction');
    const sealed=await read();
    assert.deepEqual(sealed[0].gameState,sealed[1].gameState);
    const world=sealed[0].gameState.GM,proven=!withheld&&!lateStamp;
    assert.equal(world.clock.inferenceSeq,30);assert.equal(world.clock.lastInferenceDay,30);
    const stamp=tracker(world)._nativeDayGrantArrival?.annal;
    assert.equal(!!stamp,proven);
    if(proven){assert.equal(stamp.receipt,'first-credit:'+credit.order+':30');assert.equal(stamp.sequence,30);}
    assert.equal(JSON.stringify([gm().guoku,gm().neitang,gm().adminHierarchy,gm().transferOrders]),afterMonth);
    assert.equal(arrivals().length,proven?1:0);
    assert(await c.SaveManager.loadFromSlot(0));
    assert.equal(order(gm()).deliveredAmount,credit.net);assert.equal(arrivals().length,proven?1:0);
    assert.equal(c.TM.Referee.PublicHistory.readNativeDayBodies(gm()).filter(r=>r.body.includes('首期净入')).length,proven?1:0);
    const portable=c.TM.Referee.PublicHistory.portableWorld(world);
    assert(!tracker(portable)._nativeDayGrantThread&&!tracker(portable)._nativeDayGrantArrival?.annal);
    assert.equal(order(portable).deliveredAmount,credit.net);
    assert((await c.TM.Clock.stepDay(gm(),{silent:true,hasKey:false})).ok);
    setJudge(configuredDayJudge(c,30,31,'',2));
    const again=open();assert(desk.select(again,label));await desk.click(again,label);
    const pair=await read();assert.deepEqual(pair[0].gameState,pair[1].gameState);assert.equal(pair[0].gameState.GM.clock.inferenceSeq,31);
    assert.equal(arrivals().length,proven?1:0);assert.equal(gm().transferOrders.length,1);
    assert.equal(order(gm()).deliveredAmount,credit.net);
    assert(!c.TM.Referee.PublicHistory.hasOpenReliefThreads(gm()));
    assert.equal(unexpected(),0);
    return console.log('PASS aged real original first credit archives once without repeating economics',mode);
  }
  if(!late&&!(aged&&mode.endsWith('-private'))){
    for(let d=finale+1;d<=30;d++)assert((await c.TM.Clock.stepDay(gm(),{silent:true,hasKey:false})).ok);
    assert(order(gm()).deliveredAmount>0);assert(order(gm()).processedAmount>0);
    assert.equal(order(gm()).id,baseline[1]);assert.equal(gm().transferOrders.length,1);
    assert(!c.TM.Referee.PublicHistory.hasOpenReliefThreads(gm()));
    assert.equal(markers(gm()).length,1,'automatic resolution is not rewriting the recorded choice');
  }
  assert.equal(unexpected(),0);
  return console.log('PASS a genuine pending relief thread survives neutral saves and stops being read when no longer pending or authorized');
}
module.exports={verify};
