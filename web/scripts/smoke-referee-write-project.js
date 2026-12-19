#!/usr/bin/env node
'use strict';
const A=require('node:assert/strict'),{boot,plain}=require('./lib-referee-stub');
function use(c) {
 const R=c.TM.Referee,w=R.Writes.create(),tool=w.tools.find(t=>t.name==='projectProgress');
 A.ok(tool);
 const docket=R.Docket.create([{title:'核实商路'}]);docket.activate('m1');
 const seen=R.seenBook(()=>true);let round=0;
 function state(){const receiptId='r'+(++round);return {docket,round,receiptId,seen:seen.bind(receiptId,round)};}
 return {w,read(id){return R.Writes.show(state(),'projectProgress:'+id);},act(data){return plain(tool.handler(data,state()));}};
}
function fixture(){
 const c=boot('http://127.0.0.1:9/v1/messages',{before:['tm-utils.js','tm-change-queue.js','tm-indices.js','tm-social-foundation.js','tm-native-scope.js',
  'tm-ai-change-pathutils.js','tm-ai-change-army.js','tm-ai-change-narrative.js','generated/tm-ai-change-applier.bundle.js','tm-ai-apply-deaths.js','tm-endturn-apply.js'],
  after:['tm-referee-writes.js','tm-referee-write-territory.js','tm-referee-write-project.js'],globals:{SettlementPipeline:{register(){}},addEB(...args){c.msg.push(args);},_dbg(){},escHtml:String,getTSText:()=>''}});
 c.GM={turn:4,chars:[],facs:[{id:'e',name:'东',isPlayer:true},{id:'w',name:'西'}],armies:[],parties:[],
  classes:[{id:'local',name:'士绅',factionId:'e',satisfaction:40,influence:62,demands:'免额外赋役·平漕价'},
   {id:'remote',name:'工匠',faction:'西',satisfaction:43,influence:33,demands:'降匠税'}],
  evtLog:[],rels:{},_turnReport:[],guoku:{money:120},neitang:{money:55},minxin:{trueIndex:70}};
 c.GM.adminHierarchy={player:{factionName:'东',factionId:'e',divisions:[{id:'region1',name:'顺天府',owner:'e'}]},
  w:{factionId:'w',factionName:'西',divisions:[{id:'region2',name:'临安府',owner:'w'}]}};
 c.GM.activeProjects=[{id:'proj_1_a',name:'运河商队',type:'商队',status:'active',startTurn:1,progress:20,region:'顺天府',factionId:'e'},
  {id:'proj_1_b',name:'南湖社学',type:'学堂',status:'active',startTurn:1,progress:20,region:'临安府',factionId:'w'},
  {id:'proj_1_c',name:'旧案',type:'商队',status:'completed',startTurn:1,progress:100}];c.msg=[];
 c.P.playerInfo={factionId:'e',factionName:'东'};c.buildIndices();return c;
}
function ordinary(){
 const c=fixture(),g=c.GM;
 const result=c.applyAITurnChanges({_strictValidation:true,project_updates:[
  {name:'运河商队',type:'商队',status:'active',progress:39,_private:'略'},
  {name:'南湖社学',progress:13,leader:'张某'},
  {name:'旧案',progress:40},
  {name:'新案',id:'fixed',type:'工程',progress:17}
 ]});
 return plain({ok:result.ok,n:result.applied?.semantic?.project_updates,projects:g.activeProjects,report:g._turnReport,msg:c.msg});
}

