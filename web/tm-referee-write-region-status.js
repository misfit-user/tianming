(function(global) {
  'use strict';
  // 裁判只确认灾异、风云；账仍是当前区划 statusEffects 与旧有 status 近账，不执行过回合，
  // 不替玩家颁政，不撤建筑/系统状态，不替「发消息」把实情散发。
  var Referee = global.TM.Referee, Writes = Referee.Writes;
  var INPUT = ['region','side','action','name','id','kind','econPct','minxinPerTurn','durationDays','reason','again','matter'];
  function stop(reason) { return { stop:{ ok:false, reason:reason } }; }
  function landable(fx) { return fx && fx.source === 'ai' && (fx.kind === 'disaster' || fx.kind === 'event'); }
  function fail(reason) { return { error:reason }; }
  function checked(api,fx,next,raw) {
    var mult=api.checkedEconMult(next);
    return mult === null ? fail('组合后的岁入乘子超出现有引擎精度（不是减尽），这笔不落')
      : { fx:fx, next:next, raw:raw, mult:mult };
  }

  // 计算下一状态，不修改区划。预检和原子落账内共用：不能按简称写，也不能把同名状态一并删掉。
  function plan(div, row, G) {
    var api = global.TM.RegionStatus;
    if (!api || typeof api.tracks !== 'function' || typeof api.checkedEconMult !== 'function' || !global.TM.FieldPipes) return fail('地块状态或近账引擎没装上');
    if (!div || (div.statusEffects != null && !Array.isArray(div.statusEffects))) return fail('地块状态不是旧账的列表');
    if (!api.tracks(G,div)) return fail('状态引擎未结算这处旧区划，不能挂上不生效或永不撤的状态');
    var near = div._fieldLedger;
    if (near != null && (typeof near !== 'object' || Array.isArray(near) || (near.status != null && !Array.isArray(near.status)))) {
      return fail('地块状态近账结构损坏，不覆盖旧账');
    }
    var old = api.list(div);
    if (old.some(function(fx){ return !fx || typeof fx !== 'object' || Array.isArray(fx); })) return fail('地块状态有损坏的旧条目，不能猜');
    if (typeof row.reason !== 'string' || !row.reason.trim() || row.reason.length > 120) return fail('缘由须是 1–120 字');
    if (row.action === 'remove') {
      if (row.name !== undefined || row.kind !== undefined || row.econPct !== undefined ||
          row.minxinPerTurn !== undefined || row.durationDays !== undefined) return fail('消解只收状态编号与缘由');
      if (typeof row.id !== 'string' || !row.id.trim()) return fail('消解须写现值里的完整状态编号');
      var hits = old.filter(function(fx) { return (fx.id === row.id || fx.name === row.id) && fx.source === 'ai'; });
      if (hits.length !== 1 || hits[0].id !== row.id || !landable(hits[0])) return fail('该编号不是唯一可消解的灾异或风云（建筑、玩家和其它系统状态不动）');
      return checked(api,hits[0],old.filter(function(fx) { return fx !== hits[0]; }));
    }
    if (row.action !== 'add' || row.id !== undefined || (row.kind !== 'disaster' && row.kind !== 'event')) return fail('只可立灾异或风云，不自编状态编号');
    if (typeof row.name !== 'string' || !row.name.trim() || row.name !== row.name.trim() || row.name.length > 24) return fail('状态名须是 1–24 字');
    if (row.durationDays !== undefined && !(Number.isSafeInteger(row.durationDays) && row.durationDays > 0)) return fail('持续时间用正整数游戏日，长存不写');
    if ([row.econPct,row.minxinPerTurn].some(function(n){return n !== undefined && !Number.isFinite(n);})) return fail('岁入和民心幅度须是有限数');
    var raw = { name:row.name, kind:row.kind, desc:row.reason, econPct:row.econPct,
      minxinPerTurn:row.minxinPerTurn, durationDays:row.durationDays, source:'ai' };
    var why = api.invalidReason(raw), fx = why ? null : api.normalize(raw,G);
    if (!fx) return fail(why || '现有引擎不能规整这条状态');
    if (!Number.isFinite(fx.econPct) || !Number.isFinite(fx.minxinPerTurn) ||
        (row.durationDays !== undefined && (!Number.isSafeInteger(fx.expiresDay) || fx.expiresDay <= fx.startDay))) {
      return fail('幅度或截止日在引擎精度内不能表示');
    }
    if (old.some(function(v) { return v.id === fx.id || (v.name === fx.name && v.source === fx.source) || (v.name === fx.id && v.source === fx.source); })) {
      return fail('该地已有同名状态或编号冲突，不重复、不延长、不覆盖');
    }
    return checked(api,fx,old.concat(fx),raw);
  }

  // sole caller: applyAITurnChanges 的专用单笔原子分发；不能由普通/sc1 写回取得。
  function land(row) {
    var target = Writes.regionStatusTarget(row.region);
    if (!target || target.id !== row.region || target.signature !== row.expected) return '地块编号或状态现值变了';
    var api = global.TM.RegionStatus, G = global.GM, div = target.div;
    var p = plan(div,row,G);
    if (p.error) return p.error;
    var expected = JSON.stringify(p.next), add = row.action === 'add';
    var old = div._fieldLedger && div._fieldLedger.status;
    var turn = Number(G.turn), line = {
      turn:Number.isFinite(turn) ? turn : 0,
      delta:add ? (p.fx.econPct >= 0 ? 1 : -1) : 0,
      why:(add ? '状态「'+p.fx.name+'」立' : '状态「'+row.id.slice(0,16)+'」除').slice(0,60)
    };
    var ring = JSON.stringify((Array.isArray(old) ? old : []).concat([line]).slice(-8));
    var opts = { strictLedger:true }, result = add ? api.add(div,p.raw,G,opts) : api.remove(div,row.id,'ai',G,opts);
    if (!result || JSON.stringify(api.list(div)) !== expected || api.econMult(div) !== p.mult) return '地块状态实账与预计不符';
    if (!div._fieldLedger || JSON.stringify(div._fieldLedger.status) !== ring) return '状态近账与预计不符';
    return true;
  }
  Writes.landRegionStatus = land;

  function look(input, kit) {
    var odd = Object.keys(input).find(function(k){return INPUT.indexOf(k) < 0;});
    if (odd) return stop('只写地块状态，不收「' + odd + '」');
    var hit = kit.find('place',input.region,input.side), target = hit.it && Writes.regionStatusTarget(hit.it.id);
    if (!hit.it) return stop(kit.missText('place',input.region,hit));
    if (!target || target.div !== hit.it) return stop('区划没有唯一编号，先补实地册，该笔不落');
    var row = { region:target.id, expected:target.signature, action:input.action, reason:kit.str(input.reason) };
    ['name','id','kind','econPct','minxinPerTurn','durationDays'].forEach(function(k) {
      if (Object.prototype.hasOwnProperty.call(input,k)) row[k] = input[k];
    });
    var p = plan(target.div,row,kit.world());
    if (p.error) return stop(p.error);
    return { row:row, fx:p.fx, keys:[target.key], moves:[{ what:target.key+'·'+p.fx.name, dir:row.action==='add'?1:-1,
      text:target.label+'·'+p.fx.name }] };
  }
  function run(input, kit, how) {
    var l = how.look, row = l.row;
    var got = kit.applyField('region_status_changes',row,{ _landRegionStatusChanges:true });
    if (!got.ok) return { ok:false, reason:'地块状态未落：'+got.failed.map(function(f){return kit.str(f && (f.reason || f.code));}).join('；').slice(0,200) };
    var actual = Writes.regionStatusTarget(row.region), action = row.action === 'add' ? '立' : '消解';
    return { ok:true, changed:true,
      text:actual.label+'：'+action+'「'+l.fx.name+'」〔'+l.fx.id+'〕。现况：'+actual.text,
      entry:{ region:row.region, action:row.action, status:l.fx, reason:row.reason } };
  }
  Writes.define({
    name:'regionStatus',field:'region_status_changes',
    description:'地块已有的持续境况账：立灾异/风云或消解已立的同类境况。先看 regionStatus:地块编号；可写唯一全名和所属方，' +
      '最终以唯一地块编号落账，且现有引擎须会结算这一处。添加只收灾异（disaster）、风云（event），不覆盖现有，持续日数用游戏日；消解只认现值里的编号。' +
      '据实写岁入比例、每回合民心（不改现在的钱、户口和全国聚合）。必须写缘由，不代玩家发令，不撤奇观、建筑、独立系统状态，也不自动发消息。',
    parameters:{ type:'object', additionalProperties:false, required:['region','action','reason'],properties:{
      region:{type:'string',description:'区划编号或唯一全名'},side:{type:'string',description:'所属势力编号或全名，可缺'},
      action:{type:'string',enum:['add','remove']},name:{type:'string',description:'立：状态名称，至多 24 字'},
      id:{type:'string',description:'消解：状态编号'},kind:{type:'string',enum:['disaster','event']},
      econPct:{type:'number',description:'岁入乘子增减比例，-1 是减尽'},minxinPerTurn:{type:'number',description:'每回合民心增减'},
      durationDays:{type:'integer',description:'持续几个游戏日，长存不填'},reason:{type:'string',description:'缘由'},
      again:{type:'string',description:'同件下确为另一笔同向变化时说明'},matter:{type:'string',description:'归哪一件'} }},
    look:look,run:run
  });
})(typeof window !== 'undefined' ? window : globalThis);
