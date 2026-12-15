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

  // 一对党派的盟敌，实时名单与供廷议读取的正册须在这一对上先对得上。
  // 不在裁判写口运行 SocialFoundation.tick（那会把全世界数值、别党的旧差异一并落下）。
  var BOND = { ally:'结盟', rival:'交恶', neutral:'归平' };
  function retired(row) {
    // 与 PartyInference.activeParties 的现役筛选一致，另拒绝历史解散回合、解体状态。
    return row._dissolvedTurn!=null||row.disposedTurn!=null||row.mergedWith||row.dissolved||
      /湮灭|解散|dissolved|消亡|解体|merged/.test(String(row.status||''));
  }
  function namesParty(p,ref) { return TM.PartyGoals.matchesPartyName(p,ref); }
  function onlyParty(p,ref) {
    return namesParty(p,ref)&&array(global.GM.parties).every(function(v){return v===p||!namesParty(v,ref);});
  }
  function singleBond(t, other) {
    var p=t.p,s=t.ledger,n=other.p.name;
    // 正册除本名外可能还残留别号。只清同列已列本名、且按真实目标册唯一认到对方的别号。
    // 括注部分结盟、独立宿敌、近账别称和歧义旧档一律拒绝，不自动扩大关系。
    function names(list,roster) {
      return Array.isArray(list)&&list.every(function(x){
        if (!str(x)||str(x)!==x||x===other.party) return false;
        if (x===n) return onlyParty(other.p,x);
        if (x.indexOf(n+'(')===0||x.indexOf(n+'（')===0) return false;
        return !namesParty(other.p,x)||(roster===true&&list.indexOf(n)!==-1&&!/[()（）]/.test(x)&&onlyParty(other.p,x));
      })&&new Set(list).size===list.length;
    }
    if (!TM.PartyGoals||typeof TM.PartyGoals.matchesPartyName!=='function'||!onlyParty(other.p,n)||
        !names(p.allies,true)||!names(p.enemies,true)||!names(s.alliedWith)||!names(s.conflictWith)) return null;
    // 部分盟友、固定宿敌、独立中立名册有各自含义；不把它们覆盖成双向的整党关系。
    var extra=[p.rivals,p.alliedWith,p.conflictWith,p.neutrals,s.neutralWith];
    if (extra.some(function(a){return a!=null&&(!names(a)||a.indexOf(n)!==-1);})||
        [p.rivalParty,p.rival,p.allyParty,p.ally].some(function(v){
          return v!=null&&v!==''&&(!names([v])||v===n);
        })) return null;
    if (s.historyLog!=null&&(!Array.isArray(s.historyLog)||s.historyLog.length>16||
        s.historyLog.some(function(h){return !obj(h);}))) return null;
    var ally=p.allies.indexOf(n)!==-1, foe=p.enemies.indexOf(n)!==-1;
    if (ally&&foe||ally!==(s.alliedWith.indexOf(n)!==-1)||foe!==(s.conflictWith.indexOf(n)!==-1)) return null;
    return ally?'ally':foe?'rival':'neutral';
  }
  function bondView(keys) {
    var G=global.GM, ids=keys.split('|').sort();
    if (ids.length!==2||ids[0]===ids[1]||ids.some(function(k){return !/^[a-zA-Z0-9_-]{1,96}$/.test(k);})||
        !Number.isSafeInteger(G.turn)||G.turn<0) return fail('须为两个不同的在册党派编号和明确回合');
    var a=target(ids[0]),b=target(ids[1]);
    if (a.error||b.error) return fail(a.error||b.error);
    if (a.p.id!==ids[0]||b.p.id!==ids[1]||a.side!==b.side||a.p===b.p||a.ledger===b.ledger||
        [a,b].some(function(t){return t.p.name in Object.prototype||retired(t.p)||retired(t.ledger);})) return fail('只认同一方名册中确有近账的两个在册党派');
    var old=singleBond(a,b);
    if (!old||old!==singleBond(b,a)) return fail('盟敌正册和近账不对称、别称不明或有独立宿敌记载');
    var roster=array(G.nativeWorld&&G.nativeWorld.parties).concat(array(G.parties));
    var books=Array.from(new Set(roster)).concat(Object.keys(G.partyState).map(function(k){return G.partyState[k];}));
    var arrays=[a,b].flatMap(function(t){return [t.p.allies,t.p.enemies,t.ledger.alliedWith,t.ledger.conflictWith,t.ledger.historyLog];});
    if (arrays.some(function(arr){return arr&&books.reduce(function(c,row){
      return c+(obj(row)?Object.keys(row).filter(function(k){return row[k]===arr;}).length:0);
    },0)!==1;})) return fail('党派间有共用关系或近账，不能串写');
    var title=a.label+'与'+b.label;
    return {a:a,b:b,side:a.side,old:old,title:title,key:'partyBond:'+ids.join('|'),
      text:title+'：'+(old==='neutral'?'未结盟也未交恶':BOND[old]),
      signature:JSON.stringify([G.turn,a.side,a.p,a.ledger,b.p,b.ledger])};
  }
  function bondCheck(t,r) {
    if (t.error) return t.error;
    if (r.side!==t.side) return '须明写两党同属的势力编号';
    if (typeof r.relation!=='string'||!own(BOND,r.relation)||r.relation===t.old) return '只认结盟、交恶、归平；现状相同不记';
    if (!str(r.reason)||r.reason!==str(r.reason)||r.reason.length>40) return '缘由须为 1 至 40 字，旧账不截断';
  }
  function projectBond(p,other,relation) {
    var n=other.name;
    p.allies=p.allies.filter(function(v){return !namesParty(other,v);});
    p.enemies=p.enemies.filter(function(v){return !namesParty(other,v);});
    if (relation==='ally') p.allies.push(n);
    if (relation==='rival') p.enemies.push(n);
  }
  function bondLand(row) {
    if (!str(row.pair)||row.pair!==str(row.pair)) return '未指明双方';
    var G=global.GM,t=bondView(row.pair),why=bondCheck(t,row),sink=TM.Endturn&&TM.Endturn.AI&&TM.Endturn.AI.apply;
    if (why||'partyBond:'+row.pair!==t.key||t.signature!==row.expected) return why||'盟敌名单已变';
    if (!sink||typeof sink.landPartyRelation!=='function') return '党派关系落账未装上';
    var expected=copy(G.partyState),roster=copy(G.parties),rest=function(){return JSON.stringify([G.evtLog,G.turnChanges,G._turnReport]);},before=rest();
    var pair=[t.a,t.b],rel=row.relation;
    pair.forEach(function(x,i){
      var s=expected[x.p.name],other=pair[1-i].p.name;
      projectBond(roster[G.parties.indexOf(x.p)],pair[1-i].p,rel);
      s.alliedWith=s.alliedWith.filter(function(v){return v!==other;});
      s.conflictWith=s.conflictWith.filter(function(v){return v!==other;});
      if (rel==='ally') s.alliedWith.push(other);
      if (rel==='rival') s.conflictWith.push(other);
      s.historyLog=array(s.historyLog).concat({turn:G.turn,field:'relation',delta:0,reason:BOND[rel]+'·'+other+'·'+row.reason}).slice(-16);
    });
    var ok=sink.landPartyRelation({party:t.a.p.name,target:t.b.p.name,relation:rel,reason:row.reason},true);
    if (!ok||JSON.stringify(G.partyState)!==JSON.stringify(expected)) return '双方盟敌近账未能一致记入';
    pair.forEach(function(x,i){projectBond(x.p,pair[1-i].p,rel);});
    if (JSON.stringify(G.parties)!==JSON.stringify(roster)||before!==rest()||bondView(row.pair).old!==rel) return '盟敌正册或其它党务被改变';
    return true;
  }
  Referee.PartyBond={view:bondView,land:bondLand};
  Writes.define({
    name:'partyBond',field:'party_relation_changes',
    description:'先看 partyBond:一党编号|另一党编号。只改同方既有两党的整党盟敌，双方实账须一致；归平只撤双方现有盟敌。不改数值、议程、成员或势力外交。',
    parameters:{type:'object',additionalProperties:false,required:['party','target','side','relation','reason'],properties:{
      party:{type:'string'},target:{type:'string'},side:{type:'string'},relation:{type:'string',enum:Object.keys(BOND)},
      reason:{type:'string',minLength:1,maxLength:40},matter:{type:'string'},again:{type:'string'}}},
    look:function(input){
      if (Object.keys(input).some(function(k){return ['party','target','side','relation','reason','matter','again'].indexOf(k)<0;})||
          !str(input.party)||!str(input.target)||typeof input.party!=='string'||typeof input.target!=='string') return stop('只收两党编号、所属、关系和缘由');
      var pair=[input.party,input.target].sort().join('|'),t=bondView(pair),why=bondCheck(t,input);
      if (why) return stop(why);
      return {keys:[t.key],moves:[{what:t.key,dir:1,text:t.title+'改盟敌'}],t:t,
        row:{pair:pair,side:t.side,relation:input.relation,reason:input.reason,expected:t.signature}};
    },
    run:function(input,kit,how){
      var l=how.look,r=kit.applyField('party_relation_changes',l.row,{_landPartyBond:true});
      if (!r.ok) return {ok:false,reason:r.failed.map(function(v){return v.reason||v.code;}).join('；')};
      return {ok:true,changed:true,text:l.t.title+'：'+BOND[l.t.old]+' → '+BOND[l.row.relation]+'，'+l.row.reason,
        entry:{pair:l.row.pair,side:l.row.side,before:l.t.old,after:l.row.relation,reason:l.row.reason}};
    }
  });
  // 议程转向：旧党争回写只改 currentAgenda，目标正规化又会从 goals 中挑回旧议程。
  // 复用 PartyGoals 的目标格式、关联阶层和校准器的 92 分口径。不替未到期的同级目标收尾。
  function agendaView(id) {
    if (!str(id)||!/^[a-zA-Z0-9_-]{1,96}$/.test(id)) return fail('须有正式党派编号');
    var t=target(id),G=global.GM;
    if (t.error) return t;
    var p=t.p;
    if (p.id!==id||p.name in Object.prototype||retired(p)||retired(t.ledger)||
        !Number.isSafeInteger(G.turn)||G.turn<0||!Number.isSafeInteger(G.turn+6)||!Array.isArray(G.classes)||
        !str(p.currentAgenda)||p.currentAgenda!==str(p.currentAgenda)||p.partyGoals!=null||
        t.ledger.currentAgenda!=null||t.ledger.agenda_history!=null||
        p.shortGoal!=null&&typeof p.shortGoal!=='string') return fail('议程、归属或目标旧账不能唯一核实');
    if (p._agendaTurn!=null&&(!Number.isSafeInteger(p._agendaTurn)||p._agendaTurn<0||p._agendaTurn>G.turn)) return fail('旧议程回合异常');
    if (p.agenda_history!=null&&(!Array.isArray(p.agenda_history)||p.agenda_history.length>20||
        p.agenda_history.some(function(v){return !obj(v);}))) return fail('原议程近账格式异常或已满，不覆盖');
    var ids=new Set();
    if (p.goals!=null&&(!Array.isArray(p.goals)||p.goals.some(function(g){
      if (!obj(g)||!str(g.id)||g.id in Object.prototype||ids.has(g.id)||!str(g.kind)||!str(g.text)||
          g.party!==p.name||!str(g.status)||!Number.isFinite(g.priority)) return true;
      ids.add(g.id);
      return g.priority<0||g.priority>100||g.expiresTurn!=null&&(!Number.isSafeInteger(g.expiresTurn)||g.expiresTurn<0);
    }))) return fail('原目标册格式异常');
    var books=Array.from(new Set(array(G.nativeWorld&&G.nativeWorld.parties).concat(G.parties)));
    if (books.some(function(v){return v&&v!==p&&(p.goals&&v.goals===p.goals||p.agenda_history&&v.agenda_history===p.agenda_history);})||
        (p.goals&&p.goals===p.agenda_history)) return fail('两党共用目标或近账');
    var links=G.classes.map(function(v){return v&&[v.id,v.name,v.className,v.aliases,v.alias,v.otherNames,v.altNames,v.factionId,v.faction,v.factionName,v.crossFaction,v.supportingParties,v.supporting_parties];});
    return {key:'partyAgenda:'+id,t:t,old:p.currentAgenda,text:t.label+'：当前议程「'+p.currentAgenda+'」',
      signature:JSON.stringify([G.turn,t.side,p,t.ledger,links,G.parties.map(function(v){return v&&[v.id,v.name,v.aliases,v.alias,v.otherNames,v.altNames];})])};
  }
  function agendaCheck(v,row){
    if (v.error) return v.error;
    if (row.side!==v.t.side) return '须明写本党所属的势力编号';
    if (array(v.t.p.agenda_history).length>=20) return '议程近账已满，不覆盖旧账';
    if (array(v.t.p.goals).some(function(g) {
      return g.kind==='currentAgenda'&&g.status==='active'&&
        (g.priority>=92||g.text!==v.old||g.expiresTurn&&g.expiresTurn<global.GM.turn);
    })) return '多重当前议程或已有同级待办，不抢位';
    if (!str(row.agenda)||row.agenda!==str(row.agenda).replace(/\s+/g,' ')||row.agenda.length>60||
        row.agenda===v.old||row.agenda===v.t.p.shortGoal||array(v.t.p.goals).some(function(g){return g.text===row.agenda;})) return '新议程须为不同的 1 至 60 字原话，不复活旧目标';
    if (!str(row.reason)||row.reason!==str(row.reason)||row.reason.length>120) return '写明转向依据，至多 120 字';
  }
  function agendaLand(row) {
    var G=global.GM,v=agendaView(row.party),why=agendaCheck(v,row),sink=TM.Endturn&&TM.Endturn.AI&&TM.Endturn.AI.apply,Pg=TM.PartyGoals;
    if (why||row.expected!==v.signature) return why||'议程旧账或依据已改变';
    if (!Pg||!Pg.setGoal||!Pg.getActiveGoals||!sink||!sink.landPartyAgenda) return '目标或议程落账器未装上';
    var p=v.t.p,at=G.parties.indexOf(p),expected=copy(G.parties),after=expected[at];
    var guard=function(){return JSON.stringify([G.turn,G.partyState,G.classes,G.turnChanges,G.evtLog,G._turnReport]);},before=guard();
    // 只让原目标引擎造一条完整的议程目标。直接拿整本运行 setGoal 会整理旧目标、改短期目标和过期状态。
    var shell=copy(p);
    delete shell.partyGoals;delete shell.goals;delete shell.shortGoal;delete shell.currentAgenda;
    var world={turn:G.turn,parties:copy(G.parties),classes:copy(G.classes)};
    world.parties[at]=shell;
    var goal=Pg.setGoal(world,shell,{kind:'currentAgenda',text:row.agenda,priority:92,generatedFrom:'referee-agenda'},
      {turn:G.turn,source:'referee-agenda',expiresTurn:G.turn+6});
    if (!goal||!str(goal.id)||goal.party!==p.name||goal.text!==row.agenda||goal.status!=='active'||goal.kind!=='currentAgenda'||
        goal.priority!==92||goal.expiresTurn!==G.turn+6||goal.createdTurn!==G.turn||goal.source!=='referee-agenda'||
        array(p.goals).some(function(old){return old.id===goal.id;})) return '议程目标冲突或无法落账';
    // linkedClasses 只存名称：同名、别称重合、归属不明或外方的支持关系，均不能落进本党的目标。
    var fac=Writes.find('fac',v.t.side).it;
    if (!fac||!Pg.matchesClassName||!Pg.hasUniqueClassLink||!Array.isArray(goal.linkedClasses)||goal.linkedClasses.some(function(name){
      var matches=G.classes.filter(function(c){return Pg.matchesClassName(c,name);}),c=matches[0];
      return matches.length!==1||c.name!==name||retired(c)||owner(G,c,Writes.localLedgerOwner())!==fac||
        c.crossFaction||!Pg.hasUniqueClassLink(G,p,c);
    })) return '关联阶层或所支持的党名不唯一、所属不明或与党派不同方';
    after.currentAgenda=row.agenda;
    after.agenda_history=array(after.agenda_history).concat({turn:G.turn,agenda:row.agenda,outcome:row.reason,prev:v.old});
    after.goals=[copy(goal)].concat(array(after.goals));
    after._agendaTurn=G.turn;after._agendaSource='referee-agenda';
    // 真正的下一次读取会正规化、可能改账。先用脱离实账的目标册检验仍由本条居首。
    world.parties[at]=copy(after);
    var next=Pg.getActiveGoals(world,world.parties[at],{turn:G.turn+1,kind:'currentAgenda'});
    if (!next.length||next[0].id!==goal.id||world.parties[at].currentAgenda!==row.agenda) return '下一轮目标读取不能保持该议程';
    var expired=Pg.getActiveGoals(world,world.parties[at],{turn:G.turn+7,kind:'currentAgenda'});
    if (expired.some(function(g){return g.id===goal.id;})||world.parties[at].currentAgenda===row.agenda)
      return '议程过期后仍占用目标';
    if (!sink.landPartyAgenda({party:p.name,newAgenda:row.agenda,reason:row.reason},true)) return '未写入原议程近账';
    p.goals=[goal].concat(array(p.goals));p._agendaTurn=G.turn;p._agendaSource='referee-agenda';
    if (JSON.stringify(G.parties)!==JSON.stringify(expected)||guard()!==before||target(row.party).p!==p) return '议程实账、目标或旁账不符';
    return true;
  }
  Referee.PartyAgenda={view:agendaView,land:agendaLand};
  Writes.define({
    name:'partyAgenda',field:'party_agenda_shift',
    description:'先看 partyAgenda:党派编号。只记已有当前议程的转向和原目标册承认的一条新议程，不抢占同级目标，不动影响力。',
    parameters:{type:'object',additionalProperties:false,required:['party','side','agenda','reason'],properties:{
      party:{type:'string'},side:{type:'string'},agenda:{type:'string',minLength:1,maxLength:60},
      reason:{type:'string',minLength:1,maxLength:120},matter:{type:'string'},again:{type:'string'}}},
    look:function(input){
      var v=agendaView(input.party),why=agendaCheck(v,input);
      if (why||Object.keys(input).some(function(k){return ['party','side','agenda','reason','matter','again'].indexOf(k)<0;})) return stop(why||'只收议程原话和依据');
      return {keys:[v.key],moves:[{what:v.key,dir:1,text:v.t.label+'议程转向'}],v:v,
        row:{party:input.party,side:input.side,agenda:input.agenda,reason:input.reason,expected:v.signature}};
    },
    run:function(input,kit,how) {
      var l=how.look,r=kit.applyField('party_agenda_shift',l.row,{_landPartyAgenda:true});
      if (!r.ok) return {ok:false,reason:r.failed.map(function(v){return v.reason||v.code;}).join('；')};
      return {ok:true,changed:true,text:l.v.t.label+'议程「'+l.v.old+'」转为「'+l.row.agenda+'」',
        entry:{party:l.row.party,side:l.row.side,before:l.v.old,after:l.row.agenda,reason:l.row.reason}};
    }
  });

  // 本局 SocialFormation 入册的完整成员对照表。原结构化写口只改 leader/head；
  // leaderId 和人物名册上的两笔位阶也须同时改。不按籍贯注、资望绰号或副职推测人选。
  function chiefView(id) {
    if (!str(id)||!/^[a-zA-Z0-9_-]{1,96}$/.test(id)) return fail('须有在册党号');
    var G=global.GM,t=target(id);
    if (t.error) return t;
    var p=t.p,f=Writes.find('fac',t.side).it,idx=G._indices,native=G.nativeWorld;
    var names=p.members,ids=p.memberIds;
    if (!f||Writes.localLedgerOwner()!==f||!Number.isSafeInteger(G.turn)||G.turn<=0||
        !Number.isSafeInteger(p._createdTurn)||p._createdTurn<0||p._createdTurn>=G.turn||
        (p._refereeChiefTurn!=null&&(!Number.isSafeInteger(p._refereeChiefTurn)||p._refereeChiefTurn<=p._createdTurn||p._refereeChiefTurn>G.turn))||
        p.id!==id||p.name in Object.prototype||retired(p)||retired(t.ledger)||!str(p.leader)||p.head!==p.leader||!str(p.leaderId)||
        (p.sid&&G.sid!==p.sid)||p.leadership!=null||p.headId!=null||p.chief!=null||p.chiefId!=null||p.leaderName!=null||
        ['leader','head','leaderId','leadership','chief'].some(function(k){return own(t.ledger,k);})||
        !Array.isArray(names)||!Array.isArray(ids)||ids.length<2||ids.length>100||names.length!==ids.length||
        p.memberCount!==ids.length||!Array.isArray(G.chars)||!Array.isArray(G.parties)||
        !TM.PartyGoals||typeof TM.PartyGoals.matchesPartyName!=='function'||!onlyParty(p,p.name))
      return fail('只认本方在局内形成、已过成立回合且首领与位阶可核的完整党册');
    var people=[],old;
    for (var i=0;i<ids.length;i++){
      var key=ids[i],name=names[i];
      if (!str(key)||key!==str(key)||!str(name)||name!==str(name)||[name,key].some(function(k){return k in Object.prototype;})||
          names.indexOf(name)!==i||ids.indexOf(key)!==i||names.indexOf(key)>=0||ids.indexOf(name)>=0) return fail('成员名册和编号不能逐项配对');
      var hit=G.chars.filter(function(c){return c&&[c.name,c.id].some(function(k){return k===name||k===key;});}),c=hit[0];
      if (hit.length!==1||c.id!==key||c.name!==name||c.party!==p.name||c.partyId!==id||owner(G,c,null)!==f||c.crossFaction||
          Writes.find('char',key,t.side).it!==c||Writes.find('char',name).it!==c||
          c.alive===false||c.dead||c._fakeDeath||c.isPlayer||c.id===G.playerCharacterId||
          (global._tmFindPlayerCharRaw&&global._tmFindPlayerCharRaw()===c)||
          [G.playerInfo,global.P&&global.P.playerInfo].some(function(info){return info&&(info.characterId===c.id||info.characterName===name);})||
          (idx&&[idx.charById,idx.charByName].some(function(m,j){return m&&(typeof m.get!=='function'||m.get(j?name:key)!==c);}))||
          (native&&Array.isArray(native.chars)&&native.chars.some(function(v){return v&&v!==c&&(v.id===key||v.name===name);}))||
          (c.id===p.leaderId?(c.name!==p.leader||c.partyRank!=='党魁'):(c.name===p.leader||c.partyRank!=='成员')))
        return fail('人物党籍、当前位阶、在世与归属不能互证，或会代替本人改职');
      if (c.id===p.leaderId) old=c;
      people.push(c);
    }
    if (!old||G.chars.some(function(c){
      return c&&people.indexOf(c)<0&&(c.partyId===id||c.party===p.name||c.party&&namesParty(p,c.party));
    })||G.parties.some(function(q){
      if (!q||q===p) return false;
      var others=[q.leader,q.head,q.leaderId,q.leadership&&q.leadership.chief].concat(array(q.memberIds),
        typeof q.members==='string'?q.members.split(/[·、,，\s]+/):array(q.members));
      return others.some(function(v){
        if (v==null||v==='') return false;
        if (typeof v!=='string') return true;
        return names.indexOf(v.split(/[（(]/)[0].trim())>=0||ids.indexOf(v.trim())>=0;
      });
    })) return fail('另有未列成员、兼党或重名任职，不能只改本册');
    return {key:'partyChief:'+id,t:t,old:old,people:people,signature:JSON.stringify([G.turn,t.side,p,t.ledger,
        people.map(function(c){return [c.id,c.name,c.factionId,c.faction,c.factionName,c.partyId,c.party,c.partyRank];})]),
      text:t.label+'，现任党魁 '+old.name+'〔'+old.id+'〕，在册成员：'+people.filter(function(c){return c!==old;})
        .map(function(c){return c.name+'〔'+c.id+'〕';}).join('、')};
  }
  function chiefCheck(v,row){
    if (v.error) return v.error;
    if (v.t.side!==row.side||v.t.p._refereeChiefTurn===global.GM.turn) return '所属不符或同回合已经换首';
    if (!v.people.some(function(c){return c.id===row.actor&&c!==v.old;})) return '只可推举本册其他成员，须填人物编号';
    if (!str(row.reason)||row.reason!==str(row.reason)||row.reason.length>120) return '须给出 1 至 120 字换首依据';
  }
  function chiefLand(row){
    var G=global.GM,v=chiefView(row.party),why=chiefCheck(v,row),sink=TM.AIChange&&TM.AIChange.Narrative;
    if (why||row.expected!==v.signature) return why||'党册或人选已经改变';
    if (!sink||typeof sink.applyStructuredPartyUpdate!=='function') return '党首原落账未装上';
    var p=v.t.p,next=v.people.find(function(c){return c.id===row.actor;}),failures=[];
    var parties=copy(G.parties),chars=copy(G.chars),after=parties[G.parties.indexOf(p)];
    var guard=function(){return JSON.stringify([G.turn,G.partyState,G.classes,G.turnChanges,G.evtLog,G._turnReport]);},before=guard();
    after.leader=after.head=next.name;after.leaderId=next.id;after._refereeChiefTurn=G.turn;
    chars[G.chars.indexOf(v.old)].partyRank='成员';chars[G.chars.indexOf(next)].partyRank='党魁';
    var n=sink.applyStructuredPartyUpdate(G,p,{name:p.name,updates:{leader:next.id},reason:row.reason},failures);
    if (n!==1||failures.length||p.leader!==next.name||p.head!==next.name) return '原党魁写口没有按号换首';
    p.leaderId=next.id;p._refereeChiefTurn=G.turn;v.old.partyRank='成员';next.partyRank='党魁';
    if (JSON.stringify(G.parties)!==JSON.stringify(parties)||JSON.stringify(G.chars)!==JSON.stringify(chars)||
        before!==guard()||chiefView(row.party).old!==next||
        (typeof global._ty3_getPartyLeader==='function'&&global._ty3_getPartyLeader(p.name)!==next))
      return '党册、廷议、人物位阶或旁账与换首不符';
    return true;
  }
  Referee.PartyChief={view:chiefView,land:chiefLand};
  Writes.define({
    name:'partyChief',field:'party_updates',
    description:'先看 partyChief:党号。只在本局正式形成、名册与人物位阶能逐一互证的本方党派中换首。旧魁归成员，不兼并、不改党籍，每回合一次。',
    parameters:{type:'object',additionalProperties:false,required:['party','side','actor','reason'],properties:{
      party:{type:'string'},side:{type:'string'},actor:{type:'string'},reason:{type:'string',minLength:1,maxLength:120},
      matter:{type:'string'},again:{type:'string'}}},
    look:function(input){
      var v=chiefView(input.party),why=chiefCheck(v,input);
      if (why||Object.keys(input).some(function(k){return ['party','side','actor','reason','matter','again'].indexOf(k)<0;}))
        return stop(why||'只收党号、所属、新首编号和缘由');
      return {v:v,keys:[v.key],moves:[{what:v.key,dir:1,text:v.t.label+'推举党首'}],
        row:{party:input.party,side:v.t.side,actor:input.actor,reason:input.reason,expected:v.signature}};
    },
    run:function(input,kit,how){
      var l=how.look,v=l.v,r=kit.applyField('party_updates',l.row,{_landPartyChief:true});
      if (!r.ok) return {ok:false,reason:r.failed.map(function(x){return x.reason||x.code;}).join('；')};
      return {ok:true,changed:true,text:v.t.label+'：'+v.old.name+' → '+v.t.p.leader+'；原首归成员',
        entry:{party:l.row.party,side:v.t.side,before:v.old.id,after:l.row.actor,reason:l.row.reason}};
    }});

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
