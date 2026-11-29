#!/usr/bin/env node
// 新界面顶栏读数部件（web/ui/kit/components/readout.js）：「度支」账 duzhi 与「国势」九钉铜章 shizhang。
// 实跑造节点：行首配哪枚线刻小图、字数定毛笔金数的收放、盈亏的朱金与有无、欠着写「亏」、悬停签条里的精确数与附注行；
// 九钉章亮几钉、当前钉、低品转朱高品转亮、品第字与签条。
// 模块是 ES 模块：拷进临时目录（目录标成 ES 模块）；页面节点用一个最小的假 DOM（元素、类名、数据集、样式变量、子节点）。
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { pathToFileURL } = require('url');

const WEB = path.resolve(__dirname, '..');
let passed = 0;
function check(cond, msg) {
  if (!cond) throw new Error('[smoke-newui-readout] FAIL ' + msg);
  passed++;
}

// ———— 最小的假 DOM：够 core/dom.js 的 h() 与部件用 ————
class FakeEl {
  constructor(tag) {
    this.tag = tag;
    this.className = '';
    this.dataset = {};
    this.vars = {};
    this.children = [];
    this.attrs = {};
    this.style = { setProperty: (k, v) => { this.vars[k] = String(v); } };
  }
  get classList() {
    const self = this;
    const list = () => self.className.split(/\s+/).filter(Boolean);
    return { contains: (c) => list().includes(c), add: (c) => { if (!list().includes(c)) self.className = [...list(), c].join(' '); } };
  }
  setAttribute(k, v) { this.attrs[k] = v; }
  getAttribute(k) { return this.attrs[k] ?? null; }
  addEventListener() {}
  append(...nodes) { this.children.push(...nodes); }
  replaceChildren() { this.children = []; }
  get textContent() { return this.children.map((c) => (typeof c === 'string' ? c : c.textContent)).join(''); }
  find(pred) {
    const hits = [];
    const walk = (n) => { if (typeof n === 'string') return; if (pred(n)) hits.push(n); n.children.forEach(walk); };
    walk(this);
    return hits;
  }
  has(cls) { return this.classList.contains(cls); }
}
globalThis.Node = FakeEl;
globalThis.document = { createElement: (tag) => new FakeEl(tag), getElementById: () => null, body: new FakeEl('body') };

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-readout-'));
  try {
    fs.writeFileSync(path.join(dir, 'package.json'), '{"type":"module"}');
    // 照仓里的相对位置摆（hant.js 引 ../../vendor/opencc/s2t.js，tiao.js 引 ../../core/dom.js）
    for (const f of ['ui/core/dom.js', 'ui/core/numerals.js', 'ui/core/hant.js', 'ui/kit/components/readout.js', 'ui/kit/components/tiao.js', 'vendor/opencc/s2t.js']) {
      fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true });
      fs.copyFileSync(path.join(WEB, f), path.join(dir, f));
    }
    const { duzhi, shizhang } = await import(pathToFileURL(path.join(dir, 'ui/kit/components/readout.js')).href);

    const rowsOf = (el) => el.find((n) => n.has('r'));
    const textOf = (el, sel) => el.find((n) => n.tag === sel).map((n) => n.textContent);

    // ———— 度支账：天启帑廪（银、粮、布三行，亏盈各异） ————
    const tr = duzhi('帑廪', [
      { k: '银', v: 850000, d: -530000, unit: '两', key: 'money', raw: 851234 },
      { k: '粮', v: 13000000, d: 13100, unit: '石', key: 'grain' },
      { k: '布', v: 500000, d: 0, unit: '匹', key: 'cloth' }], { key: 'treasury', lines: ['状态　紧 · 不足两成', '月入三十万两　月支八十三万两'] });
    check(tr.has('q-du') && tr.dataset.k === 'treasury', '一组账是 .q-du，数据集记着账键');
    check(tr.children[0].tag === 'em', '头一个孩子是红签（em）');
    check(tr.children[0].textContent === '帑廩', '红签题名转刻本繁体：帑廪→帑廩，实得 ' + tr.children[0].textContent);
    const rows = rowsOf(tr);
    check(rows.length === 3, '三行：' + rows.length);
    const icons = rows.map((r) => r.find((n) => n.tag === 'i' && n.has('ic'))[0].className);
    check(icons[0].includes('ic-yin'), '银行配银锭小图：' + icons[0]);
    check(icons[1].includes('ic-liang'), '粮行配禾穗：' + icons[1]);
    check(icons[2].includes('ic-bu'), '布行配布匹：' + icons[2]);
    check(textOf(tr, 'b').join('|') === '八十五万|一千三百万|五十万', '毛笔金数按汉字记数：' + textOf(tr, 'b').join('|'));
    check(textOf(tr, 'u').join('') === '两石匹', '单位照写');
    check(rows[0].vars['--n'] === '4' && rows[1].vars['--n'] === '5' && rows[2].vars['--n'] === '3', '字数记进 --n（定毛笔字的收放）：' + rows.map((r) => r.vars['--n']).join(','));
    check(rows.every((r) => r.find((n) => n.tag === 's').length === 1), '每行都有一个盈亏位（零盈亏也占位）');
    const sOf = (r) => r.find((n) => n.tag === 's')[0];
    check(sOf(rows[0]).has('dn') && sOf(rows[0]).textContent === '亏五十三万', '亏：朱，写「亏五十三万」');
    check(sOf(rows[1]).has('up') && sOf(rows[1]).textContent === '盈一万三千一百', '盈：金，写「盈一万三千一百」');
    check(sOf(rows[2]).has('none') && sOf(rows[2]).textContent === '', '零不写，只占位（两行高矮才齐）');

    // 悬停签条：逐行；精确数在取整后仍不同时附上；附注行空一行另起
    const tip = tr._tiao;
    check(tip.title === '帑廪', '签条题名照原文（不转繁）');
    const lines = tip.text.split('\n');
    check(lines[0] === '银　八十五万两　亏五十三万（精确 八十五万一千二百三十四两）', '首行写明银、数、盈亏与精确数：' + lines[0]);
    check(lines[2] === '布　五十万匹', '无盈亏的行不带盈亏：' + lines[2]);
    check(lines[3] === '' && lines[4] === '状态　紧 · 不足两成' && lines.length === 6, '附注行空一行另起：' + JSON.stringify(lines));

    // ———— 欠着、带文字的行、认不得的项 ————
    const dbt = duzhi('内帑', [{ k: '银', v: -200000, unit: '两', key: 'money' }, { k: '欠饷', text: '三月' }, { k: '兵', v: 12000 }, { k: '钱', v: 3000, unit: '贯', key: 'money' }]);
    const dr = rowsOf(dbt);
    check(dr[0].has('neg') && textOf(dr[0], 'b')[0] === '亏二十万', '库存为负：整行转朱，数写「亏二十万」：' + textOf(dr[0], 'b')[0]);
    check(textOf(dr[1], 'b')[0] === '三月', '带 text 的行照写文字');
    check(dr[1].find((n) => n.tag === 'i' && n.has('zi'))[0].textContent === '欠', '没有专图的项落一枚字章（行名首字）');
    check(dr[2].find((n) => n.has('zi'))[0].textContent === '兵', '兵也是字章');
    check(dr[3].find((n) => n.has('ic'))[0].className.includes('ic-qian'), '行名带「钱」：方孔钱小图');
    const guan = duzhi('帑廪', [{ k: '缗', v: 100, unit: '贯', key: 'money' }]);
    check(rowsOf(guan)[0].find((n) => n.has('ic'))[0].className.includes('ic-qian'), '单位是「贯」的钱账（行名不带钱字）：方孔钱小图');
    const gold = duzhi('私财', [{ k: '金', v: 41000, unit: '两', key: 'money' }]);
    check(rowsOf(gold)[0].find((n) => n.has('ic'))[0].className.includes('ic-jin'), '金：金锭小图');

    // ———— 户口：口、丁各配小图；位数长，字数记进 --n ————
    const cs = duzhi('户口', [{ k: '口', v: 94530000, key: 'mouths' }, { k: '丁', v: 24640000, key: 'ding' }]);
    const cr = rowsOf(cs);
    check(cr[0].find((n) => n.has('ic'))[0].className.includes('ic-kou') && cr[1].find((n) => n.has('ic'))[0].className.includes('ic-ding'), '口、丁各配人与荷锄之人');
    check(textOf(cs, 'b').join('|') === '九千四百五十三万|二千四百六十四万', '户口大数：' + textOf(cs, 'b').join('|'));
    check(cr[0].vars['--n'] === '8', '八个字：--n=8');

    // ———— 九钉铜章 ————
    const studs = (el) => el.find((n) => n.tag === 'li');
    const g0 = shizhang('吏治', 38, { key: 'lizhi' });     // 38 → 第 3 品（中下）
    check(g0.has('q-shi') && g0.dataset.k === 'lizhi', '国势章是 .q-shi');
    check(studs(g0).length === 9, '九枚钉');
    const lit = (el) => studs(el).map((n) => (n.has('n') ? 'n' : n.has('f') ? 'f' : '-')).join('');
    check(lit(g0) === 'fffn-----', '38 分→第三品：前三钉亮，第四钉是当前（大）：' + lit(g0));
    check(!g0.has('low') && !g0.has('high'), '中下不转色');
    check(g0.find((n) => n.tag === 'b')[0].textContent === '中下', '中心写品第：中下');
    check(g0.find((n) => n.tag === 'em')[0].textContent === '吏治', '题名在上');
    const low = shizhang('民心', 30);
    check(low.has('low') && lit(low) === 'ffn------' && low.find((n) => n.tag === 'b')[0].textContent === '下上', '30 分→下上品：前两钉亮、第三钉当前，转朱（low）：' + lit(low));
    const high = shizhang('皇权', 96);
    check(high.has('high') && lit(high) === 'ffffffffn', '96 分→上上品：九钉全亮、转亮（high）：' + lit(high));
    // 界线：第六品（70 分）起转亮，第五品（60 分）不转；第二品（30 分）以下转朱，第三品（38 分，前面已验）不转
    const g6 = shizhang('皇权', 70), g5 = shizhang('皇权', 60);
    check(g6.has('high') && !g6.has('low') && g6.find((n) => n.tag === 'b')[0].textContent === '上下', '70 分→上下（第六品）：转亮');
    check(!g5.has('high') && !g5.has('low') && g5.find((n) => n.tag === 'b')[0].textContent === '中上', '60 分→中上（第五品）：不转色');
    const worst = shizhang('皇威', 0);
    check(worst.has('low') && lit(worst) === 'n--------', '0 分→下下品：只有当前钉：' + lit(worst));
    check(studs(g0).map((n) => n.vars['--i']).join('') === '012345678', '每钉记着序号（定它在圈上的位置）');
    check(shizhang('皇权', 96).find((n) => n.tag === 'em')[0].textContent === '皇權', '题名转刻本繁体：皇权→皇權');

    // text / note 换掉品第字与签条
    const en = shizhang('精力', 88, { text: '一百' });
    check(en.find((n) => n.tag === 'b')[0].textContent === '一百' && en.find((n) => n.tag === 'b')[0].vars['--n'] === '2', '精力：中心写余量，字数记进 --n');
    check(en._tiao.text === '一百　八十八', '签条默认「品第　数」');
    const fame = shizhang('名望', 55, { text: '有闻', note: '有闻（五十五）' });
    check(fame._tiao.text === '有闻（五十五）' && fame._tiao.title === '名望', 'note 换掉签条正文');

    console.log(`smoke-newui-readout OK（${passed} 项）`);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
})().catch((e) => { console.error(e && e.stack || e); process.exit(1); });
