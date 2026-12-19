'use strict';
const assert=require('node:assert/strict');
const {setup,installJudge,verify}=require('./smoke-referee-exam-quota-turn');
const count=x=>[...JSON.stringify(x)].length;
const padding='𠀀'.repeat(120000);

async function exercise(mode){
  const w=await setup(),{B,c,game:g,db,R}=w;
  const cap=mode==='before-first'?1:100000,actual=[],usage=[];
  B.setCharsLimit(cap);
  let exact=0,apply=0,overlong=false;
  const write=R.Civic.examPlaces.trialApply;
  R.Civic.examPlaces.trialApply=(...args)=>{apply++;return write(...args);};
  const hook=w.hook;
  w.hook=handle=>hook((conv,opt)=>{
    let res=handle(conv,opt);
    const t=res.assistant?.toolCalls?.[0],arg=t?.input;
    const exactWrite=t?.name==='settleExamPlaces'&&arg?.source===w.id&&Object.keys(arg).length===2;
    if(exactWrite)exact++;
    if(mode==='required-reply'&&exactWrite&&exact===2||mode==='optional-reply'&&opt.id==='referee-lesson-check'){
      res={...res,padding};overlong=true;
    }
    actual.push({id:opt.id,sent:count(conv),received:count(res)});
    return res;
  });
  installJudge(w,{lesson:{}});
  const offer=B.request();assert.equal(offer.charsLimit,cap);
  const outcome=await B.run(offer.ticket,mode==='before-first'?{}:{onUsage:x=>usage.push(x)});
  assert.equal(w.online(),0);
  if(mode==='optional-reply'){
    assert(overlong);assert.equal(outcome.state,'committed',w.errors.join('\n'));
    assert.equal(outcome.optionalCheckSkipped,true);assert.equal(apply,1);
    assert.equal(usage.at(-1).verify,2);assert(!g._refereeLessons?.length);
    verify(w,g,c.P.keju,2);
    assert.equal(actual.at(-1).id,'referee-lesson-check');
  }else{
    assert.equal(outcome.state,'rolled-back',w.errors.join('\n'));assert.equal(outcome.charsLimitReached,cap);
    assert(!outcome.budgetLimitReached&&!outcome.waitLimitReached&&!outcome.stopped);
    assert(outcome.recheckToken);
    assert.equal(apply,0,'over-budget reply never enters the protected write');
    assert.equal(g.turn,1);assert.equal(c.P.keju.quotaPerExam,350);
    assert.equal(await db.api.load('slot_0'),null);assert.equal(await db.api.load('autosave'),null);
    if(mode==='before-first'){assert.equal(w.asks(),0);assert.deepEqual(actual,[]);return;}
    assert(overlong);assert.equal(actual.at(-1).id,'referee-turn');
  }
  const last=usage.at(-1);
  assert.equal(last.received,actual.reduce((n,x)=>n+x.received,0),'actual JSON code points including supplementary characters');
  assert.equal(last.sent,actual.reduce((n,x)=>n+x.sent,0));
  assert(last.received+last.sent>cap,'the overlong response is measured, not represented as never arrived');
}
async function mandatory(cap=0){
  const w=await setup(),{B,c,game:g,db,R}=w,actual=[],usage=[];
  B.setCharsLimit(cap);
  let exact=0,apply=0;
  const write=R.Civic.examPlaces.trialApply;
  R.Civic.examPlaces.trialApply=(...args)=>{apply++;return write(...args);};
  const hook=w.hook;
  w.hook=handle=>hook((conv,opt)=>{
    assert.equal(conv.transport,'native','the live callback receives the native protocol field');
    const response=handle(conv,opt),t=response.assistant?.toolCalls?.[0];
    const protectedWrite=t?.name==='settleExamPlaces'&&t.input?.source===w.id&&Object.keys(t.input).length===2&&++exact===2;
    actual.push({id:opt.id,sent:count(conv),received:count(response),protectedWrite});
    return response;
  });
  installJudge(w);
  const offer=B.request();
  assert.equal(offer.charsLimit||0,cap);
  const result=await B.run(offer.ticket,{onUsage:x=>usage.push(x)});
  assert.equal(w.online(),0);
  const final=usage.at(-1),sent=actual.reduce((n,x)=>n+x.sent,0),received=actual.reduce((n,x)=>n+x.received,0);
  if(result.state==='committed'){
    assert.equal(apply,1);
    verify(w,g,c.P.keju,2);
    for(const key of ['autosave','slot_0'])assert.equal((await db.api.load(key)).turn,2);
  }else{
    assert.equal(result.state,'rolled-back',w.errors.join('\n'));
    assert.equal(result.charsLimitReached,cap);
    assert.equal(g.turn,1);assert.equal(c.P.keju.quotaPerExam,350);
    for(const key of ['autosave','slot_0'])assert.equal(await db.api.load(key),null);
  }
  return {state:result.state,actual,final,sent,received,apply};
}
async function mandatoryBoundaries(){
  // The fixture's live callback is the oracle: no production field projection
  // and no hard-coded byte delta can accidentally bless a partial meter.
  const baseline=await mandatory();
  assert.equal(baseline.state,'committed');
  const max=baseline.sent+baseline.received;
  const exact=await mandatory(max);
  assert.equal(exact.state,'committed','the measured exact bound is inclusive');
  assert.deepEqual(exact.actual,baseline.actual);
  const oneShort=await mandatory(max-1);
  assert.equal(oneShort.state,'rolled-back','mandatory full conversation exceeds the cap by one');
  assert.deepEqual(oneShort.actual,baseline.actual,'the final chronicle response really arrived');
  const i=baseline.actual.findIndex(r=>r.protectedWrite);
  assert(i>0&&baseline.actual.at(-1).id==='referee-chronicle');
  const prev=baseline.actual.slice(0,i).reduce((n,x)=>n+x.sent+x.received,0),{sent,received}=baseline.actual[i];
  const beforeSend=await mandatory(prev+sent-1);
  assert.equal(beforeSend.state,'rolled-back');
  assert.deepEqual(beforeSend.actual,baseline.actual.slice(0,i),'over-budget mandatory packet never reaches the callback');
  assert.equal(beforeSend.apply,0);
  const beforeWrite=await mandatory(prev+sent+received-1);
  assert.equal(beforeWrite.state,'rolled-back');
  assert.deepEqual(beforeWrite.actual,baseline.actual.slice(0,i+1));
  assert.equal(beforeWrite.apply,0,'the received over-limit packet never applies its genuine write tool');
  for(const x of [baseline,exact,oneShort,beforeSend,beforeWrite]){
    assert.equal(x.final.sent,x.sent,'UI sent count comes from the complete actual JSON argument');
    assert.equal(x.final.received,x.received,'UI received count comes from the complete actual JSON reply');
  }
}
(async()=>{
  await mandatoryBoundaries();
  for(const mode of ['before-first','required-reply','optional-reply'])await exercise(mode);
  const w=await setup(),{B}=w;
  assert.equal(B.readCharsLimit().value,0);
  assert.throws(()=>B.setCharsLimit('10000001'),/10000000/);
  B.setCharsLimit('1000');const old=B.request().ticket;B.setCharsLimit('2000');
  assert.equal((await B.run(old)).budgetChanged,true);assert.equal(w.asks(),0);
  console.log('PASS exact exchange character cap denies before send or before tool application, measuring actual received Unicode and skipping only optional checks');
})().catch(e=>{console.error(e);process.exitCode=1;});
