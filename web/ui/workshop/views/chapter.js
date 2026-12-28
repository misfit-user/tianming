// 剧本工坊 · 一章：章里分几页（目录照它列），眼下这一页是一叶稿本——天头写页名，版框里是编辑处，版心的鱼尾翻条目、翻页。
// 编辑处按值的形分派：成列的条目走名录与详情，区划走树，长文走笺，配置走账册，太大的给摘要与原文。
import { h } from '../../core/dom.js';
import { CHAPTERS, MISC, GLANCE, chapterById, chapterOf, chapterKeys, chapterFill, topTitle, topNote, contextOf, entityNoun, blankValue, shapeOf, pathLabel, isMetaKey, META_TITLE, labelAt, bigLayout } from '../model/catalog.js';
import { describe, variableKindLabel } from '../model/dialect.js';
import { proseAsks, pageAsk } from '../model/asks.js';
import { ECHO } from '../model/doc.js';
import { fieldRow, fieldGrid, sizeOf, BIG_CHARS, originId } from './fields.js';
import { rawEditor, addField, foldGroup, inside, listBody } from './blocks.js';
import { collectionView } from './collection.js';
import { treeView } from './tree.js';
import { createSpine } from './spine.js';

const cnt = (n) => String(n);   // 工坊里的数是数据：一律阿拉伯数字，窄处也排得下

// 这些顶层的字是大块文章，给整幅笺
const PROSE_KEYS = new Set(['background', 'overview', 'opening', 'openingText', 'globalRules', 'customPrompt', 'refText', 'masterScript',
  'scnStyleRule', 'refFilesContent', 'winCond', 'loseCond']);
const isPlain = (v) => v != null && typeof v === 'object' && !Array.isArray(v);

// 一个顶层键的条数（目录里的小字）
export function countOf(sc, key) {
  const v = sc[key];
  if (Array.isArray(v)) return v.length;
  if (key === 'variables' && isPlain(v)) return Object.values(v).reduce((n, x) => n + (Array.isArray(x) ? x.length : 0), 0);
  if (key === 'timeline' && isPlain(v)) return Object.values(v).reduce((n, x) => n + (Array.isArray(x) ? x.length : 0), 0);
  return null;
}

// 一章分几页：零碎的（数、是否、短文）并成一页「要目」，只有一两样的不打头，排在后面；成列、成套、长文的各占一页；运行时会读而卷里没有的归「尚缺」。
// 舆图例外：卷里还没有，这一页也在——空图上起头（请国师铺、照旧图起、自己绘），用不着先到「尚缺」去补
const BRIEF = '#brief';
export const MISSING = '#missing';
const isBrief = (k, v) => v === null || typeof v === 'number' || typeof v === 'boolean' || (typeof v === 'string' && !PROSE_KEYS.has(k) && v.length <= 400);
export function pagesOf(sc, chapterId) {
  const { present, missing } = chapterKeys(sc, chapterId);
  const brief = present.filter((k) => isBrief(k, sc[k])), lack = missing.filter((k) => k !== 'map');
  const main = present.concat(missing.includes('map') ? 'map' : []).filter((k) => !brief.includes(k)).map((k) => ({ id: k, title: topTitle(k), count: countOf(sc, k) }));
  for (const [one, copy] of Object.entries(ECHO)) {   // 副本排在正本后头
    const a = main.findIndex((p) => p.id === one), b = main.findIndex((p) => p.id === copy);
    if (b >= 0 && b < a) main.splice(a, 0, ...main.splice(b, 1));
  }
  main.splice(brief.length > 2 ? 0 : main.length, 0, ...(brief.length ? [{ id: BRIEF, title: '要目', count: brief.length, keys: brief }] : []));
  return main.concat(lack.length ? { id: MISSING, title: '尚缺', count: lack.length, keys: lack } : []);
}
// 眼下是哪一页：记着的那一页还在就是它；那一键改了样、没了，落到收着它的那一页；都不是就头一页
export function pageAt(sc, ui, chapterId, pages = pagesOf(sc, chapterId)) {
  const key = ui.key.get(chapterId);
  const hit = pages.find((p) => p.id === key) || pages.find((p) => p.keys && p.keys.includes(key)) || pages[0];
  return hit ? hit.id : null;
}

const NOTE = {
  [BRIEF]: '这一章零碎的几样，并在一页写。',
  [MISSING]: '运行时会读、这份剧本没有的。缺着不一定出错（多有缺省）；补上后照它的形给一个空值，再填。'
};

