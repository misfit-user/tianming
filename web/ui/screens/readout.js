// 右上读数（舆图为家）三式：竖排账簿（默认）、横排账格、横披。典章「画面声音 · 读数」里换，即换即用
// （同志 11-29：三种都要，默认用竖排，设置里可调成横排和 Sonnet 做的横披，设置里给预览，游戏中即可切换）。
// 一份读数（screens/desk.js 照身份档取的几本账与国势四项）照所选的样式画成一件（.q-ro），挂在顶栏里；
// 书案为家时顶栏是通栏，账与章一律用横披那套小件嵌在栏里（'strip'），不分样式。
// 典章里的小样也走这里：拿此局最近一回画的读数（还没开局用一份样数）原样画一遍，缩小摆进框里，不接点击、不出签条。
// 收起：横披是地杆上的小钮收卷，纸本两式是账脚左头一枚墨折角（kit/qi.css 的 .q-fold）——收起都只留一条（横披留两杆，纸本留国势印那一行）；
// 收放记在本机（两式共用一份），没点过的随窗：矮窗（高不足 640）自己收着。
import { h } from '../core/dom.js';
import { getSetting } from '../core/settings.js';
import { num } from '../core/numerals.js';
import { duzhi, shizhang } from '../kit/components/readout.js';
import { tiao } from '../kit/components/tiao.js';
import { cebook, gekeys, gecol, geline, yinzhang } from '../kit/components/zhangbu.js';

export const READOUT_STYLES = [
  { value: 'ledger', label: '竖排账簿', note: '一本账一题，一项一行，与邸报同一行款' },
  { value: 'sheet', label: '横排账格', note: '项目相同的几本账并成一格，读数最快' },
  { value: 'scroll', label: '横披', note: '靛绸金字、线刻小图、九钉铜章' }
];
export function readoutStyle() {
  const v = getSetting('readout');
  return READOUT_STYLES.some((s) => s.value === v) ? v : 'ledger';
}

// 横披下栏的账（户口这类位数长、没有盈亏的），其余排进上栏的表
const LOW_BOOKS = new Set(['census']);

// ---------- 数变了 ----------
// 账上的数比上一回变了，那一项记 chg（横披金字扫光、纸本墨色一闪）：回合一过，扫一眼就知道动了哪几项。
// reset：开局头一回、换了视角，只记不比
const seen = new Map();
export function markChanges(model, reset = false) {
  if (reset) seen.clear();
  for (const b of model.books) {
    for (const r of b.rows) {
      const id = `${b.k}/${r.key || r.k}`;
      const sig = `${r.v}|${r.d ?? ''}|${r.text ?? ''}`;
      r.chg = seen.has(id) && seen.get(id) !== sig;
      seen.set(id, sig);
    }
  }
  return model;
}
// 换样式重画同一份读数：不再闪
export function quietChanges(model) {
  for (const b of model.books) for (const r of b.rows) r.chg = false;
  return model;
}

// ---------- 横排账格：哪几本并成一格 ----------
// 项目（键与项名）全同的几本账并成一格，取本数最多的那一组（至少两本，同多取先列的）；其余各成一行
export function groupBooks(books) {
  const sig = (b) => b.rows.map((r) => `${r.key || ''}:${r.k}`).join('|');
  const groups = new Map();
  for (const b of books) {
    if (!b.rows.length) continue;
    const s = sig(b);
    groups.set(s, [...(groups.get(s) || []), b]);
  }
  let grid = [];
  for (const g of groups.values()) if (g.length >= 2 && g.length > grid.length) grid = g;
  return { grid, lines: books.filter((b) => !grid.includes(b)) };
}

// ---------- 收起 ----------
const shortWin = typeof window !== 'undefined' && window.matchMedia ? window.matchMedia('(max-height: 639px)') : null;
let foldMode = (() => { try { return localStorage.getItem('tm_ui_hp'); } catch (_e) { return null; } })();   // '1' 收着、'0' 展着、没有＝随窗
export const isFolded = () => (foldMode != null ? foldMode === '1' : !!(shortWin && shortWin.matches));
let live = null;   // 顶栏里挂着的那一件（典章小样不算）
function paintFold(root) {
  const on = isFolded();
  root.classList.toggle('is-rolled', on);
  const b = root._fold;
  if (!b) return;
  const scroll = root.classList.contains('ro-scroll');
  if (scroll) b.textContent = on ? '度支' : '';
  b.title = on ? (scroll ? '展卷：度支与国势' : '展开读数') : (scroll ? '收卷' : '收起读数');
  b.setAttribute('aria-expanded', on ? 'false' : 'true');
}
function attachFold(root, cls, host = root) {
  root._fold = h('button.' + cls, { type: 'button', onclick: (e) => {
    e.stopPropagation();
    foldMode = isFolded() ? '0' : '1';
    try { localStorage.setItem('tm_ui_hp', foldMode); } catch (_e) { /* 只这一回 */ }
    paintFold(root);
  } });
  host.append(root._fold);
  paintFold(root);
}
shortWin?.addEventListener?.('change', () => { if (live && live.isConnected) paintFold(live); });

