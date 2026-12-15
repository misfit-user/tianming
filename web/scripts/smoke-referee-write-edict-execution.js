#!/usr/bin/env node
'use strict';
const A=require('node:assert/strict'),{boot,plain}=require('./lib-referee-stub');
function use(c,id='edict-4-100-1'){
 const R=c.TM.Referee,w=R.Writes.create(),tool=w.tools.find(t=>t.name==='edictExecution');A.ok(tool);
 const docket=R.Docket.create([{title:'核实文教督办'}]);docket.activate('m1');
 const seen=R.seenBook(()=>true);let round=0;
 function ctx(){const receiptId='r'+(++round);return {docket,round,receiptId,seen:seen.bind(receiptId,round)};}
 return {w,read(){return R.Writes.show(ctx(),'edictExecution:'+id);},act(v){return plain(tool.handler(v,ctx()));}};
}
const command='令李国普核查修书底册。',name='李国普';
function prior(id){
 return {edict_lifecycle_update:[{edictId:id,stage:'interpretation',edictType:'education_culture',stageProgress:0,executor:name}],
  edict_feedback:[{edictId:id,status:'executing',progressPercent:0,assignee:name,feedback:'录入承办，尚未核成'}]};
}
function next(c){
 const g=c.GM,s=c.TM.SimTime,p=s.prepare(g);A.ok(s.commit(g,p).ok);g.turn=p.toTurn;
}
function fixture(){
 const c=boot('http://127.0.0.1:9/v1/messages',{before:['tm-utils.js','tm-change-queue.js','tm-indices.js',
  'tm-sim-time.js','tm-tax-policy.js','tm-imperial-orders.js','tm-edict-outcomes.js','tm-edict-lifecycle.js','tm-person.js','tm-map-locations.js',
  'tm-ai-change-pathutils.js','tm-ai-change-army.js','tm-ai-change-narrative.js','generated/tm-ai-change-applier.bundle.js',
  'tm-ai-apply-deaths.js','tm-endturn-apply.js'],after:['tm-referee-writes.js','tm-referee-write-territory.js','tm-referee-write-order.js'],
  globals:{SettlementPipeline:{register(){}},addEB(){throw Error('不发报');},_dbg(){},escHtml:String,getTSText:()=>''}});
 const a={id:'a',name,factionId:'e',alive:true},id='edict-4-100-1';
 const p={id,turn:4,text:command,source:'polish',status:'promulgated',polishVersion:1,
  _chainEffects:[],buildingOrderRefs:[],buildingBindingText:''};
 const g=c.GM={turn:4,daysPerTurn:30,chars:[a,{id:'me',name:'本人',isPlayer:true,alive:true,factionId:'e'}],
  facs:[{id:'e',name:'东',isPlayer:true},{id:'w',name:'西'}],armies:[],parties:[],classes:[],edicts:[p],letters:[],
  evtLog:[],rels:{},_turnReport:[],minxin:{trueIndex:70},guoku:{money:100},_imperialReports:[]};
 c.P.playerInfo={characterName:'本人',factionId:'e',factionName:'东'};c.buildIndices();
 g._capital='京师';g.playerCharacterId='me';
 g.mapData={regions:[{id:'cap',name:'京师',owner:'e',currentOwner:'e',controller:'e'}]};
 g.chars.forEach(x=>{x.location='京师';c.TMMapLocations.sync(x,'character',g);});
 const orig={decree:command},O=c.TM.EdictOutcomes,sc1=prior(id);
 const t=O.collect(g,orig,g.turn)[0];A.equal(t.id,id);
 Object.assign(t,{_deliveryChecked:true,_deliveryStatus:'local',_crossFactionChecked:true});
 t._localAudience=c.TM.Referee.EdictExecution.origin(g,t);A.ok(t._localAudience);
 c.TM.ImperialOrders.ingestEdicts(g);const task=g._npcCommitments[name][0];
 g._memoryArchiveFull=g.chars.map((x,i)=>{
  const m={id:'npc-memory-'+(i+1),actorId:x.id,taskId:task.id,sourceRefs:task.sourceRefs,event:(i?'（与李国普）':'')+'奉命：'+command,
   who:i?name:'本人',source:'witnessed',factStatus:'personal_experience',type:'commitment',turn:g.turn};
  x._memory=[m];return {...m,archiveTurn:g.turn,char:x.name};
 });
 O.receive(g,sc1,orig,g.turn,[]);
 const e={edictId:id,edictType:'education_culture',edictContent:command,edictCategory:'诏书',startTurn:g.turn,
  stages:[],reformPhase:null,pilotRegion:'',expansionRegions:[],oppositionLeaders:[],supporters:[],totalEffects:{},isCompleted:false};
 g._edictLifecycle=[e];c.TM.Endturn.AI.apply.appendEdictStage(e,sc1.edict_lifecycle_update[0]);
 next(c);
 const row={edict:id,actor:a.id,order:task.id,side:'e',reason:'京内直达，首报具名'};
 return {c,g,a,p,t,e,task,row};
}
function reject(r){A.equal(r.ok,false,JSON.stringify(r));A.ok(!r.changed);}
function side(g){return JSON.stringify([g.letters,g.edicts,g._npcCommitments,g._imperialReports,g._edictTracker,g._turnReport,g.guoku]);}
function verify(c,id){
 const g=c.GM,e=g._edictLifecycle.find(x=>x.edictId===id);
 A.equal(e.stages.length,2);A.equal(e.isCompleted,false);
 A.deepEqual(plain(e.stages[1]),{turn:g.turn,stage:'execution',progress:0,executor:name,executorEffectiveness:.5,
  resistanceDescription:'',narrativeSnippet:'【承办未验】京内直达，首报具名'});
 A.ok(c.TM.Person.frag.edictRoles(name).includes('《文教诏》(执行)——督办'));
 A.equal(g._npcCommitments[name][0].verificationStatus,'pending');
}
function tests(){
 const {c,g,row}=fixture(),a=use(c),prior=side(g);
 A.ok(c.TM.Person.frag.edictRoles(name).includes('《文教诏》(解读)——督办'));
 reject(a.act(row));A.ok(a.read(),c.TM.Referee.EdictExecution.view(row.edict).error);
 for(const extra of [{side:'w'},{actor:'me'},{order:'bad'},{currentEffects:{}},{stageProgress:1},{reason:''}])reject(a.act({...row,...extra}));
 const ok=a.act(row);A.ok(ok.ok,JSON.stringify(ok));verify(c,row.edict);A.equal(a.w.book.size(),1);A.equal(prior,side(g));
 const again=use(c);again.read();reject(again.act(row));
 {
  const x=fixture(),b=use(x.c);
  Object.assign(x.g.mapData.regions[0],{initialOwner:'w',initialOwnerKey:'w',controllerKey:'e',ownerKey:'东'});
  A.ok(b.read());A.ok(b.act(x.row).ok);verify(x.c,x.row.edict);
 }
 for(const edit of [
  ...['owner','currentOwner','controller','factionId','ownerFactionId','controllerFactionId','sovereignFactionId',
   'occupiedBy','ownerKey','currentOwnerKey','controllerKey','stableFactionId','stableOwnerKey','factionName','ownerName']
    .map(key=>x=>x.g.mapData.regions[0][key]='w'),
  x=>{x.g.mapData.regions[0].currentOwnerKey='京';x.g.facs[0].key='京';x.g.facs[1].key=' 京 ';},
  x=>delete x.a.location,x=>x.a.location='蒲州',x=>x.a.regionId='other',x=>x.a.mapLocationBinding.regionId='other',
  x=>x.a._travelTo='任所',x=>x.g._capital='它处',
  x=>delete x.t._localAudience,x=>x.t._localAudience.actor='me',x=>x.t._localAudience.there='蒲州',
  x=>x.g._memoryArchiveFull=[],x=>x.g._memoryArchiveFull[1].actorId='other',x=>x.a._memory[0].source='reported',
  x=>x.g.chars[1]._memory=[],x=>{x.a._memory=[];x.t.feedback=x.t.outcomes[0].feedback='转述，未见承办人';},
  x=>x.p.hidden=true,x=>x.p.status='draft',x=>x.p.text+='重订',x=>x.t._deliveryStatus='sending',x=>x.t.status='cancelled',
  x=>x.t._letterIds=['other'],x=>x.g.letters.push({_edictId:x.p.id}),x=>x.t.outcomes[0].coverage='missing',
  x=>x.t.outcomes[0].status='completed',x=>x.t.outcomes[0].effects.push({}),x=>x.t.outcomes[0].assignee='本人',
  x=>x.e.stages[0].turn++,x=>x.e.stages[0].executor='本人',x=>x.e.isCompleted=true,x=>x.e.oppositionLeaders.push(name),
  x=>x.g._savedEdictLifecycle=[],x=>x.g._edictLifecycle.push({...x.e,edictId:'other'}),
  x=>x.task.dueDay++,x=>{x.task.assignedDay++;x.task.dueDay++;},x=>x.task.sourceRefs[0].authority='other',
  x=>x.task.actorId='me',x=>x.g._npcCommitments[name].push({...x.task}),x=>x.task.status='completed',
  x=>x.a.factionId='w',x=>x.a.dead=true,x=>x.a.isPlayer=true,x=>x.g._indices.charByName.delete(name),
  x=>x.g._imperialReports.push({taskId:x.task.id}),x=>x.g._tmTime.currentDay=x.task.dueDay
 ]){
  const x=fixture(),b=use(x.c);edit(x);const before=JSON.stringify(x.g);A.equal(b.read(),null,String(edit));
  reject(b.act(x.row));A.equal(JSON.stringify(x.g),before);
 }
 {
  const x=fixture(),b=use(x.c);b.read();x.t.outcomes[0].feedback=x.t.feedback='回报有变';
  const before=JSON.stringify(x.g);reject(b.act(x.row));A.equal(JSON.stringify(x.g),before);
 }
 for(const extra of [()=>{throw Error('中断');},g=>g.guoku.money--]){
  const x=fixture(),b=use(x.c),api=x.c.TM.Endturn.AI.apply,native=api.appendEdictStage;
  b.read();const state=()=>side(x.c.GM)+JSON.stringify(x.c.GM._edictLifecycle);
  const before=state();api.appendEdictStage=(...a)=>{native(...a);extra(x.g);};
  reject(b.act(x.row));A.equal(state(),before);A.equal(b.w.book.size(),0);
 }
 console.log('PASS 颁行稿、直达、回报、原交办和日钟核对；阶段单推、旧账、拒重及中断回滚');
}
async function live(){
 const B=require('./smoke-start-game-data-integrity'),c=B.loadGame();
 c.P.ai.key=c.P.ai.url=c.P.ai.model='';c.fetch=async()=>{throw Error('no network');};
 if(c.TM_SaveDB){c.TM_SaveDB.save=async()=>true;c.TM_SaveDB.listChronicleRecords=async()=>[];}
 try{
  A.ok(B.attachTianqiMap(c));c.doActualStart('sc-tianqi7-1627');
  for(let i=0;i<180&&!c.__entered;i++)await new Promise(r=>setTimeout(r,30));A.ok(c.__entered);
  const g=c.GM,a=c.findCharByName(name),el=c._edictEl;
  c._edictEl=n=>n==='edict-polished-text'?{value:command}:el(n);
  try{c._applyPolishedEdict('replace');}finally{c._edictEl=el;}
  const id=g.edicts.at(-1).id;
  const input=c._endTurn_collectInput();A.equal(input.edicts.decree,command);c.TM.ImperialOrders.ingestEdicts(g);
  const sc1=prior(id),ctx={input,prompt:{sc:c.findScenarioById('sc-tianqi7-1627')},results:{sc1},record:{},apply:{},
   meta:{warnings:[],requireMainWriteback:true}};
  await c.TM.Endturn.AI.apply.writeBack(ctx);next(c);
  const row={edict:id,actor:a.id,order:g._npcCommitments[name][0].id,side:c._tmPlayerFaction(g,c.P).id,reason:'京内直达，首报具名'};
  const before=side(g),b=use(c,id);A.ok(b.read(),c.TM.Referee.EdictExecution.view(id).error);
  const r=b.act(row);A.ok(r.ok,JSON.stringify(r));verify(c,id);A.equal(side(g),before);
  const save=plain(c._buildSaveState({format:'idb',detach:true}));await c.fullLoadGame({gameState:save},{source:'referee-edict'});
  verify(c,id);const again=use(c,id);A.ok(again.read(),c.TM.Referee.EdictExecution.view(id).error);reject(again.act(row));
  console.log('PASS 天启文教原稿颁行→本地收件→原交办→原 SC1 执行回报→阶段接续→问对督办与正式存读');
 }finally{B.stop();}
}
(async()=>{if(!process.argv.includes('--live'))tests();if(!process.argv.includes('--tiny'))await live();process.exit(0);})().catch(e=>{console.error((e.stack||String(e)).slice(0,720));process.exit(1);});
