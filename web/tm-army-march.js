/* tm-army-march.js — 逐块行军（11-23 同志定乙：地块编号做根，行军按地块一块一块走）
 *
 * 军令只记一本账：GM.marchOrders。玩家移防、军令回执、势力事件（都经 MarchSystem.createMarchOrder）、
 * AI 在 army_changes 里写的去处（tm-ai-change-army.js）都在这里立令；一日一日沿路走（过回合时在里头逐日走满这一回合的日数），
 * 走满一程就落到下一块地上（编号写进绑定，驻地文字写成那块的名字），走完全程即抵达。
 * 路线与人物赶路同一套路程（TM.MapRouteDays.planRoute：按地块中心连线量公里）。
 * 快慢（同志定乙）：日行一舍，三十里约 17 公里（《左传》「退三舍」，杜预注「一舍，三十里」）；
 *   骑兵占九成以上的骑军加倍，炮械兵占两成以上的减半；冬季、五万以上大军照 MarchSystem 配置减速。
 * 先前三套行军各走各的：按目的地走的那套不看远近固定 600 里，一两回合必到；军令移防那套的旧令
 * 到期时又把军设回当初的去处。有地块的剧本今后只走这里；没有地块的剧本照旧。
 */
(function (global) {
  'use strict';
  var KM_PER_DAY = 17;
  // 行军与剧本编辑器共用。游戏在装载军务决策后才登记复核，编辑器无须装载势力系统。
  var reviewDirective = null;
  function registerDirectiveReview(fn) {
    if (typeof fn !== 'function' || (reviewDirective && reviewDirective !== fn)) return false;
    reviewDirective = fn;
    return true;
  }
  // 同志定的倍数，不读剧本的 marchConfig.baseSpeeds：那是旧公式「每月走几块地」的数（晚唐写 3/5/2），不是倍数
  var RATIO = { infantry: 1, cavalry: 2, siege: 0.5 };
  var MOUNTED = /骑|马甲|铁鹞|拐子马|铁浮屠|cavalry/i;
  var HEAVY = /炮|攻城|床弩|siege/i;
  // 炮械兵占两成以上才按辎重走（11-23 同志同意改按比例）：不足两成的，炮械轻便或随后跟进，不拖慢全军。
  // 天启带炮的八支军里只有京营·神机营占二成五；关宁军主力炮兵三千，不到半成；绍宋四支都在一成六以下。
  var HEAVY_SHARE = 0.2;

  function mapOf(game) { return game && (game.mapData || game.map); }
  function locs() { return global.TMMapLocations; }
  function routes() { return global.TM && global.TM.MapRouteDays; }
  function turnDays() { return typeof global.getTurnDays === 'function' ? global.getTurnDays() : 30; }
  function nowDay(game) {
    if (global.TM && global.TM.SimTime && typeof global.TM.SimTime.now === 'function') return global.TM.SimTime.now(game);
    if (typeof global.getCurrentGameDay === 'function') return Number(global.getCurrentGameDay()) || 0;
    return Math.max(0, (Number(game && game.turn) || 1) - 1) * turnDays();
  }
  function isClockEnabled(game) { return !!(game && game.clock && game.clock.enabled); }
  function recordClockEvent(game, ev) {
    if (!isClockEnabled(game) || !ev) return;
    if (!Array.isArray(game._clockMarchEvents)) game._clockMarchEvents = []; // arch-ok TM.ArmyMarch records clock-window march milestones
    game._clockMarchEvents.push({
      day: nowDay(game),
      kind: ev.kind || '',
      armyId: ev.armyId || '',
      armyName: ev.armyName || '某军',
      from: ev.from || '',
      to: ev.to || '',
      region: ev.region || '',
      foe: ev.foe || ''
    });
    if (game._clockMarchEvents.length > 80) game._clockMarchEvents.splice(0, game._clockMarchEvents.length - 80);
  }
  function markInferenceDone(game, upToDay) {
    game = game || global.GM;
    if (!game || !Array.isArray(game._clockMarchEvents)) return 0;
    var before = game._clockMarchEvents.length;
    if (typeof upToDay === 'number' && isFinite(upToDay)) {
      game._clockMarchEvents = game._clockMarchEvents.filter(function (e) { return e && (Number(e.day) || 0) > upToDay; }); // arch-ok TM.ArmyMarch prunes consumed clock march milestones
    } else {
      game._clockMarchEvents = []; // arch-ok TM.ArmyMarch clears consumed clock march milestones
    }
    return before - game._clockMarchEvents.length;
  }
  function note(text, order) { if (order && order.localDirective) return; if (typeof global.addEB === 'function') global.addEB('行军', text); }

  // 有地块、有路程才逐块走
  function usable(game) {
    var L = locs(), R = routes();
    return !!(L && R && typeof L.enabled === 'function' && L.enabled(mapOf(game)) &&
      typeof L.moveArmy === 'function' && typeof R.planRoute === 'function');
  }
  function regionRow(game, id) {
    var rows = (mapOf(game) || {}).regions || [];
    for (var i = 0; i < rows.length; i++) if (rows[i] && String(rows[i].id) === String(id)) return rows[i];
    return null;
  }
  function nameOf(game, id) { var r = regionRow(game, id); return r ? String(r.name || id) : String(id || ''); }
  function sameArmy(order, army) {
    return !!(order && army && ((army.id && order.armyId === army.id) || order.armyName === army.name || order.armyId === army.name));
  }
  function armyOf(order, game) { return ((game && game.armies) || []).find(function (a) { return sameArmy(order, a); }) || null; }
  function activeOrder(army, game) {
    game = game || global.GM;
    return ((game && game.marchOrders) || []).find(function (o) { return o && o.status === 'marching' && sameArmy(o, army); }) || null;
  }
  function hereOf(army, game) {
    var b = locs().read(army, 'army', game);
    return b && b.regionId ? String(b.regionId) : '';
  }
  function season() {
    var B = global.BattleEngine;
    return B && typeof B._getSeason === 'function' ? B._getSeason() : '';
  }

  // 这支军一日走多少公里：炮械兵占两成以上的按辎重，骑兵占九成以上的按骑军，其余按步军
  function pace(army) {
    var cfg = global.MarchSystem && typeof global.MarchSystem._getConfig === 'function' ? global.MarchSystem._getConfig() : {};
    var total = 0, mounted = 0, heavy = 0;
    (Array.isArray(army && army.composition) ? army.composition : []).forEach(function (c) {
      var n = Math.max(0, Number(c && c.count) || 0);
      var label = String((c && (c.type || c.name)) || '') + ' ' + String((c && c.unitTypeId) || '');
      total += n;
      if (MOUNTED.test(label)) mounted += n;
      if (HEAVY.test(label)) heavy += n;
    });
    var kind = total > 0 && heavy / total >= HEAVY_SHARE ? 'siege' : (total > 0 && mounted / total >= 0.9 ? 'cavalry' : 'infantry');
    var km = KM_PER_DAY * RATIO[kind], why = [];
    if (season() === '冬') { km *= Number(cfg.winterPenalty) || 0.7; why.push('冬季'); }
    if ((Number(army && army.soldiers) || 0) > (Number(cfg.largeSizeThreshold) || 50000)) { km *= Number(cfg.largeSizePenalty) || 0.8; why.push('大军'); }
    return { kmPerDay: Math.round(km * 10) / 10, kind: kind, why: why };
  }

  // 去处落到哪一块：认出唯一一块就是它；认出几处（片区、两可）取离此军路程最近的一处
  function targetOf(army, to, game, fromId) {
    var L = locs(), map = mapOf(game), text = String(to == null ? '' : to).trim();
    if (!text) return '';
    var out = L.resolveText(text, map, army, 'army', game);
    if (out.regionId) return String(out.regionId);
    var ids = (out.candidateRegionIds || []).slice();
    if (!ids.length) ids = L.placeRegionIds(text, game);
    if (ids.length <= 1) return ids.length ? String(ids[0]) : '';
    var best = '', bestKm = Infinity;
    ids.forEach(function (id) {
      var p = routes().planRoute(map, fromId, id, { mode: 'land' });
      var km = p && p.status === 'reachable' ? p.km : Infinity;
      if (km < bestKm) { bestKm = km; best = String(id); }
    });
    return best || String(ids[0]);
  }

  // 一块地的四邻（编号）：neighbors 与 routeEdges 都认，记编号的、记地名的都换成编号
  function neighborsOf(game, id) {
    var r = regionRow(game, id), map = mapOf(game);
    if (!r) return [];
    var refs = (Array.isArray(r.neighbors) ? r.neighbors : []).concat((Array.isArray(r.routeEdges) ? r.routeEdges : []).map(function (e) { return e && (e.to != null ? e.to : e.target); }));
    return refs.map(function (ref) { var x = routes().resolveRegion(map, ref); return x.status === 'resolved' ? String(x.region.id) : ''; }).filter(Boolean);
  }

  // 驻地写的是不是本块或四邻（就地改驻，当回合落）；写到更远处的改走行军（11-23 同志定：只有本块或四邻算就地改驻）。
  // 认不出的、此军不知在哪的交回写口原规矩处理
  function nearby(army, to, game) {
    game = game || global.GM;
    if (!usable(game)) return true;
    var from = hereOf(army, game);
    if (!from) return true;
    var toId = targetOf(army, to, game, from);
    return !toId || toId === from || neighborsOf(game, from).indexOf(toId) >= 0;
  }

  // ── 遇敌停步（11-23 同志定甲）：下一程有交战之敌的军，就停在前一块，打不打交推演 ──
  // 交战的两家：交战记录（activeWars）、势力关系写着战争或敌的、势力 warState 里写明的敌（绍宋）；写成一句话的战况不按字面认。
  // 民变的军（_revoltBand）与它所在地块的那一家为敌。
  var WAR_TYPES = ['war', '战争', '交战', 'enemy', 'enemy_total'];
  function facKey(game, ref) {
    var s = String(ref == null ? '' : ref).trim();
    if (!s) return '';
    var f = (game.facs || []).find(function (x) { return x && (String(x.id) === s || x.name === s); });
    return f ? String(f.id || f.name) : s;
  }
  function warPairs(game, publicOnly) {
    var pairs = new Set();
    var add = function (a, b) {
      a = facKey(game, a); b = facKey(game, b);
      if (a && b && a !== b) { pairs.add(a + '|' + b); pairs.add(b + '|' + a); }
    };
    // 行军阻截看实际敌我，事先谋划只能引用已公开的敌对关系。
    function visible(r){return r&&(!publicOnly||!r.hidden&&!r._hidden&&!r.isHidden&&r.secret!==true&&!r.ended&&
      !/^(private|secret|hidden)$/.test(r.visibility)&&!/^(ended|closed|resolved|peace)$/.test(r.status));}
    (game.activeWars || []).forEach(function (w) { if(visible(w))add(publicOnly&&w.attackerId||w.attacker,publicOnly&&w.defenderId||w.defender); });
    (game.factionRelations || []).forEach(function (r) { if (visible(r) && WAR_TYPES.indexOf(String(r.type)) >= 0) add(r.from,r.to); });
    (game.facs || []).forEach(function (f) {
      var ws = f && f.warState;
      if(publicOnly&&!visible(ws))return;
      (ws && Array.isArray(ws.active) ? ws.active : []).forEach(function (e) { if (visible(e)&&typeof e==='object'&&e.enemy)add(f.id||f.name,e.enemy); });
    });
    return pairs;
  }
  function ownerOf(game, regionId) {
    var r = regionRow(game, regionId);
    var o = r && (r.currentOwner != null && r.currentOwner !== '' ? r.currentOwner : r.owner);
    return o == null ? '' : facKey(game, o);
  }
  function hostile(a, b, game, pairs) {
    game = game || global.GM;
    if (!a || !b || a === b) return false;
    if (a._revoltBand || b._revoltBand) {
      if (a._revoltBand && b._revoltBand) return false;
      var band = a._revoltBand ? a : b, other = band === a ? b : a, own = ownerOf(game, hereOf(band, game));
      return !!own && own === facKey(game, other.factionId || other.faction);
    }
    var fa = facKey(game, a.factionId || a.faction), fb = facKey(game, b.factionId || b.faction);
    return !!(fa && fb && fa !== fb && (pairs || warPairs(game)).has(fa + '|' + fb));
  }
  function armiesByRegion(game) {
    var m = new Map();
    (game.armies || []).forEach(function (a) {
      if (!a || a.destroyed || a.disbanded || a.dispersed === true || !(Number(a.soldiers) > 0)) return;
      var id = hereOf(a, game);
      if (!id) return;
      if (!m.has(id)) m.set(id, []);
      m.get(id).push(a);
    });
    return m;
  }
  // 受阻时怎么称那支敌军：势力名·军名（军名已带势力名的不再冠）
  function foeLabel(bk) {
    var fac = String(bk.faction || ''), name = String(bk.armyName || '某军');
    return fac && name.indexOf(fac) !== 0 ? fac + '·' + name : name;
  }
  function facName(game, ref) {
    var s = String(ref == null ? '' : ref);
    var f = (game.facs || []).find(function (x) { return x && (String(x.id) === s || x.name === s); });
    return f ? String(f.name || f.id) : s;
  }
  // 这块地上与此军交战之敌的军（兵最多的那支），没有给 null
  function foeIn(army, regionId, game, seen) {
    var list = (seen.byRegion.get(String(regionId)) || []).filter(function (x) {
      return x !== army && !x.destroyed && !x.disbanded && Number(x.soldiers) > 0 && hereOf(x, game) === String(regionId) && hostile(army, x, game, seen.pairs);
    });
    // 等兵数也按稳定军号决胜。同一次接触不能因读档后数组顺序改变而换了对手。
    list.sort(function (p, q) {
      var count=(Number(q.soldiers)||0)-(Number(p.soldiers)||0);
      if(count)return count;
      var a=String(p.id||p.name||''),b=String(q.id||q.name||'');
      return a<b?-1:a>b?1:0;
    });
    return list[0] || null;
  }

  // 接战规矩（11-23 同志定甲）：两支军同在一块或相邻一程才相接。哪支认不出在哪块的给 null（不判）
  function contact(a, b, game) {
    game = game || global.GM;
    if (!a || !b || !usable(game)) return null;
    var x = hereOf(a, game), y = hereOf(b, game);
    if (!x || !y) return null;
    return { touch: x === y || neighborsOf(game, x).indexOf(y) >= 0 || neighborsOf(game, y).indexOf(x) >= 0, a: nameOf(game, x), b: nameOf(game, y) };
  }

  function fail(reason) { return { ok: false, reason: reason }; }

  // 定路线：从此军现在所在的地块到去处，经哪几块、多少公里、约几日几回合（只算不写）
  function plan(army, to, game, opts) {
    game = game || global.GM; opts = opts || {};
    if (!army) return fail('查无此军');
    if (!usable(game)) return fail('此剧本舆图没有地块，不逐块行军');
    if (army.dispersed === true) return fail('此军散驻各地，不能整军调动');
    var from = opts.fromRegionId ? String(opts.fromRegionId) : hereOf(army, game);
    if (!from) return fail('此军驻在哪块地认不出，未能成行');
    var toId = targetOf(army, to, game, from);
    if (!toId) return fail('去处「' + to + '」在舆图上认不出是哪块地');
    var toName = nameOf(game, toId);
    if (toId === from) return { ok: false, here: true, reason: '此军已驻' + toName, fromRegionId: from, toRegionId: toId, toName: toName };
    var route = routes().planRoute(mapOf(game), from, toId, { mode: 'land', avoidRegionIds:opts.avoidRegionIds, fresh:!!opts.fresh });
    if (!route || route.status !== 'reachable' || !Array.isArray(route.segments) || !route.segments.length) return fail('无路可达' + toName);
    var p = pace(army), days = route.km / Math.max(p.kmPerDay, 0.1);
    return { ok: true, fromRegionId: from, toRegionId: toId, toName: toName, route: route, pace: p,
      days: days, turns: Math.max(1, Math.ceil(days / turnDays())) };
  }

  // 把一道令的路线换成新算的（立令、被挪动后重走都用）
  function layRoute(order, p, game) {
    var names = p.route.path.map(function (id) { return nameOf(game, id); });
    order.fromRegionId = p.fromRegionId; order.toRegionId = p.toRegionId; order.toName = p.toName;
    order.regionPath = p.route.path.map(String); order.path = names;
    order.routeDescription = '经' + names.join('→');
    order.segments = p.route.segments.map(function (s) { return { toRegionId: String(s.toRegionId), km: Math.round(Number(s.km) * 10) / 10 }; });
    order.seg = 0; order.segKm = 0; order.km = Math.round(p.route.km);
    order.kmPerDay = p.pace.kmPerDay; order.pace = p.pace.kind;
    return names;
  }

  // 立一道行军令：同一支军原有在途的令作废，从现在所在重走。返回 { ok, order } 或 { ok:false, reason, here }
  function start(army, to, opts) {
    opts = opts || {};
    var game = opts.game || global.GM;
    var p = plan(army, to, game, opts);
    if (!p.ok) return p;
    var old = activeOrder(army, game);
    if (old) old.status = 'superseded';
    game.marchOrders = (Array.isArray(game.marchOrders) ? game.marchOrders : []).filter(function (o) { return o && o.status === 'marching'; });
    var order = { id: typeof global.uid === 'function' ? global.uid() : 'march-' + Date.now(), armyId: army.id || army.name, armyName: army.name || '',
      to: String(to), status: 'marching', source: opts.source || '', startTurn: game.turn || 0, startDay: nowDay(game), progress: 0, daysMarched: 0 };
    // 他国自主调动仍由正式行军账推进。军中有记录，不等于玩家已收到调令。
    if (opts.localDirective && opts.localDirective.armyId === order.armyId &&
        opts.localDirective.destinationId === String(p.toRegionId) && opts.localDirective.sourceActionId) {
      order.localDirective = opts.localDirective;
    }
    var names = layRoute(order, p, game);
    order.from = names[0];
    order.totalDays = Math.ceil(p.days); order.totalTurns = p.turns; order.eta = order.startTurn + p.turns;
    game.marchOrders.push(order);
    army.destination = p.toName; army.destinationRegionId = p.toRegionId; army.state = 'marching';
    army._remainingDistance = 0; army.marchDaysLeft = 0;
    if (opts.quiet !== true) {
      note((army.name || '某军') + '自' + names[0] + '开拔，往' + p.toName + '，' + order.routeDescription +
        '，约' + order.totalDays + '日（' + order.totalTurns + '回合）' + (p.pace.why.length ? '；' + p.pace.why.join('、') + '行迟' : ''), order);
      recordClockEvent(game, { kind: 'start', armyId: order.armyId, armyName: order.armyName, from: names[0], to: p.toName });
    }
    return { ok: true, order: order };
  }

  function stopMarch(army) {
    army.destination = ''; delete army.destinationRegionId;
    if (army.state === 'marching') army.state = 'garrison';
    army._remainingDistance = 0; army.marchDaysLeft = 0;
  }

  // 限于有原始行动和在途令双重凭据的本地计划。原目的不变，位置与已耗日数也不倒退。
  function reviewLocalRoute(game,army,row,source,decision){
    var order=activeOrder(army,game);
    var local=game&&game._npcActionState&&game._npcActionState.localStrategy;
    if(!decision||game!==global.GM||!source||!order||order.sourceActionId!==source||order.armyId!==army.id||
       !local||!Array.isArray(local.active)||local.active.indexOf(row)<0||row.provider!=='LocalArmyAI'||
       row.track.armyId!==army.id||String(order.toRegionId)!==row.track.destinationId)return false;
    if(source!==row.actionId&&!(game.commandOrders||[]).some(function(o){
      return o&&o.armyId===army.id&&o.status==='executed'&&o.sourceActionId===row.actionId&&o.lastResponseActionId===source;
    }))return false;
    if(decision.stop){
      order.status='cancelled';order.stoppedReason=decision.stop;stopMarch(army);
      note((army.name||'某军')+'原令中止，留驻当地。'+decision.stop,order);
      recordClockEvent(game,{kind:'halt',armyId:army.id,armyName:army.name,to:order.toName});
      return true;
    }
    var here=hereOf(army,game),p=decision.plan;
    if(!order.blocked||!here||!p||!p.ok||p.fromRegionId!==here||String(p.toRegionId)!==row.track.destinationId||
       p.route.path.indexOf(String(order.blocked.regionId))!==-1)return false;
    order.avoidedRegions=(order.avoidedRegions||[]).concat([String(order.blocked.regionId)]).slice(-3);
    layRoute(order,p,game);
    order.totalDays=Number(order.daysMarched||0)+Math.ceil(p.days);
    order.totalTurns=Math.ceil(order.totalDays/turnDays());order.eta=Number(game.turn)+p.turns;
    delete order.blocked;
    note((army.name||'某军')+'前路受阻，改道'+order.routeDescription+'，仍赴'+order.toName+'。',order);
    recordClockEvent(game,{kind:'detour',armyId:army.id,armyName:army.name,to:order.toName});
    return true;
  }

  function arrive(order, army, game) {
    order.status = 'arrived';
    stopMarch(army);
    // 与发令回执逐笔核对，不能拿较早或后发的另一道行军令冒充到达。
    if(order.sourceActionId)army._arrivalSourceActionId=order.sourceActionId;
    else delete army._arrivalSourceActionId;
    army._arrivedTurn = game.turn || 0;
    army._arrivedDay = nowDay(game);
    // 远行之后粮秣不继（照军令移防抵达的旧规：走得越久越缺）
    var afterTravel = Math.max(0.3, 1.0 - (order.daysMarched / 1000) * 0.3);
    // 抵达只能给行军损耗设上限，补充由原仓储结算。到达补给地也不算已领粮。
    if (order.localDirective) {
      if (Number.isFinite(army.supplyRatio)) afterTravel = Math.min(afterTravel, Math.max(0, army.supplyRatio));
      if (Number.isFinite(army.supply)) afterTravel = Math.min(afterTravel, Math.max(0, army.supply / 100));
    }
    army.supplyRatio = afterTravel;
    note((army.name || '某军') + '已抵达' + order.toName + '。', order);
    recordClockEvent(game, { kind: 'arrive', armyId: order.armyId, armyName: order.armyName || army.name, to: order.toName });
  }

  // 旧档与旧路子留下的在途军：从现在所在按地块重走；去处认不出、无路可达的作罢，记一笔
  function adoptLegacy(game) {
    var give = function (army, to, source) {
      var r = start(army, to, { game: game, source: source, quiet: true });
      if (!r.ok) {
        if (!r.here) note((army.name || '某军') + '调往「' + to + '」未成：' + r.reason + '，仍驻原地。');
        stopMarch(army);
      }
    };
    (game.marchOrders || []).slice().forEach(function (o) {
      if (!o || o.status !== 'marching' || Array.isArray(o.regionPath)) return;
      var army = armyOf(o, game);
      o.status = 'superseded';
      if (army) give(army, o.to, o.source || 'legacy-order');
    });
    (game.armies || []).forEach(function (a) {
      if (!a || a.destroyed || a.disbanded || !String(a.destination || '').trim() || activeOrder(a, game)) return;
      give(a, a.destination, 'legacy-destination');
    });
    game.marchOrders = (game.marchOrders || []).filter(function (o) { return o && o.status === 'marching'; });
  }

  function kmLeft(order) {
    var left = 0;
    for (var i = order.seg; i < order.segments.length; i++) left += order.segments[i].km;
    return Math.max(0, left - order.segKm);
  }
  // 照这道令的脚程还要走几日（给模型的行军状况、裁判看的军的现值都照它）
  function daysLeft(order) { return Math.ceil(kmLeft(order) / Math.max(Number(order.kmPerDay) || KM_PER_DAY, 0.1)); }

  // 「谁在哪块」随挪随记：同一回合里后走的军看得见先走的军已到哪块，不会从它身边穿过去
  function shift(seen, army, from, to) {
    var was = seen.byRegion.get(from), i = was ? was.indexOf(army) : -1;
    if (i >= 0) was.splice(i, 1);
    var now = seen.byRegion.get(to);
    if (!now) seen.byRegion.set(to, now = []);
    if (now.indexOf(army) < 0) now.push(army);
  }

  // 走一日（或不足一日的零头）：走满一程就落到下一块，走完全程即抵达；
  // 下一程有交战之敌的，停在这块，这一日余下的路不走，打不打交推演；明日再看敌走了没有
  function walkDay(w, today, game, seen) {
    var order = w.order, army = w.army, budget = w.kmPerDay * today, prev = order.blocked;
    delete order.blocked;
    while (budget > 1e-6 && order.seg < order.segments.length) {
      var s = order.segments[order.seg], need = Math.max(0, s.km - order.segKm);
      // 只差百万分之一公里的算走满：逐日累加有零头误差，不能因此迟到一日
      if (budget < need - 1e-6) { order.segKm += budget; budget = 0; break; }
      var foe = foeIn(army, s.toRegionId, game, seen);
      if (foe) {
        var foeId = String(foe.id || foe.name);
        order.blocked = { regionId: String(s.toRegionId), regionName: nameOf(game, s.toRegionId), armyId: foeId,
          armyName: String(foe.name || '某军'), faction: facName(game, foe.faction || foe.factionId || ''),
          sinceTurn: prev && prev.armyId === foeId ? prev.sinceTurn : (game.turn || 0),
          sinceDay: prev && prev.armyId === foeId && typeof prev.sinceDay === 'number' ? prev.sinceDay : nowDay(game) };
        budget = 0;
        break;
      }
      budget = Math.max(0, budget - need); order.segKm = 0; order.seg += 1;
      locs().moveArmy(army, game, s.toRegionId);
      shift(seen, army, String(order.regionPath[order.seg - 1]), String(s.toRegionId));
      army.destinationRegionId = order.toRegionId;
      w.passed.push(nameOf(game, s.toRegionId));
    }
    order.daysMarched = (order.daysMarched || 0) + (today - budget / Math.max(w.kmPerDay, 0.1));
    if (order.seg >= order.segments.length) { w.done = true; arrive(order, army, game); }
  }

  // 沿路走（11-23 同志定：行军挪进日拍）：一日一日走，每日各军各走一日的路，谁先到一块谁先占住。
  // 过回合调一次，在里头逐日走满这一回合的日数；上了时钟由日拍每日调一次（days=1），落点、受阻、进度都一样。
  // 先前一回合一次走完：排在前头的军先走满一个月，后走的军会被早该走开的敌挡住，也会从刚到的敌军身边穿过去。
  function advance(game, days, opts) {
    game = game || global.GM;
    opts = opts || {};
    if (!game || !usable(game)) return [];
    days = Number(days) > 0 ? Number(days) : turnDays();
    var conciseLog = !!(opts.dailyTick || isClockEnabled(game));
    adoptLegacy(game);
    // 旧的按目的地行军（tm-feudal-warfare.js）在有地块的剧本里不再动手，它留下的行军简报清掉，免得提示词里重复
    game._marchReport = '';
    var walking = [];
    (game.marchOrders || []).slice().forEach(function (order) {
      if (!order || order.status !== 'marching' || !Array.isArray(order.regionPath)) return;
      var army = armyOf(order, game);
      if (!army || army.destroyed || army.disbanded || !(Number(army.soldiers) > 0)) { order.status = 'cancelled'; return; }
      // 这支军被别处挪动过（战败退走、就地改驻），从现在所在重定路线
      var here = hereOf(army, game);
      if (here && here !== String(order.regionPath[order.seg])) {
        var again = plan(army, order.toRegionId, game, { fromRegionId: here });
        if (again.here) { arrive(order, army, game); return; }
        if (!again.ok) {
          order.status = 'cancelled'; stopMarch(army);
          note((army.name || '某军') + '往' + order.toName + '的行军作罢：' + again.reason + '。', order);
          return;
        }
        layRoute(order, again, game);
      }
      // 先复核行军依据再迈步。日钟中的战略复核在推进之后，不能先越境再得知已经停战。
      if (order.localDirective && reviewDirective) {
        var issue = reviewDirective(game, army, order);
        if (issue) {
          order.status = 'cancelled'; order.stoppedReason = issue; stopMarch(army);
          army._localMarchStop = {sourceActionId:order.sourceActionId,reason:issue};
          recordClockEvent(game, { kind:'halt', armyId:army.id, armyName:army.name, to:order.toName });
          return;
        }
      }
      var p = pace(army);
      order.kmPerDay = p.kmPerDay; order.pace = p.kind;
      walking.push({ order: order, army: army, kmPerDay: p.kmPerDay, passed: [], wasBlocked: order.blocked, done: false });
    });
    // 没有在途的军就不点各军所在（日拍里空转的日子省下这一遍）
    if (walking.length) {
      var seen = { pairs: warPairs(game), byRegion: armiesByRegion(game) };
      for (var rest = days; rest > 1e-6; rest -= 1) {
        var today = Math.min(1, rest);
        walking.forEach(function (w) { if (!w.done) walkDay(w, today, game, seen); });
      }
    }
    var moved = [], td = turnDays();
    walking.forEach(function (w) {
      var order = w.order, army = w.army;
      if (w.done) { moved.push({ army: army.name, passed: w.passed, arrived: true }); return; }
      // 进度按已走的日数折回合（逐日调与一回合调一次得数相同）
      var left = kmLeft(order) / Math.max(w.kmPerDay, 0.1), turnsLeft = Math.max(1, Math.ceil(left / td));
      order.progress = Math.max(1, Math.ceil(order.daysMarched / td - 1e-9));
      order.totalDays = Math.ceil(order.daysMarched + left);
      order.totalTurns = order.progress + turnsLeft;
      order.eta = (game.turn || 0) + turnsLeft;
      // 记事：新受阻的记受阻；传统回合模式记经过哪几块，时钟日拍模式（5.3 第 3 条）只记开拔/受阻/抵达不刷过境
      var bk = order.blocked, was = w.wasBlocked;
      if (bk && !(was && was.armyId === bk.armyId)) {
        var curPlace = nameOf(game, order.regionPath[order.seg]);
        note((army.name || '某军') + '往' + order.toName + '，行至' + curPlace + '，为' +
          foeLabel(bk) + '所阻（敌驻' + bk.regionName + '），止步待命。', order);
        recordClockEvent(game, { kind: 'blocked', armyId: order.armyId, armyName: order.armyName || army.name, to: order.toName, region: curPlace, foe: foeLabel(bk) });
      } else if (!conciseLog && w.passed.length) note((army.name || '某军') + '经' + w.passed.join('、') + '，往' + order.toName + '尚余约' + Math.ceil(left) + '日。', order);
      moved.push({ army: army.name, passed: w.passed, arrived: false });
    });
    game.marchOrders = (game.marchOrders || []).filter(function (o) { return o && o.status === 'marching'; });
    return moved;
  }

  // 主推演提示词【行军状况】：每支在途军往哪、现在哪块、还要经哪几块、约几日到；时钟模式下标明自上次推演以来的动态
  var PROMPT_CAP = 40;
  function promptText(game, opts) {
    game = game || global.GM;
    opts = opts || {};
    if (!usable(game)) return '';
    var orders = ((game && game.marchOrders) || []).filter(function (o) { return o && o.status === 'marching' && Array.isArray(o.regionPath); });
    var cw = (opts.clockWindow && opts.clockWindow.clockDriven) ? opts.clockWindow : null;
    if (!cw && isClockEnabled(game)) {
      var toNow = nowDay(game);
      var fromLast = Number(game.clock && game.clock.lastInferenceDay) || 0;
      cw = { clockDriven: true, fromDay: fromLast, toDay: toNow, elapsedDays: Math.max(0, toNow - fromLast) };
    }
    if (cw) {
      var recentAll = Array.isArray(game._clockMarchEvents) ? game._clockMarchEvents : [];
      var fromD = Number(cw.fromDay) || 0, toD = Number(cw.toDay) || nowDay(game);
      var recent = recentAll.filter(function (ev) {
        if (!ev) return false;
        var d = Number(ev.day) || 0;
        return d >= fromD && d <= toD;
      });
      if (!orders.length && !recent.length) return '';
      var elapsed = typeof cw.elapsedDays === 'number' ? cw.elapsedDays : Math.max(0, toD - fromD);
      var cLines = ['【行军状况】逐块行军（自上次推演第 ' + fromD + ' 日至今日第 ' + toD + ' 日，共 ' + elapsed + ' 日）：日行一舍（约 17 公里），骑军加倍，炮械兵占两成以上的减半，冬季与五万以上大军更迟'];
      orders.slice(0, PROMPT_CAP).forEach(function (o) {
        var rest = o.regionPath.slice(o.seg + 1).map(function (id) { return nameOf(game, id); });
        var left = daysLeft(o), bk = o.blocked;
        var sinceStr = bk && typeof bk.sinceDay === 'number' ? '（自第 ' + bk.sinceDay + ' 日起）' : '';
        cLines.push('  ' + (o.armyName || '某军') + '：往' + o.toName + '，现在' + nameOf(game, o.regionPath[o.seg]) +
          (bk ? '，为' + foeLabel(bk) + '所阻' + sinceStr + '（敌驻' + bk.regionName + '，与此相邻），止步待命' :
            (rest.length > 1 ? '，余经' + rest.slice(0, -1).join('、') : '') + '，约 ' + left + ' 日到'));
      });
      if (recent.length) {
        var rText = recent.slice(-24).map(function (ev) {
          if (ev.kind === 'halt') return '第' + ev.day + '日 ' + ev.armyName + '中止原令，未抵' + ev.to;
          if (ev.kind === 'detour') return '第' + ev.day + '日 ' + ev.armyName + '前路受阻，改道往' + ev.to;
          if (ev.kind === 'arrive') return '第' + ev.day + '日 ' + ev.armyName + '抵达' + ev.to;
          if (ev.kind === 'blocked') return '第' + ev.day + '日 ' + ev.armyName + '于' + ev.region + '为' + ev.foe + '所阻';
          return '第' + ev.day + '日 ' + ev.armyName + '自' + ev.from + '开拔往' + ev.to;
        });
        cLines.push('  [自上次推演以来行军动态] ' + rText.join('；'));
      }
      if (orders.some(function (o) { return o.blocked; })) cLines.push('  （受阻的军与敌相邻，打不打由推演定：要打写 battleResult；敌退后日拍自动续行）');
      if (orders.length > PROMPT_CAP) cLines.push('  （另有 ' + (orders.length - PROMPT_CAP) + ' 支在途，从略）');
      return cLines.join('\n');
    }
    if (!orders.length) return '';
    var days = turnDays();
    var lines = ['【行军状况】逐块行军：日行一舍（约 17 公里），骑军加倍，炮械兵占两成以上的减半，冬季与五万以上大军更迟；每回合 ' + days + ' 日'];
    orders.slice(0, PROMPT_CAP).forEach(function (o) {
      var rest = o.regionPath.slice(o.seg + 1).map(function (id) { return nameOf(game, id); });
      var left = daysLeft(o), bk = o.blocked;
      lines.push('  ' + (o.armyName || '某军') + '：往' + o.toName + '，现在' + nameOf(game, o.regionPath[o.seg]) +
        (bk ? '，为' + foeLabel(bk) + '所阻（敌驻' + bk.regionName + '，与此相邻），止步待命' :
          (rest.length > 1 ? '，余经' + rest.slice(0, -1).join('、') : '') + '，约 ' + left + ' 日（' + Math.max(1, Math.ceil(left / days)) + ' 回合）到'));
    });
    if (orders.some(function (o) { return o.blocked; })) lines.push('  （受阻的军与敌相邻，打不打由推演定：要打写 battleResult；敌退了下回合接着走）');
    if (orders.length > PROMPT_CAP) lines.push('  （另有 ' + (orders.length - PROMPT_CAP) + ' 支在途，从略）');
    return lines.join('\n');
  }

  global.TM = global.TM || {};
  global.TM.ArmyMarch = { registerDirectiveReview:registerDirectiveReview, reviewLocalRoute:reviewLocalRoute, publicWarPairs: function(g){return warPairs(g,true);}, usable: usable, plan: plan, start: start, advance: advance, pace: pace, activeOrder: activeOrder,
    nearby: nearby, daysLeft: daysLeft, promptText: promptText, contact: contact, hostile: hostile, markInferenceDone: markInferenceDone, KM_PER_DAY: KM_PER_DAY };

  // 排在 MarchSystem（33）之前：先把旧令换成逐块行军，余下没地块的旧令仍由它推进。
  // 记在日拍（daily）：现在过回合各步一齐跑一次，ctx.days 是这一回合的日数；分批跑时 ctx.batchDays 是这一批的日数
  if (global.SettlementPipeline && typeof global.SettlementPipeline.register === 'function') {
    global.SettlementPipeline.register('regionMarch', '逐块行军', function (ctx) { advance(global.GM, ctx && (ctx.batchDays || ctx.days)); }, 32, 'daily');
  }
})(typeof window !== 'undefined' ? window : globalThis);
