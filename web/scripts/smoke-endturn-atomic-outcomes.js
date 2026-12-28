// Exercise the real new UI, inference callback, pipeline, transaction, record and storage owners.
// Offline: fake model, minimal world, virtual timers, and the repo's in-memory IndexedDB fixture.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const { fixture, tick, ROOT } = require('./lib-storage-read-deadlines');
const scripts = new Map(), sources = new Map();
function read(file) {
  if (!sources.has(file)) sources.set(file,fs.readFileSync(path.join(ROOT,file),'utf8'));
  return sources.get(file);
}
const story = '时政记：诏修桥梁，民复其业。';
const slots = ['autosave', 'slot_0'];
const cases = [];
const test = (name, run) => cases.push({ name, run });
const noop = () => {};
const hooks = () => ({ register: noop, registerFragment: noop, execute: async () => {} });
function installUI(c) {
  const load = (name, exports) => {
    const code = read('ui/' + name + '.js').replace(/^import .*$/gm, '').replace(/^export /gm, '');
    return vm.runInContext('(()=>{\n' + code + '\nreturn {' + exports + '};})()', c, { filename: name });
  };
  c.bus = load('core/bus', 'bus').bus;
  c.edict = load('adapter/edict', 'draft,setDraft,inject,installBridge,clearDraft');
  c.letters = load('adapter/letters', 'draft,setDraft,installBridge');
  Object.assign(c, {
    waitKernel: noop, disableLegacyStyles: noop, installKernelBridge: noop, setGameSurface: noop,
    setHantNames: noop, warmHant: noop, select: { armPeopleCache: noop }, volume: noop, fitFor: noop,
    clock: { installClockBridge: noop, state: () => ({ enabled: false }) }
  });
  for (const name of ['config','audience','offices','fiscal','court','army','guoshi','realm','social','archive','bio',
    'mizhao','prison','endgame','fangzhi','yingzao','ceming','wenyuan','keju','gaizhi','turn','battle','keyi','wentian','gongwei','help']) c[name] = {};
  return load('adapter/game', 'game').game;
}
async function world(opts = {}) {
  const db = fixture(opts);
  const localStorage = db.c.localStorage;
  if (opts.coldStorageDenied) {
    Object.defineProperty(db.c, 'localStorage', {get() { throw storageDenied(); }});
  } else await db.api.open();
  const previous = slots.map(slot => db.seed(slot, 3));
  const events = [], errors = [], nodes = { launch:{ style:{} }, 'btn-end':{ style:{} } };
  const timers = new Map();
  let id = 0;
  const elem = () => ({ style:{}, dataset:{}, value:'', remove(){ delete nodes[this.id]; } });
  const add = el => { nodes[el.id] = el; };
  const c = {
    console: { warn: noop, error: (...args) => errors.push(String(args[1]?.message || args[0])), log: noop },
    Promise, Blob, Date, JSON, structuredClone, deepClone:structuredClone, _safeClone:structuredClone,
    localStorage, TM_SaveDB: db.api, TM:{}, _tmLoadGen:0,
    setTimeout(fn, ms){ timers.set(++id, {fn,ms}); return id; }, clearTimeout(key){ timers.delete(key); },
    setInterval: noop, addEventListener: noop, _$: key => nodes[key] || null,
    document:{ getElementById:key => nodes[key] || null, createElement:elem, body:{append:add, appendChild:add} },
    SettlementPipeline:hooks(), EndTurnHooks:hooks(), GameHooks:{ on:noop }, getTimeRatio:()=>1, getTSText:t=>'T'+t,
    generateMemorials:noop, ChronicleSystem:{ addMonthDraft:noop, serialize:()=>({}) }, escHtml:s=>String(s),
    _dbg:noop, showLoading:noop, hideLoading:noop, toast:s=>events.push('toast:'+s),
    showTurnResult:html=>events.push('result:'+html), _showEndgameScreen:(kind,goal)=>events.push('end:'+goal._signal),
    P:{ ai:{key:'fixture-no-network'}, conf:{}, meta:{v:'fixture'}, scenarios:[], time:{daysPerTurn:30} },
    GM:{ turn:3, sid:'case', _campaignId:'tmc_fixture', _timelineId:'tml_fixture_branch_1234',
      running:true, busy:false, playerCharacterId:'A', chars:[], vars:{}, facs:[], shijiHistory:[], balance:100 }
  };
  if (opts.desktop) c.tianming = opts.desktop;
  c.window = c; vm.createContext(c);
  for (const file of ['tm-save-lifecycle','tm-save-manager','tm-post-turn-jobs','tm-court-meter','tm-endturn-helpers',
    'tm-endturn-core','tm-endturn-validity','tm-endturn-record','tm-endturn-ai-infer','tm-endturn-pipeline-steps',
    'tm-endturn-pipeline-executor','tm-endturn-save-reconcile','tm-endturn-render']) {
    if (!scripts.has(file)) scripts.set(file,new vm.Script(read(file+'.js'), {filename:file+'.js'}));
    scripts.get(file).runInContext(c);
  }
  const renderEndgame = c._showEndgameScreen;
  Object.assign(c, {
    _ensureGMDefaults:noop, _ensurePDefaults:noop, _tmHasOwn:(o,k)=>o && Object.hasOwn(o,k),
    _tmStripAiKeyInPlace:p=>{ delete p.ai; return p; },
    _tmAdoptCommittedWorldSnapshot:()=>true, _tmRequestEndTurnDesktopAutoSaveFlush:why=>events.push('flush:'+why),
    _runPreSubmitPartyClassCalibration:opts.calibrate?c._runPreSubmitPartyClassCalibration:async()=>{}, _awaitPostTurnJobsForSave:async()=>{},
    _endTurn_updateSystems:async()=>{ c.GM.turn++; }, _endTurn_stageTurnData:async()=>{},
    _endTurn_publishStagedTurnData:async()=>{}, _updateSaveIndex:noop,
    _showEndgameScreen:(kind,goal)=>events.push('end:'+goal._signal)
  });
  const E = c.TM.Endturn;
  c._endTurn_init=noop;
  c._endTurn_collectInput=()=>({edicts:{political:c._$('edict-pol')?.value || ''}});
  E.AI.prompt = { build:async()=>{} };
  E.AI.subcalls = { setupInfra:noop, async runMain(ctx, apply) {
    events.push('model');
    ctx.results.sc1 = { shizhengji:story, zhengwen:story };
    ctx.record.shizhengji = story;
    await apply();
  }};
  E.AI.apply = { writeBack:async()=>{ c.GM.balance -= 3; } };
  E.AI.followup = { run:async()=>{} };
  c.TM.ImperialOrders = { tick:()=>events.push('orders') };
  const game = installUI(c);
  await game.boot();
  game.on('game:advanced', () => events.push('advanced'));
  game.edict.setDraft({political:'修桥'}); game.docket.setDraft('m1','拟批'); game.letters.setDraft('甲','拟书');
  const fire = ms => { for (const [key,t] of [...timers]) if (t.ms === ms) { timers.delete(key); t.fn(); } };
  const saved = async () => Promise.all(slots.map(async slot => (await db.api.load(slot)).gameState));
  const pending = () => db.transactions.find(t => t.mode === 'readwrite' && !t.finished && !t.aborted);
  const failed = async () => {
    const stored = await saved();
    assert.deepEqual(stored.map(row=>row.GM.turn), [3,3], 'autosave/slot_0 must retain T3');
    assert.equal(c.GM._lastEndTurnRollback?.turn, 3, errors.join('; '));
    assert.equal(c.GM.turn, 3); assert.equal(c.GM.balance,100); assert.equal(c.GM.busy,false);
    assert.deepEqual(stored,previous);
    assert(!db.transactions.some(t=>t.staged.some(r=>slots.includes(r.key))));
    assert(!events.some(e=>e.startsWith('result:')));
  };
  const committed = async () => {
    assert.equal(c.GM.turn,4,errors.join('; ')); assert.equal(c.GM.busy,false);
    for (const { GM:g } of await saved()) {
      assert.equal(g.turn,4); assert.equal(g.balance,97);
      assert.equal(g.shijiHistory.length,1); assert.equal(g.shijiHistory[0].shizhengji,story);
    }
    assert.equal(events.filter(e=>e==='orders').length,1);
    assert.equal(events.filter(e=>e.startsWith('result:')).length,1);
  };
  return {db,c,E,game,events,errors,nodes,fire,failed,committed,pending,saved,timers,renderEndgame};
}
for (const kind of ['changed-original-receipt','late-new-ui-draft']) {
  test('trial writeGuard checks '+kind+' after canonical serialization', async () => {
    const x=await world(), {c,game,E}=x;
    game.edict.clearDraft();game.docket.clearAll();
    const normal=E.Pipeline.run;
    E.Pipeline.run=async ctx=>{
      await normal(ctx);
      ctx.meta.transaction.refereeTrial=true;
    };
    let invalid=false,late=0;
    c.TM.Referee={Turn:{
      isTrial:()=>false,
      assertCommit(){if(invalid)throw Error('original receipt changed after serialize');},
      assertNoDrafts(){if(Object.values(game.edict.draft()).some(Boolean))throw Error('new UI editor was not consumed');},
      captureDrafts(g){return {data:{
        _savedEdictDrafts:c._tmNewUiEdictBridge.exportForSave(g),
        _memorialDrafts:c._tmNewUiMemorialBridge.exportForSave(g)
      },fields:{}};},
      restoreDraftFields(){}
    }};
    const payload=c.TM_SaveDB.createCanonicalPayload;
    c.TM_SaveDB.createCanonicalPayload=async function(data,identity){
      const out=await payload.call(this,data,identity);
      if(identity.turn===4){
        late++;
        if(kind==='changed-original-receipt')invalid=true;
        else game.edict.setDraft({political:'later local draft'});
      }
      return out;
    };
    await game.advance();await x.failed();
    assert.equal(late,1);
    assert.equal(game.edict.draft().political,kind==='late-new-ui-draft'?'later local draft':'');
    assert.equal(c.GM._lastEndTurnRollback.reason,kind==='late-new-ui-draft'?'new UI editor was not consumed':'original receipt changed after serialize');
  });
}
test('valid SC1 writes exactly one history record and both slots', async () => {
  const x=await world(); await x.game.advance(); await x.committed();
});
for (const system of ['BuildingWorks','TalentCohorts','TalentBacklash','RegionStatus','FieldPipes','SocialFoundation',
  'Renli','OfficeFallback','CircuitGovernorEffects','aggregate','commanders','ImperialOrders']) {
  test('partial write rolls back: '+system, async () => {
    const x = await world(), { c } = x;
    let calls = 0;
    const fail = () => { if (++calls === 1) { c.GM.balance -= 9; throw Error('broken '+system); } };
    c.TM.TalentCohorts = {tick:noop};
    if (system === 'aggregate') c.IntegrationBridge = {aggregateRegionsToVariables:fail};
    else if (system === 'commanders') c.TM.AIChange = {Army:{reconcileArmyCommanders:fail}};
    else c.TM[system] = {tick:fail,endturnTick:fail};
    await x.game.advance(); await x.failed(); assert(x.errors.includes('broken '+system),x.errors.join('; ')); assert.equal(calls,1);
  });
}
for (const stage of ['writeBack','post-ai-edict','systems','armory','travel','finalizer','annual','memorials']) {
  test('required stage cannot be downgraded: '+stage, async () => {
    const x = await world(), { c, E } = x;
    const fail = () => { c.GM.balance -= 9; throw Error('broken '+stage); };
    if (stage==='writeBack') E.AI.apply.writeBack=fail;
    if (stage==='post-ai-edict') c.TM.PerspectiveInfer={applyPerspectiveOutcome:fail};
    if (stage==='systems') c._endTurn_updateSystems=fail;
    if (stage==='armory') c.TMArmory={runTurn:fail};
    if (stage==='travel') c.advanceCharTravelByDays=fail;
    if (stage==='finalizer') c.TM.FactionNpcGuoku={generate:fail};
    if (stage==='annual') { c.isYearBoundary=()=>true; c.EventConstraintSystem={ resetYearlyCounts:fail }; }
    if (stage==='memorials') c.generateMemorials=fail;
    await x.game.advance(); await x.failed(); assert(x.errors.includes('broken '+stage),x.errors.join('; '));
    assert.equal(E.Validity.rollbackNarrative(),story); assert(!JSON.stringify(c.GM).includes(story));
  });
}
for (const stage of ['model','cancelled','empty','no-writeback','aborted-after-callback','abort-during-main']) {
  test('invalid main never reaches settlement: '+stage, async () => {
    const x=await world();
    x.E.AI.subcalls.runMain=async (ctx,apply)=>{
      if (stage==='abort-during-main') {
        ctx.results.sc1={shizhengji:story}; await apply(); throw Object.assign(Error('cancel'),{code:'AI_ABORTED'});
      }
      if (stage==='aborted-after-callback') {
        ctx.results.sc1={shizhengji:story}; await apply(); ctx.signal={aborted:true}; return;
      }
      if (stage==='no-writeback') { ctx.results.sc1={shizhengji:story}; return; }
      if(stage==='empty'){ ctx.results.sc1={_emergencyFallback:true,shizhengji:story}; return; }
      ctx.results.sc1={shizhengji:story};
      throw Object.assign(Error('interrupted'),{code:stage==='model'?'AI_HTTP_ERROR':'AI_ABORTED'});
    };
    await x.game.advance(); await x.failed(); assert.equal(x.E.Validity.rollbackNarrative(),'');
  });
}
for (const stage of ['followup','diagnostics','report']) {
  test('optional failure still runs remaining ledgers once: '+stage, async () => {
    const x = await world(), fail=()=>{throw Error('optional '+stage);};
    if (stage==='followup') x.E.AI.followup.run=fail;
    if (stage==='diagnostics') x.c.TokenUsageTracker={getTurnUsage:fail};
    if (stage==='report') x.c._composeShijiHtml=fail;
    x.c.TM.BuildingWorks={tick:g=>{g.works=(g.works||0)+1;}};
    await x.game.advance(); await x.committed();
    for (const {GM:g} of await x.saved()) assert.equal(g.works,1);
  });
}
function drafts(x){
  return [x.game.edict.draft().political,x.game.docket.draft('m1'),x.game.letters.draft('甲')];
}
const expected=['修桥','拟批','拟书'];
for(const source of ['tail','marker','role']) test('retain click drafts and repeat from T3 after '+source, async()=>{
  const x=await world(), {c}=x;
  const prev=c.localStorage.setItem;
  if(source==='marker') c.localStorage.setItem=(k,v)=>{if(k==='tm_pre_endturn_mark')throw Error('quota');return prev(k,v);};
  if(source==='role') c.GM._personDrafts={A:{edicts:{'edict-pol':'旧'},memorials:{m1:'旧'},letterDrafts:{甲:'旧'}},B:{edicts:{'edict-pol':'乙令'}}};
  c.TM.BuildingWorks={tick:()=>{if(source==='role') c.GM.playerCharacterId='B';throw Error('draft');}};
  for(let i=0;i<2;i++){
    await x.game.advance(); await x.failed();
    assert.deepEqual(drafts(x),expected);
    assert(!x.events.includes('advanced'));
    const r=(await x.db.api.load('pre_endturn')).gameState.GM;
    assert.deepEqual([r._savedEdictDrafts['edict-pol'],r._memorialDrafts.m1,r._savedLetterDrafts.甲],expected);
  }
  c.TM.BuildingWorks.tick=noop;c.localStorage.setItem=prev;
  await x.game.advance(); await x.committed();
  assert.equal(x.events.filter(e=>e==='advanced').length,1);
  assert.deepEqual(drafts(x),['',null,'拟书']);
  if(source==='role'){ c.GM.playerCharacterId='B';assert.equal(x.game.edict.draft().political,'乙令'); }
});
const flush=async()=>{ for(let i=0;i<4;i++)await tick(); };
async function late(pre=false){
  const x=await world({holdWrites:true,abortThrows:true});
  require('./lib-referee-rehearsal-storage').originalFeedback(x.c,x.c.bus);
  x.c.bus.on('game:turn-result',()=>x.events.push('bridge:turn-result'));
  x.c.bus.on('kernel:toast',notice=>x.events.push('bridge:toast:'+notice.text));
  const run=x.game.advance();await flush();
  if(!pre){ x.pending().complete();await flush(); }
  const tx=x.pending();assert(tx);assert.equal(x.db.fire(60000),1);assert.equal(x.db.fire(5000),1);
  await run;
  assert.equal(x.db.api.writeStatus().blocked,true);assert.equal(x.c.GM.busy,true);
  assert.deepEqual(drafts(x),expected);assert(!x.events.includes('advanced'));
  await assert.rejects(x.game.advance(),/推演进行中/);
  await x.c._endTurnInternal();assert.equal(x.c.GM.busy,true);
  return {x,tx};
}
for(const pre of [false,true])for(const commit of [true,false]){
  test('resolve '+(pre?'pre_endturn':'dual-slot')+' late '+(commit?'commit':'abort')+' once and accept next turn',async()=>{
    const {x,tx}=await late(pre);
    if(commit) tx.complete(); else {x.db.options.abortThrows=false;tx.abort();}
    await flush(); await x.E.SaveReconcile.check();
    assert.equal(x.db.api.writeStatus().blocked,false,JSON.stringify(x.E.SaveReconcile.status()));
    assert.equal(x.c.GM.busy,false);assert.equal(x.c.GM._endTurnBusy,false);
    if(commit&&!pre){
      await x.committed();
      assert.equal(x.events.filter(e=>e==='advanced').length,1);
      assert.deepEqual(drafts(x),['',null,'拟书']);
      assert.equal(x.events.filter(e=>e==='flush:end-turn-commit').length,1);
    } else {
      assert.deepEqual((await x.saved()).map(r=>r.GM.turn),[3,3]);
      assert.equal(x.c.GM.turn,3);assert.equal(x.c.GM.balance,100);
      assert(!x.events.includes('advanced'));assert.deepEqual(drafts(x),expected);
      assert.equal(x.events.filter(e=>e.startsWith('flush:')).length,1);
    }
    assert.equal(x.events.filter(e=>e==='model').length,pre?0:1);
    if(commit&&!pre)assert.equal(x.events.filter(e=>e==='bridge:turn-result').length,1);
    else assert.equal(x.events.filter(e=>e==='bridge:turn-result').length,0);
    assert(x.events.some(e=>e.startsWith('bridge:toast:')&&e.includes(
      commit&&!pre?'已核对完整双槽':pre?'已核对恢复点':'已确认写事务中止并恢复原世界')));
    x.db.options.holdWrites=false;
    await x.game.advance();assert.equal(x.c.GM.turn,commit&&!pre?5:4);
  });
}
// Control browser storage access without putting the throwing getter on the
// VM global itself (which can turn a getter exception into undefined).
function reconcileStorageFixture({ partition, pre, denied, outcome }) {
  const shelf = partition ? 'a'.repeat(32) : '';
  const state = { _preEndturn:{ snapshotId:'pre-id' } };
  const key = 'tm_pre_endturn_mark';
  const scopedKey = shelf ? 'tm_referee_'+shelf+'_'+key : key;
  const marker = JSON.stringify({ snapshotId:'pre-id', turn:3, commitState:'pending' });
  const values = new Map([[key,marker],[scopedKey,marker]]);
  const calls = { storage:0, acknowledged:0, rollback:0, finalized:0, reads:[] };
  const host = {
    GM:{turn:3,_campaignId:'campaign',_timelineId:'timeline'}, P:{}, _tmLoadGen:1,
    __tmRefereeOfflineShelf:shelf,
    location:new URL(shelf ? 'http://tm-referee-'+shelf+'.localhost:8410' : 'https://ordinary.invalid'),
    get localStorage() {
      calls.storage++;
      if (denied) throw Object.assign(Error('browser blocked localStorage'),{name:'SecurityError'});
      return {getItem:k=>values.get(k),setItem:(k,v)=>values.set(k,v)};
    },
    TM_SaveDB:{
      writeOutcome:()=>({outcome}), whenWriteSettled:()=>noop,
      acknowledgeWriteOutcome(){ calls.acknowledged++; return true; },
      async load(id){ calls.reads.push(id); return {gameState:pre ? state : {GM:{turn:3}}}; }
    },
    _tmRollbackEndTurnTransaction(txn){ calls.rollback++; txn.rolledBack=true; return true; },
    async _tmFinalizeEndTurnTransaction(ctx,txn){ calls.finalized++; txn.committed=true; }
  };
  const ctx={meta:{
    canonicalWorldPayload:{json:JSON.stringify({GM:{turn:3}})},
    acceptReconciledCommit:async()=>{},saveWriteUnconfirmed:true
  }};
  const txn={saveWriteUnconfirmed:true,captureSession:{preEndturnState:state}};
  if(pre) txn.pendingPreSnapshotId='pre-id';
  const sandbox=vm.createContext({window:host});
  for(const file of ['tm-referee-rehearsal-storage.js','tm-endturn-save-reconcile.js'])
    vm.runInContext(read(file),sandbox,{filename:file});
  const reconcile=host.TM.Endturn.SaveReconcile;
  assert.equal(host.TM.RefereeRehearsalStorage.name,shelf);
  assert(reconcile.watch(ctx,txn,{storageOperationId:'idb-verification'}));
  return {reconcile,calls,ctx,txn,values,key,scopedKey,setOutcome:v=>{outcome=v;},host};
}

