// 国师席 · 舆图上的几笔摆到图上看：把折子、改动账上的这几条编成舆图页认的那一份（atlas/marks.js 的 s）。
// 两面的稿子在这里算。没落的折子，一面是现稿，一面是照眼下的取舍落下去的样子（重放一遍，不写进稿子）；落过的一笔，两份从账上退出来（commit.js 的 reopen）。
import { land } from './mapwork.js';

const NAME = '国师所改';
// 图上的几条：与折子同一个次序号（mapwork.js groupsOf 的 idx）。keep：只要其中几条
const rowsOf = (work, keep = () => true) => work.maps.map((d, i) => [d, work.first.length + i]).filter(([d, key]) => d.reach && keep(key))
  .map(([d, key]) => Object.assign({ key, place: d.place, what: d.what, before: d.before, after: d.after, note: d.note }, d.reach));
const fieldOf = (work) => work.maps[0].at.segs[0];

// 还没落的折子。work、off 见 sheet.js；doc()：工作本；live()：这份折子还作不作数；clash(冲突) → 一句缘故；find、take 见 marks.js
export function pendingMarks({ id, work, off, lease, doc, live, clash, find, take }) {
  const rows = rowsOf(work);
  if (!rows.length) return null;
  let seen = '', got = null;
  function faces() {
    if (!live()) return null;
    const d = doc(), now = d.revision + '|' + [...off].join();
    if (seen === now) return got;
    seen = now;
    // 一处不舍、稿子也没动过：落下的就是国师那份草稿，不必重放
    if (!off.size && d.isLeaseCurrent(lease, true)) return (got = [d.scenario, work.draft]);
    const { next, conflicts } = land(d.scenario, work, new Set(work.entries.filter((_d, i) => !off.has(i))));
    return (got = [d.scenario, next, new Map(conflicts.filter((c) => c.hunk.type === 'atlas').map((c) => [work.entries.indexOf(c.hunk), clash(c)]))]);
  }
  return { id, name: NAME, state: '未落', field: fieldOf(work), sides: ['现在', '落下后'], rows, faces, taken: (key) => !off.has(key), take, find };
}

// 落过的一笔。work：照它摆折子用的那一份；keep：其中落了的几条；faces()：前后两份稿（不作数了回 null）
export function landedMarks({ id, work, keep, undone = false, faces, find }) {
  const rows = rowsOf(work, keep);
  return rows.length ? { id, name: NAME, state: undone ? '已撤' : '已落', field: fieldOf(work), sides: ['落前', '落后'], rows, faces, find } : null;
}
