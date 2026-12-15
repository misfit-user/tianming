(function(global) {
  'use strict';
  // 党派的名册和近账在 live 世界，不从剧本 P.parties 搬一条进来。数值仍交现有党派引擎落。
  var TM = global.TM, Referee = TM.Referee, Writes = Referee.Writes;
  var INPUT = ['party','side','metric','direction','degree','reason','again','matter'];
  var METRICS = { influence:'影响力', cohesion:'凝聚力' }, WAY = { '升':1, '降':-1 };
  var TURN_BOOKS = ['variables','characters','factions','parties','classes','military','map'];
  function own(x,k) { return !!x && Object.prototype.hasOwnProperty.call(x,k); }
  function obj(x) { return x && typeof x === 'object' && !Array.isArray(x); }
  function array(x) { return Array.isArray(x) ? x : []; }
  function str(x) { return typeof x === 'string' ? x.trim() : ''; }
  function ref(x) { return typeof x === 'number' && Number.isFinite(x) ? String(x) : str(x); }
  function copy(x) { return JSON.parse(JSON.stringify(x)); }
  function fail(error) { return { error:error }; }
  function stop(reason) { return { stop:{ ok:false, reason:reason } }; }

  // 名称字段、编号字段各有各的含义；编号认不出或两处相冲不能隐式回退。
  function owner(G, row, otherwise) {
    var facs = array(G.facs).filter(Boolean), hit = [];
    var id = ref(row.factionId);
    if (row.factionId != null && row.factionId !== '') {
      var ids = facs.filter(function(f) { return id && ref(f.id) === id; });
      if (ids.length !== 1) return null;
      hit.push(ids[0]);
    }
    for (var k of ['faction','factionName']) {
      if (row[k] == null || row[k] === '') continue;
      var named = ref(row[k]);
      var names = facs.filter(function(f) { return named && (str(f.name) === named || ref(f.id) === named); });
      if (names.length !== 1) return null;
      hit.push(names[0]);
    }
    return hit.length ? (hit.every(function(f) { return f === hit[0]; }) ? hit[0] : null) : otherwise;
  }

  function target(query, side) {
    var G = global.GM, hit = Writes.find('party',query,side);
    if (!hit.it) return fail(Writes.missText('party',query,hit));
    var p = hit.it, name = str(p.name), id = ref(p.id);
    var local = Writes.localLedgerOwner();
    var fac = owner(G,p,local), sideKey = fac && (ref(fac.id) || str(fac.name));
    var partyKey = id || name;
    var native = G.nativeWorld, parties = array(G.parties).filter(Boolean);
    var all = parties.concat(array(native && native.parties).filter(function(v) { return v && parties.indexOf(v) < 0; }));
    if (!sideKey || Writes.find('fac',sideKey).it !== fac || p.crossFaction || (hit.side && hit.side !== fac)) return fail('党派所属缺失、冲突或不在写明的那一方');
    if (!name || p.name !== name || all.filter(function(v) { return str(v.name) === name; }).length !== 1) return fail('党派近账按名记，同名或异常党名不能唯一归账');
    var idx=G._indices&&G._indices.partyByName;
    if (idx && (typeof idx.get!=='function'||typeof idx.has!=='function'||idx.get(name)!==p)) return fail('党派索引与实账不一致');
    if (!partyKey || Writes.find('party',partyKey).it !== p || (id && all.filter(function(v) { return ref(v.id) === id; }).length !== 1)) return fail('党派未有可唯一定位的编号或全名');
    if (!obj(G.partyState) || !own(G.partyState,name) || !obj(G.partyState[name])) return fail('该方没有这党的现成账，不新开账');
    var ledger = G.partyState[name], scope = native && native.scope;
    // 老账按名、只替当时开局本方建账。外方如有明确署名的现成账才可写；原生视图之外一律不代写。
    if (owner(G,ledger,local) !== fac || (scope && (ref(scope.factionId) !== ref(fac.id) || array(scope.partyIds).indexOf(p.id) < 0)) ||
        (own(ledger,'name') && ledger.name !== name) || (own(ledger,'partyId') && (!id || ref(ledger.partyId) !== id)) ||
        Object.keys(G.partyState).some(function(key) { return key !== name && G.partyState[key] === ledger; })) return fail('党派近账归属不符，不能借名或共用账');
    var shown = [METRICS.influence+' '+(Number.isFinite(p.influence) ? p.influence : '未记'), METRICS.cohesion+' '+(Number.isFinite(p.cohesion) ? p.cohesion : '未记')];
    var label = name+'（'+str(fac.name)+'）'+(id ? '〔'+id+'〕' : '');
    var signature = JSON.stringify([partyKey,sideKey,p.name,p.id,p.factionId,p.faction,p.factionName,G.turn,
      p.influence,p.cohesion,p._edictInfluenceBudget,p._cohesionCalibrationBudget,ledger,
      array(G.turnChanges && G.turnChanges.parties).filter(function(v) { return v && v.name === name; })]);
    return { p:p, party:partyKey, side:sideKey, ledger:ledger, label:label, key:'partyFortune:'+partyKey, signature:signature,
      text:label+'：'+shown.join('，')+'（第 '+G.turn+' 回合；两项各按原引擎结算同回合净幅度）' };
  }

  function forecast(G, t, row) {
    if (!own(METRICS,row.metric) || typeof row.metric !== 'string') return fail('只收影响力（influence）或凝聚力（cohesion），不写聚合量或其它党务');
    if (!own(WAY,row.direction) || typeof row.direction !== 'string') return fail('方向只写升、降');
    var degree = str(row.degree) && Writes.degree(row.degree);
    if (!degree) return fail('轻重只写轻、中、重、极');
    var requested = WAY[row.direction] * degree;
    if (typeof row.reason !== 'string' || !row.reason.trim() || row.reason.length > 120) return fail('缘由须是 1–120 字');
    var metric = row.metric, before = t.p[metric], ledger = t.ledger;
    if (!Number.isSafeInteger(G.turn) || G.turn < 0 || !own(t.p,metric) || !Number.isFinite(before) || before < 0 || before > 100) return fail('党派数值或当前回合未有效记载');
    if (!own(ledger,metric) || !Number.isFinite(ledger[metric])) return fail('党派近账未记这一项，不补写');
    if (ledger[metric] !== before || (own(ledger,'_synced_'+metric) && ledger['_synced_'+metric] !== before)) return fail('名册与近账待并账，这笔不覆盖旧变动');
    if (ledger.historyLog != null && !Array.isArray(ledger.historyLog)) return fail('党派近账结构损坏，不覆盖旧账');
    var effects = TM.EdictEffects;
    if (!effects || typeof effects.partyNumeric !== 'function' || typeof effects.previewPartyNumeric !== 'function' || typeof global.recordChange !== 'function') return fail('党派数值或变动记账引擎没装上');
    var budget = t.p[metric === 'cohesion' ? '_cohesionCalibrationBudget' : '_edictInfluenceBudget'];
    if (budget != null && (!obj(budget) || (budget.turn === G.turn && !Number.isFinite(budget.net)))) return fail('该项同回合幅度账损坏');
    var expected = effects.previewPartyNumeric(G,t.p,metric,requested);
    if (!expected.ok || !Number.isFinite(expected.delta)) return fail('党派数值不能在现有引擎结算');
    if (expected.delta && Math.sign(expected.delta) !== Math.sign(requested)) return fail('现值精度会使变化方向相反，不落');
    expected.requested = requested;
    return expected;
  }

  function predictedTurnBook(G,t,row,p) {
    // recordChange 会补齐不存在的日常分类，但不准借此覆盖旧变动簿或向同名的两行落账。
    if (G.turnChanges != null && !obj(G.turnChanges)) return fail('回合变动簿结构损坏');
    var book = copy(G.turnChanges || {});
    for (var key of TURN_BOOKS) {
      if (book[key] != null && !Array.isArray(book[key])) return fail('回合变动簿结构损坏');
      if (!book[key]) book[key] = [];
    }
    var hits = book.parties.filter(function(v) { return v && v.name === t.p.name; });
    if (book.parties.some(function(v) { return !obj(v); }) || hits.length > 1 || (hits.length && !Array.isArray(hits[0].changes))) return fail('回合党派变动簿结构损坏或同名');
    var slot = hits[0];
    if (!slot) {
      slot = { name:t.p.name, changes:[] };
      book.parties.push(slot);
    }
    slot.changes.push({ field:row.metric,oldValue:p.old,newValue:p.new,reason:row.reason });
    return { book:book };
  }

  function land(row) {
    var G = global.GM, t = target(row.party,row.side);
    if (t.error) return t.error;
    if (t.party !== row.party || t.side !== row.side || t.signature !== row.expected) return '党派编号、所属或数值实账已变';
    var p = forecast(G,t,row);
    if (p.error) return p.error;
    if (p.delta === 0) return '依现有引擎结算不会改变数值，不记空账';
    var name = t.p.name, metric = row.metric, beforeTurn = G.turn, expected = predictedTurnBook(G,t,row,p);
    if (expected.error) return expected.error;
    var roster = copy(G.parties), snapshot = roster[G.parties.indexOf(t.p)], mirror = copy(G.partyState), near = mirror[name];
    snapshot[metric] = p.new;
    if (p.reset) snapshot[p.budgetKey] = { turn:beforeTurn,net:0 };
    snapshot[p.budgetKey].net = p.net;
    near[metric] = p.new;
    near['_synced_'+metric] = p.new;
    near.historyLog = array(near.historyLog).concat({ turn:beforeTurn, field:metric, delta:p.delta, reason:row.reason }).slice(-16);
    // 不传诏令行：裁判落的是世界事实，不替玩家补做诏令、党务关系或回合结算。
    var got = TM.EdictEffects.partyNumeric(G,t.p,metric,p.requested,row.reason);
    if (!got || got.ok !== true || got.old !== p.old || got.new !== p.new || got.delta !== p.delta || G.turn !== beforeTurn ||
        JSON.stringify(G.parties) !== JSON.stringify(roster) || JSON.stringify(G.partyState) !== JSON.stringify(mirror) ||
        JSON.stringify(G.turnChanges) !== JSON.stringify(expected.book)) return '党派实账、近账或变动记录与预计不符';
    return true;
  }

  function look(input,kit) {
    var odd = Reflect.ownKeys(input).find(function(k) { return INPUT.indexOf(k) < 0; });
    if (odd !== undefined) return stop('只写党派消长，不收「'+String(odd)+'」');
    if (!str(input.party) || !str(input.side)) return stop('须写明党派及所属势力的编号或全名');
    if (['again','matter'].some(function(k) { return own(input,k) && typeof input[k] !== 'string'; })) return stop('件号和另记缘由须为文字');
    var t = target(input.party,input.side);
    if (t.error) return stop(t.error);
    var row = { party:t.party, side:t.side, metric:input.metric, direction:input.direction, degree:input.degree, reason:str(input.reason), expected:t.signature };
    var p = forecast(kit.world(),t,row);
    if (p.error) return stop(p.error);
    return { row:row, estimate:p, label:t.label, keys:[t.key], moves:p.delta ? [{
      what:t.key+'·'+row.metric, dir:Math.sign(p.delta), text:t.label+'·'+METRICS[row.metric]+(p.delta > 0 ? '增' : '减')
    }] : [] };
  }
  function run(input,kit,how) {
    var l = how.look, row = l.row, p = l.estimate, metric = METRICS[row.metric];
    if (p.delta === 0) return { ok:true,changed:false,text:l.label+'·'+metric+'仍为 '+p.old+'；范围、回合幅度或数值精度下未改动，不记账。' };
    var got = kit.applyField('party_changes',row,{ _landPartyFortune:true });
    if (!got.ok) return { ok:false,reason:'党派消长未落：'+got.failed.map(function(f) { return kit.str(f && (f.reason || f.code)); }).join('；').slice(0,200) };
    return { ok:true,changed:true,text:l.label+'·'+metric+'：'+p.old+' → '+p.new+'（请求 '+p.requested+'，实落 '+Number(p.delta.toFixed(10))+'）',
      entry:{ party:row.party,side:row.side,metric:row.metric,before:p.old,after:p.new,requested:p.requested,delta:p.delta,reason:row.reason } };
  }

  Referee.PartyFortune = { target:target, land:land };
  Writes.define({
    name:'partyFortune',field:'party_changes',
    description:'只增减已有党派的影响力或凝聚力。先看 partyFortune:党派编号（旧档可用唯一全名）；明确所属，近账须可唯一归属。方向写升、降；轻、中、重、极折为 2、5、10、18，每笔及同回合累计走原引擎净幅度，回执报实数。无账、待并账、同名不能写。不写全局聚合、党务、人事或诏令。',
    parameters:{ type:'object',additionalProperties:false,required:['party','side','metric','direction','degree','reason'],properties:{
      party:{type:'string',description:'党派编号或唯一全名'},side:{type:'string',description:'所属势力的编号或全名'},
      metric:{type:'string',enum:['influence','cohesion']},direction:{type:'string',enum:Object.keys(WAY)},degree:{type:'string',enum:Writes.DEGREES},
      reason:{type:'string',description:'为何有此变化，1–120 字'},again:{type:'string',description:'同件同向确为另一笔时说明'},
      matter:{type:'string',description:'归哪一件'}
    }},look:look,run:run
  });
})(typeof window !== 'undefined' ? window : globalThis);
