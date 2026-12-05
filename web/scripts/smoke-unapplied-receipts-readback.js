#!/usr/bin/env node
'use strict';
// smoke-unapplied-receipts-readback — 行1 尾巴·上次写回没落成的账交还 AI（2026-11-17，行动结算稿 3.1 节「有回执」）
//   写回各处的回执（认不到区划、状态立不起来、停年例对不上、条目处理出错……）记进 GM._unappliedChanges，
//   原先只进控制台与事件簿，AI 看不到。现在下回合的推演提示词里列出来：
//   只列最近一回合的；同样的并成一条记次数；至多 20 条，多的写明另有几条；末尾交代没落成的照没发生算。
// 跑的是真代码：回执经 tm-endturn-apply.js 的 _tmRecordSemanticFailure（按函数名从语法树截出）
// 进 tm-endturn-apply-stages.js 的 recordUnappliedChange（整个装进 vm），再由 tm-endturn-ai-context.js 的
// appendPromptPolicyContext 读出来。
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const acorn = require('acorn');

const ROOT = path.resolve(__dirname, '..');
let pass = 0, fail = 0;
function ok(cond, msg) { if (cond) { pass++; console.log('  ok - ' + msg); } else { fail++; console.error('  FAIL - ' + msg); } }

const CTX = require(path.join(ROOT, 'tm-endturn-ai-context.js'));

const c = { console: { log() {}, warn() {}, error() {} }, GM: { turn: 5, _unappliedChanges: [] }, events: [] };
c.window = c; c.global = c; c.globalThis = c;
c.addEB = (cat, text) => c.events.push(cat + '：' + text);
vm.createContext(c);
const applySrc = fs.readFileSync(path.join(ROOT, 'tm-endturn-apply.js'), 'utf8');
let recFn = null;
(function walk(node) {
  if (!node || recFn || typeof node.type !== 'string') return;
  if (node.type === 'FunctionDeclaration' && node.id && node.id.name === '_tmRecordSemanticFailure') { recFn = node; return; }
  Object.keys(node).forEach((k) => { const v = node[k]; if (Array.isArray(v)) v.forEach(walk); else if (v && typeof v.type === 'string') walk(v); });
})(acorn.parse(applySrc, { ecmaVersion: 'latest', sourceType: 'script' }));
if (!recFn) throw new Error('tm-endturn-apply.js 里找不到 _tmRecordSemanticFailure');
vm.runInContext(applySrc.slice(recFn.start, recFn.end), c, { filename: 'tm-endturn-apply.js#_tmRecordSemanticFailure' });
vm.runInContext(fs.readFileSync(path.join(ROOT, 'tm-endturn-apply-stages.js'), 'utf8'), c, { filename: 'tm-endturn-apply-stages.js' });
const sink = c.TM.Endturn.AI.apply.recordUnappliedChange;
const readback = () => CTX.appendPromptPolicyContext('', { GM: c.GM });

console.log('=== ① 没有回执就不出这一段 ===');
ok(!/上次写回没落成的账/.test(readback()), '没有回执：提示词里没有这一段');

console.log('=== ② 回执交还 AI ===');
c.GM.turn = 5;
c._tmRecordSemanticFailure('region_status_changes.add', '旧事', '很久以前的回执');
c.GM.turn = 6;   // 上一回合的写回
c._tmRecordSemanticFailure('region_status_changes.add', '大同', '认不到区划「大同」，候选：大同府、大同县；须写区划全名');
c._tmRecordSemanticFailure('region_status_changes.add', '大同', '认不到区划「大同」，候选：大同府、大同县；须写区划全名');
sink({ fiscal_adjustment: { target: 'guoku', kind: 'income', name: '盐课加征', action: 'stop' }, reason: '没有名为「盐课加征」的收入年例，现有：两淮盐课加征；照【长期财政年例】里的名目写' }, 'endturn-writeback');
c.GM.turn = 7;   // 这一回合的推演
sink({ field: 'army_changes', index: 2, item: { name: '关宁军' }, code: 'handler-exception', reason: '处理时出错：troops is undefined' }, 'endturn-writeback');
// 整个字段没落的，写回阶段直接记这个样子（tm-endturn-apply-stages.js 的 province_changes 那段）
c.GM._unappliedChanges.push({ turn: 7, source: 'province_changes', count: 2, sample: [], reason: 'province_changes 无 apply handler(省级变化请走 population_adjustments/central_local_actions)' });
ok(c.GM._unappliedChanges.length === 6, '六条回执都在 GM._unappliedChanges（前提）');
const text = readback();
ok(/【上次写回没落成的账】/.test(text), '提示词里有【上次写回没落成的账】');
ok(/· region_status_changes\.add「大同」：认不到区划「大同」，候选：大同府、大同县；须写区划全名（2 次）/.test(text), '认不到区划的回执写明候选；同样的两条并成一条记「2 次」');
ok(/· fiscal_adjustments\.stop「盐课加征」：没有名为「盐课加征」的收入年例，现有：两淮盐课加征/.test(text), '停年例对不上的回执列出现有年例');
ok(/· army_changes「关宁军」：处理时出错/.test(text), '条目处理出错的回执写明是哪一条');
ok(/· province_changes：province_changes 无 apply handler/.test(text), '整个字段没落的回执写明字段名');
ok(!/很久以前的回执/.test(text), '早于上一回合的回执不再列');
ok(/世上照没发生算/.test(text) && /照上面说的改好重写/.test(text), '末尾交代：没落成的照没发生算，还要办就照回执改好重写');

console.log('=== ③ 至多 20 条 ===');
for (let i = 0; i < 22; i++) c._tmRecordSemanticFailure('admin_changes.appoint_governor', '某府' + i, '认不到区划「某府' + i + '」；须写区划全名');
const text2 = readback();
const listed = (text2.match(/\n  · /g) || []).length;
ok(listed === 20 && /另有 6 条未列/.test(text2), '26 条不同的回执列 20 条，写明另有 6 条（实列 ' + listed + '）');

console.log('[smoke-unapplied-receipts-readback] ' + (fail ? 'FAIL' : 'PASS') + ' — ' + pass + ' 通过 / ' + fail + ' 失败');
process.exit(fail ? 1 : 0);
