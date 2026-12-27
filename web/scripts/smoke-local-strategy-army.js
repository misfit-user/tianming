'use strict';
const {strategyFixture}=require('./lib-local-strategy-fixture');
const assert=require('node:assert/strict');
let n=0;
function test(name,fn){fn();n++;console.log('PASS '+name);}
function commandWorld(){
  const c=strategyFixture();
  c.army('horse').commandChain={mode:'receipt',custodians:[{characterId:'l'}],dispatchDays:1};
  return c;
}
test('三天援期、断路、粮尽、留守、换序都以可执行方案为准',()=>{
  const c=strategyFixture(),g=c.GM,base=JSON.stringify(g);
  const choice=()=>c.plan().choices.map(o=>o.track?.armyId).join();
  assert.equal(choice(),'horse');assert.equal(JSON.stringify(g),base,'planning has no side effects');
  g.armies.reverse();g.chars.reverse();g.facs.reverse();assert.equal(choice(),'horse');
  c.army('horse').supplyDays=1;assert.equal(choice(),'');
  c.region('fort').defenseDays=5;assert.equal(choice(),'foot');
  c.army('foot').state='marching';assert.equal(choice(),'');
  c.army('foot').state='garrison';c.army('foot').supply=0;assert.equal(choice(),'');
  c.army('foot').supply=95;c.army('horse').destroyed=true;c.fa.capital='边镇';assert.equal(choice(),'');
  assert.equal(c.apiAttempts.length,0);
});
test('正式过回合账头不重复下令，行军确实按日推进，存读后只认本令抵达',()=>{
  const c=strategyFixture({modules:['tm-endturn-apply.js']});
  const apply=c.TM.Endturn.AI.apply;
  function step(){apply.advancePoliticalLedger(true);apply.settlePoliticalLedger();}
  step();const g=c.GM;assert.equal(g.marchOrders.length,1);const source=g.marchOrders[0].sourceActionId;
  assert.equal(g.facs[0].aiStrategy.goals[0].status,'active');step();assert.equal(g.marchOrders.length,1);
  assert.equal(c.army('horse').location,'边镇');c.advance();step();assert.notEqual(c.army('horse').location,'关城');
  c.GM=JSON.parse(JSON.stringify(c.GM));c.advance();step();
  assert.equal(c.army('horse').location,'关城');assert.equal(c.army('horse')._arrivalSourceActionId,source);
  assert.equal(c.GM._npcActionState.localStrategy.active.length,0);
  assert.equal(c.GM.facs[0].aiStrategy.goals[0].status,'achieved');
  assert.equal(c.GM.armies.reduce((s,a)=>s+a.soldiers,0),37000);assert.equal(c.apiAttempts.length,0);
});
test('已发令、掌兵者确认、出发、抵达分开，候命期间不得抽调同军',()=>{
  const c=commandWorld();const r=c.tick();assert.equal(r.actions[0].outcome,'waiting');
  assert.equal(c.GM.commandOrders[0].status,'pending');assert(!c.GM.marchOrders?.length);
  assert.equal(c.tick().skipped,'already_evaluated');
  c.advance();const r2=c.tick();assert.equal(r2.actions[0].outcome,'started');assert.equal(c.GM.commandOrders[0].status,'executed');
  assert.equal(c.GM.marchOrders[0].sourceActionId,r2.actions[0].actionId);
  c.advance();c.tick();c.advance();c.tick();assert.equal(c.army('horse').location,'关城');
  assert.equal(c.GM._npcActionState.localStrategy.recent.at(-1).outcome,'completed');
});
test('积欠导致拒令，另军有时间时改派，粮缺则先候复',()=>{
  const c=commandWorld();c.tick();c.army('horse').loyalty=10;c.army('horse').payArrearsMonths=4;
  c.advance();c.tick();assert.equal(c.GM.commandOrders[0].status,'refused');assert(!c.GM.marchOrders?.length);
  c.region('fort').defenseDays=5;c.advance();c.tick();assert.equal(c.GM.marchOrders[0].armyId,'foot');
  assert(c.GM._npcActionState.localStrategy.experience.some(e=>e.weight<0));
  const d=commandWorld();d.region('fort').defenseDays=4;d.army('foot').supply=0;d.tick();d.army('horse').supplyDays=1;d.advance();d.tick();
  assert.equal(d.GM.commandOrders[0].status,'delayed');assert(!d.GM.marchOrders?.length);
  d.army('horse').supplyDays=5;d.advance();d.tick();assert.equal(d.GM.marchOrders[0].armyId,'horse');
});
test('不越权代掌兵者或玩家答复，关闭时不创建计划',()=>{
  for(const key of ['imprisoned','captured','dead','isPlayer']){
    const c=commandWorld();c.tick();c.liaison[key]=true;c.advance();c.tick();assert(!c.GM.marchOrders?.length);
  }
  const c=strategyFixture();c.a.isPlayer=true;assert(!c.plan().choices.length);
  c.a.isPlayer=false;c.fa.isPlayer=true;assert(!c.plan().choices.length);
  c.fa.isPlayer=false;c.P.conf.localStrategyEnabled=false;const before=JSON.stringify(c.GM);c.tick();assert.equal(JSON.stringify(c.GM),before);
  c.P.conf.localStrategyEnabled=true;c.fa.officeTree[0].positions[0].authorityScope={armyIds:[]};assert(!c.plan().choices.length);
});
test('同日不因钟速重选，读档后失效授权不能续用，已有上层候办时让行',()=>{
  const c=strategyFixture();c.GM.clock={enabled:true};
  c.TM.NPC.ActionLedger.state(c.GM).politicalPending=[{organizationId:'fa',actorId:'a',status:'waiting'}];
  assert.equal(c.tick().accepted,0);c.GM.clock.speed=5;assert.equal(c.tick().skipped,'already_evaluated');
  c.GM=JSON.parse(JSON.stringify(c.GM));c.GM._npcActionState.politicalPending=[];
  delete c.GM.facs[0].officeTree[0].positions[0].powers.militaryCommand;
  c.GM.turn++;assert.equal(c.tick().accepted,0);
});
test('断路高压三回合不可变出军队或泄露玩家边防数值',()=>{
  const c=strategyFixture();c.GM.adminHierarchy={player:{}};
  c.GM.facs[1].isPlayer=true;c.GM.playerInfo={factionId:'fb'};
  c.region('fort').owner=c.region('fort').currentOwner='fb';
  const leaf={id:'fort',name:'关城',borderRisk:90};
  c.IntegrationBridge={getLeafDivisions:()=>[leaf]};c.TM.Factions.relationTo=f=>f.id==='fa'?-90:0;
  c.load('tm-border-invasion.js');
  for(let i=1;i<=3;i++){c.GM.turn=i;c.TM.BorderInvasion.tick(c.GM);}
  assert.equal(c.GM.armies.length,3);
  const reports=c.GM._npcActionState.frontierReports;assert.equal(reports.length,1);assert.equal(reports[0].ownId,'gate');
  assert(!('borderRisk' in reports[0]));assert.equal(c.apiAttempts.length,0);
});
test('同时考虑两个任务的资源冲突，比逐项贪心更好，难度不改资源',()=>{
  const c=strategyFixture(),api=c.TM.LocalStrategy;
  const options=[{id:'a',gain:70,locks:['army','runner']},{id:'b',gain:50,locks:['army']},{id:'c',gain:45,locks:['runner']}]
    .map(o=>({...o,orgId:'fa',actorId:o.id}));
  assert.equal(api.allocate(options).map(x=>x.id).join(','),'b,c');
  assert.equal(api.allocate(options.reverse()).map(x=>x.id).join(','),'b,c');
  c.P.conf.difficulty='简单';assert.equal(api.allocate(options)[0].id,'a');
  assert.equal(api.allocate([{id:'d',gain:5,cost:10,orgId:'fa',actorId:'c'}]).length,0);
});
test('收到中途受阻回报后才迂回，原地点、军令、目的地与普通路线缓存保持正确',()=>{
  const c=strategyFixture(),g=c.GM;
  const via={id:'river',name:'河渡',owner:'fa',currentOwner:'fa',geographicCenter:[103,31],center:[30,10],
    routeEdges:[{to:'fort',km:17}],neighbors:['fort']};
  g.mapData={...g.mapData,regions:g.mapData.regions.concat(via)};
  c.region('gate').routeEdges=[{to:'river',km:17},{to:'rear',km:34}];
  c.region('rear').routeEdges=[{to:'fort',km:34}];c.region('fort').defenseDays=5;
  c.army('foot').state='battle';
  const enemy=c.force('guard','伏兵','河渡','步兵',2000,{faction:'乙国',factionId:'fb',commanderId:'b',commander:'乙代表',hidden:true});
  g.armies.push(enemy);g.activeWars=[{id:'contact',attacker:'乙国',defender:'甲国'}];c.TMMapLocations.sync(enemy,'army',g);
  const r=c.tick();assert.equal(r.accepted,1);
  assert.equal(g.marchOrders[0].regionPath.join('/'),'gate/river/fort');
  const id=g.marchOrders[0].id;c.advance();assert.equal(g.marchOrders[0].blocked.armyId,enemy.id);
  c.tick();const order=g.marchOrders[0];
  assert.equal(order.id,id);assert.equal(order.regionPath.join('/'),'gate/rear/fort');assert.equal(order.daysMarched,1);
  assert.equal(c.army('horse').location,'边镇');
  assert.equal(c.TM.ArmyMarch.plan(c.army('horse'),'关城',g).route.path.join('/'),'gate/river/fort');
  c.advance();c.tick();c.advance();c.tick();assert.equal(c.army('horse').location,'关城');
  assert.equal(g._npcActionState.localStrategy.recent.at(-1).outcome,'completed');
});
test('目标被封且无其他路线时止行，不能凭空占领或穿过敌军',()=>{
  const c=strategyFixture(),g=c.GM;
  const enemy=c.force('foe','守军','关城','步兵',2000,{faction:'乙国',factionId:'fb',commanderId:'b',commander:'乙代表'});
  g.armies.push(enemy);g.activeWars=[{id:'w',attacker:'乙国',defender:'甲国'}];c.TMMapLocations.sync(enemy,'army',g);
  c.tick();for(let i=0;i<4;i++){c.advance();c.tick();}
  assert(!c.TM.ArmyMarch.activeOrder(c.army('horse'),g));assert.equal(c.army('horse').location,'边镇');
  assert(g._npcActionState.localStrategy.recent.some(o=>o.outcome==='failed'&&o.reason.includes('受阻')));
});
test('已有守军足够不重复增援，不从邻接的据点抽走最后一军',()=>{
  const c=strategyFixture(),g=c.GM;
  c.army('lost').soldiers=500;c.army('horse').soldiers=6000;
  c.tick();c.advance();c.tick();c.advance();c.tick();assert.equal(c.army('horse').location,'关城');
  assert(!c.plan().choices.some(x=>x.kind==='reinforce'));
  const d=strategyFixture();d.army('foot').destroyed=true;
  d.region('gate').routeEdges.push({to:'neighbor',km:17});
  assert(!d.plan().choices.length);
});
test('供给月耗按同仓兵力合算，预演与发令都不另扣仓粮',()=>{
  const c=strategyFixture(),g=c.GM;c.P.supplySystem={enabled:true};
  g.supplyDepots=[{id:'depot',faction:'甲国',supplies:{food:100}}];
  c.army('horse').supplyDepotId='depot';c.army('foot').supplyDepotId='depot';
  assert.equal(c.plan().choices.length,0);assert.equal(g.supplyDepots[0].supplies.food,100);
  g.supplyDepots[0].supplies.food=5000;assert.equal(c.tick().accepted,1);assert.equal(g.supplyDepots[0].supplies.food,5000);
});
test('途中撤销发令资格不得沿旧职重新指挥或替人答复',()=>{
  const c=commandWorld();c.tick();c.fa.officeTree[0].positions[0].powers.militaryCommand=false;
  c.advance();c.tick();assert.equal(c.GM.commandOrders[0].status,'pending');assert(!c.GM.marchOrders?.length);
  assert.equal(c.GM._npcActionState.localStrategy.active.length,0);
});
test('处境改变后战略优先级会变，不因调换数组而改变',()=>{
  const c=strategyFixture(),g=c.GM;
  const mode=()=>c.plan().priorities.find(p=>p.orgId==='fa').mode;
  assert.equal(mode(),'protect');c.region('fort').underSiege=false;c.region('fort').borderRisk=0;
  assert.equal(mode(),'govern');c.fa._fiscalCrisis=true;assert.equal(mode(),'restore');
  g.armies.reverse();g.chars.reverse();assert.equal(mode(),'restore');
});
function openCampaign(){
  const c=strategyFixture(),g=c.GM;
  c.region('fort').underSiege=false;c.region('fort').borderRisk=0;
  c.region('gate').routeEdges.push({to:'neighbor',km:34});
  c.region('gate').neighbors.push('neighbor');g.mapData={...g.mapData};
  g.activeWars=[{id:'war',attacker:'甲国',defender:'乙国'}];
  return c;
}
test('日钟按真实使程候复，存读和提前换月不能让使者早到或晚一个月',()=>{
  const c=commandWorld(),g=c.GM;c.P.time.daysPerTurn=30;g.clock={enabled:true};
  c.army('horse').commandChain.dispatchDays=2;c.region('fort').defenseDays=4;c.army('foot').supply=0;
  c.TM.SimTime.ensure(g).currentDay=29;assert.equal(c.tick().accepted,1);
  const ticket=g.commandOrders[0];assert.equal(ticket.replyNotBeforeDay,31);
  c.GM=JSON.parse(JSON.stringify(g));c.GM.turn++;c.GM._tmTime.currentDay=30;
  assert.equal(c.TM.CommandAuthority.replyDue(c.GM.commandOrders[0]),false);c.tick();assert(!c.GM.marchOrders?.length);
  const early=c.TM.CommandAuthority.prepareMarch(c.army('horse'),'关城',{commandReceipt:{orderId:ticket.id,by:['l'],decision:'accepted',report:'奉令立即启行'}});
  assert(!early.allowed);c.GM._tmTime.currentDay=31;c.tick();assert.equal(c.GM.commandOrders[0].status,'executed');
  assert.equal(c.GM.marchOrders[0].armyId,'horse');
  const d=commandWorld();d.GM.clock={enabled:true};d.P.time.daysPerTurn=30;
  d.TM.SimTime.ensure(d.GM).currentDay=3;d.tick();d.GM._tmTime.currentDay=4;d.tick();
  assert.equal(d.GM.commandOrders[0].status,'executed','日拍不等整回合');
  assert.equal(d.TM.CommandAuthority.replyDue({replyNotBeforeTurn:2}),false,'旧令沿用原回合');
  const e=commandWorld();e.P.time.daysPerTurn=30;assert.equal(e.plan().choices.length,0,'纯回合模式的覆报赶不上三日期限');
});
test('请缓后须重审原期限，来不及就明复拒绝，不能假装赶得上',()=>{
  const c=commandWorld();c.tick();c.army('horse').supplyDays=1;c.advance();c.tick();
  assert.equal(c.GM.commandOrders[0].status,'delayed');
  c.army('horse').supplyDays=5;c.advance();c.tick();
  assert.equal(c.GM.commandOrders[0].status,'refused');assert.match(c.GM.commandOrders[0].report,/期限/);
  assert(!c.GM.marchOrders?.length);
});
test('军中收令时已经停战，明复不行，途中议和也不再越境',()=>{
  for(const queued of [true,false]){
    const c=openCampaign(),g=c.GM;
    for(const a of g.armies)if(queued)a.commandChain={mode:'receipt',custodians:[{characterId:'l'}],dispatchDays:1};
    const plan=c.plan().choices[0];assert.equal(plan.kind,'campaign');c.tick();
    if(queued)assert.equal(g.commandOrders[0].status,'pending');else assert.equal(g.marchOrders.length,1);
    g.activeWars=[];c.advance();c.tick();
    assert(!g.marchOrders?.length);assert.equal(c.army(plan.track.armyId).location,'边镇');
    if(queued)assert.equal(g.commandOrders[0].status,'refused');
    else assert(g._npcActionState.localStrategy.recent.some(v=>v.outcome==='failed'));
  }
});
test('对面已有本方先遣军时不盲目续派，出兵不能只留象征性的驻军',()=>{
  const c=openCampaign();
  assert(c.plan().choices.some(o=>o.kind==='campaign'));
  const advance=c.force('advance','先遣军','邻城','步兵',4000);
  c.GM.armies.push(advance);c.TMMapLocations.sync(advance,'army',c.GM);
  assert(!c.plan().choices.some(o=>o.kind==='campaign'));
  const d=openCampaign();d.army('horse').soldiers=100;
  const orders=d.plan().choices.filter(o=>o.kind==='campaign');
  assert(!orders.some(o=>o.track.armyId==='foot'));
  const e=openCampaign();e.region('gate').garrisonRequired=11000;
  assert(!e.plan().choices.some(o=>o.kind==='campaign'));
});
test('行军抵达不补满实存粮，零给养不能被另一项高比例覆盖',()=>{
  const c=strategyFixture();c.army('horse').supplyRatio=.31;c.tick();c.advance();c.tick();c.advance();c.tick();
  assert.equal(c.army('horse').location,'关城');assert(c.army('horse').supplyRatio<=.31);
  const d=strategyFixture();d.army('horse').supplyRatio=.99;d.army('horse').supply=0;
  assert.equal(d.plan().choices.length,0);
});
test('敌方军中发令、开拔和未接触的行军不能直投玩家事件栏，世界账仍保留凭据',()=>{
  const c=commandWorld(),g=c.GM,notes=[];
  c.addEB=(type,text)=>notes.push([type,text]);g.clock={enabled:true};g.playerInfo={factionId:'fb'};g.facs[1].isPlayer=true;
  c.tick();c.advance();c.tick();c.advance();c.tick();c.advance();c.tick();
  assert.equal(c.army('horse').location,'关城');assert.equal(g.commandOrders[0].status,'executed');
  assert(!notes.some(([type])=>['军报','行军'].includes(type)));assert(!g.currentIssues?.some(x=>x.commandOrderId));
  assert(g._clockMarchEvents.some(v=>v.kind==='arrive'));assert(g._npcActionState.localStrategy.recent.some(v=>v.outcome==='completed'));
  const d=strategyFixture(),direct=[];d.addEB=(type,text)=>direct.push(type);
  d.TM.ArmyMarch.start(d.army('horse'),'关城');assert(direct.includes('行军'),'原有行军记事保留');
});
test('官方人物的私事文本不会使其从决策中消失，显式隐藏者不越界',()=>{
  const c=strategyFixture(),base=c.plan().choices.map(o=>o.id);
  assert(base.length);c.a.secret='私事甲';assert.deepEqual(c.plan().choices.map(o=>o.id),base);
  c.a.secret='私事乙';assert.deepEqual(c.plan().choices.map(o=>o.id),base);
  c.a.secret=true;assert.equal(c.plan().choices.length,0);
  c.a.secret='私事乙';c.a.visibility='hidden';assert.equal(c.plan().choices.length,0);
  const d=openCampaign();d.GM.activeWars[0].secret=true;assert.equal(d.plan().choices.length,0);
});
console.log('PASS local strategy and army '+n);
