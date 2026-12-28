// 日子怎么说：今天、昨天，今年的写月日，再早的连年份。t：几时（毫秒，或 ISO 的一串）
const pad = (n) => String(n).padStart(2, '0');
const midnight = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
const ago = (d, now) => Math.round((midnight(now) - midnight(d)) / 864e5);
export const hourOf = (t) => { const d = new Date(t); return pad(d.getHours()) + ':' + pad(d.getMinutes()); };
export function dayOf(t, now = new Date()) {
  const d = new Date(t), n = ago(d, now);
  return n === 0 ? '今天' : n === 1 ? '昨天' : (d.getFullYear() === now.getFullYear() ? '' : d.getFullYear() + ' 年 ') + (d.getMonth() + 1) + ' 月 ' + d.getDate() + ' 日';
}
// 哪一天、几点几分；隔了一个月的，只说哪一天。读不成日子的照原样
export function whenText(t, now = new Date()) {
  const d = t ? new Date(t) : null;
  if (!d || Number.isNaN(d.getTime())) return String(t || '');
  return dayOf(d, now) + (ago(d, now) < 30 ? ' ' + hourOf(d) : '');
}
