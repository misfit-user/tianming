'use strict';
const assert=require('node:assert/strict');
const {strategyFixture}=require('./lib-local-strategy-fixture');
const {fixture}=require('./lib-npc-action-fixture');
const u=fixture(); u.setTimeout=()=>0;u.localStorage={getItem:()=>null,setItem(){}};u.load('tm-utils.js');
function choose(high,km=34){
 const c=strategyFixture({modules:['tm-battle-contract.js']}),g=c.GM;c.createSubRng=u.createSubRng;c._rngState={seed:"opportunity-1"};
 c.getTimeRatio=()=>1/360;
 c.region('gate').garrisonRequired=6000; // 测三千轻骑时留住九千步军，不能依赖另一处孤军。
 c.region('fort').underSiege=false;c.region('fort').borderRisk=0;
 const n=c.region('neighbor'),p={...n,id:'neighbor2',name:'西城',geographicCenter:[100,30.5],center:[0,8],aliases:[]};
 n.name='东城';g.mapData.regions.push(p);
 for(const t of [n,p]){const dist=t===p?km:34;
   c.region('gate').routeEdges.push({to:t.id,km:dist}); c.region('gate').neighbors.push(t.id);
   t.routeEdges=[{to:'gate',km:dist}];t.neighbors=['gate'];
   t.fortLevel=t.name===high?5:0;
   const guard=c.force('guard'+t.id,t.name+'守军',t.name,'步兵',2000,{factionId:'fb',faction:'乙国',commander:'乙代表',commanderId:'b'});
   g.armies.push(guard);c.TMMapLocations.sync(guard,'army',g);
 }
 g.mapData={...g.mapData};
 g.activeWars=[{id:'war',attacker:'甲国',defender:'乙国'}];
 return c;
}

