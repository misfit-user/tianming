'use strict';
// No actual player data: synthetic IDB pages sharing one local origin and real original turn.
const vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const assert=require('node:assert/strict');
const {setup,cash,balances}=require('./smoke-referee-intake');
const {scripted}=require('./verify-referee-turn-official');
const {fixture,tick}=require('./lib-storage-read-deadlines');
const sid='sc-tang840-840', gameKeys=['autosave','slot_0','pre_endturn'], noop=()=>{};
const id='7'.repeat(32);
function pages({archiveDigest=false,compression=false}={}){
 const names=[],backings=new Map(),backing=()=>fixture({promptWriteReads:true});
 const storage=backing().c.localStorage;
 const simulatedOrigin={open(name){
  names.push(name);if(!backings.has(name))backings.set(name,backing());
  return backings.get(name).c.indexedDB.open(name);
 }};
 const script=file=>fs.readFileSync(path.join(__dirname,'..',file),'utf8');
 const src=script('tm-storage.js').split('// 页面加载时立即打开数据库并迁移旧存档')[0];
 function tab(shelf,disabled=false){
  const scheduler=backing();
  const cx={...scheduler.c,location:new URL('http://'+(shelf?'tm-referee-'+shelf+'.localhost':'127.0.0.1')+':8410'),__tmRefereeOfflineShelf:shelf,
   localStorage:storage,...(archiveDigest?{crypto:require('node:crypto').webcrypto}:{}),
   ...(compression?{CompressionStream,DecompressionStream,AbortController}:{}),indexedDB:disabled?undefined:simulatedOrigin};
  cx.window=cx;vm.createContext(cx);
  vm.runInContext(script('tm-referee-rehearsal-storage.js'),cx);
  vm.runInContext(src,cx);
  return {c:cx,api:cx.TM_SaveDB,fire:scheduler.fire};
 }
 return {tab,storage,names,backings};
}
function originalFeedback(c,bus){
 const source=fs.readFileSync(path.join(__dirname,'../ui/adapter/kernel.js'),'utf8')
  .replace(/^import .*$/gm,'').replace(/^export /gm,'');
 const install=vm.runInContext('(function(bus){'+source+'\ninstallFeedback();})',c,{filename:'ui/adapter/kernel.js'});
 install(bus);
}
async function enter({archiveDigest=false,worldBooks=pages({archiveDigest}),shelf=id,sovereign=true,scenarioId=sid,actorId='own-actor',actorName,freshMenu=false}={}){
 const sid=scenarioId;
 const c=setup(),g=c.GM,R=c.TM.Referee,db=worldBooks.tab(shelf),errors=[],notices=[],feedback=[];
 await db.api.open();
 Object.assign(g,{sid,_campaignId:'old-menu-shell',_timelineId:'old-menu-timeline',running:false,busy:false,
   turn:1,shijiHistory:[],balance:100});
 Object.assign(c.P,{ai:{key:'',secondary:{key:''}},time:{daysPerTurn:30},meta:{v:'fixture'},scenarios:[]});
 const ch={id:actorId,name:actorName||(sovereign?'元首':'仕宦者'),factionId:'fa',faction:'甲国',role:sovereign?'headOfState':'official',isPlayer:true,alive:true};
 const ruler=sovereign?ch:g.chars.find(x=>x.id==='a');
 assert(ruler);
 g.chars.push(ch);g.facs.forEach(o=>o.isPlayer=o.id==='fa');c.fa.leaderId=ruler.id;c.fa.leader=ruler.name;
 g.playerCharacterId=ch.id;g.playerInfo={characterId:ch.id,factionId:'fa'};
 const hooks={register:noop,registerFragment:noop,execute:async()=>{}};
 let online=0, fixtureRequests=0, factories=0;
 Object.assign(c,{AbortController,Blob,structuredClone,deepClone:structuredClone,_safeClone:structuredClone,localStorage:db.c.localStorage,TM_SaveDB:db.api,indexedDB:db.c.indexedDB,
  location:{protocol:'http:',hostname:'tm-referee-'+shelf+'.localhost',port:'18407'},__tmRefereeOfflineShelf:shelf,SettlementPipeline:hooks,EndTurnHooks:hooks,GameHooks:{on:noop},
  getTimeRatio:()=>1,_tmLoadGen:0,_$:id=>id==='launch'||id==='btn-end'?{style:{}}:null,
  ChronicleSystem:{addMonthDraft:noop,serialize:()=>({})},generateMemorials:noop,
  renderGameState:noop,requestAnimationFrame:fn=>setImmediate(fn),
  _dbg:noop,showLoading:noop,hideLoading:noop,toast:s=>notices.push(String(s)),showTurnResult:noop,_showEndgameScreen:noop,
  _isSameLocation:()=>true,recordPlayerDecision:noop,resetTurnChanges:noop,generateChancellorSuggestions:()=>[],
  console:{log:noop,warn:(...a)=>errors.push(String(a[1]?.stack||a[0])),error:(...a)=>errors.push(String(a[1]?.stack||a[0]))},
  callAI(){online++;throw Error('no actual model');}, callAIConversation(){online++;throw Error('no actual AI conversation');},
  fetch(){online++;throw Error('no real transport');}});
 // setup() creates a normal fixture recorder before the index boot sequence.
 delete c.TM.TurnRecorder;
 for(const f of ['tm-referee-rehearsal-storage','tm-seat','tm-save-lifecycle','tm-save-manager','tm-court-meter','tm-endturn-helpers','tm-endturn-core',
    'tm-endturn-mode-contract','tm-endturn-validity','tm-endturn-record','tm-endturn-ai-infer','tm-endturn-apply','tm-referee-turn',
    'tm-endturn-pipeline-steps','tm-endturn-pipeline-executor','tm-endturn-save-reconcile','tm-endturn-render','tm-endturn-edict',
    'tm-endturn-prep','tm-guoku-engine','tm-post-turn-jobs','tm-indices','tm-player-possess','tm-state-snapshot','tm-endturn-recovery-vault','tm-endturn-response-recovery','tm-turn-recorder','tm-referee-rehearsal'])c.load(f+'.js');
 // SaveDB is split from the engine only in this fixture. Give its local
 // guard the same reconciler it sees from the containing document in play.
 db.c.TM.Endturn=c.TM.Endturn;
 c.TM.SimTime={prepare:()=>{},read:()=>({pending:{fromTurn:c.GM.turn,fromDay:0,toDay:30,kind:'turn'}})};
 if(!sovereign)c.load('tm-perspective-infer.js');
 originalFeedback(c,{emit:(kind,data)=>feedback.push([kind,data])});
 c.TM.ImperialOrders={tick:noop};
 Object.assign(c,{initDataListeners:noop,findScenarioById:()=>null,_ensureGMDefaults:noop,_ensurePDefaults:noop,_tmHasOwn:(o,k)=>o&&Object.hasOwn(o,k),
    _tmStripAiKeyInPlace:p=>{delete p.ai;return p;},_tmAdoptCommittedWorldSnapshot:()=>true,_tmRequestEndTurnDesktopAutoSaveFlush:noop,
    _runPreSubmitPartyClassCalibration:()=>{throw Error('legacy calibration')},_endTurn_aiInfer:()=>{throw Error('legacy infer')},
    _endTurn_updateSystems:async()=>{c.GM.turn++;},_endTurn_init:()=>({})});
 c.TM.Endturn.AgentMode={run:async()=>{throw Error('legacy agent')}};
 let replyHook=null,replyGate=null;
 const B=R.Rehearsal;
 function factory(){
   factories++;
   const workload=scripted(c,{own:false});
   return async(conv,opts)=>{
     fixtureRequests++;
     if(replyGate)await replyGate(conv,opts,fixtureRequests);
     const scriptedReply=replyHook&&await replyHook(conv,opts,fixtureRequests);
     return scriptedReply ?? workload.judge(conv,opts);
   };
 }
 const fixtureView={c,game:g,B,R,db,errors,notices,feedback,worldBooks,factory,online:()=>online,
   asks:()=>fixtureRequests,factories:()=>factories,hook:f=>{replyHook=f;},gateReplies:f=>{replyGate=f;}};
 if(freshMenu)return fixtureView;
 assert.equal((await B.stage(sid,factory)).ok,true);
 const grant=await B.begin(sid);
 assert(grant&&B.expect(grant));c._tmStartRequestEpoch=1; const game={...g,running:true,_isFreshNewGame:true,_campaignId:'tmc-isolated-test',_timelineId:'tml_isolated_branch'};
 c.GM=game;B.constructed(sid,1,game);
 assert(await B.bind(grant));
 return {...fixtureView,game};
}

