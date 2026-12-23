// 国师席 · 折子上一处改动的两截怎么画：短的一行里说完（数目另写差了多少）；长文逐字对照，没动的长段略去；大半重写了的只摆新的，旧的点开看；
// 成块的东西（一项履历、一份俸给）点出名来，各项另摊。整条添的、删的是一张小传（entryBody）。
import { h, replaceChildren as put } from '../../core/dom.js';
import { compareText, clipText } from '../model/folio.js';
import { digestOf, fieldsOf, inWords } from '../model/digest.js';
import { isShort, deltaOf } from '../model/bundles.js';
import { isColor, hexOf, pigmentName } from '../model/pigments.js';

const LONG = 28;       // 过了这么长的文字，才逐字对照
const NEW = 110;       // 新写的先摆这么多字
const OLD = 56;        // 删去的先摆这么多字
const isPlain = (v) => v != null && typeof v === 'object' && !Array.isArray(v);
const flat = (v) => Array.isArray(v) && v.every((x) => typeof x === 'string' || typeof x === 'number');
export const linkBtn = (label, title, run, cls = '') => h('button.ag-link' + cls, { type: 'button', title: title || null, onclick: (e) => { e.preventDefault(); e.stopPropagation(); run(e); } }, label);

// 一截短的：空的说「空」，名目连成一串，色值画一块色、说它近哪一样颜料。max：长了截到多少字
export const word = (v, max = Infinity) => (isColor(v) ? [h('i.ws-se-c', { '--c': hexOf(v) }), pigmentName(v)]
  : v == null || v === '' ? '（空）' : clipText(flat(v) ? v.join('、') || '（空）' : String(v), max).text);
export const signed = (n) => (n > 0 ? '+' : '−') + Math.abs(n);

// 一段话：先摆截短的，点开看全文。tag：'ins' 新写的 | 's' 删去的
function passage(tag, s, max) {
  const { text, cut } = clipText(s, max), said = h(tag, text + (cut ? '……' : ''));
  const el = h('p.ag-tx', said);
  if (!cut) return el;
  let open = false;
  const btn = linkBtn('全文', '摊开全文', () => { open = !open; said.textContent = open ? String(s).trim() : text + '……'; btn.textContent = open ? '收起' : '全文'; });
  el.append(btn);
  return el;
}
const marks = (ops) => ops.map((x) => (x.op === '=' ? x.s : x.op === '…' ? h('i', { title: '略去 ' + x.n + ' 字' }, '……') : h(x.op === '-' ? 'del' : 'ins', x.s)));
// 两段话对着看
function textPair(before, after) {
  const c = compareText(before, after);
  if (c.kind === 'new') return passage('ins', after, NEW);
  if (c.kind === 'gone') return passage('s', before, OLD);
  if (c.kind === 'edit') {
    const el = h('p.ag-tx.cmp', marks(c.brief));
    if (!c.cut) return el;
    let open = false;
    const btn = linkBtn('全文', '摊开全文，逐字对照', () => { open = !open; put(el, marks(open ? c.ops : c.brief), btn); btn.textContent = open ? '收起' : '全文'; });
    el.append(btn);
    return el;
  }
  const now = passage('ins', after, NEW), was = h('p.ag-tx.was', { hidden: true }, String(before).trim());
  const btn = linkBtn('改前', '看改之前怎么写的', () => { was.hidden = !was.hidden; btn.textContent = was.hidden ? '改前' : '收起改前'; });
  now.append(btn);
  return h('div', now, was);
}

// 各项摊开：照案头的分组，一项一行。sc、segs、kind：在哪一份稿子的哪儿、哪一类（称呼照那里）
export function fieldList(sc, segs, item, kind) {
  const f = fieldsOf(sc, segs, item, kind);
  return h('dl.ag-fields', f.groups.map((g) => [f.groups.length > 1 && g.title ? h('dt.t', g.title) : null,
    g.rows.map((r) => { const long = !isShort(r.text) || Array.from(r.label).length > 6; return [h('dt' + (long ? '.long' : ''), r.label), h('dd' + (long ? '.long' : ''), long ? clipText(r.text, 240).text : r.text)]; })]),
  f.meta ? h('dt.t', '编号与注记 ' + f.meta + ' 样，略') : null);
}
// 「全部几项」：点开才画
function moreOf(n, draw) {
  const box = h('div', { hidden: true });
  const btn = linkBtn('全部 ' + n + ' 项', '把写了的各项都列出来', () => {
    if (!box.childElementCount) box.append(draw());
    box.hidden = !box.hidden;
    btn.textContent = box.hidden ? '全部 ' + n + ' 项' : '收起各项';
  });
  return [btn, box];
}

// 一整条的小传：名下几样、几个数、先看的一两样、正文。brief：先只摆名下几样，别的点开再看
export function entryBody({ sc, segs, item, kind, brief = false, gone = false }) {
  const d = digestOf(sc, segs, item, kind);
  const facts = d.facts.length ? h('p.ag-of', d.facts.join(' · ')) : null;
  if (gone) return h('div.ag-entry', facts);
  const rest = () => [d.numbers.length ? h('p.ag-nums', d.numbers.map((n) => h('span', h('i', n.label), String(n.value)))) : null,
    d.leads.map((x) => h('p.ag-lead', h('i', x.label), clipText(x.text, 60).text)),
    d.prose ? passage('ins', d.prose, NEW) : null];
  const [btn, box] = moreOf(d.count, () => fieldList(sc, segs, item, kind));
  if (!d.count) return h('div.ag-entry', facts);
  if (!brief) return h('div.ag-entry', facts, rest(), btn, box);
  const el = h('div.ag-entry', facts);
  const open = linkBtn('看这一条', '小传、才具与全部 ' + d.count + ' 项', () => { open.remove(); for (const x of [rest(), btn, box].flat(2)) if (x) el.append(x); });
  el.append(open);
  return el;
}

// 折子上一行的两截 → { el, block }；block：占整行（长文、成块的），短的跟在名目后头
export function valuesOf(r) {
  if (r.note) return { el: h('span.ag-rv', h('span', r.note)), block: false };
  const none = (v) => v === undefined, was = r.type === 'added' ? undefined : r.before, now = r.type === 'removed' ? undefined : r.after;
  if (r.list) return { el: h('span.ag-rv.list', none(now) ? null : h('ins', word(now)), none(was) ? null : h('s', word(was))), block: !isShort(was) || !isShort(now) };
  const text = (v) => typeof v === 'string' && Array.from(v).length > LONG;
  if ((text(was) || text(now)) && [was, now].every((v) => v == null || typeof v === 'string')) return { el: textPair(was, now), block: true };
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
  const cls = none(was) ? '.new' : none(now) ? '.gone' : '';
  return { el: h('span.ag-rv' + cls, none(was) ? null : h('s', say(was, OLD)), none(now) ? null : h('ins', say(now, NEW)), by ? h('small', signed(by)) : null),
    block: ![was, now].every((v) => isShort(v)) };
}
