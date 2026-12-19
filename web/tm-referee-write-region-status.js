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
  // A ruler's exact public local market proclamation, not a model-invented
  // state and not a treasury operation. Preserve the receipt after natural expiry.
  function marketPapers(g){return Array.isArray(g.edicts)?g.edicts:[];}
  function marketReceipt(g,id){
    var rows=Array.isArray(g._nativeMarketReceipts)&&g._nativeMarketReceipts.filter(r=>r?.origin?.edict===id);
    return rows?.length===1?rows[0]:null;
  }
  function retiredMarketPaper(g,e){
    var o=e?._nativeMarketOrigin,r=o&&marketReceipt(g,e.id),fx=r?.effect;
    return !!(o?.schema===1&&r?.schema===1&&e.id===o.edict&&o.campaign===g._campaignId&&o.turn===e.turn&&
      marketPapers(g).filter(x=>x?.id===e.id).length===1&&e.text===o.text&&r.origin.text===e.text&&
      JSON.stringify(o)===JSON.stringify(r.origin)&&/^r[1-9]\d{0,9}$/.test(r.receipt)&&
      fx?.id==='native-market:'+e.id&&fx.source==='player'&&fx.kind==='player'&&fx.name==='春市'&&
      fx.startTurn===o.turn&&fx.startDay===o.day&&fx.expiresDay===o.day+3&&fx.econPct===.1&&fx.minxinPerTurn===0);
  }
  function marketPaperScope(g,e){
    var live=global.GM,TM=global.TM,seat=Referee.Pending?.playerSeat?.(live);
    var m=typeof e?.text==='string'&&e.text.match(/^(?:【经济】)?([\u3400-\u9fff]{2,24})开春市三日，岁入加一成。$/u);
    var source=Referee.PublicHistory?.sourceIsUnrestricted,opts={censusPlace:true};
    if(!m||!seat?.ruler||Writes.localLedgerOwner()?.id!==seat.f.id||!e.id||e.turn!==g.turn||e.status!=='promulgated'||
       e.source!=='polish'||!Array.isArray(e.buildingOrderRefs)||e.buildingOrderRefs.length||
       !Array.isArray(e._chainEffects)||e._chainEffects.length||g.playerCharacterId!==seat.a.id||
       !g._campaignId||!g._timelineId||!source?.(e))return null;
    var ld=Writes.placeLookup()(m[1]),matches=TM.TaxPolicy?.catalog?.(g)?.filter(x=>x.name===m[1]||x.id===m[1]);
    var d=matches?.length===1&&matches[0].node;
    if(!ld?.id||!d?.id||ld.id!==d.id||ld.name!==d.name||d.name!==m[1]||d.factionId!==seat.f.id||
       !TM.RegionStatus?.tracks?.(g,d)||!source(d,opts)||!Writes.placeOwnership(ld,seat.f))return null;
    var path=Referee.ProjectProgress?.pathProof?.(g,d,seat.f,d.name);
    if(!path)return null;
    var tileId=d.mapRegionId||d.mapAccounting?.logicalRegionId,tiles=Array.isArray(g.mapData?.regions)?
      g.mapData.regions.filter(t=>tileId&&t?.id===tileId):[];
    var claims=tileId&&tiles.length===1&&source(tiles[0],opts)&&Writes.mapAuthority(tiles[0],g.mapData,seat.f);
    if(tileId&&!claims)return null;
    var day=g===live?TM.SimTime?.now(g):g._tmTime?.currentDay;
    if(!Number.isSafeInteger(day)||day<1)return null;
    return {d,stamp:{schema:1,campaign:g._campaignId,timeline:g._timelineId,actor:seat.a.id,side:seat.f.id,
      turn:g.turn,day,edict:e.id,text:e.text,region:d.id,
      ownership:JSON.stringify([path,tileId,d.mapAccounting,claims,tiles[0]?.adminBinding,tiles[0]?.accountingLeafIds])}};
  }
  function marketOrigin(g,e){
    return g===global.GM&&g.clock?.enabled===true?marketPaperScope(g,e)?.stamp||null:null;
  }
  function marketBasis(g,id,done=false){
    var TM=global.TM,rows=marketPapers(g).filter(e=>e?.id===id),e=rows[0],local=rows.length===1&&marketPaperScope(g,e);
    var o=e?._nativeMarketOrigin,ink=Array.isArray(g.qijuHistory)?g.qijuHistory.filter(q=>q?._edictRef===id):[];
    var source=Referee.PublicHistory.sourceIsUnrestricted;
    if(!local||o?.schema!==1||!source(o)||ink.length!==1||!source(ink[0])||ink[0].category!=='诏令'||
       ink[0].time!==e.time||ink[0].turn!==e.turn||
       ink[0].content!=='【诏书·颁行天下·第'+e.polishVersion+'次润色·'+e.styleLabel+'】\n'+e.text||
       !(g._timelineId===o.timeline||g._parentTimelineId===o.timeline&&g._forkTurn===o.turn)||
       JSON.stringify({...local.stamp,timeline:o.timeline})!==JSON.stringify(o))return null;
    var d=local.d,idFx='native-market:'+id,old=d.statusEffects??[],ledger=d._fieldLedger?.status??[];
    if(!Array.isArray(old)||old.some(x=>!x||typeof x!=='object')||!Array.isArray(ledger)||
       g._nativeMarketReceipts!=null&&(!Array.isArray(g._nativeMarketReceipts)||g._nativeMarketReceipts.some(x=>!x?.origin?.edict)))return null;
    var r=marketReceipt(g,id),matches=old.filter(f=>f.id===idFx||f.name==='春市'),line={turn:g.turn,delta:1,why:'状态「春市」立'};
    if(done?(!r||!retiredMarketPaper(g,e)||matches.length!==1||old.at(-1)!==matches[0]||
        JSON.stringify(matches[0])!==JSON.stringify(r.effect)):
        (g._nativeMarketReceipts?.some(x=>x?.origin?.edict===id)||matches.length||TM.RegionStatus.checkedEconMult(old)<=0))return null;
    var before=done?old.slice(0,-1):old;
    var raw={id:idFx,kind:'player',source:'player',name:'春市',desc:'据本方原旨，开春市三日。',econPct:.1,minxinPerTurn:0,durationDays:3};
    var fx=done?r.effect:TM.RegionStatus.normalize(raw,g);
    var mult=fx&&TM.RegionStatus.checkedEconMult(before.concat(fx));
    if(!fx||fx.startDay!==o.day||fx.expiresDay!==o.day+3||mult==null||mult<=TM.RegionStatus.checkedEconMult(before))return null;
    if(done&&TM.RegionStatus.econMult(d)!==mult)return null;
    return {d,e,o,r,raw,fx,ledger:JSON.stringify(ledger),afterLedger:JSON.stringify(ledger.concat(line).slice(-8)),
      proof:JSON.stringify([e,ink[0],before])};
  }
  function marketOffer(g){
    var current=marketPapers(g).filter(e=>e?.turn===g.turn&&e.status==='promulgated'&&
      !retiredMarketPaper(g,e)&&!global.TM.BuildingOrders?.retiredOriginalPaper?.(g,e)&&!global.TM.TaxPolicy?.retiredOriginalPaper?.(g,e));
    var b=current.length===1&&marketBasis(g,current[0].id);
    return b?Object.freeze({edict:b.e.id,region:b.d.name,day:b.o.day,end:b.o.day+3,proof:b.proof,ledger:b.ledger,afterLedger:b.afterLedger}):null;
  }
  function marketRetained(g,offer,receipt,saved){
    function check(world){
      var b=marketBasis(world,offer.edict,true);
      return b?.proof===offer.proof&&b.ledger===offer.afterLedger&&b.r.receipt===receipt;
    }
    return g===global.GM&&check(g)&&(saved===undefined||check(saved));
  }
  function openOriginalMarket(ctx,offer,receipt){
    var TM=global.TM,ref=Referee.Turn?.current?.(ctx),g=ref?.g;
    if(!ref?.configured?.clockWindow||ref.configured.springMarket!==offer||!/^r[1-9]\d{0,9}$/.test(receipt))return null;
    var out=TM.AIChange?.WriteGuards?.runAtomicMutation?.(function(){
      var b=marketBasis(g,offer.edict);
      if(!b||b.proof!==offer.proof||b.ledger!==offer.ledger)return {ok:false};
      var account=()=>JSON.stringify([g.guoku,g.neitang,g._publicTreasuryTransfers,g.activeProjects,g.fiscalConfig,b.d.economyBase,b.d.minxin]);
      var before=account(),fx=TM.RegionStatus.add(b.d,b.raw,g,{strictLedger:true});
      if(!fx||JSON.stringify(fx)!==JSON.stringify(b.fx)||account()!==before)return {ok:false};
      var r={schema:1,origin:{...b.o},receipt,effect:{...fx}};
      g._nativeMarketReceipts=(g._nativeMarketReceipts||[]).concat(r);
      return marketRetained(g,offer,receipt)?{ok:true,text:offer.region+'按原旨开春市：第 '+offer.day+' 日起，至第 '+
        offer.end+' 日止；岁入乘数加一成，未拨款。'}:{ok:false};
    });
    return out?.ok?out:null;
  }
  function filterRetiredDraft(g,value){
    if(typeof value!=='string'||!value)return value;
    var v=value.trim().replace(/^【经济】/,'');
    var rows=marketPapers(g).filter(e=>e?.turn===g.turn&&e.status==='promulgated'&&
      typeof e.text==='string'&&e.text.trim().replace(/^【经济】/,'')===v);
    return rows.length&&rows.every(e=>retiredMarketPaper(g,e))?'':value;
  }
  Referee.SpringMarket={marketOrigin,marketOffer,marketRetained,openOriginalMarket,retiredMarketPaper,filterRetiredDraft};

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
