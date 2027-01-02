// 案笺：压着铜镇尺的一张笺，搁在案边。左头一个大字，外头圈一笔朱——等人点的时候圈是满的；办着事，圈从头画起，画到几成就是办到几成。
// 右头一大行、一小行：等人点的时候说点了会怎样；办着事，大行是正办的一步，小行是办完了的几步。
import { h } from '../core/dom.js';
import { huaquan } from '../kit/index.js';

// 说不准还要多久的时候，圈自己一点一点往前蹭，越往后越慢，不会画满
const creep = (k) => [[.35, 2500], [.6, 6000], [.8, 15000], [.92, 40000]].map(([x, ms]) => [k + (1 - k) * x, ms]);

export function createAnjian(onclick) {
  const quan = huaquan(), ru = h('button.aj-zi', { type: 'button', onclick }, h('b'), quan.el), ye = h('div.aj-ye');
  let steps = [];

  // 右头换一页：旧的淡下去，新的淡上来
  function say(node) {
    for (const old of [...ye.children]) {
      if (old === node) continue;
      old.classList.add('qu');
      setTimeout(() => { if (old.classList.contains('qu')) old.remove(); }, 260);
    }
    node.classList.remove('qu');
    ye.append(node);
  }

  return {
    el: h('div.aj', ru, ye),
    ru,
    // 等人点：大字写 word，右头摆 node；wait：过多久才圈（笺还被别的东西盖着的时候，先不圈）
    ask(word, node, wait = 0) {
      ru.replaceChildren(h('b', word), quan.el);
      ru.removeAttribute('aria-busy');
      say(node);
      quan.clear();
      quan.go([0, wait], [1, 750]);
    },
    // 办起事来：圈擦了，从头画
    work() {
      steps = [];
      ru.setAttribute('aria-busy', 'true');
      quan.clear();
      quan.go([.06, 250], ...creep(.06));
    },
    // 办到哪一步了：text 步名（空着就不换），k 几成（0 到 1；说不准的不给）
    step(text, k = 0) {
      if (text && text !== steps.at(-1)) {
        steps.push(text);
        say(h('div.aj-bu', h('b', text), h('p', steps.slice(-4, -1).map((t) => h('span', t)))));
      }
      const at = Math.max(k, quan.done);
      quan.go([at, 500], ...creep(at));
    },
    // 办成了：圈合上。回话：合上了
    done() { quan.go([1, 350]); return new Promise((r) => setTimeout(r, 620)); }
  };
}
// 右头的两行字
export const liang = (big, small) => h('div.aj-bu', h('b', big), h('p', small));
