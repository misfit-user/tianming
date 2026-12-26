#!/usr/bin/env node
// 新界面剧本工坊 · 版心（web/ui/workshop/views/spine.js，连同 collection.js、chapter.js 里怎么翻）。
//   上下两枚鱼尾就是翻。成列的条目照名录眼下的次序翻：寻过、分拣过的只在单子里翻，头尾翻不动；
//   没有名录的一页，翻到上一页、下一页，翻过章末接着下一章的头页；页里分了小目的，「其余」往前是前一目。
// 在假文档上开整个工作台（同 smoke-workshop-newui-rail.js），真点鱼尾，看翻到了哪里。
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { installFakeDom, copyModules } = require('./lib/workshop-fake-dom.js');

const WEB = path.resolve(__dirname, '..');
let passed = 0;
function check(cond, msg) {
  if (!cond) throw new Error('[smoke-workshop-newui-spine] FAIL ' + msg);
  passed++;
}

(async () => {
  installFakeDom();
  require(path.join(WEB, 'tm-char-full-schema.js'));   // 人物字段规格先装上，工作台不去另载
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-ws-spine-'));
  try {
    const load = copyModules(dir, ['ui/workshop/views/shell.js']);
    const { createShell, newUiState } = await load('ui/workshop/views/shell.js');
    const { createDoc } = await load('ui/workshop/model/doc.js');

    const troop = (name, n) => ({ name, soldiers: n, commander: '', garrison: '某地', description: '驻守'.repeat(1500) });
    const doc = createDoc({ name: '试卷——一纸', background: '起', characters: ['王甲', '李乙', '王丙', '赵丁'].map((name) => ({ name })), relations: [], factions: [{ name: '某方' }],
      military: { initialTroops: Array.from({ length: 30 }, (_x, i) => troop('营' + i, 100 + i)), militarySystem: [{ name: '制' }], supplyNote: '一句' }, battleConfig: { varianceRange: 0.2 } });
    const session = { doc, ui: newUiState(), project: {} };
    const shell = createShell({ session });
    const main = shell.el.find((e) => e.has('ws-main'));
    const fold = () => main.find((e) => e.has('ws-xin'));
    const tail = (cls) => fold().children.find((b) => b.has(cls));
    const down = () => tail('dn').click(), up = () => tail('up').click();
    const at = () => fold().children.find((x) => x.tagName === 'SPAN').textContent;
    const name = () => main.find((e) => e.has('ws-dname')).find((e) => e.tagName === 'SPAN').textContent;
    const page = () => main.find((e) => e.has('ws-head')).find((e) => e.tagName === 'H2').textContent;
    const stuck = (cls) => tail(cls).getAttribute('aria-disabled') === 'true';

    // 成列的条目
    shell.navigate({ chapter: 'peopleLineages', key: 'characters', sel: [['characters'], 0] });
    check(name() === '王甲' && at() === '14' && stuck('up') && !stuck('dn'), '头一位：第 1、共 4，往前翻不动（' + name() + ' ' + at() + '）');
    up();
    check(name() === '王甲', '头一位再往前，还是他');
    down();
    check(name() === '李乙' && at() === '24', '往下翻一位（' + name() + ' ' + at() + '）');
    const search = main.find((e) => e.has('ws-search'));
    search.value = '王';
    search.fire('input');
    check(at() === '·2' && tail('dn').getAttribute('aria-label').includes('王丙') && tail('up').getAttribute('aria-label').includes('王甲'), '寻「王」：李乙不在单子里，前后就近是王甲、王丙（' + at() + '）');
    down();
    check(name() === '王丙' && at() === '22' && stuck('dn'), '只在寻得的里头翻，翻到末一位为止（' + name() + ' ' + at() + '）');
    up();
    check(name() === '王甲', '往回翻也跳过不合的（' + name() + '）');

    // 没有名录的一页：翻页、翻章
    shell.navigate({ chapter: 'militaryFrontier', key: 'battleConfig' });
    const first = page();
    down();
    check(page() !== first && session.ui.chapter !== 'scenarioOpening', '翻到下一页（' + first + ' → ' + page() + '）');
    shell.navigate({ chapter: 'scenarioOpening' });
    while (session.ui.chapter === 'scenarioOpening') down();
    check(session.ui.chapter === 'peopleLineages', '翻过卷首的末页，接着人物（' + page() + '）');

    // 页里分了小目：「其余」往前是前一目，往后是下一页
    shell.navigate({ chapter: 'militaryFrontier', key: 'military' });
    const ears = () => main.find((e) => e.has('ws-ears')).children;
    check(ears().length === 3 && ears()[0].classList.contains('on'), '兵事分了三目（' + ears().map((b) => b.textContent).join('、') + '）');
    ears()[2].click();
    check(tail('up').getAttribute('aria-label').includes('上一目'), '「其余」往前：' + tail('up').getAttribute('aria-label'));
    up();
    check(ears()[1].classList.contains('on') && name() === '制', '翻回前一目（' + name() + '）');

    console.log('[smoke-workshop-newui-spine] PASS ' + passed + ' 项');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  process.exit(0);   // 工作台的暂存计时器不必等它
})().catch((err) => {
  console.error(err && err.stack ? err.stack : err);
  process.exit(1);
});
