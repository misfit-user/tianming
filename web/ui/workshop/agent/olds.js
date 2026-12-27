// 国师席 · 旧话：这一卷上跟国师说过的一段段话。一天一天排开，点开就从那里接着说；话里说过什么寻得着，改得了名，删得掉。
// 存在哪儿、怎么存见 talks.js；这里只摆单子。
import { h, replaceChildren as put } from '../../core/dom.js';
import { dayOf, hourOf } from '../model/days.js';
import { oweOf, quoteOf } from '../model/talk.js';
import { wordsOf } from '../model/register.js';
import { fold } from '../model/hanzi.js';
import { lit } from '../views/hits.js';
import { linkBtn } from './values.js';
import { overlay } from './overlay.js';

const MANY = 6;   // 攒到这么多段，才摆出寻话的一格
const msg = (err) => String((err && err.message) || err || '未知错误');

// o：{ list() → 一段段的摘要（近的在前）, words() → 编号 → 说过的话, here() 眼下这一段的编号, busy() 国师正忙着,
//      open(编号)、rename(编号, 名)、drop(编号)、home() 键盘归到笺上；ready、onshow 见 overlay.js }
export function createOlds(o) {
  const find = h('input.ws-search', { placeholder: '寻说过的话', spellcheck: 'false', 'aria-label': '寻说过的话', oninput: () => seek(),
    onkeydown: (e) => { if (e.key === 'Escape' && find.value) { e.stopPropagation(); find.value = ''; seek(); } } });
  const seekRow = h('div.ag-seek', { hidden: true }, find), list = h('div.ag-lgs');
  const pane = overlay('旧话', { ready: o.ready, onshow: o.onshow, onopen: (pinned) => { find.value = ''; put(list); refresh().then(() => { if (!pinned && !seekRow.hidden) find.focus(); }); } }, seekRow, list);
  let all = [], said = null, goes = [];   // 摘要；各段说过的话（寻的时候才取）；摆着的一行行
  let busy = false, late = false;         // 正就着哪一行改名、问删不删；这工夫有了新的，等办完再摆

  async function refresh() {
    if (pane.el.hidden) return;
    late = false;
    const still = pane.fetching();
    let rows;
    try { rows = await o.list(); } catch (err) { if (still()) put(list, h('p.ag-dim', '旧话读不出：' + msg(err))); return; }
    if (!still()) return;
    if (busy) { late = true; return; }   // 正改着哪一行：等办完再摆
    all = rows;
    said = null;
    seekRow.hidden = all.length < MANY;
    pane.sum.textContent = all.length ? all.length + ' 段' : '';
    paint();
  }
  // 头一回寻，才把各段说过的话取来
  async function seek() {
    if (find.value.trim() && !said) {
      const got = o.words();
      said = new Map();
      try { said = await got; } catch (err) { console.warn('[workshop] 旧话里寻不了', err); }
    }
    paint();
  }
  function paint() {
    const words = wordsOf(find.value), days = new Map(), top = list.scrollTop, held = goes.includes(document.activeElement) && document.activeElement.dataset.id;
    goes = [];
    for (const m of all) {
      const name = fold(m.title), text = (words.length && said && said.get(m.id)) || '', rest = words.filter((w) => !name.includes(w));   // 名上没有的，要到话里寻
      if (rest.length && !rest.every((w) => fold(text).includes(w))) continue;
      const day = dayOf(m.said);
      if (!days.has(day)) days.set(day, []);
      days.get(day).push(row(m, words, rest.length ? quoteOf(text, rest) : ''));
    }
    put(list, days.size ? [...days].map(([day, rows]) => h('section', h('h4', day), rows))
      : h('div.ag-lgnone', words.length ? h('b', '没说过') : [h('b', '还没有旧话'), h('p', '跟国师说过的每一段话都留在这里，随时翻得出来，接着往下说。')]));
    list.scrollTop = top;
    if (held) goes.find((x) => x.dataset.id === held)?.focus({ preventScroll: true });   // 键盘原在这一行上的，还在这一行
  }

  function row(m, words, quote) {
    const on = m.id === o.here(), owe = m.wait ? m.wait + ' 处等你取舍' : on && m.state === 'run' ? '国师正办着' : oweOf(m)[1], el = h('div.ag-jiu' + (on ? '.on' : '')), title = m.title || '没有话题';
    const facts = () => h('small', [on ? h('em', '眼下这段') : null, owe ? h('em', owe) : null, m.turns + ' 轮', m.landed ? '落过 ' + m.landed + ' 处' : null].filter(Boolean).flatMap((x, i) => (i ? [' · ', x] : [x])));
    const face = h('button', { type: 'button', title: title.length > 30 ? title : null, 'aria-current': on ? 'true' : null, dataset: { id: m.id }, onclick: () => { if (!on) o.open(m.id); else if (!pane.close()) o.home(); } },
      h('b', lit(title, words)), h('time', hourOf(m.said)), quote ? h('q', lit(quote, words)) : null, facts());
    const acts = h('span', linkBtn('改名', '给这段话另起个名', () => rename()), linkBtn('删去', '不要这段话了', () => ask()));
    const show = () => put(el, face, acts), done = () => { busy = false; if (late) refresh(); };
    // 就在这一行上改；空着、按 Esc，照旧
    function rename() {
      let over = false;
      busy = true;
      const box = h('input.ws-in', { value: m.title, 'aria-label': '这段话叫什么', onblur: () => end(true),
        onkeydown: (e) => { if (e.isComposing || (e.key !== 'Enter' && e.key !== 'Escape')) return; e.preventDefault(); e.stopPropagation(); end(e.key === 'Enter'); } });
      const end = (take) => {
        if (over) return;
        over = true;
        const name = box.value.trim();
        if (take && name && name !== m.title) { m.title = name; o.rename(m.id, name); paint(); } else show();
        done();
      };
      put(el, box, facts());
      box.focus();
      box.select?.();
    }
    function ask() {
      if (on && o.busy()) return;
      busy = true;
      const back = () => { show(); face.focus(); done(); }, no = linkBtn('留着', '', back);
      put(el, face, h('p', { onkeydown: (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); back(); } } }, h('span', m.state === 'folio' ? '连同没落的折子一起删，找不回。' : '删了找不回；落过的改动还在。'), linkBtn('删去', '', () => { busy = false; o.drop(m.id).then(refresh); }, '.warn'), no));
      no.focus();
    }
    show();
    goes.push(face);
    return el;
  }
  // ↑↓ 一段段地挪；从头一段再往上，回到寻话的那一格
  pane.el.addEventListener('keydown', (e) => {
    if ((e.key !== 'ArrowDown' && e.key !== 'ArrowUp') || e.altKey || e.ctrlKey || e.metaKey) return;
    const at = goes.indexOf(document.activeElement), to = at + (e.key === 'ArrowDown' ? 1 : -1);
    if (!goes.length || (at < 0 && document.activeElement !== find && document.activeElement !== pane.el)) return;
    e.preventDefault();
    if (to < 0) { if (!seekRow.hidden) find.focus(); } else goes[Math.min(to, goes.length - 1)].focus();
  });
  return { el: pane.el, toggle: pane.toggle, close: pane.close, pin: pane.pin, refresh };
}
