// 剧本工坊 · 名录与详情：成列的条目（人物、势力、事件、变量……）左边一列名录，右边一条的全部字段。
// 区划另走 tree.js。
import { h } from '../../core/dom.js';
import { entityTitle, entitySub, entityNoun, newEntity, newId, groupFields, FIELD_GROUPS, pathLabel } from '../model/catalog.js';
import { fieldRow, addFieldControl, rawEditor, format, clone } from './fields.js';

const cnt = (n) => String(n);   // 工坊里的数是数据：一律阿拉伯数字，窄处也排得下

const PAGE = 300;
const isPlain = (v) => v != null && typeof v === 'object' && !Array.isArray(v);

// 名录前一点颜色：势力用自身的色，人物用所属势力的色
function dotColorOf(top, item, sc) {
  if (!isPlain(item)) return '';
  if (top === 'factions') return typeof item.color === 'string' ? item.color : '';
  if (top === 'characters' && item.faction && Array.isArray(sc.factions)) {
    const f = sc.factions.find((x) => x && (x.name === item.faction || x.id === item.faction));
    return f && typeof f.color === 'string' ? f.color : '';
  }
  return '';
}

function matches(item, i, top, q) {
  if (!q) return true;
  const hay = [entityTitle(top, item, i), entitySub(top, item), isPlain(item) ? item.id : '', isPlain(item) ? item.zi : ''].join(' ').toLowerCase();
  return hay.includes(q);
}

// ctx：{ doc, notice, focus(fk), ui:{ sel, filter, raw, shown, open } }
// segs：这一列在剧本里的路径；top：顶层键（决定称谓、分组）；groupKey：用哪套字段分组
export function collectionView(ctx, { segs, top, groupKey = top, noun = entityNoun(top) }) {
  const { doc, ui } = ctx;
  const key = format(segs);
  const el = h('div.ws-coll');
  const dir = h('div.ws-dir');
  const detail = h('div.ws-detail');
  el.append(dir, detail);
  let listBox = null;

  const list = () => (Array.isArray(doc.get(segs)) ? doc.get(segs) : []);
  const selected = () => {
    const n = list().length;
    const i = ui.sel.has(key) ? ui.sel.get(key) : 0;
    return n ? Math.max(0, Math.min(n - 1, i)) : -1;
  };
  const select = (i) => { ui.sel.set(key, i); ui.rerender(); };

  function renderDir() {
    const q = (ui.filter.get(key) || '').trim().toLowerCase();
    const items = list();
    const sc = doc.scenario;
    const hits = [];
    items.forEach((it, i) => { if (matches(it, i, top, q)) hits.push(i); });
    const limit = ui.shown.get(key) || PAGE;
    const cur = selected();
    const rows = hits.slice(0, limit).map((i) => {
      const it = items[i];
      const color = dotColorOf(top, it, sc);
      const dead = top === 'characters' && isPlain(it) && it.alive === false;
      return h('button.ws-row' + (i === cur ? '.on' : '') + (dead ? '.dead' : ''), { type: 'button', dataset: { i: String(i) }, onclick: () => select(i) },
        h('i' + (color ? '' : '.none'), { style: color ? { background: color } : null }),
        h('b', entityTitle(top, it, i)), h('small', entitySub(top, it) || (isPlain(it) && it.id ? String(it.id) : ' ')));
    });
    const more = hits.length > limit ? h('button.ws-pb.ws-more', { type: 'button', onclick: () => { ui.shown.set(key, limit + PAGE); renderDir(); } }, '再显 ' + cnt(Math.min(PAGE, hits.length - limit)) + ' 条') : null;
    const search = h('input.ws-search', { placeholder: '寻' + noun + '：名、号、id', value: ui.filter.get(key) || '', spellcheck: 'false', dataset: { fk: key + '#search' },
      oninput: () => { ui.filter.set(key, search.value); renderDir(); } });
    const add = h('button.ws-pb.zhu', { type: 'button', title: '在名录末尾添一' + noun, onclick: addOne }, '＋ 添' + noun);
    const scrollTop = listBox ? listBox.scrollTop : 0;
    listBox = h('div.ws-list.ws-scroll', { dataset: { sk: 'l:' + key } }, rows, more);
    dir.replaceChildren(h('div.ws-dir-tools', search, add),
      h('div.ws-dir-count', q ? '寻得 ' + cnt(hits.length) + ' / ' + cnt(items.length) : '共 ' + cnt(items.length) + ' ' + (noun === '人物' ? '人' : '条')),
      listBox);
    listBox.scrollTop = scrollTop;
  }

  function addOne() {
    const items = list();
    const item = newEntity(top, items, doc.scenario);
    doc.insert(segs, items.length, item, '添' + noun + '「' + entityTitle(top, item, items.length) + '」');
    ui.filter.set(key, '');
    ui.sel.set(key, items.length);
    ctx.focus(format(segs.concat(items.length, 'name')));
    ui.rerender();
    ctx.scrollListTo = items.length;
  }

  function copyOne(i) {
    const items = list();
    const src = items[i];
    const item = clone(src);
    if (isPlain(item)) {
      if (typeof item.id === 'string') {
        const m = item.id.match(/^([A-Za-z]+_)/);
        item.id = newId(m ? m[1] : 'ws_', new Set(items.map((x) => x && x.id)));
      }
      if (typeof item.name === 'string') item.name += '（副本）';
    }
    doc.insert(segs, i + 1, item, '复制' + noun + '「' + entityTitle(top, src, i) + '」');
    ui.sel.set(key, i + 1);
    ui.rerender();
  }

  function removeOne(i) {
    const title = entityTitle(top, list()[i], i);
    doc.remove(segs.concat(i), '删' + noun + '「' + title + '」');
    ctx.notice('已删' + noun + '「' + title + '」——Ctrl+Z 可撤销');
  }

  function renderDetail() {
    const items = list();
    const i = selected();
    if (i < 0) {
      detail.replaceChildren(h('div.ws-empty', h('b', '尚无' + noun), h('small', '点左上「添' + noun + '」起一条，或请国师代拟。')));
      return;
    }
    const item = items[i];
    const p = segs.concat(i);
    const raw = ui.raw.has(format(p));
    const head = h('div.ws-dhead',
      h('h3', entityTitle(top, item, i)),
      isPlain(item) && item.id ? h('code', String(item.id)) : null,
      h('span.ws-spacer'),
      h('span.ws-pbs',
        h('button.ws-pb.bare', { type: 'button', title: '上移', disabled: i === 0, onclick: () => { doc.move(segs, i, i - 1, '挪' + noun + '「' + entityTitle(top, item, i) + '」'); ui.sel.set(key, i - 1); ui.rerender(); } }, '上移'),
        h('button.ws-pb.bare', { type: 'button', title: '下移', disabled: i >= items.length - 1, onclick: () => { doc.move(segs, i, i + 1, '挪' + noun + '「' + entityTitle(top, item, i) + '」'); ui.sel.set(key, i + 1); ui.rerender(); } }, '下移'),
        h('button.ws-pb', { type: 'button', onclick: () => copyOne(i) }, '复制'),
        h('button.ws-pb', { type: 'button', title: raw ? '回到逐项编辑' : '看这一条的原文（JSON）', onclick: () => { if (raw) ui.raw.delete(format(p)); else ui.raw.add(format(p)); ui.rerender(); } }, raw ? '逐项' : '原文'),
        ctx.ask ? h('button.ws-pb', { type: 'button', title: '把这一条交国师参详', onclick: () => ctx.ask({ path: format(p), label: pathLabel(doc.scenario, p) }) }, '问国师') : null,
        h('button.ws-pb.zhu', { type: 'button', onclick: () => removeOne(i) }, '删除')));
    const body = h('div.ws-dbody.ws-scroll', { dataset: { sk: 'd:' + format(p) } });
    if (raw || !isPlain(item)) body.append(rawEditor(ctx, p, item));
    else body.append(...entityForm(ctx, p, item, { groupKey, siblings: items }));
    detail.replaceChildren(head, body);
  }

  function render() {
    renderDir();
    renderDetail();
    if (ctx.scrollListTo != null) {
      const row = listBox && listBox.querySelector('[data-i="' + ctx.scrollListTo + '"]');
      if (row) row.scrollIntoView({ block: 'nearest' });
      ctx.scrollListTo = null;
    }
  }
  render();

  // 字段里打字时（工作本已改、编辑器自己不重画）：名录与题头跟上
  function light() {
    renderDir();
    const i = selected();
    const h3 = detail.querySelector('.ws-dhead > h3');
    if (h3 && i >= 0) h3.textContent = entityTitle(top, list()[i], i);
  }
  // 眼下选中的那一条（国师席据此知道你在看哪一处）
  const where = () => { const i = selected(); return { segs: i < 0 ? segs : segs.concat(i), list: segs, index: i < 0 ? null : i }; };
  return { el, light, where };
}

