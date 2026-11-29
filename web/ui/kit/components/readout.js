// 读数：顶栏横披上的两样器物——「度支」账（帑廪、内帑、户口……一组一行，红签题名，一项一格带线刻小图）与「国势」九钉铜章（吏治、民心……外圈九枚铜钉，亮几枚就是几品）。
// 样式在 kit/readout.css；摆法（哪几组排成表、哪几组落下栏）归 screens/readout.js（右上读数三式之一）与 screens/world.css。
// 纸本两式（竖排账簿、横排账格）的小件在 zhangbu.js，签条与「欠着写亏」同用这里的 duzhiTip、shownOf。
//   duzhi('帑廪', [{ k: '银', v: 850000, d: -530000, unit: '两', key: 'money', raw: 851234 }, …], { key: 'treasury' })
//   shizhang('吏治', 41, { text: '中下', note: '…' })
import { h } from '../../core/dom.js';
import { num, delta, grade, gradeIndex } from '../../core/numerals.js';
import { hant } from '../../core/hant.js';
import { tiao } from './tiao.js';

const ICONS = { grain: 'liang', cloth: 'bu', mouths: 'kou', ding: 'ding' };
// 一行用哪枚小图：内核的键（银钱粮布、口丁）认得的画线刻，认不得的（征、兵、在任……）落一枚字章
function iconOf(r) {
  if (r.icon) return r.icon;
  if (r.key === 'money') return /[钱錢]/.test(r.k) || /[贯貫文]/.test(r.unit || '') ? 'qian' : /金/.test(r.k) ? 'jin' : 'yin';
  return ICONS[r.key] || '';
}

// 库存写成「八十五万」，欠着写「亏…」；有 text 的（「无」「三月」）照写
export function shownOf(r) {
  return r.text ?? (r.v < 0 ? `亏${num(r.v)}` : num(r.v));
}

// 增减小字：朱▼亏、金▲盈；零不写（占着位，免得两行高矮不齐）
function deltaOf(r) {
  if (!r.d || Number.isNaN(r.d)) return h('s.none');
  return h('s' + (r.d > 0 ? '.up' : '.dn'), h('i'), delta(r.d));
}

function rowOf(r) {
  // chg：数变了（screens/readout.js 的 markChanges 比上一回定），那一格金字扫过一道光
  const ic = iconOf(r);
  const shown = shownOf(r);
  return h('div.r' + (r.v < 0 ? '.neg' : '') + (r.chg ? '.chg' : ''), { dataset: { k: r.key || r.k }, '--n': Math.max(3, [...String(shown)].length) },
    ic ? h('i.ic.ic-' + ic) : h('i.ic.zi', [...String(r.k)][0] || ''),
    h('p', h('b.v', shown), r.unit ? h('u', r.unit) : null),
    deltaOf(r));
}

// 一组账的悬停签条：逐行写明「银 八十五万两 亏五十三万」，有精确数的附在后头；extra 是调用方补的几行（状态、月入月支……），空一行另起
export function duzhiTip(label, rows, extra = []) {
  const lines = rows.map((r) => {
    const exact = r.raw != null && Math.abs(Number(r.raw) - Number(r.v)) >= 1 && r.text == null ? `（精确 ${num(r.raw)}${r.unit || ''}）` : '';
    return `${r.k}　${shownOf(r)}${r.unit || ''}${r.d ? `　${delta(r.d)}` : ''}${exact}`;
  });
  return { title: label, text: [...lines, ...(extra.length ? ['', ...extra] : [])].join('\n') };
}

export function duzhi(label, rows, { key, lines } = {}) {
  const el = h('div.q-du.ro-book', { dataset: { k: key || '' } }, h('em', hant(label)), rows.map(rowOf));
  return tiao(el, duzhiTip(label, rows, lines));
}

// 国势章：外圈九钉，亮到当前品（当前那钉略大）；中心写品第，上方小字题名。低品转朱、高品转亮，扫一眼知冷暖。
// text 换掉品第字（精力写余量、名望写名号），note 换掉签条上的「品第 数」
export function shizhang(label, value, { text, note, key } = {}) {
  const gi = gradeIndex(value);
  const face = text ?? grade(value);
  const studs = Array.from({ length: 9 }, (_, i) => h('li' + (i < gi ? '.f' : i === gi ? '.n' : ''), { '--i': i }));
  const el = h('div.q-shi.ro-gauge' + (gi <= 2 ? '.low' : gi >= 6 ? '.high' : ''), { dataset: { k: key || '' }, '--g': gi },
    h('ol', studs),
    h('em', hant(label)),
    h('b', { '--n': [...String(face)].length }, face));
  return tiao(el, { title: label, text: note || `${face}　${num(value)}` });
}
