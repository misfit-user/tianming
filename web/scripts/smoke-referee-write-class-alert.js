#!/usr/bin/env node
'use strict';
const A=require('node:assert/strict'),{boot,plain}=require('./lib-referee-stub');
function use(c) {
 const R=c.TM.Referee,w=R.Writes.create(),tool=w.tools.find(t=>t.name==='classAlert');
 A.ok(tool);
 const docket=R.Docket.create([{title:'士绅临界警报'}]);docket.activate('m1');
 const seen=R.seenBook(()=>true);let round=0;
 function state(){const receiptId='r'+(++round);return {docket,round,receiptId,seen:seen.bind(receiptId,round)};}
 return {w,read(id){return R.Writes.show(state(),'classAlert:'+id);},act(data){return plain(tool.handler(data,state()));}};
}
function fixture(){
 const c=boot('http://127.0.0.1:9/v1/messages',{before:['tm-utils.js','tm-change-queue.js','tm-indices.js','tm-class-engine.js','tm-social-foundation.js','tm-native-scope.js',
  'tm-ai-change-pathutils.js','tm-ai-change-army.js','tm-ai-change-narrative.js','generated/tm-ai-change-applier.bundle.js','tm-ai-apply-deaths.js','tm-endturn-apply.js'],
  after:['tm-referee-writes.js','tm-referee-write-class-demand.js'],globals:{SettlementPipeline:{register(){}},addEB(){throw Error('不得发消息');},_dbg(){},escHtml:String,getTSText:()=>''}});
 c.GM={turn:4,chars:[],facs:[{id:'e',name:'东',isPlayer:true},{id:'w',name:'西'}],armies:[],parties:[],
  classes:[{id:'local',name:'士绅',factionId:'e',satisfaction:40,influence:62,demands:'免额外赋役·平漕价'},
   {id:'remote',name:'工匠',faction:'西',satisfaction:43,influence:33,demands:'降匠税'}],
  evtLog:[],rels:{},_turnReport:[],guoku:{money:120},neitang:{money:55},minxin:{trueIndex:70}};
 c.P.playerInfo={factionId:'e',factionName:'东'};c.buildIndices();
 for(const cl of c.GM.classes)c.TM.ClassEngine.refreshClassPhase(c.GM,cl,{turn:4});
 c.TM.ClassEngine.buildAlertPrompt(c.GM);return c;
}
const row={classId:'local',side:'e',action:'defer',reason:'据呈文记载'};
function reject(r){A.equal(r.ok,false,JSON.stringify(r));A.ok(!r.changed);}
function snap(c){const g=plain(c.GM);delete g._indices;return JSON.stringify(g);}
function tests(){
 for(const action of ['partial','defer']){
  const c=fixture(),d=use(c),g=c.GM,e=c.TM.ClassEngine;
  const old=plain(g.minxin.alerts[1]),before=plain(g.classes),prior=snap(c);reject(d.act(row));A.equal(snap(c),prior);
  A.ok(d.read('local'),c.TM.Referee.ClassAlert.view('local').error);
  for(const v of [{classId:'士绅'},{classId:'remote',side:'w'},{side:'w'},{reason:''},{reason:'甲'.repeat(121)},
   {action:'address'},{action:'无'},{resolved:true},{alertId:'class:工匠'}]){reject(d.act({...row,...v}));A.equal(snap(c),prior);}
  const r=d.act({...row,action});A.ok(r.ok,JSON.stringify(r));A.equal(d.w.book.size(),1);
  A.equal(g.minxin.alertResponseLog.length,1);A.equal(g.minxin.alertResponseLog[0].status,action==='defer'?'deferred':'partial');
  A.ok(!g.minxin.alerts[0].resolved);A.equal(g.minxin.alerts[0].responseTurn,4);A.ok(d.read('local'));
  A.deepEqual(plain(g.minxin.alerts[1]),old);A.deepEqual(plain(g.classes),before);
  reject(d.act({...row,again:'新报'}));
  const s=e.applyAlertResponses(g,[],{turn:g.turn});A.equal(s.missed,1);A.equal(g.minxin.alerts[0].missedCount,undefined);
  A.equal(g.minxin.alerts[1].missedCount,1);g.turn++;
  A.equal(e.applyAlertResponses(g,[],{turn:g.turn}).missed,2);A.equal(g.minxin.alerts[0].missedCount,1);
 }
 for(const change of ['同报','同名换代','重号','阶段改变']){
  const c=fixture(),d=use(c),g=c.GM,e=c.TM.ClassEngine;
  g.turn=5;A.ok(d.read('local'));A.ok(d.act(row).ok);
  if(change==='同名换代')g.classes[0]={...g.classes[0],id:'replacement'};
  if(change==='重号')g.classes[1].id='local';
  if(change==='阶段改变')g.classes[0].satisfaction=20;
  e.refreshClassPhase(g,g.classes[0],{turn:5});A.equal(g.minxin.alerts[0].turn,5);
  const s=e.applyAlertResponses(g,[],{turn:5});
  A.equal(s.missed,change==='同报'?1:2,change);A.equal(g.minxin.alerts[0].missedCount,change==='同报'?undefined:1);
  A.equal(g.minxin.alerts[1].missedCount,1);
 }
 for(const mutate of [g=>{g.classes[0].revoltState.turns++;},
  g=>{g.minxin.alertResponseLog=[{turn:4,alertId:'class:工匠',action:'defer'}];},g=>{g.turn++;}]){
  const c=fixture(),d=use(c);d.read('local');mutate(c.GM);const before=snap(c);reject(d.act(row));A.equal(snap(c),before);A.ok(d.act(row).ok);
 }
 for(const mutate of [
  g=>{g.classes[0]._dissolvedTurn=3;},g=>{g.classes[0].status='已解体';},
  g=>{g.minxin.alerts[0].text='来路不明';},g=>{g.minxin.alerts=[];},g=>{g.minxin.alerts.push({...g.minxin.alerts[0]});},
  g=>{g.classes[1].name=g.classes[0].name;},g=>{g.minxin.alerts[0].className='工匠';},
  g=>{g.classes[0].revoltState.phase='uprising';},g=>{g.minxin.alerts[0].resolved=true;},
  g=>{g.minxin.alerts[0].factionId='w';},g=>{g.minxin.factionName='西';},
  g=>{g.minxin.alerts[0].acknowledged=true;},g=>{g.minxin.alerts[0].note='另一条';},
  g=>{g.minxin.alerts[0].turn=2;},g=>{g.turn=7;},g=>{g.minxin.alertResponseLog={};},
  g=>{g.minxin.alertResponseLog=[{turn:4,alertId:'class:士绅',action:'defer'}];},
  g=>{g._indices.classByName.delete('士绅');},g=>{g.minxin.alertResponseLog=g.minxin.alerts;}
 ]){
  const c=fixture(),d=use(c);mutate(c.GM);const s=snap(c);d.read('local');reject(d.act(row));A.equal(snap(c),s);A.equal(d.w.book.size(),0);
 }
 for(const fault of [()=>true,(old,...v)=>{old(...v);throw Error('中断');},(old,...v)=>{old(...v);v[0].resolved=true;return true;},
  (old,...v)=>{old(...v);v[0].responseReason='错误';return true;}]){
  const c=fixture(),g=c.GM,d=use(c),ce=c.TM.ClassEngine,old=ce.answerOpenAlert;
  g.nativeWorld={classes:g.classes,parties:[],events:[],scope:{factionId:'e',classIds:['local']}};
  c.TM.NativeScope.bind(g);d.read('local');const prior=snap(c);
  ce.answerOpenAlert=(...v)=>fault(old,...v);
  reject(d.act(row));A.equal(snap(c),prior);A.equal(d.w.book.size(),0);
  ce.answerOpenAlert=old;A.ok(d.read('local'));A.ok(d.act(row).ok);A.equal(g.classes[0],g.nativeWorld.classes[0]);
 }
 console.log('PASS 首答不销警、不动旁警；同轮旧结算不误记漏答，下一轮照常；事实校验和原生回滚');
}
async function live(){
 const B=require('./smoke-start-game-data-integrity'),c=B.loadGame();
 c.P.ai.key=c.P.ai.url=c.P.ai.model='';c.fetch=async()=>{throw Error('no network');};
 if(c.TM_SaveDB){c.TM_SaveDB.save=async()=>true;c.TM_SaveDB.listChronicleRecords=async()=>[];}
 try{
  A.ok(B.attachTianqiMap(c));c.doActualStart('sc-tianqi7-1627');
  for(let i=0;i<180&&!c.__entered;i++)await new Promise(r=>setTimeout(r,30));A.ok(c.__entered);
  const cl=c.GM.classes.find(v=>v.name==='宗室'),classId=cl.id,side=c._tmPlayerFaction(c.GM,c.P).id,d=use(c);
  const ce=c.TM.ClassEngine;
  // 真实开局，设定临界条件，由旧引擎出警而不手工塞警报。
  cl.satisfaction=25;
  ce.refreshClassPhase(c.GM,cl,{turn:c.GM.turn});
  const alertId='class:'+cl.name,read=()=>c.GM.minxin.alerts.find(a=>a.id===alertId);
  A.equal(read().phase,'uprising');A.ok(d.read(classId),c.TM.Referee.ClassAlert.view(classId).error);
  const prior=JSON.stringify([cl.satisfaction,cl.influence,cl.revoltState,c.GM.parties,c.GM.minxin.alerts.filter(a=>a.id!==alertId)]);
  const r=d.act({...row,classId,side,action:'partial'});A.ok(r.ok,JSON.stringify(r));
  A.equal(JSON.stringify([cl.satisfaction,cl.influence,cl.revoltState,c.GM.parties,c.GM.minxin.alerts.filter(a=>a.id!==alertId)]),prior);
  const q=plain(read()),log=plain(c.GM.minxin.alertResponseLog),save=plain(c._buildSaveState({format:'idb',detach:true}));
  await c.fullLoadGame({gameState:save},{source:'referee-class-alert'});
  A.deepEqual(plain(read()),q);A.deepEqual(plain(c.GM.minxin.alertResponseLog),log);
  A.ok(ce.activeAlerts(c.GM).some(a=>a.id===alertId));
  const u=use(c);A.ok(u.read(classId));reject(u.act({...row,classId,side}));
  console.log('PASS 天启宗室设临界值→原阶段引擎出警→部分回应→正式存读→未销警且不重答');
 }finally{B.stop();}
}
(async()=>{if(!process.argv.includes('--live'))tests();if(!process.argv.includes('--tiny'))await live();process.exit(0);})().catch(e=>{console.error((e.stack||String(e)).slice(0,600));process.exit(1);});
