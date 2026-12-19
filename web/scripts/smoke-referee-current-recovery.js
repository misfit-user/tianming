'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {enter}=require('./lib-referee-rehearsal-storage');
const {setup,issue,installJudge}=require('./smoke-referee-exam-quota-turn');
const {restoreFixture}=require('./smoke-referee-portable-memos');
const {actualArchiveScreen,wait}=require('./lib-referee-archive-screen');
const sid='sc-tang840-840',keys=['autosave','slot_0'],pair=w=>Promise.all(keys.map(k=>w.db.api.load(k)));
const plain=x=>JSON.parse(JSON.stringify(x)),view=resume=>({resume,current:()=>true,watch(){}});
const outside={text:JSON.stringify({name:'普通外卷',gameState:{GM:{turn:7,_campaignId:'foreign-ordinary',_timelineId:'tml_foreign'},P:{}}})};
function fileReader(c){
  c.FileReader=class {
    readAsText(file){
      const done=()=>this.onload({target:{result:file.text}});
      if(file.wait)file.wait(done);else queueMicrotask(done);
    }
  };
}
function nativeAdapter(c){
  const src=fs.readFileSync(path.join(__dirname,'../ui/adapter/game.js'),'utf8');
  const start=src.indexOf('const saveMeta ='),end=src.indexOf('// ---------- 动作 ----------',start);
  return vm.runInContext('(()=>{const w=window,desktop=()=>false,boot=async()=>w._fixtureSaveBoot?.(),rehearse=()=>w.TM.Referee.Rehearsal;'+src.slice(start,end)+';return saves;})()',c);
}
async function oldDocument(){
  const w=await setup({archiveDigest:true});w.game.culturalWorks=[];
  const first=w.id,{B,db}=w;
  installJudge(w);
  assert.equal((await B.run(B.request().ticket)).state,'committed',w.errors.join('\n'));
  assert.equal(w.c.P.keju.quotaPerExam,370);
  const before=await pair(w);
  issue(w,370,410);
  let called,late;
  const started=new Promise(r=>called=r),waiting=new Promise(r=>late=r);
  w.hook(()=>{called();return waiting;});
  const token=B.request().ticket,pending=B.run(token);
  await started;
  const now=await db.api.load('pre_endturn');
  assert.equal(now.refereeNextArchive.priorChecksum,before[0].refereeArchive.checksum);
  assert.equal(now.refereeNextArchive.snapshotId,now.snapshotId);
  assert.equal(now.gameState.GM.turn,2);
  assert.equal(now.gameState.P.keju.quotaPerExam,370);
  assert(now.gameState.GM.edicts.some(e=>e.id===w.id),'the true player order exists only on the current checkpoint');
  assert(before.every(x=>x.gameState.GM.edicts.every(e=>e.id!==w.id)));
  assert(B.stop(token));
  const stopped=await pending;
  assert(stopped.stopped&&stopped.recheckToken);
  late({ok:true,text:'旧答复不再使用',stop:'end_turn'});
  assert.deepEqual(plain(await pair(w)),plain(before));
  return {w,first,stopped,before};
}
async function prepareFresh(w){
  const fresh=await enter({worldBooks:w.worldBooks,freshMenu:true}),{c}=fresh;
  restoreFixture(c);
  for(const f of ['tm-qiju-ledger.js','tm-edict-outcomes.js','tm-referee-write-civic.js','tm-hongyan-edict-ui.js'])c.load(f);
  const node=c._$;c._$=id=>({...node(id),value:''});
  return fresh;
}
async function readLatest(fresh,w){
  const {B,c}=fresh,loader=nativeAdapter(c);
  assert.equal(B.canReopenArchive('next'),false);
  assert.equal((await B.stageNextArchive(sid,fresh.factory)).ok,true);
  assert.equal(B.request().ready,false);
  assert.equal(fresh.factories(),0);
  assert.equal(B.canReopenArchive('initial'),false);
  assert.equal(B.canReopenArchive(),false);
  assert.equal(await loader.load('pre',view('next')),true,fresh.errors.join('\n'));
  assert.equal(c.GM.turn,2);
  assert.equal(c.P.keju.quotaPerExam,370);
  assert(c.GM.edicts.some(e=>e.id===w.id));
  assert.equal(fresh.asks(),0);assert.equal(fresh.factories(),0);
  return fresh;
}
async function resumed(){
  const {w,first,before}=await oldDocument();
  const historic=await prepareFresh(w);
  assert.equal((await historic.B.stageArchive(sid,historic.factory)).ok,true);
  assert.equal(await nativeAdapter(historic.c).load('slot:0',view(true)),true);
  assert(!historic.c.GM.edicts.some(e=>e.id===w.id),'canonical old archive is not misrepresented as the current pre-click record');
  const f=await readLatest(await prepareFresh(w),w),{B,c}=f;
  assert.deepEqual(plain(await pair(f)),plain(before));
  installJudge({...f,id:w.id,from:370,to:410,currentFact:w.currentFact});
  assert.equal((await B.run(B.request().ticket)).state,'committed',f.errors.join('\n'));
  assert.equal(c.P.keju.quotaPerExam,410);
  for(const id of [first,w.id]){
    const row=c.GM._edictTracker.find(x=>x.id===id);
    assert.equal(row.status,'completed');
    assert.equal(row.outcomes.length,1);
  }
  for(const row of await pair(f))assert.equal(row.gameState.GM.turn,3);
  assert.equal(f.online(),0);
}
async function advancedMeanwhile(){
  const {w,stopped}=await oldDocument(),f=await readLatest(await prepareFresh(w),w);
  const token=f.B.request().ticket;assert(token);
  assert.equal(await w.B.recheckStopped(stopped.recheckToken,()=>true),true);
  installJudge(w);
  assert.equal((await w.B.run(w.B.request().ticket)).state,'committed',w.errors.join('\n'));
  assert.equal((await f.B.run(token)).state,'blocked');
  assert.equal(f.asks(),0);
  for(const row of await pair(f))assert.equal(row.gameState.GM.turn,3);
  const last=await prepareFresh(w);
  assert.equal((await last.B.stageNextArchive(sid,last.factory)).ok,false);
}
async function badAnchor(mode){
  const {w}=await oldDocument(),f=await prepareFresh(w);
  const backing=[...f.worldBooks.backings.values()][0],records=backing.rows('saves');
  if(mode==='no-anchor')for(const key of keys)assert(await f.db.api.delete(key));
  else if(mode==='wrong-commit'){
    const p=records.get('pre_endturn');
    records.set('pre_endturn',{...p,refereeNextArchive:{...p.refereeNextArchive,priorChecksum:'0'.repeat(64)}});
  }else if(mode==='different-pair'){
    for(const key of keys){
      const row=records.get(key),state=JSON.parse(row.gameState);
      state.P.keju.quotaPerExam=399;
      records.set(key,{...row,gameState:JSON.stringify(state)});
    }
  }
  assert.equal((await f.B.stageNextArchive(sid,f.factory)).ok,false);
  assert.equal((await f.B.stageInitialArchive(sid,f.factory)).ok,false);
  assert.equal(f.asks(),0);
}
async function concurrentTurns(sameTurn=false){
  const w=await setup({archiveDigest:true});
  w.game.culturalWorks=[];
  installJudge(w);
  assert.equal((await w.B.run(w.B.request().ticket)).state,'committed',w.errors.join('\n'));
  const fresh=await prepareFresh(w),{B,c}=fresh;
  assert((await B.stageArchive(sid,fresh.factory)).ok);
  assert(await nativeAdapter(c).load('slot:0',view(true)));
  const order=issue({...fresh,game:c.GM},370,410);
  let called,release;
  const started=new Promise(r=>called=r),held=new Promise(r=>release=r);
  installJudge(order);
  // Hold just the first real local exchange without replacing the reference's responses.
  let pause=true;
  fresh.gateReplies(async()=>{if(pause){pause=false;called();await held;}});
  const result=B.run(B.request().ticket);
  await started;
  const pre=(await fresh.db.api.load('pre_endturn')).snapshotId;
  issue(w,370,390);installJudge(w);
  let sibling=null,unpause;
  if(sameTurn){
    let ready;
    const siblingReady=new Promise(r=>ready=r),blocked=new Promise(r=>unpause=r);
    w.gateReplies(async()=>{ready();await blocked;});
    sibling=w.B.run(w.B.request().ticket);
    await siblingReady;
  }else{
    assert.equal((await w.B.run(w.B.request().ticket)).state,'committed',w.errors.join('\n'));
    installJudge(w,{requested:false});
    assert.equal((await w.B.run(w.B.request().ticket)).state,'committed',w.errors.join('\n'));
  }
  const winning=plain(await pair(w)),n=sameTurn?2:4,amount=sameTurn?370:390;
  assert(winning.every(r=>r.turn===n&&r.gameState.P.keju.quotaPerExam===amount));
  assert.notEqual((await w.db.api.load('pre_endturn')).snapshotId,pre);
  const oldest=[...fresh.worldBooks.backings.values()][0],after=oldest.transactions.length;
  release();
  const refused=await result;
  assert.equal(refused.state,'rolled-back',fresh.errors.join('\n'));
  assert.equal(refused.rollbackCause,'archive-advanced');
  assert.equal(refused.recheckToken,undefined);
  const compared=oldest.transactions.slice(after).find(tx=>tx.mode==='readwrite'&&tx.names.includes('saves'));
  assert(compared?.aborted);
  assert.equal(compared.staged.length,0,'do not enqueue any payload, metadata or receipt writes on conflict');
  assert.equal(oldest.requests.filter(r=>r.tx===compared&&r.kind==='get'&&r.store==='saves').length,3);
  assert.deepEqual(plain(await pair(fresh)),winning);
  assert.equal(c.GM.turn,2);
  assert.equal(c.P.keju.quotaPerExam,370);
  if(sameTurn){
    unpause();assert.equal((await sibling).state,'committed',w.errors.join('\n'));
  }else{
    const latest=await prepareFresh(w);
    assert((await latest.B.stageArchive(sid,latest.factory)).ok);
    assert(await nativeAdapter(latest.c).load('slot:0',view(true)));
    assert.equal(latest.c.P.keju.quotaPerExam,390);
    assert.equal(latest.asks(),0);
    installJudge({...latest,game:latest.c.GM},{requested:false});
    assert.equal((await latest.B.run(latest.B.request().ticket)).state,'committed',latest.errors.join('\n'));
    assert((await pair(latest)).every(r=>r.turn===5&&r.gameState.P.keju.quotaPerExam===390));
    assert.equal(latest.online(),0);
  }
  assert.equal(fresh.online()+w.online(),0);
}
async function supersededLateCommit(mode='newer'){
  const a=await setup({archiveDigest:true});a.game.culturalWorks=[];
  installJudge(a);restoreFixture(a.c);
  const node=a.c._$;a.c._$=id=>({...node(id),value:''});
  const disk=[...a.worldBooks.backings.values()][0],{db,B,c}=a,completed=[],retired=[],before=c.GM;
  disk.options.holdWrites=true;disk.options.abortThrows=true;
  const next=async count=>{
    const deadline=Date.now()+4000;
    while(Date.now()<deadline){
      const tx=disk.transactions.find(t=>!t.finished&&!t.aborted&&t.mode==='readwrite'&&
        t.staged.filter(row=>row.store==='saves').length===count);
      if(tx)return tx;
      await new Promise(r=>setImmediate(r));
    }
    throw Error('expected native write of '+count+' slots: '+a.errors.join(' | '));
  };
  const adapter=nativeAdapter(c);
  fileReader(c);
  const queued=[],waitingForDisk=[];
  let bootingImport,finishBoot;
  if(mode==='newer'){
    c._fixtureSaveBoot=()=>new Promise(r=>finishBoot=r);
    bootingImport=adapter.importFile(outside,5);
    delete c._fixtureSaveBoot; // only that invocation is waiting on boot
    assert(finishBoot);
    for(const slot of [2,3]){
      let opened;
      const began=new Promise(r=>opened=r),pending={};
      pending.done=adapter.importFile({...outside,wait:finish=>{pending.finish=finish;opened();}},slot);
      await began;queued.push(pending);
    }
    // Start real import and delete while A still owns the live view. Pause
    // only their SaveDB metadata reads, not the later competing turns.
    for(const start of [()=>adapter.importFile(outside,4),()=>adapter.remove(0)]){
      const first=disk.requests.length;
      disk.options.holdReads=(kind,store)=>kind==='get'&&store==='saveMetadata';
      const done=start(), deadline=Date.now()+4000;
      let read;
      while(!read&&Date.now()<deadline){
        await new Promise(r=>setImmediate(r));
        read=disk.requests.slice(first).find(r=>r.kind==='get'&&r.store==='saveMetadata');
      }
      disk.options.holdReads=false;
      assert(read);
      waitingForDisk.push({read,done});
    }
  }
  const unused=B.request().ticket,done=B.run(B.request().ticket,{onCommitted:t=>completed.push(t),
    onRestored:(kind,token)=>retired.push({kind,token})});
  (await next(1)).complete();
  const writing=await next(2);
  assert.equal(db.fire(60000),1);assert.equal(db.fire(5000),1);
  assert.equal((await done).state,'unconfirmed');
  const reconciliation=c.TM.Endturn.SaveReconcile;
  const asks=a.asks();
  assert.equal((await reconciliation.check()).state,'awaiting-terminal-event');
  assert.equal(await c.SaveManager.loadFromSlot(0),false);
  if(mode==='unknown')return;
  let release,entered;
  const waiting=new Promise(r=>release=r),started=new Promise(r=>entered=r);
  const original=db.api.load;
  db.api.load=async id=>{
    if(keys.includes(id)){entered();await waiting;}
    return original(id);
  };
  disk.options.holdWrites=false;disk.options.abortThrows=false;
  writing.complete();await started;
  assert.deepEqual(completed,[]);
  const b=await prepareFresh(a);
  assert((await b.B.stageArchive(sid,b.factory)).ok);
  assert(await nativeAdapter(b.c).load('slot:0',view(true)));
  assert.equal(b.c.P.keju.quotaPerExam,370);
  if(mode!=='equal'){
    const order=issue({...b,game:b.c.GM},370,390);installJudge(order);
    assert.equal((await b.B.run(b.B.request().ticket)).state,'committed',b.errors.join('\n'));
    assert.equal(b.c.P.keju.quotaPerExam,390);
  }
  const slots=disk.rows('saves');
  if(mode==='equal'){
    for(const key of keys){const row=slots.get(key);slots.set(key,{...row,refereeWriteId:'turn-other-equal-generation'});}
  }else if(mode==='mismatched'){
    const row=slots.get('autosave');slots.set('autosave',{...row,refereeWriteId:'turn-mismatched-generation'});
  }else if(mode==='corrupt'){
    const row=slots.get('slot_0');slots.set('slot_0',{...row,gameState:'{ broken'});
  }else if(mode==='changed-payload'){
    for(const key of keys){
      const row=slots.get(key),state=JSON.parse(row.gameState);state.P.keju.quotaPerExam=411;
      slots.set(key,{...row,gameState:JSON.stringify(state)});
    }
  }else if(mode==='foreign'){
    for(const key of keys){const row=slots.get(key);slots.set(key,{...row,refereeArchive:{...row.refereeArchive,shelf:'1'.repeat(32)}});}
  }else if(mode==='other-actor'){
    for(const key of keys){const row=slots.get(key);slots.set(key,{...row,refereeArchive:{...row.refereeArchive,faction:'fb'}});}
  }
  let observed=keys.map(k=>structuredClone(slots.get(k)));
  db.api.load=original;release();
  const waitFor=async wanted=>{
    const deadline=Date.now()+4000;
    while(Date.now()<deadline){
      if((await reconciliation.check()).state===wanted)return;
      await new Promise(r=>setImmediate(r));
    }
    assert.equal(reconciliation.status().state,wanted,JSON.stringify(reconciliation.status()));
  };
  if(mode!=='newer'){
    await waitFor('verification-required');
    assert.equal(db.api.writeStatus().blocked,true);
    assert.equal(await c.SaveManager.loadFromSlot(0),false);
    assert.deepEqual(retired,[]);
  }else{
    await waitFor('superseded');
    assert.equal(db.api.writeStatus().blocked,false);
    assert.deepEqual(retired,[{kind:'superseded',token:null}]);
    assert.equal(c.GM,before);assert.equal(c.GM.turn,2);assert.equal(c.P.keju.quotaPerExam,370);
    const screen=await actualArchiveScreen(adapter,B),directory=await screen.open();
    let staleScreenImport=null,restoreList=null;
    directory.action('调入外卷');
    if(screen.files.length){
      let unblockList;
      const list=adapter.list,hold=new Promise(r=>unblockList=r);
      adapter.list=async()=>{await hold;return list();};
      restoreList=()=>{adapter.list=list;unblockList();};
      screen.files[0].files=[outside];
      staleScreenImport=screen.files[0].invoke('change');
      await wait();
    }
    assert.equal((await B.run(unused)).state,'blocked');
    assert.equal(await c.SaveManager.saveToSlot(0,'must not replace newer original'),false);
    const transactions=disk.transactions.length;
    assert.equal(await adapter.importFile(outside,1),false,'old superseded window cannot add a foreign save to the original shelf');
    queued[0].finish();assert.equal(await queued[0].done,false,'an already-open file reader is still checked at completion');
    for(const pending of waitingForDisk){
      pending.read.succeed();
      assert.equal(await pending.done,false,'a real already-started storage mutation rechecks before its transaction');
    }
    const doc=c.document;let legacyChoosers=0;
    c.document={...doc,createElement(){legacyChoosers++;return {click(){}};}};
    try { c.importSaveFile(); } finally { c.document=doc; }
    assert.equal(legacyChoosers,0,'the ordinary direct-import path is read-only too');
    assert.equal(await adapter.remove(0),false,'the same window cannot delete the new primary');
    assert.equal(await c.SaveManager.deleteSlot(0),false);
    assert.equal(await db.api.save('slot_1',{GM:{turn:7},P:{}},{turn:7,type:'manual'}),false);
    assert.equal(await db.api.delete('autosave'),false);
    assert.equal(await db.api.saveManyAtomic([{id:'slot_3',gameState:{GM:{turn:7},P:{}},meta:{turn:7}}]),false);
    assert.equal(disk.transactions.slice(transactions).some(t=>t.mode==='readwrite'),false);
    assert.deepEqual(keys.map(k=>slots.get(k)),observed);
    assert.equal(slots.has('slot_1'),false);
    await assert.rejects(adapter.load('pre',view(false)));
    let startHydration,finishHydration;
    const hydrating=new Promise(r=>startHydration=r),held=new Promise(r=>finishHydration=r);
    c.ChronicleSystem.hydrateDurableRecords=async()=>{startHydration();await held;};
    const trying=assert.rejects(adapter.load('slot:0',view(false)),/未能读入/);
    await hydrating;
    assert.notEqual(c.GM,before,'hydrate is already using the tentative new object');
    assert.equal(await adapter.importFile(outside,1),false);
    assert.equal(await adapter.remove(0),false);
    installJudge({...b,game:b.c.GM},{requested:false});
    assert.equal((await b.B.run(b.B.request().ticket)).state,'committed',b.errors.join('\n'));
    observed=keys.map(k=>structuredClone(slots.get(k)));
    finishHydration();await trying;
    assert.equal(c.GM,before);
    assert(await adapter.load('slot:0',view(false)),a.errors.join('\n'));
    assert.equal(c.GM.turn,4);assert.equal(c.P.keju.quotaPerExam,390);
    assert.equal(B.request().ready,false);
    screen.emit('game:entered');
    assert.equal(directory.sheet.why,'changed');
    restoreList?.();await staleScreenImport;
    assert.equal(slots.has('slot_1'),false,'detached archive screen may not import after the lawful successor was opened');
    queued[1].finish();
    assert.equal(await queued[1].done,false,'file selection from the old window cannot finish against the new view');
    finishBoot();
    assert.equal(await bootingImport,false,'an old archive action blocked in adapter boot must not follow a new world');
    for(const k of [2,3,4,5])assert.equal(slots.has('slot_'+k),false);
  }
  assert.deepEqual(completed,[]);assert.equal(a.asks(),asks);assert.equal(a.online()+b.online(),0);
  assert.deepEqual(keys.map(k=>slots.get(k)),observed);
}
async function ordinaryArchives(){
  const normal=await enter({freshMenu:true,shelf:null});
  fileReader(normal.c);
  const adapter=nativeAdapter(normal.c),screen=await actualArchiveScreen(adapter,normal.B),disk=normal.db.api;
  const original=await screen.open();
  original.action('调入外卷');
  const picker=screen.files.at(-1);picker.files=[outside];await picker.invoke('change');
  const one=await disk.load('slot_1');assert.equal(one.gameState.GM._campaignId,'foreign-ordinary');
  original.sheet.close('done');

  // Ordinary menus also retire intents on navigation or dismissal, without
  // depending on an isolated/referee-only closing hook.
  for(const [button,event] of [['重新封缄','view:changed'],['付之丙火','game:left'],['封存此卷','dismiss']]){
    const view=await screen.open();
    const pending=button==='封存此卷'?view.action(button):view.button(button).attrs.onclick();
    const ask=screen.sheets.at(-1);
    assert.notEqual(ask,view.sheet);
    if(event==='dismiss')view.sheet.close(event);else screen.emit(event);
    assert.equal(ask.why,'changed');
    ask.opts.actions[0].onclick({close:ask.close});await pending;
    assert.deepEqual(plain(await disk.load('slot_1')),plain(one));
    assert.equal(await disk.load('slot_2'),null);
    view.sheet.close('done');
  }
  {
    const view=await screen.open();
    view.action('调入外卷');
    let unblock,reading;
    const list=adapter.list,started=new Promise(r=>reading=r),hold=new Promise(r=>unblock=r);
    adapter.list=async()=>{reading();await hold;return list();};
    const picker=screen.files.at(-1);picker.files=[outside];
    const result=picker.invoke('change');await started;
    screen.emit('game:entered');
    adapter.list=list;unblock();await result;
    assert.equal(await disk.load('slot_2'),null,'a previously valid screen cancels after its slot lookup');
    view.sheet.close('done');
  }
  {
    const view=await screen.open();
    view.action('调入外卷');
    let finish,reading;
    const started=new Promise(r=>reading=r);
    const picker=screen.files.at(-1);picker.files=[{...outside,wait:resume=>{finish=resume;reading();}}];
    const result=picker.invoke('change');await started;
    view.sheet.close('dismiss');
    finish();await result;
    assert.equal(await disk.load('slot_2'),null,'an already-launched real SaveManager import retains its original screen lease');
  }
  {
    const view=await screen.open();
    let finish;
    normal.c._fixtureSaveBoot=()=>new Promise(r=>finish=r);
    const pending=view.button('付之丙火').attrs.onclick(),ask=screen.sheets.at(-1);
    ask.opts.actions[0].onclick({close:ask.close});
    for(let i=0;!finish&&i<100;i++)await wait();
    assert(finish,'confirmed archive callback reached the adapter startup wait');
    delete normal.c._fixtureSaveBoot;
    view.sheet.close('dismiss');
    finish();await pending;
    assert.deepEqual(plain(await disk.load('slot_1')),plain(one),'even confirmed delete cannot start after its screen closes during adapter startup');
  }
  const current=await screen.open();
  const overwrite=current.button('重新封缄').attrs.onclick();
  const named=screen.sheets.at(-1);named.opts.content.value='正常原槽';
  named.opts.actions[0].onclick({close:named.close});await overwrite;
  assert.equal((await disk.load('slot_1')).name,'正常原槽');
  await current.renderReady();
  const remove=current.button('付之丙火').attrs.onclick();
  const confirmed=screen.sheets.at(-1);confirmed.opts.actions[0].onclick({close:confirmed.close});await remove;
  assert.equal(await disk.load('slot_1'),null);
}
(async()=>{
  await ordinaryArchives();
  for(const mode of ['newer','unknown','equal','mismatched','corrupt','changed-payload','foreign','other-actor'])await supersededLateCommit(mode);
  await concurrentTurns();await concurrentTurns(true);
  await resumed();await advancedMeanwhile();
  for(const mode of ['no-anchor','wrong-commit','different-pair'])await badAnchor(mode);
  console.log('PASS current-turn native recovery preserves player orders after a proven prior commit, no replay or rewind, and no reply before fresh confirmation');
})().catch(e=>{console.error(e);process.exitCode=1;});