let ok=0;
function test(title,f){f();ok++;console.log('PASS',title);}
const order=c=>c.plan().choices.find(x=>x.kind==='campaign'&&x.orgId==='fa');
const options=c=>c.plan().ranked.filter(x=>x.kind==='campaign'&&x.track.armyId==='horse');
test('两城调换工事后进军随之换向，三十二个同场战果对照，不读取未报守军',()=>{
 for(const high of ['东城','西城']){
  const c=choose(high),g=c.GM;
  c.army('horse').supplyDays=20;
  const before=JSON.stringify(g),chosen=order(c),both=options(c);
  assert.equal(JSON.stringify(g),before);assert.equal(both.length,2);
  assert.equal(chosen.track.destination,high==='东城'?'西城':'东城');assert.equal(chosen.campaign.defenders,null);
  assert.match(both.find(o=>o.track.destination===high).blocked,/险关/);
  const summary={};
  for(let i=1;i<=32;i++)for(const o of both){
   const city=c.region(o.track.destinationId),guard=c.army('guard'+city.id);
   const result=c.BattleEngine.resolve({...c.army(o.track.armyId)},{...guard},{forceCompute:true,terrain:'plains',season:'春',battleId:'counterfactual-'+i,fortLevel:city.fortLevel});
   summary[city.fortLevel+'级'+result.verdict]=(summary[city.fortLevel+'级'+result.verdict]||0)+1;
   if(city.name===high)assert.equal(result.verdict,'败北');else assert(['小胜','大胜'].includes(result.verdict));
  }
  console.log('PAIRED',high,chosen.track.destination,JSON.stringify(summary));
  const digest=()=>JSON.stringify(options(c).map(o=>[o.subject,o.score,o.campaign]));
  const prior=digest();c.army('guardneighbor').soldiers=96000;c.army('guardneighbor2').soldiers=1;
  g.armies.reverse();g.mapData.regions.reverse();assert.equal(digest(),prior);
  assert.equal(c.apiAttempts.length,0);
 }
});
test('城防来自公开工事，隐藏工事与未经核实的驻军不影响决定，程序不猜敌方私账',()=>{
 const c=choose('东城'),g=c.GM,e=c.region('neighbor');e.fortHidden=true;
 assert.equal(options(c).find(x=>x.subject==='neighbor').campaign.fort,0);
 g.adminHierarchy={fb:{divisions:[{id:'neighbor',name:'东城',fortLevel:4,hidden:true}]}};
 assert.equal(options(c).find(x=>x.subject==='neighbor').campaign.fort,0);
 e.fortHidden=false;e.fortLevel=0;g.adminHierarchy.fb.divisions[0].hidden=false;
 assert.equal(options(c).find(x=>x.subject==='neighbor').campaign.fort,4);
 assert.equal(order(c)?.track.destination,'西城');
});
test('敌方治所、辎重枢纽及公开守军会改变目标，已知兵力悬殊则暂缓',()=>{
 const c=choose('');c.fb.capital='西城';assert.equal(order(c).track.destination,'西城');
 c.fb.capital='';c.region('neighbor2').supplyDepot=true;assert.equal(order(c).campaign.aim,'压迫粮道');
 c.region('neighbor2').publicGarrison=10000;assert.equal(order(c).track.destination,'东城');
 c.region('neighbor').publicGarrison=8000;assert.equal(order(c),undefined);
 c.region('neighbor2').garrisonHidden=true;assert.equal(order(c).track.destination,'西城');
});
test('单向道路与往返余粮分别复核，只有到城的口粮不能发起战役',()=>{
 const c=choose('西城'),g=c.GM,e=c.region('neighbor');
 c.army('horse').supplyDays=2;assert(!order(c));assert(options(c).some(o=>o.blocked.includes('往返')));
 c.army('horse').supplyDays=3;assert.equal(order(c).campaign.required,3);
 e.routeEdges=[];e.neighbors=[];g.mapData={...g.mapData};
 assert.equal(order(c),undefined);assert(options(c).some(o=>o.blocked.includes('退路')));
});
test('接令前守备加固要明复不行，行军途中余粮不足不能先越境',()=>{
 for(const pending of [true,false]){
  const c=choose('西城'),g=c.GM,a=c.army('horse');
  if(pending)a.commandChain={mode:'receipt',custodians:[{characterId:'l'}],dispatchDays:1};
  assert.equal(c.tick().accepted,1);
  if(pending)c.region('neighbor').fortLevel=5;else a.supplyDays=2;
  c.advance();c.tick();
  assert.equal(a.location,'边镇');assert(!g.marchOrders?.length);
  if(pending)assert.equal(g.commandOrders[0].status,'refused');else assert.match(a._localMarchStop.reason,/不足以进退/);
 }
});
test('抵达、据城、撤退逐次核实，易主必须由战果入口另行决定',()=>{
 for(const win of [false,true]){
  const c=choose('西城'),g=c.GM;g.armies=g.armies.slice(0,3);
  c.tick();c.advance();c.tick();const ledger=g._npcActionState.localStrategy;
  assert.equal(c.army('horse').location,'东城');assert.equal(ledger.active[0].stage,'in_field');
  assert.equal(c.region('neighbor').owner,'fb');assert(!ledger.recent.some(e=>e.kind==='campaign'&&e.outcome==='completed'));
  if(win)c.region('neighbor').currentOwner=c.region('neighbor').owner='fa';
  c.advance();c.tick();
  if(win){assert(ledger.recent.some(e=>e.kind==='campaign'&&e.outcome==='completed'));assert(!g.marchOrders?.length);}
  else{
   assert(ledger.recent.some(e=>e.kind==='campaign'&&e.withdrawal&&e.outcome==='failed'));
   assert.equal(g.marchOrders[0].localDirective.kind,'withdraw');assert.equal(c.army('horse').location,'东城');
   c.advance();c.tick();assert.equal(c.army('horse').location,'边镇');assert.equal(c.region('neighbor').owner,'fb');
   assert(ledger.recent.some(e=>e.kind==='withdraw'&&e.outcome==='completed'));
  }
 }
});
test('低比例但有余粮允许游戏内既有回营流程，边连接口径一致',()=>{
 const c=choose('西城'),g=c.GM;g.armies=g.armies.slice(0,3);
 c.tick();c.advance();c.tick();
 const a=c.army('horse');assert.equal(a.location,'东城');
 a.supply=20;a.supplyRatio=.20;a.supplyDays=6;
 c.advance();c.tick();assert(g.marchOrders.some(m=>m.localDirective?.kind==='withdraw'&&m.status==='marching'));
 c.advance();c.tick();assert.equal(a.location,'边镇');
 assert.equal(c.TM.FieldReports.adjacent({routeEdges:[{target:'side',available:true}]},{id:'side',name:'侧营'}),true);
 assert.equal(c.TM.FieldReports.adjacent({neighbors:['侧营']},{id:'side',name:'侧营'}),true);
 assert.equal(c.TM.FieldReports.adjacent({routeEdges:[{target:'side',available:false}],neighbors:['侧营']},{id:'side',name:'侧营'}),false);
 assert.equal(c.apiAttempts.length,0);
});
test('哨报按地点与敌我隔开，有使程、有失效日，未到的回报和隐藏兵力不进入判断',()=>{
 const c=choose(''),g=c.GM,F=c.TM.FieldReports;
 c.army('guardneighbor2').soldiers=24000;c.army('guardneighbor').hidden=true;
 const secret=c.region('neighbor'),other=c.region('neighbor2');
 F.tick(g);const records=JSON.stringify(g._npcActionState.fieldReports);
 assert.equal(F.estimate(g,c.fa,secret),null);assert.equal(F.estimate(g,c.fa,other),null);
 F.tick(g);assert.equal(JSON.stringify(g._npcActionState.fieldReports),records);
 c.advance();const x=F.estimate(g,c.fa,other);
 assert(x.low<=24000&&x.high>24000&&x.source==='patrol');
 assert.equal(F.estimate(g,c.fa,secret).estimate,null);assert.equal(F.estimate(g,c.fb,other),null);
 assert(!records.includes('guardneighbor2守军'));
 const constrained=options(c).find(o=>o.track.destination==='西城');
 assert(constrained.blocked.includes('强攻'));assert.equal(constrained.campaign.source,'patrol');
 c.army('guardneighbor2').soldiers=100;assert.deepEqual(F.estimate(g,c.fa,other),x);
 const f=JSON.parse(JSON.stringify(g));f.mapData.regions.find(t=>t.id===other.id).currentOwner='fa';
 assert.equal(F.estimate(f,c.fa,f.mapData.regions.find(t=>t.id===other.id)),null);
 c.TM.SimTime.ensure(g).currentDay=x.expires+1;assert.equal(F.estimate(g,c.fa,other),null);
});
test('后营先接防，主力须等实兵到达才可出击，临时告急则先守住自家阵地',()=>{
 for(const crisis of [false,true]){
  const c=choose('西城'),g=c.GM,post=c.region('gate');post.garrisonRequired=6000;
  c.region('neighbor').publicGarrison=8000;c.army('foot').supplyDays=16;
  const reserve=c.force('reserve','后营守军','后营','步兵',3600,{supplyDays:14});
  g.armies.push(reserve);c.TMMapLocations.sync(reserve,'army',g);
  const p=c.plan(),first=p.choices.find(o=>o.orgId==='fa');
  assert(first?.track?.rotationFor==='foot',JSON.stringify(p.ranked.map(x=>[x.id,x.blocked])));
  assert.equal(first.track.armyId,'reserve');assert.equal(first.track.destination,'边镇');
  assert.equal(new Set(p.ranked.map(o=>o.id)).size,p.ranked.length);
  assert.equal(c.tick().accepted,1);assert.equal(c.army('foot').destination||'','');
  if(crisis){post.underSiege=true;post.borderRisk=100;}
  for(let d=0;d<6&&c.army('reserve').regionId!=='gate';d++){
   assert(!order(c));c.advance();c.tick();
  }
  assert.equal(c.army('reserve').regionId,'gate');
  if(crisis)assert.equal(c.army('foot').destination||'','');else assert.equal(c.army('foot').destination,'东城');
  assert.equal(c.apiAttempts.length,0);
 }
});
console.log('PASS campaign',ok);
