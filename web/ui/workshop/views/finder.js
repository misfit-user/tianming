// 剧本工坊 · 检索：横栏那一格就是写字的地方，写着字，底下垂一张单子（开合照 slip.js）。
// 单子像一张表：左一栏竖写是哪一类，右边一行一处。一类只写一回名，先列几条，余下的点开再列。
// 先列有名有姓的（底册），稍停再添文中写到的；脚下一枚钮把这句话交给国师——什么也没寻到，回车就是它。
import { h, replaceChildren as put } from '../../core/dom.js';
import { icon } from '../agent/icons.js';
import { register, seek, inText, wordsOf } from '../model/register.js';
import { slip } from './slip.js';

const ALL = 16, LEAD = 6, REST = 3;   // 统共不过这么多条的全列；多的，头一类先列六条，别的各三条
const PAUSE = 160;                    // 手停这么久（毫秒）才去文中寻：一卷几十万字，不必一字一寻

// 寻着的那几个字底下点朱
function lit(text, words) {
  const low = text.toLowerCase(), out = [];
  let i = 0;
  while (i < text.length) {
    let at = -1, len = 0;
    for (const w of words) { const n = low.indexOf(w, i); if (n >= 0 && (at < 0 || n < at)) { at = n; len = w.length; } }
    if (at < 0) break;
    out.push(text.slice(i, at), h('mark', text.slice(at, at + len)));
    i = at + len;
  }
  return out.concat(text.slice(i));
}
// 名在前、一句小字在后；名里合着的点在名上，名里没有的才点到小字上
function nameLine(r, words) {
  const name = r.text || '（无名）', rest = words.filter((w) => !name.toLowerCase().includes(w));
  return [h('b', lit(name, words)), r.off || r.sub ? h('small', r.off || lit(r.sub, rest)) : null];
}
const brief = (t, n) => (t.length > n ? t.slice(0, n) + '…' : t);

