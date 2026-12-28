// 营阵图：一军照武备志的营图列开——双线营墙开四门，中军立主将之旗，步卒在前，弓弩铳炮在次，马队分作两翼，辅卒在后。
// 一枚木印当若干人，印上是兵种的字：总数除下来不过四十八枚。行列齐不齐，看操练与士气两样里低的那样；溃了的东倒西歪。
// 门旗之色照《礼记·曲礼》「前朱鸟而后玄武，左青龙而右白虎」。散在各地的（全国卫所）、啸聚的民众不成营，不画墙。
import { h } from '../core/dom.js';
import { rand, seedOf } from '../core/rand.js';

const PER = [50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000, 50000];
const FULL = 48;
export const perOf = (men) => PER.find((n) => men / n <= FULL) || PER[PER.length - 1];

// [低于此数归下一档, 行伍如何, 至多歪几度, 至多错开几成]
const ORDERS = [[75, '整肃', 0, 0], [55, '尚整', 2.5, .05], [35, '参差', 7, .12], [-1, '散乱', 16, .24]];
export function orderOf({ training, morale, routed = false }) {
  const [, word, turn, off] = routed ? [0, '溃散', 50, .5] : ORDERS.find(([n]) => Math.min(training, morale) >= n);
  return { word, turn, off };
}

const menOf = (u) => u.sizes.reduce((s, n) => s + n, 0);
const halves = (l) => [l.slice(0, Math.ceil(l.length / 2)), l.slice(Math.ceil(l.length / 2))];
// 各队在营中的位次。没有步卒的，弓弩铳炮上前；只有马队的，一半当前、一半分作两翼
export function campOf(units, men) {
  const per = perOf(men), by = { foot: [], shoot: [], gun: [], horse: [], guard: [], aux: [] };
  units.forEach((u, i) => { for (let n = Math.max(1, Math.round(menOf(u) / per)); n; n--) by[u.rank].push({ mark: u.mark, rank: u.rank, elite: !!u.elite, i }); });
  for (const k of Object.keys(by)) by[k].sort((a, b) => b.elite - a.elite);
  const [l, r] = halves(by.shoot), second = [...l, ...by.gun, ...r];
  const camp = { per, front: by.foot, second, wings: by.horse, guard: halves(by.guard), rear: by.aux };
  if (!camp.front.length) { camp.front = second; camp.second = []; }
  if (!camp.front.length) [camp.front, camp.wings] = halves(by.horse);
  camp.wings = halves(camp.wings);
  return camp;
}

// flag：中军那面旗（元素）；loose：不成营的
export function yingzhen({ units, men, key = '', training = 100, morale = 100, routed = false, loose = false, flag = null }) {
  const camp = campOf(units, men), o = orderOf({ training, morale, routed }), next = rand(seedOf('营' + key));
  const lean = loose ? Math.max(o.turn, 9) : o.turn, off = loose ? Math.max(o.off, .3) : o.off;
  const jitter = (k) => ((next() * 2 - 1) * k).toFixed(2);
  const zi = (t) => h('i.zhen-zi.' + t.rank + (t.mark === '水' ? '.water' : '') + (t.elite ? '.elite' : ''),
    { dataset: { i: t.i }, style: lean ? { transform: `translate(calc(var(--zi) * ${jitter(off)}), calc(var(--zi) * ${jitter(off)})) rotate(${jitter(lean)}deg)` } : {} }, t.mark);
  const row = (list, cls = '') => (list.length ? h('div.zhen-lie' + cls, list.map(zi)) : null);
  if (loose) return h('div.zhen.loose', row([...camp.front, ...camp.wings.flat(), ...camp.second, ...camp.guard.flat()], '.front'), flag, row(camp.rear, '.rear'));
  const cols = Math.min(13, Math.max(7, Math.ceil(camp.front.length / (camp.front.length > 26 ? 3 : 2))));
  const rows = [camp.front, camp.second, camp.rear].reduce((s, l) => s + Math.ceil(l.length / cols), 1);
  const wing = (list, cls) => h('div.zhen-yi' + cls, { '--k': Math.max(1, Math.min(rows, list.length, 6)) }, list.map(zi));
  return h('div.zhen', { '--n': cols }, ['qian', 'hou', 'zuo', 'you'].map((x) => h('i.zhen-men.' + x)),
    wing(camp.wings[0], '.l'),
    h('div.zhen-zhong', row(camp.front, '.front'), row(camp.second),
      h('div.zhen-jun', row(camp.guard[0]), flag, row(camp.guard[1])), row(camp.rear, '.rear')),
    wing(camp.wings[1], '.r'));
}
