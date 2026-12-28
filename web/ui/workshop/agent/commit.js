// 国师席 · 落笔的判断（纯逻辑，不碰界面）：草稿带来了哪些问题；按你的取舍拼出要落进工作本的那一份；
// 落下的一笔怎么记账、怎么撤回；国师想记下的记忆、技能怎么并、怎么称、怎么存。
// 席上（dock.js）只管画和问；这里的结论与落笔时的拦截同一口径——折子上说「不拦」，落笔时就不会被拦。
import * as agent from '../../adapter/workshop-agent.js';
import { diff, merge, invert, sameValue } from '../model/align.js';
import { coerceCollections } from '../model/folio.js';
import { groupsOf, land, touchedBy, mapsOf, workOf } from './mapwork.js';

const uniq = (arr) => [...new Set(arr)];
const msg = (err) => String((err && err.message) || err || '未知错误');

// base：开工时的稿；draft：国师的草稿；baseIssues：base 的全部校验提示（Set，可缺）
// blocking：会拦住落笔的新问题（九组校验加开局体检，与 planCommit 同一口径）；warn：其余各组的新提示，不拦；
// old：剧本原有的提示；clean：两样都没有
export function verdictOf(base, draft, baseIssues) {
  let blocking;
  try { blocking = uniq(agent.newIssues(base, draft).fresh); } catch (err) { blocking = ['校验没跑完：' + msg(err)]; }
  return weigh(blocking, draft, baseIssues);
}
function weigh(blocking, draft, baseIssues) {
  const warn = [], now = draft && agent.issuesOf(draft);
  if (baseIssues && now) for (const x of now) if (!baseIssues.has(x) && !blocking.includes(x)) warn.push(x);
  return { blocking, warn, old: baseIssues ? [...baseIssues] : [], clean: !blocking.length && !warn.length };
}
// 照这样取舍落下去会怎样，说法同上。plan：planCommit 的结果（'conflict' 不在此列，那另有一番话）；liveIssues：现稿的全部校验提示
export const foretell = (plan, liveIssues) => weigh(plan.fresh || [], plan.next, liveIssues);

// live：工作本里此刻的稿；work：折子上的一处一处（mapwork.js 的 layOut）；take(d, i)：这一条取不取。
// 成：{ ok:true, next, keys, accepted, fix }——next 是落笔后的整卷（没动到的枝与现稿共用），keys 是要整键换进工作本的顶层键。
// 不成：{ ok:false, reason }，reason 为 'empty'（一条没取）、'issues'（照这样取舍会带来新问题，fresh 列出来，next 是带着它们的那一卷）、
// 'conflict'（有几处落不下，conflicts 列 { hunk, why, note }：手改过的、引擎不收的见 mapwork.js 的 land，另有 'tied'：离不开没取的那几处）
export function planCommit(live, work, take) {
  const accepted = work.entries.filter(take);
  if (!accepted.length) return { ok: false, reason: 'empty' };
  const { next, tops, conflicts } = land(live, work, new Set(accepted));
  if (conflicts.length) {
    // 没取全时撞上、取全了就不撞的，不是谁手改过，是它要靠没取的那几处
    if (accepted.length < work.entries.length) {
      const still = new Set(land(live, work, new Set(work.entries)).conflicts.map((c) => c.hunk));
      for (const c of conflicts) if (!still.has(c.hunk)) c.why = 'tied';
    }
    return { ok: false, reason: 'conflict', conflicts };
  }
  const fix = coerceCollections(next, live);
  let fresh;
  try { fresh = agent.newIssues(live, next).fresh; } catch (err) { fresh = ['校验没跑完：' + msg(err)]; }
  if (fresh.length) return { ok: false, reason: 'issues', fresh: uniq(fresh), next };
  return { ok: true, next, keys: uniq([...tops, ...fix.touched]), accepted, fix };
}

// 照这样取舍会带来新问题（fresh）：是哪几处惹的？一批一批试着收，收不下的对半再试，剩下单单一处还收不下的，就是它。
// 问题里点了名的几处先疑着，留到后头收。折子上连在一起取舍的（一行）算一处。
// pause()：每试一回先歇一歇，回 false 就不找了。→ { kept: [第几处…], drop: [[第几处…]…] } | null（不找了）；kept 那几处合起来一定落得下
export async function seekTrouble(live, work, take, fresh, pause) {
  const said = fresh.join('\n'), kept = new Set(), out = [];
  const units = groupsOf(work).flatMap((g) => g.rows.map((r) => ({ name: r.place || g.name, idxs: r.idxs.filter((i) => take(work.entries[i], i)) }))).filter((u) => u.idxs.length);
  const named = (u) => !!u.name && said.includes(u.name);
  let on = true;
  async function fits(list) {
    on = on && await pause();
    const all = new Set([...kept, ...list.flatMap((u) => u.idxs)]);
    if (on && !planCommit(live, work, (_d, i) => all.has(i)).ok) return false;
    for (const i of all) kept.add(i);
    return true;
  }
  // 这一批都收下了没有。sure：不必试，已经知道收不下
  async function gather(list, sure) {
    if (!list.length || (!sure && await fits(list))) return true;
    if (list.length === 1) { out.push({ u: list[0], at: kept.size }); return false; }
    const mid = list.length >> 1, half = await gather(list.slice(0, mid), false);
    await gather(list.slice(mid), half);   // 前一半都收下了，毛病必在后一半
    return false;
  }
  const odd = units.filter(named);
  await gather(odd, await gather(units.filter((u) => !named(u)), !odd.length));   // 全取了收不下，是已经知道的
  // 再回头试：头一遍收不下，也许只因它靠着的那一处还没收进来
  for (let more = true; more;) {
    const n = kept.size;
    for (const x of out.splice(0)) if (x.at === kept.size) out.push(x); else await gather([x.u], false);
    more = kept.size > n;
  }
  return on ? { kept: [...kept], drop: units.filter((u) => !kept.has(u.idxs[0])).map((u) => u.idxs) } : null;
}