for(const partition of [false,true]){
  const scope=partition ? 'rehearsal' : 'ordinary';
  test(scope+' unconfirmed and aborted IDB outcomes do not touch blocked localStorage',async()=>{
    for(const pre of [false,true]){
      const x=reconcileStorageFixture({partition,pre,denied:true,outcome:'unconfirmed'});
      assert.equal((await x.reconcile.check()).state,'awaiting-terminal-event');
      assert.equal(x.txn.saveWriteUnconfirmed,true);
      assert.equal(x.calls.acknowledged,0);
      x.setOutcome('aborted');
      assert.equal((await x.reconcile.check()).state,pre?'prepared-only':'aborted');
      await x.reconcile.check();
      assert.equal(x.txn.saveWriteUnconfirmed,false);
      assert.deepEqual(x.calls,{storage:0,acknowledged:1,rollback:1,finalized:0,reads:[]});
    }
  });

  test(scope+' matching late dual-slot commit does not require localStorage',async()=>{
    const x=reconcileStorageFixture({partition,denied:true,outcome:'committed'});
    assert.equal((await x.reconcile.check()).state,'committed');
    assert.equal(x.txn.saveWriteUnconfirmed,false);
    assert.deepEqual(x.calls,{storage:0,acknowledged:1,rollback:0,finalized:1,reads:['autosave','slot_0']});
  });

  test(scope+' late committed recovery point updates only its own marker or stays protected',async()=>{
    const x=reconcileStorageFixture({partition,pre:true,outcome:'committed'});
    assert.equal((await x.reconcile.check()).state,'prepared-only');
    const marker=JSON.parse(x.values.get(x.scopedKey));
    assert.equal(marker.commitState,'committed');
    assert.equal(typeof marker.committedAt,'number');
    if(partition) assert.equal(JSON.parse(x.values.get(x.key)).commitState,'pending');
    assert.deepEqual(x.calls,{storage:1,acknowledged:1,rollback:1,finalized:0,reads:['pre_endturn']});
    const denied=reconcileStorageFixture({partition,pre:true,denied:true,outcome:'committed'});
    assert.equal((await denied.reconcile.check()).state,'prepared-only');
    assert.equal(denied.txn.saveWriteUnconfirmed,false);
    assert.deepEqual(denied.calls,{storage:1,acknowledged:1,rollback:1,finalized:0,reads:['pre_endturn']});
    const changed=reconcileStorageFixture({partition,pre:true,denied:true,outcome:'committed'});
    changed.host.TM_SaveDB.load=async()=>({gameState:{},_preEndturn:{snapshotId:'wrong'}});
    assert.equal((await changed.reconcile.check()).state,'verification-required');
    assert.equal(changed.txn.saveWriteUnconfirmed,true);
    assert.deepEqual(changed.calls,{storage:0,acknowledged:0,rollback:0,finalized:0,reads:[]});
  });
}

