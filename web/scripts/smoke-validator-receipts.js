#!/usr/bin/env node
'use strict';
// smoke-validator-receipts — 正文里的任命、银数不动账，照字眼核出来的也不记成「没落成的账」（2026-12-31；2026-11-17 那版还记回执交还 AI）
//   ① 官职：经过写「擢某为某官」、office_assignments 里没有 → 世上没任命，也不记回执。
//   ② 钱粮：经过里的银数与 fiscal_adjustments 对不上 → 不动库，也不记回执。
//   ③ 主写回不因正文里的字眼多记失败，整批落账的调用方也不因此撤回整批。
// 跑的是真代码：generated/tm-ai-change-applier.bundle.js 的 applyAITurnChanges，记账经 tm-endturn-apply-stages.js
// 真的 recordUnappliedChange。人事那一路见 smoke-personnel-death-pipeline-routing。
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');
let pass = 0, fail = 0;
function ok(cond, msg) { if (cond) { pass++; console.log('  ok - ' + msg); } else { fail++; console.error('  FAIL - ' + msg); } }

function makeCtx() {
  const ctx = {
    console: { log() {}, warn() {}, info() {}, error() {} },
    Math, Date, JSON, Object, Array, Number, String, Boolean, RegExp,
    isFinite, isNaN, parseInt, parseFloat, Promise, Symbol, Map, Set,
    setTimeout: () => 0, clearTimeout: () => {}, Error, TypeError, RangeError
  };
  ctx.window = ctx; ctx.global = ctx; ctx.globalThis = ctx;
  ctx.TM = { errors: { capture() {}, captureSilent() {} } };
  ctx.GameEventBus = { emit() {}, on() {} };
  ctx._dbg = () => {}; ctx.getTSText = () => '';
  ctx.addEB = () => {};
  vm.createContext(ctx);
  ['tm-ai-change-pathutils.js', 'tm-ai-change-army.js', 'tm-ai-change-narrative.js', 'generated/tm-ai-change-applier.bundle.js', 'tm-endturn-apply-stages.js']
    .forEach((f) => vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), ctx, { filename: f }));
  return ctx;
}
function baseGM(extra) {
  return Object.assign({
    turn: 3, facs: [{ name: '明朝廷' }], officeTree: [], _turnReport: [], armies: [], publicTreasury: {},
    guoku: { money: 5000000, balance: 5000000, monthlyIncome: 400000, monthlyExpense: 380000, extraIncome: [], extraExpense: [] },
    neitang: { money: 2000000, balance: 2000000, monthlyIncome: 60000, monthlyExpense: 50000, extraIncome: [], extraExpense: [] },
    chars: [{ name: '孙承宗', officialTitle: '兵部尚书', position: '兵部尚书', alive: true, faction: '明朝廷', resources: {} }]
  }, extra || {});
}
const receipts = (ctx, field) => (ctx.GM._unappliedChanges || []).filter((u) => u && u.field === field && u.source === 'narrative-check');

console.log('=== ① 官职：经过里的任命不补录 ===');
{
  const ctx = makeCtx();
  ctx.GM = baseGM(); ctx.P = { playerInfo: {}, adminHierarchy: {} };
  ctx.applyAITurnChanges({ shizhengji: '上以辽事日亟，擢孙承宗为督师，经略蓟辽。' });
  const sun = ctx.GM.chars[0];
  ok(sun.officialTitle === '兵部尚书' && sun.position === '兵部尚书', '世上孙承宗没有就任督师（原先 onAppointment 照字眼任命；实为 ' + sun.officialTitle + '）');
  ok(!receipts(ctx, 'office_assignments').length, '照字眼认出来的任命不记回执');
  const log = (ctx.GM._officeValidatorLog || []).slice(-1)[0] || {};
  ok(log.patched === 0 && log.asked === 1 && (log.missing || []).length === 1, '官职校验账照记（剧本编辑器快测读它）：认出 1 条、补 0、交还 1');
}

console.log('=== ② 钱粮：经过里的银数对不上，差额不动库 ===');
{
  const ctx = makeCtx();
  ctx.GM = baseGM(); ctx.P = { playerInfo: {}, adminHierarchy: {} };
  ctx.applyAITurnChanges({
    shizhengji: '上谕颁救陕大诏：其一，发内帑四十万两，专赈陕北最急之州县；其二，拨太仓银二十万，以济饥民。',
    shilu_text: '上谕颁救陕大诏，发内帑四十万，赈陕北最急州县。'
  });
  ok(ctx.GM.guoku.money === 5000000 && ctx.GM.neitang.money === 2000000, '国库、内帑一文不动（原先往国库补扣差额）');
  ok(!ctx.GM.guoku.extraExpense.some((e) => e && e._autoPatched) && !ctx.GM.guoku.extraIncome.some((e) => e && e._autoPatched), '不再往国库塞「叙事脱节补录」条目');
  ok(!receipts(ctx, 'fiscal_adjustments').length, '照字眼加出来的银数不记回执');
  const log = (ctx.GM._fiscalValidatorLog || []).slice(-1)[0] || {};
  ok(Array.isArray(log.warnings) && log.warnings.length === 1, '钱粮校验账照记（剧本编辑器快测读它）');
}

console.log('=== ③ 怀疑不算写回失败 ===');
{
  // 主写回：严格校验 + 逐条落账
  const ctx = makeCtx();
  ctx.GM = baseGM(); ctx.P = { playerInfo: {}, adminHierarchy: {} };
  const res = ctx.applyAITurnChanges({ _strictValidation: true, _commitMode: 'per-item', shizhengji: '擢孙承宗为督师。发内帑四十万两赈陕。' });
  const failed = (res && res.applied && res.applied.failed) || [];
  ok(res && res.ok === true && !failed.some((f) => f && f.code === 'consistency-unlanded'), '主写回不再多记「一致性校验未落地」（实记 ' + failed.length + ' 条失败）');
  ok(!receipts(ctx, 'office_assignments').length && !receipts(ctx, 'fiscal_adjustments').length, '正文里的字眼不记成没落成的账');
  // 整批落账的调用方：严格校验、不逐条
  const ctx2 = makeCtx();
  ctx2.GM = baseGM({ custom: 1 }); ctx2.P = { playerInfo: {}, adminHierarchy: {} };
  const res2 = ctx2.applyAITurnChanges({ _strictValidation: true, shizhengji: '擢孙承宗为督师。', fiscal_adjustments: [{ target: 'guoku', kind: 'expense', name: '犒军银', amount: 50000, reason: '犒赏辽东守军' }] });
  ok(res2 && res2.ok === true && !res2.rolledBack && ctx2.GM.guoku.money === 5000000 - 50000, '整批落账：怀疑不撤回整批，同批的犒军银照扣（原先整批撤回）');
}

console.log('[smoke-validator-receipts] ' + (fail ? 'FAIL' : 'PASS') + ' — ' + pass + ' 通过 / ' + fail + ' 失败');
process.exit(fail ? 1 : 0);
