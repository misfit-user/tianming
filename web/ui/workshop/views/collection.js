// 剧本工坊 · 名录与详情：成列的条目（人物、势力、事件、变量……）左边一列名录，右边一条的案头：
// 题头（像、名、要紧的几样）、章节的小目、全部字段；中间隔着版心，鱼尾翻上一条、下一条。区划另走 tree.js，题头与小目同一副。
import { h, replaceChildren as put } from '../../core/dom.js';
import { entityTitle, entitySub, entityNoun, newEntity, newId, chapterById } from '../model/catalog.js';
import { valueName } from '../model/naming.js';
import { factsOf } from '../model/digest.js';
import { emptyAsk } from '../model/asks.js';
import { rawEditor, format, clone } from './fields.js';
import { entityForm, sectionsOf } from './blocks.js';
import { badge, colorOf } from './face.js';
import { colorSlip } from './palette.js';
import { guoshiMenu, menuButton } from './menu.js';
import { slip } from './slip.js';
import { roster } from './roster.js';
import { lots, ROW } from './choice.js';
import { createSpine } from './spine.js';

const cnt = (n) => String(n);   // 工坊里的数是数据：一律阿拉伯数字，窄处也排得下

const PAGE = 300;
const isPlain = (v) => v != null && typeof v === 'object' && !Array.isArray(v);

// 名录可照哪一样分拣（条目多、那一样又不止一种时才给）
const FACET = { characters: 'faction', factions: 'type', events: 'type', items: 'type', parties: 'faction', classes: 'faction', initialTroops: 'faction', relations: 'type',
  factionRelations: 'type', cities: 'faction', families: 'tier', rigidHistoryEvents: 'type', openingLetters: 'type', culturalWorks: 'type', externalForces: 'type' };
const FACET_FROM = 12, FACET_KINDS = 60;

function matches(item, i, top, q, sc) {
  if (!q) return true;
  const hay = [entityTitle(top, item, i, sc), entitySub(top, item, sc), isPlain(item) ? item.id : '', isPlain(item) ? item.zi : ''].join(' ').toLowerCase();
  return hay.includes(q);
}

// 排不下时先压长的，短的（方、党、年岁）不动
const factSpans = (facts) => facts.map((f) => h('span' + (f.length <= 8 ? '.keep' : ''), f));

// 题头：像、名与印、要紧的几样，右端几枚钮，下面是章节的小目。sections：[{ id, title }]
export function entryHead({ pic = null, title, tags = [], facts = [], acts, sections = [], onSection }) {
  return h('header.ws-dhead' + (pic ? '.pic' : ''), pic,
    h('div.ws-dname', h('h3', h('span', title), tags.map((t) => h('em', t))), h('p', factSpans(facts))),
    h('span.ws-pbs', acts),
    sections.length > 1 ? h('nav.ws-secs', { 'aria-label': '章节' }, sections.map((s) => h('button', { type: 'button', dataset: { to: s.id }, onclick: () => onSection(s.id) }, s.title))) : null);
}

// 章节的小目跟着滚动走：看到哪一节，哪一枚亮着；点了滚过去。
// spot() 说眼下看到哪一节的哪一处；stay 是上一条看到的那一处：换了一条，还停在同一节（一位位对着看才具，不必回回重新滚下去）
export function followSections(head, body, stay = null) {
  const secs = [...body.querySelectorAll('.ws-grp[data-grp]')];
  const tabs = [...head.querySelectorAll('.ws-secs > button')];
  if (!tabs.length) return { go() {}, spot: () => null };
  const seen = () => {
    const at = body.scrollTop + 24;
    let cur = secs[0];
    for (const s of secs) if (s.offsetTop <= at) cur = s;   // 案头自己是定位的，offsetTop 就从它的内容顶上量起
    return cur;
  };
  const mark = () => {
    let cur = seen();
    if (body.scrollTop + body.clientHeight >= body.scrollHeight - 4 && body.scrollTop > 0) cur = secs[secs.length - 1];
    for (const t of tabs) t.classList.toggle('on', !!cur && t.dataset.to === cur.dataset.grp);
  };
  body.addEventListener('scroll', mark, { passive: true });
  requestAnimationFrame(() => {
    const s = stay && !body.contains(document.activeElement) ? secs.find((x) => x.dataset.grp === stay.grp) : null;   // 焦点已落在哪一格的，照那一格
    if (s) body.scrollTop = s.offsetTop + Math.min(stay.by, Math.max(0, s.offsetHeight - 80));
    mark();
  });
  return {
    go(id) { const s = secs.find((x) => x.dataset.grp === id); if (s) body.scrollTo({ top: s.offsetTop - 8, behavior: 'smooth' }); },
    spot() { const s = seen(); return s ? { grp: s.dataset.grp, by: body.scrollTop - s.offsetTop } : null; }
  };
}

