// 剧本工坊 · 区划树：每个势力一棵树（divisions 或 children 两路都认），左树右详。
// 选中的是路径；增删挪都在原路径上做，写法不互转。
import { h } from '../../core/dom.js';
import { adminTrees } from '../model/dialect.js';
import { newEntity } from '../model/catalog.js';
import { valueName } from '../model/naming.js';
import { parse, format } from '../model/path.js';
import { rawEditor } from './fields.js';
import { entityForm } from './collection.js';
import { guoshiMenu } from './menu.js';

const cnt = (n) => String(n);   // 工坊里的数是数据：一律阿拉伯数字，窄处也排得下

const KEY = 'adminHierarchy';
const isPlain = (v) => v != null && typeof v === 'object' && !Array.isArray(v);
const nameOf = (n) => (isPlain(n) ? String(n.name || n.title || n.id || '（无名）') : String(n));
const childKeyOf = (n) => (isPlain(n) ? (Array.isArray(n.divisions) ? 'divisions' : Array.isArray(n.children) ? 'children' : '') : '');

export function treeView(ctx) {
  const { doc, ui } = ctx;
  const el = h('div.ws-coll');
  const dir = h('div.ws-dir');
  const detail = h('div.ws-detail');
  el.append(dir, detail);
  let listBox = null;

  const expanded = (path, depth) => ui.open.has('t:' + path) || (!ui.open.has('t!' + path) && depth < 1);
  const toggle = (path, depth) => {
    if (expanded(path, depth)) { ui.open.delete('t:' + path); ui.open.add('t!' + path); } else { ui.open.add('t:' + path); ui.open.delete('t!' + path); }
    renderDir();
  };
  function current(trees) {
    const sel = ui.sel.get(KEY);
    if (typeof sel === 'string' && doc.has(sel)) return sel;
    const t = trees[0];
    return t ? (t.nodes[0] ? t.nodes[0].path : t.path) : null;
  }
  const select = (path) => { ui.sel.set(KEY, path); ui.rerender(); };

  function renderDir() {
    const trees = adminTrees(doc.scenario);
    const q = (ui.filter.get(KEY) || '').trim().toLowerCase();
    const cur = current(trees);
    const rows = [];
    let total = 0;
    for (const t of trees) {
      rows.push(h('button.ws-tnode' + (cur === t.path ? '.on' : ''), { type: 'button', style: { '--d': 0 }, onclick: () => select(t.path) },
        h('u', '◆'), h('span', { style: { fontFamily: 'var(--f-title)', letterSpacing: '.16em' } }, t.factionName), h('small', cnt(countAll(t.nodes)) + ' 处')));
      const walk = (nodes, trail) => {
        for (const n of nodes) {
          total++;
          const name = nameOf(n.node);
          if (q) {
            const hit = (name + ' ' + (isPlain(n.node) ? n.node.id || '' : '')).toLowerCase().includes(q);
            if (hit) rows.push(nodeRow(n, cur, 1, trail.concat(name).join(' › ')));
            walk(n.children, trail.concat(name));
            continue;
          }
          rows.push(nodeRow(n, cur, n.depth + 1, ''));
          if (n.children.length && expanded(n.path, n.depth)) walk(n.children, trail);
        }
      };
      walk(t.nodes, []);
    }
    const search = h('input.ws-search', { placeholder: '寻区划：名、id', value: ui.filter.get(KEY) || '', spellcheck: 'false', dataset: { fk: KEY + '#search' },
      oninput: () => { ui.filter.set(KEY, search.value); renderDir(); } });
    const scrollTop = listBox ? listBox.scrollTop : 0;
    listBox = h('div.ws-list.ws-scroll.ws-tree', { dataset: { sk: 'l:' + KEY } }, rows);
    dir.replaceChildren(h('div.ws-dir-tools', search), h('div.ws-dir-count', '共 ' + cnt(trees.length) + ' 方 · ' + cnt(total) + ' 处区划'), listBox);
    listBox.scrollTop = scrollTop;
  }

  function nodeRow(n, cur, depth, crumb) {
    const kids = n.children.length;
    const open = expanded(n.path, n.depth);
    const arrow = kids ? h('u', { onclick: (e) => { e.stopPropagation(); toggle(n.path, n.depth); } }, open ? '▾' : '▸') : h('u', '·');
    const raw = isPlain(n.node) ? String(n.node.level || n.node.type || '') : '';
    const level = valueName(doc.scenario, parse(n.path).concat('level'), raw) || raw;
    return h('button.ws-tnode' + (cur === n.path ? '.on' : ''), { type: 'button', style: { '--d': depth }, dataset: { path: n.path }, onclick: () => select(n.path) },
      crumb ? h('u', '·') : arrow, h('span', crumb || nameOf(n.node)), h('small', [level, kids ? cnt(kids) + ' 下辖' : ''].filter(Boolean).join(' · ')));
  }

  function renderDetail() {
    const trees = adminTrees(doc.scenario);
    const path = current(trees);
    if (!path) {
      detail.replaceChildren(h('div.ws-empty', h('b', '尚无区划'), h('small', '行政区划按势力分树。可从原文起一份，或请国师代拟。'),
        h('button.ws-pb.zhu', { type: 'button', onclick: () => ctx.openRaw?.(KEY) }, '看原文')));
      return;
    }
    const segs = parse(path);
    const node = doc.get(segs);
    const isRoot = segs.length === 2;
    const ck = childKeyOf(node);
    const parentSegs = isRoot ? null : segs.slice(0, -1);
    const idx = isRoot ? -1 : segs[segs.length - 1];
    const siblings = parentSegs ? doc.get(parentSegs) || [] : [];
    const raw = ui.raw.has(path);
    const title = isRoot ? String((node && node.factionName) || segs[1]) : nameOf(node);
    const head = h('div.ws-dhead', h('h3', title), isPlain(node) && node.id ? h('code', String(node.id)) : h('code', isRoot ? segs[1] : ''), h('span.ws-spacer'),
      h('span.ws-pbs',
        h('button.ws-pb', { type: 'button', title: '在这一处之下添一处', onclick: () => addChild(segs, node) }, '添下辖'),
        isRoot ? null : h('button.ws-pb', { type: 'button', onclick: () => addSibling(parentSegs, idx) }, '添同级'),
        isRoot ? null : h('button.ws-pb.bare', { type: 'button', disabled: idx === 0, onclick: () => { doc.move(parentSegs, idx, idx - 1, '挪区划「' + title + '」'); select(format(parentSegs.concat(idx - 1))); } }, '上移'),
        isRoot ? null : h('button.ws-pb.bare', { type: 'button', disabled: idx >= siblings.length - 1, onclick: () => { doc.move(parentSegs, idx, idx + 1, '挪区划「' + title + '」'); select(format(parentSegs.concat(idx + 1))); } }, '下移'),
        h('button.ws-pb', { type: 'button', onclick: () => { if (raw) ui.raw.delete(path); else ui.raw.add(path); ui.rerender(); } }, raw ? '逐项' : '原文'),
        guoshiMenu(ctx, segs, { label: '行政区划 · ' + title }),
        isRoot ? null : h('button.ws-pb.zhu', { type: 'button', onclick: () => { doc.remove(segs, '删区划「' + title + '」'); ui.sel.set(KEY, parentSegs.length > 2 ? format(parentSegs.slice(0, -1)) : format(segs.slice(0, 2))); ctx.notice('已删区划「' + title + '」——Ctrl+Z 可撤销'); } }, '删除')));
    const body = h('div.ws-dbody.ws-scroll', { dataset: { sk: 'd:' + path } });
    if (raw || !isPlain(node)) body.append(rawEditor(ctx, segs, node));
    else {
      const view = Object.assign({}, node);
      if (ck) delete view[ck];
      body.append(...entityForm(ctx, segs, view, { groupKey: 'adminDivision', siblings }));
      if (ck) body.append(h('p.ws-hint', '下辖 ' + cnt(node[ck].length) + ' 处，在左侧树里点开编辑。'));
    }
    detail.replaceChildren(head, body);
  }

  function addChild(segs, node) {
    const ck = childKeyOf(node) || (segs.length === 2 ? 'divisions' : 'children');
    const list = Array.isArray(node && node[ck]) ? node[ck] : [];
    const item = newEntity(KEY, list.length ? list : [], doc.scenario);
    item.name = '新区划';
    const at = list.length;
    doc.transact('在「' + nameOf(node) + '」下添区划', (tx) => {
      if (!Array.isArray(node[ck])) tx.set(segs.concat(ck), [item]);
      else tx.insert(segs.concat(ck), at, item);
    });
    ui.open.add('t:' + format(segs));
    ui.open.delete('t!' + format(segs));
    ui.sel.set(KEY, format(segs.concat(ck, at)));
    ctx.focus(format(segs.concat(ck, at, 'name')));
    ui.rerender();
  }

  function addSibling(parentSegs, idx) {
    const list = doc.get(parentSegs) || [];
    const item = newEntity(KEY, list, doc.scenario);
    item.name = '新区划';
    for (const k of ['children', 'divisions']) if (Array.isArray(item[k])) item[k] = [];
    doc.insert(parentSegs, idx + 1, item, '添区划');
    ui.sel.set(KEY, format(parentSegs.concat(idx + 1)));
    ctx.focus(format(parentSegs.concat(idx + 1, 'name')));
    ui.rerender();
  }

  renderDir();
  renderDetail();
  return { el, light() { renderDir(); const h3 = detail.querySelector('.ws-dhead > h3'); const p = current(adminTrees(doc.scenario)); if (h3 && p && parse(p).length > 2) h3.textContent = nameOf(doc.get(p)); },
    where: () => { const p = current(adminTrees(doc.scenario)); return { segs: p ? parse(p) : [KEY], list: [KEY], index: null }; } };
}

function countAll(nodes) {
  let n = 0;
  for (const x of nodes) n += 1 + countAll(x.children);
  return n;
}
