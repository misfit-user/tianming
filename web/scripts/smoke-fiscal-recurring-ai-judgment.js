#!/usr/bin/env node
'use strict';
// smoke-fiscal-recurring-ai-judgment — 行1 尾巴·常年还是一次性由 AI 判（2026-11-17，行动结算稿 3.4 节）
//   ① AI 标成常年的收支照常年记。原先名目、缘由里带赏、赈、犒等字又不带岁、年例等字，就被强改成一次性。
//   ② AI 停一条年例，名字对不上：记未落地，列出现有的年例。原先一声不吭。名字对得上的照常停。
//   ③ AI 读回【长期财政年例】：列到 40 条，多的写明另有几条；每条写起于哪回合；不足一万的写原数（原先折成 0 万）。
// 跑的是真代码：写回走 generated/tm-ai-change-applier.bundle.js 的 applyAITurnChanges；
// 读回取数走同一包里的 buildFullAIContext，读回文字由 tm-endturn-ai.js 里的 _tmDescribeRecurringFiscal 按函数名从语法树截出来执行。
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const acorn = require('acorn');

const ROOT = path.resolve(__dirname, '..');
let pass = 0, fail = 0;
function ok(cond, msg) { if (cond) { pass++; console.log('  ok - ' + msg); } else { fail++; console.error('  FAIL - ' + msg); } }

const ctx = {
  console, Math, Date, JSON, Object, Array, Number, String, Boolean, RegExp,
  isFinite, isNaN, parseInt, parseFloat, Promise, Symbol, Map, Set,
  setTimeout: () => 0, clearTimeout: () => {}, setInterval: () => 0, clearInterval: () => {},
  Error, TypeError, RangeError, GM: null, P: {}
};
ctx.window = ctx; ctx.global = ctx; ctx.globalThis = ctx;
ctx.TM = { errors: { capture() {}, captureSilent() {} } };
vm.createContext(ctx);
['tm-ai-change-pathutils.js', 'tm-ai-change-army.js', 'tm-ai-change-narrative.js', 'generated/tm-ai-change-applier.bundle.js'].forEach((f) => {
  vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), ctx, { filename: f });
});

function freshGM(extra) {
  return Object.assign({
    turn: 12,
    chars: [], facs: [], parties: [], classes: [], armies: [], items: [], regions: [],
    guoku: { money: 5000000, balance: 5000000, monthlyIncome: 80000, monthlyExpense: 75000, extraIncome: [], extraExpense: [] },
    neitang: { money: 2000000, balance: 2000000, monthlyIncome: 60000, monthlyExpense: 50000, extraIncome: [], extraExpense: [] },
    _turnReport: []
  }, extra || {});
}

console.log('=== ① AI 标成常年的照常年记 ===');
{
  ctx.GM = freshGM();
  const res = ctx.applyAITurnChanges({ fiscal_adjustments: [
    // 名目、缘由带「赈」，不带「岁」「年例」等字：原先正是被强改成一次性的那种
    { target: 'guoku', kind: 'expense', name: '陕西赈粜', amount: 240000, recurring: true, reason: '陕西大饥，开仓赈粜，按月给发至秋成' },
    { target: 'guoku', kind: 'expense', name: '犒赏宁锦将士', amount: 50000, reason: '宁锦大捷' }
  ] });
  const zhen = ctx.GM.guoku.extraExpense.find((e) => e.name === '陕西赈粜');
  const kao = ctx.GM.guoku.extraExpense.find((e) => e.name === '犒赏宁锦将士');
  ok(res.ok === true, '整批落账');
  ok(zhen && zhen.recurring === true && zhen.executionStatus === 'scheduled', 'AI 标常年的「陕西赈粜」照常年记、排进按月结算（原先名目带「赈」就被强改成一次性）');
  ok(kao && kao.recurring === false && kao.executionStatus === 'completed', 'AI 没标常年的「犒赏宁锦将士」照一次性当场支出');
  ok(ctx.GM.guoku.money === 5000000 - 50000, '当场只扣一次性的 5 万，常年的等月结');
}

