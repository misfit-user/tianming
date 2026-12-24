// 剧本工坊 · 区划树：每个势力一棵树（divisions 或 children 两路都认），左树右详，中间的版心照树上露着的次序翻。
// 选中的是路径；增删挪都在原路径上做，写法不互转。
import { h, replaceChildren as put } from '../../core/dom.js';
import { adminTrees, bareRoots } from '../model/dialect.js';
import { newEntity, chapterById } from '../model/catalog.js';
import { valueName } from '../model/naming.js';
import { chapterAsks } from '../model/asks.js';
import { parse, format } from '../model/path.js';
import { rawEditor, entityForm } from './blocks.js';
import { entryHead, followSections, sectionsAt, freshEntry } from './collection.js';
import { guoshiMenu, menuButton } from './menu.js';
import { createSpine } from './spine.js';

const cnt = (n) => String(n);   // 工坊里的数是数据：一律阿拉伯数字，窄处也排得下

const KEY = 'adminHierarchy';
const isPlain = (v) => v != null && typeof v === 'object' && !Array.isArray(v);
const nameOf = (n) => (isPlain(n) ? String(n.name || n.title || n.id || '（无名）') : String(n));
const childKeyOf = (n) => (isPlain(n) ? (Array.isArray(n.divisions) ? 'divisions' : Array.isArray(n.children) ? 'children' : '') : '');