// 一条的全部字段：有分组的按组列（身份与生平、家族与血亲……），没有的平铺；编号与注记折在末尾；末尾添字段
export function entityForm(ctx, segs, item, { groupKey = '', siblings = [] } = {}) {
  const ctxF = Object.assign({}, ctx, { depth: 0 });
  const groups = groupFields(FIELD_GROUPS[groupKey] ? groupKey : '', item);
  const out = groups.map((g) => {
    const rows = g.fields.map((k) => fieldRow(ctxF, segs.concat(k), k, item[k]));
    if (g.fold) return foldGroup(ctx, 'fold:' + format(segs), g.title, rows, '别处凭编号认它；下划线起头的是程序自记的。一般不用动');
    return g.title ? h('section.ws-grp', h('h4', g.title, h('small', cnt(g.fields.length) + ' 项')), rows) : h('section.ws-grp', rows);
  });
  const suggest = new Set();
  for (const g of FIELD_GROUPS[groupKey] || []) g.fields.forEach((f) => suggest.add(f));
  const sample = {};
  for (const s of siblings.slice(0, 60)) if (isPlain(s)) for (const k of Object.keys(s)) { suggest.add(k); if (!(k in sample)) sample[k] = s[k]; }
  out.push(addFieldControl(ctxF, segs, item, { suggest: [...suggest], sample }));
  return out;
}

// 折起的一组（编号与注记）：点开才见，开合记在 ui.open
export function foldGroup(ctx, key, title, rows, note = '') {
  const open = ctx.ui && ctx.ui.open;
  const det = h('details.ws-grp.fold', { open: open && open.has(key) ? true : null },
    h('summary', h('b', title), h('small', cnt(rows.length) + ' 项' + (note ? ' · ' + note : ''))), rows);
  det.addEventListener('toggle', () => { if (!open) return; if (det.open) open.add(key); else open.delete(key); });
  return det;
}
