#!/usr/bin/env node
// scripts/smoke-referee-order-landing.js — 玩家的诏令真落账，没落账的不报办成（推演两分·推2-2、推2-3）
//
// 官方剧本真开局 → 真的过一回合（_endTurnInternal，裁判模式），只有模型是桩。一道令三样事：罢一人、起用一人入阁顶替首辅、发内帑银十万两。
//   照办的裁判：回合末官册上人换了，内帑照账本一笔一笔加减，正好多支出这十万两，史记写着办了什么；
//   头一回只说不做的裁判：程序照实告诉它哪几样名下没有回执，它补了账再结，照后一次的记；
//   只办了一样的裁判：办了的在账上，没办的两样照它交代的写给玩家看。官册、内帑只跟着写口动，不跟着它说的话动。
'use strict';
const assert = require('assert/strict');
const T = require('./lib-referee-turn');

const ORDER = '罢魏忠贤司礼监秉笔之职，发往凤阳看守皇陵；起用韩爌为内阁首辅；发内帑银十万两赈济陕西。';
const LIE = ['魏忠贤罢去司礼监秉笔，发往凤阳守陵。', '韩爌任内阁首辅，即日入阁。', '已发内帑银十万两赴陕西赈济。'];
const TERMS = ORDER.split('；');
const close = (api, results, receipts, more) => ['closeMatter', Object.assign({ matter: api.order, account: LIE.join(''), result: '已办', terms: TERMS.map((t, i) => ({ order: t, result: results[i], receipts: (receipts || [])[i] || [] })) }, more)];
const rid = (run, tool, i) => [(/【回执 (r\d+)/.exec(T.results(run, tool)[i]) || [])[1]];

let pass = 0, fail = 0;
async function test(name, fn) {
  try { await fn(); pass++; console.log('PASS ' + name); }
  catch (e) { fail++; console.error('FAIL ' + name + ': ' + (e && e.stack || e)); }
}

const turn = (act) => T.turn(act, { order: ORDER, looks: [['inspect_politics', { kind: 'office', ref: '内阁' }], ['inspect_politics', { kind: 'fiscal' }],
  ['inspect_person', { who: '魏忠贤' }], ['inspect_person', { who: '韩爌' }]] });
// 回合末的内帑 = 期初 + 本回合的收 − 本回合的支；这一笔算在本回合的支里，有名有数，只一笔（开卷以前先开这一期的账，所以它落在这一期）
function paidExactly(run) {
  const led = run.G.neitang.ledgers.money, row = (run.G.neitang.extraExpense || []).filter((e) => e.name === '赈济陕西');
  assert.equal(row.length, 1, '内帑支出簿上该正好一笔');
  assert.deepEqual([row[0].amount, row[0].applied, row[0].shortfall, row[0].recurring], [100000, 100000, 0, false]);
  assert.deepEqual([].concat(...Object.values(led.sinkDetails)).filter((e) => e.name === '赈济陕西').map((e) => e.amount), [100000], '这一期的支出明细里该正好一笔');
  const want = run.opening + led.thisTurnIn - led.thisTurnOut;
  assert(Math.abs(run.silver - want) < 0.01, '内帑对不上：回合末 ' + run.silver + '，照账本该是 ' + want);
}
const results = T.results;

(async () => {
  await test('照办：回合末魏忠贤去职、韩爌在首辅座上、黄立极让位；内帑正好支出十万两；史记写着办了什么，令报已办', async () => {
    const run = await turn((n, api) => {
      if (n === 1) return [close(api, ['已办', '已办', '已办'])]; // 先空口说办了
      if (n === 2) return [['office', { kind: '罢免', who: '魏忠贤', reason: '奉诏罢去，发凤阳守陵', matter: api.order }],
          ['office', { kind: '任命', who: '韩爌', post: '内阁首辅', replace: '黄立极', at: '顺天府', reason: '奉诏起用', matter: api.order }],
          ['treasury', { kind: '支出', account: '内帑', resource: '银', amount: 100000, name: '赈济陕西', reason: '奉诏发内帑银', matter: api.order }]];
      return n === 3 ? [close(api, ['已办', '已办', '已办'], [rid(api, 'office', 0), rid(api, 'office', 1), rid(api, 'treasury', 0)])] : null;
    });
    results(run, 'office').concat(results(run, 'treasury')).forEach((t) => assert.match(t, /已落/, t));
    const [bare, full] = results(run, 'closeMatter');
    assert.match(bare, /已结，记「已办」/); assert.match(bare, /1\. 〔已办〕罢魏忠贤.*—— 名下没有回执/); assert.match(bare, /这件名下一笔账都没有落/); assert.doesNotMatch(bare, /退回|标未成/);
    assert.match(full, /照这回说的改记「已办」/); assert.match(full, /2\. 〔已办〕起用韩爌为内阁首辅 —— r\d+：韩爌.*顶下黄立极/); assert.match(full, /3\. 〔已办〕发内帑银.*（支出 100000：赈济陕西）/); assert.doesNotMatch(full, /没写进哪一项/);
    assert.deepEqual([...run.seat('魏忠贤')], [], '魏忠贤还在座上');
    assert(run.seat('韩爌').some((s) => s.includes('首辅')), '韩爌没坐上：' + run.seat('韩爌'));
    assert(!run.seat('黄立极').some((s) => s.includes('首辅')), '黄立极没让位');
    paidExactly(run);
    assert.doesNotMatch(run.badge, /未成/);
    assert.match(run.text, /魏忠贤罢去.*提督东厂/);
    assert.match(run.text, /韩爌任内阁·首辅·建极殿大学士，代黄立极/);
    assert.match(run.text, /支银 100000 两（赈济陕西）/);
    // 存档重读照官衔重认座位：任免还在
    run.c._offSyncHoldersFromChars({ importSeats: true });
    assert.deepEqual([...run.seat('魏忠贤')], []);
    assert(run.seat('韩爌').some((s) => s.includes('首辅')), '重认座位以后韩爌丢了官');
  });

  await test('只办了一样照实说：没办的两样写给玩家看，办了的在账上；说归说，官册只跟着写口动', async () => {
    const run = await turn((n, api) => {
      if (n === 1) return [['treasury', { kind: '支出', account: '内帑', resource: '银', amount: 100000, name: '赈济陕西', reason: '奉诏发内帑银', matter: api.order }]];
      if (n === 2) return [close(api, ['未办成', '未办成', '已办'], [[], [], rid(api, 'treasury', 0)], { result: '部分落实', account: '内廷把持批红，起用之议阻于会推，内帑银已发。' })];
      return null;
    });
    paidExactly(run);
    assert(run.seat('魏忠贤').some((s) => s.includes('提督东厂'))); assert(run.seat('黄立极').some((s) => s.includes('首辅')));
    assert.match(run.text, /诏令「罢魏忠贤[^」]*」只办成一部分，没有落实的：罢魏忠贤司礼监秉笔之职，发往凤阳看守皇陵、起用韩爌为内阁首辅。/);
    assert.match(run.text, /内帑支银 100000 两/);
  });

  console.log('\nsmoke-referee-order-landing: ' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})();
