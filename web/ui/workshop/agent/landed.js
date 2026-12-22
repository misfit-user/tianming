// 国师席 · 折子定了之后：落了的收成一张短笺——落了几处、动了谁（点名翻过去），撤得回、也落得回；放弃的、作废的收成一行。折子都折在底下，要看再展开。
// 另管落过的每一笔（createStrokes）：记账、撤回、落回。短笺、改动账、Ctrl+Z 说的是同一件事，在哪一头撤的，别处都跟着变。
import { h } from '../../core/dom.js';
import { tiao } from '../../kit/index.js';
import * as agent from '../../adapter/workshop-agent.js';
import { planRevert } from './commit.js';

const NAMES = 12;
const past = (label, folio) => h('details.ag-past', h('summary', label), folio);

// 放弃了、作废了：一行话，折子折在底下
export const shelved = (text, folio) => h('div.ag-shelved', h('span', text), folio ? past('看那份折子', folio) : null);

// n：落下几处；extras：一句一句的小字；who：[{ op, name, noun, run }]（run 缺：翻不过去）；folio：折子；next：[{ label, tip, run }] 接着做什么
// onback()：撤回；onagain()：落回 → { el, set({ undone, again }), quiet() }。again：眼下落得回；quiet：接着说别的了，「接下来」收掉
export function landedCard({ n, extras = [], who = [], folio, next = [], onback, onagain }) {
  let gone = false;
  const head = h('b'), act = h('button.ag-link.ag-back', { type: 'button', onclick: () => (gone ? onagain() : onback()) });
  tiao(act, () => ({ text: gone ? '把撤掉的再落上' : '这一笔整个退回去；落得回来' }));
  const names = who.slice(0, NAMES).map((w) => (w.run ? h('button.' + w.op, { type: 'button', title: '翻到' + (w.noun ? w.noun : '') + '「' + w.name + '」', onclick: () => w.run() }, w.name) : h('span.' + w.op, { title: w.op === 'rm' ? '删去了' : null }, w.name)));
  const more = next.length ? h('div.ag-next', h('small', '接下来'), next.map((x) => h('button', { type: 'button', title: x.tip || null, onclick: () => x.run() }, x.label))) : null;
  const el = h('section.ag-landed', h('header', head, act), names.length ? h('p.ag-who', names, who.length > NAMES ? h('small', '等 ' + who.length + ' 样') : null) : null,
    extras.length ? h('p.ag-extra', extras) : null, folio ? past('折子', folio) : null, more);
  function set({ undone, again }) {
    gone = undone;
    el.classList.toggle('undone', undone);
    head.textContent = (undone ? '撤回了这 ' : '已落笔 ') + n + ' 处';
    act.textContent = undone ? '落回去' : '撤回';
    act.hidden = undone && !again;
    if (more) more.hidden = undone;
  }
  set({ undone: false, again: false });
  return { el, set, quiet() { if (more) more.remove(); } };
}

const nameOf = (row) => String(row.title || row.request || '').replace(/^国师：/, '');
// 落过的每一笔。o：{ doc()、fileKey()、label()（卷名）、said(冲突) → 一句话、status(话, 声气)、confirm、notice、told(话)（下一句告诉国师） }
export function createStrokes(o) {
  let lands = new Map();     // 工作本里那一笔的编号 → { id（账上的编号，记好了才有）, undone, card }
  let backs = new Map();     // 「撤回」那一笔的编号 → 撤的是账上哪几笔
  const live = (id) => [...lands.values()].find((s) => s.id === id);
  const flag = (s, undone) => { s.undone = undone; if (s.id) agent.ledger.update(s.id, { undone }).catch((err) => console.warn('[workshop] 改动账没改上', err)); };
  // 眼下一步就落得回的那一笔：刚用 Ctrl+Z 撤的（重做就是），或刚照账撤的（撤销那一回撤回就是）
  function againOf(entry, s) {
    const { done, undone } = o.doc().history(), top = done[done.length - 1];
    if (undone[0] && undone[0].id === entry) return () => o.doc().redo();
    return top && s.id && (backs.get(top.id) || []).includes(s.id) ? () => o.doc().undo() : null;
  }
  const paint = () => { for (const [entry, s] of lands) s.card.set({ undone: s.undone, again: s.undone && !!againOf(entry, s) }); };

  // 落了一笔：entry（工作本里的那一笔）、row（账上怎么记，commit.js 的 ledgerEntry）、card(back, again) → 短笺
  function land(entry, row, card) {
    const s = { id: null, undone: false, card: card(() => back(entry), () => { const run = againOf(entry, s); if (run) run(); }) };
    lands.set(entry, s);
    if (agent.ledger.available()) agent.ledger.record(row).then((e) => { s.id = e.id; if (s.undone) flag(s, true); }).catch((err) => console.warn('[workshop] 改动账没记上', err));
    return s.card;
  }
  // 撤回一笔：还是最后一笔的，直接退（同 Ctrl+Z）；后面又动过别的，照账上记的反着并
  async function back(entry) {
    const doc = o.doc(), s = lands.get(entry), { done } = doc.history();
    if (!s || s.undone) return;
    if (done.length && done[done.length - 1].id === entry) { doc.undo(); o.notice('撤回了国师的这一笔', 'ok'); return; }
    if (!s.id) { o.status('这一笔没记上账，撤不了单独一笔：用 Ctrl+Z 一步一步退回去', 'warn'); return; }
    const { mine } = await agent.ledger.list(o.fileKey(), o.label()), row = (mine || []).find((e) => e.id === s.id);
    if (row) await revert(row, mine); else o.status('账上找不着这一笔了：用 Ctrl+Z 一步一步退回去', 'warn');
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
  return { land, revert, follow, reset() { lands = new Map(); backs = new Map(); } };
}
