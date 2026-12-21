// 国师席 · 改动折子怎么画：按条目归组，一处一处取舍。舆图的几笔自成一组，改法相同的（都从甲划给乙）并成一捆，地名一枚一枚各自取舍；
// 国师想记下的记忆、技能另成一组。这里只管画、只记取舍（off、fxOff 两个 Set 是席上给的），落不落、怎么落在 dock.js。
import { h, replaceChildren as put } from '../../core/dom.js';
import { countByType, preview, textDiff, clipped, CLIP_BEFORE, CLIP_AFTER } from '../model/folio.js';
import { groupsOf } from './mapwork.js';
import { readable } from './steps.js';

const BUNDLE = 3;     // 改法相同的几处，够三处就并成一捆
const PLACES = 18;    // 一捆先列这么多地名，余的点开再看
const INLINE = 14;    // 改前改后都不过这么长的，排在一行里
const uniq = (arr) => [...new Set(arr)];
const linkBtn = (label, title, run, extra = '') => h('button.ag-link' + extra, { type: 'button', title, onclick: (e) => { e.preventDefault(); e.stopPropagation(); run(e); } }, label);

// 舆图的几笔：改的是同一样、改前改后也相同的并成一捆；动地界的（只有一句话）各自一行
function unitsOf(rows) {
  const by = new Map();
  for (const r of rows) {
    const k = r.note ? '#' + r.idx : JSON.stringify([r.what, r.before, r.after]);
    if (!by.has(k)) by.set(k, []);
    by.get(k).push(r);
  }
  return [...by.values()].flatMap((list) => (list.length >= BUNDLE ? [list] : list.map((r) => [r])));
}

