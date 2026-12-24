// 剧本工坊 · 图边的一卷：题签在图外，写着眼下看的是哪儿；纸从题签往左展开，盖在图上，左缘一根细轴。
// 点题签收、展，收着时只剩那根轴靠在题签边上。纸上写什么由舆图页（atlas.js）填：头一行所在，当中正文，脚下几件事。
import { h, replaceChildren as put } from '../../core/dom.js';
import { upright } from '../views/upright.js';

// 「荷兰·台海(东印度公司)」：末尾括着的是注，写小些
export function splitNote(name) {
  const m = /^(.+?)\s*[（(]([^（）()]+)[)）]$/.exec(name);
  return m ? [m[1], m[2]] : [name, ''];
}

export function createSheet({ onflip }) {
  const label = h('b.wa-ti'), kind = h('small'), mark = h('em', { hidden: true }), hand = h('u');
  const strip = h('button.wa-qian', { type: 'button', dataset: { fk: '#qian' }, onclick: onflip }, label, kind, h('i'), mark, hand);
  const path = h('nav.wa-path', { 'aria-label': '所在' });
  const err = h('p.wa-err', { hidden: true, role: 'alert' });
  const body = h('div.wa-body.ws-scroll', { dataset: { sk: 'atlas' } });
  const foot = h('footer.wa-foot');
  const el = h('aside.wa-juan', h('div.wa-zhi', path, err, body, foot), h('i.wa-rod'));
  let shown = '', opened = null, wide = 0;   // 上回量得的宽：页还没挂上去的时候量不出，先照它

  // 题签：name 名、kind 哪一层（或几样数）、tone 布的颜色（不给就是书衣的布）
  function title({ name, kind: what, tone }) {
    const [main, note] = splitNote(name), n = [...main].length + [...note].length * .6;
    label.dataset.n = n <= 4 ? 'l' : n <= 6 ? 'm' : n <= 9 ? 's' : 'xs';
    put(label, upright(main), note ? h('small', upright(note)) : null);
    put(kind, upright(what));
    if (tone) strip.style.setProperty('--c', tone); else strip.style.removeProperty('--c');
  }

  // 收、展：收着的纸不接光标、不占键盘
  function open(on) {
    if (on === opened) return;
    opened = on;
    el.classList.toggle('open', on);
    el.inert = !on;
    strip.setAttribute('aria-expanded', String(on));
    strip.title = on ? '收起，看整幅图' : '展开';
  }

  // 换上一页。同一页重写（改了一笔）：滚到哪儿、光标在哪一格都留着。回：手上的光标跟着旧页没了没有
  function fill(key, { path: where, body: main, foot: acts }) {
    const active = document.activeElement, inside = !!(active && el.contains(active));
    const same = key === shown, fk = same && inside && active.dataset ? active.dataset.fk : '', top = body.scrollTop;
    put(path, where);
    put(body, main);
    put(foot, acts);
    shown = key;
    body.scrollTop = same ? top : 0;
    if (fk) el.querySelector('[data-fk="' + CSS.escape(fk) + '"]')?.focus({ preventScroll: true });
    return inside && !el.contains(document.activeElement);
  }

  return {
    el, strip, body, title, open, fill,
    width: () => (opened ? (wide = el.offsetWidth || wide) : 0),
    picking: () => !!el.querySelector('.ws-pick'),   // 纸上哪一格正开着单子
    holding: () => !!el.querySelector('.ws-ruler:active'),   // 尺子正拉着
    fail(text) { err.textContent = text; err.hidden = !text; },
    mark(n) { mark.hidden = !n; mark.textContent = n ? String(n) : ''; mark.title = n ? '体检：' + n + ' 处要改' : ''; }
  };
}