// Simulate storage becoming unavailable after the pre-turn recovery point
// commits. The genuine origin adapter reads a throwing window getter.
const storageDenied = () => Object.assign(Error('browser blocked localStorage'), {name:'SecurityError'});
function markerStorageSwitch(c) {
  const backing=c.localStorage;
  let denied=false;
  const host={
    location:new URL('https://ordinary.invalid'),
    get localStorage(){
      if(denied) throw storageDenied();
      return backing;
    }
  };
  vm.runInNewContext(read('tm-referee-rehearsal-storage.js'),{window:host});
  c.TM.RefereeRehearsalStorage=host.TM.RefereeRehearsalStorage;
  return { setDenied:value=>{denied=value;}, backing };
}

for (const policy of ['denied getter','denied reads','quota on writes','quota on commit marker']) {
  test('ordinary turn saves before inference despite '+policy+' at the click',async()=>{
    const x=await world({coldStorageDenied:policy==='denied getter'});
    const side=markerStorageSwitch(x.c), backing=side.backing;
    const get=backing.getItem, set=backing.setItem;
    if(policy==='denied getter') side.setDenied(true);
    if(policy==='denied reads') backing.getItem=k=>{
      if(k==='tm_pre_endturn_mark') throw storageDenied();
      return get(k);
    };
    if(policy.startsWith('quota')) backing.setItem=(k,v)=>{
      if(k==='tm_pre_endturn_mark' && (policy==='quota on writes' || JSON.parse(v).commitState==='committed'))
        throw Object.assign(Error('storage quota'),{name:'QuotaExceededError'});
      return set(k,v);
    };
    const run=x.E.AI.subcalls.runMain;
    x.E.AI.subcalls.runMain=async(...args)=>{
      const rec=await x.db.api.load('pre_endturn');
      assert.equal(rec.turn,3);
      assert.equal(rec.commitState,'committed');
      assert.equal(rec.gameState._preEndturn.snapshotId,rec.snapshotId);
      assert.equal(rec.gameState.GM._savedEdictDrafts['edict-pol'],'修桥');
      return run(...args);
    };
    await x.game.advance();
    await x.committed();
    assert.equal(x.events.filter(e=>e==='advanced').length,1);
    const listed=await x.game.saves.list();
    assert.equal(listed.pre?.turn,3,'IDB recovery point remains in the archive without a local marker');
  });
}

