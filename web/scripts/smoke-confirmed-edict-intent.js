// Exact publication path in a local VM. No provider or network.
'use strict';
const A=require('node:assert/strict'),{boot,plain}=require('./lib-referee-stub');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const src=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8');
const load=(c,f)=>vm.runInContext(src(f),c,{filename:f});

function setup(){
  const g={running:true,turn:7,_campaignId:'campaign',_timelineId:'timeline',edicts:[],qijuHistory:[]};
  const actor={id:'lord',name:'李甲',isPlayer:true,alive:true,location:'京师',factionId:'home'};
  const local={id:'official',name:'钱乙',isPlayer:false,alive:true,location:'外州',factionId:'home'};
  const fac={id:'home',name:'本方',leader:'李甲',leaderId:actor.id};
  const all=[actor,local];
  g.chars=all;g.playerCharacterId=actor.id;
  g.mapData={regions:[{id:'home-cell'},{id:'remote-cell'}]};
  g.playerInfo={characterId:actor.id,characterName:actor.name,leaderIsPlayer:true,
    playerRole:'君主',factionId:fac.id,factionLeader:actor.name};
  const p={playerInfo:{...g.playerInfo},keju:{enabled:true,quotaPerExam:350}};
  const text={value:''};
  const c=boot(null,{globals:{GM:g,P:p,getTSText:()=>'初三',toast(){},$$(id){return id==='edict-polished-text'?text:null;},
    document:{getElementById:id=>id==='edict-polished-text'?text:null},fetch(){throw Error('unexpected network');},
    TMMapLocations:{placeRegionIds(loc){return [loc==='京师'?'home-cell':'remote-cell'];}}},
    after:['tm-edict-confirmed-intent.js','tm-hongyan-edict-ui.js']});
  c.TM.Player={getOriginalPlayerId:()=>actor.id,getCharacter:()=>actor};
  c.TM.Referee.Writes={localLedgerOwner:()=>fac,
    find(_kind,key){return {it:all.find(p=>p.id===key||p.name===key)}},mapAuthority:()=>true};
  load(c,'tm-edict-origin.js');
  c.TM.Seat={namedPlayerAuthority:()=>c.GM.playerCharacterId===actor.id&&!actor.deposed?{a:actor,f:fac,ruler:true}:null};
  c.TM.Qiju={recordEntry(row){c.GM.qijuHistory.push(row);}};
  c._edictEl=id=>id==='edict-polished-text'?text:null;
  const api=c.TM.EdictConfirmedIntent;
  function publish(body,choice,mode='replace'){
    text.value=body;
    const token=choice&&api.prepare(api.open(c.GM).ticket,choice,body);
    if(choice)A.ok(token);
    return c._applyPolishedEdict(mode,token);
  }
  return {c,g,p,actor,local,text,api,publish};
}
{
  const x=setup(), body='诏准下科取士名额由350人调至370人。';
  const plainEdict=x.publish(body);
  A.equal(plainEdict.status,'promulgated');A.equal(plainEdict._examPlacesOrigin,undefined);
  A.equal(x.g.qijuHistory[0]._edictRef,plainEdict.id);
  const explicit=x.publish('下科或宜增额，详见御定之数！',{kind:'quota',to:370});
  A.equal(explicit._examPlacesOrigin.to,370);A.equal(x.p.keju.quotaPerExam,350);
  A.equal(plainEdict.status,'draft');A.equal(x.g.qijuHistory[1]._edictRef,explicit.id);
  const stored=plain(x.g);x.c.GM=stored;
  const reopened=stored.edicts.at(-1);
  A.equal(x.api.read(stored,reopened).from,350);A.equal(x.api.read(stored,reopened).to,370);
  for(const [k,v] of [['id','edict-7-101-2'],['text','另拟正文'],['polishVersion',1],['turn',8]]){
    A.equal(x.api.read(stored,{...reopened,[k]:v}),null,k);
  }
  stored._timelineId='copy';A.equal(x.api.read(stored,reopened),null);
}
{
  const x=setup(), free=x.publish('令钱乙核查乡学账册。');
  A.equal(free._governanceOrigin,undefined);
  const explicit=x.publish('命远方主管详核学籍！',{kind:'dispatch',toId:x.local.id});
  A.equal(explicit._governanceOrigin.toId,x.local.id);A.equal(explicit._confirmedEdictIntent.action.region,'remote-cell');
  const y=x.c.TM.EdictOrigin;
  A.ok(y.originalDeclaration(x.g,explicit));
  x.local.location='京师';A.equal(y.originalDeclaration(x.g,explicit),null);
}
{
  const x=setup(), api=x.api, body='改定取士。', unknown={kind:'quota',to:40};
  const r=api.open(x.g);A.equal(api.prepare(r.ticket,unknown,body),null);
  const token=api.prepare(r.ticket,{kind:'quota',to:370},body);A.ok(token);
  x.text.value='另拟正文。';A.equal(x.c._applyPolishedEdict('replace',token),false);
  A.equal(x.g.edicts.length,0);A.equal(x.g.qijuHistory.length,0);
  x.text.value=body;A.equal(x.c._applyPolishedEdict('replace',token),false);A.equal(x.g.edicts.length,0);
  let current=api.open(x.g);x.c._tmLoadGen=1;A.equal(api.prepare(current.ticket,{kind:'quota',to:370},body),null);
  current=api.open(x.g);api.retire(current.ticket);A.equal(api.prepare(current.ticket,{kind:'quota',to:370},body),null);
  current=api.open(x.g);x.actor.deposed=true;A.equal(api.prepare(current.ticket,{kind:'quota',to:370},body),null);
  A.equal(api.open(x.g),null);
  A.equal(x.publish(body).status,'promulgated');A.equal(x.g.edicts.at(-1)._examPlacesOrigin,undefined);
}
{
  const x=setup();
  const enact=x.publish('以乡教为常制！',{kind:'enact',name:'崇文兴学'});
  A.equal(enact._governanceOrigin.kind,'enact');
  const look=x.api.open(x.g);
  A.equal(x.api.prepare(look.ticket,{kind:'enact',name:'文教一概兴复'},'只写正文'),null);
  A.equal(x.g.customPolicies,undefined,'颁行只留据，未替原写主立策');
  A.equal(x.publish('手稿不盖原意。',null,'keep')._confirmedEdictIntent,undefined);
}
console.log('PASS 明确原意、原诏版本/原席/地证与真实颁行入口；自由稿和手稿无新增原凭');

