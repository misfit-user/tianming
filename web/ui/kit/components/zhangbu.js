// 账簿：右上读数纸本两式（竖排账簿、横排账格）的小件——一本竖排的账、账格的一栏与它的行签、横排的一行账、一方国势印。
// 纸、双线框、行间墨线、行首小签照邸报（kit/qi.css 的 q-keben）；字一律转刻本繁体；国势印是画布印（kit/brush.js 的 sealCanvas，印泥斑驳），
// 字体就位之前先以字代印。签条与横披同一套（readout.js 的 duzhiTip）：指到哪本账都写明逐项细数与附注。样式在 kit/zhangbu.css。
//   cebook({ k: 'treasury', title: '帑廪', rows: [{ k: '银', v: 850000, d: -530000, unit: '两', key: 'money' }, …], lines: […] })
//   yinzhang({ label: '吏治', value: 38, key: 'lizhi' })
import { h } from '../../core/dom.js';
import { num, delta, grade, gradeIndex } from '../../core/numerals.js';
import { hant } from '../../core/hant.js';
import { tiao } from './tiao.js';
import { shownOf, duzhiTip } from './readout.js';
import { sealCanvas, loadFonts } from '../brush.js';

const T = (s) => (s == null || s === '' ? '' : hant(String(s)));
// 行首小签写项名（银、粮、布、口、丁；征、兵；欠饷、在任……），至多两字
const tagOf = (r) => [...String(r.k || '')].slice(0, 2).join('');

// 盈亏小注：亏朱、盈淡墨；零不写。keep：横排账格里一格两行，零也占着位，几栏才齐
function noteOf(r, keep) {
  const d = Number(r.d);
  if (!d || Number.isNaN(d)) return keep ? h('small.none') : null;
  return h('small' + (d > 0 ? '.up' : '.dn'), T(delta(d)));
}

// 一项：欠着的（库存为负）整项转朱；chg：数变了（screens/readout.js 的 markChanges 定），墨色一闪
const rowCls = (r) => '.ro-r' + (r.v < 0 ? '.neg' : '') + (r.chg ? '.chg' : '');
const valueOf = (r) => h('span.v', T(shownOf(r)) + T(r.unit));

function book(tag, b, kids) {
  const el = h(tag, { dataset: { k: b.k || '' } }, kids);
  return tiao(el, duzhiTip(b.title, b.rows, b.lines || []));
}

// 竖排一本账：题目（带鱼尾）一列，其后一项一列——小签、数、盈亏小注自上而下
export function cebook(b) {
  return book('section.ro-book.ro-bk', b, [h('h3', T(b.title)),
    b.rows.map((r) => h('p' + rowCls(r), { dataset: { k: r.key || r.k } }, h('em', T(tagOf(r))), valueOf(r), noteOf(r, false)))]);
}

// 横排账格：项目相同的几本账并成一格。gekeys 是左头一栏的行签，gecol 是一本账的一栏（题目在上，一项一格：数，下注盈亏）。
// 几栏同一行要一样高：一行里哪一栏有盈亏，这一行每格都留出小注那一行（零盈亏的格空着占位）；整行都没有盈亏的（hasD[i] 为假）只一行高（.nd）
const nd = (hasD, i) => (hasD && !hasD[i] ? '.nd' : '');
export function gekeys(rows, hasD) {
  return h('div.ro-keys', h('b.h'), rows.map((r, i) => h('i' + nd(hasD, i), h('em', T(tagOf(r))))));
}
export function gecol(b, hasD) {
  return book('section.ro-book.ro-col', b, [h('h3', T(b.title)),
    b.rows.map((r, i) => h('p' + rowCls(r) + nd(hasD, i), { dataset: { k: r.key || r.k } }, valueOf(r), noteOf(r, !nd(hasD, i))))]);
}

// 横排一行账（户口、所掌这类项目不同的）：题目，其后小签与数一对一对往右排
export function geline(b) {
  return book('section.ro-book.ro-line', b, [h('h3', T(b.title)),
    b.rows.map((r) => h('span' + rowCls(r), { dataset: { k: r.key || r.k } }, h('em', T(tagOf(r))), valueOf(r), noteOf(r, false)))]);
}

// 一方小印（至多四字；zhu 朱文、bai 白文）：先以字代印，字体到了换成画布印。国势四方印、度支册的「结讫」用它
export function xiaoyin(face, { style = 'zhu', seed = face } = {}) {
  const chars = [...T(face)].slice(0, 4);
  const el = h('span.ro-seal.n' + Math.max(1, chars.length), chars.join(''));
  inkSeal(el, chars, style, seedOf(seed));
  return el;
}

// 国势印：一项一方，题名竖写在印旁。低品（第二品及以下）作白文（朱底留白字），其余作朱文；高品（第六品起）双边。
// text 换掉品第字（名望写名号），note 换掉签条上的「品第 数」——与横披的九钉章同一套
export function yinzhang({ label, value, text, note, key }) {
  const gi = gradeIndex(value);
  const face = text ?? grade(value);
  const low = gi <= 2;
  const seal = xiaoyin(face, { style: low ? 'bai' : 'zhu', seed: key || label });
  const el = h('div.ro-gauge.ro-sg' + (low ? '.low' : gi >= 6 ? '.high' : ''), { dataset: { k: key || '' } }, h('small', T(label)), seal);
  return tiao(el, { title: label, text: note || `${face}　${num(value)}` });
}

// 同一项每回钤出同一方印（斑驳不随刷新乱跳）：种子取自项名
function seedOf(s) {
  let n = 7;
  for (const ch of String(s)) n = (n * 31 + ch.codePointAt(0)) % 9973;
  return n + 1;
}

// 画布印按「字、朱白、种子」存一份，刷新、换样式、典章小样都取这一份；字体（齐伋体）按要用到的字取来再画
const SEALS = new Map();
function inkSeal(el, chars, style, seed) {
  if (!chars.length || typeof document === 'undefined' || !document.fonts) return;   // 没有字体可等（冒烟的假页面）：以字代印
  const id = `${chars.join('')}|${style}|${seed}`;
  const put = (url) => { el.style.backgroundImage = `url(${url})`; el.classList.add('inked'); };
  if (SEALS.has(id)) { put(SEALS.get(id)); return; }
  loadFonts({ 'TM-Qiji': chars.join('') }).then(() => {
    if (!SEALS.has(id)) {
      // 两字竖排成长方印，一字、三四字成方印
      const [w, hh] = chars.length === 2 ? [72, 118] : [96, 96];
      SEALS.set(id, sealCanvas({ chars, style, w, h: hh, seed, family: 'TM-Qiji' }).toDataURL('image/png'));
    }
    put(SEALS.get(id));
  }, () => { /* 字体取不来：留着以字代印 */ });
}
