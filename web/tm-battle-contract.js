/* tm-battle-contract.js — shared battle references, receipts and final accounting.
 * Runtime extensions of MilitarySystems; loaded immediately after its canonical writer.
 * These helpers are new campaign code, not a second battle engine. */
(function(global) {
  'use strict';
  var ms = global.MilitarySystems; if (!ms || ms._battleContractInstalled) return;
  ms._battleContractInstalled = true;
  var sequence = 0;
  var _findArmy = ms.findBattleArmy;
  function _root() { return global.GM || {}; }
  function ensureBattleId(br, G) {
    if (!br || typeof br !== 'object') return null;
    if (!br.battleId && !br.id) {
      var owner = (G && G.activeBattles || []).find(function(b) { return b && (b.battleResult === br || b.structuredResult === br || b.structuredVerdict === br); });
      br.battleId = owner && owner.id || (typeof global.uid === 'function' ? global.uid() : 'battle-' + Date.now().toString(36) + '-' + (++sequence));
    }
    return br.battleId || br.id;
  }
  function battleFactionName(ref, G) {
    var key = String(ref || '').trim();
    var facs = (G && (G.facs || G.factions)) || [];
    var found = Array.isArray(facs) && facs.find(function(f) { return f && (String(f.id || '') === key || String(f.name || '') === key); });
    return (found && (found.name || found.id)) || key;
  }
  function battlePlayerFaction(G) {
    var p = global.P || {};
    return battleFactionName((p.playerInfo && (p.playerInfo.factionName || p.playerInfo.factionId)) || (G && (G.playerFactionName || G.playerFaction || G.playerFactionId)), G);
  }
  function battleArmyRef(entry, forSettlement) {
    // 参战校验还认 commander；实际逐军落账的 _applyArmyEntry 不以该字段代指军队。
    return entry && (entry.armyId || entry.id || entry.army || entry.name || entry.ref || entry.armyRef || entry.target || (!forSettlement && entry.commander)) || '';
  }
  // 同一解析口供SC18校验、亲征入队、原战果写回使用；不按整势力凭空补军。
  function battleParticipants(br, G) {
    br = br || {}; G = G || _root();
    var list = [], seen = [];
    function add(ref, entry, side) {
      var army = _findArmy(ref, G);
      if (!army || seen.indexOf(army) >= 0) return;
      seen.push(army); list.push({ army: army, entry: entry || {}, side: side || '' });
    }
    (Array.isArray(br.affectedArmies) ? br.affectedArmies : []).forEach(function(entry) { if (entry) add(battleArmyRef(entry), entry, entry.side); });
    add(br.attackerArmyId || br.attackerArmy || br.attacker, { loss: br.casualties && br.casualties.attacker }, 'attacker');
    add(br.defenderArmyId || br.defenderArmy || br.defender, { loss: br.casualties && br.casualties.defender }, 'defender');
    return list;
  }
  function realFaction(ref, G) {
    return !!(ref && Array.isArray(G.facs) && G.facs.some(function(f) { return f && (f.id === ref || f.name === ref); }));
  }
  // 民变的军（民变案起事立的「某某部」，军上带 _revoltBand）还不是势力：战果里这一方的势力写它军上的势力（「民变」），
  //   认得出参战的有这样一支军就认（同志 11-15：剿的仗跟别的仗一样由推演报战果）
  function bandSideFaction(ref, br, G) {
    if (!ref) return false;
    var key = String(ref);
    return battleParticipants(br, G).some(function(p) { return p.army && p.army._revoltBand && String(p.army.faction || '') === key; });
  }
  // 接战规矩（11-23 同志定甲）：两边的军须同在一块或相邻一程，隔得更远的仗不落、退回记进未落地。
  //   每支参战的军都得挨着对面至少一支；认不出在哪块的军不判；没有地块的剧本不判（地块与四邻见 tm-army-march.js）
  function contactErrors(br, G) {
    var march = global.TM && global.TM.ArmyMarch;
    if (!march || typeof march.contact !== 'function' || !march.usable(G)) return [];
    var parts = battleParticipants(br, G), errors = [], told = [];
    var facOf = function(p) { return battleFactionName(p.army.factionId || p.army.faction, G); };
    var sideOf = function(p) { var s = String(p.side || (p.entry && p.entry.side) || ''); return /attack|攻/i.test(s) ? 'A' : /defen|守/i.test(s) ? 'D' : ''; };
    var opposed = function(p, q) { var sp = sideOf(p), sq = sideOf(q); return sp && sq ? sp !== sq : facOf(p) !== facOf(q); };
    parts.forEach(function(p) {
      var seen = parts.filter(function(q) { return q !== p && opposed(p, q); })
        .map(function(q) { return { q: q, c: march.contact(p.army, q.army, G) }; })
        .filter(function(x) { return x.c; });
      if (!seen.length || seen.some(function(x) { return x.c.touch; })) return;
      if (told.indexOf(seen[0].q.army) >= 0 && told.indexOf(p.army) >= 0) return;   // 同一对军正反只说一遍
      told.push(p.army, seen[0].q.army);
      errors.push('两军不相接·「' + (p.army.name || p.army.id) + '」在' + seen[0].c.a + '，对面「' + (seen[0].q.army.name || seen[0].q.army.id) + '」在' + seen[0].c.b + '，不在同一块也不相邻');
    });
    return errors;
  }
  function validateBattleResult(br, G) {
    var errors = []; br = br || {}; G = G || _root();
    var winner = br.winnerFactionId || br.winnerFaction || br.winner, loser = br.loserFactionId || br.loserFaction || br.loser;
    if (!winner || !loser || battleFactionName(winner, G) === battleFactionName(loser, G)) errors.push('战果须有不同的胜败双方');
    [winner, loser].forEach(function(ref) { if (ref && Array.isArray(G.facs) && G.facs.length && !realFaction(ref, G) && !bandSideFaction(ref, br, G)) errors.push('势力不存在·' + ref); });
    ['attacker','defender'].forEach(function(side) {
      var loss = Number(br.casualties && br.casualties[side] || 0), ref = br[side + 'ArmyId'] || br[side + 'Army'] || br[side];
      if (!isFinite(loss) || loss < 0 || loss > 5000000) errors.push('casualties 不合理·' + side);
      if (ref && !_findArmy(ref, G)) errors.push('军队不存在·' + ref);
    });
    (Array.isArray(br.affectedArmies) ? br.affectedArmies : []).forEach(function(entry) {
      if (!entry) return;
      var a = _findArmy(battleArmyRef(entry), G), loss = Number(entry.loss || 0);
      if (!a) errors.push('参战军队不存在·' + battleArmyRef(entry));
      if (!isFinite(loss) || loss < 0 || (a && loss > Number(a.soldiers || a.strength || 0) * 1.2)) errors.push('参战军队伤亡不合理·' + battleArmyRef(entry));
    });
    var fate = br.commanderFate;
    if (fate && fate.name) {
      var ch = (G.chars || []).find(function(c) { return c && c.name === fate.name; });
      if (!ch || ch.alive === false || ch.dead) errors.push('主将不存在或已故·' + fate.name);
    }
    if (!battleParticipants(br, G).length) errors.push('未识别任何参战军队');
    contactErrors(br, G).forEach(function(e) { errors.push(e); });
    return { ok: !errors.length, errors: errors };
  }
  // 只判断是否应由战果管这笔减员，绝不提前跑引擎。null 表示结算时可能补算。
  function pendingBattleLoss(br, part, root) {
    var side = String(part.side || '').toLowerCase();
    if (Array.isArray(br.affectedArmies) && br.affectedArmies.length) {
      var index = br.affectedArmies.indexOf(part.entry);
      if (index < 0 || !battleArmyRef(part.entry, true)) return 0; // 顶层参战号和只有主帅的条目不另扣兵
      var direct = ms.entryLoss(part.entry, side);
      if (direct !== null) return Math.max(0, Math.round(direct));
      // 同侧总数只供首个能落账的军兜底。前军明报（含零）或省略，都会用掉这个默认值。
      for (var i = 0; i < index; i++) {
        var prior = br.affectedArmies[i];
        if (prior && typeof prior === 'object' && String(prior.side || '').toLowerCase() === side &&
            _findArmy(battleArmyRef(prior, true), root || _root())) return 0;
      }
    }
    if (side !== 'attacker' && side !== 'defender') return 0;
    function loss(key) {
      var n = Number((br.casualties || {})[key]);
      return isFinite(n) ? Math.max(0, Math.round(n)) : 0;
    }
    var stated = loss(side);
    if (!stated && (!loss('attacker') && !loss('defender') ||
        side === 'attacker' && (Number(br.fortLevel) > 0 || br.terrain && br.terrain !== 'plains')) &&
        _findArmy(br.attackerArmyId || br.attackerArmy || br.attacker, root) &&
        _findArmy(br.defenderArmyId || br.defenderArmy || br.defender, root)) return null;
    return stated;
  }

  // 接战校验可凭主帅认军且同军只列一次；这里须和 _applyArmyEntry 一样，逐条认实际要写的军。
  function pendingArmyLossRows(br, army, G) {
    var rows = [];
    if (!br || !army) return rows;
    G = G || _root();
    if (Array.isArray(br.affectedArmies) && br.affectedArmies.length) {
      br.affectedArmies.forEach(function(entry) {
        if (!entry || typeof entry !== 'object') return;
        var ref = battleArmyRef(entry, true);
        if (!ref || _findArmy(ref, G) !== army) return;
        rows.push({ loss:pendingBattleLoss(br, { entry:entry, side:entry.side }, G), effectId:entry.effectId });
      });
    } else {
      ['attacker', 'defender'].forEach(function(side) {
        if (_findArmy(br[side+'ArmyId'] || br[side+'Army'] || br[side], G) === army)
          rows.push({ loss:pendingBattleLoss(br, { side:side }, G) });
      });
    }
    return rows;
  }

  function findSettledBattle(br, G) {
    var id = br && (br.battleId || br.id);
    return id && ((G && G.battleHistory) || []).find(function(r) { return r && String(r.battleId) === String(id) && Number(r.turn || 0) === Number(G.turn || 0); });
  }
  function turnBattleCasualties(G) {
    var totals = {}, seen = {};
    ((G && G.battleHistory) || []).forEach(function(r, i) {
      if (!r || Number(r.turn || 0) !== Number(G.turn || 0)) return;
      var key = r.battleId || ('row-' + i); if (seen[key]) return; seen[key] = true;
      (r.affectedArmies || []).forEach(function(entry) {
        var a = _findArmy(battleArmyRef(entry), G), fac = battleFactionName(entry.faction || entry.owner || (a && a.faction), G);
        if (fac) totals[fac] = (totals[fac] || 0) + Math.max(0, Number(entry.loss) || 0);
      });
    });
    return totals;
  }

  // 同一仗不记两遍：主推演写回时已结算（或挂着待亲裁）的仗，军事子调用换个编号再报——
  //   报的攻守两支军都在主推演那一仗里，就认作那一仗，不再结算（同编号的由 findSettledBattle 挡）。
  //   只认主推演报的（应用器结算时打 _mainWriteback、挂着待亲裁的有 _applierAftermathPending）；子调用自己一批里同一对军打两仗照旧各记各的。
  function principalArmyIds(br, G) {
    var att = _findArmy(br.attackerArmyId || br.attackerArmy || br.attacker, G), def = _findArmy(br.defenderArmyId || br.defenderArmy || br.defender, G);
    if (!att || !def || att === def) return null;
    return [String(att.id || att.armyId || att.name), String(def.id || def.armyId || def.name)];
  }
  function sameFight(br, G) {
    var pair = principalArmyIds(br, G);
    if (!pair) return null;
    var row = ((G && G.battleHistory) || []).filter(function(r) {
      if (!r || !(r._mainWriteback || r._applierAftermathDone) || Number(r.turn || 0) !== Number(G.turn || 0)) return false;
      var ids = (r.affectedArmies || []).map(function(e) { return String(e && e.armyId || ''); });
      return ids.indexOf(pair[0]) >= 0 && ids.indexOf(pair[1]) >= 0;
    })[0];
    if (row) return { ok: true, duplicate: true, result: row, applied: row.applied };
    var pending = ((G && G._pendingAbstractBattles) || []).filter(function(p) {
      var q = p && p !== br && p._applierAftermathPending && principalArmyIds(p, G);
      return q && q.indexOf(pair[0]) >= 0 && q.indexOf(pair[1]) >= 0;
    })[0];
    return pending ? { ok: true, duplicate: true, deferred: true } : null;
  }
  function consumeBattleResults(payload, G) {
    var events = Array.isArray(payload.battleResults) ? payload.battleResults.slice() : [], seen = {}, accepted = [], rejected = [], totals = {};
    if (payload.battleResult && events.indexOf(payload.battleResult) < 0) events.unshift(payload.battleResult);
    events.forEach(function(br) {
      if (!br || typeof br !== 'object') return;
      var id = br.battleId || br.id;
      if (id && seen[id]) return; if (id) seen[id] = true;
      var same = sameFight(br, G);   // 先认是不是已结算的那一仗：再报的伤亡常按结算前的兵数写，过不了校验，也还是那一仗
      var valid = same ? { ok: true } : validateBattleResult(br, G);
      if (!valid.ok) { rejected.push({ battleId:id, errors:valid.errors }); if (payload.battleResult === br) payload.battleResult = null; return; }
      var receipt = same || ms.applyBattleResult(br, G);
      accepted.push({ battleId:id, receipt:receipt });
      var rows = receipt && receipt.deferred ? battleParticipants(br,G).map(function(p) { return { faction:p.army.faction, loss:p.entry.loss }; })
        : receipt && receipt.ok && receipt.result ? receipt.result.affectedArmies || [] : [];
      rows.forEach(function(row) { var fac = battleFactionName(row.faction || row.owner,G); if (fac) totals[fac] = (totals[fac] || 0) + Math.max(0,Number(row.loss)||0); });
    });
    if (rejected.length) { payload._battleResultRejected = true; payload._battleResultRejectReasons = rejected.map(function(r) { return r.errors.join('；'); }); }
    return { accepted:accepted, rejected:rejected, casualtyFactions:totals };
  }


  var original = ms.applyBattleResult;
  ms.applyBattleResult = function(br, G) {
    G = G || _root();
    if (!br || typeof br !== 'object') return original.call(ms, br, G);
    ensureBattleId(br,G);
    var prior = findSettledBattle(br, G);
    if (prior) return { ok: true, duplicate: true, result: prior, applied: prior.applied };
    var apart = contactErrors(br, G);   // 主推演的战果直接落这里，不经 validateBattleResult，接战规矩在此再把一道
    if (apart.length) return { ok: false, reason: apart.join('；'), apart: true };
    // 民变的军打赢、战报写了占城：这里不落城（「民变」还不是势力，城没处归），城留在战报上；
    //   结算后在这一仗的记录上写明哪几支民变的军占了哪几城（bandOccupied），过回合民变那一步据此立成势力、城走易主写口（成势，11-18）
    var win = br.winnerFactionId || br.winnerFaction || br.winner;
    if (Array.isArray(br.occupiedCityIds) && br.occupiedCityIds.length && !realFaction(win, G) && bandSideFaction(win, br, G)) {
      br._bandOccupiedCityIds = br.occupiedCityIds; br.occupiedCityIds = [];
    }
    var result = original.call(ms, br, G); // 保留原写口的ID/名称存储契约；归一化仅用于引用判定
    if (br._bandOccupiedCityIds && result && result.ok && !result.deferred && result.result) {
      result.result.bandOccupied = {
        cityIds: br._bandOccupiedCityIds.map(String),
        armyIds: battleParticipants(br, G).filter(function(p) { return p.army && p.army._revoltBand && String(p.army.faction || '') === String(win); })
          .map(function(p) { return String(p.army.id); })
      };
    }
    if (result && result.ok && global.GuokuEngine && global.GuokuEngine.syncBattleCasualtyBonus) global.GuokuEngine.syncBattleCasualtyBonus(G);
    if (result && result.ok && br._applierAftermathPending && !result.result._applierAftermathDone && typeof global._applyBattleResult === 'function') {
      result.result._applierAftermathDone = true;
      global._applyBattleResult(G, { battleResult: br }, null, result.result); // 真实结果对象作为内部凭据，JSON输入不能伪造身份
    }
    // 胜仗主将记功：推演报的仗（主推演、军事子调用、亲征结的）都在这里落定时记，大小跟推演给的皇威量走（honorScale）
    if (result && result.ok && !result.deferred && result.result) honorOne(result.result, G, honorScale(br));
    return result;
  };
  function dispatchComputedBattle(battle, result, attackerArmy, defenderArmy, G) {
    if (!(global.TMBattleTurn && global.TMBattleTurn.enabled && global.TMBattleTurn.enabled(G))) return false;
    var attackerWon = result.verdict !== '败北', draw = result.verdict === '僵持';
    var event = { battleId: battle.id || result.battleId, location: battle.location, engineVerdict: result.verdict,
      winnerFactionId: draw ? '僵持' : attackerWon ? attackerArmy.faction : defenderArmy.faction,
      loserFactionId: draw ? '僵持' : attackerWon ? defenderArmy.faction : attackerArmy.faction,
      attackerArmyId: attackerArmy.id || attackerArmy.name, defenderArmyId: defenderArmy.id || defenderArmy.name,
      casualties: {attacker:result.attackerLoss,defender:result.defenderLoss},
      affectedArmies: [{armyId:attackerArmy.id||attackerArmy.name,side:'attacker',loss:result.attackerLoss},{armyId:defenderArmy.id||defenderArmy.name,side:'defender',loss:result.defenderLoss}] };
    battle.battleResult = event;
    var applied = ms.applyBattleResult(event,G);
    if (applied && applied.deferred) { battle.phase = 'awaiting-command'; return true; }
    if (applied && applied.ok) { battle.phase = 'resolved'; battle.result = applied.result; G._turnBattleResults.push(applied.result); return true; } // arch-ok: canonical battle dispatch mirrors one settled battle report
    return false;
  }
  // 地形写法折成战斗引擎认的键（民2d-1）：剧本区划写的是中文（「山地」「丘陵」……，编辑器地形修正表的中文名同此），
  //   引擎地形修正（BattleEngine._getTerrainMod）认 plains/hills/mountain/river/swamp/desert/forest。
  //   一处写了几样的取最利守的（这样的地方守方会挑着打）；认不出的当平原（与原先缺省同）。
  var TERRAIN_WORDS = [
    ['mountain', /山地|山区|山岭|山|岭|mountain/i], ['forest', /林地|森林|林|forest/i], ['hills', /丘陵|丘|塬|hill/i],
    ['swamp', /沼泽|泽|swamp/i], ['river', /河流|水网|江河|河|水|river/i], ['desert', /沙漠|荒漠|戈壁|沙|desert/i],
    ['plains', /平原|平川|平|plain/i]
  ];
  function battleTerrainKey(text) {
    var t = String(text == null ? '' : text).trim();
    if (!t) return 'plains';
    if (/^(plains|hills|mountain|river|swamp|desert|forest)$/.test(t)) return t;
    for (var i = 0; i < TERRAIN_WORDS.length; i++) if (TERRAIN_WORDS[i][1].test(t)) return TERRAIN_WORDS[i][0];
    return 'plains';
  }
  // 一仗谁胜（民2d-1 续）：引擎的战果按攻方说——大胜、小胜是攻方胜，败北是守方胜（守住了，按小胜论）；
  //   结构化战果（亲征结的、AI 报的）按胜败两方的势力认，参战各军从 affectedArmies 取，不分大小按小胜论。僵持、认不出胜方的给 null。
  //   民变的军认军上的 _revoltBand（民变了结时军从军册撤掉，所以要在过回合 3.0 结仗之后、民变各步之前用）。
  function battleVictors(br, G) {
    G = G || _root();
    if (!br || typeof br !== 'object') return null;
    var v = br.verdict, scale, wf, lf, win = [], lose = [];
    if (v === '大胜' || v === '小胜' || v === '败北') {
      var atk = _findArmy(br.attackerArmyId || br.attacker, G), def = _findArmy(br.defenderArmyId || br.defender, G), defWon = v === '败北';
      scale = defWon ? '小胜' : v;
      wf = battleFactionName(defWon ? br.defenderFaction : br.attackerFaction, G); lf = battleFactionName(defWon ? br.attackerFaction : br.defenderFaction, G);
      win = [defWon ? def : atk]; lose = [defWon ? atk : def];
    } else if (v === 'structured') {
      wf = battleFactionName(br.winner, G); lf = battleFactionName(br.loser, G);
      if (!wf || wf === '僵持' || wf === lf) return null;
      scale = '小胜';
      (Array.isArray(br.affectedArmies) ? br.affectedArmies : []).forEach(function(e) {
        if (!e) return;
        var a = _findArmy(battleArmyRef(e), G), f = battleFactionName(e.faction || e.owner || (a && a.faction), G);
        if (f === wf) win.push(a || e); else if (f === lf) lose.push(a || e);
      });
    } else return null;
    function band(a) { return !!(a && a._revoltBand); }
    win = win.filter(Boolean); lose = lose.filter(Boolean);
    return { scale: scale, winnerFaction: wf, loserFaction: lf, winners: win, losers: lose, vsRevolt: lose.some(band), byRevolt: win.some(band) };
  }
  // 胜仗主将记功（民2d-1 续，同志 11-15「胜利的将军应该可以加威望和贤能」）：每一仗，打赢那一方领兵的主将——
  //   名望照名望事件表（CharEconEngine.FAME_EVENTS）的「克捷」，剿民变的记「平乱」，大胜足数、小胜减半〔初值〕；
  //   贤能记军功，大胜 10×、小胜 4×升迁尺度（TMPromotion.SCALE，京察拔擢是 10×）〔初值〕，进功名近账；我方的主将事件流记一笔。
  //   推演报的仗（11-15 收口：剿的仗跟别的仗一样由推演判）在战果写口落定时记（上面 applyBattleResult），大小跟推演给的皇威量走：
  //   6 以上（P-5TK 提示词「灭国级大捷/收复重镇 6~8」）按大胜，其余与没给量的按小胜；引擎结的仗按引擎的大胜小胜。
  //   不记：僵持、玩家本人（皇帝的威在皇威）、民变的军、已死的、认不出主将的；败将不扣（待定）。一仗只记一次（_honorChecked）。
  var HONOR = { fame: { '大胜': 1, '小胜': 0.5 }, merit: { '大胜': 10, '小胜': 4 }, bigHuangwei: 6 };
  function honorScale(br) {
    var hw = Number(br && br.huangweiDelta);
    if (isFinite(hw) && hw >= HONOR.bigHuangwei) return '大胜';
    if (br && (br.verdict === '大胜' || br.engineVerdict === '大胜')) return '大胜';
    return '小胜';
  }
  function honorOne(br, G, scale) {
    var CE = global.CharEconEngine, BA = global.TMBattleAdapter, out = [];
    if (!br || typeof br !== 'object' || br._honorChecked) return out;
    br._honorChecked = true;
    if (!CE || !BA || typeof BA.resolveCommander !== 'function') return out;
    var vic = battleVictors(br, G);
    if (!vic || vic.byRevolt) return out;
    var sc = scale === '大胜' || scale === '小胜' ? scale : vic.scale;
    var SC = (global.TMPromotion && Number(global.TMPromotion.SCALE)) || 15, pf = battlePlayerFaction(G);
    var foe = vic.losers[0] ? String(vic.losers[0].name || '') : '', seen = [];
    vic.winners.forEach(function(a) {
      var who = BA.resolveCommander(a.commander, G, a.commanderId).character;
      if (!who || seen.indexOf(who) >= 0 || who.isPlayer || who.alive === false || who.dead === true) return;
      seen.push(who);
      var key = vic.vsRevolt ? 'suppress_revolt' : 'military_victory';
      var fame = typeof CE.applyFameEvent === 'function' ? CE.applyFameEvent(who, key, HONOR.fame[sc]) : 0;
      var merit = typeof CE.adjustVirtueMerit === 'function' ? Math.round(HONOR.merit[sc] * SC) : 0;
      if (merit) CE.adjustVirtueMerit(who, merit, '军功·' + sc + foe);
      out.push({ battleId: br.battleId, name: who.name, key: key, fame: fame, merit: merit });
      if (battleFactionName(a.faction, G) === pf && typeof global.addEB === 'function') {
        global.addEB('功名', who.name + '（' + (a.name || '') + '）' + sc + foe + '，记军功：名望 +' + fame + '，贤能 +' + merit);
      }
    });
    return out;
  }
  // 过回合 3.0 结仗之后：本回合引擎结的仗（推演报的在写口已记，带 _honorChecked）
  function honorBattleVictors(G) {
    G = G || _root();
    var out = [];
    if (!Array.isArray(G._turnBattleResults)) return out;
    G._turnBattleResults.forEach(function(br) {
      if (!br || br._honorChecked) return;
      if (br._applierAftermathDone) { br._honorChecked = true; return; }   // 推演报的仗走过写口（记过了或无可记）
      out = out.concat(honorOne(br, G, null));
    });
    return out;
  }
  Object.assign(ms, { battleParticipants:battleParticipants, battleFactionName:battleFactionName, battlePlayerFaction:battlePlayerFaction,
    pendingBattleLoss:pendingBattleLoss, pendingArmyLossRows:pendingArmyLossRows,
    validateBattleResult:validateBattleResult, ensureBattleId:ensureBattleId, findSettledBattle:findSettledBattle, turnBattleCasualties:turnBattleCasualties, consumeBattleResults:consumeBattleResults, dispatchComputedBattle:dispatchComputedBattle,
    battleTerrainKey:battleTerrainKey, battleVictors:battleVictors, honorBattleVictors:honorBattleVictors, honorBattleScale:honorScale, BATTLE_HONOR:HONOR,
    battleBandSide:bandSideFaction });
})(typeof window !== 'undefined' ? window : globalThis);

