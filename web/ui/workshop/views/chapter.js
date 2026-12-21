// 剧本工坊 · 一章：章头、章内目（这一章的顶层键），以及当前一项的编辑处。
// 编辑处按值的形分派：成列的条目走名录与详情，区划走树，长文走笺，配置走账册，太大的给摘要与原文。
import { h } from '../../core/dom.js';
import { chapterById, chapterKeys, topTitle, topNote, contextOf, entityNoun, surfaceOf, blankValue, shapeOf, pathLabel, isMetaKey, META_TITLE, fieldLabel, bigLayout } from '../model/catalog.js';
import { blankMap } from '../atlas/sketch.js';
import { describe, variableKindLabel } from '../model/dialect.js';
import { FIELD_SURFACES } from '../../adapter/workshop-fields.js';
import { fieldRow, rawEditor, addFieldControl, sizeOf, BIG_CHARS, chipsEditor, originId } from './fields.js';
import { collectionView, foldGroup } from './collection.js';
import { treeView } from './tree.js';

const cnt = (n) => String(n);   // 工坊里的数是数据：一律阿拉伯数字，窄处也排得下

// 这些顶层的字是大块文章，给整幅笺
const PROSE_KEYS = new Set(['background', 'overview', 'opening', 'openingText', 'globalRules', 'customPrompt', 'refText', 'masterScript',
  'scnStyleRule', 'refFilesContent', 'winCond', 'loseCond']);
const isPlain = (v) => v != null && typeof v === 'object' && !Array.isArray(v);

// 一个顶层键的条数（章内目、章签上的小字）
export function countOf(sc, key) {
  const v = sc[key];
  if (Array.isArray(v)) return v.length;
  if (key === 'variables' && isPlain(v)) return Object.values(v).reduce((n, x) => n + (Array.isArray(x) ? x.length : 0), 0);
  if (key === 'timeline' && isPlain(v)) return Object.values(v).reduce((n, x) => n + (Array.isArray(x) ? x.length : 0), 0);
  return null;
}

// 章的规格完整度：运行时要读的字段，这份剧本备了几项
export function chapterFill(sc, chapterId) {
  const req = FIELD_SURFACES.filter((s) => s.moduleId === chapterId && s.required);
  const have = req.filter((s) => sc[s.field] !== undefined && sc[s.field] !== null && sc[s.field] !== '');
  return { have: have.length, total: req.length, missing: req.filter((s) => !have.includes(s)).map((s) => s.field) };
}

// 一章里的顶层键分两类：零碎的（数、是否、短文）并成一页「要目」；成列、成套、长文的各占一目
const BRIEF = '#brief', MISSING = '#missing';
const isBrief = (k, v) => v === null || typeof v === 'number' || typeof v === 'boolean' || (typeof v === 'string' && !PROSE_KEYS.has(k) && v.length <= 400);

export function chapterView(ctx, chapterId) {
  const { doc, ui } = ctx;
  const sc = doc.scenario;
  const ch = chapterById(chapterId);
  const { present, missing } = chapterKeys(sc, chapterId);
  const brief = present.filter((k) => isBrief(k, sc[k]));
  const own = present.filter((k) => !brief.includes(k));
  const order = (brief.length ? [BRIEF] : []).concat(own, missing.length ? [MISSING] : []);
  let key = ui.key.get(chapterId);
  if (key && !order.includes(key)) key = brief.includes(key) ? BRIEF : missing.includes(key) ? MISSING : null;
  if (!key) key = order[0] || null;

  const fill = chapterFill(sc, chapterId);
  const head = h('header.ws-head', h('h2', ch.short), h('p', ch.note), h('span.ws-spacer'),
    fill.total ? h('div.ws-fill', { title: fill.missing.length ? '运行时要读、这份剧本尚缺：' + fill.missing.map(topTitle).join('、') : '运行时要读的字段都在' },
      '运行所需', h('i', h('u', { style: { width: Math.round((fill.have / fill.total) * 100) + '%' } })), cnt(fill.have) + ' / ' + cnt(fill.total)) : null);

  const tabs = h('nav.ws-tabs', { role: 'tablist' });
  const tab = (k, label, n, extra = '') => h('button.ws-tab' + extra + (k === key ? '.on' : ''), { type: 'button', role: 'tab', title: k.startsWith('#') ? null : (topNote(k) ? topNote(k) + '（' + k + '）' : k), onclick: () => go(k) },
    extra === '.miss' ? h('span', label) : label, n != null ? h('small', cnt(n)) : null);
  if (brief.length) tabs.append(tab(BRIEF, '要目', brief.length));
  for (const k of own) tabs.append(tab(k, topTitle(k), countOf(sc, k)));
  if (missing.length) tabs.append(tab(MISSING, '尚缺', missing.length, '.miss'));
  function go(k) { ui.key.set(chapterId, k); ui.rerender(); }

  const page = h('div.ws-page');
  let light = null, where = () => ({ segs: null });
  if (!key) page.append(h('div.ws-empty', h('b', '这一章空着'), h('small', '这份剧本没有属于这一章的字段。')));
  else if (key === BRIEF) page.append(briefPane(ctx, chapterId, brief));
  else if (key === MISSING) page.append(missingPane(ctx, chapterId, missing));
  else if (!(key in sc)) page.append(missingPane(ctx, chapterId, [key]));
  else {
    const pane = keyPane(ctx, key);
    page.append(pane.el);
    light = pane.light || null;
    where = pane.where || (() => ({ segs: [key] }));
  }
  const el = h('div.ws-chapter', { style: { display: 'flex', flexDirection: 'column', minHeight: 0, flex: 1 } }, head, tabs, page);
  return { el, light, where };
}

