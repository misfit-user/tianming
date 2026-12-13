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

  function restore(c) {
    c.generateMemorials=()=>{};
    load(c,'tm-save-lifecycle.js');
    c._restoreSavedFields();
  }
  function seed(c) {
    fac(c,'B').playerRelation=-60;
    c.GM.factionRelations=[
      {from:'乙',to:'甲',value:-40,type:'hostile'}, {from:'甲',to:'乙',value:-20,type:'rival'},
      {from:'乙',to:'丙',value:15,type:'neutral'}];
    restore(c);
  }
  await test('A2 显式两向优先于旧对玩家字段，切换角色即见另一本向，人物字段不动',c=>{
    person(c,'q').playerRelation='旧友';
    seed(c);
    const b=fac(c,'B');
    assert.equal(b.playerRelation,-40);
    assert.equal(Object.getOwnPropertyDescriptor(b,'playerRelation').set,undefined);
    assert.throws(()=>{b.playerRelation=-90;},TypeError);
    assert.equal(c.factionRelationValue('甲','乙'),-20);
    assert.equal(JSON.stringify(c.GM.facs).includes('playerRelation'),false);
    assert.equal(person(c,'q').playerRelation,'旧友');
    delete fac(c,'A').isPlayer;
    c.GM.playerInfo={factionId:'C'};
    assert.equal(b.playerRelation,15);
    assert.equal(fac(c,'C').playerRelation,null);
    c.GM.playerInfo={};c.P.playerInfo={};
    assert.equal(b.playerRelation,null);
    assert.equal(c.factionRelationValue('乙','丙'),15);
  });
  for(const [legacy,expected] of [['未定',null],['',null],[null,null],['-30',-30],[0,0],['Infinity',null],['-120',-100]]) {
    await test('A2 旧值迁移为单向、原样再存：'+String(legacy),c=>{
      delete fac(c,'A').isPlayer;
      c.GM.playerInfo={factionId:'A'};c.P.playerInfo={factionName:'丙'};
      fac(c,'B').playerRelation=legacy;
      restore(c);
      assert.equal(c.factionRelationValue('乙','甲'),expected);
      assert.equal(c.factionRelationValue('甲','乙'),null);
      assert.equal(c.factionRelationValue('乙','丙'),null);
      assert.equal(fac(c,'B').playerRelation,expected);
      const raw=JSON.stringify(c.GM);
      assert.ok(!raw.includes('"playerRelation":'));
      c.GM=JSON.parse(raw); c._restoreSavedFields();
      assert.equal(JSON.stringify(c.GM),raw);
      assert.equal(fac(c,'B').playerRelation,expected);
    });
  }
  await test('A2 旧档找不到观察方须留诊断，不能把旧数字移给下一任',c=>{
    delete fac(c,'A').isPlayer;c.GM.playerInfo={};c.P.playerInfo={};
    delete person(c,'p').faction; delete person(c,'p').factionId;
    fac(c,'B').playerRelation=-35;
    restore(c); c.GM.playerInfo={factionId:'C'};
    assert.equal(fac(c,'B').playerRelation,null);
    assert.ok(c.GM._factionRelationImportIssues.some(x=>x.old===-35 && x.from==='乙'));
    const before=snapshot(c);
    assert.equal(typeof land(c).landFactionChanges({name:'丙',playerRelation_delta:5,economy_delta:10}),'string');
    assert.equal(snapshot(c),before);
  });
  await test('A2 消长只动目标→观察者一向，0 不被抹掉',async c=>{
    seed(c);
    await write(c,{faction_changes:[{name:'乙',playerRelation_delta:-5,reason:'罢市'}]});
    assert.equal(c.factionRelationValue('乙','甲'),-45);
    assert.equal(c.factionRelationValue('甲','乙'),-20);
    assert.equal(fac(c,'B').playerRelation,-45);
    assert.equal(c.getFactionRelation('乙','甲').historicalEvents.length,1);
  });
  for (const [before,after] of [['未定',5],['-30',-25],[0,5]]) await test('A2 诏令回写真落关系：'+String(before),async c=>{
    fac(c,'B').playerRelation=before; restore(c);
    c.GM._edictTracker=[{id:'e',content:'开关'}];
    await write(c,{edict_lifecycle_update:[{edictId:'e',stage:'execution',factionsAffected:{乙:{relation_delta:5,reason:'开关'}}}]});
    assert.equal(c.factionRelationValue('乙','甲'),after);
    assert.equal(fac(c,'B').playerRelation,after);
    assert.equal(c.factionRelationValue('甲','乙'),null);
    assert.equal(fac(c,'B').historicalEvents.at(-1).impact,'关系+5');
  });
  await test('A2 旧批次同时带两种字段，联动一笔不双扣，原有财力仍落',c=>{
    seed(c);
    const x=c.applyAITurnChanges({_landFactionChanges:true,_landFactionRelationShift:true,
      faction_changes:[{name:'乙',playerRelation_delta:-5,economy_delta:3,reason:'边衅'}],
      faction_relation_shift:[{from:'甲',to:'乙',relation_delta:-5,event:'边衅'}]});
    assert.ok(x.ok);
    assert.deepEqual([c.factionRelationValue('乙','甲'),c.factionRelationValue('甲','乙'),fac(c,'B').playerRelation,fac(c,'B').economy],[-45,-25,-45,28]);
    assert.equal(c.getFactionRelation('乙','甲').historicalEvents.length,1);
  });
  await test('A3 当前回合独立两件事仍各记一笔，同号同事才消重',async c=>{
    seed(c);
    await write(c,{faction_changes:[{name:'乙',playerRelation_delta:-5,reason:'边衅',actionId:'a'},
      {name:'乙',playerRelation_delta:-5,reason:'边衅',actionId:'b'}],
      faction_relation_shift:[{from:'甲',to:'乙',relation_delta:-5,event:'边衅',actionId:'a'}]});
    assert.deepEqual([c.factionRelationValue('乙','甲'),c.factionRelationValue('甲','乙')],[-50,-25]);
  });
  await test('A2 事务回滚后观察者视图仍可查，名册换扮也不需重建',c=>{
    seed(c);
    const res=c.TM.AIChange.WriteGuards.runAtomicMutation(()=>{
      assert.equal(land(c).landFactionChanges({name:'乙',playerRelation_delta:5}),true);
      return {ok:false,reason:'别项拒绝'};
    });
    assert.ok(res.rolledBack);
    assert.equal(fac(c,'B').playerRelation,-40);
    delete fac(c,'A').isPlayer;c.GM.playerInfo={factionId:'C'};
    assert.equal(fac(c,'B').playerRelation,15);
  });
  await test('A2 新立事件按初值入单账，换扮不沿用原数',c=>{
    seed(c);
    assert.equal(land(c).landFactionCreate({name:'新方',playerRelation:0}),true);
    const f=fac(c,'新方');
    assert.equal(c.factionRelationValue('新方','甲'),0);
    assert.equal(c.factionRelationValue('甲','新方'),null);
    assert.equal(f.playerRelation,0);
    assert.equal(JSON.stringify(f).includes('playerRelation'),false);
    delete fac(c,'A').isPlayer;c.GM.playerInfo={factionId:'C'};
    assert.equal(f.playerRelation,null);
  });

  console.log(require('path').basename(__filename) + ': ' + passed + ' passed, ' + failed + ' failed');
  if (failed) process.exitCode = 1;
}
run().catch(error => { console.error(error); process.exitCode = 1; });