// ---------- 画 ----------
// hooks.book(k, el, book)、hooks.gauge(g, el)：调用方给账、章接上点开与签条（desk.js：翻度支册、国势册、所掌那一册）
function hooked(el, b, hooks) {
  if (b.name) el.title = b.name;
  if (hooks.book) hooks.book(b.k, el, b);
  return el;
}
function hookedG(el, g, hooks) {
  if (hooks.gauge) hooks.gauge(g, el);
  return el;
}
const bookDu = (b, hooks) => hooked(duzhi(b.title, b.rows, { key: b.k, lines: b.lines }), b, hooks);
const gaugeShi = (g, hooks) => hookedG(shizhang(g.label, g.value, { text: g.text, note: g.note, key: g.key }), g, hooks);

// 精力（书案为家时才在顶栏，居首）：本人之数，与其后的国势或身家四项隔开；召对、批阅等动作皆耗
function energyPin(en) {
  const el = shizhang('精力', Math.round(en.value / en.max * 100), { text: num(en.value), key: 'energy' });
  el.classList.add('energy');
  return tiao(el, { title: '精力', text: `余${num(en.value)}，满${num(en.max)}\n召对、批阅诸事皆耗` });
}

// model：{ books: [{ k, title, rows, lines, name }], gauges: [{ label, value, text, note, key }], energy }
// style：ledger | sheet | scroll（舆图为家，返回一件 .q-ro）、strip（书案为家的通栏，返回上下两组小件）。live：挂在顶栏里的那一件（带收起钮）
export function renderReadout(style, model, hooks = {}, { live: isLive = false } = {}) {
  if (style === 'strip') {
    const books = model.books.map((b) => ({ b, el: bookDu(b, hooks) }));
    const gauges = h('div.gauges', model.energy ? energyPin(model.energy) : null, model.gauges.map((g) => gaugeShi(g, hooks)));
    return [h('div.ledger', books.filter((x) => !LOW_BOOKS.has(x.b.k)).map((x) => x.el)),
      h('div.q-hp-low', books.filter((x) => LOW_BOOKS.has(x.b.k)).map((x) => x.el), gauges)];
  }
  let root;
  if (style === 'scroll') {
    const [upper, low] = renderReadout('strip', { ...model, energy: null }, hooks);
    root = h('div.q-ro.ro-scroll', h('i.q-hp-cord.l'), h('i.q-hp-cord.r'), h('div.q-hp-body', h('div.q-hp-in', upper, low)));
    if (isLive) attachFold(root, 'q-hp-roll');
  } else {
    const sheet = style === 'sheet';
    let parts;
    if (sheet) {
      const { grid, lines } = groupBooks(model.books);
      // 一行里哪一栏有盈亏，这一行才留小注那一行
      const hasD = grid.length ? grid[0].rows.map((_, i) => grid.some((b) => b.rows[i] && Number(b.rows[i].d))) : [];
      parts = [grid.length ? h('div.ro-grid', gekeys(grid[0].rows, hasD), grid.map((b) => hooked(gecol(b, hasD), b, hooks))) : null,
        lines.length ? h('div.ro-lines', lines.map((b) => hooked(geline(b), b, hooks))) : null];
    } else {
      parts = [h('div.ro-cols', model.books.map((b) => hooked(cebook(b), b, hooks)))];
    }
    const seals = model.gauges.length ? h('div.ro-seals', model.gauges.map((g) => hookedG(yinzhang(g), g, hooks))) : null;
    root = h('div.q-ro.ro-paper' + (sheet ? '.ro-sheet' : '.ro-ledger'), h('div.ro-body', h('div.ro-in', parts)), seals);
    // 折角落在账脚那一行的左头（印从右往左钤，左头空着；账窄时印行自己让出它的位置）；没有印的落在纸的左下角
    if (isLive) attachFold(root, 'q-fold.ro-fold', seals || root);
  }
  if (isLive) live = root;
  return [root];
}

// ---------- 典章小样 ----------
let last = null;
export function rememberReadout(model) {
  last = model;
}
// 还没开局：一份样数（元首三本账与国势四项；数是虚设的，只为看样子）
const SAMPLE = {
  books: [
    { k: 'treasury', title: '帑廪', rows: [{ k: '银', v: 850000, d: -530000, unit: '两', key: 'money' }, { k: '粮', v: 13000000, d: 13100, unit: '石', key: 'grain' }, { k: '布', v: 500000, unit: '匹', key: 'cloth' }] },
    { k: 'privy', title: '内帑', rows: [{ k: '银', v: 2500000, d: -61800, unit: '两', key: 'money' }, { k: '粮', v: 120000, d: -12200, unit: '石', key: 'grain' }, { k: '布', v: 280000, d: 2790, unit: '匹', key: 'cloth' }] },
    { k: 'census', title: '户口', rows: [{ k: '口', v: 94530000, key: 'mouths' }, { k: '丁', v: 24640000, key: 'ding' }] }
  ],
  gauges: [{ label: '吏治', value: 38 }, { label: '民心', value: 45 }, { label: '皇权', value: 70 }, { label: '皇威', value: 68 }]
};
// 一式一张：照原大画（不带收起钮、不接点击），由典章缩进框里
export function previewReadout(style) {
  const m = last || SAMPLE;
  const calm = { books: m.books.map((b) => ({ ...b, rows: b.rows.map((r) => ({ ...r, chg: false })) })), gauges: m.gauges, energy: null };
  return renderReadout(style, calm, {})[0];
}
