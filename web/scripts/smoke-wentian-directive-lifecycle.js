#!/usr/bin/env node
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert/strict');
const file = path.resolve(__dirname, '../tm-endturn-prompt.js');
const block = fs.readFileSync(file, 'utf8').split('// —— 层0: 问天系统')[1].split('\n').slice(1).join('\n').split('// 导入的记忆/文档')[0];
function render(turn, records) {
  const GM = JSON.parse(JSON.stringify({ turn, _playerDirectives: records }));
  const text = vm.runInNewContext('(function(){var tp="";\n' + block + '\nreturn tp;})()', { GM }, {filename:file});
  assert.equal(GM._playerDirectives.length, records.length, 'prompt cannot delete history');
  return text;
}
const applied = { id:'once', type:'directive', category:'hardChange', content:'国库增加二百两', turn:2,
  _lastStatus:'followed', _lastCheckTurn:2, _immediatelyApplied:true,
  operations:[{tool:'adjust_treasury'}], operationReceipts:[{ok:true, result:{ verified:true }}] };
assert.equal(render(3, [applied]), '', 'a completed change is not a command on the next turn');
assert.equal(render(2, [applied]), '', 'the immediate receipt also wins before the first settlement');
const rows = [
  { ...applied, id:'absolute', _absolute:true },
  { ...applied, id:'rule', type:'rule' },
  { ...applied, id:'correction', type:'correction' },
  { ...applied, id:'failed', operationReceipts:[{ok:false,rolledBack:true}] },
  { ...applied, id:'partial', operations:[], operationReceipts:[], hardChanges:[{_applied:true},{_applied:false}] },
  { ...applied, id:'complete', operations:[], operationReceipts:[], hardChanges:[{_applied:true},{_applied:true}] },
  { id:'old', category:'hardChange', content:'先前直改', _lastStatus:'followed', _lastCheckTurn:1 },
  { id:'pending', category:'hardChange', content:'仍在办理', _lastStatus:'partial' },
  { id:'narrative', category:'narrative', content:'背景', _lastStatus:'followed', _lastCheckTurn:1 },
  { id:'undone', category:'hardChange', content:'已撤销', _undone:true }
];
const out = render(3, rows);
for (const id of ['rule','absolute','correction','failed','partial','pending','narrative']) assert.ok(out.includes('[id='+id+']'), id);
for (const id of ['complete','old','undone']) assert.ok(!out.includes('[id='+id+']'), id);
console.log('smoke-wentian-directive-lifecycle PASS');
