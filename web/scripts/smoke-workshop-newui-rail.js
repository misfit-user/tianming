#!/usr/bin/env node
// 新界面剧本工坊 · 外壳（web/ui/workshop/views/shell.js 连同 rail.js、topbar.js、history.js）。
//   左边目录一章一枚签，当前那一章底下列它的各页；换章、换页、改一笔都要重绘。原先每回重绘把签整排换新：刚点过的那一枚底下
//   指针没动，换上来的新签一挂上，悬停提示又冒出来盖在正文边上。重绘该只改字与样子，签还是那一枚。
//   在一份够用的假文档上开工作台（同 smoke-workshop-newui-dock.js）：
//   · 点「人物」换章，点的那一枚还在、亮起，别的签也没换；它的各页列在它底下，点「尚缺」到那一页，页签也还是原来那几枚；
//   · 添一个人，「人物」签上的人数跟着变；多出未归章的键，排尾多一枚「杂项」，撤销了收回去；
//   · 「舆图」签上数的是州县，与舆图页上同一个数；
//   · 退回：回到刚才看的那一条，前面添过人、它挪了一位也认得；再往前又回来；
//   · 改动史：连撤三笔，单子最上头是最远的那一笔，点它三笔都回来、主案只重画一回；点「开卷时」回到刚开卷的样子，再点回得去；
//     记满了，最早的几笔丢了，「开卷时」就不给点；
//   · 题签：点它到「要目」，光标在卷名上；左边那一摞书的布色，与开卷页上同一卷的书封是同一色；
//   · 国师席收了，横栏上多一方国师的印、光标在它上头，再按一下席又回来。
// 模块是 ES 模块：把 shell.js 连同它一路 import 的文件拷进临时目录（目录标成 ES 模块）再 import。
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { installFakeDom, copyModules } = require('./lib/workshop-fake-dom.js');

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
    const load = copyModules(dir, ['ui/workshop/views/shell.js']);
    const { createShell, newUiState } = await load('ui/workshop/views/shell.js');
    const { createDoc } = await load('ui/workshop/model/doc.js');

    const doc = createDoc({ name: '试卷', characters: [{ name: '甲' }], relations: [], factions: [{ name: '乙' }] });
    const session = { doc, ui: newUiState(), project: {} };
    const shell = createShell({ session });
    const rail = shell.el.find((e) => e.className === 'ws-rail');
    const slips = () => rail.children.filter((b) => b.has('ws-slip'));
    const first = rail ? slips() : [];
    const person = first.find((b) => b.textContent.startsWith('人物'));
    check(person && first.length > 2, '左边有目录（' + first.map((b) => b.textContent).join('、') + '）');
    const same = () => first.every((b, i) => slips()[i] === b);

    person.click();
    check(session.ui.chapter === 'peopleLineages' && person.classList.contains('on') && same(), '点「人物」换了章，点的那一枚亮起，签都还是原来那几枚（' + slips().map((b) => b.className).join('、') + '）');
    const pages = () => { const box = person.nextSibling; return box && box.has('ws-pages') ? box.children : []; };
    const lack = pages().find((b) => b.textContent.startsWith('尚缺'));
    check(pages()[0].classList.contains('on') && lack, '它的各页列在它底下，眼下在头一页（' + pages().map((b) => b.textContent).join('、') + '）');
    const before = pages();
    lack.click();
    check(lack.classList.contains('on') && !before[0].classList.contains('on') && pages().every((b, i) => b === before[i]) && same(), '点「尚缺」到那一页，页签、章签都没换');

    doc.insert(['characters'], 1, { name: '丙' }, '增');
    check(person.textContent === '人物2 人' && same(), '添一个人，签上的人数跟着变（' + person.textContent + '），签不换');

    doc.set(['zzz试键'], 1, '试');
    check(slips().length === first.length + 1 && slips().pop().textContent.startsWith('杂项') && same(), '多出未归章的键，排尾多一枚「杂项」，前面的不换');
    doc.undo();
    check(slips().length === first.length && same(), '撤销了，「杂项」收回去');

    const land = () => slips().find((b) => b.textContent.startsWith('舆图')).textContent;
    doc.set(['adminHierarchy'], { a: { factionName: '乙', divisions: [{ name: '某道', children: [{ name: '某州' }, { name: '某县' }] }] } }, '立区划');
    doc.set(['map'], {}, '空图');
    const bare = land();
    doc.set(['mapData'], { regions: [{ id: 'r1', name: '某州' }] }, '有了图');
    check(bare === '舆图2 处' && land() === '舆图1 处', '「舆图」签上数的是州县：没图数区划最底下一层，省道不算；有图数图上的（' + bare + ' → ' + land() + '）');
    for (let i = 0; i < 3; i++) doc.undo();

    // 退、进
    const [back, ahead] = shell.el.find((e) => e.className === 'ws-way').children;
    shell.navigate({ chapter: 'peopleLineages', key: 'characters', sel: [['characters'], 0] });
    first.find((b) => b.textContent.startsWith('势力')).click();
    doc.insert(['characters'], 0, { name: '丁' }, '增');
    back.click();
    check(session.ui.chapter === 'peopleLineages' && doc.get(['characters', session.ui.sel.get('characters')]).name === '甲',
      '退回到刚才看的「甲」：前面添了一位，认得它挪到第 ' + session.ui.sel.get('characters') + ' 位');
    ahead.click();
    check(session.ui.chapter === 'factionsSociety' && ahead.disabled, '再往前，又到「势力」，前头没有了');

    // 改动史
    for (const n of [31, 32, 33]) doc.set(['factions', 0, 'strength'], n, '改成 ' + n);
    for (let i = 0; i < 3; i++) doc.undo();
    shell.el.find((e) => e.has('ws-count')).click();
    const sheet = () => shell.el.find((e) => e.has('ws-shi')), rows = () => sheet().children;
    const texts = () => rows().map((r) => r.children[0].textContent);
    check(texts()[0] === '改成 33' && texts()[2] === '改成 31' && rows()[3].has('on'), '退掉了的列在上头，越远的越靠上，底下亮着的是眼下这一笔（' + texts().join(' / ') + '）');
    const main = shell.el.find((e) => e.has('ws-main')), put = main.replaceChildren;
    let drawn = 0;
    main.replaceChildren = function (...a) { if (!a.length) drawn++; return put.apply(this, a); };
    rows()[0].click();
    check(doc.get(['factions', 0, 'strength']) === 33 && !doc.canRedo() && drawn === 1, '点最上头那一笔，三笔都回来，主案只重画一回（' + drawn + '）');
    check(rows()[0].has('on') && sheet().isConnected, '单子还开着，亮着的挪到了那一笔');
    const now = JSON.stringify(doc.scenario), strokes = doc.history().done.length;
    rows()[rows().length - 1].click();
    check(!doc.canUndo() && doc.get(['characters']).length === 1 && doc.get(['factions', 0, 'strength']) === undefined && rows()[rows().length - 1].has('on'), '点「开卷时」，回到刚开卷的样子');
    rows()[0].click();
    check(JSON.stringify(doc.scenario) === now && doc.history().done.length === strokes, '再点最上头那一笔，' + strokes + ' 笔一笔不少');
    shell.el.find((e) => e.has('ws-count')).click();
    const long = createDoc({ name: '长卷', n: 0 });
    for (let i = 1; i <= 402; i++) long.set(['n'], i, '第 ' + i + ' 笔');
    long.goTo('base');
    check(long.history().cut && long.get(['n']) === 402, '丢了最早几笔的，退不到「开卷时」，点了不动');
    long.goTo(long.history().done[0].id);
    check(long.get(['n']) === 3, '还记着的最早一笔退得到（' + long.get(['n']) + '）');

    // 题签、布色
    shell.el.find((e) => e.has('ws-name')).click();
    check(session.ui.chapter === 'scenarioOpening' && document.activeElement.dataset.fk === 'name', '点题签，到了「要目」，光标在卷名上');
    const { cover } = await load('ui/workshop/views/cover.js');
    const tones = ['甲卷', '乙卷', '丙卷'].map((name) => {
      const s = createShell({ session: { doc: createDoc({ name: name + '——副题', relations: [] }), ui: newUiState(), project: {} } });
      return new Promise((r) => setTimeout(() => r([s.el.dataset.tone, cover(name + '（官方）').dataset.tone]), 0));
    });
    const got = await Promise.all(tones);
    check(got.every(([a, b]) => a && a === b) && new Set(got.map(([a]) => a)).size > 1, '工作台与书封同一色，副题、尾注不算（' + JSON.stringify(got) + '）');

    // 国师印
    let woken = 0;
    const seat = createShell({ session: { doc, ui: newUiState(), project: {} }, extensions: { dock: async () => ({ el: document.createElement('div'), wake: () => { woken++; } }) } });
    await new Promise((r) => setTimeout(r, 0));
    const seal = seat.el.find((e) => e.has('ws-dockkey'));
    check(seal.hidden === true, '席开着，横栏上没有这方印');
    seat.toggleDock();
    check(seal.hidden === false && document.activeElement === seal, '收了席，印在横栏上，光标也在它上头');
    seal.click();
    check(seal.hidden === true && woken === 1, '按一下，席回来了，光标交给笺');

    console.log('[smoke-workshop-newui-rail] PASS ' + passed + ' 项');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  process.exit(0);   // 工作台的暂存计时器不必等它
})().catch((err) => {
  console.error(err && err.stack ? err.stack : err);
  process.exit(1);
});
