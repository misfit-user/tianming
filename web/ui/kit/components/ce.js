// 册：一部摊开的线装书，右缘书目点开的十二本都在这里造。瓷青书衣包着两叶纸，纸上各有版框：左叶是目录，右叶是正文
// （右叶的外沿是书口，黑鱼尾下写书名）；一部里分几卷的，卷名写在书口签上，贴在左叶之外，当前那一枚与纸相连。
// 右上探出「合册」牙牌。样子在 kit/ce.css，摆在屏幕哪一处由 screens/atlas.css 定。
//   const b = ce({ root, id: 'fi', label: '度支册', kou: '度支', tabs, left: [...], right: [...] });
//   b.left、b.right（两叶里放内容的格子，右叶自己滚）、b.el（整幅，套 .fi-ov）、b.open()、b.close(缘由)、b.opened
//   kou 书口上的书名；tabs 是 kit 的签子（qianzi）；more 盖在两叶上的别的件；busy() 为真时合不上（正推着科举）；onclose(缘由)
//   开合时在总线上说一声 ce:turned（书目上那一册跟着抽出、推回）
// Esc 一次只收最上面的一样：有卷先收卷，有册再收册；光标在册里的输入格时先离开那一格。
import { h } from '../../core/dom.js';
import { bus } from '../../core/bus.js';
import { openScrolls } from './juan.js';
import './kewei.js';   // 可为单的 Esc 要比册先听见：单子开着时，先收单子

const shelf = [];   // 摊开着的册，后开的在上

export function ce({ root, id, label = null, kou = '', tabs = null, left = [], right = [], more = null, busy = null, onclose = null }) {
  const l = h(`section.ce-leaf.left.${id}-left`, left);
  const r = h(`section.ce-leaf.right.${id}-right`, right);
  const mouth = h('b', kou);
  const shut = h('button.ce-close.q-yapai', { type: 'button', onclick: () => ask() }, '合册');
  const book = h('div.ce-book.ce-yi',
    tabs ? h('nav.ce-qian', tabs) : null,
    h('div.ce-ye.left', l),
    h('div.ce-ye.right', r, h('div.ce-kou', { 'aria-hidden': 'true' }, mouth)),
    more, shut);
  const el = h(`div.ce-ov.${id}-ov`, { role: 'dialog', 'aria-label': label }, book);

  let opened = false;
  const api = {
    el, book, left: l, right: r, ask,
    get opened() { return opened; },
    // 书名随身份、朝代而变的册：开卷时再写
    name(text) { el.setAttribute('aria-label', text); mouth.textContent = text; },
    open() {
      const i = shelf.indexOf(api);
      if (i >= 0) shelf.splice(i, 1);
      shelf.push(api);
      opened = true;
      el.classList.add('on');
      bus.emit('ce:turned', { id, open: true });
    },
    close(reason) {
      if (!opened) return;
      opened = false;
      shelf.splice(shelf.indexOf(api), 1);
      el.classList.remove('on');
      onclose?.(reason);
      bus.emit('ce:turned', { id, open: false });
    }
  };
  // 人要合册（牙牌、点册外、Esc）：正忙着的合不上
  function ask() { if (!(busy && busy())) api.close(); }
  el.addEventListener('pointerdown', (e) => { if (e.target === el) ask(); });
  root.append(el);
  return api;
}

export function openBooks() {
  return shelf.length;
}

window.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape' || !shelf.length || openScrolls()) return;
  const top = shelf[shelf.length - 1];
  e.stopImmediatePropagation();
  const at = document.activeElement;
  if (at && /^(INPUT|TEXTAREA)$/.test(at.tagName) && top.el.contains(at)) at.blur();
  else top.ask();
}, true);
