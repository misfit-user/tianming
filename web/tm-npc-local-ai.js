// Bounded ordinary choices. No model, organization binding, world clock or second activity store.
(function (root) {
  'use strict';
  var TM = root.TM = root.TM || {}, NPC = TM.NPC = TM.NPC || {};
  var config = Object.freeze({ actorsPerBatch: 12, decisionsPerBatch: 12, decisionsPerEvent: 48, initialDecisions: 4, initialNewContacts: 1, maxCandidates: 6, greetingThreshold: 24, dutyPlansPerBatch: 4 });
  var running = false, queued = null;
  function domain() { return NPC.DailyActivities; }
  function ledger() { return NPC.ActionLedger; }
  function arr(v) { return Array.isArray(v) ? v : []; }
  function hash(s) { var n = 2166136261; for (var i = 0; i < s.length; i++) { n ^= s.charCodeAt(i); n = Math.imul(n, 16777619); } return n >>> 0; }
  function player(ch) { return domain().controlled(ch); }
  function actor(key) { return domain().person(key, root.GM); }
  function order(a, b) { a = String(a); b = String(b); return a < b ? -1 : a > b ? 1 : 0; }
  function copy(v) { return v == null ? v : JSON.parse(JSON.stringify(v)); }
  function key(v) { return v == null ? '' : String(v).trim(); }
  function finite(v) { return v != null && v !== '' && isFinite(Number(v)); }
  // Quota values are domain data, not UI strings.  In particular, null must
  // never become zero through Number(null) or the global isFinite().
  function finiteNumber(v) { return typeof v === 'number' && Number.isFinite(v); }
  function currentDay() { return TM.SimTime && TM.SimTime.now ? TM.SimTime.now(root.GM) : Number(root.GM && root.GM.turn || 0); }
  function sameId(a, b) { return key(a) !== '' && key(a) === key(b); }
  function list(v) { return Array.isArray(v) ? v : []; }
  function personality(ch) {
    var out = { greed: 0, compassion: 0, honor: 0, sociability: 0, caution: 0 };
    var ids = arr(ch.traitIds), defs = arr(root.P && root.P.traitDefinitions);
    defs.filter(function (d) { return ids.indexOf(d.id) >= 0; }).forEach(function (d) {
      Object.keys(out).forEach(function (k) { out[k] += Number(d.dims && d.dims[k] || 0); });
    });
    return out;
  }
  function inclination(ch, other, kind) {
    var virtue = typeof root._npcWuchangProfile === 'function' ? root._npcWuchangProfile(ch) : {}, traits = personality(ch);
    var relation = other ? domain().relation(ch, other) : 0, role = other ? domain().relationKind(ch, other) : '', stress = Math.max(0, Math.min(100, Number(ch.stress || 0)));
    if(role==='teacher'||role==='family')relation+=8;
    return { score: 35 + relation * 0.45 + (Number(virtue.ren || 50) - 50) * 0.12 + (Number(virtue.xin || 50) - 50) * 0.08
      - stress * 0.5 + traits.compassion * 5 - traits.greed * (kind === 'assistance' ? 5 : 1),
      li: Number(virtue.li || 50), xin: Number(virtue.xin || 50), sociability: traits.sociability, stress: stress };
  }
  // Local actor decision only: consideration of an evidenced acknowledgment
  // has no text analysis, sending, acceptance of work, or result writeback.
  function officialReceiptReply(ch,issuer,caseId,day){
    var D=domain();
    if(!D||!ch||!issuer||ch===issuer||D.controlled(ch)||D.person(ch.id,root.GM)!==ch||
       D.person(issuer.id,root.GM)!==issuer||typeof caseId!=='string'||!caseId||!Number.isSafeInteger(day)||day<0)return false;
    var d=inclination(ch,issuer,'official_receipt'),spread=hash(JSON.stringify([ch.id,caseId,day]))%13-6;
    return Number.isFinite(d.score)&&d.stress<75&&d.score+spread>=18;
  }
  function dueCandidates(ch, related) {
    var D = domain(), candidates = [];
    related.forEach(function (p) {
      var view = D.view(p, ch); if (!view || !view.nextPhase) return;
      var other = actor(ch.id === p.actorId ? p.targetId : p.actorId), disposition = inclination(ch, other, view.kind);
      if(view.kind==='introduction'&&ch.id===p.targetId){var third=actor(p.localActivity.thirdPartyId);if(third)disposition.score+=D.relation(ch,third)*0.7;}
      var d = { planId: p.id, phase: view.nextPhase, expectedRevision: view.revision, termsVersion: view.termsVersion }, reason = '继续已送达的事项';
      if (view.kind === 'meeting' && d.phase === 'depart' && NPC.Meetings.departureReady && !NPC.Meetings.departureReady(p, ch).ok) return;
      if (d.phase === 'respond') {
        if (disposition.score < 4) { d.response = 'reject'; reason = '本人对这项请求意愿不足'; }
        else if (disposition.stress >= 75 && Number(p.localActivity.deferrals || 0) < D.config.maxDeferrals) { d.response = 'defer'; reason = '当前负担较重，明确请求延期'; }
        else if (view.kind === 'meeting') { d.response = disposition.score < 22 ? (Number(p.localActivity.deferrals || 0) < D.config.maxDeferrals ? 'defer' : 'reject') : 'accept'; reason = '按关系、负担和已知行程决定是否赴约'; }
        else if (view.kind === 'consultation') {
          d.response = disposition.score < 18 ? 'reject' : disposition.stress >= 65 && p.localActivity.deferrals < D.config.maxDeferrals ? 'defer' : disposition.score < 42 ? 'brief' : 'accept';
          reason = disposition.score < 18 ? '对方与当前话题关系不足，婉拒请益' : d.response === 'defer' ? '当前负担较重，暂缓请益' : d.response === 'brief' ? '延期次数已到上限，只接受一次简短切磋' : '按已知往来和当前负担接受一次具体请益';
        }
        else if (view.kind === 'greeting') { d.response = disposition.score > 45 && disposition.sociability >= 0 ? 'warm' : 'brief'; reason = '依已有往来选择答复方式'; }
        else if (view.kind === 'assistance' && !arr(p.localActivity.task && p.localActivity.task.materials).length) { d.response = 'conditions'; reason = '已收到的任务缺少材料'; }
        else if (view.kind === 'assistance' && disposition.score < 22 && p.localActivity.task.materials.length > 1) { d.response = 'partial'; reason = '只愿承接较小范围'; }
        else if (view.kind === 'introduction' && ch.id === p.localActivity.thirdPartyId && disposition.li >= 70 && disposition.score < 65) { d.response = 'conditions'; reason = '愿先约明仅通书的边界'; }
        else { d.response = 'accept'; reason = '依本人关系、意愿和当前负担承接'; }
      } else if (d.phase === 'agree') {
        d.response = disposition.score < 0 ? 'reject' : 'accept'; reason = '核对已收到的当前条件';
        if (view.kind === 'assistance' && !arr(p.localActivity.proposedTask && p.localActivity.proposedTask.materials).length) {
          var material = D.selectMaterial(ch, p.localActivity.task);
          if (material) d.task = { kind: 'material_summary', title: '整理现有材料清单', materialRefs: [material.ref] };
          else { d.phase = 'cancel'; delete d.response; reason = '本人暂无可提供材料，结束本次请求'; }
        }
      } else if (d.phase === 'perform' && view.kind === 'consultation') {
        var preference = p.localActivity && p.localActivity.preferredExchange || 'explain';
        d.exchangeChoice = preference === 'question' ? 'question' : disposition.li >= 70 ? 'counter' : 'explain';
        reason = '依据具体话题和本人已知经历选择交流方式';
      } else if (d.phase === 'discuss' && view.kind === 'meeting' && view.meeting && view.meeting.discussion) {
        d.exchangeChoice = view.meeting.discussion.preferredExchange || (disposition.li >= 70 ? 'counter' : 'question');
        reason = '到场后依据当前话题选择现场交流方式';
      } else if (d.phase === 'discuss_response' && view.kind === 'meeting' && view.meeting && view.meeting.discussion) {
        d.response = disposition.score < 18 ? 'uncertain' : disposition.li >= 70 ? 'counter' : 'answer';
        reason = d.response === 'uncertain' ? '说明现场仍有未确认之处' : '依据现场问题独立作答';
      } else if (d.phase === 'question_answer' && view.kind === 'consultation') {
        d.response = disposition.score < 18 ? 'uncertain' : 'answer';
        reason = d.response === 'answer' ? '依据自己的理解回答对方的具体问题' : '说明目前只能给出有限理解';
      } else if (d.phase === 'followup_response' && view.kind === 'consultation') {
        d.response = disposition.stress >= 80 && Number(p.localActivity.followUp && p.localActivity.followUp.deferrals || 0) < 1 ? 'defer' : disposition.score < 8 ? 'decline' : 'answer';
        reason = d.response === 'answer' ? '按当前话题和可用时间回应一次追问' : d.response === 'defer' ? '当前负担仍重，暂缓这一次追问' : '当前不再承接同一追问';
      } else if (d.phase === 'feedback') {
        if (view.kind === 'consultation') {
          d.response = p.localActivity.followUp && p.localActivity.followUp.status === 'received' ? 'reflect' :
            D.consultationHistory(ch, p.localActivity.topicId) ? 'reflect' : 'ask';
          reason = d.response === 'ask' ? '本次交流仍有一个具体问题，提出一次有界追问' : '依据已收到的答复整理本人的理解';
        }
        else { d.response = disposition.score >= 20 ? 'satisfied' : 'ack'; reason = '对实际收到的文书作反馈'; }
      }
      else if (d.phase === 'cancel') reason = '本地递送未能安排，结束此项请求';
      candidates.push({ priority: 1000 + Math.max(0, D.day() - p.localActivity.createdDay), source: p.id + ':' + view.revision + ':' + d.phase,
        action: d, reason: reason, planId: p.id });
    });
    return candidates;
  }
  function opportunityCandidates(ch) {
    var D = domain(), opportunities = D.consultationOpportunities ? D.consultationOpportunities(ch, root.GM) : [];
    return opportunities.map(function (o) {
      if (o.sendable === false) return null;
      var target = actor(o.action && o.action.targetId), disposition = inclination(ch, target, 'consultation');
      // A real source creates an opportunity, but it does not compel a new
      // contact.  Current burden and the actor's relation/temperament still
      // decide whether the local scheduler picks it up this turn.
      if (disposition.stress > 80 || disposition.score < 8) return null;
      return { priority: o.priority + Math.max(0, Math.round(disposition.score / 10)), source: o.source, reason: o.reason,
        action: { activityKind: 'consultation', targetId: o.action.targetId, sourceOpportunity: o.action.consultation && o.action.consultation.sourceOpportunity,
          consultation: o.action.consultation } };
    }).filter(Boolean);
  }
  function candidates(ch, related, options) {
    var D = domain(), due = dueCandidates(ch, related), out = [], b = D.budget(ch);
    if (b.steps >= D.config.dailySteps) return [];
    // Due responses keep their high priority, but a newly discovered
    // opportunity must not hide an already valid local goal.  Starts are
    // still bounded separately from the number of candidates shown.
    if (b.starts < D.config.dailyStarts) out = opportunityCandidates(ch);
    if (b.starts < D.config.dailyStarts) arr(ch.localGoals).forEach(function (goal) {
      if (!goal || !goal.id || goal.status === 'cancelled' || !/^(greeting|introduction|assistance|meeting|consultation)$/.test(goal.kind)) return;
      if (typeof root._npcPlanningGoalReady === 'function' && !root._npcPlanningGoalReady(goal)) return;
      var source = String(goal.id) + ':' + Number(goal.version || 1);
      if (related.some(function (p) { return p.actorId === ch.id && p.localActivity.sourceGoalId === source; })) return;
      var target = actor(goal.targetId), third = goal.kind === 'introduction' && actor(goal.thirdPartyId);
      if (!target || target === ch || !D.knows(ch, target) || goal.kind === 'introduction' && (!third || !D.knows(ch, third))) return;
      var willingness = inclination(ch, target, goal.kind);
      if (willingness.stress > 90 || willingness.score < 0) return;
      var meeting = goal.meeting;
      if (goal.kind === 'meeting' && meeting && meeting.discussion && root.TM.NPC.Meetings && typeof root.TM.NPC.Meetings.topicHistory === 'function' && root.TM.NPC.Meetings.topicHistory(ch, meeting.discussion.topicId) > 0) {
        meeting = copy(meeting); meeting.discussion = copy(meeting.discussion); meeting.discussion.preferredExchange = 'question';
      }
      out.push({ priority: 50 + willingness.score, source: 'goal:' + source, reason: goal.kind === 'meeting' && meeting && meeting.discussion && meeting.discussion.preferredExchange === 'question' ? '依据上次现场结果留下针对性追问' : '推进本人明确的普通交往目标',
        action: { activityKind: goal.kind, targetId: target.id, thirdPartyId: third && third.id || '', sourceGoalId: source, task: goal.task, meeting: meeting, consultation: goal.consultation } });
    });
    if (!out.length && !due.length && !(options && options.skipUnsolicited) && b.starts < D.config.dailyStarts) {
      D.knownIds(ch).forEach(function (key) {
        var target = actor(key); if (!target || target === ch) return;
        var relation = D.relation(ch, target), role = D.relationKind(ch, target), disposition = inclination(ch, target, 'greeting');
        if(role==='teacher'||role==='family')relation+=25;
        var contact = D.contactFor(ch, target);
        if (relation < config.greetingThreshold && !contact || disposition.stress > 80 || disposition.score < 8) return;
        var cool = D.readState().cooldowns[ch.id + ':' + target.id + ':greeting'];
        if (cool && (cool.turn === root.GM.turn || D.day() < cool.day + D.config.contactCooldownDays)) return;
        var recentExchange=related.some(function(p){return arr(p.messages).some(function(m){
          var knownPair=m.fromId===ch.id&&m.toId===target.id||m.fromId===target.id&&m.toId===ch.id&&m.status==='delivered';
          return knownPair&&(m.sentTurn===root.GM.turn||m.sentDay!=null&&D.day()<m.sentDay+D.config.contactCooldownDays);
        });});
        if(recentExchange)return;
        if (related.some(function (p) { return !D.terminal(p) && (p.actorId === ch.id && p.targetId === target.id || p.targetId === ch.id && p.actorId === target.id); })) return;
        out.push({ priority: relation + (contact ? 8 : 0) + disposition.sociability * 3 + hash(ch.id + ':' + key + ':' + root.GM.turn) % 5,
          source: 'contact:' + key + ':' + root.GM.turn, reason: contact ? '依已获知的引见约定继续通书' : '已有来往且近期未通问', action: { activityKind: 'greeting', targetId: key } });
      });
    }
    // Pending work always wins over a new start, while other executable
    // choices remain visible for the player and for bounded local selection.
    return due.concat(out).sort(function (a, b) { return b.priority - a.priority || order(a.source, b.source); }).slice(0, config.maxCandidates);
  }
  function prepareEvent(source, detail) {
    var D = domain(), st = D.readState();
    var period = Math.floor(D.day());
    var key = source === 'response' ? 'response:' + String(detail && detail.actionId || '') : 'day:' + period;
    var samePeriod = st.event && (st.event.periodStartDay === period || st.event.periodStartDay == null && st.event.turn === root.GM.turn);
    if (samePeriod && st.event.remaining > 0 && st.event.active && (source === 'resume' || source === st.event.source && (source !== 'response' || st.lastEventKey === key))) return st.event;
    if (st.lastEventKey === key || source !== 'response' && (st.initializedDay === period || st.initializedDay == null && st.initializedTurn === root.GM.turn)) return null;
    if (source === 'response' && (!detail || !detail.actionId)) return null;
    if (source !== 'response') { st.initializedTurn = root.GM.turn; st.initializedDay = period; }
    st.lastEventKey = key;
    // Initial entry is a small playable greeting/request cycle, not a full-population startup settlement.
    st.event = { id: key, remaining: source === 'enter' ? config.initialDecisions : config.decisionsPerEvent, batches: source === 'enter' ? 1 : 4, newContacts: 0, active: true, source: source, turn: root.GM.turn, periodStartDay: period, planId: source === 'response' && detail && detail.planId || '' };
    return st.event;
  }
  // Office leave/delegation is a regular local choice, not a model fallback.
  // It runs only for NPC participants whose current message has been delivered;
  // player decisions remain pending for the existing human UI.
  function officeLeaveForPlan(p) {
    var row = TM.OfficeHolderState && TM.OfficeHolderState.position(root.GM, { positionId: p.officeTenure && p.officeTenure.positionId, organizationId: p.officeTenure && p.officeTenure.organizationId });
    var st = row && TM.OfficeTenure && TM.OfficeTenure.state(row, false);
    return st && arr(st.leaves).find(function (v) { return v && v.id === p.officeTenure.leaveId; }) || null;
  }
  // A public-transfer plan carries a reference to an existing matter and its
  // material.  The resolver is deliberately read-only and accepts stable IDs
  // from the stores already used by the game; it never treats a label or a
  // purpose sentence as evidence.
  function dutyRecords(g) {
    g = g || root.GM || {};
    return [
      { kind: 'memorial', rows: arr(g.memorials) },
      { kind: 'document', rows: arr(g.documents) },
      { kind: 'task', rows: arr(g.tasks).concat(arr(g.workItems), arr(g.activeTasks)) },
      { kind: 'plan', rows: arr(g._npcPlans) },
      { kind: 'duty_matter', rows: arr(g._npcDutyMatters) }
    ];
  }
  function dutyRecord(ref, g) {
    ref = ref || {}; g = g || root.GM || {};
    var id = key(ref.id || ref.matterId || ref.documentId), kind = key(ref.kind || '');
    if (!id) return null;
    var hits = [];
    dutyRecords(g).forEach(function (bucket) {
      if (kind && kind !== bucket.kind && !(kind === 'work_item' && bucket.kind === 'task')) return;
      bucket.rows.forEach(function (row) {
        if (row && sameId(row.id || row.matterId || row.documentId, id)) hits.push({ row: row, kind: bucket.kind });
      });
    });
    return hits.length === 1 ? hits[0] : null;
  }
  function dutyRef(ref) {
    ref = ref || {};
    var id = key(ref.id || ref.matterId || ref.documentId), kind = key(ref.kind || 'document');
    if (!id || !/^[A-Za-z0-9_.:/-]{1,200}$/.test(id)) return null;
    return { kind: kind, id: id, version: finite(ref.version) ? Number(ref.version) : null };
  }
  function dutyRefs(task, record) {
    var basis = task && (task.basis || task.requestBasis) || {}, refs = list(basis.sourceRefs || basis.materialRefs || task && task.sourceRefs);
    if (!refs.length && record && record.row) refs = list(record.row.sourceRefs || record.row.materialRefs || record.row.materials);
    return refs.map(dutyRef).filter(Boolean);
  }
  function dutyVisible(ch, record, task) {
    if (!record || !record.row || !ch) return false;
    var row = record.row, id = key(ch.id), basis = task && (task.basis || task.requestBasis) || {};
    if (row.public === true || /^(public|open|published)$/.test(key(row.visibility || row.access))) return true;
    if (sameId(row.actorId || row.authorId || row.ownerId || row.requesterId, id)) return true;
    if (list(row.knownTo || row.visibleTo || row.audienceIds || row.recipientIds).some(function (v) { return sameId(v, id); })) return true;
    if (row.private === true || row.secret === true || /^(private|secret|hidden)$/.test(key(row.visibility))) return false;
    // Organization membership alone is not proof that a private record was
    // delivered to this person.  A record must opt into member visibility (or
    // name an explicit audience); an assignment only supplies the authority to
    // act after the record is known.
    var org = key(basis.organizationId || task && task.organizationId);
    if (!org || !(sameId(row.organizationId, org) || sameId(row.factionId, org))) return false;
    var memberReadable = row.organizationReadable === true || row.memberReadable === true ||
      /^(organization|members|office)$/.test(key(row.visibility || row.access || row.accessPolicy));
    if (!memberReadable) return false;
    return !!(TM.OfficeHolderState && TM.OfficeHolderState.activeAssignments && TM.OfficeHolderState.activeAssignments(root.GM, ch, { organizationId: org }).length);
  }
  var paidOfficeReading=Symbol();
  function dutyMatter(task, ch, readingPayment) {
    readingPayment=readingPayment===paidOfficeReading;
    var basis = task && (task.basis || task.requestBasis) || {}, ref = dutyRef(basis.matterRef || task && task.matterRef), hit = dutyRecord(ref, root.GM);
    if (!ref) return { ok: false, reason: 'duty_matter_reference_required' };
    if (!hit) return { ok: false, reason: 'duty_matter_not_found', matterRef: ref };
    var row = hit.row, version = finite(row.version || row.revision) ? Number(row.version || row.revision) : 1;
    if (ref.version != null && version !== ref.version) return { ok: false, reason: 'duty_matter_version_mismatch', matterRef: ref, actualVersion: version };
    if (!dutyVisible(ch, hit, task)) return { ok: false, reason: 'duty_matter_not_known', matterRef: ref };
    if (!readingPayment && /^(closed|cancelled|rejected|superseded)$/.test(key(row.status))) return { ok: false, reason: 'duty_matter_not_open', matterRef: ref };
    var subjectId = key(basis.subjectId || task && task.subjectId), rowSubject = key(row.subjectId || row.objectId || row.beneficiaryId);
    if (subjectId && rowSubject && subjectId !== rowSubject) return { ok: false, reason: 'duty_matter_subject_mismatch', matterRef: ref };
    var policy = row.transferPolicy || row.publicTransfer || {};
    var pendingTransfer = row.requestedTransfer || row.transferRequest || null;
    if (!readingPayment && row.allowPublicTransfer !== true && policy.allowMoney !== true && policy.allowPublicTransfer !== true && !pendingTransfer) return { ok: false, reason: 'duty_purpose_not_authorized', matterRef: ref };
    return { ok: true, ref: ref, record: row, version: version, policy: policy, pendingTransfer: pendingTransfer, pendingPolicy: !!(pendingTransfer && policy.allowMoney !== true && policy.allowPublicTransfer !== true && row.allowPublicTransfer !== true), subjectId: subjectId || rowSubject };
  }
  function dutyEvidence(task, ch, options, readingPayment) {
    options = options || {};
    var matter = dutyMatter(task, ch, readingPayment);
    readingPayment=readingPayment===paidOfficeReading;
    if (!matter.ok) return matter;
    if (!readingPayment && matter.pendingPolicy && options.allowPendingPolicy !== true) return { ok: false, reason: 'duty_purpose_not_authorized', matter: matter };
    var refs = dutyRefs(task, matter.record), basis = task && (task.basis || task.requestBasis) || {};
    if (!refs.length) return { ok: false, reason: 'duty_material_reference_required', matter: matter };
    var checked = [], missing = [], hidden = [], unverified = [], unrelated = [];
    function refMatches(a, b) { return a && b && key(a.kind) === key(b.kind) && key(a.id) === key(b.id) && (a.version == null || b.version == null || Number(a.version) === Number(b.version)); }
    function materialRelated(row, ref) {
      var matterRow = matter.record || {}, declared = list(matterRow.sourceRefs || matterRow.materialRefs || matterRow.materials).map(dutyRef).filter(Boolean);
      var verified = list(matterRow.verifiedSourceRefs).map(dutyRef).filter(Boolean);
      if (matterRow.sourceRefsState === 'verified' && !verified.some(function (x) { return refMatches(x, ref); })) return false;
      if (matterRow.sourceRefsState !== 'submitted' && declared.some(function (x) { return refMatches(x, ref); })) return true;
      var linked = row && (row.matterId || row.matterRef || row.sourceMatterId || row.relatedMatterId);
      if (linked && typeof linked === 'object') linked = linked.id;
      if (linked && key(linked) === key(matter.ref.id)) return true;
      var rowSubject = key(row && (row.subjectId || row.objectId || row.beneficiaryId));
      var org = key(row && (row.organizationId || row.factionId));
      return !!(matter.subjectId && rowSubject && rowSubject === matter.subjectId && (!org || !matter.record.organizationId || org === key(matter.record.organizationId)));
    }
    refs.forEach(function (ref) {
      var hit = dutyRecord(ref, root.GM);
      if (!hit) { missing.push(ref); return; }
      var version = finite(hit.row.version || hit.row.revision) ? Number(hit.row.version || hit.row.revision) : 1;
      if (ref.version != null && version !== ref.version) { missing.push(Object.assign({}, ref, { reason: 'version_mismatch' })); return; }
      if (!dutyVisible(ch, hit, task)) { hidden.push(ref); return; }
      if (!materialRelated(hit.row, ref)) { unrelated.push(Object.assign({}, ref, { reason: 'matter_association_missing' })); return; }
      // Missing provenance is unknown.  It may support a request or a
      // follow-up question, but it cannot support a payment as an observed
      // fact merely because the row exists.
      var factStatus = key(hit.row.factStatus || hit.row.status);
      if (!factStatus || /^(claimed|alleged|rumor|unverified|planned|reported|unknown|draft)$/.test(factStatus)) { unverified.push(Object.assign({}, ref, { factStatus: factStatus || 'unknown' })); return; }
      checked.push({ kind: ref.kind, id: ref.id, version: version, factStatus: factStatus });
    });
    if (missing.length) return { ok: false, reason: 'duty_material_not_found_or_stale', matter: matter, missing: missing };
    if (hidden.length) return { ok: false, reason: 'duty_material_not_readable', matter: matter, hidden: hidden };
    if (unrelated.length) return { ok: false, reason: 'duty_material_not_related', matter: matter, unrelated: unrelated };
    if (unverified.length) return { ok: false, reason: 'duty_material_unverified', matter: matter, unverified: unverified };
    if (matter.record.sourceRefsState === 'submitted' && options.allowPendingPolicy !== true) return { ok: false, reason: 'duty_material_not_verified', matter: matter, checked: checked };
    if (readingPayment) return { ok: true };
    var amounts = task && task.amounts || {}, resources = Object.keys(amounts).filter(function (k) { return Number(amounts[k]) > 0; });
    if (resources.some(function (k) { return k !== 'money'; })) return { ok: false, reason: 'unsupported_duty_resource', matter: matter, checked: checked };
    var requested = Number(amounts.money || 0), rawMax = Object.prototype.hasOwnProperty.call(matter.policy, 'maxMoney') ? matter.policy.maxMoney :
      (Object.prototype.hasOwnProperty.call(matter.record, 'maxMoney') ? matter.record.maxMoney : null), max = null, quotaKind = 'unconfigured';
    if (!finite(requested) || requested <= 0) return { ok: false, reason: 'specific_positive_money_required', matter: matter, checked: checked };
    var expectedSource = key(matter.record.fromAccount || matter.record.sourceAccount), expectedTarget = key(matter.record.toAccount || matter.record.destinationAccount);
    if (expectedSource && key(task.fromAccount) !== expectedSource) return { ok: false, reason: 'duty_source_scope_mismatch', matter: matter, checked: checked };
    if (expectedTarget && key(task.toAccount) !== expectedTarget) return { ok: false, reason: 'duty_target_scope_mismatch', matter: matter, checked: checked };
    // Free-form wording is a request description.  Only a structured purpose
    // kind participates in the authorization scope, when a matter declares
    // one; otherwise the linked matter and subject/account bindings are the
    // supported deterministic purpose checks.
    var declaredPurpose = key(matter.record.purposeKind), taskPurpose = key(task.purposeKind || basis.purposeKind);
    if (declaredPurpose && taskPurpose && declaredPurpose !== taskPurpose) return { ok: false, reason: 'duty_purpose_scope_mismatch', matter: matter, checked: checked };
    if (rawMax !== null && rawMax !== undefined && rawMax !== '') {
      if (!finiteNumber(rawMax) || rawMax < 0) return { ok: false, reason: 'duty_quota_unknown', matter: matter, checked: checked };
      max = Math.floor(rawMax); quotaKind = 'finite_total';
    }
    var spent = 0;
    if (quotaKind === 'finite_total') list(root.GM && root.GM._publicTreasuryTransfers).forEach(function (receipt) {
      var ev = receipt && receipt.dutyEvidence, mr = ev && ev.matterRef;
      if (mr && key(mr.id) === key(matter.ref.id) && key(mr.kind) === key(matter.ref.kind)) spent += Number(receipt.result && receipt.result.paid && receipt.result.paid.money || 0);
    });
    var remaining = quotaKind === 'finite_total' ? Math.max(0, max - spent) : null;
    var allowPartial = task.allowPartial === true || basis.allowPartial === true || matter.policy.allowPartial === true;
    if (quotaKind === 'finite_total' && requested > remaining && !(allowPartial && remaining > 0)) return { ok: false, reason: 'duty_amount_exceeds_remaining', matter: matter, checked: checked, maxMoney: max, spentMoney: spent, remainingMoney: remaining, quota: { kind: quotaKind, limit: max, used: spent, remaining: remaining } };
    return { ok: true, matter: matter, checked: checked, requestedMoney: requested,
      allowPartial: allowPartial,
      maxMoney: quotaKind === 'finite_total' ? max : null, spentMoney: spent, remainingMoney: remaining,
      quota: { kind: quotaKind, limit: quotaKind === 'finite_total' ? max : null, used: quotaKind === 'finite_total' ? spent : null, remaining: remaining },
      facts: { matterRef: matter.ref, matterVersion: matter.version, materialRefs: checked, subjectId: matter.subjectId || '', checked: ['matter', 'materials', 'purpose_scope'], spentMoney: quotaKind === 'finite_total' ? spent : null, remainingMoney: remaining, quotaKind: quotaKind } };
  }
  function dutyMatterOptions(ch,limit,qualifies) {
    var out = [];
    dutyRecords(root.GM).some(function (bucket) { return bucket.rows.some(function (row) {
      if (!row || !row.id || qualifies && !qualifies(row) || !dutyVisible(ch, { row: row, kind: bucket.kind }, { organizationId: row.organizationId })) return;
      var policy = row.transferPolicy || row.publicTransfer || {}, pending = row.requestedTransfer || row.transferRequest;
      if (row.allowPublicTransfer !== true && policy.allowMoney !== true && policy.allowPublicTransfer !== true && !pending) return;
      var ref = { kind: bucket.kind, id: key(row.id), version: finite(row.version || row.revision) ? Number(row.version || row.revision) : 1 };
      if (!out.some(function (x) { return x.id === ref.id && x.kind === ref.kind; })) out.push({ id: ref.id, kind: ref.kind, version: ref.version, title: row.title || row.name || row.subject || ref.id,
        purpose: row.purpose || row.description || '', organizationId: row.organizationId || row.factionId || '', fromAccount: row.fromAccount || row.sourceAccount || '', toAccount: row.toAccount || row.destinationAccount || '', amount: row.requestedAmount || row.amount || pending && pending.requestedAmount || '', sourceRefs: row.sourceRefs || row.materialRefs || row.materials || [], pendingPolicy: !!pending && !policy.allowMoney && !row.allowPublicTransfer });
      return limit ? out.length >= limit : false;
    }); });
    return out.sort(function (a, b) { return order(a.id, b.id); });
  }
  function dutyMaterialOptions(ch,limit,qualifies) {
    var out = [];
    dutyRecords(root.GM).some(function (bucket) { return bucket.rows.some(function (row) {
      if (!row || !row.id || qualifies && !qualifies(row) || !dutyVisible(ch, { row: row, kind: bucket.kind }, { organizationId: row.organizationId || row.factionId })) return;
      var status = key(row.factStatus || row.status);
      if (!status || /^(claimed|alleged|rumor|unverified|planned|reported|unknown|draft|closed|cancelled)$/.test(status)) return;
      var ref = { kind: bucket.kind, id: key(row.id), version: finite(row.version || row.revision) ? Number(row.version || row.revision) : 1 };
      if (!out.some(function (x) { return x.kind === ref.kind && x.id === ref.id; })) out.push({ kind: ref.kind, id: ref.id, version: ref.version, title: row.title || row.name || row.subject || ref.id, organizationId: row.organizationId || row.factionId || '', subjectId: row.subjectId || row.objectId || row.beneficiaryId || '', fromAccount: row.fromAccount || row.sourceAccount || '', toAccount: row.toAccount || row.destinationAccount || '' });
      return limit ? out.length >= limit : false;
    }); });
    return out.sort(function (a, b) { return order(a.id, b.id); });
  }
  function activeDutyPlan(p) {
    return !!(p && p.version === 2 && !p.localActivity && p.task && p.task.kind === 'public_transfer' &&
      !/^(done|rejected|cancelled|failed)$/.test(p.status));
  }
  function dutyAssignments(ch, task) {
    var hs = TM.OfficeHolderState, g = root.GM;
    if (!hs || !ch || !task || !task.fromAccount) return [];
    return hs.activeAssignments(g, ch).filter(function (a) {
      var pos = a.pos || {}, binding = pos.treasuryBinding || {}, refs = binding.accountRefs || (binding.accountRef ? [binding.accountRef] : []);
      var role = binding.role || '';
      if (!pos.powers || pos.powers.treasurySpend !== true || !/^(custodian|manager)$/.test(role)) return false;
      if (refs.indexOf(task.fromAccount) < 0) return false;
      if (task.organizationId && key(a.organizationId) !== key(task.organizationId)) return false;
      if (task.performerPositionId && key(a.positionId) !== key(task.performerPositionId)) return false;
      if (task.performerAppointmentId && key(a.appointmentId) !== key(task.performerAppointmentId)) return false;
      var scope = pos.authorityScope || {};
      if (Array.isArray(scope.accountRefs) && scope.accountRefs.indexOf(task.toAccount) < 0) return false;
      if (Array.isArray(scope.positionIds) && task.subjectPositionId && scope.positionIds.indexOf(task.subjectPositionId) < 0) return false;
      if (Array.isArray(scope.departmentIds) && task.subjectDepartmentId && scope.departmentIds.indexOf(task.subjectDepartmentId) < 0) return false;
      if (TM.OfficeTenure && TM.OfficeTenure.canAct) {
        var presence = TM.OfficeTenure.canAct({ world: g, actor: ch, positionId: a.positionId, organizationId: a.organizationId,
          appointmentId: a.appointmentId, action: 'public_transfer', power: 'treasurySpend', regionId: task.regionId });
        if (!presence || presence.ok !== true) return false;
      }
      if (TM.PoliticalActions && TM.PoliticalActions.resolve && task.organizationId && TM.PoliticalActions.resolve('organization', { id: task.organizationId }, g)) {
        var auth = TM.PoliticalActions.authority(ch, { organizationId: task.organizationId, actingPositionId: a.positionId, appointmentId: a.appointmentId }, 'treasurySpend', null, g);
        if (!auth) return false;
      }
      return true;
    }).sort(function (a, b) { return String(a.positionId).localeCompare(String(b.positionId)); });
  }
  // Spending an already authorised transfer and deciding that a new matter
  // may spend public money are separate powers.  The latter is deliberately
  // opt-in on the position/authority scope; a treasury binding alone is not
  // a blanket approval of every purpose or amount.
  function dutyDecisionScope(assignment, task) {
    var pos = assignment && assignment.pos || {}, powers = pos.powers || {}, scope = pos.authorityScope || {};
    var policy = pos.publicTransferDecision || pos.publicTransferPolicy || scope.publicTransferDecision || scope.publicTransferPolicy || scope.transferPolicy || {};
    var configured = powers.publicTransferDecide === true || powers.treasuryDecision === true || powers.publicTransferDecision === true || policy.allowDecision === true || Object.prototype.hasOwnProperty.call(policy, 'maxMoney');
    if (!configured) return null;
    return { positionId: assignment.positionId, appointmentId: assignment.appointmentId, policy: policy, scope: scope };
  }
  function dutyMaterial(task, ch, assignment, options) {
    if (!TM.PublicTreasury || !task) return { ok: false, reason: 'public_account_service_unavailable' };
    var evidence = dutyEvidence(task, ch, options);
    if (!evidence.ok) return evidence;
    if (!assignment) return { ok: false, reason: 'public_account_access_required', evidence: evidence };
    var view = TM.PublicTreasury.getAccountView({ game: root.GM, ref: task.fromAccount });
    if (!view || !view.exists || !view.known) return { ok: false, reason: 'public_account_material_unknown', view: view };
    var amount = Number(task.amounts && task.amounts.money || 0), rawAvailable = view.resources && view.resources.money && view.resources.money.available;
    var available = finiteNumber(rawAvailable) ? rawAvailable : null;
    if (!isFinite(amount) || amount <= 0) return { ok: false, reason: 'specific_positive_amount_required', view: view };
    if (available == null) return { ok: false, reason: 'public_account_material_unknown', view: view, evidence: evidence };
    if (available <= 0) return { ok: false, reason: 'public_account_material_empty', view: view };
    var quota = evidence.quota || {};
    if (quota.kind === 'unknown') return { ok: false, reason: 'duty_quota_unknown', view: view, evidence: evidence };
    if (quota.kind === 'finite_total') available = Math.min(available, quota.remaining);
    if (available < amount) {
      if (available > 0 && evidence.allowPartial) return { ok: false, reason: 'public_account_material_shortfall', view: view, available: available, evidence: evidence, allowPartial: true };
      return { ok: false, reason: quota.kind === 'finite_total' && quota.remaining === 0 ? 'duty_amount_exceeds_remaining' : 'public_account_material_shortfall', view: view, available: available, evidence: evidence, allowPartial: evidence.allowPartial };
    }
    return { ok: true, view: view, available: available, evidence: evidence };
  }
  function dutyRecipients(task, excludeId) {
    var g = root.GM, rows = arr(g && g.chars).filter(function (ch) { return ch && ch.id !== excludeId && ch.alive !== false && ch.dead !== true; });
    return rows.map(function (ch) { return { actor: ch, assignments: dutyAssignments(ch, task) }; }).filter(function (row) { return row.assignments.length; })
      .sort(function (a, b) { return order(a.actor.id, b.actor.id); });
  }
  function routeDutyRecipient(task, excludeId) {
    var rows = dutyRecipients(task, excludeId);
    return rows.length ? rows[0] : null;
  }
  function taskBasis(data, actor) {
    var basis = copy(data && (data.basis || data.requestBasis)) || {}, matter = data && (data.matter || data.matterRef || basis.matterRef);
    if (typeof matter === 'string') matter = { kind: 'memorial', id: matter };
    if (!basis.matterRef && matter) basis.matterRef = dutyRef(matter);
    if (basis.matterRef) basis.matterRef = dutyRef(basis.matterRef);
    basis.version = finite(basis.version) ? Number(basis.version) : 1;
    basis.requestedBy = key(basis.requestedBy || actor && actor.id);
    basis.purpose = key(basis.purpose || data && data.purpose);
    basis.statement = key(basis.statement || data && (data.statement || data.intent || data.purpose));
    basis.subjectId = key(basis.subjectId || data && data.subjectId);
    basis.organizationId = key(basis.organizationId || data && data.organizationId);
    basis.allowPartial = basis.allowPartial === true || data && data.allowPartial === true;
    basis.sourceRefs = list(basis.sourceRefs || basis.materialRefs || data && (data.sourceRefs || data.materialRefs) || matter && (matter.sourceRefs || matter.materialRefs)).map(dutyRef).filter(Boolean);
    return basis;
  }
  function authorizeDutyMatter(task, ch) {
    var matter = dutyMatter(task, ch);
    if (!matter.ok) return matter;
    if (!matter.pendingPolicy) return { ok: true, matter: matter, existing: true };
    var pending = matter.pendingTransfer || {}, amount = Number(task.amounts && task.amounts.money || pending.requestedAmount || 0);
    if (pending.resource && pending.resource !== 'money') return { ok: false, reason: 'unsupported_duty_resource', matter: matter };
    if (!isFinite(amount) || amount <= 0) return { ok: false, reason: 'duty_request_policy_invalid', matter: matter };
    var assignment = dutyAssignments(ch, task);
    if (!assignment.length) return { ok: false, reason: 'public_account_access_required', matter: matter };
    var decision = dutyDecisionScope(assignment[0], task);
    if (!decision) return { ok: false, reason: 'duty_decision_authority_required', matter: matter };
    var policy = decision.policy || {}, rawLimit = Object.prototype.hasOwnProperty.call(policy, 'maxMoney') ? policy.maxMoney : null;
    if (rawLimit !== null && (rawLimit === undefined || rawLimit === '' || !finiteNumber(rawLimit) || rawLimit < 0)) return { ok: false, reason: 'duty_decision_scope_unknown', matter: matter };
    if (rawLimit === null) return { ok: false, reason: 'duty_decision_scope_unknown', matter: matter };
    var limit = Math.floor(rawLimit);
    if (amount > limit) return { ok: false, reason: 'duty_decision_amount_exceeds_scope', matter: matter, limit: limit };
    var row = matter.record, version = Number(row.version || row.revision || 1);
    // Old records used maxMoney for the request field.  It is only a legacy
    // statement of the requested total here; the trusted decision ceiling
    // still comes from the current position scope above.
    var requestedLimit = Number(pending.requestedAmount != null ? pending.requestedAmount : pending.maxMoney);
    if (!Number.isFinite(requestedLimit) || requestedLimit <= 0) return { ok: false, reason: 'duty_request_policy_invalid', matter: matter };
    var authorizedLimit = Math.min(limit, Math.floor(requestedLimit));
    if (authorizedLimit <= 0) return { ok: false, reason: 'duty_decision_scope_unknown', matter: matter };
    var pendingEvidence = dutyEvidence(task, ch, { allowPendingPolicy: true });
    if (!pendingEvidence.ok) return pendingEvidence;
    var expectedSource = key(row.fromAccount || row.sourceAccount), expectedTarget = key(row.toAccount || row.destinationAccount),
      actualSource = key(task.fromAccount), actualTarget = key(task.toAccount);
    if (expectedSource && actualSource && expectedSource !== actualSource) return { ok: false, reason: 'duty_source_scope_mismatch', matter: matter };
    if (expectedTarget && actualTarget && expectedTarget !== actualTarget) return { ok: false, reason: 'duty_target_scope_mismatch', matter: matter };
    if (Array.isArray(policy.accountRefs) && actualTarget && policy.accountRefs.indexOf(actualTarget) < 0) return { ok: false, reason: 'duty_target_scope_mismatch', matter: matter };
    if (Array.isArray(policy.allowedSubjects) && policy.allowedSubjects.indexOf(matter.subjectId) < 0) return { ok: false, reason: 'duty_subject_scope_mismatch', matter: matter };
    if (Array.isArray(policy.purposeKinds) && policy.purposeKinds.length && policy.purposeKinds.indexOf(key(row.kind || row.purposeKind)) < 0) return { ok: false, reason: 'duty_purpose_scope_mismatch', matter: matter };
    row.sourceRefsState = 'verified';
    row.verifiedSourceRefs = copy(pendingEvidence.checked);
    row.transferPolicy = { allowMoney: true, maxMoney: authorizedLimit, allowPartial: pending.allowPartial !== false,
      source: 'office-duty-decision', decisionRef: { actorId: ch.id, organizationId: task.organizationId || row.organizationId || '', positionId: assignment[0].positionId, appointmentId: assignment[0].appointmentId, matterRef: matter.ref, version: version }, version: version };
    row.allowPublicTransfer = true;
    row.transferDecision = { actorId: ch.id, positionId: assignment[0].positionId, appointmentId: assignment[0].appointmentId, organizationId: task.organizationId || row.organizationId || '', day: currentDay(), matterRef: matter.ref, version: version };
    pending.status = 'approved'; pending.approvedBy = ch.id; pending.approvedDay = currentDay(); pending.approvedAmount = authorizedLimit;
    return { ok: true, matter: dutyMatter(task, ch), decision: copy(row.transferDecision) };
  }
  function createDutyMatter(actor, data, human) {
    var g = root.GM, d = data || {}, actionId = key(d.actionId);
    if (!actor || !actionId) return ledger().result('blocked', 'duty_matter_action_required');
    if (human === true && (!TM.PoliticalActions || !TM.PoliticalActions.controlled || !TM.PoliticalActions.controlled(actor, g))) return ledger().result('blocked', 'trusted_player_identity_required');
    var refs = list(d.sourceRefs || d.materialRefs).map(dutyRef).filter(Boolean);
    if (!refs.length) return ledger().result('blocked', 'duty_material_reference_required');
    var material = dutyRecord(refs[0], g), purpose = key(d.purpose || d.intent), amount = Number(d.amount);
    if (!material || !dutyVisible(actor, material, { organizationId: d.organizationId || material.row.organizationId || material.row.factionId })) return ledger().result('blocked', 'duty_material_not_readable');
    var factStatus = key(material.row.factStatus || material.row.status || 'unknown');
    if (!purpose || !isFinite(amount) || amount <= 0 || amount !== Math.floor(amount)) return ledger().result('blocked', 'duty_matter_terms_invalid');
    var org = key(d.organizationId || material.row.organizationId || material.row.factionId);
    if (!org) return ledger().result('blocked', 'duty_organization_required');
    var subjectId = key(d.subjectId || material.row.subjectId || material.row.objectId || material.row.beneficiaryId);
    if (!subjectId) return ledger().result('blocked', 'duty_subject_required');
    var fromAccount = key(d.fromAccount || material.row.fromAccount || material.row.sourceAccount), toAccount = key(d.toAccount || material.row.toAccount || material.row.destinationAccount);
    var requestFingerprint = JSON.stringify({ actorId: actor.id, organizationId: org, subjectId: subjectId, purpose: purpose, amount: amount, fromAccount: fromAccount, toAccount: toAccount, sourceRefs: refs });
    if (!Array.isArray(g._npcDutyMatters)) g._npcDutyMatters = []; // arch-ok: sourced duty-matter producer owns its request collection
    var prior = g._npcDutyMatters.find(function (row) { return row && row._requestActionId === actionId; });
    if (prior) {
      if (prior.requestFingerprint && prior.requestFingerprint !== requestFingerprint) return ledger().result('blocked', 'duty_matter_action_conflict');
      return ledger().result('submitted', '事项依据已存在', [{ kind: 'duty_matter', id: prior.id, actionId: actionId }], { duplicate: true, matterId: prior.id });
    }
    var row = { id: 'duty-matter:' + String(g.sid || g._campaignId || 'world') + ':' + actionId, kind: 'duty_matter', version: 1, status: 'open', public: false, visibility: 'participants', knownTo: [actor.id],
      organizationId: org, subjectId: subjectId, title: key(d.title || purpose), purpose: purpose, sourceRefs: refs, requestedBy: actor.id, fromAccount: fromAccount, toAccount: toAccount,
      sourceRefsState: 'submitted', submittedBy: actor.id, submittedFactStatus: factStatus || 'unknown', requestFingerprint: requestFingerprint,
      requestedAmount: amount, requestedTransfer: { resource: 'money', requestedAmount: amount, requestedMaxMoney: amount, allowPartial: d.allowPartial === true, status: 'requested', fromAccount: fromAccount, toAccount: toAccount },
      createdDay: currentDay(), _requestActionId: actionId };
    g._npcDutyMatters.push(row); // arch-ok: sourced duty-matter producer owns its request collection
    if (!Array.isArray(g._npcDutyMatterReceipts)) g._npcDutyMatterReceipts = []; // arch-ok: sourced duty-matter receipt index owner
    g._npcDutyMatterReceipts.push({ id: actionId, matterId: row.id, actorId: actor.id, turn: Number(g.turn || 0), sourceRefs: copy(refs) }); // arch-ok: sourced duty-matter receipt index owner
    return ledger().result('submitted', '事项依据已登记，待有权承办人受理', [{ kind: 'duty_matter', id: row.id, actionId: actionId }], { matterId: row.id });
  }
  function dutyChoice(p, ch, view) {
    var task = p && (p.remainingTask || p.task) || {}, assignment = dutyAssignments(ch, task), material = dutyMaterial(task, ch, assignment[0]), action = {
      actorId: ch.id, name: ch.name, behaviorType: 'office_duty', planId: p.id,
      targetId: p.actorId === ch.id ? p.targetId : p.actorId, target: p.actorId === ch.id ? p.target : p.actor,
      organizationId: p.organizationId || task.organizationId, actingPositionId: p.performerPositionId || task.performerPositionId || '',
      appointmentId: p.performerAppointmentId || task.performerAppointmentId || '', intent: p.intent, expectedRevision: view && view.revision,
      termsVersion: view && view.termsVersion, dutyRequest: true, basis: copy(task.basis || task.requestBasis)
    };
    if (!view || !view.nextPhase) return null;
    if (view.nextPhase === 'respond' && ch.id === p.targetId) {
      if (!assignment.length) return Object.assign(action, { behaviorType: 'private_correspondence', phase: 'respond', response: 'reject', content: '此项公库事项不在我当前有效的经管权限内，不能冒领承办。' });
      var pendingMatter = dutyMatter(task, ch);
      if (pendingMatter.ok && pendingMatter.pendingPolicy) {
        var pendingMaterial = dutyMaterial(task, ch, assignment[0], { allowPendingPolicy: true });
        if (!pendingMaterial.ok) {
          if (/duty_material_not_related|duty_material_unverified|duty_material_not_readable|duty_material_not_found/.test(pendingMaterial.reason)) return Object.assign(action, { phase: 'respond', response: 'conditions', content: '事项已收到，但附件尚未证明与本用途相关；请补充或更正材料。', terms: '需要可核验的事项材料', actingPositionId: assignment[0].positionId, appointmentId: assignment[0].appointmentId });
          return Object.assign(action, { phase: 'respond', response: 'reject', content: '当前事项不能在本职有效范围内办理：' + pendingMaterial.reason + '。', actingPositionId: assignment[0].positionId, appointmentId: assignment[0].appointmentId });
        }
        if (!dutyDecisionScope(assignment[0], task)) return Object.assign(action, { phase: 'respond', response: 'reject', content: '本人可以执行已成立的拨付，但没有这类新事项的决定权限。', actingPositionId: assignment[0].positionId, appointmentId: assignment[0].appointmentId });
        return Object.assign(action, { phase: 'respond', response: 'accept', content: '已收到事项依据，按本职有效裁量范围作出本次拨付决定。', terms: '依据现行职任额度核定', actingPositionId: assignment[0].positionId, appointmentId: assignment[0].appointmentId, authorizeMatter: true });
      }
      if (!material.ok) {
        if (material.reason === 'public_account_material_shortfall' && material.available > 0 && material.allowPartial) {
          var revised = Object.assign({}, task, { amounts: Object.assign({}, task.amounts, { money: Math.floor(material.available) }), preserveOriginal: true });
          return Object.assign(action, { phase: 'respond', response: 'conditions', task: revised, terms: '当前可核余额不足，且事项允许分阶段办理，最多先办' + revised.amounts.money + '贯。', content: '已核对来源账户、事项材料和分阶段规则，提出缩减为可执行范围。', actingPositionId: assignment[0].positionId, appointmentId: assignment[0].appointmentId, decisionBasis: material.evidence && material.evidence.facts });
        }
        if (/duty_material_reference_required|duty_material_not_found_or_stale|duty_material_not_readable|duty_material_not_related|duty_material_unverified/.test(material.reason)) {
          return Object.assign(action, { phase: 'respond', response: 'conditions', content: '已收到事项，但还缺少可读取、可核对的材料；请补充材料来源或确认当前版本后再决定。', terms: '需要补充材料', needsMaterial: true, actingPositionId: assignment[0].positionId, appointmentId: assignment[0].appointmentId });
        }
        return Object.assign(action, { phase: 'respond', response: 'reject', content: '已核对事项范围与现有账目，但当前条件不能支持这笔公库转移：' + material.reason + '。', actingPositionId: assignment[0].positionId, appointmentId: assignment[0].appointmentId });
      }
      var stress = Math.max(0, Math.min(100, Number(ch.stress || 0))), basis = material.evidence && material.evidence.facts || {};
      if (stress >= 90 && !(task.basis && finite(task.basis.deadlineDay) && Number(task.basis.deadlineDay) <= currentDay() + 1)) {
        return Object.assign(action, { phase: 'respond', response: 'defer', content: '事项材料和权限已核对，但当前承办负担过重，暂缓至下一办理时段。', terms: '待下一办理时段复核', actingPositionId: assignment[0].positionId, appointmentId: assignment[0].appointmentId, decisionBasis: basis });
      }
      return Object.assign(action, { phase: 'respond', response: 'accept', content: '已核对事项依据、材料版本、用途范围、来源账户与当前余额，按本职承办。', actingPositionId: assignment[0].positionId, appointmentId: assignment[0].appointmentId, decisionBasis: basis });
    }
    if (view.nextPhase === 'agree' && ch.id === p.actorId) {
      var proposed = p.proposedTask || task, refs = list((proposed.basis || task.basis || {}).sourceRefs || (proposed.basis || task.basis || {}).materialRefs);
      if (!refs.length) refs = dutyRefs(proposed, dutyMatter(proposed, ch).record);
      if (p.requiresRevisedTask && !p.proposedTask) return Object.assign(action, { phase: 'agree', response: 'reject', content: '当前条件变化但没有形成可核对的新任务版本，暂不接受。' });
      if (!refs.length) return Object.assign(action, { phase: 'cancel', content: '本人没有可读取的材料来源，不能把陈述直接当作核验事实；本次事项结束。' });
      return Object.assign(action, { phase: 'agree', response: 'accept', task: proposed, sourceRefs: refs, basis: copy(proposed.basis || task.basis), content: p.proposedTask ? '同意按当前材料和可执行额度办理，保留原事项未完成部分。' : '已确认当前事项版本与材料来源，继续办理。' });
    }
    if (view.nextPhase === 'perform' && ch.id === p.targetId) {
      if (!assignment.length) {
        var routed = routeDutyRecipient(task, ch.id);
        if (routed && routed.actor && routed.actor.id !== ch.id) return Object.assign(action, { behaviorType: 'private_correspondence', phase: 'handoff', successorId: routed.actor.id, handoffPositionId: routed.assignments[0].positionId, handoffAppointmentId: routed.assignments[0].appointmentId, content: '当前承办资格或职责路由已变化，转交现行有效承办职位继续核办。' });
        var seat = p.performerPositionId && TM.OfficeHolderState && TM.OfficeHolderState.position(root.GM, { positionId: p.performerPositionId });
        var successor = seat && TM.OfficeHolderState.read(root.GM, seat.pos).primary;
        if (successor && successor.id !== ch.id) return Object.assign(action, { behaviorType: 'private_correspondence', phase: 'handoff', content: '原承办资格已变化，转交当前在任者继续核办。' });
        return Object.assign(action, { behaviorType: 'private_correspondence', phase: 'cancel', content: '原承办资格已变化，当前没有可核验的接任者；事项需重新提出。' });
      }
      if (!material.ok && !(material.reason === 'public_account_material_shortfall' && material.available > 0 && material.allowPartial)) return Object.assign(action, { behaviorType: 'private_correspondence', phase: 'cancel', content: '接受后材料、权限或余额已变化，当前交割不能继续；事项需重新核办。' });
      return Object.assign(action, { phase: 'perform', actingPositionId: assignment[0].positionId, appointmentId: assignment[0].appointmentId, allowPartial: material.allowPartial === true, basis: copy(task.basis || task.requestBasis), sourceRefs: dutyRefs(task, dutyMatter(task, ch).record) });
    }
    if (view.nextPhase === 'feedback' && ch.id === p.actorId) {
      var step = arr(p.steps).filter(function (s) { return s && s.kind === 'public_transfer'; }).slice(-1)[0], paid = step && step.paid && Number(step.paid.money || 0), requested = Number((step && step.requestedTask && step.requestedTask.amounts && step.requestedTask.amounts.money) || task.amounts && task.amounts.money || 0);
      var full = finite(paid) && finite(requested) && paid >= requested && !(p.partial && p.remainingTask);
      return Object.assign(action, { phase: 'feedback', evaluation: full ? 'satisfied' : 'ack', content: full ? '已收到实际公库交割回执，金额、用途与材料范围按本事项核收。' : '已收到本阶段实际交割回执，但原事项仍有未完成部分，保留后续办理。' });
    }
    return null;
  }
  function runDutyChoices(limit) {
    var D = domain(), g = root.GM, rows = arr(g && g._npcPlans).filter(activeDutyPlan).sort(function (a, b) {
      return Number(a.updatedTurn || a.createdTurn || 0) - Number(b.updatedTurn || b.createdTurn || 0) || order(a.id, b.id);
    }), processed = 0, completed = 0, executed = 0, diagnostics = D && D.readState && D.readState();
    for (var i = 0; i < rows.length && processed < (limit || config.dutyPlansPerBatch); i++) {
      var p = rows[i], actor = p.nextActorId && actorById(p.nextActorId), view = actor && ledger().planView(p, actor);
      if (!actor || player(actor) || !view || !view.nextPhase ||
          (/^(perform|feedback)$/.test(view.nextPhase)&&ledger().requiresNativeOfficePayment?.(p,g))) continue;
      var budget = D.budget(actor); if (budget.steps >= D.config.dailySteps) continue;
      var action = dutyChoice(p, actor, view); if (!action) continue;
      action.actionId = 'local-duty:' + p.id + ':' + view.nextPhase + ':' + String(g.turn);
      var receipt = ledger().ingest(action, 'local-office-duty');
      if (receipt && !/^(blocked|failed|expired|noop)$/.test(receipt.outcome)) {
        D.spend(actor, false); processed++;
        if (action.phase === 'perform' && /^(completed|partial)$/.test(receipt.outcome)) executed++;
        if (p.status === 'done') completed++;
      }
      if (diagnostics && diagnostics.diagnostics) {
        diagnostics.diagnostics.push({ source: 'office-duty:' + p.id, actorId: actor.id, planId: p.id, choice: view.nextPhase, reason: receipt && receipt.reason || '', outcome: receipt && receipt.outcome || 'blocked', turn: g.turn });
        if (diagnostics.diagnostics.length > 80) diagnostics.diagnostics.splice(0, diagnostics.diagnostics.length - 80);
      }
    }
    if (diagnostics) diagnostics.lastDutyBatch = { processed: processed, executed: executed, completed: completed, candidates: rows.length, turn: g.turn };
    return { processed: processed, executed: executed, completed: completed, candidates: rows.length };
  }
  function actorById(id) { return id && domain().person(id, root.GM); }
  function requestPublicTransfer(actor, data, human) {
    if (!actor || !data) return ledger().result('blocked', 'specific_duty_requester_required');
    var g = root.GM, basis = taskBasis(data, actor), matter = dutyMatter({ basis: basis }, actor), org = key(data.organizationId || basis.organizationId), requesterAssignment = TM.OfficeHolderState && data.actingPositionId && TM.OfficeHolderState.select(g, actor, { positionId: data.actingPositionId, appointmentId: data.appointmentId, organizationId: org });
    if (data.actingPositionId && !requesterAssignment) return ledger().result('blocked', 'specific_current_assignment_required');
    if (!basis.matterRef) return ledger().result('blocked', 'duty_matter_reference_required');
    if (!matter.ok && /not_found|version_mismatch|not_open|subject_mismatch/.test(matter.reason)) return ledger().result('blocked', matter.reason);
    var sourceView = TM.PublicTreasury && data.fromAccount && TM.PublicTreasury.getAccountView({ game: g, ref: data.fromAccount });
    org = org || key(sourceView && sourceView.factionId);
    if (!org) return ledger().result('blocked', 'duty_organization_required');
    var task = { kind: 'public_transfer', version: 1, dutyRequest: true, requestKind: 'sourced-duty', organizationId: org, fromAccount: key(data.fromAccount), toAccount: key(data.toAccount),
      amounts: Object.assign({}, data.amounts), purpose: key(data.purpose || basis.purpose), basis: Object.assign({}, basis, { organizationId: org }), allowPartial: data.allowPartial === true || basis.allowPartial === true,
      requesterPositionId: requesterAssignment && requesterAssignment.positionId || key(data.actingPositionId), requesterAppointmentId: requesterAssignment && requesterAssignment.appointmentId || key(data.appointmentId) };
    var target = data.targetId && actorById(data.targetId), route = !target && routeDutyRecipient(task, actor.id);
    if (!target && route) target = route.actor;
    if (!target) return ledger().result('waiting', 'duty_recipient_unresolved', [{ kind: 'plan', id: 'duty-route:' + org }]);
    task.targetId = target.id;
    var action = Object.assign({}, data, { actorId: actor.id, name: actor.name, targetId: target.id, target: target.name, organizationId: org, behaviorType: 'office_duty', intent: data.intent || data.purpose || basis.purpose || '办理具体公库事项', basis: task.basis, dutyRequest: true, task: task });
    if (!human) return ledger().ingest(action, 'local-office-duty-request');
    var handler = root.NpcBehaviorRegistry && root.NpcBehaviorRegistry._behaviors && root.NpcBehaviorRegistry._behaviors.office_duty;
    if (!handler) return ledger().result('blocked', 'office_duty_handler_unavailable');
    return ledger().executeHuman(actor, action, { _npcLease: ledger().capture() }, handler);
  }
  // Evidence preview for the player's existing route. No receipt, authorizing
  // decision, chosen recipient or balance is written by this read.
  function inspectOfficeRequest(selection) {
    var g = root.GM, token = g?.playerCharacterId, D = TM.PoliticalActions;
    if (!g || g.running !== true || g.busy || !D || typeof token !== 'string' || token !== key(token)) return 'unavailable';
    var people = arr(g.chars).filter(function(c){return c && c.id === token;});
    var ch = people.length === 1 ? people[0] : null;
    if (!ch || ch.isPlayer !== true || arr(g.chars).filter(c=>c && c.isPlayer).length!==1 ||
        !D.controlled(ch,g) || ch.alive === false || ch.dead || ch._captured || ch._missing || ch.missing ||
        (TM.Player?.getCharacter && TM.Player.getCharacter(g) !== ch)) return 'unavailable';
    function unambiguous(row) {
      if (!row) return false;
      var levels = [row.visibility,row.access,row.accessPolicy,row.audience].map(key);
      var shown = row.public === true || levels.some(function(v){return /^(public|open|published)$/.test(v);});
      var limited = row.public === false || row.private || row.secret || row.hidden || row.isPrivate || row.isSecret ||
        row.isHidden || row._secret || row._private || row._hidden || row.screened ||
        levels.some(function(v){return /^(participants|private|secret|hidden|screened|organization|members|office)$/.test(v);});
      return !(shown && limited);
    }
    // Filter before even counting candidates: a contradictory public mark
    // must not change a viewer's neutral preparation status.
    var rows = dutyMatterOptions(ch,9,unambiguous);
    if (!rows.length) return dutyMaterialOptions(ch,1,unambiguous).length ? 'no-matter' : 'no-material';
    // Do not pick from or scan the whole book when there are many candidates.
    if (rows.length > 8) return 'several-matters';
    var terms = 0, proof = 0, ready = 0, ambiguous = false, restrictedRecipient = false;
    rows.forEach(function(m){
      var hit = dutyRecord(m,g), row = hit?.row, ref = dutyRef(m);
      if (!unambiguous(row) || !ref || !Number.isSafeInteger(ref.version) || ref.version < 1 ||
          !dutyVisible(ch,hit,{organizationId:m.organizationId})) return;
      var requested = row.requestedTransfer?.requestedAmount ?? row.transferRequest?.requestedAmount ?? row.requestedAmount;
      var from = key(row.fromAccount || row.sourceAccount), to = key(row.toAccount || row.destinationAccount);
      var org = key(row.organizationId || row.factionId), subject = key(row.subjectId || row.objectId || row.beneficiaryId);
      var purpose = key(row.purpose);
      if (!org || !subject || !from || !to || from === to || !purpose || !Number.isSafeInteger(requested) || requested <= 0) return;
      terms++;
      // Read the explicit request before treating an account pair as ready.
      // Allowed money policy cannot reinterpret a cloth or grain request.
      if ([row.requestedTransfer?.resource,row.transferRequest?.resource,row.resource]
          .some(r=>r!=null && r!=='money') ||
          arr(g.facs).filter(f=>f && f.id===org).length!==1) return;
      var a = TM.PublicTreasury?.getAccountView?.({game:g,ref:from});
      var b = TM.PublicTreasury?.getAccountView?.({game:g,ref:to});
      if (!a?.exists || !b?.exists || a.factionId !== org || b.factionId !== org ||
          !TM.PublicTreasury?.distinctPhysicalPair?.({game:g,from:from,to:to})) return;
      var task = { kind:'public_transfer', organizationId:org, fromAccount:from, toAccount:to, purpose:purpose,
        amounts:{money:requested}, dutyRequest:true, requestKind:'sourced-duty',
        basis:{matterRef:ref,organizationId:org,subjectId:subject,sourceRefs:m.sourceRefs} };
      var evidence = dutyEvidence(task,ch,{allowPendingPolicy:true});
      if (!evidence.ok || evidence.checked.some(function(v){return !unambiguous(dutyRecord(v,g)?.row);}) ||
          evidence.matter.pendingPolicy && evidence.matter.pendingTransfer?.resource &&
          evidence.matter.pendingTransfer.resource !== 'money') return;
      proof++;
      // Only the genuine sourced-duty matter created by this requester gets
      // participant visibility from the original request delivery. A private
      // memorial or document does not gain access by having a public attachment.
      var held = arr(g._npcDutyMatterReceipts).filter(function(r){return r && r.id===row._requestActionId && r.matterId===row.id;});
      var added=held.length===1 ? held[0] : null;
      var originalRecipientDelivery = ref.kind === 'duty_matter' && !!row._requestActionId &&
        row.public === false && row.visibility === 'participants' && row.requestedBy === ch.id &&
        arr(row.knownTo).indexOf(ch.id)>=0 && added?.actorId===ch.id &&
        Number.isSafeInteger(added.turn) && added.turn>=1 && added.turn<=g.turn &&
        Array.isArray(added.sourceRefs) && added.sourceRefs.length>0 &&
        JSON.stringify(added.sourceRefs.map(dutyRef))===JSON.stringify(arr(row.sourceRefs).map(dutyRef)) &&
        added.sourceRefs.every(dutyRef);
      var recipients = [];
      dutyRecipients(task,ch.id).forEach(function(c){
        var recipient = c.actor;
        if (recipient._retired || recipient.retired || recipient._captured || recipient._imprisoned || recipient.imprisoned ||
            recipient._missing || recipient.missing || recipient._fled || recipient._banished || recipient.banished ||
            !evidence.checked.every(function(v){return dutyVisible(recipient,dutyRecord(v,g),task);})) return;
        var matches = c.assignments.filter(function(s){
          function unavailable(x){return x && (x.enabled===false || x.disabled===true || x.private===true ||
            x.hidden===true || x.secret===true || /^(private|secret|hidden)$/.test(key(x.visibility)) || /^(abolished|closed)$/.test(key(x.status)));}
          if (unavailable(s.pos) || unavailable(s.node) || unavailable(s.holder) ||
              !TM.OfficeTenure?.isCurrentAppointment?.(g,s)) return false;
          if (!evidence.matter.pendingPolicy) return true;
          var choice = dutyDecisionScope(s,task), policy = choice?.policy;
          return Number.isSafeInteger(policy?.maxMoney) && policy.maxMoney >= requested &&
            (!Array.isArray(policy.accountRefs) || policy.accountRefs.indexOf(to) >= 0) &&
            (!Array.isArray(policy.allowedSubjects) || policy.allowedSubjects.indexOf(subject) >= 0) &&
            (!Array.isArray(policy.purposeKinds) || !policy.purposeKinds.length ||
                 policy.purposeKinds.indexOf(key(row.kind || row.purposeKind)) >= 0);
        });
        if (!matches.length) return;
        // Knowing attachments is not knowing the matter itself. The original
        // recipient must have the present ability to read that exact record.
        // Do not predict future disclosure or promote a player's personal material.
        var theirMatter = dutyMatter(task,recipient);
        if ((!theirMatter.ok || !unambiguous(theirMatter.record)) &&
            !(originalRecipientDelivery && theirMatter.reason === 'duty_matter_not_known')) { restrictedRecipient = true; return; }
        recipients.push({actor:recipient,assignments:matches});
      });
      if (recipients.length === 1 && recipients[0].assignments.length === 1) {
        ready++;
        if(selection)selection.candidate={g,ch,row,ref,task,recipient:recipients[0].actor,
          performer:recipients[0].assignments[0],source:a,destination:b};
      }
      else if (recipients.length) ambiguous = true;
    });
    return ready > 1 || ready && ambiguous ? 'several-matters' : ready === 1 ? 'check-ready' : ambiguous ? 'several-recipients'
      : restrictedRecipient ? 'recipient-matter-unavailable'
      : proof ? 'no-recipient' : terms ? 'unverified-material' : 'missing-terms';
  }
  function officeRequestPreparation() {
    var g=root.GM;
    return g?._tmTurnTiming==='traditional'&&g.clock?.enabled!==true?'native-clock-required':inspectOfficeRequest(null);
  }
  var officeRequests=new WeakMap();
  function officeRequestAppointment(g,actor,a) {
    var hs=TM.OfficeHolderState,h=a?.holder;
    var raw=hs?.rawHoldersByCharacterId?.(a?.pos).get(actor.id);
    if(!a?.positionId||a.delegated||a.principalCharacterId!==actor.id||raw?.length!==1||raw[0]!==h||
       hs.position(g,{positionId:a.positionId,organizationId:a.organizationId})?.pos!==a.pos||
       !TM.OfficeTenure?.isCurrentAppointment?.(g,a)||
       a.pos.disabled===true||a.node.disabled===true||a.node.status==='abolished'||h.disabled===true)return null;
    var episode=Number.isSafeInteger(h._appointmentEpisode)&&h._appointmentEpisode>0?h._appointmentEpisode:null;
    var own=typeof h.appointmentId==='string'&&h.appointmentId&&h.appointmentId===a.appointmentId?h.appointmentId:null;
    return own||episode ? [a.positionId,own,episode,h.appointedTurn??null] : null;
  }
  function officeDispatchPublicSource(row) {
    return row&&(row.public===true||row.visibility==='public')&&
      TM.Referee?.PublicHistory?.sourceIsUnrestricted?.(row)===true;
  }
  function originalOfficeRequestScope(g,actor,p,actionId,acceptor) {
    var task=p?.task,ref=dutyRef(task?.basis?.matterRef),recipient=actorById(p?.targetId);
    if(g!==root.GM||!actor||!task||!ref||!recipient||(acceptor&&recipient!==acceptor)||
       ledger().nativeOfficeRequestActionId(actor.id,ref)!==actionId||
       recipient._retired||recipient.retired||recipient._captured||recipient._imprisoned||recipient.imprisoned||
       recipient._missing||recipient.missing||recipient._fled||recipient._banished||recipient.banished||
       // Generic delivery's participant register is intentionally not used
       // for a public dispatch that collides with a private duty-matter ID.
       arr(g._npcDutyMatters).some(r=>r&&String(r.id)===ref.id))return false;
    var source=dutyRecord(ref,g),refs=dutyRefs(task,source);
    if(!officeDispatchPublicSource(source?.row)||!refs.length||!refs.every(r=>officeDispatchPublicSource(dutyRecord(r,g)?.row))||
       !dutyVisible(actor,source,task)||!dutyVisible(recipient,source,task)||
       !dutyEvidence(task,actor,{allowPendingPolicy:!acceptor}).ok||
       !dutyEvidence(task,recipient,{allowPendingPolicy:!acceptor}).ok||
       !TM.PublicTreasury?.distinctPhysicalPair?.({game:g,from:task.fromAccount,to:task.toAccount}))return false;
    var assignments=dutyAssignments(recipient,task).filter(a=>officeRequestAppointment(g,recipient,a));
    if(assignments.length!==1)return false;
    if(!acceptor)return true;
    var a=assignments[0], pair=TM.PublicTreasury.physicalPairIdentity({game:g,from:task.fromAccount,to:task.toAccount});
    // The stock response writer can authorize a pending expense in other
    // flows. This owned intake deliberately permits already-approved terms
    // only, with no amendment or new spending decision.
    var evidence=dutyMaterial(task,recipient,a);
    if(!pair||!evidence.ok||evidence.evidence?.matter?.pendingPolicy)return false;
    var rows=refs.map(ref=>dutyRecord(ref,g).row);
    try{
      var appointment=officeRequestAppointment(g,recipient,a);
      return {assignment:a,source:source.row,rows,pair,appointment,
        proof:JSON.stringify([source.row,rows,task,pair,appointment]),decisionBasis:evidence.evidence.facts};
    }
    catch(_){return false;}
  }
  function mayDeliverOriginalOfficeRequest(g,actor,p,id) {return originalOfficeRequestScope(g,actor,p,id)===true;}
  function takeOriginalOfficeIntake(g,actor,p,id,recipient) {
    return recipient?.isPlayer===true?originalOfficeRequestScope(g,actor,p,id,recipient):null;
  }
  function mayReturnOriginalOfficeAcceptance(g,actor,task,accepted) {
    if(g!==root.GM||!actor||!task||!accepted||!dutyEvidence(task,actor).ok)return false;
    var ref=dutyRef(task.basis?.matterRef),source=ref&&dutyRecord(ref,g);
    var refs=source&&dutyRefs(task,source);
    var pair=TM.PublicTreasury?.physicalPairIdentity?.({game:g,from:task.fromAccount,to:task.toAccount});
    return !!pair&&JSON.stringify(pair)===JSON.stringify(accepted.pair)&&officeDispatchPublicSource(source?.row)&&
      !!refs?.length&&refs.every(r=>officeDispatchPublicSource(dutyRecord(r,g)?.row));
  }
  function mayFileOriginalOfficePayment(g,actor,task) {
    // A discharged quota, current balance or successor cashier cannot change
    // two recorded legs of past payment. The source and attachments must
    // still be the same verified documents and genuinely public.
    if(g!==root.GM||!actor||!task)return false;
    var ref=dutyRef(task.basis?.matterRef),source=ref&&dutyRecord(ref,g);
    var refs=source&&dutyRefs(task,source);
    return !!(officeDispatchPublicSource(source?.row)&&refs?.length&&
      refs.every(r=>officeDispatchPublicSource(dutyRecord(r,g)?.row))&&dutyEvidence(task,actor,{},paidOfficeReading).ok);
  }
  function liveOfficeDispatch() {
    var g=root.GM,R=TM.Referee;
    if(!g||g._tmTurnTiming==='traditional'&&g.clock?.enabled!==true||
       g._endTurnBusy||g._endTurnCommitPending||g._loadHydrationPending||root._tmActiveLoadTransaction||
       root._tmWorldRollbackActive||TM.Endturn?.SaveReconcile?.archiveWritesBlocked?.()||
       TM.RefereeRehearsalStorage?.name||R?.Rehearsal?.partition?.()||
       root.__newui?.game?.perspective?.()?.previewing!==false)return null;
    var selection={};
    if(inspectOfficeRequest(selection)!=='check-ready')return null;
    var q=selection.candidate,a=q?.ch,r=q?.recipient,t=q?.task,hs=TM.OfficeHolderState;
    if(!q||g._npcPlans!=null&&!Array.isArray(g._npcPlans)||!hs||
       !dutyVisible(r,dutyRecord(q.ref,g),t))return null;
    // This new desk deliberately sends only a public source and public
    // attachments, already readable by both parties. It never opens an
    // internal docket to a future recipient or supplants the legacy choices.
    var refs=dutyRefs(t,q.row), records=refs.map(ref=>dutyRecord(ref,g)?.row);
    if(!officeDispatchPublicSource(q.row)||!refs.length||!records.every(officeDispatchPublicSource))return null;
    var pair=TM.PublicTreasury?.physicalPairIdentity?.({game:g,from:t.fromAccount,to:t.toAccount});
    if(!pair)return null;
    var own=hs.activeAssignments(g,a,{organizationId:t.organizationId}).filter(s=>officeRequestAppointment(g,a,s));
    var to=officeRequestAppointment(g,r,q.performer);
    if(own.length!==1||!to)return null;
    var from=officeRequestAppointment(g,a,own[0]);
    if(arr(g._npcPlans).some(p=>p?.actorId===a.id&&p.task?.kind==='public_transfer'&&p.task.basis?.matterRef?.kind===q.ref.kind&&
       p.task.basis.matterRef.id===q.ref.id))return null;
    var day=TM.SimTime?.now?.(g);
    if(!Number.isFinite(day))return null;
    var actionId=ledger().nativeOfficeRequestActionId(a.id,q.ref);
    if(!actionId)return null;
    var proof;
    try{proof=JSON.stringify([g._campaignId,g._timelineId,day,a.id,r.id,from,to,t,q.row,records,pair,q.source.name,q.destination.name,a.name,r.name,own[0].pos.name,q.performer.pos.name]);}
    catch(_){return null;}
    return {...q,own:own[0],records,actionId,proof};
  }
  function offerOfficeDispatch() {
    var q=liveOfficeDispatch();
    if(!q)return null;
    var token=Object.freeze({});
    officeRequests.set(token,{q,lease:ledger().capture()});
    return {token,purpose:q.task.purpose,amount:q.task.amounts.money,position:q.own.pos.name,
      source:q.source.name||q.source.id,destination:q.destination.name||q.destination.id,
      recipient:q.recipient.name,recipientOffice:q.performer.pos.name};
  }
  function confirmOfficeDispatch(token) {
    var entry=officeRequests.get(token);officeRequests.delete(token);
    if(!entry||!ledger().current(entry.lease))return null;
    var q=liveOfficeDispatch(),old=entry.q;
    if(!q||q.proof!==old.proof||q.ch!==old.ch||q.row!==old.row||q.recipient!==old.recipient||
       q.own.holder!==old.own.holder||q.performer.holder!==old.performer.holder||
       q.records.some((r,i)=>r!==old.records[i]))return null;
    var t=q.task;
    var sent=requestPublicTransfer(q.ch,{actionId:q.actionId,
      targetId:q.recipient.id,organizationId:t.organizationId,actingPositionId:q.own.positionId,
      appointmentId:q.own.appointmentId,fromAccount:t.fromAccount,toAccount:t.toAccount,amounts:t.amounts,
      purpose:t.purpose,matter:q.ref,subjectId:t.basis.subjectId,sourceRefs:t.basis.sourceRefs},true);
    return sent?.outcome==='submitted'&&!sent.duplicate?'sent':null;
  }
  function renderDutyPanel() {
    var g = root.GM || {}, ch = arr(g.chars).find(function (c) { return player(c); }), hs = TM.OfficeHolderState, treasury = TM.PublicTreasury;
    if (!ch || !hs || !treasury) return '';
    var assignments = hs.activeAssignments(g, ch), matters = dutyMatterOptions(ch), knownMaterials = dutyMaterialOptions(ch), bound = treasury.getCharacterPublicAccounts({ game: g, characterId: ch.id }), accounts = (bound && bound.accounts || []).filter(function (a) { return a.exists; });
    var pending = arr(g._npcPlans).filter(activeDutyPlan).map(function (p) { return { plan: p, view: ledger().planView(p, ch) }; }).filter(function (x) { return x.view && x.view.nextPhase; });
    function esc(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (x) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[x]; }); }
    var createMaterialOptions = knownMaterials.map(function (m) { return '<option value="' + esc(JSON.stringify({ kind: m.kind, id: m.id, version: m.version })) + '" data-org="' + esc(m.organizationId) + '" data-subject="' + esc(m.subjectId) + '" data-from="' + esc(m.fromAccount) + '" data-to="' + esc(m.toAccount) + '">' + esc(m.title) + '</option>'; }).join('');
    var createHtml = knownMaterials.length ? '<div data-office-duty-create style="margin:6px 0;padding:7px;border-top:1px solid var(--color-border-subtle)"><strong>登记新的事项依据</strong><p style="margin:4px 0;color:var(--txt-m);">选择本人已取得的材料，先登记请求；有权承办人随后决定是否形成拨付许可。</p><select data-duty-new-material aria-label="新事项材料">' + createMaterialOptions + '</select><input data-duty-new-purpose aria-label="新事项用途" placeholder="用途" style="min-width:130px"><input data-duty-new-amount type="number" min="1" step="1" value="1" aria-label="新事项金额" style="width:78px"><button class="bt bsm" data-office-duty="create-matter">登记事项</button><p data-duty-create-feedback role="status"></p></div>' : '';
    if (!matters.length && !pending.length) return createHtml ? '<div class="office-duty-panel" data-office-duty-panel style="margin:8px 0;padding:10px;border:1px solid var(--gold-500);">' + createHtml + '</div>' : '<div class="office-duty-panel" style="padding:8px;color:var(--txt-m);">当前没有你已知且允许核办的公库事项材料。</div>';
    var posOptions = '<option value="">本人提出（不代表组织）</option>' + assignments.map(function (a) { return '<option value="' + esc(a.positionId) + '" data-org="' + esc(a.organizationId) + '">' + esc(a.dept + '·' + a.pos.name) + '</option>'; }).join('');
    var matterOptions = matters.map(function (m) { return '<option value="' + esc(m.id) + '" data-kind="' + esc(m.kind) + '" data-version="' + esc(m.version) + '" data-org="' + esc(m.organizationId) + '" data-from="' + esc(m.fromAccount) + '" data-to="' + esc(m.toAccount) + '" data-amount="' + esc(m.amount) + '" data-purpose="' + esc(m.purpose) + '" data-refs="' + esc(JSON.stringify(m.sourceRefs || [])) + '">' + esc(m.title) + '</option>'; }).join('');
    var matter = matters[0] || {}, accountIds = {};
    matters.forEach(function (m) { if (m.fromAccount) accountIds[m.fromAccount] = true; if (m.toAccount) accountIds[m.toAccount] = true; });
    accounts.forEach(function (a) { accountIds[a.id] = true; });
    var accountOptions = Object.keys(accountIds).sort(order).map(function (id) { var a = accounts.find(function (x) { return x.id === id; }); return '<option value="' + esc(id) + '">' + esc(a && (a.name || a.id) || id) + '</option>'; }).join('');
    var task = { organizationId: matter.organizationId, fromAccount: matter.fromAccount, toAccount: matter.toAccount, basis: { matterRef: { kind: matter.kind, id: matter.id, version: matter.version }, sourceRefs: matter.sourceRefs } };
    var recipients = dutyRecipients(task, ch.id).map(function (x) { return x.actor; });
    var recipientOptions = recipients.map(function (x) { return '<option value="' + esc(x.id) + '">' + esc(x.name) + '</option>'; }).join('');
    var pendingHtml = pending.map(function (x) {
      var p = x.plan, v = x.view, refs = list(v.task && v.task.basis && v.task.basis.sourceRefs), materialOptions = knownMaterials.map(function (m) { var selected = refs.some(function (r) { return r && r.id === m.id && r.kind === m.kind; }) ? ' selected' : ''; return '<option value="' + esc(JSON.stringify({ kind: m.kind, id: m.id, version: m.version })) + '"' + selected + '>' + esc(m.title) + '</option>'; }).join('');
      var phaseLabels = { respond: '处理受理决定', agree: '确认修订条件', perform: '执行已决定事项', feedback: '反馈实际结果' };
      var positionOptions = dutyAssignments(ch, v.task || {}).map(function (a) { return '<option value="' + esc(a.positionId) + '" data-appointment="' + esc(a.appointmentId) + '">' + esc(a.dept + '·' + a.pos.name) + '</option>'; }).join('');
      var choices = v.nextPhase === 'respond' ? [['accept', '接受'], ['conditions', '要求补充'], ['defer', '暂缓'], ['reject', '拒绝']] : v.nextPhase === 'agree' ? [['accept', '同意当前版本'], ['reject', '不接受']] : v.nextPhase === 'perform' ? [['deliver', '执行并提交回执']] : [['satisfied', '确认符合'], ['ack', '确认收到']];
      var buttons = choices.map(function (c) { return '<button type="button" class="bt bsm" data-office-duty-response="' + esc(c[0]) + '" data-office-duty-plan="' + esc(p.id) + '" data-office-duty-phase="' + esc(v.nextPhase) + '" data-office-duty-revision="' + esc(v.revision) + '" data-office-duty-terms="' + esc(v.termsVersion) + '">' + esc(c[1]) + '</button>'; }).join('');
      return '<div data-office-duty-plan="' + esc(p.id) + '" style="margin:6px 0;padding:7px;border-top:1px solid var(--color-border-subtle)"><strong>待处理公库事项</strong><p>' + esc(p.intent || '具体公库事项') + ' · ' + esc(phaseLabels[v.nextPhase] || v.nextPhase) + '</p>' + ((v.nextPhase === 'respond' || v.nextPhase === 'perform') && positionOptions ? '<label>本次行事职任 <select data-office-duty-position="' + esc(p.id) + '">' + positionOptions + '</select></label>' : '') + (v.nextPhase === 'agree' ? '<label>补充或确认材料 <select multiple size="2" data-office-duty-material="' + esc(p.id) + '">' + materialOptions + '</select></label>' : '') + '<div style="display:flex;gap:5px;flex-wrap:wrap">' + buttons + '</div><p data-office-duty-plan-feedback role="status"></p></div>';
    }).join('');
    if (!matters.length) return '<div class="office-duty-panel" data-office-duty-panel style="margin:8px 0;padding:10px;border:1px solid var(--gold-500);">' + pendingHtml + createHtml + '</div>';
    return '<div class="office-duty-panel" data-office-duty-panel style="margin:8px 0;padding:10px;border:1px solid var(--gold-500);">' +
      pendingHtml + createHtml + '<strong>具体常务·公库事项</strong><p style="margin:4px 0;color:var(--txt-m);">选择已知事项和材料；承办人会核对事项版本、职责、用途范围与余额，实际执行后才产生流水。</p>' +
      '<div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">' +
      '<select data-duty-matter aria-label="事项依据">' + matterOptions + '</select><select data-duty-position aria-label="行事职任">' + posOptions + '</select><select data-duty-target aria-label="承办人">' + recipientOptions + '</select>' +
      '<select data-duty-from aria-label="来源账户">' + accountOptions + '</select><span>→</span><select data-duty-to aria-label="目标账户">' + accountOptions + '</select>' +
      '<input data-duty-amount type="number" min="1" step="1" value="' + esc(matter.amount || 1) + '" aria-label="金额" style="width:78px"><input data-duty-purpose aria-label="用途" value="' + esc(matter.purpose) + '" placeholder="用途" style="min-width:130px">' +
      '<button class="bt bsm" data-office-duty="request-transfer">提出事项</button></div><p data-duty-feedback role="status" style="margin:5px 0 0;"></p></div>';
  }
  function runOfficeChoices(limit) {
    if (!TM.OfficeTenure || !TM.OfficeHolderState) return 0;
    var done = 0, now = TM.SimTime && TM.SimTime.now ? TM.SimTime.now(root.GM) : Number(root.GM.turn || 0);
    arr(root.GM._npcPlans).filter(function (p) { return p && p.type === 'office_leave' && p.officeTenure && !/^(done|rejected|cancelled)$/.test(p.status); }).forEach(function (p) {
      if (done >= (limit || 4)) return;
      var leave = officeLeaveForPlan(p); if (!leave) return;
      var next = p.nextActorId && actor(p.nextActorId);
      if (!next || player(next)) return;
      var args = { positionId: leave.positionId, organizationId: leave.organizationId, leaveId: leave.id };
      var r = null;
      if (p.status === 'awaiting_response') r = TM.OfficeTenure.decideLeave(next, Object.assign({}, args, { actionId: 'local-office-decide:' + p.id + ':' + root.GM.turn, decision: 'approve' }), false);
      else if (p.status === 'handoff_ready') r = TM.OfficeTenure.acceptDelegate(next, Object.assign({}, args, { actionId: 'local-office-accept:' + p.id + ':' + root.GM.turn, delegationId: leave.delegationId }), false);
      else if (leave.status === 'approved' && leave.holderId === next.id && now >= Number(leave.startDay)) r = TM.OfficeTenure.beginLeave(next, Object.assign({}, args, { actionId: 'local-office-depart:' + p.id + ':' + root.GM.turn }), false);
      else if (leave.status === 'returned_pending_report') {
        var approver = TM.OfficeTenure.authorityTarget(root.GM, TM.OfficeHolderState.position(root.GM, { positionId: leave.positionId, organizationId: leave.organizationId }));
        if (approver && approver.id === next.id) r = TM.OfficeTenure.receiveReturnReport(next, Object.assign({}, args, { actionId: 'local-office-report:' + p.id + ':' + root.GM.turn }), false);
      }
      if (r && /^(submitted|started|completed)$/.test(r.outcome)) done++;
    });
    return done;
  }
  function meetingEvent(p) {
    var D = domain(), ch = p && actor(p.nextActorId);
    if (!ch || player(ch) || !NPC.Meetings || !NPC.Meetings.acceptsEventChoice(ch, { planId: p.id })) return null;
    var st = D.readState(), period = Math.floor(D.day());
    // A response wake keeps its existing narrow scope; event replay cannot
    // turn it into an unrelated population-wide batch.
    if (running && st.event && st.event.source === 'response' && st.event.planId !== p.id) return null;
    var choice = dueCandidates(ch, [p])[0]; if (!choice) return null;
    if (D.budget(ch).steps >= D.config.dailySteps) return { outcome: 'waiting', reason: 'daily_activity_budget', retryDay: period + 1 };
    var event = running && st.event ? st.event : prepareEvent('turn');
    // A calculation batch is not an in-world day. Already accepted onsite
    // question/answer events cannot lose their appointment merely because
    // other actors used the opportunity-search batch. There are at most two
    // such choices per meeting; the event consumer and the actor's shared
    // daily work budget still bound execution. This never starts a new plan.
    var onsite = /^(discuss|discuss_response)$/.test(choice.action.phase);
    if ((!event || event.remaining <= 0) && !onsite) return { outcome: 'waiting', reason: 'local_computation_budget', retryDay: period + 1 };
    var action = Object.assign({}, choice.action, { actionId: 'meeting-event:' + p.id + ':' + p.localActivity.revision + ':' + choice.action.phase + ':day:' + period });
    var receipt = D.submitNPC(ch, action, { meetingEvent: true });
    st = D.readState(); if (st && st.event) { st.event.remaining = Math.max(0, st.event.remaining - 1); if (onsite) st.event.committedSteps = (st.event.committedSteps || 0) + 1; }
    if (st) st.diagnostics.push({ source: 'meeting-event', actorId: ch.id, planId: p.id, phase: action.phase, day: D.day(), outcome: receipt.outcome, reason: receipt.reason });
    if (receipt.reason === 'daily_activity_budget') receipt = Object.assign({}, receipt, { retryDay: period + 1 });
    return receipt;
  }
  function wake(source, detail) {
    if (running || !root.GM || !root.GM.running || root.GM.busy || root.GM._endTurnBusy || root.GM._loadHydrationPending) return { waiting: true, reason: 'world_busy' };
    if (queued && !ledger().current(queued.lease)) queued = null;
    var D = domain(), migrated = D && D.migrate(); if (!migrated || !migrated.ok) return { waiting: true, reason: 'local_domain_unavailable' };
    var st = D.readState(), event = prepareEvent(source || 'turn', detail);
    if (!event) return { processed: 0, decisions: 0, apiCalls: 0, reason: 'same_period_already_evaluated' };
    if (event.batches <= 0) { event.active = false; return { processed: 0, decisions: 0, apiCalls: 0 }; }
    event.batches--;
    running = true;
    var started = Date.now(), summary = { processed: 0, candidates: 0, decisions: 0, messages: 0, completed: 0, apiCalls: 0, dutySubmitted: 0, dutyExecuted: 0, dutyCompleted: 0, dutyWaiting: 0 };
    try {
      D.withIndex(function () {
        var dutyDoneBefore = arr(root.GM._npcPlans).filter(function (p) { return p && p.task && p.task.kind === 'public_transfer' && p.status === 'done'; }).length;
        var dutyBatch = event.source === 'response' ? {processed:0, executed:0, completed:0, candidates:0} : runDutyChoices(config.dutyPlansPerBatch);
        summary.dutySubmitted = dutyBatch.processed;
        summary.dutyExecuted = dutyBatch.executed;
        summary.dutyCompleted = dutyBatch.completed;
        summary.dutyWaiting = Math.max(0, dutyBatch.candidates - dutyBatch.processed);
        if (event.source !== 'response') runOfficeChoices(4);
        var visited = new Set(), attempted = new Set();
        for (var count = 0; count < config.decisionsPerBatch && event.remaining > 0; count++) {
          var advance = ledger().advance(root.GM,{localOnly:true}); if (!advance.ok) throw Error(advance.reason || 'local_delivery_failed');
          st = D.readState(); event = st.event;
          var responsePlan = event.source === 'response' && event.planId && D.get(event.planId);
          var responseActors = responsePlan ? [responsePlan.actorId, responsePlan.targetId, responsePlan.localActivity && responsePlan.localActivity.thirdPartyId] : null;
          var all = arr(root.GM.chars).filter(function (ch) { return ch && ch.id && (!responseActors || responseActors.indexOf(ch.id) >= 0) && ch.alive !== false && ch.dead !== true && !player(ch) && D.budget(ch).steps < D.config.dailySteps; }).sort(function (a, b) { return order(a.id, b.id); });
          var matterIndex = new Map();
          D.plans().filter(function (p) { return p && p.localActivity; }).forEach(function (p) { [p.actorId, p.targetId, p.localActivity.thirdPartyId].filter(Boolean).forEach(function (key) {
            if (!matterIndex.has(key)) matterIndex.set(key, []); matterIndex.get(key).push(p);
          }); });
          var dueIds = D.plans().filter(function (p) { if (!p || !p.localActivity) return false; var who = p.nextActorId && actor(p.nextActorId), v = who && D.view(p, who); return !D.terminal(p) && v && v.nextPhase; }).sort(function (a, b) { return a.localActivity.createdDay - b.localActivity.createdDay || order(a.id, b.id); }).map(function (p) { return p.nextActorId; });
          var ordered = all.slice(), cursor = ordered.findIndex(function (ch) { return ch.id === st.cursor; });
          if (cursor >= 0) ordered = ordered.slice(cursor + 1).concat(ordered.slice(0, cursor + 1));
          ordered.sort(function (a, b) { return (dueIds.indexOf(a.id) < 0 ? 1 : 0) - (dueIds.indexOf(b.id) < 0 ? 1 : 0); });
          var choice = null, chosen = null;
          for (var i = 0; i < ordered.length; i++) {
            var ch = ordered[i]; if (!visited.has(ch.id) && visited.size >= config.actorsPerBatch) continue;
            visited.add(ch.id); var options = candidates(ch, matterIndex.get(ch.id) || [], { skipUnsolicited: event.source === 'response' || event.source === 'enter' && event.newContacts >= config.initialNewContacts }); summary.candidates += options.length;
            choice = options.find(function (o) { return !attempted.has(ch.id + ':' + o.source); });
            if (choice) { chosen = ch; break; }
            st.cursor = ch.id;
          }
          if (!chosen) { event.active = visited.size >= config.actorsPerBatch && all.length > visited.size; break; }
          attempted.add(chosen.id + ':' + choice.source); st.cursor = chosen.id;
          if (!st.origins) st.origins = {};
          var origin = JSON.stringify([event.turn, chosen.id, choice.source]);
          if (!st.origins[origin]) st.origins[origin] = 'daily-local:' + (++ledger().state(root.GM).sequence);
          var command = Object.assign({}, choice.action, { actionId: st.origins[origin] });
          var beforeMessages = D.plans().reduce(function (n, p) { return n + p.messages.length; }, 0);
          var receipt = D.submitNPC(chosen, command, { inlineDelivery: true });
          if (typeof root._npcPlanningStepResult === 'function' && receipt && receipt.planId) {
            var _plannedActivity = D.get(receipt.planId);
            if (_plannedActivity && _plannedActivity.localActivity && _plannedActivity.localActivity.sourceGoalId) {
              // The planning direction belongs to the activity owner.  A
              // partner/player may be the person submitting the response.
              var planningOwner = _plannedActivity.actorId || chosen.id;
              root._npcPlanningStepResult(planningOwner, _plannedActivity.localActivity.sourceGoalId, { outcome: D.terminal(_plannedActivity) && _plannedActivity.status === 'done' ? 'completed' : receipt.outcome, reason: receipt.reason, planningOwnerId: planningOwner, verified: D.terminal(_plannedActivity) && _plannedActivity.status === 'done' });
            }
          }
          // A failed domain transaction restores nested state objects; do not keep their stale references.
          st = D.readState(); event = st.event; event.remaining--; summary.decisions++;
          if (/^(submitted|completed)$/.test(receipt.outcome) && !choice.action.planId && !choice.action.sourceGoalId) event.newContacts = (event.newContacts || 0) + 1;
          if (receipt.outcome === 'completed') summary.completed++;
          summary.messages += D.plans().reduce(function (n, p) { return n + p.messages.length; }, 0) - beforeMessages;
          // These are development diagnostics, never copied into the player's explanation.
          st.diagnostics.push({ source: event.id, actorId: chosen.id, planId: receipt.planId || '', choice: choice.source, reason: choice.reason,
            outcome: receipt.outcome, waitingReason: receipt.reason, turn: root.GM.turn });
          if (st.diagnostics.length > 80) st.diagnostics.splice(0, st.diagnostics.length - 80);
        }
        summary.processed = visited.size;
        var finalDelivery = ledger().advance(root.GM,{localOnly:true}); if (!finalDelivery.ok) throw Error(finalDelivery.reason || 'local_delivery_failed');
        summary.dutyCompleted += Math.max(0, arr(root.GM._npcPlans).filter(function (p) { return p && p.task && p.task.kind === 'public_transfer' && p.status === 'done'; }).length - dutyDoneBefore);
      });
      if (event.remaining <= 0 || event.batches <= 0) event.active = false;
      summary.ms = Date.now() - started; st.lastBatch = summary;
    } finally { running = false; }
    if (event.active && !queued && typeof root.setTimeout === 'function') {
      var pending = { lease: ledger().capture() }; queued = pending;
      root.setTimeout(function () { if (queued === pending) queued = null; if (ledger().current(pending.lease)) { wake('resume'); if (NPC.DailyUI) NPC.DailyUI.render(); } }, 0);
    }
    return summary;
  }
  function scheduleEntry() {
    // A clean scenario with no local goals, active daily matters, or known
    // relationships has nothing for the ordinary loop to decide yet.  Do not
    // scan every character during world bootstrap; later explicit goals,
    // responses, and time/turn wakes still enter the same loop.
    var g = root.GM || {}, chars = arr(g.chars);
    var hasGoals = chars.some(function (ch) {
      return arr(ch && ch.localGoals).some(function (goal) {
        return goal && /^(greeting|introduction|assistance|meeting|consultation)$/.test(goal.kind) && goal.status !== 'cancelled';
      });
    });
    var hasMatters = arr(g._npcPlans).some(function (p) { return p && p.localActivity && p.localActivity.schemaVersion === 1; });
    var hasDutyMatters = arr(g._npcPlans).some(activeDutyPlan);
    var hasKnownRelations = !!(g.affinityMap && Object.keys(g.affinityMap).length) || chars.some(function (ch) { return ch && domain().relationshipRefs(ch).some(function (ref) { return domain().relationshipIds(ref, g).length; }); });
    if (!hasGoals && !hasMatters && !hasDutyMatters && !hasKnownRelations && !g._npcLocalAiEnabled) return;
    var lease = ledger().capture();
    function runEntry() {
      if (!ledger().current(lease)) return;
      wake('enter'); if (NPC.DailyUI) NPC.DailyUI.render();
    }
    root.setTimeout(function () {
      if (!ledger().current(lease)) return;
      // Let already-requested scripts settle before synchronous NPC work can
      // occupy the renderer. Failed features still release the ordinary loop.
      var features = TM.Features;
      var loading = features && typeof features.status === 'function' && typeof features.ensure === 'function'
        ? arr(features.status()).filter(function (feature) { return feature.state === 'loading'; }) : [];
      if (!loading.length) { runEntry(); return; }
      Promise.allSettled(loading.map(function (feature) { return features.ensure(feature.feature); })).then(function () {
        root.setTimeout(runEntry, 0);
      });
    }, 0);
  }
  function localOnlyDue(ch) {
    if (!ch || !domain()) return false;
    var D = domain(), related = D.plans().filter(function (p) { return p && p.localActivity && (p.actorId === ch.id || p.targetId === ch.id || p.localActivity.thirdPartyId === ch.id); });
    if (related.some(function (p) { return !D.terminal(p); })) return true;
    return candidates(ch, related, { skipUnsolicited: true }).some(function (c) { return c && c.action && /^(greeting|introduction|assistance|consultation|meeting)$/.test(c.action.activityKind || ''); });
  }
  function routingStatus(ch) {
    var planning = root.GM && root.GM._npcActionState && root.GM._npcActionState.planning || {}, pending = Array.isArray(planning.pending) ? planning.pending.filter(function (q) { return q && q.actorId === String(ch && ch.id) && q.status === 'pending'; }) : [];
    return { ordinaryMode: 'local', localDue: localOnlyDue(ch), planningPending: pending.length, modelRequired: pending.length > 0, compatibilityPath: true };
  }
  // Answer only the original, arrived in-person greeting; do not wake unrelated plans.
  function replyPresentGreeting(planId){
    var g=root.GM,D=domain(),p=D?.get(planId),a=p?.localActivity;
    if(!g||g.busy||g._endTurnBusy||g._endTurnCommitPending||g._loadHydrationPending||a?.kind!=='greeting'||
       a.contactMode!=='greeting_in_person'||p.status!=='awaiting_response'||p.messages.length!==1)return null;
    var from=D.person(p.actorId,g),to=D.person(p.targetId,g),m=p.messages[0];
    var receipt=g._npcActionState?.receipts?.[JSON.stringify([m.actionId,m.phase])]?.result;
    if(!D.controlled(from,g)||D.controlled(to,g)||!D.greetingPresent(from,to,g)||m.status!=='delivered'||m.kind!=='request'||
       m.fromId!==p.actorId||m.toId!==p.targetId||m.deliveryRef?.sourceMessageId!==m.id||receipt?.source!=='daily-human'||
       receipt.planId!==p.id||receipt.actorId!==p.actorId||receipt.outcome!=='submitted'||receipt.activityKind!=='greeting')return null;
    var options=dueCandidates(to,[p]);
    if(options.length!==1||options[0].action.phase!=='respond')return null;
    return D.submitNPC(to,Object.assign({actionId:'present-reply:'+m.actionId},options[0].action),{inlineDelivery:true});
  }
  function assistanceAcceptance(g,p){
    var a=p.localActivity,receipts=g._npcActionState?.receipts;
    var accepted=arr(p.messages).filter(function(m){
      var response=m?.kind==='response'&&m.phase==='respond'&&m.fromId===p.targetId&&m.toId===p.actorId;
      var agreement=m?.kind==='agreement'&&m.phase==='agree'&&m.fromId===p.actorId&&m.toId===p.targetId;
      if(!(response||agreement)||m.sourceId!==p.id||m.status!=='delivered'||m.data?.response!=='accept'||
         m.termsVersion!==a.termsVersion||m.deliveredDay!==a.acceptedDay||m.deliveredTurn!==a.acceptedTurn||
         JSON.stringify(m.data.task)!==JSON.stringify(a.task))return false;
      var r=m.deliveryRef,receipt=receipts?.[JSON.stringify([m.actionId,m.phase])]?.result;
      if(!r||r.id!=='daily-delivery:'+m.id||r.sourceMessageId!==m.id||r.fromId!==m.fromId||
         r.toId!==m.toId||r.termsVersion!==m.termsVersion||receipt?.schemaVersion!==2||
         receipt.outcome!=='submitted'||receipt.actorId!==m.fromId||receipt.actionId!==m.actionId||
         receipt.phase!==m.phase||receipt.activityKind!=='assistance'||receipt.planId!==p.id||
         !['daily-human','daily-local'].includes(receipt.source))return false;
      var stepId=m.actionId+':'+m.phase;
      return arr(receipt.operationRefs).some(function(ref){return ref.kind==='daily_step'&&ref.id===stepId&&ref.planId===p.id;})&&
        arr(p.steps).filter(function(step){return step.id===stepId&&step.actorId===m.fromId&&step.termsVersion===m.termsVersion;}).length===1;
    });
    return accepted.length===1;
  }
  // Native daily continuation, not a general wake: do not scan for new
  // opportunities, run an office duty, start an exchange, or choose for a player.
  function continueAcceptedAssistance(g,today){
    var D=domain();
    if(!D||g!==root.GM||!g.running||!g.clock?.enabled||D.day(g)!==today||
       g.busy||g._endTurnBusy||g._endTurnCommitPending||g._clockMonthlyBusy||g._loadHydrationPending)return 0;
    var pending=D.plans(g).filter(function(p){return p.status==='working'&&p.localActivity.kind==='assistance';})
      .sort(function(a,b){return a.localActivity.acceptedDay-b.localActivity.acceptedDay||order(a.id,b.id);});
    var count=0,attempts=0;
    for(var original of pending){
      if(attempts>=config.decisionsPerBatch||g!==root.GM||D.day(g)!==today)break;
      var p=D.get(original.id,g),a=p?.localActivity;
      if(!p||p.status!=='working'||a.kind!=='assistance'||p.nextActorId!==p.targetId||a.cancelSenderId||
         arr(a.documents).some(function(doc){return doc?.taskVersion===a.termsVersion;})||
         !Number.isSafeInteger(a.acceptedTurn)||a.acceptedTurn<1||g.turn<=a.acceptedTurn||
         !Number.isSafeInteger(a.acceptedDay)||a.acceptedDay<0||!Number.isSafeInteger(a.workDays)||a.workDays<1||
         a.readyDay!==a.acceptedDay+a.workDays||today<a.readyDay)continue;
      var from=D.person(p.actorId,g),to=D.person(p.targetId,g);
      if(!from||!to||D.controlled(to,g)||D.budget(to,g).steps>=D.config.dailySteps||!D.canDeliver(to,from,g)||
         !assistanceAcceptance(g,p))continue;
      var choice=dueCandidates(to,[p])[0];
      if(choice?.action.phase!=='perform')continue;
      attempts++;
      var receipt=D.submitNPC(to,Object.assign({actionId:'daily-work:'+p.id+':'+a.revision},choice.action),{inlineDelivery:true});
      if(receipt?.outcome==='submitted'&&!receipt.duplicate&&receipt.deliveryRefs?.length===1)count++;
    }
    return count;
  }
  NPC.LocalAI = { config: config, wake: wake, continueAcceptedAssistance:continueAcceptedAssistance, meetingEvent: meetingEvent, replyPresentGreeting:replyPresentGreeting, candidates: candidates, inclination: inclination, officialReceiptReply:officialReceiptReply, scheduleEntry: scheduleEntry, localOnlyDue: localOnlyDue, routingStatus: routingStatus,
    requestPublicTransfer: requestPublicTransfer, createDutyMatter: createDutyMatter, authorizeDutyMatter: authorizeDutyMatter,
    officeRequestPreparation: officeRequestPreparation,offerOfficeDispatch:offerOfficeDispatch,
    confirmOfficeDispatch:confirmOfficeDispatch,mayDeliverOriginalOfficeRequest:mayDeliverOriginalOfficeRequest,takeOriginalOfficeIntake:takeOriginalOfficeIntake,mayReturnOriginalOfficeAcceptance:mayReturnOriginalOfficeAcceptance,mayFileOriginalOfficePayment:mayFileOriginalOfficePayment,cancelOfficeDispatch:token=>officeRequests.delete(token), renderDutyPanel: renderDutyPanel, runDutyChoices: runDutyChoices,
    dutyEvidence: dutyEvidence, dutyMatter: dutyMatter, dutyMatterOptions: dutyMatterOptions, dutyAssignments: dutyAssignments };
  if (root.GameHooks) root.GameHooks.on('enterGame:after', scheduleEntry, 60);
})(typeof window !== 'undefined' ? window : globalThis);
