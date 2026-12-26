// 剧本工坊 · 告示：主案天头垂下的一条小笺，说一句刚办成的、没办成的，过一会儿自己收上去；指着它就不收。
// 撤得回的那一笔，笺上带一枚「撤回」；稿子又动了，笺就收——免得撤错了一笔。
import { h, replaceChildren as put } from '../../core/dom.js';

const STAY = 3600, LONG = 9000, AFTER = 1800;   // 留多久（毫秒）：平常的、带「撤回」的、指过它移开以后

export function createNotice({ undo }) {
  const el = h('div.ws-told', { role: 'status' });
  let timer = 0, tied = false;
  const hide = () => { clearTimeout(timer); tied = false; el.classList.remove('on'); };
  const wait = (ms) => { clearTimeout(timer); timer = setTimeout(hide, ms); };
  el.addEventListener('pointerenter', () => clearTimeout(timer));
  el.addEventListener('pointerleave', () => { if (el.classList.contains('on')) wait(AFTER); });
  return {
    el,
    // tone：'ok' 办成了，前头一勾朱笔；back：刚落的这一笔撤得回
    say(text, tone = '', { back = false } = {}) {
      put(el, tone === 'ok' ? h('i.ws-gou') : null, h('span', text), back ? h('button.ws-pb.zhu', { type: 'button', onclick: () => { hide(); undo(); } }, '撤回') : null);
      tied = back;
      el.classList.remove('on');
      void el.offsetWidth;   // 上一条还没收的，重新垂一回
      el.classList.add('on');
      wait(back ? LONG : STAY);
    },
    moved() { if (tied) hide(); }
  };
}
