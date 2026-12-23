// 国师席 · 笺上的两样快法：点名、办事。
// 点名：笺上写到的人、方、地、官、兵，凡这一卷里有的，名下一道朱线——国师认得是哪一处，话交过去时连去处一道交（model/names.js）。
//   名字记不全、同名的几处要分清的，打「@」从单子里挑，挑定了只留名字。
// 办事：打头一个「/」，列出席上会办的几样；写在后面的字归它（「/审阅 只看北边」）。中文键盘上「/」常打出「、」，打头的也算。
// 两张单子从版框上沿翻开，光标一直在笺上：↑↓ 挑、回车（或 Tab）定、Esc 罢了。
import { h, replaceChildren as put } from '../../core/dom.js';
import { hitList, nameLine } from '../views/hits.js';
import { suggest, pickOf } from '../model/names.js';
import { wordsOf } from '../model/register.js';

const LEAD = 6, REST = 3, ALL = 14;   // 「@」的单子：统共不过这么多行的全列；多的，头一类先列六行，别的各三行，再写几个字就窄了
const SPAN = 16;                      // 「@」后面写了这么多字还没挑，就当是平常写的一个「@」
const STOP = /[\s@＠，。；：、！？,.;:!?（）()「」《》]/;

// 光标前头正写着哪一样：{ kind: 'do', from, q } 打头的「/」；{ kind: 'at', from, q } 一个「@」；都不是 → null
export function writingAt(text, caret) {
  const before = text.slice(0, caret), act = /^[/／、]([^\s/／]*)$/.exec(before);
  if (act) return { kind: 'do', from: 0, q: act[1] };
  const from = Math.max(before.lastIndexOf('@'), before.lastIndexOf('＠')), q = before.slice(from + 1);
  return from >= 0 && q.length <= SPAN && !STOP.test(q) && !/[\w.]$/.test(before.slice(0, from)) ? { kind: 'at', from, q } : null;   // 「名@某处」是信箱，不算
}

// 笺上的话打头是不是「/ 某一样」：{ act, words, head（那几个字有多长） }。中文名后头不必空格（「/问谁最忠心」），拼音的要空格或到头
export function actIn(text, acts) {
  const m = /^\s*[/／、]/.exec(text);
  if (!m) return null;
  const rest = text.slice(m[0].length), low = rest.toLowerCase();
  const act = acts.filter((a) => rest.startsWith(a.label)).sort((a, b) => b.label.length - a.label.length)[0];
  if (act) return { act, words: rest.slice(act.label.length).trim(), head: m[0].length + act.label.length };
  const word = /^[a-z]+(?=\s|$)/.exec(low), by = word && acts.find((a) => a.key === word[0]);
  return by ? { act: by, words: rest.slice(word[0].length).trim(), head: m[0].length + word[0].length } : null;
}

