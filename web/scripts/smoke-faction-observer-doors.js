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
    delete fac(c,'A').isPlayer;
    c.GM.playerInfo={factionId:'A'};
    c.P.playerInfo={factionName:'丙'};
    c.syncFactionRelationsFromList([
      {from:'乙',to:'甲',value:-80},{from:'甲',to:'乙',value:25},
      {from:'丁',to:'丙',value:-75},{from:'丙',to:'丁',value:50}
    ]);
  }
  await test('E5 旧档只记编号，后续模拟不得同时挡住另一个剧本旧身份',c=>{
    setup(c); load(c,'tm-endturn-followup-helpers.js');
    const h=c.TM.Endturn.AI.followup, names=Array.from(h._resolvePlayerFactionNamesForAi(c.GM,c.P));
    assert.deepEqual(names,['甲']);
    const p=h._filterSc16PlayerOutputs({faction_actions:[{faction:'甲'},{faction:'丙'}],diplomatic_shifts:[]},names);
    assert.deepEqual(Array.from(p.faction_actions,x=>x.faction),['丙']);
  });
  await test('E5 干预不得针对自己，扣费认真实编号不误扣设定里的另一方',c=>{
    setup(c); load(c,'tm-faction-npc-intervention.js');
    const d=c.TM.FactionNpcIntervention;
    fac(c,'A').treasury={money:71000}; fac(c,'C').treasury={money:64000};
    assert.equal(d.bribe('甲','甲使').ok,false);
    assert.equal(d.bribe('乙','乙使').ok,true);
    assert.equal(fac(c,'A').treasury.money,21000);
    assert.equal(fac(c,'C').treasury.money,64000);
  });
  await test('A2 边患按来方→观察方判定，非玩家边境也有真实压力',c=>{
    setup(c);load(c,'tm-border-risk.js');
    const names=key=>Array.from(c.BorderRisk._hostileFactionsOf(key,'甲',c.GM),f=>f.name);
    assert.deepEqual(names('甲'),['乙']);
    assert.deepEqual(names('丙'),['丁']);
    assert.deepEqual(names('乙'),[]);
    assert.deepEqual(names('丁'),[]);
    c.GM.adminHierarchy={player:{divisions:[{id:'a',name:'边甲',troops:100,populationDetail:{mouths:90000}}]},
      C:{factionId:'C',divisions:[{id:'c',name:'边丙',troops:80,populationDetail:{mouths:80000}}]}};
    c.IntegrationBridge={getLeafDivisions:(a,k)=>a[k].divisions};
    c.BorderRisk.tick(c.GM,c.P);
    assert.ok(c.GM.adminHierarchy.player.divisions[0].borderRisk>0);
    assert.ok(c.GM.adminHierarchy.C.divisions[0].borderRisk>0);
  });
  await test('E5 两个他国交战与本方无关，认确切双方；已结束的不算',c=>{
    setup(c);load(c,'tm-border-risk.js');
    const at=()=>c.BorderRisk._isAtWarWithPlayer(c.GM,'乙');
    c.GM.activeWars=[{attacker:'乙',defender:'丙'}];
    assert.equal(at(),false);
    c.GM.activeWars.push({attacker:'甲',defender:'乙',status:'ended'});
    assert.equal(at(),false);
    c.GM.activeWars.push({attacker:'B',defender:'A',status:'active'});
    assert.equal(at(),true);
  });
  await test('A2 入寇硬闸只看当下方向，换扮后也一样；同名无编号不许错落',c=>{
    setup(c);load(c,'tm-border-invasion.js');
    c.IntegrationBridge={getLeafDivisions:()=>[{name:'边甲',borderRisk:95}]};
    const attempt=f=>c.TM.BorderInvasion._applyInvasionActions(c.GM,{moves:[{type:'invade',fac:f,target:'边甲'}]});
    assert.equal(attempt('乙').applied,1);
    assert.equal(attempt('丁').blocked,1);
    c.GM.playerInfo={factionId:'C'};
    assert.equal(attempt('丁').applied,1);
    c.GM.armies=[]; c.GM.facs.push({id:'D2',name:'丁',strength:15});
    assert.equal(attempt('丁').blocked,1);
    assert.equal(c.GM.armies.length,0);
  });
  await test('A2 问天直改与增量走同一向，并保留对方不同的数',c=>{
    setup(c);load(c,'tm-game-loop-wentian-hardchange.js');
    c.TM.Factions.migratePerspective(c.GM,c.P);
    assert.equal(c._wtApplyHardChange('facs[乙].对玩家关系','add',5),true);
    assert.equal(c.factionRelationValue('乙','甲'),-75);
    assert.equal(c._wtApplyHardChange('facs[乙].playerRelation','set',-180),true);
    assert.equal(c.factionRelationValue('乙','甲'),-100);
    assert.equal(c.factionRelationValue('甲','乙'),25);
  });
  await test('A2 党派推演校准只动一向，增量仍受 ±8 限制',c=>{
    setup(c); load(c,'tm-party-class-llm-calibrator.js');
    c.TM.Factions.migratePerspective(c.GM,c.P);
    c.TM.PartyClassLlmCalibrator.applyResult(c.GM,{faction_updates:[{faction:'乙',playerRelationDelta:40,reason:'开关'}]});
    assert.equal(c.factionRelationValue('乙','甲'),-72);
    assert.equal(c.factionRelationValue('甲','乙'),25);
  });
  await test('A2 诏令督办确切展示 0、负数，不把未知当零',c=>{
    setup(c);load(c,'tm-edict-oversight.js');
    c.setFactionRelation('丙','甲',{value:0},{mirror:false});
    const raw=JSON.stringify(c.TM.EdictOversight.buildRequest(c.GM,[],{}));
    assert.match(raw,/乙·力50·对己方-80/);
    assert.match(raw,/丙·力30·对己方0/);
    assert.doesNotMatch(raw,/丁·力20·对己方0/);
  });
  await test('A2 UI 亲疏 +85 不冒充盟约，真同盟直接列，失效立即消失',c=>{
    setup(c);c.setFactionRelation('甲','丙',{value:85},{mirror:false});
    const rows=()=>Array.from(c.TM.Factions.diplomacyRows(fac(c,'A'),c.GM),r=>[r.name,r.kind,r.value]);
    assert.deepEqual(rows(),[['乙','zhong',25],['丙','zhong',85]]);
    c.GM.treaties=[{type:'alliance',parties:['甲','丁'],active:true,expiryTurn:6}];
    assert.deepEqual(rows().at(-1),['丁','meng',null]);
    c.GM.turn=6;
    assert.equal(rows().length,2);
  });

  console.log(require('path').basename(__filename) + ': ' + passed + ' passed, ' + failed + ' failed');
  if (failed) process.exitCode = 1;
}
run().catch(error => { console.error(error); process.exitCode = 1; });
