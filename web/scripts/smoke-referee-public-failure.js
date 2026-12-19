'use strict';
const assert=require('node:assert/strict');
const {setup,installJudge,verify}=require('./smoke-referee-exam-quota-turn');
const copy=x=>JSON.parse(JSON.stringify(x));
const issue={id:'source:will-fail',title:'公開原案待核',description:'原公共记录，没有办理回执。',status:'pending',visibility:'public',raisedTurn:1};
const fiction='模型捏造处理妥当哨兵';
function asks(...items){const text='';return {ok:true,text,assistant:{role:'assistant',text,toolCalls:items},stop:'tool_use'};}
async function exercise(mode){
  const w=await setup(),{B,c,game:g,db}=w,seen=[];
  g.currentIssues=[copy(issue)];
  if(mode==='mixed')g.memorials=[{id:'source:attached',title:'并在一起',content:'旧承办',reply:'已经回报',relatedTo:issue.id,visibility:'public'}];
  let n=0,caseId,step=0,native=w.hook,finish=false;
  const ask=(name,input)=>({name,input,id:'unsettled-'+(++n)});
  w.hook=handle=>native((conv,opt)=>{
    try{
      if(opt.id!=='referee-turn')return handle(conv,opt);
      const next=++step,r=conv.messages.at(-1).results||[];
      if(next===1){
        const ids=Array.from(conv.messages[0].text.matchAll(/^- (p\/\S+?)「/gm),x=>x[1]);
        caseId=ids.find(x=>x.includes(encodeURIComponent('currentIssue:'+issue.id)));
        assert(caseId);assert.equal(caseId.includes('+'),mode==='mixed');
      }
      const close=()=>ask('closeMatter',{matter:caseId,account:fiction});
      const inspect=()=>ask('inspectMatter',{matter:caseId});
      if(mode==='mixed'){
        if(next===1)return asks(inspect());
        if(next<=4)return asks(close());
        if(next===5){assert.match(r[0].content,/标未成/);finish=true;}
        return handle(conv,opt);
      }
      if(next===1)return asks(close()); // no original opened, no audit attempt
      if(next===2){assert.match(r[0].content,/未送结案核/);return asks(inspect(),close());}
      if(next===3){
        assert.equal(r[0].isError,false);assert.match(r[1].content,/未送结案核/);
        return asks(close(),close()); // two packets share one protocol round
      }
      if(next===4){
        assert.match(r[0].content,/第 1 次/);assert.match(r[1].content,/本轮此案已送结案核/);
        return asks(close());
      }
      if(next===5){assert.match(r[0].content,/第 2 次/);return asks(close());}
      if(next===6){assert.match(r[0].content,/标未成/);finish=true;}
      return handle(conv,opt);
    }catch(e){w.errors.push(String(e.stack||e));throw e;}
  });
  installJudge(w,mode==="mixed"?{}:{lesson:{}});
  const res=await B.run(B.request().ticket,{
    onCaseProgress:x=>seen.push(copy(x)),
    onProgress:stage=>{
      if(mode==='stale'&&stage==='settling')g.currentIssues[0].visibility='private';
    }
  });
  assert(finish);
  assert.equal(w.online(),0);
  if(mode){
    assert.equal(res.state,'rolled-back',w.errors.join('\n'));
    for(const key of ['slot_0','autosave'])assert.equal(await db.api.load(key),null);
    assert.equal(c.P.keju.quotaPerExam,350);
    return;
  }
  assert.equal(res.state,'committed',w.errors.join('\n'));
  verify(w,g,c.P.keju,2);
  assert(seen.some(x=>x.failed===1&&x.checked===1),'one actual failure and one separately verified success');
  for(const key of ['slot_0','autosave']){
    const saved=(await db.api.load(key)).gameState.GM,closeout=saved._savedAiMemory.find(x=>x.turn===1)._refereeCloseout;
    assert.equal(saved._savedKeju.quotaPerExam,370);
    assert.equal(saved._refereeLessons?.length,1,'the unrelated verified lesson can finish normally');
    assert.equal(saved._savedCurrentIssues[0].status,'pending');
    assert.deepEqual(copy(closeout.publicFailures),[{key:'currentIssue:'+issue.id,proof:JSON.stringify({
      id:issue.id,title:issue.title,description:issue.description,status:'pending',raisedTurn:1
    }),matter:caseId,reason:'no-reconciled-record'}]);
    assert.equal(saved._refereePublicCarry,undefined,'failure is not labeled deferred in history');
    assert.doesNotMatch(JSON.stringify([saved.shijiHistory,closeout]),/模型捏造处理妥当哨兵/);
    assert(!saved._npcActionState?.politicalPending?.some(x=>x.sourceId===issue.id));
  }
}
(async()=>{
  await exercise();
  await exercise('mixed');
  await exercise('stale');
  console.log('PASS actual public-case failure can be committed without inventing a disposition or losing an independent verified ledger; round and visibility gates remain strict');
})().catch(e=>{console.error(e);process.exitCode=1;});
