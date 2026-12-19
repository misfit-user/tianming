'use strict';
const assert=require('node:assert/strict');
const {exercise,issue}=require('./smoke-referee-public-failure');
const {scripted}=require('./verify-referee-turn-official');
const clone=x=>JSON.parse(JSON.stringify(x));
const signal='currentIssue:'+issue.id,caseId=turn=>'p/'+turn+'/signal/'+encodeURIComponent(signal);
const note='上期没有可核的原账回执，也未处置';
const open=id=>({ok:true,text:'',assistant:{role:'assistant',text:'',toolCalls:[
  {name:'inspectMatter',input:{matter:id},id:'open-fresh-case'}]},stop:'tool_use'});
async function carry(mode,wants,exists=true){
  const {w}=await exercise(),{B,c,game:g,db}=w;
  const old=(await db.api.load('slot_0')).gameState.GM,oldMemo=old._savedAiMemory.find(m=>m.turn===1&&m._refereeCloseout);
  assert.equal(old._refereePublicFailures.cases[0].matter,caseId(1));
  g._refereePublicFailures=clone(old._refereePublicFailures);
  g._aiMemory=clone(old._savedAiMemory);
  g.currentIssues=clone(old._savedCurrentIssues);
  const unrelated={...issue,id:'source:other',title:'无关公开原案'};
  g.currentIssues.push(unrelated);
  assert.equal(oldMemo._refereeCloseout.publicFailures[0].reason,'no-reconciled-record');
  if(mode==='stale-source')g.currentIssues[0].description+='新旧原卷不同。';
  if(mode==='finished-source')g.currentIssues[0].status='resolved';
  if(mode==='private-source')g.currentIssues[0].visibility='private';
  if(mode==='private-annal')g.shijiHistory[0].private=true;
  if(mode==='duplicate-annal')g.shijiHistory.push(clone(g.shijiHistory[0]));
  if(mode==='missing-attestation')delete g._aiMemory[0]._refereeCloseout.publicFailures;
  if(mode==='conflicting-state')g._refereePublicCarry={schema:1,campaign:g._campaignId,turn:1,
    cases:[{key:signal,proof:g._refereePublicFailures.cases[0].proof,matter:caseId(1)}]};
  const decider=scripted(c,{});let sends=0,read=false;
  w.hook((conv,opt)=>{
    if(opt.id==='referee-turn'){
      sends++;
      if(sends===1){
        const docket=conv.messages[0].text.split('\n案单：\n')[1];
        assert.equal(docket.includes(caseId(2)),exists,docket);
        assert(docket.includes(encodeURIComponent('currentIssue:'+unrelated.id)));
        assert(!docket.includes(caseId(1)),'no previous tool handle');
        assert.equal(docket.includes('上期未成'),wants,docket);
        if(mode==='conflicting-state')assert(!docket.includes('上期留案'),'conflicting markers do not choose a history');
        assert.doesNotMatch(docket,/模型捏造|no-reconciled-record|原公共记录/);
        if(mode==='revoked')g.shijiHistory[0].hidden=true;
        if(wants)return open(caseId(2));
      }
      if(wants&&sends===2){
        read=true;
        const lines=conv.messages.at(-1).results[0];
        assert.equal(lines.isError,false);
        assert(lines.content.includes(note));
        assert(lines.content.includes(issue.description));
        assert(!lines.content.includes(caseId(1)));
        assert.doesNotMatch(lines.content,/模型捏造|no-reconciled-record/);
        assert(!conv.tools.some(t=>t.name==='settleExamPlaces'),'previous independent quota work is not repeated');
      }
    }
    return decider.judge(conv,opt);
  });
  const res=await B.run(B.request().ticket);
  assert.equal(w.online(),0);
  if(mode==='revoked'){
    assert.equal(res.state,'rolled-back',w.errors.join('\n'));
    assert.equal(sends,1,'a newly withheld historical source blocks the next dispatch');
    for(const k of ['slot_0','autosave'])assert.equal((await db.api.load(k)).turn,2);
    return;
  }
  assert.equal(res.state,'committed',w.errors.join('\n'));
  assert.equal(read,wants);
  for(const k of ['slot_0','autosave']){
    const saved=(await db.api.load(k)).gameState.GM;
    assert.equal(saved.turn,3);
    assert.equal(saved._savedKeju.quotaPerExam,370);
    assert.equal(saved._refereePublicFailures,null,'old marker is not promoted as a new failure');
    const current=saved._refereePublicCarry?.cases.find(x=>x.key===signal);
    if(exists)assert.equal(current.matter,caseId(2),'only independently deferred current case is persisted');
    else assert.equal(current,undefined);
    assert(!JSON.stringify(saved.shijiHistory.at(-1)).includes('上期未成'));
  }
}
(async()=>{
  await carry(undefined,true);
  for(const mode of ['stale-source','private-annal','duplicate-annal','missing-attestation','conflicting-state'])await carry(mode,false);
  for(const mode of ['finished-source','private-source'])await carry(mode,false,false);
  await carry('revoked',true);
  console.log('PASS a verified public failure reopens next term as a new source-bound read-only matter, with visibility and commitment rechecked');
})().catch(e=>{console.error(e);process.exitCode=1;});
