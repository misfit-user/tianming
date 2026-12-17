// 长期项目进度（activeProjects）。不建工程，不动营造案、银库或项目状态。
(function(global){
  'use strict';
  var R=global.TM.Referee,W=R.Writes;
  function fail(error){return {error:error};}
  function obj(v){return !!v&&typeof v==='object'&&!Array.isArray(v);}
  function text(s){return typeof s==='string'&&s&&s===s.trim()&&!(s in Object.prototype);}
  function json(x){return JSON.stringify(x);}
  // placeOwnership 验过地图与正式叶账；财政、地方库和税册还读数组式分方根和旧子表。
  // 跨表按号查重，名称定位还须查同名。不能只搜命中的那棵树，也不能用引用去重隐藏跨方挂载。
  function pathProof(G,d,f,ref,onVisit,allowRead){
    if (!obj(G.adminHierarchy)) return null;
    var slots=['divisions','children','subRegions','subdivisions','subs','prefectures','counties','districts'];
    var hits=[],bad=false;
    function visit(n,key,slot,path){
      if (bad) return;
      if (!obj(n)||path.indexOf(n)!==-1){bad=true;return;}
      if (onVisit) onVisit(n);
      var chain=path.concat(n);
      if (n===d||n.id===d.id||n.code===d.id||n.name===ref||n.id===ref)
        hits.push({n:n,key:key,slot:slot,chain:chain,parent:path[path.length-1]});
      slots.forEach(function(k){
        if (n[k]==null) return;
        if (!Array.isArray(n[k])||(n===d&&n[k].length)){bad=true;return;}
        n[k].forEach(function(ch){visit(ch,key,k,chain);});
      });
    }
    Object.keys(G.adminHierarchy).forEach(function(k){
      var root=G.adminHierarchy[k];
      if (Array.isArray(root)) root.forEach(function(n){visit(n,k,'array',[]);});
      else visit(root,k,'root',[]);
    });
    var hit=hits.find(function(v){return v.n===d;});
    if (bad||!hit||hits.length>2) return null;
    var r=G.adminHierarchy[hit.key];
    if (!obj(r)||r.factionId!==f.id||(hit.key!=='player'&&hit.key!==f.id&&hit.key!==f.name)) return null;
    // 天启等原分账图有同一上级下的兼容 prefectures 影本；只认已与实图互证的 children 正本。
    var mirror=hits.find(function(v){return v!==hit;});
    if (mirror&&(hit.slot!=='children'||!d.mapAccounting||d.mapAccounting.schema!=='source-partition-v1'||
        mirror.slot!=='prefectures'||mirror.key!==hit.key||mirror.parent!==hit.parent||
        mirror.n===d||mirror.n.id!==d.id||mirror.n.name!==d.name||mirror.n.mapAccounting||mirror.n.mapRegionId||
        slots.some(function(k){return mirror.n[k]&&mirror.n[k].length;}))) return null;
    var chain=mirror?hit.chain.concat(mirror.n):hit.chain;
    if (allowRead&&!chain.every(function(v){return allowRead(v,v===d);})) return null;
    var rows=chain.map(function(v){
      return [v.id,v.name,v.owner,v.currentOwner,v.controller,v.factionId,v.factionName,v.faction,
        v.ownerFactionId,v.controllerFactionId,v.sovereignFactionId,v.occupiedBy];
    });
    if (chain.some(function(v,i){
      return v.occupiedBy||v.crossFaction||(v.factionId!=null&&v.factionId!==f.id)||
        (v.factionName!=null&&v.factionName!==f.name)||
        rows[i].slice(2,-1).some(function(x){return x!=null&&x!==''&&x!==f.id&&x!==f.name;});
    })) return null;
    return [hit.key,rows];
  }
  function view(id){
    var G=global.GM,list=G.activeProjects;
    if (!text(id)||!Array.isArray(list)||!Number.isSafeInteger(G.turn)||G.turn<0||!list.every(obj)) return fail('须有现成的长期项目册和正式编号');
    var rows=list.filter(function(p){return p.id===id;}),p=rows[0];
    if (rows.length!==1||!text(p.name)||list.some(function(x){
      return x!==p&&(typeof x.name!=='string'||x.name.trim()===p.name||x.id===p.name||x.name===id);
    })) return fail('项目编号或名称不能唯一归账');
    if (p.status!=='active'||(p.type!=='商队'&&p.type!=='学堂')||!Number.isInteger(p.progress)||p.progress<0||p.progress>=100||
        !Number.isSafeInteger(p.startTurn)||p.startTurn<0||p.startTurn>G.turn||
        (p.endTurn!=null&&(!Number.isSafeInteger(p.endTurn)||p.endTurn<=G.turn))||
        (p._lastUpdated!=null&&(!Number.isSafeInteger(p._lastUpdated)||p._lastUpdated<p.startTurn||p._lastUpdated>G.turn))||
        p.completedTurn!=null||p.destroyedTurn!=null||p.abandonedTurn!=null||p.startedTurn!=null||p._autoFromReconcile||
        p.requestId||p._buildingOrderId||p.buildingOrderId||p.buildingId||p.halted||p.suspended||
        (p.kind!=null&&p.kind!==p.type)) return fail('只认原册中已开办、未逾期的独立商队或学堂');
    // 在回合提示中，旧项目只列前十个进行中、筹备中的名目。不能声称不可回读的项目已续推。
    if (list.filter(function(x){return x.status==='active'||x.status==='planning';}).indexOf(p)>=10)
      return fail('本轮长期项目摘要未列到此项');
    var f=text(p.factionId)&&W.find('fac',p.factionId).it;
    if (!f||p.factionId!==f.id||p.occupiedBy||p.crossFaction||
        (p.factionName&&p.factionName!==f.name)||[p.faction,p.owner,p.currentOwner,p.controller,p.ownerFactionId,p.sovereignFactionId,p.controllerFactionId].some(function(v){
          return v!=null&&v!==''&&v!==f.id&&v!==f.name;
        })) return fail('原项目未明确记载所属方或归属冲突，不能按所在地推定');
    var d=text(p.region)&&W.find('place',p.region,f.id).it;
    var ownership=d&&W.placeOwnership(d,f),path=ownership&&pathProof(G,d,f,p.region);
    if (!path||!text(d.id)||!text(d.name)||W.find('place',p.region).it!==d||
        (p.region!==d.id&&p.region!==d.name)||[p.regionId,p.divisionId].some(function(v){return v!=null&&v!==d.id;})||
        (p.territory&&p.territory!==d.id&&p.territory!==d.name)) return fail('项目所在州或现在管辖不能互证');
    var orders=G._buildingOrders;
    if ((orders!=null&&(!Array.isArray(orders)||orders.some(function(o){
      return !obj(o)||!obj(o.req)||!text(o.req.name)||o.req.name===p.name||o.req.name===p.type||o.id===p.id;
    })))||[d.buildings,d.buildingQueue,G.buildings,G.buildingQueue].some(function(book){
      if (book==null) return false;
      var rows=Array.isArray(book)?book:(obj(book)?Object.values(book):null);
      return !rows||rows.some(function(v){return v===p||v&&((v.id&&v.id===p.id)||v.name===p.name);});
    })) return fail('与正式营造案或建筑账重叠，不另记进展');
    var label=f.name+'〔'+f.id+'〕'+d.name+'·'+p.name;
    return {key:'projectProgress:'+id,p:p,side:f.id,region:d.id,old:p.progress,label:label,
      text:label+'〔'+id+'〕，进度 '+p.progress+'%，'+(p._lastUpdated===G.turn?'本轮已更新':'可续推'),
      signature:json([G.turn,p,f.name,d.id,d.name,ownership,path])};
  }
  function check(v,row){
    if (v.error) return v.error;
    if (v.side!==row.side) return '须明写项目所属方编号';
    if (v.p._lastUpdated===global.GM.turn) return '本回合此项已有进展记录';
    var delta=text(row.degree)&&W.degree(row.degree);
    if (!delta||v.old+delta>=100) return '只按轻中重极续推，不越过完工线';
    if (!text(row.reason)||row.reason.length>120) return '须给出 1 至 120 字依据';
  }
  function land(row){
    var G=global.GM,v=view(row.project),why=check(v,row),api=global.AIChangeApplier;
    if (why||row.expected!==v.signature) return why||'项目已改变';
    if (!api||typeof api.advanceExistingProject!=='function') return '原项目落账未装上';
    var guard=function(){return json([G.turn,G.guoku,G.neitang,G._turnReport,G.turnChanges,G.evtLog,G._buildingOrders,G.buildings,G.buildingQueue]);};
    var expected=JSON.parse(json(G.activeProjects)),next=expected[G.activeProjects.indexOf(v.p)],before=guard();
    next.progress=v.old+W.degree(row.degree);next._lastUpdated=G.turn;
    if (api.advanceExistingProject(v.p,next.progress)!==true||json(G.activeProjects)!==json(expected)||
        before!==guard()||view(row.project).p!==v.p) return '进度与项目实账或旁账不符';
    return true;
  }
  R.ProjectProgress={view:view,land:land,pathProof:pathProof};
  W.define({name:'projectProgress',field:'project_updates',
    description:'先看 projectProgress:项目编号。只续推明确记有所属方和实辖州的在办商队或学堂，每回合一次。不完工、不动银钱或营造案。',
    parameters:{type:'object',additionalProperties:false,required:['project','side','degree','reason'],properties:{
      project:{type:'string'},side:{type:'string'},degree:{type:'string',enum:W.DEGREES.slice()},reason:{type:'string',minLength:1,maxLength:120},
      matter:{type:'string'},again:{type:'string'}}},
    look:function(input){
      var v=view(input.project),why=check(v,input);
      if (why||Object.keys(input).some(function(k){return ['project','side','degree','reason','matter','again'].indexOf(k)<0;}))
        return {stop:{ok:false,reason:why||'只收所属、项目编号、轻重和依据'}};
      return {v:v,keys:[v.key],moves:[{what:v.key,dir:1,text:v.label+'续办'}],
        row:{project:input.project,side:v.side,degree:input.degree,reason:input.reason,expected:v.signature}};
    },
    run:function(input,kit,how){
      var l=how.look,v=l.v,r=kit.applyField('project_updates',l.row,{_landProjectProgress:true});
      if (!r.ok) return {ok:false,reason:r.failed.map(function(x){return x.reason||x.code;}).join('；')};
      return {ok:true,changed:true,text:v.label+' '+v.old+'% → '+v.p.progress+'%',
        entry:{project:l.row.project,side:v.side,region:v.region,before:v.old,after:v.p.progress,reason:l.row.reason}};
    }});
})(typeof window!=='undefined'?window:globalThis);
