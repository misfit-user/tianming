#!/usr/bin/env node
// 各处检索共用的「寻」（web/ui/core/hanzi.js 的 seeker）：不论繁简、大小写，空格隔开的几个词都要有、先后不拘。
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { installFakeDom, copyModules } = require('./lib/workshop-fake-dom.js');

let passed = 0;
function check(cond, msg) {
  if (!cond) throw new Error('[smoke-newui-seek] FAIL ' + msg);
  passed++;
}

(async () => {
  installFakeDom();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-seek-'));
  try {
    const load = copyModules(dir, ['ui/core/hanzi.js', 'ui/adapter/ceming.js']);
    const { seeker } = await load('ui/core/hanzi.js');
    const sun = ['孙承宗', '辽东督师', null, 'Gaoyang'];
    check(seeker('孫承宗')(...sun) && seeker('遼東')(...sun), '拿繁体找简体写的');
    check(seeker('辽东')('遼東都司') && seeker('制')('製造局'), '拿简体找繁体写的');
    check(seeker('督师 孙')(...sun) && seeker('  孙　督师 ')(...sun) && !seeker('督师 袁')(...sun), '几个词都要有，先后不拘');
    check(seeker('gaoYANG')(...sun), '不论大小写');
    check(seeker('')(...sun) && seeker('   ')(), '什么也没写就都算');
    check(!seeker('宗辽')(...sun), '前一项的尾、后一项的头不连成一个词');

    // 策名档案库：名字都是简体写的，检「蘇軾」也找得着
    window.HISTORICAL_CHAR_PROFILES = { a: { name: '苏轼', zi: '子瞻', dynasty: '北宋' }, b: { name: '沈括', zi: '存中', dynasty: '北宋', alternateNames: ['梦溪丈人'] } };
    window.TM = { ceming: { canSummon: () => ({ ok: true }) } };
    const { library } = await load('ui/adapter/ceming.js');
    check(library({ q: '蘇軾' }).rows.map((r) => r.name).join() === '苏轼' && library({ q: '北宋 夢溪' }).rows.map((r) => r.name).join() === '沈括' && library({}).count === 2, '策名：检名号、别号、朝代');
    console.log('[smoke-newui-seek] PASS ' + passed + ' 项');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  process.exit(0);
})().catch((e) => { console.error(String((e && e.stack) || e)); process.exit(1); });
