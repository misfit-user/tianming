(function(global) {
  'use strict';

  var root = global || (typeof window !== 'undefined' ? window : {});
  root.TM = root.TM || {};

  var ns = root.TM.MemoryIssueGovernance = root.TM.MemoryIssueGovernance || {};

  function bumpEdgeRevision(GM) {
    var retrieval = root.TM && root.TM.MemoryRetrieval;
    if (retrieval && typeof retrieval.bumpRevision === 'function') retrieval.bumpRevision(GM, 'edges');
  }

  function arr(value) {
    return Array.isArray(value) ? value : [];
  }

  function clean(value, maxLen) {
    var s = String(value == null ? '' : value).replace(/\s+/g, ' ').trim();
    return maxLen ? s.slice(0, maxLen) : s;
  }

  function clamp01(value) {
    value = Number(value);
    if (!isFinite(value)) return 0;
    return Math.max(0, Math.min(1, value));
  }

  function issueId(value) {
    var id = clean(value, 160);
    return id.replace(/^currentIssues:/i, '');
  }

  function issueRef(value) {
    var id = issueId(value);
    return id ? ('currentIssues:' + id) : '';
  }

  function normalizeEvidenceRefs(iu, GM, existing) {
    iu = iu || {};
    existing = existing || {};
    var explicit = arr(iu.evidenceRefs).concat(arr(iu.basisRefs));
    var refs = explicit.length ? explicit : arr(existing.evidenceRefs).concat(arr(existing.basisRefs));
    var MSB = root.TM && root.TM.MemorySourceBound;
    if (MSB && typeof MSB.mergeBasisRefs === 'function') {
      return MSB.mergeBasisRefs(refs, [], {
        maxRefs: 8,
        fallback: {
          authority: 'ai_analysis',
          turn: GM && GM.turn || 0,
          visibility: 'public',
          lane: 'L5_advisory_context',
          role: 'issue_evidence'
        }
      });
    }
    return refs.slice(0, 8);
  }

  function safeFactStatus(status, hasEvidence) {
    var s = clean(status, 80);
    if (!hasEvidence) return 'advisory_unverified';
    if (!s || s === 'advisory_unverified') return 'advisory';
    if (s === 'fact' || s === 'current_fact' || s === 'verified_fact') return 'advisory';
    return s;
  }

  function normalizeIssueUpdate(iu, GM, existing) {
    iu = iu || {};
    existing = existing || {};
    var evidenceRefs = normalizeEvidenceRefs(iu, GM, existing);
    var hasEvidence = evidenceRefs.length > 0;
    var confidence = typeof iu.confidence === 'number'
      ? clamp01(iu.confidence)
      : (typeof existing.confidence === 'number' ? clamp01(existing.confidence) : (hasEvidence ? 0.55 : 0.4));
    if (!hasEvidence) confidence = Math.min(confidence, 0.45);
    var authorityLevel = hasEvidence ? clean(iu.authorityLevel || existing.authorityLevel || 'ai_analysis', 80) : 'ai_analysis';
    return {
      sourceType: clean(iu.sourceType || existing.sourceType || 'ai_analysis', 80) || 'ai_analysis',
      authorityLevel: authorityLevel || 'ai_analysis',
      confidence: confidence,
      evidenceRefs: evidenceRefs,
      basisRefs: evidenceRefs,
      generatedBy: clean(iu.generatedBy || existing.generatedBy || 'sc1.current_issues_update', 120),
      factStatus: safeFactStatus(iu.factStatus || existing.factStatus, hasEvidence)
    };
  }

  function edgeKey(edge) {
    return [edge.type, edge.src, edge.dst].join('|');
  }

  function recordIssueEdge(GM, edge) {
    if (!GM || !edge) return null;
    var type = clean(edge.type || edge.kind || 'related', 60);
    var src = issueId(edge.src || edge.from || edge.source || edge.id);
    var dst = issueId(edge.dst || edge.to || edge.target || edge.supersedes || edge.replacesId);
    if (!type || !src || !dst) return null;
    if (!Array.isArray(GM._memEdges)) GM._memEdges = [];
    var candidate = {
      id: 'issue-edge-' + clean(GM.turn || 0, 20) + '-' + clean(type + '-' + src + '-' + dst, 120).replace(/[^a-zA-Z0-9_-]+/g, '-'),
      type: type,
      src: src,
      dst: dst,
      srcRef: issueRef(src),
      dstRef: issueRef(dst),
      reason: clean(edge.reason || edge.edgeReason || '', 200),
      turn: Number(edge.turn != null ? edge.turn : (GM.turn || 0)),
      source: 'currentIssues',
      generatedBy: 'MemoryIssueGovernance'
    };
    var key = edgeKey(candidate);
    for (var i = 0; i < GM._memEdges.length; i++) {
      var old = GM._memEdges[i];
      if (old && edgeKey(old) === key) return old;
    }
    GM._memEdges.push(candidate);
    bumpEdgeRevision(GM);
    return candidate;
  }

  function createIssueResolutionEdge(GM, issueIdValue, resolutionIdValue, turn) {
    if (!GM) return null;
    var issue = issueId(issueIdValue);
    var resolution = issueId(resolutionIdValue || issue);
    if (!issue || !resolution) return null;
    if (!Array.isArray(GM._memEdges)) GM._memEdges = [];
    var candidate = {
      id: 'issue-resolution-edge-' + clean((turn != null ? turn : (GM.turn || 0)) + '-' + resolution + '-' + issue, 160).replace(/[^a-zA-Z0-9_-]+/g, '-'),
      type: 'supersedes',
      src: 'issue_resolution:' + resolution,
      dst: 'strategic_issue:' + issue,
      srcRef: issueRef(resolution),
      dstRef: issueRef(issue),
      reason: 'issue_resolution',
      turn: Number(turn != null ? turn : (GM.turn || 0)),
      source: 'currentIssues',
      generatedBy: 'MemoryIssueGovernance'
    };
    var key = edgeKey(candidate);
    for (var i = 0; i < GM._memEdges.length; i++) {
      var old = GM._memEdges[i];
      if (old && edgeKey(old) === key) return old;
    }
    GM._memEdges.push(candidate);
    bumpEdgeRevision(GM);
    return candidate;
  }

  // 只拦没有新依据、与待办或刚结案的同类简报逐字相同的 add。不按标题吞掉续报。
  function repeatedBrief(G, u) {
    if (!G || !u || u.action !== 'add' || !clean(u.title) || !clean(u.description) ||
        u.supersedes || u.replacesId || u.reason || u.edgeReason ||
        arr(u.evidenceRefs).length || arr(u.basisRefs).length || arr(u.source_refs).length) return false;
    return arr(G.currentIssues).some(function(old) {
      if (!old || old._info || old._spyReport || arr(old.choices).length) return false;
      var age = Number(G.turn) - Number(old.resolvedTurn);
      var recent = old.status === 'resolved' && old.resolvedTurn != null && age >= 0 && age <= 3;
      return (old.status === 'pending' || recent) &&
        clean(old.category || '要事') === clean(u.category || '要事') &&
        clean(old.title) === clean(u.title) && clean(old.description) === clean(u.description);
    });
  }

  // 御案和问对只读现有凭据，不重写史料、自动结案或把国库数额送到非元首视角。
  function courtReader(G) {
    var tm = root.TM, perspective = tm.PerspectiveInfer;
    if (!G || !perspective || !perspective.isSovereignMode) return '';
    var seat = tm.Seat && tm.Seat.of ? tm.Seat.of(null, G) : null;
    var info = G.playerInfo || {}, ctx = G.startContext || {}, meta = G._possessMeta;
    if (tm.Seat && !seat || !perspective.isSovereignMode(G, seat)) return '';
    function faction(info) {
      if (!info) return '';
      if (info.factionId) return String(info.factionId);
      var matches = arr(G.facs).filter(function(f) { return f && f.name === (info.factionName || info.faction); });
      return matches.length === 1 ? clean(matches[0].id) : '';
    }
    var native = ctx.schemaVersion === 'tm-start-context/1';
    var owner = native ? clean(ctx.playerFactionId) : faction(meta ? meta.origPlayerInfo : info);
    if (!owner && meta && !native) {
      var prior = arr(G.chars).filter(function(ch) { return ch && ch.id === meta.originId; });
      if (prior.length === 1) owner = faction(prior[0]);
    }
    var current = seat ? clean(seat.faction && seat.faction.id) : faction(info);
    if (!owner || current !== owner || G.guoku && G.guoku.ownerFactionId && clean(G.guoku.ownerFactionId) !== owner) return '';
    if (!seat) {
      var leader = arr(G.facs).some(function(f) { return f && clean(f.id) === owner && f.leaderId && f.leaderId === G.playerCharacterId; });
      if (!leader && info.leaderIsPlayer !== true) return '';
    }
    if (native) {
      var actor = seat && seat.character.id, world = tm.NativeWorld;
      if (!actor || actor !== (ctx.currentPlayerCharacterId || ctx.playerCharacterId) ||
          !world || !world.allowed || !world.allowed(G, 'treasury', owner, null, actor)) return '';
      var accounts = arr(G.nativeWorld && G.nativeWorld.accounts).filter(function(a) {
        return a && a.ownerFactionId === owner && a.kind === 'public' && a.resource === 'money';
      });
      if (accounts.length !== 1 || !G.guoku || accounts[0].balance !== G.guoku.money) return '';
    }
    return owner;
  }

  function seats(G, owner, match, visit) {
    if (!owner || typeof root._offWalkOfficeTree !== 'function') return;
    var state = root.TM.OfficeHolderState;
    var native = G.nativeWorld && G.nativeWorld.offices;
    var tree = native && native[owner] || G.officeTree;
    function active(row) {
      return row && row.enabled !== false && row.status !== 'abolished' &&
        (row.expiresTurn == null || G.turn < row.expiresTurn) &&
        (!row.authorityFactionId || clean(row.authorityFactionId) === owner);
    }
    root._offWalkOfficeTree(tree, function(dept) {
      if (!active(dept)) return;
      arr(dept.positions).forEach(function(p) {
        if (!active(p) || !p.name || !match(p, dept)) return;
        // 与 activeAssignments 相同的在任/可履职检查，仅查命中官职，避免每条旧报重扫整棵官树。
        var holders;
        if (state && state.read) holders = state.read(G, p).holders;
        else {
          var rows = Array.isArray(p.actualHolders) ? p.actualHolders : [{name:p.holder, characterId:p.holderId}];
          holders = rows.map(function(row) {
            var hits = arr(G.chars).filter(function(ch) {
              return ch && row && (row.characterId ? clean(ch.id) === clean(row.characterId) : row.name && row.name === ch.name);
            });
            return {row:row, char:hits.length === 1 ? hits[0] : null};
          });
        }
        holders.forEach(function(h) {
          var ch = h.char;
          if (!active(h.row) || h.row.generated === false || !ch || ch.alive === false || ch.dead ||
              ch.factionId && clean(ch.factionId) !== owner) return;
          if (state && state.availability) {
            var now = state.availability(G, ch, p);
            if (now.char !== ch || !(now.capacity > 0)) return;
          } else if (ch._imprisoned || ch.imprisoned || ch._missing || ch._exiled || ch._mourning || ch.dutyCapacity === 0) return;
          visit(p, ch, dept);
        });
      });
    });
  }

  function payNote(G, speaker) {
    var api = root.TM.MilitaryArrears;
    var owner = courtReader(G);
    if (!api || !api.paymentOrder || !api.outstanding || !api.payable || !owner) return '';
    if (speaker) {
      if (speaker._envoy || (typeof root._tmIsForeignCourtChar === 'function' && root._tmIsForeignCourtChar(speaker))) return '';
      var authorized = false;
      seats(G, owner, function(p, dept) {
        return /兵部尚书|户部尚书|军饷|军需|军费/.test((dept.name || '') + p.name + (p.duties || ''));
      }, function(p, ch) { if (ch === speaker) authorized = true; });
      if (!authorized) return '';
    }
    var last = null;
    arr(G._edictTracker).forEach(function(e) {
      var r = e && e._armyPayReceipt && api.paymentOrder(e, e._armyPayReceipt.turn);
      if (!r || !arr(r.armies).length || !(r.turn <= G.turn) || !r.feedback ||
          !r.paid || !(r.paid.money > 0 || r.paid.grain > 0 || r.paid.cloth > 0)) return;
      if (!last || r.turn >= last.turn) last = r;
    });
    if (!last) return '';
    var owed = 0, matched = 0;
    arr(G.armies).forEach(function(a) {
      if (!api.payable(G, a) || last.armies.indexOf(a.id) < 0) return;
      matched++;
      if (api.outstanding(G, a)) owed++;
    });
    if (!matched) return '';
    return '第' + last.turn + '回合回执：' + clean(last.feedback, 160) +
      (owed ? '该批现有' + owed + '军另有欠额。' : '') +
      '只据所列范围答复，不把旧欠当现欠，也不据此推断全军实领。';
  }

  function liveNote(G, issue) {
    if (!issue || issue.status !== 'pending' || issue._spyReport) return '';
    var owner = courtReader(G);
    if (!owner) return '';
    var text = [issue.title,issue.description,issue.affectedRegion].join(' '), lines = [];
    var treasury = G.guoku, stock = treasury && treasury.ledgers && treasury.ledgers.money && treasury.ledgers.money.stock;
    var unit = treasury && treasury.unit && treasury.unit.money || '';
    if (/国库|太仓|库银|国帑/.test(text) && Number.isFinite(stock) &&
        (treasury.money == null || treasury.money === stock) && (treasury.balance == null || treasury.balance === stock)) {
      lines.push('国库现存' + stock + unit);
    }
    if (/空缺|缺员|虚位|出缺|待补|未补/.test(text)) {
      var holders = [];
      seats(G, owner, function(p) { return text.indexOf(p.name) >= 0; }, function(p, ch) {
        if (holders.length < 4) holders.push(p.name + '在册：' + ch.name);
      });
      if (holders.length) lines.push(holders.join('、'));
    }
    if (/赈/.test(text) && root.EdictParser && root.EdictParser.reliefRegion) {
      var dest = root.EdictParser.reliefRegion(G, text);
      if (dest) arr(G.transferOrders).filter(function(o) {
        return o && o.purpose === 'disaster_relief' && o.fromAccount === 'guoku.money' && String(o.toRegion) === dest.id &&
          o.createTurn >= Number(issue.raisedTurn || 0) && o.createTurn <= G.turn && o.amount > 0 &&
          Number.isFinite(o.deliveredAmount) && /^(pending|transit|completed)$/.test(o.status);
      }).slice(-2).forEach(function(o) {
        lines.push('第' + o.createTurn + '回合' + dest.name + '赈银实拨' + o.amount + unit + '，实到' + o.deliveredAmount + unit);
      });
    }
    if (/军饷|欠饷|补饷|积饷/.test(text)) lines.push(payNote(G));
    var note = lines.filter(Boolean).join('；');
    return note ? '【据账核对】' + note : '';
  }

  // 正文仍给 repeatedBrief 做原样防重。若以后普通推演改了原报，旧续析仍占槽，但不附到新正文。
  function analysisNote(issue) {
    var x = issue && issue._refereeAnalysis;
    if (!x || x.issue !== issue.id || x.description !== issue.description || x.title !== issue.title ||
        !Number.isSafeInteger(x.turn) || x.turn <= issue.raisedTurn || issue.factStatus !== 'advisory_unverified' ||
        issue.generatedBy !== 'sc1.current_issues_update' || issue.status !== 'pending' ||
        arr(issue.evidenceRefs).length || arr(issue.basisRefs).length ||
        typeof x.text !== 'string' || !x.text.trim() || x.text.length > 120 || /[【】\r\n<>]/.test(x.text)) return '';
    return '\n【未核续析】' + x.text;
  }
  ns.analysisNote = analysisNote;
  function describe(G, issue) {
    var note = liveNote(G, issue);
    return (note ? note + '\n【旧报】' : '') + (issue.description || '') + analysisNote(issue);
  }

  ns.liveNote = liveNote;
  ns.describe = describe;
  ns.payNote = payNote;
  ns.repeatedBrief = repeatedBrief;
  ns.issueId = issueId;
  ns.issueRef = issueRef;
  ns.normalizeIssueUpdate = normalizeIssueUpdate;
  ns.recordIssueEdge = recordIssueEdge;
  ns.createIssueResolutionEdge = createIssueResolutionEdge;
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));
