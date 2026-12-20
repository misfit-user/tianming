// 国师席 · 落笔的判断（纯逻辑，不碰界面）：草稿带来了哪些问题；按你的取舍拼出要落进工作本的那一份。
// 席上（dock.js）只管画和问；这里的结论与落笔时的拦截同一口径——折子上说「不拦」，落笔时就不会被拦。
import * as agent from '../../adapter/workshop-agent.js';
import { coerceCollections } from '../model/folio.js';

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

// live：工作本里此刻的稿；draft：草稿；diffs：草稿相对开工时的改动；take(d)：这一条取不取。
// 成：{ ok:true, next, keys, accepted, fix }——next 是落笔后的整卷（深拷贝），keys 是要整键换进工作本的顶层键。
// 不成：{ ok:false, reason }，reason 为 'empty'（一条没取）、'conflict'（国师干活期间这几处被手改过，conflicts 列路径）、
// 'issues'（照这样取舍会带来新问题，fresh 列出来）。草稿被截断等别的错照常抛出。
export function planCommit(live, draft, diffs, take) {
  const accepted = diffs.filter(take);
  if (!accepted.length) return { ok: false, reason: 'empty' };
  let next;
  try {
    next = agent.applySelected(live, draft, diffs, take);
  } catch (err) {
    if (err && err.code === 'edit-conflict') return { ok: false, reason: 'conflict', conflicts: (err.conflicts || []).map((c) => String(c.path || c)) };
    throw err;
  }
  const fix = coerceCollections(next, live);
  let fresh;
  try { fresh = agent.newIssues(live, next).fresh; } catch (err) { fresh = ['校验没跑完：' + msg(err)]; }
  if (fresh.length) return { ok: false, reason: 'issues', fresh: uniq(fresh) };
  const keys = new Set(accepted.map((d) => String(d.path).split('.')[0]));
  for (const k of fix.touched) keys.add(k);
  return { ok: true, next, keys: [...keys], accepted, fix };
}
