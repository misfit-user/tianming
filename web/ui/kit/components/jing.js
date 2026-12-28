// 旌：一面竖幡认旗。一杆一幡，幡上一个大字认将，下面竖着写兵数；几支军并在一处，身后多露几角旗影。
// 舆图上的诸军（screens/mapmarks.js）与营伍册（screens/army.js）同用这一件，样子在 kit/jing.css。
//   cls：navy 水师（波纹下摆）、vacant 缺帅（褪色）、hot 告急（杆顶举烽火）、band 民变墨旗、foe 别家（本色取 --jc）、rough 只见大概、big 大一号
import { h } from '../../core/dom.js';
import { cnNum, numeralStyle } from '../../core/numerals.js';

// 旗分三等（一处诸军合计）：不足一万、一万到三万、三万以上
export const tierOf = (n) => (n >= 30000 ? 't3' : n >= 10000 ? 't2' : 't1');

// 幡上写的兵数，一格一行：三·万·五、十七·万、二·千·五、八·百；数码字横写一格，单位另起（3.5·万）。细数归签条说
export function menOn(n) {
  n = Math.max(0, Math.round(Number(n) || 0));
  const arabic = numeralStyle() === 'arabic';
  for (const [from, unit, name] of [[9950, 1e4, '万'], [950, 1e3, '千']]) {
    if (n < from) continue;
    const tenths = unit === 1e4 && n >= 99500 ? Math.round(n / unit) * 10 : Math.round(n / unit * 10);      // 满十万的不记零头
    if (arabic) return [String(tenths / 10), name];
    return [...cnNum(Math.floor(tenths / 10)), name, ...(tenths % 10 ? cnNum(tenths % 10) : '')];
  }
  if (arabic) return [String(n)];
  return [...cnNum(n >= 100 ? Math.round(n / 100) * 100 : n >= 10 ? Math.round(n / 10) * 10 : n)];
}

export function jing({ mark = '', cls = '', ...rest } = {}) {
  const small = h('em');
  const el = h('i.q-jing' + (cls ? '.' + cls.split(/\s+/).filter(Boolean).join('.') : ''),
    h('i.gan'), h('i.ying'), h('i.ying'), h('i.fu', mark ? h('b', mark) : null, small));
  // men：menOn 给的各格；tier：三等之一；behind：身后几角旗影（至多两角）
  el.set = ({ men = [], tier = 't2', behind = 0 } = {}) => {
    small.textContent = men.join('\n');
    small.hidden = !men.length;
    for (const t of ['t1', 't2', 't3']) el.classList.toggle(t, t === tier);
    el.classList.toggle('d1', behind === 1);
    el.classList.toggle('d2', behind > 1);
  };
  el.set(rest);
  return el;
}