// ctx：{ doc, notice, focus(fk), ui:{ sel, filter, facet, raw, shown, open } }
// segs：这一列在剧本里的路径；top：顶层键（决定称谓、分组）；groupKey：用哪套字段分组
export function collectionView(ctx, { segs, top, groupKey = top, noun = entityNoun(top) }) {
  const { doc, ui } = ctx;
  const key = format(segs);
  const list = () => (Array.isArray(doc.get(segs)) ? doc.get(segs) : []);
  const selected = () => {
    const n = list().length;
    const i = ui.sel.has(key) ? ui.sel.get(key) : 0;
    return n ? Math.max(0, Math.min(n - 1, i)) : -1;
  };
  let follow = null;
  const select = (i) => { ui.sel.set(key, i); ui.stay = follow && follow.spot(); ui.rerender(); };

  // 翻到名录里的上一条、下一条（照眼下寻得的次序）。正写着哪一格，翻过去还在那一格
  const near = { prev: null, next: null };
  function turn(by) {
    const cur = selected(), to = by < 0 ? near.prev : near.next;
    if (to == null) return;
    const on = document.activeElement, fk = (on && on.dataset && on.dataset.fk) || '', at = format(segs.concat(cur)) + '.';
    if (fk.startsWith(at)) ctx.focus([format(segs.concat(to)) + '.' + fk.slice(at.length), key + '#' + to]);
    else if (fk === key + '#' + cur) ctx.focus(key + '#' + to);
    select(to);
    requestAnimationFrame(() => document.querySelector('.ws-row.on')?.scrollIntoView({ block: 'nearest' }));
  }
  const spine = createSpine({ chapter: (chapterById(ui.chapter) || { short: noun }).short, book: doc.scenario.name, onTurn: turn });

  const facetKey = FACET[top] || '';
  const facetOf = (it) => (isPlain(it) && typeof it[facetKey] === 'string' ? it[facetKey] : '');
  const facets = ui.facet || (ui.facet = new Map());

  function rowOf(it, i, cur) {
    const sc = doc.scenario;
    const color = colorOf(top, it, sc);
    const dead = top === 'characters' && isPlain(it) && it.alive === false;
    return h('button.ws-row' + (i === cur ? '.on' : '') + (dead ? '.dead' : ''), { type: 'button', dataset: { i: String(i), fk: key + '#' + i }, onclick: () => select(i) },
      badge(top, it, color), h('span', h('b', entityTitle(top, it, i, sc)), h('small', entitySub(top, it, sc) || ' ')));
  }

  // 寻的框、分拣的单子只起一回：打字（尤其拼音没定字时）不能把框换掉，换掉的只是下面的名录
  const search = h('input.ws-search', { placeholder: '寻' + noun, title: '按名、号、官衔、编号寻', value: ui.filter.get(key) || '', spellcheck: 'false', dataset: { fk: key + '#search' },
    oninput: () => { ui.filter.set(key, search.value); renderList(); } });
  const count = h('div.ws-dir-count');
  // ↑↓ 在名录里一条条走
  const listBox = h('div.ws-list.ws-scroll', { dataset: { sk: 'l:' + key }, onkeydown: (e) => {
    const row = e.key === 'ArrowDown' || e.key === 'ArrowUp' ? e.target.closest('.ws-row') : null;
    if (!row) return;
    e.preventDefault();
    const to = e.key === 'ArrowDown' ? row.nextElementSibling : row.previousElementSibling;
    if (to && to.dataset.i) { ctx.focus(to.dataset.fk); select(Number(to.dataset.i)); }
  } });
  const dir = h('div.ws-dir', h('div.ws-dir-tools', search, h('button.ws-pb.zhu', { type: 'button', title: '在名录末尾添一' + noun, onclick: () => addOne() }, '＋ 添' + noun)), count, listBox);
  const detail = h('div.ws-detail');
  const el = h('div.ws-coll', dir, spine.el, detail);

  function renderList() {
    const q = (ui.filter.get(key) || '').trim().toLowerCase();
    const items = list();
    const sc = doc.scenario;
    const unit = noun === '人物' ? '人' : '条';
    const kinds = new Map();
    if (facetKey && items.length >= FACET_FROM) for (const it of items) { const v = facetOf(it); kinds.set(v, (kinds.get(v) || 0) + 1); }
    const sorted = kinds.size > 1 && kinds.size <= FACET_KINDS ? [...kinds].sort((a, b) => b[1] - a[1]) : [];
    if (facets.has(key) && !sorted.some(([v]) => v === facets.get(key))) facets.delete(key);
    const only = facets.get(key);
    const hits = [];
    items.forEach((it, i) => { if ((only === undefined || facetOf(it) === only) && matches(it, i, top, q, sc)) hits.push(i); });
    const cur = selected(), pos = hits.indexOf(cur);
    const limit = Math.max(ui.shown.get(key) || PAGE, Math.ceil((pos + 1) / PAGE) * PAGE);   // 眼下这一条总在单子里
    const title = (i) => '「' + entityTitle(top, items[i], i, sc) + '」';
    near.prev = hits.filter((i) => i < cur).pop() ?? null;   // 眼下这一条不在寻得的里头，也往它前后最近的翻
    near.next = hits.find((i) => i > cur) ?? null;
    spine.paint({ at: pos + 1, of: hits.length, prev: near.prev == null ? '' : '上一条' + title(near.prev), next: near.next == null ? '' : '下一条' + title(near.next) });
    put(count, sorted.length ? facetPick(sorted, only, cnt(items.length) + ' ' + unit) : h('span', '共 ' + cnt(items.length) + ' ' + unit), q || only !== undefined ? h('small', '寻得 ' + cnt(hits.length)) : null);
    put(listBox, hits.slice(0, limit).map((i) => rowOf(items[i], i, cur)),
      hits.length > limit ? h('button.ws-pb.ws-more', { type: 'button', onclick: () => { ui.shown.set(key, limit + PAGE); renderList(); } }, '再显 ' + cnt(Math.min(PAGE, hits.length - limit)) + ' 条') : null,
      items.length && !hits.length ? h('p.ws-hint', '没有合的' + noun) : null);
  }

  // 分拣：只看哪一类。几类的一排竖签，几十类的（各方势力）一张名录单
  function facetPick(kinds, only, all) {
    const rows = [[undefined, '全部', all]].concat(kinds.map(([v, n]) => [v, v ? valueName(doc.scenario, segs.concat(0, facetKey), v) || v : '未填', cnt(n)]));
    const now = Math.max(0, rows.findIndex(([v]) => v === only));
    const face = h('button.ws-facet', { type: 'button', title: '只看哪一类', 'aria-haspopup': 'listbox' }, rows[now][1] + ' ' + rows[now][2]);
    const take = (v) => { if (v === undefined) facets.delete(key); else facets.set(key, v); s.close(); renderList(); count.querySelector('button')?.focus({ preventScroll: true }); };
    const s = rows.length <= ROW ? slip(face, () => lots(rows, only, take), { cls: '.rack' })
      : roster(face, { hint: () => '寻一类', find: (t) => rows.filter((r) => !t || r[1].includes(t)), row: ([v, name, n]) => [facetKey === 'faction' ? h('i.ws-dot', { '--c': colorOf('', { faction: v }, doc.scenario) || null }) : null, h('b', name), h('small.n', n)], start: () => now, pick: ([v]) => take(v) });
    return s.el;
  }

  function addOne() {
    const items = list(), at = items.length;   // 先数好：插进去之后这一列就长了一位
    const item = newEntity(top, items, doc.scenario);
    doc.insert(segs, at, item, '添' + noun + '「' + entityTitle(top, item, at) + '」');
    ui.filter.set(key, '');
    facets.delete(key);
    ui.sel.set(key, at);
    ctx.focus(format(segs.concat(at, 'name')));
    ui.rerender();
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
    ctx.notice('已删' + noun + '「' + title + '」', '', { back: true });
  }

  function renderDetail() {
    const items = list();
    const i = selected();
    if (i < 0) {
      const ask = ctx.say ? emptyAsk(doc.scenario, segs, noun) : null;
      detail.replaceChildren(h('div.ws-empty', h('b', '尚无' + noun), h('div.ws-pbs', h('button.ws-pb.zhu', { type: 'button', onclick: () => addOne() }, '＋ 添' + noun),
        ask ? h('button.ws-pb.shi', { type: 'button', title: ask.text, onclick: () => ctx.say(ask.text, { send: true, pin: ask.pin }) }, ask.label) : null)));
      return;
    }
    const item = items[i];
    const p = segs.concat(i);
    const path = format(p);
    const raw = ui.raw.has(path);
    const sc = doc.scenario;
    const title = entityTitle(top, item, i, sc);
    const shift = (to) => { doc.move(segs, i, to, '挪' + noun + '「' + entityTitle(top, item, i) + '」'); ui.sel.set(key, to); ui.rerender(); };
    const body = h('div.ws-dbody.ws-scroll', { dataset: { sk: 'd:' + path } });
    const plain = !raw && isPlain(item);
    if (plain) body.append(...entityForm(ctx, p, item, { groupKey, siblings: items }));
    else body.append(rawEditor(ctx, p, item));
    const head = entryHead({ title, facts: factsOf(top, item, sc), pic: top === 'factions' && isPlain(item) ? banner(item, i) : badge(top, item, colorOf(top, item, sc), 'ws-pic'),
      tags: isPlain(item) && top === 'characters' ? [item.isPlayer === true ? '主角' : '', item.alive === false ? '已故' : ''].filter(Boolean) : [],
      sections: plain ? sectionsOf(groupKey, item) : [], onSection: (id) => follow.go(id),
      acts: [guoshiMenu(ctx, p), menuButton('更多', [
        i > 0 ? { label: '上移', hint: '名录里往前挪一位', onpick: () => shift(i - 1) } : null,
        i < items.length - 1 ? { label: '下移', hint: '名录里往后挪一位', onpick: () => shift(i + 1) } : null,
        { label: '复制一条', hint: '照样另起一条，编号另给', onpick: () => copyOne(i) },
        { label: raw ? '回到逐项编辑' : '看原文', hint: raw ? '' : '这一条的 JSON，可直接改', onpick: () => { if (raw) ui.raw.delete(path); else ui.raw.add(path); ui.rerender(); } },
        { label: '删去这一条', hint: '可撤销', danger: true, onpick: () => removeOne(i) }].filter(Boolean), { title: '挪移、复制、原文、删除' })] });
    detail.replaceChildren(head, body);
    follow = followSections(head, body, ui.stay);
    ui.stay = null;
  }

  // 一方的旗子：点它换色
  function banner(item, i) {
    const face = h('button.ws-pic.flag', { type: 'button', title: '换旗色', 'aria-haspopup': 'dialog', '--c': colorOf(top, item, doc.scenario) || null }, [...String(item.name || '？')][0]);
    return colorSlip(ctx, face, segs.concat(i, 'color'), (hex) => face.style.setProperty('--c', hex)).el;
  }

  renderList();
  renderDetail();

  // 字段里打字时（工作本已改、编辑器自己不重画）：名录上这一行与题头跟上，别的行不动
  function light() {
    const i = selected();
    if (i < 0) { renderList(); return; }
    const item = list()[i];
    const old = listBox.querySelector('[data-i="' + i + '"]');
    if (old) old.replaceWith(rowOf(item, i, i));
    const name = detail.querySelector('.ws-dname > h3 > span'), facts = detail.querySelector('.ws-dname > p');
    if (name) name.textContent = entityTitle(top, item, i, doc.scenario);
    if (facts) facts.replaceChildren(...factSpans(factsOf(top, item, doc.scenario)));
    const pic = detail.querySelector('.ws-pic'), color = colorOf(top, item, doc.scenario);
    if (pic && color) pic.style.setProperty('--c', color);
    for (const f of detail.querySelectorAll('.ws-se-f')) f.repaint?.();
  }
  // 眼下选中的那一条（国师席据此知道你在看哪一处）
  const where = () => { const i = selected(); return { segs: i < 0 ? segs : segs.concat(i), list: segs, index: i < 0 ? null : i }; };
  return { el, light, where, turn, spined: true };
}
