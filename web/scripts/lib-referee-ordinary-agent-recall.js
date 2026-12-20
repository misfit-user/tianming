'use strict';

const assert=require('node:assert/strict');
const {openNormalDesk}=require('./smoke-referee-turn-wire');

async function verify(c,mode,source,{read,offlineAsset,checkOutward}){
  const g=c.GM,kind=mode.split('-legacy-agent-')[1],sent=[],all=[],fallbacks=[];
  const hide=()=>{g.qijuHistory.find(q=>q._edictRef===source.e.id).accessPolicy='ruler';};
  assert((await c.TM.Clock.stepDay(g,{silent:true,hasKey:false})).ok);
  const desk=openNormalDesk(c),physical=(await read()).slice(0,2);
  c.__newui={game:{perspective:desk.perspective}};
  const known=await c.TM.Referee.PublicHistory.prepareLegacyCivilRecall(g,false,true);
  assert(known);assert.match(known(),/朝堂状态板·仍有效原政策/);
  const ordinary='普通旧状态盘续读测试';
  g._stateBoard={...g._stateBoard,turn:g.turn-1,mood:ordinary,open_loops:[],unfulfilled_promises:[]};
  const gemini=kind==='gemini',endpoint=gemini?'https://generativelanguage.googleapis.com/':'http://localhost/never-called';
  c.P.ai={key:'fixture-only',url:endpoint+(gemini?'v1beta/models/gemini-flash:generateContent':''),
    model:gemini?'gemini-flash':'gpt-4o-mini',stream_sc1:false};
  Object.assign(c.P.conf,{agentModeEnabled:true,analysisDepth:'lite'});
  assert.equal(c.TM.Endturn.ModeContract.selectedMode(c.P),'agent');
  c._runPreSubmitPartyClassCalibration=async()=>{};
  let wholeRequestMeasured=false;
  if(kind==='budget'){
    const estimate=c.estimateTokens;
    c.estimateTokens=value=>{
      if(typeof value==='string'&&value.includes('"tools":')&&value.includes('登记田赋全免，原定第 31 日恢复原规')){
        wholeRequestMeasured=true;return 10_000_000;
      }
      return estimate(value);
    };
  }
  let release,entered,checks=0;
  const proofReady=new Promise(r=>{entered=r;}),continueSend=new Promise(r=>{release=r;});
  if(kind==='late'){
    const db=c.TM_SaveDB,verifyArchive=db.verifyConfiguredLegacyCivilArchive;
    db.verifyConfiguredLegacyCivilArchive=async (...args)=>{
      const result=await verifyArchive.apply(db,args);
      if(++checks===1){assert(result?.length);entered();await continueSend;}
      return result;
    };
  }
  c.fetch=async(url,req)=>{
    const asset=offlineAsset(url,req);if(asset)return asset;
    if(!String(url).startsWith(endpoint)){
      checkOutward(url);throw Object.assign(Error('no external request in the Agent recall fixture'),
        {name:'AbortError',code:'AI_ABORTED',_tmNativeTransport:true});
    }
    const packet=JSON.parse(req.body),wire=JSON.stringify(packet.messages||packet.contents);
    all.push(wire);
    if(packet.tools?.length){
      sent.push({wire,day:g._tmTime.currentDay});
      if(kind==='retry'&&sent.length===1){hide();return new Response('fixed temporary failure',{status:503});}
      if(kind.startsWith('fallback')){
        if(kind==='fallback-private')hide();
        return new Response('fixed native tools unsupported',{status:400});
      }
      if(kind==='followup'&&sent.length===1){
        const tool={id:'inspect-once',type:'function',function:{name:'get_overview',arguments:'{}'}};
        return new Response(JSON.stringify({choices:[{message:{tool_calls:[tool]},finish_reason:'tool_calls'}]}),
          {status:200,headers:{'content-type':'application/json'}});
      }
    }else if(sent.length&&wire.includes(ordinary))fallbacks.push(wire);
    return new Response('fixed local stop after real serialization',{status:401});
  };
  const running=desk.normalAdvance({court:false});
  if(kind==='late'){
    await Promise.race([proofReady,running.then(()=>assert.fail('real first Agent request did not wait for saved original'))]);
    assert.equal(sent.length,0);hide();release();
  }
  await running;
  const allowed=kind!=='late'&&kind!=='budget',marker='朝堂状态板·仍有效原政策';
  assert.equal(sent.length,['retry','followup'].includes(kind)?2:1);
  for(const [i,{wire,day}] of sent.entries()){
    assert.equal(day,2);assert(wire.includes(ordinary),'legacy ordinary memory is still available');
    const expected=allowed&&i===0;
    assert.equal(wire.split(marker).length-1,expected?1:0);
    assert.equal(wire.includes('登记田赋全免，原定第 31 日恢复原规'),expected);
    if(expected)assert(wire.includes('不是本次新指令'));
    assert(!wire.includes(source.e.id)&&!wire.includes('_nativeLandRelief')&&!wire.includes('_refereeNative'));
  }
  if(kind==='budget')assert(wholeRequestMeasured,'budget concerns the actual whole serialized tool request');
  assert.equal(fallbacks.length,kind.startsWith('fallback')?1:0);
  if(fallbacks.length)assert.equal(fallbacks[0].includes(marker),kind!=='fallback-private');
  assert.equal(all.filter(w=>w.includes(marker)).length,kind==='fallback-positive'?2:allowed?1:0,
    'no extra sibling or continuation packet carries the optional reading');
  assert.deepEqual((await read()).slice(0,2),physical,'stopping at the local wire cannot renew the policy or either save');
  console.log('PASS real ordinary NewUI Agent keeps authorized recall at first actual wire only',mode);
}

module.exports={verify};
