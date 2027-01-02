(function(global){
  'use strict';
  var TM=global.TM,R=TM.Referee,W=R.Writes,SOURCE='referee-post-v1';
  var FIELDS=['region','side','action','reason','matter','again'];
  function fail(error){return {error:error};}
  function json(x){return JSON.stringify(x);}
  function text(s){return typeof s==='string'&&s&&s===s.trim();}
  // 先认全局正式州名和编号；其它地点只取地图明确识别的唯一一格、一叶。
  // resolveText 的 current-clause 也会做子串猜测，故还须至少一个完整分句精确命中。
  function exactPoint(G,f,loc,lookup) {
    var map=G.mapData,api=global.TMMapLocations;
    if (!api||!api.resolveText||!map||!Array.isArray(map.regions)) return null;
    function resolve(s){return api.resolveText(s,map,{factionId:f.id},'character',G,true);}
    var hit=resolve(loc),id=hit.regionId;
    if (hit.status!=='resolved'||!id) return null;
    function exact(s,r){
      return r.status==='resolved'&&r.regionId===id&&
        (r.method==='explicit-region-id'||r.method==='exact-name-or-alias')&&
        !(map.locationAliases||[]).some(function(v){return v&&v.text===s&&v.regionId!==id;});
    }
    if (!exact(loc,hit)) {
      var parts=loc.split(/[·・]/),matched=false;
      if (hit.method!=='current-clause'||parts.length<2) return null;
      var good=parts.every(function(s){
        var other=lookup(s);
        if (other===null||other&&other.mapRegionId!==id) return false;
        var r=resolve(s);
        if (r.status==='unresolved') return true;
        if (!exact(s,r)) return false;
        matched=true;return true;
      });
      if (!good||!matched) return null;
    }
    var tile=map.regions.find(function(v){return v&&v.id===id;});
    if (!tile) return null;
    var ids=tile.accountingLeafIds;
    if (map.sourceBudgetModel==='source-partition-v1'&&(!Array.isArray(ids)||ids.length!==1)) return null;
    var d=lookup(ids?ids[0]:tile.adminBinding);
    return d&&(d.mapAccounting?d.mapAccounting.logicalRegionId:d.mapRegionId)===id?d:null;
  }
  // 一次传书判定或一次面板渲染内复用；不跨回合、不写入存档或长期索引。
  function matcher(G) {
    var f=G===global.GM&&W.localLedgerOwner(),lookup=f&&W.placeLookup();
    var checked=new Map(),at=new Map();
    return function(row,loc){
      if (!f||!row||row.source!==SOURCE||row.resolved||row.side!==f.id||!text(loc)) return false;
      if (!checked.has(row)) {
        var d=W.find('place',row.divisionId,f.id).it;
        checked.set(row,d&&d.id===row.divisionId&&d.name===row.from&&W.placeOwnership(d,f)?d:null);
      }
      if (!checked.get(row)) return false;
      if (!at.has(loc)) {
        var direct=lookup(loc);
        at.set(loc,direct===undefined?exactPoint(G,f,loc,lookup):direct);
      }
      return at.get(loc)===checked.get(row);
    };
  }
  function matches(G,row,loc){return matcher(G)(row,loc);}
  function view(id){
    var G=global.GM, RC=TM.RevoltCases, side=global._tmPlayerFaction(G,global.P), rows=G._routeDisruptions;
    if (!RC||!RC.realmLeaves||!RC.placeLeaf||!RC.baseName||typeof global._ltIsRouteBlocked!=='function') return fail('传书的按州识路机制未装上');
    if (!side||!text(side.id)||W.find('fac',side.id).it!==side||!text(id)||!Number.isSafeInteger(G.turn)||G.turn<0||
        (G.playerInfo&&G.playerInfo.factionId&&G.playerInfo.factionId!==side.id)||
        G.facs.some(function(f){return f&&f.isPlayer&&f!==side;})) return fail('本方驿账或回合不明');
    var d=W.find('place',id,side.id).it, ownership=W.placeOwnership(d,side);
    if (!ownership||W.localLedgerOwner()!==side||d.id!==id||!text(d.name)||W.find('place',d.name).it!==d) return fail('只接受本方确管、无同名碰撞的正式州编号');
    var leaves=RC.realmLeaves(G),base=RC.baseName(d.name);
    var resolved=RC.placeLeaf(G,d.name,leaves);
    if (!base||!resolved||resolved.node!==d||leaves.filter(function(L){return RC.baseName(L.node.name)===base;}).length!==1) return fail('传书不能唯一认到这一州');
    if (rows==null) rows=[];
    if (!Array.isArray(rows)||rows.some(function(r){return !r||typeof r!=='object'||Array.isArray(r);})) return fail('驿路旧账结构异常');
    var label=d.name+'驿路', relevant=rows.filter(function(r){
      return String(r.divisionId)===id||r.route===label||r.from===d.name||r.to===d.name;
    });
    if (relevant.some(function(r){return r.resolved!=null&&typeof r.resolved!=='boolean';})) return fail('既有通阻记录状态不明');
    var active=relevant.filter(function(r){return !r.resolved;}), own=active[0], blocked=global._ltIsRouteBlocked(id,id);
    if (active.length>1 || (own&&(own.source!==SOURCE||own.divisionId!==id||own.side!==side.id||
        own.route!==label||own.from!==d.name||own.to!==d.name||!text(own.reason)||own.resolved!==false||
        own.revoltIds!=null||!Number.isSafeInteger(own.turn)||own.turn<0||own.turn>G.turn||!text(own.id)||
        own.id.indexOf('post:'+side.id+':'+id+':'+own.turn+':')!==0||!/^(0|[1-9][0-9]*)$/.test(own.id.split(':').pop())||
        rows.filter(function(v){return v.id===own.id;}).length!==1)) ||
        !!own!==blocked || !!own!==global._ltIsRouteBlocked(d.name,d.name)) return fail('已有民变、旧报或多条阻断，不能代为复通或重记');
    var key='postRoute:'+id, title=side.name+'〔'+side.id+'〕'+label+'〔'+id+'〕';
    return {key:key,label:label,side:side.id,title:title,rows:rows,active:own,division:d,
      signature:json([side.id,side.name,id,d.name,ownership,G.turn,relevant]),
      text:title+'：'+(own?'本案路阻〔'+own.id+'〕，'+own.reason:'本州未记阻断')};
  }
  function validate(t,row){
    if (t.error) return t.error;
    if (row.side!==t.side) return '须明写所辖势力编号；现有传书只按本方州册识路';
    if (row.action!=='block'&&row.action!=='restore') return '只收阻断或复通';
    if (!text(row.reason)||row.reason.length>120) return '依据须为 1 至 120 字';
    if ((row.action==='restore')!==!!t.active) return '不重复阻断，不凭空复通';
  }
  function land(row){
    var t=view(row.region), bad=validate(t,row), G=global.GM, sink=TM.Endturn&&TM.Endturn.AI&&TM.Endturn.AI.apply;
    if (bad||row.expected!==t.signature) return bad || '驿路实况已变';
    if (!sink||typeof sink.landPostDisruption!=='function') return '驿路落账器未装上';
    var block=row.action==='block', expected=JSON.parse(json(t.rows)), id='post:'+row.side+':'+row.region+':'+G.turn+':'+t.rows.length;
    if (block&&t.rows.some(function(d){return d.id===id;})) return '驿路近账编号冲突';
    var spec={route:t.label,from:t.division.name,to:t.division.name,reason:row.reason,resolved:!block};
    var detail={id:id,source:SOURCE,side:row.side,divisionId:row.region};
    if (block) expected.push(Object.assign({},spec,{turn:G.turn},detail));
    else {
      var old=expected[t.rows.indexOf(t.active)];
      old.resolved=true;old.resolvedTurn=G.turn;old.resolution=row.reason;
    }
    var ok=sink.landPostDisruption(spec,detail);
    var next=view(row.region);
    if (!ok||next.error||next.side!==t.side||!!next.active!==block||json(G._routeDisruptions)!==json(expected)) return '驿路实账或传书识路结果不符';
    return true;
  }
  function look(input){
    var t=view(input.region),bad=validate(t,input);
    if (bad||Object.keys(input).some(function(k){return FIELDS.indexOf(k)<0;})) return {stop:{ok:false,reason:bad||'不收任意路线名、来源、期限与其它动作'}};
    return {t:t,keys:[t.key],moves:[{what:t.key,dir:input.action==='block'?-1:1,text:t.title}],
      row:{region:input.region,side:input.side,action:input.action,reason:input.reason,expected:t.signature}};
  }
  function run(input,kit,how){
    var t=how.look.t,r=kit.applyField('route_disruptions',how.look.row,{_landPostDisruption:true});
    if (!r.ok) return {ok:false,reason:r.failed.map(function(v){return v.reason||v.code;}).join('；')};
    var now=view(input.region);
    return {ok:true,changed:true,text:t.title+'：'+(now.active?'阻断':'复通')+'，'+input.reason,
      entry:{region:input.region,side:input.side,id:(now.active||t.active).id,action:input.action,reason:input.reason}};
  }
  R.PostRoute={view:view,land:land,matches:matches,matcher:matcher};
  W.define({name:'postRoute',field:'route_disruptions',
    description:'驿路断了（block）、复通（restore），一次一州。先看 postRoute:州编号。只复通这里断的；民变断的路不归它。',
    parameters:{type:'object',additionalProperties:false,required:['region','side','action','reason'],properties:{
      region:{type:'string',description:'州编号或全名' },side:{type:'string',description:'哪一方管着' },action:{type:'string',enum:['block','restore']},reason:{type:'string',minLength:1,maxLength:120,description:'怎么断的、怎么通的' },
      matter:W.MATTER,again:{type:'string',description:'同一件里又来一笔时，为什么不是重复' }}},look:look,run:run});
})(typeof window!=='undefined'?window:globalThis);
