// tm-courier-letters.js — 驿递私信通用状态机（真送达、不替人编回信、按日投递、回信走实程）
//
// 职责：
//   1. 统一维护信件完整生命周期（朝代中立、剧本中立、各方对称）：
//      blocked → traveling(in_transit) → delivered(delivered_awaiting_decision)
//      → [收件人独立决定] → reply_in_transit(新回函 traveling) → replied(回函抵达原发件人信箱)
//                         或 no_reply(明示不复 / 收件人亡故失联受限)
//      途中有追回(recalled)、截获(intercepted / intercepted_forging)。
//   2. 严格限知：在途期间收件人零记忆、零好感变动、不可提前回信；送达当场只给真实收件人（按唯一 ID）
//      记一次签收记忆（_noMirror: true），绝不给同名人物或发件人镜像。
//   3. 绝不替人编回信：真实驿递模式下（启用即时时钟、启用新裁判线、显式 authenticCourierLetters 或
//      信件标 _courierMode === 'authentic'），送达后停在 delivered（待收件人决断），绝不自动伪造回信；
//      收件人须基于在世且未受限的真实身份独立决定回信（submitReply）或不回（declineReply），
//      回信作为一封新的实程驿递信走原路寄回原发件人信箱。
//   4. 按日投信（演0）：挂入 TM.Clock.stepDay（在时间线到期之前执行），按日序逐日投递在途信件与待入队来函，
//      并在玩家收到新信或回函时经未读计数触发时钟自动暂停（autoPause.interaction）。
//   5. 信归本人（12-28）：他写过的、收到过的信登记进本人言行（TM.OwnRecord），下回不论在哪个场合扮他都读得到；
//      同一个人同一时刻只开一次酌覆，几封信到了，一封一封地想，后一封看得见前一封怎么答的。
(function (global) {
  'use strict';

  var TM = global.TM = global.TM || {};

  var PHASES = Object.freeze({
    BLOCKED: 'blocked',
    IN_TRANSIT: 'in_transit',
    DELIVERED_AWAITING_DECISION: 'delivered_awaiting_decision',
    REPLY_IN_TRANSIT: 'reply_in_transit',
    REPLIED: 'replied',
    NO_REPLY: 'no_reply',
    INTERCEPTED: 'intercepted',
    RECALLED: 'recalled'
  });

  var EMO_MAP = Object.freeze({
    edict: '敬', secret_edict: '惧', secret_decree: '惧', military_order: '惧', summons: '敬',
    inquiry: '平', encouragement: '喜', reprimand: '惧',
    personal: '喜', greeting: '喜', consolation: '哀', condolence: '哀',
    appointment: '敬', promotion: '喜', dismissal: '怒',
    formal_edict: '敬', diplomatic: '平', diplomatic_dispatch: '平', gift: '喜'
  });

  function str(v) { return v == null ? '' : String(v).trim(); }
  function arr(v) { return Array.isArray(v) ? v : []; }

  function dpvOf(G) {
    if (typeof global._getDaysPerTurn === 'function') {
      var d = Number(global._getDaysPerTurn());
      if (isFinite(d) && d > 0) return d;
    }
    var gDpv = G && G.time && Number(G.time.daysPerTurn);
    if (isFinite(gDpv) && gDpv > 0) return gDpv;
    var pDpv = global.P && global.P.time && Number(global.P.time.daysPerTurn);
    return (isFinite(pDpv) && pDpv > 0) ? pDpv : 30;
  }

  function nowDayOf(G, explicitDay) {
    if (typeof explicitDay === 'number' && isFinite(explicitDay)) return explicitDay;
    if (TM.SimTime && typeof TM.SimTime.read === 'function' && TM.SimTime.read(G)) {
      return Number(TM.SimTime.now(G)) || 0;
    }
    if ((!G || G === global.GM) && typeof global.getCurrentGameDay === 'function') {
      var d = Number(global.getCurrentGameDay());
      if (isFinite(d)) return d;
    }
    return Math.max(0, (Number(G && G.turn) || 1) - 1) * dpvOf(G);
  }

  function arrivalDayOf(letter, G) {
    if (!letter) return Infinity;
    if (typeof letter._deliveryDay === 'number' && isFinite(letter._deliveryDay)) return letter._deliveryDay;
    if (typeof letter.deliveryTurn === 'number' && isFinite(letter.deliveryTurn)) {
      return (letter.deliveryTurn - 1) * dpvOf(G);
    }
    return Infinity;
  }

  function replyArrivalDayOf(letter, G) {
    if (!letter) return Infinity;
    if (typeof letter._replyDay === 'number' && isFinite(letter._replyDay)) return letter._replyDay;
    if (typeof letter.replyTurn === 'number' && isFinite(letter.replyTurn)) {
      return (letter.replyTurn - 1) * dpvOf(G);
    }
    return arrivalDayOf(letter, G) + Math.max(7, dpvOf(G));
  }

  function nextId(prefix) {
    if (typeof global.uid === 'function') return global.uid();
    return (prefix || 'lt') + '_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7);
  }

  function isAuthenticMode(G, cfg, letter) {
    if (letter && letter._courierMode === 'authentic') return true;
    if (letter && letter._courierMode === 'legacy') return false;
    cfg = cfg || global.P || {};
    var conf = cfg.conf || {};
    if (conf.authenticCourierLetters === true) return true;
    if (conf.authenticCourierLetters === false) return false;
    if (G && G.clock && G.clock.enabled === true) return true;
    if (TM.Referee && TM.Referee.Harness && typeof TM.Referee.Harness.isEnabled === 'function' && TM.Referee.Harness.isEnabled(cfg)) {
      return true;
    }
    return false;
  }

  function resolveChar(G, charId, charName) {
    var chars = arr(G && G.chars);
    var idKey = str(charId);
    if (idKey) {
      var byId = chars.filter(function (c) { return c && str(c.id) === idKey; });
      return byId.length === 1 ? byId[0] : null;
    }
    var nameKey = str(charName);
    if (!nameKey) return null;
    var byName = chars.filter(function (c) { return c && str(c.name) === nameKey; });
    if (byName.length === 1) return byName[0];
    if (byName.length > 1) return null; // 同名且无稳定 ID 时绝不猜人
    if ((!G || G === global.GM) && typeof global.findCharByName === 'function') {
      return global.findCharByName(nameKey) || null;
    }
    return null;
  }

  function isAlive(ch) {
    return !!ch && ch.alive !== false && ch.dead !== true;
  }

  function canActAsRecipient(ch) {
    return isAlive(ch) && !ch._imprisoned && !ch.imprisoned && !ch._missing && !ch.missing;
  }

  function currentPlayerChar(G) {
    if (TM.Player && typeof TM.Player.getCharacter === 'function') {
      var pc = TM.Player.getCharacter(G);
      if (pc) return pc;
    }
    var pid = str((G && G.playerCharacterId) || (G && G.playerInfo && G.playerInfo.characterId));
    var chars = arr(G && G.chars);
    if (pid) {
      var found = chars.find(function (c) { return c && str(c.id) === pid; });
      if (found) return found;
    }
    return chars.find(function (c) { return c && c.isPlayer; }) || null;
  }

  function isPlayerControlled(G, ch) {
    if (!ch) return false;
    var pc = currentPlayerChar(G);
    if (!pc) return false;
    if (pc.id != null && ch.id != null) return str(pc.id) === str(ch.id);
    return pc === ch;
  }

  function playerRoute(G) {
    if (typeof global._ltPlayerRoute === 'function') {
      return global._ltPlayerRoute(G);
    }
    var pc = currentPlayerChar(G);
    var pid = str(pc && pc.id);
    var pName = str(pc && pc.name);
    function route(l) {
      if (!l) return '';
      var fromId = str(l.fromId || l.senderId);
      var toId = str(l.toId || l.recipientId);
      if (pid && fromId && fromId === pid) return 'out';
      if (!fromId && str(l.from) === '玩家') return 'out';
      if (/^(blocked|intercepted|intercepted_forging|recalled|undelivered)$/.test(l.status || '') || l._deliveryOutcome === 'recipient_unavailable') return '';
      if (pid && toId && toId === pid) return 'in';
      if (!toId && ((pName && str(l.to) === pName) || str(l.to) === '玩家')) return 'in';
      return '';
    }
    route.playerId = pid || undefined;
    route.playerName = pName || '玩家';
    route.readable = function (l) {
      var dir = route(l);
      return dir === 'in' && (l.status === 'traveling' || l.status === 'undelivered' || l._deliveryOutcome === 'recipient_unavailable') ? '' : dir;
    };
    return route;
  }

  function calcTravelDays(fromLoc, toLoc, urgency, sendMode) {
    var days = 5;
    if (typeof global.calcLetterDays === 'function') {
      try {
        days = Number(global.calcLetterDays(fromLoc, toLoc, urgency || 'normal'));
      } catch (_e) { /* 路程计算异常时使用默认日数 */ days = 5; }
    }
    if (!isFinite(days) || days < 1) days = 5;
    if (sendMode === 'secret_agent') days = Math.ceil(days * 1.5);
    return Math.max(1, Math.ceil(days));
  }

  function phaseOf(letter, G) {
    if (!letter) return '';
    var linked = (letter._replyLetterId && G)
      ? arr(G.letters).find(function (x) { return x && x.id === letter._replyLetterId; })
      : null;
    if (linked) {
      if (linked.status === 'recalled' || linked._courierPhase === PHASES.RECALLED) return PHASES.DELIVERED_AWAITING_DECISION;
      if (linked.status === 'intercepted' || linked.status === 'intercepted_forging' || linked.status === 'undelivered' ||
          linked._courierPhase === PHASES.INTERCEPTED || linked._isForged || linked._deliveryOutcome === 'recipient_unavailable') {
        return PHASES.NO_REPLY;
      }
      if (linked.status === 'delivered' || linked.status === 'returned') return PHASES.REPLIED;
      if (linked.status === 'traveling') return PHASES.REPLY_IN_TRANSIT;
    }
    if (letter._courierPhase) return letter._courierPhase;
    if (letter.status === 'blocked') return PHASES.BLOCKED;
    if (letter.status === 'recalled') return PHASES.RECALLED;
    if (letter.status === 'intercepted' || letter.status === 'intercepted_forging') return PHASES.INTERCEPTED;
    if (letter.status === 'undelivered') return PHASES.NO_REPLY;
    if (letter.status === 'traveling') return PHASES.IN_TRANSIT;
    if (letter.status === 'replying') return PHASES.REPLY_IN_TRANSIT;
    if (letter._repliedByLetterId || (letter.status === 'returned' && str(letter.reply))) return PHASES.REPLIED;
    if (letter._replyLetterId) return PHASES.REPLY_IN_TRANSIT;
    if (letter._replyDeclined || letter._deliveryOutcome === 'recipient_unavailable' ||
        letter._deliveryOutcome === 'recipient_constrained' || letter._deliveryOutcome === 'reply_recipient_unavailable' ||
        letter._deliveryOutcome === 'reply_intercepted') {
      return PHASES.NO_REPLY;
    }
    if (letter.status === 'delivered' || letter.status === 'returned') return PHASES.DELIVERED_AWAITING_DECISION;
    return '';
  }

  function statusText(letter, direction, G) {
    if (!letter) return '';
    var phase = phaseOf(letter, G);
    if (phase === PHASES.BLOCKED) return '中书门下阻止，未能下达';
    if (phase === PHASES.RECALLED) return '信使已追回';
    if (letter.status === 'intercepted') return '信使失踪' + (letter.interceptedBy ? '·疑为' + letter.interceptedBy + '所为' : '');
    if (letter.status === 'intercepted_forging') return '回函在途……（按：原信使疑被' + (letter.interceptedBy || '敌方') + '所截·此回函真伪存疑）';
    if (phase === PHASES.IN_TRANSIT) {
      if (letter._recallSent) return '追回信使已派出';
      var now = nowDayOf(G);
      var arrDay = arrivalDayOf(letter, G);
      if (isFinite(arrDay)) {
        if (now > arrDay + 15) return '信使逾期未归（已超 ' + Math.round(now - arrDay) + ' 天）';
        var rem = arrDay - now;
        if (rem <= 0) return '信使在途…… 即将抵达';
        return '信使在途…… 约 ' + Math.ceil(rem) + ' 天后送达';
      }
      return '信使在途……';
    }
    if (direction === 'in') {
      if (letter._deliveryOutcome === 'recipient_unavailable') return '原收件人已故，此函未能交付';
      if (letter._deliveryOutcome === 'reply_recipient_unavailable') return '原寄件人已故，回函未能交付';
      if (letter._deliveryOutcome === 'reply_intercepted') return '回函信使在途失踪，未能抵达';
      if (phase === PHASES.REPLY_IN_TRANSIT) return '回函在途……';
      if (phase === PHASES.REPLIED || letter._repliedByLetterId) return '来函已复';
      if (letter._playerReplied) return '来函已复';
      if (letter._recalledReplyId && !letter._replyLetterId && !letter._repliedByLetterId) return '回函已追回，仍待作复';
      return '来函已收';
    }
    if (phase === PHASES.NO_REPLY) {
      if (letter._deliveryOutcome === 'reply_recipient_unavailable') return '原寄件人已故，回函未能交付';
      if (letter._deliveryOutcome === 'reply_intercepted') return '回函信使在途失踪，未能抵达';
      if (letter._deliveryOutcome === 'recipient_unavailable') return '收件人已故或去向不明，未能交付';
      if (letter._deliveryOutcome === 'recipient_constrained') return '信函已递抵，然收件人受制难复';
      return '对方已收阅，暂未作复';
    }
    if (phase === PHASES.REPLY_IN_TRANSIT) return '对方已作复，回函在途……';
    if (phase === PHASES.REPLIED) {
      var note = G && G._courierStatus && G._courierStatus[letter.id];
      return note || '对方回函已抵达';
    }
    if (phase === PHASES.DELIVERED_AWAITING_DECISION) {
      if (letter.isOpening || letter._fromOpeningLetter) return '已送达';
      if (letter._recalledReplyId && !letter._replyLetterId && !letter._repliedByLetterId) return '回函信使已追回，仍待对方酌覆';
      return '已送达，待对方酌覆';
    }
    return '';
  }

  /**
   * 本人写过的、真收到的信（按稳定编号认人；没有编号的旧信照唯一姓名认）。信就存在 GM.letters 里，不另抄一份。
   * 截获、追回、在途，写信的人都照样记得自己写了什么；收信的人只有真送到了才算。
   */
  function ownLetters(G, ch) {
    var cid = str(ch && ch.id), name = str(ch && ch.name), rows = [];
    var unique = !!name && arr(G && G.chars).filter(function (c) { return c && str(c.name) === name; }).length === 1;
    function me(id, label) { return str(id) ? !!cid && str(id) === cid : unique && str(label) === name; }
    arr(G && G.letters).forEach(function (l) {
      if (!l || !str(l.id) || !str(l.content) || (l._sid && G.sid && l._sid !== G.sid)) return;
      var ref = 'letter:' + str(l.id), got = l.status === 'delivered' || l.status === 'returned' || l.status === 'replying';
      if (l._deliveryOutcome === 'recipient_unavailable') got = false;
      var gotDay = l._deliveredDay != null ? l._deliveredDay : l._deliveryDay, gotTurn = l._deliveredTurn || l.deliveryTurn;
      if (me(l.fromId || l.senderId, l.from)) {
        rows.push({
          ref: ref, day: l._sentDay, turn: l.sentTurn, mine: true, head: '致' + (str(l.to) || '某人') + '书', text: l.content,
          mark: l.status === 'recalled' ? '已追回' : '',
          knowers: got ? [{ id: str(l.toId), name: str(l.to), via: '收信', from: name, day: gotDay }] : []
        });
        return;
      }
      if (!got || !me(l.toId || l.recipientId, l.to)) return;
      var writer = str(l.from) || '来人', oldReply = str(l.reply) && !l._isForged ? str(l.reply) : '';
      var knowers = [{ id: str(l.fromId), name: writer, via: '写信', day: l._sentDay }];
      rows.push({
        ref: ref, day: gotDay, turn: gotTurn, mine: false, head: '收' + writer + '来书', text: l.content, knowers: knowers,
        mark: l._replyDeclined ? '决意不复' + (str(l._replyDeclinedReason) ? '，缘由：' + str(l._replyDeclinedReason) : '')
          : l._replyLetterId || oldReply ? '已复' : l._heldUntilDay != null ? '压着没批' + (l._heldReason ? '，' + l._heldReason : '') : l._courierPhase === PHASES.DELIVERED_AWAITING_DECISION && l._replyExpected !== false ? '还没作复' : ''
      });
      // 旧式信件的回书写在原信上
      if (oldReply) rows.push({ ref: ref + ':reply', day: gotDay, turn: gotTurn, mine: true, head: '复' + writer + '书', text: oldReply, knowers: knowers });
    });
    return rows;
  }
  if (TM.OwnRecord && typeof TM.OwnRecord.register === 'function') TM.OwnRecord.register('letters', ownLetters);

  function recordDeliveryReceipt(G, letter, recipient) {
    if (!letter || letter._receiptRecorded || !recipient || !isAlive(recipient)) return false;
    letter._receiptRecorded = true;
    var nms = global.NpcMemorySystem;
    if (!nms || typeof nms.remember !== 'function') return true;
    try {
      var types = (typeof global.LETTER_TYPES === 'object' && global.LETTER_TYPES) || {};
      var typeLabel = (types[letter.letterType] && types[letter.letterType].label) || '来函';
      var urgLabel = letter.urgency === 'extreme' ? '八百里加急' : letter.urgency === 'urgent' ? '加急' : '驿递';
      var subj = letter.subjectLine ? ('《' + String(letter.subjectLine).slice(0, 20) + '》') : '';
      var body = String(letter.content || '').replace(/<[^>]+>/g, '').slice(0, 80);
      var writer = (letter.fromId && letter.from !== '玩家') ? letter.from : (letter._senderSovereign === false ? (letter.from || '寄信人') : '天子');
      var memTxt = '收' + writer + '亲笔' + typeLabel + '(' + urgLabel + ')' + subj + '：' + body;
      var emo = EMO_MAP[letter.letterType] || '敬';
      var weight = letter.urgency === 'extreme' ? 8 : letter.urgency === 'urgent' ? 7 : 6;
      nms.remember(recipient.name, memTxt, emo, weight, writer, {
        characterRef: recipient,
        _noMirror: true,
        type: 'letter',
        sourceId: 'letter:' + str(letter.id) + ':in',
        source: 'witnessed',
        credibility: 100
      });
    } catch (err) {
      if (TM.errors && typeof TM.errors.captureSilent === 'function') TM.errors.captureSilent(err, 'courier:receipt-memory');
    }
    return true;
  }

  function syncParentOnReplyArrival(G, replyLetter, nowDay) {
    if (!G || !replyLetter || !replyLetter._replyingTo) return;
    var parent = arr(G.letters).find(function (x) { return x && x.id === replyLetter._replyingTo; });
    if (!parent) return;
    parent._courierPhase = PHASES.REPLIED;
    parent._repliedByLetterId = replyLetter.id;
    parent._replyDeliveredDay = nowDay;
    if (!G._courierStatus) G._courierStatus = {}; // arch-ok TM.CourierLetters records courier receipt note
    G._courierStatus[parent.id] = '信使回报：' + (replyLetter.from || parent.to || '对方') + '回函已抵。'; // arch-ok TM.CourierLetters records courier receipt note
  }

  function syncParentOnReplyUndelivered(G, replyLetter, nowDay, reason) {
    if (!G || !replyLetter || !replyLetter._replyingTo) return;
    var parent = arr(G.letters).find(function (x) { return x && x.id === replyLetter._replyingTo; });
    if (!parent) return;
    parent._courierPhase = PHASES.NO_REPLY;
    parent._deliveryOutcome = reason === 'recipient_unavailable' ? 'reply_recipient_unavailable' : 'reply_undelivered';
    parent._replyFailedDay = nowDay;
    if (!G._courierStatus) G._courierStatus = {}; // arch-ok TM.CourierLetters records undeliverable reply note
    G._courierStatus[parent.id] = '信使回报：原寄件人已故或去向不明，回函未能交付。'; // arch-ok TM.CourierLetters records undeliverable reply note
  }

  function syncParentOnReplyStopped(G, replyLetter, nowDay, kind) {
    if (!G || !replyLetter || !replyLetter._replyingTo) return;
    var parent = arr(G.letters).find(function (x) { return x && x.id === replyLetter._replyingTo; });
    if (!parent) return;
    if (!G._courierStatus) G._courierStatus = {}; // arch-ok TM.CourierLetters records stopped reply note
    if (kind === 'recalled') {
      if (parent._replyLetterId === replyLetter.id) delete parent._replyLetterId;
      parent._recalledReplyId = replyLetter.id;
      parent._playerReplied = false;
      parent._courierPhase = PHASES.DELIVERED_AWAITING_DECISION;
      G._courierStatus[parent.id] = '回函信使已追回，原函仍待酌覆。'; // arch-ok TM.CourierLetters records recalled reply note
      return;
    }
    if (kind === 'intercepted') {
      parent._courierPhase = PHASES.NO_REPLY;
      parent._deliveryOutcome = 'reply_intercepted';
      parent._replyFailedDay = nowDay;
      G._courierStatus[parent.id] = '信使回报：回函信使在途失踪，未能抵达。'; // arch-ok TM.CourierLetters records intercepted reply note
    }
  }

  function announcePlayerArrival(G, letter, route, opts) {
    if (!letter || letter._arrivalAnnounced) return;
    letter._arrivalAnnounced = true;
    var turn = Number(G && G.turn) || 1;
    var ad = (typeof global.getTSText === 'function') ? global.getTSText(turn) : '';
    var isReply = !!letter._replyingTo;
    if (typeof global.addEB === 'function') {
      global.addEB('传书', (letter.from || '远方') + (isReply ? '的回函已送达' : '的来函已送达'));
    }
    if (TM.Qiju && typeof TM.Qiju.recordEntry === 'function') {
      TM.Qiju.recordEntry({
        turn: turn,
        date: ad,
        content: isReply
          ? ('【鸿雁传书】收到' + (letter.from || '远方') + '回函。')
          : ('【鸿雁传书】收到' + (letter.from || '远方') + '自' + (letter.fromLocation || '远方') + '来函。')
      });
    }
    if (letter._suggestion && typeof global._ltAddSuggestion === 'function') {
      global._ltAddSuggestion(letter, letter._suggestion, route, true);
    }
    if (!(opts && opts.silent) && typeof global.toast === 'function') {
      try {
        global.toast(isReply ? ('鸿雁：收到' + (letter.from || '') + '回函') : ('鸿雁：收到' + (letter.from || '') + '来函'));
      } catch (_tErr) { /* 无界面环境跳过提示 */ }
    }
  }

  /**
   * 将一封在途信推进到真送达（或截获）。
   * 真实驿递模式下绝不替收件人编造回信；仅停在 delivered_awaiting_decision，由收件人独立决定。
   */
  function deliverLetter(G, letter, opts) {
    opts = opts || {};
    if (!G || !letter || letter.status !== 'traveling') return { changed: false, outcome: 'skip' };
    var nowDay = nowDayOf(G, opts.nowDay);
    if (nowDay < arrivalDayOf(letter, G)) return { changed: false, outcome: 'in_transit' };

    var cfg = opts.P || global.P || {};
    var gMode = (cfg.conf && cfg.conf.gameMode) || '';
    var canIntercept = (gMode === 'strict_hist' || gMode === 'light_hist') && opts.skipIntercept !== true;
    if (canIntercept && !letter._interceptChecked && typeof global._ltCalcInterceptRate === 'function' && typeof global._ltDoIntercept === 'function') {
      letter._interceptChecked = true;
      var hostileFacs = opts.hostileFacs || arr(G.facs).filter(function (f) {
        return TM.Factions && typeof TM.Factions.relationTo === 'function' ? TM.Factions.relationTo(f, G) < -50 : (f && !f.isPlayer && (f.playerRelation || 0) < -50);
      });
      var rate = global._ltCalcInterceptRate(letter, hostileFacs);
      if (Math.random() < rate) {
        global._ltDoIntercept(letter, hostileFacs);
        // 真实驿递模式或回函途程遇劫：绝不生成旧式伪造回函占位，且若此信为回函则同步收尾原信，避免原信卡死「回函在途」
        if ((isAuthenticMode(G, cfg, letter) || letter._replyingTo) && letter.status === 'intercepted_forging') {
          letter.status = 'intercepted';
          delete letter._forgedReply;
        }
        letter._courierPhase = PHASES.INTERCEPTED;
        if (letter._replyingTo && (letter.status === 'intercepted' || letter.status === 'intercepted_forging')) {
          syncParentOnReplyStopped(G, letter, nowDay, 'intercepted');
        }
        return { changed: true, outcome: 'intercepted' };
      }
    }

    var route = opts.route || playerRoute(G);
    var dir = route(letter);
    letter._deliveredDay = nowDay;
    letter._deliveredTurn = Number(G.turn) || 1;

    // 1. 发给当前玩家所扮角色的来函或回函（原寄件人/当前视角角色已故时绝不标为送达或已回，亦不开放信箱正文）
    if (dir === 'in') {
      var pc = str(letter.toId) ? resolveChar(G, letter.toId, '') : currentPlayerChar(G);
      if (!isAlive(pc)) {
        letter.status = 'undelivered';
        letter._courierPhase = PHASES.NO_REPLY;
        letter._deliveryOutcome = 'recipient_unavailable';
        letter._playerRead = true;
        syncParentOnReplyUndelivered(G, letter, nowDay, 'recipient_unavailable');
        return { changed: true, outcome: 'recipient_unavailable', playerArrival: false };
      }
      letter.status = (letter._npcInitiated || letter._replyingTo) ? 'returned' : 'delivered';
      letter._courierPhase = PHASES.DELIVERED_AWAITING_DECISION;
      letter._playerRead = false;
      if (!letter._npcInitiated) recordDeliveryReceipt(G, letter, pc);
      syncParentOnReplyArrival(G, letter, nowDay);
      announcePlayerArrival(G, letter, route, opts);
      return { changed: true, outcome: 'delivered_to_player', playerArrival: true };
    }

    // 2. NPC 来函但收件人暂时不是当前视角：按期送抵，不触发当前玩家提示
    if (letter._npcInitiated) {
      var npcTarget = resolveChar(G, letter.toId, letter.to);
      if (!isAlive(npcTarget)) {
        letter.status = 'undelivered';
        letter._courierPhase = PHASES.NO_REPLY;
        letter._deliveryOutcome = 'recipient_unavailable';
        syncParentOnReplyUndelivered(G, letter, nowDay, 'recipient_unavailable');
        return { changed: true, outcome: 'recipient_unavailable' };
      }
      letter.status = 'delivered';
      recordDeliveryReceipt(G, letter, npcTarget);
      letter._deliveredToRole = str(npcTarget.officialTitle || npcTarget.title || npcTarget.role);
      letter._deliveredToLocation = str(npcTarget.location);
      syncParentOnReplyArrival(G, letter, nowDay);
      if (letter._replyingTo && letter._replyExpected === false) {
        letter._courierPhase = PHASES.REPLIED;
      } else {
        letter._courierPhase = canActAsRecipient(npcTarget) ? PHASES.DELIVERED_AWAITING_DECISION : PHASES.NO_REPLY;
        if (!canActAsRecipient(npcTarget)) letter._deliveryOutcome = 'recipient_constrained';
      }
      return { changed: true, outcome: 'delivered' };
    }

    // 3. 玩家发出的信件抵达收件人
    var rcv = resolveChar(G, letter.toId, letter.to);
    var authentic = isAuthenticMode(G, cfg, letter);
    if (!isAlive(rcv)) {
      letter.status = (!authentic && !letter.toId) ? 'delivered' : 'undelivered';
      letter._courierPhase = PHASES.NO_REPLY;
      letter._deliveryOutcome = 'recipient_unavailable';
      if (letter._replyingTo) {
        syncParentOnReplyUndelivered(G, letter, nowDay, 'recipient_unavailable');
      } else if (dir === 'out' && typeof global.addEB === 'function') {
        global.addEB('传书', '致' + (letter.to || letter.from) + '的信因收件人已故未能交付');
      }
      if (!authentic && !letter.toId && typeof global._generateLetterReply === 'function') {
        // 兼容极老的无 toId 测试夹具；有稳定 toId 或亡故收件人绝不伪造鬼魂回信
        global._generateLetterReply(letter);
      }
      return { changed: true, outcome: 'recipient_unavailable' };
    }
    letter.status = 'delivered';

    if (dir === 'out' && typeof global.addEB === 'function') {
      global.addEB('传书', '致' + (letter.to || letter.from) + '的信已送达' + (letter.toLocation || ''));
    }

    recordDeliveryReceipt(G, letter, rcv);
    letter._deliveredToRole = str(rcv.officialTitle || rcv.title || rcv.role);
    letter._deliveredToLocation = str(rcv.location);

    if (typeof global._ltApplyFormalPolicyOnDelivery === 'function') {
      try { global._ltApplyFormalPolicyOnDelivery(letter); }
      catch (polErr) { if (TM.errors && TM.errors.captureSilent) TM.errors.captureSilent(polErr, 'courier:formal-policy'); }
    }

    if (letter._replyingTo) {
      syncParentOnReplyArrival(G, letter, nowDay);
      if (letter._replyExpected === false) {
        letter._courierPhase = PHASES.REPLIED;
        return { changed: true, outcome: 'reply_delivered' };
      }
    }

    if (!canActAsRecipient(rcv)) {
      letter._courierPhase = PHASES.NO_REPLY;
      letter._deliveryOutcome = 'recipient_constrained';
      return { changed: true, outcome: 'recipient_constrained' };
    }

    letter._courierPhase = PHASES.DELIVERED_AWAITING_DECISION;

    // 真实驿递模式：止步于真送达，由日拍异步调用独立决策入口（不在此同步伪造假回信）
    if (authentic || letter._localActivity) {
      return { changed: true, outcome: 'delivered' };
    }

    // 兼容传统回合旧路径（未启时钟、未启裁判线且非 authentic 信件）
    if (typeof global._generateLetterReply === 'function') {
      global._generateLetterReply(letter);
      if (letter.status === 'replying') letter._courierPhase = PHASES.REPLY_IN_TRANSIT;
      else if (letter.status === 'returned') letter._courierPhase = PHASES.REPLIED;
    }
    return { changed: true, outcome: 'delivered_legacy' };
  }

  /**
   * 把 GM._pendingNpcLetters 中待发来函按当前日序排入驿路（初始必为 traveling，不提前泄密）。
   */
  function flushPendingNpcLetters(G, nowDay, opts) {
    if (!G || !Array.isArray(G._pendingNpcLetters) || !G._pendingNpcLetters.length) return 0;
    opts = opts || {};
    var route = opts.route || playerRoute(G);
    var cfg = opts.P || global.P || {};
    var authentic = isAuthenticMode(G, cfg, null);
    var dpv = dpvOf(G);
    var here = (typeof global._ltHerePlace === 'function') ? global._ltHerePlace() : (G._capital || '京城');
    var queued = G._pendingNpcLetters.slice();
    var count = 0;

    if (!Array.isArray(G.letters)) G.letters = []; // arch-ok TM.CourierLetters owns letter queue creation
    queued.forEach(function (nl) {
      try {
        if (!nl) return;
        var fromCh = (typeof global._ltQueuedSender === 'function') ? global._ltQueuedSender(nl) : resolveChar(G, nl.fromId, nl.from);
        var senderName = (fromCh && fromCh.name) || str(nl.from);
        if (!senderName) return;
        var fromLoc = (fromCh && fromCh.location) || str(nl.fromLocation) || '远方';
        var toId = (typeof global._ltQueuedToId === 'function') ? global._ltQueuedToId(nl, route) : str(nl.toId);
        var toCh = toId ? resolveChar(G, toId, nl.to) : null;
        var toLoc = (toCh && toCh.location) || here;
        var days = calcTravelDays(fromLoc, toLoc, nl.urgency || 'normal', nl.sendMode || 'multi_courier');
        var id = nextId('npc_lt');
        var letter = {
          id: id,
          from: senderName,
          fromId: nl.fromId || (fromCh && fromCh.id),
          to: nl.to || (toCh && toCh.name) || '玩家',
          toId: toId || undefined,
          fromLocation: fromLoc,
          toLocation: toLoc,
          content: String(nl.content || ''),
          sentTurn: Number(G.turn) || 1,
          deliveryTurn: (Number(G.turn) || 1) + Math.max(1, Math.ceil(days / dpv)),
          _sentDay: nowDay,
          _deliveryDay: nowDay + days,
          _travelDays: days,
          reply: '',
          status: 'traveling',
          urgency: nl.urgency || 'normal',
          letterType: nl.type || 'report',
          _npcInitiated: true,
          _replyExpected: nl.replyExpected !== false,
          _playerRead: false,
          _suggestion: nl.suggestion || '',
          _taskId: nl.taskId || '',
          _taskReportId: nl.taskReportId || '',
          _sendMode: nl.sendMode || 'multi_courier',
          _replyingTo: nl.replyingTo || undefined,
          _threadId: nl.threadId || id,
          _courierMode: authentic ? 'authentic' : undefined,
          _courierPhase: PHASES.IN_TRANSIT
        };
        if (fromCh && !nl._senderMemoryRecorded && global.NpcMemorySystem && typeof global.NpcMemorySystem.remember === 'function') {
          var tLabels = { report: '奏报', plea: '陈情', warning: '急报', intelligence: '密信', personal: '私函' };
          var who = (toCh && toCh.name) || (!letter.toId && letter.to !== '玩家' ? letter.to : '');
          global.NpcMemorySystem.remember(fromCh.name, (who ? '致' + who : '寄出') + (tLabels[nl.type] || '书') + '：' +
            letter.content.slice(0, 60), '平', 5, who, { characterRef: fromCh, relationshipHandled: true, _noMirror: true, type: 'letter', sourceId: 'letter:' + id + ':out' });
        }
        G.letters.push(letter); // arch-ok TM.CourierLetters enqueues in-transit letters
        count++;
      } catch (err) {
        if (TM.errors && typeof TM.errors.captureSilent === 'function') TM.errors.captureSilent(err, 'courier:flush-pending');
      }
    });
    G._pendingNpcLetters = []; // arch-ok TM.CourierLetters clears flushed NPC letter queue
    return count;
  }

  /**
   * 旧推演直接写成「已送达」的 NPC 来信：即时制下照寄信人与收信人的所在算路程，上路，到日才到。
   * 旧回合制（非真实驿递）原样返回，一个字段也不动。
   */
  function putOnRoad(G, letter, opts) {
    opts = opts || {};
    if (!G || !letter || letter.status !== 'delivered' || !isAuthenticMode(G, opts.P, null)) return letter;
    var from = resolveChar(G, letter.fromId, letter.from), to = letter.toId ? resolveChar(G, letter.toId, letter.to) : currentPlayerChar(G);
    var now = nowDayOf(G, opts.nowDay), days = calcTravelDays(str(from && from.location) || str(letter.fromLocation), str(to && to.location) || str(letter.toLocation),
      letter.urgency, letter._sendMode);
    if (from && from.id != null) letter.fromId = from.id;
    letter.status = 'traveling';
    letter._sentDay = now;
    letter._deliveryDay = now + days;
    letter._travelDays = days;
    letter.deliveryTurn = (Number(letter.sentTurn) || Number(G.turn) || 1) + Math.max(1, Math.ceil(days / dpvOf(G)));
    letter._courierMode = 'authentic';
    letter._courierPhase = PHASES.IN_TRANSIT;
    return letter;
  }

  /** 信太多时收卷：先收寄出最早、已经了结的；在途的、等着作复的一封不动，哪怕超出上限 */
  function keepWithin(letters, max) {
    var list = arr(letters);
    if (list.length <= max) return list;
    function open(l) {
      return !l || l.status === 'traveling' || l.status === 'replying' || l.status === 'intercepted_forging' ||
        (l.status === 'delivered' && l._courierPhase === PHASES.DELIVERED_AWAITING_DECISION) || (l._npcInitiated && l._playerRead === false) || l.playerRead === false;
    }
    function sentAt(l) { return typeof l._sentDay === 'number' ? l._sentDay : ((Number(l.sentTurn || l.turn) || 1) - 1) * 30; }
    var drop = new Set(list.filter(function (l) { return !open(l); }).sort(function (a, b) { return sentAt(a) - sentAt(b); }).slice(0, list.length - max));
    return list.filter(function (l) { return !drop.has(l); });
  }

  /**
   * 校验某角色此刻是否可对指定信件作复（含换角附身后玩家回复任意已送达来函）。
   */
  function canReply(G, letter, actorChar) {
    if (!G || !letter) return false;
    if (letter._localActivity) return false;
    if (letter.status !== 'delivered' && letter.status !== 'returned') return false;
    if (letter._playerReplied || letter._repliedByLetterId || letter._replyLetterId) return false;
    if (letter._replyDeclined) return false;
    var actor = actorChar || currentPlayerChar(G);
    if (!canActAsRecipient(actor)) return false;
    if (letter.toId != null && str(letter.toId)) {
      if (str(actor.id) !== str(letter.toId)) return false;
    } else {
      var route = playerRoute(G);
      if (isPlayerControlled(G, actor)) {
        if (route.readable(letter) !== 'in') return false;
      } else if (str(letter.to) !== str(actor.name)) {
        return false;
      }
    }
    if (letter.npcPlanId && TM.NPC && TM.NPC.ActionLedger && typeof TM.NPC.ActionLedger.playerOfficeLetterReplyable === 'function') {
      if (TM.NPC.ActionLedger.playerOfficeLetterReplyable(letter) === false) return false;
    }
    return true;
  }

  /**
   * 列出某个角色已真正收到、尚待决断（未回、未拒）的收件箱信件。
   */
  function pendingRecipientInbox(G, charId) {
    if (!G) return [];
    var ch = resolveChar(G, charId, '');
    if (!ch || !isAlive(ch)) return [];
    var cid = str(ch.id);
    return arr(G.letters).filter(function (l) {
      if (!l) return false;
      if (l.status !== 'delivered' && l.status !== 'returned') return false;
      if (l.toId != null && str(l.toId)) {
        if (str(l.toId) !== cid) return false;
      } else if (str(l.to) !== str(ch.name)) {
        return false;
      }
      var ph = phaseOf(l, G);
      return ph === PHASES.DELIVERED_AWAITING_DECISION && !l._playerReplied && !l._repliedByLetterId && !l._replyLetterId && !l._replyDeclined;
    });
  }

  /**
   * 发出一封通用的驿递私信（初始必为 in_transit / traveling）。
   */
  function dispatch(G, spec) {
    spec = spec || {};
    if (!G) return { ok: false, reason: 'no_game' };
    var content = str(spec.content);
    if (!content) return { ok: false, reason: 'empty_content' };
    var sender = spec.fromChar || resolveChar(G, spec.fromId, spec.from) || currentPlayerChar(G);
    var recipient = spec.toChar || resolveChar(G, spec.toId, spec.to);
    if (!sender || !isAlive(sender)) return { ok: false, reason: 'sender_unavailable' };
    if (!recipient || !isAlive(recipient)) return { ok: false, reason: 'recipient_unavailable' };
    if (sender.id != null && recipient.id != null && str(sender.id) === str(recipient.id)) {
      return { ok: false, reason: 'self_addressed' };
    }

    var nowDay = nowDayOf(G, spec.nowDay);
    var dpv = dpvOf(G);
    var cap = G._capital || '京城';
    var fromLoc = str(spec.fromLocation || sender.location || cap);
    var toLoc = str(spec.toLocation || recipient.location || cap);
    var urgency = spec.urgency || 'normal';
    var sendMode = spec.sendMode || 'multi_courier';
    var days = calcTravelDays(fromLoc, toLoc, urgency, sendMode);
    var senderIsPlayer = isPlayerControlled(G, sender);
    var cfg = spec.P || global.P || {};
    var authentic = spec.authentic !== false && (spec.authentic === true || isAuthenticMode(G, cfg, null));
    var id = spec.id || nextId('cl');
    var turn = Number(G.turn) || 1;
    var letter = {
      id: id,
      from: sender.name,
      fromId: sender.id,
      to: recipient.name,
      toId: recipient.id,
      fromLocation: fromLoc,
      toLocation: toLoc,
      content: content,
      sentTurn: turn,
      deliveryTurn: turn + Math.max(1, Math.ceil(days / dpv)),
      replyTurn: turn + Math.max(2, Math.ceil((days * 2 + 3) / dpv)),
      _sentDay: nowDay,
      _deliveryDay: nowDay + days,
      _replyDay: nowDay + days * 2 + 3,
      _travelDays: days,
      reply: '',
      status: spec.blocked ? 'blocked' : 'traveling',
      urgency: urgency,
      letterType: spec.letterType || 'personal',
      _cipher: spec.cipher || 'none',
      _sendMode: sendMode,
      _agentName: str(spec.agentName),
      _tokenUsed: str(spec.tokenUsed),
      _npcInitiated: typeof spec.npcInitiated === 'boolean' ? spec.npcInitiated : !senderIsPlayer,
      _replyExpected: spec.replyExpected !== false,
      _playerRead: false,
      _replyingTo: spec.replyingTo || undefined,
      _threadId: spec.threadId || id,
      _senderRole: str(sender.officialTitle || sender.title || sender.role),
      _senderSovereign: spec.senderSovereign != null ? !!spec.senderSovereign : !!(sender.role === '皇帝' || sender.role === 'headOfState'),
      _courierMode: authentic ? 'authentic' : undefined,
      _courierPhase: spec.blocked ? PHASES.BLOCKED : PHASES.IN_TRANSIT
    };
    if (str(spec.subjectLine)) letter.subjectLine = str(spec.subjectLine);
    if (!Array.isArray(G.letters)) G.letters = []; // arch-ok TM.CourierLetters owns letter queue
    G.letters.push(letter); // arch-ok TM.CourierLetters appends dispatched letter

    if (global.NpcMemorySystem && typeof global.NpcMemorySystem.remember === 'function' && !senderIsPlayer) {
      global.NpcMemorySystem.remember(sender.name, '致' + recipient.name + '书：' + content.slice(0, 60),
        '平', 5, recipient.name, { characterRef: sender, relationshipHandled: true, _noMirror: true, type: 'letter', sourceId: 'letter:' + id + ':out' });
    }
    return { ok: true, letter: letter };
  }

  /**
   * 收件人基于真实在任身份独立寄出回信（创建一封真实回程驿递信，不篡改原信伪造即刻回书）。
   */
  function submitReply(G, originalLetterId, spec) {
    spec = spec || {};
    if (!G) return { ok: false, reason: 'no_game' };
    var orig = arr(G.letters).find(function (l) { return l && l.id === originalLetterId; });
    if (!orig) return { ok: false, reason: 'letter_not_found' };
    if (orig.status === 'traveling') return { ok: false, reason: 'letter_not_delivered' };
    var actor = spec.actor || resolveChar(G, spec.actorId || orig.toId, spec.actorName || orig.to);
    if (!canReply(G, orig, actor)) return { ok: false, reason: 'recipient_cannot_reply' };
    var origSender = resolveChar(G, orig.fromId, orig.from);
    if (!origSender || !isAlive(origSender)) return { ok: false, reason: 'original_sender_unavailable' };
    var content = str(spec.content);
    if (!content) return { ok: false, reason: 'empty_reply' };

    var res = dispatch(G, {
      fromChar: actor,
      toChar: origSender,
      fromLocation: spec.fromLocation || actor.location || orig.toLocation,
      toLocation: spec.toLocation || origSender.location || orig.fromLocation,
      content: content,
      letterType: spec.letterType || 'personal',
      urgency: spec.urgency || orig.urgency || 'normal',
      sendMode: spec.sendMode || 'multi_courier',
      cipher: spec.cipher || orig._cipher || 'none',
      replyingTo: orig.id,
      threadId: orig._threadId || orig.id,
      replyExpected: spec.replyExpected === true,
      authentic: true,
      nowDay: spec.nowDay,
      P: spec.P
    });
    if (!res.ok) return res;

    orig._courierPhase = PHASES.REPLY_IN_TRANSIT;
    orig._replyLetterId = res.letter.id;
    orig._replyDecidedDay = nowDayOf(G, spec.nowDay);
    orig._replyDecidedByRole = str(actor.officialTitle || actor.title || actor.role);
    if (isPlayerControlled(G, actor)) orig._playerReplied = true;
    return { ok: true, replyLetter: res.letter, original: orig };
  }

  /**
   * 收件人已收阅但明确决定不作复（留真实决定记录，不生成假回信）。
   */
  function declineReply(G, originalLetterId, spec) {
    spec = spec || {};
    if (!G) return { ok: false, reason: 'no_game' };
    var orig = arr(G.letters).find(function (l) { return l && l.id === originalLetterId; });
    if (!orig) return { ok: false, reason: 'letter_not_found' };
    if (orig.status === 'traveling') return { ok: false, reason: 'letter_not_delivered' };
    var actor = spec.actor || resolveChar(G, spec.actorId || orig.toId, spec.actorName || orig.to);
    if (!canReply(G, orig, actor)) return { ok: false, reason: 'recipient_cannot_decide' };

    orig._courierPhase = PHASES.NO_REPLY;
    orig._replyDeclined = true;
    orig._replyDeclinedDay = nowDayOf(G, spec.nowDay);
    orig._replyDeclinedReason = str(spec.reason || '收阅暂未作复').slice(0, 120);
    return { ok: true, original: orig };
  }

  /** 收件人先压下不批（行动单「批·压下」）：写了几日后再议的，到那天他自己再拿起来想；没写的一直压着 */
  function hold(G, letterId, untilDay, why) {
    var orig = arr(G && G.letters).find(function (l) { return l && l.id === letterId; });
    if (!orig) return { ok: false, reason: 'letter_not_found' };
    orig._heldUntilDay = typeof untilDay === 'number' ? untilDay : -1;
    if (orig._heldUntilDay > 0) orig._heldTimes = (Number(orig._heldTimes) || 0) + 1;   // 放过几回了：老放着的，下回得办
    orig._heldReason = str(why).slice(0, 120);
    return { ok: true, original: orig };
  }

  var NPC_DECISION_MAX_TOKENS = 2048;

  function parseStrictDecisionObj(text) {
    var t = str(text).trim();
    if (!t || t[0] !== '{' || t[t.length - 1] !== '}') return null;
    try {
      var parsed = JSON.parse(t);
      return (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) ? parsed : null;
    } catch (_parseErr) {
      return null;
    }
  }

  function parseNpcDecisionJson(rawText) {
    var raw = str(rawText).replace(/^\uFEFF/, '').trim();
    if (!raw) return null;

    // 1. 先解析完整 JSON：正文里字面提及 <think> 或代码围栏时保持原样，绝不误截断
    var direct = parseStrictDecisionObj(raw);
    if (direct) return direct;

    // 2. 仅剥离外层前置 <think>...</think> 思考块；若开头未闭合则整条拒收，绝不把草稿当正式决定
    var outer = raw;
    while (/^<think>/i.test(outer)) {
      var closeIdx = outer.search(/<\/think>/i);
      if (closeIdx < 0) return null;
      outer = outer.slice(closeIdx + 8).trim();
    }
    if (!outer) return null;

    var afterThink = parseStrictDecisionObj(outer);
    if (afterThink) return afterThink;

    // 3. 仅剥离单一外层 fenced 围栏并交给严格 JSON.parse 核验：正文合法引用 ``` 可正常通过，双围栏/多份决策因语法非法直接拒收
    var fenced = outer.match(/^```(?:json)?[ \t]*\r?\n?([\s\S]*)\r?\n?[ \t]*```$/i);
    if (fenced) {
      return parseStrictDecisionObj(fenced[1]);
    }
    return null;
  }

  /**
   * 可选异步入口：请真实模型替已真正收信的 NPC 独立决定「回信」或「不回」。
   * 绝不在无模型/失败时编造假回信；失败则原信保持 delivered_awaiting_decision。
   */
  async function requestNpcReply(G, originalLetterId, opts) {
    opts = opts || {};
    if (!G) return { ok: false, reason: 'no_game' };
    var orig = arr(G.letters).find(function (l) { return l && l.id === originalLetterId; });
    if (!orig) return { ok: false, reason: 'letter_not_found' };
    var actor = resolveChar(G, orig.toId, orig.to);
    if (!canReply(G, orig, actor)) return { ok: false, reason: 'recipient_cannot_reply' };
    if (isPlayerControlled(G, actor)) return { ok: false, reason: 'recipient_is_player' };

    var caller = opts.call || (typeof global.callAI === 'function' ? global.callAI : null);
    var cfg = opts.P || global.P || {};
    var hasKey = !!(opts.call || (cfg.ai && str(cfg.ai.key)) || (cfg.api && str(cfg.api.key || cfg.api.apiKey)));
    if (!caller || !hasKey) {
      return { ok: false, reason: 'no_model_configured' };
    }

    var roleDesc = str(actor.officialTitle || actor.title || actor.role || '无官职');
    var locDesc = str(actor.location || orig.toLocation || '远方');
    var brief = (TM.Person && typeof TM.Person.brief === 'function')
      ? TM.Person.brief(actor, { occasion: 'letter', detail: 'full', topic: str(orig.content).slice(0, 80), skipRecord: 'letter:' + str(orig.id) })
      : ('姓名：' + actor.name + '；当前职任：' + roleDesc + '；所在：' + locDesc);
    var prompt = '你是' + actor.name + '（现任：' + roleDesc + '，所在：' + locDesc + '）。\n' +
      brief + '\n\n你刚刚通过驿递收到来自' + (orig.from || '寄信人') + '的来信：\n「' + orig.content + '」\n\n' +
      '请基于你的真实身份、处境与立场合情决定：回信，或者暂不回信。\n' +
      '只输出严格 JSON：\n' +
      '若回信：{"action":"reply","content":"100-200字合乎身份的回信正文","urgency":"normal|urgent|extreme"}\n' +
      '若暂不回信：{"action":"decline","reason":"一句简短缘由"}';

    // 为思考型模型留足 reasoning_content + JSON 输出余量（非思考模型遇 EOS 即停，不额外消耗）
    var maxTokens = (typeof opts.maxTokens === 'number' && isFinite(opts.maxTokens) && opts.maxTokens > 0)
      ? Math.floor(opts.maxTokens)
      : NPC_DECISION_MAX_TOKENS;
    var raw;
    try {
      raw = await caller(prompt, maxTokens, null, (typeof global._useSecondaryTier === 'function' && global._useSecondaryTier()) ? 'secondary' : undefined);
    } catch (err) {
      return { ok: false, reason: 'model_failed', error: String((err && err.message) || err) };
    }
    if (typeof opts.worldCheck === 'function' && !opts.worldCheck()) {
      return { ok: false, reason: 'world_changed' };
    }
    // 异步返回后重新核验原信与收件人仍有效、未被其他路径处理
    var liveOrig = arr(G.letters).find(function (l) { return l && l.id === originalLetterId; });
    var liveActor = liveOrig ? resolveChar(G, liveOrig.toId, liveOrig.to) : null;
    if (!liveOrig || !liveActor || isPlayerControlled(G, liveActor) || !canReply(G, liveOrig, liveActor)) {
      return { ok: false, reason: 'state_changed_while_waiting' };
    }
    var txt = typeof raw === 'string' ? raw : (raw && (raw.text || (raw.assistant && raw.assistant.text))) || '';
    var decision = parseNpcDecisionJson(txt);
    if (!decision) return { ok: false, reason: 'invalid_decision_json' };

    // 异步回信/拒复须以模型实际完成时的当下日期起算（绝不倒填发起日而跳过实程回邮）
    var liveFinishDay = nowDayOf(G);
    var effectiveDay = (typeof opts.nowDay === 'number' && isFinite(opts.nowDay) && opts.useLiveDayOnFinish !== true)
      ? Math.max(opts.nowDay, liveFinishDay)
      : liveFinishDay;

    if (decision && decision.action === 'decline') {
      return declineReply(G, liveOrig.id, { actor: liveActor, reason: decision.reason, nowDay: effectiveDay });
    }
    if (decision && decision.action === 'reply' && str(decision.content)) {
      var urg = /^(normal|urgent|extreme)$/.test(str(decision.urgency)) ? str(decision.urgency) : (liveOrig.urgency || 'normal');
      return submitReply(G, liveOrig.id, { actor: liveActor, content: decision.content, urgency: urg, nowDay: effectiveDay, P: cfg });
    }
    return { ok: false, reason: 'invalid_decision_payload' };
  }

  var _inFlightDecisions = new WeakMap();
  var _activeDecisionPromises = new WeakMap();
  function inFlightSet(G) {
    var s = _inFlightDecisions.get(G);
    if (!s) { s = new Set(); _inFlightDecisions.set(G, s); }
    return s;
  }
  function activePromiseSet(G) {
    var s = _activeDecisionPromises.get(G);
    if (!s) { s = new Set(); _activeDecisionPromises.set(G, s); }
    return s;
  }

  function minderOf(G, l) {
    var actor = resolveChar(G, l && l.toId, l && l.to);
    return 'who:' + (actor ? str(actor.id) || str(actor.name) : str(l && (l.toId || l.to)));
  }

  function isLetterDueForNpcDecision(G, l, nowDay, cfg, busy) {
    if (!l || l.status !== 'delivered') return false;
    if (l._courierPhase !== PHASES.DELIVERED_AWAITING_DECISION) return false;
    if (!isAuthenticMode(G, cfg, l)) return false;
    if (l._replyLetterId || l._repliedByLetterId || l._replyDeclined || l._localActivity || l._replyExpected === false) return false;
    if (busy && busy.has(l.id)) return false;
    if (l._heldUntilDay != null && (l._heldUntilDay < 0 || nowDay < l._heldUntilDay)) return false;
    // 他正为别的信拿主意：等他想完，再读这一封（同一个人不能同时有两个在想）
    if (busy && busy.has(minderOf(G, l))) return false;
    var attempts = Number(l._npcDecisionAttempts) || 0;
    if (attempts >= 2) return false;
    if (l._npcDecisionLastDay != null && nowDay < Number(l._npcDecisionLastDay) + 3) return false;
    var actor = resolveChar(G, l.toId, l.to);
    return !!(actor && isAlive(actor) && canActAsRecipient(actor) && !isPlayerControlled(G, actor));
  }

  function listDueNpcDecisions(G, nowDay, cfg) {
    if (!G || !Array.isArray(G.letters)) return [];
    var busy = inFlightSet(G);
    return G.letters.filter(function (l) {
      return isLetterDueForNpcDecision(G, l, nowDay, cfg, busy);
    });
  }

  /**
   * 推进已真送达 NPC 且待酌覆的驿递信件：按真实在任身份请求决策（绝不编造假回信，失败则保留待覆并在 3 日后至多重试 1 次）。
   */
  async function processPendingNpcDecisions(G, nowDay, opts) {
    opts = opts || {};
    var summary = { ok: true, processed: 0, replied: 0, declined: 0, failed: 0, skipped: 0 };
    if (!G || typeof G !== 'object') return summary;
    var cfg = opts.P || global.P || {};
    var caller = opts.call || (typeof global.callAI === 'function' ? global.callAI : null);
    var hasKey = !!(opts.call || (cfg.ai && str(cfg.ai.key)) || (cfg.api && str(cfg.api.key || cfg.api.apiKey)));
    if (!caller || !hasKey || (!opts.call && TM.RefereeRehearsalStorage && TM.RefereeRehearsalStorage.name)) {
      return summary;
    }
    var day = nowDayOf(G, nowDay);
    var maxBatch = Math.max(1, Math.min(8, Number(opts.maxBatch) || 4));
    var due = listDueNpcDecisions(G, day, cfg).slice(0, maxBatch);
    if (!due.length) return summary;

    var busy = inFlightSet(G);
    for (var i = 0; i < due.length; i++) {
      var letter = due[i];
      if (typeof opts.worldCheck === 'function' && !opts.worldCheck()) break;
      // 交叠批次逐封复核资格与当下日期：前封异步耗时期间，后封若已被别拍试过/冷却中/已回/换角，绝不重发或倒写重试日
      var liveDay = Math.max(day, nowDayOf(G));
      if (!isLetterDueForNpcDecision(G, letter, liveDay, cfg, busy)) { summary.skipped++; continue; }
      var minder = minderOf(G, letter);
      busy.add(letter.id);
      busy.add(minder);
      letter._npcDecisionAttempts = (Number(letter._npcDecisionAttempts) || 0) + 1;
      letter._npcDecisionLastDay = Math.max(Number(letter._npcDecisionLastDay) || 0, liveDay);
      try {
        var r = await requestNpcReply(G, letter.id, {
          call: caller,
          P: cfg,
          useLiveDayOnFinish: true,
          worldCheck: opts.worldCheck
        });
        summary.processed++;
        if (r && r.ok) {
          if (r.replyLetter) summary.replied++;
          else summary.declined++;
        } else {
          summary.failed++;
        }
      } finally {
        letter._npcDecisionLastDay = Math.max(Number(letter._npcDecisionLastDay) || 0, nowDayOf(G));
        busy.delete(letter.id);
        busy.delete(minder);
      }
    }
    return summary;
  }

  /**
   * 非阻塞触发已真送达 NPC 的独立酌覆：绝不阻塞当日时间线或传统回合结算，
   * 同封信在途期间按 _inFlightDecisions 同步去重不重发。
   */
  function kickPendingNpcDecisions(G, nowDay, opts) {
    opts = opts || {};
    var empty = { ok: true, processed: 0, replied: 0, declined: 0, failed: 0, skipped: 0 };
    if (!G || typeof G !== 'object') return { started: false, count: 0, promise: Promise.resolve(empty) };
    // 开了「人物自己动」，收信的人自己拿主意（tm-actors.js），这里不再另问一个他
    if (TM.Actors && TM.Actors.on(G)) return { started: false, count: 0, promise: Promise.resolve(empty) };
    var cfg = opts.P || global.P || {};
    var caller = opts.call || (typeof global.callAI === 'function' ? global.callAI : null);
    var hasKey = !!(opts.call || (cfg.ai && str(cfg.ai.key)) || (cfg.api && str(cfg.api.key || cfg.api.apiKey)));
    if (!caller || !hasKey || (!opts.call && TM.RefereeRehearsalStorage && TM.RefereeRehearsalStorage.name)) {
      return { started: false, count: 0, promise: Promise.resolve(empty) };
    }
    var day = nowDayOf(G, nowDay);
    var due = listDueNpcDecisions(G, day, cfg);
    if (!due.length) return { started: false, count: 0, promise: Promise.resolve(empty) };

    var tracked = activePromiseSet(G);
    var wrapped = processPendingNpcDecisions(G, day, opts).catch(function (err) {
      if (TM.errors && typeof TM.errors.captureSilent === 'function') TM.errors.captureSilent(err, 'courier:npc-decision');
      return empty;
    });
    tracked.add(wrapped);
    wrapped.then(function () { tracked.delete(wrapped); }, function () { tracked.delete(wrapped); });
    return { started: true, count: due.length, promise: wrapped };
  }

  async function whenDecisionsIdle(G) {
    if (!G || typeof G !== 'object') return;
    var tracked = _activeDecisionPromises.get(G);
    while (tracked && tracked.size > 0) {
      await Promise.all(Array.from(tracked));
    }
  }

  /**
   * 推进旧版 replying / intercepted_forging 到达（兼容既有旧档在时钟下运行，严守原有验伪与空正文回退分支）。
   */
  function settleLegacyReplying(G, nowDay, route) {
    var returned = [];
    var legacySettler = typeof global._ltSettleLegacyReplyArrival === 'function' ? global._ltSettleLegacyReplyArrival : null;
    arr(G && G.letters).forEach(function (l) {
      if (!l || l._courierMode === 'authentic') return;
      if (l.status !== 'replying' && l.status !== 'intercepted_forging') return;
      if (nowDay < replyArrivalDayOf(l, G)) return;
      if (legacySettler) {
        if (l.status === 'replying' && !str(l.reply) && l._replyPending) return;
        var settled = legacySettler(l, nowDay, route, G);
        if (settled) {
          l._courierPhase = l._isForged ? PHASES.INTERCEPTED : PHASES.REPLIED;
          returned.push(l.id);
        }
        return;
      }
      // 无旧面板验伪与兜底器时：尚无正文或带核实标的旧回函绝不提前标成 returned，留待原路径核验
      if (l.status === 'replying') {
        if (!str(l.reply) || l._verifyTarget) return;
        l.status = 'returned';
        l._courierPhase = PHASES.REPLIED;
        if (!G._courierStatus) G._courierStatus = {}; // arch-ok TM.CourierLetters records courier receipt note
        G._courierStatus[l.id] = '信使回报：' + (l.to || '') + '回函已抵。'; // arch-ok TM.CourierLetters records courier receipt note
        if (route(l) === 'out' && typeof global.addEB === 'function') global.addEB('传书', (l.to || '') + '的回信已到达');
        returned.push(l.id);
      }
    });
    return returned;
  }

  /**
   * 按日推进驿递（演0：供 TM.Clock.stepDay 在时间线到期之前调用，无在途/待覆信件时 O(1) 返回）。
   */
  function stepDay(G, toDay, opts) {
    opts = opts || {};
    var empty = { ok: true, day: Number(toDay) || 0, flushed: 0, recalled: [], delivered: [], returned: [], intercepted: [], playerArrivals: 0, pendingNpcDecisions: [] };
    if (!G || typeof G !== 'object') return empty;
    var hasPending = Array.isArray(G._pendingNpcLetters) && G._pendingNpcLetters.length > 0;
    var letters = Array.isArray(G.letters) ? G.letters : [];
    var hasActive = letters.some(function (l) {
      return l && (l.status === 'traveling' || l.status === 'replying' || l.status === 'intercepted_forging' ||
        (l.status === 'delivered' && l._courierPhase === PHASES.DELIVERED_AWAITING_DECISION && !l._replyLetterId && !l._replyDeclined));
    });
    var hasMem = Array.isArray(G._pendingMemorialDeliveries) && G._pendingMemorialDeliveries.length > 0;
    if (!hasPending && !hasActive && !hasMem) return empty;

    var nowDay = nowDayOf(G, toDay);
    var route = playerRoute(G);
    var out = { ok: true, day: nowDay, flushed: 0, recalled: [], delivered: [], returned: [], intercepted: [], playerArrivals: 0, pendingNpcDecisions: [] };

    // 1. 排入待发 NPC 来函（初始必为 traveling，至少次日以后送达）
    out.flushed = flushPendingNpcLetters(G, nowDay, { route: route, P: opts.P });

    // 2. 处理追回信使
    arr(G.letters).forEach(function (l) {
      if (l && l._recallSent && l.status === 'traveling' && !l._recallResolved) {
        l._recallResolved = true;
        if (Math.random() < (l._recallChance || 0.5)) {
          l.status = 'recalled';
          l._courierPhase = PHASES.RECALLED;
          syncParentOnReplyStopped(G, l, nowDay, 'recalled');
          out.recalled.push(l.id);
          if (typeof global.addEB === 'function') global.addEB('传书', '致' + (l.to || '') + '的信使已追回');
        } else {
          if (typeof global.addEB === 'function') global.addEB('传书', '追回信使失败——致' + (l.to || '') + '的函仍在途');
        }
      }
    });

    // 3. 投递当日及之前到期的在途信件
    var cfg = opts.P || global.P || {};
    var hostileFacs = arr(G.facs).filter(function (f) {
      return TM.Factions && typeof TM.Factions.relationTo === 'function' ? TM.Factions.relationTo(f, G) < -50 : (f && !f.isPlayer && (f.playerRelation || 0) < -50);
    });
    arr(G.letters).forEach(function (l) {
      if (!l || l.status !== 'traveling') return;
      if (nowDay < arrivalDayOf(l, G)) return;
      var res = deliverLetter(G, l, { nowDay: nowDay, route: route, P: cfg, hostileFacs: hostileFacs, silent: opts.silent === true });
      if (!res.changed) return;
      if (res.outcome === 'intercepted') out.intercepted.push(l.id);
      else out.delivered.push(l.id);
      if (res.playerArrival) out.playerArrivals++;
    });

    // 4. 兼容旧版在途回函（replying / intercepted_forging）
    out.returned = settleLegacyReplying(G, nowDay, route);

    // 5. 若远方奏疏带日序到期字段，一并按日送达御案
    if (Array.isArray(G._pendingMemorialDeliveries) && G._pendingMemorialDeliveries.length) {
      var arrivedMems = [];
      G._pendingMemorialDeliveries = G._pendingMemorialDeliveries.filter(function (mem) { // arch-ok TM.CourierLetters delivers due remote memorials by day
        if (!mem || mem.status === 'intercepted') return true;
        if (typeof mem._deliveryDay === 'number' && nowDay >= mem._deliveryDay) {
          mem.status = 'pending';
          mem.turn = Number(G.turn) || 1;
          mem._arrivedTurn = mem.turn;
          mem._arrivedDay = nowDay;
          if (!Array.isArray(G.memorials)) G.memorials = []; // arch-ok TM.CourierLetters appends arrived remote memorial
          G.memorials.push(mem); // arch-ok TM.CourierLetters appends arrived remote memorial
          arrivedMems.push(mem);
          return false;
        }
        return true;
      });
      arrivedMems.forEach(function (mem) {
        var where = (mem.from || '远臣') + '自' + (mem._remoteFrom || '远方');
        if (typeof global.addEB === 'function') global.addEB('奏疏', where + '的奏疏到达');
        if (TM.Qiju && typeof TM.Qiju.recordEntry === 'function') {
          TM.Qiju.recordEntry({ turn: Number(G.turn) || 1, date: typeof global.getTSText === 'function' ? global.getTSText(Number(G.turn) || 1) : '',
            content: '【驿递奏疏】收到' + where + '所上奏疏。' });
        }
      });
      if (arrivedMems.length && opts.silent !== true && typeof global.renderMemorials === 'function') {
        try { global.renderMemorials(); } catch (_rmErr) { /* 无界面环境跳过重画 */ }
      }
    }

    // 6. 汇总今日可由 NPC 独立酌覆的已送达私信编号，供时钟日拍或调用方异步触发
    out.pendingNpcDecisions = listDueNpcDecisions(G, nowDay, cfg).map(function (l) { return l.id; });

    return out;
  }

  TM.CourierLetters = {
    version: 1,
    PHASES: PHASES,
    isAuthenticMode: isAuthenticMode,
    resolveChar: resolveChar,
    isAlive: isAlive,
    canActAsRecipient: canActAsRecipient,
    phaseOf: phaseOf,
    statusText: statusText,
    dispatch: dispatch,
    deliverLetter: deliverLetter,
    flushPendingNpcLetters: flushPendingNpcLetters,
    putOnRoad: putOnRoad,
    keepWithin: keepWithin,
    ownLetters: ownLetters,
    pendingRecipientInbox: pendingRecipientInbox,
    canReply: canReply,
    submitReply: submitReply,
    declineReply: declineReply,
    hold: hold,
    requestNpcReply: requestNpcReply,
    listDueNpcDecisions: listDueNpcDecisions,
    processPendingNpcDecisions: processPendingNpcDecisions,
    kickPendingNpcDecisions: kickPendingNpcDecisions,
    whenDecisionsIdle: whenDecisionsIdle,
    syncParentOnReplyStopped: syncParentOnReplyStopped,
    stepDay: stepDay
  };
})(typeof window !== 'undefined' ? window : globalThis);
