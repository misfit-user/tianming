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

  for (const strength of ['', null, undefined, 0, '0', ' ']) await test('A6 非实力变化不亡国 ' + JSON.stringify(strength), async c => {
    fac(c, '乙').strength = strength;
    await write(c, { faction_changes: [{ name: '乙', economy_delta: 1 }] });
    assert.ok(fac(c,'乙'), '只增财力却注销势力');
    assert.equal(fac(c,'乙').economy, 26);
    assert.equal(fac(c,'乙').strength, strength);
  });
  await test('A6 明示不许落到零，预判不应写坏世界', c => {
    fac(c,'乙').strength = 1;
    const before = snapshot(c);
    assert.equal(land(c).landFactionChanges({name:'乙',strength_delta:-3, economy_delta:2}, {noFall:true}), 'would fall');
    assert.equal(snapshot(c), before);
  });
  await test('A6 战斗防重扣，已有零不因被拦下的扣数注销', c => {
    fac(c,'乙').strength = 0;
    c.GM._battleSettledFactions = [{faction:'乙',turn:5,strengthDelta:-5}];
    assert.equal(land(c).landFactionChanges({name:'乙',strength_delta:-3}), true);
    assert.ok(fac(c,'乙'));
  });
  await test('A6 真扣至零才注销，只有编号的人也清籍', c => {
    fac(c,'乙').strength = 1;
    delete person(c,'r').faction;
    assert.equal(land(c).landFactionChanges({name:'乙',strength_delta:-3}), true);
    assert.equal(fac(c,'乙'), undefined);
    assert.equal(person(c,'r').factionId, '');
    assert.equal(c.events.filter(e=>e.includes('已覆灭')).length, 1);
  });
  await test('A6 注销被拒绝，不能先改实力、财力或报告覆灭', c => {
    fac(c,'乙').strength = 1;
    c.TM.Factions.removeFaction = () => ({ ok:false, reason:'拒绝' });
    const before = snapshot(c);
    assert.equal(typeof land(c).landFactionChanges({name:'乙',strength_delta:-3,economy_delta:1}), 'string');
    assert.equal(snapshot(c), before);
  });
  await test('A6 玩家保护以实际身份为准，不依赖冗余标志', c => {
    const a = fac(c,'甲'); delete a.isPlayer; a.strength = 2;
    assert.equal(land(c).landFactionChanges({name:'甲',strength_delta:-10}), true);
    assert.equal(fac(c,'甲').strength, 1);
  });
  await test('A6 错名不应模糊匹配', c => {
    c._fuzzyFindFac = () => fac(c,'乙');
    const before = snapshot(c);
    assert.equal(typeof land(c).landFactionChanges({name:'乙某',strength_delta:-5}), 'string');
    assert.equal(snapshot(c), before);
  });
  await test('A6 未填实力的空白不是数值零', c => {
    fac(c,'乙').strength = ' ';
    assert.equal(land(c).landFactionChanges({ name:'乙', strength_delta:-2 }), true);
    assert.equal(fac(c,'乙').strength, 48);
  });
  await test('A6 畸形减数不应按前缀注销', c => {
    fac(c,'乙').strength = 1;
    const before = snapshot(c);
    assert.equal(typeof land(c).landFactionChanges({ name:'乙', strength_delta:'-10人' }), 'string');
    assert.equal(snapshot(c),before);
  });
  await test('A6 注销后旧部仍获一次记忆，遗漏姓名只记编号也应命中', c => {
    let seen = null;
    c.GameEventBus = {
      on() {},
      emit(kind, data) {
        if (kind !== 'faction:defeated') return;
        seen = !fac(c,'乙');
        c._factionCollapseRipple(data.memberIndices ? data : data.name);
      }
    };
    load(c,'tm-endturn-helpers.js');
    fac(c,'乙').strength = 1;
    delete person(c,'r').faction;
    assert.equal(land(c).landFactionChanges({ name:'乙', strength_delta:-2 }),true);
    assert.equal(seen,true);
    assert.deepEqual(c.memories.filter(x=>x[1].includes('树倒猢狲散')).map(x => x[0]).sort(),['乙使','乙君']);
    assert.equal(person(c,'r').loyalty,67);
    assert.equal(person(c,'q').loyalty,77);
  });
  const fall = {name:'乙',cause:'conquered',conqueror:'甲'};
  for (const refs of [['甲使'],['故人'],['r','乙使'],['乙使','乙使']]) await test('E3 出逃名单须是本方在世且不重复 ' + refs, c => {
    const before = snapshot(c);
    assert.equal(typeof land(c).landFactionDissolve({...fall,refugees:refs}), 'string');
    assert.equal(snapshot(c),before);
  });
  await test('E3 出逃只记在归属履历，旧读口仍能读，回档不重扣', c => {
    assert.equal(land(c).landFactionDissolve({...fall,refugees:['r']}), true);
    const r = person(c,'r');
    assert.equal(r.loyalty, 35);
    assert.equal(r.factionId, 'A');
    assert.equal(r._refugee, true);
    assert.equal(r._refugeeTurn, 5);
    assert.equal(r._factionHistory.filter(h=>h.fled).length, 1);
    assert.doesNotMatch(JSON.stringify(r), /"_refugee(?:Turn)?"/);
    const once = JSON.stringify(c.GM.chars);
    c.GM.chars = JSON.parse(once);
    c.generateMemorials = () => {};
    load(c,'tm-save-lifecycle.js');
    c._restoreSavedFields();
    assert.equal(JSON.stringify(c.GM.chars), once);
    assert.equal(person(c,'r')._refugeeTurn, 5);
  });
  await test('E3 旧档出逃不倒改忠诚，迁一次读两次相同', c => {
    const r = person(c, 'r');
    Object.assign(r,{ _refugee:true, _refugeeTurn:4, _formerFaction:'故邦', _factionHistory:[{turn:4,from:'故邦',to:'乙',reason:'势力解散·conquered→乙'}] });
    c.generateMemorials = () => {};
    load(c,'tm-save-lifecycle.js');
    c._restoreSavedFields();
    const once = JSON.stringify(c.GM.chars);
    assert.doesNotMatch(once, /"_refugee(?:Turn)?"/);
    assert.equal(r._factionHistory.length, 1);
    assert.equal(r._factionHistory[0].fled, true);
    assert.equal(r.loyalty, 70);
    assert.equal(r._refugeeTurn, 4);
    c._restoreSavedFields();
    assert.equal(JSON.stringify(c.GM.chars), once);
  });
  await test('E4 只有确切解散履历才清旧悬挂编号', c => {
    const r = person(c,'r'), p = person(c,'t');
    Object.assign(r,{factionId:'旧甲',faction:'',_factionHistory:[{turn:3,from:'故邦',to:'',reason:'势力解散·collapsed'}]});
    Object.assign(p,{factionId:'未知',faction:''});
    c.generateMemorials = () => {};
    load(c,'tm-save-lifecycle.js');
    c._restoreSavedFields();
    assert.equal(r.factionId,'');
    assert.equal(p.factionId,'未知');
  });

  console.log(require('path').basename(__filename) + ': ' + passed + ' passed, ' + failed + ' failed');
  if (failed) process.exitCode = 1;
}
run().catch(error => { console.error(error); process.exitCode = 1; });
