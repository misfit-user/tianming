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
  function pathProof(G,d,f,ref,onVisit){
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
    return {key:'projectProgress:'+id,p:p,place:d,side:f.id,region:d.id,old:p.progress,label:label,
      jurisdiction:json([f.id,f.name,d.id,d.name,ownership,path]),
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
  function publicProject(g,id){
    const seat=R.Pending.playerSeat(g);
    if(!seat?.ruler||!text(id)||!/^[A-Za-z0-9_.:-]{1,100}$/.test(id))return null;
    const v=view(id),unrestricted=R.PublicHistory?.sourceIsUnrestricted;
    if(v.error||v.side!==seat.f.id||!unrestricted?.(v.p)||!unrestricted(v.place,{censusPlace:true})||
       !(v.p.visibility==='public'||v.p.public===true)||v.p.name.length>64||/[<>\\\u0000-\u001f]/u.test(v.p.name))return null;
    return {v,seat};
  }
  function trialView(g,id){
    const h=publicProject(g,id);
    if(!h||h.v.p._lastUpdated===g.turn||h.v.old>=98)return null;
    const {v,seat}=h;
    return {id,proof:json([seat.a.id,v.signature]),name:v.p.name,type:v.p.type,side:v.side,region:v.region,
      text:v.p.name+'〔'+id+'〕原进度 '+v.old+'%，仍在办。'};
  }
  function trialOffers(g){
    return (Array.isArray(g.activeProjects)?g.activeProjects:[]).filter(p=>p?.id&&p.factionId===R.Pending.playerSeat(g)?.f.id)
      .map(p=>trialView(g,p.id)).filter(Boolean);
  }
  function trialFact(p){return p.name+' '+p.before+'% → '+p.after+'%，仍在办。';}
  function trialRetained(g,p){
    const h=p&&publicProject(g,p.id);
    if(!h)return false;
    const {v,seat}=h;
    return (g.turn===p.turn||g.turn===p.turn+1)&&seat.a.id===p.actor&&v.side===p.side&&v.region===p.region&&
      v.p.name===p.name&&v.p._lastUpdated===p.turn&&v.old===p.after&&json(v.p)===p.saved&&v.jurisdiction===p.jurisdiction;
  }
  function dayMemory(g,entry) {
    const p=entry?.memo,h=p&&publicProject(g,p.project),roll=entry?.rollover;
    const properTurn=roll?g.turn===p?.turn+1&&g.turn===roll.turn&&p.turn===roll.previousTurn&&
      g.sid===roll.sid&&p.campaign===roll.campaign&&g._timelineId===roll.timeline&&
      g.playerCharacterId===roll.actor&&g.clock?.monthlySeq===roll.month&&g.clock.lastMonthlyDay===roll.day&&
      roll.previousMonth===p.monthlySeq&&roll.fromDay===p.toDay&&roll.sequence===p.inferenceSeq&&
      !!roll.receipt&&global.TM.Clock?.configuredMonthlyReceipt?.(g)===roll.receipt:g.turn===p?.turn;
    if(!h||!p||JSON.stringify(g._refereeDayProjectReceipt)!==JSON.stringify(p)||
       p.campaign!==g._campaignId||p.timeline!==g._timelineId&&
         (p.timeline!==g._parentTimelineId||g._forkTurn!==p.turn)||!properTurn||
       h.seat.a.id!==p.actor||h.v.side!==p.side||h.v.region!==p.region||h.v.p.type!=='学堂'||
       h.v.old!==p.after||h.v.p._lastUpdated!==p.turn||json(h.v.p)!==entry.project)return null;
    return (roll?'上期已核日序 ':'此前已核日序 ')+p.fromDay+' 至 '+p.toDay+'：'+trialFact({name:h.v.p.name,before:p.before,after:p.after})+
      ' 这已办结，不是本日窗的新进展；不要重做或记入此次成史。';
  }
  // Normal SC1 uses only this projection into its existing state-board
  // section. Never put the raw locator or old draft into ordinary memory.
  async function prepareLegacySchoolRecall(g) {
    var p=global.P,cfg=global.TM,db=global.TM_SaveDB,gen=global._tmLoadGen;
    if(!g||g!==global.GM||!g.running||!g.clock?.enabled||
       cfg.RefereeRehearsalStorage?.name||R.Rehearsal?.partition?.()||
       cfg.Endturn?.SaveReconcile?.archiveWritesBlocked?.()||typeof db?.verifyConfiguredLegacySchoolArchive!=='function')return '';
    var carry=g._refereeMonthSchoolCarry,memo=g._refereeDayProjectReceipt;
    if(carry?.schema!==1||memo?.schema!==1||carry.campaign!==g._campaignId||memo.campaign!==carry.campaign||
       carry.turn!==g.turn||memo.turn!==carry.priorTurn||carry.priorTurn!==g.turn-1||
       carry.actor!==g.playerCharacterId||memo.actor!==carry.actor||memo.side!==carry.side||
       carry.project!==memo.project||carry.receipt!==memo.receipt||carry.priorSequence!==memo.inferenceSeq||
       carry.sequence!==carry.priorSequence+1||g.clock.inferenceSeq!==carry.sequence||
       g.clock.lastInferenceDay!==carry.day||g.clock.lastMonthlyDay!==carry.boundary||g.clock.monthlySeq!==carry.month||
       cfg.Clock.configuredMonthlyReceipt(g)!==carry.monthReceipt)return '';
    var h=publicProject(g,carry.project),parent=global.SaveManager?.configuredPhysicalParent?.(g);
    if(!h||!parent?.token||parent.timeline!==carry.timeline||!R.PublicHistory.sourceIsUnrestricted(carry)||
       h.seat.a.id!==carry.actor||h.seat.f.id!==carry.side||h.v.region!==memo.region||h.v.p.type!=='学堂'||
       h.v.old!==memo.after||h.v.p._lastUpdated!==memo.turn)return '';
    var raw=json(carry),original=json(memo),body=json(h.v.p);
    var current=()=>{
      if(global.GM!==g||global.P!==p||global._tmLoadGen!==gen||global.TM_SaveDB!==db||
         global.SaveManager?.configuredPhysicalParent?.(g)?.token!==parent.token||
         global.__newui?.game?.perspective?.()?.previewing!==false||g.turn!==carry.turn||
         g.clock?.inferenceSeq!==carry.sequence||g.clock?.lastInferenceDay!==carry.day||
         cfg.Clock.configuredMonthlyReceipt(g)!==carry.monthReceipt||
         json(g._refereeMonthSchoolCarry)!==raw||json(g._refereeDayProjectReceipt)!==original)return false;
      var x=publicProject(g,carry.project);
      return !!x&&x.seat.a===h.seat.a&&x.seat.f===h.seat.f&&x.v.jurisdiction===h.v.jurisdiction&&json(x.v.p)===body;
    };
    if(!current())return '';
    var proof=await db.verifyConfiguredLegacySchoolArchive(parent.token,{sid:g.sid,campaignId:g._campaignId,
      timeline:parent.timeline,turn:g.turn,actor:carry.actor,day:carry.day,sequence:carry.sequence,boundary:carry.boundary,
      month:carry.month,monthReceipt:carry.monthReceipt,project:carry.project,receipt:carry.receipt,carry:raw,memo:original,body},current);
    if(!proof||!current())return '';
    // Even the consumer's promise continuation can run after a change of
    // viewpoint/original. It gets a synchronous read check, not a cached note.
    return function(){
      return current()?'【上期可核续事·只读】'+trialFact({name:h.v.p.name,before:memo.before,after:memo.after})+
        ' 这是上期已经入账的实际进展，不是本期新指令，不重记或重办已核进度。':'';
    };
  }
  function trialApply(ctx,offer,degree,reason,matter,receipt){
    const own=R.Turn.current(ctx),g=own.g,guards=global.TM.AIChange?.WriteGuards;
    if(!own.ruler||!guards?.runAtomicMutation||!(own.offline||own.configured))return {ok:false,reason:'本位原项目落账未装载'};
    return guards.runAtomicMutation(()=>{
      const current=trialView(g,offer.id),h=current&&publicProject(g,offer.id);
      if(!h||current.proof!==offer.proof||!Number.isSafeInteger(g.turn))return {ok:false,reason:'在办原册已变'};
      const {v,seat}=h,d=W.degree(degree),result=land({project:offer.id,side:v.side,degree,reason,expected:v.signature});
      if(result!==true)return {ok:false,reason:result};
      const p=Object.freeze({id:offer.id,actor:seat.a.id,side:v.side,region:v.region,turn:g.turn,matter,receipt,
        before:v.old,after:v.old+d,name:v.p.name,saved:json(v.p),jurisdiction:v.jurisdiction});
      return trialRetained(g,p)?{ok:true,proof:p}:{ok:false,reason:'原项目实数和回执不相符'};
    });
  }
  R.ProjectProgress={view:view,land:land,pathProof:pathProof,trialView,trialOffers,trialFact,trialApply,trialRetained,dayMemory,prepareLegacySchoolRecall};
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
