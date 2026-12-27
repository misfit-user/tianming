// 剧本工坊 · 名录与详情：成列的条目（人物、势力、事件、变量……）左边一列名录，右边一条的案头：
// 题头（像、名、要紧的几样）、章节的小目、全部字段；中间隔着版心，鱼尾翻上一条、下一条。区划另走 tree.js，题头与小目同一副。
import { h, replaceChildren as put } from '../../core/dom.js';
import { entityTitle, entitySub, entityNoun, newEntity, newId, chapterById } from '../model/catalog.js';
import { valueName } from '../model/naming.js';
import { factsOf } from '../model/digest.js';
import { emptyAsk } from '../model/asks.js';
import { rawEditor, format, clone } from './fields.js';
import { entityForm, freshForm, sectionsOf } from './blocks.js';
import { badge, colorOf, portraitOf } from './face.js';
import { colorSlip } from './palette.js';
import { pictureSlip } from './picture.js';
import { guoshiMenu, menuButton } from './menu.js';
import { slip } from './slip.js';
import { roster } from './roster.js';
import { lots, ROW } from './choice.js';
import { createSpine } from './spine.js';
import { fold } from '../../core/hanzi.js';

const cnt = (n) => String(n);   // 工坊里的数是数据：一律阿拉伯数字，窄处也排得下

const PAGE = 300;
const isPlain = (v) => v != null && typeof v === 'object' && !Array.isArray(v);

// 名录可照哪一样分拣（条目多、那一样又不止一种时才给）
const FACET = { characters: 'faction', factions: 'type', events: 'type', items: 'type', parties: 'faction', classes: 'faction', initialTroops: 'faction', relations: 'type',
  factionRelations: 'type', cities: 'faction', families: 'tier', rigidHistoryEvents: 'type', openingLetters: 'type', culturalWorks: 'type', externalForces: 'type' };
const FACET_FROM = 12, FACET_KINDS = 60;

function matches(item, i, top, q, sc) {
  if (!q) return true;
  const hay = [entityTitle(top, item, i, sc), entitySub(top, item, sc), isPlain(item) ? item.id : '', isPlain(item) ? item.zi : ''].join(' ');
  return fold(hay).includes(q);
}

// 排不下时先压长的，短的（方、党、年岁）不动
const factSpans = (facts) => facts.map((f) => h('span' + (f.length <= 8 ? '.keep' : ''), f.replace(/ · /g, '\u00a0· ')));   // 折行时点不落在行首

// 题头：像、名与印、要紧的几样，右端几枚钮，下面是章节的小目。sections：[{ id, title, yi（国师动到这一节） }]
export function entryHead({ pic = null, title, tags = [], facts = [], acts, sections = [], onSection }) {
  return h('header.ws-dhead' + (pic ? '.pic' : ''), pic,
    h('div.ws-dname', h('h3', h('span', title), tags.map((t) => h('em', t))), h('p', factSpans(facts))),
    h('span.ws-pbs', acts),
    sections.length > 1 ? h('nav.ws-secs', { 'aria-label': '章节' }, sections.map((s) => h('button' + (s.yi ? '.yi' : ''), { type: 'button', dataset: { to: s.id }, onclick: () => onSection(s.id) }, s.title))) : null);
}
// 国师动到哪几节：小目上各点一点朱。segs：这一条在稿上的哪儿；all：连同国师要添的几项
export const sectionsAt = (ctx, segs, groupKey, item) => {
  const secs = sectionsOf(groupKey, ctx.yi ? ctx.yi.full(segs, item) : item);
  return ctx.yi ? secs.map((s) => Object.assign(s, { yi: s.fields.some((k) => ctx.yi.under(segs.concat(k)).length) })) : secs;
};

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

// 国师要添、还没落的一条：照案头的样子摆出来看，字是朱的；题头上「取这一条」的勾与折子上的是同一枚。
// s：agent/onpage.js 的一处 → { head, body, follow }
export function freshEntry(ctx, s, { groupKey, pic = null, facts = [] }) {
  const { sc, segs } = s.row.here, item = s.row.hunk.after;
  const body = ctx.yi.fade(h('div.ws-dbody.ws-scroll.xin', { dataset: { sk: 'd:' + s.id } }, ctx.yi.why(s), ctx.yi.doubt(s), ...(isPlain(item) ? freshForm(ctx, s, groupKey) : [])), s);
  const head = entryHead({ title: s.g.entity && segs.length === s.g.to.segs.length ? s.g.name : entityTitle(groupKey, item, segs[segs.length - 1], sc), facts, pic, tags: ['拟添'],
    sections: sectionsOf(groupKey, item), onSection: (id) => follow.go(id), acts: h('label.ws-take', ctx.yi.tick(s), '取这一条') });
  ctx.yi.fade(head, s).classList.add('xin');
  const follow = followSections(head, body, ctx.ui.stay);
  ctx.ui.stay = null;
  return { head, body, follow };
}