// o：{ input 笺, book() 眼下的名册（没开卷的为 null）, sc() 名册照的那一份稿子, recent() 近来看过的几处的路径, page() 翻开着哪一页,
//      acts() 会办的几样 [{ group, label, key（拼音）, brief, need（要写上话才办）, more（后面可以接着写）, off（眼下办不了的缘由）, run(话) }],
//      pane: { show(几个节点), hide(), shown() }, wrote() 笺上的字动过了 }
export function createCalling(o) {
  const { input, pane } = o;
  const layer = h('div.ag-zhu', { 'aria-hidden': 'true' });
  const list = hitList(input, '从这一卷里挑', 'ag-hit'), foot = h('footer.ws-pick-foot', { onmousedown: (e) => e.preventDefault() });
  let picks = [], now = null, hush = '';   // 挑过的几处；正写着的那一样；Esc 罢掉的是哪一个（接着写不再翻开）
  let shown = [];                          // 办事的单子上指得到的一行行是哪几样
  let empty = false;                       // 单子上一行也没有
  const markOf = (w) => w.kind + w.from;
  const caret = () => input.selectionStart ?? input.value.length;

  // ---------- 名下的线 ----------
  function paint() {
    const text = input.value, book = text.trim() ? o.book() : null;
    if (!book) { put(layer); return; }
    const act = actIn(text, o.acts()), out = [];
    let i = 0;
    if (act) { out.push(h('b', text.slice(0, act.head))); i = act.head; }
    for (const f of book.find(text, picks)) { if (f.at < i) continue; out.push(text.slice(i, f.at), h('u', f.text)); i = f.at + f.text.length; }
    if (!i) { put(layer); return; }
    put(layer, out, text.slice(i) + '\u200b');   // 末了垫一个不占地方的字：话以换行收尾时，这一层与笺一样高
    layer.scrollTop = input.scrollTop;
  }
  input.addEventListener('scroll', () => { layer.scrollTop = input.scrollTop; });
  // 字多了笺旁出滚条，写字的地方窄一条：这一层跟着窄，两边才在同一处换行
  if (typeof ResizeObserver === 'function') new ResizeObserver(() => { layer.style.width = input.clientWidth + 'px'; }).observe(input);

  // ---------- 单子 ----------
  function look() {
    const was = now, w = o.book() ? writingAt(input.value, caret()) : null;
    if (!w || markOf(w) !== hush) hush = '';
    now = hush ? null : w;
    if (now && (!was || was.kind !== now.kind || was.q !== now.q)) list.top();
    if (now) draw(); else close();
  }
  function close() { now = null; if (pane.shown()) pane.hide(); input.removeAttribute('aria-activedescendant'); }
  function draw() {
    list.clear();
    const rows = now.kind === 'at' ? names() : deeds();
    if (!rows) { close(); return; }
    put(list.el, rows);
    if (!pane.shown()) pane.show([list.el, foot]);
    list.settle();
  }
  function names() {
    const words = wordsOf(now.q), groups = suggest(o.book(), now.q, { recent: o.recent(), page: o.page() });
    empty = !groups.length;
    // 名字写全了又往下写：不必挑，单子收起
    if (empty && (now.q.length > 6 || o.book().find(now.q).some((f) => !f.at))) return null;
    const few = groups.reduce((n, g) => n + g.places.length, 0) <= ALL, cut = groups.some((g, i) => !few && g.places.length > (i ? REST : LEAD));
    put(foot, h('small', cut ? '还有许多，再写几个字就窄了' : now.q ? '↑↓ 挑 · 回车写上' : '接着写：人、势力、州县、官职、兵马'));
    if (empty) return h('p.ws-pick-none', '这一卷里没有「' + now.q + '」。');
    return groups.map((g, i) => list.group(g.kind, g.places.slice(0, few ? undefined : i ? REST : LEAD).map((p) => list.row('', () => pick(p), nameLine(p, words)))));
  }
  function deeds() {
    const q = now.q.toLowerCase(), groups = new Map();
    for (const a of o.acts()) if (!q || a.label.includes(now.q) || a.key.startsWith(q)) { if (!groups.has(a.group)) groups.set(a.group, []); groups.get(a.group).push(a); }
    shown = [...groups.values()].flat().filter((a) => !a.off);
    empty = !groups.size;
    if (empty) return null;   // 不是要办哪一样（「/etc」之类），照平常的话写
    put(foot, h('small', '↑↓ 挑 · 回车办 · Tab 接着写'));
    return [...groups].map(([kind, all]) => list.group(kind, all.map((a) => list.row('', a.off ? null : () => take(a), [h('b', a.label), h('small', a.off || a.brief)]))));
  }

  // ---------- 挑定 ----------
  // 从第 from 个字到光标，换成这几个字：走浏览器自己的写入，Ctrl+Z 退得回来
  function write(from, text) {
    const to = caret();
    input.focus();
    input.setSelectionRange(from, to);
    if (!(document.execCommand && document.execCommand('insertText', false, text))) {
      input.value = input.value.slice(0, from) + text + input.value.slice(to);
      input.setSelectionRange(from + text.length, from + text.length);
      wrote();
    }
  }
  // 同名的不止一处，名字后头括上是哪一处的：人看得明白，国师也看得明白
  function pick(place) {
    const apart = o.book().apart(place), p = pickOf(o.sc(), place, apart);
    picks = picks.filter((x) => x.text !== p.text || x.sub !== p.sub).concat(p);
    write(now.from, place.text + (apart ? '（' + apart + '）' : ''));
    close();
  }
  // 办一样：后头已有字的，当它的话；还没有而非写不可的、按 Tab 的，先把名字写全，等后面的字；别的当场就办
  function take(a, wait = false) {
    if (!a) return;   // 单子上眼下没有一样办得了
    const rest = input.value.slice(caret()).trim();
    if ((a.need && !rest) || (wait && a.more)) { write(0, '/' + a.label + ' '); close(); return; }
    close();
    a.run(rest);
  }
  function wrote() { paint(); o.wrote(); }

  // ---------- 键盘 ----------
  // 这一下归单子管了没有
  function onkey(e) {
    if (!pane.shown() || !now || e.isComposing || e.keyCode === 229) return false;
    const plain = !e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey;
    if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && plain && !empty) { e.preventDefault(); list.move(e.key === 'ArrowDown' ? 1 : -1); return true; }
    if ((e.key === 'Enter' || e.key === 'Tab') && plain && !empty) {
      e.preventDefault();
      if (e.key === 'Tab' && now.kind === 'do') take(shown[list.at()], true); else list.run();
      return true;
    }
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); hush = markOf(now); close(); return true; }
    return false;
  }
  input.addEventListener('keyup', (e) => { if (/^(?:Arrow(?:Left|Right)|Home|End)$/.test(e.key) && (now || pane.shown())) look(); });
  input.addEventListener('blur', () => { if (document.activeElement !== input && pane.shown()) close(); });
  input.addEventListener('focus', paint);   // 走开的工夫稿子改过：名字重认一遍

  return {
    layer, paint, onkey, close,
    typed(e) {
      picks = picks.filter((p) => input.value.includes(p.text));   // 删掉了的，往后再写到同一个名字从头认起
      paint();
      if (!e || !e.isComposing) look();
    },
    // 替人打上「@」或「/」，单子就翻开（笺下那两句提示按得）。「/」总在打头，笺上已有的字归挑定的那一样
    open(ch) {
      input.focus();
      const w = writingAt(input.value, caret());
      if (ch === '/' && /^[/／、]/.test(input.value)) input.setSelectionRange(1, 1);
      else if (ch === '/') { input.setSelectionRange(0, 0); write(0, ch); }
      else if (!w || w.kind !== 'at' || w.q) write(caret(), ch);
      hush = '';
      look();
    },
    acting: () => actIn(input.value, o.acts()),
    picks: () => picks.slice(),
    keep(list) { picks = list.slice(); }
  };
}