// 要目：这一章零碎的字段一页列完（名目用顶层的中文名，用途写在下面）；编号与注记折在末尾
function briefPane(ctx, chapterId, keys) {
  const sc = ctx.doc.scenario;
  const base = Object.assign({}, ctx, { top: '', context: null, depth: 0 });
  const row = (k) => fieldRow(base, [k], k, sc[k], { label: topTitle(k), note: topNote(k) });
  const meta = keys.filter(isMetaKey);
  return h('div.ws-pane.ws-scroll', { dataset: { sk: 'p:' + chapterId + '#brief' } },
    keys.filter((k) => !isMetaKey(k)).map(row),
    meta.length ? foldGroup(ctx, 'fold:' + chapterId + '#brief', META_TITLE, meta.map(row), '剧本的编号与编者注记。一般不用动') : null);
}

// 尚缺：运行时会读、这份剧本没有的字段，一条一条可补。
// 两份地图都没有州县时，「地图配置」补的是一张舆图认得的白纸，补上就摊开舆图、在图上绘地
function missingPane(ctx, chapterId, keys) {
  const sc = ctx.doc.scenario;
  const atlasStart = (k) => k === 'map' && ctx.atlas && !(isPlain(sc.mapData) && Array.isArray(sc.mapData.regions));
  const rows = keys.map((k) => {
    const s = surfaceOf(k);
    const atlas = atlasStart(k);
    const value = atlas ? blankMap() : blankValue(k);
    return h('div.ws-f', h('label', topTitle(k), h('code', k)),
      h('div.ws-v', h('p.ws-hint', { style: { margin: '.25rem 0 0', fontSize: 'var(--fs-2)', lineHeight: 1.8 } }, topNote(k) || '这份剧本没有这一项。', s && s.panel ? '（运行时：' + s.panel + '）' : '',
        atlas ? '补上就摊开舆图：在图上铺起始图，或一块一块绘地。' : '')),
      // 先记下要开的页，再写稿：写稿当即重画这一章
      h('button.ws-pb.zhu', { type: 'button', style: { alignSelf: 'center' }, onclick: () => { ctx.ui.key.set(chapterId, isBrief(k, value) ? BRIEF : k); ctx.doc.set([k], value, atlas ? '铺开舆图' : '补上「' + topTitle(k) + '」'); } }, atlas ? '铺开舆图' : '补上'));
  });
  return h('div.ws-pane.ws-scroll', { dataset: { sk: 'p:' + chapterId + '#missing' } },
    h('p.ws-keynote', '运行时会读、这份剧本没有的字段。缺着不一定出错（多有缺省），补上后照它的形给一个空值，再填。'), rows);
}

function keyNote(key) {
  const note = topNote(key);
  return h('p.ws-keynote', note || '', h('code', key));
}

