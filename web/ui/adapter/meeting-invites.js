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
function invitation(s, id) {
  const {g, d, me} = s, p = unique(g._npcPlans, x => x?.id === id);
  if (!p || typeof p.id !== 'string' || !p.id || p.targetId !== me.id || p.status !== 'awaiting_response' ||
      p.nextActorId !== me.id || p.localActivity?.kind !== 'meeting') return null;
  const v = d.view(p, me), m = v?.meeting;
  if (v?.nextPhase !== 'respond' || v.termsVersion !== 1 || !m || m.ownDecision || m.ownJourney ||
      m.discussion || !m.locationId || d.exactLocation(me, g) !== m.locationId) return null;
  const sender = unique(g.chars, c => c?.id === p.actorId);
  if (!sender?.name || sender.id === me.id || sender.alive !== true || sender.dead) return null;
  const q = unique(v.messages, a => a?.kind === 'meeting_request' && a.termsVersion === 1);
  const r = q?.deliveryRef, t = q?.data?.terms, day = d.day(g);
  if (!q || !q.id || q.phase !== 'execute' || q.sourceId !== p.id || q.fromId !== sender.id ||
      q.toId !== me.id || q.status !== 'delivered' || p.knowledge?.[me.id]?.lastMessageId !== q.id ||
      !Number.isFinite(day) || !Number.isFinite(v.expiresDay) || day > v.expiresDay ||
      !Number.isFinite(q.deliveredDay) || q.deliveredDay > day ||
      !r || r.id !== 'travel-delivery:'+q.id || r.fromId !== q.fromId || r.toId !== q.toId ||
      r.sourceMessageId !== q.id || r.termsVersion !== v.termsVersion ||
      !t || t.locationId !== m.locationId || t.locationName !== m.locationName ||
      t.requestedStartDay !== m.requestedStartDay ||
      t.durationDays !== m.durationDays || t.windowDays !== m.windowDays ||
      t.purpose !== m.purpose || typeof q.content !== 'string' || !q.content.trim()) return null;
  const card = {id:p.id, from:sender.name, original:q.content, day:m.requestedStartDay,
    duration:m.durationDays, place:t.locationName || m.locationId, receivedDay:q.deliveredDay};
  return {card, day, proof:JSON.stringify([card, q.id, q.actionId, sender.id, me.id, v.revision, v.termsVersion, t])};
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
