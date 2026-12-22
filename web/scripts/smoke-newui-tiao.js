#!/usr/bin/env node
// 新界面签条（web/ui/kit/components/tiao.js）：挂签条的那个从页面上撤了，浏览器不会再报「移出」——指针底下换了别的，签条要收；还没到露面的时候就撤了的，不再露面。
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { installFakeDom, copyModules } = require('./lib/workshop-fake-dom.js');

let passed = 0;
function check(cond, msg) {
  if (!cond) throw new Error('[smoke-newui-tiao] FAIL ' + msg);
  passed++;
}
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));

(async () => {
  installFakeDom();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-tiao-'));
  try {
    const { tiao, installTiao } = await copyModules(dir, ['ui/kit/components/tiao.js'])('ui/kit/components/tiao.js');
    const root = document.createElement('div'), row = document.createElement('p'), next = document.createElement('p');
    document.body.append(root);
    root.append(row, next);
    tiao(row, { text: '这一件的全文' });
    installTiao(root);
    const over = (target) => root.fire('pointerover', { target, clientX: 10, clientY: 10 });
    const slip = () => document.body.find((e) => e.has('q-tiao'));
    const shown = () => !!slip() && slip().has('on');

    over(row);
    await wait(420);
    check(shown() && slip().textContent === '这一件的全文', '悬停露面');
    row.remove();
    over(next);
    check(!shown(), '那一行撤了，指针底下换了别的：签条收');

    root.append(row);
    over(row);
    row.remove();
    await wait(420);
    check(!shown(), '还没露面就撤了：不再露面');
    console.log('[smoke-newui-tiao] PASS ' + passed + ' 项');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
})().catch((e) => { console.error(String((e && e.stack) || e)); process.exit(1); });