export function chapterView(ctx, chapterId) {
  const { doc, ui } = ctx;
  const sc = doc.scenario;
  const ch = chapterById(chapterId);
  const pages = pagesOf(sc, chapterId);
  const key = pageAt(sc, ui, chapterId, pages);
  const page = pages.find((p) => p.id === key) || null;

  let pane = null, where = () => ({ segs: null });
  if (!page) pane = { el: h('div.ws-empty', h('b', '这一章空着'), h('small', '这份剧本没有属于这一章的字段。')) };
  else if (key === BRIEF) pane = { el: briefPane(ctx, chapterId, page.keys) };
  else if (key === MISSING) pane = { el: missingPane(ctx, chapterId, page.keys) };
  else { pane = keyPane(ctx, key, () => leafAt(ctx, ch, pages, page)); where = pane.where || (() => ({ segs: [key] })); }

  // 成列的、舆图自带版心（翻条目、翻州县），别的在版框左缘立一道（翻页）。舆图顶天立地，不写天头
  const fold = pane.spined ? null : pageSpine(ctx, ch, pages, page, pane.parts);
  const el = h('div.ws-chapter', pane.bare ? null : pageHead(ctx, ch, page), pane.ears, h('div.ws-page', fold && fold.el, pane.el));
  return { el, light: pane.light || null, where, turn: fold ? fold.turn : pane.turn || null };
}

// 这一页前后各是哪一页：一章一章、一页一页排下去；页里分了小目的先翻小目，翻过章首、章末，接着上一章的末页、下一章的头页。
// → { at, of, prev, next（翻过去是哪里，一句话）, turn(by) }
function leafAt(ctx, ch, pages, page, parts) {
  const sc = ctx.doc.scenario;
  const leaves = [{ go: { chapter: GLANCE.id }, ch: GLANCE, title: GLANCE.short }].concat(CHAPTERS, chapterKeys(sc, MISC.id).present.length ? [MISC] : [])
    .flatMap((c) => (c.go ? [c] : pagesOf(sc, c.id).map((p) => ({ go: { chapter: c.id, key: p.id }, ch: c, title: p.title }))));
  const at = leaves.findIndex((l) => l.ch === ch && l.go.key === (page ? page.id : undefined));
  const near = { prev: parts && parts.prev ? parts.prev : leaves[at - 1], next: at < 0 ? null : leaves[at + 1] };
  const turn = (by) => { const to = by < 0 ? near.prev : near.next; if (!to) return; if (to.pick) to.pick(); else ctx.navigate?.(to.go); };
  const say = (l, word) => {
    if (!l) return '';
    if (l.pick) return word + '目「' + l.title + '」';
    return l.ch === ch ? word + '页「' + l.title + '」' : word + '章「' + (l.ch.short === l.title ? '' : l.ch.short + ' · ') + l.title + '」';
  };
  return { at: page ? pages.indexOf(page) + 1 : +(ch === GLANCE), of: pages.length || +(ch === GLANCE), prev: say(near.prev, '上一'), next: say(near.next, '下一'), turn };
}
// 没有名录的一页，版框左缘的版心
export function pageSpine(ctx, ch, pages, page, parts) {
  const leaf = leafAt(ctx, ch, pages, page, parts), spine = createSpine({ chapter: ch.short, book: ctx.doc.scenario.name, onTurn: leaf.turn });
  spine.paint(leaf);
  return { el: spine.el, turn: leaf.turn };
}

// 页首一行：页名（与章同名的只写一遍）、做什么用；右边缺着必填的点了就到，「讲讲这一页」请国师讲
function pageHead(ctx, ch, page) {
  const sc = ctx.doc.scenario;
  const lack = chapterFill(sc, ch.id).missing;
  const ask = ctx.say && page ? pageAsk(sc, ch, page) : null;
  const title = page ? page.title : ch.short;
  return h('header.ws-head', h('h2', title === ch.short ? null : h('small', ch.short), title),
    h('p', (page && (NOTE[page.id] || topNote(page.id))) || ch.note, page && !page.keys ? h('code', page.id) : null),
    lack.length && page && page.id !== MISSING ? h('button.ws-pb.zhu', { type: 'button', title: '运行时要读、这份剧本还没有：' + lack.map(topTitle).join('、'), onclick: () => ctx.navigate({ chapter: ch.id, key: MISSING }) }, '缺 ' + cnt(lack.length) + ' 项必填') : null,
    ask ? h('button.ws-pb.shi', { type: 'button', title: ask.text, onclick: () => ctx.say(ask.text, { send: true, pin: ask.pin }) }, ask.label) : null);
}

