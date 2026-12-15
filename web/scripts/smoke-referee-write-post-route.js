#!/usr/bin/env node
'use strict';
const A=require('node:assert/strict'),{plain}=require('./lib-referee-stub');
function use(c) {
 const R=c.TM.Referee,w=R.Writes.create(),tool=w.tools.find(t=>t.name==='postRoute');
 A.ok(tool);
 const docket=R.Docket.create([{title:'核实驿路通阻'}]);docket.activate('m1');
 const seen=R.seenBook(()=>true);let round=0;
 function state(){const receiptId='r'+(++round);return {docket,round,receiptId,seen:seen.bind(receiptId,round)};}
 return {w,read(id){return R.Writes.show(state(),'postRoute:'+id);},act(data){return plain(tool.handler(data,state()));}};
}
function reject(r){A.equal(r.ok,false,JSON.stringify(r));A.ok(!r.changed);}
function penalty(tracker,g,regionName){return tracker._executionContext(g,{regionName,measures:[]}).routePenalty;}
function testPenalty(){
 const tracker=require('../tm-minxin-commitment-tracker.js');
 const g={_routeDisruptions:[{route:'青州驿路',severity:95,resolved:true},{route:'青州驿路',severity:40},{route:'扬州驿路'}]};
 A.equal(penalty(tracker,g,'青州'),0.4);g._routeDisruptions[1].resolved=true;
 A.equal(penalty(tracker,g,'青州'),0);A.equal(penalty(tracker,g,'扬州'),0.6);
}
async function live(){
 const B=require('./smoke-start-game-data-integrity'),c=B.loadGame();
 c.P.ai.key=c.P.ai.url=c.P.ai.model='';c.fetch=async()=>{throw Error('no network');};
 if(c.TM_SaveDB){c.TM_SaveDB.save=async()=>true;c.TM_SaveDB.listChronicleRecords=async()=>[];}
 try{
  A.ok(B.attachTianqiMap(c));c.doActualStart('sc-tianqi7-1627');
  for(let i=0;i<180&&!c.__entered;i++)await new Promise(r=>setTimeout(r,30));A.ok(c.__entered);
  const api=c.TM.Referee.PostRoute,tracker=c.TM.MinxinCommitmentTracker,leaves=c.TM.RevoltCases.realmLeaves(c.GM);
  const valid=leaves.map(L=>L.node.id).filter(id=>!api.view(id).error);
  A.ok(valid.length>=2,'天启本方可识州：'+valid.length+'，首州：'+JSON.stringify(api.view(leaves[0].node.id).error));
  const region=leaves.find(L=>L.node.name==='顺天府').node.id,sibling=leaves.find(L=>L.node.name==='保定府').node.id;
  const view=api.view(region),name=view.division.name,side=view.side,d=use(c);
  const row={region,side,action:'block',reason:'保定府来报，顺天府驿桥毁，邻府道路仍通'},fix={...row,action:'restore',reason:'驿使已验桥通报'};
  const blocked=()=>c._ltIsRouteBlocked(name,'远方'),score=()=>penalty(tracker,c.GM,name);
  const ledger=()=>JSON.stringify(c.GM._routeDisruptions||[]),initial=ledger();
  A.equal(blocked(),false);A.equal(score(),0);
  reject(d.act(row));A.ok(d.read(region));
  for(const extra of [{side:'外方'},{region:name},{region:sibling},{action:'restore'},{action:'立法'},{route:name},{resolved:true},{severity:80},{reason:' '},{reason:'甲'.repeat(121)}]){
   reject(d.act({...row,...extra}));A.equal(ledger(),initial);
  }
  const tile=c.GM.mapData.regions.find(v=>v.id===view.division.mapAccounting.logicalRegionId);
  for(const k of ['controller','currentOwner','occupiedBy','ownerKey','currentOwnerKey','controllerKey','stableFactionId','stableOwnerKey','factionName','ownerName']){
   const original=tile[k];tile[k]=c.GM.facs.find(f=>f&&f.id!==side).id;
   reject(d.act(row));A.equal(ledger(),initial);A.ok(c.TM.Referee.PopulationLoss.view(region).error);
   if(original===undefined) delete tile[k];else tile[k]=original;
  }
  for(const key of ['controller','occupiedBy','sovereignFactionId']){
   const old=view.division[key]; view.division[key]='别方';reject(d.act(row));A.equal(ledger(),initial);
   if(old===undefined) delete view.division[key];else view.division[key]=old;
  }
  const admin=c.GM.adminHierarchy;admin.duplicateFixture={factionId:side,divisions:[view.division]};
  reject(d.act(row));A.equal(ledger(),initial);delete admin.duplicateFixture;
  for(const shape of [{subRegions:[{id:'child'}]},{children:[],divisions:[{id:'child'}]}]){
   const node=view.division,original={...node};Object.assign(node,shape);
   reject(d.act(row));A.equal(ledger(),initial);
   for(const k of Object.keys(shape))if(k in original)node[k]=original[k];else delete node[k];
  }
  const app=c.TM.Endturn.AI.apply,real=app.landPostDisruption;
  for (const fault of [()=>true,(...a)=>{real(...a);throw Error('注入中断');},(...a)=>{real(...a);c.GM._routeDisruptions[0].reason='偷换';return true;}]){
   app.landPostDisruption=fault;reject(d.act(row));A.equal(ledger(),initial);A.equal(d.w.book.size(),0);A.equal(score(),0);
  }
  app.landPostDisruption=real;
  const evtCount=(c.GM.evtLog||[]).length;
  const r=d.act(row);A.ok(r.ok&&r.changed,JSON.stringify(r));A.equal(d.w.book.size(),1);
  A.equal(blocked(),true);A.equal(c._ltIsRouteBlocked('远方',region),true);A.equal(c._ltIsRouteBlocked('远方',sibling),false);A.equal(score(),0.6);
  A.equal(penalty(tracker,c.GM,'保定府'),0);A.equal(penalty(tracker,c.GM,''),0);A.equal(penalty(tracker,c.GM,region),0.6);
  A.equal((c.GM.evtLog||[]).length,evtCount);reject(d.act({...row,again:'重复'}));
  const here={
   fromLocation:c.GM.chars.find(v=>v.name==='朱由检').location,
   toLocation:c.GM.chars.find(v=>v.name==='周皇后').location
  };
  for(const loc of [tile.id,'京师',here.fromLocation,here.toLocation]){
   A.equal(c._ltIsRouteBlocked(loc,'远方'),true,loc);
   A.equal(penalty(tracker,c.GM,loc),0.6,loc);
  }
  A.equal(c._ltIsSafePath(here),false);
  const W=c.TM.Referee.Writes,owner=W.placeOwnership;let checks=0;
  W.placeOwnership=(...args)=>{checks++;return owner(...args);};
  const batch={},started=performance.now();
  for(const v of c.GM.chars)c._ltIsRouteBlocked(v.location,'远方',batch);
  A.equal(checks,1);A.equal(c._ltIsRouteBlocked(here.fromLocation,'远方',batch),true);
  console.log('天启 '+c.GM.chars.length+' 名传书端点，1 次验属 '+Math.round(performance.now()-started)+' ms');
  W.placeOwnership=owner;
  for(const loc of ['京师之外','京师·保定府','保定府','宣府塞外牧地','远方']) A.equal(c._ltIsRouteBlocked(loc,'远方'),false,loc);
  const activeCell=c.GM.mapData.regions.find(r=>r.id===tile.id),priorIds=activeCell.accountingLeafIds;
  activeCell.accountingLeafIds=priorIds.concat('旁叶');A.equal(c._ltIsRouteBlocked('京师','远方'),false);activeCell.accountingLeafIds=priorIds;
  const landed=ledger(),save=plain(c._buildSaveState({format:'idb',detach:true}));
  await c.fullLoadGame({gameState:save},{source:'referee-route-smoke'});
  A.equal(ledger(),landed);A.equal(blocked(),true);A.equal(score(),0.6);
  const e=use(c);A.ok(e.read(region));
  // 相邻政权的完整州名或同词根不是这州。沿用三套官本中曾被模糊匹配误伤的地名。
  const node=api.view(region).division,mark0=c.GM._routeDisruptions.at(-1),beforeMark={...mark0},oldName=node.name;
  for (const [mine,other] of [['宣府镇','宣府塞外牧地'],['河中府','湄公河中游诸部'],['新州','金燕云新州'],['延安府','延安'],['建昌军','建昌府']]){
   const collision=c.TM.Referee.Writes.find('place',mine).it;
   const existing=collision&&collision.name; if (collision) collision.name='临时重名避让';
   node.name=mine;mark0.from=mark0.to=mine;mark0.route=mine+'驿路';
   A.equal(c._ltIsRouteBlocked(mine,'远方'),true);A.equal(c._ltIsRouteBlocked(other,'远方'),false);
   A.equal(penalty(tracker,c.GM,other),0);A.equal(penalty(tracker,c.GM,mine),0.6);
   node.name=oldName;if(collision)collision.name=existing;
  }
  Object.assign(mark0,beforeMark);
  const mark=c.GM._routeDisruptions.at(-1),source=mark.source;
  mark.source='revolt-guerrilla';reject(e.act(fix));A.equal(mark.resolved,false);
  delete mark.source;reject(e.act(fix));A.equal(mark.resolved,false);mark.source=source;
  c.GM._routeDisruptions.push({...mark,source:'other',id:'old1'});reject(e.act(fix));A.ok(blocked());c.GM._routeDisruptions.pop();
  const oldId=mark.id;mark.id+='-新';reject(e.act(fix));reject(e.act(fix));A.ok(blocked());mark.id=oldId;
  mark.revoltIds=['混入民变'];reject(e.act(fix));A.ok(blocked());delete mark.revoltIds;
  mark.reason+='（复查）';reject(e.act(fix));A.ok(blocked());
  const restored=e.act(fix);A.ok(restored.ok&&restored.changed,JSON.stringify(restored));
  A.equal(blocked(),false);A.equal(score(),0);A.equal(mark.resolved,true);
  A.equal(c._ltIsSafePath(here),true);A.equal(penalty(tracker,c.GM,here.fromLocation),0);
  A.equal(mark.resolution,fix.reason);A.equal(mark.reason,row.reason+'（复查）');reject(e.act(fix));
  const restoredLedger=ledger(),save2=plain(c._buildSaveState({format:'idb',detach:true}));
  await c.fullLoadGame({gameState:save2},{source:'referee-route-smoke'});
  A.equal(ledger(),restoredLedger);A.equal(blocked(),false);A.equal(score(),0);
  console.log('PASS 天启实账 '+name+' 阻断→存载→复通→存载：传书双向、民心执行阻力 0→0.6→0；旧报和民变不冒领、错账回滚');
 }finally{B.stop();}
}
testPenalty();
live().then(()=>process.exit(0)).catch(e=>{console.error((e.stack||String(e)).slice(0,900));process.exit(1);});
