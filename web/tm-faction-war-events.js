// 势力自治事件与战事补录：把叙述收窄为有确定当事方的事实。账仍归战事、盟约的现有写口。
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

  // 不从“被拒绝”“被迫向某方宣战”猜施事。被动句中点了名的，须与 target 一致；
  // 未点名则只认“被宣战”的明确对方。拒绝、拟议、假设和不明第三方均不转账。
  // “拒绝劝降”不等于拒绝开战。只切掉确认无歧义的前句；后句须直指这一方，不猜省略、假设或第三方。
  function declaringAction(fe) {
    var text=String(fe.action || '').trim();
    var m=text.match(/^拒绝(?:对方)?(?:劝降|招降)[，,；;]?\s*(?:并|且|继而|转而|随即|随后)?\s*向([^，。；,;！!？?]+?)(?:正式|公然)?(宣战|开战)[。！!]?$/);
    return m && m[1].trim()===String(fe.target || '').trim() ? m[2] : text;
  }
  function declare(fe, write, publish) {
    var act = declaringAction(fe), outcome = String(fe.result || '');
    if (/未被|未遭|没有|并非|并未|未能|未果|未成|失败|未遂|未获准|作罢|不允|遭拒|被拒|拒绝|不予|劝阻|企图|传闻|谣传|假如|倘若|拟议|是否/.test(act + '；' + outcome)) return 'war not declared';
    var actor = side(fe.actor), target = side(fe.target);
    if (!actor || fe.target && !target) return 'unknown war parties';
    var pass = act.match(/^([^，。；,;！!？?]*?)(?:被|遭到?)([^，。；,;！!？?]*?)(?:正式|突然|公然)?(?:宣战|开战)/);
    if (pass) {
      if (pass[1].trim() && pass[1].trim() !== actor.name) return 'ambiguous defender';
      var named = pass[2].trim();
      var aggressor = named ? side(named) : target;
      if (!aggressor || target && target !== aggressor) return 'ambiguous attacker';
      target = actor; actor = aggressor;
    } else if (/(被|遭)[^，。；,;！!？?]*(宣战|开战)/.test(act)) return 'ambiguous war direction';
    if (!target || actor === target) return 'missing or identical war parties';

    var breach = typeof fe.breach === 'string' ? fe.breach.trim() : '';
    if (!breach && /撕毁(?:停战|和约|盟约|条约)|背弃(?:停战|和约|盟约|条约)|背约|毁约|背盟/.test(act)) breach = act;
    var row = { attacker: actor.name, defender: target.name, casusBelli: fe.casusBelli, reason: String(fe.action).trim(), breach: breach, region: fe.region };
    // 审查写口自带整批事务；自治事件没有。这里只包自治事件，通知在事务提交后发。
    var result = commit(write, row);
    if (result === true) publish(row);
    return result;
  }
  // 新输出用结构化种类、状态；正文不再是选择写口的依据。
  var PACT_KINDS = ['truce', 'alliance', 'trade', 'marriage'];
  // 正文只否决明确针对这份条约的矛盾；“税率尚未议定”不是“互市条约未生效”。
  var PACT_TERMS = {
    truce: /停战|休战|议和|讲和|和约|罢兵/,
    alliance: /同盟|盟约|结盟/,
    trade: /互市|开市|通商/,
    marriage: /和亲|婚约|成亲/
  };
  var PACT_VETO_AFTER = /(?:被拒|遭拒|作罢|告吹|未成|无果|破裂|(?:尚|仍)?待(?:批准|议定|商议)|尚需(?:批准|商议)|(?:尚|并|仍|暂)?未(?:能|曾)?(?:正式|即时)?(?:生效|签订|签署|达成|议定|批准)|(?:仍在|尚在|正在|继续)(?:协商|商议|商讨|磋商|交涉))/;
  var PACT_VETO_BEFORE = /(?:拒绝|反对|不(?:允|同意|批准)|没有|(?:尚|并|仍|暂)?未(?:能|曾)?|仅(?:在)?(?:商议|讨论|磋商))(?:正式|最终|即时)?(?:达成|议定|签订|签署|缔结|落实|批准|同意|实行|开始)?(?:关于|有关)?/;
  function compileVeto(subject) {
    // The accord must be adjacent to its qualifier. “互市税率/日期尚未议定”
    // and “互市条约仍待批准” are different grammatical subjects.
    return new RegExp('(?:' + subject + ')(?:本身|一事|一案)?(?:' + PACT_VETO_AFTER.source + ')|' +
      '(?:' + PACT_VETO_BEFORE.source + ')(?:' + subject + ')(?=$|本身|一事|之事|之议|谈判|方案|生效|告吹|作罢)');
  }
  var GENERIC_VETO = compileVeto('条约|协定|协议|约书|签约|缔约|成约');
  var PACT_VETO = {};
  PACT_KINDS.forEach(function(kind) {
    PACT_VETO[kind] = compileVeto('(?:' + PACT_TERMS[kind].source + ')(?:条约|协定|协议|约定|条款|文书|谈判)?');
  });
  // 兼容旧推演记录：只认单条完整的成约动作或明确答允，不从“讨论停战”“通报同盟军”等字眼推断。
  var LEGACY_COMPLETE = [
    ['truce', /^(?:(?:约定|同意)停战|议和告成|罢兵休战|(?:签订|签署|缔结|达成)(?:(?:停战|休战)(?:协定|条约|约定|协议|条款)?|和约|和议))$/],
    ['alliance', /^(?:缔结同盟|(?:签订|签署|缔结|订立)(?:同盟(?:协定|协议|条约|条款)?|盟约))$/],
    ['trade', /^(?:开(?:设|通)互市|准许互市|(?:签订|签署|缔结|达成)互市(?:协定|协议|条约|条款)?)$/],
    ['marriage', /^(?:成亲|(?:签订|签署|缔结|达成)和亲(?:协定|协议|条约|婚约)?)$/]
  ];
  var LEGACY_REQUEST = [
    ['truce', /^(?:停战|讲和|请求停战|请求讲和|遣使求和|遣使讲和)$/],
    ['alliance', /^(?:结盟|请求结盟|请求缔结同盟)$/],
    ['trade', /^(?:请求互市|请求开设互市)$/],
    ['marriage', /^(?:和亲|请求和亲|遣使求亲)$/]
  ];
  function narrowClause(text, fe) {
    var clause = text.trim().replace(/[。！!]+$/, '');
    var actor = typeof fe.actor === 'string' ? fe.actor.trim() : '';
    var target = typeof fe.target === 'string' ? fe.target.trim() : '';
    if (actor && target && clause.indexOf(actor + '与' + target) === 0) clause = clause.slice(actor.length);
    if (target && clause.indexOf('与' + target) === 0) clause = clause.slice(target.length + 1);
    return clause.trim().replace(/^(?:双方|两国|两方)\s*/, '').replace(/^(?:已经|已)\s*/, '').replace(/^正式\s*/, '');
  }
  function matchPact(table, text) {
    for (var i = 0; i < table.length; i++) if (table[i][1].test(text)) return table[i][0];
    return null;
  }
  function contradictsPact(kind, outcome, fe) {
    return outcome.split(/[，,。；;！!？?]/).some(function(text) {
      var clause = narrowClause(text.trim().replace(/^(?:但是|但|然而|不过)/, ''), fe);
      var target = typeof fe.target === 'string' ? fe.target.trim() : '';
      if (target && clause.indexOf(target) === 0) clause = clause.slice(target.length).trim();
      if (PACT_VETO[kind].test(clause)) return true;
      if (PACT_KINDS.some(function(other) { return other !== kind && PACT_TERMS[other].test(clause); })) return false;
      return GENERIC_VETO.test(clause) ||
        /^(?:(?:被|遭)拒(?:绝)?|拒之|不允|不成|不准|不予批准|未成|未果|作罢|无果|暂无定论|尚无共识|谈判(?:破裂|无果)|(?:尚|仍|暂|并)?未(?:能|曾)?(?:正式|即时)?(?:议定|答复|生效|获批|批准|签订|签署|达成)|(?:仍在|尚在|正在|继续)(?:协商|商议|商讨|磋商|交涉)|仅(?:交换意见|商议|讨论|磋商))$/.test(clause);
    });
  }
  function pactOutcome(fe) {
    var outcome = String(fe.result || '').trim();
    if (Object.prototype.hasOwnProperty.call(fe, 'diplomaticOutcome')) {
      var op = fe.diplomaticOutcome;
      return op && typeof op === 'object' && !Array.isArray(op) &&
        op.state === 'effective' && PACT_KINDS.indexOf(op.kind) >= 0 && outcome && !contradictsPact(op.kind, outcome, fe) ? op.kind : null;
    }
    var action = narrowClause(String(fe.action || ''), fe), result = narrowClause(outcome, fe);
    var complete = matchPact(LEGACY_COMPLETE, action);
    // An explicitly signed legacy action can itself be the result; a generic label or proposal cannot.
    if (complete) return contradictsPact(complete, outcome, fe) ? null : complete;
    var kind = matchPact(LEGACY_REQUEST, action);
    var other = typeof fe.target === 'string' ? fe.target.trim() : '';
    if (!kind || !outcome || !other || contradictsPact(kind, outcome, fe)) return null;
    if (matchPact(LEGACY_COMPLETE, result) === kind) return kind;
    // 只有本次磋商明确的相对方答允才算；“使者返程”“使者宣称成功”都不是答允。
    if (outcome.indexOf(other) !== 0) return null;
    var parts = outcome.slice(other.length).trim().replace(/[。！!]+$/, '').split(/[，,；;]/);
    if (!/^(?:许之|应允|同意|允准|照准)$/.test(parts[0].trim()) || parts.length > 2) return null;
    if (parts.length === 2 && !(kind === 'truce' && /^(?:罢兵|息兵|休兵)$/.test(narrowClause(parts[1], fe))) &&
        matchPact(LEGACY_COMPLETE, narrowClause(parts[1], fe)) !== kind) return null;
    return kind;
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

  // 二审补录不默认玩家是另一方。开战须两方明确；收战或挂战报只认全部条件唯一指向的在战记录。
  function reconcile(w) {
    var apply = TM.Endturn.AI.apply;
    if (w.action === 'start') {
      if (!side(w.attacker) || !side(w.defender) || w.warId || (w.enemy && w.enemy !== w.attacker && w.enemy !== w.defender)) return '补录开战须明确双方，不能指定已有战号';
      if (w.casusBelli && !CasusBelliSystem.findCB(w.casusBelli)) return '宣战由头不明';
      var opened = apply.routeFactionEventWar({ actor: w.attacker.trim(), target: w.defender.trim(), action: '宣战', casusBelli: w.casusBelli, region: w.region });
      if (opened === true) return true;
      return '补录开战未成：' + (opened === 'breach not declared' ? '有约或停战期未满，未明示背约' : opened);
    }
    if (w.action !== 'end' && w.action !== 'battle') return '不明战事动作';
    if (!(w.warId || w.enemy || w.attacker && w.defender)) return '战事缺编号或双方';
    var active = Array.isArray(GM.activeWars) ? GM.activeWars : [];
    var matches = active.filter(function(war) {
      if (!war || war.endedTurn != null || /^(ended|peace|surrender|closed)$/.test(war.status)) return false;
      if (!war.attacker || !war.defender || war.attacker === war.defender) return false;
      return (!w.warId || war.id === w.warId) && (!w.attacker || war.attacker === w.attacker) &&
        (!w.defender || war.defender === w.defender) && (!w.enemy || war.attacker === w.enemy || war.defender === w.enemy);
    });
    if (matches.length !== 1) return matches.length ? '战事目标不唯一' : '无匹配的在战记录';
    var war = matches[0];
    if (!side(war.attacker) || !side(war.defender)) return '战事双方认不准';
    if (w.action === 'end') {
      return commit(function() {
        CasusBelliSystem.endWar(war);
        return GM.activeWars.indexOf(war) < 0 ? true : '未能了结战事';
      });
    }
    if (!Array.isArray(war.battles)) war.battles = [];
    war.battles.push({ turn:GM.turn, region:w.region, outcome:w.outcome || 'stalemate', casualties:w.casualties, reason:w.reason });
    return true;
  }

  TM.FactionWarEvents = { declaringAction:declaringAction, declare: declare, pactOutcome: pactOutcome, pact: pact, reconcile: reconcile };
})(typeof window !== 'undefined' ? window : globalThis);
