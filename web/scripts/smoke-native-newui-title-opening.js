'use strict';
// Actual NewUI opening, native selector and contract in one small ordinary game.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),esbuild=require('esbuild');
const {webcrypto}=require('node:crypto'), {parse}=require('acorn'), {fixture}=require('./fixtures/native-start-fixture.cjs');
const {fixture:storageFixture}=require('./lib-storage-read-deadlines');
const {functionSource,saveBuilder}=require('./lib-perf-round1');
const root=path.resolve(__dirname,'..'), noop=()=>{};
const nodes=n=>n&&typeof n==='object'?[n,...n.children.flatMap(nodes)]:[];
const text=n=>typeof n==='string'?n:(n?.textContent||'')+(n?.children||[]).map(text).join('');
function h(tag,p,...children){
 if(!p||typeof p!=='object'||p.tag||Array.isArray(p)){children.unshift(p);p={};}
 const classes=new Set(),events=new Map();
 const n={tag,props:p,tagName:tag.split('.')[0].toUpperCase(),style:{},dataset:{},children:[],className:'',textContent:'',value:p.value||'',
  classList:{add:x=>classes.add(x),remove:x=>classes.delete(x),contains:x=>classes.has(x),
   toggle(x,on){return (on===undefined?!classes.has(x):on)?classes.add(x):classes.delete(x);}},
  setAttribute(k,v){n[k]=v;},removeAttribute(k){delete n[k];},
  addEventListener(k,fn){(events.get(k)||events.set(k,[]).get(k)).push(fn);},
  trigger(k,e={preventDefault:noop}){return Promise.all((events.get(k)||[]).map(f=>f(e)));},
  focus:noop,select:noop,scrollIntoView:noop,showModal(){n.open=true;},close(){n.open=false;},remove(){n.parent?.children.splice(n.parent.children.indexOf(n),1);},
  append(...x){for(const v of x.flat(Infinity).filter(v=>v!=null&&v!==false)){if(typeof v==='object')v.parent=n;n.children.push(v);}},
  appendChild(x){n.append(x);return x;},
  replaceChildren(...x){n.children=[];n.append(...x);},
  contains(x){return nodes(n).includes(x);},
  querySelector(sel){return n.querySelectorAll(sel)[0]||null;},
  querySelectorAll(sel){return nodes(n).slice(1).filter(x=>sel[0]==='.'?x.tag.split('.').includes(sel.slice(1)):x.tag===sel||x.tag.startsWith(sel+'.'));}};
 n.append(...children);return n;
}
const pause=()=>new Promise(r=>setImmediate(r));
async function waitFor(f,label){const end=Date.now()+4000;do{const x=f();if(x)return x;await pause();}while(Date.now()<end);throw Error(label);}
function book(localCircle){
 const {scenario,map,bytes}=fixture(),catalogue=structuredClone(scenario);
 catalogue.nativeStart.rulesets.forEach(r=>Object.assign(r,{requiredCapabilities:['tm-native-world/1'],config:{privateTreasuryEnabled:false}}));
 catalogue.nativeStart.accounts.forEach(a=>Object.assign(a,{resource:'money',flowModel:{type:'none'}}));
 catalogue.military.initialTroops.forEach(a=>Object.assign(a,{monthlyMoneyPayPerSoldier:0,monthlyGrainPayPerSoldier:0,monthlyClothPayPerSoldier:0}));
 catalogue.officeRegistryByFaction.fb[0].positions[0].salaryPayments=[];
 catalogue.nativeStart.assets=[{assetId:catalogue.nativeStart.mapRef.assetId,encoding:'utf8',text:Buffer.from(bytes).toString('utf8')}];
 if(localCircle)catalogue.characters.push(
  {id:'near-local',name:'乙城邻人',factionId:'fb',alive:true,publicIdentity:true,location:'乙城',regionId:'rb',mapRegionId:'rb'},
  {id:'far-local',name:'甲城邻人',factionId:'fa',alive:true,publicIdentity:true,location:'甲城',regionId:'ra',mapRegionId:'ra'});
 assert.equal(map.cells.length,3);return catalogue;
}
let build;
async function harness(localCircle=false,clockArchive=false){
 const scenario=book(localCircle), domain=()=>{attempts++;throw Error('model/network out of scope');};
 const body=h('body'),head=h('head'),menu=h('main'),legacy=h('div');legacy.id='scn-page';let attempts=0,entered=0;
 for(const id of ['bar','E','G','launch']){const n=h('div');n.id=id;body.append(n);}
 const documents=[body,head,legacy],hooks=new Map(),sheets=[],veils=[],timers=new Set();
 const document={body,head,readyState:'complete',createElement:h,querySelector:()=>null,querySelectorAll:()=>[],
  getElementById:id=>documents.flatMap(nodes).find(x=>x.id===id)||null};
 let last=0;
 const c={document,console,TextEncoder,TextDecoder,AbortController,DOMException,crypto:webcrypto,performance,structuredClone,URLSearchParams,
  location:new URL('http://127.0.0.1/'),
  GM:{running:false,turn:7,saveName:'旧存卷',chars:[]},
  P:{scenarios:[scenario],ai:{},conf:{}},localStorage:{getItem:()=>null,setItem:noop,removeItem:noop},
  _endTurnInternal:domain,callAISmart:domain,callAI:domain,fetch:domain,requestIdleCallback:noop,addEventListener:noop,
  showLoading:noop,hideLoading:noop,toast:noop,showTurnResult:noop,renderGameState:noop,
  requestAnimationFrame:fn=>setImmediate(fn),
  MutationObserver:class{observe(){} disconnect(){}},
  setTimeout(f,ms){if(ms===600000){const id=++last;timers.add(id);return id;}return setTimeout(f,ms);},
  clearTimeout(id){timers.delete(id);clearTimeout(id);},
  GameHooks:{on(k,f){(hooks.get(k)||hooks.set(k,[]).get(k)).push(f);},
   run(k,...args){for(const fn of hooks.get(k)||[])fn(...args);}},
  enterGame(){for(const fn of hooks.get('enterGame:after')||[])fn();},
  _$:id=>document.getElementById(id),findScenarioById:id=>c.P.scenarios.find(s=>s.id===id)||null};
 c.window=c;vm.createContext(c);
 c.P.scenarios=vm.runInContext('JSON.parse('+JSON.stringify(JSON.stringify([scenario]))+')',c);
 const load=f=>vm.runInContext(fs.readFileSync(path.join(root,f),'utf8'),c,{filename:f});
 for(const f of ['libs/polygon-clipping-0.15.7.min.js','tm-map-workbench.js','tm-start-contracts.js','tm-start-compiler.js','tm-faction-membership.js','tm-start-world.js','tm-native-fiscal-adapter.js','tm-start-selector.js','tm-patches-start.js','tm-seat.js'])load(f);
 assert.deepEqual(Array.from(c.TM.NativeWorld.inspect(scenario)),[]);
 const bundle=await (build||=esbuild.build({stdin:{contents:"export {game} from './ui/adapter/game.js'; export {createTitle} from './ui/screens/title.js'; export {openSaves} from './ui/screens/saves.js'; export {createLetters} from './ui/screens/letters.js'; export {profileOf} from './ui/model/identity.js';",resolveDir:root},
  bundle:true,write:false,platform:'browser',format:'cjs',plugins:[{name:'paint-only',setup(b){
   b.onResolve({filter:/^(?:\.\.\/core\/dom\.js|\.\.\/kit\/index\.js|\.\/loading\.js)$/},a=>/\/screens\/(?:title|saves|letters)\.js$/.test(a.importer)?{namespace:'paint',path:a.path}:null);
   b.onLoad({filter:/.*/,namespace:'paint'},a=>({contents:a.path.includes('/dom.')?
    'export const {h,replaceChildren}=ports;':a.path.includes('/loading.')?
    'export const {cover}=ports;':'export const {juan,qianzi,zhou,loadFonts,yapai,faceDot}=ports;'}));
  }}]}));
 const ports={h,replaceChildren:(n,...items)=>n.replaceChildren(...items),loadFonts:async()=>{},yapai:noop,zhou:()=>h('div'),qianzi:()=>h('select'),faceDot:()=>h('span'),
  cover(){const veil={painted:Promise.resolve(),done(){veil.closed=true;}};veils.push(veil);return veil;},
  juan(opts){const sheet={opts,get closing(){return !!sheet.reason;},close(reason){
   if(sheet.closing)return;sheet.reason=reason;opts.onClosing?.();sheet.finish(reason);
  }};sheet.closed=new Promise(r=>{sheet.finish=r;});sheets.push(sheet);return sheet;}};
 const module={exports:{}};
 vm.runInContext('(function(module,ports){'+bundle.outputFiles[0].text+'\n})',c)(module,ports);
 const {game,createTitle,openSaves,createLetters,profileOf}=module.exports;
 c.doActualStart=()=>{throw Error('ordinary legacy world builder is out of this synthetic native opening');};
 await game.boot();
 const title=createTitle({root:menu,stage:{},study:{onFrame:noop,setShot:noop},game,onEnter(){entered++;}});
 await title.show();
 const visible=()=>nodes(menu).some(n=>n.tag==='section.scr.scr-title'&&n.classList.contains('on'));
 function open(){
  const item=nodes(menu).find(n=>n.tag==='button.primary'&&text(n).includes('開卷'));
  item.props.onclick();const paper=sheets.at(-1);
  assert.equal(paper.opts.actions[0].label,'展卷');paper.opts.actions[0].onclick({close:paper.close});
 }
 const selector=()=>document.getElementById('tm-native-start-selector');
 async function panel(){
  const dialog=await waitFor(selector,'actual native role selector did not open');
  await waitFor(()=>['choosing','failed'].includes(c.TM.NativeStart.status().phase),'authored roles did not load');
  assert.equal(c.TM.NativeStart.status().phase,'choosing',text(dialog));
  return dialog;
 }
 return {c,scenario,legacy,open,panel,visible,selector,timers,veils,sheets,entered:()=>entered,attempts:()=>attempts,game,load,title,menu,openSaves,createLetters,profileOf,clockArchive};
}
async function cancellation(before){
 const w=await harness(),identity=w.c.GM;
 w.open();const dialog=await w.panel();
 const person=key=>nodes(dialog).find(n=>n.dataset.profile===key);
 assert(person('pa')&&person('pr'));
 await person('pa').trigger('click');assert.match(text(dialog),/驻地甲城/);
 await person('pr').trigger('click');assert.match(text(dialog),/受托代表/);assert.match(text(dialog),/驻地乙城/);
 const epoch=w.c._tmStartRequestEpoch;
 const back=nodes(dialog).find(n=>n.tag==='button'&&text(n)==='返回');await back.trigger('click');await pause();
 assert(!w.selector());assert.strictEqual(w.c.GM,identity);assert.equal(w.entered(),0);
 assert.equal(w.attempts(),0);
 if(before){
  assert(!w.visible()&&!w.veils[0].closed&&w.timers.size===1);
  assert(w.legacy.classList.contains('show'),'only the old selection surface was restored');
  console.log('BASELINE original NewUI title remains hidden behind veil after cancel of native seat at another place');return;
 }
 assert(w.visible()&&w.veils[0].closed&&w.timers.size===0);
 assert.equal(identity.saveName,'旧存卷');assert.equal(w.c._pendingSaveName,undefined);
 assert.equal(w.c._pendingMapModeSid,undefined);
 const priorSheets=w.sheets.length;
 w.open();const next=await w.panel();
 assert(w.c._tmStartRequestEpoch>epoch);
 w.c.GameHooks.run('nativeStart:cancelled',epoch);await pause();
 assert.strictEqual(w.selector(),next);assert(!w.visible()&&!w.veils[1].closed);
 await next.trigger('cancel');await pause();
 assert(!w.selector());assert(w.visible()&&w.veils[1].closed&&w.timers.size===0);
 assert.equal(w.sheets.length,priorSheets+1,'cancellation is silent, not a launch failure');
 assert.equal(w.entered(),0);assert.equal(w.attempts(),0);assert.strictEqual(w.c.GM,identity);
 console.log('PASS real title + native chooser: two authored roles in different places; Return and Escape release the actual opening, and stale cancellation cannot close the next picker');
}

