#!/usr/bin/env node
// 新界面右上读数三式（web/ui/screens/readout.js）与纸本两式的小件（web/ui/kit/components/zhangbu.js）。
// 实跑造节点：竖排一本账、账格的行签与一栏、横排一行、国势印（字转刻本繁体、盈亏朱墨、欠着转朱、数变记号、低品白文高品双边、签条同横披）；
// 哪几本并成账格；数变了的比法；三式与书案通栏各摆成什么、钩子接到哪几件；收起钮（点了记本机、矮窗自收、窗变跟着变）；典章小样（样数、不闪、不带钮）；
// 典章「读数」一项的默认与认不得的值。
// 模块是 ES 模块：拷进临时目录（目录标成 ES 模块）；页面用一个最小的假 DOM，窗口高矮、本机存储也是假的，可拨。
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { pathToFileURL } = require('url');

const WEB = path.resolve(__dirname, '..');
let passed = 0;
function check(cond, msg) {
  if (!cond) throw new Error('[smoke-newui-readout-styles] FAIL ' + msg);
  passed++;
}

// ———— 最小的假 DOM ————
class FakeEl {
  constructor(tag) {
    this.tag = tag;
    this.className = '';
    this.dataset = {};
    this.vars = {};
    this.children = [];
    this.attrs = {};
    this.listeners = {};
    this.title = '';
    this.isConnected = true;
    this.style = { setProperty: (k, v) => { this.vars[k] = String(v); } };
  }
  get classList() {
    const self = this;
    const list = () => self.className.split(/\s+/).filter(Boolean);
    const set = (arr) => { self.className = arr.join(' '); };
    return {
      contains: (c) => list().includes(c),
      add: (c) => { if (!list().includes(c)) set([...list(), c]); },
      remove: (c) => set(list().filter((x) => x !== c)),
      toggle: (c, on) => { const has = list().includes(c); const want = on === undefined ? !has : !!on; if (want && !has) set([...list(), c]); if (!want && has) set(list().filter((x) => x !== c)); return want; }
    };
  }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  getAttribute(k) { return this.attrs[k] ?? null; }
  addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn); }
  fire(type) { for (const fn of this.listeners[type] || []) fn({ type, currentTarget: this, target: this, stopPropagation() {} }); }
  append(...nodes) { this.children.push(...nodes); }
  appendChild(n) { this.children.push(n); return n; }
  replaceChildren(...nodes) { this.children = [...nodes]; }
  get textContent() { return this.children.map((c) => (typeof c === 'string' ? c : c.textContent)).join(''); }
  set textContent(t) { this.children = t === '' || t == null ? [] : [String(t)]; }
  find(pred) {
    const hits = [];
    const walk = (n) => { if (typeof n === 'string') return; if (pred(n)) hits.push(n); n.children.forEach(walk); };
    walk(this);
    return hits;
  }
  has(cls) { return this.classList.contains(cls); }
  kids(cls) { return this.children.filter((c) => typeof c !== 'string' && (!cls || c.has(cls))); }
}
const byId = {};
const docEl = new FakeEl('html');
globalThis.Node = FakeEl;
globalThis.document = {
  createElement: (tag) => new FakeEl(tag),
  getElementById: (id) => byId[id] || null,
  head: { appendChild: (n) => { if (n.id) byId[n.id] = n; return n; } },
  body: new FakeEl('body'),
  documentElement: docEl
};
// 窗口高矮可拨：矮窗（不足 640）那条媒体查询的 matches 读 short；change 监听记下来，好假装窗变了
let short = false;
const mqListeners = [];
globalThis.window = { matchMedia: (q) => ({ media: q, get matches() { return /max-height: 639px/.test(q) ? short : false; }, addEventListener: (t, fn) => { if (t === 'change') mqListeners.push(fn); } }) };
const store = {};
globalThis.localStorage = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } };

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-readout3-'));
  try {
    fs.writeFileSync(path.join(dir, 'package.json'), '{"type":"module"}');
    for (const f of ['ui/core/dom.js', 'ui/core/numerals.js', 'ui/core/hant.js', 'ui/core/settings.js', 'ui/core/bus.js', 'ui/core/cursor.js', 'ui/core/rand.js',
      'ui/kit/brush.js', 'ui/kit/components/readout.js', 'ui/kit/components/tiao.js', 'ui/kit/components/zhangbu.js', 'ui/screens/readout.js', 'vendor/opencc/s2t.js']) {
      fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true });
      fs.copyFileSync(path.join(WEB, f), path.join(dir, f));
    }
    const imp = (f) => import(pathToFileURL(path.join(dir, f)).href);
    const Z = await imp('ui/kit/components/zhangbu.js');
    const R = await imp('ui/screens/readout.js');
    const S = await imp('ui/core/settings.js');

    const texts = (el, pred) => el.find(pred).map((n) => n.textContent);
    const tagged = (el, tag) => el.find((n) => n.tag === tag);
    const tre = () => ({ k: 'treasury', title: '帑廪', lines: ['状态　紧 · 不足两成'], rows: [
      { k: '银', v: 850000, d: -530000, unit: '两', key: 'money', raw: 851234 },
      { k: '粮', v: 13000000, d: 13100, unit: '石', key: 'grain' },
      { k: '布', v: 500000, d: 0, unit: '匹', key: 'cloth' }] });
    const pri = () => ({ k: 'privy', title: '内帑', rows: [
      { k: '银', v: 2500000, d: -61800, unit: '两', key: 'money' },
      { k: '粮', v: 120000, d: -12200, unit: '石', key: 'grain' },
      { k: '布', v: 280000, d: 0, unit: '匹', key: 'cloth' }] });
    const cen = () => ({ k: 'census', title: '户口', rows: [{ k: '口', v: 94530000, key: 'mouths' }, { k: '丁', v: 24640000, key: 'ding' }] });
    const gauges = () => [{ label: '吏治', value: 38, key: 'lizhi' }, { label: '民心', value: 30, key: 'minxin' }, { label: '皇权', value: 70, key: 'huangquan' }, { label: '皇威', value: 60, key: 'huangwei' }];
    const model = () => ({ books: [tre(), pri(), cen()], gauges: gauges(), energy: null });

    // ———— 竖排一本账 ————
    const ce = Z.cebook(tre());
    check(ce.tag === 'section' && ce.has('ro-book') && ce.has('ro-bk') && ce.dataset.k === 'treasury', '竖排一本账是 section.ro-book.ro-bk，记着账键');
    check(ce.children[0].tag === 'h3' && ce.children[0].textContent === '帑廩', '题目转刻本繁体：帑廪→帑廩，实得 ' + ce.children[0].textContent);
    const ceRows = ce.kids('ro-r');
    check(ceRows.length === 3 && ceRows.every((r) => r.tag === 'p'), '一项一列（p.ro-r），三项');
    check(texts(ce, (n) => n.tag === 'em').join('|') === '銀|糧|布', '行首小签转繁：' + texts(ce, (n) => n.tag === 'em').join('|'));
    check(texts(ce, (n) => n.has('v')).join('|') === '八十五萬兩|一千三百萬石|五十萬匹', '数连单位、转繁：' + texts(ce, (n) => n.has('v')).join('|'));
    const ceNote = (r) => r.kids().find((n) => n.tag === 'small');
    check(ceNote(ceRows[0]).has('dn') && ceNote(ceRows[0]).textContent === '虧五十三萬', '亏：朱（.dn），写「虧五十三萬」');
    check(ceNote(ceRows[1]).has('up') && ceNote(ceRows[1]).textContent === '盈一萬三千一百', '盈：淡墨（.up），写「盈一萬三千一百」');
    check(!ceNote(ceRows[2]), '竖排里零盈亏不写小注（不占位）');
    check(ce._tiao.title === '帑廪' && ce._tiao.text.split('\n')[0] === '银　八十五万两　亏五十三万（精确 八十五万一千二百三十四两）', '签条与横披同一套（简体、逐项、精确数）：' + ce._tiao.text.split('\n')[0]);
    check(ce._tiao.text.split('\n').slice(-2).join('|') === '|状态　紧 · 不足两成', '附注空一行另起');
    const odd = Z.cebook({ k: 'charge', title: '所统', rows: [{ k: '银', v: -200000, unit: '两', key: 'money', chg: true }, { k: '欠饷', text: '三月' }, { k: '征收银', v: 3 }] });
    const oddRows = odd.kids('ro-r');
    check(oddRows[0].has('neg') && oddRows[0].kids().find((n) => n.has('v')).textContent === '虧二十萬兩', '库存为负：整项转朱（.neg），写「虧二十萬兩」');
    check(oddRows[0].has('chg') && !oddRows[1].has('chg'), '数变了的项记 .chg，别的不记');
    check(oddRows[1].kids().find((n) => n.tag === 'em').textContent === '欠餉' && oddRows[1].kids().find((n) => n.has('v')).textContent === '三月', '两字项名照写（转繁），带 text 的照写文字');
    check([...oddRows[2].kids().find((n) => n.tag === 'em').textContent].length === 2, '项名过两字只取两字');

    // ———— 横排账格：行签一栏、一本账一栏 ————
    const keys = Z.gekeys(tre().rows, [true, true, false]);
    check(keys.has('ro-keys') && keys.children[0].tag === 'b' && keys.children[0].has('h'), '行签栏头一格是空的题头（b.h）');
    const keyCells = keys.kids().filter((n) => n.tag === 'i');
    check(keyCells.length === 3 && texts(keys, (n) => n.tag === 'em').join('') === '銀糧布', '行签三格：銀糧布');
    check(!keyCells[0].has('nd') && keyCells[2].has('nd'), '整行没有盈亏的那一格记 .nd（只一行高）');
    const col = Z.gecol(tre(), [true, true, false]);
    check(col.has('ro-book') && col.has('ro-col') && col.children[0].textContent === '帑廩', '一本账一栏（section.ro-col），题目在上');
    const colRows = col.kids('ro-r');
    check(colRows.length === 3 && colRows[2].has('nd') && !colRows[0].has('nd'), '数格与行签同记 .nd');
    check(!colRows[2].kids().some((n) => n.tag === 'small'), '.nd 的格不留小注');
    const col2 = Z.gecol(tre(), [true, true, true]);
    const pad = col2.kids('ro-r')[2].kids().find((n) => n.tag === 'small');
    check(pad && pad.has('none') && pad.textContent === '', '这一行别栏有盈亏时，零盈亏的格留一个空小注占位（几栏才齐）');
    check(Z.gecol(tre()).kids('ro-r').every((r) => !r.has('nd')), '不给 hasD 就都按有盈亏排');
    const line = Z.geline(cen());
    check(line.has('ro-line') && line.children[0].textContent === '戶口' && texts(line, (n) => n.tag === 'em').join('') === '口丁', '横排一行：题目，其后小签与数');
    check(texts(line, (n) => n.has('v')).join('|') === '九千四百五十三萬|二千四百六十四萬', '户口大数转繁：' + texts(line, (n) => n.has('v')).join('|'));

    // ———— 国势印 ————
    const seal = (el) => el.kids().find((n) => n.has('ro-seal'));
    const low = Z.yinzhang({ label: '民心', value: 30, key: 'minxin' });
    check(low.has('ro-gauge') && low.has('ro-sg') && low.has('low') && !low.has('high') && low.dataset.k === 'minxin', '30 分（下上，第二品）：低品（.low，钤白文）');
    check(low.kids().find((n) => n.tag === 'small').textContent === '民心' && seal(low).textContent === '下上' && seal(low).has('n2'), '印旁题名，印文是品第两字（长方印 n2）');
    check(low._tiao.title === '民心' && low._tiao.text === '下上　三十', '签条「品第　数」，与九钉章同');
    const hi = Z.yinzhang({ label: '皇权', value: 70 });
    check(hi.has('high') && !hi.has('low') && seal(hi).textContent === '上下', '70 分（上下，第六品）：高品（.high）');
    const mid = Z.yinzhang({ label: '皇威', value: 60 });
    check(!mid.has('high') && !mid.has('low'), '60 分（中上）不分高低');
    check(!Z.yinzhang({ label: '吏治', value: 38 }).has('low'), '38 分（中下，第三品）不算低品');
    const fame = Z.yinzhang({ label: '名望', value: 55, text: '有闻', note: '有闻（五十五）' });
    check(seal(fame).textContent === '有聞' && fame._tiao.text === '有闻（五十五）', 'text 换印文（转繁）、note 换签条');
    check(seal(Z.yinzhang({ label: '康健', value: 50, text: '安' })).has('n1'), '一字成方印（n1）');
    const long = seal(Z.yinzhang({ label: '名望', value: 90, text: '声名远播天下' }));
    check(long.has('n4') && [...long.textContent].length === 4, '印文至多四字（2×2 方印）');
    check(!seal(low).has('inked'), '没有字体可等时以字代印（不钤画布印）');

    // ———— 哪几本并成账格 ————
    const g1 = R.groupBooks([tre(), pri(), cen()]);
    check(g1.grid.map((b) => b.k).join() === 'treasury,privy' && g1.lines.map((b) => b.k).join() === 'census', '元首：帑廪、内帑并格，户口一行');
    const money3 = (k, t, noun = '银') => ({ k, title: t, rows: [{ k: noun, key: 'money' }, { k: '粮', key: 'grain' }, { k: '布', key: 'cloth' }] });
    const charge = { k: 'charge', title: '顺天', rows: [{ k: '口', key: 'mouths' }, { k: '征' }, { k: '兵' }] };
    const g2 = R.groupBooks([charge, money3('purse', '公费'), money3('wealth', '私财')]);
    check(g2.grid.map((b) => b.k).join() === 'purse,wealth' && g2.lines.map((b) => b.k).join() === 'charge', '通用一套：公费、私财并格，所掌（列在前）落一行');
    const g3 = R.groupBooks([money3('purse', '公费', '钱'), money3('wealth', '私财', '银')]);
    check(!g3.grid.length && g3.lines.length === 2, '键同而项名不同（钱、银）不并格');
    check(R.groupBooks([money3('a', '甲'), money3('b', '乙'), money3('c', '丙')]).grid.length === 3, '三本同样的都并进格');
    const g5 = R.groupBooks([money3('a', '甲'), charge, money3('b', '乙'), { ...charge, k: 'c2' }]);
    check(g5.grid.map((b) => b.k).join() === 'a,b', '两组一样多：取先列的那组');
    check(R.groupBooks([{ k: 'e', title: '空', rows: [] }, { k: 'f', title: '空', rows: [] }]).grid.length === 0, '没有项目的账不并格');
    check(R.groupBooks([cen()]).grid.length === 0, '只一本不成格');

    // ———— 数变了 ————
    const m1 = R.markChanges(model(), true);
    check(m1.books.every((b) => b.rows.every((r) => r.chg === false)), '头一回（reset）只记不比');
    const m2 = model();
    m2.books[0].rows[0].v = 860000;
    R.markChanges(m2);
    check(m2.books[0].rows[0].chg === true && m2.books.flatMap((b) => b.rows).filter((r) => r.chg).length === 1, '帑廪银变了：只那一项记 chg');
    const m3 = model();
    m3.books[0].rows[0].v = 860000;
    R.markChanges(m3);
    check(m3.books.flatMap((b) => b.rows).every((r) => !r.chg), '再画一回、数没变：都不记');
    const m4 = model();
    m4.books[0].rows[0].v = 860000;
    m4.books[1].rows[1].d = -9000;
    R.markChanges(m4);
    check(m4.books[1].rows[1].chg === true && !m4.books[0].rows[0].chg, '只盈亏变了也算变');
    const m5 = model();
    m5.books[2].rows[0].v = 1;
    R.markChanges(m5, true);
    check(m5.books.flatMap((b) => b.rows).every((r) => !r.chg), '换了视角（reset）：变了也不记');
    m2.books[0].rows[0].chg = true;
    R.quietChanges(m2);
    check(m2.books.flatMap((b) => b.rows).every((r) => r.chg === false), 'quietChanges 清掉记号（换样式重画不再闪）');

    // ———— 典章「读数」：默认竖排，认不得的值回默认 ————
    check(R.READOUT_STYLES.map((s) => s.value).join() === 'ledger,sheet,scroll', '三式：竖排账簿、横排账格、横披');
    check(R.readoutStyle() === 'ledger' && S.getSetting('readout') === 'ledger', '默认竖排账簿');
    S.setSetting('readout', 'sheet');
    check(R.readoutStyle() === 'sheet', '典章里换成横排账格即读得到');
    S.setSetting('readout', 'bogus');
    check(R.readoutStyle() === 'ledger', '认不得的值回默认竖排');
    S.setSetting('readout', 'ledger');

    // ———— 竖排账簿：摆法与钩子 ————
    const seen = { book: [], gauge: [] };
    const hooks = { book: (k, el) => { seen.book.push(k); el.classList.add('link'); }, gauge: (g, el) => { seen.gauge.push(g.key); el.classList.add('link'); } };
    const m = model();
    m.books[2].name = '天下户口';
    const [led] = R.renderReadout('ledger', m, hooks, { live: true });
    check(led.has('q-ro') && led.has('ro-paper') && led.has('ro-ledger') && !led.has('is-rolled'), '竖排账簿：.q-ro.ro-paper.ro-ledger，没收起');
    check(seen.book.join() === 'treasury,privy,census' && seen.gauge.join() === 'lizhi,minxin,huangquan,huangwei', '钩子接到每本账、每方印：' + seen.book.join() + ' / ' + seen.gauge.join());
    const body = led.kids('ro-body')[0];
    const cols = body.kids('ro-in')[0].kids('ro-cols')[0];
    check(cols.kids('ro-bk').map((b) => b.dataset.k).join() === 'treasury,privy,census', '三本账依次排（自右往左读）');
    check(cols.kids('ro-bk')[2].title === '天下户口', '账的 name 落成 title（悬停时收编成签条）');
    const sealsRow = led.kids('ro-seals')[0];
    check(sealsRow.kids('ro-gauge').length === 4, '账脚四方印');
    const fold = sealsRow.children[sealsRow.children.length - 1];
    check(fold.tag === 'button' && fold.has('ro-fold') && fold.textContent === '收' && fold.getAttribute('aria-expanded') === 'true' && fold.title === '收起读数', '「收」在印行末尾（排在最左），展着');
    check(led._fold === fold, '收起钮记在这一件上');

    // 收起：点了记本机，再点展开
    fold.fire('click');
    check(led.has('is-rolled') && store.tm_ui_hp === '1' && fold.textContent === '展' && fold.getAttribute('aria-expanded') === 'false' && fold.title === '展开读数', '点「收」：收起、记本机 1、钮改「展」');
    check(R.isFolded(), 'isFolded 读到收着');
    const [led2] = R.renderReadout('ledger', model(), {}, { live: true });
    check(led2.has('is-rolled'), '收着时重画（过回合刷新）照旧收着');
    led2._fold.fire('click');
    check(!led2.has('is-rolled') && store.tm_ui_hp === '0' && led2._fold.textContent === '收', '点「展」：展开、记本机 0');
    // 记过的不随窗：矮了也照记的
    short = true;
    mqListeners.forEach((fn) => fn());
    check(!led2.has('is-rolled'), '手动展过的，窗变矮也不自己收');

    // ———— 横排账格 ————
    seen.book.length = 0;
    const [sh] = R.renderReadout('sheet', model(), hooks, { live: true });
    check(sh.has('ro-sheet') && sh.has('ro-paper'), '横排账格：.q-ro.ro-paper.ro-sheet');
    const shIn = sh.kids('ro-body')[0].kids('ro-in')[0];
    const grid = shIn.kids('ro-grid')[0];
    check(grid && grid.children[0].has('ro-keys') && grid.kids('ro-col').map((c) => c.dataset.k).join() === 'treasury,privy', '账格：行签一栏，帑廪、内帑各一栏');
    check(grid.children[0].kids().filter((n) => n.tag === 'i').map((i) => i.has('nd')).join() === 'false,false,true', '两栏的布都没有盈亏：布那一行只一行高（.nd）');
    check(grid.kids('ro-col').every((c) => c.kids('ro-r')[2].has('nd') && !c.kids('ro-r')[0].has('nd')), '数格与行签同步');
    check(shIn.kids('ro-lines')[0].kids('ro-line').map((l) => l.dataset.k).join() === 'census', '户口落一行');
    check(seen.book.join() === 'treasury,privy,census', '钩子照样接到三本');
    const mixed = model();
    mixed.books[1].rows[2].d = 2790;               // 内帑的布有盈、帑廪的布没有
    const [shm] = R.renderReadout('sheet', mixed, {}, {});
    const gm = shm.kids('ro-body')[0].kids('ro-in')[0].kids('ro-grid')[0];
    check(!gm.children[0].kids().filter((n) => n.tag === 'i')[2].has('nd') && gm.kids('ro-col').every((c) => !c.kids('ro-r')[2].has('nd')), '一栏有盈亏，这一行就都留小注那一行');
    check(gm.kids('ro-col')[0].kids('ro-r')[2].kids().find((n) => n.tag === 'small').has('none'), '帑廪的布零盈亏：空小注占位');
    const [sh2] = R.renderReadout('sheet', { books: [charge, money3('purse', '公费'), money3('wealth', '私财')], gauges: [] }, {}, {});
    const sh2In = sh2.kids('ro-body')[0].kids('ro-in')[0];
    check(sh2In.kids('ro-grid')[0].kids('ro-col').length === 2 && sh2In.kids('ro-lines')[0].kids('ro-line')[0].dataset.k === 'charge', '通用一套：公费私财成格，所掌一行');
    check(!sh2.kids('ro-seals').length, '没有国势或身家可钤：不画印行');
    check(!sh2.find((n) => n.has && n.has('ro-fold')).length, '不是挂在顶栏的（典章小样之类）不带收起钮');

    // ———— 横披与书案通栏 ————
    const sm = model();
    sm.energy = { value: 88, max: 100 };
    seen.gauge.length = 0;
    const [sc] = R.renderReadout('scroll', sm, hooks, { live: true });
    check(sc.has('q-ro') && sc.has('ro-scroll') && !sc.has('ro-paper'), '横披：.q-ro.ro-scroll');
    check(sc.children[0].has('q-hp-cord') && sc.children[1].has('q-hp-cord'), '两道挂绳');
    const scIn = sc.kids('q-hp-body')[0].kids('q-hp-in')[0];
    const [upper, lowRow] = scIn.kids();
    check(upper.has('ledger') && upper.kids('q-du').map((b) => b.dataset.k).join() === 'treasury,privy', '上栏表：帑廪、内帑');
    check(lowRow.has('q-hp-low') && lowRow.kids('q-du')[0].dataset.k === 'census' && lowRow.kids('gauges')[0].kids('q-shi').length === 4, '下栏：户口与四枚九钉章');
    check(!sc.find((n) => n.has && n.has('energy')).length && seen.gauge.length === 4, '舆图为家不挂精力（立像旁已有）');
    const roll = sc.children[sc.children.length - 1];
    check(roll.has('q-hp-roll') && roll.textContent === '' && roll.title === '收卷', '地杆上的小钮（展着时无字）');
    roll.fire('click');
    check(sc.has('is-rolled') && roll.textContent === '度支' && roll.title === '展卷：度支与国势', '收卷后钮上写「度支」');
    roll.fire('click');
    const strip = R.renderReadout('strip', sm, hooks);
    check(strip.length === 2 && strip[0].has('ledger') && strip[1].has('q-hp-low'), '书案为家：嵌进通栏的上下两组');
    const en = strip[1].kids('gauges')[0].children[0];
    check(en.has('energy') && en.has('q-shi') && en.find((n) => n.tag === 'b')[0].textContent === '八十八', '通栏里精力居首，写余量');
    check(en._tiao.text === '余八十八，满一百\n召对、批阅诸事皆耗', '精力签条');

    // ———— 矮窗自收（没手动点过的随窗） ————
    delete store.tm_ui_hp;
    const R2 = await import(pathToFileURL(path.join(dir, 'ui/screens/readout.js')).href + '?fresh');
    short = true;
    const [auto] = R2.renderReadout('ledger', model(), {}, { live: true });
    check(auto.has('is-rolled') && auto._fold.textContent === '展', '没点过：矮窗（不足 640）自己收着');
    short = false;
    mqListeners.forEach((fn) => fn());
    check(!auto.has('is-rolled') && auto._fold.textContent === '收', '窗拉高：跟着展开');
    const [side] = R2.renderReadout('sheet', model(), {}, {});
    short = true;
    mqListeners.forEach((fn) => fn());
    check(!side.has('is-rolled') && auto.has('is-rolled'), '窗变只动顶栏挂着的那一件，典章小样不动');
    short = false;
    mqListeners.forEach((fn) => fn());

    // ———— 典章小样 ————
    const pv0 = R2.previewReadout('ledger');
    check(pv0.kids('ro-body')[0].kids('ro-in')[0].kids('ro-cols')[0].kids('ro-bk').map((b) => b.dataset.k).join() === 'treasury,privy,census', '没开局：小样用样数（元首三本）');
    check(!pv0.find((n) => n.has && n.has('ro-fold')).length && !pv0.find((n) => n.has && n.has('link')).length, '小样不带收起钮、不接点开');
    const live = model();
    live.books[0].rows[0].chg = true;
    live.books[0].title = '府库';
    R2.rememberReadout(live);
    const pv1 = R2.previewReadout('sheet');
    check(pv1.find((n) => n.tag === 'h3').map((n) => n.textContent)[0] === '府庫', '开了局：小样用此局最近一回的读数');
    check(!pv1.find((n) => n.has && n.has('chg')).length && live.books[0].rows[0].chg === true, '小样不闪，也不改此局读数上的记号');
    check(R2.previewReadout('scroll').has('ro-scroll') && !R2.previewReadout('scroll').find((n) => n.has && n.has('q-hp-roll')).length, '横披小样：没有收卷钮');

    console.log(`smoke-newui-readout-styles OK（${passed} 项）`);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
})().catch((e) => { console.error(e && e.stack || e); process.exit(1); });