// Real end-turn input and policy writers: category drafts coexist without
// changing source text, accidentally reviving the prose writer or duplicating.
for (const conflict of [false,true]) {
  const x=setup(), {c,g}=x, pair=['edict-pol','edict-mil','edict-dip','edict-eco','edict-oth'];
  const rows={}, events=[];
  for (const name of pair) rows[name]={value:''};
  let id=0;
  Object.assign(c,{_$:key=>rows[key], uid:()=> 'test-'+ ++id, getCurrentGameDay:()=>180,
    _isSameLocation:(a,b)=>a===b, recordPlayerDecision(){},addEB:(...args)=>events.push(args),
    resetTurnChanges(){},generateChancellorSuggestions:()=>[],_dbg(){},clamp:n=>n});
  Object.assign(g,{vars:{},memorials:[],facs:[],_capital:'京师',letters:[]});
  for (const f of ['tm-edict-outcomes.js','tm-endturn-edict.js','tm-endturn-prep.js']) load(c,f);
  const text='奉天承运皇帝，\n诏曰：以劝学为久远之计。'+'兴礼明教，庶几风俗醇厚。'.repeat(12)+'\n钦此。';
  const e=x.publish(text,{kind:'enact',name:'崇文兴学'});
  rows['edict-pol'].value='将「廉政」定为国策。将「崇文兴学」定为国策。将「边防」定为国策。';
  rows['edict-mil'].value='核阅营簿'; rows['edict-dip'].value='收阅使节信札';
  rows['edict-eco'].value='核对来年账册'; rows['edict-oth'].value=conflict?'废止国策「崇文兴学」。':text;
  const input=c._endTurn_collectInput();
  A.equal(input.edicts.decree,text);A.equal(input.edicts.other,rows['edict-oth'].value);
  A.deepEqual(plain(g.customPolicies.map(p=>p.name)),conflict?['廉政','边防']:['廉政','崇文兴学','边防']);
  if(conflict) A.ok(events.some(x=>x[0]==='国策'&&x[1].includes('请明示后再颁')));
  else {
    A.equal(g.customPolicies[1]._admission.edictId,e.id);
    A.equal(g.customPolicies[0]._admission,undefined);
    A.equal(g._edictTracker.filter(t=>t.content===text).length,1);
  }
  A.equal(events.filter(x=>x[0]==='国策'&&/颁布国策：崇文兴学/.test(x[1])).length,conflict?0:1);
}
// 裁判开着：点选的立策照样入册、照样留原号；别的栏里怎么写都不认，废不废由裁判读原文
{
  const x=setup(), {c,g}=x, rows={};
  for (const name of ['edict-pol','edict-mil','edict-dip','edict-eco','edict-oth']) rows[name]={value:''};
  let id=0;
  Object.assign(c,{_$:key=>rows[key], uid:()=> 'ref-'+ ++id, getCurrentGameDay:()=>180,
    _isSameLocation:(a,b)=>a===b, recordPlayerDecision(){},addEB(){},
    resetTurnChanges(){},generateChancellorSuggestions:()=>[],_dbg(){},clamp:n=>n});
  Object.assign(g,{vars:{},memorials:[],facs:[],_capital:'京师',letters:[]});
  for (const f of ['tm-endturn-mode-contract.js','tm-edict-outcomes.js','tm-endturn-edict.js','tm-endturn-prep.js']) load(c,f);
  c.TM.Endturn.ModeContract.selectedMode=()=>'referee';
  const e=x.publish('以劝学为久远之计。',{kind:'enact',name:'崇文兴学'});
  rows['edict-pol'].value='将「廉政」定为国策。废止国策「崇文兴学」。';
  c._endTurn_collectInput();
  A.deepEqual(plain((g.customPolicies||[]).map(p=>p.name)),['崇文兴学'],'裁判开着时点选的立策要入册');
  A.equal(g.customPolicies[0]._admission.edictId,e.id);
}
{
  const x=setup(), choice={kind:'quota',to:375};
  for (const body of ['制曰：\u0000取士。','<script>取士</script>','字'.repeat(4001)]) {
    const r=x.api.open(x.g);
    A.equal(x.api.prepare(r.ticket,choice,body),null);
  }
  const e=x.publish('门下：\n俾有司核名，今改下科取士之额。\n主者施行。',choice);
  A.equal(e._examPlacesOrigin.to,375);
}
console.log('PASS 五栏并填仍有原策原号；同文同名不重写；显式冲突仅留待明示；整篇多行诏书可附原意');

