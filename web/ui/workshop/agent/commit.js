// 国师席 · 落笔的判断（纯逻辑，不碰界面）：草稿带来了哪些问题；按你的取舍拼出要落进工作本的那一份；
// 落下的一笔怎么记账、怎么撤回；国师想记下的记忆、技能怎么并、怎么称、怎么存。
// 席上（dock.js）只管画和问；这里的结论与落笔时的拦截同一口径——折子上说「不拦」，落笔时就不会被拦。
import * as agent from '../../adapter/workshop-agent.js';
import { diff, merge, invert } from '../model/align.js';
import { coerceCollections, groupDiffs } from '../model/folio.js';

const uniq = (arr) => [...new Set(arr)];
const msg = (err) => String((err && err.message) || err || '未知错误');

// base：开工时的稿；draft：国师的草稿；baseIssues：base 的全部校验提示（Set，可缺）
// blocking：会拦住落笔的新问题（九组校验加开局体检，与 planCommit 同一口径）；warn：其余各组的新提示，不拦；
// old：剧本原有的提示；clean：两样都没有
export function verdictOf(base, draft, baseIssues) {
  let blocking;
  try { blocking = uniq(agent.newIssues(base, draft).fresh); } catch (err) { blocking = ['校验没跑完：' + msg(err)]; }
  const warn = [];
  const now = agent.issuesOf(draft);
  if (baseIssues && now) for (const x of now) if (!baseIssues.has(x) && !blocking.includes(x)) warn.push(x);
  return { blocking, warn, old: baseIssues ? [...baseIssues] : [], clean: !blocking.length && !warn.length };
}

// live：工作本里此刻的稿；diffs：草稿相对开工时的改动（align.js 的 diff）；take(d)：这一条取不取。
// 成：{ ok:true, next, keys, accepted, fix }——next 是落笔后的整卷（没动到的枝与现稿共用），keys 是要整键换进工作本的顶层键。
// 不成：{ ok:false, reason }，reason 为 'empty'（一条没取）、'conflict'（国师干活期间这几处被手改过，conflicts 列 { hunk, why }，见 align.js 的 merge）、
// 'issues'（照这样取舍会带来新问题，fresh 列出来）
export function planCommit(live, diffs, take) {
  const accepted = diffs.filter(take);
  if (!accepted.length) return { ok: false, reason: 'empty' };
  const { next, conflicts } = merge(live, accepted);
  if (conflicts.length) return { ok: false, reason: 'conflict', conflicts };
  const fix = coerceCollections(next, live);
  let fresh;
  try { fresh = agent.newIssues(live, next).fresh; } catch (err) { fresh = ['校验没跑完：' + msg(err)]; }
  if (fresh.length) return { ok: false, reason: 'issues', fresh: uniq(fresh) };
  const keys = new Set(accepted.map((d) => d.at.segs[0]));
  for (const k of fix.touched) keys.add(k);
  return { ok: true, next, keys: [...keys], accepted, fix };
}

// ---------- 改动账 ----------
// 落下的一笔记什么：前后两份实际差了哪些（按条目，撤回就照它反着并），与几条几名（两边工坊的改动账都照这个称呼）
export function ledgerEntry(before, after) {
  const diffs = diff(before, after), counts = { add: 0, chg: 0, rm: 0 };
  const names = groupDiffs(diffs, before, after).map((g) => {
    const op = g.status === 'added' ? 'add' : g.status === 'removed' ? 'rm' : 'chg';
    counts[op]++;
    return { op, top: g.top, name: g.name };
  });
  return { diffs, aligned: true, counts, names: names.slice(0, 24), total: diffs.length };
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
