#!/usr/bin/env node
'use strict';
const A=require('node:assert/strict'),{boot,plain}=require('./lib-referee-stub');
function use(c) {
 const R=c.TM.Referee,w=R.Writes.create(),tool=w.tools.find(t=>t.name==='classDemand');
 A.ok(tool);
 const docket=R.Docket.create([{title:'掌握士绅诉求'}]);docket.activate('m1');
 const seen=R.seenBook(()=>true);let round=0;
 function state(){const receiptId='r'+(++round);return {docket,round,receiptId,seen:seen.bind(receiptId,round)};}
 return {w,read(id){return R.Writes.show(state(),'classDemand:'+id);},act(data){return plain(tool.handler(data,state()));}};
}
function fixture(){
 const c=boot('http://127.0.0.1:9/v1/messages',{before:['tm-utils.js','tm-change-queue.js','tm-indices.js','tm-social-foundation.js','tm-native-scope.js',
  'tm-ai-change-pathutils.js','tm-ai-change-army.js','tm-ai-change-narrative.js','generated/tm-ai-change-applier.bundle.js','tm-ai-apply-deaths.js','tm-endturn-apply.js'],
  after:['tm-referee-writes.js','tm-referee-write-class-demand.js'],globals:{SettlementPipeline:{register(){}},addEB(){throw Error('不得发消息');},_dbg(){},escHtml:String,getTSText:()=>''}});
 c.GM={turn:4,chars:[],facs:[{id:'e',name:'东',isPlayer:true},{id:'w',name:'西'}],armies:[],parties:[],
  classes:[{id:'local',name:'士绅',factionId:'e',satisfaction:40,influence:62,demands:'免额外赋役·平漕价'},
   {id:'remote',name:'工匠',faction:'西',satisfaction:43,influence:33,demands:'降匠税'}],
  evtLog:[],rels:{},_turnReport:[],guoku:{money:120},neitang:{money:55},minxin:{trueIndex:70}};
 c.P.playerInfo={factionId:'e',factionName:'东'};c.buildIndices();return c;
}
const row={classId:'local',side:'e',demand:'请减本地徭役',reason:'据呈文记载'};
function reject(r){A.equal(r.ok,false,JSON.stringify(r));A.ok(!r.changed);}
function snap(c){const g=plain(c.GM);delete g._indices;return JSON.stringify(g);}
function tests(){
 for(const full of [true,false]){
  const c=fixture(),g=c.GM,d=use(c),cls=g.classes[0],sf=c.TM.SocialFoundation;
  cls.demands=full?'甲·乙·丙·丁':'甲·乙·丙';
  const tick=()=>{g._socialStructInputs={turn:g.turn,taxFactor:1.3,disasterShare:0.28,warShare:0.31,corruption:63,arrearsMonths:0};sf.tick(g,c.P);};
  tick();A.equal(cls._agenda.items.length,full?8:7);
  if(!full)A.ok(sf.setAiDemand(g,cls,'原补充'));
  A.equal(cls._agenda.items.length,8);
  A.ok(d.read('local'));const before=snap(c),r=d.act(row);
  if(full){reject(r);A.equal(snap(c),before);}
  else {A.ok(r.ok,JSON.stringify(r));A.equal(cls._agenda.items.find(x=>x.id==='ai:demand').text,row.demand);}
  g.turn++;tick();A.equal(cls._agenda.items.length,8);A.ok(use(c).read('local'));
  A.equal(cls._agenda.items.find(x=>x.id==='seed:0').text,'甲');
 }
 {
  const c=fixture(),g=c.GM,d=use(c);
  g.nativeWorld={classes:g.classes,parties:[],events:[],scope:{factionId:'e',classIds:['local']}};
  c.TM.NativeScope.bind(g);
  A.equal(c.applyAITurnChanges({_landClassDemand:true,_strictValidation:true,class_changes:[{...row,expected:'旧'}]}).ok,false);
  A.equal(g.classes[0],g.nativeWorld.classes[0]);A.ok(d.read('local'));
  const r=d.act(row);A.ok(r.ok,JSON.stringify(r));A.equal(g.nativeWorld.classes[0].currentDemand,row.demand);
 }
 const c=fixture(),d=use(c),cls=c.GM.classes[0],unrelated=plain(c.GM.classes[1]),prior=snap(c);
 reject(d.act(row));A.equal(snap(c),prior);
 for (const extra of [{classId:'士绅'},{side:'w'},{classId:'remote'},{demand:'免额外赋役'},{demand:' '},{demand:'甲'.repeat(61)},{status:'新立'},{satisfaction_delta:12}]){
  reject(d.act({...row,...extra}));A.equal(snap(c),prior);
 }
 const r=d.act(row);A.ok(r.ok&&r.changed,JSON.stringify(r));A.equal(cls.currentDemand,row.demand);A.deepEqual(plain(cls._seedDemands),['免额外赋役','平漕价']);
 A.equal(cls._agenda.items.length,3);A.deepEqual(plain(c.GM.classes[1]),unrelated);A.equal(cls.satisfaction,40);A.equal(c.GM.minxin.trueIndex,70);
 const next={...row,demand:'请按实收上供'};reject(d.act(next));reject(d.act({...row,again:'重复'}));
 cls._agenda.items.push({id:'struct:tax',kind:'tax',text:'结构性税负',urgency:3,sinceTurn:4,source:'local'});
 const change={...next,again:'呈文更正'};reject(d.act(change));
 const changed=d.act(change);A.ok(changed.ok,JSON.stringify(changed));
 A.equal(cls.currentDemand,'结构性税负');A.equal(cls._agenda.items.length,4);A.equal(cls._agenda.items[2].text,change.demand);
 A.equal(d.w.book.size(),2);
 d.read('remote');A.ok(d.act({...row,classId:'remote',side:'w'}).ok);
 for(const mutate of [
  c=>{c.GM.classes[1].name='士绅';},
  c=>{c.GM._indices.classByName.delete('士绅');},
  c=>{c.GM.classes[0]={...c.GM.classes[0]};},
  c=>{c.GM.classes[0].faction='西';},
  c=>{c.GM.classes[0].demands='甲·乙·丙·丁·戊';},
  c=>{c.GM.classes[0]._agenda={items:[]};},
  c=>{c.GM.classes[0].demands=[{text:'不可转成字符串'}];},
  c=>{Object.assign(c.GM.classes[0],{_seedDemands:['还原本位'],_agenda:{items:[]}});},
  c=>{Object.assign(c.GM.classes[0],{_seedDemands:['还原本位'],_agenda:{items:[{id:'seed:0',source:'seed',kind:'seed',text:'换掉本位'}]}});},
  c=>{delete c.GM.classes[0].factionId;c.GM.adminHierarchy={player:{factionId:'w'}};},
  c=>{c.GM.classes[0]._seedDemands=[];c.GM.classes[0]._agenda={items:[{id:'ai:demand',kind:'seed',text:'政令'}]};},
  c=>{const sf=c.TM.SocialFoundation,orig=sf.setAiDemand;sf.setAiDemand=(g,...a)=>g===c.GM?true:orig(g,...a);},
  c=>{const sf=c.TM.SocialFoundation,orig=sf.setAiDemand;sf.setAiDemand=(g,...a)=>{orig(g,...a);if(g===c.GM)g.classes[1].satisfaction--;return true;};},
  c=>{const sf=c.TM.SocialFoundation,orig=sf.setAiDemand;sf.setAiDemand=(g,...a)=>{orig(g,...a);if(g===c.GM)throw Error('注入中断');return true;};}
 ]){
  const t=fixture();mutate(t);const u=use(t);u.read('local');const snap0=snap(t);
  reject(u.act(row));A.equal(snap(t),snap0);A.equal(u.w.book.size(),0);
 }
 console.log('PASS 现成槽更新、本位和结构原样保留；编号归属、过期事实、同件重复、坏账及假成功/串账/抛错回滚');
}
async function live(){
 const B=require('./smoke-start-game-data-integrity'),c=B.loadGame();
 c.P.ai.key=c.P.ai.url=c.P.ai.model='';c.fetch=async()=>{throw Error('no network');};
 if(c.TM_SaveDB){c.TM_SaveDB.save=async()=>true;c.TM_SaveDB.listChronicleRecords=async()=>[];}
 try{
  A.ok(B.attachTianqiMap(c));c.doActualStart('sc-tianqi7-1627');
  for(let i=0;i<180&&!c.__entered;i++)await new Promise(r=>setTimeout(r,30));A.ok(c.__entered);
  const cl=c.GM.classes.find(v=>v.name==='宗室'),classId=cl.id,side=c._tmPlayerFaction(c.GM,c.P).id,d=use(c);
  A.ok(d.read(classId),JSON.stringify(c.TM.Referee.ClassDemand.view(classId).error));
  const prior=JSON.stringify([cl.satisfaction,cl.influence,c.GM.parties,c.GM.minxin]);
  const r=d.act({...row,classId,side,demand:'请核查历年欠禄'});A.ok(r.ok,JSON.stringify(r));
  A.equal(JSON.stringify([cl.satisfaction,cl.influence,c.GM.parties,c.GM.minxin]),prior);
  const q=plain(cl._agenda),save=plain(c._buildSaveState({format:'idb',detach:true}));
  await c.fullLoadGame({gameState:save},{source:'referee-demand-smoke'});
  const re=c.GM.classes.find(v=>v.id===classId);A.deepEqual(plain(re._agenda),q);
  A.ok(use(c).read(classId));console.log('PASS 天启真实宗室补充诉求，阶层数值与党派民心不改，正式存读保留补充槽');
 }finally{B.stop();}
}
(async()=>{if(!process.argv.includes('--live'))tests();if(!process.argv.includes('--tiny'))await live();process.exit(0);})().catch(e=>{console.error((e.stack||String(e)).slice(0,600));process.exit(1);});
