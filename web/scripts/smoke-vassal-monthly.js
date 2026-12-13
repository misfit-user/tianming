'use strict';
const assert = require('assert').strict;
const { world, land, fac, person, write, load } = require('./lib-faction-ledger-fixture');
let passed = 0, failed = 0;
async function test(label, f) {
  try { await f(world()); passed++; }
  catch (e) { console.error('FAIL ' + label + ': ' + e.message.slice(0, 310)); failed++; }
}
function snapshot(c) { return JSON.stringify([c.GM, c.events, c.memories]); }
async function run() {

  function setup(c) {
    c.GM.turn=12; c.GM.eraState={centralControl:.5}; c.GM.daysPerTurn=30;
    c.P.economyConfig={baseIncome:100};
    c.P.vassalSystem={rebellionConfig:{checkIntervalMonths:1,baseChancePerYear:.6}};
    const B=fac(c,'B'), A=fac(c,'A'), C=fac(c,'C'), Q=person(c,'q');
    A.money=400;C.money=100;B.money=500;
    A.treasury={money:900};B.treasury={money:300};C.treasury={money:660};
    A.vassals=['乙'];C.vassals=['乙','乙'];
    B.liege='丙';B.relationType='vassal';B.tributeRate=.2;
    Q.loyalty=50; Q.position='首领';c.random=()=>0;
    c.GM.armies=[{id:'army-B',name:'乙部',faction:'乙',factionId:'B',morale:0,soldiers:100}];
    c.GM.adminHierarchy={B:{factionId:'B',divisions:[{name:'乙州',autonomy:{type:'fanguo',holder:'乙',suzerain:'丙',tributeRate:.2}}]}};
    c.buildIndices();
    return {A,B,C,Q};
  }
  await test('D3 明确 0 即使低集权也不生出 5%、30%，无旧临时率',c=>{
    const {A,B,C,Q}=setup(c); B.tributeRate=0; Q.loyalty=45; C.eraState={centralControl:0};
    assert.equal(c.calculateTotalIncome('丙'),100);
    c.updateVassalSystem();assert.deepEqual([A.money,B.money,C.money],[400,500,100]);
    assert.equal(B.tributeRate,0);assert.ok(!Object.hasOwn(B,'_effectiveTributeRate'));
  });
  await test('D3 免贡看在任持有人，免征与条款分开；撤免后恢复、不会双收、真实钱库不动',c=>{
    const {A,B,C,Q}=setup(c);Q.titles=[{privileges:['tax_exempt']}];
    assert.equal(c.calculateTotalIncome('丙'),100);
    c.updateVassalSystem();assert.deepEqual([A.money,B.money,C.money],[400,500,100]);assert.equal(B.tributeRate,.2);
    Q.titles=[];c.GM.turn++;c.updateVassalSystem();
    assert.deepEqual([A.money,B.money,C.money],[400,480,120]);
    assert.deepEqual([A.treasury.money,B.treasury.money,C.treasury.money,c.GM.guoku.money],[900,300,660,1000]);
    assert.equal(c.calculateTotalIncome('甲'),100);assert.equal(c.calculateTotalIncome('丙'),120);
  });
  for(const key of ['B','C'])await test('D3 '+key+' 端无旧余额不得单边虚造或消失',c=>{
    const {A,B,C}=setup(c);delete fac(c,key).money;
    const before=[A.money,B.money,C.money];c.updateVassalSystem();
    assert.deepEqual([A.money,B.money,C.money],before);
  });
  await test('D5 非本朝不借玩家集权、衰世；本朝集权零可降低在任首领忠诚',c=>{
    const {B,C,Q}=setup(c);c.GM.eraState={centralControl:.9,dynastyPhase:'collapse'};
    c.GM.daysPerTurn=30;c._getDaysPerTurn=()=>30;c.updateVassalSystem();assert.equal(Q.loyalty,50);
    C.eraState={centralControl:0};c.GM.turn++;c.updateVassalSystem();assert.equal(Q.loyalty,49);
    C.eraState={centralControl:.8};c.GM.turn++;c.updateVassalSystem();assert.equal(Q.loyalty,50);
    assert.equal(B.tributeRate,.2);
  });
  await test('D5/D10 原生首领只有编号也认；同名旧人、已故者及冒名首领不替其受益',c=>{
    const {B,C,Q}=setup(c); delete B.leader;delete B.leaderId;B.leaderCharacterId='q';delete Q.position;
    const falseLeader=person(c,'r');falseLeader.position='首领';falseLeader.loyalty=35;
    C.eraState={centralControl:.9};c._getDaysPerTurn=()=>30;c.updateVassalSystem();
    assert.equal(Q.loyalty,51);assert.equal(falseLeader.loyalty,35);
    Q.alive=false;c.GM.turn++;c.updateVassalSystem();assert.equal(falseLeader.loyalty,35);
  });
  for (const keep of [false,true])await test('D4 叛乱走正式战事并写原宗主、士气 0 起算；保留关系='+keep,c=>{
    const {Q}=setup(c);Q.loyalty=0;c.P.vassalSystem.rebellionConfig.autoBreakVassalage=!keep;
    const old=c.CasusBelliSystem.declareWar;let calls=0;
    c.CasusBelliSystem.declareWar=(...args)=>{calls++;return old(...args);};
    c.updateVassalSystem();
    assert.equal(calls,1);assert.equal(c.GM.activeWars.length,1);
    const w=c.GM.activeWars[0],rec=c.GM._turnRebellionResults[0];
    assert.deepEqual([w.attacker,w.defender,w.casusBelli,w.startTurn],['乙','丙','rebellion',12]);assert.ok(w.id && w.casusBelliName);
    assert.equal(rec.liege,'丙');assert.equal(fac(c,'B').liege,keep?'丙':null);
    assert.equal(c.GM.armies[0].morale,10);
    assert.equal(c.GM.adminHierarchy.B.divisions[0].autonomy.suzerain,keep?'丙':null);
    c.updateVassalSystem();assert.equal(c.GM.activeWars.length,1);assert.equal(c.GM._turnRebellionResults.length,1);
  });
  for(const why of ['停战','另战','中途失败'])await test('D4 '+why+' 不断属、无伪战、无士气奖励、无成功通报',c=>{
    const {Q}=setup(c);Q.loyalty=0;
    if(why==='停战')c.WarWeightSystem.addTruce('乙','丙',4);
    if(why==='另战')c.GM.activeWars=[{id:'old',attacker:'丙',defender:'乙',startTurn:2}];
    if(why==='中途失败')c.CasusBelliSystem.declareWar=()=>{c.GM.activeWars.push({id:'uncommitted'});return {success:false,message:'半途拒绝'};};
    const before=JSON.stringify(c.GM.activeWars);c.events.length=0;c.updateVassalSystem();
    assert.equal(fac(c,'B').liege,'丙');assert.equal(JSON.stringify(c.GM.activeWars),before);
    assert.equal(c.GM.armies[0].morale,0);assert.ok(!c.GM._turnRebellionResults || !c.GM._turnRebellionResults.length);
    assert.doesNotMatch(c.events.join('、'),/愤而举旗叛乱|已脱离|宣战成功/);
    assert.match(c.events.join('、'),/未成|未立|不成|未发动|未能/);
    assert.deepEqual(Array.from(fac(c,'C').vassals),['乙']);
  });

  console.log(require('path').basename(__filename) + ': ' + passed + ' passed, ' + failed + ' failed');
  if (failed) process.exitCode = 1;
}
run().catch(error => { console.error(error); process.exitCode = 1; });