console.log('=== ② AI 停年例：名字对不上记未落地，对得上照常停 ===');
{
  ctx.GM = freshGM();
  ctx.GM.guoku.extraIncome.push({ id: 'fa_salt', name: '两淮盐课加征', amount: 300000, recurring: true, addedTurn: 3, reason: '加征' });
  ctx.GM.guoku.extraIncome.push({ id: 'fa_old', name: '旧抄没', amount: 80000, recurring: false, addedTurn: 2 });
  const miss = ctx.applyAITurnChanges({ _commitMode: 'per-item', fiscal_adjustments: [
    { target: 'guoku', kind: 'income', action: 'stop', name: '盐课加征', reason: '停征' }
  ] });
  const f = (miss.applied && miss.applied.failed || []).find((x) => x.fiscal_adjustment && x.fiscal_adjustment.action === 'stop');
  ok(f && /没有名为「盐课加征」的收入年例/.test(f.reason), '名字对不上：记未落地（原先一声不吭）');
  ok(f && /现有：两淮盐课加征/.test(f.reason) && !/旧抄没/.test(f.reason), '原因里列出现有的常年收入（一次性的不列）');
  ok(ctx.GM.guoku.extraIncome[0].recurring === true, '对不上就不动，原年例照旧');
  const atomic = ctx.applyAITurnChanges({ fiscal_adjustments: [{ target: 'guoku', kind: 'income', action: 'stop', name: '盐课加征' }] });
  ok(atomic.ok === false && atomic.applied.failed.some((x) => /没有名为「盐课加征」/.test(String(x.reason))), '整批落账的调用方也拿得到这条失败');
  const hit = ctx.applyAITurnChanges({ _commitMode: 'per-item', fiscal_adjustments: [
    { target: 'guoku', kind: 'income', action: 'stop', name: '两淮盐课加征', reason: '停征' }
  ] });
  const salt = ctx.GM.guoku.extraIncome.find((e) => e.name === '两淮盐课加征');
  ok(hit.ok === true && !(hit.applied.failed || []).length && salt.recurring === false && salt.executionStatus === 'stopped', '名字对得上的照常停');
}

console.log('=== ③ AI 读回【长期财政年例】 ===');
{
  const src = fs.readFileSync(path.join(ROOT, 'tm-endturn-ai.js'), 'utf8');
  let hitFn = null;
  (function walk(node) {
    if (!node || hitFn || typeof node.type !== 'string') return;
    if (node.type === 'FunctionDeclaration' && node.id && node.id.name === '_tmDescribeRecurringFiscal') { hitFn = node; return; }
    Object.keys(node).forEach((k) => { const v = node[k]; if (Array.isArray(v)) v.forEach(walk); else if (v && typeof v.type === 'string') walk(v); });
  })(acorn.parse(src, { ecmaVersion: 'latest', sourceType: 'script' }));
  if (!hitFn) throw new Error('tm-endturn-ai.js 里找不到 _tmDescribeRecurringFiscal');
  vm.runInContext(src.slice(hitFn.start, hitFn.end) + '\nthis.__describe = _tmDescribeRecurringFiscal;', ctx, { filename: 'tm-endturn-ai.js#_tmDescribeRecurringFiscal' });

  const income = [];
  for (let i = 0; i < 44; i++) income.push({ id: 'fa_' + i, name: '杂课' + i, amount: 200000 + i * 1000, recurring: true, addedTurn: 4 });
  income.push({ id: 'fa_small', name: '陕西赈粜', amount: 3000, recurring: true, addedTurn: 9, reason: '陕西大饥' });
  ctx.GM = freshGM({ guoku: { money: 5000000, balance: 5000000, monthlyIncome: 80000, monthlyExpense: 75000, turnDays: 30, extraIncome: income, extraExpense: [] } });
  const fd = ctx.buildFullAIContext().variables.fiscalDynamic;
  const text = ctx.__describe(fd);
  const listed = (text.match(/\n    · /g) || []).length;
  ok(/【长期财政年例】/.test(text), '读回段题为【长期财政年例】（未落地原因里叫的就是这个名）');
  ok(listed === 40 && /另有 5 条未列/.test(text), '列到 40 条，多的写明另有 5 条（原先列满 12 条就不提了；实列 ' + listed + '）');
  ok(/《杂课43》岁额约24万，本回合约2万，T4起/.test(text), '每条写岁额、本回合额、起于哪回合');
  ok(ctx.__describe({ active: [fd.active.find((x) => x.name === '陕西赈粜')], turnDays: 30, monthRatio: 1 }).indexOf('《陕西赈粜》岁额约3000，本回合约250，T9起；因：陕西大饥') >= 0, '不足一万的写原数（原先折成「0万」，AI 看不出有多少）');
  ok(/常年还是一次性由你判/.test(text) && /action:stop/.test(text), '读回里交代：常年还是一次性由 AI 判，标错了用 action:stop 停');
  ok(ctx.__describe({ active: [] }) === '' && ctx.__describe(null) === '', '没有年例就不出这一段');
}

console.log('[smoke-fiscal-recurring-ai-judgment] ' + (fail ? 'FAIL' : 'PASS') + ' — ' + pass + ' 通过 / ' + fail + ' 失败');
process.exit(fail ? 1 : 0);
