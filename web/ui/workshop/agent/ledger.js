// 国师席 · 改动账：国师在这一卷上落过的每一笔。createStrokes 管账（记、撤、落回），createLedger 是盖在对话上头的那一栏：
// 一天一天排开，每笔动了谁（点名翻过去）、改了什么（点开看，照折子的样子摆）。看完收起，对话还在原处。
import { h, replaceChildren as put } from '../../core/dom.js';
import * as agent from '../../adapter/workshop-agent.js';
import { merge, relocate } from '../model/align.js';
import { chaptersOf } from '../model/bundles.js';
import { dayOf, hourOf } from '../model/days.js';
import { ring } from '../views/spot.js';
import { groupsOf, workOf } from './mapwork.js';
import { planRevert, reopen, isAbsent } from './commit.js';
import { landedMarks } from './onmap.js';
import { drawChapters } from './items.js';
import { linkBtn } from './values.js';
import { whoLine, againTip, past } from './landed.js';
import { icon } from './icons.js';
import { yin } from './seals.js';

const msg = (err) => String((err && err.message) || err || '未知错误');
const nameOf = (row) => String(row.title || row.request || '').replace(/^国师：/, '');
// 落过的每一笔：记账、撤回、落回。短笺、改动账、Ctrl+Z 说的是同一件事，在哪一头撤的，别处都跟着变。
// o：{ doc()、fileKey()、label()（卷名）、said(冲突) → 一句话、status(话, 声气)、confirm、notice、told(话)（下一句告诉国师）、onchange()（账上有变） }
export function createStrokes(o) {
  let lands = new Map();     // 工作本里那一笔的编号 → { id（账上的编号，记好了才有）, undone, card }
  let backs = new Map();     // 「撤回」那一笔的编号 → 撤的是账上哪几笔
  const live = (id) => [...lands.values()].find((s) => s.id === id);
  // 写账一件接一件，读账等写完了再读
  let writing = Promise.resolve();
  const write = (job, bad) => { writing = writing.then(job).catch((err) => console.warn('[workshop] 改动账' + bad, err)); };
  const rows = async () => { await writing; await agent.ensure(); return (await agent.ledger.list(o.fileKey(), o.label())).mine || []; };
  let turns = 0;             // 账上撤过、落回过几回
  const flag = (s, undone) => { turns++; s.undone = undone; write(() => s.id && agent.ledger.update(s.id, { undone }), '没改上'); };
  // 眼下一步就落得回的：刚用 Ctrl+Z 撤的（重做就是），或刚照账撤的（撤销那一回撤回就是）→ { n（落回几笔）, run } | null
  function againOf(s) {
    const { done, undone } = o.doc().history(), top = done[done.length - 1];
    if (undone[0] && lands.get(undone[0].id) === s) return { n: 1, run: () => o.doc().redo() };
    const took = (top && s.id && backs.get(top.id)) || [];
    return took.includes(s.id) ? { n: took.length, run: () => o.doc().undo() } : null;
  }
  const paint = () => { for (const s of lands.values()) { const a = s.undone && againOf(s); s.card.set({ undone: s.undone, again: a ? a.n : 0, lost: s.lost, absent: s.absent }); } o.onchange(); };

  // 落了一笔：entry（工作本里的那一笔）、row（账上怎么记，commit.js 的 ledgerEntry）、card(back, again) → 短笺；kept(编号)：账上记好了
  const again = (s) => () => { const a = againOf(s); if (a) a.run(); };
  function land(entry, row, card, kept) {
    const s = { id: null, undone: false, card: card(() => back(entry), () => again(s)()) };
    lands.set(entry, s);
    if (agent.ledger.available()) write(async () => { s.id = (await agent.ledger.record(row)).id; kept?.(s.id); }, '没记上');
    o.onchange();
    return s.card;
  }
  // 翻出来的旧话里的一张短笺（id：账上的编号）：从此也跟着账走，撤得回的仍撤得回。眼下撤没撤，读了账才知道；几张一齐认，账只读一遍
  let owing = null;
  function adopt(id, card) {
    const [key, s] = [...lands].find(([, x]) => x.id === id) || ['past:' + id, { id, undone: false }];
    lands.set(key, s);
    s.card = card(() => back(key), () => again(s)());
    s.old = true;
    if (!owing) owing = Promise.resolve().then(rows).then((all) => {
      owing = null;
      let gone = 0;
      for (const x of lands.values()) {
        const row = x.old && all.find((e) => e.id === x.id), was = x.absent;
        if (!x.old) continue;
        x.lost = !row;
        if (row) Object.assign(x, { undone: !!row.undone, absent: !row.undone && isAbsent(o.doc().scenario, agent.ledger.chainFor(all, row)) });
        if (x.absent && !was) gone++;
      }
      if (gone) o.told('先前落下的 ' + gone + ' 笔没随卷存下，眼下不在稿上');
      paint();
    }).catch((err) => { owing = null; console.warn('[workshop] 改动账读不出', err); });
    return s.card;
  }
  // 落过的一笔，落下前后的两份稿：从现稿退出来。其间账上有撤、有落回，先前摊开的就不作数了（回 null）
  function facesOf(row, all) {
    const since = turns;
    let rev = -1, got = null;
    return () => {
      const doc = o.doc();
      if (turns !== since) return null;
      if (doc.revision !== rev) { const work = reopen(doc.scenario, all, row); rev = doc.revision; got = [work.base, work.draft]; }
      return got;
    };
  }
  async function facesAt(entry) { const all = await rows(), s = lands.get(entry), row = s && s.id && all.find((e) => e.id === s.id); return row ? { undone: row.undone, faces: facesOf(row, all) } : null; }
  // 撤回一笔：还是最后一笔的，直接退（同 Ctrl+Z）；后面又动过别的，照账上记的反着并
  async function back(entry) {
    const doc = o.doc(), s = lands.get(entry), { done } = doc.history();
    if (!s || s.undone) return;
    if (done.length && done[done.length - 1].id === entry) { doc.undo(); o.notice('撤回了国师的这一笔', 'ok'); return; }
    const all = await rows(), row = s.id && all.find((e) => e.id === s.id);
    if (!s.id) { o.status('这一笔没记上账，撤不了单独一笔：用 Ctrl+Z 一步一步退回去', 'warn'); return; }
    if (row) await revert(row, all); else o.status('账上找不着这一笔了：用 Ctrl+Z 一步一步退回去', 'warn');
  }
  // 照账撤：连带它之后的几笔（从新到旧）；那几处后来又动过的，一处不撤 → 撤成了没有
  async function revert(row, all) {
    const doc = o.doc(), chain = agent.ledger.chainFor(all, row);
    if (!doc || !chain.length) return false;
    const later = chain.filter((e) => e.id !== row.id);
    const ok = await o.confirm({ title: '撤回国师改动', ok: '撤回', text: ['撤回「' + nameOf(row) + '」这一笔' + (later.length ? '，会连带它之后的 ' + later.length + ' 笔一起撤：' : '。'),
      later.length ? h('ul', later.slice(0, 6).map((e) => h('li', nameOf(e) + ' · ' + e.total + ' 处')), later.length > 6 ? h('li', '还有 ' + (later.length - 6) + ' 笔') : null) : null, '你自己动手改的不受牵连。'].filter(Boolean) });
    if (!ok) return false;
    let r;
    try { r = planRevert(doc.scenario, chain); } catch (err) { o.status('撤不回：' + String((err && err.message) || err), 'warn'); return false; }
    if (!r.ok) { o.status('撤不回：这几处后来又动过，' + o.said(r.conflicts), 'warn'); return false; }
    const entry = doc.replaceKeys(r.next, r.keys, '撤回国师：' + nameOf(row).slice(0, 20), { kind: 'guoshi' });
    if (entry) backs.set(entry.id, chain.map((e) => e.id));
    for (const e of chain) { e.undone = true; flag(live(e.id) || { id: e.id }, true); }
    paint();
    o.told('撤回了国师此前落下的 ' + chain.length + ' 笔改动');
    o.status('');
    o.notice('已撤回国师的 ' + chain.length + ' 笔改动', 'ok');
    return true;
  }
  // 工作本动了：撤的、重做的若是国师的那几笔（或那几回撤回），账上、短笺跟着改
  function follow(c) {
    if (!lands.size && !backs.size) return;
    if (c.entry && (c.kind === 'undo' || c.kind === 'redo')) {
      const out = c.kind === 'undo', s = lands.get(c.entry.id);
      if (s) flag(s, out);
      for (const id of backs.get(c.entry.id) || []) flag(live(id) || { id }, !out);
    }
    paint();
  }
  // 账上撤一笔：这一回里落的，与短笺上那枚「撤回」是同一个动作
  function withdraw(row, all) { for (const [entry, s] of lands) if (s.id === row.id) return back(entry); return revert(row, all); }
  return { rows, land, adopt, withdraw, follow, facesOf, facesAt, againOf: (id) => againOf(live(id) || { id }), reset() { lands = new Map(); backs = new Map(); } };
}

