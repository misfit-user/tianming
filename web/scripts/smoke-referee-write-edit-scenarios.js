#!/usr/bin/env node
// scripts/smoke-referee-write-edit-scenarios.js — 裁判的通用改账 edit，别的剧本（推演两分·推2b）
//
// 绍宋：只有一个旧数字、没标单位的公库，照别家的样子立起来再拨银；天启：没立公库的一方照样。晚唐：新式账，引擎认的是本方自己那份财政配置。
// 单列一支：三部剧本各开一局，和 smoke-referee-write-edit.js 合在一起跑得太久。
'use strict';
const assert = require('assert/strict');
const { open, desk, side } = require('./lib-referee-opening');

let pass = 0, fail = 0;
async function test(name, fn) {
  if (only && !name.includes(only)) return;
  try { await fn(); pass++; console.log('PASS ' + name); }
  catch (e) { fail++; console.error('FAIL ' + name + ': ' + (e && e.stack || e)); }
}
const edit = (d, ...edits) => d.call('edit', { edits, reason: '奉诏', again: '另一笔' });
const ok = (r) => { assert(r.ok && r.changed, r.text); return r.text; };
const at = (c, p) => { const f = c.TM.Referee.Paths.find(c.GM, p); assert(!f.error, f.error); return f.hits[0].value; };

const only = process.argv[2];
(async () => {
  await test('没立账、只有一个旧数字的库：照别家的样子立起来，写明按什么认的，立了就能拨银', async () => {
    const s = await open('绍宋'), d = desk(s), pay = { kind: '支出', account: '国库', side: '高丽', resource: '银', amount: 5000, name: '遣使' };
    assert.equal(typeof side(s, '高丽').treasury, 'number');
    assert.match(d.call('treasury', pay).text, /先用 edit 把 facs\.高丽\.treasury 立成/);
    ok(d.call('edit', { edits: [{ path: 'facs.高丽.treasury', op: 'set', value: { money: 170000, grain: 0, cloth: 0 } }], reason: '旧数照剧本别家的公库都按贯记，认作存钱' }));
    ok(d.call('treasury', pay));
    assert.equal(side(s, '高丽').treasury.money, 165000);
    ok(edit(d, { path: 'facs.高丽.treasury.money', op: 'add', value: 1000 }));
    assert.equal(side(s, '高丽').treasury.money, 166000);
    const c = await open('天启'), m = desk(c);
    ok(edit(m, { path: 'facs.科尔沁蒙古.treasury', op: 'set', value: { money: 20000, grain: 0, cloth: 0 } }));
    ok(m.call('treasury', { kind: '收入', account: '国库', side: '科尔沁蒙古', resource: '银', amount: 100, name: '互市' }));
  });

  await test('晚唐（新式账）：税率、立罢、经常支出改的是引擎认的那一份', async () => {
    const t = await open('晚唐'), d = desk(t), G = t.GM, own = side(t, '唐朝廷').fiscalConfig, R = 'fiscalConfig.taxList.夏秋两税钱.rate';
    const central = () => t.CascadeTax.previewBudget({ game: G, skipAnnual: true }).totals.central.money, was = central();
    assert.match(ok(edit(d, { path: R, op: 'set', value: at(t, R) / 2 })), /每回合解中央银/);
    assert.equal(own.taxList[0].rate, G.fiscalConfig.taxList[0].rate);
    assert(central() < was * 0.9, was + ' → ' + central());
    const paid = t.FixedExpense.preview().recurring.money;
    ok(edit(d, { path: 'fiscalConfig.fixedExpense.recurringExpenses.度支拨宫中常用钱', op: 'remove' }));
    assert(!own.fixedExpense.recurringExpenses.some((e) => e.name === '度支拨宫中常用钱'));
    assert(t.FixedExpense.preview().recurring.money < paid);
  });

  console.log('\nsmoke-referee-write-edit-scenarios: ' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})();
