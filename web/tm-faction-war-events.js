// 势力自治事件里的条约：照写明的种类、状态立约。账仍归战事、盟约的现有写口。
(function(root) {
  'use strict';
  var TM = root.TM = root.TM || {};
  function side(name) {
    var value = typeof name === 'string' ? name.trim() : '';
    if (!value || !Array.isArray(GM.facs)) return null;
    var found = GM.facs.filter(function(f){ return f && f.name === value; });
    return found.length === 1 && !found[0].destroyed && !found[0].extinct ? found[0] : null;
  }
  function commit(write, row) {
    var result = TM.AIChange.WriteGuards.runAtomicMutation(function() {
      var applied = write(row);
      return applied === true ? { ok: true } : { ok: false, reason: applied };
    });
    return result.ok ? true : result.reason;
  }

  // 成没成约只看 diplomaticOutcome 写的种类、状态；行为和结果的字句照录进事件簿，不从里头认。
  var PACT_KINDS = ['truce', 'alliance', 'trade', 'marriage'];
  function pactOutcome(fe) {
    var op = fe && fe.diplomaticOutcome;
    return op && typeof op === 'object' && op.state === 'effective' && PACT_KINDS.indexOf(op.kind) >= 0 ? op.kind : null;
  }

  // 自治叙事不是另一份独立签署。已有同种有效约的，不改起止时间、约文和签署人。
  function pact(fe, kind, warsBetween) {
    var a = side(fe.actor), b = side(fe.target);
    if (!a || !b || a === b) return 'missing or ambiguous pact parties';
    var row = { from:a.name, fromId:a.id, to:b.name, toId:b.id, pact:kind, reason:fe.action, terms:fe.terms };
    var apply = TM.Endturn.AI.apply;
    if (warsBetween(a.name, b.name).length) {
      return kind === 'truce' ? commit(apply.landFactionWarPeace, row) : 'at war';
    }
    var type = TreatySystem.typeOf(kind);
    if (!type) return 'pact type unknown';
    var existing = TreatySystem.between(a.name,b.name).some(function(t) {
      // 老势力自行结的约里 type 是关系种类；有中文标题的须照标题认。
      return TreatySystem.nameOf(t) === type.name || (!t.title && (t.type === kind || t.type === type.id));
    });
    if (existing) return 'pact already active';
    if (row.terms == null) row.terms = type.terms == null ? {} : type.terms;
    return commit(apply.landFactionPactMake, row);
  }

  TM.FactionWarEvents = { pactOutcome: pactOutcome, pact: pact };
})(typeof window !== 'undefined' ? window : globalThis);
