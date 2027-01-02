// 启幕那一长卷的案面与卷身（画与题字在 title.js）。画铺满屏，没展的那头还卷着，靠在左缘。
// 卷身从左往右一卷，画收进去，底下的案面连同搁在案上的东西露出来；收好了靠在右缘，点它，又自右往左展开。
// 案面是一扇窗：窗开着往右走，窗里的东西往回走同样远，看着便是案上诸物不动、卷身走到哪儿露到哪儿。
// 走动全在 transform 上（changjuan.css）：别处忙着铺图、占住主线程的时候，卷身照样走得稳。
import { h } from '../core/dom.js';
import { juanshen, tiao } from '../kit/index.js';
import { createFeng, zhuying } from './feng.js';

const MS = 1400;

// onPull：点了卷身
export function createChangjuan({ root, onPull }) {
  const an = h('div.cj-an');
  const gun = tiao(h('button.cj-gun.q-shen', { type: 'button', onclick: onPull }, juanshen('天命', '回启幕')), () => (rolled ? null : { text: '卷起来，看案上诸卷' }));
  // 窗格漏进来的光：不随卷走，案上、卷上、纸上落着的是同一片
  const guang = h('div.cj-guang', h('img', { src: new URL('../img/an-guang.webp', import.meta.url).href, alt: '', draggable: 'false' }));
  const el = h('div.cj', { '--ms': `${MS}ms` }, h('div.cj-chuang', an), gun, guang);
  root.append(el);
  let rolled = false, turn = 0, feng = null;
  try {
    const nong = zhuying('nong'), dan = zhuying('dan');
    an.append(nong.el);
    guang.append(dan.el);
    feng = createFeng({ root: an, layers: [nong, dan], open: () => rolled });
  } catch (err) { console.warn('[newui] 竹影没画成', err); }      // 不过是案上少一点动静，启幕照开

  // 走一趟要多久（毫秒）；典章里把动静调少了的，不走，一步到位
  const ms = () => (document.documentElement.dataset.motion === 'less' ? 0 : MS);
  // 等 n 身上的动静走完：主线程忙的时候它起步晚，钟点不作数；没有动静可等，才照钟点
  const settled = (n, ms) => { const run = n.getAnimations?.()[0]; return run ? run.finished.catch(() => { /* 半路改了主意 */ }) : new Promise((r) => setTimeout(r, ms)); };
  // 卷起（on）或展开。走完了回话：真走到了没有——半路改了主意的，从半路往回走，先前那一趟不算
  async function go(on) {
    const mine = ++turn;
    set(on);
    el.classList.add('zou');
    await settled(gun, ms());
    if (mine === turn) el.classList.remove('zou');
    return mine === turn;
  }
  function set(on) {
    rolled = on;
    el.classList.toggle('he', on);
    gun.setAttribute('aria-label', on ? '回启幕' : '開卷');
    gun.tabIndex = on ? 0 : -1;        // 画铺着的时候，卷目里已有「開卷」
  }
  set(false);

  // 俯身入图：案面连同案上的东西迎面放大 z 倍、挪 (x, y)（屏左上角起算），淡到 a；什么都不给就放平
  function near({ z = 1, x = 0, y = 0, a = 1 } = {}) {
    Object.assign(el.style, z === 1 && a === 1 ? { transform: '', opacity: '' } : { transform: `matrix(${z}, 0, 0, ${z}, ${x}, ${y})`, opacity: a });
  }

  return {
    an,                                 // 案面：搁在案上的东西挂在这里
    get rolled() { return rolled; },
    get ms() { return ms(); },
    roll: () => go(true),
    unroll: () => go(false),
    // 案上只搁着合拢的一卷；ms：从别处过来，案面用多久盖满
    lay(ms = 0) {
      turn++;
      set(true);
      near();
      el.style.setProperty('--gai', `${ms}ms`);
      el.classList.remove('zou');
      el.classList.add('on');
      feng?.begin();
      return settled(el, ms);
    },
    // 案上正办着事（读卷、落座），卷身不应声
    hold(on) { gun.inert = on; },
    near,
    // 案面连同案上的东西一道淡去，露出底下的
    async lift(ms) {
      await el.animate?.({ opacity: [1, 0] }, { duration: this.ms && ms, easing: 'ease-in-out' }).finished;
      this.clear();
    },
    clear() { turn++; el.classList.remove('on', 'zou'); set(false); near(); feng?.stop(); }
  };
}
