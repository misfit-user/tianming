'use strict';
// Real corruption notice, timeline, day clock, native offline judge and storage.
const assert=require('node:assert/strict');
const {enter}=require('./lib-referee-rehearsal-storage');
const {scripted}=require('./verify-referee-turn-official');
const {makeBaseGM}=require('./smoke-corruption-harness');
const {screen,find}=require('./smoke-referee-annal-evidence');
const {restoreFixture}=require('./smoke-referee-portable-memos');
const {tick}=require('./lib-storage-read-deadlines');
const copy=x=>JSON.parse(JSON.stringify(x));
const ask=(name,input,n)=>({ok:true,text:'',assistant:{role:'assistant',text:'',
  toolCalls:[{name,input,id:'due-review-'+n}]},stop:'tool_use'});
async function opened(days=2,generic=false){
  const w=await enter(),{c,game:g}=w;
  for(const f of ['tm-player-core','tm-corruption-engine','tm-corruption-cases','tm-sim-time','tm-clock'])
    c.load(f+'.js');
  const sim=c.TM.SimTime;
  c.Math.random=()=>0.013;
  c.getTSText=turn=>'第'+turn+'回';
  g.evtLog=[];g.culturalWorks=[];
  const base=makeBaseGM();
  for(const k of ['corruption','minxin','huangwei','huangquan','partyStrife','currency','hukou','policies','guoku','armies','mapData'])
    if(!g[k])g[k]=base[k];
  c.CorruptionEngine.ensureModel();
  g.corruption.trueIndex=93;g.corruption.supervision.level=25;
  for(const d of Object.values(g.corruption.subDepts))d.true=93;
  const original=c.CorruptionEngine.generateExposureCase();
  assert.equal(original.status,'pending');
  const notice=g.evtLog.find(e=>e.type==='告状'&&e.ref===original.id);
  assert(notice);
  original.evidence='未公开案底哨兵';
  const T=c.TM.Timeline,clock=c.TM.Clock,view=T.caseReviewView(g,original.id);
  if(generic)assert(T.schedule(g,{id:'ordinary-reminder',kind:'deadline',afterDays:2,title:'普通漕运期限',visibility:'public'}).ok);
  assert(view);
  const entry=T.scheduleCaseReview(g,original.id,view.signature,2,'original-corruption-book').entry;
  assert.equal(entry.day,2);
  clock.enable(g);
  for(let i=0;i<days;i++){
    const day=await clock.stepDay(g,{skipMonthly:true});
    assert.equal(day.timeline.deadlines.length,i===1?(generic?2:1):0);
  }
  clock.disable(g);
  // In this tiny world leave unrelated economies out, but retain the
  // traditional systems step's actual native prepared/committed time.
  c._endTurn_updateSystems=async()=>{
    const g=c.GM,interval=sim.prepare(g);
    g.turn++;
    assert(sim.commit(g,interval).ok);
  };
  const id=entry.id,matter='p/'+g.turn+'/review/'+encodeURIComponent('timeline:'+id);
  const due=g.timeline.pendingReview.find(x=>x.id===id),history=g.timeline.history.find(x=>x.id===id);
  return {w,c,g,original,notice,id,matter,history,due,time:sim,view};
}
const run=w=>w.B.run(w.B.request().ticket);
async function positive(){
  const {w,c,g,original,id,matter,view}=await opened();
  const fallback=scripted(c,{});let phase=0,faces,done=false;
  w.hook((conv,opt)=>{
    if(opt.id!=='referee-turn')return fallback.judge(conv,opt);
    if(phase===0){
      const initial=conv.messages[0].text;
      assert(initial.includes(matter),initial);
      assert(!initial.includes(view.text),'only inspectMatter may quote the public notice');
      assert(!initial.includes('未公开案底哨兵'));
      faces=[...initial.matchAll(/^- (p\/\S+?\/facet\/\S+)「/gm)].map(m=>m[1]);
      assert.equal(faces.length,5);
      return ask('inspectMatter',{matter},++phase);
    }
    const last=conv.messages.at(-1).results[0];
    if(phase===1){
      assert(!last.isError,last.content);
      assert(last.content.includes(view.text),last.content);
      assert.match(last.content,/原定第 2 日／实到第 2 日/);
      assert.match(last.content,/仍待核，未处置原案/);
      assert(!last.content.includes('未公开案底哨兵'));
      return ask('closeMatter',{matter,account:'办结原案'},++phase);
    }
    if(phase===2){
      assert(last.isError,last.content);
      return ask('deferMatter',{matter,reason:'尚需原吏治机关复核'},++phase);
    }
    assert(!last.isError,last.content);
    if(faces.length)return ask('closeMatter',{matter:faces.shift(),account:'本期无事，因未有实账可核'},++phase);
    done=true;
    return {ok:true,text:'收工。',assistant:{role:'assistant',text:'收工。'},stop:'end_turn'};
  });
  assert.equal((await run(w)).state,'committed',w.errors.join('\n'));
  assert(done&&w.online()===0);
  const saved=(await w.db.api.load('slot_0')).gameState.GM;
  assert.equal(saved.corruption.activeCases.find(x=>x.id===original.id).status,'pending');
  assert(saved.timeline.pendingReview.some(x=>x.id===id));
}
async function rejected(change,days){
  const f=await opened(days),{w,c,matter,view}=f;
  change?.(f);
  const fallback=scripted(c,{});
  let checked=false;
  w.hook((conv,opt)=>{
    if(!checked&&opt.id==='referee-turn'){
      checked=true;
      assert(!conv.messages[0].text.includes(matter));
      assert(!JSON.stringify(conv).includes(view.text));
    }
    return fallback.judge(conv,opt);
  });
  assert.equal((await run(w)).state,'committed',w.errors.join('\n'));assert(checked);assert.equal(w.online(),0);
}
async function changedOnRead(){
  const {w,g,matter,original}=await opened();
  let calls=0;
  w.hook((_conv,opt)=>{
    assert.equal(opt.id,'referee-turn');calls++;
    if(calls===1){
      original.evidence='同号案底已改，正文未改';
      return ask('inspectMatter',{matter},1);
    }
    assert.fail('original changed; do not send another wire request');
  });
  assert.equal((await run(w)).state,'rolled-back');
  assert.equal(calls,1);assert.equal(w.online(),0);
  assert.equal(g.corruption.activeCases[0].evidence,'未公开案底哨兵');
}
function acknowledgeFixture(f){
  const {w,c,matter,id}=f,fallback=scripted(c,{});
  let queue,phase=0,seen=false,receipt;
  const reply=(commands)=>({ok:true,text:'',assistant:{role:'assistant',text:'',
    toolCalls:commands.map(([name,input])=>({name,input,id:'read-ack-'+(++phase)}))},stop:'tool_use'});
  w.hook((conv,opt)=>{
    if(opt.id!=='referee-turn')return fallback.judge(conv,opt);
    if(!queue){
      const initial=conv.messages[0].text;
      assert(initial.includes(matter),initial);
      assert(conv.tools.some(t=>t.name==='acknowledgeDueReview'));
      const order=[...initial.matchAll(/^- (p\/\S+?)「/gm)].map(m=>m[1]).filter(m=>m!==matter);
      queue=order.map(id=>id.includes('/facet/')?['closeMatter',{matter:id,account:'本期无事，因未见实账'}]:
        ['deferMatter',{matter:id,reason:'普通事项保持待核'}]);
      return reply([['acknowledgeDueReview',{matter}]]);
    }
    const last=conv.messages.at(-1).results;
    if(phase===1){
      assert(last[0].isError,last[0].content);
      return reply([['inspectMatter',{matter}],['acknowledgeDueReview',{matter}]]);
    }
    if(phase===3){
      assert(last[0].content.includes(f.view.text));assert(last[1].isError,last[1].content);
      assert(c.GM.timeline.pendingReview.some(x=>x.id===id),'read does not consume a reminder');
      return reply([['acknowledgeDueReview',{matter}]]);
    }
    if(phase===4){
      assert(!last[0].isError,last[0].content);
      assert.match(last[0].content,/待存档确认。原弹章仍待决，未作处置/);
      receipt=last[0].content.match(/回执 (r[1-9]\d*)/)?.[1];
      assert(receipt,last[0].content);
      assert(c.GM.timeline.pendingReview.some(x=>x.id===id),'a provisional acknowledgment is not a completed write');
      return reply([['acknowledgeDueReview',{matter}]]);
    }
    if(phase===5)assert(last[0].isError,last[0].content);
    else assert(!last[0].isError,last[0].content);
    if(queue.length)return reply([queue.shift()]);
    seen=true;
    return {ok:true,text:'收工。',assistant:{role:'assistant',text:'收工。'},stop:'end_turn'};
  });
  return {fulfilled:()=>seen,receipt:()=>receipt};
}
async function acknowledged(){
  const f=await opened(2,true),{w,c,id,matter,original}=f, a=acknowledgeFixture(f), counts=[];
  const ticket=w.B.request().ticket, ui=await screen(c), backing=[...w.worldBooks.backings.values()][0];
  backing.options.holdWrites=true;
  const view=()=>w.B.readPublicReviewAnnals(0,1);
  const playing=w.B.run(ticket,{onCaseProgress:x=>counts.push(x),onProgress:stage=>{
    if(stage==='settling')assert.equal(view(),null,'staging an acknowledgment does not publish it');
  }});
  const nextWrite=async()=>{
    const pending=()=>backing.transactions.find(t=>t.mode==='readwrite'&&!t.aborted&&!t.finished);
    const until=Date.now()+4000;
    while(!pending()&&Date.now()<until)await tick();
    assert(pending());return pending();
  };
  (await nextWrite()).complete();
  const pair=await nextWrite();
  assert.equal(view(),null,'neither reviewing nor writing a paired save makes a receipt visible');
  backing.options.holdWrites=false;
  pair.complete();
  assert.equal((await playing).state,'committed',w.errors.join('\n'));
  const facts=[{title:'限期复核·'+f.view.title,day:2,resolvedDay:2}];
  assert.deepEqual(copy(view()),facts);
  assert.equal(w.B.readPublicAnnals(0,1),null,'the reminder does not count as a settled statute');
  assert(a.fulfilled());assert(counts.length>0&&counts.every(x=>!x.checked),'read acknowledgment is not a completed case');
  for(const slot of ['slot_0','autosave']){
    const saved=(await w.db.api.load(slot)).gameState.GM;
    assert.equal(saved.corruption.activeCases.find(x=>x.id===original.id).status,'pending');
    assert.deepEqual(copy(saved.timeline.pendingReview).map(x=>x.id),['ordinary-reminder']);
    assert.equal(saved.timeline.caseReviewOnce[id],true);
    const recap=saved.timeline.history.find(x=>x.id===id);
    assert.deepEqual(copy(recap.refereeReviewRead),{schema:1,turn:1,matter,receipt:a.receipt()});
    assert.equal(recap.receipt,null);
  }
  const originalAnnal=JSON.stringify(c.GM.shijiHistory);
  const annalWindow=ui.open(0), box=find(annalWindow.opts.content,'div.an-review-proof');
  assert(!JSON.stringify(box).includes(f.view.title));
  box.children[0].props.onclick();
  assert.match(JSON.stringify(box),/原定第 2 日，实到第 2 日.*未处置原案/);
  assert(!JSON.stringify(box).includes('未公开案底哨兵'));
  ui.view(true);assert.equal(view(),null);assert.deepEqual(box.children,[]);
  ui.view(false);assert.deepEqual(box.children,[]);annalWindow.close();
  for(const mutate of [
    (g,h)=>{h.refereeReviewRead.receipt='r999';},
    (g,h)=>{h.refereeReviewRead.hidden=true;},
    (g,h)=>{h.visibility='private';},
    (g,h)=>{h.resolvedDay++;},
    (g,h)=>{g.timeline.history.push(copy(h));},
    (g,h)=>{g.timeline.pendingReview.push({...h,status:'overdue'});},
    g=>{const memo=g._aiMemory.find(x=>x._refereeCloseout);memo._refereeCloseout.reviewReads.push(copy(memo._refereeCloseout.reviewReads[0]));},
    g=>{g._aiMemory.find(x=>x._refereeCloseout).private=true;},
    g=>{g.corruption.activeCases[0].hidden=true;},
    g=>{g.evtLog.find(x=>x.type==='告状').audience='ruler';}
  ]){
    const copyGM=copy(w.game);c.GM=copyGM;mutate(copyGM,copyGM.timeline.history.find(x=>x.id===id));
    assert.equal(view(),null);
  }
  c.GM=w.game;assert.equal(JSON.stringify(c.GM.shijiHistory),originalAnnal,'on-demand preview leaves the public text unchanged');
  const next=scripted(c,{});let read=false;
  w.hook((conv,opt)=>{
    if(!read&&opt.id==='referee-turn'){
      read=true;
      try{
        assert(!conv.tools.some(t=>t.name==='acknowledgeDueReview'));
        const docket=conv.messages[0].text.split('\n案单：\n')[1];
        assert(!docket.includes(encodeURIComponent('timeline:'+id)),docket);
        assert(docket.includes('ordinary-reminder'),docket);
        assert(c.GM.timeline.pendingReview.some(x=>x.id==='ordinary-reminder'));
      }catch(e){console.error(e);throw e;}
    }
    return next.judge(conv,opt);
  });
  assert.equal((await run(w)).state,'committed',w.errors.join('\n'));assert(read);
  restoreFixture(c);c.closeSaveManager=()=>{};
  const before=c.GM.turn;
  assert.equal(await c.SaveManager.loadFromSlot(0),true,[...w.notices,...w.errors].join('\n'));
  assert.equal(c.GM.turn,before);
  assert.equal(w.B.ownsView(c.GM,c.P),false);
  assert.deepEqual(copy(view()),facts,'reopen the original paired slot, not a transient receipt');
  let exported;
  c.TM.fileExport={async saveJsonParts(parts){exported=parts.join('');return {mode:'fixture-only'};}};
  await c.SaveManager.exportSave(0);
  const moved=JSON.parse(exported);
  assert(!(moved.gameState.GM._savedAiMemory||[]).some(x=>x._refereeCloseout),'no portable proof grant');
  assert(moved.gameState.GM.timeline.history.some(x=>x.id===id),'do not remove the original timeline from export');
  c.FileReader=class{readAsText(){this.onload({target:{result:exported}});}};
  assert.equal(await c.SaveManager.importSave({},3),true);
  assert.equal(await c.SaveManager.loadFromSlot(3),true);
  assert.equal(view(),null,'a portable copy cannot pontificate about the original receipt');
  assert.equal(w.online(),0);
}
async function followUp(mode){
  const f=await opened(),{w,c,g,id,original,notice,view}=f,ack=acknowledgeFixture(f);
  assert.equal((await run(w)).state,'committed',w.errors.join('\n'));
  assert(ack.fulfilled());assert.equal(g.turn,2);
  const history=g.timeline.history.find(x=>x.id===id);
  const memo=g._aiMemory.find(x=>x._refereeCloseout);
  if(mode==='resolved')original.status='resolved';
  if(mode==='private')notice.visibility='private';
  if(mode==='no-origin')delete memo._refereeCloseout.reviewReads[0].publicOrigin;
  if(mode==='wrong-origin')memo._refereeCloseout.reviewReads[0].publicOrigin='unrelated-episode';
  if(mode==='wrong-receipt')history.refereeReviewRead.receipt='r999';
  if(mode==='duplicate'){
    memo._refereeCloseout.reviewReads.push(copy(memo._refereeCloseout.reviewReads[0]));
  }
  const known=!mode||mode==='revoked',fallback=scripted(c,{});
  let sent=0,seen=false;
  const expected='p/2/complaintFollowup/'+encodeURIComponent('complaintFollowup:'+original.id);
  const generic=()=>({ok:true,text:'按原案收工。',assistant:{role:'assistant',text:'按原案收工。'},stop:'end_turn'});
  let queue=[];
  w.hook((conv,opt)=>{try{
    if(opt.id!=='referee-turn')return fallback.judge(conv,opt);
    const p=++sent;
    if(p===1){
      const input=conv.messages[0].text;
      assert.equal(input.includes(expected),known,input);
      assert(!conv.tools.some(t=>t.name==='acknowledgeDueReview'));
      assert(!input.includes(encodeURIComponent('timeline:'+id))&&!input.includes(view.text));
      assert.doesNotMatch(JSON.stringify(conv),/未公开案底哨兵/);
      if(!known){seen=true;return fallback.judge(conv,opt);}
      const facets=Array.from(input.matchAll(/^- (p\/\S+?\/facet\/\S+)「/gm),m=>m[1]);
      assert.equal(facets.length,5);
      queue=[
        ['inspectMatter',{matter:expected}],
        ['closeMatter',{matter:expected,account:'已经处置此弹章'}],
        ['deferMatter',{matter:expected,reason:'只作下期核阅，仍由原机关办'}],
        ...facets.map(matter=>['closeMatter',{matter,account:'本期无事，因未有实账可核'}])
      ];
    }else if(known){
      const prior=conv.messages.at(-1).results[0];
      assert.equal(prior.isError===true,p===3,prior.content);
      if(p===2){
        assert(prior.content.includes(view.text));
        assert.match(prior.content,/提醒已签收，不重签、不处置/);
        assert.doesNotMatch(prior.content.replace(/^【回执 r[1-9][0-9]*】/,''),/未公开案底哨兵|r[1-9][0-9]*】/);
        if(mode==='revoked')notice.visibility='private';
      }
    }
    if(!known)return fallback.judge(conv,opt);
    if(!queue.length){seen=true;return generic();}
    return ask(...queue.shift(),p);
  }catch(e){w.errors.push(String(e.stack||e));throw e;}});
  const r=await run(w);
  assert.equal(r.state,mode==='revoked'?'rolled-back':'committed',w.errors.join('\n'));
  if(mode==='revoked'){assert.equal(sent,2);assert.equal((await w.db.api.load('slot_0')).turn,2);}
  else {
    assert(seen);
    for(const key of ['autosave','slot_0']){
      const saved=(await w.db.api.load(key)).gameState.GM;
      assert.equal(saved.corruption.activeCases.find(x=>x.id===original.id).status,mode==='resolved'?'resolved':'pending');
      assert(!saved.timeline.pendingReview.some(x=>x.id===id));
      assert.deepEqual(copy(saved.timeline.history.find(x=>x.id===id).refereeReviewRead),copy(history.refereeReviewRead));
    }
  }
  assert.equal(w.online(),0);
}
async function ackFailure(){
  const f=await opened(),{w,id,original}=f, a=acknowledgeFixture(f);
  let saw=false;
  const result=await w.B.run(w.B.request().ticket,{onProgress:stage=>{
    if(stage!=='settling')return;
    // A native precommit callback can change the live timeline; no durable
    // receipt is allowed when the to-be-saved original no longer matches.
    saw=true;
    assert(a.fulfilled());assert.equal(w.game.timeline.pendingReview.length,0);
    w.game.timeline.history.find(x=>x.id===id).title='改动原到期历史';
  }});
  assert(saw);assert.equal(result.state,'rolled-back',w.errors.join('\n'));
  const g=w.c.GM;
  assert(g.timeline.pendingReview.some(x=>x.id===id));
  assert.equal(g.timeline.history.find(x=>x.id===id).refereeReviewRead,undefined);
  assert.equal(g.corruption.activeCases.find(x=>x.id===original.id).status,'pending');
  assert.equal(await w.db.api.load('slot_0'),null);assert.equal(w.B.readPublicReviewAnnals(0,1),null);assert.equal(w.online(),0);
}
async function traditionalRehearsal(mode){
  const f=await opened(0,true),{w,c,original,view,id}=f,T=c.TM.Timeline,sim=f.time;
  c.TM.SimTime=sim;
  c.P.time.daysPerTurn=mode==='future'?1:30;
  const ordinary=copy(c.GM.timeline.entries.find(r=>r.id==='ordinary-reminder'));
  let sideEffects=0;
  T.registerHandler('deadline',()=>{sideEffects++;return {ok:true};});
  if(mode==='private')original.visibility='private';
  if(mode==='changed-before-seal')c.TMArmory={runTurn(){
    const landed=c.GM.timeline.history.find(row=>row.id===id);assert(landed);
    landed.resolvedDay--;
  }};
  const backing=[...w.worldBooks.backings.values()][0];
  if(mode==='abort')backing.options.holdWrites=true;
  const playing=run(w);
  if(mode==='abort'){
    const expect=async n=>{
      const deadline=Date.now()+4000;
      await tick();
      while(Date.now()<deadline){
        const tx=backing.transactions.find(x=>!x.finished&&!x.aborted&&x.staged.filter(r=>r.store==='saves').length===n);
        if(tx)return tx;
        await tick();
      }
      throw Error('native turn did not issue '+n+' save writes: '+w.errors.join('\n'));
    };
    (await expect(1)).complete();
    const pair=await expect(2);
    assert(c.GM.timeline.pendingReview.some(r=>r.id===id),'actual original due result exists before both slots commit');
    pair.abort();
    assert.equal((await playing).state,'rolled-back');
    assert.equal(sim.now(c.GM),0);
    assert(c.GM.timeline.entries.some(r=>r.id===id));
    assert.equal(await w.db.api.load('slot_0'),null);
    assert.equal(sideEffects,0);return;
  }
  if(mode==='changed-before-seal'){
    assert.equal((await playing).state,'rolled-back');
    assert.equal(sim.now(c.GM),0);
    assert(c.GM.timeline.entries.some(r=>r.id===id));
    assert.equal(await w.db.api.load('slot_0'),null);return;
  }
  assert.equal((await playing).state,'committed',w.errors.join('\n'));
  assert.equal(sim.now(c.GM),mode==='future'?1:30);
  if(mode==='future'){
    assert(c.GM.timeline.entries.some(r=>r.id===id),'never treat a future original as due');
    assert(!c.GM.timeline.pendingReview.some(r=>r.id===id));
    assert.equal((await run(w)).state,'committed',w.errors.join('\n'));
  }
  const first=(await w.db.api.load('slot_0')).gameState.GM,turn=first.turn,settledDay=mode==='future'?2:30;
  for(const key of ['slot_0','autosave']){
    const g=(await w.db.api.load(key)).gameState.GM;
    const record=g.timeline.history.find(r=>r.id===id);
    assert(record,'a real committed traditional rehearsal must deliver its due original');
    assert.equal(record.day,2);assert.equal(record.resolvedDay,settledDay);
    assert.equal(record.status,mode==='private'?'invalidated':'executed');
    assert.deepEqual(copy(g.timeline.entries.find(r=>r.id==='ordinary-reminder')),ordinary);
    assert.equal(g.corruption.activeCases.find(x=>x.id===original.id).status,'pending');
    const reminder=g.timeline.pendingReview.find(x=>x.id===id);assert(reminder);
    if(mode==='private'){assert.equal(reminder.visibility,'hidden');assert(!reminder.summary);}
    else assert(T.dueCaseReviewView(g,reminder,record));
  }
  assert.equal(sideEffects,0);
  if(mode!=='private'){
    const ack=acknowledgeFixture({...f,matter:'p/'+turn+'/review/'+encodeURIComponent('timeline:'+id),view});
    assert.equal((await run(w)).state,'committed',w.errors.join('\n'));
    assert(ack.fulfilled());assert(w.c.GM.timeline.history.find(x=>x.id===id).refereeReviewRead);
    assert(!w.c.GM.timeline.pendingReview.some(x=>x.id===id));
    assert.equal(w.c.GM.corruption.activeCases[0].status,'pending');
  }
  assert.equal(w.online(),0);
}
async function main(){
  for(const mode of ['due','future','private','abort','changed-before-seal'])await traditionalRehearsal(mode);
  await positive();
  await rejected(null,1);
  for(const change of [
    f=>{f.original.visibility='private';},
    f=>{f.notice.audience='ruler';},
    f=>{f.notice.text+='更改录事';},
    f=>{f.history.hidden=true;},
    f=>{f.g.timeline.history.push(copy(f.history));},
    f=>{delete f.g.timeline.caseReviewOnce[f.id];},
    f=>{f.due.resolvedDay=30;f.history.resolvedDay=30;},
    f=>{f.original.status='resolved';},
    f=>{f.g.corruption.activeCases.push(copy(f.original));}
  ])await rejected(change);
  await changedOnRead();
  await acknowledged();
  await ackFailure();
  for(const mode of [undefined,"resolved","private","no-origin","wrong-origin","wrong-receipt","duplicate","revoked"])await followUp(mode);
  console.log('PASS real corruption notice to due review to native reference; gated one-time acknowledgment, next-turn suppression and durable rollback; no disposition');
}
main().catch(e=>{console.error(e);process.exitCode=1;});