// Drive the actual classic publication button, including default and stale
// choices; the stand-in DOM only parses the three static controls we use.
{
  class Node {
    constructor(tag){this.tag=tag;this.children=[];this.value='';this.style={};this.classList={add(){},remove(){}};this.events={};}
    setAttribute(k,v){this[k]=v;}
    appendChild(n){this.children.push(n);}
    append(...nodes){this.children.push(...nodes);}
    before(n){this.inserted=n;}
    replaceChildren(){this.children=[];}
    addEventListener(k,fn){this.events[k]=fn;}
  }
  const x=setup(),{c,g,text}=x,panel=new Node('panel'), not=[];
  let publish,bar;
  Object.defineProperty(panel,'innerHTML',{set(html){
    publish=html.includes('data-edict-publish')?new Node('button'):null;
    bar=publish&&new Node('bar');
  }});
  panel.querySelector=key=>key==='#edict-polished-text'?text:key==='.ed-scroll-actions'?bar:publish;
  Object.assign(c,{escHtml:String,toast:m=>not.push(m),_edictEl:key=>key==='edict-polished'?panel:key==='edict-polished-text'?text:null});
  c.document.createElement=tag=>new Node(tag);
  const body='门下：\n今改下科名额。'+'国以文章敦厚风俗。'.repeat(12)+'\n主者施行。';
  function draw(){
    c._renderPolishedEdict(panel,body);
    text.value=body;
    const [summary,,choice,detail]=bar.inserted.children;
    A.equal(summary.textContent,'附原意（可不选）');
    const quota=()=>{choice.value='quota';choice.events.change();detail.children.at(-1).valueAsNumber=370;};
    return {quota,click:publish.events.click};
  }
  let ui=draw();ui.quota();ui.click();
  A.equal(g.edicts[0]._examPlacesOrigin.to,370);A.equal(g.edicts[0].text,body);
  ui=draw();ui.click();A.equal(g.edicts[1]._confirmedEdictIntent,undefined);
  ui=draw();ui.quota();c._tmLoadGen=1;ui.click();
  A.equal(g.edicts.length,2);A.match(not.at(-1),/请核对/);
  console.log('PASS 经典颁行按钮支持明确选择，默认只颁文字，过期选择可见拒绝');
}