async function ownSave(tab,turn){
 const st={GM:{_campaignId:'normal-campaign',_timelineId:'tml-normal-existing',turn,fixture:'normal synthetic save'},P:{}};
 assert(await tab.api.save('pre_endturn',st,{turn,type:'pre_endturn'}));
 assert(await tab.api.saveManyAtomic(['autosave','slot_0'].map(id=>({id,gameState:st,meta:{turn,type:'auto'}}))));
 return Promise.all(gameKeys.map(key=>tab.api.load(key)));
}
function startupProfile(){
 for(const preview of [false,true]){
  const theme=new Map([['tm_P_lite',JSON.stringify({scenarios:[],ai:{url:'normal-unused'},conf:{sample:'normal'}})],
   ['tm_api',JSON.stringify({key:'normal-example-not-a-credential'})],
   ['tm_online_session',JSON.stringify({token:'ordinary-example-not-a-token',user:{name:'普通册测试标记'}})]]), reads=[];
  const c={P:{ai:{key:''},scenarios:[],conf:{}},GM:{},location:new URL('http://'+(preview?'tm-referee-'+id+'.localhost':'127.0.0.1')+':8193/'),
   __tmRefereeOfflineShelf:preview?id:undefined,console:{log:noop,warn:noop,error:noop},setTimeout:noop,clearTimeout:noop,
   localStorage:{getItem(k){reads.push(k);return theme.get(k)||null;},setItem(k,v){theme.set(k,v);},removeItem(k){theme.delete(k);}}};
  c.window=c;vm.createContext(c);
  for(const f of ['tm-referee-rehearsal-storage.js','tm-utils.js','tm-online-client.js'])
   vm.runInContext(fs.readFileSync(path.join(__dirname,'..',f),'utf8'),c,{filename:f});
  assert.equal(c.P.ai.key,preview?'':'normal-example-not-a-credential');
  assert.equal(c.P.conf.sample,preview?undefined:'normal');
  if(preview)assert.equal(c.TM.OnlineClient,undefined);
  else assert.equal(c.TM.OnlineClient.getSession().user.name,'普通册测试标记');
  if(preview)assert(reads.every(k=>k.startsWith('tm_referee_'+id+'_')));
  else assert(reads.includes('tm_P_lite')&&reads.includes('tm_api'));
  assert(theme.has('tm_P_lite')&&theme.has('tm_api')&&theme.has('tm_online_session'));
 }
}
async function ordinaryHandoffs(){
 for(const preview of [false,true]){
  const meta=JSON.stringify({scnId:sid,scnName:'normal unfinished fixture'});
  const script=JSON.stringify({id:sid,name:'normal pending editor handoff',globalRules:'synthetic normal rules'});
  const history=JSON.stringify([{sid:'normal-old',turns:17,outcome:'normal result'}]);
  const port=new Map([['tianming_editor_meta',meta],['tianming_script',script],['tm_playHistory',history]]);
  const calls=[],listeners={},reads=[];
  const c={GM:{sid,turn:2,running:true},P:{ai:{},conf:{},scenarios:[{id:sid,name:'original bundled book',_lazyOfficial:true}]},
   __tmRefereeOfflineShelf:preview?id:undefined,location:new URL('http://'+(preview?'tm-referee-'+id+'.localhost':'127.0.0.1')+':8193/?ui=new'),
   localStorage:{getItem(k){reads.push(k);return port.get(k)||null;},setItem(k,v){port.set(k,String(v));},removeItem(k){port.delete(k);}},
   document:{readyState:'loading',addEventListener:noop,getElementById:()=>null},SettlementPipeline:{register:noop},
   console:{log:noop,warn:noop,error:noop},saveP:noop,_dbg:noop,setTimeout:noop,clearTimeout:noop};
  c.window=c;vm.createContext(c);
  const load=f=>vm.runInContext(fs.readFileSync(path.join(__dirname,'..',f),'utf8'),c,{filename:f});
  load('tm-referee-rehearsal-storage.js');load('tm-office-editor.js');
  assert.equal(c.P.scenarios[0].name,preview?'original bundled book':'normal pending editor handoff');
  assert.equal(port.get('tianming_editor_meta'),preview?meta:undefined);
  if(preview)assert(!reads.includes('tianming_script')&&!reads.includes('tianming_editor_meta'));
  load('tm-endturn-helpers.js');
  try { c._showEndgameScreen('victory'); } catch (_) { /* only the optional final rendering is absent */ }
  const book='tm_referee_'+id+'_tm_playHistory';
  if(preview){assert.equal(port.get('tm_playHistory'),history);assert.equal(JSON.parse(port.get(book))[0].turns,2);}
  else assert.equal(JSON.parse(port.get('tm_playHistory'))[0].turns,2);
  c.TM_NEW_UI=true;
  c.document={readyState:'loading',addEventListener(k,f){listeners[k]=f;},getElementById(){return null;}};
  c.fetch=(url)=>{calls.push(url);return Promise.resolve({ok:false});};
  load('tm-changelog.js');listeners.DOMContentLoaded();
  if(preview)assert.equal(calls.length,0);else assert(calls.some(x=>/^https:\/\//.test(x)));
  await c.TM_Changelog.getUnreadCount();
  assert(calls.some(x=>x.startsWith('changelog.json')));
  if(preview)assert.equal(calls.length,1);
 }
}
async function isolatedArchive(){
 for(const phase of ['after-bind','during-offline-model']){
  const worldBooks=pages(),sameOrigin=worldBooks.tab();
  await sameOrigin.api.open();
  const before=await ownSave(sameOrigin,7);
  vm.runInContext(fs.readFileSync(path.join(__dirname,'..','tm-state-snapshot.js'),'utf8'),sameOrigin.c);
  const normalData={GM:{_campaignId:'normal-snapshot-audit',_timelineId:'tml_normal_snapshot',turn:7},P:{sample:'ordinary synthetic'}};
  assert((await sameOrigin.c.StateSnapshot.save({canonicalState:normalData,campaignId:normalData.GM._campaignId,timelineId:normalData.GM._timelineId,turn:7})).ok);
  assert.equal(await sameOrigin.api.isolationShelf(),false);
  const w=await enter({worldBooks});
  const other=worldBooks.tab('9'.repeat(32));await other.api.open();
  const third=await ownSave(other,13);
  assert.deepEqual(await Promise.all(gameKeys.map(key=>sameOrigin.api.load(key))),before);
  const marker=key=>worldBooks.storage.getItem(key);
  const keys=['tm_pre_endturn_mark','tm_autosave_mark','tm_save_index'];
  for(const k of keys)worldBooks.storage.setItem(k,'ordinary:'+k);
  let concurrent;
  if(phase==='after-bind')concurrent=await ownSave(sameOrigin,8);
  const vault=w.c.TM.Endturn.RecoveryVault;
  assert(!vault.enabled());assert(!await vault.clear());assert(!vault.setEnabled(true));
  w.c.TM.Endturn.ResponseRecovery.clear();
  assert(!w.c.TM.TurnRecorder.begin({}));assert.equal(await w.c.TM.TurnRecorder.loadLast(),null);
  assert.throws(()=>w.c.TM.TurnRecorder.replay({}),/离线预演/);
  const journal=w.R.Journal.writer({fingerprint:'trial',world:'trial'});
  await journal.save({entries:[{synthetic:true}]});
  const stages=[];
  w.hook(async(_conv,opts,n)=>{
   assert.equal(stages.at(-1),opts.id==='referee-chronicle'?'chronicle':'judge');
   if(phase==='during-offline-model'&&n===1)concurrent=await ownSave(sameOrigin,8);
  });
  let page=null;
  const result=await w.B.run(w.B.request().ticket,{onCommitted:(advanced,locate)=>{
   assert.equal(advanced,2);page=locate;
  },onProgress:stage=>{
   stages.push(stage);
   if(stage==='judge')throw Error('fixture progress presenter failed');
  }});
  assert.equal(result.state,'committed',w.errors.join('\n'));
  assert(w.asks()>3,'multiple judge calls still announce the stage once');
  assert.deepEqual(stages,['judge','chronicle','settling']);
  assert.equal(w.game.turn,2);assert.equal(w.online(),0);
  assert.deepEqual(w.feedback.filter(([kind])=>kind==='game:turn-result'||kind==='kernel:toast'),[]);
  const at=page(),found=w.game.shijiHistory[at];
  assert.equal(found.turn,1);
  assert.equal(found.generatedBy,w.R.PublicHistory.tag);
  assert.equal(w.R.PublicHistory.publicTurn(found).shilu,w.R.PublicHistory.text);
  const duplicate={...found};
  w.game.shijiHistory.push(duplicate);
  assert.equal(page(),null,'a second material for this turn makes the link unavailable');
  w.game.shijiHistory.pop();
  w.game.shijiHistory[at]=duplicate;
  assert.equal(page(),null,'a different object does not inherit the locator for the original article');
  w.game.shijiHistory[at]=found;
  const savedTurn=w.game.turn;
  w.game.turn++;
  assert.equal(page(),null,'the old results link does not follow a new active turn');
  w.game.turn=savedTurn;
  assert.equal(page(),at);
  const standard=worldBooks.backings.get('tianming_snapshots');
  const privateSnapshots=worldBooks.backings.get('tianming_snapshots_referee_'+id);
  assert(standard&&privateSnapshots);
  assert.deepEqual([...standard.rows('snapshots_v2').values()].map(x=>[x.campaignId,x.turn]),[['normal-snapshot-audit',7]]);
  assert.deepEqual([...standard.rows('timeline_graph').values()].map(x=>x.campaignId),['normal-snapshot-audit']);
  assert([...privateSnapshots.rows('snapshots_v2').values()].some(x=>x.campaignId===w.game._campaignId&&x.turn===2&&x.state.GM));
  assert([...privateSnapshots.rows('timeline_graph').values()].some(x=>x.campaignId===w.game._campaignId));
  assert(!worldBooks.names.some(x=>/response-recovery|turn-recording|referee-journal/.test(x)));
  const trial=await Promise.all(gameKeys.map(key=>w.db.api.load(key)));
  for(const [i,rec] of trial.entries()){
   assert.equal(rec.turn,i===2?1:2);
   assert.equal(rec.campaignId,w.game._campaignId);
  }
  assert.deepEqual(await Promise.all(gameKeys.map(key=>sameOrigin.api.load(key))),concurrent);
  assert.deepEqual(await Promise.all(gameKeys.map(key=>other.api.load(key))),third);
  for(const k of keys)assert.equal(marker(k),'ordinary:'+k);
  assert.equal(JSON.parse(marker('tm_referee_'+id+'_tm_save_index')).slot_0.turn,2);
  assert.equal(JSON.parse(marker('tm_referee_'+id+'_tm_autosave_mark')).turn,2);
  // Ordinary can write after rehearsal, a fresh same-shelf tool can read its own
  // sealed saves; neither action transfers the completed live execution lease.
  await ownSave(sameOrigin,9);
  const reload=worldBooks.tab(id);await reload.api.open();
  assert.deepEqual(await Promise.all(gameKeys.map(key=>reload.api.load(key))),trial);
  assert.equal(await reload.api.isolationShelf(),false);
  assert.equal(await reload.api.migrateFromOldDB(),0);
  worldBooks.storage.setItem('tm_save_1','ordinary legacy source');
  assert.equal(await reload.api.migrateFromLocalStorage(),0);
  assert.equal(marker('tm_save_1'),'ordinary legacy source');
  assert.equal(worldBooks.names.filter(n=>n==='tianming_saves').length,0);
  assert(worldBooks.names.includes('tianming_db')&&worldBooks.names.includes('tianming_referee_rehearsal_v1_'+id));
  const disabled=worldBooks.tab('3'.repeat(32),true);
  await assert.rejects(disabled.api.isolationShelf());
  const saved={GM:{turn:2},P:{}};
  await assert.rejects(disabled.api.save('pre_endturn',saved,{turn:2}));
  assert.equal(marker('tm_idb_saves_pre_endturn'),null);
 }
}
async function cancelled(){
 for(const [protocol,kind] of [['referee-turn','stop'],['referee-chronicle','stop'],['referee-turn','retire']]){
  const w=await enter(),{B,game,c,db}=w;
  const oldP=c.P,gen=c._tmLoadGen,logs=w.worldBooks.storage;
  logs.setItem('tm_endturn_failures',JSON.stringify([{turn:7,message:'normal fixture'}]));
  let signal,unblock;const asked=new Promise(r=>{signal=r;});const slow=new Promise(r=>{unblock=r;});
  w.hook(async(_c,o)=>{if(o.id===protocol){signal();await slow;}});
  const stages=[];
  const offer=B.request();
  const outcome=B.run(offer.ticket,{onProgress:stage=>stages.push(stage)});await asked;
  const expected=protocol==='referee-turn'?['judge']:['judge','chronicle'];
  assert.deepEqual(stages,expected);
  if(kind==='stop')assert(B.stop(offer.ticket));else B.retire();
  let timeout;const deadline=new Promise(res=>{timeout=setTimeout(()=>res({state:'still busy'}),1000);});
  const settled=await Promise.race([outcome,deadline]);clearTimeout(timeout);
  assert.equal(settled.state,'rolled-back',w.errors.join('\n'));
  assert.equal(settled.stopped,kind==='stop'?true:undefined,'only this ticket\'s explicit stop followed by true rollback is confirmed');
  assert.equal(game.turn,1);assert.equal(c.GM,game);assert.equal(c.P,oldP);assert.equal(c.GM.busy,false);assert(c._tmLoadGen>gen);
  assert(B.isWorld());assert(!B.state().ready);assert.equal(w.online(),0);assert.equal(await db.api.load('autosave'),null);
  unblock();await tick();assert.equal(await db.api.load('autosave'),null);assert.equal(game.turn,1);
  assert.deepEqual(stages,expected,'a late or stopped answer never reports verified history or settlement');
  assert.deepEqual(w.feedback.filter(([kind])=>kind==='game:turn-result'||kind==='kernel:toast'),[]);
  assert.deepEqual(JSON.parse(logs.getItem('tm_endturn_failures')),[{turn:7,message:'normal fixture'}]);
  assert.equal(JSON.parse(logs.getItem('tm_referee_'+id+'_tm_endturn_failures')).length,1);
 }
}
async function staleTicketOnShelfWait(){
 const w=await enter(),{B,game,db}=w;
 const open=db.api.isolationShelf;let release,entered;
 const waitForShelf=new Promise(r=>{entered=r;});
 db.api.isolationShelf=()=>new Promise(r=>{release=r;entered();});
 const offer=B.request();
 const pending=B.run(offer.ticket);
 await waitForShelf;
 // Only the isolated fixture clock advances while the real storage port waits.
 game.turn++;
 db.api.isolationShelf=open;release(true);
 assert.equal((await pending).state,'blocked',w.errors.join('\n'));
 assert.equal(w.factories(),0);assert.equal(w.asks(),0);assert.equal(w.online(),0);
 assert.equal(game.turn,2);assert.equal(game.busy,false);
 assert.deepEqual(await Promise.all(gameKeys.map(key=>db.api.load(key))),[null,null,null]);
 assert.equal((await B.run(offer.ticket)).state,'blocked');
 const fresh=B.request();
 assert(fresh.ready);
 assert.equal((await B.run(fresh.ticket)).state,'committed',w.errors.join('\n'));
 assert.equal(game.turn,3);
 assert.deepEqual((await Promise.all(gameKeys.map(key=>db.api.load(key)))).map(row=>row.turn),[3,3,2]);
}
async function restoredLate(){
 const cases=[
  {pre:true,commit:true,label:'prepared-only'},
  {pre:true,commit:false,label:'prepared-only'},
  {pre:false,commit:false,label:'aborted'},
  {pre:false,commit:false,label:'aborted',retire:true},
  {pre:false,commit:false,label:'aborted',fallback:true}
 ];
 for(const test of cases){
  const w=await enter(),{B,c,game,db}=w, seen=[];
  const ledger=w.worldBooks.backings.get('tianming_referee_rehearsal_v1_'+id);
  assert(ledger);
  ledger.options.holdWrites=true;
  ledger.options.abortThrows=true;
  const pending=()=>ledger.transactions.find(t=>t.mode==='readwrite'&&!t.aborted&&!t.finished);
  const options=test.fallback?{}:{onCommitted:()=>assert.fail('restoring an uncommitted turn cannot report success'),onRestored:kind=>seen.push(kind)};
  const run=B.run(B.request().ticket,options);
  await tick();assert(pending(),'the original prepare writes a recovery checkpoint');
  if(!test.pre){ pending().complete();await tick(); }
  const tx=pending();assert(tx);
  assert.equal(db.fire(60000),1);assert.equal(db.fire(5000),1);
  assert.equal((await run).state,'unconfirmed',w.errors.join('\n'));
  assert.deepEqual(seen,[]);assert.equal(game.busy,true);
  assert.equal(B.request().ready,false);
  const before=w.asks();
  if(test.retire)B.retire();
  if(test.commit)tx.complete();else {ledger.options.abortThrows=false;tx.abort();}
  await tick();await c.TM.Endturn.SaveReconcile.check();
  assert.equal(c.TM.Endturn.SaveReconcile.status().state,test.label,w.errors.join('\n'));
  assert.deepEqual(seen,test.retire||test.fallback?[]:[test.label],JSON.stringify(w.notices));
  assert.equal(c.GM,game);assert.equal(game.turn,1);assert.equal(game.busy,false);
  assert.equal(w.asks(),before);assert.equal(w.online(),0);
  assert(test.pre?before===0:before>0);
  assert(B.isWorld());assert.equal(B.request().ready,false);
  assert.equal(await db.api.load('autosave'),null);assert.equal(await db.api.load('slot_0'),null);
  assert.equal((await db.api.load('pre_endturn'))?.turn,test.commit||!test.pre?1:undefined);
  assert(w.notices.every(n=>!n.includes('可以重试')&&!n.includes('可重新发起回合')));
  assert.deepEqual(w.feedback.filter(([kind])=>kind==='game:turn-result'||kind==='kernel:toast'),[]);
  await c.TM.Endturn.SaveReconcile.check();assert.equal(seen.length,test.retire||test.fallback?0:1);
 }
}
async function committedLateRecord(){
 for(const stage of ['same','retired','stop-after-write']){
 const w=await enter(),{B,c,db,game}=w, receipts=[];
 const ledger=w.worldBooks.backings.get('tianming_referee_rehearsal_v1_'+id);
 ledger.options.holdWrites=true;
 ledger.options.abortThrows=true;
 const pending=()=>ledger.transactions.find(t=>t.mode==='readwrite'&&!t.aborted&&!t.finished);
 const offer=B.request();
 const run=B.run(offer.ticket,{onCommitted:(turn,locate,review)=>receipts.push([turn,locate,review])});
 await tick();pending().complete();await tick();
 const tx=pending();assert(tx);
 if(stage==='stop-after-write')assert.equal(B.stop(offer.ticket),true);
 assert.equal(db.fire(60000),1);assert.equal(db.fire(5000),1);
 const uncertain=await run;
 assert.equal(uncertain.state,'unconfirmed',w.errors.join('\n'));
 assert.equal(uncertain.stopped,undefined);
 assert.deepEqual(receipts,[]);
 assert.equal(await db.api.load('autosave'),null);
 assert.equal(await db.api.load('slot_0'),null);
 const asks=w.asks();
 if(stage==='retired')B.retire();
 tx.complete();await tick();await c.TM.Endturn.SaveReconcile.check();
 assert.equal(c.TM.Endturn.SaveReconcile.status().state,'committed',w.errors.join('\n'));
 assert.equal(receipts.length,stage==='retired'?0:1);
 const locate=receipts[0]?.[1];
 if(locate){
  assert.equal(receipts[0][0],2);assert.equal(game.shijiHistory[locate()].turn,1);
  assert.deepEqual(JSON.parse(JSON.stringify(receipts[0][2]())),{settled:0,deferred:0});
 }
 assert.deepEqual(w.feedback.filter(([kind])=>kind==='game:turn-result'||kind==='kernel:toast'),[]);
 assert.equal(w.asks(),asks);
 const saved=await Promise.all(['autosave','slot_0'].map(k=>db.api.load(k)));
 assert(saved.every(row=>row.turn===2&&row.gameState.GM.shijiHistory.some(s=>s.turn===1&&s.refereeHistory===w.R.PublicHistory.copyTag)));
 B.retire();if(locate){assert.equal(locate(),null);assert.equal(receipts[0][2](),null);}
 await c.TM.Endturn.SaveReconcile.check();assert.equal(receipts.length,stage==='retired'?0:1);
 }
}
async function nonSovereign(){
 const w=await enter({sovereign:false}),{B,c,game,db}=w,noticed=[],historian=[];
 assert.equal(c.TM.PerspectiveInfer.isSovereignMode(game),false);
 const id=game.playerCharacterId;
 const before={id:'original-personal-row',turn:0,title:'旧案实记',summary:'先前本人所见',entries:[]};
 game._personalAnnals={[id]:[before]};
 w.hook((conv,opts)=>{if(opts.id==='referee-chronicle')historian.push(JSON.parse(conv.messages[0].text));});
 const result=await B.run(B.request().ticket,{onCommitted:(turn,locate)=>noticed.push([turn,locate()])});
 assert.equal(result.state,'committed',w.errors.join('\n'));
 assert.equal(historian.length,1);assert.equal(historian[0].rows.length,0,'zero proven and visible historian inputs');
 assert.equal(game.shijiHistory.length,0,'a clerk has no new entry in the public chronicle');
 assert.deepEqual(JSON.parse(JSON.stringify(game._personalAnnals[id])),[before],
   'neutral referee narration never creates a direct-experience personal fact');
 assert.deepEqual(noticed,[[2,null]]);
 assert.deepEqual(w.feedback.filter(([kind])=>kind==='game:turn-result'||kind==='kernel:toast'),[]);
 const saved=await Promise.all(['autosave','slot_0'].map(k=>db.api.load(k)));
 for(const row of saved){
   assert.equal(row.turn,2);assert.equal(row.gameState.GM.shijiHistory.length,0);
   assert.deepEqual(row.gameState.GM._personalAnnals[id],[before]);
   assert.doesNotMatch(JSON.stringify(row.gameState.GM._personalAnnals),/亲历|裁判只按可核原簿/);
 }
 assert.equal(w.online(),0);
 console.log('PASS actual isolated clerk history leaves only previously proven personal entries, both original slots');
}
async function personalOfficeReceipt(mode='original'){
 const w=await enter({sovereign:false}),{B,c,game:g,db}=w;
 g.culturalWorks=[];
 const player=c.TM.Player.getCharacter(g),sender=g.chars.find(row=>row.id==='l');
 assert.equal(c.TM.PerspectiveInfer.isSovereignMode(g),false);
 for(const file of ['tm-sim-time','tm-npc-daily-activities','tm-npc-local-ai','tm-hongyan-office'])c.load(file+'.js');
 const box=n=>({stock:n,available:n,quota:100,used:0});
 g.officeTree=[{id:'source-duty',name:'甲署公库',authorityFactionId:'fa',publicTreasury:{money:box(80),grain:box(0),cloth:box(0)},positions:[
  {id:'named-clerk',name:'本位承办官',holderId:player.id,holder:player.name,actualHolders:[{characterId:player.id,name:player.name}]},
  {id:'cashier-duty',name:'库吏',holderId:sender.id,holder:sender.name,actualHolders:[{characterId:sender.id,name:sender.name}],
   powers:{treasurySpend:true},treasuryBinding:{role:'custodian',accountRef:'source-duty'}}
 ]},{id:'dest-duty',name:'乙署工库',authorityFactionId:'fa',publicTreasury:{money:box(0),grain:box(0),cloth:box(0)},positions:[]}];
 g.facs.find(f=>f.id==='fa').officeTree=g.officeTree;
 g.publicTreasuryConfig={schema:'tm-public-treasury/2',accounts:['source-duty','dest-duty'].map(id=>({id,kind:'physical',factionId:'fa',source:{kind:'department',id}}))};
 g.documents=[{id:'this-work-paper',version:1,kind:'document',public:true,status:'confirmed',factStatus:'confirmed',
   organizationId:'fa',subjectId:'this-water',content:'水利原附件'}];
 g.memorials=[{id:'this-office-matter',version:1,kind:'public_work',public:true,status:'open',organizationId:'fa',subjectId:'this-water',
   allowPublicTransfer:true,transferPolicy:{allowMoney:true,maxMoney:80,allowPartial:true},sourceRefs:[{kind:'document',id:'this-work-paper',version:1}]}];
 c._$=key=>key==='btn-end'?{style:{}}:null;
 const L=c.TM.NPC.ActionLedger,AI=c.TM.NPC.LocalAI;
 const start=AI.requestPublicTransfer(player,{actionId:'original-personal-acceptance-test',targetId:sender.id,organizationId:'fa',
   fromAccount:'source-duty',toAccount:'dest-duty',amounts:{money:10},purpose:'实际春耕公库请示',subjectId:'this-water',
   actingPositionId:'named-clerk',matter:{kind:'memorial',id:'this-office-matter',version:1},
   sourceRefs:[{kind:'document',id:'this-work-paper',version:1}]},true);
 assert.equal(start.outcome,'submitted',JSON.stringify(start));
 const plan=()=>g._npcPlans.find(x=>x.id===start.planId), reply=()=>plan().messages.find(x=>x.kind==='response');
 const mirror=()=>g.letters.find(row=>row.id===reply()?.id);
 const old=c._endTurn_updateSystems;
 c._endTurn_updateSystems=async(...opts)=>{
   const current=c.GM,window=c.TM.SimTime.prepare(current);await old(...opts);
   assert(c.TM.SimTime.commit(current,window).ok);
   assert.equal(L.advance(current).ok,true);
 };
 const wire=[];w.hook((conv,opts)=>{wire.push(JSON.stringify(conv));});
 const slots=async()=>Promise.all(['autosave','slot_0'].map(key=>db.api.load(key)));
 const raw=()=> g._personalAnnals?.[player.id]||[];
 const publicResult=()=>JSON.stringify(g.shijiHistory);
 const at=()=>c.TM.PerspectiveInfer.getPersonalAnnals(g,player.id);
 const checked=async()=>{
   const req=B.request();assert(req.ready,JSON.stringify(req));
   return B.run(req.ticket);
 };
 for(let i=0;i<2;i++){
   const advance=await checked();assert.equal(advance.state,'committed',w.errors.join('\n'));
   assert.equal(at().length,0,'an undelivered native reply has no personal fact');
 }
 AI.wake('turn');
 assert.equal(reply()?.data.response,'accept',JSON.stringify(plan()));
 assert.equal(reply().status,'in_transit');assert.equal(g.turn,3);
 if(mode==='late'){
   const save=db.api.saveManyAtomic;
   db.api.saveManyAtomic=function(entries,opts){mirror().content+=' 不再相符';return save.call(this,entries,opts);};
 }
 const prior=await slots(), result=await checked();
 if(mode==='late'){
   assert.equal(result.state,'rolled-back',w.errors.join('\n'));
   assert.equal(g.turn,3);assert.equal(at().length,0);
   assert.deepEqual(await slots(),prior);
 }else{
   assert.equal(result.state,'committed',w.errors.join('\n'));
   assert.equal(g.turn,4);assert.equal(reply().status,'delivered');
   assert.equal(L.playerOfficeRequestProgress().accepted,1);
   assert.equal(raw().length,1,'native accepted receipt is in the original private annals exactly once');
   assert.deepEqual(Array.from(at(),r=>r.summary),['第 4 期，本人收到公库请示的原受理回函；不代表准拨、实付或结案。']);
   assert.equal(at()[0].entries[0].source,'原收件');
   assert(!Object.hasOwn(at()[0],'_refereePrivateAnnal'));
   assert.equal(c.TM.PerspectiveInfer.getPersonalAnnals(g,sender.id).length,0);
   c.__newui={game:{perspective:()=>({previewing:true})}};
   assert.equal(at().length,0,'a borrowed dossier never exposes the original recipient’s private annals');
   delete c.__newui;
   assert.equal(RawBio(c,player.name).length,1,'the actual biography adapter uses the same private projection');
   c.__newui={game:{perspective:()=>({previewing:true})}};
   assert.equal(RawBio(c,player.name).length,0);
   delete c.__newui;
   const copies=await slots();
   for(const row of copies){
     assert.equal(row.turn,4);
     assert.equal(row.gameState.GM._personalAnnals[player.id].length,1);
     const portable=w.R.PublicHistory.portableWorld(row.gameState.GM);
     assert.equal(portable._personalAnnals[player.id].length,0,'private references are not a portable attachment');
     assert(row.gameState.GM._personalAnnals[player.id].length,'original archive remains intact');
   }
   const content=mirror().content;
   mirror().content+=' 不同原信';
   assert.equal(at().length,0);assert.equal(RawBio(c,player.name).length,0);
   mirror().content=content;assert.equal(at().length,1);
   assert(wire.every(x=>!x.includes(content)&&!x.includes('实际春耕公库请示')&&!x.includes('原受理回函')));
   assert.equal(publicResult(),'[]');
   assert.equal((g._publicTreasuryTransfers||[]).length,0);
   assert.deepEqual(g.officeTree.map(row=>row.publicTreasury.money.stock).slice(0,2),[80,0]);
   assert.equal(mirror()._playerRead,false,'historic projection is not opening a live letter');
   require('./smoke-referee-portable-memos').restoreFixture(c);
   c._$=()=>({style:{},classList:{add(){},remove(){}},value:''});
   const grant=B.offerArchiveResume();assert(grant);
   const fullLoad=c.fullLoadGame;
   c.fullLoadGame=async(...args)=>{try{return await fullLoad(...args);}catch(e){w.errors.push(e.stack);throw e;}};
   assert.equal(await B.reopenArchive(grant,()=>true),true,w.errors.slice(-8).join('\n'));
   const reopened=c.GM;
   assert.notEqual(reopened,g);
   assert.equal(c.TM.PerspectiveInfer.getPersonalAnnals(reopened,player.id).length,1,'reopen retains the real addressed fact');
   assert.equal((await checked()).state,'committed',w.errors.slice(-7).join('\n'));
   for(const row of await slots())assert.equal(row.gameState.GM._personalAnnals[player.id].length,1,'a following turn never claims the same receipt again');
 }
 assert.equal(w.online(),0);
 console.log('PASS real non-sovereign referee native office acceptance stays recipient-only and does not approve or pay',mode);
}
function RawBio(c,name){
 c.TMZhi ||= {__parts:{adaptChar:row=>row}};
 const src=fs.readFileSync(path.join(__dirname,'../ui/adapter/bio.js'),'utf8').replace(/^import .*$/gm,'').replace(/^export /gm,'');
 return vm.runInContext('(function(num,turnTag){'+src+';return person;})',c)(String,String)(name).personalAnnals;
}
async function softEndings(){
 for(const settle of ['now','late'])for(const view of ['same','borrowed','returned']){
  const w=await enter(),{B,c,db,game}=w,notices=[],after=[];
  const app=file=>fs.readFileSync(path.join(__dirname,'../ui/adapter',file),'utf8');
  const endgame=app('endgame.js').replace(/^import .*$/gm,'').replace(/^export /gm,'');
  vm.runInContext('(function(bus,claimOverlays){'+endgame+'\n})',c)({
   on:noop,emit:kind=>notices.push(kind)
  },noop);
  const setView=app('game.js').split('function setViewAs(ref)')[1].split('function observe(')[0];
  const choose=vm.runInContext('(function(bus){let viewAs=null;const rehearse=()=>TM.Referee.Rehearsal;'+
   'const perspective=()=>({previewing:!!viewAs});function setViewAs(ref)'+setView+'\nreturn setViewAs;})',c)({emit:noop});
  const timer=c.setTimeout;
  c.setTimeout=(f,ms,...args)=>{if(ms===600){after.push(()=>f(...args));return 0;}return timer(f,ms,...args);};
  const ordinaryHistory=JSON.stringify([{sid:'ordinary-fixture',turns:8,notice:'ordinary shelf'}]);
  w.worldBooks.storage.setItem('tm_playHistory',ordinaryHistory);
  const archive=()=>JSON.parse(w.worldBooks.storage.getItem('tm_referee_'+id+'_tm_playHistory')||'[]');
  game._gameOver={type:'dynasty_change',turn:1,region:'测试州',leader:'合成角色'};
  if(settle==='late'){
   const disk=w.worldBooks.backings.get('tianming_referee_rehearsal_v1_'+id);
   disk.options.holdWrites=true;disk.options.abortThrows=true;
   const pending=()=>disk.transactions.find(t=>t.mode==='readwrite'&&!t.aborted&&!t.finished);
   const run=B.run(B.request().ticket);
   await tick();pending().complete();await tick();
   const tx=pending();assert(tx);
   assert.equal(db.fire(60000),1);assert.equal(db.fire(5000),1);
   assert.equal((await run).state,'unconfirmed',w.errors.join('\n'));
   assert.deepEqual(archive(),[]);assert.equal(after.length,0);
   if(view!=='same')choose('other-seat');
   if(view==='returned')choose(null);
   tx.complete();await tick();await c.TM.Endturn.SaveReconcile.check();
   assert.equal(c.TM.Endturn.SaveReconcile.status().state,'committed',w.errors.join('\n'));
  }else{
   assert.equal((await B.run(B.request().ticket)).state,'committed',w.errors.join('\n'));
   if(view!=='same')choose('other-seat');
   if(view==='returned')choose(null);
  }
  assert.deepEqual(archive(),[]);assert.equal(after.length,1);
  assert.equal(game._gameOver._shown,true);
  assert.deepEqual(notices,[]);
  const before=w.asks();
  after[0]();await tick();
  assert.deepEqual(notices,[],'the real endgame bridge is never invoked for an isolated ending');
  assert.deepEqual(w.feedback.filter(([kind])=>kind==='game:turn-result'||kind==='kernel:toast'),[]);
  assert.equal(w.asks(),before);assert.equal(w.online(),0);
  assert.equal(w.worldBooks.storage.getItem('tm_playHistory'),ordinaryHistory);
  const own=archive();assert.equal(own.length,1);
  assert.equal(own[0].turns,2);assert.equal(own[0].outcome,'民变席卷 · 改朝换代');
  after[0]();assert.deepEqual(archive(),own,'the original playthrough archive prevents a duplicate');
  const saved=await Promise.all(['autosave','slot_0'].map(k=>db.api.load(k)));
  assert(saved.every(row=>row.turn===2&&row.gameState.GM._gameOver._shown===true));
 }
}
async function draftAndCustody(){
 const w=await enter(),{B,c,R,game}=w;
 c.load('tm-referee-custody.js');
 const previous=c.callAI,priorProfile=c.P.ai.key;
 // The original NPC registration checks for a configured port. Use a fake
 // marker only in this VM, and only with the offline stub replacing callAI.
 c.P.ai.key='not-a-credential-fixture';c.callAI=async()=>JSON.stringify({actions:[cash]});
 try{
  const q=await R.Pending.planForTrial('甲国',{actorId:'a',actingPositionId:'pa',sourceId:'fixture:while-drafting',maxAttempts:1});
  assert.equal(q.reviewReady,true,JSON.stringify(q));
 }finally{c.callAI=previous;c.P.ai.key=priorProfile;}
 assert.equal(c.P.ai.key,'');
 const original=JSON.stringify(game._npcActionState);
 assert.equal(B.request().custodyReview,false);
 game.turn+=2;
 game._savedEdictDrafts={'edict-pol':'unsubmitted test draft'};
 const offer=B.request();
 assert.equal(offer.ready,false);assert.equal(offer.ticket,undefined);
 assert.deepEqual([...offer.draftKinds],['order']);assert.equal(offer.custodyReview,true);
 assert.doesNotMatch(JSON.stringify(offer),/while-drafting|unsubmitted|甲州/);
 assert.equal(R.Custody.needsReview(),true);
 assert.equal(JSON.stringify(game._npcActionState),original);
 assert.deepEqual(balances(c),[100,70,80]);assert.equal(w.factories(),0);assert.equal(w.online(),0);
 game.chars.find(x=>x.id===game.playerCharacterId)._captured=true;
 assert.equal(B.request().custodyReview,undefined);
}
async function previewFailureNotStop(){
 const w=await enter(),{B,game}=w;
 w.hook((_conv,opts)=>{if(opts.id==='referee-chronicle')throw Error('fixture ordinary fixed narration failure');});
 const outcome=await B.run(B.request().ticket);
 assert.equal(outcome.state,'rolled-back',w.errors.join('\n'));
 assert.equal(outcome.sameView,true);assert.equal(outcome.stopped,undefined);
 assert.equal(game.turn,1);assert.equal(await w.db.api.load('autosave'),null);
}
module.exports={pages,enter,isolatedArchive,cancelled,startupProfile,ordinaryHandoffs,staleTicketOnShelfWait,restoredLate,committedLateRecord,nonSovereign,personalOfficeReceipt,softEndings,draftAndCustody,previewFailureNotStop,originalFeedback};
