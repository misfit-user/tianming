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
  const create = { name: '戊', parentFaction: '乙', reason: '另立' };
  const fall = { name: '乙', cause: 'absorbed', conqueror: '甲' };
  for (const leader of ['乙君', 'q', '丙君', 's']) {
    await test('E1 现任首领 ' + leader, c => {
      const row = { ...create, leader }, was = snapshot(c);
      assert.equal(c.validateAIWriteBackBatch({ faction_create: [row] }).ok, false);
      assert.equal(typeof land(c).landFactionCreate(row), 'string');
      assert.equal(snapshot(c), was);
    });
  }
  await test('E1 同批两处抢同一首领', c => {
    const rows = [{ ...create, leader: '乙使' }, { ...create, name: '己', leaderId: 'r' }];
    const result = c.validateAIWriteBackBatch({ faction_create: rows });
    assert.equal(result.ok, false);
    assert.equal(result.failures[0].index, 1);
  });
  await test('E1 姓名与编号冲突', c => {
    const was = snapshot(c), row = { ...create, leader: '乙使', leaderId: 't' };
    assert.equal(typeof land(c).landFactionCreate(row), 'string');
    assert.equal(snapshot(c), was);
  });
  await test('E1 预检后人已兼领，再落仍拦', c => {
    const result = c.validateAIWriteBackBatch({ faction_create: [{ ...create, leader: 'r' }] });
    assert.equal(result.ok, true);
    fac(c, '丁').leaderId = 'r';
    const was = snapshot(c);
    assert.equal(typeof land(c).landFactionCreate(result.output.faction_create[0]), 'string');
    assert.equal(snapshot(c), was);
  });
  await test('E1 无首领可立国，异籍继位不搬人', c => {
    assert.equal(land(c).landFactionCreate(create), true);
    assert.equal(fac(c, '戊').leader, '');
    assert.equal(land(c).landFactionSuccession({ factionId: 'D', newLeaderId: 't', stability_delta: 0 }), true);
    assert.equal(fac(c, '丁').leader, '甲使');
    assert.equal(person(c, 't').faction, '甲');
  });
  await test('E6 实力零拒绝，不给默认30', c => {
    const was = snapshot(c);
    assert.equal(typeof land(c).landFactionCreate({ ...create, strength: 0 }), 'string');
    assert.equal(snapshot(c), was);
  });
  await test('E6 严格写回经济、兵力、态度都保留0', async c => {
    await write(c, { faction_create: [{ ...create, leader: 'r', economy: 0, militaryStrength: 0, playerRelation: 0 }] });
    const f = fac(c, '戊');
    assert.deepEqual([f.leaderId, f.economy, f.militaryStrength, f.playerRelation], ['r', 0, 0, 0]);
  });
  for (const row of [
    { ...fall, conqueror: '' }, { ...fall, conqueror: '无此方' }, { ...fall, conqueror: '乙' },
    { ...fall, factionId: 'D' }, { ...fall, conquerorId: 'C' }, { ...fall, name: '甲', conqueror: '丁' }
  ]) await test('E2 拒错 ' + JSON.stringify(row), c => {
    const was = snapshot(c), valid = c.validateAIWriteBackBatch({ faction_dissolve: [row] });
    const res = land(c).landFactionDissolve(row);
    if (row.name === '甲') assert.equal(res, undefined); // 91660e2d 的玩家保护契约
    else assert.equal(typeof res, 'string');
    assert.equal(valid.ok, false);
    assert.equal(snapshot(c), was);
  });
  await test('E2 严格写回同名第二家，人物、军、前一家不串', async c => {
    c.GM.facs.push({ id:'B2', name:'乙', strength:20 });
    person(c, 'r').factionId = 'B2';
    c.GM.armies.push({ id:'a', factionId:'B' }, { id:'b', factionId:'B2' });
    c.buildIndices();
    const row = { ...fall, factionId:'B2' };
    assert.equal(c.validateAIWriteBackBatch({ faction_dissolve:[row] }).ok, true);
    await write(c, { faction_dissolve:[row] });
    assert.ok(fac(c, 'B') && !fac(c,'B2'), '须保留 B，只注销 B2');
    assert.equal(person(c,'q').factionId, 'B');
    assert.equal(person(c,'q').loyalty, 80);
    assert.equal(person(c,'r').factionId, 'A');
    assert.equal(person(c,'r').loyalty, 45);
    assert.equal(fac(c,'A').strength, 78);
    assert.deepEqual(Array.from(c.GM.armies, a => a.id), ['a']);
  });
  await test('E2 同名下有仅名成员，整笔拒猜', c => {
    c.GM.facs.push({ id:'B2', name:'乙', strength:20 }); delete person(c,'r').factionId;
    const was = snapshot(c);
    assert.equal(typeof land(c).landFactionDissolve({ ...fall, factionId:'B2' }), 'string');
    assert.equal(snapshot(c), was);
  });
  await test('E2 注销失败不能提前增国力、搬人、扣忠、发记忆', c => {
    const was = snapshot(c);
    c.TM.Factions.removeFaction = () => ({ ok:false, reason:'拒绝注销' });
    assert.equal(typeof land(c).landFactionDissolve(fall), 'string');
    assert.equal(snapshot(c), was);
  });
  await test('E4 仅编号在崩解后应清空，旧籍留存', async c => {
    delete person(c, 'r').faction;
    await write(c, { faction_dissolve: [{ name:'乙', cause:'collapsed' }] });
    assert.equal(person(c, 'r').factionId, '');
    assert.equal(person(c, 'r').faction, '');
    assert.equal(person(c, 'r')._formerFaction, '乙');
  });
  await test('E4 仅编号在归并时和姓名成员待遇相同', c => {
    delete person(c, 'r').faction;
    assert.equal(land(c).landFactionDissolve(fall), true);
    assert.equal(person(c,'r').factionId, 'A');
    assert.equal(person(c,'r').loyalty, 45);
    assert.equal(person(c,'r').stress, 30);
  });

  await test('E2 移交中途成员口拒绝，整笔原样', c => {
    const member = c.TM.FactionMembership, real = member.assignChar;
    member.assignChar = (ch, ...args) => ch.id === 'r' ? false : real(ch, ...args);
    c.TM.Factions.configureMembershipProvider(member);
    const was = snapshot(c);
    assert.equal(typeof land(c).landFactionDissolve(fall), 'string');
    assert.equal(snapshot(c), was);
  });
  await test('E2 旧档受让方仅有唯一姓名，成员不残留故国编号', c => {
    delete fac(c,'丁').id;
    assert.equal(land(c).landFactionDissolve({ ...fall, conqueror: '丁' }), true);
    assert.equal(person(c,'q').faction, '丁');
    assert.equal(person(c,'q').factionId, '');
  });
  await test('E2 同名下有只署名的军，不冒认其主', c => {
    c.GM.facs.push({ id:'B2', name:'乙', strength:20 });
    c.GM.armies.push({ id:'a', faction:'乙' });
    const was = snapshot(c);
    assert.equal(typeof land(c).landFactionDissolve({ ...fall, factionId:'B2' }), 'string');
    assert.equal(snapshot(c), was);
  });
  await test('E7 继统编号与姓名冲突，不能借名换人', c => {
    const was = snapshot(c);
    assert.equal(typeof land(c).landFactionSuccession({ factionId:'D', faction:'乙', newLeaderId:'t', newLeader:'乙使' }), 'string');
    assert.equal(snapshot(c), was);
  });

  console.log(require('path').basename(__filename) + ': ' + passed + ' passed, ' + failed + ' failed');
  if (failed) process.exitCode = 1;
}
run().catch(error => { console.error(error); process.exitCode = 1; });