// Real publication, read generation, renderer desktop save/import/read,
// classic pre-turn restore and IDB readers. Stub only the IPC/storage transport
// and unrelated rendering/hydration services.
async function continuation(){
  const x=setup(), {c,g}=x, seen=[];
  g._timelineId='tml_test_original';
  const e=x.publish('门下：\n改下科名额。\n主者施行。',{kind:'quota',to:365});
  const seed=plain({gameState:g,...c.P}), evidence=() => c.apiFixture.read(c.GM,c.GM.edicts.at(-1));
  c.apiFixture=x.api;
  let desktop=seed, automatic=seed, record, nextLoad, confirmDialog;
  const typedRecord=(data,type,id='slot_2')=>({id,type,turn:g.turn,gameState:plain(data)});
  const bridge={
    isDesktop:true, loadProject:async()=>({success:true,continuesOriginal:true,data:plain(desktop)}),
    loadAutoSave:async()=>({success:true,continuesOriginal:true,sessionToken:'session-fixture',data:plain(automatic)}),
    dialogImport:async()=>({success:true,continuesOriginal:true,data:{...plain(seed),continuesOriginal:true}}),
    saveProject:async(_name,data)=>{desktop=plain(data);return {success:true};}
  };
  const noop=()=>{}, node={style:{},classList:{add(){}}};
  Object.assign(c,{tianming:bridge, _$:()=>node, addEventListener:noop, setInterval:()=>0, generateMemorials:noop,
    enterGame:noop, _dbg:noop, renderGameState:noop, renderOfficeTree:noop, renderBiannian:noop, renderMemorials:noop,
    renderJishi:noop, findScenarioById:()=>null, toast:m=>seen.push(m), deepClone:plain,
    TM_SaveDB:{load:async()=>plain(record), isAvailable:()=>true}});
  c.document.addEventListener=noop;
  for (const f of ['tm-save-manager.js','tm-save-lifecycle.js']) load(c,f);
  Object.assign(c,{_ensureGMDefaults:noop,_ensurePDefaults:noop,_tmValidateLoadedWorld:noop,
    _tmRebindRuntimeWorld:noop, _recoverPendingTurnDataPublish:async()=>({ok:true}),
    _tmCulturalRestoreOptions:()=>({}), _tmRestoredCulturalWorks:target=>target.culturalWorks, _tmCaptureCommittedWorldSnapshotFromLive:noop,
    _tmFlushDeferredDesktopAutoSave:noop, _tmRotateDesktopAutoSaveSession:(_why,token)=>seen.push(token),
    _tmCaptureWorldLease:()=>({gmRef:c.GM,pRef:c.P,turn:c.GM.turn}),
    _tmWorldLeaseCurrent:lease=>lease.gmRef===c.GM&&lease.pRef===c.P,
    _tmStripAiKeyInPlace:v=>v,
    showLoading:noop, hideLoading:noop, closeSaveManager:noop, showScrollConfirm:options=>{confirmDialog=options;}});
  const realFullLoad=c.fullLoadGame;
  c.fullLoadGame=(...args)=>nextLoad=realFullLoad(...args);
  A.equal(await c.desktopLoadSave('本机卷'),true,seen.at(-1));
  A.equal(evidence()?.to,365); A.equal(c.GM._parentTimelineId,g._timelineId);
  A.equal(c.GM.edicts.at(-1)._confirmedEdictIntent.originTimeline,e._confirmedEdictIntent.originTimeline);
  A.equal(await c.desktopLoadAutoSave(),true); A.equal(evidence()?.to,365);
  A.ok(seen.includes('session-fixture'),'desktop autosave session is still routed');

  // Even a real local re-save of the untrusted imported world must not rebase
  // evidence from the discarded parent timeline into the new local authority.
  c.importSaveFile(); await Promise.resolve(); await nextLoad;
  A.equal(c.GM._timelineForkReason,'desktop-import'); A.equal(evidence(),null);
  c.P.meta={v:'test'};A.equal(await c.desktopDoSave('本机另存外卷'),true,seen.at(-1));
  A.equal(await c.desktopLoadSave('本机另存外卷'),true,seen.at(-1));
  A.equal(evidence(),null);
  automatic=plain(desktop);
  A.equal(await c.desktopLoadAutoSave(),true); A.equal(evidence(),null);

  const idb={GM:plain(g),P:plain(x.p),_preEndturn:{snapshotId:'pre-ok',turn:g.turn,commitState:'committed'}};
  for (const type of ['manual','imported']) {
    record=typedRecord(idb,type);
    A.equal(await c.SaveManager.loadFromSlot(2),true);
    A.equal(evidence()?.to,type==='manual'?365:undefined);
  }
  record={...typedRecord(idb,'pre_endturn','pre_endturn'),snapshotId:'pre-ok',commitState:'committed'};
  c.loadPreEndturnSnapshot(); await confirmDialog.onOk();
  A.equal(evidence()?.to,365);
  record={...record,snapshotId:'bad'};
  const before=c.GM;
  c.loadPreEndturnSnapshot(); await confirmDialog.onOk();
  A.equal(c.GM,before,'mismatched pre-turn envelope never changes world');
  record={...record,snapshotId:'pre-ok'};
  // Execute the new UI's real saves object against the same reader and lifecycle.
  const adapter=src('ui/adapter/game.js');
  const ast=require('acorn').parse(adapter,{ecmaVersion:'latest',sourceType:'module'});
  const saves=ast.body.flatMap(n=>n.declarations||[]).find(n=>n.id.name==='saves');
  Object.assign(c,{w:c,boot:async()=>true,rehearse:()=>null});
  vm.runInContext('this.saves = '+adapter.slice(saves.init.start,saves.init.end),c);
  A.equal(await c.saves.load('pre'),true); A.equal(evidence()?.to,365);

  // Exact startup crash path must validate the local marker as well as the
  // record and never revive evidence from an unrelated snapshot.
  const stubMarker=plain(record.gameState._preEndturn);
  c.localStorage.getItem=key=>key==='tm_pre_endturn_mark'?JSON.stringify(stubMarker):null;
  c.localStorage.removeItem=noop;
  c.GM.running=false; c.confirm=()=>true;
  c.setTimeout=(fn,ms)=>{if(ms===500)fn();return 1;};
  load(c,'tm-office-editor.js');
  await Promise.resolve(); await nextLoad;
  A.equal(c.GM._timelineForkReason,'startup-pre-endturn'); A.equal(evidence()?.to,365);
  console.log('PASS 桌面手动和自动档、新旧 UI 与启动崩溃恢复、本机槽位均续原凭；外卷导入后另存与自动档仍不获原凭');
}
continuation().catch(e=>{console.error(e);process.exitCode=1;});