// ---------- 改动账 ----------
// 落下的一笔记什么：前后两份实际差了哪些（按条目，撤回就照它反着并；舆图连带改好的账目也在内，标了 by），
// 与折子上取了的几处怎么称（两边工坊的改动账都照这个）：几条几名、几处，其中舆图几笔（maps）、图上改了什么（atlas、also）；
// 名下另记它落在哪儿（to），账上点名翻得过去
export function ledgerEntry(before, after, work, accepted) {
  const taken = new Set(accepted), who = touchedBy(work, (d) => taken.has(d)), n = (op) => who.filter((x) => x.op === op).length, diffs = diff(before, after);
  return Object.assign({ diffs, aligned: true, counts: { add: n('add'), chg: n('chg'), rm: n('rm') }, names: who.map(({ op, top, name, to }) => ({ op, top, name, to })).slice(0, 24),
    total: accepted.filter((d) => !work.pairs.has(work.entries.indexOf(d))).length, maps: accepted.filter((d) => d.type === 'atlas').length }, mapsOf(work, taken, diffs));
}
// 账上一笔重新摊开 → 照它摆折子用的那一份（mapwork.js 的 workOf；base、draft 是它落下前后的两份稿）。all：账上的各笔；
// live：现稿——从现稿一笔一笔往回退，退出那两份来，称呼照它们；后来手改过的几处退不动就不退，只碍着称呼
export function reopen(live, all, row) {
  const undo = (sc, e) => merge(sc, invert(e.diffs)).next;
  const now = agent.ledger.chainFor(all, row).filter((e) => e.id !== row.id).reduce(undo, live);
  const [before, after] = row.undone ? [now, merge(now, row.diffs).next] : [undo(now, row), now];
  return workOf(row, before, after);
}
// 撤回几笔（chain：从新到旧）。那几处后来又被改过就停下，一处不撤 → { ok:false, conflicts }；成 → { ok:true, next, keys }
export function planRevert(live, chain) {
  let next = live;
  const keys = new Set();
  for (const e of chain) {
    const back = invert(e.diffs), r = merge(next, back);
    if (r.conflicts.length) return { ok: false, conflicts: r.conflicts };
    next = r.next;
    for (const d of back) keys.add(d.at.segs[0]);
  }
  return { ok: true, next, keys: [...keys] };
}

// 落过的一笔眼下在不在稿上（落了笔、卷却没存就关了的，重开就没有了）：退掉它与它之后的，稿子一字不变，就是不在
export function isAbsent(live, chain) {
  const r = planRevert(live, chain);
  return r.ok && r.keys.every((k) => sameValue(r.next[k], live[k]));
}

// ---------- 国师想记下的：记忆、技能 ----------
// 内核在一轮里遇到 saveMemory / saveSkill 只暂存，交回结果的 sideEffects（{ id, type: 'memory'|'skill', input }），
// 等草稿真落进稿子才存，草稿放弃了就不存。接着同一份草稿干的几轮各交各的：并起来，同类同名的只留最后一份
// （存的时候同名本就后者覆盖前者），接着做时内核把先前那批原样交回来也不会重复。
const fxKey = (f) => {
  const name = String((f && f.input && f.input.name) || '').trim();
  return name ? f.type + ':' + name : 'id:' + (f && f.id);
};
export function mergeEffects(pending, incoming) {
  const out = [];
  const at = new Map();
  for (const f of (pending || []).concat(incoming || [])) {
    if (!f) continue;
    const k = fxKey(f);
    if (at.has(k)) out[at.get(k)] = f;
    else { at.set(k, out.length); out.push(f); }
  }
  return out;
}

// 折子上一条怎么称：记忆分四类（内核 saveMemory 的 type；不认得的内核按 project 存）
export const MEMORY_KIND = { user: '你的偏好', feedback: '你的反馈', project: '未尽之事', reference: '资料指引' };
export function effectRows(effects) {
  return (effects || []).map((f) => {
    const x = (f && f.input) || {};
    const name = String(x.name || '').trim() || '（没起名）';
    const body = String(x.body || '').trim();
    if (f.type === 'memory') return { id: f.id, type: 'memory', name, tag: '记忆 · ' + (MEMORY_KIND[x.type] || MEMORY_KIND.project), note: String(x.description || '').trim(), body };
    if (f.type === 'skill') return { id: f.id, type: 'skill', name, tag: '技能', note: String(x.whenToUse || x.description || '').trim(), body };
    return { id: f.id, type: String(f.type), name, tag: String(f.type), note: '', body };
  });
}

// 存下取了的那几条 → { ok, committed, error }。一条存不上整批不存（本机原样）
export function landEffects(effects) {
  if (!effects || !effects.length) return { ok: true, committed: 0 };
  let r;
  try { r = agent.commitEffects(effects); } catch (err) { return { ok: false, committed: 0, error: msg(err) }; }
  if (r && r.ok === true) return { ok: true, committed: r.committed || effects.length };
  return { ok: false, committed: 0, error: (r && r.error) || '没存上' };
}
