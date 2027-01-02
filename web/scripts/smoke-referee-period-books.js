#!/usr/bin/env node
// scripts/smoke-referee-period-books.js — 裁判回合里，这一期的税饷照账本算一次（规划稿 0.1：走时间的归程序）
//
// 官方剧本真开局，走真的「ai」那一步，只把裁判本身换成桩。传统回合：开卷以前征税、发俸饷各一次，重推不重算；
// 即时时钟：月结已经算过，这里一次也不算。晚唐两本账，原来这一步没人算，一期税饷全漏。
'use strict';
const assert = require('assert/strict');
const O = require('./lib-referee-opening');

(async () => {
  let fails = 0;
  for (const name of ['晚唐', '天启']) {
    const c = await O.open(name), G = c.GM, H = c.TM.Referee.Harness, step = c.TM.Endturn.PipelineSteps.list.find((s) => s.name === 'ai'), n = { tax: 0, pay: 0 };
    c.P.conf.refereeModeEnabled = true;
    const tax = c.CascadeTax.collect, pay = c.FixedExpense.collect;
    c.CascadeTax.collect = function () { n.tax++; return tax.apply(this, arguments); };
    c.FixedExpense.collect = function () { n.pay++; return pay.apply(this, arguments); };
    let seen = null;
    H.run = async () => { seen = { calls: Object.assign({}, n), army: G.guoku.ledgers.money.sinks.军饷 || 0 }; throw Object.assign(new Error('桩：只看开卷以前'), { stub: true }); };
    const go = async (meta) => { const ctx = { GM: G, meta: Object.assign({ aiMode: 'referee' }, meta), input: {}, results: {} }; for (const again of [1, 2]) await step.fn(ctx).catch((e) => { if (!e.stub) throw e; }); };
    try {
      await go({ clockDriven: true });
      assert.deepEqual(n, { tax: 0, pay: 0 }, '即时时钟下月结算过了，又算了一遍');
      await go({});
      assert.deepEqual(n, { tax: 1, pay: 1 }, '同一回合重推，税饷重算了');
      assert.deepEqual(seen.calls, { tax: 1, pay: 1 }); assert(seen.army > 0, '裁判开卷时军饷还没出账');
      console.log('PASS ' + name + '·开卷以前税饷各算一次，重推不重算，即时时钟下不算');
    } catch (e) { fails++; console.error('FAIL ' + name + '：' + (e && e.stack || e)); }
  }
  process.exit(fails ? 1 : 0);
})();
