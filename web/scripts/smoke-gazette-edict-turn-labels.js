#!/usr/bin/env node
'use strict';
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
(async () => {
  const old = [
    { type:'御批回听', turn:3, text:'本回合 1 条诏令·完全执行 0' },
    { type:'御批回听', turn:4, text:'本回合 2 条诏令·完全执行 0' },
    { type:'百官奏疏', turn:4, text:'本回合 3 条诏令供校对，不是回听' }
  ];
  globalThis.window = { GM:{ turn:5, _chronicle:old } };
  const ui = await import(pathToFileURL(path.join(__dirname, '../ui/adapter/select.js')).href);
  const raw = JSON.stringify(old);
  for (const select of [ui.gazette, ui.news]) {
    const rows = select(8);
    assert.match(rows[0].text, /^本回合 3 条/, 'unrelated chronicle prose is left intact');
    assert.match(rows[1].text, /^第4回合 2 条诏令/);
    assert.match(rows[2].text, /^第3回合 1 条诏令/);
  }
  assert.equal(JSON.stringify(old), raw, 'old saves and their actual events stay unchanged');
  console.log('PASS historical decree audit entries retain the right turn in compact and full gazettes');
})().catch(err => { console.error(err.stack); process.exitCode=1; });
