'use strict';
// Detached renderer time and fake response objects only. No provider calls.
const assert=require('node:assert/strict');
const {transport,okay}=require('./lib-turn-reliability');
function virtual() {
  const f=transport(), c=f.c, timers=new Map();
  let now=1000000, seq=0;
  c.Date=class extends Date { static now(){return now;} };
  c.setTimeout=(fn,ms)=>{timers.set(++seq,{fn,at:now+Number(ms)});return seq;};
  c.clearTimeout=id=>timers.delete(id);
  c._buildAIUrl=()=>c.P.ai.url;
  c._buildAIUrlForTier=t=>c._getAITier(t).url;
  c._getAITier=t=>t==='secondary' ? c.P.ai.secondary : c.P.ai;
  c.P.ai.secondary={...c.P.ai,url:'https://other.invalid/v1',tier:'secondary'};
  const flush=()=>new Promise(resolve=>setImmediate(resolve));
  f.advance=async ms=>{
    await flush(); const end=now+ms; let count=0;
    while(true) {
      const next=[...timers].sort((a,b)=>a[1].at-b[1].at)[0];
      if(!next || next[1].at>end)break;
      if(++count>3000)throw Error('virtual timer loop');
      now=next[1].at;timers.delete(next[0]);next[1].fn();await flush();
    }
    now=end;await flush();
  };
  f.clean=()=>{
    assert.equal(c._aiQueue.stats().inflight,0);
    assert.equal(c._aiQueue.stats().queued,0);
    assert.equal(c._aiWaitSnapshot().length,0);
    assert.equal(timers.size,0);
    f.dispose();
  };
  return f;
}
const limited=seconds=>({ok:false,status:429,headers:{get:k=>k==='Retry-After'?seconds:null},text:async()=>'resource pool tpm exhausted, quota_exceeded_error'});
const body={model:'fixture',messages:[],max_tokens:32};
const probes={
  json:f=>f.request(),
  sse:f=>f.c.callAIBodyStream(body,{maxRetries:0}),
  tools:f=>f.c.callAIWithTools('test',[{name:'inspect',parameters:{type:'object'}}],{maxRetries:0})
};
async function run(){
  for(const [kind,send] of Object.entries(probes)){
    const f=virtual(),c=f.c;
    const sent=[];
    assert.match(c._tmAiErrHuman({status:429,message:'resource pool tpm exhausted, quota_exceeded_error'}),/429/);
    c.fetch=async()=>{sent.push(c.Date.now());return sent.length===1?new Promise(resolve=>c.setTimeout(()=>resolve(limited('5')),2)):okay({done:true});};
    const first=send(f).catch(e=>e);
    await f.advance(0);
    assert.equal(sent.length,1,kind);
    const same=f.request({priority:'critical'});
    await f.advance(25);
    assert.equal(sent.length,1,kind+': 429 must pause queued calls even on final failed attempt');
    await first;
    const other=f.request({tier:'secondary'});
    await f.advance(25);assert.equal((await other).done,true);
    const ctl=new AbortController();
    const cancelled=assert.rejects(f.request({},ctl.signal),e=>e.code==='AI_ABORTED');
    const expired=assert.rejects(f.request({queueTimeoutMs:15}),e=>e.code==='AI_QUEUE_TIMEOUT');
    ctl.abort();await f.advance(20);await cancelled;await expired;
    await f.advance(4929);
    assert.equal(sent.length,2,'an independent provider may continue');
    await f.advance(5);
    assert.equal((await same).done,true);assert.equal(sent.length,3);
    assert.ok(sent[2]-sent[0]>=5000);f.clean();
  }
  {
    const f=virtual(),c=f.c;
    c.P.ai.secondary.url=c.P.ai.url+'/different-endpoint';
    let sent=0;
    c.fetch=async()=>++sent===1?limited(null):okay({done:true});
    const first=assert.rejects(f.request(),e=>e.status===429);
    const other=f.request({tier:'secondary'});
    await f.advance(1250-1);await first;assert.equal(sent,1);
    await f.advance(1300);assert.equal((await other).done,true);f.clean();
  }
  {
    const f=virtual(),c=f.c;
    let sent=0;
    c.fetch=async()=>++sent===1?limited('5'):okay({done:true});
    const before=f.request({maxRetries:1,timeoutMs:1000});
    await f.advance(4999);assert.equal(sent,1);
    await f.advance(2);assert.equal((await before).done,true);
    assert.equal(sent,2,'no extra requests or budget changes');f.clean();
  }
  {
    const f=virtual(),c=f.c;
    c.P.ai.maxConcurrent=2;
    const sent=[];
    c.fetch=async()=>{sent.push(c.Date.now());return sent.length<3?limited(sent.length===1?'1':'6'):okay({done:true});};
    const retry=f.request({maxRetries:1});
    // A second in-flight request was already sent when the first 429 arrived.
    const original=c.fetch;
    c.fetch=async()=>{const result=await original();return new Promise(resolve=>c.setTimeout(()=>resolve(result),20));};
    const final=assert.rejects(f.request(),e=>e.status===429);
    await f.advance(5900);await final;assert.equal(sent.length,2);
    await f.advance(200);assert.equal((await retry).done,true);
    assert.ok(sent[2]-sent[1]>=6020,'the longest concurrent throttling window wins');
    f.clean();
  }
  {
    const f=virtual(), c=f.c, old=c.P.ai.url, sent=[];
    c.fetch=async url=>{
      sent.push([url,c.Date.now()]);
      if(sent.length===1)return new Promise(resolve=>c.setTimeout(()=>resolve(limited('60')),100));
      return okay({choices:[{message:{content:'ok'}}]});
    };
    const request=()=>c.callAI('test',32,null,{maxRetries:0,queueTimeoutMs:300}).catch(e=>e);
    const stale=request();await f.advance(20);
    c.P.ai.url='https://new-host.invalid/v1';
    await f.advance(100);await stale;
    const fresh=request();await f.advance(400);
    assert.equal(await fresh,'ok','a late 429 cannot block a replacement provider');
    c.P.ai.url=old;
    const back=request();await f.advance(400);
    assert.equal((await back).code,'AI_QUEUE_TIMEOUT','the original origin still has its cooldown');
    assert.equal(sent.length,2);
    await f.advance(60000);
    const recovered=request();await f.advance(20);
    assert.equal(await recovered,'ok');assert.equal(sent.length,3);
    f.clean();
  }
  console.log('[smoke-ai-429-provider-gate] PASS JSON / SSE / tools, independent provider, queue expiry, cancellation and bounded retry');
}
const guard=setTimeout(()=>{throw Error('mock request unresolved');},5000);
run().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>clearTimeout(guard));
