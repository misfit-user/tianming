// 国师席 · 满案：手札从右手那一席铺到书案当中，稿本先收在底下；左边一册旧话，右边差事单，案上摆着附来的几部书。
// 只是换个摆法：话、折子、单子都是原来那些，忙着的照旧忙着。要对着稿子看了（翻开书、摊开折子、翻去稿上哪一处），手札就退回右手；书合上、折子收了，再铺回来。
import { calm } from './paper.js';

const GLIDE = 460;   // 手札挪过去用多久（毫秒）

// o：{ el 席, zha 手札（席头、记事、书写笺）, sides 两旁的, root() 工作台, seat(铺着没有)（旧话、差事单各归各位）,
//      place(铺着没有)（记下眼前看到哪一行、键盘在哪 → 挪完了照它找回来）, clear() 摊着的书、折子先收了 }
export function createWide({ el, zha, sides, root, seat, place, clear }) {
  let want = false, on = false, held = 0, moving = null;   // want：要铺满；on：眼下铺着没有（摊着书的时候先让开）；held：一连串的开合还没完
  const open = new Set();                                  // 正在主案上摊着的：书、折子

  function settle(quiet) {
    const next = want && !open.size;
    if (next === on) return;
    const box = () => (on ? zha : el).getBoundingClientRect(), from = box(), back = place(next);
    moving?.cancel();
    moving = null;
    on = next;
    for (const x of [root(), el]) x.classList.toggle('man', on);
    for (const x of sides) x.hidden = !on;
    seat(on);
    back();
    if (quiet || calm() || !el.animate) return;
    // 往当中去的，从右手那一席的宽窄起，一面挪一面往左展；回右手的只挪
    const to = box(), way = [{ transform: 'translateX(' + (from.right - to.right) + 'px)' }, { transform: 'none' }];
    if (on) { way[0].clipPath = 'inset(-2rem -2rem -2rem ' + Math.max(0, to.width - from.width) + 'px)'; way[1].clipPath = 'inset(-2rem)'; }
    moving = (on ? zha : el).animate(way, { duration: GLIDE, easing: 'cubic-bezier(.2, .8, .25, 1)' });
  }
  // 一连串的开合（这一样收了，那一样接着开）：全完了再看铺不铺回来
  function hold(fn) {
    held++;
    try { return fn(); } finally { if (!--held) settle(); }
  }
  // 收回右手。回：原先铺着没有
  function leave(quiet = false) {
    const was = on;
    want = false;
    settle(quiet);
    return was;
  }
  return {
    on: () => on, hold, leave,
    toggle() { if (!leave()) hold(() => { clear(); want = true; }); },
    // 一样东西在主案上摊开了、收了
    lay(what, up) {
      if (up) open.add(what); else open.delete(what);
      if (up || !held) settle();
    }
  };
}