async function nativeTransaction(w){
 const {c,load}=w, db=storageFixture({holdWrites:true});await db.api.open();
 db.seed('autosave',17);db.seed('slot_0',17);
 const builder=saveBuilder(),lifecycle=fs.readFileSync(path.join(root,'tm-save-lifecycle.js'),'utf8');
 c.TM_SaveDB=db.api;
 c._buildSaveState=opts=>builder.c._buildSaveState({gm:c.GM,p:c.P,...opts});
 load('tm-start-commit.js');
 // Only the dense initializer and renderer hydration are fixture-sized.
 // Real StartCommit, the load commit/rollback wrapper, the canonical
 // builder and the multi-slot transaction own the actual publication.
 vm.runInContext(['fullLoadGame','_fullLoadGameImpl'].map(n=>functionSource(lifecycle,n)).join('\n'),c);
 const apply=functionSource(lifecycle,'_fullLoadGameApplyImpl');
 const presentations=[];
 function findEntry(n){
  if(!n||typeof n!=='object')return;
  if(n.type==='BlockStatement'){
   const at=n.body.findIndex(s=>s.type==='ExpressionStatement'&&s.expression.type==='CallExpression'&&s.expression.callee.name==='enterGame');
   if(at>=0)presentations.push(n.body.slice(at).map(s=>apply.slice(s.start,s.end)).join('\n'));
  }
  Object.values(n).forEach(v=>Array.isArray(v)?v.forEach(findEntry):findEntry(v));
 }
 findEntry(parse(apply,{ecmaVersion:'latest'}));
 assert.equal(presentations.length,1);
 const present=vm.runInContext('(function(loadOptions){'+presentations[0]+'\n})',c);
 Object.assign(c,{renderOfficeTree:noop,renderBiannian:noop,renderMemorials:noop,renderJishi:noop,getTSText:()=> '正月'});
 c.archiveHasCalendar=w.clockArchive;
 if(w.clockArchive){
  for(const f of ['tm-sim-time.js','tm-clock.js','tm-save-manager.js'])load(f);
  const cal=fs.readFileSync(path.join(root,'tm-ai-infra.js'),'utf8');
  const declarations=parse(cal,{ecmaVersion:'latest'}).body;
  const start=declarations.find(n=>n.type==='FunctionDeclaration'&&n.id.name==='toChineseReignYear');
  const end=declarations.find(n=>n.type==='FunctionDeclaration'&&n.id.name==='getSE');
  assert(start&&end&&end.start>start.start);
  vm.runInContext(cal.slice(start.start,end.start),c,{filename:'actual-calendar-runtime'});
 }
 const old=c.GM, oldPrefs=c.P, catalog=oldPrefs.scenarios;
 c._tmCaptureLoadTransaction=()=>({id:'native-fixture-load',old:c.GM,oldPrefs:c.P});
 c._tmRestoreLoadTransaction=saved=>{c.GM=saved.old;c.P=saved.oldPrefs;};
 c._fullLoadGameApplyImpl=async({gameState},options,lease)=>{
  assert(c._tmActiveLoadTransaction===lease);
  await c.TM.NativeWorld.validateSnapshot(gameState.GM);
  c.TM.NativeWorld.rebind(gameState.GM);
  c.GM=gameState.GM;c.P=gameState.P;
  c.GM.busy=!!options.nativeStart;c.GM._loadHydrationPending=!!options.nativeStart;
  present(options); // exact final presentation call site from the original loader
 };
 vm.runInContext(`
  TM.StartPreparation={async prepare(source,{expectedIdentity}){
   if (source.startContext.playerCharacterId!==expectedIdentity.characterId) throw Error('wrong authored identity');
   const g={running:true,turn:1,sid:source.id,saveName:'本地原生样卷',
    _campaignId:'tmc_native_fixture',_timelineId:'tml_native_fixture_commit',
    chars:structuredClone(source.characters),facs:structuredClone(source.factions),
    classes:structuredClone(source.classes),parties:structuredClone(source.parties),events:structuredClone(source.events),
    officeTree:[],mapData:structuredClone(source.map)};
   const p={conf:{...source.startContext.playOptions},ai:{},scenarios:[]};
   if(archiveHasCalendar){
    p.time={year:840,calendar:'lunar',startMonth:1,startDay:14,enableEraName:true,enableGanzhiDay:false,daysPerTurn:30};
    g.eraName='开成';g.date='开成五年春正月十四';
    g.eraNames=[{name:'开成',startYear:836,startMonth:1,startDay:1}];
   }
   TM.NativeWorld.initialize(g,p,source);TM.NativeWorld.finishInitialization(g);
   const snapshotText=JSON.stringify({GM:g,P:p}),bytes=new TextEncoder().encode(snapshotText);
   return {requestId:'first-native-commit',status:'initialized-not-committed',snapshotText,
     snapshotHash:await TM.StartCompiler.sha256(bytes),byteLength:bytes.byteLength};
  }};
 `,c);
 return {db,old,oldPrefs,catalog};
}
async function opening({before=false,abort=false,archiveBefore=false,localCircle=false,clockArchive=false}={}){
 const w=await harness(localCircle,clockArchive),{c,game}=w, {db,old,oldPrefs,catalog}=await nativeTransaction(w);
 const published=[],toasts=[];
 game.on('game:entered',()=>published.push({id:c.GM.playerCharacterId, pending:c.GM._loadHydrationPending}));
 game.on('kernel:toast',p=>toasts.push(p.text));
 w.open();const dialog=await w.panel();
 await nodes(dialog).find(x=>x.dataset.profile==='pr').trigger('click');
 const set=(key,value)=>{const el=nodes(dialog).find(x=>x.dataset.setting===key);el.value=value;return el.trigger('change');};
 await set('gameMode','light_hist');await set('difficulty','hardcore');
 const button=nodes(dialog).find(n=>n.tag==='button'&&text(n)==='以此身份开局');
 assert(!button.disabled);
 const submitting=button.trigger('click');
 const writes=t=>t.staged.filter(x=>x.store==='saves').map(x=>x.key).sort().join('|');
 const tx=await waitFor(()=>db.transactions.find(t=>writes(t)==='autosave|slot_0'),'original dual-slot transaction did not reach its write barrier')
  .catch(error=>{throw Error(error.message+' · '+text(dialog)+' · staged '+JSON.stringify(db.transactions.map(t=>t.staged.map(x=>[x.store,x.key]))));});
 assert(c.GM._loadHydrationPending&&c.GM.busy);
 assert.deepEqual((await Promise.all(['autosave','slot_0'].map(k=>db.api.load(k)))).map(r=>r.gameState.GM.turn),[17,17]);
 if(before){
  assert.equal(w.entered(),1);
  assert.deepEqual(published,[{id:'cr',pending:true}]);
  assert(w.veils[0].closed);assert(toasts.some(t=>/已加载/.test(t)));
 }else{
  assert.equal(w.entered(),0);
  assert.deepEqual(published,[]);
  assert(!w.visible()&&!w.veils[0].closed&&w.selector()===dialog);
  assert(!toasts.some(t=>/已加载/.test(t)));
 }
 assert(!toasts.some(t=>/开局并保存/.test(t)));
 db.options.holdWrites=false;
 if(abort) tx.abort();else tx.complete();
 await submitting;await pause();
 if(abort){
  assert.strictEqual(c.GM,old);assert.strictEqual(c.P,oldPrefs);
  assert.deepEqual((await Promise.all(['autosave','slot_0'].map(k=>db.api.load(k)))).map(r=>r.gameState.GM.turn),[17,17]);
  assert.equal(c.TM.NativeStart.status().phase,'failed');assert.match(text(dialog),/未完成：Fixture abort/);
  assert(!toasts.some(t=>/开局并保存/.test(t)));
  if(before){
   assert.equal(w.entered(),1);
   console.log('BASELINE: NewUI entered the prepared native world with neither slot committed; abort restored the old world but did not retract that entry');return;
  }
  assert(!w.entered()&&published.length===0&&!w.visible()&&!w.veils[0].closed);
  await nodes(dialog).find(n=>n.tag==='button'&&text(n)==='返回').trigger('click');await pause();
  assert(!w.selector()&&w.visible()&&w.veils[0].closed&&w.timers.size===0);
 }else{
  await waitFor(()=>w.entered()===1,'confirmed native opening did not reach the desk');
  assert.deepEqual(published,[{id:'cr',pending:false}]);assert(!w.selector());
  assert.strictEqual(c.P.scenarios,catalog);
  assert.equal(c.GM.playerCharacterId,'cr');assert.equal(game.perspective().ruler,false);
  assert.equal(c.GM.startContext.roleKind,'delegatedRepresentative');
  assert.equal(c.GM.startContext.startRegionId,'rb');
  assert.equal(c.GM.chars.find(x=>x.id==='cr').location,'乙城');
  assert.equal(toasts.filter(t=>/开局并保存/.test(t)).length,1);assert(!toasts.some(t=>/已加载/.test(t)));
  assert(w.veils[0].closed&&w.timers.size===0);
  for(const id of ['autosave','slot_0']){
   const saved=await db.api.load(id),g=saved.gameState.GM;
   assert.equal(saved.id,id);assert.equal(g.startContext.startProfileId,'pr');
   assert.equal(g.playerCharacterId,'cr');assert.equal(g.startContext.startRegionId,'rb');assert(!g.busy&&!g._loadHydrationPending);
   assert.equal(g.nativeWorld.ruleset.id,'rules-fb');assert.deepEqual(Array.from(g.nativeWorld.authority.grants),['diplomacy']);
   assert.equal(saved.gameState.P.conf.gameMode,'light_hist');assert.equal(saved.gameState.P.conf.difficulty,'hardcore');
   if(clockArchive&&!archiveBefore)assert.equal(saved.date,'开成五年春正月十四');
  }
  await archiveCycle(w,db,archiveBefore,localCircle);
 }
 assert.equal(w.attempts(),0);
 console.log('PASS original native confirmation '+(abort?'abort: no entry, old world and both saves restored; Return works':'commit: one entry only after complete dual-slot write; original identity, location and settings restored from both slots'));
}

