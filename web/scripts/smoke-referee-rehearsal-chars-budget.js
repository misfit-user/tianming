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
    actual.push({id:opt.id,sent:count({system:conv.system,messages:conv.messages,tools:conv.tools}),received:count(res)});
    return res;
  });
  installJudge(w,{lesson:{}});
  const offer=B.request();assert.equal(offer.charsLimit,cap);
  const outcome=await B.run(offer.ticket,mode==='before-first'?{}:{onUsage:x=>usage.push(x)});
  assert.equal(w.online(),0);
  if(mode==='optional-reply'){
    assert(overlong);assert.equal(outcome.state,'committed',w.errors.join('\n'));
    assert.equal(outcome.optionalCheckSkipped,true);assert.equal(apply,1);
    assert.equal(usage.at(-1).verify,1);assert(!g._refereeLessons?.length);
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
(async()=>{
  for(const mode of ['before-first','required-reply','optional-reply'])await exercise(mode);
  const w=await setup(),{B}=w;
  assert.equal(B.readCharsLimit().value,0);
  assert.throws(()=>B.setCharsLimit('10000001'),/10000000/);
  B.setCharsLimit('1000');const old=B.request().ticket;B.setCharsLimit('2000');
  assert.equal((await B.run(old)).budgetChanged,true);assert.equal(w.asks(),0);
  console.log('PASS exact exchange character cap denies before send or before tool application, measuring actual received Unicode and skipping only optional checks');
})().catch(e=>{console.error(e);process.exitCode=1;});
