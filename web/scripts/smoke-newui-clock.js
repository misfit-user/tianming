#!/usr/bin/env node
// 新界面时间件（web/ui/kit/components/clock.js）：时钟 clock（日期、调速、推演）与历牌 lipai（舆图为家右下角的竖排日期牌）。
// 实跑造节点：历牌各列的字（转刻本繁体）、字数记进 --n、缺项隐去、无年号写公元、过一回合淡入；
// 调速在回合制下全禁用并把说明挂在整组上、即时制下亮到几道是几速、选中一档、停；推演与调速的回调。
// 模块是 ES 模块：拷进临时目录（目录标成 ES 模块）；页面节点用一个最小的假 DOM（元素、类名、数据集、样式变量、子节点、事件）。
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { pathToFileURL } = require('url');

const WEB = path.resolve(__dirname, '..');
let passed = 0;
function check(cond, msg) {
  if (!cond) throw new Error('[smoke-newui-clock] FAIL ' + msg);
  passed++;
}

// ———— 最小的假 DOM：够 core/dom.js 的 h() 与时间件用 ————
class FakeEl {
  constructor(tag) {
    this.tag = tag;
    this.className = '';
    this.dataset = {};
    this.vars = {};
    this.children = [];
    this.attrs = {};
    this.handlers = {};
    this.hidden = false;
    this.disabled = false;
    this.style = { setProperty: (k, v) => { this.vars[k] = String(v); } };
  }
  get classList() {
    const self = this;
    const list = () => self.className.split(/\s+/).filter(Boolean);
    const set = (a) => { self.className = a.join(' '); };
    return {
      contains: (c) => list().includes(c),
      add: (c) => { if (!list().includes(c)) set([...list(), c]); },
      remove: (c) => set(list().filter((x) => x !== c)),
      toggle: (c, on) => { const has = list().includes(c); const want = on === undefined ? !has : !!on; if (want && !has) set([...list(), c]); if (!want && has) set(list().filter((x) => x !== c)); return want; }
    };
  }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  getAttribute(k) { return this.attrs[k] ?? null; }
  addEventListener(type, fn) { (this.handlers[type] ||= []).push(fn); }
  append(...nodes) { this.children.push(...nodes); }
  replaceChildren() { this.children = []; }
  get textContent() { return this.children.map((c) => (typeof c === 'string' ? c : c.textContent)).join(''); }
  set textContent(v) { this.children = v === '' || v == null ? [] : [String(v)]; }
  get offsetWidth() { return 0; }
  find(pred) {
    const hits = [];
    const walk = (n) => { if (typeof n === 'string') return; if (pred(n)) hits.push(n); n.children.forEach(walk); };
    walk(this);
    return hits;
  }
  has(cls) { return this.classList.contains(cls); }
  click() { (this.handlers.click || []).forEach((fn) => fn({})); }
}
globalThis.Node = FakeEl;
globalThis.document = { createElement: (tag) => new FakeEl(tag), getElementById: () => null, body: new FakeEl('body') };

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-clock-'));
  try {
    fs.writeFileSync(path.join(dir, 'package.json'), '{"type":"module"}');
    // 照仓里的相对位置摆（hant.js 引 ../../vendor/opencc/s2t.js）
    for (const f of ['ui/adapter/clock.js', 'ui/core/dom.js', 'ui/core/numerals.js', 'ui/core/hant.js', 'ui/kit/components/clock.js', 'ui/kit/components/tiao.js', 'vendor/opencc/s2t.js']) {
      fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true });
      fs.copyFileSync(path.join(WEB, f), path.join(dir, f));
    }
    const { clock, lipai } = await import(pathToFileURL(path.join(dir, 'ui/kit/components/clock.js')).href);
    const col = (el, cls) => el.find((n) => n.has(cls))[0];

    // ———— 历牌：天启七年八月初一 ————
    const li = lipai();
    check(li.has('q-lipai') && li.attrs.role === 'group' && li.attrs['aria-label'] === '时历', '历牌是 .q-lipai，是一组、名「时历」');
    li.update({ era: '天启七年', year: 1627, month: 8, day: 1, term: '仲秋', phenology: '鸿雁来' });
    const cols = () => ({ era: col(li, 'li-era'), md: col(li, 'li-md'), gz: col(li, 'li-gz'), term: col(li, 'li-term'), ph: col(li, 'li-ph'), lc: col(li, 'li-lc'), left: col(li, 'li-left') });
    let c = cols();
    check(c.era.textContent === '天啓七年', '年号纪年转刻本繁体：天启七年→天啓七年，实得 ' + c.era.textContent);
    check(c.md.textContent === '八月初一', '月日：八月初一，实得 ' + c.md.textContent);
    check(c.gz.textContent === '丁卯歲', '岁次：1627→丁卯歲，实得 ' + c.gz.textContent);
    check(c.term.textContent === '仲秋' && c.ph.textContent === '鴻雁來', '月令、物候：仲秋、鴻雁來，实得 ' + c.term.textContent + '、' + c.ph.textContent);
    check([c.era, c.md, c.gz, c.term, c.ph, c.lc, c.left].every((n) => n.hidden === false), '各列都显');
    check(c.era.vars['--n'] === '4' && c.md.vars['--n'] === '4' && c.gz.vars['--n'] === '3' && c.term.vars['--n'] === '2' && c.ph.vars['--n'] === '3',
      '字数记进 --n（样式按它缩字）：' + [c.era, c.md, c.gz, c.term, c.ph].map((n) => n.vars['--n']).join(','));
    check(!li.has('flip'), '头一回画不淡入');

    // 没变就不动：同一日期再画，节点内容不重建；过一回合（日变了）才淡入
    const before = c.md.children;
    li.update({ era: '天启七年', year: 1627, month: 8, day: 1, term: '仲秋', phenology: '鸿雁来' });
    check(c.md.children === before && !li.has('flip'), '同一日期再画：不重建字、不淡入');
    li.update({ era: '天启七年', year: 1627, month: 8, day: 2, term: '仲秋', phenology: '鸿雁来' });
    check(li.has('flip') && col(li, 'li-md').textContent === '八月初二', '日变了：新日期淡入（flip）');

    // ———— 字多了：十一月廿三、八字年号 ————
    const long = lipai();
    long.update({ era: '大中祥符二十五年', year: 1020, month: 11, day: 23, term: '仲冬', phenology: '蚯蚓结' });
    check(col(long, 'li-md').textContent === '十一月廿三' && col(long, 'li-md').vars['--n'] === '5', '十一月廿三：五个字，--n=5：' + col(long, 'li-md').vars['--n']);
    check(col(long, 'li-era').vars['--n'] === '8', '八字年号：--n=8（样式里缩字）：' + col(long, 'li-era').vars['--n']);
    long.update({ era: '康熙六十一年', year: 1722, month: 12, day: 30, term: '季冬', phenology: '鸡始乳' });
    check(col(long, 'li-md').textContent === '臘月三十', '腊月转刻本繁体：腊月三十→臘月三十，实得 ' + col(long, 'li-md').textContent);

    // ———— 缺项：公元前无年号、只有年、没有月令物候、全空 ————
    const bce = lipai();
    bce.update({ era: '', year: -206, month: 10, day: 1, term: '孟冬', phenology: '水始冰' });
    check(col(bce, 'li-era').textContent === '公元前二〇六年' && col(bce, 'li-era').hidden === false, '无年号：年号一栏写公元：' + col(bce, 'li-era').textContent);
    check(col(bce, 'li-gz').textContent === ganzhiOf(-206) + '歲', '公元前的岁次照排：' + col(bce, 'li-gz').textContent);
    const yearOnly = lipai();
    yearOnly.update({ era: '嘉靖元年', year: 1522 });
    check(col(yearOnly, 'li-md').hidden === true && col(yearOnly, 'li-md').textContent === '', '无月：月日一栏隐去');
    check(col(yearOnly, 'li-gz').textContent === '壬午歲' && col(yearOnly, 'li-left').hidden === false, '有年就排岁次：1522→壬午歲');
    check(col(yearOnly, 'li-lc').hidden === true && col(yearOnly, 'li-term').hidden === true && col(yearOnly, 'li-ph').hidden === true, '无月令物候：那一列隐去（朱框不留空壳）');
    const none = lipai();
    none.update({});
    check([col(none, 'li-era'), col(none, 'li-md'), col(none, 'li-gz'), col(none, 'li-term'), col(none, 'li-ph'), col(none, 'li-lc'), col(none, 'li-left')].every((n) => n.hidden === true), '全空：各列都隐，不抛');
    none.update();
    check(true, 'update() 不带参也不抛');
    // 只给月令、不给物候：朱框在、物候隐
    const half = lipai();
    half.update({ era: '甲', year: 1627, month: 8, day: 1, term: '仲秋' });
    check(col(half, 'li-term').hidden === false && col(half, 'li-ph').hidden === true && col(half, 'li-lc').hidden === false, '只有月令：朱框在、物候隐');

    // ———— 时钟：日期、调速、推演 ————
    const calls = { settle: 0, speed: [] };
    const clk = clock({ onSettle: () => { calls.settle++; }, onSpeed: (v) => calls.speed.push(v) });
    const speed = clk.find((n) => n.has('speed'))[0];
    const keys = speed.children;
    const go = clk.find((n) => n.has('tuiyan'))[0];
    check(speed.attrs.role === 'radiogroup' && speed.attrs['aria-label'] === '时速', '调速是一组单选，名「时速」');
    check(keys.length === 6 && keys.map((k) => k.textContent).join('') === '停一二三四五', '六钮：停一二三四五');
    check(keys.every((k) => k.attrs.role === 'radio') && keys.map((k) => k.attrs['aria-label']).join('|') === '暂停|一速|二速|三速|四速|五速', '每钮是单选、有读屏名：' + keys.map((k) => k.attrs['aria-label']).join('|'));

    clk.update({ era: '天启七年', year: 1627, month: 8, day: 1 });
    check(clk.find((n) => n.tag === 'b')[0].textContent === '天启七年', '年号写在日期里');
    check(clk.find((n) => n.has('date'))[0].children[1].textContent === '丁卯 · 秋 · 八月初一', '日期小字：' + clk.find((n) => n.has('date'))[0].children[1].textContent);
    check(keys.every((k) => k.disabled === true && !k.has('on') && !k.has('lit') && k.attrs['aria-checked'] === 'false'), '回合制：六钮全禁用、无选中、无亮');
    check(speed.dataset.tiaoTitle === '时速' && /回合/.test(speed.dataset.tiao), '回合制：说明挂在整组上：' + speed.dataset.tiao);
    check(go.textContent === '推演' && go.disabled === false, '推演键：平时写「推演」、可按');
    check(go.vars['--n'] === '2', '推演键写下字数 --n=2（舆图为家时它是竖排的大朱印，样式按字数缩字）：' + go.vars['--n']);

    clk.update({ era: '天启七年', year: 1627, month: 8, day: 1, speedEnabled: true, speed: 2 });
    check(keys.every((k) => k.disabled === false), '即时制：六钮可按');
    check(keys.filter((k) => k.has('lit')).map((k) => k.dataset.v).join('') === '12', '二速：一、二两道竖条亮（亮到几道是几速）：' + keys.filter((k) => k.has('lit')).map((k) => k.dataset.v).join(''));
    check(keys.filter((k) => k.has('on')).map((k) => k.dataset.v).join('') === '2' && keys.filter((k) => k.attrs['aria-checked'] === 'true').map((k) => k.dataset.v).join('') === '2', '二速：只有二是选中');
    check(speed.dataset.tiao === '' && speed.dataset.tiaoTitle === '', '即时制：整组的说明撤去，各支自有说明');
    clk.update({ era: '天启七年', year: 1627, month: 8, day: 1, speedEnabled: true, speed: 0 });
    check(keys[0].has('on') && keys[0].attrs['aria-checked'] === 'true' && keys.every((k) => !k.has('lit')), '暂停：「停」选中，竖条全不亮');
    clk.update({ era: '天启七年', year: 1627, month: 8, day: 1, speedEnabled: true, speed: 3 });
    check(keys.filter((k) => k.has('lit')).map((k) => k.dataset.v).join('') === '123' && !keys[0].has('on'), '三速：前三道亮、「停」不选中');

    clk.update({ era: '天启七年', year: 1627, month: 8, day: 1, settling: true });
    check(go.disabled === true && go.textContent === '推演中', '推演中：键禁用、写「推演中」');
    check(go.vars['--n'] === '3', '推演中三个字：--n=3（印上的字缩一档才装得下）：' + go.vars['--n']);
    clk.update({ era: '天启七年', year: 1627, month: 8, day: 1, label: '签押' });
    check(go.disabled === false && go.textContent === '签押', '可换键面的字（label）');
    check(go.vars['--n'] === '2', '换了两个字的键面：--n 跟着回到 2：' + go.vars['--n']);

    go.click();
    clk.update({ speedEnabled: true, speed: 5, shichenName: '子时' });
    check(keys[5].has('on') && keys.filter(k => k.has('lit')).length === 5, '五速亮五道');
    check(col(clk, 'q-shichen').textContent === '子时', '钟面显示时辰');
    clk.updateHour('巳时');
    li.updateHour('巳时');
    check(col(clk, 'q-shichen').textContent === '巳时' && c.gz.textContent.endsWith('巳時'), '钟面与历牌同步更新时辰');
    keys[4].click();
    keys[5].click();
    keys[2].click();
    keys[0].click();
    check(calls.settle === 1 && calls.speed.join(',') === '4,5,2,0', '推演键触发 onSettle，调速钮触发 onSpeed(档)：' + calls.settle + '／' + calls.speed.join(','));
    clk.update();
    check(true, 'clock.update() 不带参也不抛');

    // 新界面的旧事件层不进展卷栈，各自释放锁，不能关掉一层就恢复时钟。
    const vm = require('node:vm');
    let overlays = 0, notify;
    const root = { querySelector() { return overlays ? {} : null; } };
    const w = { GM: { turn: 1 }, P: { conf: {} }, document: { getElementById: () => root },
      MutationObserver: class { constructor(f) { notify = f; } observe(host) { check(host === root, '只观察新界面根节点'); } },
      setTimeout() { return 1; }, clearTimeout() {} };
    w.window = w;
    globalThis.window = w;
    vm.runInNewContext(fs.readFileSync(path.join(WEB, 'tm-clock.js'), 'utf8'), w);
    const a = await import(pathToFileURL(path.join(dir, 'ui/adapter/clock.js')).href);
    a.installClockBridge({ emit() {}, on() {} });
    a.setSpeed(4);
    overlays = 2; notify();
    check(a.state().paused, '历史事件暂停');
    overlays = 1; notify();
    check(a.state().paused, '第二层收起仍暂停');
    overlays = 0; notify();
    check(a.state().speed === 4, '全部收起恢复原速');
    overlays = 1; notify(); a.pause('manual');
    overlays = 0; notify();
    check(a.state().paused, '手动暂停不重开');
    a.setSpeed(2); a.suspendForModal('juan'); overlays = 1; notify(); a.resumeFromModal('juan');
    check(a.state().paused, '展卷与旧事件叠加，事件还在不能恢复');
    overlays = 0; notify();
    check(a.state().speed === 2, '最后一个锁释放恢复二速');
    w.TM.Clock.setAutoPause({ modal: false }, w.GM);
    overlays = 1; notify();
    check(a.state().speed === 2, '关闭弹窗暂停时尊重原设置');

    console.log(`[smoke-newui-clock] PASS ${passed} 项`);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }

  function ganzhiOf(y) {
    const g = '甲乙丙丁戊己庚辛壬癸', z = '子丑寅卯辰巳午未申酉戌亥';
    const k = ((y - 4) % 60 + 60) % 60;
    return g[k % 10] + z[k % 12];
  }
})().catch((e) => { console.error(String(e && e.stack || e)); process.exit(1); });
