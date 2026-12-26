// 剧本工坊 · 页脚的说明栏：点进哪一项、指着哪个名目，就说它叫什么、做什么用、能填多少；
// 点进去写的，右端可请国师讲讲，空着的可叫国师代填。只有字段页才摆（一页里没有落笔处的不摆）。
import { h, replaceChildren as put } from '../../core/dom.js';
import { parse } from '../model/path.js';
import { labelAt, pathLabel, topTitle, topNote, contextOf } from '../model/catalog.js';
import { rangeText } from '../model/help.js';
import { fieldAsks } from '../model/asks.js';
import { helpOf } from './fields.js';

const IDLE = '指着名目，这里说它做什么用；点进去写，这里可请国师讲解或代填。';
const TURN = 'Alt ↑↓ 翻上一条、下一条，正写着哪一格就还在哪一格。';
const NAMED = '.ws-f > label, .ws-bt, .ws-tbl th[data-path], .ws-mini > i';

// 一条路径说人话：{ name 名目, where 在哪一条里, range 上下限, note 用途 }；末尾是第几项的，说它那一列
export function tell(sc, segs) {
  const at = segs.slice();
  while (at.length > 1 && typeof at[at.length - 1] === 'number') at.pop();
  const key = String(at[at.length - 1]);
  if (at.length === 1) return { name: topTitle(key), where: '', range: '', note: topNote(key), segs: at };
  const help = helpOf(at);
  return { name: labelAt(sc, at, contextOf(at[0])) || key, where: pathLabel(sc, at.slice(0, -1)), range: rangeText(help), note: help.note, segs: at };
}

// main：主案（听它里面的指、点）；session：取眼下的工作本；say：把话呈国师（没接国师席的为 null）
export function createCrib({ main, session, say }) {
  const name = h('b'), range = h('em'), note = h('span'), key = h('code'), acts = h('span.ws-pbs');
  const el = h('footer.ws-crib', name, range, note, key, acts);
  let held = '', over = '', shown = null, roster = false;   // roster：这一页有名录，鱼尾翻的是条目

  const pathOf = (t) => {
    if (t.closest('.ws-dir, .ws-xin')) return '';   // 名录、鱼尾不是字段
    const fk = t.closest('[data-fk]');
    const raw = (fk && fk.dataset.fk) || (t.closest('[data-path]') || { dataset: {} }).dataset.path || '';
    return raw.split('#')[0];
  };
  function paint() {
    const doc = session.doc;
    const path = over || held;
    if (!doc || !path) {
      shown = '';
      el.classList.add('idle');
      put(name); put(range); put(key); put(acts); put(note, roster ? IDLE + TURN : IDLE);
      return;
    }
    const mark = path + (over ? '' : '|' + doc.revision);
    if (mark === shown) return;
    shown = mark;
    let t;
    try { t = tell(doc.scenario, parse(path)); } catch (_err) { return; }
    el.classList.remove('idle');
    put(name, t.name);
    put(range, t.range);
    put(note, t.note || t.where);
    put(key, String(t.segs[t.segs.length - 1]));
    put(acts, held && !over && say() ? fieldAsks(doc.scenario, t.segs, doc.get(t.segs)).map((a) =>
      h('button.ws-pb.bare', { type: 'button', title: a.text, onclick: () => say()(a.text, { send: true, pin: a.pin }) }, a.label)) : null);
    acts.classList.toggle('shi', acts.childNodes.length > 0);
  }

  main.addEventListener('focusin', (e) => { if (el.contains(e.target)) return; held = pathOf(e.target); paint(); });
  main.addEventListener('focusout', (e) => { if (e.relatedTarget && el.contains(e.relatedTarget)) return; if (!e.relatedTarget || !main.contains(e.relatedTarget)) { held = ''; paint(); } });
  main.addEventListener('pointerover', (e) => {
    const t = e.target.closest(NAMED);
    const path = t ? pathOf(t) : '';
    if (path !== over) { over = path; paint(); }
  });
  main.addEventListener('pointerleave', () => { if (over) { over = ''; paint(); } });
  return {
    el,
    // 主案换了一页：这一页有落笔处才摆（舆图的签自带说明，也不摆）；眼下的焦点由主案放回去，随之重报
    sync(view) { over = ''; shown = null; roster = !!view.querySelector('.ws-dir'); const on = !view.querySelector('.ws-atlas-slot') && !!view.querySelector('.ws-f'); paint(); return on ? el : null; }
  };
}
