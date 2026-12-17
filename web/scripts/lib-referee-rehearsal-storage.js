'use strict';
// No actual player data: synthetic IDB pages sharing one local origin and real original turn.
const vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const assert=require('node:assert/strict');
const {setup,cash,seat,balances}=require('./smoke-referee-intake');
const {scripted}=require('./verify-referee-turn-official');
const {fixture,tick}=require('./lib-storage-read-deadlines');
const sid='sc-tang840-840', gameKeys=['autosave','slot_0','pre_endturn'], noop=()=>{};
const id='7'.repeat(32);
function pages(){
 const names=[],backings=new Map(),backing=()=>fixture();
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
   localStorage:storage,indexedDB:disabled?undefined:simulatedOrigin};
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
async function enter({worldBooks=pages(),shelf=id,sovereign=true,accounting=false,partial='',carryOriginal=false,startInMenu=false,scenario=sid}={}){
 const sid=scenario,c=setup(),g=c.GM,R=c.TM.Referee,db=worldBooks.tab(shelf),errors=[],notices=[],feedback=[];
 await db.api.open();
 Object.assign(g,{sid,_campaignId:'old-menu-shell',_timelineId:'old-menu-timeline',running:false,busy:false,
   turn:1,shijiHistory:[],balance:100});
 Object.assign(c.P,{ai:{key:'',secondary:{key:''}},time:{daysPerTurn:30},meta:{v:'fixture'},scenarios:[]});
 const ch={id:'own-actor',name:sovereign?'元首':'仕宦者',factionId:'fa',faction:'甲国',role:sovereign?'headOfState':'official',isPlayer:true,alive:true};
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
 if(partial||carryOriginal)c.load('tm-sim-time.js');
 else c.TM.SimTime={prepare:()=>{},read:()=>({pending:{fromTurn:c.GM.turn,fromDay:0,toDay:30,kind:'turn'}})};
 if(!sovereign)c.load('tm-perspective-infer.js');
 originalFeedback(c,{emit:(kind,data)=>feedback.push([kind,data])});
 c.TM.ImperialOrders={tick:noop};
 Object.assign(c,{initDataListeners:noop,findScenarioById:()=>null,_ensureGMDefaults:noop,_ensurePDefaults:noop,_tmHasOwn:(o,k)=>o&&Object.hasOwn(o,k),
    _tmStripAiKeyInPlace:p=>{delete p.ai;return p;},_tmAdoptCommittedWorldSnapshot:()=>true,_tmRequestEndTurnDesktopAutoSaveFlush:noop,
    _runPreSubmitPartyClassCalibration:()=>{throw Error('legacy calibration')},_endTurn_aiInfer:()=>{throw Error('legacy infer')},
    _endTurn_updateSystems:async()=>{
      const interval=partial||carryOriginal?c.TM.SimTime.prepare(c.GM):null;
      c.GM.turn++;
      if(interval)c.TM.SimTime.commit(c.GM,interval);
    },_endTurn_init:()=>({})});
 c.TM.Endturn.AgentMode={run:async()=>{throw Error('legacy agent')}};
 let replyHook=null;
 const B=R.Rehearsal;
 const source='fixture:own-execution';
 const large=partial==='written';
 if(large){
  for(const [i,n] of [[0,1000],[1,700]]){
   const cell=g.adminHierarchy.fa.divisions[i].publicTreasury.money;
   Object.assign(cell,{stock:n,available:n,quota:n});
  }
 }
 assert.equal((await B.stage(sid,({turn})=>{
   factories++;
   const execute=accounting&&turn===2;
   const at=carryOriginal?(turn===3?{source:'fixture:independent-appointment',tool:'fillVacancy'}:
     turn===5?{source,tool:'transferPublic',own:true}:{}):{own:!!execute&&sovereign,...(execute?{source,tool:'transferPublic',partial}:{})};
   const workload=scripted(c,at);
   return async(conv,opts)=>{
     fixtureRequests++;
     const alternate=replyHook&&await replyHook(conv,opts,fixtureRequests);
     return alternate||workload.judge(conv,opts);
   };
 })).ok,true);
 const game={...g,running:true,_isFreshNewGame:true,_campaignId:'tmc-isolated-test',_timelineId:'tml_isolated_branch'};
 function constructSmallWorld(chosen,epoch){
  assert.equal(chosen,sid);assert.equal(epoch,c._tmStartRequestEpoch);assert.equal(c.GM,g);
  game.saveName=g.saveName;
  c.GM=game;B.constructed(chosen,epoch,game);
 }
 if(!startInMenu){
  const grant=await B.begin(sid);
  assert(grant&&B.expect(grant));c._tmStartRequestEpoch=1;
  constructSmallWorld(sid,1);
  assert(await B.bind(grant));
 }
 async function enroll(plan,faction,actorId,action,sourceId,reviewReady=true){
  const reply=c.callAI;c.callAI=async()=>JSON.stringify({actions:[action]});
  // Change only the fixture's planning-port availability for the original registration.
  const method=c.TM.FactionNpcSettings.isAiPrecisionEnabled;
  c.TM.FactionNpcSettings.isAiPrecisionEnabled=()=>true;
  try{
   const q=await plan(faction,{actorId,actingPositionId:action.actingPositionId,sourceId,maxAttempts:1});
   assert.equal(q.queued,true,JSON.stringify(q));
   assert.equal(q.reviewReady,reviewReady,JSON.stringify(q));
  }finally{c.TM.FactionNpcSettings.isAiPrecisionEnabled=method;c.callAI=reply;}
 }
 if(accounting){assert(!startInMenu);await enroll(R.Pending.planForTrial,'甲国','a',large?{...cash,amounts:{money:600}}:cash,source);}
 return {c,game,B,R,db,errors,notices,feedback,worldBooks,enroll,online:()=>online,asks:()=>fixtureRequests,factories:()=>factories,hook:f=>{replyHook=f;},
  constructSmallWorld:startInMenu?constructSmallWorld:undefined};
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
async function stopBeforeOpening(){
 for(const {stop,late} of [{stop:true,late:'ok'},{stop:true,late:'error'},{stop:false,late:'ok'}]){
  const w=await enter(),{B,game,db,c}=w,notices=[];
  const disk=w.worldBooks.backings.get('tianming_referee_rehearsal_v1_'+id), gen=c._tmLoadGen;
  const mark=disk.requests.length;
  disk.options.holdReads=(kind,store)=>kind==='getAll'&&store==='saveMetadata';
  const offer=B.request();
  const run=B.run(offer.ticket,{onCommitted:()=>notices.push('committed'),onRestored:()=>notices.push('restored'),
    onProgress:stage=>notices.push(stage)});
  await tick();
  const first=disk.requests.slice(mark).find(r=>r.kind==='getAll'&&r.store==='saveMetadata');
  assert(first&&first.tx.mode==='readonly','the original shelf metadata read is outstanding');
  if(stop)assert(B.stop(offer.ticket));else B.retire();
  let timer;
  const deadline=new Promise(r=>{timer=setTimeout(()=>r({state:'still-waiting-on-read'}),120);});
  const status=await Promise.race([run,deadline]);clearTimeout(timer);
  assert.equal(status.state,stop?'stopped-before-start':'blocked','stop releases a read-only check without waiting for the pending read');
  assert.equal(status.sameView,stop);
  assert.equal(c._tmLoadGen,gen);assert.equal(game.turn,1);assert.equal(game.busy,false);
  assert.equal(w.asks(),0);assert.equal(w.factories(),0);
  assert.deepEqual(notices,[]);
  assert.deepEqual(await Promise.all(gameKeys.map(k=>db.api.load(k))),[null,null,null]);
  assert.equal((await B.run(offer.ticket)).state,'blocked','the cancelled ticket stays used');
  assert.equal(B.request().ready,stop,'only the same active rehearsal can confirm again');
  // The new click uses the original metadata reader. An earlier read that
  // proves nothing or fails late cannot start a turn or interfere with it.
  disk.options.holdReads=false;
  const fresh=stop&&B.run(B.request().ticket);
  if(late==='ok')first.succeed();else first.fail(Error('fixture metadata failed after stop'));
  if(fresh){
   assert.equal((await fresh).state,'committed',w.errors.join('\n'));
   assert.equal(w.factories(),1);
   assert(disk.requests.slice(mark).filter(r=>r.kind==='getAll'&&r.store==='saveMetadata').length>=2,
     'the new confirmation still checks the original shelf');
   assert.deepEqual((await Promise.all(gameKeys.map(k=>db.api.load(k)))).map(s=>s.turn),[2,2,1]);
  }else{
   await tick();assert.equal(w.factories(),0);assert.equal(game.turn,1);
  }
  assert.equal(w.online(),0);
 }
 console.log('PASS stop before the original recovery point, late metadata read and fresh explicit confirmation');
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
 const run=B.run(offer.ticket,{onCommitted:(turn,locate,count)=>receipts.push([turn,locate,count])});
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
  assert.equal(receipts[0][2](),0,'late recovery proves a genuine zero count');
 }
 assert.deepEqual(w.feedback.filter(([kind])=>kind==='game:turn-result'||kind==='kernel:toast'),[]);
 assert.equal(w.asks(),asks);
 const saved=await Promise.all(['autosave','slot_0'].map(k=>db.api.load(k)));
 assert(saved.every(row=>row.turn===2&&row.gameState.GM.shijiHistory.some(s=>s.turn===1&&s.refereeHistory===w.R.PublicHistory.copyTag)));
 B.retire();if(locate){assert.equal(locate(),null);assert.equal(receipts[0][2](),null);}
 await c.TM.Endturn.SaveReconcile.check();assert.equal(receipts.length,stage==='retired'?0:1);
 }
}
async function accountingFeedback(){
 for(const sovereign of [true,false]){
  const w=await enter({sovereign,accounting:true}),{B,c,db,game}=w,notes=[];
  const collect={onCommitted:(turn,_locate,count)=>notes.push({turn,count})};
  assert.equal((await B.run(B.request().ticket,collect)).state,'committed',w.errors.join('\n'));
  assert.equal(notes[0].count(),0,'not yet due does not count');
  const r=await B.run(B.request().ticket,collect);
  assert.equal(r.state,'committed',w.errors.join('\n'));
  assert.deepEqual(balances(c),[40,130,80]);
  assert.equal(notes[1].count(),sovereign?1:0,'count is the narrator’s view, not the global receipts count');
  assert.equal(notes[0].count(),null,'one-turn-old locator cannot report the next period');
  assert.equal(game._publicTreasuryTransfers.length,1);
  const receipt=game._npcActionState.receipts[JSON.stringify(['fixture:own-execution:0','execute'])];
  assert(receipt);
  if(sovereign){
   const review=game._npcActionState.politicalPending.find(p=>p.status==='completed').result.review;
   const before=review.receipt;review.receipt='not-this-one';
   assert.equal(notes[1].count(),null,'a mismatched live receipt is not a true zero');
   review.receipt=before;assert.equal(notes[1].count(),1);
  }
  for(const key of ['autosave','slot_0']){
   const saved=(await db.api.load(key)).gameState.GM;
   assert.equal(saved.turn,3);
   assert.equal(saved._publicTreasuryTransfers.length,1);
   assert(!Object.hasOwn(saved,'visibleReceiptCount'));
   if(sovereign)assert.doesNotMatch(JSON.stringify(w.R.PublicHistory.publicTurn(saved.shijiHistory.at(-1))),/实存|fixture:own-execution/);
  }
  assert.equal(w.online(),0);
  B.retire();assert.equal(notes[1].count(),null);
 }
 console.log('PASS real turn and dual slots distinguish original visible receipts, true zero, and retired or unproved presentation');
}
async function partialRound(){
 for(const partial of ['public','facet','written']){
  const w=await enter({accounting:true,partial}),{B,c,db,game,R}=w,notes=[];
  const run=()=>B.run(B.request().ticket,{onCommitted:(turn,_locate,count,outcome)=>notes.push({turn,count,outcome})});
  const issue={id:'fixture-public-canal',visibility:'public',title:'待核渠册',description:'先按段查原有的工簿。',status:'pending',raisedTurn:1};
  game.currentIssues=[issue];
  assert.equal((await run()).state,'committed',w.errors.join('\n'));
  const next=await run();
  const saved=await Promise.all(['autosave','slot_0'].map(k=>db.api.load(k)));
  const expected=partial==='written'?[400,1300,80]:[40,130,80];
  const facets=partial==='facet'?[0]:partial==='written'?[2]:[];
  const pre=(await db.api.load('pre_endturn')).gameState.GM;
  const oldDay=c.TM.SimTime.now(pre);
  assert.equal(next.state,'committed',w.errors.join('\n'));
  assert.equal(notes.length,2);assert.equal(notes[1].count(),1);
  assert.equal(notes[1].outcome?.(),partial==='public','verified public failure is distinct from the successful receipt');
  assert.deepEqual(balances(c),expected);
  assert.equal(game.turn,pre.turn+1,'one original turn advances');
  assert.equal(c.TM.SimTime.now(game),oldDay+30,'the native clock commits a single 30-day interval');
  for(const row of saved){
   const g=row.gameState.GM;
   assert.equal(g.turn,3);
   assert.equal(g._publicTreasuryTransfers.length,1);
   assert.equal(g._publicTreasuryTransfers[0].result.paid.money,partial==='written'?600:60);
   assert.equal(c.TM.SimTime.now(g),oldDay+30,'both ordinary save slots carry the advanced date');
   assert.deepEqual(Array.from(g._refereeUnresolvedFacets?.facets||[]),facets);
   assert.equal(g.currentIssues.filter(x=>x.id===issue.id&&x.status==='pending').length,1);
   assert.doesNotMatch(JSON.stringify(R.PublicHistory.publicTurn(g.shijiHistory.at(-1))),/待核渠册|fixture-public-canal|已经办妥/);
  }
  let reviewed=false;
  const priorDisplay=partial==='facet'?'各方势力':partial==='written'?'财计':'';
  w.hook((conv,opts)=>{
   if(opts.id==='referee-turn'&&!reviewed){
    reviewed=true;
    if(priorDisplay)assert.match(conv.messages[0].text,new RegExp('上期未明·必审·'+priorDisplay));
    else assert.doesNotMatch(conv.messages[0].text,/上期未明/);
   }
  });
  assert.equal((await run()).state,'committed',w.errors.join('\n'));
  assert(reviewed);assert.equal(game._refereeUnresolvedFacets,undefined,'complete verification ages out the prior note');
  assert.equal(c.TM.SimTime.now(game),oldDay+60,'next interval proceeds normally');
  assert.equal(game._publicTreasuryTransfers.length,1);
  assert.equal(notes.at(-1).outcome?.(),false,'the old failure is not a new failure on the next turn');
  assert.equal(w.online(),0);
 }
 console.log('PASS unresolved public matter or one unverified face does not block one settlement; 800 in prose never changes 600 in the verified original ledger');
}
async function nonSovereign(){
 const w=await enter({sovereign:false}),{B,c,game,db}=w,noticed=[];
 c.load('tm-clock.js');
 assert.equal(c.TM.Clock.getState(game).enabled,false);
 assert.equal(game.clock.inferenceSeq,0,'original official clock-disabled fresh world');
 assert.equal(c.TM.PerspectiveInfer.isSovereignMode(game),false);
 const result=await B.run(B.request().ticket,{onCommitted:(turn,locate)=>noticed.push([turn,locate()])});
 assert.equal(result.state,'committed',w.errors.join('\n'));
 assert.equal(game.shijiHistory.length,0,'a clerk has no new entry in the public chronicle');
 const own=game._personalAnnals[game.playerCharacterId];
 assert.deepEqual(Array.from(own,x=>[x.turn,x.inferenceSeq]),[[1,1]],'one traditional turn must have one page in the player career');
 assert.deepEqual(noticed,[[2,null]]);
 assert.deepEqual(w.feedback.filter(([kind])=>kind==='game:turn-result'||kind==='kernel:toast'),[]);
 const saved=await Promise.all(['autosave','slot_0'].map(k=>db.api.load(k)));
 assert(saved.every(row=>row.turn===2&&row.gameState.GM.shijiHistory.length===0&&row.gameState.GM._personalAnnals[game.playerCharacterId].length===1));
 game.clock.inferenceSeq=17; // a disabled clock can retain an older sequence
 assert.equal((await B.run(B.request().ticket)).state,'committed',w.errors.join('\n'));
 assert.deepEqual(Array.from(game._personalAnnals[game.playerCharacterId],x=>[x.turn,x.inferenceSeq]),[[1,1],[2,2]]);
 const record=(await db.api.load('slot_0')).gameState.GM;
 const oldWindow=globalThis.window;
 try{
  globalThis.window={GM:record,P:c.P,TM:c.TM,TMZhi:{__parts:{adaptChar:x=>x}}};
  const bio=await import(require('node:url').pathToFileURL(path.join(__dirname,'../ui/adapter/bio.js')).href);
  const player=record.chars.find(x=>x.id===record.playerCharacterId);
  const rows=bio.person(player.name).career.filter(x=>x.tag==='年谱');
  assert.equal(rows.length,2,'the actual player career reader receives two separate rounds without duplicates');
  assert(rows.every(x=>x.desc===w.R.PublicHistory.text));
 }finally{if(oldWindow===undefined)delete globalThis.window;else globalThis.window=oldWindow;}
 console.log('PASS no-clock official clerk gets one personal annal per actual traditional round in both slots');
}
async function classSettlement(){
 async function start(){
  const w=await enter({partial:'class'}),{c,game}=w;
  c.load('tm-class-engine.js');
  game.engineConstants={...game.engineConstants,recentPolicyDecay:0.25};
  game.population={national:{mouths:100},byClass:{craft:{mouths:40}}};
  game.classes=[{id:'fixture-crafts',name:'试卷工匠',satisfaction:40,influence:30,unrestLevels:{revolt:32},
    revoltState:{phase:'brewing',turns:10,lastTurn:0,note:'局势趋紧'},
    populationView:{schema:'tm-class-population-view/1',source:'classBuckets',weights:{craft:1}}}];
  game.partyState={'试卷政派':{recentPolicyWin:8,recentPolicyLose:4}};
  return w;
 }
 const w=await start(),{B,c,game,db}=w;
 const run=()=>B.run(B.request().ticket), day=c.TM.SimTime.now(game);
 const checks=(g,round)=>{
  assert.equal(g.turn,round+1);
  assert.equal(c.TM.SimTime.now(g),day+30*round,'advance one original interval each time');
  const cls=g.classes[0], party=g.partyState['试卷政派'];
  const phase=round===1?'brewing':'uprising';
  assert.equal(cls.revoltState.turns,10+round,'one tick of the original social clock per round');
  assert.equal(cls.revoltState.phase,phase);
  assert.equal(cls.revoltState.lastTurn,round);
  assert.equal(cls._populationMouths,40,'original class ledger reads the existing headcount');
  assert.equal(g.population.byClass.craft.mouths,40,'observation does not write new population');
  assert.equal(party.recentPolicyWin,round===1?6:4.5,'once-only configured decay, without model payload');
  assert.equal(party.recentPolicyLose,round===1?3:2.25);
  assert.equal(party.lastPolicyDecayTurn,round);
  const alerts=g.minxin.alerts.filter(a=>a.id==='class:试卷工匠');
  assert.equal(alerts.length,1);
  assert.equal(alerts[0].turn,round);assert.equal(alerts[0].phase,phase);
  assert.equal(g.minxin.alertResponseLog,undefined,'engine settlement does not invent a response or mark any alert missed');
  assert.doesNotMatch(JSON.stringify(g.shijiHistory.at(-1)),/试卷工匠|试卷政派|起事阶段/);
 };
 for(const round of [1,2]){
  assert.equal((await run()).state,'committed',w.errors.join('\n'));
  checks(game,round);
  for(const slot of ['autosave','slot_0'])checks((await db.api.load(slot)).gameState.GM,round);
 }
 const abort=await start(),ledger=abort.worldBooks.backings.get('tianming_referee_rehearsal_v1_'+id);
 ledger.options.holdWrites=true;
 const pending=()=>ledger.transactions.find(x=>x.mode==='readwrite'&&!x.aborted&&!x.finished);
 const trying=abort.B.run(abort.B.request().ticket);
 await tick();assert(pending(),'original pre-turn storage write');
 pending().complete();await tick();
 assert(pending(),'original final slots transaction');
 assert.equal(abort.game.classes[0].revoltState.turns,11,'live engine settled before the save');
 pending().abort();await tick();
 assert.equal((await trying).state,'rolled-back',abort.errors.join('\n'));
 assert.equal(abort.game.turn,1);
 assert.equal(abort.game.classes[0].revoltState.turns,10,'failed original commit rolls back the social clock');
 assert.equal(abort.game.partyState['试卷政派'].recentPolicyWin,8);
 assert.equal(await abort.db.api.load('autosave'),null);
 assert.equal(await abort.db.api.load('slot_0'),null);
 assert.equal(w.online(),0);assert.equal(abort.online(),0);
 console.log('PASS original social clock and party score decay settle once per committed referee round, including both save slots');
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
async function reviewWorld(){
 const w=await enter({partial:'timeline'}),{c,game}=w,t=c.TM.Timeline;
 c.P.time.daysPerTurn=2;
 let seed=0.013;c.Math.random=()=>{const value=seed;seed+=0.017;return value;};
 for(const file of ['tm-player-core.js','tm-corruption-engine.js','tm-corruption-cases.js','tm-clock.js','tm-referee-write-case-review.js'])c.load(file);
 assert.equal(c.TM.Clock.getState(game).enabled,false);
 game.evtLog=[];
 c.CorruptionEngine.ensureModel();
 game.corruption.trueIndex=93;game.corruption.supervision.level=25;
 Object.values(game.corruption.subDepts).forEach(x=>{x.true=93;});
 const makeCase=()=>{
  const row=c.CorruptionEngine.generateExposureCase();
  assert(t.caseReviewView(game,row.id));
  return row;
 };
 const originalCase=(days,label)=>{
  const row=makeCase(),seen=t.caseReviewView(game,row.id);
  const x=t.scheduleCaseReview(game,row.id,seen.signature,days,'fixture:'+label);
  assert.equal(x.ok,true,JSON.stringify(x));
  return {row,key:'case-review:'+row.id};
 };
 return {...w,t,originalCase,makeCase};
}
async function caseReviewDeadline(){
 const w=await reviewWorld(),{B,c,game,db,t,originalCase}=w;
 const run=()=>B.run(B.request().ticket);
 // An unrelated review was already queued before the traditional round.
 assert(t.schedule(game,{kind:'deadline',title:'旧普通期限',id:'fixture:existing-review',afterDays:0,visibility:'public'}).ok);
 assert.equal(t.advanceToDay(game,0,{silent:true}).deadlines.length,1);
 const first=originalCase(2,'now'),later=originalCase(5,'later'),privateLater=originalCase(2,'changed');
 privateLater.row.visibility='hidden';
 const other=t.schedule(game,{kind:'deadline',title:'非复核期限',id:'fixture:ordinary-deadline',afterDays:1,
   payload:{overdueNote:'不得由裁判日期扫描执行'}});
 const due=t.schedule(game,{kind:'due',title:'普通兑现',id:'fixture:ordinary-execution',afterDays:1,
   payload:{increment:1}});
 assert(other.ok&&due.ok);
 let effects=0;
 for(const kind of ['deadline','due','arrival'])t.registerHandler(kind,()=>{effects++;return {ok:true};});
 let secondDocket=false,thirdDocket=false;
 const ref=entry=>encodeURIComponent('timeline:'+entry.key);
 w.hook((conv,opts)=>{
  if(opts.id==='referee-turn'&&conv.messages.length===1){
   const docket=conv.messages[0].text;
   assert(!docket.includes(ref(privateLater)));assert(!docket.includes('fixture%3Aordinary'));
   assert(docket.includes('fixture%3Aexisting-review'),'an unrelated earlier review was not dropped');
   if(game.turn===1)assert(!docket.includes(ref(first)));
   if(game.turn===2){assert(docket.includes(ref(first)));secondDocket=true;}
   if(game.turn===3){assert(!docket.includes(ref(later)));thirdDocket=true;}
   if(game.turn===4)assert(docket.includes(ref(later)));
  }
  if(opts.id==='referee-chronicle')assert.equal(JSON.parse(conv.messages[0].text).rows.length,0,'review notice is not an adjudicated effect');
 });
 for(const round of [1,2,3,4]){
  assert.equal((await run()).state,'committed',w.errors.join('\n'));
  const verify=g=>{
   assert.equal(g.turn,round+1);assert.equal(c.TM.SimTime.now(g),2*round);
   assert.equal(g.clock.enabled,false);
   const pending=t.listPendingReview(g),history=g.timeline.history;
   assert.equal(pending.filter(x=>x.id==='fixture:existing-review').length,1);
   for(const [pair,day] of [[first,2],[later,5]]){
    const isDue=2*round>=day,review=pending.filter(x=>x.id===pair.key),rows=history.filter(x=>x.id===pair.key);
    assert.equal(review.length,isDue?1:0,'review queues precisely when its own original date is reached');
    assert.equal(rows.length,isDue?1:0);
    if(isDue){
     assert.equal(review[0].day,day);assert.equal(review[0].resolvedDay,Math.ceil(day/2)*2);
     assert.match(review[0].reason,/未作原案处置/);assert.equal(rows[0].receipt,null);
    }
    assert.equal(g.corruption.activeCases.find(x=>x.id===pair.row.id).status,'pending');
   }
   assert.equal(history.filter(x=>x.id===privateLater.key&&x.status==='invalidated'&&x.visibility==='hidden').length,1);
   assert.equal(history.find(x=>x.id===privateLater.key).summary,'');
   for(const k of ['fixture:ordinary-deadline','fixture:ordinary-execution']){
    assert(g.timeline.entries.some(x=>x.id===k&&x.status==='pending'));assert(!history.some(x=>x.id===k));
   }
  };
  verify(game);
  for(const slot of ['autosave','slot_0']){
   const loaded=(await db.api.load(slot)).gameState.GM;
   verify(loaded);
   const before=JSON.stringify(loaded.timeline);
   assert.equal(t.advanceCaseReviewDeadlines(loaded,c.TM.SimTime.now(loaded)).dueCount,0);
   assert.equal(JSON.stringify(loaded.timeline),before,'same date on the loaded canonical bytes neither requeues nor consumes an original');
  }
 }
 assert(secondDocket&&thirdDocket);
 assert.equal(effects,0);
 assert.equal(w.online(),0);
 console.log('PASS traditional referee advances only original case-review deadlines, with the due matter discoverable next round');
}
async function caseReviewDeadlineRollback(){
 const w=await reviewWorld(),{B,game,db,c,t,originalCase}=w,events=[];
 const caseDue=originalCase(2,'abort');
 c.GameEventBus={emit(name){if(name.startsWith('timeline:'))events.push(name);}};
 const ledger=w.worldBooks.backings.get('tianming_referee_rehearsal_v1_'+id);
 ledger.options.holdWrites=true;
 const pending=()=>ledger.transactions.find(x=>x.mode==='readwrite'&&!x.aborted&&!x.finished);
 const trying=B.run(B.request().ticket);
 await tick();assert(pending(),'original pre-turn storage begins');pending().complete();await tick();
 assert(pending(),'final dual-slot storage begins');
 assert.equal(t.listPendingReview(game).filter(x=>x.id===caseDue.key).length,1);
 assert.deepEqual(events,[],'no tentative notification leaves the uncommitted transaction');
 pending().abort();await tick();
 assert.equal((await trying).state,'rolled-back',w.errors.join('\n'));
 assert.equal(game.turn,1);assert.equal(c.TM.SimTime.now(game),0);
 assert.deepEqual(events,[]);
 assert(t.listPending(game).some(x=>x.id===caseDue.key));
 assert(!t.listPendingReview(game).some(x=>x.id===caseDue.key));
 for(const slot of ['autosave','slot_0'])assert.equal(await db.api.load(slot),null);
 const loaded=(await db.api.load('pre_endturn')).gameState.GM;
 assert(t.listPending(loaded).some(x=>x.id===caseDue.key));
 assert(!t.listPendingReview(loaded).some(x=>x.id===caseDue.key));assert.equal(w.online(),0);
 console.log('PASS aborted original save publishes no deadline and restores the still-pending original');
}
async function caseReviewDeadlineCapacity(){
 const w=await reviewWorld(),{B,game,t,db,originalCase}=w;
 for(let i=0;i<100;i++)assert(t.schedule(game,{kind:'deadline',id:'fixture:older:'+i,afterDays:0}).ok);
 assert.equal(t.advanceToDay(game,0,{silent:true}).deadlines.length,100);
 const old=Array.from(t.listPendingReview(game),row=>row.id);
 const a=originalCase(2,'full-a'),b=originalCase(2,'full-b');
 const run=()=>B.run(B.request().ticket);
 assert.equal((await run()).state,'committed',w.errors.join('\n'));
 assert.equal(game.turn,2);
 assert.deepEqual(Array.from(t.listPendingReview(game),row=>row.id),old,'a full original review shelf must not discard somebody else’s review');
 assert(t.listPending(game).some(x=>x.id===a.key));assert(t.listPending(game).some(x=>x.id===b.key));
 // Existing explicit consumption frees precisely one space. The referee
 // may use it, but does not decide which older entry to remove.
 assert.equal(t.consumePendingReview(game,{ids:[old[0]]}),1);
 assert.equal((await run()).state,'committed',w.errors.join('\n'));
 const expected=[...old.slice(1),a.key];
 for(const g of [game,...await Promise.all(['autosave','slot_0'].map(async k=>(await db.api.load(k)).gameState.GM))]){
  assert.equal(g.turn,3);
  assert.deepEqual(Array.from(t.listPendingReview(g),row=>row.id),expected);
  assert(t.listPending(g).some(x=>x.id===b.key),'a due entry beyond available space retains its original schedule');
 }
 assert.equal(w.online(),0);
 console.log('PASS traditional handoff preserves full prior queues and defers due reviews beyond capacity');
}
async function unresolvedOriginal(){
 const w=await enter({accounting:true,carryOriginal:true}),{B,c,game,db,R}=w;
 c.load('tm-referee-custody.js');
 const source='fixture:own-execution', id=source+':0', other='fixture:independent-appointment';
 const pending=(g=game)=>g._npcActionState.politicalPending.find(p=>p.sourceId===source);
 const frozen=c.TM.PoliticalActions.signature(pending()), origin=pending()._refereeOrigin;
 assert(typeof origin==='string'&&R.Pending.originWitness(pending())===origin);
 const day=c.TM.SimTime.now(game);
 const notes=[];
 const run=()=>B.run(B.request().ticket,{onCommitted:(turn,_locate,count)=>notes.push([turn,count()])});
 const transfer=(from,to,label)=>c.TM.PublicTreasury.transfer({game,from,to,amounts:{money:50},transactionId:'fixture:'+label});
 const oldFlow=(g=game)=>(g._publicTreasuryTransfers||[]).filter(x=>x.id===id+':execute');
 const checkUnresolved=(g,due)=>{
  assert.equal(g.turn,due);
  assert.equal(c.TM.SimTime.now(g),day+30*(due-1),'the original calendar progresses despite the waiting record');
  assert.equal(c.TM.PoliticalActions.signature(pending(g)),frozen,'keep the same waiting original; no replacement dates or record');
  assert.equal(oldFlow(g).length,0,'no old debit, transfer or execution result');
  assert(!g._npcActionState.receipts[JSON.stringify([id,'execute'])]);
  assert.doesNotMatch(JSON.stringify(g.shijiHistory.at(-1)),/own-execution|实存|银60/);
 };
 assert.equal((await run()).state,'committed',w.errors.join('\n'));
 const first=transfer('region:甲州','region:丙州','other-outflow');assert(first.ok,JSON.stringify(first));
 assert.deepEqual(balances(c),[50,70,130]);
 await w.enroll(c.TM.Referee.Pending.planForTrial,'乙国','b',seat,other);
 assert.equal(R.Pending.view(source),null,'on the original review date, there is not enough usable money');
 assert.equal(c.TM.PoliticalActions.flush(),0);
 w.hook((conv,opts)=>{
   if(opts.id==='referee-turn'&&conv.messages.length===1)assert.doesNotMatch(conv.messages[0].text,/fixture(%3A|:)own-execution/);
   if(opts.id==='referee-chronicle')assert.equal(JSON.parse(conv.messages[0].text).rows.length,0,'the narrator neither receives the pending case nor an unrelated foreign receipt');
 });
 for(const due of [3,4,5]){
  const res=await run();
  assert.equal(res.state,'committed',w.errors.join('\n'));
  checkUnresolved(game,due);
  assert.equal(c.TM.PoliticalActions.flush(),0);
  assert.deepEqual(balances(c),[50,70,130]);
  for(const slot of ['autosave','slot_0'])checkUnresolved((await db.api.load(slot)).gameState.GM,due);
  if(due>=4){
   const booked=c.TM.FactionOffices.seat(game,{faction:'fb',positionId:'vb'}).seat.holders[0];
   assert.equal(booked.appointmentId,other+':0','the independent original decision executes while the financial case waits');
  }
 }
 assert.deepEqual(notes.slice(0,4),[[2,0],[3,0],[4,0],[5,0]]);
 const credited=transfer('region:丙州','region:甲州','other-replenishment');assert(credited.ok,JSON.stringify(credited));
 assert.deepEqual(balances(c),[100,70,80]);
 assert.equal(R.Pending.view(source),null,'the ordinary date-limited read does not give the old queue or callers a new execution grant');
 assert.equal(c.TM.PoliticalActions.flush(),0);
 let returned=false;
 w.hook((conv,opts)=>{
  if(opts.id==='referee-turn'&&conv.messages.length===1){
   returned=true;assert.match(conv.messages[0].text,/p\/5\/decision\/fixture%3Aown-execution/);
  }
  if(opts.id==='referee-chronicle'){
   const rows=JSON.parse(conv.messages[0].text).rows;
   assert.equal(rows.length,1);assert.equal(rows[0].id,'r2');
   assert.match(rows[0].fact,/银60.*100→40.*70→130/);
  }
 });
 assert.equal((await run()).state,'committed',w.errors.join('\n'));assert(returned);
 const checkPaid=g=>{
  const row=g._npcActionState.receipts[JSON.stringify([id,'execute'])]?.result;
  assert.equal(row.actionId,id);assert.equal(row.turn,5);assert.equal(row.transfer.paid.money,60);
  assert.equal(oldFlow(g).length,1);
  assert.equal(pending(g).status,'completed');
  assert.equal(pending(g)._refereeOrigin,origin);assert.equal(pending(g).readyTurn,2);
  assert.doesNotMatch(JSON.stringify(g.shijiHistory.at(-1)),/own-execution|实存|银60/);
 };
 checkPaid(game);assert.deepEqual(balances(c),[40,130,80]);
 assert.deepEqual(notes.at(-1),[6,1]);
 w.hook(null);
 assert.equal(c.TM.PoliticalActions.flush(),0);
 assert.equal((await run()).state,'committed',w.errors.join('\n'));
 checkPaid(game);assert.deepEqual(balances(c),[40,130,80]);
 for(const slot of ['autosave','slot_0'])checkPaid((await db.api.load(slot)).gameState.GM);
 assert.equal(w.online(),0);
 console.log('PASS old original waits through three committed turns, then the same referee docket settles it once when the original treasury proves enough cash');
}
async function unresolvedWithoutEnrollmentProof(){
 const w=await enter({carryOriginal:true}),{B,c,game,db,R}=w;
 const source='fixture:state-zero-quota', row=()=>game._npcActionState.politicalPending.find(p=>p.sourceId===source);
 const money=game.adminHierarchy.fa.divisions[0].publicTreasury.money;
 money.quota=0; // explicit in-game treasury terms, not an absent quota
 await w.enroll(R.Pending.planForTrial,'甲国','a',cash,source,false);
 assert(R.Pending.originWitness(row()));assert.equal(row()._reviewProof,undefined);
 const original=c.TM.PoliticalActions.signature(row());
 for(const next of [2,3,4]){
  if(next===4)money.quota=100; // later funds/terms do not create missing enrollment proof
  if(next===3)await w.enroll(R.Pending.planForTrial,'乙国','b',seat,'fixture:independent-appointment');
  const result=await B.run(B.request().ticket);
  assert.equal(result.state,'committed',w.errors.join('\n'));
  assert.equal(game.turn,next);assert.equal(c.TM.SimTime.now(game),30*(next-1));
  assert.equal(c.TM.PoliticalActions.signature(row()),original);
  assert.equal(c.TM.PoliticalActions.flush(),0);
  assert.deepEqual(balances(c),[100,70,80]);
  assert(!game._publicTreasuryTransfers?.some(x=>x.id===source+':0:execute'));
  for(const slot of ['autosave','slot_0']){
   const before=(await db.api.load(slot)).gameState.GM;
   assert.equal(before.turn,next);
   assert(!before._npcActionState.receipts[JSON.stringify([source+':0','execute'])]);
  }
 }
 assert.equal(w.online(),0);
 console.log('PASS an original admitted under explicit zero quota stays unresolved; later quota is not proof of an earlier valid grant');
}
async function unresolvedIntegrity(){
 const source='fixture:own-execution', id=source+':0';
 for(const defect of ['duplicate','stamped','changed']){
  const w=await enter({accounting:true,carryOriginal:true}),{B,c,game,db}=w;
  const records=()=>game._npcActionState.politicalPending;
  assert.equal((await B.run(B.request().ticket)).state,'committed');
  if(defect==='duplicate'){
   records().push(structuredClone(records()[0]));
  }else if(defect==='stamped'){
   const debited=c.TM.PublicTreasury.transfer({game,from:cash.fromAccount,to:cash.toAccount,amounts:{money:60},transactionId:id+':execute'});
   assert(debited.ok,JSON.stringify(debited));
  }else{
   const shortage=c.TM.PublicTreasury.transfer({game,from:cash.fromAccount,to:'region:丙州',amounts:{money:50},transactionId:'fixture:absent-balance'});
   assert(shortage.ok);
   w.hook((_conv,opts)=>{
    if(opts.id==='referee-chronicle')records()[0].decision.actions[0].amounts.money=1;
   });
  }
  const original=c.TM.PoliticalActions.signature(records()), bank=balances(c), before=w.asks();
  assert.equal(c.TM.PoliticalActions.flush(),0);
  assert.equal((await B.run(B.request().ticket)).state,'rolled-back',w.errors.join('\n'));
  assert.equal(game.turn,2);assert.equal(c.TM.SimTime.now(game),30);
  assert.equal(c.TM.PoliticalActions.signature(records()),original,'never republish a newly corrupted pending record');
  assert.deepEqual(balances(c),bank,'a conflicting original receipt does not cause a second debit');
  for(const slot of ['autosave','slot_0']){
   const g=(await db.api.load(slot)).gameState.GM;
   assert.equal(g.turn,2);assert.equal(g._npcActionState.politicalPending.length,1);
   assert(!g._publicTreasuryTransfers?.some(x=>x.id===id+':execute'),'the previous canonical slot remains intact');
  }
  if(defect==='changed'){
   assert(w.asks()>before);assert.match(w.errors.join('\n'),/留待复核的原决定或其凭据/);
  }else{
   assert.equal(w.asks(),before);assert.match(w.errors.join('\n'),/以前接管的原决定或执行凭据有异/);
  }
  assert.equal(w.online(),0);
 }
 console.log('PASS duplicate pending originals, conflicting executed receipt and same-turn source drift are not accepted as ordinary uncertainty');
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
 assert.equal(B.request().custodyReview,undefined);
 game.turn+=2;
 game._savedEdictDrafts={'edict-pol':'unsubmitted test draft'};
 const offer=B.request();
 assert.equal(offer.ready,false);assert.equal(offer.ticket,undefined);
 assert.deepEqual([...offer.draftKinds],['order']);assert.equal(offer.custodyReview,undefined);
 assert.doesNotMatch(JSON.stringify(offer),/while-drafting|unsubmitted|甲州/);
 assert.equal(R.Custody.needsReview(),true);
 assert.equal(JSON.stringify(game._npcActionState),original);
 assert.deepEqual(balances(c),[100,70,80]);assert.equal(w.factories(),0);assert.equal(w.online(),0);
 game.chars.find(x=>x.id===game.playerCharacterId)._captured=true;
 assert.equal(B.request().custodyReview,undefined);
}
async function invalidChronicleWithoutPublicDecree(){
 for(const sovereign of [true,false]){
  const w=await enter({sovereign,accounting:true,partial:'nonpublic-chronology'}),{B,c,game,db}=w;
  assert.equal((await B.run(B.request().ticket)).state,'committed',w.errors.join('\n'));
  assert.equal(c.TM.SimTime.now(game),30);
  let calls=0,notices=0;
  w.hook((conv,opts)=>{
   if(opts.id!=='referee-chronicle')return;
   calls++;assert.deepEqual(balances(c),[40,130,80],'the internal accounting action independently succeeded');
   const viewer=JSON.parse(conv.messages[0].text).rows;
   assert.equal(viewer.length,sovereign?1:0);
   if(sovereign)assert.match(viewer[0].fact,/实存/);
   const text='{"order":["no-such-receipt"],"style":"annal"}';
   return {ok:true,text,assistant:{role:'assistant',text,toolCalls:[]},stop:'end'};
  });
  const result=await B.run(B.request().ticket,{onCommitted:()=>notices++});
  assert.equal(result.state,'rolled-back',w.errors.join('\n'));
  assert.equal(calls,1);assert.equal(notices,0);
  assert.equal(game.turn,2);assert.equal(c.TM.SimTime.now(game),30);
  assert.deepEqual(balances(c),[100,70,80]);assert.equal(game._publicTreasuryTransfers?.length||0,0);
  for(const slot of ['autosave','slot_0']){
   const x=(await db.api.load(slot)).gameState.GM;
   assert.equal(x.turn,2);assert.equal(x._publicTreasuryTransfers?.length||0,0);
  }
  assert.equal(w.online(),0);
 }
 console.log('PASS a limited-knowledge treasury receipt or empty narrator view cannot use the public-decree neutral-history path');
}
async function previewFailureNotStop(){
 const w=await enter(),{B,game}=w;
 w.hook((_conv,opts)=>{if(opts.id==='referee-chronicle')throw Error('fixture ordinary fixed narration failure');});
 let reported=false;
 const outcome=await B.run(B.request().ticket,{onCommitted:()=>{reported=true;}});
 assert.equal(outcome.state,'rolled-back',w.errors.join('\n'));
 assert.equal(reported,false,'no receipt caption for failed narration');
 assert.equal(outcome.sameView,true);assert.equal(outcome.stopped,undefined);
 assert.equal(game.turn,1);assert.equal(await w.db.api.load('autosave'),null);
}
module.exports={enter,reviewWorld,isolatedArchive,cancelled,startupProfile,ordinaryHandoffs,staleTicketOnShelfWait,stopBeforeOpening,restoredLate,committedLateRecord,accountingFeedback,partialRound,nonSovereign,classSettlement,softEndings,caseReviewDeadline,caseReviewDeadlineRollback,caseReviewDeadlineCapacity,unresolvedOriginal,unresolvedWithoutEnrollmentProof,unresolvedIntegrity,draftAndCustody,previewFailureNotStop,invalidChronicleWithoutPublicDecree,originalFeedback};