// o：{ work（mapwork.js 的 layOut）, fx（commit.js 的 effectRows）, off（Set：舍掉的第几处）, fxOff（Set：舍掉的那几条的编号）,
//      doubt(d) → { reason } | null, applyLabel, look(pos) → 翻到那一处的动作 | null, onpaint, oncommit, ondiscard }
// → { el, note, acts, all(take), drop(idxs), settle(), reset() }
export function createSheet(o) {
  const { work, fx, off, fxOff } = o;
  const { entries } = work;
  const every = entries.map((_d, i) => i), groups = groupsOf(work);
  const views = [];      // 折子上的每一枚勾：它管哪几处
  let settled = false;

  // ---------- 取舍 ----------
  const verb = o.applyLabel || '落笔';
  const goBtn = h('button.ws-pb.zhu', { type: 'button', onclick: () => o.oncommit() });
  const dropBtn = h('button.ws-pb', { type: 'button', onclick: () => o.ondiscard() }, '放弃');
  function sync() {
    for (const v of views) {
      const on = v.ids.filter((id) => !v.set.has(id)).length;
      v.box.checked = on === v.ids.length;
      v.box.indeterminate = on > 0 && on < v.ids.length;
    }
    const n = entries.length - off.size, m = fx.length - fxOff.size;
    goBtn.textContent = n ? verb + ' ' + n + ' 处' + (m ? ' · 记下 ' + m + ' 条' : '') : m ? '记下 ' + m + ' 条' + (entries.length ? '（稿子不动）' : '') : verb + ' 0 处';
    goBtn.disabled = !n && !m;
    if (!settled) o.onpaint();
  }
  // 拆不开的那一种（work.whole）：动一处就是动全部
  function mark(set, ids, take) {
    for (const id of work.whole && set === off ? every : ids) { if (take) set.delete(id); else set.add(id); }
    sync();
  }
  function tick(set, ids, title) {
    const box = h('input', { type: 'checkbox', title: title || null, disabled: settled, onclick: (e) => { e.stopPropagation(); mark(set, ids, box.checked); } });
    const on = ids.filter((id) => !set.has(id)).length;
    box.checked = on === ids.length;
    box.indeterminate = on > 0 && on < ids.length;
    views.push({ set, ids, box });
    return box;
  }
  const all = (take) => { mark(off, every, take); mark(fxOff, fx.map((r) => r.id), take); };

  // ---------- 一行 ----------
  const shaky = (idx) => o.doubt(entries[idx]);
  const tag = (idx) => { const u = shaky(idx); return u ? h('em', { title: u.reason || '国师自己标了没把握' }, '待核') : null; };
  const look = (pos, title = '在主案上翻到这一处') => { const run = pos && o.look(pos); return run ? linkBtn('看', title, run) : null; };
  // 改前、改后两截。名目列（派系、特性一类）只列去了的、添了的
  function values(r) {
    if (r.note) return h('span.ag-rv', h('span', r.note));
    const was = r.type === 'added' || (r.list && !r.before) ? null : preview(r.before, CLIP_BEFORE);
    const now = r.type === 'removed' || (r.list && !r.after) ? null : preview(r.after, CLIP_AFTER);
    return h('span.ag-rv' + ([was, now].every((s) => s == null || (s.length <= INLINE && !s.includes('\n'))) ? '.inline' : ''), was == null ? null : h('s', was), now == null ? null : h('ins', now));
  }
  function row(r) {
    const rv = values(r);
    // 长文（润色、续写）截短了看不出改在哪：「全文」摊开，逐字对照，删的划掉、添的衬绿
    const full = clipped(r.before, r.after) ? linkBtn('全文', '摊开全文，逐字对照', () => {
      const on = !el.classList.contains('full');
      el.classList.toggle('full', on);
      full.textContent = on ? '收起' : '全文';
      if (on && !rv.dataset.full) {
        rv.dataset.full = '1';
        rv.append(h('span.ag-full', textDiff(r.type === 'added' ? '' : r.before, r.type === 'removed' ? '' : r.after).map((x) => (x.op === '=' ? x.s : h(x.op === '-' ? 'del' : 'ins', x.s)))));
      }
    }, '.ag-fullbtn') : null;
    const el = h('label.ag-row.' + r.type + (r.list ? '.list' : ''), tick(off, [r.idx]), h('span.ag-rl', r.label, tag(r.idx), full), rv);
    return el;
  }

  // ---------- 舆图 ----------
  const posOfRow = (r) => entries[r.idx].at;
  function place(r) {
    return h('label.ag-row.atlas', tick(off, [r.idx]),
      h('span.ag-rl', h('b', r.place), r.what, tag(r.idx), look(posOfRow(r), '在舆图上看这一处')), values(r));
  }
  function bundle(list) {
    const chip = (r) => h('label.ag-pl' + (shaky(r.idx) ? '.shaky' : ''), { title: shaky(r.idx) ? '国师自己标了没把握' + (shaky(r.idx).reason ? '：' + shaky(r.idx).reason : '') : '勾去就不改这一处' }, tick(off, [r.idx]), h('span', r.place));
    const rest = list.length - PLACES;
    const more = rest > 0 ? linkBtn('全部 ' + list.length + ' 处', '把余下的 ' + rest + ' 处也列出来', () => { more.replaceWith(...list.slice(PLACES).map(chip)); }) : null;
    return h('div.ag-bundle',
      h('label.ag-row.atlas', tick(off, list.map((r) => r.idx), '这一捆全取／全舍'),
        h('span.ag-rl', h('b', list[0].what), h('small', list.length + ' 处'), look(posOfRow(list[0]), '在舆图上看')), values(list[0])),
      h('div.ag-places', list.slice(0, PLACES).map(chip), more));
  }
  const atlasRows = (g) => [...unitsOf(g.rows).map((list) => (list.length > 1 ? bundle(list) : place(list[0]))),
    g.also.length ? h('p.ag-also', '随着图一并改好的：' + g.also.join('、') + '。跟着上面的取舍走，不必另挑。') : null];

  // ---------- 一组 ----------
  const GIST = { added: '新增', removed: '删去' };
  function groupEl(g) {
    const n = g.rows.filter((r) => shaky(r.idx)).length;
    const body = h('div.ag-rows');
    const det = h('details.ag-g' + (g.atlas ? '.atlas' : ''), { open: groups.length <= 3 || (g.atlas && unitsOf(g.rows).length <= 6) },
      h('summary', tick(off, g.rows.map((r) => r.idx), '这一组全取／全舍'), h('span.ag-gt', g.title),
        h('small', (GIST[g.status] || g.rows.length + (g.atlas ? ' 笔' : ' 处')) + (n ? ' · 待核' + (g.rows.length > 1 ? ' ' + n : '') : '')), g.atlas ? null : look(g.pos)),
      body);
    const fill = () => { if (!body.childElementCount) put(body, g.atlas ? atlasRows(g) : g.rows.map(row)); };
    if (det.open) fill();
    det.addEventListener('toggle', () => { if (det.open) fill(); });
    return det;
  }
  // 想记下的：一条一行，勾去的不存；正文点开看
  const fxEl = fx.length ? h('details.ag-g.ag-fx', { open: true },
    h('summary', tick(fxOff, fx.map((r) => r.id), '这一组全取／全舍'), h('span.ag-gt', '国师想记下'), h('small', fx.length + ' 条')),
    h('div.ag-rows', fx.map((r) => h('div.ag-row.fx', h('label', tick(fxOff, [r.id]), h('span.ag-rl', r.name, h('em', r.tag))),
      r.note ? h('span.ag-rv', r.note) : null,
      r.body ? h('details.ag-fxbody', h('summary', '正文'), h('p', r.body)) : null))),
    h('p.ag-dim', '存在本机，往后共事国师按需想起；随这份折子落下才存，放弃就不存。存下了 Ctrl+Z 撤不回；不要了，点笺下右边那一圈，在「会话上下文」里删。')) : null;

  // ---------- 折子 ----------
  const c = countByType(entries.filter((d) => d.type !== 'atlas'));
  const gist = [c.added ? '新增 ' + c.added : '', c.changed ? '修改 ' + c.changed : '', c.removed ? '删去 ' + c.removed : '', work.maps.length ? '舆图 ' + work.maps.length + ' 笔' : '',
    fx.length ? '记下 ' + fx.length : '', entries.length ? '' : '稿子不动'].filter(Boolean).join(' · ');
  const links = [linkBtn('全取', '每一处都要', () => all(true)), linkBtn('全舍', '一处都不要', () => all(false))];
  const el = h('section.ag-folio', h('header', h('b', entries.length ? '改动折子' : '折子'), h('small', gist), links),
    work.whole ? h('p.ag-also', '这回舆图上的改动与别处缠在一起，拆不开：要么全取，要么全舍。') : null, groups.map(groupEl), fxEl);
  const note = h('div.ag-note');
  const acts = h('div.ag-acts.stick', goBtn, dropBtn);
  sync();
  return {
    el, note, acts, all,
    drop: (idxs) => mark(off, idxs, false),
    // 落了、放弃了：取舍定下来，不再可勾（没展开过的组，展开时也是定下来的样子）
    settle() {
      settled = true;
      for (const i of el.querySelectorAll('input')) i.disabled = true;
      for (const b of links) b.hidden = true;
      el.classList.add('settled');
    },
    reset() { put(acts, goBtn, dropBtn); sync(); }
  };
}

