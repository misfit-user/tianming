#!/usr/bin/env node
// Exercise the production exam trigger with detached state and no network.
'use strict';
const fs = require('fs');
const vm = require('vm');
const path = require('path');
const assert = require('assert/strict');
const errors = [];
const c = vm.createContext({
  GM: { turn: 3, year: 1, vars: {} }, _dbg() {},
  console: { error(...args) { errors.push(args); }, warn() {}, log() {} }
});
vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'tm-keju-runtime.js'), 'utf8'), c);
async function main() {
  const reset = () => { c.P = { keju: { enabled: true }, ai: { key: true } }; };
  reset();
  for (const response of [undefined, null, {}, '', '  ', '{"shouldTrigger":tr', '{"shouldTrigger":"false"}',
    '[{"shouldTrigger":true}]', '{"shouldTrigger":true} {"shouldTrigger":false}', '{"shouldTrigger":false}']) {
    c.callAISmart = async () => response;
    await c.checkKejuTrigger();
    assert.equal(errors.length, 0, 'missing or malformed output is not a runtime exception');
    assert.equal(c.P.keju._pendingAutoOpen, undefined);
  }
  for (const p of [undefined, {}, { keju: { enabled: true } }]) {
    c.P = p;
    await c.checkKejuTrigger();
  }
  for (const answer of ['```JSON\n{"shouldTrigger":true,"reason":"已至正科"}\n```', '答：{"shouldTrigger":true,"reason":"已至正科"}。']) {
    reset();
    let calls = 0;
    c.callAISmart = async () => { calls++; return answer; };
    await c.checkKejuTrigger(); await c.checkKejuTrigger();
    assert.equal(c.P.keju._pendingAutoOpen.reason, '已至正科');
    assert.equal(c.P.keju._pendingAutoOpen.spawnedTurn, 3);
    assert.equal(calls, 1);
  }
  reset();
  c.callAISmart = async () => { reset(); return '{"shouldTrigger":true}'; };
  await c.checkKejuTrigger();
  assert.equal(c.P.keju._pendingAutoOpen, undefined, 'do not write a late response into the next game');
  assert.equal(errors.length, 0);
  console.log('smoke-keju-trigger-response PASS');
}
main().catch(err => { console.error(err); process.exitCode = 1; });