// 要目：这一章零碎的字段一页列完（名目用顶层的中文名，用途写在下面）；编号与注记折在末尾
function briefPane(ctx, chapterId, keys) {
  const base = Object.assign({}, ctx, { top: '', context: null, depth: 0 });
  const grid = (ks) => fieldGrid(base, [], ctx.doc.scenario, { keys: ks, labelOf: topTitle, noteOf: topNote, noted: true });
  const meta = keys.filter(isMetaKey);
  return h('div.ws-pane.ws-scroll', { dataset: { sk: 'p:' + chapterId + '#brief' } },
    grid(keys.filter((k) => !isMetaKey(k))),
    metaFold(ctx, 'fold:' + chapterId + '#brief', meta, grid(meta)));
}
const metaFold = (ctx, id, keys, body) => (keys.length ? foldGroup(ctx, id, META_TITLE, keys.length, body, '剧本的编号与编者注记。一般不用动') : null);

// 尚缺：运行时会读、这份剧本没有的字段，一条一条可补
function missingPane(ctx, chapterId, keys) {
  const rows = keys.map((k) => {
    const value = blankValue(k), yi = ctx.yi && ctx.yi.at([k]);
    return h('div.ws-lack', { dataset: { path: k } }, h('b', topTitle(k), h('code', k)),
      h('p', topNote(k) || '这份剧本没有这一项。'),
      // 先记下要开的页，再写稿：写稿当即重画这一章
      h('button.ws-pb.zhu', { type: 'button', onclick: () => { ctx.ui.key.set(chapterId, isBrief(k, value) ? BRIEF : k); ctx.doc.set([k], value, '补上「' + topTitle(k) + '」'); } }, '补上'), yi ? ctx.yi.line(yi) : null);
  });
  return h('div.ws-pane.ws-scroll', { dataset: { sk: 'p:' + chapterId + '#missing' } },
    rows);
}

// 两份地图各存一套州县时，舆图画的是头一份有州县的那份
const mapKeys = (sc) => ['map', 'mapData'].filter((k) => isPlain(sc[k]) && Array.isArray(sc[k].regions) && sc[k].regions.length);

