// 剧本工坊 · 目录：漆案左手一函书，平摞着，书根朝外，一册一章，章名题在书根上。眼下那一册抽了出来，连着右边摊开的那叶，底下是它的目录。
// 重绘只改字与样子，不换节点、不挪章签：换了、挪了，刚点过的那一枚就丢了焦点，悬停的样子也断了。
import { h } from '../../core/dom.js';
import { CHAPTERS, MISC, GLANCE, chapterKeys, chapterFill } from '../model/catalog.js';
import { essentials, lackMust } from '../model/glance.js';
import { adminTrees, flattenTree, mapCells } from '../model/dialect.js';
import * as start from '../../adapter/workshop-start.js';
import { pagesOf, pageAt, MISSING } from './chapter.js';

const cnt = (n) => String(n);   // 工坊里的数是数据：一律阿拉伯数字，窄处也排得下

// 章名旁的小字：这一章里最要紧的一个数。总览写能不能开局，与它天头上那句话同一个说法：缺几件、体检说几样挡着（ui.held）
function gist(sc, c, ui) {
  if (c.id === GLANCE.id) {
    let entry = null;
    try { entry = start.loaded() ? start.inspect(sc) : null; } catch (_err) { entry = null; }
    const lack = lackMust(essentials(sc, entry)).length;
    return lack ? '缺 ' + cnt(lack) + ' 件' : ui.held ? '挡 ' + cnt(ui.held) + ' 样' : entry && ui.held !== null ? '可开局' : '……';
  }
  if (c.id === 'peopleLineages' && Array.isArray(sc.characters)) return cnt(sc.characters.length) + ' 人';
  if (c.id === 'factionsSociety' && Array.isArray(sc.factions)) return cnt(sc.factions.length) + ' 方';
  if (c.id === 'eventsChronicle' && Array.isArray(sc.events)) return cnt(sc.events.length) + ' 事';
  if (c.id === 'adminMap') {
    // 数的是州县，与舆图页上写的同一个数；还没有图的，数区划最底下一层，省道不另算
    const n = mapCells(sc) || adminTrees(sc).reduce((s, t) => s + flattenTree(t.nodes).filter((x) => !x.children.length).length, 0);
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
  let rows = new Map(), boxOf = '', out = '';    // 当前章的各页 → { b, t, n }；眼下抽出来的是哪一册

  // 国师动到这里几处，还没落的：平时的那个小数先让开，换成朱字（章上是夹在书里的一枚纸签）；都舍了的淡下去
  function mark(node, usual, yi, pages) {
    const t = yi && pages.length ? yi.tally(pages.flatMap((p) => p.keys || [p.id])) : null;
    node.hidden = !t;
    usual.hidden = !!t;
    if (!t) return;
    write(node, '改 ' + cnt(t.n || t.of));
    node.classList.toggle('off', !t.n);
  }

  function paintSlip(sc, ui, c, yi) {
    let s = slips.get(c.id);
    if (!s) {
      const g = h('small'), y = h('em.ws-yn');
      s = { g, y, b: h('button', { type: 'button', onclick: () => go({ chapter: c.id }) }, h('b', c.short), y, g) };
      slips.set(c.id, s);
      el.append(s.b);
    }
    const on = ui.chapter === c.id;
    const lack = c.id === GLANCE.id || c.id === MISC.id ? 0 : chapterFill(sc, c.id).missing.length;
    const said = lack ? '缺 ' + cnt(lack) + ' 项' : gist(sc, c, ui);
    s.b.className = 'ws-slip' + (c.id === GLANCE.id ? ' glance' : '') + (on ? ' on' : '') + (/^[缺挡]/.test(said) ? ' gap' : '');
    if (on) s.b.setAttribute('aria-current', 'true'); else s.b.removeAttribute('aria-current');
    write(s.g, said);
    mark(s.y, s.g, yi, !yi || c.id === GLANCE.id ? [] : pagesOf(sc, c.id));
    return s.b;
  }

  function paintPages(sc, ui, c, yi) {
    const pages = pagesOf(sc, c.id), at = pageAt(sc, ui, c.id);
    if (boxOf !== c.id) { rows = new Map(); boxOf = c.id; box.replaceChildren(); }
    const list = pages.map((p) => {
      let r = rows.get(p.id);
      if (!r) {
        const t = h('span'), n = h('small'), y = h('em.ws-yn');
        r = { t, n, y, b: h('button', { type: 'button', onclick: () => go({ chapter: c.id, key: p.id }) }, t, y, n) };
        rows.set(p.id, r);
      }
      const on = p.id === at;
      mark(r.y, r.n, yi, [p]);
      r.b.className = 'ws-pg' + (p.id === MISSING ? ' miss' : '') + (on ? ' on' : '') + (r.y.hidden ? '' : ' yi');
      if (on) r.b.setAttribute('aria-current', 'page'); else r.b.removeAttribute('aria-current');
      write(r.t, p.title);
      write(r.n, p.count == null ? '' : cnt(p.count));
      return r.b;
    });
    if (list.length !== box.children.length || list.some((b, i) => box.children[i] !== b)) box.replaceChildren(...list);
    return pages.length > 1;
  }

  // 换了一册：目录收在旧处、展在新处，底下几册的位置都要变。先记下各册原在哪，摆定之后从原处滑过去，不是一跳
  function settle(change) {
    const books = document.documentElement.dataset.motion === 'less' ? [] : [...slips.values()].map(({ b }) => [b, b.getBoundingClientRect().top]);
    change();
    for (const [b, was] of books) {
      const d = was - b.getBoundingClientRect().top;
      if (d && b.isConnected) b.animate([{ translate: '0 ' + d + 'px' }, { translate: '0 0' }], { duration: 260, easing: 'cubic-bezier(.2, .8, .3, 1)' });
    }
  }

  // yi：国师等着取舍的那份折子（agent/onpage.js），没有是 null
  function paint(sc, ui, yi = null) {
    if (!sc) { el.replaceChildren(); slips.clear(); boxOf = out = ''; return; }
    if (out && out !== ui.chapter) settle(() => stack(sc, ui, yi)); else stack(sc, ui, yi);
    out = ui.chapter;
  }

  function stack(sc, ui, yi) {
    const misc = chapterKeys(sc, MISC.id).present.length > 0;
    for (const c of [GLANCE].concat(CHAPTERS, misc ? [MISC] : [])) {
      const b = paintSlip(sc, ui, c, yi);
      if (ui.chapter !== c.id) continue;
      if (c.id !== GLANCE.id && paintPages(sc, ui, c, yi)) { if (b.nextSibling !== box) b.after(box); } else box.remove();
    }
    if (!misc && slips.has(MISC.id)) { slips.get(MISC.id).b.remove(); slips.delete(MISC.id); }
  }
  // 目录比窗口长时，把眼下这一页卷进来
  const reveal = () => el.querySelector('.ws-pg.on, .ws-slip.on')?.scrollIntoView({ block: 'nearest' });
  return { el, paint, reveal };
}