const row={project:'proj_1_a',side:'e',degree:'中',reason:'越过首关'};
function reject(r){A.equal(r.ok,false,JSON.stringify(r));A.ok(!r.changed);}
function snap(c){const g=plain(c.GM);delete g._indices;return JSON.stringify(g);}
function tests(){
 // writeBack 金样桩化了落账器；以下是抽取前直接调用旧整批的结果（更新、护栏、旧案拒重开、新建）。
 A.deepEqual(ordinary(),{"ok":true,"n":3,"projects":[{"id":"proj_1_a","name":"运河商队","type":"商队","status":"active","startTurn":1,"progress":39,"region":"顺天府","factionId":"e","_lastUpdated":4},{"id":"proj_1_b","name":"南湖社学","type":"学堂","status":"active","startTurn":1,"progress":20,"region":"临安府","factionId":"w","leader":"张某","_lastUpdated":4},{"id":"proj_1_c","name":"旧案","type":"商队","status":"completed","startTurn":1,"progress":100},{"id":"fixed","startTurn":4,"status":"active","name":"新案","type":"工程","progress":17}],"report":[{"type":"project","name":"运河商队","projectType":"商队","status":"active","turn":4},{"type":"project","name":"南湖社学","turn":4},{"type":"project","name":"新案","projectType":"工程","turn":4}],"msg":[["工程","运河商队 active 39%"],["工程","南湖社学·进度倒退被拒（旧 20%→新 13%·缺 progressReason）"],["工程","南湖社学 进行中"],["工程","旧案·已结案·拒绝重写（如需重启请加 reactivate=true）"],["工程","新案 进行中 17%"]]});
 const native=fixture(),nativeRow=native.GM.activeProjects[0];
 nativeRow._confidential=true;
 A.ok(native.applyAITurnChanges({_strictValidation:true,project_updates:[{name:nativeRow.name,progress:24}]}).ok);
 A.equal(nativeRow.progress,24,'the ordinary native project rule does not use the optional public-source gate');
 A.equal(nativeRow._confidential,true,'ordinary updates do not erase the original marker');
 const c=fixture(),d=use(c),g=c.GM,before=snap(c);
 reject(d.act(row));A.equal(snap(c),before);A.ok(d.read(row.project));
 for(const bad of [{project:'运河商队'},{side:'w'},{degree:1},{degree:'大'},{progress:90},{status:'completed'},{cost:12},{reason:''}]){
  reject(d.act({...row,...bad}));A.equal(snap(c),before);
 }
 const r=d.act(row);A.ok(r.ok,JSON.stringify(r));A.equal(g.activeProjects[0].progress,25);
 A.equal(g.activeProjects[0]._lastUpdated,4);reject(d.act({...row,again:'新报'}));
 A.equal(g.activeProjects[1].progress,20);A.equal(c.msg.length,0);A.equal(g._turnReport.length,0);
 d.read('proj_1_b');A.ok(d.act({...row,project:'proj_1_b',side:'w'}).ok);A.equal(g.activeProjects[1].progress,25);
 for(const key of ['player','w'])for(const flag of ['同属','错根','错祖','易主','占领','无编号']){
  const c=fixture(),d=use(c),g=c.GM,i=key==='player'?0:1,side=i?'w':'e',foreign=i?'e':'w';
  const branch=g.adminHierarchy[key],leaf=branch.divisions[0],project=g.activeProjects[i].id;
  delete leaf.owner;const top={id:'top',name:'上级',owner:side,children:[leaf]};branch.divisions=[top];
  if(flag==='错根')branch.factionName=i?'东':'西';
  if(flag==='错祖')top.owner=foreign;
  if(flag==='易主')top.controller=foreign;
  if(flag==='占领')top.occupiedBy=foreign;
  if(flag==='无编号')delete branch.factionId;
  const before=snap(c);d.read(project);const r=d.act({...row,side,project});
  if(flag==='同属')A.ok(r.ok,JSON.stringify(r));
  else{reject(r);A.equal(snap(c),before);}
 }
 for(const mutate of [
  g=>{g.activeProjects.push({...g.activeProjects[0],id:'other'});},g=>{g.activeProjects[1].id=row.project;},
  g=>{g.activeProjects[0].status='planning';},g=>{g.activeProjects[0].status='completed';},g=>{g.activeProjects[0].progress=95;},
  g=>{g.activeProjects[0].type='工程';},g=>{g.activeProjects[0].requestId='building1';},
  g=>{g.activeProjects[0].endTurn=4;},g=>{g.activeProjects[0].startTurn=7;},g=>{g.activeProjects[0]._lastUpdated=4;},
  g=>{g.activeProjects[0].factionId='w';},g=>{g.activeProjects[0].controller='w';},g=>{delete g.activeProjects[0].factionId;},
  g=>{g.adminHierarchy.player.divisions[0].controller='w';},g=>{g.adminHierarchy.player.divisions[0].children=[{name:'某县'}];},
  g=>{g.adminHierarchy.w.children=[g.adminHierarchy.player.divisions[0]];},
  g=>{g.adminHierarchy.w=[{...g.adminHierarchy.player.divisions[0],owner:'w',currentOwner:'w'}];},
  g=>{g.adminHierarchy.w={id:'region1',name:'别州',owner:'w'};},
  g=>{g.adminHierarchy.w=[{id:'other',name:'顺天府',owner:'w'}];},
  g=>{g.adminHierarchy.w.divisions[0].counties=[{id:'region1',name:'西县'}];},
  g=>{g.adminHierarchy.player.divisions[0].districts=[{id:'old',name:'旧县'}];},
  g=>{g.adminHierarchy.w.divisions[0].name='顺天府';},g=>{g.activeProjects[0].regionId='region2';},
  g=>{g._buildingOrders=[{id:'b',req:{name:'运河商队'}}];},g=>{g.buildings=[{name:'运河商队'}];},
  g=>{g.activeProjects.unshift(...Array.from({length:10},(_,i)=>({name:'占位'+i,status:'active'})));} ]){
  const c=fixture(),d=use(c);mutate(c.GM);const s=snap(c);d.read(row.project);reject(d.act(row));A.equal(snap(c),s);A.equal(d.w.book.size(),0);
 }
 const t=fixture(),f=use(t);f.read(row.project);t.GM.activeProjects[0].leader='甲';
 const prior=snap(t);reject(f.act(row));A.equal(snap(t),prior);A.ok(f.act(row).ok);
 for(const fault of [()=>true,(old,...v)=>{old(...v);throw Error('中断');},(old,...v)=>{old(...v);v[0].cost=100;return true;},
  (old,...v)=>{old(...v);return false;}]){
  const c=fixture(),d=use(c),api=c.AIChangeApplier,old=api.advanceExistingProject;
  d.read(row.project);const prior=snap(c);api.advanceExistingProject=(...v)=>fault(old,...v);
  reject(d.act(row));A.equal(snap(c),prior);A.equal(d.w.book.size(),0);
  api.advanceExistingProject=old;A.ok(d.read(row.project));A.ok(d.act(row).ok);
 }
 console.log('PASS 旧整批对照、明确分方、先看后写、护完工线、拒营造案重叠、拒串账、异常原子回滚');
}
async function live(){
 const B=require('./smoke-start-game-data-integrity'),c=B.loadGame();
 c.P.ai.key=c.P.ai.url=c.P.ai.model='';c.fetch=async()=>{throw Error('no network');};
 if(c.TM_SaveDB){c.TM_SaveDB.save=async()=>true;c.TM_SaveDB.listChronicleRecords=async()=>[];}
 try{
  A.ok(B.attachTianqiMap(c));c.doActualStart('sc-tianqi7-1627');
  for(let i=0;i<180&&!c.__entered;i++)await new Promise(r=>setTimeout(r,30));A.ok(c.__entered);
  const g=c.GM,side=c._tmPlayerFaction(g,c.P).id;
  const project={type:'学堂',status:'active',name:'京师义学',progress:18,region:'顺天府',factionId:side};
  const result=c.applyAITurnChanges({_strictValidation:true,project_updates:[project]});A.ok(result.ok);
  const p=g.activeProjects.find(v=>v.name===project.name),id=p.id,d=use(c);
  A.ok(c._buildLongTermActionsDigest().includes('京师义学·active·进度 18%'));
  A.ok(d.read(id),c.TM.Referee.ProjectProgress.view(id).error);
  const before=JSON.stringify([g.guoku,g.neitang,g._turnReport,g.evtLog,g._buildingOrders,g.buildings,g.buildingQueue]);
  const r=d.act({...row,project:id,side,reason:'延师授业'});A.ok(r.ok,JSON.stringify(r));
  A.equal(p.progress,23);A.equal(before,JSON.stringify([g.guoku,g.neitang,g._turnReport,g.evtLog,g._buildingOrders,g.buildings,g.buildingQueue]));
  const save=plain(c._buildSaveState({format:'idb',detach:true}));
  await c.fullLoadGame({gameState:save},{source:'referee-project'});
  A.ok(c._buildLongTermActionsDigest().includes('京师义学·active·进度 23%'));
  const u=use(c);A.ok(u.read(id));reject(u.act({...row,project:id,side}));
  console.log('PASS 天启用原整批立项→按州和现有归属续推→长期摘要复读→正式存读→本轮不可重写');
 }finally{B.stop();}
}
(async()=>{if(!process.argv.includes('--live'))tests();if(!process.argv.includes('--tiny'))await live();process.exit(0);})().catch(e=>{console.error((e.stack||String(e)).slice(0,600));process.exit(1);});
