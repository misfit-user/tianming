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

  await test('A1 直接准备档也须断开活关系引用，不拷贝第二本', c=>{
    c.syncFactionRelationsFromList([{from:'乙',to:'甲',value:-60}]);
    const h=require('./lib-perf-round1').saveBuilder();
    const source=c.GM.factionRelationsMap;
    const prepared=h.c._prepareGMForSave({...c.GM},{conf:{},ai:{}});
    assert.notEqual(prepared.GM.factionRelationsMap,source);
    c.setFactionRelation('乙','甲',{delta:10});
    assert.equal(prepared.GM.factionRelationsMap.乙.甲.value,-60);
    assert.equal(c.factionRelationValue('乙','甲'),-50);
    assert.ok(!('_savedFactionRelationsMap' in prepared.GM));
    assert.ok(!('_savedFactionRelations' in prepared.GM));
  });
  await test('A1 原子失败后关系列表和互市读口仍由账本推出',c=>{
    c.syncFactionRelationsFromList([{from:'乙',to:'甲',value:-25}]);
    assert.equal(c.applyFactionInteraction('乙','甲','open_market',{}),true);
    assert.equal(c.getFactionRelation('乙','甲').tradeOpen,true);
    const h=require('./lib-perf-round1').saveBuilder();
    const bytes=()=>JSON.stringify(h.c._autoSaveSnapshotGM(c.GM,{detach:true}));
    const raw=bytes(), ledger=JSON.stringify(c.GM.factionRelationsMap);
    const result=c.TM.AIChange.WriteGuards.runAtomicMutation(()=>{
      c.setFactionRelation('乙','甲',{delta:5});return {ok:false,reason:'下一项拒绝'};
    });
    assert.equal(result.rolledBack,true);
    // 事务重建索引时 _indices 的枚举次序会移动；完整数据逐项相等，正式关系账再逐字比。
    assert.deepEqual(JSON.parse(bytes()),JSON.parse(raw));
    assert.equal(JSON.stringify(c.GM.factionRelationsMap),ledger);
    assert.equal(c.GM.factionRelations[0].value,-25);
    assert.equal(c.getFactionRelation('乙','甲').tradeOpen,true);
    c.GM.turn++;
    assert.equal(c.getFactionRelation('乙','甲').tradeOpen,false);
    c.setFactionRelation('乙','甲',{delta:5});
    assert.equal(c.GM.factionRelations[0].value,-20);
  });

  console.log(require('path').basename(__filename) + ': ' + passed + ' passed, ' + failed + ' failed');
  if (failed) process.exitCode = 1;
}
run().catch(error => { console.error(error); process.exitCode = 1; });