// ---------- 那一栏 ----------
const gistOf = (e) => {
  const c = e.counts || {}, total = e.total || (e.diffs || []).length, maps = e.maps || 0, chg = total - (c.add || 0) - (c.rm || 0) - maps;
  return [c.add && '新增 ' + c.add + ' 条', c.rm && '删去 ' + c.rm + ' 条', chg > 0 && '改 ' + chg + ' 处', maps && '舆图 ' + maps + ' 笔'].filter(Boolean);
};
// o：{ strokes, doc(), go(segs), map（外壳的 api.map：舆图上圈出来看；可缺）, busy()（国师忙着就说一声，回真）, status(话, 声气), onshow(开着没有) }
// → { el, toggle(), close() → 原先开着没有, refresh(), goer(它是谁, 名目) → 翻过去的动作 | null, unfold(格子, 账上的编号) → see | null、unfoldRow(格子, 记着的一份)：旧折子画进格子 }
export function createLedger(o) {
  const list = h('div.ag-lgs'), sum = h('small');
  const el = h('section.ag-lg', { hidden: true, tabindex: '-1', 'aria-label': '改动账' },
    h('header', h('b', '改动账'), sum, h('button', { type: 'button', title: '收起改动账，回到对话（Esc）', onclick: () => close() }, icon('back'), h('span', '回到对话'))), list);
  const opened = new Set();   // 摊开看着的几笔（重画时仍摊着）
  let turn = 0;
  // 那一处眼下在稿上哪儿；不在了 → null
  const find = (pos) => { const segs = pos ? relocate(o.doc().scenario, pos) : []; return segs.length && segs.length === pos.segs.length ? segs : null; };
  const goer = (pos, name) => (find(pos) ? () => { const segs = find(pos); if (segs) o.go(segs); else o.status((name ? '「' + name + '」' : '这一处') + '不在稿上了', 'warn'); } : null);

  // 落过的一笔在舆图上圈出来看。回回都照账重算：其间撤过、落回过，落笔前后的两份稿就不同了
  async function circle(id, keys, find) {
    try {
      const all = await o.strokes.rows(), e = all.find((x) => x.id === id);
      o.map.show(landedMarks({ id: 'ledger:' + id, work: reopen(o.doc().scenario, all, e), undone: e.undone, faces: o.strokes.facesOf(e, all), find }), keys);
    } catch (err) { o.status('这一笔在图上摆不出来：' + msg(err), 'warn'); }
  }
  // 改了什么：照折子的样子画进 box，只看不勾。make() → 折子上的一处处（mapwork.js 的 workOf）；id：账上的编号，图上圈得出来的才给 → see(哪几条) | null
  function lay(box, make, id = '') {
    try {
      const work = make(), see = id && o.map && work.maps.some((d) => d.reach) ? (keys) => circle(id, keys, (key) => ring(drawn.find(key))) : null;
      const drawn = drawChapters(chaptersOf(groupsOf(work)), { look: (row, many) => { const run = many ? null : goer(row.type === 'removed' ? row.hunk.at : row.hunk.to); return run ? linkBtn('看', '在主案上翻到这一处', run, '.ag-see') : null; },
        circle: (rows) => (see ? linkBtn('看', '在舆图上圈出来看', () => see(rows.map((r) => r.idx)), '.ag-see') : null), point: (rows) => (see ? o.map.point('ledger:' + id, rows.map((r) => r.idx)) : null) });
      box.append(...drawn.els);
      return see;
    } catch (err) { box.append(h('p.ag-dim', '这一笔摊不开：' + msg(err))); return null; }
  }
  const layStroke = (box, e, all) => lay(box, () => reopen(o.doc().scenario, all, e), e.id);
  const details = (e, all) => past('改了什么', (box) => layStroke(box, e, all), opened.has(e.id), (on) => { if (on) opened.add(e.id); else opened.delete(e.id); });
  // 旧话里折着的：落了的照账上那一笔，没落的照当时记下的那一份
  async function unfold(box, id) {
    const all = await o.strokes.rows(), e = all.find((x) => x.id === id);
    if (e) return layStroke(box, e, all);
    put(box, h('p.ag-dim', '账上没有这一笔了'));
    return null;
  }
  const unfoldRow = (box, row) => lay(box, () => { const sc = o.doc().scenario; return workOf(row, sc, merge(sc, row.diffs).next); });
  function action(e, all) {
    if (!e.undone) return linkBtn('撤回', '撤回这一笔；它之后还有的，一并撤', () => { if (!o.busy()) o.strokes.withdraw(e, all); });
    const again = o.strokes.againOf(e.id);
    return again ? linkBtn('落回去', againTip(again.n), () => { if (!o.busy()) again.run(); }) : h('small', '已撤回');
  }
  function rowEl(e, all) {
    const c = e.counts || {}, who = (e.names || []).filter((n) => n.name).map((n) => ({ op: n.op, name: n.name, run: goer(n.to, n.name) }));
    return h('li' + (e.undone ? '.undone' : ''), e.undone ? yin('撤', { paste: 'hui' }) : yin('落'), h('b', { title: e.request || null }, e.request || nameOf(e) || '国师改动'), action(e, all),
      h('small', [hourOf(e.ts), ...gistOf(e)].map((x) => x.replace(/ /g, '\u00a0')).join(' · ')), whoLine(who, (c.add || 0) + (c.chg || 0) + (c.rm || 0)), details(e, all));
  }
  async function refresh() {
    if (el.hidden) return;
    const my = ++turn;
    let rows;
    try { await agent.ensure(); rows = await o.strokes.rows(); } catch (err) { if (my === turn) put(list, h('p.ag-dim', '账读不出：' + msg(err))); return; }
    if (my !== turn || el.hidden || !o.doc()) return;
    const back = rows.filter((e) => e.undone).length, days = new Map(), top = list.scrollTop;
    sum.textContent = rows.length ? rows.length + ' 笔' + (back ? '，撤了 ' + back + ' 笔' : '') : '';
    for (const e of rows) { const k = dayOf(e.ts); if (!days.has(k)) days.set(k, []); days.get(k).push(e); }
    put(list, rows.length ? [...days].map(([day, es]) => h('section', h('h4', day), h('ol', es.map((e) => rowEl(e, rows))))) : h('div.ag-lgnone', h('b', '还没落过笔'), h('p', '国师在这一卷上落下的每一笔都记在这里：改了什么、动了谁，随时撤得回。')),
      rows.length ? h('p.ag-dim', '撤回一笔，它之后的几笔也一并撤；你自己动手改的不受牵连。') : null);
    list.scrollTop = top;
  }
  function open() { if (!o.doc()) return; el.hidden = false; put(list); sum.textContent = ''; o.onshow(true); el.focus(); refresh(); }
  function close() { if (el.hidden) return false; el.hidden = true; turn++; o.onshow(false); return true; }
  return { el, toggle() { if (el.hidden) open(); else close(); }, close, refresh, goer, unfold, unfoldRow };
}
