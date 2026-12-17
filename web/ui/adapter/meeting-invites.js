// Original, delivered local invitations. The travel engine owns knowledge,
// itinerary, receipt and reply. This page does not make a Hongyan letter.
const w = window;
let tickets = new WeakMap();
export function resetOffers() { tickets = new WeakMap(); }
const unique = (list, test) => {
  const rows = Array.isArray(list) ? list.filter(test) : [];
  return rows.length === 1 ? rows[0] : null;
};
function context() {
  const g = w.GM, d = w.TM?.NPC?.DailyActivities, ledger = w.TM?.NPC?.ActionLedger;
  if (!g?.running || !g._timelineId || w.TM?.Referee?.Rehearsal?.partition?.() ||
      g.busy || g._endTurnBusy || g._endTurnCommitPending || !d || !ledger) return null;
  const me = unique(g.chars, c => c?.id === g.playerCharacterId);
  return me && d.controlled(me) && me.alive === true && !me.dead ? {g, d, ledger, me} : null;
}
function delivered(m, day) {
  const r = m.deliveryRef;
  return m.status === 'delivered' && Number.isFinite(m.sentDay) && Number.isFinite(m.deliveredDay) &&
    m.deliveredDay >= m.sentDay && m.deliveredDay <= day && r?.id === 'travel-delivery:'+m.id &&
    r.fromId === m.fromId && r.toId === m.toId && r.sourceMessageId === m.id && r.termsVersion === m.termsVersion;
}
function originalInvite(s, id) {
  const {g, d, me} = s, p = unique(g._npcPlans, x => x?.id === id);
  if (!p || typeof p.id !== 'string' || !p.id || p.targetId !== me.id || p.localActivity?.kind !== 'meeting') return null;
  const v = d.view(p, me), m = v?.meeting;
  if (v?.termsVersion !== 1 || !m || m.discussion || !m.locationId) return null;
  const sender = unique(g.chars, c => c?.id === p.actorId);
  if (!sender?.name || sender.id === me.id || sender.alive !== true || sender.dead) return null;
  const q = unique(v.messages, a => a?.kind === 'meeting_request' && a.termsVersion === 1);
  const t = q?.data?.terms, day = d.day(g);
  if (!q || !q.id || q.phase !== 'execute' || q.sourceId !== p.id || q.fromId !== sender.id ||
      q.toId !== me.id || !Number.isFinite(day) || !delivered(q, day) ||
      !t || t.locationId !== m.locationId || t.locationName !== m.locationName ||
      t.requestedStartDay !== m.requestedStartDay ||
      t.durationDays !== m.durationDays || t.windowDays !== m.windowDays ||
      t.purpose !== m.purpose || typeof q.content !== 'string' || !q.content.trim()) return null;
  const card = {id:p.id, from:sender.name, original:q.content, day:m.requestedStartDay,
    duration:m.durationDays, place:t.locationName || m.locationId, receivedDay:q.deliveredDay};
  return {card, day, p, sender, v, m, q, terms:t};
}
function invitation(s,id) {
  const x = originalInvite(s,id);
  if (!x) return null;
  const {card, day, p, sender, v, m, q, terms} = x, {g, d, me} = s;
  if (p.status !== 'awaiting_response' || p.nextActorId !== me.id || v.nextPhase !== 'respond' ||
      m.ownDecision || m.ownJourney || d.exactLocation(me,g) !== m.locationId ||
      p.knowledge?.[me.id]?.lastMessageId !== q.id || !Number.isFinite(v.expiresDay) || day > v.expiresDay) return null;
  return {card, day, proof:JSON.stringify([card, q.id, q.actionId, sender.id, me.id, v.revision, v.termsVersion, terms])};
}
function originalReply(s,id) {
  const x = originalInvite(s,id);
  if (!x) return null;
  const {g, me} = s, {card, day, p, sender, v, m, q} = x;
  const reply = unique(v.messages, a => a?.kind === 'meeting_response' && a.termsVersion === 1);
  const decision = reply?.data?.response, act = reply?.actionId;
  if (!reply?.id || !/^daily-ui:[0-9]+:[0-9]+$/.test(act || '') ||
      !['accept','reject'].includes(decision) || reply.phase !== 'respond' ||
      reply.data?.phase !== reply.phase || reply.data?.actionId !== act || reply.data?.termsVersion !== 1 ||
      reply.sourceId !== p.id || reply.fromId !== me.id || reply.toId !== sender.id ||
      reply.channel !== 'travel' || reply.venueLocationId !== m.locationId ||
      !Number.isFinite(reply.sentDay) || reply.sentDay < q.deliveredDay || reply.sentDay > day ||
      m.ownDecision?.response !== decision || m.ownDecision?.day !== reply.sentDay || m.ownDecision?.termsVersion !== 1) return null;
  const step = unique(p.steps, a => a?.actionId === act && a.phase === 'respond');
  if (!step || step.id !== act+':respond' || step.actorId !== me.id || step.day !== reply.sentDay || step.termsVersion !== 1 ||
      !Number.isSafeInteger(step.beforeRevision) || step.afterRevision !== step.beforeRevision+1) return null;
  const stored = g._npcActionState?.receipts?.[JSON.stringify([act,'respond'])], result = stored?.result;
  if (!result || result.actionId !== act || result.phase !== 'respond' || result.actorId !== me.id ||
      result.planId !== p.id || result.activityKind !== 'meeting' || result.revision !== step.afterRevision ||
      result.turn !== reply.sentTurn || !['submitted','waiting','completed'].includes(result.outcome) ||
      !unique(result.operationRefs, ref => ref?.kind === 'meeting_step' && ref.id === step.id && ref.planId === p.id)) return null;
  let sign;
  try { sign = JSON.parse(stored.signature); } catch (_) { return null; } // A legacy/missing signature is not evidence.
  if (sign?.behaviorType !== 'ordinary_interaction' || sign.activityKind !== 'meeting' || sign.actorId !== me.id ||
      sign.planId !== p.id || sign.response !== decision || sign.termsVersion !== 1 ||
      sign.expectedRevision !== step.beforeRevision || sign.meeting?.ownReturnMode !== 'stay') return null;
  let status, at = null;
  if (delivered(reply, day)) { status = 'delivered'; at = reply.deliveredDay; }
  else if (reply.status === 'in_transit' && !reply.deliveryRef && reply.deliveredDay == null && Number.isFinite(reply.deliveryDay))
    status = 'traveling';
  else if (reply.status === 'undeliverable' && !reply.deliveryRef && reply.deliveredDay == null &&
      Number.isFinite(reply.failedDay) && reply.failedDay >= reply.sentDay && reply.failedDay <= day) {
    status = 'undelivered'; at = reply.failedDay;
  } else return null;
  return {...card, decision, replyId:reply.id, status, at, sent:reply.sentDay};
}
export function receipts() {
  const s = context();
  return s && Array.isArray(s.g._npcPlans) ? s.g._npcPlans
    .filter(p => p?.targetId === s.me.id && p.localActivity?.kind === 'meeting' && p.localActivity.meeting?.targetDecision)
    .map(p => originalReply(s,p.id)).filter(Boolean).sort((a,b) => b.sent-a.sent).slice(0,8) : [];
}
export function readReceipt(row) {
  const s = context(), x = s && originalReply(s,row?.id);
  return x && JSON.stringify(x) === JSON.stringify(row) ? x : null;
}
export function list() {
  const s = context();
  return s && Array.isArray(s.g._npcPlans) ? s.g._npcPlans
    .filter(p => p?.status === 'awaiting_response' && p.targetId === s.me.id && p.localActivity?.kind === 'meeting')
    .map(p => invitation(s, p.id)?.card).filter(Boolean)
    .sort((a,b) => b.receivedDay - a.receivedDay).slice(0, 8) : [];
}
export function offer(row) {
  const s = context(), x = s && invitation(s, row?.id);
  if (!x || JSON.stringify(x.card) !== JSON.stringify(row)) return null;
  const lease = s.ledger.capture();
  if (!lease) return null;
  const token = {};
  tickets.set(token, {g:s.g, lease, ...x});
  return {token, card:x.card};
}
export function respond(token, response) {
  const before = tickets.get(token); tickets.delete(token);
  if (!before || !['accept','reject'].includes(response)) return false;
  const s = context(), x = s && invitation(s, before.card.id);
  if (!x || s.g !== before.g || !s.ledger.current(before.lease) ||
      x.day !== before.day || x.proof !== before.proof) return false;
  // This original venue is already the recipient's verified current place.
  // Accept only that case, with a disclosed choice to stay at their own place.
  const original = s.d.ticket(s.me,{planId:x.card.id,phase:'respond'});
  if (!original) return false;
  const result = s.d.submitHuman(original,{response,meeting:{ownReturnMode:'stay'}});
  const p = unique(s.g._npcPlans, y => y?.id === x.card.id);
  const reply = unique(p?.messages, y => y?.kind === 'meeting_response' && y.actionId === original &&
      y.fromId === s.me.id && y.toId === p.actorId && y.data?.response === response && y.termsVersion === 1);
  return !!reply && (result?.outcome === 'submitted' || result?.outcome === 'waiting' || result?.outcome === 'completed');
}
