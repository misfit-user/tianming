#!/usr/bin/env node
// 新界面账簿边的待办黄签（web/ui/screens/tiehuang.js）：书案日日重画，签不重画——同一件事还是那一枚签，只改上头的数；点下去办的是最新的那一件；
// 办完的撤掉，新到的插进该在的位置，至多六枚。
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { installFakeDom, copyModules } = require('./lib/workshop-fake-dom.js');

let passed = 0;
function check(cond, msg) {
  if (!cond) throw new Error('[smoke-newui-tiehuang] FAIL ' + msg);
  passed++;
}

(async () => {
  installFakeDom();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-tiehuang-'));
  try {
    const load = copyModules(dir, ['ui/screens/tiehuang.js']);
    const { createTiehuang } = await load('ui/screens/tiehuang.js');
    const { setNumeralStyle } = await load('ui/core/numerals.js');
    const t = createTiehuang(), done = [];
    const it = (key, label, n, more = {}) => ({ key, label, title: label + '待办', n, tone: 'zhu', go: () => done.push(key + (n || '')), ...more });
    const seen = () => t.el.children.map((b) => b.textContent).join(' ');
    const slip = (i) => t.el.children[i];

    t.set([it('pi', '奏疏', 13), it('ke', '科举', 0, { title: '钦定三甲', tip: '点开科举册定夺' })]);
    check(seen() === '奏疏十三 科舉', '一事一签：事名（刻本字）与件数；不论件的不写数：' + seen());
    check(slip(0)._tiao().text === '十三件，点开即办' && slip(1)._tiao().text === '点开科举册定夺', '悬停：没有另说的，说几件');
    const first = slip(0);
    first.click();
    t.set([it('pi', '奏疏', 12), it('zheng', '时政', 2, { tone: 'qing' }), it('ke', '科举', 0)]);
    check(slip(0) === first && seen() === '奏疏十二 時政二 科舉', '数变了还是原来那一枚；新到的插在中间：' + seen());
    check(slip(1).has('t-qing') && slip(1).getAttribute('aria-label') === '时政待办，二件', '签头的颜色、念给读屏听的话随各事');
    first.click();
    check(done.join() === 'pi13,pi12', '点下去办的是眼下的那一件，不是签刚出来时的');
    t.set([it('zheng', '时政', 2), it('pi', '奏疏', 12)]);
    check(seen() === '時政二 奏疏十二' && slip(1) === first, '轻重换了次序：签跟着换位，办完的撤');
    setNumeralStyle('arabic');
    t.set([it('pi', '奏疏', 12)]);
    check(first.children[1].textContent === '12' && first.children[1].has('d'), '用阿拉伯数字：横着写');
    t.set(['甲', '乙', '丙', '丁', '戊', '己', '庚'].map((k) => it(k, k, 1)));
    check(t.el.children.length === 6, '至多六枚');
    t.set([]);
    check(t.el.children.length === 0, '无事则空');
    console.log('[smoke-newui-tiehuang] PASS ' + passed + ' 项');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
})().catch((e) => { console.error(String((e && e.stack) || e)); process.exit(1); });
