#!/usr/bin/env node
// 新界面剧本工坊 · 国师席（web/ui/workshop/agent/dock.js）掩卷再开。
//   席上的对话、没落笔的折子挂在工坊 session 上，再开工作台时原样还在；记事里那些钮（折子的落笔、请教的快答……）
//   是开它的那一席的。再开时若另起一席，那些钮就把话写进扔下的旧笺、提示落在旧席上——人看着点了没反应。
//   在一份够用的假文档上把席开两回（同一个 session）：头一回那一席的 say（记事里的钮握着的就是这类）写一句，
//   要落在眼前这一席的笺上与状态行里；眼前这一席的钮要找新开的工作台，不找掩掉的那个。
// 模块是 ES 模块：把 dock.js 连同它一路 import 的文件拷进临时目录（目录标成 ES 模块）再 import。
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { pathToFileURL } = require('url');

const WEB = path.resolve(__dirname, '..');
let passed = 0;
function check(cond, msg) {
  if (!cond) throw new Error('[smoke-workshop-newui-dock] FAIL ' + msg);
  passed++;
}

const { installFakeDom, importClosure } = require('./lib/workshop-fake-dom.js');

(async () => {
  installFakeDom();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-ws-dock-'));
  try {
    fs.writeFileSync(path.join(dir, 'package.json'), '{"type":"module"}');
    for (const rel of importClosure('ui/workshop/agent/dock.js')) {
      fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
      fs.copyFileSync(path.join(WEB, rel), path.join(dir, rel));
    }
    const { createDock } = await import(pathToFileURL(path.join(dir, 'ui/workshop/agent/dock.js')).href);

    // 工坊 session 只一份（掩卷不丢）；每开一回工作台就是一个新的 shell，各记各收到的提示与开合
    const session = { doc: null, ui: { chapter: '' } };
    const shell = () => { const s = { session, el: document.createElement('div'), notices: [], toggled: 0, notice: (t) => s.notices.push(t), confirm: async () => true, navigate() {}, focus() {} }; s.toggleDock = () => { s.toggled++; }; return s; };
    const first = shell();
    const a = await createDock(first);
    a.setDoc(null);
    a.dispose();   // 掩卷
    const second = shell();
    const b = await createDock(second);
    b.setDoc(null);
    const shown = b.el;   // 再开的工作台挂上的就是这一席
    const input = shown.find((e) => e.tagName === 'TEXTAREA' && e.className.includes('ag-in'));
    const status = shown.find((e) => e.className.includes('ag-status'));
    check(input && status, '眼前这一席有笺、有状态行');

    const go = shown.find((e) => e.className.includes('ag-go')), empty = go.dataset.yin;
    a.say('给主角一方补两位文臣');   // 掩卷前那一席留下的钮
    check(input.value === '给主角一方补两位文臣', '记事里留下的钮把话写在眼前的笺上（笺上：' + JSON.stringify(input.value) + '）');
    check(status.textContent.includes('话拟在笺上了'), '提示落在眼前这一席的状态行（状态行：' + JSON.stringify(status.textContent) + '）');
    check(empty.startsWith('呈') && go.dataset.yin.startsWith('呈') && go.dataset.yin !== empty, '「呈」印看得出笺上有没有字：空着一方，有字换一方（' + empty + ' → ' + go.dataset.yin + '）');

    const fold = shown.find((e) => e.tagName === 'BUTTON' && e.textContent === '收');
    check(fold, '席头有「收」');
    fold.click();
    check(second.toggled === 1 && first.toggled === 0, '席上的钮找新开的工作台（新 ' + second.toggled + '，旧 ' + first.toggled + '）');

    console.log('[smoke-workshop-newui-dock] PASS ' + passed + ' 项');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
})().catch((err) => {
  console.error(err && err.stack ? err.stack : err);
  process.exit(1);
});
