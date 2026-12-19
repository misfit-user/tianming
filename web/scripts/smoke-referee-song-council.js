'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {enter}=require('./lib-referee-rehearsal-storage');
const {scripted}=require('./verify-referee-turn-official');
const {restoreFixture}=require('./smoke-referee-portable-memos');
const {tick}=require('./lib-storage-read-deadlines');
const {h,pick,text,load}=require('./smoke-referee-native-edict-archive');
const {SONG_CHOICE,officialRound,chooseSongCouncil}=require('./lib-referee-official-round');
const {fixedAnswer}=require('./lib-referee-rehearsal-answer');
const {actualArchiveScreen}=require('./lib-referee-archive-screen');
const {uiLoader,menu}=require('./smoke-referee-fresh-archive');
const plain=x=>JSON.parse(JSON.stringify(x)),noop=()=>{};
const id='rh_che_jia_nanxing',sid='sc-jianyan1-1127-shaosong';
function official(){
  const file=fs.readFileSync(path.join(__dirname,'../scenarios/shaosong-jianyan-1127.js'),'utf8'),start=file.indexOf('{"id":"'+id+'"'),end=file.indexOf('},{"id":',start)+1;
  assert(start>=0&&end>start);return JSON.parse(file.slice(start,end));
}
async function reopenThroughOriginalControls(old,before,witness){
  const fresh=await menu(old,{scenarioId:sid,actorId:'char_jianyan1_01',actorName:'赵构'});
  const {c,B,db}=fresh,oldRequests=old.asks();
  const pair=()=>Promise.all(['slot_0','autosave'].map(k=>db.api.load(k)));
  c.load('tm-history-events.js');c.load('tm-sim-time.js');c.load('tm-office-panel.js');
  const update=c._endTurn_updateSystems;
  c._endTurn_updateSystems=async(...args)=>{
    const time=c.TM.SimTime,interval=time.prepare(c.GM);
    c.processBiannian();await update(...args);assert(time.commit(c.GM,interval).ok);
  };
  const archives=await actualArchiveScreen(uiLoader(c),{isWorld:()=>!!B.partition(),canReopenArchive:mode=>B.canReopenArchive(mode)});
  const withheld=await archives.open(false);
  assert(withheld.button('启封'));assert(!withheld.button('续离线预演'));
  withheld.sheet.close('dismiss');
  assert((await B.stageArchive(sid,fresh.factory)).ok);
  const ready=await archives.open(false);
  assert(ready.button('启封'));assert(ready.button('续离线预演'));
  const cancelled=ready.button('续离线预演').attrs.onclick();
  archives.sheets.at(-1).close('dismiss');await cancelled;
  assert.equal(c.GM.running,false);assert.equal(fresh.factories(),0);
  const resume=ready.button('续离线预演').attrs.onclick(),approval=archives.sheets.at(-1);
  assert.equal(approval.opts.title,'续离线预演？');
  approval.opts.actions.find(a=>a.label==='续原档').onclick({close:why=>approval.close(why)});
  await resume;assert.equal(ready.sheet.why,'ok',JSON.stringify(archives.notices));
  assert.equal(c.GM.turn,4);assert.equal(c.TM.SimTime.now(c.GM),90);
  assert.equal(c.GM._campaignId,witness.campaign);assert.equal(c.GM._timelineId,witness.timeline);
  assert.equal(c.GM.playerCharacterId,'char_jianyan1_01');
  assert.equal(fresh.factories(),0);assert.equal(fresh.asks(),0);
  assert.deepEqual(plain(await pair()),plain(before),'continuing the archive itself must not alter the saved originals');
  const sheets=[],port={isWorld:()=>B.isWorld(),request:()=>B.request(),advance:async(...args)=>({...await B.run(...args),sameView:true})};
  const openTurn=load(c,'ui/screens/referee-rehearsal.js',{h,replaceChildren:(n,...kids)=>n.replaceChildren(...kids),juan(opts){
    const j={opts,why:null,get closing(){return !!j.why;},close(why){if(j.why)return;j.why=why;opts.onClosing?.(why);}};
    sheets.push(j);return j;
  }});
  const game={refereeTrial:port,on:()=>noop};
  assert(openTurn(game));assert.equal(fresh.asks(),0);
  sheets.at(-1).close('dismiss');assert(openTurn(game));
  fresh.hook(fixedAnswer({}));
  const turn=sheets.at(-1);
  await turn.opts.actions.find(a=>a.label==='确认预演本回合').onclick({close:why=>turn.close(why)});
  assert.equal(sheets.at(-1).opts.title,'预演回报');
  assert.match(text(sheets.at(-1).opts.content),/已按原回执核对/,fresh.errors.join('\n'));
  const next=officialRound(...await pair(),{turn:4,fromDay:90,council:SONG_CHOICE});
  assert.equal(next.day,120);assert.equal(c.GM.turn,5);assert.notEqual(next.writeId,witness.writeId);
  assert.equal(next.receipt,witness.receipt);assert.equal(next.campaign,witness.campaign);
  assert.equal(next.timeline,witness.timeline);assert.equal(old.asks(),oldRequests);
  assert.equal(fresh.factories(),1);assert(fresh.asks()>0);assert.equal(fresh.online(),0);
}
async function opening(which,abort=false,changeAtStage=null,oldLayout=false,officialDriver=false){
  const source=official(),{c,game:g,db,B,...w}=await enter({scenarioId:sid,actorId:'char_jianyan1_01',actorName:'赵构',archiveDigest:officialDriver});
  c.load('tm-history-events.js');
  c.load('tm-tianji.js');
  c.load('tm-player-core.js');
  c.load('tm-qiju-ledger.js');
  c.load('tm-office-panel.js');
  c.P.time.year=1127;c.P.time.startMonth=8;
  let popup=0,ordinary=0;
  c.openGenericModal=()=>{popup++;};c._eventAdjudicationOn=()=>false;
  c._chooseIssueOption=()=>{ordinary++;return {ok:true};};
  g.rigidHistoryEvents=[plain(source)];g.biannianItems=[];g.culturalWorks=[];
  g.vars={'主战派士气':{id:'var_party_morale_zhanghan',value:98},'金军威胁等级':{id:'var_jin_threat_level',value:10},'民心':{id:'var_morale',value:50}};
  g._tianjiEnabled=true;c.TMTianji.build(g);
  w.hook((conversation,option)=>{
    if(option.id==='referee-chronicle')assert.doesNotMatch(JSON.stringify(conversation),/原选择回执|纳宗泽议/);
  });
  const update=c._endTurn_updateSystems;
  if(officialDriver)c.load('tm-sim-time.js');
  c._endTurn_updateSystems=async(...args)=>{
    const time=c.TM.SimTime,interval=officialDriver&&time.prepare(c.GM);
    c.processBiannian();await update(...args);
    if(officialDriver)assert(time.commit(c.GM,interval).ok);
    c.checkHistoryEvents();c.TMTianji.update(c.GM);
  };
  const settle=async()=>assert.equal((await B.run(B.request().ticket)).state,'committed',w.errors.join('\n'));
  const book=()=>c.readRefereeSongCouncil?.();
  const actual=world=>Object.fromEntries(Object.entries(world.vars).map(([k,v])=>[k,v.value]));
  const start=actual(g);
  await settle();assert.equal(g.turn,2);assert(!book());assert(!g.triggeredHistoryEvents?.[id]);
  if(which===0&&!changeAtStage){
    g.triggeredHistoryEvents[id]={turn:3};
    assert.equal(B.request().ready,true,'a future trigger cannot block the earlier turn');
    delete g.triggeredHistoryEvents[id];
  }
  if(abort){
    const backend=[...w.worldBooks.backings.values()][0];backend.options.holdWrites=true;
    const pending=()=>backend.transactions.find(n=>n.mode==='readwrite'&&!n.finished&&!n.aborted);
    const next=async()=>{
      const deadline=Date.now()+4000;
      while(!pending()&&Date.now()<deadline)await new Promise(r=>setImmediate(r));
      assert(pending());return pending();
    };
    const run=B.run(B.request().ticket);
    (await next()).complete();const pair=await next();
    assert(g.triggeredHistoryEvents[id].refereeCouncil);assert(!book());pair.abort();
    assert.equal((await run).state,'rolled-back');
    assert(!g.triggeredHistoryEvents?.[id]&&!book());assert.deepEqual(actual(g),start);
    for(const key of ['autosave','slot_0'])assert(!(await db.api.load(key)).gameState.GM.triggeredHistoryEvents?.[id]);
    return;
  }
  const oldTurnOffer=B.request().ticket;
  await settle();assert.equal(g.turn,3);
  const waiting=B.request(),asked=w.asks(),factories=w.factories();
  assert.equal(waiting.ready,false);
  assert.equal(waiting.originalCouncil,'awaiting-choice');
  assert.equal(waiting.ticket,undefined);
  assert.match(waiting.reason,/先在「政」亲选/);
  assert.equal((await B.run(oldTurnOffer)).state,'blocked');
  assert.equal((await B.run({})).state,'blocked');
  assert.equal(w.asks(),asked);assert.equal(w.factories(),factories);
  assert.equal(g.turn,3);
  assert.equal(popup,0,'original due choice must not open a legacy dialog during settlement');
  assert(book()?.token);assert.deepEqual(actual(g),start);
  assert(!g.currentIssues.some(x=>x.id==='hist_'+id));
  assert(!g._gaiming.happened.includes(id)&&!g._gaiming.averted.includes(id));
  assert.match(g.currentIssues.find(x=>x.id==='iss_tianji').description,/原议临案/);
  const before=(await db.api.load('slot_0')).gameState.GM;
  assert(before.triggeredHistoryEvents[id]?.refereeCouncil&&!before.triggeredHistoryEvents[id].refereeCouncil.decision);
  assert.deepEqual(actual(before),start);
  if(officialDriver){
    const pair=()=>Promise.all(['slot_0','autosave'].map(k=>db.api.load(k)));
    const priorDay=officialRound(...await pair(),{turn:2,fromDay:30,council:SONG_CHOICE}).day;
    assert.equal(priorDay,60);
    chooseSongCouncil(c,B);
    assert.equal(w.asks(),asked);assert.equal(w.factories(),factories);
    const previous=await pair();
    assert(!previous[0].gameState.GM.triggeredHistoryEvents[id].refereeCouncil.decision);
    assert(!previous[1].gameState.GM.triggeredHistoryEvents[id].refereeCouncil.decision);
    const fixtureAnswer=fixedAnswer({council:SONG_CHOICE});
    w.hook(fixtureAnswer);
    await settle();
    const next=await pair();
    const witness=officialRound(...next,{turn:3,fromDay:priorDay,council:SONG_CHOICE});
    assert.equal(witness.day,90);
    assert.notEqual(witness.writeId,previous[0].refereeWriteId);
    const corrupt=plain(next[1]);corrupt.gameState.GM.triggeredHistoryEvents[id].refereeCouncil.decision.index=1;
    assert.throws(()=>officialRound(next[0],corrupt,{turn:3,fromDay:60,council:SONG_CHOICE}),/original private choice/);
    assert.equal(w.online(),0);
    await reopenThroughOriginalControls(w,next,witness);
    return;
  }
  if(which===0&&!changeAtStage){
    const node=g.triggeredHistoryEvents[id],original=node.refereeCouncil;
    const slots=['slot_0','autosave','pre_endturn'];
    const prior=await Promise.all(slots.map(k=>db.api.load(k)));
    const asksBefore=w.asks(),factoriesBefore=w.factories();
    for(const wobbly of [undefined,null,{},false]){
      if(wobbly===undefined)delete node.refereeCouncil;
      else node.refereeCouncil=wobbly;
      assert.equal(g.triggeredHistoryEvents[id],node,'the actual activation is still on file');
      assert.equal(book(),null,'the Politics page cannot revive a missing original');
      const offer=B.request(),res=await B.run(offer.ticket);
      assert.deepEqual(plain({ready:offer.ready,gate:offer.originalCouncil,ticket:!!offer.ticket,result:res.state}),
        {ready:false,gate:'unverified',ticket:false,result:'blocked'});
      assert.equal(g.turn,3);
    }
    assert.equal(w.asks(),asksBefore);assert.equal(w.factories(),factoriesBefore);
    assert.deepEqual(plain(await Promise.all(slots.map(k=>db.api.load(k)))),plain(prior));
    delete g.triggeredHistoryEvents[id];
    g.triggeredHistoryEvents.unrelated={turn:3};
    assert.equal(B.request().ready,true,'the expected date and a different due event do not make this original due');
    delete g.triggeredHistoryEvents.unrelated;
    const savedConf=c.P.conf;
    c.P.conf={...savedConf,gameMode:'yanyi',rigidHistEventsOff:true};
    c.checkHistoryEvents();
    assert.equal(g.triggeredHistoryEvents[id],undefined,'the real disabled event producer does not file a trigger');
    assert.equal(B.request().ready,true);
    g.triggeredHistoryEvents[id]=node;
    assert.equal(B.request().ready,true,'explicitly disabled rigid history does not block on an old disabled node');
    c.P.conf={...c.P.conf,gameMode:'strict_hist'};
    assert.equal(B.request().originalCouncil,'unverified','strict historical mode still honors an already filed original');
    c.P.conf=savedConf;
    c.__newui={game:{perspective:()=>({previewing:true})}};
    assert.equal(c.refereeSongCouncilGate(g),null,'the proof gate is not shown to a borrowed viewpoint');
    delete c.__newui;
    node.refereeCouncil=original;
    assert.equal(B.request().originalCouncil,'awaiting-choice');
  }
  assert.equal(c.applyEventBranch(id,which).ok,false);
  const old=book();g.rigidHistoryEvents[0].branches[0].description+='另案';
  assert.equal(book(),null);assert.equal(c.chooseRefereeSongCouncil(old.token,which).ok,false);
  assert.equal(B.request().originalCouncil,'unverified');
  g.rigidHistoryEvents[0]=plain(source);
  assert.equal(B.request().originalCouncil,'awaiting-choice');
  const sheets=[];
  const screen=load(c,'ui/screens/issues.js',{h,num:x=>x,bus:{emit:noop},
    replaceChildren:(n,...kids)=>n.replaceChildren(...kids),juan(opts){
      let resolve;const sheet={opts,closed:new Promise(r=>{resolve=r;}),reason:'',get closing(){return !!this.reason;},
        close(r){if(!this.closing){this.reason=r;opts.onClosing?.(r);resolve(r);}}};
      sheets.push(sheet);return sheet;
    }})({
    game:{refereeTrial:{historyCouncil:book,chooseCouncil:(t,i)=>c.chooseRefereeSongCouncil(t,i)},select:{issueList:()=>[]},
      act:{issue:()=>c._chooseIssueOption()},on:()=>noop},profile:()=>({issues:{title:'御案时政',empty:'无事'}})
  });
  function open(){
    const shelf=screen.open(),card=pick(shelf.opts.content,n=>n.tag?.startsWith('button.iss-card'));
    assert(card);card.props.onclick();return sheets.at(-1);
  }
  const detail=open();
  const choose=pick(detail.opts.content,n=>n.tag==='button.iss-choice'&&text(n).startsWith(source.branches[which].name));
  assert(choose,'real 政 shows all official choices');
  const k=Object.keys(source.branches[which].impact).at(-1),saved=g.vars[k];delete g.vars[k];
  const incomplete=plain(g.vars);choose.props.onclick();assert.deepEqual(plain(g.vars),incomplete);assert(!detail.closing);g.vars[k]=saved;
  choose.props.onclick();assert(detail.closing);choose.props.onclick();
  const expected=Object.fromEntries(Object.keys(start).map(k=>[k,Math.min(100,Math.max(0,start[k]+(source.branches[which].impact[k]||0)))]));
  const read=world=>{
    assert.deepEqual(actual(world),expected);
    const saved=world.triggeredHistoryEvents[id].refereeCouncil,r=saved.decision;
    assert.equal(r.index,which);assert.equal(r.choice,source.branches[which].name);assert.equal(r.turn,3);
    assert.equal(saved.receiptSchema,1);assert.equal(saved.receipt.ref,id);assert.equal(saved.receipt.turn,3);
    assert.equal(world.biannianItems.filter(x=>x.ref===id).length,0);
  };
  read(g);assert.equal(popup+ordinary,0);assert(!pick(open().opts.content,n=>n.tag==='button.iss-choice'));
  assert.equal(B.request().ready,true);
  const slotCheck=B.request().ticket, checkShelf=db.api.isolationShelf;
  const fired=g.triggeredHistoryEvents[id],sign=fired.refereeCouncil;
  db.api.isolationShelf=async(...args)=>{
    const valid=await checkShelf(...args);
    if(which===0)delete fired.refereeCouncil;
    else g.rigidHistoryEvents[0].audience='other';
    return valid;
  };
  assert.equal((await B.run(slotCheck)).state,'blocked','an original lost or changed during native storage readiness revokes the turn offer');
  db.api.isolationShelf=checkShelf;
  fired.refereeCouncil=sign;
  delete g.rigidHistoryEvents[0].audience;
  assert.equal(w.asks(),asked);assert.equal(w.factories(),factories);
  assert.equal(g.turn,3);assert.equal((await db.api.load('slot_0')).gameState.GM.triggeredHistoryEvents[id].refereeCouncil.decision,undefined);
  assert.equal(B.request().ready,true);
  assert.match(text(sheets.at(-1).opts.content),/原选择回执/);
  const bookProof=c.readRefereeSongCouncilProof(g);
  assert.match(bookProof.text,/本人原议回执.*当时实账/);
  const trigger=g.triggeredHistoryEvents[id].refereeCouncil;
  const entry=trigger.receipt;
  for(const [obj,key,value] of [[g.rigidHistoryEvents[0],'visibility','private'],[entry,'hidden',true],[trigger,'audience','other'],
    [trigger.decision.effects[0],'screened',true],[trigger,'timeline','wrong-timeline']]){
    const saved=obj[key];obj[key]=value;assert.equal(c.readRefereeSongCouncilProof(g),null,key);
    if(saved===undefined)delete obj[key];else obj[key]=saved;
  }
  g.biannianItems.push(plain(entry));
  assert.equal(c.readRefereeSongCouncilProof(g),null);g.biannianItems.pop();
  const signature=trigger.decision;
  delete trigger.decision;
  assert.equal(B.request().originalCouncil,'unverified','a missing choice with an issued receipt is not a chance to choose again');
  assert.equal(book(),null);assert.equal(c.chooseRefereeSongCouncil(old.token,which).ok,false);
  trigger.decision=signature;
  delete trigger.receipt;
  assert.equal(B.request().originalCouncil,'unverified','a missing sealed receipt cannot satisfy the signed turn');
  assert.equal(c.readRefereeSongCouncilProof(g),null);
  trigger.receipt=entry;
  if(oldLayout){
    // The genuine earlier storage shape of the same choice: active journal
    // row, no receipt copy. Drive production settlement to test migration.
    delete trigger.receipt;delete trigger.receiptSchema;
    g.biannianItems.push(entry);
    assert.equal(c.readRefereeSongCouncilProof(g).proof,bookProof.proof);
  }
  const fixed=scripted(c,{});
  let serial=0,steps,done=false;
  w.hook((conv,opt)=>{
    if(opt.id==='referee-chronicle'){
      assert.deepEqual(JSON.parse(conv.messages[0].text).rows,[]);
      assert(!JSON.stringify(conv).includes(source.branches[which].name));
      return fixed.judge(conv,opt);
    }
    if(!steps){
      const opening=conv.messages[0].text;
      const royal=opening.match(/^- (p\/\S+?\/royalNotice\/\S+)「本人已签原议待核」/m)?.[1];
      assert(royal,opening);
      assert(!opening.includes(source.branches[which].name));
      const faces=[...opening.matchAll(/^- (p\/\S+?\/facet\/\S+)「/gm)].map(m=>m[1]);
      const settled={matter:royal,account:'已核本人原议，不重作决定。'};
      steps=[
        ['closeMatter',settled,true],['inspectMatter',{matter:royal},false],
        ['closeMatter',{...settled,account:'改选他项，另增三项款'},true],
        ['closeMatter',settled,false],
        ...faces.map(matter=>['closeMatter',{matter,account:'本期无事，因未见其他新成实账'},false])];
    }else{
      const last=conv.messages.at(-1).results[0];
      const prev=plan[serial-1];
      assert.equal(last.isError,prev?.[2],last.content);
      if(last.name==='inspectMatter'){
        assert(last.content.includes(bookProof.text));
        assert(!last.content.includes(source.branches[(which+1)%3].name));
      }
    }
    if(!plan)plan=steps.slice();
    if(!steps.length){done=true;return {ok:true,text:'收工。',assistant:{role:'assistant',text:'收工。'},stop:'end_turn'};}
    const [name,input]=steps.shift();
    return {ok:true,text:'',assistant:{role:'assistant',text:'',toolCalls:[{name,input,id:'royal-'+(++serial)}]},stop:'tool_use'};
  });
  let plan;
  const priorAsk=w.asks();
  const result=await B.run(B.request().ticket,{onCaseProgress:()=>assert.fail('private royal decision entered public progress'),
    onProgress:stage=>{if(stage===changeAtStage)entry.content+='改原收据';}});
  assert.equal(done,changeAtStage!=='judge',w.errors.join('\n'));
  assert.equal(result.state,changeAtStage?'rolled-back':'committed',w.errors.join('\n'));
  if(changeAtStage){
    if(changeAtStage==='judge')assert.equal(w.asks(),priorAsk,'revoked source must not reach the fixed or network transport');

    read(c.GM); // the prior player action is not a repeatable referee tool
    assert(!((await db.api.load('slot_0')).gameState.GM.triggeredHistoryEvents[id].refereeCouncil.decision));
    return;
  }
  for(const key of ['autosave','slot_0']){
    const saved=(await db.api.load(key)).gameState.GM;
    read(saved);assert(!JSON.stringify(saved.shijiHistory).includes(source.branches[which].name));
    assert(!JSON.stringify(saved._aiMemory||[]).includes(source.branches[which].name));
  }
  if(which===1){
    assert.equal(g.turn,4);
    const label=source.name+'：'+source.branches[which].name;
    const ordinary='普通州县工事';
    g.biannianItems.push({turn:3,type:'project',title:ordinary,content:'已验交'});
    w.hook(scripted(c,{}).judge);
    await settle();
    assert.equal(g.turn,5);
    assert.equal(g.biannianItems.filter(x=>x.ref===id).length,0);
    assert(g._chronicle.some(x=>x.title===ordinary+'（已毕）'&&x.content==='已验交'));
    assert(g.evtLog.some(x=>x.type==='完成'&&x.text===ordinary));
    const failures=[];
    if(g.evtLog.some(x=>x.text?.includes(label)))failures.push('restricted label reached evtLog');
    if(g._chronicle.some(x=>x.title?.includes(label)||x.content?.includes(entry.content)))failures.push('restricted evidence reached ordinary history');
    if(!B.request().ready)failures.push('turn 5 now blocked: '+B.request().reason);
    assert.deepEqual(failures,[]);
    read(g);assert(book()?.receipt&&!book().token);
    delete trigger.receipt;
    assert.equal(B.request().originalCouncil,'unverified','loss of a known durable receipt is not an age-out');
    assert.equal(book(),null);
    trigger.receipt=entry;
    const onBook=trigger.decision;
    delete trigger.decision;
    assert.equal(B.request().originalCouncil,'unverified','late missing choice never reopens the original');
    assert.equal(book(),null);assert.equal(c.chooseRefereeSongCouncil(old.token,which).ok,false);
    trigger.decision=onBook;
    w.hook(scripted(c,{}).judge);
    await settle();
    assert.equal(g.turn,6);
    if(oldLayout){
      const legacyOrdinary={title:label+'（已毕）',content:entry.content,turn:3,category:'history_event'};
      const legacyNotice={type:'完成',text:label,turn:4};
      c.TM.Chronicle.record(legacyOrdinary);
      g.evtLog.push(legacyNotice);
      delete trigger.receiptSchema;delete trigger.receipt;
      assert.equal(B.request().ready,true,'an already-aged legacy original must not freeze the next turn');
      assert.equal(c.readRefereeSongCouncilProof(g),null);
      assert.equal(book(),null,'an unlinked history projection is not a private original receipt');
      c.retainRefereeSongCouncilReceipt(g);
      assert(g._chronicle.includes(legacyOrdinary)&&g.evtLog.includes(legacyNotice),'do not rewrite older ordinary history without an original link');
      // This branch only probes in-memory loading compatibility. The
      // authoritative fixture slots remain the clean settlement above.
      trigger.receipt=entry;trigger.receiptSchema=1;
    }
    for(const key of ['autosave','slot_0']){
      const state=(await db.api.load(key)).gameState.GM;
      read(state);
      assert(!state._chronicle.some(x=>x.title?.includes(label)||x.content?.includes(entry.content)));
      assert(!state.evtLog.some(x=>x.text?.includes(label)));
    }
  }
  const asks=w.asks();
  restoreFixture(c);c.closeSaveManager=noop;
  let slot=0;
  if(oldLayout){
    // A genuine original stored by the earlier schema is also normalized
    // on ordinary slot hydration, before it enters the public chronology UI.
    const oldSave=plain((await db.api.load('slot_0')).gameState);
    const oldRecord=oldSave.GM.triggeredHistoryEvents[id].refereeCouncil;
    oldSave.GM.biannianItems.push(oldRecord.receipt);
    delete oldRecord.receipt;delete oldRecord.receiptSchema;
    slot=4;
    assert.equal(await db.api.save('slot_'+slot,oldSave,{turn:oldSave.GM.turn,type:'manual'}),true);
  }
  assert(await c.SaveManager.loadFromSlot(slot),[...w.notices,...w.errors].join('\n'));
  read(c.GM);assert(book()?.receipt&&!book().token);
  assert(!pick(open().opts.content,n=>n.tag==='button.iss-choice'));assert.equal(w.asks(),asks);assert.equal(w.online(),0);
  assert.equal(c.chooseRefereeSongCouncil(old.token,which).ok,false);
  c.GM.turn=3;
  assert.equal(c.refereeSongCouncilGate(c.GM),null,'a loaded read-only world has no live isolation grant');
  delete c.GM.triggeredHistoryEvents[id];c.checkHistoryEvents();
  assert.equal(popup,1,'without a live trial, original history still uses the old presenter');
}
async function toggleFlow(failure=null){
  const {c,game:g,B,db,...w}=await enter({scenarioId:sid,actorId:'char_jianyan1_01',actorName:'赵构'});
  for(const name of ['tm-history-events.js','tm-player-core.js','tm-qiju-ledger.js','tm-office-panel.js','tm-tianji.js'])c.load(name);
  c.load('tm-player-settings.js');
  const src=file=>fs.readFileSync(path.join(__dirname,'..',file),'utf8');
  const adapter=src('ui/adapter/config.js').replace(/^import .*$/gm,'').replace(/^export /gm,'');
  const settings=vm.runInContext('(function(){'+adapter+'\nreturn {setToggle,setInference};})()',c);
  const legacy=c._togglePConf;
  const patches=src('tm-patches.js');
  const fallback=patches.slice(patches.indexOf("if (typeof _togglePConf === 'undefined')"),patches.indexOf('function _settingsEsc('));
  let preferenceWrites=0;
  c.saveP=()=>{preferenceWrites++;return true;}; // paired storage below is real; count attempted separate preference saves.
  const switchHistory=off=>legacy('rigidHistEventsOff',off);
  const source=official();
  c.P.time.year=1127;c.P.time.startMonth=8;c.P.conf.gameMode='yanyi';switchHistory(false);
  g.rigidHistoryEvents=[source];g.biannianItems=[];g.culturalWorks=[];
  g.vars={'主战派士气':{id:'var_party_morale_zhanghan',value:98},'金军威胁等级':{id:'var_jin_threat_level',value:10},'民心':{id:'var_morale',value:50}};
  g._tianjiEnabled=true;c.TMTianji.build(g);
  const forecast=world=>world.currentIssues.find(x=>x.id==='iss_tianji').description;
  const update=c._endTurn_updateSystems;
  c._endTurn_updateSystems=async(...args)=>{c.processBiannian();await update(...args);c.checkHistoryEvents();c.TMTianji.update(c.GM);};
  const mock=()=>{
    const script=scripted(c,{});
    w.hook((conversation,opts)=>{
      assert.doesNotMatch(JSON.stringify(conversation),/rigid-history-off|本人原议回执|纳宗泽议/);
      return script.judge(conversation,opts);
    });
  };
  const play=async()=>{
    mock();
    const result=await B.run(B.request().ticket);
    assert.equal(result.state,'committed',w.errors.join('\n'));
  };
  const original=world=>world.triggeredHistoryEvents[id].refereeCouncil;
  const vars=plain(g.vars);
  const pairs=['autosave','slot_0'];
  const backing=[...w.worldBooks.backings.values()][0];
  const nextWrite=async()=>{
    const pending=()=>backing.transactions.find(t=>t.mode==='readwrite'&&!t.finished&&!t.aborted);
    const end=Date.now()+4000;
    while(!pending()&&Date.now()<end)await new Promise(r=>setImmediate(r));
    assert(pending());return pending();
  };
  const queuedPair=async()=>{
    (await nextWrite()).complete(); // real pre_endturn point
    const write=await nextWrite();
    assert.deepEqual(write.staged.filter(row=>row.store==='saves').map(row=>row.key).sort(),pairs.slice().sort());
    return write;
  };
  if(failure==='write-race'){
    backing.options.holdWrites=true;mock();
    const playing=B.run(B.request().ticket),write=await queuedPair();
    const before=preferenceWrites;
    switchHistory(true);assert.equal(c.P.conf.rigidHistEventsOff,true,'ordinary turns do not lock the history toggle');
    switchHistory(false);assert.equal(preferenceWrites,before+2);
    backing.options.holdWrites=false;write.complete();
    assert.equal((await playing).state,'committed',w.errors.join('\n'));
  }else await play();
  await play();
  assert.equal(g.turn,3);assert.equal(B.request().originalCouncil,'awaiting-choice');
  assert(c.readRefereeSongCouncil()?.token);assert.match(forecast(g),/原议临案/);
  const oldSaved=await Promise.all(pairs.map(k=>db.api.load(k)));
  switchHistory(true);
  const oldTurn=B.request().ticket;assert(oldTurn);assert.equal(original(g).skipped,undefined);
  switchHistory(false);
  assert.equal(B.request().originalCouncil,'awaiting-choice');
  assert.equal((await B.run(oldTurn)).state,'blocked','changing only the switch is reversible, not an accepted skip');
  assert.equal(original(g).skipped,undefined);
  assert.deepEqual(plain(await Promise.all(pairs.map(k=>db.api.load(k)))),plain(oldSaved));
  switchHistory(true);
  if(failure==='corrupt'){
    delete original(g).proof;
    await play();
    assert.equal(g.turn,4);
    for(const key of pairs)assert.equal(original((await db.api.load(key)).gameState.GM).skipped,undefined);
    switchHistory(false);
    assert.equal(B.request().originalCouncil,'unverified','an off round cannot promote a broken original into a valid skip');
    assert(!c.readRefereeSongCouncil()?.token);assert.deepEqual(plain(g.vars),vars);
    return;
  }
  let failedTicket;
  if(['save','write-race','late-commit','late-abort'].includes(failure)){
    const late=failure.startsWith('late-');
    backing.options.holdWrites=true;backing.options.abortThrows=late;mock();
    const ticket=B.request().ticket,playing=B.run(ticket),write=await queuedPair();
    assert.equal(g.turn,4);assert(original(g).skipped,'private mark is only staged before paired commit');
    assert.equal(c._tmSongCouncilCommittedSkip(g,c._tmSongCouncilSkipOrigin(g)),false);
    assert.equal(B.request().ready,false,'a pending mark cannot grant a retry');
    const blocked=()=>{
      const before=preferenceWrites;
      switchHistory(false);
      assert.equal(c.P.conf.rigidHistEventsOff,true,'the original settings handler cannot alter a queued skip');
      assert.equal(settings.setToggle('rigidHistEventsOff',false),false,'new settings uses the same guarded write');
      assert.equal(settings.setInference('gameMode','strict_hist'),false,'mode changes affect the same rule');
      assert.equal(c.P.conf.gameMode,'yanyi');
      c._togglePConf=undefined;
      try{
        vm.runInContext(fallback,c,{filename:'tm-patches.js'});
        assert.equal(c._togglePConf('rigidHistEventsOff',false),false,'classic fallback is guarded as well');
      }finally{c._togglePConf=legacy;}
      assert.equal(preferenceWrites,before,'no locked action starts separate preference persistence');
      assert.match(w.notices.at(-1),/存档/);
    };
    blocked();
    const before=preferenceWrites;
    settings.setInference('style','史书体');
    assert.equal(c.P.conf.style,'史书体');assert.equal(preferenceWrites,before+1,'unrelated settings are not locked');
    let result;
    if(late){
      assert.equal(db.fire(60000),1);assert.equal(db.fire(5000),1);
      assert.equal((await playing).state,'unconfirmed',w.errors.join('\n'));
      blocked();
      backing.options.abortThrows=false;
      if(failure==='late-abort')write.abort();else write.complete();
      await tick();await c.TM.Endturn.SaveReconcile.check();
      const recovered=c.TM.Endturn.SaveReconcile.status();
      assert.equal(recovered.state,failure==='late-abort'?'aborted':'committed',w.errors.join('\n'));
      result=recovered.state==='aborted'?'rolled-back':'committed';
    }else{
      if(failure==='save')write.abort();else write.complete();
      result=(await playing).state;
    }
    backing.options.holdWrites=false;
    if(failure==='save'||failure==='late-abort'){
      assert.equal(result,'rolled-back',w.errors.join('\n'));
      failedTicket=ticket;
    }else assert.equal(result,'committed',w.errors.join('\n'));
  }else if(failure==='switch-race'){
    mock();const ticket=B.request().ticket;
    const result=await B.run(ticket,{onProgress:stage=>{if(stage==='settling')switchHistory(false);}});
    assert.equal(result.state,'rolled-back',w.errors.join('\n'));
    failedTicket=ticket;
  }else await play();
  if(failedTicket){
    assert.equal(g.turn,3);
    assert.equal(original(g).skipped,undefined,'native rollback discards any skip evidence');
    assert.match(forecast(g),/原议临案/);
    assert.deepEqual(plain(g.vars),vars);
    assert.deepEqual(plain(await Promise.all(pairs.map(k=>db.api.load(k)))),plain(oldSaved));
    settings.setInference('gameMode','strict_hist');
    assert.equal(c.P.conf.gameMode,'strict_hist','mode can be changed after failure');
    settings.setInference('gameMode','yanyi');
    switchHistory(false);
    assert.equal(c.P.conf.rigidHistEventsOff,false,'the original checkbox unlocks after failure');
    assert.equal((await B.run(failedTicket)).state,'blocked','a rolled-back turn must not reuse its original ticket');
    return;
  }
  assert.equal(g.turn,4);
  const [left,right]=await Promise.all(pairs.map(k=>db.api.load(k)));
  for(const rec of [left,right]){
    const gm=rec.gameState.GM,r=original(gm);
    assert.equal(gm.turn,4);assert.equal(rec.gameState.P.conf.rigidHistEventsOff,true);
    assert.deepEqual(plain(r.skipped),{schema:1,reason:'rigid-history-off',event:id,turn:3,transaction:original(g).skipped.transaction,
      campaign:gm._campaignId,timeline:gm._timelineId,actor:r.actor,side:r.side});
    assert.equal(r.decision,undefined);assert.equal(r.receipt,undefined);
    assert.deepEqual(plain(gm.vars),vars);
    assert(!JSON.stringify([gm.evtLog,gm.biannianItems,gm._chronicle,gm.shijiHistory,gm._aiMemory]).includes('rigid-history-off'));
    assert.doesNotMatch(forecast(gm),/原议临案|车驾南幸/);
    assert(!gm._gaiming.happened.includes(id)&&!gm._gaiming.averted.includes(id));
  }
  switchHistory(false);
  assert.equal(c.P.conf.rigidHistEventsOff,false,'the original checkbox unlocks after commit');
  assert.equal(B.request().ready,true,'turn 4 cannot freeze after intentionally skipping the due turn');
  assert.doesNotMatch(c.TMTianji.aiContextLine(g),/车驾南幸|已改命/);
  assert(!c.readRefereeSongCouncil()?.token,'no option becomes available again');
  const mark=original(g).skipped;
  original(g).skipped={...mark,event:'unrelated'};
  assert.equal(B.request().originalCouncil,'unverified','another event’s receipt grants nothing');
  original(g).skipped=mark;
  if(failure!=='reload'){
    await play();
    assert.equal(g.turn,5);
    assert.deepEqual(plain(g.vars),vars);
    return;
  }
  // Reopen the actual T4 canonical slot. It intentionally stays read-only;
  // the separate live run above is how we verify the real T4-to-T5 entry.
  switchHistory(true);
  restoreFixture(c);c.closeSaveManager=noop;
  assert(await c.SaveManager.loadFromSlot(0),[...w.notices,...w.errors].join('\n'));
  switchHistory(false);
  const copy=c.GM,receipt=original(copy).skipped;
  assert.equal(copy.turn,4);assert.deepEqual(plain(receipt),plain(mark));assert.deepEqual(plain(copy.vars),vars);
  assert.equal(c._tmSongCouncilCommittedSkip(copy,c._tmSongCouncilSkipOrigin(copy)),true);
  assert.doesNotMatch(forecast(copy),/原议临案|车驾南幸/);
  assert(!c.readRefereeSongCouncil()?.token);assert.equal(B.ownsView(copy,c.P),false);assert.equal(w.online(),0);
}
(async()=>{
  if(process.argv.includes('--official-driver')){await opening(2,false,null,false,true);console.log('PASS original Song council, actual archive confirmation, and one further explicit turn on a freshly reopened original');return;}
  await toggleFlow("write-race");
  await toggleFlow("save");
  await toggleFlow("late-commit");
  await toggleFlow("late-abort");
  await toggleFlow("switch-race");
  await toggleFlow("corrupt");
  await toggleFlow();
  await toggleFlow("reload");
  await opening(2,false,null,false,true);
  for(const i of [0,1,2])await opening(i);
  await opening(1,false,null,true);
  await opening(1,true);
  await opening(0,false,"settling");
  await opening(2,false,"judge");
  console.log('PASS Shaosong: only a committed Romance skip retires the private original, not switching or failed storage; choice, archives, and reload survive rounds 3–5.');
})().catch(e=>{console.error(e);process.exitCode=1;});
