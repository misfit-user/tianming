// tm-npc-action-ledger.js - unified character NPC action ledger.
(function(global) {
  'use strict';

  var TM = global.TM = global.TM || {};
  TM.NPC = TM.NPC || {};

  function _gm() { return global.GM || null; }
  function _p() { return global.P || {}; }
  function _arr(v) { return Array.isArray(v) ? v : []; }
  function _str(v) { return String(v == null ? '' : v).trim(); }
  function safeId(v) { return /^[A-Za-z0-9_.:/-]{1,200}$/.test(_str(v)); }
  function _turn(g) {
    var n = Number(g && g.turn);
    return isFinite(n) ? n : 0;
  }
  function _uid(prefix) {
    if (typeof global.uid === 'function') {
      try { return global.uid(); } catch(_) {}
    }
    return (prefix || 'npcact') + '_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8);
  }

  function ensureLedger(g) {
    g = g || _gm();
    if (!g) return [];
    if (!Array.isArray(g._npcActionLedger)) g._npcActionLedger = [];
    return g._npcActionLedger;
  }

  function ensureDiagnostics(g) {
    g = g || _gm();
    if (!g) return [];
    if (!Array.isArray(g._npcDecisionDiagnostics)) g._npcDecisionDiagnostics = [];
    return g._npcDecisionDiagnostics;
  }

  function ensurePlans(g) {
    g = g || _gm();
    if (!g) return [];
    if (!Array.isArray(g._npcPlans)) g._npcPlans = [];
    return g._npcPlans;
  }

  function getHandledNames(g) {
    g = g || _gm();
    if (!g) return [];
    if (!g._turnContext) g._turnContext = {};
    if (!Array.isArray(g._turnContext.npcActionsThisTurn)) g._turnContext.npcActionsThisTurn = [];
    return g._turnContext.npcActionsThisTurn;
  }

  function markHandled(name, g) {
    name = _str(name);
    if (!name) return false;
    var handled = getHandledNames(g);
    if (handled.indexOf(name) < 0) handled.push(name);
    return true;
  }

  function isHandled(name, g) {
    name = _str(name);
    return !!name && getHandledNames(g).indexOf(name) >= 0;
  }

  function findChar(ref, world) {
    var g = world || _gm(), id = ref && typeof ref === 'object' ? _str(ref.characterId != null ? ref.characterId : ref.id) : '';
    var name = ref && typeof ref === 'object' ? _str(ref.name || ref.actor) : _str(ref);
    var chars = _arr(g && g.chars);
    var matches = chars.filter(function(c) { return c && (id ? _str(c.id) === id : !!name && c.name === name); });
    return matches.length === 1 ? matches[0] : null;
  }

  function inferKind(raw, opts) {
    raw = raw || {};
    opts = opts || {};
    if (opts.kind) return opts.kind;
    if (raw.kind) return raw.kind;
    var source = _str(raw.source || opts.source).toLowerCase();
    if (source.indexOf('npc_interactions') >= 0) return 'npc_interaction';
    if (source.indexOf('npc_letters') >= 0) return 'npc_letter';
    if (source.indexOf('npc_correspondence') >= 0) return 'npc_correspondence';
    if (source.indexOf('wendui') >= 0 || source.indexOf('commitment') >= 0) return 'npc_commitment';
    return 'npc_action';
  }

  function inferUiRoutes(kind, raw) {
    if (Array.isArray(raw.uiRoutes)) return raw.uiRoutes.slice();
    if (kind === 'npc_interaction') {
      var t = raw.type || raw.behaviorType || '';
      if (/impeach|slander|frame_up|expose_secret|recommend|guarantee|petition|express_gratitude|intercede/.test(t)) return ['relations', 'memorials', 'memory'];
      if (/private_visit|invite_banquet|duel_poetry|condole|celebrate_birthday|farewell_feast|welcome_feast|seek_instruction|entrust_orphan|propose_match/.test(t)) return ['relations', 'audience', 'memory'];
      if (/gift_present|correspond_secret|share_intelligence|gift_medicine/.test(t)) return ['relations', 'letters', 'memory'];
      return ['relations', 'memory'];
    }
    if (kind === 'npc_letter') return ['letters', 'memory'];
    if (kind === 'npc_correspondence') return ['correspondence', 'memory'];
    return ['event', 'memory'];
  }

  function normalize(raw, opts) {
    raw = raw || {};
    opts = opts || {};
    var kind = inferKind(raw, opts);
    var actor = _str(raw.actor || raw.name || raw.from || raw.schemer || opts.actor);
    var type = _str(raw.type || raw.behaviorType || raw.actionType || opts.type || kind);
    var behaviorType = _str(raw.behaviorType || raw.type || raw.actionType || opts.behaviorType || type || kind);
    var target = _str(raw.target || raw.to || raw.recipient || raw.object || opts.target);
    var action = _str(raw.action || raw.description || raw.content || raw.intent || raw.summary || raw.result || type);
    var source = _str(raw.source || opts.source || 'unknown');
    return {
      id: safeId(raw.id || raw.actionLedgerId) ? _str(raw.id || raw.actionLedgerId) : _uid('npcact'),
      schemaVersion: raw.schemaVersion || 2,
      phase: _str(raw.phase || opts.phase || 'execute'),
      targetId: _str(raw.targetId),
      operationRefs: raw.operationRefs || [],
      turn: raw.turn != null ? Number(raw.turn) : _turn(opts.GM || _gm()),
      actor: actor,
      characterId: _str(raw.characterId != null ? raw.characterId : raw.actorId),
      kind: kind,
      type: type,
      behaviorType: behaviorType,
      target: target,
      action: action,
      result: _str(raw.result || raw.outcome),
      source: source,
      publicReason: _str(raw.publicReason || raw.reasonPublic || raw.reason),
      motivePrivate: _str(raw.privateMotiv || raw.privateMotive || raw.innerThought),
      intent: _str(raw.intent || raw.action || raw.description || action),
      actionId: _str(raw.actionId || raw.cardId),
      status: _str(raw.status || opts.status || 'reported'),
      stateEffects: raw.stateEffects || raw.effects || opts.stateEffects || null,
      memoryEffects: raw.memoryEffects || opts.memoryEffects || null,
      uiRoutes: inferUiRoutes(kind, raw),
      preconditions: raw.preconditions || opts.preconditions || null,
      createdAt: Date.now()
    };
  }

  function preflight(raw, world) {
    var entry = normalize(raw, { GM: world || _gm() });
    var errors = [];
    var warnings = [];
    if (!entry.actor) errors.push('missing_actor');
    var actorWorld = world || _gm();
    var actorMatches = _arr(actorWorld && actorWorld.chars).filter(function(c) { return c && (entry.characterId ? _str(c.id) === entry.characterId : c.name === entry.actor); });
    var ch = actorMatches.length === 1 ? actorMatches[0] : null;
    if (!ch) {
      errors.push('unknown_actor');
    } else {
      if (ch.alive === false || ch.dead === true) errors.push('dead_actor');
      var p = _p();
      var playerName = p && p.playerInfo && p.playerInfo.characterName;
      var playerId = p && p.playerInfo && p.playerInfo.characterId;
      var playerMatch = playerId ? _str(ch.id) === _str(playerId) : playerName && ch.name === playerName && actorWorld === _gm() && _arr(actorWorld.chars).filter(function(c){return c.name===playerName;}).length === 1;
      if (ch.isPlayer || playerMatch) errors.push('player_actor');
    }
    if (entry.target) {
      var abstractTarget = /^(?:\u5929\u5b50|\u7687\u5e1d|\u965b\u4e0b|\u671d\u5ef7|\u671d\u5802|\u73a9\u5bb6|\u541b\u4e3b|\u540c\u515a|\u653f\u654c|\u4eac\u5e08|\u4eac\u57ce|\u672c\u90e8|\u5730\u65b9)$/;
      if (!abstractTarget.test(entry.target) && !findChar(entry.target, world)) warnings.push('unknown_target');
    }
    return { ok: errors.length === 0, errors: errors, warnings: warnings, entry: entry };
  }

  function sameEntry(a, b) {
    if (!a || !b) return false;
    return !!a.actionId && a.actionId === b.actionId && a.phase === b.phase;
  }

  function record(raw, opts) {
    opts = opts || {};
    var g = opts.GM || _gm();
    if (!g) return null;
    var entry = normalize(raw, { GM: g, source: opts.source, kind: opts.kind, status: opts.status });
    var pf = preflight(entry, g);
    entry.preflight = { ok: pf.ok, errors: pf.errors, warnings: pf.warnings };
    if (!pf.ok && opts.recordInvalid !== true) return null;
    if (!pf.ok) entry.status = 'blocked';
    var ledger = ensureLedger(g);
    for (var i = 0; i < ledger.length; i++) {
      if (sameEntry(ledger[i], entry)) {
        var verified=g._npcActionState&&g._npcActionState.receipts&&g._npcActionState.receipts[JSON.stringify([entry.actionId,entry.phase])];
        if(verified&&/^(reported|legacy_reported|narrative_only)$/.test(ledger[i].status)&&entry.operationRefs.length)Object.assign(ledger[i],entry);
        if (opts.markHandled === true && entry.preflight.ok) markHandled(entry.actor, g);
        return ledger[i];
      }
    }
    ledger.push(entry);
    var max = Number(opts.max || 300);
    if (ledger.length > max) ledger.splice(0, ledger.length - max);
    if (opts.markHandled === true && entry.preflight.ok) markHandled(entry.actor, g);
    return entry;
  }

  function recordConsideration(raw, opts) {
    opts = opts || {};
    var g = opts.GM || _gm();
    if (!g) return null;
    raw = raw || {};
    var rec = {
      id: raw.id || _uid('npcdiag'),
      turn: raw.turn != null ? Number(raw.turn) : _turn(g),
      actor: _str(raw.actor || raw.name),
      status: _str(raw.status || opts.status || 'considered'),
      behaviorType: _str(raw.behaviorType || raw.type || raw.actionType),
      target: _str(raw.target || raw.to || raw.object),
      reason: _str(raw.reason || raw.skipReason || raw.intent || raw.action),
      score: raw.score != null ? Number(raw.score) : null,
      motive: _str(raw.motive),
      source: _str(raw.source || opts.source || 'npc-autonomy'),
      createdAt: Date.now()
    };
    var list = ensureDiagnostics(g);
    list.push(rec);
    var max = Number(opts.max || 240);
    if (list.length > max) list.splice(0, list.length - max);
    return rec;
  }

  function recordPlan(raw, opts) {
    opts = opts || {};
    var g = opts.GM || _gm();
    if (!g) return null;
    raw = raw || {};
    var actor = _str(raw.actor || raw.name || raw.from);
    var type = _str(raw.type || raw.behaviorType || raw.actionType || 'plan');
    var target = _str(raw.target || raw.to || raw.object);
    var pf = preflight({ actor: actor, characterId: raw.actorId || raw.characterId, behaviorType: type, target: target, source: raw.source || opts.source || 'npc-plan' }, g);
    if (!pf.ok && opts.recordInvalid !== true) return null;
    var plans = ensurePlans(g);
    var turn = raw.turn != null ? Number(raw.turn) : _turn(g);
    var existing = null;
    for (var i = 0; i < plans.length; i++) {
      if (plans[i] && raw.id && plans[i].id === raw.id) {
        existing = plans[i];
        break;
      }
    }
    var plan = existing || {
      id: raw.id || _uid('npcplan'),
      actor: actor,
      actorId: _str(raw.actorId || raw.characterId || (findChar(actor, g) || {}).id),
      targetId: _str(raw.targetId || (findChar(target, g) || {}).id),
      type: type,
      target: target,
      createdTurn: turn,
      progress: 0,
      status: 'active'
    };
    plan.intent = _str(raw.intent || raw.action || raw.reason || plan.intent || type);
    plan.source = _str(raw.source || opts.source || plan.source || 'npc-autonomy');
    plan.updatedTurn = turn;
    // Registration is an intention; only verified steps advance progress.
    plan.progress = Number(plan.progress || 0);
    plan.stage = _str(raw.stage || plan.stage || 'preparing');
    plan.preflight = { ok: pf.ok, errors: pf.errors, warnings: pf.warnings };
    if (!pf.ok) plan.status = 'blocked';
    if (!existing) plans.push(plan);
    var max = Number(opts.max || 160);
    // Display limits may trim terminal archives; outstanding obligations survive.
    var terminal = plans.filter(function(p) { return /^(done|failed|cancelled|rejected)$/.test(p.status); });
    terminal.slice(0, Math.max(0, terminal.length - max)).forEach(function(p) { plans.splice(plans.indexOf(p), 1); });
    return plan;
  }

  function _pushName(out, seen, name) {
    name = _str(name);
    if (!name || seen[name]) return;
    seen[name] = true;
    out.push(name);
  }

  function collectHandledNamesFromP1(p1) {
    var out = [];
    var seen = {};
    _arr(p1 && p1.npc_actions).forEach(function(a) { _pushName(out, seen, a && (a.name || a.actor)); });
    _arr(p1 && p1.npc_interactions).forEach(function(a) { _pushName(out, seen, a && a.actor); });
    _arr(p1 && p1.npc_letters).forEach(function(a) { _pushName(out, seen, a && a.from); });
    _arr(p1 && p1.npc_correspondence).forEach(function(a) { _pushName(out, seen, a && a.from); });
    _arr(p1 && p1.scheme_actions).forEach(function(a) { _pushName(out, seen, a && (a.schemer || a.actor)); });
    return out;
  }

  function primeTurnContextFromP1(p1, g) {
    g = g || _gm();
    if (!g) return [];
    var names = collectHandledNamesFromP1(p1);
    // Appearing in generated text is not an action or an energy expenditure.
    if (!g._turnContext) g._turnContext = {};
    g._turnContext.npcMentionedThisTurn = names;
    return getHandledNames(g).slice();
  }

  function diagnose(g) {
    g = g || _gm();
    var ledger = ensureLedger(g);
    var byKind = {};
    var bySource = {};
    var blocked = 0;
    ledger.forEach(function(e) {
      byKind[e.kind || '?'] = (byKind[e.kind || '?'] || 0) + 1;
      bySource[e.source || '?'] = (bySource[e.source || '?'] || 0) + 1;
      if (e.status === 'blocked' || (e.preflight && e.preflight.ok === false)) blocked++;
    });
    return {
      turn: _turn(g),
      total: ledger.length,
      handled: getHandledNames(g).slice(),
      blocked: blocked,
      plans: ensurePlans(g).length,
      diagnostics: ensureDiagnostics(g).length,
      byKind: byKind,
      bySource: bySource,
      recent: ledger.slice(-10)
    };
  }

  // Versioned receipt index belongs to the existing ledger. It outlives display history.
  function migrate(g) {
    g = g || _gm();
    if (!g) return;
    if(g._npcActionState) {
      if(g._npcActionState.version!==2||!g._npcActionState.receipts||typeof g._npcActionState.receipts!=='object'||!g._npcActionState.schedule)throw Error('unsupported_or_invalid_npc_action_state');
      if(!g._npcActionState.planning||typeof g._npcActionState.planning!=='object')g._npcActionState.planning={version:1,actors:{},pending:[],directions:{},sequence:0,diagnostics:[],logicalRequests:0,compatibilityRequests:0,modelAttempts:0};
      else {
        var existingPlanning=g._npcActionState.planning;
        if(existingPlanning.version!==1)throw Error('unsupported_or_invalid_npc_planning_state');
        if(!existingPlanning.actors||typeof existingPlanning.actors!=='object')existingPlanning.actors={};
        if(!Array.isArray(existingPlanning.pending))existingPlanning.pending=[];
        if(!existingPlanning.directions||typeof existingPlanning.directions!=='object')existingPlanning.directions={};
        if(!Array.isArray(existingPlanning.diagnostics))existingPlanning.diagnostics=[];
        if(!Number.isFinite(Number(existingPlanning.sequence)))existingPlanning.sequence=0;
        if(!Number.isFinite(Number(existingPlanning.logicalRequests)))existingPlanning.logicalRequests=0;
        if(!Number.isFinite(Number(existingPlanning.compatibilityRequests)))existingPlanning.compatibilityRequests=0;
        if(!Number.isFinite(Number(existingPlanning.modelAttempts)))existingPlanning.modelAttempts=0;
      }
      return;
    }
    var ledger = _arr(g._npcActionLedger).map(function(e) {
      if (e.schemaVersion === 2) return e;
      return Object.assign({}, e, { schemaVersion: 1, legacyStatus: e.status, status: 'legacy_reported' });
    });
    var next = { version: 2, sequence: 0, receipts: {}, schedule: {}, planning: { version: 1, actors: {}, pending: [], directions: {}, sequence: 0, diagnostics: [], logicalRequests: 0, compatibilityRequests: 0, modelAttempts: 0 } };
    // No old assertion of completion creates an operation, resource or penalty.
    g._npcActionLedger = ledger;
    g._npcActionState = next;
  }
  function state(g) { g = g || _gm(); migrate(g); return g._npcActionState; }
  function prepare(raw, g) {
    g = g || _gm();
    delete raw._npcInvalidActionId;
    if(raw.actionId && !/^npcact:|^npccard:/.test(raw.actionId) && !safeId(raw.actionId)) {raw._npcInvalidActionId=true;return raw;}
    if (!raw.actionId || /^npcact:|^npccard:/.test(raw.actionId)) {
      if (raw.actionId) raw.cardId = raw.actionId;
      raw.actionId = 'npc:' + _str(g._campaignId || g.sid || 'world').replace(/[^A-Za-z0-9_-]/g,'_') + ':' + (++state(g).sequence);
    }
    // Typed office-tenure requests are first-class multi-phase actions even
    // before a plan exists.  Preserve their explicit phase; ordinary actions
    // keep the historical execute default.
    raw.phase = raw.planId || raw.behaviorType === 'office_tenure' ? _str(raw.phase || 'execute') : 'execute';
    return raw;
  }
  function result(outcome, reason, refs, extra) {
    return Object.assign({ outcome: outcome, reason: reason || '', operationRefs: refs || [] }, extra || {});
  }
  function capture() {
    return typeof global._tmCaptureWorldLease === 'function' ? global._tmCaptureWorldLease() :
      { gmRef: _gm(), pRef: global.P, turn: _turn(_gm()), loadGen: global._tmLoadGen || 0 };
  }
  function current(lease) {
    if (!lease) return true;
    if (typeof global._tmWorldLeaseCurrent === 'function' && Object.prototype.hasOwnProperty.call(lease, 'sid')) return global._tmWorldLeaseCurrent(lease);
    return lease.gmRef === _gm() && lease.pRef === global.P && lease.turn === _turn(_gm()) && lease.loadGen === (global._tmLoadGen || 0);
  }
  function due(ch, g) {
    g = g || _gm();
    var id = _str(ch && ch.id), turn = _turn(g);
    return ensurePlans(g).some(function(p) {
      if (!p || /^(done|failed|cancelled|rejected)$/.test(p.status)) return false;
      if(p.localActivity)return false; // Ordinary activities have their own bounded local chooser.
      if (p.version === 2) return p.nextActorId === id && p.nextTurn <= turn && p.status !== 'in_transit';
      return (p.actorId ? p.actorId === id : p.actor === ch.name) && (!p.nextTurn || p.nextTurn <= turn);
    }) || commitments(ch,g).some(function(p) {
      if(p.dueDay!=null && TM.TaxPolicy)return Number(p.dueDay)<=TM.TaxPolicy.now(g)+TM.TaxPolicy.turnDays(g);
      var dueTurn=p.dueTurn!=null?p.dueTurn:p.deadlineTurn!=null?p.deadlineTurn:Number.isFinite(p.assignedTurn)?p.assignedTurn+(Number(p.deadline)||3):turn;
      return dueTurn<=turn+1;
    });
  }
  function commitments(ch,g) {
    g=g||_gm();var rows=[];
    if(TM.ImperialOrders&&TM.ImperialOrders.all)rows=TM.ImperialOrders.all(g);
    else if(Array.isArray(g._npcCommitments)) rows=g._npcCommitments.map(function(c){return {c:c,name:c.npc||c.name};});
    else Object.keys(g._npcCommitments||{}).forEach(function(name){_arr(g._npcCommitments[name]).forEach(function(c){rows.push({c:c,name:name});});});
    return rows.filter(function(r){return r.c&&!/^(done|completed|failed|cancelled|fulfilled)$/.test(r.c.status)&&findChar({id:r.c.actorId||r.c.characterId,name:r.name},g)===ch;}).map(function(r){return r.c;});
  }
  var humanContexts=new WeakSet(), officeIntakeContexts=new WeakMap(), officeIntakeInputs=new WeakSet();
  var officePaymentContexts=new WeakMap(), officePaymentInputs=new WeakSet();
  var officeCloseContexts=new WeakMap(), officeCloseInputs=new WeakSet();
  function executeHuman(npc,d,context,handler) {
    if(!TM.PoliticalActions||!TM.PoliticalActions.controlled(npc,_gm())||findChar({id:npc.id},_gm())!==npc)return result('blocked','trusted_player_identity_required');
    var c=Object.assign({},context||{});humanContexts.add(c);
    try{return execute(npc,d,c,handler);}finally{humanContexts.delete(c);}
  }
  function executionSignature(d,actor) {
    var fields=['behaviorType','decision','content','intent','warId','casusBelli','cb','targetType','targetId','target','planId','response','positionId','fromPositionId','organizationId','actingPositionId','appointmentId','authorityRef','amount','fromAccount','toAccount','amounts','purpose','task','diplomacyAction','treatyId','proposalId','obligationId','proposalVersion','proposalType','type','terms','counterTerms','durationTurns','obligations','recipientId','successorId','toFactionId','targetOrganizationId','soldiersDelta','troopsDelta','moraleDelta','trainingDelta','destinationId','armyId','commandReceipt','destination','commanderId','commander','commandHandoverTo','casusBelliId','sourcePlanId','documentType','leaveId','delegationId','delegateId','scope','leaveKind','startDay','latestReturnDay','regionId','sourceRefs','documentId','matterRef','materialRefs','basis','requestBasis','dutyRequest','requestVersion','decisionRef','allowPartial','subjectId','decisionBasis'];
    fields=fields.concat(['activityKind','thirdPartyId','expectedRevision','termsVersion','contactMode','sourceGoalId','consultation','sourceOpportunity','exchangeChoice','meeting','matterRef','materialRefs','basis','requestBasis','dutyRequest','requestKind','dutySource','requestVersion','decisionRef','allowPartial','subjectId','executionSpec']);
    var data={actorId:_str(actor.id)};fields.forEach(function(k){if(d[k]!=null&&d[k]!==''&&!(k==='target'&&d.targetId))data[k]=d[k];});
    return TM.PoliticalActions?TM.PoliticalActions.signature(data):JSON.stringify(data);
  }
  function execute(npc, d, context, handler) {
    var g = _gm();
    prepare(d, g);
    if(d._npcInvalidActionId)return result('blocked','invalid_action_id');
    var actor = findChar({ id: d.actorId || d.characterId || npc && npc.id, name: d.name || npc && npc.name }, g);
    var human = !!context && humanContexts.has(context);
    var pf = preflight({ actor: actor && actor.name, characterId: actor && actor.id, target: d.target, behaviorType: d.behaviorType }, g);
    if(human){pf.errors=pf.errors.filter(function(e){return e!=='player_actor';});pf.ok=!pf.errors.length;}
    if (!actor || !pf.ok) return result('blocked', pf.errors.join(',') || 'unknown_actor');
    if(!_str(actor.id))return result('blocked','stable_actor_id_required');
    if(d.behaviorType!=='declare_war'&&(!d.targetType||d.targetType==='character')) {
      var concreteTarget=findChar({id:d.targetId,name:d.target},g);
      if(concreteTarget){d.targetId=_str(concreteTarget.id);d.target=concreteTarget.name;}
    }
    if (context && !current(context._npcLease)) return result('expired', 'world_changed');
    if(TM.PoliticalActions&&/^(declare_war|join_war)$/.test(d.behaviorType)){
      var enemy=TM.PoliticalActions.resolve('organization',{id:d.targetOrganizationId||d.targetId,name:d.targetFaction||d.target||d.enemy||d.against},g);
      if(!enemy)return result('blocked','organization_target_unresolved');d.targetType='organization';d.targetOrganizationId=enemy.id;
    }
    // Bind the concrete stage before the handler can mutate remainingTask.
    // A second partial payment must be verified against its own 40-unit stage,
    // rather than the original 20-unit task left on the plan after the first
    // payment.
    if (d.phase === 'perform' && !d.executionSpec && d.planId) {
      var boundPlan = planById(d.planId, g);
      if (boundPlan) d.executionSpec = clone(boundPlan.remainingTask || boundPlan.task || null);
    }
    var st = state(g), key = JSON.stringify([d.actionId, d.phase]), signature = executionSignature(d,actor);
    var prior = st.receipts[key];
    if (prior) return prior.signature === signature ? Object.assign({}, prior.result, { duplicate: true }) : result('blocked', 'action_id_conflict');
    if (typeof handler !== 'function') return result('blocked', 'unregistered_behavior');
    if (handler.constructor && handler.constructor.name === 'AsyncFunction') return result('blocked', 'async_handler_requires_synchronous_commit');
    var guards = TM.AIChange && TM.AIChange.WriteGuards;
    if (!guards || typeof guards.runAtomicMutation !== 'function') return result('blocked', 'atomic_writer_unavailable');
    var receipt;
    var tx = guards.runAtomicMutation(function(snapshot) {
      var returned = handler(actor, d.target, d, context);
      if (returned && typeof returned.then === 'function') {
        returned.catch(function() {});
        throw new Error('async_handler_requires_synchronous_commit');
      }
      receipt = returned;
      if (!receipt || !/^(noop|blocked|submitted|waiting|started|partial|completed|failed|expired)$/.test(receipt.outcome)) {
        receipt = result('failed', 'handler_result_missing_or_invalid');
        return { ok: false, reason: receipt.reason };
      }
      if (/^(noop|blocked|failed|expired)$/.test(receipt.outcome)) return { ok: false, reason: receipt.reason || receipt.outcome };
      if (!Array.isArray(receipt.operationRefs) || !receipt.operationRefs.length) {
        receipt = result('failed', 'operation_evidence_missing');
        return { ok: false, reason: receipt.reason };
      }
      if (!receipt.operationRefs.every(function(ref){return verifyEvidence(ref,d,actor,g,snapshot.beforeGM);})) {
        receipt=result('failed','unverified_operation_reference');
        return {ok:false,reason:receipt.reason};
      }
      if(TM.NPC.DailyActivities&&TM.NPC.DailyActivities.afterVerifiedCommit)receipt=TM.NPC.DailyActivities.afterVerifiedCommit(d,receipt);
      receipt = Object.assign({}, receipt, { actionId: d.actionId, phase: d.phase, actorId: _str(actor.id), actor: actor.name,
        targetId: _str(d.targetId), target: d.target || '', behaviorType: d.behaviorType, turn: _turn(g), schemaVersion: 2 });
      if(TM.PoliticalActions&&TM.PoliticalActions.onReceipt)TM.PoliticalActions.onReceipt(d,receipt,g);
      var financialRequest = human && exactPlayer(g) === actor && sourcedOfficeDuty(d.task) &&
        d.phase === 'execute' && d.behaviorType === 'office_duty' && receipt.outcome === 'submitted' &&
        receipt.planId === 'plan:' + d.actionId;
      st.receipts[key] = { signature: signature, result: receipt };
      // Keep the provenance on the private idempotency record, not on the
      // public activity projection or in the message body from the requester.
      if (financialRequest) st.receipts[key].playerOfficeRequest = 1;
      var acceptedOffice=officeIntakeContexts.get(context)?.witness;
      if(human&&acceptedOffice&&d.phase==='respond'&&receipt.outcome==='submitted'){
        st.receipts[key].playerOfficeAcceptance=1;
        st.receipts[key].officeAcceptanceOriginal=acceptedOffice;
      }
      var paidOffice=officePaymentContexts.get(context)?.witness;
      if(human&&paidOffice&&d.phase==='perform'&&receipt.outcome==='completed'){
        st.receipts[key].playerOfficePayment=1;
        st.receipts[key].officePaymentOriginal=paidOffice;
      }
      var closedOffice=officeCloseContexts.get(context)?.witness;
      if(human&&closedOffice&&d.phase==='feedback'&&receipt.outcome==='completed'){
        st.receipts[key].playerOfficeAcknowledgement=1;
        st.receipts[key].officeAcknowledgementOriginal=closedOffice;
      }
      record(Object.assign({}, receipt, { characterId: actor.id, status: receipt.outcome, source: d.source || 'npc-autonomy',
        action: d.intent || d.action || d.behaviorType, stateEffects: { executionResult: receipt } }), { GM: g, markHandled: false });
      if (!Array.isArray(g._npcExecutionResults)) g._npcExecutionResults = [];
      g._npcExecutionResults.push(receipt);
      if (g._npcExecutionResults.length > 120) g._npcExecutionResults.splice(0, g._npcExecutionResults.length - 120);
      actor._lastNpcExecution = receipt;
      return { ok: true, receipt: receipt };
    });
    if (!tx.ok) return receipt && /^(noop|blocked|failed|expired)$/.test(receipt.outcome) ? receipt : result('failed', tx.reason || 'transaction_failed');
    return receipt;
  }

  function sourcedOfficeDuty(task) {
    return !!task && task.kind === 'public_transfer' && task.dutyRequest === true && task.requestKind === 'sourced-duty';
  }
  function exactPlayer(g) {
    if (!g || g !== _gm() || g.running !== true || typeof g.playerCharacterId !== 'string' ||
        !safeId(g.playerCharacterId) || g.playerCharacterId !== _str(g.playerCharacterId)) return null;
    var matches = _arr(g.chars).filter(function(ch){return ch && ch.id === g.playerCharacterId;});
    var actor = matches.length === 1 ? matches[0] : null;
    if (!alive(actor) || actor.isPlayer !== true ||
        _arr(g.chars).filter(function(ch){return ch && ch.isPlayer;}).length !== 1 ||
        !TM.PoliticalActions?.controlled?.(actor,g) ||
        (TM.Player?.getCharacter && TM.Player.getCharacter(g) !== actor)) return null;
    return actor;
  }
  function sameOfficeMatter(a,b) {
    return !!a && !!b && typeof a.kind === 'string' && a.kind === b.kind && safeId(a.id) &&
      a.id === b.id && Number.isSafeInteger(a.version) && a.version > 0 && a.version === b.version;
  }
  function sameOfficeMaterials(a,b) {
    if (!Array.isArray(a) || !Array.isArray(b) || !a.length || a.length!==b.length) return false;
    var seen=new Set();
    return a.every(function(ref,i){
      var other=b[i], k=JSON.stringify([ref?.kind,ref?.id]);
      if (!ref || typeof ref.kind!=='string' || !safeId(ref.kind) ||
          typeof ref.id!=='string' || !safeId(ref.id) || !other || seen.has(k) ||
          (ref.version!==null && (!Number.isSafeInteger(ref.version) || ref.version<1)) ||
          ref.kind!==other.kind || ref.id!==other.id || ref.version!==other.version) return false;
      seen.add(k);return true;
    });
  }
  function originalTreasuryAccountId(id) {
    // Scenario account identifiers are case-sensitive original names: the
    // treasury also uses native regional/faction labels, not action-ID tokens.
    return typeof id==='string' && id.length>0 && id.trim()===id &&
      !Array.from(id).some(function(c){var n=c.codePointAt(0);return n<32 || n>=127 && n<=159;});
  }
  function verifiedOfficeFlow(t,value,from,to,paid,requested,canPartiallyPay) {
    // Finance independently signed its actual physical keys and executable
    // (possibly quota-capped) amount. Compare those historical witnesses,
    // not today's account definitions or balances.
    var sign;
    try { sign=JSON.parse(t.signature); } catch (_) { return false; }
    var round=function(n){return Math.round((n+Number.EPSILON)*10000)/10000;};
    var amount=sign?.amounts?.money, rounded=round(requested);
    if (!Number.isFinite(amount) || round(amount)!==amount || amount<paid ||
        amount>rounded || !canPartiallyPay && (amount!==rounded || amount!==paid) ||
        sign.amounts.grain!==0 || sign.amounts.cloth!==0 ||
        value.shortfall?.money!==round(amount-paid) || value.shortfall.grain!==0 ||
        value.shortfall.cloth!==0) return false;
    function oneFlow(rows,id,keys) {
      var row=Array.isArray(rows) && rows.length===1 ? rows[0] : null;
      return row && row.accountId===id && row.resource==='money' && row.amount===paid &&
        typeof row.physicalKey==='string' && row.physicalKey.trim()===row.physicalKey && !!row.physicalKey &&
        Array.isArray(keys) && keys.length===1 && keys[0]===row.physicalKey;
    }
    return !!(oneFlow(value.debits,from,sign.from) && oneFlow(value.credits,to,sign.to) && sign.from[0]!==sign.to[0]);
  }
  function officeHandoffIndex(receipts) {
    var index = new Map();
    Object.entries(receipts).forEach(function(entry){
      var saved = entry[1], r = saved?.result;
      if (!r || r.phase!=='handoff' || r.schemaVersion!==2 || r.outcome!=='submitted' ||
          r.behaviorType!=='private_correspondence' || !safeId(r.actionId) ||
          entry[0]!==JSON.stringify([r.actionId,'handoff'])) return;
      var refs = _arr(r.operationRefs), ref = refs.length===1 ? refs[0] : null;
      if (!ref || ref.kind!=='npc_message' || !safeId(ref.id) || !safeId(ref.planId)) return;
      var signed;
      try { signed=JSON.parse(saved.signature); } catch (_) { return; }
      if (!signed || signed.actorId!==r.actorId || signed.planId!==ref.planId ||
          signed.behaviorType!=='private_correspondence' || !safeId(signed.successorId)) return;
      var k=JSON.stringify([ref.planId,ref.id]);
      index.set(k,index.has(k) ? null : { receipt:r, successor:signed.successorId });
    });
    return index;
  }
  function officeRecipientChain(p, first, g, index) {
    var rows = _arr(p.messages), history = [{id:first.toId,since:first.deliveredTurn}];
    var unique = null, original = first.data?.task?.basis?.matterRef;
    for (var i=0;i<rows.length;i++) {
      var m=rows[i];
      if (!m || m===first || m.kind!=='request') continue;
      unique=unique || officeReceiptIndex(rows);
      var transfer=index().get(JSON.stringify([p.id,m.id])), last=history[history.length-1];
      if (!transfer || unique.get(m.id)!==m || m.fromId!==last.id || m.fromId===m.toId || m.toId===p.actorId ||
          transfer.receipt.actorId!==last.id || transfer.receipt.turn!==m.sentTurn || transfer.successor!==m.toId ||
          m.sourceId!==p.id || m.data?.fromPlanId!==p.id || !safeId(m.data.positionId) ||
          !sameOfficeMatter(original,m.data.task?.basis?.matterRef) || m.status!=='delivered' ||
          !officeDeliveryWasDue(m) || m.sentTurn<last.since || m.deliveredTurn>g.turn) return null;
      last.until=m.sentTurn;history.push({id:m.toId,since:m.deliveredTurn});
    }
    return history[history.length-1].id===p.targetId ? history : null;
  }
  function officeRecipientAt(history,id,turn) {
    return history.some(function(r){return r.id===id && r.since<=turn && (r.until==null || turn<r.until);});
  }
  function officeDeliveryWasDue(message) {
    return Number.isSafeInteger(message.sentTurn) && Number.isSafeInteger(message.deliveryTurn) &&
      Number.isSafeInteger(message.deliveredTurn) && message.deliveryTurn > message.sentTurn &&
      message.deliveryTurn <= message.deliveredTurn;
  }
  function readDeliveredOfficeReply(p, actor, g, first, history, knownAcceptance, through) {
    var seen = new Map(), best = null, tied = false;
    var rows = _arr(p.messages);
    rows.forEach(function(m){if(m?.id)seen.set(m.id,(seen.get(m.id)||0)+1);});
    rows.forEach(function(m){
      if (!m || m.kind !== 'response' || m.status !== 'delivered' || !officeRecipientAt(history,m.fromId,m.sentTurn) ||
          m.toId !== actor.id || m.sourceId !== p.id || !safeId(m.id) || seen.get(m.id) !== 1 ||
          !officeDeliveryWasDue(m) || m.sentTurn < first || m.deliveredTurn > (through ?? g.turn)) return;
      if (!best || m.deliveredTurn > best.deliveredTurn) { best = m; tied = false; }
      else if (m.deliveredTurn === best.deliveredTurn) tied = true;
    });
    if (tied || !best) return null;
    var response = best.data?.response;
    if (response==='accept') knownAcceptance?.(best);
    return response === 'accept' ? 'accepted' : response === 'conditions' || response === 'partial' ? 'conditional'
      : response === 'defer' ? 'deferred' : response === 'reject' ? 'rejected' : null;
  }
  function officeReceiptIndex(rows) {
    var byId = new Map();
    _arr(rows).forEach(function(row){
      if (row && safeId(row.id)) byId.set(row.id,byId.has(row.id) ? null : row);
    });
    return byId;
  }
  function receivedOfficePayment(p, actor, g, accrual, indexed, original, history, requiredDelivery, queued) {
    var messages = officeReceiptIndex(p.messages);
    var steps = officeReceiptIndex(p.steps);
    function onlyRef(k, refs) {
      var rows = _arr(refs).filter(function(ref){return ref && ref.kind === k && safeId(ref.id);});
      return rows.length === 1 ? rows[0] : null;
    }
    return Array.from(steps.values()).some(function(step){
      if (!step || step.kind !== 'public_transfer' || !Number.isSafeInteger(step.turn) ||
          step.turn < original.deliveredTurn || step.turn >= g.turn) return false;
      var op = onlyRef('public_transfer',step.operationRefs), delivery = onlyRef('npc_message',step.operationRefs);
      if (!op || !delivery || op.id !== step.id+':perform' || requiredDelivery && delivery.id !== requiredDelivery) return false;
      var message = messages.get(delivery.id), sign = onlyRef('public_transfer',message?.data?.operationRefs);
      var atBoundary = queued===message && message?.status==='in_transit' && message.deliveryTurn===g.turn &&
        message.sentTurn===g.turn-1 && !Object.hasOwn(message,'deliveredTurn') && !Object.hasOwn(message,'deliveredDay');
      if (!message || message.kind !== 'delivery' || message.sourceId !== p.id ||
          !(queued ? atBoundary : message.status==='delivered' && officeDeliveryWasDue(message) && message.deliveredTurn<=g.turn) ||
          !officeRecipientAt(history,message.fromId,step.turn) || requiredDelivery && message.fromId!==p.targetId ||
          message.toId !== actor.id || message.sentTurn !== step.turn ||
          !sign || sign.id !== op.id) return false;

      var key = JSON.stringify([step.id,'perform']);
      var accrualRow = Object.hasOwn(accrual,key) ? accrual[key] : null;
      var receipt = accrualRow?.result;
      var signedOp = onlyRef('public_transfer',receipt?.operationRefs), signedMessage = onlyRef('npc_message',receipt?.operationRefs);
      if (!receipt || receipt.schemaVersion !== 2 || receipt.phase !== 'perform' ||
          !/^(partial|completed)$/.test(receipt.outcome) || receipt.behaviorType !== 'office_duty' ||
          receipt.actionId !== step.id || receipt.turn !== step.turn || receipt.planId !== p.id ||
          receipt.actorId !== message.fromId || receipt.targetId !== actor.id ||
          signedOp?.id !== op.id || signedMessage?.id !== delivery.id) return false;

      var t = indexed.get(op.id), value = t?.result, facts = t?.dutyEvidence, spec = facts?.executionSpec;
      var expected = step.requestedTask, ref = original.data?.task?.basis?.matterRef;
      if (!t || t.opening !== false || t.turn !== step.turn || value?.ok !== true || value.transactionId !== op.id ||
          !facts || facts.actorId !== message.fromId || facts.organizationId !== p.organizationId ||
          !sameOfficeMatter(facts.matterRef,ref) || !sameOfficeMatter(expected?.basis?.matterRef,ref) ||
          !sameOfficeMatter(spec?.basis?.matterRef,ref) ||
          !sameOfficeMaterials(facts.materialRefs,spec?.basis?.sourceRefs) ||
          !sameOfficeMaterials(facts.materialRefs,expected?.basis?.sourceRefs)) return false;
      var stable=TM.PoliticalActions?.signature;
      if (typeof stable!=='function') return false;
      var evidence=stable(facts);
      if (![step.evidence,receipt.dutyEvidence,signedOp.dutyEvidence,op.dutyEvidence,sign.dutyEvidence]
          .every(function(row){return row && stable(row)===evidence;})) return false;
      var signedPerform;
      try { signedPerform=JSON.parse(accrualRow.signature); } catch (_) { return false; }
      if (!signedPerform || signedPerform.actorId!==message.fromId || signedPerform.targetId!==actor.id ||
          signedPerform.behaviorType!=='office_duty' || signedPerform.planId!==p.id ||
          signedPerform.organizationId!==facts.organizationId || !safeId(facts.actingPositionId) ||
          signedPerform.actingPositionId!==facts.actingPositionId ||
          typeof facts.appointmentId!=='string' || (signedPerform.appointmentId ?? '')!==facts.appointmentId ||
          signedPerform.expectedRevision!==facts.revision ||
          !receipt.executionSpec || !signedPerform.executionSpec ||
          stable(receipt.executionSpec)!==stable(signedPerform.executionSpec) ||
          stable(spec.basis)!==stable(signedPerform.executionSpec.basis) ||
          signedPerform.executionSpec.fromAccount!==spec.fromAccount || signedPerform.executionSpec.toAccount!==spec.toAccount ||
          stable(signedPerform.executionSpec.amounts)!==stable(spec.amounts)) return false;
      if (!originalTreasuryAccountId(spec.fromAccount) || !originalTreasuryAccountId(spec.toAccount) || spec.fromAccount === spec.toAccount ||
          spec.fromAccount !== expected.fromAccount || spec.toAccount !== expected.toAccount) return false;
      var paid = value.paid?.money, requested = expected.amounts?.money;
      if (!Number.isFinite(paid) || paid <= 0 || !Number.isFinite(requested) ||
          paid > Math.round((requested+Number.EPSILON)*10000)/10000 ||
          stable(step.paid)!==stable(value.paid) || requested !== spec.amounts?.money ||
          value.paid.grain !== 0 || value.paid.cloth !== 0) return false;
      return verifiedOfficeFlow(t,value,spec.fromAccount,spec.toAccount,paid,requested,
        expected.allowPartial===true || signedPerform.allowPartial===true);
    });
  }
  function nativeOfficeRequestActionId(actor,ref) {
    if(typeof actor!=='string'||typeof ref?.kind!=='string'||typeof ref.id!=='string'||
       !Number.isSafeInteger(ref.version)||ref.version<1)return null;
    var ids=[actor,ref.kind,ref.id,String(ref.version)];
    var id='newui-office-duty:'+ids.map(part=>part.length+':'+part).join(':');
    return /^[A-Za-z0-9_.:/-]{1,200}$/.test(id)?id:null;
  }
  function ownsNativeOfficeRequest(p,g) {
    // Ownership only denies legacy fallback. Do not infer authorization
    // from a plan ID, a familiar letter shape or missing private evidence.
    var rootId=typeof p?.id==='string'&&p.id.startsWith('plan:newui-office-duty:')?p.id.slice(5):null;
    if(!rootId)return false;
    var first=p.messages?.[0],book=g?._npcActionState?.receipts,signed,initial=book?.[JSON.stringify([rootId,'execute'])];
    try{signed=JSON.parse(initial?.signature);}catch(_){}
    return (sourcedOfficeDuty(signed?.task)&&nativeOfficeRequestActionId(signed.actorId,signed.task.basis?.matterRef)===rootId)||
      [first?.data?.task,p.task].some(task=>sourcedOfficeDuty(task)&&nativeOfficeRequestActionId(p.actorId,task.basis?.matterRef)===rootId);
  }
  function nativeOfficePostOwned(p,m,g) {
    if(!m||!(m.kind==='request'||m.kind==='response')||!ownsNativeOfficeRequest(p,g))return false;
    var first=p.messages?.[0];
    if(m.kind==='request')return m===first;
    if(first?.kind!=='request'||m!==p.messages[1])return false;
    // A canonical return from the original named desk belongs to this
    // native order even if its whole signed reply record is unavailable.
    if(m.fromId===first.toId&&m.toId===first.fromId&&m.sourceId===p.id)return true;
    var action='newui-office-accept:'+first.id,book=g._npcActionState?.receipts,ack=book?.[JSON.stringify([action,'respond'])],r=ack?.result;
    if(!ack)return false;
    return r?.phase==='respond'&&r.actionId===action&&r.planId===p.id&&
      _arr(r.operationRefs).some(x=>x?.kind==='npc_message'&&x.planId===p.id&&safeId(x.id))||
      typeof m.id==='string'&&ack.officeAcceptanceOriginal?.reply===m.id;
  }
  function isNativeOfficeRequestLetter(letter) {
    var g=_gm();
    return !!(letter?.npcPlanId&&_arr(g?._npcPlans).some(p=>{
      var m=p?.messages?.[0];
      return p?.id===letter.npcPlanId&&safeId(m?.id)&&(letter.id===m.id||letter.npcMessageId===m.id)&&
        m.kind==='request'&&ownsNativeOfficeRequest(p,g);
    }));
  }
  function originalOfficeRequestWitness(g,p,actor,st,legacyMail) {
    if(!p||!actor||!st?.receipts||typeof p.id!=='string'||!p.id.startsWith('plan:'))return null;
    var actionId = p.id.slice(5), slot = JSON.stringify([actionId,'execute']);
    if (!safeId(actionId) || !Object.hasOwn(st.receipts,slot)) return null;
    var proof = st.receipts[slot], r = proof?.result;
    // The older original mail path predates this private projection marker.
    // Allow only absence in that narrow lookup, not an explicit bad value,
    // and require all of the same underlying request and payment witnesses.
    if (!proof || proof.playerOfficeRequest !== 1 && !(legacyMail===true && !Object.hasOwn(proof,'playerOfficeRequest')) ||
        !r || r.schemaVersion !== 2 || r.phase !== 'execute' ||
        r.outcome !== 'submitted' || r.behaviorType !== 'office_duty' || r.actionId !== actionId ||
        r.planId !== p.id || r.actorId !== actor.id || !safeId(r.targetId) || r.targetId === actor.id ||
        r.turn !== p.createdTurn || !Number.isSafeInteger(r.turn) || r.turn < 1 || r.turn > g.turn) return null;
    var refs = _arr(r.operationRefs), ref = refs.length === 1 ? refs[0] : null;
    if (!ref || ref.kind !== 'npc_message' || ref.planId !== p.id || !safeId(ref.id) ||
        !Object.hasOwn(p.knowledge || {}, actor.id)) return null;
    var rows = _arr(p.messages).filter(function(m){return m && m.id === ref.id;});
    var m = rows.length === 1 ? rows[0] : null;
    if (!(m && m.kind === 'request' && m.fromId === actor.id && m.toId === r.targetId && m.sourceId === p.id &&
        m.sentTurn === r.turn && m.data?.requestKind === 'sourced-duty'))return null;
    // The original sender signature is independent of a later handoff
    // or amendment. Never replace its first recipient or original task.
    var signed, stable = TM.PoliticalActions?.signature;
    try { signed=JSON.parse(proof.signature); } catch (_) { return null; }
    if (!signed || typeof stable!=='function' || signed.behaviorType!=='office_duty' ||
        signed.actorId!==actor.id || signed.targetId!==r.targetId || signed.organizationId!==p.organizationId ||
        !sourcedOfficeDuty(signed.task) || stable(signed.task)!==stable(m.data.task)) return null;
    return {m,r,signed,actionId};
  }
  function scanPlayerOfficeRequests(onOpenReceipt,onlyPlan,legacyMail,onAcceptance,acceptanceTurn) {
    var out = { submitted: 0, accepted: 0, conditional: 0, deferred: 0, rejected: 0, paidReceipts: 0, canAcknowledge: 0 };
    var g = _gm(), actor = exactPlayer(g), st = g && g._npcActionState;
    if (!actor || st?.version !== 2 || !st.receipts || !Number.isSafeInteger(g.turn)) return out;
    var plans = _arr(g._npcPlans), seen = new Map(), treasury = null, handoffs = null, letters = null;
    function handoffBook() { return handoffs || (handoffs=officeHandoffIndex(st.receipts)); }
    plans.forEach(function(p){if(p?.id)seen.set(p.id,(seen.get(p.id)||0)+1);});
    plans.forEach(function(p){
      if (!p || onlyPlan && p !== onlyPlan || p.version !== 2 || p.actorId !== actor.id || !sourcedOfficeDuty(p.task) ||
          typeof p.id !== 'string' || !p.id.startsWith('plan:') || seen.get(p.id) !== 1) return;
      var original=originalOfficeRequestWitness(g,p,actor,st,legacyMail);
      if (original) {
        var m=original.m;
        out.submitted++;
        if (m.status === 'delivered' && officeDeliveryWasDue(m) && m.deliveredTurn <= g.turn) {
          var history = officeRecipientChain(p,m,g,handoffBook);
          if (!history) return;
          var stage = readDeliveredOfficeReply(p, actor, g, m.deliveredTurn, history);
          if(onAcceptance)readDeliveredOfficeReply(p,actor,g,m.deliveredTurn,history,
            function(reply){onAcceptance(g,actor,p,reply,st.receipts);},acceptanceTurn);
          if (stage) out[stage]++;
          if (_arr(p.steps).length) {
            treasury = treasury || officeReceiptIndex(g._publicTreasuryTransfers);
            if (receivedOfficePayment(p, actor, g, st.receipts, treasury, m, history)) {
              out.paidReceipts++;
              var known = p.knowledge[actor.id], last = known?.lastMessageId;
              if (!g.busy && !g._endTurnBusy && !g._endTurnCommitPending && !g._loadHydrationPending &&
                  p.status === 'awaiting_feedback' && !p.cancelRequested && p.nextActorId === actor.id &&
                  Number.isSafeInteger(p.nextTurn) && p.nextTurn <= g.turn && known?.stage === 'awaiting_feedback' &&
                  Number.isSafeInteger(p.revision) && p.revision >= 1 &&
                  Number.isSafeInteger(p.termsVersion) && p.termsVersion >= 1 &&
                  safeId(last) && receivedOfficePayment(p,actor,g,st.receipts,treasury,m,history,last)) {
                letters = letters || officeReceiptIndex(g.letters);
                var letter = letters.get(last), lastDelivery = officeReceiptIndex(p.messages).get(last);
                if (letter && lastDelivery && letter._npcInitiated === true && !letter._playerReplied &&
                    (letter.status === 'delivered' || letter.status === 'returned') && letter.npcPlanId === p.id &&
                    letter.npcMessageId === last && letter.fromId === lastDelivery.fromId &&
                    letter.toId === actor.id && letter.sentTurn === lastDelivery.sentTurn &&
                    letter.deliveryTurn === lastDelivery.deliveredTurn) {
                  if(requiresNativeOfficePayment(p,g)&&!nativeOfficeAcknowledgement(g,actor,p,lastDelivery,letter))return;
                  out.canAcknowledge++;
                  onOpenReceipt?.(actor,p,last,letter);
                }
              }
            }
          }
        }
      }
    });
    return out;
  }
  // Read-only historian witness, not a count, reply action or broader mail grant.
  // Only an original accepted letter that actually arrived in this period can count.
  function playerOfficeAcceptanceReceipts(g,arrivalTurn) {
    var facts=[], seals, mail, route;
    if (g!==_gm() || !Number.isSafeInteger(arrivalTurn) || arrivalTurn<2 || arrivalTurn>g.turn ||
        typeof global._ltPlayerRoute!=='function') return facts;
    scanPlayerOfficeRequests(null,null,false,function(_g,actor,plan,response,book){
      if (response.deliveredTurn!==arrivalTurn) return;
      if (!seals) {
        seals = new Map();
        for (var [key,entry] of Object.entries(book)) {
          var r=entry?.result, ref=r?.operationRefs?.length===1&&r.operationRefs[0];
          if(r?.phase!=='respond'||ref?.kind!=='npc_message'||!safeId(ref.id)||!safeId(ref.planId)) continue;
          var match=JSON.stringify([ref.planId,ref.id]);
          seals.set(match,seals.has(match)?null:{key,entry});
        }
      }
      var match=seals.get(JSON.stringify([plan.id,response.id])), receipt=match?.entry.result;
      if(!receipt||match.key!==JSON.stringify([receipt.actionId,'respond'])||!safeId(receipt.actionId)||
         receipt.schemaVersion!==2||receipt.behaviorType!=='office_duty'||receipt.outcome!=='submitted'||
         receipt.actorId!==response.fromId||receipt.targetId!==actor.id||receipt.turn!==response.sentTurn) return;
      var signed;
      try { signed=JSON.parse(match.entry.signature); } catch (_) { return; }
      if(signed?.behaviorType!=='office_duty'||signed.planId!==plan.id||!safeId(signed.actingPositionId)||
         signed.actorId!==response.fromId||signed.targetId!==actor.id||signed.organizationId!==plan.organizationId||
         signed.response!=='accept'||signed.content!==response.content) return;
      mail=mail||officeReceiptIndex(g.letters);
      route=route||global._ltPlayerRoute(g);
      var letter=mail.get(response.id);
      if(!letter||route.readable(letter)!=='in'||letter._npcInitiated!==true||
         !['delivered','returned'].includes(letter.status)||letter.npcPlanId!==plan.id||letter.npcMessageId!==response.id||
         letter.fromId!==response.fromId||letter.toId!==actor.id||letter.sentTurn!==response.sentTurn||
         letter.deliveryTurn!==response.deliveredTurn||letter.content!==response.content) return;
      facts.push({plan:plan.id,letter:response.id,action:receipt.actionId,sender:response.fromId,recipient:actor.id,
        sentTurn:response.sentTurn,arrived:response.deliveredTurn});
    },arrivalTurn);
    // A duplicate native letter must not be selected even if the wrong plan happens to have the same name.
    var count=new Map();
    facts.forEach(function(f){count.set(f.letter,(count.get(f.letter)||0)+1);});
    return facts.filter(function(f){return count.get(f.letter)===1;}).sort(function(a,b){return a.letter<b.letter?-1:a.letter>b.letter?1:0;});
  }
  function playerOfficeRequestProgress() { return scanPlayerOfficeRequests(); }
  function playerOfficeRequestCount() { return scanPlayerOfficeRequests().submitted; }
  function playerOfficeLetterReplyable(letter) {
    var g = _gm();
    if (!letter?.npcPlanId || !g) return true;
    if(isNativeOfficeRequestLetter(letter))return false;
    var linked = _arr(g._npcPlans).filter(p => p && p.id===letter.npcPlanId);
    if(linked.some(plan=>requiresNativeOfficePayment(plan,g)&&
       (letter.npcMessageId===plan.messages?.[2]?.id||letter.npcMessageId===plan.messages?.[3]?.id)))return false;
    var p = linked.find(plan => plan.actorId===g.playerCharacterId && sourcedOfficeDuty(plan.task));
    if (!p) return true; // Leave other correspondence and other roles alone.
    if (linked.length!==1 || TM.Referee?.Rehearsal?.partition?.()) return false;
    // The requester may still answer a current conditional/partial proposal.
    // It is not interchangeable with an older proposal or a paid delivery.
    if (p.status==='awaiting_agreement') {
      var actor=exactPlayer(g), known=actor && p.knowledge?.[actor.id];
      var m=officeReceiptIndex(p.messages).get(letter.npcMessageId);
      return !!(actor && p.nextActorId===actor.id && p.nextTurn<=g.turn &&
        known?.stage===p.status && known.lastMessageId===letter.id && m?.id===letter.id &&
        m.kind==='response' && /^(conditions|partial)$/.test(m.data?.response) &&
        m.status==='delivered' && m.toId===actor.id && letter.toId===actor.id &&
        m.fromId===letter.fromId && m.sourceId===p.id && officeDeliveryWasDue(m) &&
        m.deliveredTurn<=g.turn && letter.sentTurn===m.sentTurn && letter.deliveryTurn===m.deliveredTurn);
    }
    if (p.status!=='awaiting_feedback') return false;
    // Every feedback about a disbursement is tied to the current, received
    // original. Neither a once-valid acceptance nor a previous instalment
    // can acknowledge it, even if an old save revived their display flags.
    var found=null;
    scanPlayerOfficeRequests(function(_actor,_plan,_message,currentLetter){ found=currentLetter; },p,true);
    return found===letter;
  }

  function officeNativeArrivalDay(g,m) {
    var t=TM.SimTime?.read?.(g),day=m?.deliveredDay;
    if(!officeDeliveryWasDue(m)||!Number.isSafeInteger(day)||day<30||!t||t.currentDay<day||
       m.deliveredTurn!==m.deliveryTurn||m.deliveryTurn!==m.sentTurn+1)return null;
    var id='monthly:'+m.sentTurn+':'+day,receipt=t.receipts?.[id];
    return receipt?.id===id&&receipt.fromTurn===m.sentTurn&&receipt.toTurn===m.deliveredTurn&&
      receipt.fromDay===day&&receipt.toDay===day&&receipt.days===30?day:null;
  }
  function originalOfficeIntake() {
    var g=_gm(),actor=exactPlayer(g),R=TM.Referee,local=TM.NPC.LocalAI,st=g?._npcActionState,time=TM.SimTime?.read?.(g);
    if(!actor||!time||!g.clock?.enabled||g._tmTurnTiming==='traditional'||g.busy||g._endTurnBusy||g._clockMonthlyBusy||
       g._endTurnCommitPending||g._loadHydrationPending||global._tmActiveLoadTransaction||global._tmWorldRollbackActive||
       TM.RefereeRehearsalStorage?.name||R?.Rehearsal?.partition?.()||TM.Endturn?.SaveReconcile?.archiveWritesBlocked?.()||
       global.__newui?.game?.perspective?.()?.previewing!==false||st?.version!==2)return null;
    var list=_arr(g._npcPlans),ids=new Map(), sig=TM.PoliticalActions?.signature,offers=[];
    list.forEach(p=>{if(p?.id)ids.set(p.id,(ids.get(p.id)||0)+1);});
    for(var p of list){
      if(p?.version!==2||p.targetId!==actor.id||ids.get(p.id)!==1||p.status!=='awaiting_response'||
         !sourcedOfficeDuty(p.task)||p.nextActorId!==actor.id||p.cancelRequested||p.revision!==1||
         p.termsVersion!==1||p.messages?.length!==1||!Array.isArray(p.steps)||p.steps.length)continue;
      var source=findChar({id:p.actorId},g),first=source&&alive(source)&&originalOfficeRequestWitness(g,p,source,st,false);
      var m=first?.m,day=m&&officeNativeArrivalDay(g,m),known=p.knowledge?.[actor.id];
      if(day==null||p.nextTurn!==m.deliveredTurn||m.deliveredTurn>g.turn||m.toId!==actor.id||m.status!=='delivered'||
         known?.stage!==p.status||known.lastMessageId!==m.id||!sig||sig(p.task)!==sig(first.signed.task)||
         typeof first.signed.intent!=='string'||p.intent!==first.signed.intent||m.content!==p.intent||
         _arr(g._npcPlans).some(row=>row!==p&&_arr(row?.messages).some(another=>another?.id===m.id)))continue;
      var scope=local?.takeOriginalOfficeIntake?.(g,source,p,first.actionId,actor);
      if(!scope)continue;
      var proof=JSON.stringify([m,p.intent,p.revision,p.termsVersion,scope.proof,time.currentDay,actor.name,source.name]);
      offers.push({g,actor,source,p,m,day,scope,proof});
      if(offers.length>1)return null;
    }
    return offers[0]||null;
  }
  var officeIntakeTickets=new WeakMap();
  function offerOriginalOfficeAcceptance() {
    var q=originalOfficeIntake();
    if(!q)return null;
    var token=Object.freeze({});
    officeIntakeTickets.set(token,{q,lease:capture()});
    return {token,purpose:q.p.intent,day:q.day,requester:q.source.name,position:q.scope.assignment.pos.name,
      amount:q.p.task.amounts.money};
  }
  function confirmOriginalOfficeAcceptance(token) {
    var entry=officeIntakeTickets.get(token);officeIntakeTickets.delete(token);
    if(!entry||!current(entry.lease))return null;
    var old=entry.q,q=originalOfficeIntake();
    if(!q||q.proof!==old.proof||q.p!==old.p||q.m!==old.m||q.actor!==old.actor||q.source!==old.source||
       q.scope.source!==old.scope.source||q.scope.assignment.holder!==old.scope.assignment.holder||
       q.scope.rows.some((x,i)=>x!==old.scope.rows[i]))return null;
    var {actor,p}=q,a=q.scope.assignment,writer=global.NpcBehaviorRegistry?._behaviors?.office_duty;
    if(typeof writer!=='function')return null;
    var d={actionId:'newui-office-accept:'+q.m.id,behaviorType:'office_duty',actorId:actor.id,targetId:q.source.id,
      planId:p.id,phase:'respond',response:'accept',content:'已受理这份原请示，仍按原账另核；并未拨付。',
      organizationId:p.organizationId,actingPositionId:a.positionId,appointmentId:a.appointmentId,
      expectedRevision:p.revision,termsVersion:p.termsVersion,decisionBasis:q.scope.decisionBasis};
    var ctx={_npcLease:entry.lease},origin={};
    humanContexts.add(ctx);officeIntakeContexts.set(ctx,origin);officeIntakeInputs.add(d);
    try{
      var r=execute(actor,d,ctx,function(who,to,input,context){
        var fresh=originalOfficeIntake();
        if(!fresh||fresh.p!==p||fresh.proof!==q.proof)return result('blocked','original_office_request_changed');
        var before=JSON.stringify(q.scope.source),payments=_arr(q.g._publicTreasuryTransfers).length;
        var out=writer(who,to,input,context),m=p.messages[1],ref=out?.operationRefs?.[0];
        if(out?.outcome!=='submitted')return out;
        if(p.messages.length!==2||p.messages[0]!==q.m||ref?.id!==m?.id||ref.planId!==p.id||
           !m||m.kind!=='response'||m.status!=='in_transit'||m.fromId!==actor.id||m.toId!==q.source.id||
           m.data?.response!=='accept'||m.data.revision!==1||m.data.termsVersion!==1||m.data.revisedTask||
           m.sentTurn!==q.g.turn||m.deliveryTurn!==m.sentTurn+1||m.data.dueTurn!==m.deliveryTurn||
           !Number.isSafeInteger(m.data.workTurns)||m.data.workTurns<1||m.data.workTurns>3||
           p.performerPositionId!==a.positionId||p.performerAppointmentId!==a.appointmentId||
           before!==JSON.stringify(q.scope.source)||_arr(q.g._publicTreasuryTransfers).length!==payments)
          return result('blocked','original_office_acceptance_not_verified');
        origin.witness=Object.freeze({schema:1,request:q.m.id,reply:m.id,turn:m.sentTurn,due:m.deliveryTurn,
          workTurns:m.data.workTurns,pair:q.scope.pair,appointment:q.scope.appointment});
        return {...out,planId:p.id};
      });
      return r?.outcome==='submitted'&&!r.duplicate?'sent':null;
    }finally{humanContexts.delete(ctx);officeIntakeContexts.delete(ctx);officeIntakeInputs.delete(d);}
  }

  var officeAcknowledgements = new WeakMap();
  var officeReceivedText='已收到本次实付回执；不作足额或满意确认。';
  function nativeOfficeAcknowledgement(g,actor,p,m,letter) {
    var sig=TM.PoliticalActions?.signature,st=g._npcActionState;
    if(!sig||!actor||exactPlayer(g)!==actor||g._clockMonthlyBusy||g._loadHydrationPending||
       !g.clock?.enabled||g._tmTurnTiming==='traditional'||
       global._tmActiveLoadTransaction||global._tmWorldRollbackActive||TM.RefereeRehearsalStorage?.name||
       TM.Endturn?.SaveReconcile?.archiveWritesBlocked?.()||global.__newui?.game?.perspective?.()?.previewing!==false||
       p.messages?.length!==3||p.messages[2]!==m||p.nextTurn!==m.deliveredTurn||
       officeNativeArrivalDay(g,m)==null||letter.deliveryDay!==m.deliveredDay||letter.content!==m.content||
       _arr(g._npcPlans).some(x=>x!==p&&_arr(x?.messages).some(y=>y?.id===m.id))||
       !TM.NPC.LocalAI?.mayFileOriginalOfficePayment?.(g,actor,p.task))return null;
    var proof=originalOfficePaymentWitness(g,p,actor,m,st,officeReceiptIndex(g._publicTreasuryTransfers));
    return proof&&{m,proof,shown:sig([m,letter.content,proof,g.turn,TM.SimTime.now(g)])};
  }
  function confirmNativeOfficeAcknowledgement(next,lease) {
    var {actor,plan:p,letter,native:q}=next,g=_gm(),writer=global.NpcBehaviorRegistry?._behaviors?.office_duty;
    if(typeof writer!=='function')return null;
    var d={actionId:'newui-office-ack:'+q.m.id,behaviorType:'office_duty',phase:'feedback',actorId:actor.id,
      targetId:p.targetId,planId:p.id,organizationId:p.organizationId,expectedRevision:p.revision,
      termsVersion:p.termsVersion,response:'ack',content:officeReceivedText};
    var ctx={_npcLease:lease},origin={};
    humanContexts.add(ctx);officeCloseContexts.set(ctx,origin);officeCloseInputs.add(d);
    try{
      var r=execute(actor,d,ctx,function(who,to,input,context){
        var check=nativeOfficeAcknowledgement(g,actor,p,q.m,letter);
        if(!check||check.shown!==q.shown||check.proof!==q.proof)return result('blocked','原实付回执条件已变。');
        var ledger=JSON.stringify(g._publicTreasuryTransfers),out=writer(who,to,input,context),m=p.messages[3];
        if(out?.outcome!=='completed'||out.operationRefs?.length!==1||out.operationRefs[0].kind!=='npc_message'||
           out.operationRefs[0].id!==m?.id||out.operationRefs[0].planId!==p.id||m.kind!=='feedback'||
           m.content!==officeReceivedText||m.status!=='in_transit'||m.fromId!==actor.id||m.toId!==p.targetId||
           m.sentTurn!==g.turn||m.deliveryTurn!==g.turn+1||p.status!=='in_transit'||p.messages.length!==4||
           p.messages[2]!==q.m||ledger!==JSON.stringify(g._publicTreasuryTransfers)||
           !TM.NPC.LocalAI.mayFileOriginalOfficePayment(g,actor,p.task)||
           exactPlayer(g)!==actor||_oneOfficeMail(g,q.m.id)!==letter||letter._playerReplied||
           p.knowledge?.[actor.id]?.stage!=='feedback_sent'||p.knowledge[actor.id].lastMessageId!==m.id)
          return result('blocked','收悉原回执未能同号登记。');
        letter._playerReplied=true;
        origin.witness={schema:1,received:q.m.id,payment:q.proof.payment,reply:m.id,turn:g.turn,due:m.deliveryTurn};
        return {...out,planId:p.id};
      });
      return r?.outcome==='completed'&&!r.duplicate?'sent':null;
    }finally{humanContexts.delete(ctx);officeCloseContexts.delete(ctx);officeCloseInputs.delete(d);}
  }
  function acknowledgeableOfficeReceipt() {
    if (TM.Referee?.Rehearsal?.partition?.()) return null;
    var choice = null;
    var report = scanPlayerOfficeRequests(function(actor,plan,messageId,letter){
      var native=requiresNativeOfficePayment(plan)?nativeOfficeAcknowledgement(_gm(),actor,plan,plan.messages[2],letter):null;
      if(!requiresNativeOfficePayment(plan)||native)
        choice = { actor:actor, plan:plan, messageId:messageId, letter:letter, revision:plan.revision, termsVersion:plan.termsVersion,native };
    });
    return report.canAcknowledge === 1 ? choice : null;
  }
  function offerOfficeReceiptAcknowledgement() {
    var choice = acknowledgeableOfficeReceipt();
    if (!choice) return null;
    var token = Object.freeze({});
    officeAcknowledgements.set(token,{ choice:choice, lease:capture() });
    return token;
  }
  function acknowledgeOfficeReceipt(token) {
    var entry = officeAcknowledgements.get(token);
    officeAcknowledgements.delete(token);
    if (!entry || !current(entry.lease)) return null;
    var next = acknowledgeableOfficeReceipt(), old = entry.choice;
    if (!next || next.actor !== old.actor || next.plan !== old.plan || next.messageId !== old.messageId ||
        next.letter !== old.letter || next.revision !== old.revision || next.termsVersion !== old.termsVersion) return null;
    if(old.native||next.native)return old.native?.shown===next.native?.shown&&old.native.proof===next.native.proof?
      confirmNativeOfficeAcknowledgement(next,entry.lease):null;
    var sent = respondToPlan(next.plan.id,'ack',officeReceivedText,
      { expectedRevision:next.revision, termsVersion:next.termsVersion },function(answer){
        // The same original Hongyan row must agree with the canonical reply;
        // write its existing flag inside the original atomic response.
        if (answer?.outcome==='completed') next.letter._playerReplied=true;
      });
    return sent?.outcome === 'completed' ? 'sent' : null;
  }

  function verifyEvidence(ref,d,actor,g,before) {
    if(!ref||!ref.kind)return false;
    if(ref.kind==='office_tenure'||ref.kind==='office_delegated_document')return !!(TM.OfficeTenure&&TM.OfficeTenure.verifyEvidence&&TM.OfficeTenure.verifyEvidence(ref,d,actor,g,before));
    if(ref.kind==='daily_step'||ref.kind==='meeting_step')return !!(TM.NPC.DailyActivities&&TM.NPC.DailyActivities.verifyEvidence(ref,d,actor,g,before));
    if(['march','command','army_operation'].indexOf(ref.kind)>=0)return !!(TM.PoliticalActions&&TM.PoliticalActions.verifyEvidence(ref,d,g,before));
    if(ref.kind==='diplomacy_step'||ref.kind==='treaty'||ref.kind==='treaty_termination')return !!(TM.FactionDiplomacy&&TM.FactionDiplomacy.verifyEvidence(ref,d,g,before));
    if(ref.kind==='political_review')return !!(TM.PoliticalActions&&TM.PoliticalActions.verifyReview(ref,d,g,before));
    if(ref.kind==='referee_custody')return !!TM.Referee?.Custody?.verifyEvidence(ref,d,actor,g,before);
    if(ref.kind==='plan')return ensurePlans(g).some(function(p){return p.id===ref.id;});
    if(ref.kind==='npc_message')return ensurePlans(g).some(function(p){return _arr(p.messages).some(function(m){return m.id===ref.id;});});
    if(ref.kind==='memorial')return _arr(g.memorials).some(function(m){return m.id===ref.id&&m._actionId===d.actionId;});
    if(ref.kind==='letter_queue')return _arr(g._pendingNpcLetters).some(function(m){return m.id===ref.id&&m._actionId===d.actionId;});
    if(ref.kind==='audience')return _arr(g._pendingAudiences).some(function(m){return m._actionId===ref.id;});
    if(ref.kind==='public_transfer') {
      var transfer=_arr(g._publicTreasuryTransfers).find(function(t){return t.id===ref.id;});
      var task=d.planId&&planById(d.planId,g),spec=d.executionSpec||task&&task.remainingTask||task&&task.task||d,service=TM.PublicTreasury;
      if(!transfer||!transfer.result||!transfer.result.ok||!service||ref.id!==d.actionId+':'+d.phase||_arr(before._publicTreasuryTransfers).some(function(t){return t.id===ref.id;}))return false;
      if ((d.dutyRequest === true || spec.dutyRequest === true || spec.requestKind === 'sourced-duty') && (!transfer.dutyEvidence || !transfer.dutyEvidence.matterRef || !Array.isArray(transfer.dutyEvidence.materialRefs) || !transfer.dutyEvidence.materialRefs.length || transfer.dutyEvidence.actorId !== actor.id)) return false;
      if (d.executionSpec && transfer.dutyEvidence && transfer.dutyEvidence.executionSpec) {
        var boundReceiptSpec=transfer.dutyEvidence.executionSpec;
        if (String(boundReceiptSpec.fromAccount||'')!==String(d.executionSpec.fromAccount||'') || String(boundReceiptSpec.toAccount||'')!==String(d.executionSpec.toAccount||'')) return false;
        var boundAmounts=d.executionSpec.amounts||{}, receiptAmounts=boundReceiptSpec.amounts||{}, amountKeys=Object.keys(boundAmounts).concat(Object.keys(receiptAmounts)).filter(function(k,i,a){return a.indexOf(k)===i;});
        if (amountKeys.some(function(k){return Number(boundAmounts[k]||0)!==Number(receiptAmounts[k]||0);})) return false;
      }
      var from=service.getAccountView({game:g,ref:spec.fromAccount}),to=service.getAccountView({game:g,ref:spec.toAccount}),oldFrom=service.getAccountView({game:before,ref:spec.fromAccount}),oldTo=service.getAccountView({game:before,ref:spec.toAccount});
      return from.exists&&to.exists&&oldFrom.exists&&oldTo.exists&&Object.keys(spec.amounts||{}).some(function(k){return spec.amounts[k]>0;})&&['money','grain','cloth'].every(function(k){
        var amount=Number(spec.amounts&&spec.amounts[k]||0),r=transfer.result,paid=Number(r.paid&&r.paid[k]||0),expected=(d.dutyRequest||spec.dutyRequest===true)?paid:amount;
        if ((d.dutyRequest||spec.dutyRequest===true||spec.requestKind==='sourced-duty') && paid>amount) return false;
        return paid===expected&&_arr(r.debits).filter(function(x){return x.accountId===from.id&&x.resource===k;}).reduce(function(n,x){return n+x.amount;},0)===expected&&
          _arr(r.credits).filter(function(x){return x.accountId===to.id&&x.resource===k;}).reduce(function(n,x){return n+x.amount;},0)===expected&&
          (!expected||Math.abs(oldFrom.resources[k].stock-from.resources[k].stock-expected)<0.00001&&Math.abs(to.resources[k].stock-oldTo.resources[k].stock-expected)<0.00001);
      });
    }
    if(ref.kind==='private_transfer') {
      var from=findChar({id:ref.fromId},g),to=findChar({id:ref.toId},g),oldFrom=findChar({id:ref.fromId},before),oldTo=findChar({id:ref.toId},before);
      return ref.fromId===actor.id&&ref.id===d.actionId&&ref.amount>0&&from&&to&&oldFrom&&oldTo&&
        oldFrom.resources.privateWealth.money-from.resources.privateWealth.money===ref.amount&&to.resources.privateWealth.money-oldTo.resources.privateWealth.money===ref.amount;
    }
    if(ref.kind==='office') {
      var hs=TM.OfficeHolderState,scope={organizationId:ref.organizationId||d.organizationId,positionId:ref.positionId};
      var seat=hs&&hs.position(g,scope),oldSeat=hs&&hs.position(before,scope),who=findChar({id:ref.characterId},g),oldWho=findChar({id:ref.characterId},before);
      if(!seat||!oldSeat||!who||!oldWho||ref.actionId!==d.actionId||String(ref.positionId)!==String(d.positionId))return false;
      var seated=hs.read(g,seat.pos).characters.some(function(h){return h.char===who;}),wasSeated=hs.read(before,oldSeat.pos).characters.some(function(h){return h.char===oldWho;});
      return d.behaviorType==='dismiss'?wasSeated&&!seated:!wasSeated&&seated;
    }
    if(ref.kind==='army_training')return _arr(g.armies).some(function(a){return (a.id||a.name)===ref.id&&a._npcTrainingTurn===ref.turn;});
    if(ref.kind==='war')return !_arr(before.activeWars).some(function(w){return w.id===ref.id;})&&_arr(g.activeWars).some(function(w){return w.id===ref.id&&w.sourceActionId===d.actionId&&w.decisionActorId===actor.id&&(!d.organizationId||w.attackerId===d.organizationId)&&w.defenderId===(d.targetOrganizationId||d.targetId);});
    if(ref.kind==='reform')return _arr(g._pendingReforms).some(function(r){return r._key===ref.id;});
    return false;
  }


  function alive(ch) { return !!ch && ch.alive !== false && ch.dead !== true; }
  function planById(id, g) { return ensurePlans(g).find(function(p) { return p && p.id === id && p.version === 2; }) || null; }
  function clone(v) { return v == null ? v : JSON.parse(JSON.stringify(v)); }
  function message(plan, from, to, kind, content, data) {
    var id = 'npcmsg:' + (++state(_gm()).sequence);
    var m = { id:id, fromId:_str(from.id), toId:_str(to.id), kind:kind, content:_str(content), data:clone(data || {}),
      sentTurn:_turn(_gm()), deliveryTurn:_turn(_gm())+1, status:'in_transit', sourceId:plan.id };
    plan.messages.push(m);
    plan.status='in_transit'; plan.nextActorId=''; plan.nextTurn=m.deliveryTurn;
    return m;
  }
  function rememberPlan(ch, other, plan, m, text, factStatus) {
    if (!ch || !global.NpcMemorySystem) return;
    global.NpcMemorySystem.remember(ch.name,text,'平',5,other && other.name || '',{
      _noMirror:true,relationshipHandled:true,characterId:ch.id,sourceId:m.id,taskId:plan.id,source:'witnessed',factStatus:factStatus||'personal_experience',
      sourceRefs:[{kind:'npc_message',id:m.id,planId:plan.id}],participants:[ch.name,other && other.name || '']
    });
  }
  function revisionMatches(p, d) {
    return d.expectedRevision == null || Number(d.expectedRevision) === Number(p && p.revision || 1);
  }
  function social(npc,d) {
    var g=_gm(), p=d.planId ? planById(d.planId,g) : null, who, legacy=null;
    if(d.activityKind||p&&p.localActivity)return TM.NPC.DailyActivities?TM.NPC.DailyActivities.commit(npc,null,d):result('blocked','local_activity_domain_unavailable');
    if(d.planId && !p) {
      legacy=ensurePlans(g).find(function(x){return x.id===d.planId&&x.version!==2;});
      var legacyActor=legacy&&findChar({id:legacy.actorId,name:legacy.actor},g);
      if(!legacy||legacyActor!==npc||d.phase!=='replan')return result('blocked','legacy_plan_requires_owner_replanning');
      d=Object.assign({},d,{planId:null,targetId:d.targetId||legacy.targetId,target:d.target||legacy.target,intent:d.intent||legacy.intent});
    }
    if (d.planId && !p) return result('blocked','unknown_plan');
    if (!p) {
      who=findChar({id:d.targetId,name:d.target},g);
      if (!alive(who) || who===npc) return result('blocked','specific_living_recipient_required');
      if (!d.intent && !d.content) return result('blocked','concrete_request_required');
      p={version:2,id:legacy?legacy.id:'plan:'+d.actionId,actorId:_str(npc.id),actor:npc.name,targetId:_str(who.id),target:who.name,
        type:d.behaviorType,intent:_str(d.intent || d.content),createdTurn:_turn(g),updatedTurn:_turn(g),progress:0,
        task:clone(d.task || {kind:'document'}),messages:[],steps:[],knowledge:{},status:'in_transit',revision:1,termsVersion:1,
        organizationId:_str(d.organizationId || d.task && d.task.organizationId), actingPositionId:_str(d.actingPositionId || d.task && d.task.requesterPositionId),
        appointmentId:_str(d.appointmentId || d.task && d.task.requesterAppointmentId), requesterPositionId:_str(d.actingPositionId || d.task && d.task.requesterPositionId),
        requesterAppointmentId:_str(d.appointmentId || d.task && d.task.requesterAppointmentId)};
      // An unsupported task remains a negotiation; it cannot produce money or state by naming an effect.
      if (!/^(document|public_transfer|notice)$/.test(p.task.kind)) return result('blocked','unsupported_concrete_task');
      var requestData={task:p.task,basis:clone(p.task.basis||p.task.requestBasis||null),revision:p.revision,termsVersion:p.termsVersion,requestKind:p.task.requestKind||''};
      // Producers may mark a concrete, important source at creation time.
      // The flag travels with the message and only becomes planning evidence
      // after the normal delivery path records it as delivered.
      ['planningRequired','important','replanRequired','goalRevision','importance','officeChange','officeFingerprint','sourceVersion'].forEach(function(k){if(d[k]!=null)requestData[k]=clone(d[k]);});
      var request=message(p,npc,who,'request',d.content||d.intent,requestData);
      p.knowledge[p.actorId]={stage:'awaiting_delivery',lastMessageId:request.id};
      if(legacy){p.legacyEvidence={status:legacy.status,progress:legacy.progress,intent:legacy.intent};ensurePlans(g)[ensurePlans(g).indexOf(legacy)]=p;}
      else ensurePlans(g).push(p);
      rememberPlan(npc,who,p,request,'已向'+who.name+'提出：'+p.intent);
      return result('submitted','请求已寄出，尚未同意',[{kind:'npc_message',id:request.id,planId:p.id}],{planId:p.id});
    }
    var initiator=findChar({id:p.actorId},g), recipient=findChar({id:p.targetId},g), id=_str(npc.id);
    if (id!==p.actorId && id!==p.targetId) return result('blocked','not_a_participant');
    if (!alive(initiator) || !alive(recipient)) return result('blocked','participant_unavailable');
    if (/^(done|rejected|cancelled|failed)$/.test(p.status)) return result('noop','plan_terminal');
    who=id===p.actorId ? recipient : initiator;
    if(/^(handoff|cancel)$/.test(d.phase)&&requiresNativeOfficePayment(p,g)&&p.messages?.[2]?.kind==='delivery')
      return result('blocked','原款已实付，只能按原回执收悉。');
    if(d.phase==='handoff' && p.task.kind==='public_transfer' && p.performerPositionId) {
      var handoffSeat=d.handoffPositionId&&global._npcPosition(d.handoffPositionId,{organizationId:p.organizationId}) || global._npcPosition(p.performerPositionId,{organizationId:p.organizationId}),successor=d.successorId&&findChar({id:d.successorId},g) || handoffSeat&&TM.OfficeHolderState.read(g,handoffSeat.pos).primary;
      if(!successor||successor===recipient||!alive(successor))return result('blocked','current_successor_required');
      var handover=message(p,npc,successor,'request','任职交接待续办：'+p.intent,{task:p.task,fromPlanId:p.id,positionId:d.handoffPositionId||p.performerPositionId,appointmentId:d.handoffAppointmentId||''});
      p.previousParticipants=_arr(p.previousParticipants).concat([p.targetId]);
      p.knowledge[p.targetId]={stage:'handed_over',lastMessageId:handover.id};
      p.targetId=_str(successor.id);p.target=successor.name;p.performerPositionId=_str(d.handoffPositionId||p.performerPositionId);p.performerAppointmentId=_str(d.handoffAppointmentId||'');p.cancelRequested=false;p.revision=Number(p.revision||1)+1;
      return result('submitted','职责交接已提出，新任尚未承诺',[{kind:'npc_message',id:handover.id,planId:p.id}]);
    }
    if (d.phase==='cancel') {
      var cancelled=message(p,npc,who,'cancel',d.content||'取消此项请求',{});
      p.knowledge[id]={stage:'cancelled',lastMessageId:cancelled.id};
      p.cancelRequested=true;
      return result('submitted','取消通知待送达',[{kind:'npc_message',id:cancelled.id,planId:p.id}]);
    }
    if (p.cancelRequested) return result('blocked','cancellation_pending');
    if (p.nextActorId!==id || p.nextTurn>_turn(g)) return result('waiting','尚未收到下一步所需信息',[{kind:'plan',id:p.id}]);
    if (d.phase==='respond' && /^(awaiting_response|needs_replan|deferred)$/.test(p.status) && id===p.targetId) {
      if(ownsNativeOfficeRequest(p,g)&&!officeIntakeInputs.has(d))
        return result('blocked','此原请示只可从职官志核对职任、原材料和权限后受理。');
      if (!revisionMatches(p, d)) return result('blocked','plan_revision_mismatch');
      if (!/^(accept|reject|conditions|defer|partial)$/.test(d.response||'')) return result('blocked','explicit_response_required');
      if(d.task&&!/^(document|public_transfer)$/.test(d.task.kind))return result('blocked','unsupported_revised_task');
      var ability=typeof global._npcAbilityProfile==='function'?global._npcAbilityProfile(npc):{};
      var workTurns=Math.max(1,Math.min(3,Math.ceil(60/Math.max(20,((Number(ability.administration)||50)+(Number(ability.intelligence)||50))/2+20))));
      // A response can propose a new amount or material set, but the current
      // agreement remains authoritative until the requester receives and
      // accepts that proposal.  Never mutate p.task merely because a message
      // is in transit.
      var proposedTask = d.task ? Object.assign({}, p.task, clone(d.task)) : null;
      var proposedBasis = (d.sourceRefs || d.basis) ? clone(d.basis || p.task.basis || p.task.requestBasis || {}) : null;
      if (d.sourceRefs) { proposedBasis = proposedBasis || {}; proposedBasis.sourceRefs = clone(d.sourceRefs); }
      if (/^(accept|conditions|partial)$/.test(d.response || '') && d.needsMaterial !== true && p.task && p.task.requestKind === 'sourced-duty' && global.TM && TM.NPC && TM.NPC.LocalAI && typeof TM.NPC.LocalAI.authorizeDutyMatter === 'function') {
        // Conditions are a real decision too: validate the proposed stage
        // before sending it, while the old task remains authoritative until
        // the requester receives and accepts the proposal.
        var matterDecision = TM.NPC.LocalAI.authorizeDutyMatter(proposedTask || p.task, npc);
        if (!matterDecision || matterDecision.ok !== true) return result('blocked', matterDecision && matterDecision.reason || 'duty_decision_unavailable');
      }
      var responseRevision = (proposedTask || proposedBasis) ? Number(p.revision || 1) + 1 : Number(p.revision || 1);
      var response=message(p,npc,who,'response',d.content||d.response,{response:d.response,terms:_str(d.terms||d.content),revisedTask:clone(proposedTask),basis:clone(proposedBasis || p.task.basis || p.task.requestBasis || null),sourceRefs:clone((proposedBasis && proposedBasis.sourceRefs) || p.task.basis&&p.task.basis.sourceRefs || []),revision:responseRevision,termsVersion:(proposedTask || proposedBasis) ? Number(p.termsVersion || 1) + 1 : Number(p.termsVersion || 1),workTurns:workTurns,dueTurn:Number.isFinite(Number(d.dueTurn))?Math.max(_turn(g)+1,Number(d.dueTurn)):_turn(g)+1});
      if(p.task.kind==='public_transfer' && TM.PublicTreasury) {
        var material=TM.PublicTreasury.getCharacterPublicAccounts({game:g,characterId:npc.id});
        response.data.materials={source:'public_treasury',turn:_turn(g),accounts:clone(material.accounts.filter(function(a){return a.id===p.task.fromAccount;}))};
      }
      p.knowledge[id]={stage:'responded',lastMessageId:response.id};
      if (d.response==='accept') { p.performerPositionId=_str(d.actingPositionId);p.performerAppointmentId=_str(d.appointmentId); p.performerOrganizationId=_str(d.organizationId || p.organizationId); p.decision={actorId:npc.id,positionId:p.performerPositionId,appointmentId:p.performerAppointmentId,organizationId:p.performerOrganizationId,response:d.response,revision:responseRevision,turn:_turn(g),basis:clone(d.decisionBasis||null)}; }
      rememberPlan(npc,who,p,response,'已答复'+who.name+'：'+response.content);
      return result('submitted','答复已寄出，对方尚未获知',[{kind:'npc_message',id:response.id,planId:p.id}]);
    }
    if (d.phase==='agree' && p.status==='awaiting_agreement' && id===p.actorId) {
      if (!revisionMatches(p, d)) return result('blocked','plan_revision_mismatch');
      if (!/^(accept|reject)$/.test(d.response||'')) return result('blocked','explicit_agreement_required');
      var acceptedTask = d.task ? Object.assign({}, p.task, clone(d.task)) : (p.proposedTask ? clone(p.proposedTask) : null);
      var acceptedBasis = d.basis ? clone(d.basis) : (p.proposedBasis ? clone(p.proposedBasis) : null);
      if (d.sourceRefs) { acceptedBasis = acceptedBasis || {}; acceptedBasis.sourceRefs = clone(d.sourceRefs); }
      var agreementRevision = (acceptedTask || acceptedBasis) ? Number(p.revision || 1) + 1 : Number(p.revision || 1);
      p.pendingAgreement = (acceptedTask || acceptedBasis) ? { task: clone(acceptedTask), basis: clone(acceptedBasis), revision: agreementRevision } : null;
      var agreement=message(p,npc,who,'agreement',d.content||d.response,{response:d.response,task:clone(acceptedTask),basis:clone(acceptedBasis || p.task.basis||null),sourceRefs:clone(acceptedBasis&&acceptedBasis.sourceRefs||p.task.basis&&p.task.basis.sourceRefs||[]),revision:agreementRevision,termsVersion:(acceptedTask || acceptedBasis) ? Number(p.termsVersion || 1) + 1 : Number(p.termsVersion || 1)});
      p.knowledge[id]={stage:'agreement_sent',lastMessageId:agreement.id};
      return result('submitted','约定变更待对方收悉',[{kind:'npc_message',id:agreement.id,planId:p.id}]);
    }
    if (d.phase==='perform' && /^(ready|needs_replan)$/.test(p.status) && id===p.targetId) {
      if(requiresNativeOfficePayment(p,g)&&!officePaymentInputs.has(d))
        return result('blocked','原日拍公库请示须由本位在职官志核额亲拨。');
      if (!revisionMatches(p, d)) return result('blocked','plan_revision_mismatch');
      var execution, body;
      var executionTask = p.remainingTask || p.task;
      // Freeze the stage before the transfer handler updates remainingTask.
      // This is the same object used by the ledger evidence verifier and by
      // the domain receipt, so partial stages cannot be checked against an
      // earlier or already-mutated task.
      var executionSpec = clone(d.executionSpec || executionTask);
      if (executionTask.kind==='public_transfer') {
        execution=global._npcTransferPublic(npc,{
          actionId:d.actionId,phase:d.phase,actingPositionId:d.actingPositionId||p.performerPositionId,
          appointmentId:d.appointmentId||p.performerAppointmentId,organizationId:p.organizationId||p.performerOrganizationId||p.task.organizationId,
          fromAccount:executionTask.fromAccount,toAccount:executionTask.toAccount,amounts:executionTask.amounts,purpose:executionTask.purpose||p.intent,
          dutyRequest:executionTask.dutyRequest===true || executionTask.requestKind==='sourced-duty',requestKind:executionTask.requestKind||'',dutySource:p.source||'',basis:clone(executionTask.basis||executionTask.requestBasis||null),sourceRefs:clone(executionTask.basis&&executionTask.basis.sourceRefs||[]),allowPartial:d.allowPartial===true || executionTask.allowPartial===true,
          planId:p.id,expectedRevision:p.revision,executionSpec:clone(executionSpec)
        });
        if (!/^(completed|partial)$/.test(execution.outcome)) {
          p.status='needs_replan';p.nextTurn=_turn(g)+1;p.blockedReason=execution.reason;
          p.nextActorId=p.targetId;
          return result('waiting',execution.reason,[{kind:'plan',id:p.id}],{planId:p.id});
        }
        body='已核验公库转移：'+JSON.stringify(execution.transfer.paid);
      } else {
        body=_str(d.content);
        if (!body) return result('blocked','document_content_required');
        execution=result('submitted','文书已形成',[]);
      }
      var document=message(p,npc,who,'delivery',body,{operationRefs:execution.operationRefs});
      var paid=execution.transfer&&execution.transfer.paid||{}, requested=executionTask.amounts||{};
      p.originalTask=p.originalTask||clone(p.task);
      var totals={}; Object.keys(p.originalTask.amounts||requested).forEach(function(k){ totals[k]=0; });
      _arr(p.steps).forEach(function(step){ Object.keys(totals).forEach(function(k){ totals[k]+=Number(step.paid&&step.paid[k]||0); }); });
      Object.keys(totals).forEach(function(k){ totals[k]+=Number(paid[k]||0); });
      var baseAmounts=p.originalTask.amounts||requested, partial=Object.keys(baseAmounts).some(function(k){return totals[k]<Number(baseAmounts[k]||0);});
      p.partial=partial;
      if(partial){p.remainingTask=clone(executionTask);p.remainingTask.amounts=Object.assign({},baseAmounts);Object.keys(p.remainingTask.amounts).forEach(function(k){p.remainingTask.amounts[k]=Math.max(0,Number(baseAmounts[k]||0)-totals[k]);});}
      else { p.remainingTask=null; }
      p.steps.push({id:d.actionId,turn:_turn(g),kind:executionTask.kind,paid:clone(paid),requestedTask:clone(executionTask),evidence:clone(execution.dutyEvidence||null),operationRefs:execution.operationRefs.concat([{kind:'npc_message',id:document.id}])});
      p.progress=p.steps.length;
      p.knowledge[id]={stage:'delivery_sent',lastMessageId:document.id};
      rememberPlan(npc,who,p,document,'已向'+who.name+'交付文书：'+body);
      return result(executionTask.kind==='public_transfer'?(partial?'partial':'completed'):'submitted',execution.reason,p.steps[p.steps.length-1].operationRefs,{planId:p.id,dutyEvidence:execution.dutyEvidence||null,executionSpec:clone(executionSpec)});
    }
    if (d.phase==='feedback' && p.status==='awaiting_feedback' && id===p.actorId) {
      if (!revisionMatches(p, d)) return result('blocked','plan_revision_mismatch');
      var native=requiresNativeOfficePayment(p,g);
      if(native&&!officeCloseInputs.has(d))return result('blocked','请本人从职官志确认收到原实付回执。');
      var feedback=message(p,npc,who,'feedback',d.content||'已收到交付',{});
      if (global.OpinionSystem && /^(satisfied|unsatisfied)$/.test(d.evaluation||'')) global.OpinionSystem.addEventOpinion(npc,who,d.evaluation==='satisfied'?2:-2,feedback.content,{sourceId:feedback.id});
      p.knowledge[id]={stage:native?'feedback_sent':'done',lastMessageId:feedback.id};
      return result('completed','收件方已反馈，反馈尚在传递',[{kind:'npc_message',id:feedback.id,planId:p.id}]);
    }
    return result('blocked','phase_not_available');
  }
  function deliver(p,m,g,nativeReturnDay) {
    if (p && p.type === 'office_leave' && TM.OfficeTenure && TM.OfficeTenure.onMessageDelivered) {
      return TM.OfficeTenure.onMessageDelivered(p,m,g);
    }
    var from=findChar({id:m.fromId},g),to=findChar({id:m.toId},g);
    if (!alive(to)) { m.status='undeliverable';p.status='waiting_contact';p.nextActorId='';return; }
    if (to._missing || to.missing) { p.status='in_transit';p.nextTurn=_turn(g)+1;return; }
    m.status='delivered';m.deliveredTurn=_turn(g);p.updatedTurn=_turn(g);
    // A private sourced-duty matter becomes visible to the receiving
    // participant only when its request message is actually delivered.  The
    // matter remains private to its recorded participants; organization
    // membership alone is not disclosure.
    if (m.kind === 'request' && p.task && p.task.requestKind === 'sourced-duty' && TM.NPC && TM.NPC.LocalAI) {
      var dutyBasis = p.task.basis || p.task.requestBasis || {}, dutyRef = dutyBasis.matterRef, dutyRows = _arr(g._npcDutyMatters);
      var dutyRow = dutyRows.find(function (row) { return row && dutyRef && String(row.id) === String(dutyRef.id); });
      if (dutyRow) {
        if (!Array.isArray(dutyRow.knownTo)) dutyRow.knownTo = [];
        if (dutyRow.knownTo.indexOf(to.id) < 0) dutyRow.knownTo.push(to.id);
        dutyRow.lastDeliveredMessageId = m.id;
      }
    }
    p.nextTurn=_turn(g);p.nextActorId=_str(to.id);
    if(m.kind==='request') {p.status=p.task.kind==='notice'?'done':'awaiting_response';if(p.status==='done')p.nextActorId='';}
    if(m.kind==='response') {
      if(m.data.response==='reject') {p.status='rejected';p.nextActorId='';}
      else if(m.data.response==='defer') {p.status='deferred';p.nextActorId=p.targetId;p.nextTurn=Math.max(_turn(g)+1,m.data.dueTurn||_turn(g)+1);p.deferredReason=m.content;p.wakeup={actorId:p.targetId,reason:m.content,afterTurn:p.nextTurn};}
      else if(m.data.response==='accept') {p.status='ready';p.nextActorId=p.targetId;p.nextTurn=Math.max(_turn(g)+(m.data.workTurns||1),m.data.dueTurn);}
      else {p.status='awaiting_agreement';p.terms=m.data.terms;p.agreedDueTurn=m.data.dueTurn;p.proposedTask=m.data.revisedTask?clone(m.data.revisedTask):null;p.proposedBasis=m.data.basis?clone(m.data.basis):null;p.requiresRevisedTask=p.task.kind==='public_transfer'&&/^(conditions|partial)$/.test(m.data.response)&&!m.data.revisedTask;p.revision=Number(m.data.revision||p.revision||1);p.termsVersion=Number(m.data.termsVersion||p.termsVersion||1);}
    }
    if(m.kind==='agreement') {
      p.status=m.data.response==='accept'?(p.requiresRevisedTask?'needs_replan':'ready'):'rejected';p.nextActorId=m.data.response==='accept'?p.targetId:'';
      if(m.data.response==='accept'&&m.data.task){
        if (m.data.task.preserveOriginal && !p.originalTask) p.originalTask=clone(p.task);
        p.task=clone(m.data.task);
      }
      if(m.data.response==='accept'&&m.data.basis){p.task.basis=clone(m.data.basis);}
      if(m.data.response==='accept'&&m.data.sourceRefs){p.task.basis=p.task.basis||{};p.task.basis.sourceRefs=clone(m.data.sourceRefs);}
      if(m.data.response==='accept'){p.proposedTask=null;p.proposedBasis=null;p.pendingAgreement=null;}
      p.revision=Number(m.data.revision||p.revision||1);p.termsVersion=Number(m.data.termsVersion||p.termsVersion||1);
      p.nextTurn=Math.max(_turn(g),p.agreedDueTurn||0);
    }
    if(m.kind==='delivery') p.status='awaiting_feedback';
    if(m.kind==='feedback') {
      if (p.partial && p.remainingTask) { p.status='needs_replan'; p.nextActorId=p.targetId; p.nextTurn=_turn(g)+1; p.wakeup={actorId:p.targetId,reason:'partial_payment_remaining',afterTurn:p.nextTurn}; }
      else { p.status='done'; p.nextActorId=''; }
    }
    if(m.kind==='cancel') {p.status='cancelled';p.nextActorId='';}
    p.knowledge[m.toId]={stage:p.status,lastMessageId:m.id};
    var playerNext=findChar({id:p.nextActorId},g);
    if(playerNext&&playerNext.isPlayer) {
      var oneOriginal = playerNext.id===p.actorId && sourcedOfficeDuty(p.task);
      _arr(g.letters).forEach(function(l){
        if (l.npcPlanId!==p.id || oneOriginal && (l.id!==m.id || l.npcMessageId!==m.id)) return;
        l._playerReplied=false;l._npcPlanPhase=p.status;
      });
    }
    rememberPlan(to,from,p,m,'收到'+(from&&from.name||'来人')+'文书：'+m.content,m.kind==='delivery'?'personal_experience':'received_claim');
    // The existing letter UI is a view of the canonical plan/message, never a second executable request.
    // A proven native return is filed once for its named addressee, including
    // while that role is not being controlled. The normal inbox filters IDs.
    if(to.isPlayer||nativeReturnDay!==undefined) {
      if(!Array.isArray(g.letters))g.letters=[];
      if(!g.letters.some(function(l){return l.id===m.id;}))g.letters.push({id:m.id,from:from&&from.name||'',fromId:m.fromId,to:to.name,toId:to.id,
        content:m.content,subjectLine:p.intent,letterType:'personal',sentTurn:m.sentTurn,deliveryTurn:m.deliveredTurn,status:'delivered',
        ...(nativeReturnDay===undefined?{}:{deliveryDay:nativeReturnDay,_deliveryDay:nativeReturnDay}),
        _npcInitiated:true,_playerRead:false,_replyExpected:/^(request|response|delivery)$/.test(m.kind),npcPlanId:p.id,npcMessageId:m.id});
    }
    // Knowledge is established at the canonical delivery boundary.  The
    // planning layer may record that this NPC now knows an important source,
    // but it must never infer knowledge from an undelivered message.
    if (typeof global._npcPlanningObserveDeliveredMessage === 'function') {
      try { global._npcPlanningObserveDeliveredMessage(p, m, g); } catch (_) {}
    }
  }
  function officeAcceptanceWitness(g,p,first,reply,st) {
    var id='newui-office-accept:'+first?.m?.id,key=JSON.stringify([id,'respond']);
    if(!first||!reply||!st?.receipts||!Object.hasOwn(st.receipts,key))return null;
    var row=st.receipts[key],r=row?.result,mark=row?.officeAcceptanceOriginal,refs=_arr(r?.operationRefs),ref=refs[0];
    var signed;try{signed=JSON.parse(row.signature);}catch(_){return null;}
    var terms=reply.data,d=p.decision,sig=TM.PoliticalActions?.signature;
    if(row.playerOfficeAcceptance!==1||mark?.schema!==1||mark.request!==first.m.id||mark.reply!==reply.id||
       mark.turn!==reply.sentTurn||mark.due!==reply.deliveryTurn||mark.workTurns!==terms?.workTurns||
       !Array.isArray(mark.pair)||mark.pair.length!==2||!Array.isArray(mark.appointment)||mark.appointment.length!==4||
       terms?.dueTurn!==mark.due||!Number.isSafeInteger(mark.workTurns)||mark.workTurns<1||mark.workTurns>3||
       !r||r.schemaVersion!==2||r.phase!=='respond'||r.outcome!=='submitted'||r.behaviorType!=='office_duty'||
       r.actionId!==id||r.planId!==p.id||r.actorId!==p.targetId||r.targetId!==p.actorId||r.turn!==reply.sentTurn||
       refs.length!==1||ref.kind!=='npc_message'||ref.id!==reply.id||ref.planId!==p.id||
       !signed||signed.behaviorType!=='office_duty'||signed.planId!==p.id||signed.actorId!==p.targetId||
       signed.targetId!==p.actorId||signed.response!=='accept'||signed.expectedRevision!==1||signed.termsVersion!==1||
       signed.organizationId!==p.organizationId||!safeId(signed.actingPositionId)||
       signed.actingPositionId!==mark.appointment[0]||p.performerPositionId!==signed.actingPositionId||
       p.performerAppointmentId!==(signed.appointmentId||'')||p.performerOrganizationId!==p.organizationId||
       !d||d.actorId!==r.actorId||d.positionId!==signed.actingPositionId||d.appointmentId!==p.performerAppointmentId||
       d.organizationId!==p.organizationId||d.response!=='accept'||d.revision!==1||d.turn!==r.turn||
       !sig||sig(d.basis)!==sig(signed.decisionBasis||null)||terms?.response!=='accept'||terms.revisedTask||
       terms.revision!==1||terms.termsVersion!==1||sig(terms.basis)!==sig(p.task.basis)||
       sig(terms.sourceRefs)!==sig(p.task.basis?.sourceRefs)||reply.content!==signed.content||terms.terms!==reply.content)
      return null;
    return mark;
  }
  function requiresNativeOfficePayment(p,g=_gm()) {
    if(!p||!sourcedOfficeDuty(p.task))return false;
    if(p._nativeOfficeHumanPayment?.schema===1)return true;
    var first=p.messages?.[0],reply=p.messages?.[1];
    if(!first||reply?.kind!=='response'||!Number.isSafeInteger(reply.deliveredDay))return false;
    var row=g?._npcActionState?.receipts?.[JSON.stringify(['newui-office-accept:'+first.id,'respond'])];
    return row?.playerOfficeAcceptance===1&&row.officeAcceptanceOriginal?.reply===reply.id;
  }
  function currentOriginalOfficePayment() {
    var g=_gm(),actor=exactPlayer(g),st=g?._npcActionState,t=TM.SimTime?.read?.(g),local=TM.NPC.LocalAI;
    if(!actor||!t||t.turn!==g.turn||g.busy||g._endTurnBusy||g._clockMonthlyBusy||g._endTurnCommitPending||
       g._loadHydrationPending||global._tmActiveLoadTransaction||global._tmWorldRollbackActive||
       TM.Endturn?.SaveReconcile?.archiveWritesBlocked?.()||TM.RefereeRehearsalStorage?.name||
       TM.Referee?.Rehearsal?.partition?.()||global.__newui?.game?.perspective?.()?.previewing!==false||
       !TM.Clock?.configuredMonthlyReceipt?.(g)||TM.Clock.getState(g).speed!==0||st?.version!==2)return null;
    var plans=_arr(g._npcPlans),seen=new Map(),sig=TM.PoliticalActions?.signature,offers=[];
    plans.forEach(x=>{if(x?.id)seen.set(x.id,(seen.get(x.id)||0)+1);});
    for(var p of plans){
      if(p?.version!==2||seen.get(p.id)!==1||p.status!=='ready'||p.targetId!==actor.id||p.nextActorId!==actor.id||
         p.cancelRequested||p.revision!==1||p.termsVersion!==1||!requiresNativeOfficePayment(p,g)||
         p.messages?.length!==2||!Array.isArray(p.steps)||p.steps.length||p.partial||p.remainingTask||
         !Number.isSafeInteger(p.nextTurn)||p.nextTurn>g.turn)continue;
      var requester=findChar({id:p.actorId},g),first=requester&&alive(requester)&&originalOfficeRequestWitness(g,p,requester,st,false);
      var reply=p.messages[1],day=officeNativeArrivalDay(g,reply),known=p.knowledge?.[requester?.id];
      if(!first||first.m!==p.messages[0]||officeNativeArrivalDay(g,first.m)==null||!sig||sig(first.signed.task)!==sig(p.task)||
         reply.toId!==requester.id||reply.fromId!==actor.id||reply.sourceId!==p.id||reply.kind!=='response'||
         reply.status!=='delivered'||day==null||known?.stage!=='ready'||known.lastMessageId!==reply.id||
         !p.knowledge?.[actor.id]||p.knowledge[actor.id].lastMessageId!==reply.id||
         plans.some(x=>x!==p&&_arr(x?.messages).some(y=>y?.id===reply.id)))continue;
      var accepted=officeAcceptanceWitness(g,p,first,reply,st);
      if(!accepted||p.nextTurn!==reply.deliveredTurn+accepted.workTurns)continue;
      var scope=local?.takeOriginalOfficeIntake?.(g,requester,p,first.actionId,actor);
      if(!scope||sig(scope.appointment)!==sig(accepted.appointment)||sig(scope.pair)!==sig(accepted.pair))continue;
      var task=p.task,amount=task.amounts?.money;
      if(!Number.isSafeInteger(amount)||amount<=0||Object.keys(task.amounts).length!==1)continue;
      var views=[task.fromAccount,task.toAccount].map(ref=>TM.PublicTreasury.getAccountView({game:g,ref}));
      if(views.some(v=>!v.known||!Number.isFinite(v.resources?.money?.stock)))continue;
      var proof=JSON.stringify([g.turn,t.currentDay,p.nextTurn,task,reply,scope.proof,accepted,
        views.map(x=>[x.id,x.name,x.resources.money])]);
      offers.push({g,actor,requester,p,first,reply,scope,amount,views,proof,accepted,day:t.currentDay});
      if(offers.length>1)return null;
    }
    return offers[0]||null;
  }
  var officePaymentTickets=new WeakMap();
  function offerOriginalOfficePayment() {
    var q=currentOriginalOfficePayment();
    if(!q)return null;
    var token=Object.freeze({});
    officePaymentTickets.set(token,{q,lease:capture()});
    return {token,purpose:q.p.intent,amount:q.amount,source:q.views[0].name,destination:q.views[1].name,
      requester:q.requester.name,day:q.day};
  }
  function confirmOriginalOfficePayment(token) {
    var entry=officePaymentTickets.get(token);officePaymentTickets.delete(token);
    if(!entry||!current(entry.lease))return null;
    var q=currentOriginalOfficePayment(),old=entry.q;
    if(!q||q.proof!==old.proof||q.p!==old.p||q.reply!==old.reply||q.actor!==old.actor||
       q.scope.source!==old.scope.source||q.scope.assignment.holder!==old.scope.assignment.holder||
       q.scope.rows.some((x,i)=>x!==old.scope.rows[i]))return null;
    var {actor,p,g}=q,a=q.scope.assignment,writer=global.NpcBehaviorRegistry?._behaviors?.office_duty;
    if(typeof writer!=='function')return null;
    var d={actionId:'newui-office-pay:'+q.reply.id,behaviorType:'office_duty',actorId:actor.id,targetId:q.requester.id,
      planId:p.id,phase:'perform',response:'deliver',organizationId:p.organizationId,actingPositionId:a.positionId,
      appointmentId:a.appointmentId,expectedRevision:p.revision,termsVersion:p.termsVersion};
    var ctx={_npcLease:entry.lease},origin={};
    humanContexts.add(ctx);officePaymentContexts.set(ctx,origin);officePaymentInputs.add(d);
    try{
      var r=execute(actor,d,ctx,function(who,to,input,context){
        var fresh=currentOriginalOfficePayment();
        if(!fresh||fresh.p!==p||fresh.proof!==q.proof)return result('blocked','original_office_payment_changed');
        var before=_arr(g._publicTreasuryTransfers).length,matter=JSON.stringify(q.scope.source);
        var out=writer(who,to,input,context),refs=_arr(out?.operationRefs),tr=refs[0],mail=refs[1],m=p.messages[2];
        var rows=_arr(g._publicTreasuryTransfers),tx=rows.find(x=>x?.id===tr?.id),value=tx?.result;
        if(out?.outcome!=='completed'||refs.length!==2||tr?.kind!=='public_transfer'||mail?.kind!=='npc_message'||
           !tx||rows.length!==before+1||rows.filter(x=>x?.id===tr.id).length!==1||
           !verifiedOfficeFlow(tx,value,p.task.fromAccount,p.task.toAccount,q.amount,q.amount,false)||
           value.debits[0].physicalKey!==q.scope.pair[0]||value.credits[0].physicalKey!==q.scope.pair[1]||
           p.steps.length!==1||p.steps[0].paid?.money!==q.amount||p.partial||p.remainingTask||
           p.messages.length!==3||p.messages[0]!==q.first.m||p.messages[1]!==q.reply||
           !m||m.kind!=='delivery'||m.id!==mail.id||m.status!=='in_transit'||m.fromId!==actor.id||
           m.toId!==q.requester.id||m.sentTurn!==g.turn||m.deliveryTurn!==g.turn+1||
           matter!==JSON.stringify(q.scope.source))
          return result('blocked','原案须足额实付并写出同号回执；未确认或部分支出已撤回。');
        origin.witness=Object.freeze({schema:1,request:q.first.m.id,acceptance:q.reply.id,letter:m.id,payment:tr.id,
          turn:g.turn,day:q.day,amount:q.amount,pair:q.scope.pair,appointment:q.scope.appointment});
        return out;
      });
      return r?.outcome==='completed'&&!r.duplicate?'paid':null;
    }finally{
      humanContexts.delete(ctx);officePaymentContexts.delete(ctx);officePaymentInputs.delete(d);
    }
  }
  function nativeOfficeAcceptanceReturns(g,due,ids,local) {
    var st=g._npcActionState,sig=TM.PoliticalActions?.signature,plans=_arr(g._npcPlans),counts=new Map(),rows=[];
    if(st?.version!==2||!sig||!local.mayReturnOriginalOfficeAcceptance)return rows;
    plans.forEach(p=>{if(p?.id)counts.set(p.id,(counts.get(p.id)||0)+1);});
    for(var p of plans){
      if(p?.version!==2||counts.get(p.id)!==1||p.status!=='in_transit'||p.nextActorId!==''||p.nextTurn!==due.turn||
         p.revision!==1||p.termsVersion!==1||p.cancelRequested||!sourcedOfficeDuty(p.task)||
         !Array.isArray(p.messages)||p.messages.length!==2||!Array.isArray(p.steps)||p.steps.length)continue;
      var sender=findChar({id:p.actorId},g),recipient=findChar({id:p.targetId},g);
      if(!alive(sender)||!alive(recipient))continue;
      var first=originalOfficeRequestWitness(g,p,sender,st,false),m=p.messages[1];
      if(!m||!first||first.m!==p.messages[0]||first.m.status!=='delivered'||officeNativeArrivalDay(g,first.m)==null||
         sig(p.task)!==sig(first.signed.task)||typeof first.signed.intent!=='string'||p.intent!==first.signed.intent||
         m.kind!=='response'||m.status!=='in_transit'||m.fromId!==recipient.id||m.toId!==sender.id||
         m.sourceId!==p.id||ids.get(m.id)!==1||m.sentTurn!==due.priorTurn||m.deliveryTurn!==due.turn||
         Object.hasOwn(m,'deliveredTurn')||Object.hasOwn(m,'deliveredDay')||
         p.knowledge?.[recipient.id]?.stage!=='responded'||p.knowledge[recipient.id].lastMessageId!==m.id||
         _arr(g.letters).some(l=>l?.id===m.id||l?.npcMessageId===m.id))continue;
      var accepted=officeAcceptanceWitness(g,p,first,m,st);
      if(accepted&&local.mayReturnOriginalOfficeAcceptance(g,sender,p.task,accepted))rows.push({p,m,sender});
    }
    return rows;
  }
  function originalOfficePaymentWitness(g,p,sender,m,st,bank,queued) {
    var first=originalOfficeRequestWitness(g,p,sender,st,false),reply=p.messages?.[1],sig=TM.PoliticalActions?.signature;
    if(!first||!sig||!reply||first.m!==p.messages[0]||m!==p.messages[2]||!requiresNativeOfficePayment(p,g)||
       p.revision!==1||p.termsVersion!==1||p.cancelRequested||p.partial||p.remainingTask||
       !Array.isArray(p.steps)||p.steps.length!==1||sig(first.signed.task)!==sig(p.task)||
       first.signed.intent!==p.intent||officeNativeArrivalDay(g,first.m)==null||officeNativeArrivalDay(g,reply)==null||
       reply.kind!=='response'||reply.status!=='delivered'||reply.fromId!==p.targetId||reply.toId!==p.actorId||
       reply.sourceId!==p.id||officeReceiptIndex(p.messages).get(reply.id)!==reply||
       m.fromId!==p.targetId||m.toId!==sender.id||m.deliveryTurn!==m.sentTurn+1)return null;
    var accepted=officeAcceptanceWitness(g,p,first,reply,st),id='newui-office-pay:'+reply.id,step=p.steps[0];
    var row=st.receipts[JSON.stringify([id,'perform'])],mark=row?.officePaymentOriginal,r=row?.result;
    var pay=bank.get(mark?.payment),value=pay?.result,amount=p.task.amounts?.money;
    if(!accepted||row?.playerOfficePayment!==1||mark?.schema!==1||r?.outcome!=='completed'||step?.id!==id||
       mark.request!==first.m.id||mark.acceptance!==reply.id||mark.letter!==m.id||mark.payment!==id+':perform'||
       mark.turn!==m.sentTurn||m.sentTurn<reply.deliveredTurn+accepted.workTurns||
       !Number.isSafeInteger(mark.day)||mark.day<reply.deliveredDay||mark.day>TM.SimTime?.now?.(g)||
       mark.amount!==amount||!Number.isSafeInteger(amount)||amount<=0||value?.paid?.money!==amount||
       sig(mark.appointment)!==sig(accepted.appointment)||sig(mark.pair)!==sig(accepted.pair)||
       value.debits?.[0]?.physicalKey!==mark.pair[0]||value.credits?.[0]?.physicalKey!==mark.pair[1]||
       m.content!=='已核验公库转移：'+JSON.stringify(value.paid)||
       !verifiedOfficeFlow(pay,value,p.task.fromAccount,p.task.toAccount,amount,amount,false)||
       !receivedOfficePayment(p,sender,g,st.receipts,bank,first.m,[{id:p.targetId,since:first.m.deliveredTurn}],m.id,queued?m:null))
      return null;
    return mark;
  }
  function nativeOfficePaymentReturns(g,due,ids,local) {
    if(!local.mayFileOriginalOfficePayment)return [];
    var st=g._npcActionState,plans=_arr(g._npcPlans),counts=new Map(),bank,rows=[];
    if(st?.version!==2)return rows;
    plans.forEach(p=>{if(p?.id)counts.set(p.id,(counts.get(p.id)||0)+1);});
    for(var p of plans){
      var m=p?.messages?.[2];
      if(p?.version!==2||counts.get(p.id)!==1||p.status!=='in_transit'||p.nextActorId!==''||p.nextTurn!==due.turn||
         !Array.isArray(p.messages)||p.messages.length!==3||!requiresNativeOfficePayment(p,g)||m?.kind!=='delivery'||m.status!=='in_transit'||
         m.sentTurn!==due.priorTurn||m.deliveryTurn!==due.turn||ids.get(m.id)!==1||
         p.knowledge?.[p.targetId]?.stage!=='delivery_sent'||p.knowledge[p.targetId].lastMessageId!==m.id||
         _arr(g.letters).some(l=>l?.id===m.id||l?.npcMessageId===m.id))continue;
      var sender=findChar({id:p.actorId},g);
      if(!alive(sender)||sender._missing||sender.missing||!local.mayFileOriginalOfficePayment(g,sender,p.task))continue;
      bank=bank||officeReceiptIndex(g._publicTreasuryTransfers);
      var proof=originalOfficePaymentWitness(g,p,sender,m,st,bank,true);
      if(proof&&proof.day<due.day)rows.push({p,m,sender,proof});
    }
    return rows;
  }
  function officeFeedbackWitness(st,p,m,received,signer,recipient,paid) {
    var id='newui-office-ack:'+received.id;
    var row=st.receipts[JSON.stringify([id,'feedback'])],r=row?.result,mark=row?.officeAcknowledgementOriginal,ref=r?.operationRefs?.[0];
    if(!paid||row?.playerOfficeAcknowledgement!==1||mark?.schema!==1||mark.received!==received.id||
       mark.payment!==paid.payment||mark.reply!==m.id||mark.turn!==m.sentTurn||mark.due!==m.deliveryTurn||
       r?.schemaVersion!==2||r.phase!=='feedback'||r.outcome!=='completed'||r.actionId!==id||r.planId!==p.id||
       r.behaviorType!=='office_duty'||r.actorId!==signer.id||r.targetId!==recipient.id||r.turn!==m.sentTurn||
       r.operationRefs?.length!==1||ref?.kind!=='npc_message'||ref.planId!==p.id||ref.id!==m.id)return null;
    var signed;try{signed=JSON.parse(row.signature);}catch(_){return null;}
    if(signed?.behaviorType!=='office_duty'||signed.planId!==p.id||signed.actorId!==signer.id||signed.targetId!==recipient.id||
       signed.organizationId!==p.organizationId||signed.response!=='ack'||signed.content!==m.content||
       signed.expectedRevision!==p.revision||signed.termsVersion!==p.termsVersion)return null;
    return mark;
  }
  function nativeOfficeFeedbackReturns(g,due,ids,local) {
    var st=g._npcActionState,plans=_arr(g._npcPlans),counts=new Map(),bank,rows=[];
    if(st?.version!==2||!local.mayFileOriginalOfficePayment)return rows;
    plans.forEach(p=>{if(p?.id)counts.set(p.id,(counts.get(p.id)||0)+1);});
    for(var p of plans){
      var m=p?.messages?.[3],received=p?.messages?.[2];
      if(p?.version!==2||counts.get(p.id)!==1||p.status!=='in_transit'||p.nextActorId!==''||p.nextTurn!==due.turn||
         p.messages?.length!==4||!requiresNativeOfficePayment(p,g)||m?.kind!=='feedback'||m.status!=='in_transit'||
         m.sentTurn!==due.priorTurn||m.deliveryTurn!==due.turn||ids.get(m.id)!==1||ids.get(received?.id)!==1||
         m.fromId!==p.actorId||m.toId!==p.targetId||m.sourceId!==p.id||m.content!==officeReceivedText||
         Object.hasOwn(m,'deliveredTurn')||Object.hasOwn(m,'deliveredDay')||
         p.knowledge?.[p.actorId]?.stage!=='feedback_sent'||p.knowledge[p.actorId].lastMessageId!==m.id||
         _arr(g.letters).some(l=>l?.id===m.id||l?.npcMessageId===m.id))continue;
      var signer=findChar({id:p.actorId},g),recipient=findChar({id:p.targetId},g);
      if(!alive(signer)||!alive(recipient)||recipient._missing||recipient.missing||
         !local.mayFileOriginalOfficePayment(g,signer,p.task))continue;
      var letter=_oneOfficeMail(g,received.id),arrival=officeNativeArrivalDay(g,received);
      if(arrival==null||!letter||letter._playerReplied!==true||letter.npcMessageId!==received.id||
         letter.npcPlanId!==p.id||letter.toId!==signer.id||letter.fromId!==recipient.id||
         letter.deliveryDay!==arrival||letter.content!==received.content)continue;
      bank=bank||officeReceiptIndex(g._publicTreasuryTransfers);
      var paid=originalOfficePaymentWitness(g,p,signer,received,st,bank);
      var acknowledged=officeFeedbackWitness(st,p,m,received,signer,recipient,paid);
      if(acknowledged)rows.push({p,m,signer,recipient,received,paid,acknowledged});
    }
    return rows;
  }
  // These mail lanes use existing post and monthly writers. An envelope's
  // classification only prevents the fallback post; it is not a receipt.
  function nativeMemorialPostOwned(p,m) {
    if(!m)return false;
    if(m._nativeMemorialRefusalOnly===true||p._nativeMemorialRefusal?.reply===m.id)return true;
    if(!p._nativeMemorialDispatch&&!p._nativeMemorialCopy)return false;
    return m===p.messages?.[0]&&m.kind==='request'||
      m===p.messages?.[1]&&m.kind==='response'&&m.data?.response==='reject';
  }
  function isNativeMemorialLetter(l,g=_gm()){
    if(!l?.npcPlanId||l.id!==l.npcMessageId)return false;
    return _arr(g?._npcPlans).some(p=>p?.id===l.npcPlanId&&_arr(p.messages)
      .some(m=>m?.id===l.npcMessageId&&nativeMemorialPostOwned(p,m)));
  }
  function ownsMemorialStamp(g,kind,s){
    return g.sid==='sc-tianqi7-1627'&&g.clock?.enabled&&g._tmTurnTiming!=='traditional'&&
      !TM.RefereeRehearsalStorage?.name&&!TM.Referee?.Rehearsal?.partition?.()&&s?.schema===1&&
      s.campaign===g._campaignId&&!!s.timeline&&Number.isSafeInteger(s.turn)&&s.turn>0&&s.turn<=g.turn&&
      (s.timeline===g._timelineId||global.StateSnapshot?.ownsNativeOriginal?.(g,kind,s,s.turn));
  }
  function nativeMemorialOrigin(g,p,m){
    const s=p?._nativeMemorialDispatch;
    return !p?._nativeMemorialCopy&&ownsMemorialStamp(g,'native-memorial-dispatch',s)&&s.plan===p.id&&
      s.request===m?.id&&s.action==='political-plan:'+p.id.slice('plan:political-plan:'.length)&&
      p.id.startsWith('plan:political-plan:')&&s.turn===m.sentTurn&&s.author===m.fromId&&s.desk===m.toId?s:null;
  }
  function nativeMemorialBasis(g,p,first,letter,afterChoice=false){
    const origin=nativeMemorialOrigin(g,p,first),B=TM.PoliticalActions;
    if(!origin||_arr(g._npcPlans).filter(x=>x?.id===p.id).length!==1||
       _arr(g._npcPlans).flatMap(x=>_arr(x?.messages)).filter(x=>x?.id===first.id).length!==1||
       p.revision!==1||p.termsVersion!==1||p.cancelRequested||p.progress!==0||p.steps?.length!==0||
       first.kind!=='request'||first.status!=='delivered'||first.sourceId!==p.id||
       first.data?.revision!==1||first.data?.termsVersion!==1||B.signature(first.data.task)!==B.signature(p.task)||
       !letter||_oneOfficeMail(g,first.id)!==letter||letter.npcMessageId!==first.id||letter.npcPlanId!==p.id||
       letter.toId!==origin.desk||letter.fromId!==origin.author||letter.status!=='delivered'||
       letter.deliveryDay!==first.deliveredDay||letter.deliveryTurn!==first.deliveredTurn||letter.content!==first.content||
       officeNativeArrivalDay(g,first)!==letter.deliveryDay)return null;
    const desk=B.originalMemorialDispatch(g,p,first,afterChoice),author=B.resolve('character',{id:origin.author},g);
    return desk&&author&&desk.id===origin.desk&&B.live(author)&&!author.missing?{origin,desk,author}:null;
  }
  function nativeMemorialRefusalType(letter,g=_gm()){
    const p=planById(letter?.npcPlanId,g);
    return !!p&&!!(p._nativeMemorialDispatch||p._nativeMemorialCopy)&&p.messages?.[0]?.id===letter.id;
  }
  function playerNativeMemorialRefusal(letter,ticket,content){
    const g=_gm(),paper=global._ltDocumentPaper,choice=paper?.check(letter);
    if(!choice?.ready||choice.kind!=='request'||!nativeMemorialRefusalType(letter,g)||!paper.consume(ticket,choice))
      return result('blocked','请重新展开原函，核对收件人与答复。');
    const {p,m,me}=choice,guard=TM.AIChange?.WriteGuards;
    if(!guard)return result('blocked','该原回书暂不能核办。');
    let answer;
    const tx=guard.runAtomicMutation(()=>{
      const q=nativeMemorialBasis(g,p,m,letter);
      if(!q||g!==_gm()||q.desk!==me||me!==exactPlayer(g)||p.messages.length!==1||p._nativeMemorialRefusal||
         p.status!=='awaiting_response'||letter._playerReplied||p.nextTurn!==m.deliveredTurn)return {ok:false,reason:'该原函无可核的本机原证，回书未寄。'};
      answer=social(me,{planId:p.id,phase:'respond',response:'reject',content,terms:content,expectedRevision:1,termsVersion:1});
      const reply=p.messages[1],ref=answer?.operationRefs?.[0];
      if(answer?.outcome!=='submitted'||answer.operationRefs.length!==1||ref?.kind!=='npc_message'||ref.planId!==p.id||
         !reply||p.messages.length!==2||reply.id!==ref.id||reply.kind!=='response'||reply.fromId!==me.id||
         reply.toId!==q.author.id||reply.status!=='in_transit'||reply.data?.response!=='reject'||
         reply.sentTurn!==g.turn||reply.deliveryTurn!==g.turn+1)return {ok:false,reason:'原回书未能核对寄件。'};
      // Kept in the same private thread and committed with this exact
      // player-authored reply, never published as an action or chronicle.
      reply._nativeMemorialRefusalOnly=true;
      p._nativeMemorialRefusal={schema:1,campaign:g._campaignId,timeline:g._timelineId,turn:g.turn,
        plan:p.id,request:m.id,reply:reply.id,author:q.author.id,desk:me.id,due:reply.deliveryTurn,body:reply.content};
      letter._playerReplied=true;
      return {ok:true};
    });
    return tx.ok?answer:result('blocked',tx.reason);
  }
  function deliverNativeMemorialRefusals(g,due){
    let visible=false;
    const plans=_arr(g._npcPlans),messages=plans.flatMap(p=>_arr(p?.messages));
    const guard=TM.AIChange?.WriteGuards;
    if(!guard)return false;
    for(const p of plans){
      const s=p?._nativeMemorialRefusal,[first,m]=_arr(p?.messages);
      if(!ownsMemorialStamp(g,'native-memorial-refusal',s)||s.plan!==p.id||s.request!==first?.id||s.reply!==m?.id||
         p.status!=='in_transit'||p.nextActorId!==''||p.nextTurn!==due.turn||p.messages.length!==2||
         s.turn!==due.priorTurn||s.due!==due.turn||m.sentTurn!==s.turn||m.deliveryTurn!==s.due||
         m.sourceId!==p.id||m.kind!=='response'||m.status!=='in_transit'||m._nativeMemorialRefusalOnly!==true||m.content!==s.body||
         m.data?.response!=='reject'||m.data?.revision!==1||m.data?.termsVersion!==1||m.fromId!==s.desk||m.toId!==s.author||
         messages.filter(x=>x?.id===m.id).length!==1||Object.hasOwn(m,'deliveredDay')||Object.hasOwn(m,'deliveredTurn')||
         _arr(g.letters).some(l=>l?.id===m.id||l?.npcMessageId===m.id)||
         p.knowledge?.[s.author]?.lastMessageId!==first.id||p.knowledge?.[s.desk]?.lastMessageId!==m.id||
         p.knowledge?.[s.desk]?.stage!=='responded')continue;
      const l=_oneOfficeMail(g,first.id),q=nativeMemorialBasis(g,p,first,l,true);
      if(!q||!l._playerReplied||q.author.id!==s.author||q.desk.id!==s.desk)continue;
      const tx=guard.runAtomicMutation(()=>{
        deliver(p,m,g,due.day);
        const delivered=_oneOfficeMail(g,m.id);
        if(p.status!=='rejected'||m.status!=='delivered'||m.deliveredTurn!==due.turn||
           p.knowledge[s.author]?.lastMessageId!==m.id||delivered?.toId!==s.author||delivered.deliveryDay!==due.day)
          return {ok:false};
        m.deliveredDay=due.day; // arch-ok real original month owns this delivery
        delivered._replyExpected=false;
        return {ok:true};
      });
      if(tx.ok&&q.author===exactPlayer(g))visible=true;
    }
    return visible;
  }
  function deliverNativeMemorialRequests(g,due){
    const B=TM.PoliticalActions,plans=_arr(g._npcPlans),counts=new Map(),ids=new Map(),held=[];
    if(!B?.originalMemorialDispatch)return false;
    for(const p of plans){
      if(p?.id)counts.set(p.id,(counts.get(p.id)||0)+1);
      for(const m of _arr(p?.messages))if(m?.id)ids.set(m.id,(ids.get(m.id)||0)+1);
    }
    for(const p of plans){
      if(p?.version!==2||p.type!=='private_correspondence'||p.task?.kind!=='document'||p.localActivity||p.cancelRequested||
         !safeId(p.id)||counts.get(p.id)!==1||p.status!=='in_transit'||p.nextActorId!==''||p.nextTurn!==due.turn||
         p.revision!==1||p.termsVersion!==1||p.progress!==0||!Array.isArray(p.steps)||p.steps.length||p.messages?.length!==1)continue;
      const m=p.messages[0],from=p.knowledge?.[p.actorId];
      if(m?.kind!=='request'||m.status!=='in_transit'||!safeId(m.id)||ids.get(m.id)!==1||
         m.fromId!==p.actorId||m.toId!==p.targetId||m.sourceId!==p.id||m.sentTurn!==due.priorTurn||m.deliveryTurn!==due.turn||
         !m.content||m.content!==p.intent||m.data?.revision!==1||m.data?.termsVersion!==1||B.signature(m.data.task)!==B.signature(p.task)||
         m.data.requestKind||m.data.basis!=null||Object.hasOwn(m,'deliveredTurn')||Object.hasOwn(m,'deliveredDay')||
         from?.stage!=='awaiting_delivery'||from.lastMessageId!==m.id||Object.hasOwn(p.knowledge,m.toId)||
         _arr(g.letters).some(l=>l?.id===m.id||l?.npcMessageId===m.id))continue;
      if((p._nativeMemorialDispatch||p._nativeMemorialCopy)&&!nativeMemorialOrigin(g,p,m))continue;
      let recipient;
      try{recipient=B.originalMemorialDispatch(g,p,m);}
      catch(_){continue;} // A bad source leaves only this original pending.
      if(recipient)held.push({p,m,recipient});
    }
    if(!held.length)return false;
    let visible=false;
    const tx=TM.AIChange?.WriteGuards?.runAtomicMutation?.(()=>{
      for(const {p,m,recipient} of held){
        deliver(p,m,g,due.day);
        const letter=_oneOfficeMail(g,m.id);
        if(m.status!=='delivered'||m.deliveredTurn!==due.turn||p.status!=='awaiting_response'||p.nextActorId!==recipient.id||
           p.knowledge[recipient.id]?.lastMessageId!==m.id||letter?.npcMessageId!==m.id||
           letter.toId!==recipient.id||letter.deliveryDay!==due.day||letter.content!==m.content)return {ok:false};
        m.deliveredDay=due.day; // arch-ok real original month advances the canonical message and no choice
        if(recipient===exactPlayer(g))visible=true;
      }
      return {ok:true};
    });
    return tx?.ok===true&&visible;
  }
  function deliverNativeOfficeRequests(g,ticket) {
    var due=TM.Clock?.takeNativeOfficeArrival?.(g,ticket),local=TM.NPC.LocalAI;
    if(!due||g!==_gm())return;
    const memorialRefusals=deliverNativeMemorialRefusals(g,due);
    if(!local?.mayDeliverOriginalOfficeRequest)return deliverNativeMemorialRequests(g,due)||memorialRefusals;
    var originals=[],ids=new Map(),counts=new Map(),sig=TM.PoliticalActions?.signature,st=g._npcActionState,currentMail=false;
    var plans=_arr(g._npcPlans);
    plans.forEach(p=>{
      if(p?.id)counts.set(p.id,(counts.get(p.id)||0)+1);
      _arr(p?.messages).forEach(m=>{if(m?.id)ids.set(m.id,(ids.get(m.id)||0)+1);});
    });
    if(st?.version===2&&sig)for(var p of plans){
      if(p?.version!==2||counts.get(p.id)!==1||p.status!=='in_transit'||p.cancelRequested||p.nextActorId!==''||
         p.revision!==1||p.termsVersion!==1||p.messages?.length!==1||!Array.isArray(p.steps)||p.steps.length||
         !sourcedOfficeDuty(p.task))continue;
      // The original action receipt attests who dispatched this; today's
      // controlled person is only relevant to the new-mail presentation.
      var actor=findChar({id:p.actorId},g),recipient=findChar({id:p.targetId},g);
      if(!actor||!alive(recipient))continue;
      var original=originalOfficeRequestWitness(g,p,actor,st,false);
      if(!original)continue;
      var {m,r,signed}=original;
      if(p.targetId!==m.toId||m.status!=='in_transit'||m.data.revision!==1||m.data.termsVersion!==1||
         typeof signed.intent!=='string'||p.intent!==signed.intent||m.content!==p.intent||
         Object.hasOwn(m,'deliveredTurn')||Object.hasOwn(m,'deliveredDay')||ids.get(m.id)!==1||
         p.knowledge[actor.id].stage!=='awaiting_delivery'||p.knowledge[actor.id].lastMessageId!==m.id||
         Object.hasOwn(p.knowledge,m.toId)||r.turn!==due.priorTurn||m.deliveryTurn!==due.turn||p.nextTurn!==due.turn||
         sig(signed.task)!==sig(p.task)||sig(m.data.basis)!==sig(p.task.basis)||
         _arr(g.letters).some(l=>l?.id===m.id||l?.npcMessageId===m.id)||
         !local.mayDeliverOriginalOfficeRequest(g,actor,p,r.actionId))continue;
      originals.push({p,m,recipient});
    }
    for(var q of originals){
      // TM.Clock's existing monthly snapshot is the enclosing writer. The
      // request remains at 'awaiting_response': no chooser or money call.
      var inView=q.recipient===exactPlayer(g);
      deliver(q.p,q.m,g,inView?due.day:undefined);
      if(q.m.status!=='delivered'||q.m.deliveredTurn!==due.turn||q.p.status!=='awaiting_response')
        throw Error('原公库请示未能在实际到期日核验送达。');
      q.m.deliveredDay=due.day; // arch-ok original office request's first observed game day of delivery
      if(inView){
        var mail=_oneOfficeMail(g,q.m.id);
        if(mail?.deliveryDay!==due.day||mail.toId!==q.recipient.id||mail.npcMessageId!==q.m.id)
          throw Error('原公库请示的具名来函未能核验。');
        currentMail=true;
      }
    }
    var replies=nativeOfficeAcceptanceReturns(g,due,ids,local);
    for(var q of replies){
      deliver(q.p,q.m,g,due.day);
      var letter=_oneOfficeMail(g,q.m.id);
      if(q.m.status!=='delivered'||q.m.deliveredTurn!==due.turn||q.p.status!=='ready'||
         q.p.nextTurn!==due.turn+q.m.data.workTurns||!letter||letter.toId!==q.sender.id||
         letter.deliveryDay!==due.day||letter.npcMessageId!==q.m.id)
        throw Error('原受理回函未能在实际到期日核验送达。');
      q.m.deliveredDay=due.day; // arch-ok actual arrival independent of which role views the letter
      q.p._nativeOfficeHumanPayment={schema:1,reply:q.m.id}; // arch-ok this native acceptance waits for a separate human payment
      if(q.sender===exactPlayer(g))currentMail=true;
    }
    for(var q of nativeOfficePaymentReturns(g,due,ids,local)){
      deliver(q.p,q.m,g,due.day);
      q.m.deliveredDay=due.day; // arch-ok actual native arrival of the existing paired cash receipt
      var letter=_oneOfficeMail(g,q.m.id);
      if(officeNativeArrivalDay(g,q.m)!==due.day||q.p.status!=='awaiting_feedback'||q.p.nextActorId!==q.sender.id||
         !letter||letter.toId!==q.sender.id||letter.fromId!==q.m.fromId||letter.deliveryDay!==due.day||
         letter.npcMessageId!==q.m.id||letter.content!==q.m.content||
         originalOfficePaymentWitness(g,q.p,q.sender,q.m,g._npcActionState,officeReceiptIndex(g._publicTreasuryTransfers))!==q.proof||
         !local.mayFileOriginalOfficePayment(g,q.sender,q.p.task))
        throw Error('公库原实付回执未能在实际到期日核验送达。');
      if(q.sender===exactPlayer(g))currentMail=true;
    }
    for(var q of nativeOfficeFeedbackReturns(g,due,ids,local)){
      deliver(q.p,q.m,g,due.day);
      q.m.deliveredDay=due.day; // arch-ok only the real overseen monthly boundary closes the order
      var letter=_oneOfficeMail(g,q.m.id);
      if(officeNativeArrivalDay(g,q.m)!==due.day||q.p.status!=='done'||q.p.nextActorId!==''||
         !letter||letter.toId!==q.recipient.id||letter.fromId!==q.signer.id||letter.deliveryDay!==due.day||
         letter.npcMessageId!==q.m.id||letter.content!==q.m.content||letter._replyExpected!==false||
         originalOfficePaymentWitness(g,q.p,q.signer,q.received,g._npcActionState,officeReceiptIndex(g._publicTreasuryTransfers))!==q.paid||
         officeFeedbackWitness(g._npcActionState,q.p,q.m,q.received,q.signer,q.recipient,q.paid)!==q.acknowledged||
         _oneOfficeMail(g,q.received.id)?._playerReplied!==true||
         !local.mayFileOriginalOfficePayment(g,q.signer,q.p.task))
        throw Error('原公库选定的收悉回函未能在实际到期日结案。');
      q.p.knowledge[q.signer.id]={stage:'done',lastMessageId:q.m.id};
      // The existing signed receipt is the keeper of local provenance. This
      // changes no published record and is rolled back with monthly filing.
      if(typeof g._campaignId==='string'&&g._campaignId)
        q.acknowledged._nativeOfficeClosure={schema:1,campaign:g._campaignId,recipient:q.recipient.id,turn:due.turn,day:due.day};
      if(q.recipient===exactPlayer(g))currentMail=true;
    }
    return deliverNativeMemorialRequests(g,due)||currentMail||memorialRefusals;
  }
  function playerNativeOfficeClosureAnnals(g,viewer) {
    var R=TM.Referee;
    if(!viewer||viewer!==g?.playerCharacterId||g.busy||g._endTurnBusy||g._clockMonthlyBusy||
       g._endTurnCommitPending||g._loadHydrationPending||global._tmActiveLoadTransaction||global._tmWorldRollbackActive||
       TM.RefereeRehearsalStorage?.name||R?.Rehearsal?.partition?.()||TM.Endturn?.SaveReconcile?.archiveWritesBlocked?.()||
       global.__newui?.game?.perspective?.()?.previewing!==false)return [];
    var recipient=exactPlayer(g),seat=recipient&&R?.Pending?.playerSeat?.(g);
    var st=g._npcActionState,local=TM.NPC.LocalAI,plans=_arr(g._npcPlans);
    if(!recipient||recipient.id!==viewer||!seat||seat.ruler||st?.version!==2||!local?.mayFileOriginalOfficePayment||
       typeof g._campaignId!=='string'||!g._campaignId)return [];
    var counts=new Map(),ids=new Map(),mailIndex=new Map(),groups=new Map(),bank;
    for(var p of plans){
      counts.set(p?.id,(counts.get(p?.id)||0)+1);
      for(var m of _arr(p?.messages))ids.set(m?.id,(ids.get(m?.id)||0)+1);
    }
    for(var l of _arr(g.letters)){
      for(var key of new Set([l?.id,l?.npcMessageId])){
        if(key)mailIndex.set(key,mailIndex.has(key)?null:l);
      }
    }
    for(var p of plans){
      var m=p?.messages?.[3],received=p?.messages?.[2];
      if(p?.version!==2||!safeId(p.id)||counts.get(p.id)!==1||p.targetId!==viewer||p.actorId===viewer||
         p.status!=='done'||p.nextActorId!==''||p.messages?.length!==4||!safeId(received?.id)||
         !p.messages.every(x=>safeId(x?.id)&&ids.get(x.id)===1)||
         m?.kind!=='feedback'||m.status!=='delivered'||m.fromId!==p.actorId||m.toId!==viewer||
         m.sourceId!==p.id||m.content!==officeReceivedText||p.nextTurn!==m.deliveredTurn||
         p.knowledge?.[viewer]?.stage!=='done'||p.knowledge[viewer].lastMessageId!==m.id)continue;
      var mark=st.receipts?.[JSON.stringify(['newui-office-ack:'+received.id,'feedback'])]?.officeAcknowledgementOriginal?._nativeOfficeClosure;
      if(mark?.schema!==1||mark.campaign!==g._campaignId||mark.recipient!==viewer||
         mark.turn!==m.deliveredTurn||mark.day!==officeNativeArrivalDay(g,m))continue;
      var mail=mailIndex.get(m.id),paidMail=mailIndex.get(received.id),arrival=officeNativeArrivalDay(g,received);
      function exactMail(row,message){
        return row?.id===message.id&&row.npcMessageId===message.id&&row.npcPlanId===p.id&&
          row.toId===message.toId&&row.fromId===message.fromId&&row.content===message.content&&
          row.status==='delivered'&&row.sentTurn===message.sentTurn&&row.deliveryTurn===message.deliveredTurn&&
          row.deliveryDay===message.deliveredDay&&row._deliveryDay===message.deliveredDay;
      }
      if(!Number.isSafeInteger(mark.day)||arrival==null||!exactMail(mail,m)||mail._replyExpected!==false||
         !exactMail(paidMail,received)||paidMail._playerReplied!==true)continue;
      var signer=findChar({id:p.actorId},g);
      if(!signer||!local.mayFileOriginalOfficePayment(g,signer,p.task))continue;
      bank=bank||officeReceiptIndex(g._publicTreasuryTransfers);
      var paid=originalOfficePaymentWitness(g,p,signer,received,st,bank);
      if(!officeFeedbackWitness(st,p,m,received,signer,recipient,paid))continue;
      var key=JSON.stringify([mark.turn,mark.day]), group=groups.get(key);
      if(group)group.count++;
      else groups.set(key,{turn:mark.turn,day:mark.day,count:1});
    }
    return Array.from(groups.values()).sort((a,b)=>a.day-b.day||a.turn-b.turn).slice(-16);
  }
  function _oneOfficeMail(g,id) {
    var rows=_arr(g.letters).filter(m=>m?.id===id);
    return rows.length===1?rows[0]:null;
  }
  function advance(g,options) {
    g=g||_gm();if(g!==_gm())return {ok:false,reason:'world_mismatch'};
    if(options&&options.localOnly&&TM.NPC.DailyActivities&&!TM.NPC.DailyActivities.needsAdvance(g))return {ok:true,delivered:0};
    migrate(g);
    var guard=TM.AIChange&&TM.AIChange.WriteGuards;
    if(!guard)return {ok:false,reason:'atomic_writer_unavailable'};
    return guard.runAtomicMutation(function(){
      if(TM.NPC.DailyActivities)TM.NPC.DailyActivities.advanceWithin(options || {});
      if(TM.OfficeTenure&&TM.OfficeTenure.advancePlans)TM.OfficeTenure.advancePlans(g);
      if(options&&options.localOnly)return {ok:true};
      ensurePlans(g).filter(function(p){return p&&p.version===2&&!p.localActivity&&!/^(done|rejected|cancelled|failed)$/.test(p.status);}).forEach(function(p){
        p.messages.filter(function(m){return m.status==='in_transit'&&m.deliveryTurn<=_turn(g)&&
          !nativeOfficePostOwned(p,m,g)&&!nativeMemorialPostOwned(p,m)&&!(/^(delivery|feedback)$/.test(m.kind)&&requiresNativeOfficePayment(p,g));}).forEach(function(m){deliver(p,m,g);});
      });
      return {ok:true};
    });
  }
  function planView(p,ch) {
    if(TM.Referee?.PublicHistory?.isCourierReplyCue?.(p))return null;
    if(TM.NPC.DailyActivities&&TM.NPC.DailyActivities.isPlan(p))return TM.NPC.DailyActivities.view(p,ch);
    var id=_str(ch.id), knowledge=p.knowledge&&p.knowledge[id];
    if(p.version!==2){
      var owner=findChar({id:p.actorId,name:p.actor},_gm());
      return owner===ch?{id:p.id,actorId:id,intent:p.intent,target:p.target,stage:'needs_replan',nextPhase:'replan',factStatus:'legacy_reported'}:null;
    }
    if(!knowledge)return null;
    var nextPhase=p.nextActorId===id&&p.nextTurn<=_turn(_gm())?
      ({awaiting_response:'respond',deferred:'respond',awaiting_agreement:'agree',ready:'perform',needs_replan:'perform',awaiting_feedback:'feedback'}[p.status]||''):'';
    if(nextPhase==='respond'&&ownsNativeOfficeRequest(p,_gm()))nextPhase='';
    return {id:p.id,actorId:p.actorId,targetId:p.targetId,intent:p.intent,stage:knowledge.stage,revision:Number(p.revision||1),termsVersion:Number(p.termsVersion||1),task:clone(p.task),remainingTask:clone(p.remainingTask||null),partial:!!p.partial,
      messages:_arr(p.messages).filter(function(m){return m.fromId===id||m.toId===id&&m.status==='delivered';}).map(function(m){return {id:m.id,fromId:m.fromId,toId:m.toId,kind:m.kind,content:m.content,data:clone(m.data),factStatus:'received_claim',status:m.fromId===id&&m.status!=='delivered'?'sent':m.status};}),
      nextPhase:nextPhase};
  }
  function playerRespond(planId,response,content,details) {
    return respondToPlan(planId,response,content,details);
  }
  function respondToPlan(planId,response,content,details,onReply) {
    var g=_gm(),p=planById(planId,g),player=_arr(g.chars).filter(function(c){return c&&c.isPlayer;});
    if(p&&p.localActivity)return result('blocked','use_current_activity_controls');
    if(!p||player.length!==1)return result('blocked','player_or_plan_unknown');
    var ch=player[0],view=planView(p,ch);
    if(!view||!/^(respond|agree|perform|feedback)$/.test(view.nextPhase))return result('blocked','player_response_not_due');
    if(view.nextPhase==='perform'&&response!=='deliver')return result('blocked','explicit_delivery_required');
    // Only this explicit UI call may commit the player's choice; the automatic dispatcher keeps its guard.
    var guard=TM.AIChange&&TM.AIChange.WriteGuards,answer;
    if(!guard)return result('blocked','atomic_writer_unavailable');
    var input=Object.assign({actionId:p.id+':player:'+p.messages.length,planId:p.id,phase:view.nextPhase,response:response,content:content,terms:content,evaluation:response,expectedRevision:view.revision,termsVersion:view.termsVersion},details||{});
    var tx=guard.runAtomicMutation(function(){
      answer=social(ch,input);
      if (onReply && answer?.outcome==='completed') onReply(answer);
      return {ok:!!answer&&answer.outcome!=='blocked'};
    });
    if (tx.ok && answer && p.localActivity && p.localActivity.sourceGoalId && typeof global._npcPlanningStepResult === 'function') {
      global._npcPlanningStepResult(p.actorId, p.localActivity.sourceGoalId, Object.assign({}, answer, { planningOwnerId: p.actorId, verified: answer.outcome === 'completed' && p.status === 'done' }));
    }
    return tx.ok?answer:result('failed',tx.reason);
  }

  function owns(type) { return !!(global.NpcBehaviorRegistry && global.NpcBehaviorRegistry._behaviors[type]); }
  function ingest(raw, source) {
    if (!raw) return result('noop','empty_input');
    prepare(raw,_gm());
    if(raw._npcInvalidActionId)return result('blocked','invalid_action_id');
    var mode=raw.executionMode || raw.mode || '';
    if (/^(report|observation|history|self_report)$/.test(mode)) {
      record(Object.assign({},raw,{source:source,status:'reported'}),{markHandled:false});
      return result('noop','report_is_not_an_instruction');
    }
    raw.name=raw.name||raw.actor||raw.from;
    raw.target=raw.target||raw.to;
    raw.behaviorType=raw.behaviorType||raw.type;
    raw.intent=raw.intent||raw.action||raw.description||raw.content||raw.behaviorType;
    raw.source=source||raw.source;
    var actor=findChar({id:raw.actorId||raw.characterId,name:raw.name},_gm());
    if(!actor)return result('blocked','unknown_actor');
    raw.actorId=_str(actor.id);raw.name=actor.name;
    global._executeNormalizedNpcDecision(raw,actor,global.buildNpcBehaviorContext(actor));
    var receipt=raw._executionResult||result('noop','not_executed');
    raw.reportedResult=raw.reportedResult||raw.result||'';
    raw.result=receipt.reason;raw.status=receipt.outcome;raw.operationRefs=receipt.operationRefs;
    raw.factStatus=/^(completed|started|partial)$/.test(receipt.outcome)?'verified_operation':'intention_or_report';
    return receipt;
  }
  function defer(d) {
    var s=state(_gm());if(!Array.isArray(s.pending))s.pending=[];
    if(!s.pending.some(function(p){return p.actionId===d.actionId&&p.phase===d.phase;}))s.pending.push(clone(d));
  }
  function flushDeferred() {
    var s=state(_gm()),ready=_arr(s.pending).filter(function(d){return Number(d.proposedTurn)<_turn(_gm());});
    s.pending=_arr(s.pending).filter(function(d){return ready.indexOf(d)<0;});
    ready.forEach(function(d){ingest(d,'npc-deferred');});
    return ready.length;
  }

  TM.NPC.ActionLedger = {
    commitments: commitments,
    ingest: ingest, owns: owns, defer: defer, flushDeferred: flushDeferred,
    social: social, advance: advance, deliverNativeOfficeRequests:deliverNativeOfficeRequests, planView: planView, playerRespond: playerRespond,
    isNativeMemorialLetter,nativeMemorialRefusalType,playerNativeMemorialRefusal,playerNativeOfficeClosureAnnals:playerNativeOfficeClosureAnnals,
    nativeOfficeRequestActionId:nativeOfficeRequestActionId,
    isNativeOfficeRequestLetter:isNativeOfficeRequestLetter,
    playerOfficeRequestCount: playerOfficeRequestCount, playerOfficeRequestProgress: playerOfficeRequestProgress,
    playerOfficeAcceptanceReceipts: playerOfficeAcceptanceReceipts,
    playerOfficeLetterReplyable: playerOfficeLetterReplyable,
    offerOfficeReceiptAcknowledgement: offerOfficeReceiptAcknowledgement, acknowledgeOfficeReceipt: acknowledgeOfficeReceipt,
    canAcceptOriginalOfficeRequest:()=>!!originalOfficeIntake(),offerOriginalOfficeAcceptance:offerOriginalOfficeAcceptance,
    confirmOriginalOfficeAcceptance:confirmOriginalOfficeAcceptance,cancelOriginalOfficeAcceptance:token=>officeIntakeTickets.delete(token),
    requiresNativeOfficePayment:requiresNativeOfficePayment,canPayOriginalOfficeRequest:()=>!!currentOriginalOfficePayment(),
    offerOriginalOfficePayment:offerOriginalOfficePayment,confirmOriginalOfficePayment:confirmOriginalOfficePayment,
    cancelOriginalOfficePayment:token=>officePaymentTickets.delete(token),
    state: state,
    migrate: migrate,
    prepare: prepare,
    execute: execute, executeHuman: executeHuman,
    result: result,
    capture: capture,
    current: current,
    due: due,
    ensureLedger: ensureLedger,
    ensureDiagnostics: ensureDiagnostics,
    ensurePlans: ensurePlans,
    getHandledNames: getHandledNames,
    markHandled: markHandled,
    isHandled: isHandled,
    findChar: findChar,
    normalize: normalize,
    preflight: preflight,
    record: record,
    recordConsideration: recordConsideration,
    recordPlan: recordPlan,
    collectHandledNamesFromP1: collectHandledNamesFromP1,
    primeTurnContextFromP1: primeTurnContextFromP1,
    diagnose: diagnose
  };

  global.NpcActionLedger = TM.NPC.ActionLedger;
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));