// Run this against the opened native record, not a separate already-possessed
// character fixture. The two public names in the book have different towns.
async function localFirstAction(w){
 const {c,game,load,createLetters,profileOf}=w, findScenario=c.findScenarioById;
 for(const f of ['tm-indices.js','tm-player-possess.js','tm-sim-time.js','tm-map-locations.js','tm-npc-engine.js',
  'tm-political-actions.js','tm-ai-change-pathutils.js','tm-ai-change-army.js','tm-ai-change-narrative.js',
  'generated/tm-ai-change-applier.bundle.js','tm-npc-action-ledger.js','tm-npc-decision.js','tm-npc-decision-ai-driven.js',
  'tm-npc-daily-activities.js','tm-npc-local-ai.js','tm-hongyan-office.js'])load(f);
 // Reuse the tiny native catalogue, not the original full desktop index initializer.
 c.findScenarioById=findScenario;
 const {DailyActivities:D}=c.TM.NPC;

 const panel=h('main');
 const letters=createLetters({root:panel,game,profile:()=>profileOf(game.perspective()),
  study:{onFrame:noop,setShot:noop,setMemorialPaper:noop},onClose:noop});
 const find=(name)=>nodes(panel).find(n=>n.tag.startsWith('button')&&text(n)===name);
 const chooseNear=()=>nodes(panel).find(n=>n.tag==='button.lt-li.bare'&&text(n)==='乙城邻人先看问候');
 const enter=async()=>{
  await letters.open();
  assert(letters.opened);
  find('近处通问').props.onclick();
 };
 const plan=()=>D.plans(c.GM).find(p=>p.actorId==='cr'&&p.targetId==='near-local');
 const publicBefore=JSON.stringify({ grants:c.GM.nativeWorld.authority.grants, offices:c.GM.officeTree });
 const actor=()=>c.GM.chars.find(ch=>ch.id==='cr');
 assert.equal(D.exactLocation(actor(),c.GM),'rb');
 for(const [id,place] of [['near-local','rb'],['far-local','ra']]){
  const recorded=c.GM.chars.find(ch=>ch.id===id);
  assert.equal(recorded.publicIdentity,true);
  assert.equal(D.exactLocation(recorded,c.GM),place);
 }
 await enter();
 assert(chooseNear(),text(panel));
 assert(!nodes(panel).some(n=>n.tag==='button.lt-li.bare'&&text(n).includes('甲城邻人')));
 chooseNear().props.onclick();
 const preview=nodes(panel).find(n=>n.tag==='p.lt-greeting-copy');
 assert(preview&&text(preview));
 assert.equal(D.plans(c.GM).length,0,'choosing and reading did not fabricate an action');
 find('暂不递出').props.onclick();
 assert.equal(D.plans(c.GM).length,0,'closing did not spend the original player action');
 chooseNear().props.onclick();
 const stale=find('确认递出');
 assert(game.observe('far-local').ok);
 assert(!find('近处通问'));
 stale.props.onclick();
 assert.equal(D.plans(c.GM).length,0,'a preview cannot be sent after switching to a different view');
 game.stopObserving();
 find('近处通问').props.onclick();
 chooseNear().props.onclick();
 const pressed=find('确认递出');
 pressed.props.onclick();
 pressed.props.onclick();
 const p=plan();
 assert(p,JSON.stringify(D.plans(c.GM)));
 const request=p.messages.find(m=>m.kind==='request'),response=p.messages.find(m=>m.kind==='response');
 assert.equal(D.plans(c.GM).length,1,'the real dispatch is recorded once');
 assert.equal(D.budget(actor(),c.GM).starts,1);
 assert.equal(request.toId,'near-local');assert.equal(request.status,'delivered');
 assert.equal(response?.toId,'cr',JSON.stringify(p));assert.equal(response?.status,'delivered');
 assert.equal(text(preview),request.content);
 assert(find('展原回书'),'actual delivered reply can be opened, not a receipt invented by the screen');
 find('展原回书').props.onclick();
 assert(nodes(panel).some(n=>n.tag==='div.lt-flow'&&text(n).includes(response.content)));
 assert.equal(JSON.stringify({grants:c.GM.nativeWorld.authority.grants,offices:c.GM.officeTree}),publicBefore);
 assert.equal(c.GM.chars.find(ch=>ch.id==='cr').location,'乙城');
 assert.equal(w.attempts(),0);
 assert.equal(c.GM.turn,1);
 await letters.close();
 return async()=>{
  const now=plan();
  assert.equal(now.id,p.id);
  assert.equal(D.plans(c.GM).length,1);
  assert.equal(D.budget(actor(),c.GM).starts,1);
  assert.equal(now.messages.find(m=>m.kind==='response').id,response.id);
  await enter();
  assert(find('展原回书'),'the current native player can still find the original reply after re-sealing');
  assert(!chooseNear(),'saved same-day action use is not lost after re-opening');
  find('展原回书').props.onclick();
  assert(nodes(panel).some(n=>n.tag==='div.lt-flow'&&text(n).includes(response.content)));
  assert.equal(JSON.stringify({grants:c.GM.nativeWorld.authority.grants,offices:c.GM.officeTree}),publicBefore);
  await letters.close();
  console.log('PASS native non-sovereign first play: nearby public person only, explicit one-time local greeting, original reply, genuine re-seal and reopen (offline)');
 };
}