// ctx：{ doc, notice, focus(fk), ui:{ sel, filter, facet, raw, shown, open, touched }, yi }
// segs：这一列在剧本里的路径；top：顶层键（决定称谓、分组）；groupKey：用哪套字段分组
export function collectionView(ctx, { segs, top, groupKey = top, noun = entityNoun(top) }) {
  const { doc, ui } = ctx;
  const key = format(segs);
  const list = () => (Array.isArray(doc.get(segs)) ? doc.get(segs) : []);
  // 国师要添、还没落的几条：排在名录最前，代称 '+n'（agent/onpage.js 的 id）
  const { yi } = ctx, fresh = yi ? yi.adds(segs) : [], freshOf = (i) => (typeof i === 'string' ? fresh.find((s) => s.id === i) || null : null);
  // 选着第几条，或国师要添的哪一条；一条都没有 → -1
  const selected = () => {
    const n = list().length, i = ui.sel.get(key);
    if (freshOf(i)) return i;
    return n ? Math.max(0, Math.min(n - 1, Number.isInteger(i) ? i : 0)) : fresh.length ? fresh[0].id : -1;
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
  const facets = ui.facet || (ui.facet = new Map()), touched = ui.touched || (ui.touched = new Set());
  if (!yi) touched.delete(key);   // 折子落了、放弃了：名录照旧列全

  const tinted = top !== 'characters' && top !== 'factions' && list().some((it) => colorOf(top, it, doc.scenario));   // 有带色点的，没有的也空一圈，名目对得齐
  // s：国师要添的那一条（朱字）
  function rowOf(it, i, cur, s = null) {
    const sc = s ? s.row.here.sc : doc.scenario, gone = yi && !s && yi.at(segs.concat(i));
    const color = colorOf(top, it, sc);
    const dead = top === 'characters' && isPlain(it) && it.alive === false;
    const mark = yi && (s || gone ? yi.count([s || gone], () => (s ? '添' : '删')) : yi.count(yi.under(segs.concat(i))));
    const row = h('button.ws-row' + (i === cur ? '.on' : '') + (dead ? '.dead' : '') + (mark ? '.yi' : '') + (s ? '.xin' : ''), { type: 'button', dataset: { i: String(i), fk: key + '#' + i }, onclick: () => select(i) },
      badge(top, it, color) || (tinted ? h('i.ws-dot.none') : null), h('span', h('b', entityTitle(top, it, i, sc)), h('small', entitySub(top, it, sc) || ' ')), mark);
    return gone ? yi.strike(row, gone) : s ? yi.fade(row, s) : row;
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
    if (to && to.dataset.i) { ctx.focus(to.dataset.fk); select(to.dataset.i[0] === '+' ? to.dataset.i : Number(to.dataset.i)); }
  } });
  const dir = h('div.ws-dir', h('div.ws-dir-tools', search, h('button.ws-pb.zhu', { type: 'button', title: '在名录末尾添一' + noun, onclick: () => addOne() }, '＋ 添' + noun)), count, yi && yi.at(segs) ? yi.line(yi.at(segs)) : null, listBox);
  const detail = h('div.ws-detail');
  const el = h('div.ws-coll', dir, spine.el, detail);

  function renderList() {
    const q = fold((ui.filter.get(key) || '').trim());
    const items = list();
    const sc = doc.scenario;
    const unit = noun === '人物' ? '人' : '条';
    const kinds = new Map();
    if (facetKey && items.length >= FACET_FROM) for (const it of items) { const v = facetOf(it); kinds.set(v, (kinds.get(v) || 0) + 1); }
    const sorted = kinds.size > 1 && kinds.size <= FACET_KINDS ? [...kinds].sort((a, b) => b[1] - a[1]) : [];
    if (facets.has(key) && !sorted.some(([v]) => v === facets.get(key))) facets.delete(key);
    const only = facets.get(key), fits = (it) => only === undefined || facetOf(it) === only;
    // 国师这一轮动到的几条：名录可以只列它们，一条条翻着看
    const isTouched = (i) => yi.under(segs.concat(i)).length > 0, moved = yi ? fresh.length + items.filter((_it, i) => isTouched(i)).length : 0;
    const narrow = moved > 0 && touched.has(key);
    const hits = [], news = fresh.filter((s) => fits(s.row.hunk.after) && matches(s.row.hunk.after, 0, top, q, s.row.here.sc));
    items.forEach((it, i) => { if (fits(it) && (!narrow || isTouched(i)) && matches(it, i, top, q, sc)) hits.push(i); });
    const cur = selected(), order = news.map((s) => s.id).concat(hits), rank = (i) => (typeof i === 'string' ? fresh.indexOf(freshOf(i)) - fresh.length : i);
    const limit = Math.max(ui.shown.get(key) || PAGE, Math.ceil((hits.indexOf(cur) + 1) / PAGE) * PAGE);   // 眼下这一条总在单子里
    const title = (i) => { const s = freshOf(i); return '「' + (s ? entityTitle(top, s.row.hunk.after, 0, s.row.here.sc) : entityTitle(top, items[i], i, sc)) + '」'; };
    near.prev = order.filter((i) => rank(i) < rank(cur)).pop() ?? null;   // 眼下这一条不在寻得的里头，也往它前后最近的翻
    near.next = order.find((i) => rank(i) > rank(cur)) ?? null;
    spine.paint({ at: order.indexOf(cur) + 1, of: order.length, prev: near.prev == null ? '' : '上一条' + title(near.prev), next: near.next == null ? '' : '下一条' + title(near.next) });
    put(count, sorted.length ? facetPick(sorted, only, cnt(items.length) + ' ' + unit) : h('span', '共 ' + cnt(items.length) + ' ' + unit),
      moved ? h('button.ws-yi-only' + (narrow ? '.on' : ''), { type: 'button', 'aria-pressed': String(narrow), title: '名录里只列国师这一轮动到的', dataset: { fk: key + '#yi' }, onclick: () => { if (narrow) touched.delete(key); else touched.add(key); renderList(); count.querySelector('.ws-yi-only')?.focus({ preventScroll: true }); } }, '国师动到 ' + cnt(moved) + ' ' + unit) : null,
      q || only !== undefined ? h('small', '寻得 ' + cnt(order.length)) : null);
    put(listBox, news.map((s) => rowOf(s.row.hunk.after, s.id, cur, s)), hits.slice(0, limit).map((i) => rowOf(items[i], i, cur)),
      hits.length > limit ? h('button.ws-pb.ws-more', { type: 'button', onclick: () => { ui.shown.set(key, limit + PAGE); renderList(); } }, '再显 ' + cnt(Math.min(PAGE, hits.length - limit)) + ' 条') : null,
      items.length && !order.length ? h('p.ws-hint', '没有合的' + noun) : null);
  }

  // 分拣：只看哪一类。几类的一排竖签，几十类的（各方势力）一张名录单
  function facetPick(kinds, only, all) {
    const rows = [[undefined, '全部', all]].concat(kinds.map(([v, n]) => [v, v ? valueName(doc.scenario, segs.concat(0, facetKey), v) || v : '未填', cnt(n)]));
    const now = Math.max(0, rows.findIndex(([v]) => v === only));
    const face = h('button.ws-facet', { type: 'button', title: '只看哪一类', 'aria-haspopup': 'listbox' }, rows[now][1] + ' ' + rows[now][2]);
    const take = (v) => { if (v === undefined) facets.delete(key); else facets.set(key, v); s.close(); renderList(); count.querySelector('button')?.focus({ preventScroll: true }); };
    const s = rows.length <= ROW ? slip(face, () => lots(rows, only, take), { cls: '.rack' })
      : roster(face, { hint: () => '寻一类', find: (t) => rows.filter((r) => !t || fold(r[1]).includes(fold(t))), row: ([v, name, n]) => [facetKey === 'faction' ? h('i.ws-dot', { '--c': colorOf('', { faction: v }, doc.scenario) || null }) : null, h('b', name), h('small.n', n)], start: () => now, pick: ([v]) => take(v) });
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
    const s = freshOf(i);
    if (s) {
      const it = s.row.hunk.after, { sc } = s.row.here, view = freshEntry(ctx, s, { groupKey, pic: badge(top, it, colorOf(top, it, sc), 'ws-pic'), facts: factsOf(top, it, sc) });
      detail.replaceChildren(view.head, view.body);
      follow = view.follow;
      return;
    }
    const item = items[i];
    const p = segs.concat(i), gone = yi && yi.at(p);
    const path = format(p);
    const raw = ui.raw.has(path);
    const sc = doc.scenario;
    const title = entityTitle(top, item, i, sc);
    const shift = (to) => { doc.move(segs, i, to, '挪' + noun + '「' + entityTitle(top, item, i) + '」'); ui.sel.set(key, to); ui.rerender(); };
    const body = h('div.ws-dbody.ws-scroll', { dataset: { sk: 'd:' + path } });
    const plain = !raw && isPlain(item);
    if (gone) body.append(yi.line(gone));
    if (plain) body.append(...entityForm(ctx, p, item, { groupKey, siblings: items }));
    else body.append(rawEditor(ctx, p, item));
    const head = entryHead({ title, facts: factsOf(top, item, sc), pic: isPlain(item) && top === 'factions' ? banner(item, i) : isPlain(item) && top === 'characters' ? likeness(item, i) : badge(top, item, colorOf(top, item, sc), 'ws-pic'),
      tags: isPlain(item) && top === 'characters' ? [item.isPlayer === true ? '主角' : '', item.alive === false ? '已故' : ''].filter(Boolean) : [],
      sections: plain ? sectionsAt(ctx, p, groupKey, item) : [], onSection: (id) => follow.go(id),
      acts: [guoshiMenu(ctx, p), menuButton('更多', [
        i > 0 ? { label: '上移', hint: '名录里往前挪一位', onpick: () => shift(i - 1) } : null,
        i < items.length - 1 ? { label: '下移', hint: '名录里往后挪一位', onpick: () => shift(i + 1) } : null,
        { label: '复制一条', hint: '照样另起一条，编号另给', onpick: () => copyOne(i) },
        { label: raw ? '回到逐项编辑' : '看原文', hint: raw ? '' : '这一条的 JSON，可直接改', onpick: () => { if (raw) ui.raw.delete(path); else ui.raw.add(path); ui.rerender(); } },
        { label: '删去这一条', hint: '可撤销', danger: true, onpick: () => removeOne(i) }].filter(Boolean), { title: '挪移、复制、原文、删除' })] });
    if (gone) yi.strike(head, gone);
    detail.replaceChildren(head, body);
    follow = followSections(head, body, ui.stay);
    ui.stay = null;
  }

  // 一方的旗子：点它换色
  function banner(item, i) {
    const face = h('button.ws-pic.flag', { type: 'button', title: '换旗色', 'aria-haspopup': 'dialog', '--c': colorOf(top, item, doc.scenario) || null }, [...String(item.name || '？')][0]);
    return colorSlip(ctx, face, segs.concat(i, 'color'), (hex) => face.style.setProperty('--c', hex)).el;
  }
  // 一个人的像：点它看大的、换一张
  function likeness(item, i) {
    const face = h('button.ws-pic', { type: 'button', title: '看像、换像', 'aria-haspopup': 'dialog', dataset: { live: '' }, '--c': colorOf(top, item, doc.scenario) || null });
    face.repaint = () => { const c = list()[i]; put(face, [...String((c && c.name) || '？')][0], portraitOf(c)); };
    face.repaint();
    return pictureSlip(ctx, face, segs.concat(i, 'portrait')).el;
  }

  renderList();
  renderDetail();

  // 字段里打字时（工作本已改、编辑器自己不重画）：名录上这一行与题头跟上，别的行不动
  function light() {
    const i = selected();
    if (i < 0 || freshOf(i)) { renderList(); return; }
    const item = list()[i];
    const old = listBox.querySelector('[data-i="' + i + '"]');
    if (old) old.replaceWith(rowOf(item, i, i));
    const name = detail.querySelector('.ws-dname > h3 > span'), facts = detail.querySelector('.ws-dname > p');
    if (name) name.textContent = entityTitle(top, item, i, doc.scenario);
    if (facts) facts.replaceChildren(...factSpans(factsOf(top, item, doc.scenario)));
    const pic = detail.querySelector('.ws-pic'), color = colorOf(top, item, doc.scenario);
    if (pic && color) pic.style.setProperty('--c', color);
  }
  // 眼下选中的那一条（国师席据此知道你在看哪一处）；fresh：看的是国师要添的哪一条
  const where = () => { const i = selected(); return i < 0 || freshOf(i) ? { segs, list: segs, index: null, fresh: freshOf(i) ? i : '' } : { segs: segs.concat(i), list: segs, index: i }; };
  return { el, light, where, turn, spined: true };
}
