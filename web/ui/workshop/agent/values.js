// 国师席 · 折子上一处改动的两截怎么画：短的一行里说完（数目另写差了多少）；图照图摆，点开对着看大的；长文逐字对照，没动的长段略去；大半重写了的只摆新的，旧的点开看；
// 成块的东西（一项履历、一份俸给）点出名来，各项另摊。整条添的、删的是一张小传（entryBody）。
import { h, replaceChildren as put } from '../../core/dom.js';
import { compareText, clipText } from '../model/folio.js';
import { digestOf, fieldsOf, inWords } from '../model/digest.js';
import { isShort, deltaOf } from '../model/bundles.js';
import { isColor, hexOf, pigmentName } from '../model/pigments.js';
import { isPicture, pictureWords } from '../model/pictures.js';
import { picture, showPictures, atPlace, ownerOf } from '../views/picture.js';

const LONG = 28;       // 过了这么长的文字，才逐字对照
const NEW = 110;       // 新写的先摆这么多字
const OLD = 56;        // 删去的先摆这么多字
const OVER = 400;      // 写在稿本上的，先摆这么多字
const isPlain = (v) => v != null && typeof v === 'object' && !Array.isArray(v);
const flat = (v) => Array.isArray(v) && v.every((x) => typeof x === 'string' || typeof x === 'number');
export const linkBtn = (label, title, run, cls = '') => h('button.ag-link' + cls, { type: 'button', title: title || null, onclick: (e) => { e.preventDefault(); e.stopPropagation(); run(e); } }, label);
// 收着的一处，一枚钮管开合：钮上收着写 off、展开写 on，run(展开没有) 动手。记进 folds 的，折子摊开时一并展开（见 sheet.js）
export function foldOf(folds, off, on, title, run, cls = '') {
  const f = { open: false, set(v) { if (v === f.open) return; f.open = v; f.btn.textContent = v ? on : off; f.btn.classList.toggle('on', v); run(v); } };
  f.btn = linkBtn(off, title, () => f.set(!f.open), (folds ? '.ag-fold' : '') + cls);
  if (folds) folds.push(f);
  return f;
}

// 一截短的：空的说「空」，名目连成一串，色值画一块色、说它近哪一样颜料。max：长了截到多少字
const plain = (v) => (isPicture(v) ? pictureWords(v) : String(v));
export const word = (v, max = Infinity) => (isColor(v) ? [h('i.ws-se-c', { '--c': hexOf(v) }), pigmentName(v)]
  : v == null || v === '' ? '（空）' : clipText(flat(v) ? v.map(plain).join('、') || '（空）' : plain(v), max).text);
export const signed = (n) => (n > 0 ? '+' : '−') + Math.abs(n);

// 图换图：改前的一小幅、改后的一小幅，点哪一幅都展开了对着看。over：改前的就在上头，不另摆
function picturePair(before, after, { sc, segs }, over) {
  const list = [before && { src: before, label: '改前' }, after && { src: after, label: '改后' }].filter(Boolean), name = ownerOf(sc, segs);
  const leaf = (src) => picture(src, { name, tip: before && after ? '看大图，改前改后对着看' : '看大图', open: () => showPictures(list, atPlace(sc, segs)) });
  return h('span.ag-rv.tu', before && !over ? h('s', leaf(before)) : null, h('ins', after ? leaf(after) : '去掉'));
}

// 一段话：先摆截短的，点开看全文。tag：'ins' 新写的 | 's' 删去的
function passage(tag, s, max, folds) {
  const { text, cut } = clipText(s, max), said = h(tag, text + (cut ? '……' : '')), el = h('p.ag-tx', said);
  if (cut) el.append(foldOf(folds, '全文', '收起', '摊开全文', (on) => { said.textContent = on ? String(s).trim() : text + '……'; }).btn);
  return el;
}
const marks = (ops) => ops.map((x) => (x.op === '=' ? x.s : x.op === '…' ? h('i', { title: '略去 ' + x.n + ' 字' }, '……') : h(x.op === '-' ? 'del' : 'ins', x.s)));
// 两段话对着看。over：改前的就在上头，不另摆
function textPair(before, after, folds, over) {
  const c = compareText(before, after);
  if (c.kind === 'new') return passage('ins', after, over ? OVER : NEW, folds);
  if (c.kind === 'gone') return over ? h('p.ag-tx', h('ins', '（清空）')) : passage('s', before, OLD, folds);
  if (c.kind === 'edit') {
    const el = h('p.ag-tx.cmp', marks(c.brief));
    if (c.cut) { const f = foldOf(folds, '全文', '收起', '摊开全文，逐字对照', (on) => put(el, marks(on ? c.ops : c.brief), f.btn)); el.append(f.btn); }
    return el;
  }
  if (over) return passage('ins', after, OVER, folds);
  const now = passage('ins', after, NEW, folds), was = h('p.ag-tx.was', { hidden: true }, String(before).trim());
  now.append(foldOf(folds, '改前', '收起改前', '看改之前怎么写的', (on) => { was.hidden = !on; }).btn);
  return h('div', now, was);
}

