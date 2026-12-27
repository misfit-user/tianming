// 国师席 · 席上的样子怎么记成几页，怎么照记着的摆回去（几时存、几时取见 talks.js）。
// 杂样 desk：话题、用量、笺上没发的字、等着随它交出去的资料是哪几份（资料本身跟着卷走，见 shelf.js）；草稿 draft：与底本差在哪几处。摆回去时并到眼下的稿子上——
// 你其间改过别处的，两不相干；改的正是那几处的，听你的。
import * as agent from '../../adapter/workshop-agent.js';
import { diff } from '../model/align.js';
import { hashOf } from '../model/talk.js';
import { doneOf, packAll, unpack } from '../model/charges.js';
import { DOES } from './kinds.js';
import { onto, signOf, spotsOf } from './mapwork.js';
import { packPictures, openPictures } from './pictures.js';

// 国师正动着手时，照它上一步做完时的（st.run 里的 mind、at、log、fx，见 dock.js）
const midway = (st) => (st.run && st.run.mind ? st.run : null);
// 做到一半的是哪一件：正跑着的、眼看要接着跑的、关席时断了还没收拾的
const halfway = (st) => (st.run || st.going || {}).asked || (st.owed && st.owed.run) || null;

// ---------- 记 ----------
// pen：笺上的 { words, picks, pinned, focusOff }；left：笺上的随新话头走了
export function deskOf(st, pen, left) {
  return { request: st.request, subject: st.subject || '', autoCont: st.autoCont, notes: st.notes, told: [...st.told], ctx: st.ctx, ctxParts: st.ctxParts, usage: st.usage, speed: st.speed,
    fresh: left ? [] : [...st.fresh], listed: !!(st.pendingPlan && st.pendingPlan.listed), done: st.draft || st.owed ? doneOf(st.charges) : [], run: halfway(st), pen: left ? null : pen };
}
// 待发的图，一张一页
export const filesOf = (st, left) => (left ? [] : st.att.images.filter((im) => im.url).map(({ name, url, src }, i) => ['p' + i, { name, url, src }]));
export const mindOf = (st) => (midway(st) || {}).mind || st.conversation;
export const picsOf = (st) => (st.pics.book.list.length ? packPictures(st.pics) : null);
// 上着折子的，记折子上的几处（mapwork.js 的 layOut 分好的，摆回去时照落笔的路子重放）；没有折子的，记前后差了哪些、舆图上写过哪几批
export function draftOf(st) {
  if (!st.draft) return null;
  const run = midway(st), f = run ? null : st.folio, w = f ? st.work : { first: [], maps: [], rest: diff(st.base, run ? run.at : st.draft), whole: false };
  return { first: w.first, maps: w.maps, rest: w.rest, log: f && !w.whole ? null : run ? run.log : st.atlasLog, fx: run ? run.fx : st.fx, doubts: st.doubts, whys: st.whys, checked: st.checked, met: packAll(st.met),
    folio: f && { label: f.label, off: [...st.rejected].map((i) => hashOf(signOf(w.entries[i]))), fxOff: [...st.fxOff] } };
}
// 停在哪一步：run 国师做到一半、folio 折子等取舍（wait 眼下要落几处）、plan 计划等批、ask 等人答、left 末一回动手没做完；都不是，空着
export function standingOf(st) {
  const last = st.rows.findLast((r) => r.t === 'g' && DOES.test(r.kind)), stuck = !!last && (!last.mark || last.mark === 'err') && last.res.some((x) => x.k === 'left' || x.k === 'fault');
  const state = halfway(st) ? 'run' : st.folio || (st.owed && st.owed.folio) ? 'folio' : st.pendingPlan ? 'plan' : st.asking ? 'ask' : stuck ? 'left' : '';
  return { state, wait: st.folio && state === 'folio' ? spotsOf(st.work, st.rejected) : 0 };
}

// ---------- 摆回去 ----------
export function seatDesk(st, { meta, desk: d, mind, pics, files }) {
  const images = [];
  while (files.has('p' + images.length)) images.push(files.get('p' + images.length));
  Object.assign(st, { title: meta.title, request: d.request, subject: d.subject, autoCont: d.autoCont, notes: d.notes, told: new Set(d.told), ctx: d.ctx, ctxParts: d.ctxParts, usage: d.usage, speed: d.speed,
    conversation: mind, att: { images: images.concat(st.att.images) }, fresh: new Set([...(d.fresh || []), ...st.fresh]) }, pics ? { pics: openPictures(pics) } : null);
}
// 记着的几处并到眼下的稿子（st.base）上，草稿就又有了 → 没并进去的 [{ hunk, why, note }]。
// 图上的几批与别的改动缠着、又有几处你动过的，拆不清：一处不并，回 null
export function refill(st, d) {
  const { next, conflicts } = onto(st.base, d), lost = new Set(conflicts.map((c) => c.hunk));
  if (lost.size && d.log && d.log.length) return null;
  const log = d.log || d.maps.filter((x) => !lost.has(x)).map((x) => ({ ops: [x.op], reason: x.reason }));
  Object.assign(st, { draft: agent.makeDraft(next), atlasLog: log, atlasAt: log.length, fx: d.fx, doubts: d.doubts, whys: d.whys || [], checked: d.checked, met: unpack(d.met) });
  return conflicts;
}