export function treeView(ctx) {
  const { doc, ui } = ctx;
  const detail = h('div.ws-detail');
  // 寻的框只起一回，打字时只换下面的树（拼音没定字时换掉框，字就断了）
  const search = h('input.ws-search', { placeholder: '寻区划', title: '按名、编号寻', value: ui.filter.get(KEY) || '', spellcheck: 'false', dataset: { fk: KEY + '#search' },
    oninput: () => { ui.filter.set(KEY, search.value); renderDir(); } });
  const count = h('div.ws-dir-count');
  // ↑↓ 一处处走；→ 展开、再按进到下辖，← 收起、再按回到上一级
  const listBox = h('div.ws-list.ws-scroll.ws-tree', { dataset: { sk: 'l:' + KEY }, onkeydown: (e) => {
    const row = /^Arrow/.test(e.key) ? e.target.closest('.ws-tnode') : null;
    if (!row) return;
    e.preventDefault();
    const path = row.dataset.path, segs = parse(path), depth = (segs.length - 4) / 2;
    const isOpen = row.dataset.kids === 'open';
    let to = null;
    if (e.key === 'ArrowDown' || (e.key === 'ArrowRight' && (isOpen || segs.length === 2))) to = row.nextElementSibling;
    else if (e.key === 'ArrowUp') to = row.previousElementSibling;
    else if (e.key === 'ArrowRight' || isOpen) {
      if (!row.dataset.kids) return;
      toggle(path, depth);
      listBox.querySelector('[data-path="' + CSS.escape(path) + '"]')?.focus();
      return;
    } else if (segs.length > 2) to = listBox.querySelector('[data-path="' + CSS.escape(format(segs.slice(0, -2))) + '"]');
    if (to && to.dataset.path) { ctx.focus(to.dataset.fk); select(to.dataset.path); }
  } });
  let follow = null;
  const near = { prev: '', next: '' };
  const spine = createSpine({ chapter: (chapterById(ui.chapter) || { short: '区划' }).short, book: doc.scenario.name, onTurn: (by) => turn(by) });
  // 名录里有、这里还没有树的几方：一方一方添，或一回起齐
  const bare = bareRoots(doc.scenario);
  function plant(roots) {
    ui.sel.set(KEY, KEY + '.' + roots[0].key);   // 先记下要看哪一棵，再写稿：写稿当即重画
    doc.transact(roots.length > 1 ? '给 ' + cnt(roots.length) + ' 方各起一棵区划树' : '起「' + roots[0].name + '」的区划树', (tx) => { for (const r of roots) tx.set([KEY, r.key], r.root); });
  }
  const more = bare.length && adminTrees(doc.scenario).length ? menuButton('＋ 一方', bare.map((r) => ({ label: r.name, onpick: () => plant([r]) })), { title: '给名录里还没有区划的势力起一棵树', cls: '.zhu' }) : null;
  const el = h('div.ws-coll', h('div.ws-dir', h('div.ws-dir-tools', search, more), count, listBox), spine.el, detail);

  // 国师要添、还没落的几处：排在上一级底下，代称 '+n'（agent/onpage.js）；看着其中一处时，上一级总展开着
  const { yi } = ctx, kin = new Map();
  const freshIn = (path, node) => { const ck = childKeyOf(node), list = yi && ck ? yi.adds(parse(path).concat(ck)) : []; for (const s of list) kin.set(s.id, { s, over: path }); return list; };
  const freshOf = (id) => (kin.get(id) || {}).s || null;
  if (yi) for (const t of adminTrees(doc.scenario)) { const walk = (n) => { freshIn(n.path, n.node); n.children.forEach(walk); }; freshIn(t.path, doc.get(t.path)); t.nodes.forEach(walk); }
  const expanded = (path, depth) => ui.open.has('t:' + path) || (!ui.open.has('t!' + path) && depth < 1) || (kin.get(ui.sel.get(KEY)) || {}).over === path;
  const toggle = (path, depth) => {
    if (expanded(path, depth)) { ui.open.delete('t:' + path); ui.open.add('t!' + path); } else { ui.open.add('t:' + path); ui.open.delete('t!' + path); }
    renderDir();
  };
  function current(trees) {
    const sel = ui.sel.get(KEY);
    if (typeof sel === 'string' && (freshOf(sel) || doc.has(sel))) return sel;
    const t = trees[0];
    return t ? (t.nodes[0] ? t.nodes[0].path : t.path) : null;
  }
  const select = (path) => { ui.sel.set(KEY, path); ui.stay = follow && follow.spot(); ui.rerender(); };
  // 翻到树上露着的上一处、下一处；正写着哪一格，翻过去还在那一格
  function turn(by) {
    const cur = current(adminTrees(doc.scenario)), to = by < 0 ? near.prev : near.next;
    if (!to) return;
    const on = document.activeElement, fk = (on && on.dataset && on.dataset.fk) || '';
    if (cur && fk.startsWith(cur + '.')) ctx.focus([to + fk.slice(cur.length), KEY + '#' + to]);
    else if (fk === KEY + '#' + cur) ctx.focus(KEY + '#' + to);
    select(to);
    requestAnimationFrame(() => document.querySelector('.ws-tnode.on')?.scrollIntoView({ block: 'nearest' }));
  }

  function renderDir() {
    const trees = adminTrees(doc.scenario);
    const q = (ui.filter.get(KEY) || '').trim().toLowerCase();
    const cur = current(trees);
    const rows = [];
    let total = 0;
    for (const t of trees) {
      rows.push(h('button.ws-tnode' + (cur === t.path ? '.on' : ''), { type: 'button', '--d': 0, dataset: { path: t.path, fk: KEY + '#' + t.path }, onclick: () => select(t.path) },
        h('u', '◆'), h('span', { style: { fontFamily: 'var(--f-title)', letterSpacing: '.16em' } }, t.factionName), h('small', cnt(countAll(t.nodes)) + ' 处'), markOf([KEY, t.key], doc.get(t.path), true)));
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
          if (!expanded(n.path, n.depth)) continue;
          walk(n.children, trail);
          rows.push(...freshIn(n.path, n.node).map((s) => freshRow(s, cur, n.depth + 2)));
        }
      };
      walk(t.nodes, []);
      if (!q) rows.push(...freshIn(t.path, doc.get(t.path)).map((s) => freshRow(s, cur, 1)));
    }
    put(count, h('span', '共 ' + cnt(trees.length) + ' 方 · ' + cnt(total) + ' 处'));
    const paths = rows.map((r) => r.dataset.path), at = paths.indexOf(cur), named = (p) => { const s = freshOf(p), n = s ? s.row.hunk.after : p && doc.get(p); return n ? '「' + (n.factionName && parse(p).length === 2 ? n.factionName : nameOf(n)) + '」' : ''; };
    near.prev = at > 0 ? paths[at - 1] : '';
    near.next = paths[at + 1] || '';
    spine.paint({ at: at + 1, of: rows.length, prev: near.prev && '上一处' + named(near.prev), next: near.next && '下一处' + named(near.next) });
    put(listBox, rows.length ? rows : q ? h('p.ws-hint', '没有合的区划') : null);
  }

  const levelOf = (node, segs) => {
    const raw = isPlain(node) ? String(node.level || node.type || '') : '';
    return valueName(doc.scenario, segs.concat('level'), raw) || raw;
  };

  // 国师动到这一处几样；下辖收着的，连下辖一并算
  function markOf(segs, node, open) {
    if (!yi) return null;
    const ck = childKeyOf(node), list = yi.under(segs);
    return yi.count(open && ck ? list.filter((s) => s.segs[segs.length] !== ck) : list);
  }
  const freshRow = (s, cur, depth) => yi.fade(h('button.ws-tnode.xin' + (cur === s.id ? '.on' : ''), { type: 'button', '--d': depth, dataset: { path: s.id, fk: KEY + '#' + s.id }, onclick: () => select(s.id) },
    h('u', '·'), h('span', nameOf(s.row.hunk.after)), h('small', levelOf(s.row.hunk.after, s.row.here.segs)), yi.count([s], () => '添')), s);

  function nodeRow(n, cur, depth, crumb) {
    const kids = n.children.length + freshIn(n.path, n.node).length, segs = parse(n.path), gone = yi && yi.at(segs);
    const open = expanded(n.path, n.depth);
    const arrow = kids ? h('u', { onclick: (e) => { e.stopPropagation(); toggle(n.path, n.depth); } }) : h('u', '·');
    const level = levelOf(n.node, segs);
    const row = h('button.ws-tnode' + (cur === n.path ? '.on' : ''), { type: 'button', '--d': depth, dataset: { path: n.path, fk: KEY + '#' + n.path, kids: kids && !crumb ? (open ? 'open' : 'shut') : '' }, onclick: () => select(n.path) },
      crumb ? h('u', '·') : arrow, h('span', crumb || nameOf(n.node)), h('small', [level, n.children.length ? cnt(n.children.length) + ' 下辖' : ''].filter(Boolean).join(' · ')),
      gone ? yi.count([gone], () => '删') : markOf(segs, n.node, open && !crumb));
    return gone ? yi.strike(row, gone) : row;
  }

  function renderDetail() {
    const trees = adminTrees(doc.scenario);
    const path = current(trees);
    if (!path) {
      const ask = ctx.say ? chapterAsks(doc.scenario, 'adminMap')[0] : null;
      detail.replaceChildren(h('div.ws-empty', h('b', '尚无区划'), h('small', !bare.length ? '区划按势力分树，得先有势力' : '区划按势力分树：先各起一棵空树，再一处处往下添' + (ask && ask.key === 'no-map' ? '。请国师铺图，州县随图立起' : '')),
        h('div.ws-pbs', bare.length ? h('button.ws-pb.zhu', { type: 'button', onclick: () => plant(bare) }, '＋ 给 ' + cnt(bare.length) + ' 方各起一树')
          : h('button.ws-pb.zhu', { type: 'button', onclick: () => ctx.navigate({ chapter: 'factionsSociety', key: 'factions' }) }, '先去立势力'),
        ask ? h('button.ws-pb.shi', { type: 'button', title: ask.text, onclick: () => ctx.say(ask.text, { send: true, pin: ask.pin }) }, '请国师' + ask.label) : null)));
      return;
    }
    const pending = freshOf(path);
    if (pending) {
      const over = kin.get(path).over, view = freshEntry(ctx, pending, { groupKey: 'adminDivision', facts: [nameOf(doc.get(over)) === '（无名）' ? String((doc.get(over) || {}).factionName || '') : nameOf(doc.get(over)), levelOf(pending.row.hunk.after, pending.row.here.segs)].filter(Boolean) });
      detail.replaceChildren(view.head, view.body);
      follow = view.follow;
      return;
    }
    const segs = parse(path);
    const node = doc.get(segs), gone = yi && yi.at(segs);
    const isRoot = segs.length === 2;
    const ck = childKeyOf(node);
    const parentSegs = isRoot ? null : segs.slice(0, -1);
    const idx = isRoot ? -1 : segs[segs.length - 1];
    const siblings = parentSegs ? doc.get(parentSegs) || [] : [];
    const raw = ui.raw.has(path);
    const title = isRoot ? String((node && node.factionName) || segs[1]) : nameOf(node);
    const shift = (to) => { doc.move(parentSegs, idx, to, '挪区划「' + title + '」'); select(format(parentSegs.concat(to))); };
    const drop = () => {
      doc.remove(segs, '删区划「' + title + '」');
      ui.sel.set(KEY, parentSegs.length > 2 ? format(parentSegs.slice(0, -1)) : format(segs.slice(0, 2)));
      ctx.notice('已删「' + title + '」', '', { back: true });
      ui.rerender();
    };
    const body = h('div.ws-dbody.ws-scroll', { dataset: { sk: 'd:' + path } });
    const plain = !raw && isPlain(node);
    const view = plain ? Object.assign({}, node) : null;
    if (view && ck) delete view[ck];
    if (gone) body.append(yi.line(gone));
    if (plain) body.append(...entityForm(ctx, segs, view, { groupKey: 'adminDivision', siblings }));
    else body.append(rawEditor(ctx, segs, node));
    const crumbs = [];
    for (let n = 4; n < segs.length; n += 2) crumbs.push(nameOf(doc.get(segs.slice(0, n))));
    const kids = ck ? node[ck].length : 0;
    const head = entryHead({ title,
      facts: [isRoot ? '这一方的疆土' : [String((doc.get(segs.slice(0, 2)) || {}).factionName || segs[1])].concat(crumbs).join(' › '), levelOf(node, segs), kids ? '下辖 ' + cnt(kids) + ' 处' : ''].filter(Boolean),
      sections: plain ? sectionsAt(ctx, segs, 'adminDivision', view) : [], onSection: (id) => follow.go(id),
      acts: [h('button.ws-pb', { type: 'button', title: '在这一处之下添一处', onclick: () => addChild(segs) }, '＋ 添下辖'),
        guoshiMenu(ctx, segs, { label: '行政区划 · ' + title }),
        menuButton('更多', [
          isRoot ? null : { label: '添同级', hint: '在它后面另起一处', onpick: () => addSibling(parentSegs, idx) },
          !isRoot && idx > 0 ? { label: '上移', hint: '同级里往前挪一位', onpick: () => shift(idx - 1) } : null,
          !isRoot && idx < siblings.length - 1 ? { label: '下移', hint: '同级里往后挪一位', onpick: () => shift(idx + 1) } : null,
          { label: raw ? '回到逐项编辑' : '看原文', hint: raw ? '' : '这一处的 JSON，可直接改', onpick: () => { if (raw) ui.raw.delete(path); else ui.raw.add(path); ui.rerender(); } },
          isRoot ? null : { label: '删去这一处', hint: '连同它的下辖；可撤销', danger: true, onpick: drop }].filter(Boolean), { title: '添同级、挪移、原文、删除' })] });
    if (gone) yi.strike(head, gone);
    detail.replaceChildren(head, body);
    follow = followSections(head, body, ui.stay);
    ui.stay = null;
  }

  function addChild(segs) {
    const node = doc.get(segs);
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
  return { el, turn, spined: true, light() { renderDir(); const name = detail.querySelector('.ws-dname > h3 > span'); const p = current(adminTrees(doc.scenario)); if (name && p && parse(p).length > 2) name.textContent = nameOf(doc.get(p)); },
    where: () => { const p = current(adminTrees(doc.scenario)); return { segs: p && !freshOf(p) ? parse(p) : [KEY], list: [KEY], index: null, fresh: freshOf(p) ? p : '' }; } };
}

function countAll(nodes) {
  let n = 0;
  for (const x of nodes) n += 1 + countAll(x.children);
  return n;
}