// 校验差量：只认这次新带来的问题；剧本原有的折起来。v：commit.js 的 verdictOf；names：编号 → 名字；onfix(text)：把「修掉这些」写上笺
export function verdictView(v, names, onfix) {
  const said = (arr) => uniq(arr.map((x) => readable(x, names)));
  const list = (arr, n) => { const rows = said(arr); return [h('ul', rows.slice(0, n).map((x) => h('li', x))), rows.length > n ? h('small', '还有 ' + (rows.length - n) + ' 处') : null]; };
  const fixChip = (arr) => h('div.ag-chips', h('button', { type: 'button', onclick: () => onfix('把这次改动带来的这些问题修掉：\n' + said(arr).slice(0, 12).map((x) => '- ' + x).join('\n')) }, '让国师修掉这些'));
  const parts = [];
  if (v.blocking.length) {
    parts.push(h('div.ag-val.bad', h('b', '这次改动带来 ' + said(v.blocking).length + ' 处新问题，会拦住落笔'), list(v.blocking, 8),
      h('p.ag-dim', '去掉惹出问题的那几条再落，或让国师接着修。'), fixChip(v.blocking.concat(v.warn))));
  }
  if (v.warn.length) {
    parts.push(h('div.ag-val.warn', h('b', (v.blocking.length ? '另有 ' : '带来 ') + said(v.warn).length + ' 处新提示，不拦落笔'), list(v.warn, 6), v.blocking.length ? null : fixChip(v.warn)));
  }
  if (!parts.length) parts.push(h('div.ag-val.ok', h('span', v.old.length ? '没有带来新问题' : '校验通过')));
  return h('div.ag-vals', parts, v.old.length ? h('details.ag-old', h('summary', '剧本原有 ' + v.old.length + ' 处提示，与这次改动无关'), list(v.old, 60)) : null);
}