// 一条里头的那张图：item 是那一条（稿上可能还没有它）
const pictureOf = (src, sc, segs, item) => picture(src, { name: String(item.name || item.title || ''), open: () => showPictures([{ src }], atPlace(sc, segs)) });
// 各项摊开：照案头的分组，一项一行。sc、segs、kind：在哪一份稿子的哪儿、哪一类（称呼照那里）
export function fieldList(sc, segs, item, kind) {
  const f = fieldsOf(sc, segs, item, kind);
  return h('dl.ag-fields', f.groups.map((g) => [f.groups.length > 1 && g.title ? h('dt.t', g.title) : null,
    g.rows.map((r) => {
      const long = !isShort(r.text) || Array.from(r.label).length > 6;
      return [h('dt' + (long ? '.long' : ''), r.label), h('dd' + (long ? '.long' : ''), r.src ? pictureOf(r.src, sc, segs.concat(r.key), item) : long ? clipText(r.text, 240).text : r.text)];
    })]),
  f.meta ? h('dt.t', '编号与注记 ' + f.meta + ' 样，略') : null);
}
// 「全部几项」：点开才画
function moreOf(n, draw) {
  const box = h('div', { hidden: true });
  return [foldOf(null, '全部 ' + n + ' 项', '收起各项', '把写了的各项都列出来', (on) => { if (!box.childElementCount) box.append(draw()); box.hidden = !on; }).btn, box];
}

// 一整条的小传：名下几样、几个数、先看的一两样、正文。brief：先只摆名下几样，别的点开再看；folds 见 foldOf
export function entryBody({ sc, segs, item, kind, brief = false, gone = false, folds = null }) {
  const d = digestOf(sc, segs, item, kind);
  const facts = [isPicture(item && item.portrait) && !gone ? pictureOf(item.portrait, sc, segs.concat('portrait'), item) : null, d.facts.length ? h('p.ag-of', d.facts.join(' · ')) : null];
  if (gone) return h('div.ag-entry', facts);
  const rest = () => [d.numbers.length ? h('p.ag-nums', d.numbers.map((n) => h('span', h('i', n.label), String(n.value)))) : null,
    d.leads.map((x) => h('p.ag-lead', h('i', x.label), clipText(x.text, 60).text)),
    d.prose ? passage('ins', d.prose, NEW, folds) : null];
  if (!d.count) return h('div.ag-entry', facts);
  const all = () => [rest(), moreOf(d.count, () => fieldList(sc, segs, item, kind))];
  if (!brief) return h('div.ag-entry', facts, all());
  const more = h('div.ag-more', { hidden: true });
  return h('div.ag-entry', facts, more, foldOf(folds, '全部 ' + d.count + ' 项', '收起', '小传、才具，一项一项列出来', (on) => { if (!more.childElementCount) put(more, all()); more.hidden = !on; }).btn);
}

// 折子上一行的两截 → { el, block }；block：占整行（长文、成块的），短的跟在名目后头。folds 见 foldOf。
// over：写在稿本上，改前的就在上头那一格里，只写改成什么（见 onpage.js）
export function valuesOf(r, folds = null, over = false) {
  if (r.note) return { el: h('span.ag-rv', h('span', r.note)), block: false };
  const none = (v) => v === undefined, was = r.type === 'added' ? undefined : r.before, now = r.type === 'removed' ? undefined : r.after;
  if (r.list) return { el: h('span.ag-rv.list', none(now) ? null : h('ins', word(now)), none(was) ? null : h('s', word(was))), block: !isShort(was) || !isShort(now) };
  if ((isPicture(was) || isPicture(now)) && r.here && [was, now].every((v) => v == null || typeof v === 'string')) return { el: picturePair(was, now, r.here, over), block: true };
  const text = (v) => typeof v === 'string' && Array.from(v).length > LONG;
  if ((text(was) || text(now)) && [was, now].every((v) => v == null || typeof v === 'string')) return { el: textPair(was, now, folds, over), block: true };
  // 成块的：点名，各项点开看；改成另一种样子的，两边都照字说
  const big = isPlain(now) ? now : none(now) && isPlain(was) ? was : null;
  if (big && r.here) {
    const { sc, segs } = r.here, f = fieldsOf(sc, segs, big, ''), short = inWords(sc, segs, big);
    if (f.count && f.count <= 6 && isShort(short)) return { el: h('span.ag-rv.' + (none(now) ? 'gone' : 'new'), h(none(now) ? 's' : 'ins', short)), block: false };
    const [btn, box] = moreOf(f.count, () => fieldList(sc, segs, big, ''));
    const d = digestOf(sc, segs, big, '');
    return { el: h('div.ag-entry', none(now) ? h('p.ag-tx', h('s', clipText(short, OLD).text)) : h('p.ag-tx', h('ins', clipText(d.prose || short, NEW).text)), f.count ? [btn, box] : null), block: true };
  }
  const say = (v, max) => word(v !== null && typeof v === 'object' && !flat(v) && r.here ? inWords(r.here.sc, r.here.segs, v) : v, max), by = deltaOf(r);
  const cls = over ? '' : none(was) ? '.new' : none(now) ? '.gone' : '';
  return { el: h('span.ag-rv' + cls, none(was) || over ? null : h('s', say(was, OLD)), none(now) ? null : h('ins', say(now, NEW)), by ? h('small', signed(by)) : null),
    block: ![was, now].every((v) => isShort(v)) };
}
