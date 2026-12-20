'use strict';
// Original transaction, double-slot store and conversation transport; responses are only local fixtures.
const assert = require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {setup,cash,balances}=require('./smoke-referee-intake');
const {scripted}=require('./verify-referee-turn-official');
const {fixture,tick}=require('./lib-storage-read-deadlines');
const {h,pick,text,load}=require('./smoke-referee-native-edict-archive');
const {restoreFixture}=require('./smoke-referee-portable-memos');
const {uiLoader}=require('./smoke-referee-fresh-archive');
const {fixedAnswer}=require('./lib-referee-rehearsal-answer');
const {pages}=require('./lib-referee-rehearsal-storage');
const {SONG_SCENARIO,SONG_EVENT,SONG_TITLE,SONG_CHOICE,officialSongEvent}=require('./lib-referee-official-round');
async function trial(c,act,source){
 c.callAI=async()=>JSON.stringify({actions:[act],rationale:'测试来案'});
 const opts={actorId:act.type==='office_change'?'b':'a',actingPositionId:act.actingPositionId,sourceId:source,maxAttempts:1};
 assert.equal((await c.TM.Referee.Pending.planForTrial(opts.actorId==='b'?'乙国':'甲国',opts)).queued,true);
 return c.GM._npcActionState.politicalPending.find(x=>x.sourceId===source);
}
async function world(opts={},localTab){
  const c=setup(),g=c.GM,R=c.TM.Referee,db=localTab||fixture(opts),events=[],errors=[];
  await db.api.open();
  const no=()=>{}, hooks={register:no,registerFragment:no,execute:async()=>{}};
  Object.assign(g,{_campaignId:'tmc_fixture',_timelineId:'tml_fixture_branch_1234',running:true,busy:false,playerCharacterId:'fixture-ruler',turn:2,shijiHistory:[],balance:100});
  Object.assign(c.P,{ai:{key:'offline-only'},time:{daysPerTurn:30},meta:{v:'fixture'},scenarios:[]});
  Object.assign(c,{
    Blob,structuredClone,deepClone:structuredClone,_safeClone:structuredClone,localStorage:db.c.localStorage,TM_SaveDB:db.api,
    SettlementPipeline:hooks,EndTurnHooks:hooks,GameHooks:{on:no},getTimeRatio:()=>1,_tmLoadGen:0,_$:id=>id==='launch'||id==='btn-end'?{style:{}}:null,
    ChronicleSystem:{addMonthDraft:no,serialize:()=>({})},generateMemorials:no,
    _dbg:no,showLoading:no,hideLoading:no,toast:s=>events.push('toast:'+s),showTurnResult:h=>events.push('result:'+h),
    _showEndgameScreen:(k,goal)=>events.push('end:'+k),_isSameLocation:()=>true,recordPlayerDecision:no,
    resetTurnChanges:no,generateChancellorSuggestions:()=>[],
    console:{log:no,warn:(...a)=>{errors.push(String(a[1]?.stack||a[0]));},error:(...a)=>errors.push(String(a[1]?.stack||a[0]))}});
  for (const f of ['tm-save-lifecycle','tm-save-manager','tm-court-meter','tm-endturn-helpers','tm-endturn-core',
    'tm-endturn-mode-contract','tm-endturn-validity','tm-endturn-record','tm-endturn-ai-infer','tm-endturn-apply','tm-referee-turn',
    'tm-endturn-pipeline-steps','tm-endturn-pipeline-executor','tm-endturn-save-reconcile','tm-endturn-render',
    'tm-endturn-edict','tm-endturn-prep','tm-guoku-engine'])c.load(f+'.js');
  // In browser storage and the reconciler share a document; the test separates their VMs.
  (db.c.TM ||= {}).Endturn=c.TM.Endturn;
  let sid='fa',ruler=true;
  c.TM.SimTime={prepare:()=>{},read:()=>({pending:{fromTurn:c.GM.turn,fromDay:30,toDay:60,kind:'turn'}})};
  const player={id:'fixture-ruler',name:'甲君',factionId:'fa',faction:'甲国',alive:true,isPlayer:true,role:'headOfState'};
  g.chars.push(player);c.fa.leaderId=player.id;c.fa.leader=player.name;
  c.TM.Seat={of:()=>({isPlayer:true,ruler,channels:{pi:{open:true,level:'full'}},character:{id:player.id,alive:true},faction:{id:sid}})};
  c.TM.ImperialOrders={tick:()=>events.push('orders')};
  Object.assign(c,{
    _ensureGMDefaults:no,_ensurePDefaults:no,_tmHasOwn:(o,k)=>o&&Object.hasOwn(o,k),
    _tmStripAiKeyInPlace:p=>{delete p.ai;return p;},_tmAdoptCommittedWorldSnapshot:()=>true,
    _tmRequestEndTurnDesktopAutoSaveFlush:w=>events.push('flush:'+w),
    _runPreSubmitPartyClassCalibration:()=>{throw Error('legacy calibration invoked')},
    _endTurn_aiInfer:()=>{throw Error('legacy infer invoked')},
    _endTurn_updateSystems:async()=>{c.GM.turn++;events.push('systems');},
    _endTurn_init:()=>({}),_updateSaveIndex:no});
  c.TM.Endturn.AgentMode={run:async()=>{throw Error('legacy agent invoked')}};
  const source='audit:tx';let p=await trial(c,cash,source);
  assert.ok(p._reviewProof&&p._refereeCustody);
  c.GM.turn++; const initial=c.GM.turn;
  const slots=['autosave','slot_0'];
  const previous=db.seed?slots.map(slot=>db.seed(slot,initial)):slots.map(()=>({GM:{turn:initial,_campaignId:g._campaignId,_timelineId:g._timelineId},P:{}}));
  if(localTab)assert(await db.api.saveManyAtomic(slots.map((id,i)=>({id,gameState:previous[i],meta:{type:'auto',turn:initial}}))));
  const saved=async()=>Promise.all(slots.map(async slot=>(await db.api.load(slot)).gameState));
  const pending=()=>db.transactions.find(t=>t.mode==='readwrite'&&!t.finished&&!t.aborted);
  let m;
  function model(args={}){m=scripted(c,{source,tool:'transferPublic',own:sid==='fa'&&ruler,...args});
     c.callAIConversation=m.judge;return m;}
  model();
  return {c,g,db,R,p,events,errors,source,slots,previous,saved,pending,model,view:(id,king=true)=>{sid=id;ruler=king;},current:()=>m,initial};
}
function openNormalDesk(c){
 const src=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8');
 const shelves=[],listeners=new Map(),notices=[],ordinary=[],noop=()=>{};
 let refreshes=0;
 const on=(k,fn)=>{const list=listeners.get(k)||new Set();list.add(fn);listeners.set(k,list);return ()=>list.delete(fn);};
 const fire=(k,x)=>{for(const fn of [...(listeners.get(k)||[])])fn(x);};
 const bus={on,emit:(k,x)=>{notices.push([k,x]);fire(k,x);}};
 const juan=opts=>{const s={opts,why:null,get closing(){return !!s.why;},close(why){if(s.why)return;s.why=why;opts.onClosing?.(why);}};
   shelves.push(s);return s;};
 let borrowed=false;
 const make=(code,args)=>vm.runInContext('(function('+Object.keys(args).join(',')+'){'+code+'})',c)(...Object.values(args));
 const adapter=src('ui/adapter/game.js'),bridge=make(adapter.slice(adapter.indexOf('let configuredViewEpoch=0;'),adapter.indexOf('const refereeTrial = {'))+
   ';return {refereeConfigured,dailyMeeting};',{bus,w:c,perspective:()=>({previewing:borrowed}),rehearse:()=>c.TM.Referee.Rehearsal});
 const ui=make(src('ui/screens/referee-configured.js').replace(/^import .*$/gm,'').replace(/^export /gm,'')+';return {openConfiguredTurn,openLocalMeetingTurn};',
   {h,juan,bus,AbortController});
 const desk=src('ui/screens/desk.js');
 const game={
   select:{date:()=>({text:'本月',turn:c.GM.turn,daysPerTurn:30}),memorials:()=>[]},
   clock:{state:()=>({enabled:c.GM.clock?.enabled,traditional:c.GM._tmTurnTiming==='traditional'}),pause:why=>c.TM.Clock?.pause(why)},

   config:{aiConfig:()=>({configured:!!c.P.ai.key})},on,...bridge,
   edict:{draft:()=>({}),CATS:[],privateActs:()=>[],promulgated:()=>[]}
 };
 const script=f=>src(f).replace(/^import .*$/gm,'').replace(/^export /gm,'');
 const device=make(script('ui/adapter/config.js')+';return {refereeDeviceModel,saveRefereeDeviceModel};',{clock:{}});
 Object.assign(game.config,device);
 const openSettings=make(script('ui/screens/settings.js')+';return openSettings;',{
   h,juan,bus,game,replaceChildren:(node,...kids)=>node.replaceChildren(...kids)
 });
 const normalAdvance=make(adapter.slice(adapter.indexOf('async function advance('),adapter.indexOf('async function leave('))+
   ';return advance;', {w:c,bus,boot:async()=>{},clock:game.clock,rehearse:()=>c.TM.Referee.Rehearsal,
     edict:{inject:()=>ordinary.push('injected')}});
 const politics=make(script('ui/screens/issues.js')+';return createIssues;',{
   h,juan:(opts)=>{const sheet=juan(opts);sheet.closed=new Promise(()=>{});return sheet;},
   bus,num:String,replaceChildren:(node,...kids)=>node.replaceChildren(...kids)
 })({game:{...game,select:{issueList:()=>[]},refereeTrial:{
   historyCouncil:()=>!borrowed&&c.readRefereeSongCouncil?.(),chooseCouncil:(token,i)=>!borrowed&&c.chooseRefereeSongCouncil?.(token,i)
 }},profile:()=>({issues:{title:'御案时政',empty:'无事'}})});
 const show=make(desk.slice(desk.indexOf('  function confirmAdvance()'),desk.indexOf('  async function runAdvance('))+
   ';return confirmAdvance;',{
     game,h,juan,...ui,openRehearsalTurn:()=>false,openSettings,readOnly:()=>borrowed,refresh:()=>{refreshes++;},
     issues:politics,annals:noop,num:String,kaiguan:noop,per:{tier:'sovereign'},prof:{ling:{promulgate:'普通推演',empty:'本月',done:'已拟'}},
     runAdvance:court=>ordinary.push(court)
   });
 let caption;
 const clockPaint=make(desk.slice(desk.indexOf('  function paintClockTime('),desk.indexOf('  function refreshClockDay('))+
   ';return paintClockTime;',{
     game,num:String,time:{update:row=>caption=row.label},li:{update:noop},per:{get previewing(){return borrowed;}}
   });
 const clockLabel=()=>{clockPaint();return caption;};
 const select=(sheet,label)=>sheet.opts.actions.find(a=>a.label===label);
 const click=(sheet,label)=>select(sheet,label)?.onclick({close:why=>sheet.close(why)});
 return {show,select,click,notices,ordinary,normalAdvance,politics,clockLabel,perspective:()=>({previewing:borrowed}),
   refreshes:()=>refreshes,last:()=>shelves.at(-1),borrow:(b)=>{borrowed=b;fire('view:changed');}};
}
function chooseWireLimit(sheet,n){
 const select=pick(sheet.opts.content,node=>node?.props?.id==='configured-referee-wire-limit');
 assert(select);assert(select.children.some(option=>option.props.value===n));
 select.props.onchange({target:{value:String(n)}});
}
async function tryConfigured(x,pendingCalls,scenario){
 const {c,g,R}=x,desk=openNormalDesk(c);
 c.localStorage.setItem('tm_api',JSON.stringify(c.P.ai)); // fixture-only machine configuration, not saved with the world
 const ordinary=()=>{desk.show();return desk.last();};
 const opened=()=>{
   const a=ordinary();assert(desk.select(a,'普通推演'));assert(desk.select(a,'联网裁判试办'));
   desk.click(a,'联网裁判试办');assert.equal(desk.last().opts.title,'联网裁判试办');return desk.last();
 };
 assert(!desk.select(ordinary(),'联网裁判试办'),'a normal daily default does not see a referee option');
 g._tmTurnTiming='traditional';g.clock={enabled:true};
 assert.match(text(opened().opts.content),/不会替你关日钟/);
 assert(!desk.select(desk.last(),'确认联网试办本回合'));
 g.clock.enabled=false;
 const key=c.P.ai.key;c.P.ai.key='';
 const noKey=ordinary();desk.click(noKey,'联网裁判试办');
 assert.match(text(desk.last().opts.content),/主模型地址、密钥和模型名/);assert(!desk.select(desk.last(),'确认联网试办本回合'));
 c.P.ai.key=key;
 c.P.ai.agentModeEnabled=true;
 assert(!desk.select(opened(),'确认联网试办本回合'));c.P.ai.agentModeEnabled=false;
 const disabled=c.P.ai.url;c.P.ai.url='file:///not-a-provider';
 assert(!desk.select(opened(),'确认联网试办本回合'));c.P.ai.url=disabled;
 const model=c.P.ai.model;c.P.ai.model='';assert(!desk.select(opened(),'确认联网试办本回合'));c.P.ai.model=model;
 const ignored=opened();ignored.close('dismiss');await desk.click(ignored,'确认联网试办本回合');
 let stale=opened();
 desk.borrow(true);desk.borrow(false);await desk.click(stale,'确认联网试办本回合');
 assert.equal(c.GM.turn,x.initial);assert.equal(pendingCalls.length,0);
 stale=opened();c.P.ai.model='different-configured-model';
 await desk.click(stale,'确认联网试办本回合');c.P.ai.model='fixture';
 stale=opened();const proxy=c._tmConfiguredMachineRelay;
 c._tmConfiguredMachineRelay=()=> 'https://another-proxy.invalid/';
 await desk.click(stale,'确认联网试办本回合');c._tmConfiguredMachineRelay=proxy;
 assert.equal(c.GM.turn,x.initial);assert.equal(pendingCalls.length,0);
 assert(desk.notices.some(([event,notice])=>event==='kernel:toast'&&notice.text.includes('没有开始')));
 const invalid=R.Turn.configuredRequest(()=>true);assert(invalid.ready);
 assert.equal(R.Turn.configuredStart(invalid.token,{wireLimit:65}).state,'blocked');
 assert.equal(R.Turn.configuredStart(invalid.token,{wireLimit:8}).state,'blocked');
 assert.equal(pendingCalls.length,0);
 const from=opened();assert.match(text(from.opts.content),/确认后.*主模型.*计费/);
 const hitsBudget=scenario>=7;
 if(hitsBudget)chooseWireLimit(from,8);
 const initialRefresh=desk.refreshes(),startGen=c._tmLoadGen||0;
 const before=await x.saved();
 x.navigateDuringWire=()=>{desk.borrow(true);desk.borrow(false);};
 if(scenario===4)c.renderGameState=()=>{c._tmLoadGen++;};
 const confirm=desk.click(from,'确认联网试办本回合');
 await desk.click(from,'确认联网试办本回合');
 await confirm;
 assert.equal(R.Turn.configuredStart({}).state,'blocked');
 assert.equal(desk.ordinary.length,0,'no silent fallback or ordinary click');
 assert.equal(g.clock.enabled,false);
 assert.equal(desk.notices.filter(([k])=>k==='game:advanced').length,scenario?0:1);
 const restored=desk.notices.filter(([kind,value])=>kind==='kernel:toast'&&/未提交.*已还原原回合/.test(value.text));
 assert.equal(restored.length,(scenario===2||scenario===5||hitsBudget)?1:0,'only the same-view exact transaction rollback may be reported');
 assert.equal(desk.refreshes()-initialRefresh,scenario===0||scenario===2||scenario===5||hitsBudget?1:0);
 if(hitsBudget){
   assert.match(restored[0][1].text,/达到已确认的发送上限.*未提交.*已还原原回合.*8 \/ 8 次/);
   assert.equal(pendingCalls.length,8,'counted actual dispatches must never cross the chosen limit');
 }
 assert.equal(c._tmLoadGen,startGen+(scenario===4?2:scenario?1:0));
 if(scenario){
   assert.equal(c.GM,g,'the transaction restored the same live world object');
   assert.deepEqual(await x.saved(),before);
   assert.equal(R.Turn.takeConfiguredRestoration({state:'rolled-back',turn:x.initial}),false);
 }
 const saved=await x.saved();
 assert.deepEqual(saved.map(row=>row.GM.turn),scenario?[x.initial,x.initial]:[x.initial+1,x.initial+1]);
 if(!scenario){
   assert(saved.every(row=>row.GM._tmTurnTiming==='traditional'));
   const seen=pendingCalls.length,named=c.GM.playerCharacterId,branch=c.GM._timelineId,oldG=c.GM;
   const keyBefore=c.P.ai.key,firstDay=c.TM.SimTime.now(c.GM),campaign=c.GM._campaignId;
   restoreFixture(c);c.renderGameState=()=>{};const el=c._$;c._$=id=>({...el(id),value:''});
   assert.equal(await uiLoader(c).load('slot:0'),true);
   const continued=c.GM._timelineId;
   assert.notEqual(c.GM,oldG);assert.notEqual(continued,branch);assert.equal(c.GM._parentTimelineId,branch);
   assert.equal(c.GM._campaignId,campaign);assert.equal(c.GM.playerCharacterId,named);
   assert.equal(c.GM.turn,x.initial+1);assert.equal(c.P.ai.key,keyBefore);assert.equal(pendingCalls.length,seen);
   assert.equal(c.TM.SimTime.now(c.GM),firstDay);
   x.useFixedJudge();
   const reloaded=openNormalDesk(c);reloaded.show();reloaded.click(reloaded.last(),'联网裁判试办');
   assert(reloaded.select(reloaded.last(),'确认联网试办本回合'));
   assert.equal(pendingCalls.length,seen);
   await reloaded.click(reloaded.last(),'确认联网试办本回合');
   assert(pendingCalls.length>seen);
   const pair=await x.saved();
   assert.deepEqual(pair.map(row=>row.GM.turn),[x.initial+2,x.initial+2]);
   assert.equal(reloaded.notices.filter(([k])=>k==='game:advanced').length,1);
   assert(pair.every(row=>row.GM._timelineId===continued&&row.GM._campaignId===campaign&&row.GM._tmTurnTiming==='traditional'&&c.TM.SimTime.now(row.GM)===firstDay+30));
 }
 console.log('PASS real NewUI turn menu, explicit configured request and fixed native wire',scenario?'same-view or stale rollback '+scenario:'committed and reopened');
}
async function tryDeviceSetup(x,wire){
 const {c,g}=x,foreignModel='https://archive-model.invalid/v1',foreignRelay='https://archive-relay.invalid/proxy';
 g._tmTurnTiming='traditional';g.clock={enabled:false};
 c.P.ai.url=foreignModel;c.P.conf.webCorsProxyUrl=foreignRelay;
 const machine={key:'already-saved-fixture',model:'fixture'};
 c.localStorage.setItem('tm_api',JSON.stringify(machine));
 const desk=openNormalDesk(c);
 const reopenSetup=()=>{
   desk.show();desk.click(desk.last(),'联网裁判试办');
   const trial=desk.last();
   assert(!desk.select(trial,'确认联网试办本回合'));
   desk.click(trial,'去典章设置本机主模型');
   const form=desk.last();
   assert.equal(form.opts.title,'典章 · 本机主模型');
   const find=id=>pick(form.opts.content,n=>n?.props?.placeholder===id);
   const address=find('https://…/v1'), model=find('Model_ID'),secret=find('留空则保留已存本机密钥'), relay=find('留空则直连');
   assert(address&&model&&secret&&relay);
   assert.equal(address.props.value,'');assert.equal(model.props.value,'fixture');
   assert.equal(secret.props.type,'password');assert.equal(secret.props.value,'');assert.equal(relay.props.value,'');
   assert.doesNotMatch(text(form.opts.content),/archive-relay|archive-model|already-saved-fixture/);
   return {form,address,model,secret,relay};
 };
 let entry=reopenSetup();
 entry.address.value='https://offline.invalid/v1';entry.model.value='fixture';entry.secret.value='';entry.relay.value='';
 desk.borrow(true);desk.borrow(false);
 desk.click(entry.form,'保存本机设置');
 assert.deepEqual(JSON.parse(c.localStorage.getItem('tm_api')),machine);assert.equal(wire.length,0);
 entry=reopenSetup();
 entry.address.value='https://offline.invalid/v1';entry.model.value='fixture';entry.secret.value='';entry.relay.value='';
 const other={key:'different-saved-fixture',model:'other-model',url:'https://other-device.invalid/v1'};
 c.localStorage.setItem('tm_api',JSON.stringify(other));
 desk.click(entry.form,'保存本机设置');
 assert.match(text(entry.form.opts.content),/本机配置已变/);
 assert.deepEqual(JSON.parse(c.localStorage.getItem('tm_api')),other);
 assert.equal(wire.length,0);
 entry.form.close('dismiss');c.localStorage.setItem('tm_api',JSON.stringify(machine));
 entry=reopenSetup();
 entry.address.value='https://offline.invalid/v1';entry.model.value='fixture';entry.secret.value='';
 entry.relay.value='https://reversible-fixture-relay.invalid';
 const put=c.localStorage.setItem;
 let fail=true;
 c.localStorage.setItem=(k,v)=>{if(k==='tm_api'&&fail){fail=false;throw Error('synthetic storage failure');}return put(k,v);};
 desk.click(entry.form,'保存本机设置');
 assert.equal(entry.form.closing,false);assert.match(text(entry.form.opts.content),/未完整保存/);
 assert.deepEqual(JSON.parse(c.localStorage.getItem('tm_api')),machine);
 assert.equal(c.localStorage.getItem('tm_web_cors_proxy'),null);assert.equal(c.P.ai.url,foreignModel);
 assert.equal(wire.length,0);
 entry.relay.value='';
 desk.click(entry.form,'保存本机设置');
 assert.equal(entry.form.why,'saved-device');
 assert.deepEqual(JSON.parse(c.localStorage.getItem('tm_api')),{...machine,url:'https://offline.invalid/v1'});
 assert.equal(c.P.ai.url,'https://offline.invalid/v1');assert.equal(c.P.ai.key,machine.key);
 assert.equal(c.localStorage.getItem('tm_web_cors_proxy'),null);assert.equal(wire.length,0);
 assert.equal(g.turn,x.initial);
 desk.show();desk.click(desk.last(),'联网裁判试办');
 assert.match(text(desk.last().opts.content),/本机主模型：https:\/\/offline\.invalid/);
 assert(desk.select(desk.last(),'确认联网试办本回合'));assert.equal(wire.length,0);
 await desk.click(desk.last(),'确认联网试办本回合');
 assert(wire.length>0);assert(wire.every(v=>v==='https://offline.invalid/v1/chat/completions'));
 assert.deepEqual((await x.saved()).map(r=>r.GM.turn),[x.initial+1,x.initial+1]);
 console.log('PASS device setup handoff rejects archive fields, restores failed storage, then still needs explicit turn confirmation');
}
async function raceQuotaLoad(x,wire,turn,id,locate,variant){
 const {c,db,peer}=x;
 let record=await db.api.load('slot_0');
 const gzip=variant.startsWith('gzip-'),duringDecode=gzip&&variant!=='gzip-legacy';
 const retains=variant==='stable'||variant==='gzip-stable';
 if(variant==='gzip-legacy'){
   peer.c.crypto=undefined; // simulate a pre-version writer in this established synthetic store
   const meta={type:'auto',turn:record.turn,campaignId:record.campaignId,timelineId:record.timelineId};
   assert(await peer.api.saveManyAtomic(['slot_0','autosave'].map(id=>({id,gameState:record.gameState,meta}))));
   record=await db.api.load('slot_0');
 }
 const distinct={'foreign-timeline':{timelineId:'tml_other_archive_123'},'foreign-campaign':{campaignId:'tmc_other_origin_123'}}[variant];
 if(distinct){
   const original=record.gameState;
   const meta={type:'auto',turn:record.turn,campaignId:record.campaignId,timelineId:record.timelineId,...distinct};
   assert(await peer.api.saveManyAtomic(['slot_0','autosave'].map(id=>({id,gameState:original,meta}))));
   record=await db.api.load('slot_0');
   assert.deepEqual(record.gameState,original);
   for(const [k,v] of Object.entries(distinct))assert.equal(record[k],v);
 }
 const mirror=await db.api.load('autosave');
 assert.deepEqual(record.gameState,mirror.gameState);
 assert.equal(record.timestamp,mirror.timestamp);
 assert.equal(record.campaignId,mirror.campaignId);assert.equal(record.timelineId,mirror.timelineId);
 if(gzip){
   if(variant==='gzip-legacy')assert.equal(record.archiveWriteVersion,undefined);
   else assert.match(record.archiveWriteVersion,/^[a-f0-9]{32}$/);
   assert.equal(record.archiveWriteVersion,mirror.archiveWriteVersion);
 }
 // Even if the real writer samples the same time and both archive identities
 // are unchanged, a different full payload cannot carry the old proof.
 peer.c.Date=class extends Date{static now(){return record.timestamp;}};
 let begin,unblock;
 const entered=new Promise(r=>begin=r),held=new Promise(r=>unblock=r);
 const previousHydrator=c.ChronicleSystem.hydrateDurableRecords,codec=db.c.SaveCompression;
 const decompress=codec.decompress;
 let decodes=0;
 if(gzip){
   const raw=x.archiveBacking.rows('saves');
   for(const id of ['slot_0','autosave']){
     assert.equal(raw.get(id)._compressed,true,'the game actually persisted compressed payloads');
     const bytes=new Uint8Array(await raw.get(id).gameState.slice(0,2).arrayBuffer());
     assert.deepEqual([...bytes],[0x1f,0x8b],'actual gzip with independent pages');
   }
 }
 if(duringDecode){
   codec.decompress=async function(data){
     if(++decodes===2){begin();await held;} // first decode loads selected primary, second begins the proof check
     return decompress.call(this,data);
   };
 }else c.ChronicleSystem.hydrateDurableRecords=async(...args)=>{
   if(previousHydrator)await previousHydrator(...args);
   begin();await held;
 };
 const sent=wire.length,loading=uiLoader(c).load('slot:0');
 await entered;
 let expectedPrimary=record,expectedMirror=mirror,terminalReads;
 try{
   const inFlight=c.GM.shijiHistory.findIndex(r=>r.turn===turn);
   assert.equal(locate.read(inFlight,turn,true),null,'hydration must not surface a provisional stamp');
   if(variant==='mirror'||variant==='both'||variant==='gzip-race'||variant==='gzip-single-race'){
     const newer=structuredClone(record.gameState);newer.P.keju.quotaPerExam=371;
     const meta={type:'auto',turn:record.turn,campaignId:record.campaignId,timelineId:record.timelineId};
     if(variant==='gzip-race'){
       assert(await peer.api.saveManyAtomic(['slot_0','autosave'].map(id=>({id,gameState:newer,meta}))));
       expectedPrimary=await peer.api.load('slot_0');
     }else{
       assert(await peer.api.save('autosave',newer,meta));
       if(variant==='both'){assert(await peer.api.save('slot_0',newer,meta));expectedPrimary=await peer.api.load('slot_0');}
     }
     expectedMirror=await peer.api.load('autosave');
     assert.equal(expectedMirror.timestamp,record.timestamp);assert.equal(expectedMirror.turn,record.turn);
     if(gzip){
       assert.notEqual(expectedMirror.archiveWriteVersion,mirror.archiveWriteVersion);
       assert.equal(expectedPrimary.archiveWriteVersion===expectedMirror.archiveWriteVersion,variant==='gzip-race');
     }
   }
   if(duringDecode)terminalReads=x.archiveBacking.requests.length;
 }finally{unblock();}
 assert.equal(await loading,true,'a proof race must not reject the selected ordinary main save');
 c.ChronicleSystem.hydrateDurableRecords=previousHydrator;
 codec.decompress=decompress;
 if(duringDecode){
   assert.equal(decodes,3,'only the selected and originally captured payloads decode; the final comparison may not decode again');
   const finalGets=x.archiveBacking.requests.slice(terminalReads).filter(r=>r.kind==='get'&&r.store==='saves');
   assert.equal(finalGets.length,2);assert.equal(finalGets[0].tx,finalGets[1].tx);
   assert.equal(finalGets[0].tx.mode,'readonly');
 }
 assert.equal(c.P.keju.quotaPerExam,370);assert.equal(wire.length,sent);
 const {page,read}=locate,idx=c.GM.shijiHistory.findIndex(r=>r.turn===turn),a=page(idx);
 const btn=pick(a.opts.content,n=>n.tag==='button.q-yapai'&&text(n)==='查看本回合公开实账');
 if(retains){
   assert(btn);btn.props.onclick();assert.match(text(a.opts.content),/本件已独立核账/);
 }else{
   assert(!btn,'actual annals must not show provenance from changed or foreign paired records');
   assert.equal(read(idx,turn,true),null);
   const book=c.GM._edictTracker.find(row=>row.id===id).outcomes[0];
   assert.equal(book.effects[0].after,370);assert.equal(book._refereeReceipt.independent,undefined);
 }
 a.close();
 assert.deepEqual(await db.api.load('slot_0'),expectedPrimary);
 assert.deepEqual(await db.api.load('autosave'),expectedMirror);
 console.log('PASS configured archive proof is bound to the unchanged loaded twin at commit',variant);
}
async function configuredRecallAfterReopen(x,wire,id,mode){
 const {c}=x,turn=c.GM.turn-1,sent=wire.length;
 const fact='每科取士名额 350 → 370，尚未开科。';
 if(mode==='pre-reopened-restricted'){
   const state=(await x.db.api.load('slot_0')).gameState;
   const annal=state.GM.shijiHistory.find(row=>row.turn===turn);
   annal.accessPolicy='ruler';
   state.GM.shijiHistory.push({id:'older-fixture-legacy-annal',turn:turn-1,
     generatedBy:c.TM.Referee.PublicHistory.tag,shizhengji:'另一卷旧式空稿'});
   assert(await x.db.api.saveManyAtomic(['slot_0','autosave'].map(id=>({id,gameState:state,meta:{type:'auto',turn:state.GM.turn}}))));
 }
 restoreFixture(c);c.renderGameState=()=>{};const el=c._$;c._$=who=>({...el(who),value:''});
 assert.equal(await uiLoader(c).load('slot:0'),true);
 assert.equal(wire.length,sent,'archive restoration never sends a configured request by itself');
 const g=c.GM,edict=g.edicts.find(e=>e.id===id),proof=g._edictTracker.find(e=>e.id===id).outcomes[0]._refereeReceipt;
 assert.equal(c.P.keju.quotaPerExam,370);
 assert.equal(proof.independent.timeline,g._parentTimelineId,'the original independent audit survives the real paired reopen');
 if(mode==='pre-private')edict._private=true;
 if(mode==='pre-invalid-proof')proof.number='r999';
 if(mode==='pre-foreign')proof.independent.timeline='tml_fixture_foreign_parent';
 if(mode==='pre-ambiguous')g.shijiHistory.push({...g.shijiHistory.find(row=>row.turn===turn)});
 const annal=g.shijiHistory.find(row=>row.turn===turn);
 if(mode==='pre-annal-access')Object.assign(annal,{public:true,visibility:'public',accessPolicy:'ruler'});
 if(mode==='pre-annal-acl')Object.assign(annal,{visibility:'public',acl:{readers:['fixture-ruler']}});
 if(mode==='pre-annal-denial')Object.assign(annal,{visibility:'public',isPublic:false});
 let reachedPairedWrite=false;
 if(mode==='write'||mode==='write-annal'){
   const save=x.db.api.saveManyAtomic;
   x.db.api.saveManyAtomic=function(entries,options){
     reachedPairedWrite=true;
     if(mode==='write-annal')annal.access='ruler';else edict._private=true;
     return save.call(this,entries,options);
   };
 }
 if(mode==='settlement'){
   const run=c._endTurn_updateSystems;
   c._endTurn_updateSystems=async(...args)=>{await run(...args);edict._private=true;};
 }
 const packets=[];
 x.observeConfiguredBody=body=>{
   packets.push(body);
   if(packets.length===1&&mode==='wire')edict._private=true;
   if(packets.length===1&&mode==='wire-annal')annal.accessPolicy='ruler';
 };
 const desk=openNormalDesk(c),before=await x.saved();
 x.useFixedJudge();desk.show();desk.click(desk.last(),'联网裁判试办');
 assert(desk.select(desk.last(),'确认联网试办本回合'));
 assert.equal(packets.length,0,'no transmission before the real ordinary confirmation');
 await desk.click(desk.last(),'确认联网试办本回合');
 assert(packets.length>0,x.errors.slice(-6).join('\n'));
 const material=JSON.stringify(packets[0]);
 if(mode.startsWith('pre-'))assert(!material.includes(fact),'an unauthoritative or closed previous fact is never recalled');
 else assert(packets[0].messages.some(m=>m.content.includes('往事，不代替现案或现值')&&m.content.includes('第'+turn+'回合：'+fact)),
   'next original NewUI turn actually receives the audited past fact');
 assert.doesNotMatch(material,/tml_fixture_foreign_parent|r999|诏准下科取士名额由350人调至370人。/);
 assert(packets.every(p=>!p.tools?.some(t=>(t.function||t).name==='settleExamPlaces')),'a historical memo is not a new write grant');
 assert(packets.filter(p=>p.messages[0]?.content.includes('史官')).every(p=>!JSON.stringify(p).includes(fact)),
   'the independent historian sees actual current receipts only');
 if(['wire','settlement','write','wire-annal','write-annal'].includes(mode)){
   if(mode.startsWith('wire'))assert.equal(packets.length,1,'loss of original visibility stops further replies');
   if(mode.startsWith('write'))assert(reachedPairedWrite,'must reach native paired storage guard');
   assert.deepEqual(await x.saved(),before);
   assert.equal(g.turn,turn+1);
   assert(desk.notices.some(([event,n])=>event==='kernel:toast'&&/未提交.*还原/.test(n.text)));
 }else{
   for(const file of await x.saved()){
     assert.equal(file.GM.turn,turn+2);assert.equal(file.P.keju.quotaPerExam,370);
     assert.equal(file.GM._edictTracker.find(e=>e.id===id).outcomes.length,1);
     assert.doesNotMatch(JSON.stringify(file.GM._aiMemory||[]),/350 → 370/);
   }
 }
 console.log('PASS next actual configured turn recalls only the original publicly audited predecessor',mode);
}
async function inspectConfiguredQuota(x,wire,id){
 const {c,g}=x,no=()=>{};
 const base=g._timelineId,turn=x.initial,fact='每科取士名额 350 → 370，尚未开科。',label='查看本回合公开实账';
 const source=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8');
 const make=(code,args)=>vm.runInContext('(function('+Object.keys(args).join(',')+'){'+code+'})',c)(...Object.values(args));
 const selectSource=source('ui/adapter/select.js'),adapter=source('ui/adapter/game.js');
 const select=make(selectSource.slice(selectSource.indexOf('\nconst txt ='),selectSource.indexOf('// 外间所知')).replace(/^export /gm,'')+
   ';return {annal};',{G:()=>c.GM,w:c});
 let borrowed=false;
 const b=adapter.slice(adapter.indexOf('  readPublicAnnals(idx'),adapter.indexOf('  readPublicReviewAnnals(idx'));
 const refereeTrial=make('return {'+b+'};',{w:c,perspective:()=>({previewing:borrowed}),rehearse:()=>c.TM.Referee.Rehearsal});
 const open=make(source('ui/screens/annals.js').replace(/^import .*$/gm,'').replace(/^export /gm,'')+';return openAnnals;',
   {h,num:String,hant:String,replaceChildren:(node,...kids)=>node.replaceChildren(...kids),juan(opts){
     let done;
     return {opts,body:{querySelector:()=>null},el:{querySelectorAll:()=>[]},closed:new Promise(r=>{done=r;}),close(){opts.onClosing();done();}};
   }});
 const listeners=new Map(),on=(event,f)=>{
   const set=listeners.get(event)||new Set();set.add(f);listeners.set(event,set);return ()=>set.delete(f);
 };
 const fire=event=>{for(const f of listeners.get(event)||[])f();};
 Object.assign(c,{addEventListener:no,removeEventListener:no});
 function page(index){
   return open({game:{select,refereeTrial,on},profile:()=>({annals:{title:'史册'}}),idx:index});
 }
 let idx=c.GM.shijiHistory.findIndex(r=>r.turn===turn);assert(idx>=0);
 let a=page(idx),click=pick(a.opts.content,n=>n.tag==='button.q-yapai'&&text(n)===label);
 assert(click,'the real ordinary annals screen must offer the audited original');click.props.onclick();
 assert(text(a.opts.content).includes(fact));assert.match(text(a.opts.content),/本件已独立核账/);
 assert.equal(refereeTrial.readPublicAnnals(idx+1,turn),null);
 borrowed=true;fire('view:changed');assert(!text(a.opts.content).includes(fact));
 borrowed=false;click.props.onclick();assert(!text(a.opts.content).includes(fact));a.close();
 const sent=wire.length;restoreFixture(c);c.renderGameState=no;const el=c._$;c._$=ident=>({...el(ident),value:''});
 if(x.peer)return raceQuotaLoad(x,wire,turn,id,{page,read:refereeTrial.readPublicAnnals},x.raceVariant);
 assert.equal(await uiLoader(c).load('slot:0'),true);
 assert.equal(c.GM._parentTimelineId,base);assert.notEqual(c.GM._timelineId,base);assert.equal(wire.length,sent);
 idx=c.GM.shijiHistory.findIndex(r=>r.turn===turn);assert(idx>=0);
 a=page(idx);
 click=pick(a.opts.content,n=>n.tag==='button.q-yapai'&&text(n)===label);assert(click);click.props.onclick();
 assert(text(a.opts.content).includes(fact));assert.match(text(a.opts.content),/不是现在名额/);a.close();
 const edict=c.GM.edicts.find(e=>e.id===id),history=c.GM.shijiHistory[idx],row=c.GM._edictTracker.find(e=>e.id===id);
 const witness=row.outcomes[0]._refereeReceipt, seal=witness.independent;
 for(const [obj,key,value] of [[edict,'_private',true],[history,'_private',true],[history,'accessPolicy','ruler'],
   [history,'audienceIds',['fixture-ruler']],[witness,'number','r999'],[seal,'after',371],[seal,'timeline','tml_other_archive_123'],[c.GM,'_forkTurn',turn]]){
   const old=obj[key],had=Object.hasOwn(obj,key);
   obj[key]=value;assert.equal(refereeTrial.readPublicAnnals(idx,turn),null,key);
   if(had)obj[key]=old;else delete obj[key];
   assert.equal(refereeTrial.readPublicAnnals(idx,turn),fact,key+' restored');
 }
 const portable=c.TM.Referee.PublicHistory.portableWorld(c.GM);assert.notEqual(portable,c.GM);
 assert.equal(portable._edictTracker.find(r=>r.id===id).outcomes[0]._refereeReceipt.independent,undefined);
 const originalWorld=c.GM;c.GM=portable;assert.equal(refereeTrial.readPublicAnnals(idx,turn),null);c.GM=originalWorld;
 const today=c.TM.SimTime.now(c.GM);
 x.useFixedJudge();const desk=openNormalDesk(c);desk.show();desk.click(desk.last(),'联网裁判试办');
 assert(desk.select(desk.last(),'确认联网试办本回合'));assert.equal(wire.length,sent);
 await desk.click(desk.last(),'确认联网试办本回合');
 assert.equal(wire.length>sent,true);assert.equal(c.TM.SimTime.now(c.GM),today+30);
 for(const slot of await x.saved()){
   assert.equal(slot.GM.turn,turn+2);assert.equal(slot.P.keju.quotaPerExam,370);
   assert.equal(slot.GM._edictTracker.find(r=>r.id===id).outcomes.length,1);
 }
 assert.equal(refereeTrial.readPublicAnnals(idx,turn),fact);
 const raw=(await x.db.api.load('slot_0')).gameState;
 const altered=structuredClone(raw);altered.P.keju.quotaPerExam=371;
 assert.equal(await x.db.api.save('autosave',altered,{type:'auto',turn:altered.GM.turn}),true);
 assert.equal(await uiLoader(c).load('slot:0'),true);
 assert.equal(c.P.keju.quotaPerExam,370,'a disagreeing mirror cannot prevent reading the genuine main world');
 assert.equal(refereeTrial.readPublicAnnals(idx,turn),null,'a divergent pair cannot carry independent provenance');
 assert.deepEqual((await x.db.api.load('slot_0')).gameState,raw);
 const oldFile=JSON.stringify({name:'fixture exported before correction',gameState:raw});
 c.FileReader=class {readAsText(){this.onload({target:{result:oldFile}});}};
 assert.equal(await c.SaveManager.importSave({},2),true);
 assert.equal(await uiLoader(c).load('slot:2'),true);
 assert.equal(c.P.keju.quotaPerExam,370);
 assert.equal(refereeTrial.readPublicAnnals(idx,turn),null,'no old export attaches ordinary audit provenance');
 console.log('PASS real ordinary archive reads exact approved quota after fresh open, then next confirmed turn saves without repeating the original');
}
async function tryConfiguredProject(x,wire,mode){
 const {c,g}=x,publicName='甲州原在办义学',confidentialName='从未公布的商队底册',project='native-school',side='fa';
 g._tmTurnTiming='traditional';g.clock={enabled:false};g._npcActionState.politicalPending=[];g.activeProjects=[];
 c.load('tm-referee-write-project.js');
 g.facs.forEach(f=>{f.isPlayer=f.id===side;});
 const src={id:project,name:publicName,type:'学堂',factionId:side,status:'active',region:'甲州',visibility:mode==='hidden'?'private':'public',progress:18};
 const spawn=c.applyAITurnChanges({_strictValidation:true,project_updates:[src,
   {id:'native-closed',name:confidentialName,type:'商队',factionId:side,status:'active',region:'乙州',visibility:'private',progress:27}]});
 assert(spawn.ok,JSON.stringify(spawn));
 const row=g.activeProjects.find(p=>p.id===project);
 assert(row&&row.progress===18&&row.visibility===src.visibility);
 const place=g.adminHierarchy[side].divisions[0];
 const restricted={
   'legacy-confidential':{_confidential:true},
   'known-confidential':{isConfidential:true},
   'unmarked':{visibility:undefined},
   'explicit-denial':{public:false},
   'aliased-denial':{isPublic:false},
   'audience-denial':{audience:'office'},
   'unknown-scope':{readScope:'pending-review'},
   'restricted-recipients':{knownBy:['fixture-ruler']},
   'unverified-marker':{_private:0}
 };
 if(restricted[mode])Object.assign(row,restricted[mode]);
 if(mode==='confidential-place')place._confidential=true;
 if(mode==='public-with-legacy-false'){row._confidential=false;row.readScope='public';}
 const eligible=mode!=='hidden'&&mode!=='confidential-place'&&!Object.hasOwn(restricted,mode);
 const previousProject=JSON.stringify(row);
 const before=await x.saved(),money=structuredClone(g.adminHierarchy),fix=fixedAnswer({}),actions=[];
 c.localStorage.setItem('tm_api',JSON.stringify(c.P.ai));
 let lastKind,count=0,offered=false,agenda,receipt,auditCount=0;
 const fact=publicName+' 18% → 23%，仍在办。',answer=(text,toolCalls=[])=>({ok:true,text,assistant:{role:'assistant',text,toolCalls}});
 x.chooseJudge((conv,opt)=>{
   if(opt.id==='referee-project-audit'){
     const pkt=JSON.parse(conv.messages[0].text);auditCount++;
     assert.equal(pkt.receipt,receipt);assert.equal(pkt.claim,fact);assert.deepEqual([pkt.ledger.before,pkt.ledger.after],[18,23]);
     return answer(JSON.stringify({accept:mode!=='audit-denied',receipt}));
   }
   if(opt.id==='referee-chronicle')return fix(conv,opt);
   if(!agenda){
     offered=conv.tools.some(t=>t.name==='advancePublicProject');
     assert.equal(offered,eligible,'only a genuinely public original may offer the writer');
     if(!eligible)return fix(conv,opt);
     const matters=Array.from(conv.messages[0].text.matchAll(/^- (p\/\S+?)「/gm),p=>p[1]);
     const matter=matters.find(id=>id.includes('/project/'));assert(matter);
     const row={matter,project,degree:'中',reason:'按原学堂进度续办'};
     agenda=[['inspectMatter',{matter}],['advancePublicProject',row],['closeMatter',{matter,account:fact}],
       ...matters.filter(id=>id.includes('/facet/')).map(matter=>['closeMatter',{matter,account:'本期无事，因未见另案待核。'}])];
   }
   if(!eligible)return fix(conv,opt);
   const last=conv.messages.at(-1).results?.[0];
   if(lastKind==='advancePublicProject'){
     assert(!last?.isError,last?.content);
     receipt=last.content.match(/^【回执 (r\d+)/)?.[1];assert(receipt);
   }
   if(last?.isError&&mode==='audit-denied')agenda=[];
   else if(last)assert(!last.isError,last.content);
   const next=agenda.shift();lastKind=next?.[0];
   if(!lastKind)return answer('本回合没有其他可复核事项。');
   actions.push(lastKind);
   return answer('',[{name:lastKind,input:next[1],id:'public-project-'+(++count)}]);
 });
 x.observeConfiguredBody=packet=>{
   const text=JSON.stringify(packet);
   assert.doesNotMatch(text,/从未公布的商队底册/);
   if(!eligible)assert(!text.includes(publicName)&&!text.includes(project),'limited project cannot enter any fixed provider packet');
 };
 const desk=openNormalDesk(c);desk.show();desk.click(desk.last(),'联网裁判试办');
 assert(desk.select(desk.last(),'确认联网试办本回合'));
 let reachedPairedWrite=false;
 if(mode==='late'){
   const actual=c._endTurn_updateSystems;
   c._endTurn_updateSystems=async(...args)=>{await actual(...args);row.visibility='private';};
 }
 if(mode==='late-confidential-place'){
   const save=x.db.api.saveManyAtomic;
   x.db.api.saveManyAtomic=function(entries,options){
     reachedPairedWrite=true;assert.equal(row.progress,23,'the native progress had provisionally landed');
     place._confidential=true;
     return save.call(this,entries,options);
   };
 }
 await desk.click(desk.last(),'确认联网试办本回合');
 assert.equal(offered,eligible,'normal turn must only make the eligible original writer reachable');
 assert(wire.length>0,x.errors.join('\n'));
 const actual=await x.saved();
 if(mode==='late'||mode==='audit-denied'||mode==='late-confidential-place'){
   if(mode==='late-confidential-place')assert(reachedPairedWrite,'exercise the original paired storage guard');
   assert.equal(g.turn,x.initial);assert.equal(g.activeProjects.find(p=>p.id===project).progress,18);
   assert.deepEqual(actual,before);
 }else{
   assert.equal(g.turn,x.initial+1,x.errors.join('\n'));
   for(const {GM:state} of actual){
     const p=state.activeProjects.find(x=>x.id===project);
     assert.equal(p.progress,eligible?23:18);assert.equal(p.status,'active');assert.equal(state.activeProjects[1].progress,27);
     assert.deepEqual(state.adminHierarchy,money);
     if(eligible){
       assert.equal(p._lastUpdated,x.initial);assert.doesNotMatch(JSON.stringify(state.shijiHistory),/从未公布/);
     }else{
       assert.equal(JSON.stringify(p),previousProject,'private project state is not updated or removed');
       assert.doesNotMatch(JSON.stringify(state.shijiHistory),/甲州原在办义学/);
     }
   }
 }
 assert.equal(auditCount,eligible?1:0);
 console.log('PASS actual configured public project via original case, native ledger and two slots',mode);
}
async function tryConfiguredOneRejection(x,wire,mode){
 const {c,g}=x,privateReply='朱批只与原奏者存：数目仍待复核。',body='这封原奏有实确信息，不是史官材料。';
 const actor=g.chars.find(r=>r.id==='a'),other=g.chars.find(r=>r.id==='b'),ruler=g.chars.find(r=>r.id===g.playerCharacterId);
 g._tmTurnTiming='traditional';g.clock={enabled:false};g._npcActionState.politicalPending=[];
 g.facs.forEach(f=>{f.isPlayer=f.id==='fa';});
 const regen=c.generateMemorials;
 ['tm-map-locations.js','tm-npc-daily-activities.js','tm-memorials.js'].forEach(c.load);
 c._origGenMem=c.generateMemorials;c.generateMemorials=regen;c.renderMemorials=()=>{};
 g.mapData={locationBindingContract:{schema:'source-text-location-v2'},regions:[
   {id:'place-a',name:'城内'},{id:'place-b',name:'城外'}
 ]};
 for(const ch of [actor,ruler])Object.assign(ch,{location:'城内',regionId:'place-a',mapRegionId:'place-a'});
 assert(c.TM.NPC.DailyActivities.canDeliver(actor,ruler,g));
 c.adjustCharacterLoyalty=(r,d)=>{r.loyalty+=d;}; // base simulation math port; actual native decision chooses all effects.
 const loyalty=actor.loyalty,stress=Number(actor.stress)||0;
 const signedRecipient=mode==='wrong-signed-recipient'?other.id:mode==='matching-signed-recipient'?ruler.id:undefined;
 const own=g.facs.find(f=>f.id===actor.factionId),foreign=g.facs.find(f=>f.id===other.factionId);
 assert(own&&foreign&&own!==foreign);
 const signedOrg=mode==='wrong-signed-org'?foreign.id:mode==='matching-org'?own.id:undefined;
 const signedTargetOrg=mode==='wrong-signed-target-org'?foreign.id:mode==='matching-org'?own.id:undefined;
 const signedToFaction=mode==='matching-org'?own.id:undefined;
 const petition=c.NpcBehaviorRegistry.execute(actor,{actionId:'fixture:unique-native-rejection',behaviorType:'petition',
   actorId:actor.id,targetId:ruler.id,recipientId:signedRecipient,organizationId:signedOrg,
   targetOrganizationId:signedTargetOrg,toFactionId:signedToFaction,title:'本地核对原卷',content:body});
 assert.equal(petition.outcome,'submitted');
 const id=petition.operationRefs[0].id,m=g.memorials.find(r=>r.id===id);
 const src=fs.readFileSync(path.join(__dirname,'../ui/adapter/game.js'),'utf8');
 const start=src.indexOf('  memorial(id, action'),end=src.indexOf('  // 侨置',start);
 const act=vm.runInContext('(w,bus,perspective)=>({'+src.slice(start,end)+'})',c)(c,{emit(){}},()=>({previewing:false}));
 const restricted={
   private:{_private:true},'public-off':{public:false},'legacy-secret':{_secret:true},screened:{screened:true},
   'closed-visibility':{visibility:'closed'},'unknown-visibility':{visibility:null},'restricted-access':{accessPolicy:'ruler'},
   'contradictory-audience':{visibility:'public',audience:'staff'},'limited-list':{visibility:'public',visibleTo:[ruler.id]},
   'sealed-category':{category:'密奏'},'unknown-public':{public:'unknown'}
 };
 const conflicting={
   'wrong-from-id':{fromId:other.id},
   'wrong-sender-alias':{fromId:actor.id,senderId:other.id},
   'wrong-presenter-id':{senderId:actor.id,presenterId:other.id},
   'wrong-author-id':{authorId:other.id},
   'wrong-paper-actor':{actorId:other.id},
   'wrong-recipient-alias':{toId:ruler.id,recipientId:other.id},
   'wrong-receiver-id':{targetId:ruler.id,receiverId:other.id},
   'wrong-paper-target':{targetId:other.id},
   'wrong-recipient-name':{toId:ruler.id,to:other.name},
   'wrong-paper-org':{fromId:actor.id,toId:ruler.id,organizationId:foreign.id,factionId:own.id},
   'wrong-paper-faction':{fromId:actor.id,toId:ruler.id,organizationId:own.id,factionId:foreign.id},
   'wrong-faction-name':{fromId:actor.id,toId:ruler.id,organizationId:own.id,factionName:foreign.name},
   'wrong-receiver-faction':{fromId:actor.id,toId:ruler.id,recipientFactionId:foreign.id}
 };
 if(Object.hasOwn(restricted,mode))Object.assign(m,restricted[mode]);
 if(Object.hasOwn(conflicting,mode))Object.assign(m,conflicting[mode]);
 if(mode==='matching-route'||mode==='missing-root-receipt')Object.assign(m,{fromId:actor.id,senderId:actor.id,presenterId:actor.id,authorId:actor.id,actorId:actor.id,
   toId:ruler.id,targetId:ruler.id,recipientId:ruler.id,receiverId:ruler.id,to:ruler.name,recipientName:ruler.name});
 if(mode==='missing-route')Object.assign(m,{fromId:null,senderId:undefined,toId:null,receiverId:undefined});
 if(mode==='missing-org')Object.assign(m,{organizationId:null,factionId:undefined,factionName:null,faction:''});
 if(mode==='matching-org')Object.assign(m,{organizationId:own.id,factionId:own.id,faction:own.name,factionName:own.name,
   organization:own.id,organizationName:own.name,fromFactionId:own.id,recipientFactionId:own.id});
 const originalReceipt=g._npcActionState.receipts[JSON.stringify([petition.actionId,'execute'])];
 assert(originalReceipt);
 if(signedRecipient)assert.equal(JSON.parse(originalReceipt.signature).recipientId,signedRecipient,'the native original signature contains the explicit recipient');
 if(signedOrg)assert.equal(JSON.parse(originalReceipt.signature).organizationId,signedOrg,'the native original signature retains the side');
 if(signedTargetOrg)assert.equal(JSON.parse(originalReceipt.signature).targetOrganizationId,signedTargetOrg);
 if(signedToFaction)assert.equal(JSON.parse(originalReceipt.signature).toFactionId,signedToFaction);
 if(mode==='wrong-receipt-org')originalReceipt.result.organizationId=foreign.id;
 if(mode==='wrong-current-sender-side')actor.factionName=foreign.name;
 if(mode==='restricted-receipt')originalReceipt.result.public=false;
 if(mode==='wrong-receipt-sender')originalReceipt.result.senderId=other.id;
 if(mode==='wrong-receipt-receiver')originalReceipt.result.receiverId=other.id;
 if(mode==='missing-root-receipt')delete g._npcActionState.receipts[JSON.stringify([petition.actionId,'execute'])];
 if(mode==='explicit-public')Object.assign(m,{public:true,visibility:'public',access:'public',accessPolicy:'public',audience:'public'});
 if(mode==='remote')Object.assign(actor,{location:'城外',regionId:'place-b',mapRegionId:'place-b'});
 if(['original','public-off','explicit-public','wrong-from-id','matching-route','wrong-paper-org','matching-org'].includes(mode)){
   const script=(file,args,name)=>vm.runInContext('(function('+Object.keys(args).join(',')+'){'+fs.readFileSync(
     path.join(__dirname,'..',file),'utf8').replace(/^import .*$/gm,'').replace(/^export /gm,'')+';return '+name+';})',c)(...Object.values(args));
   const select=script('ui/adapter/select.js',{},'{docket}'),noop=()=>{};
   c.document.addEventListener=noop;
   const dom=(...args)=>Object.assign(h(...args),{addEventListener:noop,scrollIntoView:noop,scrollWidth:100,offsetWidth:100});
   const root=dom('main'),repaint=(node,...child)=>node.replaceChildren(...child);let cleared=0;
   const make=script('ui/screens/docket.js',{h:dom,bus:{emit:noop},num:String,grade:String,homography:()=>'',juan:noop,
     zhou:()=>dom('span'),faceDot:()=>dom('span'),yapai:(label,props)=>dom('button',props,label),loadFonts:async()=>{},replaceChildren:repaint},'createDocket');
   const screen=make({root,study:{onFrame:noop,setMemorialPaper:noop,setShot:noop},
     game:{select,docket:{draft:()=>null,clearDraft:()=>{cleared++;}},act,on:noop},
     profile:()=>({desk:'案头',channels:[],docket:{title:'折目',name:'奏疏',empty:'暂无',reply:'朱批',hint:'写批语',
       sign:'{name}',signBare:'{name}',verdicts:[['rejected','驳回','驳回原折']],groups:{held:'留中',done:'已批'}}})});
   await screen.open(id);
   assert.match(text(root),/这封原奏有实确/);
   const letter=pick(root,n=>n.tag==='textarea.ink'),button=pick(root,n=>n.tag?.startsWith('button.slip')&&text(n)==='驳回');
   assert(letter&&button);letter.value=privateReply;
   await button.props.onclick();assert.equal(cleared,1,'actual NewUI docket seals and retires the used paper draft');
 }else act.memorial(id,mode==='approved'?'approved':'rejected',privateReply);
 if(mode==='two'){
   const second=c.NpcBehaviorRegistry.execute(actor,{actionId:'fixture:second-native-rejection',behaviorType:'petition',
     actorId:actor.id,targetId:ruler.id,title:'第二真折',content:'这一份也递入当前案。'});
   assert.equal(second.outcome,'submitted');
   act.memorial(second.operationRefs[0].id,'rejected','第二真折的普通驳回。');
 }
 assert.equal(m._commitApplied,false);
 if(mode==='forged')m.content+='原件已另换';
 c.localStorage.setItem('tm_api',JSON.stringify(c.P.ai));x.useFixedJudge();
 x.observeConfiguredBody=request=>{
   assert.doesNotMatch(JSON.stringify(request),/数目仍待复核|这封原奏有实确/,'private text stays out of every actual fixed provider packet');
 };
 if(mode==='reopened'){
   const state=c._buildSaveState({format:'idb',detach:true});
   const meta={type:'auto',turn:g.turn,campaignId:g._campaignId,timelineId:g._timelineId};
   assert(await x.db.api.saveManyAtomic(x.slots.map(id=>({id,gameState:state,meta}))));
   restoreFixture(c);c.renderGameState=()=>{};const original=c._$;c._$=key=>({...original(key),value:''});
   assert.equal(await uiLoader(c).load('slot:0'),true,x.errors.join('\n'));
   const retained=c.GM.memorials.find(p=>p.id===id);
   assert.equal(retained.status,'rejected');assert.equal(retained.reply,privateReply);assert.equal(retained._commitApplied,false);
 }
 const before=await x.saved(),desk=openNormalDesk(c);
 const open=()=>{desk.show();desk.click(desk.last(),'联网裁判试办');return desk.last();};
 const paper=open();
 if(Object.hasOwn(restricted,mode)||Object.hasOwn(conflicting,mode)||
    ['restricted-receipt','wrong-receipt-sender','wrong-receipt-receiver','wrong-signed-recipient','wrong-receipt-org','wrong-current-sender-side','wrong-signed-org','wrong-signed-target-org','missing-root-receipt','approved','remote','forged','two','reopened'].includes(mode)){
   assert(!desk.select(paper,'确认联网试办本回合'),'a restricted or contradictory original must not offer configured consent: '+mode);
   assert.match(text(paper.opts.content),/批件.*待提交/);
   assert.deepEqual(await x.saved(),before);assert.equal(wire.length,0);assert.equal(m._commitApplied,false);assert.equal(actor.loyalty,loyalty);
   if(mode==='public-off'||mode==='wrong-from-id'||mode==='wrong-paper-org'){
     c._commitMemorialDecisions();
     assert.equal(m._commitApplied,true,'the ordinary authoritative approval engine is unchanged when deliberately chosen');
     assert.equal(actor.loyalty,loyalty-3);
     assert.equal(m.reply,privateReply);
     assert.equal(wire.length,0);assert.deepEqual(await x.saved(),before);
   }
   console.log('PASS unsupported original remains ordinary-only',mode);return;
 }
 assert(desk.select(paper,'确认联网试办本回合'),'eligible single signer must not be forced back to ordinary inference');
 assert.match(text(paper.opts.content),/本地原奏/);assert.doesNotMatch(text(paper.opts.content),/数目仍待复核/);
 if(['public-after-offer','route-after-offer','org-after-offer'].includes(mode)){
   if(mode==='org-after-offer')m.organizationId=foreign.id;
   else if(mode==='route-after-offer')m.senderId=other.id;
   else m.public=false;
   await desk.click(paper,'确认联网试办本回合');
   assert.equal(wire.length,0);assert.equal(m._commitApplied,false);
   assert.equal(actor.loyalty,loyalty);assert.deepEqual(await x.saved(),before);
   console.log('PASS ineligible original after confirmation opens cannot start the turn');
   return;
 }
 if(['changed','late-public-off','late-receipt','late-status','late-receiver','late-receipt-identity','late-org'].includes(mode)){
   const update=c._endTurn_updateSystems;
   c._endTurn_updateSystems=async(...args)=>{
     assert.equal(actor.loyalty,loyalty-3); // Native effect really ran before this final source change.
     await update(...args);
     if(mode==='late-receipt')originalReceipt.result.screened=true;
     else if(mode==='late-public-off')m.public=false;
     else if(mode==='late-status')m.status='approved';
     else if(mode==='late-receiver')m.receiverId=other.id;
     else if(mode==='late-receipt-identity')originalReceipt.result.senderId=other.id;
     else if(mode==='late-org')m.factionId=foreign.id;
     else m._hidden=true;
   };
 }
 await desk.click(paper,'确认联网试办本回合');
 assert(wire.length>0,x.errors.join('\n'));
 if(['changed','late-public-off','late-receipt','late-status','late-receiver','late-receipt-identity','late-org'].includes(mode)){
   assert.deepEqual(await x.saved(),before);
   assert.equal(g.turn,x.initial);
   assert.equal(g.chars.find(r=>r.id===actor.id).loyalty,loyalty);
   assert.equal(g.memorials.find(r=>r.id===id)._commitApplied,false);
   assert(desk.notices.some(([k,v])=>k==='kernel:toast'&&/未提交.*已还原/.test(v.text)));
 }else{
   assert.equal(g.turn,x.initial+1,x.errors.join('\n'));
   for(const record of [...await x.saved(),{GM:g}]){
     assert.equal(record.GM.memorials.find(r=>r.id===id)._commitApplied,true);
     assert.equal(record.GM.memorials.find(r=>r.id===id).reply,privateReply);
     const ch=record.GM.chars.find(r=>r.id===actor.id);
     assert.equal(ch.loyalty,loyalty-3);assert.equal(ch.stress,Math.min(100,stress+5));
     assert.doesNotMatch(JSON.stringify(record.GM.shijiHistory),/数目仍待复核|这封原奏有实确/);
     assert(!(record.GM.letters||[]).some(r=>r._memorialId===id),'one local disposition does not invent a couriers');
   }
   c._commitMemorialDecisions();assert.equal(actor.loyalty,loyalty-3,'ordinary prep cannot repeat a committed original');
 }
 console.log('PASS single locally signed genuine rejection reaches original effects and exact saves',mode);
}
async function tryConfiguredMeeting(x,wire,ordinary=false){
 const {c,g}=x,D=()=>c.TM.NPC.DailyActivities,Meet=()=>c.TM.NPC.Meetings;
 const {PoliticalActions}=c.TM;
 g._tmTurnTiming=ordinary?'daily':'traditional';g.clock={enabled:ordinary};g._npcActionState.politicalPending=[];g._npcPlans=[];
 if(ordinary){c.P.ai={key:'',url:'',model:''};c.localStorage.removeItem('tm_api');c.P.time.daysPerTurn=30;}
 else c.localStorage.setItem('tm_api',JSON.stringify(c.P.ai));
 x.useFixedJudge();
 ['tm-map-locations.js','tm-map-route-days.js','tm-npc-daily-activities.js','tm-npc-travel.js','tm-npc-daily-ui.js'].forEach(c.load);
 assert(c.TM.PoliticalActions===PoliticalActions);
 g.mapData={locationBindingContract:{schema:'source-text-location-v2'},regions:[
   {id:'place-a',name:'城内',geographicCenter:[116,40],neighbors:['place-b']},
   {id:'place-b',name:'城外',geographicCenter:[117,40],neighbors:['place-a']}
 ]};
 const player=g.chars.find(p=>p.id===g.playerCharacterId);
 const npc=g.chars.find(p=>p.id==='a');
 for(const person of [player,npc])Object.assign(person,{location:'城内',regionId:'place-a',mapRegionId:'place-a',publicIdentity:true});
 g.affinityMap={[[player.name,npc.name].sort().join('|')]:70};
 c.TM.SimTime.ensure(g);
 if(ordinary){c.load('tm-timeline.js');c.load('tm-clock.js');c.TM.Clock.enable(g);}
 const previousDays=c.P.time.daysPerTurn,advance=async(n)=>{
   if(ordinary){
     for(let i=0;i<n;i++){
       const tick=await c.TM.Clock.stepDay(g,{silent:true,hasKey:false});
       assert(tick.ok,JSON.stringify(tick));
     }
     return;
   }
   c.P.time.daysPerTurn=n;
   const time=c.TM.SimTime,i=time.prepare(g);g.turn++;assert(time.commit(g,i).ok);
   g.busy=true;g._endTurnBusy=true;
   const r=c.TM.NPC.ActionLedger.advance(g);
   g.busy=false;g._endTurnBusy=false;
   assert(r.ok,r.reason);
 };
 const originalJudge=()=>c.TM.Referee.Turn.configuredRequest(()=>true);
 const source=D().submitNPC(npc,{actionId:'fixture-meeting-source',activityKind:'assistance',targetId:player.id,
   task:{kind:'material_summary',title:'整理确有所知的资料',materialRefs:[{kind:'character_public',characterId:npc.id}]}});
 assert.equal(source.outcome,'submitted',JSON.stringify(source));
 const step=(actor,planId,phase,choice)=>actor===player
   ?D().submitHuman(D().ticket(actor,{planId,phase}),{response:choice})
   :D().submitNPC(actor,{actionId:'fixture-meeting-'+phase,planId,phase,response:choice,expectedRevision:D().get(planId).localActivity.revision,termsVersion:D().get(planId).localActivity.termsVersion});
 await advance(1);assert.equal(step(player,source.planId,'respond','accept').outcome,'submitted');
 await advance(1);assert.equal(step(player,source.planId,'perform').outcome,'submitted');
 await advance(1);assert.equal(step(npc,source.planId,'feedback','satisfied').outcome,'completed');
 await advance(1);
 const opp=D().consultationOpportunities(npc).find(o=>o.action.targetId===player.id);
 assert(opp,'original handoff created an actual consultation opportunity');
 const m=D().submitNPC(npc,{actionId:'fixture-meeting-invite',activityKind:'meeting',targetId:player.id,
   meeting:{locationId:'place-a',requestedStartDay:D().day()+4,durationDays:2,windowDays:3,
     discussion:{topicId:opp.action.consultation.topicId,sourceOpportunity:opp.action.consultation.sourceOpportunity,preferredExchange:'question'}}});
 assert.equal(m.outcome,'submitted',JSON.stringify(m));const id=m.planId;
 assert.equal(step(player,id,'respond','accept').outcome,'submitted');
 c.load('tm-npc-local-ai.js');
 for(let i=0;i<12&&!Meet().pendingPlayerChoice();i++){
   if(ordinary){
     const plan=D().get(id);
     if(plan.localActivity.meeting.discussion.status==='awaiting_actor'){
       const a=plan.localActivity;
       const r=D().submitNPC(npc,{actionId:'fixture-due-original-ask',planId:id,phase:'discuss',
         exchangeChoice:'question',expectedRevision:a.revision,termsVersion:a.termsVersion});
       assert.equal(r.outcome,'submitted',JSON.stringify(r));
       continue;
     }
   }
   await advance(1);
 }
 const p=D().get(id);assert.equal(Meet().pendingPlayerChoice()?.phase,'discuss_response',JSON.stringify(p.localActivity.meeting));
 assert(p.localActivity.meeting.discussion.actorContent);
 c.P.time.daysPerTurn=previousDays;
 if(ordinary){
   const {Clock:K,SimTime:T}=c.TM,day=T.now(g),turn=g.turn;
   assert.equal(day,69);
   const blocked=await K.stepDay(g,{silent:true,hasKey:false});
   assert.equal(blocked.reason,'pending-meeting');assert.equal(T.now(g),day);
   assert.equal(K.getState(g).speed,0);assert.equal(wire.length,0);
   const desk=openNormalDesk(c);c.__newui={game:{perspective:desk.perspective}};
   const show=()=>{desk.show();return desk.last();};
   const choose=sheet=>pick(sheet.opts.content,n=>n.tag==='button'&&text(n)==='说明尚未确认');
   const replies=()=>D().get(id).steps.filter(row=>row.phase==='discuss_response');
   const before=await x.saved();
   let sheet=show();assert.equal(sheet.opts.title,'现场待答','ordinary NewUI must show the actual local decision without AI setup');
   assert.equal(desk.clockLabel(),'现场待答');
   assert(choose(sheet));assert(!desk.select(sheet,'去典章')&&!desk.select(sheet,'联网裁判试办'));
   const departed=choose(sheet);desk.borrow(true);
   const notices=desk.notices.length;
   assert.equal(desk.clockLabel(),'推演');assert.equal(desk.notices.length,notices,'observing the clock label is not an attempted write');
   departed.props.onclick();assert.equal(replies().length,0);
   desk.borrow(false);departed.props.onclick();assert.equal(replies().length,0,'pre-borrow choice remains stale when returning');
   sheet=show();const closed=choose(sheet);sheet.close('cancel');closed.props.onclick();
   assert.equal(replies().length,0);assert.equal(T.now(g),day);
   const changed=choose(show()),data=p.localActivity.meeting.discussion,savedQuestion=data.question;
   data.question='真实原案已变化，旧选择不可写。';changed.props.onclick();assert.equal(replies().length,0);data.question=savedQuestion;
   const freshly=choose(show());freshly.props.onclick();freshly.props.onclick();
   assert.equal(replies().length,1);assert.equal(p.localActivity.meeting.discussion.targetChoice,'uncertain');
   assert.equal(T.now(g),day);assert.equal(g.turn,turn);assert.equal(K.getState(g).speed,0);
   assert.equal(wire.length,0);assert.deepEqual(await x.saved(),before);
   assert.equal(desk.notices.filter(([name,ev])=>name==='game:changed'&&ev.what==='daily-meeting').length,1);
   assert((await K.stepDay(g,{silent:true,hasKey:false})).ok);assert.equal(T.now(g),day+1);
   assert.equal(replies().length,1);assert.equal(wire.length,0);
   assert.equal(desk.clockLabel(),'推演');
   const normal=show();assert.equal(normal.opts.title,'推演');
   assert(desk.select(normal,'去典章'),'once resolved, the ordinary inference menu and device setup remain unchanged');
   console.log('PASS actual keyless ordinary desk answers the original paused clock meeting once then permits explicit next day');
   return;
 }
 assert.equal(await x.db.api.saveManyAtomic(x.slots.map(id=>({id,gameState:{GM:structuredClone(g),P:{}},meta:{type:'auto',turn:g.turn}}))),true);
 const before=await x.saved(),turn=g.turn,desk=openNormalDesk(c);
 const sheet=()=>{desk.show();desk.click(desk.last(),'联网裁判试办');return desk.last();};
 const choose=s=>pick(s.opts.content,n=>n.tag==='button'&&text(n)==='说明尚未确认');
 let shown=sheet();assert(!desk.select(shown,'确认联网试办本回合'),'do not offer a paid confirmation when actual original choice awaits');
 assert(/现场交流/.test(text(shown.opts.content)));assert(choose(shown));
 assert.equal(originalJudge().ready,false);
 assert.equal(wire.length,0);assert.deepEqual(await x.saved(),before);
 const count=()=>D().get(id).steps.filter(s=>s.phase==='discuss_response').length;
 assert.equal(count(),0);
 const stale=choose(shown);desk.borrow(true);stale.props.onclick();assert.equal(count(),0);desk.borrow(false);
 shown=sheet();const closed=choose(shown);shown.close('cancel');closed.props.onclick();assert.equal(count(),0);
 shown=sheet();const replaced=choose(shown),discussion=p.localActivity.meeting.discussion;
 const previousQuestion=discussion.question;discussion.question='已另换话题，请重新核。';
 replaced.props.onclick();assert.equal(count(),0,'a changed original question cannot be submitted from an old panel');
 discussion.question=previousQuestion;
 shown=sheet();const genuine=choose(shown);genuine.props.onclick();genuine.props.onclick();
 assert.equal(count(),1);assert.equal(p.localActivity.meeting.discussion.targetChoice,'uncertain');
 assert.equal(wire.length,0);assert.deepEqual(await x.saved(),before);
 const final=sheet();assert(desk.select(final,'确认联网试办本回合'));
 await desk.click(final,'确认联网试办本回合');
 assert(wire.length>1,x.errors.join('\n'));
 assert.equal(c.GM.turn,turn+1,x.errors.join('\n'));
 for(const r of await x.saved()){
   assert.equal(r.GM.turn,turn+1);assert.equal(r.GM._npcPlans.find(p=>p.id===id).steps.filter(s=>s.phase==='discuss_response').length,1);
 }
 console.log('PASS actual local meeting at due day, NewUI choice/expiry/borrow, fresh fixed transport and both saves');
}
async function tryConfiguredEnding(x,wire,mode){
 const {c,g}=x,previousBenji={sections:[{fromTurn:1,toTurn:2,text:'原先本纪：已经实存的一卷。'}],composedTurn:2};
 g._tmTurnTiming='traditional';g.clock={enabled:false};g._npcActionState.politicalPending=[];g._benji=structuredClone(previousBenji);
 const ruler=g.chars.find(p=>p.isPlayer);ruler.importance=100;
 const initialOrder=g.chars.map(p=>p.id);
 c.P.conf={...c.P.conf,benjiEnabled:true};
 c.localStorage.setItem('tm_api',JSON.stringify(c.P.ai));x.useFixedJudge();
 c.load('tm-benji.js');
 const ordinary=[],queued=[],endingBus=new Map(),noop=()=>{};
 const on=(k,f)=>{const list=endingBus.get(k)||[];list.push(f);endingBus.set(k,list);return noop;};
 const bus={on,emit:(k,v)=>{for(const f of endingBus.get(k)||[])f(v);}};
 const root=h('main');
 let claim,legacyText='',box,ending,tsg;
 c.escHtml=String;c.MutationObserver=class{observe(){}disconnect(){}};
 c.document={body:{insertAdjacentHTML(_side,html){
   legacyText=html;
   tsg=h('div',html.match(/id="_taishigong"[^>]*>([^<]*)/u)?.[1]||'');
   box=h('div');ending={id:'_endgame',remove:noop,querySelector:id=>id==='#_taishigong'?tsg:null};
   assert(claim(ending),'the original overlay is claimed by NewUI');
 }},querySelector:id=>id==='#_endgame > div'?{appendChild:node=>box.append(node)}:null,
 getElementById:id=>id==='_taishigong'?tsg:null,createElement:tag=>h(tag)};
 const plain=(f,bindings,result)=>vm.runInContext('(function('+Object.keys(bindings).join(',')+'){'+fs.readFileSync(path.join(__dirname,'..',f),'utf8').replace(/^import .*$/gm,'').replace(/^export /gm,'')+';return '+result+';})',c)(...Object.values(bindings));
 const endgame=plain('ui/adapter/endgame.js',{bus,claimOverlays:f=>{claim=f;},turnTag:String},'{active,data,dismiss}');
 const create=plain('ui/screens/endgame.js',{h,replaceChildren:(node,...kids)=>node.replaceChildren(...kids),num:String,yearNum:String,
   qianzi:()=>h('div'),yapai:(label,opts)=>h('button',opts,label),loadFonts:async()=>{},closeScrolls:noop},'createEndgame');
 const screen=create({root,game:{endgame,on},onSaves:noop,onLeave:noop});
 c.callAI=async()=>{ordinary.push('评语');return '【总评】仅供旧入口固定评语';};
 c.callAISmart=async()=>{ordinary.push('本纪');return '仅供旧入口固定本纪';};
 c.setTimeout=(fn,ms,...args)=>ms===600?(queued.push(()=>fn(...args)),0):setTimeout(fn,ms,...args);
 const update=c._endTurn_updateSystems;
 c._endTurn_updateSystems=async(...args)=>{
   await update(...args);
   c.GM._gameOver={type:'dynasty_change',turn:c.GM.turn,region:'江州',leader:'林甲',levelName:'州乱'};
 };
 const desk=openNormalDesk(c);
 desk.show();desk.click(desk.last(),'联网裁判试办');
 assert(desk.select(desk.last(),'确认联网试办本回合'));
 await desk.click(desk.last(),'确认联网试办本回合');
 assert(wire.length>1);assert.equal(queued.length,1);assert.equal(endgame.active(),false);
 assert.equal(c.localStorage.getItem('tm_playHistory'),null,'no ending record before its actual publication');
 for(const row of await x.saved()){
   assert.equal(row.GM.turn,x.initial+1);assert.equal(row.GM._gameOver._shown,true);
   assert.deepEqual(row.GM._benji,previousBenji);assert.deepEqual(row.GM.chars.map(p=>p.id),initialOrder);
 }
 if(mode==='stale'){
   restoreFixture(c);c.renderGameState=noop;const old=c._$;c._$=id=>({...old(id),value:''});
   assert.equal(await uiLoader(c).load('slot:0'),true,x.errors.join('\n'));
 }
 queued.shift()();await tick();
 assert.deepEqual(ordinary,[],'the actual post-commit screen must not send its two ordinary writers');
 assert.deepEqual(structuredClone(c.GM._benji),previousBenji);
 assert.deepEqual(Array.from(c.GM.chars,p=>p.id),initialOrder);
 if(mode==='stale'){
   assert.equal(screen.opened,false);assert.equal(c.localStorage.getItem('tm_playHistory'),null);
 }else{
   assert.equal(screen.opened,true);
   assert.match(text(root),/民变席卷 · 改朝换代/);assert.match(text(root),/江州/);
   assert.match(text(root),/原先本纪：已经实存的一卷/);assert.match(text(root),/据存档回顾/);
   assert.doesNotMatch(text(root),/正在撰写|史馆修纂中/);assert.doesNotMatch(legacyText,/正在撰写|正在修纂/);
   assert.equal(JSON.parse(c.localStorage.getItem('tm_playHistory')).length,1);
   const exit=pick(root,n=>n.tag==='button'&&text(n)==='续理残局');assert(exit);exit.props.onclick();
   assert.equal(screen.opened,false);assert.equal(endgame.active(),false);
   c._showEndgameScreen('defeat',{title:'普通原局另一次收官'});
   await tick();assert.deepEqual(ordinary.sort(),['本纪','评语'].sort(),'ordinary rendering retains its normal optional writers');
 }
 console.log('PASS configured original soft ending after paired commit, genuine NewUI and no optional model',mode);
}
async function tryConfiguredPacketOwnership(x,wire,mode){
 const {c,g}=x,sideQuestion='本地夹具：普通模型不该随另一次确认自动发送。';
 g._tmTurnTiming='traditional';g.clock={enabled:false};g._npcActionState.politicalPending=[];
 c.localStorage.setItem('tm_api',JSON.stringify(c.P.ai));x.useFixedJudge();
 if(mode==='relay'){
   c.location=new URL('https://newui.invalid/');
   c._tmAiLikelyWebCors=(_url,err)=>err?.name==='TypeError';
   assert(c._tmSetWebCorsProxyUrl('https://device-relay.invalid/relay').ok);
 }
 c._buildAIUrl=()=>c.P.ai.url+'/chat/completions';
 const ordinary=()=>c.callAI(sideQuestion,30,null,'primary',{maxRetries:0});
 const desk=openNormalDesk(c), initial=x.initial, before=await x.saved();
 x.ordinaryPrompt=sideQuestion;x.ordinarySends=0;
 const update=c._endTurn_updateSystems;
 let settlementReached=false;
 c._endTurn_updateSystems=async(...args)=>{
   settlementReached=true;
   const spent=wire.length;
   let problem;
   try{await ordinary();}catch(e){problem=e;}
   assert.equal(x.ordinarySends,0,'even on the same device model and route, an unrelated ordinary send cannot reach the provider');
   assert.match(problem?.message||'',/不属本回合确认的裁判请求/);
   assert.equal(wire.length,spent,'a denied unrelated request does not take an authorized send slot');
   await update(...args);
 };
 desk.show();desk.click(desk.last(),'联网裁判试办');
 assert(desk.select(desk.last(),'确认联网试办本回合'));
 await desk.click(desk.last(),'确认联网试办本回合');
 assert(settlementReached);
 assert.equal(x.ordinarySends,0,'only the authorized model packets reached the fixed transport');
 assert(!desk.notices.some(([kind,v])=>kind==='kernel:toast'&&/未提交.*还原/.test(v.text)),x.errors.join('\n'));
 assert.equal(desk.notices.filter(([k])=>k==='game:advanced').length,1);
 assert(wire.length>1);
 if(mode==='relay')assert(x.relayWitness('https://device-relay.invalid/relay'),'legitimate permission survives actual CORS relay retry');
 const after=await x.saved();assert.deepEqual(before.map(row=>row.GM.turn),[initial,initial]);
 assert.deepEqual(after.map(row=>row.GM.turn),[initial+1,initial+1]);
 assert.equal(await ordinary(),'普通固定应答');
 assert.equal(x.ordinarySends,1,'an explicit ordinary inference still uses its established route outside trial');
 console.log('PASS actual same primary ordinary request blocked inside, ordinary allowed outside, authorized dual-slot turn',mode);
}
async function tryConfiguredPost(x,wire,mode){
 const {c,g,db}=x,late=mode==='late',conflict=mode==='ambiguous',replyCalls=[],packets=[];
 g._tmTurnTiming='traditional';g.clock={enabled:false};g._npcActionState.politicalPending=[];
 g.facs.forEach(f=>{f.isPlayer=f.id==='fa';});g.shijiHistory=[];g.qijuHistory=[];
 const npc=g.chars.find(ch=>ch.id==='a'), seat=g.chars.find(ch=>ch.id===g.playerCharacterId);
 seat.location='京师';g._capital=seat.location;npc.location='江州';
 c._isSameLocation=(a,b)=>a===b;c.escHtml=String;
 c.load('tm-player-possess.js');
 require('./smoke-referee-native-courier-delivery').installNative({c,game:g},30);
 c.calcLetterDays=()=>20;c.renderLetterPanel=()=>{};c.NpcMemorySystem.getMemoryContext=()=>'';
 const src=fs.readFileSync(path.join(__dirname,'../ui/adapter/letters.js'),'utf8').replace(/^import .*$/gm,'').replace(/^export /gm,'');
 const mailbox=vm.runInContext('(num=>{'+src+'\nreturn {send,letter};})',c)(String);
 const body='不可送模型的本人私札：江州旧册仅劳亲核。';
 assert(mailbox.send({targets:[npc.name],content:body,letterType:'personal'}).ok,'the ordinary NewUI send adapter produces the original');
 const letter=g.letters.at(-1),id=letter.id,originalDay=c.getCurrentGameDay();
 assert(letter.fromId===seat.id&&letter.toId===npc.id&&letter.status==='traveling');
 assert.equal(letter._deliveryDay,originalDay+20);assert.equal(letter._replyDay,originalDay+43);
 if(conflict)g.chars.push({...npc,name:'别的重号收件人'});
 let release;
 const held=new Promise(r=>{release=r;});
 c.callAI=async(prompt,_size,signal)=>{
   assert.match(prompt,/江州旧册/);replyCalls.push(signal);
   if(late)await held;
   return '仅在旧推演中由模组回的信。';
 };
 x.observeConfiguredBody=body=>packets.push(JSON.stringify(body));x.useFixedJudge();
 c.localStorage.setItem('tm_api',JSON.stringify(c.P.ai));
 const desk=openNormalDesk(c);
 async function advance(){
   x.useFixedJudge();desk.show();desk.click(desk.last(),'联网裁判试办');
   assert(desk.select(desk.last(),'确认联网试办本回合'));
   await desk.click(desk.last(),'确认联网试办本回合');
   assert(desk.notices.some(([k])=>k==='game:advanced'),x.errors.join('\n'));
 }
 if(late){
   // Exercise the real old ordinary producer at arrival, then save that
   // ordinary predecessor through the shared native store before trial.
   await c._endTurn_updateSystems(1,'');
   assert.equal(letter.status,'traveling');
   await c._endTurn_updateSystems(1,'');
   assert.equal(letter.status,'replying');assert.equal(replyCalls.length,1,x.errors.join('\n'));
   const state=c._buildSaveState({format:'idb',detach:true}),meta={type:'auto',turn:g.turn,campaignId:g._campaignId,timelineId:g._timelineId};
   assert(await db.api.saveManyAtomic(['slot_0','autosave'].map(id=>({id,gameState:state,meta}))));
   await advance();
   assert.equal(c.getCurrentGameDay(),originalDay+90);
   release();await tick();await tick();
   assert.equal(replyCalls[0]?.aborted,true,'ongoing ordinary requests cannot retry after the configured turn takes ownership');
   assert.doesNotMatch(letter.reply,/仅在旧推演/,'the delayed old response cannot overwrite the returned original');
 }else{
   await advance();assert.equal(c.getCurrentGameDay(),originalDay+30);
   assert.equal(letter.status,'traveling');
   assert.equal(mailbox.letter(id).reply,'','not yet processed by the original per-turn carrier');
   await advance();assert.equal(c.getCurrentGameDay(),originalDay+60);
   assert.equal(replyCalls.length,0,'configured ordinary letter must not start an unconsented legacy producer');
   assert.equal(mailbox.letter(id).reply,'','a reply still travelling is not readable');
   for(const row of await x.saved()){
     const saved=row.GM.letters.find(l=>l.id===id);
     assert.equal(saved.status,conflict?'delivered':'replying');
     assert.equal(saved._replyDay,originalDay+43);
     assert.equal(!!saved._fallbackReply,!conflict,x.errors.join('\n'));
   }
   await advance();assert.equal(c.getCurrentGameDay(),originalDay+90);
   if(conflict)assert.equal(mailbox.letter(id).reply,'','no reply is invented for the disputed recipient');
   else assert.match(mailbox.letter(id).reply,/拜读/);
 }
 assert(wire.length>0&&packets.every(p=>!p.includes(body)&&!p.includes('江州旧册')));
 const saved=await x.saved();
 for(const row of saved){
   const found=row.GM.letters.filter(l=>l.id===id);
   assert.equal(found.length,1);assert.equal(found[0].status,conflict?'delivered':'returned');assert.equal(found[0].content,body);
   assert.equal(found[0]._replyDay,originalDay+43);
   assert.doesNotMatch(found[0].reply,/仅在旧推演/);
   assert.doesNotMatch(JSON.stringify(row.GM.shijiHistory),/江州旧册/);
 }
 if(!late&&!conflict){
   const next=mailbox.send({targets:[npc.name],content:body,letterType:'personal'});
   assert(next.ok);
   await c._endTurn_updateSystems(1,'');await c._endTurn_updateSystems(1,'');await tick();
   assert.equal(replyCalls.length,1,'ordinary gameplay still uses the selected normal reply engine');
   assert.match(g.letters.at(-1).reply,/仅在旧推演/);
   restoreFixture(c);c.renderGameState=()=>{};const phone=c._$;c._$=ident=>({...phone(ident),value:''});
   assert.equal(await uiLoader(c).load('slot:0'),true,x.errors.join('\n'));
   assert.match(mailbox.letter(id).reply,/拜读/,'the unchanged local reply survives original-slot reopen');
 }
 console.log('PASS configured original letter through true posting, return calendar and double-slot save',mode);
}
async function tryConfiguredMemorials(x,wire,mode){
 const {c,g}=x,late=mode==='late',oldCalls=[];
 const warn=c.console.warn; c.console.warn=(tag,detail)=>warn(tag,{stack:tag+' '+(detail?.stack||detail||'')});
 g._tmTurnTiming='traditional';g.clock={enabled:false};g._npcActionState.politicalPending=[];
 g.facs.forEach(f=>{f.isPlayer=f.id==='fa';});
 c.P.conf.memorialMin=c.P.conf.memorialMax=1;
 const originalWrapper=c.generateMemorials;
 c.load('tm-memorials.js');c.load('tm-ai-infra-model-detect.js');
 c._origGenMem=c.generateMemorials;c.generateMemorials=originalWrapper;c.renderMemorials=()=>{};
 c.extractJSON=JSON.parse;c._getCharRange=()=>[45,120];
 const actor=g.chars.find(row=>row.id==='a');
 function submit(id,body){
   const r=c.NpcBehaviorRegistry.execute(actor,{actionId:id,behaviorType:'petition',actorId:actor.id,
     targetId:g.playerCharacterId,title:'请复核潮粮原卷',content:body});
   assert.equal(r.outcome,'submitted',JSON.stringify(r));
   const paper=g.memorials.find(row=>row.id===r.operationRefs[0].id);
   assert(paper&&paper._actionId===r.actionId&&paper.content===body);
   return paper;
 }
 const original=submit('fixture:device-original','潮粮只照核过的原册，不可另取。');
 const held=submit('fixture:device-held','明日待核河工，仍不销本。');
 c._holdMemorial(held.id,'留中复核');
 const stale=submit('fixture:device-tampered','无效改文不可作证。');stale.content='已修改而失去原据';
 const ids=[original.id,held.id,stale.id];
 const providerReply=JSON.stringify([{from:actor.name,title:'另一普通模型稿',content:'这是普通推演的奏疏文字。'.repeat(25)}]);
 let release;
 const pending=new Promise(r=>{release=r;});
 c.callAI=async(prompt,_tok,signal)=>{
   assert.match(prompt,/奏疏/);
   oldCalls.push(signal);
   if(late&&oldCalls.length===1)await pending;
   return providerReply;
 };
 let prior;
 if(late){
   prior=c.genMemorialsAI(1);
   assert.equal(oldCalls.length,1,x.errors.join('\n'));
   c._endTurn_updateSystems=async()=>{throw Error('fixture: blocked after the configured referee and historian replied');};
 }
 c.localStorage.setItem('tm_api',JSON.stringify(c.P.ai));x.useFixedJudge();
 const before=await x.saved(),desk=openNormalDesk(c);desk.show();desk.click(desk.last(),'联网裁判试办');
 assert(desk.select(desk.last(),'确认联网试办本回合'));
 await desk.click(desk.last(),'确认联网试办本回合');
 assert(wire.length>0,'approved fixture packets used the actual configured transport');
 assert.equal(oldCalls.length,late?1:0,'configured finalization must never start the legacy producer');
 if(late){
   assert.equal(g.turn,x.initial);assert.deepEqual(await x.saved(),before);
   assert(desk.notices.some(([k,n])=>k==='kernel:toast'&&/未提交.*已还原/.test(n.text)));
   release();await prior;
   assert(!g.memorials.some(row=>row.title==='另一普通模型稿'),'an old ordinary response must not erase the restored originals');
   assert.equal(oldCalls[0]?.aborted,true,'an existing ordinary transport loses retry/queue permission when configured consent starts');
   assert.deepEqual(g.memorials.map(row=>row.id),ids);
 }else{
   for(const slot of [...await x.saved(),{GM:g}]){
     const game=slot.GM;
     assert.equal(game.turn,x.initial+1);
     assert.deepEqual(game.memorials.map(row=>row.id),ids);
     assert.equal(game.memorials.find(row=>row.id===held.id).reply,'留中复核');
     assert.doesNotMatch(JSON.stringify(game.shijiHistory),/潮粮只照|河工|已修改/);
   }
 }
 const now=oldCalls.length;
 c.generateMemorials();await tick();await tick();
 assert.equal(oldCalls.length,now+1,x.errors.join('\n'));
 assert(g.memorials.some(row=>row.title==='另一普通模型稿'),'ordinary model refresh remains functional');
 console.log('PASS configured genuine memorial refresh and ordinary provider boundary',mode);
}
async function tryConfiguredMemorialRulings(x,wire,mode){
 const {c,db}=x;let {g}=x;
 g._tmTurnTiming='traditional';g.clock={enabled:false};g._npcActionState.politicalPending=[];
 g.facs.forEach(f=>{f.isPlayer=f.id==='fa';});
 const refresh=c.generateMemorials;c.load('tm-memorials.js');
 c._origGenMem=c.generateMemorials;c.generateMemorials=refresh;c.renderMemorials=()=>{};
 let actor=g.chars.find(row=>row.id==='a');
 const seat=g.chars.find(row=>row.id===g.playerCharacterId);
 const petition=c.NpcBehaviorRegistry.execute(actor,{actionId:'fixture:signed-due',behaviorType:'petition',
   actorId:actor.id,targetId:seat.id,title:'勿将手批移入公史',content:'原册商粮数字仍须亲核。'});
 assert.equal(petition.outcome,'submitted');
 const id=petition.operationRefs[0].id;let m=g.memorials.find(row=>row.id===id);
 const received={status:m.status,reply:m.reply||''};
 const src=fs.readFileSync(path.join(__dirname,'../ui/adapter/game.js'),'utf8');
 const start=src.indexOf('  memorial(id, action'),end=src.indexOf('  // 侨置',start);
 const act=vm.runInContext('(w,bus,perspective)=>({'+src.slice(start,end)+'})',c)(c,{emit(){}},()=>({previewing:false}));
 const reply='原真朱批，仅原奏者可见。';
 const sign=()=>act.memorial(m.id,mode==='hold'?'held':mode==='legacy'?'approved':'annotated',reply);
 c.localStorage.setItem('tm_api',JSON.stringify(c.P.ai));x.useFixedJudge();
 if(['signed','legacy','future','hold'].includes(mode))sign();
 if(mode==='legacy'){
   // Stage the genuine original decision, then reopen its older storage
   // representation which omitted the modern bookkeeping flag entirely.
   delete m._commitApplied;
   const old=c._buildSaveState({format:'idb',detach:true});
   assert.equal(old.GM.memorials.find(row=>row.id===id).status,'approved');
   assert(!Object.hasOwn(old.GM.memorials.find(row=>row.id===id),'_commitApplied'));
   const meta={type:'auto',turn:g.turn,campaignId:g._campaignId,timelineId:g._timelineId};
   assert(await db.api.saveManyAtomic(['slot_0','autosave'].map(id=>({id,gameState:old,meta}))));
   const machine=JSON.stringify(c.P.ai);
   restoreFixture(c);c.renderGameState=()=>{};const phone=c._$;c._$=ident=>({...phone(ident),value:''});
   assert.equal(await uiLoader(c).load('slot:0'),true,x.errors.join('\n'));
   g=c.GM;m=g.memorials.find(row=>row.id===id);actor=g.chars.find(row=>row.id==='a');
   assert(!Object.hasOwn(m,'_commitApplied'),'ordinary archive hydration does not backfill a signed mark');
   assert.equal(c.localStorage.getItem('tm_api'),machine);
 }
 if(mode==='future')m.turn=g.turn+1;
 const originalStatus=m.status, originalReply=m.reply||'';
 const desk=openNormalDesk(c),open=()=>{
   desk.show();const normal=desk.last();
   assert(desk.select(normal,'普通推演'));desk.click(normal,'联网裁判试办');return {normal,trial:desk.last()};
 };
 const before=await x.saved(),pre=await db.api.load('pre_endturn');
 const {normal,trial}=open();
 if(mode==='signed'||mode==='legacy'){
   assert.equal(m._commitApplied,mode==='legacy'?undefined:false);
   if(mode==='legacy'&&desk.select(trial,'确认联网试办本回合')){
     await desk.click(trial,'确认联网试办本回合');
     assert.equal(wire.length,0,'an older genuine approved paper must stop before any request');
   }
   assert(!desk.select(trial,'确认联网试办本回合'),'a true staged decision cannot be silently postponed');
   const label=text(trial.opts.content);
   assert.match(label,/原有.*待提交.*普通推演/);
   assert.doesNotMatch(label,/手批移入公史|原册商粮|原真朱批/);
   assert.deepEqual(await db.api.load('pre_endturn'),pre);
   assert.equal(wire.length,0);assert.deepEqual(await x.saved(),before);
   await desk.click(normal,'普通推演');
   assert.equal(desk.ordinary.length,1,'no fallback until the player explicitly chooses the ordinary route');
   const prep=c.TM.Endturn.PipelineSteps.list.find(step=>step.name==='prep');
   const ctx=await prep.fn({input:{},snapshots:{}});
   assert(ctx.input._completedPrepPhases.includes('0-0commit'));assert(m._commitApplied);
   assert(actor._memory?.some(row=>row.event.includes(reply)),'the ordinary writer applies the original literal ruling');
   const applied=JSON.stringify(g);c._commitMemorialDecisions();
   assert.equal(JSON.stringify(g),applied,'already applied rulings are not processed twice');
   assert(desk.select(open().trial,'确认联网试办本回合'),'already applied ruling is not a trial veto');
 }else if(mode==='after-offer'){
   assert(desk.select(trial,'确认联网试办本回合'));sign();
   await desk.click(trial,'确认联网试办本回合');
   assert.equal(wire.length,0);assert.deepEqual(await db.api.load('pre_endturn'),pre);
   assert.deepEqual(await x.saved(),before);assert.equal(desk.ordinary.length,0);
   assert.equal(m.status,'annotated');assert.equal(m.reply,reply);assert.equal(m._commitApplied,false);
 }else{
   const settle=c._endTurn_updateSystems;
   if(mode==='late-seal')c._endTurn_updateSystems=async(...args)=>{
     const untouched=JSON.stringify([g._approvedMemorials,g._pendingTinyiTopics,m]);
     assert.throws(()=>act.memorial(m.id,'court_debate',reply),/本回合.*裁判.*奏疏/);
     assert.equal(JSON.stringify([g._approvedMemorials,g._pendingTinyiTopics,m]),untouched);
     await settle(...args);
   };
   if(mode==='late-source')c._endTurn_updateSystems=async(...args)=>{
     await settle(...args);
     // Simulate another native settlement write against the raw pending paper,
     // outside of the user-facing adapter. The final fence remains authoritative.
     m.status='annotated';m.reply=reply;m._commitApplied=false;
   };
   assert(desk.select(trial,'确认联网试办本回合'));
   await desk.click(trial,'确认联网试办本回合');
   assert(wire.length>0);assert.equal(desk.ordinary.length,0);
   if(mode==='late-source'){
     assert.equal(g.turn,x.initial);
     assert.deepEqual(await x.saved(),before);
     assert.equal(g.memorials.find(row=>row.id===m.id).status,received.status);
     assert(desk.notices.some(([kind,value])=>kind==='kernel:toast'&&/未提交.*已还原/.test(value.text)));
     console.log('PASS final actual storage gate does not absorb a new native ruling');
     return;
   }
   for(const slot of await x.saved()){
     assert.equal(slot.GM.turn,x.initial+1,x.errors.join('\n'));
     const original=slot.GM.memorials.find(row=>row.id===m.id);
     assert(original);
     assert.equal(original.status,originalStatus);
     assert.equal(original.reply||'',originalReply);
     if(mode==='future')assert.equal(original._commitApplied,false,'a future native ruling was neither blocked nor applied early');
     assert.doesNotMatch(JSON.stringify(slot.GM.shijiHistory),/真朱批|原册商粮/);
   }
 }
 console.log('PASS actual memorandum sealing, configured confirmation and ordinary disposition remain separate',mode);
}
async function tryConfiguredSupplements(x,wire,mode){
 const fail=mode==='failed',late=mode==='late',inFlight=mode==='inflight'||late;
 const {c,g}=x,oldCalls=[],jobs=[],seen=[];
 g._tmTurnTiming='traditional';g.clock={enabled:false};g._npcActionState.politicalPending=[];
 g.facs.forEach(f=>{f.isPlayer=f.id==='fa';});
 g.armies=[];g.facs.find(f=>f.id==='fb').strength=80;
 g.parties=[{name:'本地士议',leader:'甲君',status:'active',ideology:'慎察',currentAgenda:'核账',influence:45,cohesion:55}];
 g.partyState={'本地士议':{influence:45,cohesion:55,officeCount:1,historyLog:[]}};
 g.classes=[{name:'士绅',demands:'减赋',influence:40,satisfaction:52}];
 assert(c.setFactionRelation('乙国','甲国',{value:-80},{mirror:false}));
 assert.equal(c.TM.Factions.relationTo(g.facs.find(f=>f.id==='fb'),g),-80);
 const province={name:'丙州',borderRisk:80,_invRiskStreak:2};
 Object.assign(g.adminHierarchy.fa.divisions[2],province);
 c.IntegrationBridge={...c.IntegrationBridge,getLeafDivisions:()=>g.adminHierarchy.fa.divisions};
 c._enqueuePostTurnJob=(id,run)=>{jobs.push({id,run});};
 let unhold;
 const held=new Promise(r=>unhold=r);let waitOld=inFlight,prior=[];
 c.callAI=async(_prompt,_size,_cb,_tier,opts)=>{
   oldCalls.push(opts.id);
   if(waitOld)await held;
   if(opts.id==='party-identity')return JSON.stringify({parties:[{name:'本地士议',creed:'旧模型才有的党纲'}]});
   if(opts.id==='party-inference')return JSON.stringify({parties:[{name:'本地士议',actions:[{type:'propaganda',influenceDelta:3}]}]});
   return JSON.stringify({moves:[]});
 };
 c.load('tm-border-invasion.js');c.load('tm-party-inference.js');
 if(inFlight){
   prior=[c.TM.BorderInvasion.tickAI(g),c.TM.PartyInference.tickInference(g)];
   assert.deepEqual(oldCalls,['border-invasion-ai','party-identity']);
 }
 const advance=c._endTurn_updateSystems;
 c._endTurn_updateSystems=async(...args)=>{
   if(inFlight&&!late){
     waitOld=false;unhold();
     for(const result of await Promise.all(prior))assert.equal(result,null,'a reply begun outside this turn has no settlement authority inside it');
     assert(!g.parties[0]._identity,'old model output did not alter the real party');
   }
   const report=c.SettlementPipeline.runBySchedule('perturn',{turn:g.turn,isSubTick:false});
   for(const name of ['borderInvasion','partyInference'])assert(report.some(r=>r.id===name&&r.ok));
   for(const job of jobs.splice(0)){
     if(job.id==='partyInference'||job.id==='borderInvasionAI'){seen.push(job.id);await job.run();}
   }
   if(fail)throw Error('controlled settlement failure after ordinary configured local supplements');
   await advance(...args);
 };
 c.localStorage.setItem('tm_api',JSON.stringify(c.P.ai));x.useFixedJudge();
 const desk=openNormalDesk(c),before=await x.saved();desk.show();desk.click(desk.last(),'联网裁判试办');
 assert(desk.select(desk.last(),'确认联网试办本回合'));
 await desk.click(desk.last(),'确认联网试办本回合');
 if(late){
   assert.equal(g.turn,x.initial+1);
   waitOld=false;unhold();
   const oldResults=await Promise.all(prior);
   assert.equal(g.parties[0]._identity.creed,'慎察','a late ordinary response cannot overwrite the committed template');
   for(const result of oldResults)assert.equal(result,null,'old replies cannot revive after the referee turn has already committed');
 }
 assert(wire.length>0);
 assert.deepEqual(seen,[],'forbidden legacy alternatives never queue in the actual configured transaction');
 const startedEarlier=inFlight?['border-invasion-ai','party-identity']:[];
 assert.deepEqual(oldCalls,startedEarlier,'ordinary configured trial only uses its checked calls');
 const after=await x.saved();
 if(fail){
   assert.deepEqual(after,before);assert(!g.armies.length);assert(!g.parties[0]._identity);assert(!g.classes[0]._identity);
   assert(desk.notices.some(([k,n])=>k==='kernel:toast'&&/未提交.*已还原/.test(n.text)));
 }else{
   for(const slot of after){
     const s=slot.GM;assert.equal(s.turn,x.initial+1);assert(!s._invInferTurn);
     assert.equal(s._partyInferTurn,inFlight?x.initial:undefined,'no new false success for an unused legacy path');
     assert.equal(s.armies.filter(row=>row._borderInvasion&&row.location==='丙州').length,1);
     assert.equal(s.parties[0]._identity.creed,'慎察');assert.equal(s.parties[0]._identity._identityFallback,true);
     assert.equal(s.classes[0]._identity.creed,'减赋');assert.equal(s.parties[0].influence,45);
   }
 }
 // After leaving the configured transaction the same real ordinary routes are available again.
 jobs.length=0;g.parties[0]._identity=undefined;g.classes[0]._identity=undefined;
 c.SettlementPipeline.runBySchedule('perturn',{turn:g.turn,isSubTick:false});
 for(const job of jobs)if(job.id==='borderInvasionAI'||job.id==='partyInference')await job.run();
 assert.deepEqual(oldCalls,[...startedEarlier,'border-invasion-ai','party-identity','party-inference']);
 assert.equal(g.parties[0]._identity.creed,'旧模型才有的党纲');
 console.log('PASS configured transaction separates deterministic supplements from ordinary legacy inference',mode);
}
async function tryConfiguredQuota(x,wire,mode){
 const {c,g,db}=x,otherAct='诏令户部清查州县积欠。';
 const http=Number(mode.startsWith('provider-')?mode.slice('provider-'.length):0);
 if(http)x.providerRefusal={status:http,kind:http===402?'referee-quota-audit':http===404?'referee-chronicle':'referee-turn',
   once:http===503,onRefusal(){
     if(http===404)assert.equal(c.P.keju.quotaPerExam,370,'the actual quota write was made provisionally before the historian refusal');
   }};
 const originalAct=mode==='unsupported'?otherAct:'诏准下科取士名额由350人调至370人。';
 for(const file of ['tm-player-core.js','tm-player-possess.js','tm-qiju-ledger.js','tm-edict-outcomes.js',
   'tm-referee-write-civic.js','tm-hongyan-edict-ui.js'])c.load(file);
 g.facs.forEach(f=>{f.isPlayer=f.id==='fa';});
 const actor=g.chars.find(row=>row.id===g.playerCharacterId);
 Object.assign(g,{_tmTurnTiming:'traditional',clock:{enabled:false},edicts:[],qijuHistory:[],
   playerInfo:{characterId:actor.id,factionId:'fa',factionName:'甲国',playerRole:'君主',leaderIsPlayer:true,
     characterName:actor.name,factionLeader:actor.name}});
 g._npcActionState.politicalPending=[];
 c.P.playerInfo=structuredClone(g.playerInfo);
 c.P.keju={enabled:true,quotaPerExam:350,_quotaBaseline:350};
 c.localStorage.setItem('tm_api',JSON.stringify(c.P.ai));
 const controls={'edict-polished-text':{value:originalAct}};
 c.document={getElementById:id=>controls[id]||null};c._edictEl=id=>c.document.getElementById(id);
 const E=load(c,'ui/adapter/edict.js',{});E.applyPolished(originalAct,'replace');
 const original=g.edicts.at(-1),id=original.id;
 assert.equal(original.status,'promulgated');assert.equal(original._examPlacesOrigin?.from,mode==='unsupported'?undefined:350);
 assert.equal(g._edictTracker?.some(x=>x.id===id)||false,false);assert.equal(c.P.keju.quotaPerExam,350);
 if(mode==='unsupported'||mode==='stale-order'){
   const desk=openNormalDesk(c),before=await x.saved(),pre=await db.api.load('pre_endturn');
   desk.show();const normal=desk.last();assert(desk.select(normal,'普通推演'));
   desk.click(normal,'联网裁判试办');const offer=desk.last();
   if(mode==='unsupported'){
     assert(!desk.select(offer,'确认联网试办本回合'),'an unsupported original is blocked before consent, not silently skipped');
     assert.match(text(offer.opts.content),/本期.*已颁.*普通推演/);
     assert(!text(offer.opts.content).includes(otherAct));
     await desk.click(normal,'普通推演');assert.equal(desk.ordinary.length,1);
   }else{
     assert(desk.select(offer,'确认联网试办本回合'));assert.match(text(offer.opts.content),/350 → 370/);
     const replacement='诏准下科取士名额由350人调至380人。';
     E.applyPolished(replacement,'replace');
     assert.equal(g.edicts.at(-1).status,'promulgated');assert.equal(g.edicts.at(-1)._examPlacesOrigin.to,380);
     assert.equal(g.edicts.find(e=>e.id===id).status,'draft');
     x.useFixedJudge();await desk.click(offer,'确认联网试办本回合');
     assert(desk.notices.some(([kind,value])=>kind==='kernel:toast'&&/未.*开始|没有开始/.test(value.text)));
     // The actual replacement needs a new sheet, not a blanket restriction.
     desk.show();desk.click(desk.last(),'联网裁判试办');
     assert(desk.select(desk.last(),'确认联网试办本回合'));assert.match(text(desk.last().opts.content),/350 → 380/);
   }
   assert.equal(wire.length,0);assert.deepEqual(await x.saved(),before);
   assert.deepEqual(await db.api.load('pre_endturn'),pre);
   assert.equal(c.P.keju.quotaPerExam,350);
   console.log('PASS exact published papers gate configured consent, never the ordinary path',mode);
   return;
 }
 if(mode==='hidden')original.visibility='private';
 let madePrivateAtSettlement=false;
 if(mode==='changed'){
   const settle=c._endTurn_updateSystems;
   c._endTurn_updateSystems=async(...args)=>{
     await settle(...args);
     assert.equal(c.P.keju.quotaPerExam,370,'the supported writer really ran before settlement');
     g.edicts.find(row=>row.id===id).visibility='private';
     madePrivateAtSettlement=true;
   };
 }
 x.useQuotaJudge(id,mode);
 const desk=openNormalDesk(c);desk.show();desk.click(desk.last(),'联网裁判试办');
 assert(desk.select(desk.last(),'确认联网试办本回合'));
 const before=await x.saved();await desk.click(desk.last(),'确认联网试办本回合');
 if(http&&http!==503){
   assert(x.providerRefusedAt>0);assert.equal(wire.length,x.providerRefusedAt,'a confirmed permanent reply stops all later paid stages');
   assert.equal(c.GM.turn,x.initial);assert.equal(c.P.keju.quotaPerExam,350);
   assert.deepEqual(await x.saved(),before);assert.equal(g.edicts.find(e=>e.id===id)?.text,originalAct);
   assert.equal(desk.notices.filter(([k])=>k==='game:advanced').length,0);assert.equal(desk.ordinary.length,0);
   const finalNotices=desk.notices.filter(([k,n])=>k==='kernel:toast'&&/未提交.*还原/.test(n.text));
   assert.equal(finalNotices.length,1,'the same confirmed rollback produces a single clear notice');
   const feedback=finalNotices[0][1].text;
   const expected={401:/认证.*典章/,402:/额度.*用量/,403:/权限.*典章/,404:/接口.*模型名/}[http];
   assert.match(feedback,new RegExp('HTTP '+http));assert.match(feedback,expected);
   assert.doesNotMatch(JSON.stringify([desk.notices,x.errors,x.events]),/fixture-provider-secret-body|offline-only/);
   const sent=wire.length;
   delete x.providerRefusal;delete x.providerRefusedAt;x.useQuotaJudge(id,'approved');
   desk.show();desk.click(desk.last(),'联网裁判试办');
   assert.equal(wire.length,sent,'reopening the offer does not automatically retry');
   await desk.click(desk.last(),'确认联网试办本回合');
   assert.equal(c.GM.turn,x.initial+1);assert.equal(c.P.keju.quotaPerExam,370);
   for(const st of await x.saved()){
     assert.equal(st.GM.turn,x.initial+1);
     assert.equal(st.GM._edictTracker.find(r=>r.id===id).outcomes.length,1);
   }
   console.log('PASS real configured transport rolls back the terminal status and only explicit fresh consent can proceed',http);
   return;
 }
 if(http===503){
   assert(x.providerRefusedAt>0&&wire.length>x.providerRefusedAt,'temporary service failure retains the genuine retry');
   assert(!desk.notices.some(([k,n])=>k==='kernel:toast'&&/已停止请求/.test(n.text)));
 }
 const receiptsOnly=['annal-duplicate-order','annal-duplicate-style','annal-unfinished'].includes(mode);
 const changed=mode==='approved'||mode==='archive'||mode.startsWith('archive-race-')||mode.startsWith('recall-')||http===503||
   receiptsOnly||['annal-valid','annal-corrected'].includes(mode);
 const audits=wire.filter(p=>p.kind==='quota-audit');
 assert.equal(audits.length,mode==='hidden'||mode==='omitted'?0:1,JSON.stringify({mode,kinds:wire.map(k=>k.kind),feedback:desk.notices,errors:x.errors}).slice(0,1200));
 assert.equal(c.P.keju.quotaPerExam,changed?370:350);
 const after=await x.saved();
 if(mode==='hidden'){
   assert(wire.length>0,'an unrelated neutral turn is legal');
   assert(!wire.some(w=>w.quotaTool||w.open?.includes(originalAct)||w.open?.includes(id)));
   for(const st of after){
     assert.equal(st.GM.turn,x.initial+1);assert.equal(st.P.keju.quotaPerExam,350);
     assert(!st.GM._edictTracker?.some(row=>row.id===id));
   }
 }else if(!changed){
   assert.deepEqual(after,before,'failed authorization/independent verification cannot commit either main archive');
   assert.equal(g.edicts.find(e=>e.id===id)?.text,originalAct);
   if(mode==='omitted'||mode.startsWith('annal-'))assert(desk.notices.some(([kind,value])=>kind==='kernel:toast'&&/未提交.*已还原/.test(value.text)));
   if(mode.startsWith('annal-')){
     assert.equal(wire.filter(w=>w.kind==='referee-chronicle').length,1,'actual independent annal attempt');
     assert.equal(g.shijiHistory?.length,0,'no report from an unfinished independent answer');
   }
   if(mode==='changed'){
     assert(madePrivateAtSettlement);assert.equal(g.edicts.find(e=>e.id===id).visibility,undefined);
   }
 }else{
   assert.equal(desk.notices.filter(([k])=>k==='game:advanced').length,1);
   for(const st of after){
     assert.equal(st.GM.turn,x.initial+1);
     assert.equal(st.P.keju.quotaPerExam,370);
     assert.equal(st.P.keju.currentExam??null,null);
     const row=st.GM._edictTracker.find(r=>r.id===id);
     assert.equal(row.outcomes.length,1);
     const effect=row.outcomes[0],receipt=effect._refereeReceipt;
     assert.equal(receipt.number,audits[0].receipt);
     assert.equal(receipt.independent?.schema,2);
     assert.equal(receipt.independent?.edict,id);
     assert.deepEqual([effect.effects[0].before,effect.effects[0].after],[350,370]);
     if(receiptsOnly||mode==='annal-corrected'){
       const history=st.GM.shijiHistory.find(r=>r.turn===x.initial);
       assert(history);assert.equal(history._refereeStoryUncompiled,receiptsOnly?true:undefined);
       assert(!history.shizhengji.includes('伪补稿')&&!history.shizhengji.includes('r999'));
     }
   }
   if(mode==='annal-corrected'||receiptsOnly){
     const stories=wire.filter(w=>w.kind==='referee-chronicle');
     assert.equal(stories.length,2,'one real historian correction, never an additional audit or judge turn');
     assert.equal(desk.notices.filter(([kind,value])=>kind==='kernel:toast'&&value.text.includes('史官编次未采纳')).length,receiptsOnly?1:0);
     if(receiptsOnly){
       restoreFixture(c);c.renderGameState=()=>{};const el=c._$;c._$=key=>({...el(key),value:''});
       assert(await uiLoader(c).load('slot:0'));
       const i=c.GM.shijiHistory.findIndex(r=>r.turn===x.initial);
       assert.equal(c.TM.Referee.Turn.configuredQuotaAnnals(c.GM,i,x.initial),null);
       assert.equal(c.P.keju.quotaPerExam,370);
     }
   }
 }
 if(mode==='archive'||mode.startsWith('archive-race-'))await inspectConfiguredQuota(x,wire,id);
 if(mode.startsWith('recall-'))await configuredRecallAfterReopen(x,wire,id,mode.slice(7));
 console.log('PASS original public quota uses one independently checked configured result',mode);
}
async function tryConfiguredRelay(x,wire,mode){
 const {c}=x,foreign='https://archive-relay.invalid/proxy',trusted='https://device-relay.invalid/relay';
 const direct='https://offline.invalid/v1/chat/completions';
 c.GM._tmTurnTiming='traditional';c.GM.clock={enabled:false};
 c.localStorage.setItem('tm_api',JSON.stringify(mode==='partial'?{key:c.P.ai.key,model:c.P.ai.model}:c.P.ai));
 if(mode==='trusted')assert(c._tmSetWebCorsProxyUrl(trusted).ok);
 else if(mode==='direct')assert(c._tmSetWebCorsProxyUrl('').ok);
 assert.equal(c.localStorage.getItem('tm_web_cors_proxy'),mode==='trusted'?trusted:null);
 assert.equal(c.P.conf?.webCorsProxyUrl,undefined,'original world did not provide a proxy');
 const foreignSave=c._buildSaveState({format:'idb',detach:true});
 foreignSave.GM._npcActionState.politicalPending=[]; // this independent fixture has only its mandatory quiet dockets
 foreignSave.P.conf={...foreignSave.P.conf,webCorsProxyUrl:foreign};
 if(mode==='partial')foreignSave.P.ai={url:'https://archive-model.invalid/v1'};
 restoreFixture(c);c.renderGameState=()=>{};const el=c._$;c._$=id=>({...el(id),value:''});
 c.FileReader=class{readAsText(file){queueMicrotask(()=>this.onload({target:{result:file.raw}}));}};
 assert(await c.SaveManager.importSave({raw:JSON.stringify(foreignSave)},1));
 assert(await uiLoader(c).load('slot:1'));
 assert.equal(c.P.conf.webCorsProxyUrl,foreign,'the ordinary import really supplied the stored setting');
 assert.equal(c.P.ai.url,mode==='partial'?'https://archive-model.invalid/v1':'https://offline.invalid/v1');
 assert.equal(c.P.ai.key,'offline-only');
 if(mode==='partial'){
   const desk=openNormalDesk(c);desk.show();desk.click(desk.last(),'联网裁判试办');
   assert.match(text(desk.last().opts.content),/在典章重新保存完整设置/);
   assert(!desk.select(desk.last(),'确认联网试办本回合'));
   assert.equal(wire.length,0);
   return;
 }
 if(mode==='absent')assert.equal(c._tmGetWebCorsProxyUrl(),foreign,'normal legacy fallback sees the imported route');
 // A manual import is not itself an authoritative predecessor. Model the
 // ordinary pair it would acquire after the player has normally sealed it.
 const present=c.GM, predecessor=c._buildSaveState({format:'idb',detach:true});
 const meta={type:'auto',turn:present.turn,campaignId:present._campaignId,timelineId:present._timelineId};
 assert(await c.TM_SaveDB.saveManyAtomic(['slot_0','autosave'].map(id=>({id,gameState:predecessor,meta}))));
 x.useFixedJudge();
 const desk=openNormalDesk(c);desk.show();desk.click(desk.last(),'联网裁判试办');
 assert(desk.select(desk.last(),'确认联网试办本回合'));
 const consent=desk.last(),consentText=text(consent.opts.content);
 const expected=mode==='trusted'?[direct,trusted]:[direct];
 chooseWireLimit(consent,8);
 const restored=c.GM.turn;
 await desk.click(desk.last(),'确认联网试办本回合');
 assert(wire.length>0);
 assert(wire.every(url=>expected.includes(url)),'the configured referee may not send to an imported relay');
 assert.equal(wire.includes(trusted),mode==='trusted');
 assert(wire.length<=8);
 if(mode==='trusted'||mode==='absent')assert.equal(wire.length,8,'the direct CORS failure and retry/relay both count; an exact-limit turn may commit');
 if(mode==='trusted')assert.match(consentText,/https:\/\/device-relay\.invalid.*API 密钥/);
 else assert.match(consentText,/直连，不使用案卷自带/);
 assert.doesNotMatch(consentText,/archive-relay|\/relay|offline-only/);
 const saved=await x.saved();
 const next=restored+1;
 assert.deepEqual(saved.map(row=>row.GM.turn),[next,next],JSON.stringify({mode,wire,errors:x.errors,notices:desk.notices}));
 assert.equal(desk.notices.filter(([k])=>k==='game:advanced').length,1);
}
async function replay(test,viaDesk=false,relayCase='',civicCase='',shared){
const gzip=civicCase.startsWith('archive-race-gzip-');
const cabinets=shared?.books||(civicCase.startsWith('archive-race-')?pages({archiveDigest:gzip,compression:gzip}):null);
const x=await world({},cabinets?.tab()),{c,g,R,source}=x;
if(cabinets){
  x.peer=cabinets.tab();await x.peer.api.open();x.raceVariant=civicCase.slice('archive-race-'.length);
  x.archiveBacking=cabinets.backings.get('tianming_db');
}
if(viaDesk){
  g.culturalWorks=[];
  c.load('tm-sim-time.js');
  const update=c._endTurn_updateSystems;
  c._endTurn_updateSystems=async(...args)=>{
    const time=c.TM.SimTime,interval=time.prepare(c.GM);
    await update(...args);assert(time.commit(c.GM,interval).ok);
  };
}
const calls=[],wire=[],civicWire=[];let nextJudge,simulatedCors=false;
x.relayWitness=url=>wire.includes(url);
x.useFixedJudge=()=>{nextJudge=fixedAnswer({});};
x.chooseJudge=judge=>{nextJudge=judge;};
x.useQuotaJudge=(source,mode)=>{
 const noQuota=fixedAnswer({}),fact='每科取士名额 350 → 370，尚未开科。';
 let agenda,receipt,serial=0,previous,stories=0;
 const answer=(text,tools=[])=>({ok:true,text,assistant:{role:'assistant',text,toolCalls:tools}});
 nextJudge=(conv,opt)=>{
   if(mode==='hidden')return noQuota(conv,opt);
   if(opt.id==='referee-quota-audit'){
     const proof=JSON.parse(conv.messages[0].text);
     assert.equal(proof.receipt,receipt);assert.equal(proof.claim,fact);assert.equal(conv.tools.length,0);
     assert.deepEqual([proof.ledger.before,proof.ledger.after],[350,370]);
     return answer(JSON.stringify({accept:mode!=='rejected',receipt}));
   }
   if(opt.id==='referee-chronicle'){
     const {rows}=JSON.parse(conv.messages[0].text);
     assert.deepEqual(rows.map(row=>row.fact),mode==='omitted'?[]:[fact]);
     const order=JSON.stringify(rows.map(row=>row.id));
     if(mode.startsWith('annal-'))assert.equal(c.P.keju.quotaPerExam,370,'historian receives a genuinely audited but provisional effect');
     if(mode==='annal-corrected'&&++stories===1)return answer(JSON.stringify({order:['r999'],style:'annal'}));
     if(mode==='annal-late-source'){
       c.GM.qijuHistory.find(q=>q._edictRef===id).accessPolicy='ruler';
       return answer(JSON.stringify({order:['r999'],style:'annal'}));
     }
     if(mode==='annal-duplicate-order')return answer('{"order":["r999"],"'+String.raw`\u006frder`+'":'+order+',"style":"annal"}');
     if(mode==='annal-duplicate-style')return answer('{"style":"plain","'+String.raw`\u0073tyle`+'":"annal","order":'+order+'}');
     if(mode==='annal-valid')return answer('{ "order": '+order+', "'+String.raw`\u0073tyle`+'": "plain" }');
     return answer(JSON.stringify({style:'annal',order:rows.map(row=>row.id)}));
   }
   if(!agenda){
     assert(conv.tools.some(t=>t.name==='settleExamPlaces'));
     const matters=Array.from(conv.messages[0].text.matchAll(/^- (p\/\S+?)「/gm),x=>x[1]);
     const matter=matters.find(m=>m.includes('/order/'));assert(matter);
     const decree=mode==='omitted'?[['deferMatter',{matter,reason:'先把原来的数额留到下回。'}]]:
       [['settleExamPlaces',{matter,source}],['closeMatter',{matter,account:fact}]];
     agenda=[['inspectMatter',{matter}],...decree,...matters.filter(m=>m.includes('/facet/')).map(m=>['closeMatter',{matter:m,account:'本期无事，因未见其他新成实账'}])];
   }
   const prior=conv.messages.at(-1).results?.[0];
   if(previous==='settleExamPlaces'){
     assert(prior&&!prior.isError,prior?.content);receipt=prior.content.match(/^【回执 (r\d+)/)?.[1];assert(receipt);
   }
   if(prior?.isError&&mode==='rejected')agenda=[];
   else if(prior)assert(!prior.isError,prior.content);
   const entry=agenda.shift();if(!entry)return answer('本回合不追加无凭据执行。');
   previous=entry[0];return answer('',[{name:entry[0],input:entry[1],id:'configured-quota-'+(++serial)}]);
 };
};
const mockFetch=async(url,args)=>{
 if(civicCase.startsWith('ownership-'))assert(!Object.hasOwn(args,'_refereeWireProof')&&!Object.hasOwn(args,'_beforeWire'),'in-process proof is not sent');
 if(viaDesk&&test!==8&&civicCase!=='ownership-native'&&(!x.ordinaryPrompt||R.Turn.configuredLocalSupplements(c.GM)))assert.equal(args.redirect,'error','configured scope never follows a new destination');
 if(relayCase){
   wire.push(url);
   if(relayCase!=='direct'&&relayCase!=='setup'&&!simulatedCors){simulatedCors=true;throw new TypeError('Failed to fetch');}
 }
 if(shared?.onSend)await shared.onSend();
 const body=JSON.parse(args.body);shared?.onRequest?.(body);x.observeConfiguredBody?.(body);
 if(x.ordinaryPrompt&&body.messages.some(m=>m.content===x.ordinaryPrompt)){
   assert(url==='https://offline.invalid/v1/chat/completions'||civicCase==='ownership-relay'&&url==='https://device-relay.invalid/relay');
   x.ordinarySends++;
   return new Response(JSON.stringify({choices:[{finish_reason:'stop',message:{content:'普通固定应答'}}]}),
     {status:200,headers:{'content-type':'application/json'}});
 }
 const ms=body.messages.filter(i=>i.role!=='system'),m=ms.at(-1),last=m.role==='tool'?{role:'tool',results:[{name:ms.at(-2).tool_calls[0].function.name,content:m.content,isError:/^【回执 r\d+·(?:未落|未办)】/.test(m.content)}]}:{role:'user',text:m.content};
 if(!relayCase)assert.equal(url,'https://offline.invalid/v1/chat/completions');
 const confidential=!!g.adminHierarchy.fa.divisions[0].private;
 calls.push(confidential);
 if(confidential)throw Error('a transport attempt saw an invalid visibility lease');
 let kind=body.tools?.length?'referee-turn':'referee-chronicle';
 if(civicCase){
   let receipt;try{
     const packet=JSON.parse(ms[0].content);
     if(packet.ledger?.field==='每科取士名额'){kind='referee-quota-audit';receipt=packet.receipt;}
     if(packet.ledger?.field==='在办项目进度'){kind='referee-project-audit';receipt=packet.receipt;}
   }catch(_){}
   civicWire.push({kind:kind==='referee-quota-audit'?'quota-audit':kind,receipt,quotaTool:body.tools?.some(t=>(t.function||t).name==='settleExamPlaces'),open:civicWire.length===0?ms[0].content:undefined});
 }
 if(x.providerRefusal&&(x.providerRefusedAt?!x.providerRefusal.once:x.providerRefusal.kind===kind)){
   if(!x.providerRefusedAt){x.providerRefusal.onRefusal();x.providerRefusedAt=civicWire.length;}
   return new Response(JSON.stringify({error:{message:'fixture-provider-secret-body'}}),
     {status:x.providerRefusal.status,headers:{'content-type':'application/json','retry-after':'0'}});
 }
 const messages=[{role:'user',text:ms[0].content}]; if(ms.length!==1)messages.push(last);
 const r=await (nextJudge||x.current().judge)({messages,tools:(body.tools||[]).map(t=>t.function||t),system:body.messages[0]?.content},{id:kind}), tools=(r.assistant.toolCalls||[]).map(call=>({id:call.id,type:'function',function:{name:call.name,arguments:JSON.stringify(call.input)}}));
 return new Response(JSON.stringify({choices:[{finish_reason:tools.length||kind==='referee-chronicle'&&civicCase==='annal-unfinished'?'tool_calls':'stop',message:{role:'assistant',content:r.text,tool_calls:tools}}]}),{status:200,headers:{'content-type':'application/json'}});
};
Object.assign(c,{TextDecoder,TextEncoder,URL,Headers,Response,performance,fetch:mockFetch,_tmAIFetch:mockFetch});Object.assign(c.P.ai,{url:'https://offline.invalid/v1',model:'fixture'});
for(const f of ['tm-ai-request-options','tm-ai-infra-json','tm-ai-infra-retry','tm-ai-infra','tm-ai-infra-conversation','tm-endturn-reliability']) c.load(f+'.js');
if(viaDesk&&(test===8||civicCase==='ownership-native')){
 c.Capacitor={getPlatform:()=> 'android',isNativePlatform:()=>true,Plugins:{CapacitorHttp:{async request(data){
   assert(data.disableRedirects);
   const result=await mockFetch(data.url,{body:data.data});
   return {status:result.status,data:await result.text(),headers:{'content-type':'application/json'},url:data.url};
 }}}};
 assert(c._tmAINativePlatform(),'use actual shipped native transport fork with synthetic bridge');
}
if(shared){
 x.useFixedJudge();const desk=openNormalDesk(c);
 g._tmTurnTiming='traditional';g.clock={enabled:false};g._npcActionState.politicalPending=[];
 g.fixtureArchiveAuthor=shared.name;c.localStorage.setItem('tm_api',JSON.stringify(c.P.ai));
 return {x,desk,calls,async reopen(slot=0){
   restoreFixture(c);c.renderGameState=()=>{};const phone=c._$;c._$=ident=>({...phone(ident),value:''});
   assert.equal(await uiLoader(c).load('slot:'+slot),true);
   x.g=c.GM;x.initial=c.GM.turn;c.GM.fixtureArchiveAuthor=shared.name;
 },begin({denied=false}={}){
   desk.show();desk.click(desk.last(),'联网裁判试办');
   const confirm=desk.last();
   if(denied){
     assert(!desk.select(confirm,'确认联网试办本回合'));
     assert.match(text(confirm.opts.content),/启封最新自动封存/);
     return;
   }
   assert(desk.select(confirm,'确认联网试办本回合'));
   return desk.click(confirm,'确认联网试办本回合');
 }};
}
if(civicCase.startsWith('clock-day-')){await tryConfiguredClockDay(x,calls,civicCase.slice('clock-day-'.length));return;}
if(civicCase.startsWith('public-project-')){await tryConfiguredProject(x,civicWire,civicCase.slice('public-project-'.length));return;}
if(civicCase.startsWith('one-rejection-')){await tryConfiguredOneRejection(x,civicWire,civicCase.slice('one-rejection-'.length));return;}
if(civicCase==='actual-meeting'){await tryConfiguredMeeting(x,civicWire,process.argv.includes('--ordinary-meeting'));return;}
if(civicCase.startsWith('ending-')){await tryConfiguredEnding(x,civicWire,civicCase.slice('ending-'.length));return;}
if(civicCase.startsWith('ownership-')){await tryConfiguredPacketOwnership(x,civicWire,civicCase.slice('ownership-'.length));return;}
if(civicCase.startsWith('post-')){await tryConfiguredPost(x,civicWire,civicCase.slice('post-'.length));return;}
if(civicCase.startsWith('ruling-')){await tryConfiguredMemorialRulings(x,civicWire,civicCase.slice('ruling-'.length));return;}
if(civicCase.startsWith('memorial-')){await tryConfiguredMemorials(x,civicWire,civicCase.slice('memorial-'.length));return;}
if(civicCase.startsWith('supplements-')){await tryConfiguredSupplements(x,civicWire,civicCase.slice('supplements-'.length));return;}
if(civicCase){await tryConfiguredQuota(x,civicWire,civicCase);return;}
if(relayCase){
 c.location=new URL('https://newui.invalid/');
 if(relayCase==='setup'){await tryDeviceSetup(x,wire);return;}
 c._tmAiLikelyWebCors=(_url,err)=>err?.name==='TypeError';
 await tryConfiguredRelay(x,wire,relayCase);
 console.log('PASS configured browser relay reads machine authorization only',relayCase);
 return;
}
if(viaDesk&&(test===5||test===6))c.location=new URL('https://newui.invalid/');
c.calcDateFromTurn=()=>({year:10,month:1,day:1});c.getTSText=()=>"T3"; const orig=c._aiQueue.enqueue.bind(c._aiQueue);let q=0;c._aiQueue.enqueue=(fn,...args)=>orig(async()=>{
  if(++q===test){
    if(viaDesk&&test===3)x.navigateDuringWire();
    else if(viaDesk&&test===5)c.localStorage.setItem('tm_web_cors_proxy','https://new-device-relay.invalid');
    else if(viaDesk&&test!==6&&test<7)c.P.ai.model='different-while-queued';
    else if(!viaDesk)g.adminHierarchy.fa.divisions[0].private=true;
  }
  if(viaDesk&&test===6&&q===2){
    // In-process analogue of the legacy settlement transport trying a non-primary
    // route while this one supported configured transaction owns the turn.
    await assert.rejects(c._tmAIFetch('https://different-config.invalid/v1/chat/completions',{
      headers:{Authorization:'Bearer offline-only'}
    }),/已确认主模型传输不符/);
    await assert.rejects(c._tmAIFetch('https://offline.invalid/v1/chat/completions',{
      headers:{Authorization:'Bearer different-fixture'}
    }),/已确认主模型传输不符/);
    x.otherRoutesRejected=true;
  }
  return fn()
},...args);
if(viaDesk){
 const rollsBack=test!==0&&test!==6;
 await tryConfigured(x,calls,rollsBack?test:0);
 if(test===6)assert(x.otherRoutesRejected);
 assert.equal(calls.length,test>=7?8:rollsBack?q-1:q);
 assert.deepEqual(balances(c),rollsBack?[100,70,80]:[40,130,80]);
 return;
}
const verdict=await R.Turn.start();
 assert.equal(calls.some(Boolean),false);
 assert.equal(q,10===test||!test?10:2);
 assert.equal(calls.length,test?q-1:q);
 assert.equal(verdict.state,test?'rolled-back':'committed');
 assert.deepEqual(balances(c),test?[100,70,80]:[40,130,80]);
 const saved=await x.saved();
 assert.deepEqual(saved.map(x=>x.GM.turn),test?[x.initial,x.initial]:[x.initial+1,x.initial+1]);
 console.log('PASS before-wire visibility',test||'unchanged');
}
async function sharedConfiguredArchive(checkReadOnly=false){
 const held=gate=>{
   gate.entered=new Promise(r=>gate.enter=r);
   const release=new Promise(r=>gate.release=r);let once=false;
   return async()=>{if(!once){once=true;gate.enter();await release;}};
 };
 for(const alreadyCommitted of [true,false]){
   const mode=alreadyCommitted?'already-committed':'other-checkpoint';
   const own=pages(),slowGate={},fastGate={};
   const A=await replay(0,true,'','',{books:own,name:'A',onSend:held(slowGate)});
   const B=await replay(0,true,'','',{books:own,name:'B',onSend:alreadyCommitted?null:held(fastGate)});
   if(alreadyCommitted){
     const original=await replay(0,true,'','',{books:own,name:'original'});
     assert(await original.x.db.api.delete('slot_0'));assert(await original.x.db.api.delete('autosave'));
     original.x.c.GM.turn=1;original.x.initial=1;
     await original.begin();
     assert.equal(original.x.c.GM.turn,2,'ordinary first confirmed trial may safely start with an empty pair');
     await A.reopen();await B.reopen();
     assert.notEqual(A.x.g._timelineId,B.x.g._timelineId);
     assert.equal(A.x.g._parentTimelineId,original.x.c.GM._timelineId);
     assert.equal(B.x.g._parentTimelineId,original.x.c.GM._timelineId);
   }
   const first=A.begin();await slowGate.entered;
   const preA=await A.x.db.api.load('pre_endturn');assert.equal(preA.gameState.GM.fixtureArchiveAuthor,'A');
   const second=B.begin();if(alreadyCommitted)await second;else await fastGate.entered;
   const preB=await B.x.db.api.load('pre_endturn');assert.equal(preB.gameState.GM.fixtureArchiveAuthor,'B');
   const winningPair=await B.x.saved(),winningMarker=own.storage.getItem('tm_pre_endturn_mark');
   assert.notEqual(preA.snapshotId,preB.snapshotId);
   const trace=A.x.archiveBacking.transactions.length;
   slowGate.release();await first;
   assert.deepEqual(await B.x.saved(),winningPair,'a competing configured window may not replace either authoritative slot');
   assert.deepEqual(await B.x.db.api.load('pre_endturn'),preB);
   assert.equal(own.storage.getItem('tm_pre_endturn_mark'),winningMarker);
   assert.equal(A.x.c.GM.turn,A.x.initial);assert.equal(A.desk.notices.filter(([k])=>k==='game:advanced').length,0);
   assert(A.desk.notices.some(([k,v])=>k==='kernel:toast'&&/未提交.*已还原/.test(v.text)));
   const loser=A.x.archiveBacking.transactions.slice(trace).find(tx=>tx.mode==='readwrite'&&tx.names.includes('saves'));
   assert(loser?.aborted);assert.equal(loser.staged.length,0); // no proposed overwrites before native compare
   if(checkReadOnly) {
     const {c}=A.x;
     if(!alreadyCommitted)assert.equal(c.TM.Endturn.SaveReconcile.archiveWritesBlocked(),false);
     if(alreadyCommitted){
       const retired=c.GM, count=A.x.archiveBacking.transactions.filter(tx=>tx.mode==='readwrite').length;
       assert.equal(await c.SaveManager.saveToSlot(2,'不得从失权案前机械覆盖'),false);
       assert.equal(await c.SaveManager.saveToSlot(0,'不得覆盖正式主槽'),false);
       assert.equal(c.TM.Endturn.SaveReconcile.archiveWritesBlocked(),true);
       await assert.rejects(A.desk.normalAdvance(),/先启封最新自动封存/);
       assert(!A.desk.ordinary.includes('injected'));
       assert.equal(await c.SaveManager.deleteSlot(0),false);
       const body=JSON.stringify({name:'便携留档',gameState:winningPair[0]});
       c.FileReader=class {readAsText(){this.onload({target:{result:body}});}};
       assert.equal(await c.SaveManager.importSave({},2),false);
       assert.equal(await A.x.db.api.save('fixture-stale',winningPair[0],{type:'manual'}),false);
       assert.equal(await A.x.db.api.delete('autosave'),false);
       assert.equal(await A.x.db.api.saveManyAtomic(['slot_0','autosave'].map(id=>({
         id,gameState:winningPair[0],meta:{type:'auto',turn:retired.turn}
       }))),false);
       assert.equal((await c._tmRunDesktopAutoSaveTick({force:true})).reason,'archive-readonly');
       assert.equal(await c.desktopDoSave('不覆盖磁盘项目'),false);
       const run=c._endTurnCore;let entered=0;
       c._endTurnCore=async()=>{entered++;};
       try{await c._endTurnInternal({});assert.equal(entered,0);}finally{c._endTurnCore=run;}
       assert.equal(A.x.archiveBacking.transactions.filter(tx=>tx.mode==='readwrite').length,count);
       assert.deepEqual(await B.x.saved(),winningPair);
       assert.deepEqual(await B.x.db.api.load('pre_endturn'),preB);
       assert(await B.x.c.SaveManager.saveToSlot(2,'仍可写的现任案前'));
       await A.reopen();assert.notEqual(c.GM,retired);
       assert.equal(c.TM.Endturn.SaveReconcile.archiveWritesBlocked(),false);
       assert(await c.SaveManager.saveToSlot(3,'已重新启封的新案前'));
       A.x.useFixedJudge();await A.begin();assert.equal(c.GM.turn,A.x.initial+1,JSON.stringify(A.x.errors.slice(-5)));
       console.log('PASS only a confirmed changed canonical pair retires old writes; current window and explicit latest reload still play');
       continue;
     }
   }
   if(!alreadyCommitted){fastGate.release();await second;}
   const pair=await B.x.saved();assert.deepEqual(pair.map(r=>r.GM.fixtureArchiveAuthor),['B','B']);
   assert.deepEqual(pair.map(r=>r.GM.turn),[B.x.initial+1,B.x.initial+1]);
   const out=A.calls.length;await A.begin({denied:alreadyCommitted});
   assert.equal(A.calls.length,out,'a verified newer pair blocks the old view before a fresh paid attempt');
   assert.deepEqual(await B.x.saved(),pair);
   console.log('PASS actual same-origin configured UI transactions preserve the other archive',mode);
 }
 const own=pages(),A=await replay(0,true,'','',{books:own,name:'A'}),B=await replay(0,true,'','',{books:own,name:'B'});
 const wait={},pause=held(wait),save=A.x.db.api.save;
 A.x.db.api.save=async function(id,...rest){if(id==='pre_endturn')await pause();return save.call(this,id,...rest);};
 const first=A.begin();await wait.entered;
 assert.equal(await A.x.db.api.load('pre_endturn'),null);
 await B.begin();const pair=await B.x.saved(),marker=await B.x.db.api.load('pre_endturn');
 const trace=A.x.archiveBacking.transactions.length;
 wait.release();await first;
 assert.equal(A.calls.length,0,'preparation CAS failure occurs before model transport');
 assert.deepEqual(await B.x.saved(),pair);assert.deepEqual(await B.x.db.api.load('pre_endturn'),marker);
 assert.equal(A.x.c.GM.turn,A.x.initial);assert.equal(A.desk.notices.filter(([k])=>k==='game:advanced').length,0);
 assert.equal(own.storage.getItem('tm_pre_endturn_mark'),null);
 if(checkReadOnly)assert.equal(A.x.c.TM.Endturn.SaveReconcile.archiveWritesBlocked(),true);
 const loser=A.x.archiveBacking.transactions.slice(trace).find(tx=>tx.mode==='readwrite'&&tx.names.includes('saves'));
 assert(loser?.aborted);assert.equal(loser.staged.length,0);
 console.log('PASS ordinary configured predecessor is checked before the recovery-point put or any send');
}
async function configuredLateArchiveAbort(){
 for(const changed of [true,false]){
   const books=pages(),gate={};let release,enter,once=false;
   gate.wait=new Promise(r=>release=r);gate.entered=new Promise(r=>enter=r);
   const A=await replay(0,true,'','',{books,name:'A',onSend:async()=>{if(!once){once=true;enter();await gate.wait;}}});
   const B=await replay(0,true,'','',{books,name:'B'});
   const running=A.begin();await gate.entered;
   if(changed)await B.begin();
   const pair=await B.x.saved(),disk=A.x.archiveBacking,trace=disk.transactions.length;
   // Either refuse the comparison's native abort until a terminal event
   // arrives, or simply delay an otherwise valid dual-slot write.
   disk.options.abortThrows=changed;disk.options.holdWrites=!changed;
   release();
   let selected;
   for(let i=0;i<180&&!selected;i++){
     await new Promise(resolve=>setTimeout(resolve,20));
     selected=disk.transactions.slice(trace).find(tx=>tx.mode==='readwrite'&&
       (changed?tx.abortCalls>0:tx.staged.some(r=>r.key==='slot_0')));
   }
   assert(selected,JSON.stringify({changed,errors:A.x.errors.slice(-3)}));
   const db=A.x.db,c=A.x.c,reconcile=c.TM.Endturn.SaveReconcile;
   if(changed){
     assert.equal(selected.staged.length,0);
     assert.equal(db.fire(5000),1);
     await running;
     assert.equal(reconcile.status().state,'awaiting-terminal-event');
     assert.equal(reconcile.archiveWritesBlocked(),false,'an unknown terminal state does not yet prove a stale archive');
     assert.equal(await c.SaveManager.saveToSlot(2,'仍待核对'),false);
   }
   disk.options.abortThrows=false;disk.options.holdWrites=false;
   selected.abort();await running;await tick();
   assert.equal(c.GM.turn,A.x.initial);
   assert.equal(reconcile.archiveWritesBlocked(),changed);
   assert.deepEqual(await B.x.saved(),pair);
   if(changed){
     assert.equal(reconcile.status().state,'aborted');
     assert(A.x.events.some(e=>e.includes('原双槽已由别窗修改')));
     assert.equal(await c.SaveManager.saveToSlot(2,'旧档只读'),false);
     await A.reopen();
   }
   assert(await c.SaveManager.saveToSlot(2,'无旧档禁写的合法窗口'));
   console.log('PASS actual native abort attests a stale world only when the canonical pair changed',changed?'late compare':'unrelated abort');
 }
}
async function configuredSongOriginal(){
 const books=pages(),A=await replay(0,true,'','',{books,name:'ordinary-Song',onRequest(body){
   assert.doesNotMatch(JSON.stringify(body),/折中·幸襄邓荆湖|本人原议回执/,
     'private history choice is never placed in a configured provider request');
 }}),{c,db,g}=A.x,desk=A.desk;
 const source=officialSongEvent();
 c.load('tm-history-events.js');c.load('tm-tianji.js');c.load('tm-office-panel.js');c.load('tm-player-settings.js');
 c.P.conf.gameMode='yanyi';c.P.time.year=1127;c.P.time.startMonth=8;
 const actor=g.chars.find(x=>x.id===g.playerCharacterId);assert(actor);
 actor.id='char_jianyan1_01';actor.name='赵构';g.playerCharacterId=actor.id;g.sid=SONG_SCENARIO;
 g.turn=A.x.initial=2;
 c.fa.leaderId=actor.id;c.fa.leader=actor.name;
 g.rigidHistoryEvents=[source];g.biannianItems=[];g.currentIssues=[];g.shijiHistory=[];
 g.vars={'主战派士气':{id:'var_party_morale_zhanghan',value:65},'金军威胁等级':{id:'var_jin_threat_level',value:25},'民心':{id:'var_morale',value:50}};
 const values=g=>Object.fromEntries(Object.entries(g.vars).map(([k,v])=>[k,v.value]));
 const before=values(g);
 g._tianjiEnabled=true;c.TMTianji.build(g);
 c.saveP=()=>true; // fixture counts game slots separately from machine preferences
 let mutate=null,oldDialog=0;c.openGenericModal=()=>{oldDialog++;};c._eventAdjudicationOn=()=>false;
 const update=c._endTurn_updateSystems;
 c._endTurn_updateSystems=async(...args)=>{c.processBiannian();await update(...args);c.checkHistoryEvents();c.TMTianji.update(c.GM);if(mutate)mutate(c.GM);};
 // Seed only the physical prerequisite for starting the fixture at T2.
 const checkpoint={GM:g,P:c.P};
 assert(await db.api.saveManyAtomic(['slot_0','autosave'].map(id=>({id,gameState:checkpoint,meta:{turn:g.turn,type:'auto'}}))));
 const first=await A.x.saved();
 if(process.argv.includes('--configured-song-negatives')){
   mutate=world=>delete world.triggeredHistoryEvents[SONG_EVENT].refereeCouncil;
   await A.begin();
   assert.equal(c.GM.turn,2);assert.deepEqual(await A.x.saved(),first);
   assert.equal(c.GM.triggeredHistoryEvents?.[SONG_EVENT],undefined);
   mutate=null;A.x.useFixedJudge();
 }
 await A.begin();
 assert.equal(c.GM.turn,3,JSON.stringify(A.x.errors.slice(-8)));assert.equal(oldDialog,0,'configured original must not be stranded in the legacy popup');
 assert.deepEqual(values(c.GM),before);
 const past=await A.x.saved();assert(past.every(r=>r.GM.triggeredHistoryEvents[SONG_EVENT]?.refereeCouncil));
 const waiting=c.TM.Referee.Turn.configuredRequest(()=>true);
 assert.equal(waiting.ready,false);assert.match(waiting.reason,/先在「政」亲选/);
 const sent=A.calls.length;
 if(process.argv.includes('--configured-song-negatives')){
   await assert.rejects(desk.normalAdvance(),/先在「政」亲选/);
   const original=c.GM.triggeredHistoryEvents[SONG_EVENT],ballot=original.refereeCouncil;
   delete original.refereeCouncil;
   const damaged=c.TM.Referee.Turn.configuredRequest(()=>true);
   assert.equal(damaged.ready,false);assert.equal(damaged.originalCouncil,'unverified');
   assert(!c.readRefereeSongCouncil());
   original.refereeCouncil=ballot;
   assert.equal(A.calls.length,sent);
 }
 await A.reopen();
 assert.equal(c.GM.turn,3);assert.notEqual(c.GM._timelineId,g._timelineId);
 assert.equal(c.TM.Referee.Turn.configuredRequest(()=>true).ready,false);
 if(process.argv.includes('--configured-song-skip')){
   c._togglePConf('rigidHistEventsOff',true);
   assert.equal(c.TM.Referee.Turn.configuredRequest(()=>true).ready,true);
   assert(!c.GM.triggeredHistoryEvents[SONG_EVENT].refereeCouncil.skipped);
   c._togglePConf('rigidHistEventsOff',false);
   assert.equal(c.TM.Referee.Turn.configuredRequest(()=>true).ready,false,'a toggle by itself never spends the original choice');
   c._togglePConf('rigidHistEventsOff',true);
   A.x.useFixedJudge();await A.begin();assert.equal(c.GM.turn,4,JSON.stringify(A.x.errors.slice(-8)));
   for(const entry of await A.x.saved()){
     const w=entry.GM.triggeredHistoryEvents[SONG_EVENT].refereeCouncil;
     assert.equal(w.skipped.reason,'rigid-history-off');assert(!w.decision&&!w.receipt);
     assert.deepEqual(values(entry.GM),before);
   }
   await A.reopen();c._togglePConf('rigidHistEventsOff',false);
   assert.equal(c.TM.Referee.Turn.configuredRequest(()=>true).ready,true);
   assert(!c.readRefereeSongCouncil());assert.deepEqual(values(c.GM),before);
   console.log('PASS genuine configured save retains explicitly disabled history without choosing for the player');
   return;
 }
 desk.show();desk.click(desk.last(),'联网裁判试办');
 const blocked=desk.last(),route=pick(blocked.opts.content,n=>n?.tag?.startsWith('button')&&text(n)==='去「政」选原议');
 assert(route);route.props.onclick();
 const shelf=desk.last(),open=()=>{
   const card=pick(shelf.opts.content,n=>n?.tag?.startsWith('button.iss-card')&&text(n).includes(SONG_TITLE));assert(card);
   card.props.onclick();return desk.last();
 };
 const ballot=open(),branch=pick(ballot.opts.content,n=>n?.tag==='button.iss-choice'&&text(n).startsWith(SONG_CHOICE));
 assert(branch);branch.props.onclick();assert(ballot.closing);
 assert.equal(A.calls.length,sent);assert.deepEqual(values(c.GM),{'主战派士气':70,'金军威胁等级':27,'民心':50});
 const receipt=open();assert.match(text(receipt.opts.content),/原选择回执/);
 assert(!pick(receipt.opts.content,n=>n?.tag==='button.iss-choice'));
 receipt.close('dismiss');shelf.close('dismiss');
 assert.deepEqual(await A.x.saved(),past,'a local player choice is not an earlier paired save');
 if(process.argv.includes('--configured-song-negatives')){
   mutate=world=>{world.triggeredHistoryEvents[SONG_EVENT].refereeCouncil.receipt._private=true;};
   A.x.useFixedJudge();await A.begin();
   assert.equal(c.GM.turn,3);assert.deepEqual(await A.x.saved(),past);
   assert.equal(c.GM.triggeredHistoryEvents[SONG_EVENT].refereeCouncil.receipt._private,undefined);
   assert.deepEqual(values(c.GM),{'主战派士气':70,'金军威胁等级':27,'民心':50});
   mutate=null;
 }
 A.x.useFixedJudge();await A.begin();assert.equal(c.GM.turn,4,JSON.stringify(A.x.errors.slice(-8)));
 const pair=await A.x.saved();
 for(const record of pair){
   assert.equal(record.GM.turn,4);assert.equal(record.GM.triggeredHistoryEvents[SONG_EVENT].refereeCouncil.decision.choice,SONG_CHOICE);
   assert.doesNotMatch(JSON.stringify([record.GM._chronicle,record.GM.shijiHistory]),/折中·幸襄邓荆湖/);
 }
 assert.deepEqual(pair[0],pair[1]);
 if(process.argv.includes('--configured-song-negatives')){
   const notices=oldDialog;
   const ordinary=await replay(0,true,'','',{books:pages(),name:'ordinary-default'});
   const o=ordinary.x.c; o.load('tm-history-events.js');
   const ch=o.GM.chars.find(x=>x.id===o.GM.playerCharacterId);
   ch.id='char_jianyan1_01';o.GM.playerCharacterId=ch.id;ordinary.x.c.fa.leaderId=ch.id;
   o.GM.sid=SONG_SCENARIO;o.GM.turn=3;o.GM.rigidHistoryEvents=[structuredClone(source)];
   o.GM.triggeredHistoryEvents={};o.openGenericModal=()=>{oldDialog++;};o._eventAdjudicationOn=()=>false;
   o.checkHistoryEvents();
   assert.equal(oldDialog,notices+1,'ordinary rules keep their existing presentation without explicit trial');
   assert(!o.GM.triggeredHistoryEvents[SONG_EVENT].refereeCouncil);
 }
 console.log('PASS ordinary configured Song turn opens the real Politics choice, keeps it local and commits it exactly once');
}
async function configuredSupersededReopen(){
 for(const mode of ['plain-changed','gzip-changed','gzip-same-identity','gzip-stable','plain-mirror','plain-unknown','plain-terminal-abort']){
   const gzip=mode.startsWith('gzip'),advanced=mode.endsWith('changed'),unknown=mode.endsWith('unknown');
   const terminalAbort=mode.endsWith('terminal-abort'),sameIdentity=mode.endsWith('same-identity'),mirrorOnly=mode.endsWith('mirror');
   const changed=advanced||sameIdentity||mirrorOnly;
   const books=pages({compression:gzip,archiveDigest:gzip});
   let releaseWire,startWire,once=false;
   const heldWire=new Promise(r=>releaseWire=r),enteredWire=new Promise(r=>startWire=r);
   const A=await replay(0,true,'','',{books,name:'A',onSend:async()=>{if(!once){once=true;startWire();await heldWire;}}});
   const B=await replay(0,true,'','',{books,name:'B'});
   if(gzip)B.x.g.fixtureLargeArchive='来自正式原卷的履行记录'.repeat(8000);
   const first=A.begin();await enteredWire;
   await B.begin();const oldPair=await B.x.saved(),nextTurn=oldPair[0].GM.turn;
   releaseWire();await first;
   const {c,db}=A.x,stale=c.GM,oldP=c.P,disk=A.x.archiveBacking;
   const reconcile=c.TM.Endturn.SaveReconcile;
   assert.equal(reconcile.archiveWritesBlocked(),true);
   if(gzip)assert.equal(disk.rows('saves').get('slot_0')._compressed,true);
   restoreFixture(c);c.renderGameState=()=>{};const el=c._$;c._$=id=>({...el(id),value:''});
   assert(await B.x.c.SaveManager.saveToSlot(2,'他窗的原始手动副本'));
   assert.equal(await c.SaveManager.loadFromSlot(2),false,'manual load cannot clear the still-open stale window');
   assert.equal(c.GM,stale);
   let releaseLoad,startLoad;
   const heldLoad=new Promise(r=>releaseLoad=r),enteredLoad=new Promise(r=>startLoad=r);
   const hydrate=c.ChronicleSystem.hydrateDurableRecords,codec=db.c.SaveCompression,decompress=codec.decompress;
   let decodes=0;
   codec.decompress=function(...args){decodes++;return decompress.apply(this,args);};
   c.ChronicleSystem.hydrateDurableRecords=async(...args)=>{
     if(hydrate)await hydrate(...args);
     startLoad();await heldLoad;
   };
   const app=uiLoader(c),loading=app.load('slot:0').then(ok=>({ok}),error=>({ok:false,error}));
   await enteredLoad;
   let beforeTerminal;
   try{
     assert.equal(c.GM.turn,nextTurn);
     assert.equal(reconcile.archiveWritesBlocked(),true);
     assert.equal(await c.SaveManager.saveToSlot(0,'不能在旧窗展卷期间写主槽'),false);
     if(advanced){
       B.x.useFixedJudge();await B.begin();
       assert.equal(B.x.c.GM.turn,nextTurn+1);
     }else if(sameIdentity||mirrorOnly){
       const before=await B.x.db.api.load('autosave'),updated=structuredClone(oldPair[0]);
       B.x.db.c.Date=class extends Date{static now(){return before.timestamp;}};
       updated.GM.fixtureLatestArchiveNote='另一窗同日刚改，不能认作原写入';
       const meta={type:'auto',turn:before.turn,campaignId:before.campaignId,timelineId:before.timelineId};
       if(mirrorOnly)assert(await B.x.db.api.save('autosave',updated,meta));
       else assert(await B.x.db.api.saveManyAtomic(['slot_0','autosave'].map(id=>({id,gameState:updated,meta}))));
     }
     if(unknown)disk.options.holdReads=(_kind,store)=>store==='saves';
     if(terminalAbort)disk.options.holdReadCompletion=true;
     beforeTerminal=disk.requests.length;
   }finally{releaseLoad();}
   if(unknown){
     let calls=0;
     for(let i=0;i<50&&!calls;i++){await tick();calls=db.fire(30000);}
     disk.options.holdReads=false;
     assert.equal(calls,1,'final storage read really times out');
   }
   if(terminalAbort){
     let requests;
     for(let i=0;i<50&&!requests;i++){
       await tick();
       const rows=disk.requests.slice(beforeTerminal).filter(r=>r.kind==='get'&&r.store==='saves');
       if(rows.length===2&&rows.every(r=>r.answered))requests=rows;
     }
     assert(requests,'both source reads returned without a transaction terminal event');
     assert.equal(requests[0].tx,requests[1].tx);
     assert.equal(requests[0].tx.finished,false);
     assert.equal(reconcile.archiveWritesBlocked(),true,'returned requests cannot clear the old guard until native completion');
     disk.options.holdReadCompletion=false;
     requests[0].tx.abort();
   }
   const status=await loading;
   c.ChronicleSystem.hydrateDurableRecords=hydrate;
   codec.decompress=decompress;
   if(changed||unknown||terminalAbort){
     assert.equal(status.ok,false,'a changed or unavailable native pair cannot activate the outdated world');
     assert.equal(c.GM,stale);assert.equal(c.P,oldP);assert.equal(reconcile.archiveWritesBlocked(),true);
     const pair=await B.x.saved();
     assert.equal(await c.SaveManager.saveToSlot(0,'退回旧案仍不能写'),false);
     assert.deepEqual(await B.x.saved(),pair);
     if(mirrorOnly){
       assert.equal(await app.load('slot:0').then(()=>true,()=>false),false,'an initially divergent pair is never authoritative');
       assert.equal(c.GM,stale);assert.equal(reconcile.archiveWritesBlocked(),true);
       const mirror=await B.x.db.api.load('autosave'),meta={type:'auto',turn:mirror.turn,campaignId:mirror.campaignId,timelineId:mirror.timelineId};
       assert(await B.x.db.api.saveManyAtomic(['slot_0','autosave'].map(id=>({id,gameState:mirror.gameState,meta}))));
     }
     assert.equal(await app.load('slot:0'),true,'explicit retry starts a new physical read');
     assert.equal(c.GM.turn,advanced?nextTurn+1:nextTurn);
     if(sameIdentity||mirrorOnly)assert.match(c.GM.fixtureLatestArchiveNote,/刚改/);
   }else {
     assert.equal(status.ok,true,JSON.stringify(status));
     assert.equal(c.GM.turn,nextTurn);
   }
   const finalGets=disk.requests.slice(beforeTerminal).filter(r=>r.kind==='get'&&r.store==='saves').slice(0,2);
   assert.equal(finalGets.length,2);
   assert.equal(finalGets[0].tx,finalGets[1].tx);
   assert.equal(finalGets[0].tx.mode,'readonly');
   if(gzip)assert.equal(decodes,2,'only the initial pair decodes; final confirmation uses the raw native write identity');
   assert.notEqual(c.GM,stale);
   assert.equal(reconcile.archiveWritesBlocked(),false);
   assert(await c.SaveManager.saveToSlot(2,'最新原案可安全保存'));
   console.log('PASS retired configured window only activates a still-current physical pair',mode);
 }
}
async function configuredArchiveSource(){
 for(const mode of ['legacy-plain','gzip','divergent-mirror','manual-copy']){
   const compression=mode==='gzip',books=pages({compression,archiveDigest:compression});
   const A=await replay(0,true,'','',{books,name:'A'}),original=await replay(0,true,'','',{books,name:'original'});
   await original.begin();
   if(mode==='manual-copy'){
     const {c,db}=A.x,raw=(await db.api.load('slot_0')).gameState;
     const file=JSON.stringify({name:'普通便携副本',gameState:raw});
     c.FileReader=class {readAsText(){this.onload({target:{result:file}});}};
     assert(await c.SaveManager.importSave({},2));await A.reopen(2);
   }else await A.reopen();
   const old=A.x.g,turn=old.turn,slot=await A.x.db.api.load('slot_0'),peer=books.tab();
   await peer.api.open();peer.c.Date=class extends Date { static now(){return slot.timestamp;} };
   const updated=structuredClone(slot.gameState);updated.GM.fixtureCommittedPublicNote='同回合另窗已登记';
   const meta={type:'auto',turn,campaignId:slot.campaignId,timelineId:slot.timelineId};
   const writeUpdated=ids=>peer.api.saveManyAtomic(ids.map(id=>({id,gameState:updated,meta})));
   assert(await writeUpdated(mode==='divergent-mirror'?['autosave']:['autosave','slot_0']));
   const pair=await A.x.saved(),checkpoint=await peer.api.load('pre_endturn'),sent=A.calls.length;
   await A.begin();
   assert.equal(A.calls.length,sent,'a newly read head is not authority to replay an older opened world');
   assert.equal(A.x.c.GM,old);assert.equal(old.turn,turn);assert(!old.fixtureCommittedPublicNote);
   assert.deepEqual(await A.x.saved(),pair);assert.deepEqual(await peer.api.load('pre_endturn'),checkpoint);
   assert(A.desk.notices.some(([kind,n])=>kind==='kernel:toast'&&/重新展卷/.test(n.text)));
   if(mode==='divergent-mirror')assert(await writeUpdated(['autosave','slot_0']));
   await A.reopen();assert.notEqual(A.x.g,old);assert.equal(A.x.g.fixtureCommittedPublicNote,updated.GM.fixtureCommittedPublicNote);
   await A.begin();
   assert(A.calls.length>sent);assert.equal(A.x.c.GM.turn,turn+1);
   for(const row of await A.x.saved()){
     assert.equal(row.GM.turn,turn+1);assert.equal(row.GM.fixtureCommittedPublicNote,updated.GM.fixtureCommittedPublicNote);
   }
   console.log('PASS configured trial is anchored to the exact primary actually opened, not a same-turn replacement',mode);
 }
}
// The real ordinary NewUI adapter calls _endTurnInternal -> _endTurnCore.
// Only the model reply and the monthly economy fixture's external data are synthetic.
function configuredDayJudge(c,from,to,variant='',turn=2){
   let agenda,serial=0;
   const answer=(text,toolCalls=[])=>({ok:true,text,assistant:{role:'assistant',text,toolCalls}});
   return (packet,opts)=>{
     if(opts.id==='referee-chronicle'){
       assert.deepEqual(JSON.parse(packet.messages[0].text),{turn,rows:[]});
       return answer(JSON.stringify({order:variant==='invalid-history'?['not-a-receipt']:[],style:'annal'}));
     }
     assert.deepEqual(packet.tools.map(t=>t.name),['closeMatter']);
     if(!agenda){
       const first=packet.messages[0].text;
       assert.match(first,new RegExp('日序 '+from+' 至 '+to+'，原回合 '+turn));
       agenda=[...first.matchAll(new RegExp('^- (p/'+turn+'/facet/day-[0-4])「','gm'))].map(m=>m[1]);
       assert.equal(agenda.length,5);
     }
     if(!agenda.length){
       if(variant==='late-review')c.GM.timeline.pendingReview.push({id:'new-real-review',resolvedDay:to});
       return answer('已核阅。');
     }
     return answer('',[{id:'day-review-'+(++serial),name:'closeMatter',
       input:{matter:agenda.shift(),account:'本面只核日窗，不追加政务事实'}}]);
   };
 }
