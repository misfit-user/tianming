// 剧本工坊 · 目录：左边漆地上一列章名，当前那一章是一枝朱签，底下列它的各页；眼下这一页是一截纸签，连着右边那张纸。
// 重绘只改字与样子，不换节点、不挪章签：换了、挪了，刚点过的那一枚就丢了焦点，悬停的样子也断了。
import { h } from '../../core/dom.js';
import { CHAPTERS, MISC, GLANCE, chapterKeys } from '../model/catalog.js';
import { essentials } from '../model/glance.js';
import { adminTrees, flattenTree } from '../model/dialect.js';
import * as start from '../../adapter/workshop-start.js';
import { chapterFill, pagesOf, pageAt, MISSING } from './chapter.js';

const cnt = (n) => String(n);   // 工坊里的数是数据：一律阿拉伯数字，窄处也排得下

// 章名旁的小字：这一章里最要紧的一个数
function gist(sc, c) {
  if (c.id === GLANCE.id) {
    let entry = null;
    try { entry = start.loaded() ? start.inspect(sc) : null; } catch (_err) { entry = null; }
    const lack = essentials(sc, entry).filter((it) => it.need === 'must' && it.ok === false).length;
    return lack ? '缺 ' + cnt(lack) + ' 件' : entry ? '可开局' : '……';
  }
  if (c.id === 'peopleLineages' && Array.isArray(sc.characters)) return cnt(sc.characters.length) + ' 人';
  if (c.id === 'factionsSociety' && Array.isArray(sc.factions)) return cnt(sc.factions.length) + ' 方';
  if (c.id === 'eventsChronicle' && Array.isArray(sc.events)) return cnt(sc.events.length) + ' 事';
  if (c.id === 'adminMap') {
    let n = 0;
    for (const t of adminTrees(sc)) n += flattenTree(t.nodes).length;
    if (n) return cnt(n) + ' 处';
  }
  return cnt(chapterKeys(sc, c.id).present.length) + ' 项';
}

const write = (node, text) => { if (node.textContent !== text) node.textContent = text; };

// go：外壳的 navigate
export function createRail({ go }) {
  const el = h('nav.ws-rail', { 'aria-label': '目录', onkeydown: (e) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    const all = [...el.querySelectorAll('button')];
    const i = all.indexOf(document.activeElement);
    if (i < 0) return;
    e.preventDefault();
    all[Math.max(0, Math.min(all.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1)))].focus();
  } });
  const slips = new Map();                       // 章 → { b, g }
  const box = h('div.ws-pages', { role: 'group' });
  let rows = new Map(), boxOf = '';              // 当前章的各页 → { b, t, n }

  function paintSlip(sc, ui, c) {
    let s = slips.get(c.id);
    if (!s) {
      const g = h('small');
      s = { g, b: h('button', { type: 'button', onclick: () => go({ chapter: c.id }) }, h('b', c.short), g) };
      slips.set(c.id, s);
      el.append(s.b);
    }
    const on = ui.chapter === c.id;
    const lack = c.id === GLANCE.id || c.id === MISC.id ? 0 : chapterFill(sc, c.id).missing.length;
    s.b.className = 'ws-slip' + (c.id === GLANCE.id ? ' glance' : '') + (on ? ' on' : '') + (lack ? ' gap' : '');
    if (on) s.b.setAttribute('aria-current', 'true'); else s.b.removeAttribute('aria-current');
    write(s.g, lack ? '缺 ' + cnt(lack) + ' 项' : gist(sc, c));
    return s.b;
  }

  function paintPages(sc, ui, c) {
    const pages = pagesOf(sc, c.id), at = pageAt(sc, ui, c.id);
    if (boxOf !== c.id) { rows = new Map(); boxOf = c.id; box.replaceChildren(); }
    const list = pages.map((p) => {
      let r = rows.get(p.id);
      if (!r) {
        const t = h('span'), n = h('small');
        r = { t, n, b: h('button', { type: 'button', onclick: () => go({ chapter: c.id, key: p.id }) }, t, n) };
        rows.set(p.id, r);
      }
      const on = p.id === at;
      r.b.className = 'ws-pg' + (p.id === MISSING ? ' miss' : '') + (on ? ' on' : '');
      if (on) r.b.setAttribute('aria-current', 'page'); else r.b.removeAttribute('aria-current');
      write(r.t, p.title);
      write(r.n, p.count == null ? '' : cnt(p.count));
      return r.b;
    });
    if (list.length !== box.children.length || list.some((b, i) => box.children[i] !== b)) box.replaceChildren(...list);
    return pages.length > 1;
  }

  function paint(sc, ui) {
    if (!sc) { el.replaceChildren(); slips.clear(); boxOf = ''; return; }
    const misc = chapterKeys(sc, MISC.id).present.length > 0;
    for (const c of [GLANCE].concat(CHAPTERS, misc ? [MISC] : [])) {
      const b = paintSlip(sc, ui, c);
      if (ui.chapter !== c.id) continue;
      if (c.id !== GLANCE.id && paintPages(sc, ui, c)) { if (b.nextSibling !== box) b.after(box); } else box.remove();
    }
    if (!misc && slips.has(MISC.id)) { slips.get(MISC.id).b.remove(); slips.delete(MISC.id); }
  }
  // 目录比窗口长时，把眼下这一页卷进来
  const reveal = () => el.querySelector('.ws-pg.on, .ws-slip.on')?.scrollIntoView({ block: 'nearest' });
  return { el, paint, reveal };
}