test('denial of both persistent media stops before inference and preserves the click state',async()=>{
  const x=await world({coldStorageDenied:true,noIndexedDB:true});
  markerStorageSwitch(x.c).setDenied(true);
  await x.game.advance();
  assert.equal(x.c.GM.turn,3);
  assert.equal(x.c.GM.balance,100);
  assert.equal(x.c.GM.busy,false);
  assert.equal(x.c.GM._endTurnBusy,false);
  assert(!x.c.GM._endTurnCommitPending);
  assert.deepEqual(drafts(x),expected);
  assert(!x.events.some(e=>e==='advanced'||e==='model'||e.startsWith('result:')));
  assert.equal(x.db.transactions.length,0);
  assert.equal(x.db.rows('saves').has('pre_endturn'),false);
  assert.equal(x.db.rows('saves').get('autosave').turn,3);
  assert.equal(x.db.rows('saves').get('slot_0').turn,3);
  assert.match(x.E.lastFailure?.message||'',/localStorage.*恢复失败/,
    'storage startup, rather than the optional overlay, must reject the turn');
});

test('endgame skips denied optional history without losing terminal presentation',async()=>{
  const x=await world(), {c}=x, side=markerStorageSwitch(c), panels=[];
  c.document.body.insertAdjacentHTML=(_where,html)=>panels.push(html);
  c._showEndgameScreen=x.renderEndgame;
  side.setDenied(true);
  assert.doesNotThrow(()=>c._recordPlaythrough(false,[],{title:'故国倾覆'},null));
  c._endTurn_updateSystems=async()=>{ ++c.GM.turn; c.GM._playerDead=true; };
  await x.game.advance();
  x.fire(400);x.fire(600);
  assert.equal(c.GM.turn,4);
  assert.equal(panels.length,1);
  assert.match(panels[0],/id="_endgame"/);
  assert.match(panels[0],/天命已尽/);
  assert.equal(side.backing.getItem('tm_playHistory'),null);
  side.setDenied(false);
  const history=JSON.stringify([{sid:'another case'}]);
  side.backing.setItem('tm_playHistory',history);
  const get=side.backing.getItem;
  side.backing.getItem=k=>{ if(k==='tm_playHistory') throw storageDenied(); return get(k); };
  assert.doesNotThrow(()=>c._recordPlaythrough(false,[],{title:'故国倾覆'},null));
  assert.equal(get('tm_playHistory'),history,'a denied read cannot replace prior play history');
});

