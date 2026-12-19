'use strict';
const assert=require('node:assert/strict');
const {setup,installJudge,verify}=require('./smoke-referee-exam-quota-turn');
const {enter}=require('./lib-referee-rehearsal-storage');
const {scripted}=require('./verify-referee-turn-official');

async function exercise(mode){
  const w=await setup(),{B,c,game:g,R,db}=w,packets=[],calls=[],used=[];
  g.letters=[{id:'private-never-audit',body:'限知私信，仅原收件人读'}];
  let writes=0,inserted=false;
  const apply=R.Civic.examPlaces.trialApply;
  R.Civic.examPlaces.trialApply=(...a)=>{writes++;return apply(...a);};
  const native=w.hook;
  w.hook=handle=>native((conv,opt)=>{
    calls.push(opt.id);
    if(opt.id==='referee-quota-audit'){
      const packet=JSON.stringify(conv);
      assert.doesNotMatch(packet,/限知私信|private-never-audit|edict-|原案【/);
      assert.equal(c.P.keju.quotaPerExam,370,'verification reads the actual transaction ledger');
      assert.equal(g.turn,1);
      assert.equal(g.shijiHistory.length,0,'verification must precede original native history/commit');
    }
    const answer=handle(conv,opt),p=answer.assistant?.toolCalls?.[0];
    if(mode==='retry'&&!inserted&&p?.name==='closeMatter'&&p.input.account===w.currentFact){
      inserted=true;
      // Two attempts in the same actual judge response must not buy the verifier twice.
      answer.assistant.toolCalls.push({...p,id:'duplicate-audit-in-same-round'});
    }
    return answer;
  });
  const ambiguity=['split','duplicate-accept','escaped-accept','duplicate-receipt','escaped-receipt'];
  const passes=['good','retry','native','text','equivalent','escaped-unique'].includes(mode),answers={
    good:['accept'],retry:['wrong','accept'],denied:['deny','extra'],
    injected:['tool','cut'],stale:['accept'],
    native:['native'],text:['text'],equivalent:['equivalent'],'escaped-unique':['escaped-unique'],
    ...Object.fromEntries(ambiguity.map(x=>[x,[x,x]]))
  }[mode];
  installJudge(w,{quotaChecks:{answers,checked:p=>{
    packets.push(p);
    if(mode==='stale')g.edicts.find(x=>x.id===w.id).visibility='private';
  }}});
  const result=await B.run(B.request().ticket,{onUsage:r=>used.push(r)});
  assert.equal(w.online(),0);
  if(ambiguity.includes(mode))assert.equal(result.state,'rolled-back',mode+' independent verdict must not commit');
  assert.equal(writes,1,'one native original write; verifier itself cannot write');
  assert.equal(packets.length,answers.length);
  assert.equal(used.at(-1).verify,answers.length);
  for(const x of packets)assert.deepEqual(x,packets[0],'retry receives the same exact public ledger and claim');
  if(passes){
    assert.equal(result.state,'committed',w.errors.join('\n'));verify(w,g,c.P.keju,2);
    for(const key of ['slot_0','autosave'])assert.equal((await db.api.load(key)).turn,2);
    assert(calls.indexOf('referee-quota-audit')<calls.indexOf('referee-chronicle'));
    if(mode==='retry'){assert(inserted);assert.equal(packets.length,2);}
  }else {
    assert.equal(result.state,'rolled-back',w.errors.join('\n'));
    assert.equal(g.turn,1);assert.equal(c.P.keju.quotaPerExam,350);
    assert.equal(await db.api.load('slot_0'),null);assert.equal(await db.api.load('autosave'),null);
    assert(!calls.includes('referee-chronicle'),'no history call after unreviewed public quota');
    if(mode==='stale')assert.equal(result.rollbackCause,'original-changed',w.errors.join('\n'));
  }
}
async function unrelated(){
  const w=await enter(),fallback=scripted(w.c,{});let auditCalls=0;
  w.hook((conv,opt)=>{if(opt.id==='referee-quota-audit')auditCalls++;return fallback.judge(conv,opt);});
  assert.equal((await w.B.run(w.B.request().ticket)).state,'committed',w.errors.join('\n'));
  assert.equal(auditCalls,0);assert.equal(w.online(),0);
}
(async()=>{
  for(const mode of ['good','retry','denied','injected','stale','split','duplicate-accept','escaped-accept','duplicate-receipt','escaped-receipt','native','text','equivalent','escaped-unique'])await exercise(mode);
  await unrelated();
  console.log('PASS exact mandatory public quota audit before case closure; legitimate retry, invalid tools/receipt and stale original fail closed');
})().catch(e=>{console.error(e);process.exitCode=1;});