async function tryConfiguredClockDay(x,calls,mode){
 const {c,g,db}=x;
 // Model the real browser's native slot revisions. The fixture exercises
 // foreground continuation; background memory publishing is tested separately.
 db.c.crypto??=require('node:crypto').webcrypto;
 c._awaitPostTurnJobsForSave=async()=>({stale:true});
 c.load('tm-timeline.js');c.load('tm-clock.js');
 c.getCurrentGameDay=()=>c.TM.SimTime.now(c.GM);
 c.calcDateFromTurn=()=>({year:10,month:1,day:1});c.getTSText=()=>'建元';
 c._runPreSubmitPartyClassCalibration=async()=>{};
 // Default NewUI launch enables the native clock without writing a timing marker.
 assert.equal(g._tmTurnTiming,undefined);g.turn=1;g._npcActionState.politicalPending=[];
 const T=c.TM.SimTime,K=c.TM.Clock;
 T.ensure(g);K.enable(g,{resetCycle:true});
 let monthly=0,ordinary=0;
 c._endTurn_updateSystems=async(_ratio,_narrative,opts)=>{
   if(!opts?.clockMonthly)throw Error('cannot repeat month processing in configured calendar review');
   const span=T.read(g).pending;monthly++;g.turn++;assert(T.commit(g,span).ok);return {};
 };
 c._endTurn_aiInfer=async(_a,_b,_c,_d,ctx)=>{
   ordinary++;ctx.results.sc1={shizhengji:'普通日窗固定答复',events:[]};
   return {shizhengji:'普通日窗固定答复',zhengwen:'原月已封存',timeRatio:0};
 };
 for(let i=0;i<30;i++)assert((await K.stepDay(g)).ok);
 const desk=openNormalDesk(c);
 if(mode!=='no-predecessor')await desk.normalAdvance();
 c._endTurn_aiInfer=()=>{throw Error('configured day fell back to ordinary inference');};
 const before=await x.saved(), start=[g.turn,T.now(g),g.clock.lastInferenceDay,g.clock.inferenceSeq];
 const rawBook='只在原账的固定夹具旁注',privateMemory='仅本地的私密记忆夹具';
 g.guoku.fixtureFullBookNote=rawBook;
 g._aiMemory=(g._aiMemory||[]).concat({type:'turn',turn:g.turn,text:privateMemory,content:privateMemory,_private:true});
 x.observeConfiguredBody=packet=>{
   const wire=JSON.stringify(packet);
   assert(!wire.includes(rawBook)&&!wire.includes(privateMemory),'raw book and private memory must never leave this route');
   assert(!wire.includes('此前已核日序'),'there is no verified previous daily receipt on this shelf');
 };
 const milestones=()=>[c.GM.turn,T.now(c.GM),c.GM.clock.lastInferenceDay,c.GM.clock.inferenceSeq];
 const ordinaryMemory=G=>(G._aiMemory||[]).filter(x=>!x?._refereeDayCloseout);
 const closeouts=G=>(G._aiMemory||[]).filter(x=>x?._refereeDayCloseout);
 const tracked=()=>[c.GM.shijiHistory,c.GM.qijuHistory,ordinaryMemory(c.GM),c.GM.adminHierarchy,c.GM.edicts,c.GM.memorials].map(JSON.stringify);
 const checkCloseouts=(G,expected)=>{
   const rows=closeouts(G);
   assert.deepEqual(Array.from(rows,row=>{
     const stamp=row._refereeDayCloseout;
     assert.equal(stamp.kind,'facets');assert.equal(stamp.receipt,null);
     assert.equal(stamp.checked.length,5);assert.equal(new Set(stamp.checked).size,5);
     assert(stamp.checked.every(r=>/^r[1-9]\d*$/.test(r)));
     assert.equal(row.text,'本日窗五面只核阅日序，不追加政务事实。');assert.equal(row.content,row.text);
     assert.equal(row.id,'referee-day-closeout:'+stamp.sequence);
     return [stamp.sequence,stamp.fromDay,stamp.toDay];
   }),expected);
 };
 const history=tracked(), initialNotes=JSON.stringify(closeouts(c.GM)),beforeOrders=x.events.filter(v=>v==='orders').length;
 let supplemental=0;
 c.StateSnapshot={save(){supplemental++;return {ok:true};}};
 c._wtRunFulfillAudit=()=>{supplemental++;};
 c.EndTurnHooks.execute=async()=>{supplemental++;};
 c.localStorage.setItem('tm_api',JSON.stringify(c.P.ai));
 if(mode!=='zero-window')assert((await K.stepDay(g)).ok);
 if(mode==='pending-review')g.timeline.pendingReview.push({id:'fixture-original-review',resolvedDay:31});
 if(mode==='march')g._clockMarchEvents=[{day:31,title:'fixture-original-march'}];
 if(mode==='private-order')g.edicts=[{id:'fixture-original-order',turn:2,status:'promulgated',visibility:'private'}];
 const origOpen=window=>{
   window.show();
   assert(window.select(window.last(),'普通推演'));
   assert(window.select(window.last(),'联网裁判试办'),'daily original UI needs an explicit configured choice');
   window.click(window.last(),'联网裁判试办');
   return window.last();
 };
 const hint=origOpen(desk),blocked=['zero-window','no-predecessor','pending-review','march','private-order'].includes(mode);
 const archived=async()=> (await db.api.load('pre_endturn'))?.gameState;
 const oldPre=await archived();
 assert.equal(!!desk.select(hint,'确认联网试办本回合'),!blocked,text(hint.opts.content));
 if(blocked){
   assert.match(text(hint.opts.content),mode==='zero-window'?/暂停日钟.*新日数/:mode==='no-predecessor'?/同月已核的原双槽/:/不在试办范围/);
   assert.deepEqual(await x.saved(),before);assert.equal(calls.length,0);
   assert.deepEqual(await archived(),oldPre);
   console.log('PASS same-month configured NewUI blocks unsupported window',mode);return;
 }
 const disclosed=text(hint.opts.content);
 assert.match(disclosed,/日序 30 至 31.*五面核阅清单.*本机所设主模型/);
 assert.match(disclosed,/前窗.*仍可公开、可按原档核对的短记要.*也会发送/);
 assert.match(disclosed,/不发送整份原账或私密材料/);
 assert.match(disclosed,/不推进日期、不再结月账/);
 assert(!disclosed.includes(rawBook)&&!disclosed.includes(privateMemory));
 if(mode==='moves-after-offer'){
   assert((await K.stepDay(g)).ok);
   await desk.click(hint,'确认联网试办本回合');
   assert.equal(calls.length,0);
   assert.deepEqual(await x.saved(),before);
   assert.deepEqual(await archived(),oldPre);
   assert.deepEqual(milestones(),[2,32,30,1]);
 }else{
   x.chooseJudge(configuredDayJudge(c,30,31,mode));
   if(mode==='late-date'){
     const real=db.api.saveManyAtomic;
     db.api.saveManyAtomic=function(entries,opts){T.advanceDay(g,1);return real.call(this,entries,opts);};
   }
   await desk.click(hint,'确认联网试办本回合');
   assert.equal(calls.length,6,JSON.stringify({errors:x.errors.slice(-5),notices:desk.notices}));
   const [primary,mirror]=await x.saved(), pre=await archived();
   const coords=row=>[row.GM.turn,row.GM._tmTime.currentDay,row.GM.clock.lastInferenceDay,row.GM.clock.inferenceSeq];
   assert.deepEqual(coords(pre),[2,31,30,1]);
   assert.equal(pre._preEndturn.commitState,'committed');
   const committed=mode==='original'||mode==='invalid-history';
   assert.equal(desk.notices.filter(([k,v])=>k==='game:changed'&&v.what==='configured-clock').length,committed?1:0);
   assert.equal(desk.notices.filter(([k])=>k==='game:advanced').length,1,'only the ordinary predecessor emits the legacy advance event');
   assert.equal(x.events.filter(v=>v==='orders').length,beforeOrders);
   assert.equal(supplemental,0);
   assert.deepEqual(tracked(),history);
   assert.deepEqual(milestones(),[2,31,committed?31:30,committed?2:1]);
   if(committed){
     assert.deepEqual(primary,mirror);
     assert.deepEqual(coords(primary),[2,31,31,2]);
     checkCloseouts(c.GM,[[2,30,31]]);checkCloseouts(primary.GM,[[2,30,31]]);
     assert(Array.from(desk.notices).some(([k,v])=>k==='kernel:toast'&&/没有新增回合史记/.test(v.text)));
     restoreFixture(c);c.renderGameState=()=>{};const el=c._$;c._$=id=>({...el(id),value:''});
     assert.equal(await uiLoader(c).load('slot:0'),true);
     assert.deepEqual(milestones(),[2,31,31,2]);
     assert((await K.stepDay(c.GM)).ok);
     const nextDesk=openNormalDesk(c),next=origOpen(nextDesk);x.chooseJudge(configuredDayJudge(c,31,32));
     assert.match(text(next.opts.content),/日序 31 至 32/);
     await nextDesk.click(next,'确认联网试办本回合');
     assert.equal(calls.length,12,JSON.stringify({errors:x.errors.slice(-5),notices:nextDesk.notices}));
     assert.deepEqual(milestones(),[2,32,32,3]);
     for(const file of await x.saved()){
       assert.deepEqual(coords(file),[2,32,32,3]);checkCloseouts(file.GM,[[2,30,31],[3,31,32]]);
     }
   }else{
     assert.equal(JSON.stringify(closeouts(c.GM)),initialNotes);
     assert.deepEqual([primary,mirror],before,'no partial paired commit after stale evidence or invalid historian');
     assert(Array.from(desk.notices).some(([k,v])=>k==='kernel:toast'&&/未提交.*已还原/.test(v.text)));
   }
 }
 assert.equal(monthly,1);assert.equal(ordinary,1);
 assert.deepEqual(start,[2,30,30,1]);
 console.log('PASS same-month configured NewUI original clock and fixed transport',mode);
}
async function configuredLateClock(mode){
 const compressed=mode.endsWith('-gzip'),books=pages({archiveDigest:true,compression:compressed});
 const A=await replay(0,true,'','',{books,name:'A'}),B=await replay(0,true,'','',{books,name:'B'});
 let monthly=0;
 for(const tab of [A,B]){
   const {c,g}=tab.x;
   c.load('tm-timeline.js');c.load('tm-clock.js');
   delete g._tmTurnTiming;g._npcActionState.politicalPending=[];g.culturalWorks=[];
   c.getCurrentGameDay=()=>c.TM.SimTime.now(c.GM);
   c.calcDateFromTurn=()=>({year:10,month:1,day:1});c.getTSText=()=>'建元';
   c._runPreSubmitPartyClassCalibration=async()=>{};
   // This fixture drives exactly the original foreground pair. The legacy
   // optional memory autosave is separately covered and must not consume its fake timers.
   c._awaitPostTurnJobsForSave=async()=>({stale:true});
   c._endTurn_updateSystems=async(_a,_b,opts)=>{
     assert.equal(opts?.clockMonthly,true);
     const T=c.TM.SimTime,span=T.read(c.GM).pending;
     monthly++;c.GM.turn++;assert(T.commit(c.GM,span).ok);return {};
   };
   c._endTurn_aiInfer=async(_a,_b,_c,_d,ctx)=>{
     ctx.results.sc1={shizhengji:'普通日窗固定答复',events:[]};
     return {shizhengji:'普通日窗固定答复',zhengwen:'原月先行封存',timeRatio:0};
   };
 }
 const {c,g,db}=A.x,disk=books.backings.get('tianming_db'),reconcile=c.TM.Endturn.SaveReconcile;
 const K=c.TM.Clock,now=()=>c.TM.SimTime.now(c.GM);
 g.turn=1;c.TM.SimTime.ensure(g);K.enable(g,{resetCycle:true});
 if(compressed)g.fixtureLargePlain='测试存档体积，不是原玩家资料。'.repeat(15000);
 for(let i=0;i<30;i++)assert((await K.stepDay(g)).ok);
 await A.desk.normalAdvance();
 const state=async(tab)=> (await tab.x.saved()).map(x=>[x.GM.turn,x.GM._tmTime.currentDay,x.GM.clock.lastInferenceDay,x.GM.clock.inferenceSeq]);
 const atDay=n=>Array.from({length:2},()=>[2,n,n,n-29]);
 assert.deepEqual(await state(A),atDay(30));
 const beforeToken=c.SaveManager.configuredPhysicalParent(g).token;
 assert((await K.stepDay(g)).ok);
 A.x.chooseJudge(configuredDayJudge(c,30,31));
 const readSuccesses=()=>A.desk.notices.filter(([k,v])=>k==='game:changed'&&v.what==='configured-clock').length;
 const scan=disk.transactions.length;
 disk.options.holdWrites=true;disk.options.abortThrows=true;
 const running=A.begin();
 async function until(get,debug){
   for(let i=0;i<350;i++){
     const out=get();if(out)return out;
     await new Promise(r=>setTimeout(r,8));
   }
   assert.fail(debug+': '+JSON.stringify({state:reconcile.status(),errors:A.x.errors.slice(-5)}));
 }
 let pre=await until(()=>disk.transactions.slice(scan).find(t=>t.staged.some(r=>r.key==='pre_endturn')),'native pre checkpoint unavailable');
 pre.complete();
 const finish=await until(()=>disk.transactions.slice(scan).find(t=>t.staged.some(r=>r.key==='slot_0')),'native paired write unavailable');
 assert.equal(db.fire(60000),1);
 assert.equal(db.fire(5000),1);
 await running;
 assert.equal(reconcile.status().state,'awaiting-terminal-event',JSON.stringify({
   errors:A.x.errors.slice(-8),status:db.api.writeStatus(),events:A.x.events.slice(-10),
   slots:finish.staged.map(row=>[row.key,row.value?._compressed]),abortCount:finish.abortCalls
 }));
 assert.equal(readSuccesses(),0);
 assert.equal(await db.api.readConfiguredClockAfterLateCommit(db.api.writeStatus().id),null);
 assert.equal(await c.SaveManager.saveToSlot(0,'不得提前宣布的原卷'),false);
 disk.options.holdWrites=false;disk.options.abortThrows=false;
 if(mode==='abort'){
   finish.abort();
   await until(()=>reconcile.status().state==='aborted','confirmed native daily abort never resolved');
   assert.equal(reconcile.archiveWritesBlocked(),false);
   assert.deepEqual(await state(A),atDay(30));
   assert.equal(now(),31);assert.equal(c.GM.clock.inferenceSeq,1);assert.equal(readSuccesses(),0);
   A.x.chooseJudge(configuredDayJudge(c,30,31));await A.begin();
   assert.deepEqual(await state(A),atDay(31));
 }else{
   const own=mode.startsWith('own');
   let release,entered;
   const gate=new Promise(r=>release=r),start=new Promise(r=>entered=r);
   const real=db.api.readConfiguredClockAfterLateCommit,decodeRace=mode==='decode-race-gzip';
   const codec=db.c.SaveCompression,decode=codec.decompress;
   if(decodeRace){
     let untouched=true;
     codec.decompress=async function(data){
       if(untouched){untouched=false;entered();await gate;}
       return decode.call(this,data);
     };
   }else if(!own&&real)db.api.readConfiguredClockAfterLateCommit=async function(...args){entered();await gate;return real.apply(this,args);};
   else if(!own){
     const load=db.api.load;
     db.api.load=async function(key){if(key==='slot_0'||key==='autosave'){entered();await gate;}return load.apply(this,arguments);};
   }
   finish.complete();
   if(compressed)for(const id of ['slot_0','autosave']){
     const raw=disk.rows('saves').get(id);
     assert.equal(raw._compressed,true);
     assert.deepEqual([...new Uint8Array(await raw.gameState.slice(0,2).arrayBuffer())],[0x1f,0x8b]);
   }
   if(own){
     await until(()=>reconcile.status().state==='committed','exact late completion never resolved');
     assert.deepEqual(await state(A),atDay(31));
     assert.equal(readSuccesses(),1);
     assert.notEqual(c.SaveManager.configuredPhysicalParent(g)?.token,beforeToken,'late native commit must issue this daily pair as the next exact predecessor');
     assert((await K.stepDay(g)).ok);
     A.x.chooseJudge(configuredDayJudge(c,31,32));await A.begin();
     assert.deepEqual(await state(A),atDay(32));
   }else{
     await start;
     await B.reopen();
     const b=B.x.c;
     if(mode==='equal-rewrite'){
       const raw=await B.x.db.api.load('slot_0');
       assert(await B.x.db.api.saveManyAtomic(['slot_0','autosave'].map(id=>({
         id,gameState:raw.gameState,meta:{type:'auto',turn:raw.turn,campaignId:raw.campaignId,timelineId:raw.timelineId}
       }))));
     }else{
       assert((await b.TM.Clock.stepDay(b.GM)).ok);
       if(mode==='ordinary-next')await B.desk.normalAdvance();
       else{
         B.x.chooseJudge(configuredDayJudge(b,31,32));await B.begin();
       }
       assert.deepEqual(await state(B),atDay(32));
     }
     const latest=await B.x.saved(),stored=await B.x.db.api.load('pre_endturn');
     const flushCount=A.x.events.filter(e=>e.startsWith('flush:')).length;
     release();
     const resolves=mode.startsWith('successor')||decodeRace;
     await until(()=>['superseded','verification-required','committed'].includes(reconcile.status().state),'exact supersession check never returned');
     if(decodeRace){
       codec.decompress=decode;
       assert.equal(reconcile.status().state,'verification-required','decoded original cannot win after the raw latest pair changes');
       const checked=await reconcile.check();
       assert.equal(checked.state,'superseded','a fresh native pair read may validate the successor');
     }
     assert.equal(reconcile.status().state,resolves?'superseded':'verification-required');
     assert.equal(readSuccesses(),0,'never present the old daily window as a new completed action');
     assert.equal(A.x.events.filter(e=>e.startsWith('flush:')).length,flushCount);
     assert.equal(await c.SaveManager.saveToSlot(0,'旧卷不能覆写'),false);
     assert.deepEqual(await B.x.saved(),latest);
     assert.deepEqual(await B.x.db.api.load('pre_endturn'),stored);
     db.api.readConfiguredClockAfterLateCommit=real;
     if(resolves){
       assert.equal(reconcile.archiveWritesBlocked(),true);
       await assert.rejects(uiLoader(c).load('slot:1'),/尚未提交|只可/);
       const later=async(from,native)=>{
         assert((await b.TM.Clock.stepDay(b.GM)).ok);
         if(native){B.x.chooseJudge(configuredDayJudge(b,from,from+1));await B.begin();}
         else await B.desk.normalAdvance();
         assert.deepEqual(await state(B),atDay(from+1));
       };
       const sent=A.calls.length;
       if(mode==='successor-next-reopened')await B.reopen();
       if(mode.startsWith('successor-next')||mode==='successor-later-gap'||mode==='successor-later-ordinary')
         await later(32,mode!=='successor-later-ordinary');
       if(mode==='successor-later-gap')await later(33,true);
       if(mode==='successor-later-gap'||mode==='successor-later-ordinary'){
         const oldWorld=c.GM,latest=await state(B),toast=c.toast,messages=[];
         c.toast=(...args)=>{messages.push(String(args[0]));return toast?.(...args);};
         await assert.rejects(A.reopen(),/未能读入|原卷|核对|只可/);
         assert(messages.some(line=>/此窗仍只可核读.*在新窗口核对最新自动封存/.test(line)));
         assert.equal(c.GM,oldWorld);assert.equal(reconcile.archiveWritesBlocked(),true);
         assert.equal(await c.SaveManager.saveToSlot(0,'不能覆写来历不明的更新对'),false);
         assert.deepEqual(await state(B),latest);assert.equal(readSuccesses(),0);
         console.log('PASS later unproved or ordinary pair cannot clear the retired native day lock',mode);
         return;
       }
       if(mode==='successor-reload-race'){
         const oldWorld=c.GM;
         let enterHydration,finishHydration;
         const entered=new Promise(r=>enterHydration=r),release=new Promise(r=>finishHydration=r);
         const hydrate=c.ChronicleSystem.hydrateDurableRecords;
         c.ChronicleSystem.hydrateDurableRecords=async(...args)=>{
           if(hydrate)await hydrate(...args);
           enterHydration();await release;
         };
         let activeHydration=false, loadSettled=false;
         entered.then(()=>{activeHydration=true;});
         const pending=A.reopen().then(v=>({v}),e=>({e})).finally(()=>{loadSettled=true;});
         await until(()=>activeHydration||loadSettled,'the latest-day test did not reach real hydration');
         assert(activeHydration&&!loadSettled,'cannot test the final save comparison without reaching hydration');
         try{
           assert.equal(reconcile.archiveWritesBlocked(),true);
           assert.equal(await c.SaveManager.saveToSlot(0,'旧窗展卷时仍不可写'),false);
           await later(32,true);
         }finally{finishHydration();}
         assert((await pending).e);
         c.ChronicleSystem.hydrateDurableRecords=hydrate;
         assert.equal(c.GM,oldWorld);assert.equal(reconcile.archiveWritesBlocked(),true);
         assert.deepEqual(await state(B),atDay(33));
       }
       const current=(mode.startsWith('successor-next')||mode==='successor-reload-race')?33:32;
       await A.reopen();
       assert.equal(reconcile.archiveWritesBlocked(),false);
       assert.equal(now(),current);assert.equal(readSuccesses(),0);assert.equal(A.calls.length,sent);
       assert((await K.stepDay(c.GM)).ok);
       A.x.chooseJudge(configuredDayJudge(c,current,current+1));await A.begin();
       assert.deepEqual(await state(A),atDay(current+1));
     }else{
       assert.equal(db.api.writeStatus().blocked,true,'unrelated pair must not clear the actual write barrier');
       await assert.rejects(uiLoader(c).load('slot:0'),/尚未提交/);
     }
   }
 }
 if(compressed)assert.equal((await B.x.db.api.load('slot_0'))?.gameState.GM.fixtureLargePlain?.length,g.fixtureLargePlain.length);
 assert.equal(monthly,1);
 console.log('PASS native configured day late terminal result and exact physical recovery',mode);
}
async function clockTransaction(mode){
 const x=await world(),{c,g,db}=x;
 c.load('tm-sim-time.js');c.load('tm-timeline.js');c.load('tm-clock.js');
 c.getCurrentGameDay=()=>c.TM.SimTime.now(c.GM);
 c.calcDateFromTurn=()=>({year:10,month:1,day:1});c.getTSText=()=>'建元';
 c._runPreSubmitPartyClassCalibration=async()=>{};
 g.culturalWorks=[];g._tmTurnTiming='daily';
 // Make an actual native opening at day 0 so crossing day 30 invokes the slot's real monthly owner.
 const T=c.TM.SimTime,K=c.TM.Clock;
 g.turn=1;T.ensure(g);K.enable(g,{resetCycle:true});
 let monthly=0,ordinarySystems=0,request=0;
 c._endTurn_updateSystems=async(_ratio,_narrative,option)=>{
   if(option?.clockMonthly){
     monthly++;const interval=T.read(g).pending;
     g.turn++;assert(T.commit(g,interval).ok);
     return {};
   }
   ordinarySystems++;return {};
 };
 for(let i=0;i<30;i++)assert((await K.stepDay(g)).ok);
 assert.deepEqual([g.turn,T.now(g),g.clock.monthlySeq,g.clock.inferenceSeq,g.clock.lastInferenceDay,monthly],[2,30,1,0,0,1]);
 const originals=await x.saved();
 if(mode==='at-write'){
   const save=db.api.saveManyAtomic;
   db.api.saveManyAtomic=function(entries,options){
     // Enter the real IDB transaction with canonical payload already formed.
     // The still-active original clock has lost the day on which this inference ran.
     T.advanceDay(g,1);
     return save.call(this,entries,options);
   };
 }
 c._endTurn_aiInfer=async(_a,_b,_c,_d,ctx)=>{
   request++;
   const w=ctx.meta.clockWindow;
   assert.deepEqual([w.fromDay,w.toDay,w.elapsedDays,w.monthlySeq,w.inferenceSeq],[0,30,30,1,0]);
   if(mode==='at-answer')T.advanceDay(g,1);
   if(mode==='wrong-sequence')K.markInferenceDone(g);
   // Synthetic response, never an actual network provider.
   ctx.results.sc1={shizhengji:'按定值回报核本期',events:[]};
   return {shizhengji:'按定值回报核本期',zhengwen:'本期原历已得查核',timeRatio:0};
 };
 const desk=openNormalDesk(c);
 await desk.normalAdvance();
 assert.equal(request,1,JSON.stringify(x.errors.slice(-7)));
 assert.equal(ordinarySystems,0,'an inference cannot repeat the daily clock’s settlement');
 assert.equal(monthly,1);
 const [primary,mirror]=await x.saved();
 if(mode==='original'){
   assert.deepEqual([g.turn,T.now(g),g.clock.lastInferenceDay,g.clock.inferenceSeq],[2,30,30,1],JSON.stringify(x.errors.slice(-7)));
   for(const file of [primary,mirror]){
     assert.deepEqual([file.GM.turn,file.GM._tmTime.currentDay,file.GM.clock.monthlySeq,file.GM.clock.lastInferenceDay,file.GM.clock.inferenceSeq],[2,30,1,30,1]);
   }
   assert.equal(desk.notices.filter(([topic])=>topic==='game:advanced').length,1);
   const originalSource=c.SaveManager.configuredPhysicalParent(g);
   assert(originalSource?.token,'normal NewUI clock commit must retain its exact physical predecessor');
   assert.equal(originalSource.timeline,g._timelineId);
   c.localStorage.setItem('tm_api',JSON.stringify(c.P.ai));
   restoreFixture(c);c.renderGameState=()=>{};const el=c._$;c._$=id=>({...el(id),value:''});
   assert.equal(await uiLoader(c).load('slot:0'),true,x.errors.slice(-7).join('\n'));
   const reopened=c.GM;
   assert.deepEqual([reopened.turn,T.now(reopened),reopened.clock.lastInferenceDay,reopened.clock.inferenceSeq],[2,30,30,1]);
   assert((await K.stepDay(reopened)).ok);
   c._endTurn_aiInfer=async(_a,_b,_c,_d,ctx)=>{
     const w=ctx.meta.clockWindow;
     assert.deepEqual([w.fromDay,w.toDay,w.elapsedDays,w.monthlySeq,w.inferenceSeq],[30,31,1,1,1]);
     ctx.results.sc1={shizhengji:'按定值回报续核',events:[]};
     return {shizhengji:'按定值回报续核',zhengwen:'一期内续核下一日',timeRatio:0};
   };
   await desk.normalAdvance();
   for(const file of await x.saved())
     assert.deepEqual([file.GM.turn,file.GM._tmTime.currentDay,file.GM.clock.monthlySeq,file.GM.clock.lastInferenceDay,file.GM.clock.inferenceSeq],[2,31,1,31,2]);
   assert.deepEqual([monthly,ordinarySystems],[1,0]);
   const ownChild=c.SaveManager.configuredPhysicalParent(reopened);
   assert(ownChild?.token);assert.equal(ownChild.timeline,reopened._timelineId);
   assert.notEqual(ownChild.timeline,reopened._parentTimelineId,'same-month native write must pivot from loaded parent to actual committed child');
 }else{
   assert.deepEqual(await x.saved(),originals,'window drift never replaces either canonical slot');
   assert.deepEqual([g.turn,T.now(g),g.clock.lastInferenceDay,g.clock.inferenceSeq],[2,30,0,0]);
   assert(!desk.notices.some(([topic])=>topic==='game:advanced'));
   assert.match(g._lastEndTurnRollback.reason,/日钟|窗口|存档|封存/);
 }
 console.log('PASS actual ordinary daily inference transaction stayed bound to native monthly clock',mode);
}
async function relayCannotLandPartial(){
  const x=await world(),{c,R}=x;
  let partial=null,afterPartial=null;
  const response=json=>new Response(JSON.stringify(json),{status:200,headers:{'content-type':'application/json'}});
  const proper=r=>response({choices:[{finish_reason:r.assistant.toolCalls.length?'tool_calls':'stop',message:{
    role:'assistant',content:r.text,tool_calls:r.assistant.toolCalls.map(t=>({id:t.id,type:'function',
      function:{name:t.name,arguments:JSON.stringify(t.input)}}))}}]});
  const mockFetch=async(_url,sent)=>{
    const body=JSON.parse(sent.body),msgs=body.messages.filter(i=>i.role!=='system'),m=msgs.at(-1);
    if(partial&&!afterPartial){
      afterPartial=balances(c);
      if(afterPartial[0]===100)return proper(partial);
      // The old parser has already run the unwanted candidate. Let its deck
      // finish normally so the test reports the unexpected effect, not a timeout.
    }
    // The real encoder can append a user note after the last tool result
    // (e.g. a truncation or stalled case). Reconstruct the actual receipt
    // by tool_call_id, not by assuming the optional note is a response.
    const result=msgs.findLast(row=>row.role==='tool');
    const owner=result&&msgs.findLast(row=>row.role==='assistant'&&row.tool_calls?.some(t=>t.id===result.tool_call_id));
    const ask=owner?.tool_calls.find(t=>t.id===result.tool_call_id);
    const messages=[{role:'user',text:msgs[0].content}];
    if(ask)messages.push({role:'tool',results:[{name:ask.function.name,content:result.content,isError:false}]});
    else if(msgs.length!==1)messages.push({role:'user',text:m.content});
    const r=await x.current().judge({messages,tools:body.tools||[],system:body.messages[0]?.content},
      {id:body.tools?.length?'referee-turn':'referee-chronicle'});
    const candidate=r.assistant.toolCalls.find(t=>t.name==='transferPublic');
    if(candidate&&!partial){
      partial=r;
      return response({content:[{type:'tool_use',name:candidate.name,id:candidate.id,input:candidate.input}],
        stop_reason:'max_tokens',usage:{input_tokens:31,output_tokens:5}});
    }
    return proper(r);
  };
  Object.assign(c,{TextDecoder,TextEncoder,URL,Headers,Response,performance,fetch:mockFetch,_tmAIFetch:mockFetch});
  Object.assign(c.P.ai,{url:'https://offline.invalid/v1',model:'fixture'});
  for(const f of ['tm-ai-request-options','tm-ai-infra-json','tm-ai-infra-retry','tm-ai-infra','tm-ai-infra-conversation','tm-endturn-reliability']) c.load(f+'.js');
  c.calcDateFromTurn=()=>({year:10,month:1,day:1});c.getTSText=()=>"T3";
  const result=await R.Turn.start();
  assert(partial&&afterPartial,'both the partial packet and next live query must occur');
  assert.deepEqual(afterPartial,[100,70,80],'the partial native action never landed before the replacement reply');
  assert.equal(result.state,'committed',x.errors.join('\n'));
  assert.deepEqual(balances(c),[40,130,80]);
  const saved=await x.saved();
  for(const st of saved){
    assert.equal(st.GM.turn,x.initial+1);
    assert.equal(st.GM._npcActionState.politicalPending.filter(o=>o.sourceId===x.source&&o.status==='completed').length,1);
    assert.equal(st.GM._publicTreasuryTransfers.filter(o=>o.id===x.source+':0:execute').length,1);
  }
  console.log('PASS native referee transport kept stopped candidate out and committed only the later valid instruction');
}
async function compat(){
  const {c}=await world();
  let allow=true,calls=0;
  const guard=()=>{if(!allow)throw Object.assign(Error('expired visibility'),{code:'AI_STALE_WORLD'});};
  Object.assign(c,{URL,Headers,Response,location:new URL('https://app.test/'),fetch:async()=>{
    calls++;allow=false;throw TypeError('Failed to fetch');
  }});
  c.load('tm-ai-infra-retry.js');
  c._tmIsWebBrowserContext=()=>true;
  c._tmGetWebCorsProxyUrl=()=>'https://relay.test/gateway';
  c._tmAiLikelyWebCors=()=>true;
  await assert.rejects(c._tmFetchWebWithCorsRelay('https://model.test/v1',{method:'POST',body:'{}',_beforeWire:guard}),/expired visibility/);
  assert.equal(calls,1,'do not relay stale material after a failed direct attempt');
  allow=true;calls=0;
  c._tmAINativePlatform=()=>true;
  c.Capacitor={Plugins:{CapacitorHttp:{request:async()=>{calls++;return{status:200,data:'{}'};}}}};
  const pending=c._tmAIFetch('https://model.test/v1',{method:'POST',body:'{}',_beforeWire:guard});
  allow=false;
  await assert.rejects(pending,/expired visibility/);
  assert.equal(calls,0,'recheck at the scheduled native bridge dispatch');
  console.log('PASS before-wire compatibility paths');
}
if(require.main===module)(async()=>{if(process.argv.includes('--configured-clock-late')){for(const mode of process.argv.slice(3).length?process.argv.slice(3):['own','own-gzip','successor','successor-gzip','decode-race-gzip','abort','equal-rewrite','ordinary-next','successor-next','successor-next-gzip','successor-next-reopened','successor-later-gap','successor-later-ordinary','successor-reload-race'])await configuredLateClock(mode);return;}if(process.argv.includes('--configured-clock-day')){for(const mode of process.argv.slice(3).length?process.argv.slice(3):['original','zero-window','no-predecessor','moves-after-offer','pending-review','march','private-order','invalid-history','late-review','late-date'])await replay(0,true,'','clock-day-'+mode);return;}if(process.argv.includes('--configured-previous-recall')){for(const mode of process.argv.slice(3).length?process.argv.slice(3):['original','pre-private','pre-invalid-proof','pre-foreign','pre-ambiguous','wire','settlement','write','pre-annal-access','pre-annal-acl','pre-annal-denial','pre-reopened-restricted','wire-annal','write-annal'])await replay(0,true,'','recall-'+mode);return;}if(process.argv.includes('--ordinary-clock-window')){for(const mode of process.argv.slice(3).length?process.argv.slice(3):['original','at-answer','at-write','wrong-sequence'])await clockTransaction(mode);return;}if(process.argv.includes('--configured-project')){for(const mode of process.argv.slice(3).length?process.argv.slice(3):['public','hidden','late','audit-denied','legacy-confidential','known-confidential','unmarked','explicit-denial','aliased-denial','audience-denial','unknown-scope','restricted-recipients','unverified-marker','confidential-place','public-with-legacy-false','late-confidential-place'])await replay(0,true,'','public-project-'+mode);return;}if(process.argv.includes('--configured-one-rejection')){for(const mode of process.argv.slice(3).length?process.argv.slice(3):['original','explicit-public','changed','public-after-offer','late-public-off','late-receipt','late-status','remote','forged','private','approved','two','reopened','public-off','legacy-secret','screened','closed-visibility','unknown-visibility','restricted-access','contradictory-audience','limited-list','sealed-category','unknown-public','restricted-receipt','wrong-from-id','wrong-sender-alias','wrong-presenter-id','wrong-author-id','wrong-paper-actor','wrong-recipient-alias','wrong-receiver-id','wrong-paper-target','wrong-recipient-name','wrong-receipt-sender','wrong-receipt-receiver','matching-route','matching-signed-recipient','wrong-signed-recipient','missing-route','missing-root-receipt','route-after-offer','late-receiver','late-receipt-identity','wrong-paper-org','wrong-paper-faction','wrong-faction-name','wrong-receiver-faction','wrong-receipt-org','wrong-current-sender-side','wrong-signed-org','wrong-signed-target-org','matching-org','missing-org','org-after-offer','late-org'])await replay(0,true,'','one-rejection-'+mode);return;}if(process.argv.includes('--configured-meeting')||process.argv.includes('--ordinary-meeting')){await replay(0,true,'','actual-meeting');return;}if(process.argv.includes('--configured-ending')){for(const mode of process.argv.slice(3).length?process.argv.slice(3):['original','stale'])await replay(0,true,'','ending-'+mode);return;}if(process.argv.includes('--configured-packet-authority')){for(const mode of process.argv.slice(3).length?process.argv.slice(3):['web','native','relay'])await replay(0,true,mode==='relay'?'trusted':'','ownership-'+mode);return;}if(process.argv.includes('--configured-post')){for(const mode of process.argv.slice(3).length?process.argv.slice(3):['local','late','ambiguous'])await replay(0,true,'','post-'+mode);return;}if(process.argv.includes('--configured-memorial-rulings')){for(const mode of process.argv.slice(3).length?process.argv.slice(3):['signed','legacy','after-offer','hold','future','late-seal','late-source'])await replay(0,true,'','ruling-'+mode);return;}if(process.argv.includes('--configured-memorials')){for(const mode of process.argv.slice(3).length?process.argv.slice(3):['refresh','late'])await replay(0,true,'','memorial-'+mode);return;}if(process.argv.includes('--configured-annal-contract')){for(const mode of ['annal-duplicate-order','annal-duplicate-style','annal-corrected','annal-late-source','annal-unfinished','annal-valid'])await replay(0,true,'',mode);return;}if(process.argv.includes('--configured-terminal-http')){for(const code of [401,403,402,404,503])await replay(0,true,'','provider-'+code);return;}if(process.argv.includes('--configured-song-original')||process.argv.includes('--configured-song-negatives')||process.argv.includes('--configured-song-skip')){await configuredSongOriginal();return;}if(process.argv.includes('--configured-superseded-reopen')){await configuredSupersededReopen();return;}if(process.argv.includes('--configured-stale-readonly')){await sharedConfiguredArchive(true);await configuredLateArchiveAbort();return;}if(process.argv.includes('--configured-archive-source')){await configuredArchiveSource();return;}if(process.argv.includes('--configured-shared-archive')){await sharedConfiguredArchive();return;}if(process.argv.includes('--configured-supplements-late')){await replay(0,true,'','supplements-late');return;}if(process.argv.includes('--configured-supplements')){await replay(0,true,'','supplements-ok');await replay(0,true,'','supplements-failed');await replay(0,true,'','supplements-inflight');await replay(0,true,'','supplements-late');return;}if(process.argv.includes('--omitted-order')){await replay(0,true,'','omitted');return;}if(process.argv.includes('--configured-orders')){for(const m of ['unsupported','stale-order','approved','hidden','omitted'])await replay(0,true,'',m);return;}if(process.argv.includes('--configured-archive-gzip')){for(const variant of ['gzip-race','gzip-single-race','gzip-stable','gzip-legacy'])await replay(0,true,'','archive-race-'+variant);return;}if(process.argv.includes('--configured-archive-race')){for(const variant of ['foreign-timeline','foreign-campaign','mirror','both','stable'])await replay(0,true,'','archive-race-'+variant);return;}if(process.argv.includes('--configured-archive')){await replay(0,true,'','archive');return;}if(process.argv.includes('--civic-only')){for(const m of ['approved','rejected','hidden','changed'])await replay(0,true,'',m);return;}if(process.argv.includes('--budget-only')){for(const n of [7,8])await replay(n,true);return;}if(process.argv.includes('--setup-only')){await replay(0,true,'setup');return;}if(process.argv.includes('--relay-only')){for(const mode of ['absent','trusted','direct','partial'])await replay(0,true,mode);return;}if(process.argv.includes('--configured-only')){for(const t of [2,3,4,5,6])await replay(t,true);return;}if(!process.argv.includes('--partial-only')){for(const t of [2,10,0])await replay(t);await compat();}await relayCannotLandPartial();})().catch(e=>{console.error(e.stack);process.exitCode=1;});

module.exports={openNormalDesk,configuredDayJudge};