// o：{ sc() 眼下这一卷, page() 眼下翻开的哪一页, recent() 近来看过的几处, acts() 能办的几件事, go(去处), say() 把话交国师（没接国师席的为 null） }。
// 一行：{ kind, text, sub, find（另认哪些字）, go 或 run, off（做不了的缘由） }。还 { el, focus() }
export function createFinder(o) {
  let all = [], flat = [], at = 0;              // 底册；眼下列着的一行行，指着第几行
  let list = null, foot = null;
  let whole = new Set();                        // 点开了「还有 N 条」的几类
  let prose = null, timer = 0;                  // 文中寻到的：{ q, rows }；还没寻的为 null
  let named = 0;                                // 底册里寻到几类
  let last = '', from = null, fresh = false;    // 上回寻的字；从哪儿来的；刚点进来
  const box = h('input', { type: 'text', role: 'combobox', 'aria-label': '检索整卷', 'aria-expanded': 'false', autocomplete: 'off', spellcheck: 'false',
    placeholder: '寻人、势力、事件、官职、区划、字段',
    oninput: (e) => { if (!e.isComposing) typed(); }, oncompositionend: () => typed(), onkeydown: (e) => onkey(e) });
  const face = h('label.ws-seek', icon('search'), box, h('kbd', 'Ctrl K'));
  const q = () => box.value.trim();

  function typed() {
    clearTimeout(timer);
    at = 0;
    whole = new Set();
    prose = null;
    timer = q() ? setTimeout(read, PAUSE) : 0;
    if (s.shown()) paint(); else s.open();
  }
  function read() {
    clearTimeout(timer);
    timer = 0;
    prose = { q: q(), rows: inText(o.sc(), q()) };
    if (s.shown()) paint();
  }

  const row = (cls, run, body, cell = 'button.ws-pick-row') => {
    const i = flat.length;
    const el = h(cell + cls, { type: 'button', role: 'option', id: 'ws-hit-' + i, tabindex: '-1', onclick: run, onpointermove: () => { if (at !== i) { at = i; mark(); } } }, body);
    flat.push({ el, run });
    return el;
  };
  function paint() {
    const text = q(), words = wordsOf(text), say = o.say();
    const recent = text ? [] : o.recent();
    const groups = text ? seek(all, text, o.page?.()) : recent.length ? [{ kind: '近来', rows: recent }] : [{ kind: '章', rows: all.filter((r) => r.kind === '章') }];
    named = groups.length;
    if (prose && prose.rows.length) groups.push({ kind: '文中', rows: prose.rows });
    const few = !text || groups.reduce((n, g) => n + g.rows.length, 0) <= ALL;
    flat = [];
    put(list, groups.map((g, i) => {
      const n = few || whole.has(g.kind) ? g.rows.length : Math.min(g.rows.length, i ? REST : LEAD);
      return h('section', { role: 'group', 'aria-label': g.kind }, h('i' + (n > 1 ? '' : '.one'), { 'aria-hidden': 'true' }, g.kind), h('div',
        g.rows.slice(0, n).map((r) => row((g.kind === '文中' ? '.two' : '') + (r.off ? '.off' : ''), () => pick(r), g.kind === '文中' ? [h('b', lit(r.sub, words)), h('small', r.text)] : nameLine(r, words))),
        n < g.rows.length ? row('.more', () => { whole.add(g.kind); paint(); }, '还有 ' + (g.rows.length - n) + ' 条') : null));
    }), text && !groups.length && prose ? h('p.ws-pick-none', '这一卷里没有「' + brief(text, 20) + '」。') : null);
    put(foot, text && say ? row('', () => leave(() => say(text)), '交国师：「' + brief(text, 12) + '」', 'button.ws-pb.shi') : null,
      h('small', text ? '↑↓ 挑 · 回车到' : '隔一空格再写几个字，寻得更窄'));
    at = Math.max(0, Math.min(at, flat.length - 1));
    mark();
  }
  function mark() {
    flat.forEach(({ el }, i) => { el.classList.toggle('on', i === at); el.setAttribute('aria-selected', String(i === at)); });
    if (!flat[at]) { box.removeAttribute('aria-activedescendant'); return; }
    box.setAttribute('aria-activedescendant', flat[at].el.id);
    flat[at].el.scrollIntoView?.({ block: 'nearest' });
  }
  const pick = (r) => { if (!r.off) leave(() => (r.run ? r.run() : o.go(r.go))); };
  // 收起来：寻的字记着，回头再点进来还在（Esc 罢了的不记）
  function rest() {
    if (!s.shown() && !box.value) return;
    last = q();
    box.value = '';
    clearTimeout(timer);
    timer = 0;
    prose = null;
    box.setAttribute('aria-expanded', 'false');
    s.close();
  }
  const leave = (then) => { rest(); box.blur(); then(); };

  function onkey(e) {
    if (e.isComposing) return;
    if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && !e.altKey) {
      e.preventDefault();
      if (!s.shown()) { s.open(); return; }
      at = Math.max(0, Math.min(flat.length - 1, at + (e.key === 'ArrowDown' ? 1 : -1)));
      mark();
    } else if (e.key === 'Enter' && s.shown()) {
      e.preventDefault();
      if (timer && !named) read();   // 底册里没有、文中还没寻过：寻了再说
      flat[at]?.run();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      const to = from;
      leave(() => { last = ''; if (to && to.isConnected) to.focus({ preventScroll: true }); });
    }
  }

  const s = slip(face, () => {
    all = register(o.sc()).concat(o.acts().map((a) => Object.assign({ kind: '办事', find: '' }, a)));
    list = h('div.ws-hits', { role: 'listbox', 'aria-label': '寻到的', onmousedown: (e) => e.preventDefault() });   // 点单子时光标还留在那一格里
    foot = h('footer.ws-pick-foot', { onmousedown: (e) => e.preventDefault() });
    at = 0;
    box.setAttribute('aria-expanded', 'true');
    paint();
    return { body: [list, foot], ready: mark };
  }, { cls: '.find' });
  box.addEventListener('focus', (e) => {
    if (s.shown()) return;   // 窗子失焦又回来的，照旧
    from = e.relatedTarget;
    fresh = true;
    box.value = last;
    if (last) timer = setTimeout(read, PAUSE);
    s.open();
    box.select();
  });
  box.addEventListener('blur', () => { if (document.activeElement !== box) rest(); });
  face.addEventListener('click', () => { if (fresh) box.select(); fresh = false; if (!s.shown() && document.activeElement === box) s.open(); });
  return { el: s.el, focus() { if (document.activeElement === box) box.select(); else box.focus(); } };
}
