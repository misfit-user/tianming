'use strict';
// Real corruption notice, timeline, day clock, native offline judge and storage.
const assert=require('node:assert/strict'),path=require('node:path'),vm=require('node:vm'),esbuild=require('esbuild');
const {enter}=require('./lib-referee-rehearsal-storage');
const {scripted}=require('./verify-referee-turn-official');
const {makeBaseGM}=require('./smoke-corruption-harness');
const {screen,find}=require('./smoke-referee-annal-evidence');
const {restoreFixture}=require('./smoke-referee-portable-memos');
const {tick}=require('./lib-storage-read-deadlines');
const copy=x=>JSON.parse(JSON.stringify(x));
const ask=(name,input,n)=>({ok:true,text:'',assistant:{role:'assistant',text:'',
  toolCalls:[{name,input,id:'due-review-'+n}]},stop:'tool_use'});
async function opened(days=2,generic=false,schedule=true,options={}){
  const w=await enter(options),{c,game:g}=w;
  for(const f of ['tm-player-core','tm-corruption-engine','tm-corruption-cases','tm-sim-time','tm-clock'])
    c.load(f+'.js');
  const sim=c.TM.SimTime;
  c.Math.random=()=>options.corruptionSeed??0.013;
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
  if(schedule)assert.equal(T.scheduleCaseReview(g,original.id,view.signature,2,'original-corruption-book').entry.day,2);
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
  const id='case-review:'+original.id,matter='p/'+g.turn+'/review/'+encodeURIComponent('timeline:'+id);
  const due=g.timeline?.pendingReview.find(x=>x.id===id),history=g.timeline?.history.find(x=>x.id===id);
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
    assert.equal(saved.timeline.caseReviewOnce[id].arrivedDay,2);
    assert.equal(saved.timeline.caseReviewOnce[id].signature,f.view.signature);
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
let gaugesBundle;
async function gaugesScreen(c){
  const children=xs=>xs.flat(Infinity).filter(x=>x!=null),w=[],messages=[],events=new Map();
  const on=(event,f)=>{if(!events.has(event))events.set(event,[]);events.get(event).push(f);};
  const emit=(event,value)=>{for(const f of events.get(event)||[])f(value);};
  const h=(tag,p,...xs)=>{
    if(!p||typeof p!=='object'||Array.isArray(p)||p.tag){xs.unshift(p);p={};}
    return {tag,props:p,children:children(xs),classList:{add(){},remove(){}},addEventListener(){}};
  };
  const juan=opts=>{
    const j={opts,closing:false,close(){if(this.closing)return;this.closing=true;opts.onClosing?.();}};
    w.push(j);return j;
  };
  const ports={h,replaceChildren:(n,...xs)=>{n.children=children(xs);},juan,bus:{emit:(e,v)=>messages.push([e,v])},
    num:String,numText:String,roundSig:Number,grade:String,gradeIndex:()=>0,provinceShort:String,
    turnTag:String,money:()=>({unit:'两'})};
  const imports=/^\.\.\/(core\/(dom|numerals|places|bus)|kit\/index)\.js$|^\.\/currency\.js$/;
  gaugesBundle??=esbuild.build({stdin:{contents:"export {createGuoshi} from './screens/guoshi.js'; export * as guoshi from './adapter/guoshi.js';",
    resolveDir:path.join(__dirname,'../ui')},bundle:true,write:false,format:'cjs',platform:'browser',
    plugins:[{name:'actual-gauges-chrome',setup(b){
      b.onResolve({filter:imports},r=>({path:r.path,namespace:'test-gauges'}));
      b.onLoad({filter:/.*/,namespace:'test-gauges'},()=>({contents:'export const {'+Object.keys(ports).join(',')+'}=ports;'}));
    }}]});
  const module={exports:{}},root={children:[],append(n){this.children.push(n);}};
  vm.runInNewContext((await gaugesBundle).outputFiles[0].text,{module,
    window:Object.assign(c,{addEventListener(){}}),document:{querySelector:()=>null},ports});
  const {createGuoshi,guoshi}=module.exports;
  let previewing=false;
  c.__newui={game:{perspective:()=>({previewing})}};
  const view=createGuoshi({root,game:{guoshi,on,select:{gauges:()=>[]}},onGo(){}});
  const button=(x,k)=>x?.tag?.startsWith('button')&&x.children.includes(k) ? x :
    x?.children?.map(y=>button(y,k)).find(Boolean);
  const review=()=>button(root,'立复核期'),ruling=()=>button(root,'处置原案');
  view.show('lizhi');
  const ordinaryRuling=()=>button(root,'亲批已核原案');
  return {review,ruling,ordinaryRuling,openOrdinary(){ordinaryRuling().props.onclick();return w.at(-1);},content:()=>JSON.stringify(root),open(rule=false){(rule?ruling():review()).props.onclick();return w.at(-1);},windows:w,messages,
    show:key=>view.show(key),hide:()=>view.hide(),emit,
    preview(v){previewing=v;emit('view:changed');}};
}
async function playerSetsOriginal(){
  const f=await opened(0,true,false),{w,c,g,id,original,notice,time}=f,t=c.TM.Timeline,B=w.B;
  const ui=await gaugesScreen(c),due=()=>g.timeline.entries.find(x=>x.id===id);
  assert(!due());assert.equal(time.now(g),0);
  const modal=ui.open(),choose=(x,k)=>x.opts.actions.find(a=>a.label===k).onclick();
  assert.match(JSON.stringify(modal.opts.content),/只定原弹章/);
  assert(JSON.stringify(modal.opts.content).includes(f.view.text));
  assert(!JSON.stringify(modal.opts.content).includes(original.evidence));
  assert.deepEqual(Array.from(modal.opts.actions,x=>x.label),['5日后','15日后','30日后']);
  ui.preview(true);assert(modal.closing);assert(!modal.opts.content.children.length);assert(!ui.review());
  ui.preview(false);choose(modal,'5日后');assert(!due());
  const detached=ui.review(),count=ui.windows.length;
  ui.emit('game:entered');detached.props.onclick();assert.equal(ui.windows.length,count);
  const changed=ui.open();notice.text+='（公开新录）';choose(changed,'15日后');assert(!due());
  notice.text=notice.text.replace('（公开新录）','');
  for(const mutate of [()=>{original.hidden=true;},()=>{notice.visibility='private';},
      ()=>{g.corruption.activeCases.push(copy(original));}]){
    const a=copy(original),n=copy(notice),count=g.corruption.activeCases.length;
    mutate();ui.emit('game:changed');assert(!ui.review());
    for(const k of Object.keys(original))delete original[k];
    for(const k of Object.keys(notice))delete notice[k];
    Object.assign(original,a);Object.assign(notice,n);g.corruption.activeCases.length=count;
    ui.emit('game:changed');
  }
  const cancelled=ui.open();cancelled.close('dismiss');choose(cancelled,'30日后');assert(!due());
  const invalid=B.prepareCaseReview(original.id);
  assert.equal(B.confirmCaseReview(invalid.token,6).ok,false);assert(!due());
  const now=ui.open(),before=JSON.stringify(g.corruption);
  choose(now,'5日后');assert.equal(due().day,5);
  assert.equal(due().source.matterId,'player-case-review:1:'+original.id);
  assert.equal(JSON.stringify(g.corruption),before);
  assert(!ui.review());choose(now,'5日后');assert.equal(g.timeline.entries.filter(x=>x.id===id).length,1);
  assert.deepEqual(copy(ui.messages.at(-1)),['kernel:toast',{text:'已排第 5 日复核，原弹章仍待决。'}]);
  w.hook(scripted(c,{}).judge);
  assert.equal((await run(w)).state,'committed',w.errors.join('\n'));
  const ack=acknowledgeFixture({...f,matter:'p/2/review/'+encodeURIComponent('timeline:'+id)});
  for(const key of ['slot_0','autosave']){
    const saved=(await w.db.api.load(key)).gameState.GM;
    const h=saved.timeline.history.find(x=>x.id===id);assert(h);
    assert.equal(h.day,5);assert.equal(h.resolvedDay,30);assert.equal(h.status,'executed');
    assert(t.dueCaseReviewView(saved,saved.timeline.pendingReview.find(x=>x.id===id),h));
  }
  assert.equal((await run(w)).state,'committed',w.errors.join('\n'));assert(ack.fulfilled());
  for(const key of ['slot_0','autosave']){
    const saved=(await w.db.api.load(key)).gameState.GM;
    assert(saved.timeline.history.find(x=>x.id===id).refereeReviewRead);
    assert.equal(saved.corruption.activeCases.find(x=>x.id===original.id).status,'pending');
  }
  assert.equal(w.online(),0);
  const official=await opened(0,true,false,{sovereign:false});
  assert.equal(official.w.B.prepareCaseReview(official.original.id),null);
  assert(!((await gaugesScreen(official.c)).review()));
  B.retire();
  ui.emit('game:changed');assert(!ui.review());
}
async function playerRulesOriginal(){
  const {w,c,g,id,original,notice}=await opened(0,true,false),B=w.B,ce=c.CorruptionEngine;
  const ui=await gaugesScreen(c),originalId=original.id,history=()=>c.GM.corruption.history.exposedCases,
    noticeRows=()=>c.GM.evtLog.filter(e=>e.ref===originalId&&e.type==='朝代');
  const current=()=>c.GM.corruption.activeCases.find(x=>x.id===originalId);
  assert(c.TM.AIChange.WriteGuards.runAtomicMutation);
  assert(ui.ruling());assert.equal(history().length,0);
  const u=ui.open(true);
  assert.equal(u.opts.title,'处置原案');
  assert.match(JSON.stringify(u.opts.content),/所选写入原吏治簿/);
  assert(JSON.stringify(u.opts.content).includes(notice.text));
  assert(!JSON.stringify(u.opts.content).includes(original.evidence));
  assert.deepEqual(Array.from(u.opts.actions,x=>x.label),['查办首恶']);
  u.close('dismiss');u.opts.actions[0].onclick();assert.equal(history().length,0);
  function choose(offered,key='moderate'){return B.confirmCaseRuling(offered.token,key);}
  assert.equal(choose(B.prepareCaseRuling(originalId),'strict').ok,false);
  assert.equal(history().length,0);
  const wrong=B.prepareCaseRuling(originalId);
  notice.visibility='private';assert.equal(choose(wrong).ok,false);delete notice.visibility;
  const seat=g.chars.find(x=>x.id===g.playerCharacterId),shot=B.prepareCaseRuling(originalId);
  seat._deposed=true;assert.equal(choose(shot).ok,false);delete seat._deposed;
  const lost=B.prepareCaseRuling(originalId);g.turn++;
  assert.equal(choose(lost).ok,false);g.turn--;
  actualNoise();
  function actualNoise(){
    const opt=original.options.find(x=>x.id==='moderate'),old=opt.benefit.corruption;
    assert(ce.EXPOSURE_CASES.find(t=>t.id===original.templateId).options.includes(opt),
      'live generated cases share the stock case template object before hydration');
    opt.benefit.corruption=-90;assert.equal(B.prepareCaseRuling(originalId),null);
    opt.benefit.corruption=old;
    g.corruption.activeCases.push(copy(original));assert.equal(B.prepareCaseRuling(originalId),null);
    g.corruption.activeCases.pop();history().push(copy(original));
    assert.equal(B.prepareCaseRuling(originalId),null);history().pop();
  }
  const base=JSON.stringify({party:g.partyStrife,corruption:g.corruption,news:g.evtLog});
  const real=ce.applyCaseHandling;
  ce.applyCaseHandling=(...args)=>{
    const rr=real(...args);assert(rr.success);
    c.GM.evtLog.pop(); // Force the real change to fail its own evidence check.
    return rr;
  };
  assert.equal(choose(B.prepareCaseRuling(originalId)).ok,false);
  ce.applyCaseHandling=real;
  assert.equal(JSON.stringify({party:g.partyStrife,corruption:g.corruption,news:g.evtLog}),base);
  ui.emit('game:changed');
  const seq=ui.open(true),oldParty=g.partyStrife,oldDept=g.corruption.subDepts[original.dept].true;
  seq.opts.actions[0].onclick();
  assert.equal(g.partyStrife,Math.min(100,oldParty+8),JSON.stringify(ui.messages));
  assert.equal(g.corruption.subDepts[original.dept].true,oldDept-5);
  assert.equal(current(),undefined);
  const close=history().find(x=>x.id===originalId);
  assert.equal(close.resolvedAction,'moderate');assert.equal(close.resolvedTurn,1);
  assert.equal(close._refereePlayerRuling.case,originalId);
  assert.equal(close._refereePlayerRuling.actor,g.playerCharacterId);assert.equal(close._refereePlayerRuling.day,0);
  assert.equal(noticeRows()[0].text,'「'+original.name+'」：查办首恶');
  assert.equal(noticeRows().length,1);
  seq.opts.actions[0].onclick();assert.equal(noticeRows().length,1);assert(!B.prepareCaseRuling(originalId));
  assert.equal(await w.db.api.load('slot_0'),null,'the public ledger is not presented as already committed');
  const fallback=scripted(c,{});
  w.hook((conv,opt)=>{
    if(opt.id==='referee-turn')assert(!conv.tools.some(t=>/caseRuling|caseDispos|applyCaseHandling/.test(t.name)));
    return fallback.judge(conv,opt);
  });
  assert.equal((await run(w)).state,'committed',w.errors.join('\n'));
  for(const slot of ['slot_0','autosave']){
    const saved=(await w.db.api.load(slot)).gameState.GM;
    assert.deepEqual(copy(saved.corruption.history.exposedCases.find(x=>x.id===originalId)._refereePlayerRuling),copy(close._refereePlayerRuling));
    assert.equal(saved.evtLog.filter(x=>x.ref===originalId&&x.type==='朝代').length,1);
    assert(!saved.corruption.activeCases.some(x=>x.id===originalId));
    assert(saved.timeline.entries.some(x=>x.id==='ordinary-reminder'));
  }
  assert.equal(w.online(),0);assert(!g.timeline.entries.some(e=>e.id===id));
  const non=await opened(0,true,false,{sovereign:false});
  assert.equal(non.w.B.prepareCaseRuling(non.original.id),null);
  assert(!(await gaugesScreen(non.c)).ruling());
  const legal=await opened(0,true,false,{corruptionSeed:.075});
  const old=legal.g.huangwei.index;
  const own=legal.w.B.prepareCaseRuling(legal.original.id);
  assert(own?.options.some(x=>x.id==='leave'),legal.original.templateId);
  assert.equal(legal.w.B.confirmCaseRuling(own.token,'leave').ok,true);
  assert.equal(legal.g.corruption.history.exposedCases.at(-1).resolvedAction,'leave');
  assert.equal(legal.g.huangwei.index,old-2);
}
function rulingFixture(f,{unseen=false,mutateAfterRead}={}){
  const {c,w,original}=f,expected='p/1/rulingNotice/'+encodeURIComponent('caseRuling:'+original.id);
  const fallback=scripted(c,{});
  let queue,phase=0,found=false,closed=false;
  const account='已核本人原批，不重作处置。';
  w.hook((conv,opt)=>{
    if(opt.id!=='referee-turn')return fallback.judge(conv,opt);
    const initial=conv.messages[0].text,last=conv.messages.at(-1).results?.[0];
    const output=JSON.stringify(conv);
    assert(!output.includes(original.evidence),'no private evidence reaches the fixture model');
    assert(!conv.tools.some(t=>/caseRuling|caseDispos|applyCaseHandling/.test(t.name)));
    if(unseen){
      assert(!initial.includes(expected));assert(!output.includes('已由本位真人亲批'));
      return fallback.judge(conv,opt);
    }
    if(!queue){
      assert(initial.includes(expected),initial);
      assert(!initial.includes(f.view.text),'actual facts only after inspect');
      found=true;
      queue=[...initial.matchAll(/^- (p\/\S+?\/facet\/\S+)「/gm)].map(m=>m[1]);
      return ask('closeMatter',{matter:expected,account},++phase);
    }
    if(phase===1){
      assert(last.isError,last.content);
      return ask('inspectMatter',{matter:expected},++phase);
    }
    if(phase===2){
      assert(!last.isError,last.content);
      assert(last.content.includes(f.view.text));
      assert.match(last.content,/已由本位真人亲批.*查办首恶.*只核原批/);
      if(mutateAfterRead)mutateAfterRead(f);
      return ask('closeMatter',{matter:expected,account},++phase);
    }
    if(phase===3){
      assert(!last.isError,last.content);closed=true;
    }else assert(!last.isError,last.content);
    if(queue.length)return ask('closeMatter',{matter:queue.shift(),account:'本期无事，因未见其他可核实账'},++phase);
    return {ok:true,text:'收工。',assistant:{role:'assistant',text:'收工。'},stop:'end_turn'};
  });
  return {seen:()=>found,closed:()=>closed};
}
async function rulingRead(mode){
  const f=await opened(0,false,false),{w,c,g,original,notice}=f,B=w.B;
  assert(B.confirmCaseRuling(B.prepareCaseRuling(original.id).token,'moderate').ok);
  const archived=()=>c.GM.corruption.history.exposedCases.find(x=>x.id===original.id);
  const entry=()=>c.GM.evtLog.find(x=>x.ref===original.id&&x.type==='朝代');
  const before=g.partyStrife,dept=g.corruption.subDepts[original.dept].true;
  const hide=()=>{entry().hidden=true;};
  const negatives={
    'hidden-result':hide,'hidden-case':()=>{archived()._private=true;},'hidden-original':()=>{notice.audience='ruler';},
    'false-origin':()=>{archived()._refereePlayerRuling.origin+='x';},'foreign':()=>{archived()._refereePlayerRuling.shelf='foreign';},
    'changed-public':()=>{notice.text+='（另有事由）';},
    'legacy':()=>{delete archived()._refereePlayerRuling.notice;},
    'ambiguous-result':()=>{g.evtLog.push(copy(entry()));},'ambiguous-original':()=>{g.corruption.history.exposedCases.push(copy(archived()));}
  };
  negatives[mode]?.();
  const reads=rulingFixture(f,{unseen:!!negatives[mode],mutateAfterRead:mode==='before-wire'?hide:null});
  if(mode==='before-seal')c.TMArmory={runTurn:hide};
  const aborted=mode==='before-wire'||mode==='before-seal';
  assert.equal((await run(w)).state,aborted?'rolled-back':'committed',w.errors.join('\n'));
  assert.equal(reads.seen(),!negatives[mode]);assert.equal(reads.closed(),!negatives[mode]&&mode!=='before-wire');
  assert.equal(c.GM.partyStrife,before,'referee does not apply the original political effect again');
  assert.equal(c.GM.corruption.subDepts[original.dept].true,dept,'referee does not apply the original corrupt department delta again');
  assert.equal(archived().resolvedAction,'moderate');
  for(const key of ['slot_0','autosave']){
    const saved=await w.db.api.load(key);
    if(aborted){assert.equal(saved,null);assert.equal(entry().hidden,undefined);continue;}
    const world=saved.gameState.GM;
    assert(world.corruption.history.exposedCases.find(x=>x.id===original.id));
    assert(!JSON.stringify(world.shijiHistory).includes(notice.text),'no index-only witness becomes official narrative');
  }
  if(!mode){
    let vanished=false;
    const next=scripted(c,{});
    w.hook((conv,opt)=>{
      if(opt.id==='referee-turn'){
        vanished=true;assert(!conv.messages[0].text.includes('rulingNotice'),'already adjudicated native item not re-offered in another turn');
      }
      return next.judge(conv,opt);
    });
    assert.equal((await run(w)).state,'committed',w.errors.join('\n'));
    assert(vanished);
  }
  assert.equal(w.online(),0);
}
async function rulingEndsOnlyOriginalReview(mode){
  const f=await opened(0,true,false),{w,c,g,original,id}=f,ui=await gaugesScreen(c),B=w.B;
  const timeline=()=>c.GM.timeline;
  const preserve=copy(timeline().entries.find(x=>x.id==='ordinary-reminder'));
  const arranged=ui.open();arranged.opts.actions[0].onclick();
  const expected=mode==='signed'?null:mode==='due'?'reminder':(mode==='duplicate'?null:'scheduled');
  const history=()=>timeline().history.find(x=>x.id===id);
  const pending=()=>timeline().pendingReview.find(x=>x.id===id);
  let prior;
  if(mode==='due'||mode==='signed'){
    w.hook(scripted(c,{}).judge);
    assert.equal((await run(w)).state,'committed',w.errors.join('\n'));
    assert.equal(history().day,5);assert.equal(history().resolvedDay,30);
    assert(pending());
    if(mode==='signed'){
      const ack=acknowledgeFixture({...f,matter:'p/2/review/'+encodeURIComponent('timeline:'+id)});
      assert.equal((await run(w)).state,'committed',w.errors.join('\n'));
      assert(ack.fulfilled());assert(!pending());assert(history().refereeReviewRead);
      prior=copy(history());
    }
    ui.emit('game:changed');
  }
  if(mode==='duplicate'){
    const record=timeline().entries.find(e=>e.id===id);
    timeline().entries.push(copy(record));
  }
  if(mode==='changed'){
    const ce=c.CorruptionEngine,stock=ce.applyCaseHandling;
    const before=JSON.stringify({timeline:timeline(),corruption:g.corruption,p:g.partyStrife});
    ce.applyCaseHandling=(...args)=>{
      const r=stock(...args);
      c.GM.timeline.entries.find(x=>x.id===id).day++;
      return r;
    };
    const rejected=B.confirmCaseRuling(B.prepareCaseRuling(original.id).token,'moderate');
    assert.equal(rejected.ok,false);ce.applyCaseHandling=stock;
    assert.equal(JSON.stringify({timeline:timeline(),corruption:g.corruption,p:g.partyStrife}),before);
    ui.emit('game:changed');
  }
  const choice=ui.open(true);
  choice.opts.actions.find(x=>x.label==='查办首恶').onclick();
  assert(c.GM.corruption.history.exposedCases.some(x=>x.id===original.id&&x.resolvedAction==='moderate'),JSON.stringify(ui.messages));
  assert.deepEqual(copy(timeline().entries.find(x=>x.id==='ordinary-reminder')),preserve);
  if(expected==='scheduled'){
    assert(!timeline().entries.some(x=>x.id===id));assert(!pending());
    assert.equal(timeline().caseReviewOnce[id],true);
    assert.equal(history().day,5);assert.equal(history().resolvedDay,0);
    assert.equal(history().status,'cancelled');assert.equal(history().refereeRulingClose.choice,'moderate');
    assert(!history().refereeReviewRead);
    assert.match(ui.messages.at(-1)[1].text,/原复核排期已撤/);
  }else if(expected==='reminder'){
    assert(!pending(),'resolved original no longer waits for an acknowledgment');
    assert.equal(history().status,'executed');assert.equal(history().resolvedDay,30);
    assert.deepEqual(copy(history().refereeRulingClose),{case:original.id,turn:2,day:30,choice:'moderate'});
    assert(!history().refereeReviewRead,'not a forged acknowledgment');
    assert.match(ui.messages.at(-1)[1].text,/已到的原提醒不再待办/);
  }else if(mode==='signed'){
    assert.deepEqual(copy(history()),prior,'real earlier acknowledgment must remain byte-equivalent');
    assert(!pending());
  }else {
    assert.equal(timeline().entries.filter(x=>x.id===id).length,2,'ambiguity is left untouched, never picked arbitrarily');
    assert(!history());
  }
  const judge=scripted(c,{});
  let inspected=false;
  w.hook((conv,opt)=>{
    if(!inspected&&opt.id==='referee-turn'){
      inspected=true;
      assert(!conv.messages[0].text.includes('/review/'+encodeURIComponent('timeline:'+id)));
      assert(!conv.tools.some(x=>x.name==='acknowledgeDueReview'));
    }
    return judge.judge(conv,opt);
  });
  assert.equal((await run(w)).state,'committed',w.errors.join('\n'));assert(inspected);
  for(const slot of ['autosave','slot_0']){
    const saved=(await w.db.api.load(slot)).gameState.GM;
    assert.deepEqual(copy(saved.timeline.entries.find(x=>x.id==='ordinary-reminder')),preserve);
    assert.equal(saved.timeline.pendingReview.some(x=>x.id===id),false);
    assert(saved.corruption.history.exposedCases.some(x=>x.id===original.id&&x.resolvedAction==='moderate'));
    const closed=saved.timeline.history.find(x=>x.id===id);
    if(mode==='signed')assert.deepEqual(copy(closed),prior);
    else if(expected){assert(closed.refereeRulingClose);assert(!closed.refereeReviewRead);}
    else assert(!closed);
  }
  if(mode==='due'){
    B.retire();restoreFixture(c);
    assert.equal(await c.SaveManager.loadFromSlot(0),true,[...w.errors,...w.notices].join('\n'));
    assert.equal(c.GM.turn,3);
    assert(!pending());
    assert.equal(history().resolvedDay,30);
    assert.equal(history().refereeRulingClose.choice,'moderate');
    assert(!history().refereeReviewRead);
    assert.deepEqual(copy(timeline().entries.find(x=>x.id==='ordinary-reminder')),preserve);
  }
  assert.equal(w.online(),0);
}
async function privateSourceCannotMove(side,startHidden){
  const f=await opened(0,true,false),{w,c,g,original,notice,id}=f,B=w.B;
  c.load('tm-lizhi-panel.js');
  const row=side==='case'?original:notice;
  const initial=JSON.stringify(g.corruption);
  if(startHidden)row._private=true;
  const ui=await gaugesScreen(c);
  const scheduled=()=>g.timeline.entries.some(x=>x.id===id);
  const r=()=>g.evtLog.find(x=>x.ref===original.id&&x.type==='朝代');
  if(!startHidden){
    // No existing deadline: stale sheet must also refuse public native ruling.
    const first=ui.open(false);first.close('dismiss');
    const action=ui.open(true).opts.actions[0];
    const late=B.prepareCaseReview(original.id);
    row._private=true;
    action.onclick();
    assert.equal(B.confirmCaseReview(late.token,5).ok,false);
    ui.emit('game:changed');
  }
  assert(!ui.review()&&!ui.ruling(),'hidden authentic source opens neither public control');
  assert(!ui.content().includes(notice.text),'neither public pending list nor public rumors can quote this case');
  assert(!ui.content().includes(original.text),'private active case must not remain in public pending list');
  assert(!r()&&!scheduled());assert.equal(B.prepareCaseReview(original.id),null);
  assert.equal(B.prepareCaseRuling(original.id),null);
  delete row._private;
  assert.equal(JSON.stringify(g.corruption),initial);
  ui.emit('game:changed');assert(ui.review()&&ui.ruling());
  assert(ui.content().includes(notice.text),'unmarked genuine public notices still appear');
  assert.equal(w.online(),0);
}
async function deliveredOriginalVersion(mode){
  const f=await opened(0,true,false),{w,c,original,id,view}=f,B=w.B;
  const ui=await gaugesScreen(c);
  ui.open().opts.actions[0].onclick();
  w.hook(scripted(c,{}).judge);
  assert.equal((await run(w)).state,'committed',w.errors.join('\n'));
  const originals=await Promise.all(['slot_0','autosave'].map(k=>w.db.api.load(k)));
  const timeline=c.GM.timeline,old=timeline.history.find(x=>x.id===id);
  assert.equal(old.day,5);assert.equal(old.resolvedDay,30);
  const pending=()=>c.GM.timeline.pendingReview.find(x=>x.id===id);
  const t=c.TM.Timeline;
  assert(t.dueCaseReviewView(c.GM,pending(),old));
  assert(t.promptText(c.GM).includes(old.title));
  for(const pair of originals){
    const g=pair.gameState.GM,h=g.timeline.history.find(x=>x.id===id),n=g.timeline.pendingReview.find(x=>x.id===id);
    assert(h&&n);
    assert(t.dueCaseReviewView(g,n,h),'both actual slots preserve the original version');
  }
  if(mode==='legacy-no-proof')timeline.caseReviewOnce[id]=true;
  else {
    const replacement=copy(original);
    if(mode==='amount')replacement.amount+=1;else replacement.evidence='新同号案底，原告状未改';
    c.GM.corruption.activeCases.splice(c.GM.corruption.activeCases.findIndex(x=>x.id===original.id),1,replacement);
    const now=t.caseReviewView(c.GM,original.id);
    assert.equal(now.text,view.text);assert.equal(now.title,view.title);assert.notEqual(now.signature,view.signature);
  }
  assert.equal(t.dueCaseReviewView(c.GM,pending(),old),null,'old arrival cannot authorize an identically titled alternate case or an unproven legacy row');
  assert(!t.promptText(c.GM).includes(old.title),'ordinary time context also excludes the unproven original');
  const held=copy(pending());
  c.TM.Clock.markInferenceDone(c.GM);
  assert.deepEqual(copy(pending()),held,'ordinary time cleanup must not erase disputed original evidence');
  const mark='p/2/review/'+encodeURIComponent('timeline:'+id),fallback=scripted(c,{});
  if(mode==='evidence'){
    let checked=false;
    w.hook((conv,opt)=>{
      if(opt.id==='referee-turn'){
        checked=true;assert(!conv.messages[0].text.includes(mark));
        assert(!conv.tools.some(x=>x.name==='acknowledgeDueReview'));
      }
      return fallback.judge(conv,opt);
    });
    assert.equal((await run(w)).state,'committed',w.errors.join('\n'));assert(checked);
  }else{
    const prior=copy(pending()),history=copy(old);
    ui.emit('game:changed');
    ui.open(true).opts.actions[0].onclick();
    assert(c.GM.corruption.history.exposedCases.some(x=>x.id===original.id&&x.status==='resolved'));
    assert.deepEqual(copy(pending()),prior,'now-public alternative ruling may not consume old reminder');
    assert.deepEqual(copy(c.GM.timeline.history.find(x=>x.id===id)),history);
    w.hook(fallback.judge);
    assert.equal((await run(w)).state,'committed',w.errors.join('\n'));
    for(const slot of ['slot_0','autosave']){
      const saved=(await w.db.api.load(slot)).gameState.GM;
      assert.deepEqual(copy(saved.timeline.pendingReview.find(x=>x.id===id)),prior);
      assert.deepEqual(copy(saved.timeline.history.find(x=>x.id===id)),history);
    }
  }
  assert(pending());assert.equal(w.online(),0);
}
async function reviewSourceAtFinalWrite(mode){
  const f=await opened(0,true,false),{w,c,original,id}=f,B=w.B,T=c.TM.Timeline;
  if(mode==='natural-expiry')original.expireTurn=2;
  const ui=await gaugesScreen(c);
  ui.open().opts.actions[0].onclick();
  w.hook(scripted(c,{}).judge);
  assert.equal((await run(w)).state,'committed',w.errors.join('\n'));
  const keys=['slot_0','autosave'];
  const before=await Promise.all(keys.map(async s=>JSON.stringify(await w.db.api.load(s))));
  const timeline=()=>c.GM.timeline,settled=()=>timeline().history.find(x=>x.id===id);
  const currentCase=()=>c.GM.corruption.activeCases.find(x=>x.id===original.id);
  const currentNotice=()=>c.GM.evtLog.find(x=>x.type==='告状'&&x.ref===original.id);
  const beforeCase=copy(currentCase()),beforeNotice=copy(currentNotice());
  const view=T.caseReviewView(c.GM,original.id);
  const a=acknowledgeFixture({...f,matter:'p/2/review/'+encodeURIComponent('timeline:'+id),view});
  const back=[...w.worldBooks.backings.values()][0],tx0=back.transactions.length;
  let changed=false, committed=0;
  const mutate=()=>{
    assert(!changed);changed=true;
    assert(a.fulfilled());assert(settled().refereeReviewRead);
    assert(!timeline().pendingReview.some(x=>x.id===id));
    if(mode==='notice-private'||mode==='write-boundary')currentNotice()._private=true;
    if(mode==='case-private')currentCase()._private=true;
    if(mode==='amount')currentCase().amount+=77;
  };
  if(mode==='write-boundary'){
    const actual=w.db.api.saveManyAtomic;
    w.db.api.saveManyAtomic=function(rows,...opts){
      assert(rows.some(x=>x.id==='slot_0')&&rows.some(x=>x.id==='autosave'));
      mutate();return actual.call(this,rows,...opts);
    };
  }
  if(mode==='natural-expiry'){
    const systems=c._endTurn_updateSystems;
    c._endTurn_updateSystems=async()=>{
      await systems();
      c.Math.random=()=>0.95;
      c.CorruptionEngine.tick({_monthRatio:1});
      assert.equal(c.GM.corruption.history.exposedCases.find(x=>x.id===original.id)?.status,'expired');
    };
  }
  const actual=await B.run(B.request().ticket,{onCommitted:()=>committed++,onProgress:stage=>{
    if(stage==='settling'&&['notice-private','case-private','amount'].includes(mode))mutate();
  }});
  const positive=mode==='valid'||mode==='natural-expiry';
  assert.equal(actual.state,positive?'committed':'rolled-back',w.errors.join('\n'));
  assert.equal(committed,positive?1:0);
  if(positive){
    assert.equal(c.GM.turn,3);
    assert(!timeline().pendingReview.some(x=>x.id===id));
    if(mode==='natural-expiry')assert.equal(B.readPublicReviewAnnals(0,2),null,'a preserved last-period read is not permission to re-open an expired case');
    for(const key of keys){
      const row=(await w.db.api.load(key)).gameState.GM;
      assert.equal(row.timeline.history.find(x=>x.id===id).refereeReviewRead.turn,2);
      assert.equal(row.timeline.history.find(x=>x.id===id).refereeReviewRead.receipt,a.receipt());
      if(mode==='natural-expiry'){
        assert.equal(row.corruption.history.exposedCases.find(x=>x.id===original.id).resolvedTurn,3);
        assert(!row.corruption.activeCases.some(x=>x.id===original.id));
      }
    }
  }else{
    assert(changed);assert.equal(c.GM.turn,2);assert(a.fulfilled());
    assert(!settled().refereeReviewRead);assert(timeline().pendingReview.some(x=>x.id===id));
    assert.deepEqual(copy(currentCase()),beforeCase);
    assert.deepEqual(copy(currentNotice()),beforeNotice);
    assert.deepEqual(await Promise.all(keys.map(async s=>JSON.stringify(await w.db.api.load(s)))),before);
    assert(!back.transactions.slice(tx0).some(tx=>tx.staged.filter(p=>p.store==='saves').length===2),
      'the invalid proof may not queue either of the canonical writes');
    assert.equal(B.readPublicReviewAnnals(0,2),null);
  }
  assert(timeline().entries.some(x=>x.id==='ordinary-reminder'));
  assert.equal(w.online(),0);
}
async function main(){
  const only=process.argv[2];
  if(only?.startsWith('--final-')){await reviewSourceAtFinalWrite(only.slice(8));return;}
  if(only==='--private-original'){await privateSourceCannotMove('notice',false);console.log('PASS private original');return;}
  if(only==='--replace-original'){await deliveredOriginalVersion('amount');console.log('PASS arrived original version');return;}
  for(const side of ['case','notice'])for(const hidden of [true,false])await privateSourceCannotMove(side,hidden);
  for(const mode of ['amount','evidence','legacy-no-proof'])await deliveredOriginalVersion(mode);
  for(const mode of ['notice-private','case-private','amount','write-boundary','valid','natural-expiry'])await reviewSourceAtFinalWrite(mode);
  await playerSetsOriginal();
  await playerRulesOriginal();
  for(const mode of ['future','due','signed','duplicate','changed'])await rulingEndsOnlyOriginalReview(mode);
  for(const mode of [undefined,'hidden-result','hidden-case','hidden-original','false-origin','foreign','changed-public','legacy',
    'ambiguous-result','ambiguous-original','before-wire','before-seal'])await rulingRead(mode);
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
    f=>{f.g.timeline.caseReviewOnce[f.id].arrivedDay++;},
    f=>{f.due.resolvedDay=30;f.history.resolvedDay=30;},
    f=>{f.original.status='resolved';},
    f=>{f.g.corruption.activeCases.push(copy(f.original));}
  ])await rejected(change);
  await changedOnRead();
  await acknowledged();
  await ackFailure();
  for(const mode of [undefined,"resolved","private","no-origin","wrong-origin","wrong-receipt","duplicate","revoked"])await followUp(mode);
  console.log('PASS actual national affairs choice and real corruption notice to due review to native reference; human ruling, original deadline retirement, real acknowledgment, next-turn suppression and durable rollback');
}
if(require.main===module)main().catch(e=>{console.error(e);process.exitCode=1;});
module.exports={gaugesScreen,playerSetsOriginal};