test('active ordinary turn commits both slots when optional marker storage becomes unavailable',async()=>{
  const x=await world(),side=markerStorageSwitch(x.c),save=x.c._endTurn_saveSnapshot;
  x.c._endTurn_saveSnapshot=ctx=>{
    assert.equal(JSON.parse(side.backing.getItem('tm_pre_endturn_mark')).commitState,'committed');
    side.setDenied(true);
    return save(ctx);
  };
  await x.game.advance();
  await x.committed();
  assert.equal(x.events.filter(e=>e==='advanced').length,1);
  assert.equal(side.backing.getItem('tm_autosave_mark'),null);
});

test('ordinary turn failure keeps in-session diagnostic when marker storage is unavailable',async()=>{
  const x=await world(),side=markerStorageSwitch(x.c);
  x.E.AI.subcalls.runMain=()=>{
    side.setDenied(true);
    throw Object.assign(Error('fixture failed after original recovery point'),{code:'AI_HTTP_ERROR'});
  };
  await x.game.advance();
  await x.failed();
  assert.match(x.E.lastFailure?.message||'',/fixture failed after original recovery point/);
  assert.equal(x.E.lastFailure.turn,3);
  assert.equal(side.backing.getItem('tm_endturn_failures'),null);
});

for(const kind of ['player_death','dynasty_change','fallback'])for(const outcome of ['failure','success','changed']){
  test('endgame '+kind+' is commit-bound: '+outcome,async()=>{
    const x=await world(), {c}=x;
    c._endTurn_updateSystems=async()=>{
      ++c.GM.turn;
      if(kind==='dynasty_change') c.GM._gameOverPending={type:kind,turn:4};
      else c.GM._playerDead=true;
    };
    if(kind==='fallback') c._showEndgameScreen=undefined;
    const save=x.db.api.saveManyAtomic;
    x.db.api.saveManyAtomic=async(...args)=>{
      x.fire(400);x.fire(600);
      assert(!x.events.some(e=>/^(end|result):/.test(e)));
      assert.equal(c.GM.busy,true);
      return outcome==='failure'?false:save(...args);
    };
    await x.game.advance();
    if(outcome==='changed') c._tmLoadGen++;
    x.fire(400);x.fire(600);
    if(outcome==='failure') await x.failed();
    else assert.equal(c.GM.turn,4,x.errors.join('; '));
    const count=x.events.filter(e=>kind==='fallback'?e.startsWith('result:')&&e.includes('天命已尽'):e==='end:'+kind).length;
    assert.equal(count,outcome==='success'?1:0);
  });
}
function latch(){ let release; const promise=new Promise(r=>{release=r;});return {promise,release}; }
test('manual slot, legacy auto, browser export and desktop save cannot snapshot an in-flight turn',async()=>{
  const x=await world(), {c}=x, wait=latch(), exports=[];
  c.TM.BuildingWorks={tick:async()=>{await wait.promise; throw Error('cancel mid-tail');}};
  c._tmHasNativeFs=()=>false; c.findScenarioById=()=>null;
  c.TM.fileExport={saveJson:async s=>{exports.push(s);return {mode:'native'};}};
  c.tianming={saveProjectJson:async(n,s)=>{exports.push(s);return {success:true};}};
  const run=x.game.advance();await flush();assert.equal(c.GM.turn,4);
  c.SaveManager.autoSaveInterval=1;
  const writes=[await x.game.saves.save('manual',{slot:2}),await c.SaveManager.autoSave()];
  await c.doSaveGame(); writes.push(await c.desktopDoSave('desktop'));
  wait.release();await run;await x.failed();
  assert.deepEqual(writes,[false,false,false]);assert.equal(exports.length,0);
  assert.equal(await x.db.api.load('slot_2'),null);
  assert.equal(await x.game.saves.save('valid',{slot:2}),true);
  assert.equal((await x.db.api.load('slot_2')).gameState.GM.turn,3);
});
test('manual save waiting across a successful turn cannot overwrite the newer world',async()=>{
  const x=await world(), wait=latch(), {c}=x;
  const first=c._awaitPostTurnJobsForSave;
  c._awaitPostTurnJobsForSave=()=>{c._awaitPostTurnJobsForSave=first;return wait.promise;};
  const saving=x.game.saves.save('prior',{slot:0});await flush();await x.game.advance();
  wait.release();assert.equal(await saving,false);await x.committed();
});
test('canonical records omit all in-process transaction locks and stale result payloads',async()=>{
  const x=await world(); await x.game.advance(); await x.committed();
  for(const {GM:g} of await x.saved()) for(const k of ['busy','_endTurnBusy','_endTurnCommitPending','_pendingCommittedTurnResult','_pendingShijiModal','_isPostTurnCourt']) assert(!Object.hasOwn(g,k),k);
});
for(const when of ['travel','tail','failure','open']) test('court closure during '+when+' waits for deterministic settlement',async()=>{
  const x=await world(), {c}=x, wait=latch();
  if(when==='travel') c.advanceCharTravelByDays=()=>wait.promise;
  c.TM.BuildingWorks={tick:async g=>{
    if(when==='tail'||when==='failure') await wait.promise;
    g.works=1;if(when==='failure')throw Error('tail failure after court');
  }};
  const run=x.game.advance({court:true});await flush();
  assert.equal(c.GM._isPostTurnCourt,true,x.errors.join('; '));
  assert.equal(c.GM.busy,true); assert(!x.events.includes('advanced'));
  const close=c._onPostTurnCourtEnd();await flush();
  if(when!=='open'){
    assert(!x.events.includes('orders'));
    assert.deepEqual((await x.saved()).map(r=>r.GM.turn),[3,3]);
  }
  wait.release();await run;await close;await c._onPostTurnCourtEnd();
  if(when==='failure'){await x.failed();assert.deepEqual(drafts(x),expected);return;}
  await x.committed(); assert.equal(x.events.filter(e=>e==='advanced').length,1);
  for(const {GM:g} of await x.saved())assert.equal(g.works,1);
});
test('late storage verdict after court close does not claim rollback or repeat its tail',async()=>{
  const x=await world({holdWrites:true,abortThrows:true}),{c}=x;
  const run=x.game.advance({court:true});await flush();x.pending().complete();await flush();
  const close=c._onPostTurnCourtEnd();await flush();const tx=x.pending();assert(tx);
  x.db.fire(60000);x.db.fire(5000);await run;await close;
  assert.equal(c.GM.busy,true);assert(!x.events.some(e=>e.includes('已回滚')));
  tx.complete();await flush();await x.committed();assert.equal(x.events.filter(e=>e==='advanced').length,1);
});
for(const kind of ['empty','damaged','slot','pre','desk','deskauto','false']) test('load uses its own result: '+kind,async()=>{
  const x=await world(),{c,game}=x;
  c.fullLoadGame=async()=>kind==='false'?false:undefined;
  c.desktopLoadSave=async()=>false;
  c._validatePreEndturnSnapshot=()=>({ok:false,reason:'missing'});
  if(kind==='damaged') c.TM_SaveDB.load=async()=>({gameState:{}});
  const key=({empty:'slot:9',damaged:'slot:1',slot:'slot:0',pre:'pre',desk:'desk:bad',deskauto:'deskauto',false:0})[kind];
  let status='waiting'; const req=game.saves.load(key).then(()=>status='success',()=>status='rejected');
  await flush();
  const before=status, timers=[...x.timers.values()].filter(t=>t.ms===600000).length;
  c.bus.emit('game:entered',{source:'unrelated'});x.fire(600000);await req;
  assert.equal(before,kind==='slot'?'success':'rejected');assert.equal(status,before);assert.equal(timers,0);
});
test('second UI load cannot borrow or complete another in-flight request',async()=>{
  const x=await world(),gate=latch(),{c,game}=x;
  let calls=0;
  c.fullLoadGame=async()=>{calls++;await gate.promise;};
  let done=false,denied=false;
  const a=game.saves.load('slot:0').then(()=>{done=true;});await flush();
  const b=game.saves.load('slot:0').catch(()=>{denied=true;});await flush();
  c.bus.emit('game:entered',{source:'unrelated'});await flush();
  const during=[calls,done,denied];
  gate.release();await a;await b;
  assert.deepEqual(during,[1,false,true]);assert.equal(done,true);
  c.fullLoadGame=async()=>{calls++;c.bus.emit('game:entered',{});};
  await game.saves.load(0);assert.equal(calls,2);
});
for(const outcome of ['rolledBack','committed','duplicate','aborted','generation','campaign','timeline','world','project','turn']) {
  test('discard duplicate or late SC1 callback: '+outcome,async()=>{
    const x=await world(), {c,E}=x;
    let callback,calls=0;
    E.AI.apply.writeBack=async()=>{calls++;c.GM.balance-=3;};
    E.AI.subcalls.runMain=async(ctx,apply)=>{
      ctx.results.sc1={shizhengji:story};ctx.record.shizhengji=story;callback=apply;
      if(outcome==='rolledBack')throw Error('already failed');
      if(outcome==='duplicate')await apply();
      if(outcome==='aborted')ctx.signal={aborted:true};
      if(outcome==='generation')c._tmLoadGen++;
      if(outcome==='campaign')c.GM._campaignId+='new';
      if(outcome==='timeline')c.GM._timelineId+='new';
      if(outcome==='world')c.GM={...c.GM};
      if(outcome==='project')c.P={...c.P};
      if(outcome==='turn')c.GM.turn++;
      await apply();
    };
    await x.game.advance();
    if(['committed','rolledBack'].includes(outcome)){
      await assert.rejects(callback(),e=>e.code==='AI_STALE_WORLD');
      if(outcome==='committed')await x.committed();
    }
    if(['rolledBack','aborted','duplicate','turn'].includes(outcome))await x.failed();
    assert.equal(calls,['committed','duplicate'].includes(outcome)?1:0);
    assert.equal(c.GM.balance,outcome==='committed'?97:100);
    if(outcome!=='committed') assert.deepEqual((await x.saved()).map(r=>r.GM.turn),[3,3]);
  });
}
for(const reject of [true,false])test('old followup promise cannot publish to a new generation: '+reject,async()=>{
  const x=await world(), {c,E}=x;let starts=0;
  E.AI.followup.run=async ctx=>{
    ctx.followup.startBackground=()=>{ starts++; };
    c._tmLoadGen++; c.GM={...c.GM,turn:88,busy:true,_endTurnBusy:true,balance:900};
    if(reject) throw Error('late failure');
  };
  await x.game.advance();
  assert.equal(starts,0);assert.equal(c.GM.turn,88);assert.equal(c.GM.busy,true);
  assert.equal(c.GM._turnContext,undefined);assert.equal(c.GM._lastEndturnValidity,undefined);assert.equal(c.GM._lastEndTurnRollback,undefined);
  assert(!x.events.includes('advanced'));assert.deepEqual((await x.saved()).map(r=>r.GM.turn),[3,3]);
});
test('agent completion after a world switch does not archive or run a substitute model',async()=>{
  const x=await world(), {c,E}=x;let calls=0;
  c.agentModeOn=()=>true;
  c.TM.MemoryModeBridge={archive:()=>{ calls++; }};
  E.AgentMode={run:async()=>{ c._tmLoadGen++;return {ok:true,aiResult:{shizhengji:story}}; }};
  await x.game.advance();
  assert.equal(calls,0);assert(!x.events.includes('model'));
  assert.deepEqual((await x.saved()).map(r=>r.GM.turn),[3,3]);
});
for(const reject of [true,false]) test('real SC1 wrapper discards stale '+(reject?'error notification':'success timing'),async()=>{
  const {c,events}=await world();
  const {functionSource}=require('./lib-perf-round1');
  c._aiDepth='full'; c.ns={getCallPolicy:()=>({subcallRetries:1})};
  c._formatAIError=e=>({message:e.message,status:'test',snippet:''});
  c.GM._aiDispatchStats={totalCalls:0,totalTime:0,errors:0,byId:{}};c.GM._subcallTimings={};
  const txn=c._tmCaptureEndTurnTransaction();c.ctx={meta:{transaction:txn}};
  vm.runInContext(functionSource(read('tm-endturn-ai.js'),'_runSubcall'),c);
  let calls=0;
  const pending=c._runSubcall('sc1','主推演','lite',async()=>{
    calls++; await tick(); c._tmLoadGen++;
    if(reject) throw Error('stale failure');
  });
  await assert.rejects(pending,e=>e.code==='AI_STALE_WORLD');
  assert.equal(calls,1);assert.equal(c.GM._aiDispatchStats.errors,0);
  assert.equal(c.GM._subcallTimings.sc1,undefined);assert(!events.some(e=>e.startsWith('toast:')));
});
test('unconfirmed disk outcome wins over subsequently cancelled model signal',async()=>{
  const x=await world({holdWrites:true,abortThrows:true});
  const build=x.E.Pipeline.buildCtx, signal={aborted:false};
  x.E.Pipeline.buildCtx=()=>Object.assign(build(),{signal});
  const run=x.game.advance();await flush();x.pending().complete();await flush();
  const tx=x.pending();assert(tx);x.db.fire(60000);x.db.fire(5000);await run;
  signal.aborted=true;tx.complete();await flush();await x.committed();
  assert.equal(x.events.filter(e=>e==='advanced').length,1);
});
function enterAnotherWorld(c) {
  c._tmLoadGen++;
  c.GM={...c.GM,turn:88,balance:900,_timelineId:'tml_other_1234',_isPostTurnCourt:true,
    busy:true,_endTurnBusy:true,_endTurnCommitPending:true,_pendingShijiModal:{name:'new',courtDone:false,aiReady:true}};
  c.P={...c.P,keju:{enabled:true}};
}
for (const change of ['world','generation','project','campaign','timeline','turn','sync']) {
  test('stop old tail before it writes to another '+change,async()=>{
    const x=await world(), {c}=x, gate=latch(), calls=[];
    c.TM.TalentCohorts={tick:()=>{
      calls.push('cohort');
      if(change==='sync'){ Promise.resolve().then(()=>enterAnotherWorld(c)); return; }
      return gate.promise;
    }};
    c.TM.TalentBacklash={tick:g=>calls.push('backlash:'+g.turn)};
    c.TM.RegionStatus={tick:g=>{calls.push('region:'+g.turn);g.balance-=13;}};
    const run=x.game.advance();await flush();
    if(change!=='sync'){
      assert.deepEqual(calls,['cohort']);
      if(change==='world') enterAnotherWorld(c);
      if(change==='campaign') c.GM._campaignId='tmc_other';
      if(change==='timeline') c.GM._timelineId='tml_other_1234';
      if(change==='project') c.P={...c.P};
      if(change==='generation') c._tmLoadGen++;
      if(change==='turn') c.GM.turn++;
      c.GM.balance=900;
      gate.release();
    }
    await run;await flush();
    assert.deepEqual(calls,change==='sync'?['cohort','backlash:4']:['cohort']);
    if(change!=='turn') assert.equal(c.GM.balance,900);
    assert.deepEqual((await x.saved()).map(s=>s.GM.turn),[3,3]);
    assert(!x.events.includes('advanced'));
  });
}
for (const court of [false,true]) for (const phase of ['meter','travel','hook','exam','trigger','openers','signals','systems']) {
  test('abandon stale '+(court?'court':'ordinary')+' work after '+phase,async()=>{
    const x=await world(),{c}=x,gate=latch();
    let entered=0,secondary=0;
    const wait=()=>{entered++;return gate.promise;};
    const effect=()=>{secondary++;c.GM.balance-=13;return {ok:true};};
    c.P.keju={enabled:true};
    if(phase==='meter'){c._settleCourtMeter=wait;c.advanceCharTravelByDays=effect;}
    if(phase==='travel'){c.advanceCharTravelByDays=wait;c.TM.OfficeTenure={tick:effect};}
    if(phase==='hook'){c.EndTurnHooks.execute=async name=>{if(name==='after')await wait();};c.checkKejuTrigger=effect;}
    if(phase==='exam'){c.P.keju.currentExam={};c.advanceKejuByDays=wait;c.checkKejuTrigger=effect;}
    if(phase==='trigger'){c.checkKejuTrigger=wait;c._kjUpdateIndicators=effect;}
    if(phase==='openers'){c.TM.FactionIndex={rebuild:wait};c.TM.FactionDerived={compute:effect};}
    if(phase==='signals'){
      c.TM.SocialPoliticalSignals={recordTurnResult:async()=>{await wait();return {recorded:1};},applyPending:effect};
    }
    if(phase==='systems'){c._endTurn_updateSystems=async()=>{c.GM.turn++;await wait();};c.TMArmory={runTurn:effect};}
    const run=x.game.advance({court});await flush();
    let close;
    if(court&&['hook','exam','trigger','openers'].includes(phase)){close=c._onPostTurnCourtEnd();await flush();}
    assert.equal(entered,1);
    enterAnotherWorld(c);
    gate.release();await run;await close;await flush();x.fire(1000);
    assert.equal(secondary,0);
    assert.equal(c.GM.balance,900);assert.equal(c.GM.turn,88);
    assert(c.GM.busy&&c.GM._endTurnCommitPending&&c.GM._isPostTurnCourt);
    assert.equal(c.GM._pendingShijiModal.courtDone,false);
    assert(!x.events.includes('advanced'));assert.deepEqual((await x.saved()).map(s=>s.GM.turn),[3,3]);
  });
}
for (const key of ['slot:0','pre','desk:test','deskauto']) for (const newer of ['world','generation','choice']) {
  test('supersede '+key+' pending read by '+newer,async()=>{
    const gate=latch(),applied=[];
    let reads=0;
    const desktopRead=async()=>{reads++;await gate.promise;return {success:true,data:{gameState:{GM:{running:true,turn:3},P:{}}}};};
    const x=await world({desktop:{isDesktop:true,loadAutoSave:desktopRead,loadProject:desktopRead}}),{c}=x;
    x.db.seed('slot_2',9);
    const get=c.TM_SaveDB.load;
    c.TM_SaveDB.load=async k=>{
      const value=await get(k==='pre_endturn'?'slot_0':k);
      if(!reads++)await gate.promise;
      return value;
    };
    c._validatePreEndturnSnapshot=()=>({ok:true});
    c.fullLoadGame=async({gameState})=>{applied.push(gameState.GM.turn);return true;};
    const previous=x.game.saves.load(key).then(()=>true,()=>false);
    await flush();assert.equal(reads,1);
    if(newer==='choice')assert.equal(await x.game.saves.load('slot:2'),true);
    if(newer==='world')enterAnotherWorld(c);
    if(newer==='generation')c._tmLoadGen++;
    gate.release();assert.equal(await previous,false);
    assert.deepEqual(applied,newer==='choice'?[9]:[]);
    if(newer==='world')assert.equal(c.GM.turn,88);
  });
}
for(const key of ['pre','slot:0','desk:fixture','deskauto'])for(const replace of [false,true]){
  test('isolated archive '+key+' claims only its own entry '+(replace?'after replacement':'when completing'),async()=>{
    const gate=latch(),events=[];
    const desktop=async()=>{await gate.promise;return {success:true,data:{gameState:{GM:{running:true,turn:3},P:{}}}};};
    const x=await world({desktop:{isDesktop:true,loadAutoSave:desktop,loadProject:desktop}}),{c}=x;
    c.TM.Referee={Rehearsal:{partition:()=>true,changed(){}}};
    x.db.seed('slot_2',9);
    const prior=c.TM_SaveDB.load;
    c.TM_SaveDB.load=async k=>{
      const record=await prior(k==='pre_endturn'?'slot_0':k);
      if(k==='pre_endturn'||k==='slot_0')await gate.promise;
      return record;
    };
    c._validatePreEndturnSnapshot=()=>({ok:true});
    let owns;
    // Storage selection/claim and the new UI adapter are real. This only
    // stubs the full world hydrator at the original active-transaction entry signal.
    c.fullLoadGame=async({gameState})=>{
      c._tmActiveLoadTransaction={GM:c.GM,P:c.P};
      c.GM=gameState.GM;c.P=gameState.P;
      c.bus.emit('game:entered',{});
      c._tmActiveLoadTransaction=null;
      return true;
    };
    x.game.on('game:entered',()=>events.push([c.GM.turn,owns()]));
    const result=x.game.saves.load(key,{current:()=>true,watch(fn){owns=fn;}}).then(()=>true,()=>false);
    await flush();
    assert.equal(owns(),false,'waiting for storage does not own entry');
    if(replace)assert.equal(await x.game.saves.load('slot:2'),true);
    gate.release();
    assert.equal(await result,!replace);
    assert.deepEqual(events,replace?[[9,false]]:[[3,true]]);
    assert.equal(owns(),false,'completed or superseded reader cannot own a later entry');
  });
}
test('isolated archive replaced during adapter boot must not start reading',async()=>{
  const x=await world(),{c}=x;
  c.TM.Referee={Rehearsal:{partition:()=>true,changed(){}}};
  let live=true, reads=0;
  const prior=c.SaveManager.pendingRead;
  c.TM_SaveDB.load=async()=>{reads++;return null;};
  const result=x.game.saves.load('pre',{current:()=>live,watch(){assert.fail('obsolete read received ownership');}});
  live=false;
  await assert.rejects(result,/隔离案卷确认已失效/);
  assert.equal(c.SaveManager.pendingRead,prior);
  assert.equal(reads,0);
});
test('new office acknowledgment button cannot reuse its offer after a view or archive change',async()=>{
  const x=await world(),{c,game}=x;
  c.select.perspective=ref=>({previewing:!!ref});
  let calls=0;
  c.TM.NPC={ActionLedger:{offerOfficeReceiptAcknowledgement:()=>({}),acknowledgeOfficeReceipt:()=>{calls++;return 'sent';}}};
  const A=game.act;
  const first=A.offerOfficeReceiptAcknowledgement();assert(first);
  game.setViewAs('other');assert.equal(A.offerOfficeReceiptAcknowledgement(),null);
  game.setViewAs(null);assert.equal(A.acknowledgeOfficeReceipt(first),null);
  for(const event of ['game:entered','game:left']){
    const next=A.offerOfficeReceiptAcknowledgement();assert(next);c.bus.emit(event,{});
    assert.equal(A.acknowledgeOfficeReceipt(next),null);
  }
  c.TM.Referee={Rehearsal:{partition:()=>true}};
  assert.equal(A.offerOfficeReceiptAcknowledgement(),null);delete c.TM.Referee;
  assert.equal(A.acknowledgeOfficeReceipt({}),null);
  assert.equal(calls,0);
  const live=A.offerOfficeReceiptAcknowledgement();assert(live);
  assert.equal(A.acknowledgeOfficeReceipt(live),'sent');assert.equal(A.acknowledgeOfficeReceipt(live),null);
  assert.equal(calls,1);
});
test('retire the old scroll selection at confirmation rather than starting a delayed stale load',async()=>{
  const x=await world(),{c}=x,gate=latch(),applied=[];
  const load=c.TM_SaveDB.load;
  c.TM_SaveDB.load=async k=>{if(k==='slot_0')await gate.promise;return load(k);};
  c.fullLoadGame=async({gameState})=>{applied.push(gameState.GM.turn);return true;};
  c.showScrollConfirm=opts=>opts.onOk();
  x.db.seed('slot_2',9);
  c.loadSaveSlot(0);await flush();
  await x.game.saves.load('slot:2');
  x.fire(300);gate.release();await flush();
  assert.deepEqual(applied,[9]);
});
for (const source of ['pre','slot','desk']) test('synchronous read fault releases '+source+' for retry',async()=>{
  const x=await world({desktop:{isDesktop:true,loadProject:async()=>({success:false})}}),{c}=x;
  const {load,isAvailable}=c.TM_SaveDB;
  const fault=()=>{throw Error('read fault');};
  c.showScrollConfirm=opts=>opts.onOk();
  if(source==='pre')c.TM_SaveDB.load=fault;
  if(source==='slot')c.TM_SaveDB.isAvailable=fault;
  if(source==='desk')c.showLoading=fault;
  const request=source==='pre'?()=>c.loadPreEndturnSnapshot():()=>x.game.saves.load(source==='slot'?0:'desk:test');
  await Promise.resolve().then(request).catch(()=>{});await flush();
  assert(!c.SaveManager.pendingRead);
  c.TM_SaveDB.load=load;c.TM_SaveDB.isAvailable=isAvailable;c.showLoading=noop;
  c.fullLoadGame=async()=>true;
  assert.equal(await x.game.saves.load('slot:0'),true);
});
for (const reject of [true,false]) test('preflight calibration cannot clear the new lock on '+(reject?'failure':'success'),async()=>{
  const x=await world({calibrate:true}),{c}=x,gate=latch();
  let entered=0;
  c.TM.PartyClassLlmCalibrator={flushBeforeSubmit:async()=>{
    entered++;await gate.promise;
    if(reject)throw Error('old calibration failed');
    return {applied:{one:1}};
  }};
  const run=x.game.advance();await flush();
  assert.equal(entered,1);
  enterAnotherWorld(c);
  c.GM._partyClassPreSubmitBusy=true;
  c.TM.PartyClassActors={run:g=>{g.balance-=13;}};
  gate.release();await run;await flush();
  assert.equal(c.GM.balance,900);assert.equal(c.GM._partyClassPreSubmitBusy,true);
  assert(!x.events.includes('model'));assert.deepEqual((await x.saved()).map(s=>s.GM.turn),[3,3]);
});
(async () => {
  let pass=0;
  for(const {name,run} of cases){
    try { await run(); pass++; console.log('PASS '+name); }
    catch(e) { console.error('FAIL '+name+': '+e.stack); }
  }
  console.log(JSON.stringify({pass,fail:cases.length-pass,total:cases.length})); if(pass!==cases.length)process.exitCode=1;
})().catch(e=>{console.error(e);process.exitCode=1;});
