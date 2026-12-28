#!/usr/bin/env node
// scripts/smoke-referee-write-office.js — 裁判的写口「官职」（推演两分·推2-3）
//
// 官方剧本真开局，真的官册。断言官册上人换了、官衔跟着换、存档重读照官衔重认座位以后还是这样；
// 认不准的座、满员没写顶替谁、别方的人、一方之主、死人都不落，世界原样；落账代码报成了而座上没人的整笔撤回。
'use strict';
const assert = require('assert/strict');
const { open, desk, who, seats, side, world } = require('./lib-referee-opening');

let pass = 0, fail = 0;
async function test(name, fn) {
  try { await fn(); pass++; console.log('PASS ' + name); }
  catch (e) { fail++; console.error('FAIL ' + name + ': ' + (e && e.stack || e)); }
}
const ok = (r) => { assert(r.ok && r.changed, r.text); return r.text; };
const no = (c, d, input, re) => { const was = world(c), r = d.call('office', input); assert.equal(r.ok, false, r.text); assert.match(r.text, re); assert.equal(world(c), was, '没落却动了世界'); };
const reread = (c) => c._offSyncHoldersFromChars({ importSeats: true }); // 读档时照官衔重认座位的那一步

(async () => {
  const c = await open('天启'), d = desk(c);

  await test('罢免全部本兼各职：离座、官衔清空，重认座位也不会坐回去；再罢一次没有改动', async () => {
    assert(seats(c, '魏忠贤').length > 0);
    assert.match(ok(d.call('office', { kind: '罢免', who: '魏忠贤' })), /提督东厂.*出缺/);
    assert.deepEqual(seats(c, '魏忠贤'), []);
    assert.equal(who(c, '魏忠贤').officialTitle, '');
    const again = d.call('office', { kind: '罢免', who: '魏忠贤' });
    assert.deepEqual([again.ok, !!again.changed], [true, false]);
    reread(c);
    assert.deepEqual(seats(c, '魏忠贤'), []);
  });

  await test('满员的座要写明顶替谁；顶替以后旧人离座、别的座照留；人在外地的启程赴任，到了不会再授一次', async () => {
    no(c, d, { kind: '任命', who: '韩爌', post: '内阁首辅' }, /满员.*replace/);
    no(c, d, { kind: '任命', who: '韩爌', post: '内阁首辅', replace: '温体仁' }, /没有「温体仁」/);
    const kept = seats(c, '黄立极').filter((s) => !s.includes('首辅'));
    assert.match(ok(d.call('office', { kind: '任命', who: '韩爌', post: '内阁首辅', replace: '黄立极' })), /顶下黄立极.*启程赴顺天府/);
    assert.deepEqual(seats(c, '韩爌'), ['内阁·首辅·建极殿大学士']);
    assert.deepEqual(seats(c, '黄立极'), kept);
    const han = who(c, '韩爌');
    c._arriveCharNow(c.GM, han, '');
    assert(!han._travelTo, '到任以后还在路上');
    reread(c);
    assert.deepEqual(seats(c, '韩爌'), ['内阁·首辅·建极殿大学士']);
    assert.deepEqual(seats(c, '黄立极'), kept);
  });

  await test('几个衙门都有的官名不替他挑；写明衙门才落，官衔带衙门，重认座位不会认到别家', async () => {
    no(c, d, { kind: '任命', who: '孙承宗', post: '左侍郎' }, /不替你挑：吏部·左侍郎.*户部·左侍郎/);
    ok(d.call('office', { kind: '任命', who: '孙承宗', post: '户部左侍郎' }));
    reread(c);
    assert.deepEqual(seats(c, '孙承宗'), ['户部·左侍郎']);
  });

  await test('兼任留着原职，改任卸掉原职，只免一职留着别的', async () => {
    ok(d.call('office', { kind: '兼任', who: '孙承宗', post: '吏部左侍郎' }));
    assert.deepEqual(seats(c, '孙承宗').sort(), ['吏部·左侍郎', '户部·左侍郎'].sort());
    ok(d.call('office', { kind: '罢免', who: '孙承宗', post: '户部左侍郎' }));
    assert.deepEqual(seats(c, '孙承宗'), ['吏部·左侍郎']);
    ok(d.call('office', { kind: '任命', who: '孙承宗', post: '礼部左侍郎', replace: '温体仁' }));
    assert.deepEqual(seats(c, '孙承宗'), ['礼部·左侍郎']);
  });

  await test('下狱、起用出狱；官册外的差遣只记官衔', async () => {
    assert.match(ok(d.call('office', { kind: '罢免', who: '韩爌', after: '下狱' })), /下狱/);
    assert.equal(who(c, '韩爌')._imprisoned, true);
    no(c, d, { kind: '任命', who: '韩爌', post: '蓟辽督师' }, /官册里没有「蓟辽督师」.*offRoll/);
    assert.match(ok(d.call('office', { kind: '任命', who: '韩爌', post: '蓟辽督师', offRoll: true })), /出狱/);
    assert.equal(who(c, '韩爌')._imprisoned, false);
    assert.equal(who(c, '韩爌').officialTitle, '蓟辽督师');
    no(c, d, { kind: '任命', who: '韩爌', post: '首辅·建极殿大学士', offRoll: true }, /官册里就有这一座/);
  });

  await test('别方的官册一样办，不进朝廷的事件簿；跨方任用、一方之主、死人不落', async () => {
    const hj = side(c, '后金'), events = c.GM.evtLog.length, court = JSON.stringify(c.GM.officeTree);
    const was = seats(c, '代善');
    assert(was.length > 0);
    ok(d.call('office', { kind: '罢免', who: '代善' }));
    assert.deepEqual(seats(c, '代善'), []);
    ok(d.call('office', { kind: '任命', who: '代善', post: was[0].split('·').slice(1).join('·'), side: '后金' }));
    assert.deepEqual(seats(c, '代善'), [was[0]]);
    assert.equal(c.GM.evtLog.length, events, '后金的内务登进了事件簿');
    assert.equal(JSON.stringify(c.GM.officeTree), court, '动了朝廷的官册');
    assert.equal(d.rows().slice(-1)[0].faction, hj.id);
    no(c, d, { kind: '任命', who: '代善', post: '兵部尚书', side: '明朝廷' }, /未找到|先改投/);
    no(c, d, { kind: '罢免', who: '皇太极' }, /不在任免之列/);
    const gone = c.GM.chars.find((x) => x.alive === false && x.id && c.GM.chars.filter((y) => y.name === x.name).length === 1);
    if (gone) no(c, d, { kind: '任命', who: gone.id, post: '兵部尚书' }, /已殁|已死/);
  });

  await test('授职的代码报成了、座上却没有人：整笔撤回，连顶下去的那位也还在', async () => {
    const real = c._offAppointCharacter, rows = d.rows().length;
    c._offAppointCharacter = () => ({ ok: true });
    try { no(c, d, { kind: '任命', who: '袁崇焕', post: '兵部左侍郎', replace: '阎鸣泰' }, /整笔没落：授职以后官册上没有他/); }
    finally { c._offAppointCharacter = real; }
    assert(seats(c, '阎鸣泰').some((s) => s.includes('兵部')));
    assert.equal(d.rows().length, rows, '没落的记进了账');
  });

  await test('结案核：经过里写了任免而官册上没有的退回；还在议的、没办的不算写了', async () => {
    const back = desk(c).close('起用袁崇焕为兵部尚书，温体仁下狱。', '已办');
    assert.equal(back.ok, false);
    assert.match(back.said, /袁崇焕任兵部尚书/);
    assert.match(back.said, /温体仁下狱/);
    assert.equal(desk(c).close('廷臣议起用袁崇焕为兵部尚书，未行。', '已办').status, 'closed');
    assert.equal(desk(c).close('韩爌出任蓟辽督师，魏忠贤罢去。', '已办').status, 'closed');
  });

  await test('令核：令里要的任免早已如此（官制面板上当场办了）的，不用再落；没办成照实写的标未成', async () => {
    const done = desk(c, ['罢魏忠贤。']).close('厂臣已去，中外称快。', '已办');
    assert.deepEqual([done.status, done.outcome], ['closed', '']);
    const gave = desk(c, ['着袁崇焕为兵部尚书。']).close('廷议以边才难得，留中不发。', '未办成');
    assert.deepEqual([gave.ok, gave.status, gave.by, [...gave.unmet]], [true, 'failed', 'model', ['袁崇焕任兵部尚书']]);
    const paper = desk(c, ['着各部院据实回奏钱粮积弊。']).close('各部院陆续回奏，积弊在挪移与虚报。', '已办');
    assert.deepEqual([paper.status, paper.outcome], ['closed', 'paper']);
  });

  const t = await open('晚唐'), e = desk(t);
  await test('同衙同名的两座：都有人时要写明顶替谁，有缺的先坐缺着的那座；重认座位以后各归各位', async () => {
    no(t, e, { kind: '任命', who: '李德裕', post: '中书侍郎同平章事' }, /对得上几处|满员/);
    ok(e.call('office', { kind: '罢免', who: '李珏' }));
    ok(e.call('office', { kind: '任命', who: '李德裕', post: '中书侍郎同平章事' }));
    reread(t);
    assert.deepEqual(seats(t, '李珏'), []);
    assert.deepEqual(seats(t, '李德裕'), ['中书门下·政事堂·中书侍郎·同平章事']);
    assert.deepEqual(seats(t, '崔郸'), ['中书门下·政事堂·中书侍郎·同平章事']);
  });

  console.log('\nsmoke-referee-write-office: ' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
