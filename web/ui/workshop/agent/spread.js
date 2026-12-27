// 国师席 · 折子摊开：席上那份折子的折面从手札底下往左拉出来，一折挨一折盖在主案上，一眼看全。还是那一份：折面整个挪过来，勾、开合都是原来那些；
// 收折再挪回去（挪出挪进见 sheet.js）。字从右手头一折排起，写满一折往左续，同案头的奏折；摆不下的一折一折翻：滚轮、←→、两边的折缝。
import { h, replaceChildren as put } from '../../core/dom.js';
import { cnNum } from '../../core/numerals.js';
import { circle } from '../views/spot.js';

const ROOM = 25, LEAST = 280, SIDE = 2.125;  // 一折至少多宽：几 rem，又不窄过几 px（小窗里字缩到底了）；两头不摆字的共多宽（rem）：左首的封底、右首压在手札底下的一截
const NOTCH = 60, REST = 180;                // 滚轮攒够这么多翻一折；翻过一折歇这么久（毫秒）
const WHOLE = .3;                            // 不高过一折这么多的一件，不拦腰断开
const OPEN = 520, SHUT = 1.85;               // 拉开用多久（毫秒）；收折快这么多倍

// → { open(leaf), stow(now)（now：不演，当下就归位；回：原先摊着没有）, bring(node)（翻到写着它的那一折）, holds(leaf) }
// leaf：{ ye（折面）, marks()（[[写在折面上的一处, 往哪儿注它在第几折]]，依次）, back(held)（归位了；held：键盘原在折面上）, at（上回翻到第几折） }
// laid(摊着没有)：盖上主案之前、归位之后各报一声
export function createSpread(host, laid = () => {}) {
  let on = null, w = 0, per = 1, n = 1, at = 0;   // on：摊着的；w：一折几 px；per：一眼摆几折；n：共几折；at：最右头是第几折（从 0 数）
  let spun = 0, turned = 0, acc = 0, heads = [];  // heads：各章起在第几折
  let moving = [], shutting = false;
  const calm = () => document.documentElement.dataset.motion === 'less' || !strip.animate;
  const end = h('i.ag-mo');                       // 折面的末了：量它落在第几折
  const pages = h('div.ag-mians'), ban = h('button.ag-ban', { type: 'button', title: '收折，归到席上（Esc）', onclick: () => stow() }, h('u'));
  const zhe = h('div.ag-zhe', { tabIndex: 0, role: 'region', 'aria-label': '摊开的改动折子',
    onwheel: (e) => {
      if (n <= per || e.ctrlKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
      e.preventDefault();
      if (e.timeStamp - turned < REST) return;
      acc = e.timeStamp - spun > 400 ? e.deltaY : acc + e.deltaY;
      spun = e.timeStamp;
      if (Math.abs(acc) < (e.deltaMode ? 1 : NOTCH)) return;
      turned = e.timeStamp;
      turn(at + Math.sign(acc));
      acc = 0;
    },
    onscrollend: () => { at = clamp(Math.round(-zhe.scrollLeft / (w || 1))); paint(); } }, pages);
  // 两边还有没露面的：折缝就是翻折的钮，写着还有几折
  const fan = (cls, title, by) => { const no = h('span'); return { no, el: h('button.ag-fan.' + cls, { type: 'button', title, tabIndex: -1, onclick: () => turn(at + by) }, h('u'), no) }; };
  const next = fan('next', '往左翻一折（←）', 1), prev = fan('prev', '往右翻一折（→）', -1);
  const strip = h('div.ag-ce', zhe, next.el, prev.el), el = h('section.ag-tan', { hidden: true, onkeydown: onkey }, strip);
  host.append(el);

  const clamp = (i) => Math.max(0, Math.min(n - per, i));
  function paint() {
    const left = n - per - at;
    next.el.hidden = left <= 0;
    prev.el.hidden = at <= 0;
    next.no.textContent = '还有' + cnNum(Math.max(1, left)) + '折';
    prev.no.textContent = '前头' + cnNum(Math.max(1, at)) + '折';
    on.marks().forEach(([, no], i) => no.classList.toggle('on', heads[i] < at + per && (i + 1 < heads.length ? heads[i + 1] : n) >= at));   // 总目上：眼下看得见的几章
  }
  function turn(i, how = calm() ? 'auto' : 'smooth') {
    at = clamp(i);
    zhe.scrollTo?.({ left: -at * w, behavior: how });
    paint();
  }
  // 写在第几折。正往外拉着的，量得的是缩过的
  const nth = (x) => { const box = on.ye.getBoundingClientRect(), k = box.width / on.ye.offsetWidth || 1; return Math.max(0, Math.floor((box.right - x.getBoundingClientRect().right) / k / (w || 1))); };
  // 量一量：一眼摆得下几折、共几折、哪一章起在第几折
  function measure() {
    if (!on || !el.clientWidth) return;
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16, room = el.clientWidth - SIDE * rem, was = [w, per, n].join();
    per = Math.max(1, Math.floor(room / Math.max(ROOM * rem, LEAST)));
    w = Math.floor(room / per);
    strip.style.setProperty('--w', w + 'px');
    // 不长的一件不拦腰断开。断开的量不出原高（两截并着算），先都不许断，量完再把长的放开
    const items = [...on.ye.querySelectorAll('.ag-it')];
    for (const x of items) x.classList.add('whole');
    for (const x of items.filter((x) => x.offsetHeight > zhe.clientHeight * WHOLE)) x.classList.remove('whole');
    n = nth(end) + 1;
    strip.style.setProperty('--n', String(n));
    strip.style.setProperty('--per', String(Math.min(n, per)));
    const marks = on.marks();
    heads = marks.map(([x]) => nth(x));
    marks.forEach(([, no], i) => { no.textContent = cnNum(heads[i] + 1); });
    if (was === [w, per, n].join()) { paint(); return; }
    put(pages, Array.from({ length: n }, (_x, i) => h('i' + (i % 2 ? '.yang' : ''), { '--i': String(i), 'aria-hidden': 'true' }, h('b', cnNum(i + 1)))), ban);
    zhe.classList.toggle('long', n > per);
    turn(at, 'auto');
  }
  const watch = typeof ResizeObserver === 'function' ? new ResizeObserver(measure) : null;

  // 像拉开一叠折子：横里从一线拉到头，折缝里的阴影跟着散开。收折倒着走，快些；才拉到半截就要收的，从那半截往回收
  function pull(out) {
    if (!moving.length) {
      const how = { duration: OPEN, easing: 'cubic-bezier(.16, .84, .3, 1)', fill: 'both' };
      moving = [strip.animate([{ transform: 'scaleX(.03)' }, { transform: 'none' }], how), strip.animate([{ opacity: 1 }, { opacity: 0 }], { ...how, pseudoElement: '::after' })];
      const mine = moving;
      mine[0].onfinish = () => { if (moving !== mine) return; if (shutting) back(); still(); };
    }
    shutting = !out;
    for (const a of moving) { a.playbackRate = out ? 1 : -SHUT; a.play(); }
  }
  function still() {
    const was = moving;
    moving = [];
    shutting = false;
    for (const a of was) a.cancel();
  }
  function open(leaf) {
    stow(true);
    laid(true);
    on = leaf;
    leaf.ye.append(end);
    zhe.append(leaf.ye);
    el.hidden = false;
    w = 0;
    at = leaf.at || 0;
    measure();
    watch?.observe(el);
    for (const x of leaf.ye.children) watch?.observe(x);
    zhe.focus({ preventScroll: true });
    if (!calm()) pull(true);
  }
  function back() {
    const leaf = on, held = el.contains(document.activeElement) || document.activeElement === document.body;
    on = null;
    watch?.disconnect();
    leaf.at = at;
    end.remove();
    el.hidden = true;
    laid(false);
    leaf.back(held);
  }
  // 收折。回：原先摊着没有
  function stow(now = false) {
    if (!on) return false;
    if (now || calm()) { still(); back(); } else if (!shutting) pull(false);
    return true;
  }
  function bring(node) {
    const no = nth(node);
    if (no < at || no >= at + per) turn(no);
    circle(node);
  }
  function onkey(e) {
    const to = { ArrowLeft: at + 1, PageDown: at + per, ArrowRight: at - 1, PageUp: at - per, Home: 0, End: n }[e.key];
    if (to === undefined || n <= per || e.ctrlKey || e.metaKey || e.altKey) return;
    e.preventDefault();
    turn(to);
  }
  return { open, stow, bring, holds: (leaf) => on === leaf };
}