// 一个顶层键的编辑处。leaf()：前后各是哪一页（自带版心的，没选着哪一条时照它翻页）
function keyPane(ctx, key, leaf = null) {
  const { doc, ui } = ctx;
  const sc = doc.scenario;
  const v = sc[key];
  const shape = shapeOf(v);
  const dialect = describe(sc);
  const base = Object.assign({}, ctx, { top: key, context: contextOf(key), depth: 0 });

  if (key === 'adminHierarchy' && isPlain(v)) return treeView(base);

  // 有州县可画的地图，与还没有图的：铺满版框（舆图引擎头一回用到才载）
  if ((key === 'map' || key === 'mapData') && ctx.atlas && (v === undefined || (isPlain(v) && Array.isArray(v.regions)))) {
    const [first] = mapKeys(sc);
    if (first && first !== key) return { el: twinPane(ctx, key, first) };
    const slot = h('div.ws-atlas-slot');
    ctx.atlas.mount(slot, key, Object.assign({}, ctx, { leaf }));
    return { el: slot, bare: true, spined: true, light: (e) => ctx.atlas.light(e), where: () => ctx.atlas.where() || { segs: [key] }, turn: (by) => ctx.atlas.turn(by) };
  }

  if (v === undefined) return { el: missingPane(ctx, chapterOf(key), [key]) };   // 舆图没载入：照尚缺的补一条

  // 分类的变量（基础 / 其他 / 公式）与两段的时间线（过去 / 将来）：再分小目，各是一列
  if ((key === 'variables' && dialect.variables === 'kinded') || (key === 'timeline' && dialect.timeline === 'pastFuture')) {
    return partsPane(base, key, v, Object.keys(v).filter((k) => Array.isArray(v[k])), {
      labelOf: (k) => (key === 'variables' ? variableKindLabel(k) : ({ past: '过去', future: '将来' })[k] || k),
      nounOf: () => (key === 'variables' ? '变量' : '条目'), topOf: () => key
    });
  }

  if (shape === 'list' && (v.length === 0 || v.some(isPlain))) {
    const coll = collectionView(base, { segs: [key], top: key });
    return coll;
  }
  if (shape === 'list') {
    return { el: h('div.ws-pane.ws-scroll', { dataset: { sk: 'p:' + key } }, listBody(base, [key], v, key), ctx.yi && ctx.yi.at([key]) ? ctx.yi.line(ctx.yi.at([key])) : null) };
  }
  if (shape === 'map') {
    const lay = sizeOf(v) > BIG_CHARS ? bigLayout(v) : { mode: 'rows', parts: [] };
    // 太大的一块（兵事的部队动辄几百支）：成列的条目各开一目，同人物库一样有名录；其余字段归「其余」逐项铺开
    if (lay.mode === 'parts') {
      const named = (k) => labelAt(sc, [key, k], base.context);
      const parts = lay.parts.slice().sort((a, b) => v[b].length - v[a].length);   // 条目最多的那一目是这块的正文：排头，开卷先见
      return partsPane(base, key, v, parts, { labelOf: (k) => named(k) || k, nounOf: (k) => named(k) || '条目', topOf: (k) => k });
    }
    if (lay.mode === 'raw') {
      const kb = Math.round(sizeOf(v) / 1024);
      const wrap = h('div.ws-pane.ws-scroll', { dataset: { sk: 'p:' + key } },
        h('div.ws-big', h('b', '字段'), h('span', cnt(Object.keys(v).length) + ' 个：' + Object.keys(v).slice(0, 12).map((k) => labelAt(sc, [key, k], base.context) || k).join('、') + (Object.keys(v).length > 12 ? '……' : '')),
          h('b', '大小'), h('span', '约 ' + cnt(kb) + ' KB')), inside(base, [key]),
        h('div', { dataset: { slot: 'raw' } }, h('button.ws-pb', { type: 'button', onclick: (e) => e.target.closest('[data-slot]').replaceChildren(rawEditor(base, [key], doc.get([key]), { readonly: kb > 1024 })) }, kb > 1024 ? '看原文（只读）' : '看或改原文')));
      return { el: wrap };
    }
    const keys = Object.keys(ctx.yi ? ctx.yi.full([key], v) : v), meta = keys.filter(isMetaKey);
    if (!keys.length) {   // 空着的一块，同空着的单子一个样
      return { el: h('div.ws-empty', h('b', '空着'), h('div.ws-pbs', addField(base, [key], v, { label: h('button.ws-pb.zhu', { type: 'button', 'aria-haspopup': 'listbox' }, '＋ 添字段') }))) };
    }
    return { el: h('div.ws-pane.ws-scroll', { dataset: { sk: 'p:' + key } }, fieldGrid(base, [key], v, { keys: keys.filter((k) => !isMetaKey(k)) }), h('div.ws-addf', addField(base, [key], v)),
      metaFold(ctx, 'fold:' + key, meta, fieldGrid(base, [key], v, { keys: meta }))) };
  }
  const from = Object.keys(ECHO).find((k) => ECHO[k] === key);
  if (shape === 'text' && (PROSE_KEYS.has(key) || v.length > 120 || v.includes('\n'))) return prosePane(base, key, v, from && v && v === sc[from] && !ui.open.has('echo:' + key) && !(ctx.yi && ctx.yi.at([key])) ? from : '');
  return { el: h('div.ws-pane.ws-scroll', { dataset: { sk: 'p:' + key } }, fieldRow(base, [key], key, v, { removable: true, note: '' })) };
}

// 后一份地图：不另画一幅，说清楚它与头一份的干系，指过去
function twinPane(ctx, key, first) {
  const to = topTitle(first);
  return h('div.ws-pane.ws-scroll', { dataset: { sk: 'p:' + key } },
    h('p.ws-keynote', '这一份与「' + to + '」各存一套州县，游戏两处都可能读。舆图上的改动两份一并写进，这里不必另改。'),
    h('div.ws-big', h('b', '州县'), h('span', cnt(ctx.doc.scenario[key].regions.length) + ' 处'),
      h('b', '舆图'), h('span', h('button.ws-pb.zhu', { type: 'button', onclick: () => ctx.navigate({ key: first }) }, '到「' + to + '」看图'))));
}