async function archiveCycle(w,db,before,localCircle){
 const {c,load,game,openSaves}=w;
 load('tm-save-manager.js');
 const launch=fs.readFileSync(path.join(root,'tm-launch.js'),'utf8');
 vm.runInContext(['_cleanupOverlays','resetLaunchRuntimeShell','backToLaunch'].map(n=>functionSource(launch,n)).join('\n'),c);
 c.saveP=noop;
 const card=(j)=>nodes(j.opts.content).find(n=>n.tag==='div.sv-card.auto');
 const action=(n,label)=>nodes(n).find(x=>x.tag==='button.q-yapai'&&text(x)===label);
 async function fromTitle(expectedTurns){
  await game.leave();await w.title.show();
  const resume=nodes(w.menu).find(n=>n.tag==='button'&&text(n).startsWith('續卷'));
  resume.props.onclick();
  const shelf=w.sheets.at(-1);
  assert.equal(shelf.opts.title,'案卷目录');
  const auto=await waitFor(()=>card(shelf),'ordinary title archive never showed its automatic volume');
  const same=c.GM,n=w.entered(),open=action(auto,'启封');
  assert(open);
  const name=text(nodes(auto).find(x=>x.tag==='h4'));
  const date=text(nodes(auto).find(x=>x.tag==='div.sv-meta'));
  await open.props.onclick();
  await waitFor(()=>w.entered()===n+1,'the ordinary title did not finish reading the selected volume');
  assert.notEqual(c.GM,same);assert.equal(shelf.reason,'ok');
  assert.equal(c.GM.turn,expectedTurns);
  assert.equal(game.perspective().id,'cr');assert.equal(game.perspective().ruler,false);
  assert.equal(c.GM.startContext.startRegionId,'rb');assert.equal(c.GM.chars.find(x=>x.id==='cr').location,'乙城');
  assert.equal(c.GM.nativeWorld.ruleset.id,'rules-fb');
  assert.deepEqual(Array.from(c.GM.nativeWorld.authority.grants),['diplomacy']);
  assert(!w.selector());assert(!game.refereeTrial.isWorld());
  return {name,date};
 }
 const writes=()=>db.transactions.filter(t=>t.staged.some(x=>x.store==='saves')).length;
 const canonical=writes();
 const local=localCircle?await localFirstAction(w):null;
 let originalDate='', walkedDate='';
 if(!local){
  const first=await fromTitle(1);
  assert.equal(writes(),canonical,'reading the paired new archive does not write another game save');
  if(w.clockArchive){
   originalDate=game.select.date().text;
   assert.equal(originalDate,'开成五年春正月十四');
   assert.equal(first.date.includes(originalDate),!before,'the first title shelf shows the authoritative opening day');
   assert.equal(c.TM.SimTime.now(c.GM),0);
   const tick=await c.TM.Clock.stepDay(c.GM,{silent:true,skipMonthly:true});
   assert.equal(tick.ok,true,tick.reason);
   assert.equal(c.TM.SimTime.now(c.GM),1);
   walkedDate=game.select.date().text;
   assert.equal(walkedDate,'开成五年春正月十五');
   assert.equal(c.GM.turn,1);
   assert.equal(c.GM.date,originalDate,'the older date mirror does not prove the day just walked');
  } else c.GM.turn++;
 }
 // For the first day greeting, explicitly seal and reopen that same day.
 // The separate archive-label regression still uses two different turns.
 const savedTurn=c.GM.turn;
 const shelf=openSaves({game,inGame:true}), auto=await waitFor(()=>card(shelf),'in-game automatic card missing');
 const reseal=action(auto,'重新封缄');assert(reseal);
 const saving=reseal.props.onclick(), label='乙城案卷·续期';
 const nameAsk=w.sheets.at(-1);assert.equal(nameAsk.opts.title,'为此卷命名');
 nameAsk.opts.content.value=label;
 nameAsk.opts.actions[0].onclick({close:nameAsk.close});await saving;
 const [mirror,numbered]=await Promise.all(['autosave','slot_0'].map(k=>db.api.load(k)));
 assert.equal(mirror.gameState.GM.turn,1);assert.equal(numbered.gameState.GM.turn,savedTurn);assert.equal(numbered.name,label);
 if(local){assert.equal((mirror.gameState.GM._npcPlans||[]).length,0);assert.equal(numbered.gameState.GM._npcPlans.length,1);}
 if(w.clockArchive){
  assert.equal(numbered.date,before?originalDate:walkedDate);
  if(!before)assert.equal(mirror.date,originalDate,'manual re-sealing leaves the opening mirror calendar label unchanged');
 }
 assert.equal(writes(),canonical+1,'the old re-seal writes only its original slot once');shelf.close('cancel');
 const displayed=await fromTitle(savedTurn);
 assert.equal(writes(),canonical+1,'a title archive read is not a new save');
 if(local)await local();
 if(w.clockArchive){
  assert.equal(c.TM.SimTime.now(c.GM),1);
  assert.equal(game.select.date().text,walkedDate);
  assert.equal(displayed.name,numbered.name);
  assert.equal(displayed.date.includes(walkedDate),!before);
  assert.equal(displayed.date.includes(originalDate),false);
  if(!before){
   const old=await db.api.save('slot_3',numbered.gameState,{name:'旧卷仅有年号',turn:1,eraName:'开成'});
   assert.equal(old,true);
   const legacyShelf=openSaves({game});
   const legacyCard=await waitFor(()=>nodes(legacyShelf.opts.content).find(x=>x.tag==='div.sv-card'&&
     nodes(x).some(h=>h.tag==='h4'&&text(h)==='旧卷仅有年号')),'missing older metadata-only card');
   const legacyDate=text(nodes(legacyCard).find(x=>x.tag==='div.sv-meta'));
   assert.match(legacyDate,/开成/);
   assert.doesNotMatch(legacyDate,/正月|十四|十五/,'old era-only metadata is not upgraded to a fabricated day');
   legacyShelf.close('cancel');
  }
  console.log(before?'REPRODUCED: same-turn day clock advances, but the re-sealed title label still omits the actual saved date':
   'PASS original title and numbered archive agree on the actual opening and re-sealed calendar day at the same turn');
  return;
 }
 if(before){
  assert.equal(displayed.name,mirror.name);assert.notEqual(displayed.name,numbered.name);
  assert.match(displayed.date,/第[一1]回合/);
  console.log('BASELINE: title automatic card displays the old mirror name, but the genuine click opens the newer numbered record');
 }else{
  assert.equal(displayed.name,numbered.name);assert.match(displayed.date,local?/第[一1]回合/:/第[二两2]回合/);
  console.log('PASS official title archive: original native same-seat opening and a later ordinary re-seal read the exact labelled volume, without replaying opening or writing either slot');
 }
}

(async()=>{
 if(process.argv.includes('--clock-archive')||process.argv.includes('--baseline-clock-archive'))
  return opening({clockArchive:true,archiveBefore:process.argv.includes('--baseline-clock-archive')});
 if(process.argv.includes('--local-circle'))return opening({localCircle:true});
 if(process.argv.includes('--baseline-commit'))return opening({before:true,abort:true});
 if(process.argv.includes('--baseline-archive'))return opening({archiveBefore:true});
 await cancellation(process.argv.includes('--baseline-cancel'));
 if(!process.argv.includes('--baseline-cancel')){await opening();await opening({abort:true});await opening({localCircle:true});await opening({clockArchive:true});}
})().catch(error=>{console.error(error.stack);process.exitCode=1;});
