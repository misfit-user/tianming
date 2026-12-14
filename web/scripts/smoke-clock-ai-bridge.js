#!/usr/bin/env node
'use strict';
// clock-phase1 校验外层跳过 systems；这里还要走主 AI 的内部上下文和真实 runMain。
// 与 verify-runmain-golden 共用沙箱、固定应答；收支探针只改测试的局部余额。
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const vm = require('node:vm');
const golden = require('./verify-runmain-golden');
const root = path.join(__dirname, '..');
const harness = path.join(__dirname, 'headless-smoke.js');
const src = fs.readFileSync(harness, 'utf8').replace(/^#![^\n]*\n/, '')
  .replace(/\nmain\(\);\s*$/, '\nreturn { makeStubs, parseIndexHtmlScripts };');
const h = new Function('require', 'process', '__dirname', '__filename', 'module', 'exports', src)(
  require, process, __dirname, harness, { exports: {} }, {});
const c = vm.createContext(h.makeStubs().win);
for (const file of h.parseIndexHtmlScripts({ includeLazyScenarios: false })) {
  if (path.basename(file) === 'tm-test-harness.js') break;
  c.document.currentScript = { src: 'http://127.0.0.1/' + file };
  vm.runInContext(fs.readFileSync(path.join(root, file), 'utf8'), c, { filename: file });
  c.document.currentScript = null;
}
const ai = c.TM.Endturn.AI;
const calls = [];
golden.installCallStub(ai.subcalls, golden.makeCallStub(calls));
ai.prompt.build = ctx => { ctx.prompt = golden.makeCtx().prompt; };
ai.apply.writeBack = ctx => { ctx.record.shizhengji = '如常。'; };
ai.followup.run = () => {};
c.showLoading = () => {};
async function infer(clockDriven) {
  golden.setupCannedWorld(c);
  let balance = 100;
  const ledger = [];
  c.CascadeTax.collect = () => { ledger.push('tax'); balance += 7; };
  c.FixedExpense.collect = () => { ledger.push('expense'); balance -= 11; };
  const clockWindow = { fromDay: 90, toDay: 120, elapsedDays: 30, monthlySeq: 4 };
  const outer = { input: {}, meta: clockDriven ? { clockDriven, clockWindow } : {} };
  if (clockDriven) { c.CascadeTax.collect(); c.FixedExpense.collect(); }
  calls.length = 0;
  await c._endTurn_aiInfer({}, '', [], {}, outer);
  assert.ok(calls.some(call => call.id === 'sc1'));
  assert.deepEqual(ledger, ['tax', 'expense'], '手动仅收支一次；已日拍月结则不再收支');
  assert.equal(balance, 96);
  if (clockDriven) assert.deepEqual(outer.meta.aiInferMeta.clockWindow, clockWindow);
}
(async () => {
  await infer(false);
  await infer(true);
  console.log('PASS clock AI bridge: one collection per interval, manual and clock-driven');
  process.exit(0); // 沙箱里有不随脚本退出的 UI 定时器。
})().catch(error => { console.error(error); process.exit(1); });
