#!/usr/bin/env node
// scripts/smoke-referee-write-treasury.js — 裁判的写口「钱粮」（推演两分·推2-2）
//
// 官方剧本真开局，真的账本。断言库存真的动了、动的数和写的一样、收支簿和事件簿有这一笔；调拨两头相等；
// 库里不够、没立账、单位不明、数目写错的都不落，世界原样；落账代码少动了一头的整笔撤回。令和经过里的数目怎么认，另列一张表。
'use strict';
const assert = require('assert/strict');
const { open, desk, side, stock, world } = require('./lib-referee-opening');

let pass = 0, fail = 0;
async function test(name, fn) {
  try { await fn(); pass++; console.log('PASS ' + name); }
  catch (e) { fail++; console.error('FAIL ' + name + ': ' + (e && e.stack || e)); }
}
const ok = (r) => { assert(r.ok && r.changed, r.text); return r.text; };
const no = (c, d, input, re) => { const was = world(c), r = d.call('treasury', input); assert.equal(r.ok, false, r.text); assert.match(r.text, re); assert.equal(world(c), was, '没落却动了世界'); };
const pay = (more) => Object.assign({ kind: '支出', account: '国库', resource: '银', amount: 100000, name: '赈济陕西' }, more);

(async () => {
  const c = await open('天启'), M = '明朝廷';

  await test('支出：库存、流水、支出簿、事件簿都是这一笔，回执写原来和现在', async () => {
    const d = desk(c), was = stock(c, M, 'guoku'), eb = c.GM.evtLog.length;
    assert.match(ok(d.call('treasury', pay())), new RegExp(was + ' → ' + (was - 100000) + ' 两'));
    assert.equal(stock(c, M, 'guoku'), was - 100000);
    assert.deepEqual([c.GM.guoku.money, c.GM.guoku.balance], [was - 100000, was - 100000]);
    const row = c.GM.guoku.extraExpense.slice(-1)[0];
    assert.deepEqual([row.name, row.applied, row.shortfall, row.recurring], ['赈济陕西', 100000, 0, false]);
    assert(c.GM.evtLog.slice(eb).some((e) => e.type === '财政' && e.text.includes('赈济陕西')));
  });

  await test('库里不够的不落，回执写现存多少；数目不是整数、没写名目的不落', async () => {
    const d = desk(c), have = stock(c, M, 'guoku');
    no(c, d, pay({ amount: have + 1 }), new RegExp('现存银 ' + have + ' 两，不够'));
    no(c, d, pay({ amount: 0.5 }), /整数/);
    no(c, d, pay({ amount: -3 }), /整数/);
    no(c, d, pay({ name: '' }), /名目/);
    no(c, d, pay({ account: '某某仓' }), /没有这处地方库/);
    no(c, d, pay({ side: '科尔沁蒙古' }), /没有公库/);
  });

  await test('调拨：内帑到国库、国库到地方库，一头出多少另一头进多少', async () => {
    const d = desk(c), total = () => stock(c, M, 'guoku') + stock(c, M, 'neitang'), sum = total(), inner = stock(c, M, 'neitang');
    ok(d.call('treasury', { kind: '调拨', account: '内帑', to: '国库', resource: '银', amount: 1500000, name: '内帑充太仓' })); // 过百万的也照实动，不被金额上限截
    assert.equal(stock(c, M, 'neitang'), inner - 1500000);
    assert.equal(total(), sum);
    const region = c.GM.adminHierarchy.player.divisions.find((x) => x.name.includes('陕西')), code = 'province:' + region.id, there = stock(c, M, code), here = stock(c, M, 'guoku');
    ok(d.call('treasury', { kind: '调拨', account: '国库', to: region.name, resource: '银', amount: 50000, name: '解陕赈银' }));
    assert.deepEqual([stock(c, M, code), stock(c, M, 'guoku')], [there + 50000, here - 50000]);
    no(c, d, { kind: '调拨', account: '国库', to: '太仓', resource: '银', amount: 10, name: '空转' }, /同一本库/);
  });

  await test('同一件里从同一本库再出一笔，要写明不是重复', async () => {
    const d = desk(c);
    ok(d.call('treasury', pay({ amount: 1000 })));
    no(c, d, pay({ amount: 1000, name: '再赈陕西' }), /疑似重复/);
    ok(d.call('treasury', pay({ amount: 1000, name: '再赈陕西', again: '第二批，另有诏' })));
  });

  await test('别的势力一样办：在它自己那本上加减，不碰朝廷的库，不进朝廷的事件簿；两方之间调拨两头相等', async () => {
    const d = desk(c), hj = stock(c, '后金', 'guoku'), here = stock(c, M, 'guoku'), eb = c.GM.evtLog.length;
    ok(d.call('treasury', pay({ side: '后金', name: '赏八旗' })));
    assert.deepEqual([stock(c, '后金', 'guoku'), stock(c, M, 'guoku'), c.GM.evtLog.length], [hj - 100000, here, eb]);
    const cx = stock(c, '朝鲜', 'guoku');
    ok(d.call('treasury', { kind: '调拨', account: '国库', to: '国库', toSide: '朝鲜', resource: '银', amount: 20000, name: '助朝鲜兵饷' }));
    assert.deepEqual([stock(c, '朝鲜', 'guoku'), stock(c, M, 'guoku')], [cx + 20000, here - 20000]);
  });

  await test('财政写口没照数动的（报成了、只动一半、另一头没收）整笔撤回，先动的那头也回去', async () => {
    const d = desk(c), real = c.applyAITurnChanges, input = { kind: '调拨', account: '国库', side: '朝鲜', to: '国库', toSide: M, resource: '银', amount: 5000, name: '还饷' };
    c.applyAITurnChanges = () => ({ ok: true });
    try { no(c, d, input, /该入 5000，实动 0/); } finally { c.applyAITurnChanges = real; }
    c.applyAITurnChanges = (batch) => { batch.fiscal_adjustments.forEach((r) => { r.amount /= 2; }); return real(batch); };
    try { no(c, d, input, /该入 5000，实动 2500/); } finally { c.applyAITurnChanges = real; }
    c.applyAITurnChanges = () => ({ ok: false, applied: { failed: [{ reason: '试验拒收' }] } });
    try { no(c, d, input, /试验拒收/); } finally { c.applyAITurnChanges = real; }
    assert.equal(d.rows().length, 0, '没落的记进了账');
  });

  await test('结案核、令核：写了拨多少，账上要有这一笔；只拨了一半的不能报已办，照实写部分落实就结', async () => {
    const lie = desk(c).close('国库已拨银三万两赴陕。', '已办');
    assert.equal(lie.ok, false);
    assert.match(lie.said, /账上没有这一笔银 30000 两/);
    const d = desk(c, ['发太仓银三万两赈陕西。']);
    ok(d.call('treasury', pay({ amount: 10000 })));
    assert.match(d.close('库藏将尽，先发一批。', '已办').said, /拨银 30000 两（只拨了 10000）/);
    const half = d.close('库藏将尽，先发银一万两。', '部分落实');
    assert.deepEqual([half.status, half.outcome, [...half.unmet]], ['closed', 'partial', ['拨银 30000 两（只拨了 10000）']]);
    assert.match(desk(c, ['发太仓银三万两赈陕西。']).close('库藏将尽，一两未发。', '部分落实').said, /一样都没落账/);
  });

  await test('令和经过里的数目：写得明白的才认，常例、欠额、税额、还在议的不认', async () => {
    const read = (text, use) => [...c.TM.Referee.Claims.spending(text, use || 'order')].map((x) => x.resource + ' ' + x.amount);
    [['户部发太仓银十万两赈济陕西。', ['money 100000']], ['发内帑银五十万两、粮二万石充辽饷。', ['money 500000', 'grain 20000']], ['户部发太仓银，十万两赈济陕西。', ['money 100000']],
      ['发帑银三十五万赈陕。', ['money 350000']], ['赏银两万两。', ['money 20000']], ['拨银1,000,000两。', ['money 1000000']], ['赐钱五千贯绢三百匹。', ['money 5000', 'cloth 300']],
      ['岁给银十万两。', []], ['加派辽饷二百万两。', []], ['不得发银十万两。', []], ['陕西欠饷三十万两，着户部清查。', []], ['发兵三万。', []]
    ].forEach(([text, want]) => assert.deepEqual(read(text), want, text));
    assert.deepEqual(read('拟拨银十万两，未行。', 'account'), []);
  });

  const s = await open('绍宋');
  await test('没写单位的旧数字库不猜；粮布照样记', async () => {
    const d = desk(s), was = stock(s, '大金', 'guoku', 'grain');
    no(s, d, pay({ side: '高丽', amount: 10 }), /未标明资源、单位/);
    ok(d.call('treasury', pay({ side: '大金', resource: '粮', amount: 200000, name: '南征军粮' })));
    assert.equal(stock(s, '大金', 'guoku', 'grain'), was - 200000);
    assert.match(ok(d.call('treasury', pay({ account: '内帑', name: '犒赏御营' }))), /贯/);
  });

  console.log('\nsmoke-referee-write-treasury: ' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
