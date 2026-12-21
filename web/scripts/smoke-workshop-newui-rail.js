#!/usr/bin/env node
// 新界面剧本工坊 · 章签（web/ui/workshop/views/shell.js renderRail）。
//   工作台左边一章一枚签，换章、改一笔都要重绘。原先每回重绘把签整排换新：刚点过的那一枚底下指针没动，
//   换上来的新签一挂上，悬停提示（签条）又冒出来盖在正文边上。重绘该只改签上的字与样子，签还是那一枚。
//   在一份够用的假文档上开工作台（同 smoke-workshop-newui-dock.js）：点「人物」换章，点的那一枚还在、亮起，别的签也没换；
//   添一个人，「人物」签上的人数跟着变；多出未归章的键，排尾多一枚「杂项」，撤销了收回去，前面的签始终是原来那几枚。
// 模块是 ES 模块：把 shell.js 连同它一路 import 的文件拷进临时目录（目录标成 ES 模块）再 import。
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { pathToFileURL } = require('url');
const { installFakeDom, importClosure } = require('./lib/workshop-fake-dom.js');

const WEB = path.resolve(__dirname, '..');
let passed = 0;
function check(cond, msg) {
  if (!cond) throw new Error('[smoke-workshop-newui-rail] FAIL ' + msg);
  passed++;
}

(async () => {
  installFakeDom();
  require(path.join(WEB, 'tm-char-full-schema.js'));   // 人物字段规格先装上，工作台不去另载
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-ws-rail-'));
  try {
    fs.writeFileSync(path.join(dir, 'package.json'), '{"type":"module"}');
    for (const rel of importClosure('ui/workshop/views/shell.js')) {
      fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
      fs.copyFileSync(path.join(WEB, rel), path.join(dir, rel));
    }
    const { createShell, newUiState } = await import(pathToFileURL(path.join(dir, 'ui/workshop/views/shell.js')).href);
    const { createDoc } = await import(pathToFileURL(path.join(dir, 'ui/workshop/model/doc.js')).href);

    const doc = createDoc({ name: '试卷', characters: [{ name: '甲' }], factions: [{ name: '乙' }] });
    const session = { doc, ui: newUiState(), project: {} };
    const shell = createShell({ session });
    const rail = shell.el.find((e) => e.className === 'ws-rail');
    const first = rail ? rail.children : [];
    const person = first.find((b) => b.textContent.startsWith('人物'));
    check(person && first.length > 2, '工作台有章签（' + first.map((b) => b.textContent).join('、') + '）');
    const same = () => first.every((b, i) => rail.children[i] === b);

    person.click();
    check(session.ui.chapter === 'peopleLineages' && rail.children.includes(person) && person.classList.contains('on'),
      '点「人物」换了章，点的那一枚还在排上、亮起（排上的：' + rail.children.map((b) => b.className).join('、') + '）');
    check(same(), '换章重绘，别的签也还是原来那几枚');

    doc.insert(['characters'], 1, { name: '丙' }, '增');
    check(person.textContent === '人物2 人' && same(), '添一个人，签上的人数跟着变（' + person.textContent + '），签不换');

    doc.set(['zzz试键'], 1, '试');
    const tail = rail.children[rail.children.length - 1];
    check(rail.children.length === first.length + 1 && tail.textContent.startsWith('杂项') && same(), '多出未归章的键，排尾多一枚「杂项」，前面的不换');
    doc.undo();
    check(rail.children.length === first.length && same(), '撤销了，「杂项」收回去');

    console.log('[smoke-workshop-newui-rail] PASS ' + passed + ' 项');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  process.exit(0);   // 工作台的暂存计时器不必等它
})().catch((err) => {
  console.error(err && err.stack ? err.stack : err);
  process.exit(1);
});
