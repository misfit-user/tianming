#!/usr/bin/env node
// 新界面剧本工坊 · 一章的各页（web/ui/workshop/views/chapter.js）：
//   页的次序：零碎的并成「要目」一页，三样以上才摆头一页，只一两样的让到后头，「尚缺」总在末尾；副本排在正本后头；
//   开场白副本与正本一字不差时只给看、指过去改，要两样的点了「另写一份」才写得；一页全是一句句话的，一句一行；空着的一页给添字段。
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { installFakeDom, copyModules } = require('./lib/workshop-fake-dom.js');

let passed = 0;
function check(cond, msg) {
  if (!cond) throw new Error('[smoke-workshop-newui-chapter] FAIL ' + msg);
  passed++;
}
const all = (root, fn, out = []) => { for (const c of root.children) { if (fn(c)) out.push(c); all(c, fn, out); } return out; };
const button = (root, text) => all(root, (e) => e.tagName === 'BUTTON' && e.textContent.includes(text))[0];

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-ws-chapter-'));
  try {
    installFakeDom();
    const load = copyModules(dir, ['ui/workshop/views/chapter.js', 'ui/workshop/views/shell.js', 'ui/workshop/model/doc.js']);
    const { chapterView, pagesOf } = await load('ui/workshop/views/chapter.js');
    const { newUiState } = await load('ui/workshop/views/shell.js');
    const { createDoc } = await load('ui/workshop/model/doc.js');

    const open = (sc, chapter, key) => {
      const doc = createDoc(sc), ui = newUiState(), went = [];
      ui.chapter = chapter;
      ui.key.set(chapter, key);
      const page = { doc, ui, went, draw() { page.el = chapterView({ doc, ui, context: '', focus() {}, notice() {}, navigate: (to) => went.push(to) }, chapter).el; return page; } };
      ui.rerender = () => page.draw();
      return page.draw();
    };
    const order = (sc, chapter) => pagesOf(sc, chapter).map((p) => p.id).join();

    const front = { name: '卷', dynasty: '某朝', startYear: 9, openingText: '风起', opening: '风起', overview: '大势' };
    check(order(front, 'scenarioOpening') === '#brief,overview,opening,openingText,#missing', '三样零碎并成头一页，副本跟在正本后头：' + order(front, 'scenarioOpening'));
    check(order({ opening: '风起', name: '卷' }, 'scenarioOpening') === 'opening,#brief,#missing', '零碎的只一样，不占头一页：' + order({ opening: '风起', name: '卷' }, 'scenarioOpening'));

    let p = open(front, 'scenarioOpening', 'openingText');
    let sheet = p.el.find((e) => e.tagName === 'TEXTAREA');
    check(sheet.value === '风起' && sheet.getAttribute('readonly') !== null, '副本与正本一字不差：看得见、写不得');
    button(p.el, '去改').click();
    check(JSON.stringify(p.went) === '[{"key":"opening"}]', '指到正本去改：' + JSON.stringify(p.went));
    button(p.el, '另写一份').click();
    sheet = p.el.find((e) => e.tagName === 'TEXTAREA');
    sheet.value = '给推演的';
    sheet.fire('input');
    check(sheet.getAttribute('readonly') === null && p.doc.get('openingText') === '给推演的' && p.doc.get('opening') === '风起', '另写一份：写得了，正本不动');
    check(open({ opening: '风起', openingText: '云涌' }, 'scenarioOpening', 'openingText').el.find((e) => e.tagName === 'TEXTAREA').getAttribute('readonly') === null, '本就写得不一样的，直接写');

    p = open({ globalRules: ['诏令照实推演。', '边事不许空言，要写清粮从哪里来、兵往何处去。'] }, 'rulesAi', 'globalRules');
    const lines = all(p.el, (e) => e.tagName === 'TEXTAREA');
    check(lines.length === 2 && button(p.el, '添一条'), '一页全是一句句话：一句一行，共 ' + lines.length + ' 行');
    lines[0].fire('keydown', { key: 'Enter' });
    check(p.doc.get('globalRules').length === 3, '回车在下面添一行');

    p = open({ engineConstants: { militarySystems: [{ name: '神策禁军', type: '神策禁军', era: '大唐', description: '久居京畿，执掌宿卫与近处调发。军士常因军籍而得优给，升迁与差遣又深受中尉、将校和宫禁关系影响。', supply: { from: '中央', to: ['京师', '近畿'] } }] } }, 'rulesAi', 'engineConstants');
    const small = all(p.el, (e) => e.tagName === 'EM').map((e) => e.textContent).join();
    check(small === '大唐', '折着的一条，名旁的小字不把名目再写一遍：' + small);

    p = open({ militaryConfig: {} }, 'militaryFrontier', 'militaryConfig');
    check(p.el.textContent.includes('空着') && button(p.el, '添字段'), '空着的一页：说空着，给添字段');
    console.log('[smoke-workshop-newui-chapter] PASS ' + passed + ' 项');
    process.exit(0);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
})().catch((err) => { console.error(err && err.stack || err); process.exit(1); });
