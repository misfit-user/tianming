#!/usr/bin/env node
// 刻本字（TM-Qiji）把「制、岳、种、准」等几个字印成了别的字（製、嶽、種、準），另有一小份补字接着（web/ui/kit/fonts-print.css）。
// 同一字族里几条 @font-face 管着同一个字码时，浏览器用排在最后的那条：这里真走一遍开机装样式，按装上的次序算这几个字轮到哪一份。
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { installFakeDom, copyModules } = require('./lib/workshop-fake-dom.js');

const WEB = path.join(__dirname, '..');
let passed = 0;
function check(cond, msg) {
  if (!cond) throw new Error('[smoke-newui-print-face] FAIL ' + msg);
  passed++;
}

// 样式里刻本字的各条 @font-face：来处、管哪些字码
function faces(css) {
  return [...css.matchAll(/@font-face\s*\{([^}]*)\}/g)].map((m) => m[1]).filter((b) => /font-family:\s*'TM-Qiji'/.test(b)).map((b) => ({
    src: /src:\s*url\('([^']{0,60})/.exec(b)[1],
    has: /unicode-range:\s*([^;]+)/.exec(b)[1].split(',').map((r) => r.trim().replace(/^U\+/i, '').split('-').map((x) => parseInt(x, 16)))
  }));
}

(async () => {
  installFakeDom();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-print-'));
  try {
    const links = [];
    document.head.append = (n) => links.push(n);   // 样式不报装好，开机就停在这一步，后头的不跑
    await copyModules(dir, ['ui/boot.js'])('ui/boot.js');
    const at = (href) => String(href).split('/ui/').pop().split('?')[0];
    const all = links.flatMap((l) => faces(fs.readFileSync(path.join(WEB, 'ui', at(l.href)), 'utf8')));
    const used = (ch) => all.filter((f) => f.has.some(([a, b = a]) => ch.codePointAt(0) >= a && ch.codePointAt(0) <= b)).pop().src;
    const bad = [...'制岳种准累途涂宏朴'].filter((ch) => !used(ch).startsWith('data:font/woff2'));
    check(links.length > 30 && !bad.length, '这几个字轮到补字：' + bad.join(''));
    const shadowed = [...'製嶽種準纍塗弘樸一官飛'].filter((ch) => !/TM-Qiji\/\d\d\.woff2/.test(used(ch)));
    check(!shadowed.length, '别的字照用原字体：' + shadowed.join(''));
    console.log('[smoke-newui-print-face] PASS ' + passed + ' 项');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  process.exit(0);
})().catch((e) => { console.error(String((e && e.stack) || e)); process.exit(1); });
