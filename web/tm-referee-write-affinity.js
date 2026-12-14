// tm-referee-write-affinity.js — 推演两分·人物关系首切：双人亲疏。
// 同一个已存在的姓名对账，不接 NPC 行动、暗流/人物记忆、亲缘婚姻或旧外交指标。
(function(global) {
  'use strict';
  var Writes = global.TM.Referee.Writes;

  function stop(reason) { return { stop:{ ok:false, reason:reason } }; }
  function look(input,kit) {
    var odd = Object.keys(input).find(function(k) {
      return ['a','b','sideA','sideB','way','degree','reason','again','matter'].indexOf(k) < 0;
    });
    if (odd) return stop('只写双人亲疏，不收「' + odd + '」');
    var a = kit.find('char',input.a,input.sideA), b = kit.find('char',input.b,input.sideB);
    if (!a.it) return stop(kit.missText('char',input.a,a));
    if (!b.it) return stop(kit.missText('char',input.b,b));
    var reason = kit.str(input.reason), way = kit.str(input.way), degree = kit.degree(input.degree);
    if (!reason) return stop('缺缘由，这笔不落');
    if (!degree || (way !== '亲近' && way !== '疏远')) return stop('方向只写亲近或疏远，轻重只写轻、中、重、极');
    var pair = kit.affinityPair(a.it,b.it);
    if (pair.error) return stop(pair.error);
    var dir = way === '亲近' ? 1 : -1;
    if ((dir > 0 && pair.value === 100) || (dir < 0 && pair.value === -100)) {
      return { stop:{ ok:true, changed:false, text:pair.text + '，已到限值，没有改动。' } };
    }
    return { pair:pair, reason:reason, delta:degree*dir, keys:[pair.key],
      moves:[{ what:pair.key, dir:dir, text:pair.text+'（'+way+'，'+kit.str(input.degree)+'）' }] };
  }

  function run(input,kit,how) {
    var l = how.look, a = l.pair.people[0], b = l.pair.people[1];
    var row = { a:a.name, b:b.name, delta:l.delta, reason:l.reason, expected:l.pair.value, expectedPresent:l.pair.present };
    if (a.id != null && kit.str(a.id)) row.aId = a.id;
    if (b.id != null && kit.str(b.id)) row.bId = b.id;
    var out = kit.applyField('affinity_changes',row,{ _landAffinityChanges:true });
    if (!out.ok) return { ok:false, reason:'亲疏落账未收，整笔没落：' + out.failed.map(function(f) {
      return kit.str(f && (f.reason || f.code));
    }).join('；').slice(0,200) };
    var now = kit.affinityPair(kit.find('char',row.aId === undefined ? row.a : row.aId).it,
      kit.find('char',row.bId === undefined ? row.b : row.bId).it);
    if (now.error) throw new Error('落账后亲疏无法复核：' + now.error);
    var who = l.pair.people.map(function(c){return kit.label(c,true);}).join('与');
    return { ok:true, changed:true, text:who+'：亲疏 '+l.pair.value+' → '+now.value+'。',
      entry:{ a:a.id == null ? a.name : a.id, b:b.id == null ? b.name : b.id, from:l.pair.value, to:now.value, row:row } };
  }
  Writes.define({
    name:'affinity',field:'affinity_changes',
    description:'双人亲疏：两位非玩家所扮的在世人物。亲近或疏远，轻、中、重、极，须说明缘由。' +
      'a、b 用编号或唯一全名；可各写一方；旧账只按姓名对，名字不能唯一区分时不落，方向反过来仍是同一对。' +
      '先看二人亲疏现值，回执写真正的前后数，范围 -100 到 100。只改这一个双人亲疏值，不代行 NPC 行动、改亲缘婚姻、写人物记忆或改势力外交。' +
      '同件同向已过账不重落，若确为另一件事在 again 写明。',
    parameters:{
      type:'object',
      properties:{ a:{type:'string',description:'第一位人物编号或唯一全名'},b:{type:'string',description:'第二位人物编号或唯一全名'},
        sideA:{type:'string',description:'第一位所属，可缺'},sideB:{type:'string',description:'第二位所属，可缺'},
        way:{type:'string',enum:['亲近','疏远']},degree:{type:'string',enum:['轻','中','重','极']},
        reason:{type:'string',description:'缘由'},again:{type:'string',description:'确为同件下另一笔时说明缘由'},
        matter:{type:'string',description:'归哪件，缺省为当前办的案'} },
      required:['a','b','way','degree','reason'],additionalProperties:false
    }, look:look, run:run
  });
})(typeof window !== 'undefined' ? window : globalThis);