// 再分小目：几列条目各是一目（名录＋详情），不是列的字段归「其余」。labelOf 目名、nounOf 条目称谓、topOf 按哪种条目称呼与分组
function partsPane(ctx, key, v, parts, { labelOf, nounOf, topOf }) {
  const { ui } = ctx;
  const others = Object.keys(ctx.yi ? ctx.yi.full([key], v) : v).filter((k) => !parts.includes(k)), tally = (ks, n) => (ctx.yi && ctx.yi.count(ks.flatMap((k) => ctx.yi.under([key, k])), (m) => '改 ' + cnt(m))) || h('small', cnt(n));   // 国师动到这一目的，先记它动到几处
  const want = ui.sub.get(key), part = parts.includes(want) ? want : want === '#rest' || others.includes(want) ? '#rest' : parts[0] || '#rest';
  const go = (k) => { ui.sub.set(key, k); ui.rerender(); };
  // 小目写在版框外头的书耳上：眼下这一目是贴着版框的一只，别的只写名
  const ears = h('nav.ws-ears', { 'aria-label': '小目' }, parts.map((k) => h('button' + (k === part ? '.on' : ''), { type: 'button', 'aria-current': k === part ? 'true' : null, onclick: () => go(k) }, labelOf(k), tally([k], v[k].length))),
    others.length ? h('button' + (part === '#rest' ? '.on' : ''), { type: 'button', 'aria-current': part === '#rest' ? 'true' : null, onclick: () => go('#rest') }, '其余', tally(others, others.length)) : null);
  if (part === '#rest') {
    const last = parts[parts.length - 1], meta = others.filter(isMetaKey);
    return { ears, el: h('div.ws-pane.ws-scroll', { dataset: { sk: 'p:' + key + '#rest' } }, fieldGrid(ctx, [key], v, { keys: others.filter((k) => !isMetaKey(k)) }),
      metaFold(ctx, 'fold:' + key + '#rest', meta, fieldGrid(ctx, [key], v, { keys: meta }))),
      parts: last ? { prev: { title: labelOf(last), pick: () => go(last) } } : null };
  }
  return Object.assign(collectionView(ctx, { segs: [key, part], top: topOf(part), noun: nounOf(part) }), { ears });
}

// 大块文章：左一幅朱丝栏笺（随字数长），右一条旁注：做什么用、多少字、请国师拟或润色。
// from：这是同一段话存着的第二份，眼下与 from 那一份一字不差（model/doc.js 的 ECHO）——淡淡摆着，不叫作者写两遍，旁注指过去；要两样的，另写一份
function prosePane(ctx, key, value, from = '') {
  const origin = originId();
  const sc = ctx.doc.scenario;
  const label = '改' + pathLabel(sc, [key]);
  const count = h('small');
  const show = (t) => { const n = t.split('\n').filter((x) => x.trim()).length; count.textContent = cnt(t.replace(/\s/g, '').length) + ' 字' + (n > 1 ? ' · ' + cnt(n) + ' 段' : ''); };
  const ta = h('textarea', { value, readonly: from ? true : null, spellcheck: 'false', placeholder: '在这里写', dataset: { fk: key },
    oninput: () => { ctx.doc.set([key], ta.value, label, { coalesce: key, origin }); show(ta.value); } });
  show(value);
  const asks = ctx.say ? proseAsks(sc, [key], value) : [], yi = ctx.yi && ctx.yi.at([key]);
  const sheet = h('div.ws-prose' + (yi ? '.yi' : '') + (from ? '.dan' : ''), ta, yi ? ctx.yi.line(yi) : null,
    h('aside', count, from ? [h('p', '眼下与「' + topTitle(from) + '」一字不差，改了那边，这里跟着改。'),
      h('div', h('button.ws-pb.zhu', { type: 'button', onclick: () => ctx.navigate({ key: from }) }, '到「' + topTitle(from) + '」去改'),
        h('button.ws-pb', { type: 'button', title: '推演要读另一番话的，在这里写：两份不一样了，就各管各的', onclick: () => { ctx.ui.open.add('echo:' + key); ctx.focus?.(key); ctx.ui.rerender(); } }, '另写一份'))] : null,
      asks.length ? h('div', asks.map((a, i) => h('button.ws-pb' + (i ? '' : '.shi'), { type: 'button', title: a.text, onclick: () => ctx.say(a.text, { send: true, pin: a.pin }) }, a.id === 'draft' ? '请国师拟一篇' : a.label))) : null));
  return { el: h('div.ws-pane.ws-scroll', { dataset: { sk: 'p:' + key } }, yi ? ctx.yi.strike(sheet, yi) : sheet) };
}

export { entityNoun };