// Shared strength implementation; the public military function is a lazy forwarder.
(function(global) {
function calculateArmyStrength(army, context) {
  if (!army || army.destroyed) return 0;
  var ctx = context || {};

  var baseStrength = army.soldiers || army.strength || 1000;
  var moraleMod = 0.5 + _armyMorale(army) / 200;       // 0.5-1.0
  var trainingMod = 0.5 + (army.training || 50) / 200;    // 0.5-1.0
  var _qmStr = String(army.quality || ''); var qualityMod = /精锐|精兵|百战|劲旅/.test(_qmStr) ? 1.3 : /新兵|新募|老弱|疲|羸|乌合/.test(_qmStr) ? 0.7 : 1.0;

  // 将领加成（军事能力+智力综合）
  var commanderMod = 1.0, battleAdapter = typeof window !== 'undefined' && window.TMBattleAdapter;
  if (army.commander || army.commanderId) {
    var commander = battleAdapter ? battleAdapter.resolveCommander(army.commander, GM, army.commanderId || army.commanderCharacterId || army.generalId || army.leaderId).character : typeof findCharByName === 'function' ? findCharByName(army.commander) : null;
    if (commander && commander.alive !== false && !commander.capturedBy) {
      var military = battleAdapter ? battleAdapter.genFor(commander, GM).mil : (commander.military ?? commander.valor ?? 50);
      var intel = battleAdapter ? battleAdapter.genFor(commander, GM).int : (commander.intelligence ?? 50);
      commanderMod = 1 + (military * 0.7 + intel * 0.3) / 200; // 1.0-1.5
    }
  }

  // 补给加成（0.5无补给~1.2满补给）
  var supplyMod = 1.0;
  if (army.supplyRatio !== undefined) {
    supplyMod = 0.5 + (army.supplyRatio || 0) * 0.7; // 0.5-1.2
  } else if (army.supply != null) {
    // 字段分裂修：supplyRatio(0-1) 仅补给/行军系统启用时填；日常维护/UI/AI 用的是 supply(0-100)。
    // 无 supplyRatio 时按 supply 折算同一曲线，断粮军真正减战力（原先恒满补给=补给纯摆设）。
    supplyMod = 0.5 + (Math.max(0, Math.min(100, Number(army.supply) || 0)) / 100) * 0.7; // 0.5-1.2
  }

  // 地形加成（从P.battleConfig读取，防守方额外+10%）
  var terrainMod = 1.0;
  if (ctx.terrain && P.battleConfig && P.battleConfig.terrainModifiers) {
    var tMod = P.battleConfig.terrainModifiers[ctx.terrain];
    if (tMod) terrainMod = ctx.isDefender ? (tMod.defender || 1.0) : (tMod.attacker || 1.0);
  } else if (ctx.isDefender) {
    terrainMod = 1.1; // 默认防守方+10%
  }

  // 兵种克制（简化：从unitTypes配置读取）
  var unitMod = 1.0;
  if (army.type && ctx.enemyType && P.battleConfig && P.battleConfig.unitTypes) {
    var unitDef = P.battleConfig.unitTypes.find(function(u) { return u.id === army.type; });
    if (unitDef && unitDef.strong_against && unitDef.strong_against.indexOf(ctx.enemyType) >= 0) unitMod = 1.25;
    if (unitDef && unitDef.weak_against && unitDef.weak_against.indexOf(ctx.enemyType) >= 0) unitMod = 0.75;
  }

  var fortMod = 1.0;
  if (ctx.isDefender && army.fortification) fortMod = 1 + Math.min(0.3, (Number(army.fortification) || 0) / 100 * 0.3); // fortify accumulates; rewards defending

  // 装备加成（武库供械·军备简陋则战力降·接军工供应链 S6·equipmentCondition 由募兵从武库支取时定）
  var _eqc = String(army.equipmentCondition || army.equipmentStatus || army.equipmentLevel || '');
  var equipMod = /精良|优良|齐整|精整/.test(_eqc) ? 1.06 : /严重不足|匮乏|奇缺/.test(_eqc) ? 0.68 : /简陋|破败|朽钝/.test(_eqc) ? 0.82 : /不足|短缺/.test(_eqc) ? 0.9 : 1.0;

  return baseStrength * moraleMod * trainingMod * qualityMod * commanderMod * supplyMod * terrainMod * unitMod * fortMod * equipMod;
}

  global.TM = global.TM || {};
  global.TM.__militaryParts = global.TM.__militaryParts || {};
  global.TM.__militaryParts.calculateArmyStrength = calculateArmyStrength;
})(typeof window !== 'undefined' ? window : globalThis);
