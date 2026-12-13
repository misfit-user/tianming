// 势力的「对己关系」是另一方→本方的一向，不是人物亲疏，也不是第二本对玩家的账。
// 读口可指定任意观察方；未指定才照当前角色认。仅启动、读档和立国可吸收旧输入。
(function (global) {
  'use strict';
  var T = global.TM = global.TM || {}, F = T.Factions = T.Factions || {};

  function actor(g, cfg) {
    var a = _tmPlayerFaction(g, cfg);
    if (!a || !_relationEndpoint(g, a)) return null;
    // 重名、未归属与旧标志均由同一个身份入口裁定，不能让只读口再选一次。
    return a;
  }
  function relationTo(side, world, observer, cfg) {
    var g = world || global.GM;
    if (!side || !g) return null;
    var other = observer === undefined ? actor(g, cfg) : observer;
    return other ? factionRelationValue(side, other, g) : null;
  }
  function bind(g, side) {
    Object.defineProperty(side, 'playerRelation', {
      configurable: true, enumerable: false, get: function() { return relationTo(this, g); }
    });
  }
  function restoreViews(g) {
    if (!g.factionRelationsMap || !Array.isArray(g.facs)) return;
    g.facs.forEach(function(side) {
      if (side && !Object.prototype.propertyIsEnumerable.call(side,'playerRelation')) bind(g, side);
    });
  }
  function importSide(g, side, observer, raw) {
    var value = _legacyRelationNumber(raw);
    if (value !== undefined && side !== observer) {
      var pair = _relationPair(g, side, observer);
      if (!pair) {
        _reportRelationIssues(g,[{from:side.name,old:raw,reason:'旧对己关系的所属方不明，未套给任何势力'}]);
      } else {
        var map = g.factionRelationsMap, cell = _relationEntry(map,pair);
        if (!cell || !Number.isFinite(cell.value)) {
          var record = Object.assign({},cell,{value:value});
          delete record.basis;
          _putRelation(map,pair,_relationFact(pair,record));
        }
      }
    }
    bind(g,side);
  }
  function migrate(g, cfg) {
    if (!Array.isArray(g.facs) || !g.facs.length) return;
    if (!_hasRelationView(g)) F.importRelations(g,g.factionRelations,g.factionRelationsMap);
    var observer = actor(g,cfg);
    g.facs.forEach(function(side) {
      if (!side) return;
      var old = Object.getOwnPropertyDescriptor(side,'playerRelation');
      importSide(g,side,observer,old && old.enumerable ? side.playerRelation : undefined);
    });
  }
  function initial(g, side, raw) {
    if (!_hasRelationView(g)) migrate(g);
    importSide(g,side,actor(g),raw);
  }
  function change(side, patch, observer) {
    var g = global.GM, other = observer === undefined ? actor(g) : observer;
    if (!_relationPair(g,side,other)) return null;
    if (!_hasRelationView(g)) migrate(g);
    return setFactionRelation(side,other,patch,{mirror:false});
  }
  function token(r) { return r.actionId || r.sourceActionId || r._actionId; }
  function covered(batch,side,other,fc,delta) {
    if (!batch) return false;
    var rows = [batch.faction_relation_shift, batch.faction_relation_changes];
    return rows.some(function(list) {
      if (!list) return false;
      return (Array.isArray(list) ? list : [list]).some(function(r) {
        if (!r || (r.relation_delta !== undefined ? r.relation_delta : r.delta) !== delta) return false;
        var a = _relationEndpoint(global.GM,r.from), b = _relationEndpoint(global.GM,r.to);
        if (!(a === side && b === other || a === other && b === side && r.mirror !== false && !r.directional)) return false;
        var left = token(fc), right = token(r);
        if (left || right) return !!left && left === right;
        return !!fc.reason && (r.event || r.reason) === fc.reason;
      });
    });
  }
  // 老批可能同时带消长、关系位移。只认同一件事的别名，不能吞掉同值的另一笔。
  function planShift(side,fc,batch) {
    if (fc.playerRelation_delta == null || fc.playerRelation_delta === 0) return null;
    var n = fc.playerRelation_delta;
    if (typeof n === 'string' && n.trim()) n = Number(n);
    if (!Number.isFinite(n)) return {error:'对己关系变动不是数'};
    var target = actor(global.GM);
    if (!_relationPair(global.GM,side,target)) return {error:'对己关系缺少可辨的另一方'};
    n = Math.max(-30,Math.min(30,Math.trunc(n)));
    if (!n || covered(batch,side,target,fc,n)) return null;
    return {other:target,patch:{delta:n,event:fc.reason || '势力关系变动'}};
  }
  function edictEffect(g,fn,info) {
    var side = _relationEndpoint(g,fn), target = actor(g), delta = info.relation_delta;
    if (!side) return '势力不在册或身份不明';
    if (delta != null) {
      if (typeof delta === 'string' && delta.trim()) delta = Number(delta);
      if (!Number.isFinite(delta)) return '诏令关系变动不是数';
      if (delta && !change(side,{delta:delta,event:info.reason || '诏令反应'},target)) return '诏令关系缺少可辨的另一方';
    }
    if (info.attitude_shift && info.attitude_shift !== side.attitude) {
      side.attitude = info.attitude_shift;
      addEB('外交', fn + '因诏令转向' + info.attitude_shift + (info.reason ? '（' + info.reason + '）' : ''));
    }
    if (Math.abs(delta) >= 5) {
      if (!Array.isArray(side.historicalEvents)) side.historicalEvents = [];
      side.historicalEvents.push({turn:g.turn,event:'对'+target.name+'诏令的反应',impact:(delta > 0 ? '关系+' : '关系') + delta});
      if (side.historicalEvents.length > 30) side.historicalEvents = side.historicalEvents.slice(-30);
    }
    return true;
  }

  // 转成旧 UI 仍认识的行；结盟只读有效约，分数高不等于已签互防。
  function diplomacyRows(f, g) {
    if (!f || !g || !Array.isArray(g.facs)) return [];
    var source = _relationEndpoint(g,f);
    if (!source) return [];
    var allies = new Set(global.TreatySystem.alliesOf(source,g)), rows = [];
    g.facs.forEach(function(other) {
      if (!other || other === source) return;
      var n = relationTo(source,g,other), pact = allies.has(other);
      if (!pact && n == null) return;
      rows.push({name:other.name,kind:pact ? 'meng' : n < 0 ? 'di' : 'zhong',
        value:n,note:n == null ? '' : '亲疏 '+n});
    });
    return rows;
  }
  // 只看威胁发出方对观察者的数，不让反向的好恶盖掉正向。旧剧本明确给的敌对种类仍照认。
  function hostileTo(side, observer, g) {
    if (!side || !observer || side === observer) return false;
    var row = getFactionRelation(side,observer,g);
    // 仅给开局预览、尚未建立有向账时，兼认旧剧本只给一条的敌对种类，不倒读反向分数。
    if (!row && !_hasRelationView(g)) row = getFactionRelation(observer,side,g);
    var types = ['敌对','战争','敌视','交战','hostile','war','侵略'];
    return relationTo(side,g,observer) < -50 || !!(row && types.indexOf(row.type)>=0);
  }
  function atWar(g, a, b) {
    var left = _relationEndpoint(g,a), right = _relationEndpoint(g,b);
    if (!left || !right || left===right) return false;
    var found = (g.activeWars || []).some(function(w) {
      if (!w || w.active===false || w.ended || w.endedTurn != null || /^(?:ended|peace|truce)$/.test(w.status)) return false;
      var x = _relationEndpoint(g,w.attackerId || w.attacker);
      var y = _relationEndpoint(g,w.defenderId || w.defender);
      return x===left && y===right || x===right && y===left;
    });
    if (found) return true;
    return [getFactionRelation(left,right,g),getFactionRelation(right,left,g)].some(function(r) {
      return r && ['战争','交战','war'].indexOf(r.type)>=0;
    });
  }
  F.diplomacyRows = diplomacyRows;
  F.hostileTo = hostileTo;
  F.atWar = atWar;
  F.observer = actor;
  F.relationTo = relationTo;
  F.changeObserverRelation = change;
  F.initialPerspective = initial;
  F.migratePerspective = migrate;
  F.planObserverShift = planShift;
  F.edictEffect = edictEffect;
  T.WorldRestoreViews = T.WorldRestoreViews || {};
  T.WorldRestoreViews.perspective = restoreViews;
})(window);