// 一个顶层键的编辑处
export function keyPane(ctx, key) {
  const { doc, ui } = ctx;
  const sc = doc.scenario;
  const v = sc[key];
  const shape = shapeOf(v);
  const dialect = describe(sc);
  const base = Object.assign({}, ctx, { top: key, context: contextOf(key), depth: 0 });

  if (key === 'adminHierarchy' && isPlain(v)) return treeView(base);

  // 有州县可画的地图：整幅摊开（舆图引擎头一回用到才载）。两份地图都有州县时，后一份在舆图里一并改
  if ((key === 'map' || key === 'mapData') && ctx.atlas && isPlain(v) && Array.isArray(v.regions)) {
    const slot = h('div.ws-atlas-slot');
    ctx.atlas.mount(slot, key, ctx);
    return { el: slot, light: (e) => ctx.atlas.light(e), where: () => ctx.atlas.where() || { segs: [key] } };
  }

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
    return { el: h('div.ws-pane.ws-scroll', { dataset: { sk: 'p:' + key } }, keyNote(key), chipsEditor(base, [key], v, key)) };
  }
  if (shape === 'map') {
    const lay = sizeOf(v) > BIG_CHARS ? bigLayout(v) : { mode: 'rows', parts: [] };
    // 太大的一块（兵事的部队动辄几百支）：成列的条目各开一目，同人物库一样有名录；其余字段归「其余」逐项铺开
    if (lay.mode === 'parts') {
      const named = (k) => { const l = fieldLabel(k, base.context); return l && l !== k ? l : ''; };
      const parts = lay.parts.slice().sort((a, b) => v[b].length - v[a].length);   // 条目最多的那一目是这块的正文：排头，开卷先见
      return partsPane(base, key, v, parts, { labelOf: (k) => named(k) || k, nounOf: (k) => named(k) || '条目', topOf: (k) => k });
    }
    if (lay.mode === 'raw') {
      const kb = Math.round(sizeOf(v) / 1024);
      const wrap = h('div.ws-pane.ws-scroll', { dataset: { sk: 'p:' + key } }, keyNote(key),
        h('div.ws-big', h('b', '字段'), h('span', cnt(Object.keys(v).length) + ' 个：' + Object.keys(v).slice(0, 12).join('、') + (Object.keys(v).length > 12 ? '……' : '')),
          h('b', '大小'), h('span', '约 ' + cnt(kb) + ' KB')),
        h('div', { dataset: { slot: 'raw' } }, h('button.ws-pb', { type: 'button', onclick: (e) => e.target.closest('[data-slot]').replaceChildren(rawEditor(base, [key], v, { readonly: kb > 1024 })) }, kb > 1024 ? '看原文（只读）' : '看或改原文')));
      return { el: wrap };
    }
    const rows = Object.keys(v).map((k) => fieldRow(base, [key, k], k, v[k]));
    return { el: h('div.ws-pane.ws-scroll', { dataset: { sk: 'p:' + key } }, keyNote(key), rows, addFieldControl(base, [key], v)) };
  }
  if (shape === 'text' && (PROSE_KEYS.has(key) || v.length > 120 || v.includes('\n'))) return prosePane(base, key, v);
  return { el: h('div.ws-pane.ws-scroll', { dataset: { sk: 'p:' + key } }, keyNote(key), fieldRow(base, [key], key, v, { removable: true, note: '' })) };
}

// 再分小目：几列条目各是一目（名录＋详情），不是列的字段归「其余」。labelOf 目名、nounOf 条目称谓、topOf 按哪种条目称呼与分组
function partsPane(ctx, key, v, parts, { labelOf, nounOf, topOf }) {
  const { ui } = ctx;
  const others = Object.keys(v).filter((k) => !parts.includes(k));
  let part = ui.sub.get(key);
  if (!parts.includes(part) && part !== '#rest') part = parts[0] || '#rest';
  const go = (k) => { ui.sub.set(key, k); ui.rerender(); };
  const sub = h('nav.ws-tabs.sub', parts.map((k) => h('button.ws-tab' + (k === part ? '.on' : ''), { type: 'button', onclick: () => go(k) }, labelOf(k), h('small', cnt(v[k].length)))),
    others.length ? h('button.ws-tab' + (part === '#rest' ? '.on' : ''), { type: 'button', onclick: () => go('#rest') }, '其余', h('small', cnt(others.length))) : null);
  if (part === '#rest') {
    return { el: h('div.ws-page', sub, h('div.ws-pane.ws-scroll', { dataset: { sk: 'p:' + key + '#rest' } }, others.map((k) => fieldRow(ctx, [key, k], k, v[k])))) };
  }
  const coll = collectionView(ctx, { segs: [key, part], top: topOf(part), noun: nounOf(part) });
  return { el: h('div.ws-page', sub, coll.el), light: coll.light, where: coll.where };
}

// 大块文章：整幅朱丝栏笺，字数随写随数
function prosePane(ctx, key, value) {
  const origin = originId();
  const label = '改 ' + pathLabel(ctx.doc.scenario, [key]);
  const count = h('small');
  const show = (t) => { count.textContent = cnt(t.length) + ' 字' + (t.split('\n').length > 1 ? ' · ' + cnt(t.split('\n').length) + ' 段' : ''); };
  const ta = h('textarea', { value, spellcheck: 'false', dataset: { fk: key },
    oninput: () => { ctx.doc.set([key], ta.value, label, { coalesce: key, origin }); show(ta.value); } });
  show(value);
  return { el: h('div.ws-pane', { style: { display: 'flex', flexDirection: 'column' } }, keyNote(key), h('div.ws-prose', { style: { flex: 1, minHeight: 0 } }, ta, count)) };
}

export { entityNoun };
