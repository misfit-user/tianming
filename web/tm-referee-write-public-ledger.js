// 单件公事：只接已有原册。决议不销案、不代答，不顺手跑其它决议的过期批。
(function(global){
  'use strict';
  var R=global.TM.Referee,W=R.Writes;
  function fail(error){return {error:error};}
  function obj(v){return !!v&&typeof v==='object'&&!Array.isArray(v);}
  function whole(n){return Number.isSafeInteger(n)&&n>0;}
  function text(s,n){return typeof s==='string'&&s&&s===s.trim()&&s.length<=n&&!/[\u0000-\u001f<>]/.test(s);}
  function only(v,keys){return obj(v)&&Object.keys(v).every(function(k){return keys.indexOf(k)>=0;});}
  function json(v){return JSON.stringify(v);}
  function effects(G){
    return json([G.turn,G.evtLog,G._turnReport,G.turnChanges,G._npcCommitments,G._edictTracker,G._edictLifecycle,
      G.memorials,G._imperialReports,G._courtRecords,G._savedCourtRecords,G._pendingAudiences,G.guoku,G.neitang]);
  }
  function applyAPI(){var ai=global.TM.Endturn&&global.TM.Endturn.AI;return ai&&ai.apply;}
  function one(G,book,entry){
    // 決议、要务、命令等不同册不能共享一条可变记录。JSON 存读后各自独立，同号仍另核。
    return [G._courtResolutions,G.currentIssues,G._courtRecords,G._edictTracker,G._edictLifecycle,G.memorials,
      G.letters,G.events,G.evtLog,G._imperialReports,G._turnReport].filter(function(rows){
        return Array.isArray(rows)&&(rows===book||rows.indexOf(entry)>=0);
      }).length===1;
  }

  function sourceCourt(G,e){
    if (G._savedCourtRecords!=null||!Array.isArray(G._courtRecords)||!G._courtRecords.every(obj)||e.forum!=='常朝'||
        !text(e.sourceCourtId,64)||!new RegExp('^cc3_'+e.turn+'_[0-9]+$').test(e.sourceCourtId)||
        G._courtResolutions.some(function(x){return x!==e&&x.sourceCourtId===e.sourceCourtId;})) return null;
    var list=G._courtRecords.filter(function(x){return x.id===e.sourceCourtId;}),r=list[0];
    if (list.length!==1||!only(r,['id','turn','targetTurn','phase','topic','mode','participants','stances','adopted',
        'decisions','transcript','dismissed','_secret','_v3'])||r.turn!==e.turn||r.targetTurn!==e.turn||r.phase!=='in-turn'||
        r.mode!=='changchao'||r._secret!==false||r.dismissed!==false||r._v3!==true||
        !Array.isArray(r.adopted)||r.adopted.length!==1||!Array.isArray(r.decisions)||r.decisions.length!==1) return null;
    var d=r.decisions[0],a=r.adopted[0];
    if (!only(d,['title','action','presenter','dept','label','extra','source_court_id','approved'])||
        d.approved!==true||d.action!=='approve'||d.source_court_id!==r.id||d.title!==e.topic||d.extra!==''||
        !only(a,['author','content','stance'])||a.stance!=='support'||!text(d.presenter,40)||a.author!==d.presenter||
        !Array.isArray(r.participants)||r.participants.indexOf(a.author)<0||a.content!==e.topic+'：'+e.decision||
        e.requiredActions.length!==1||e.requiredActions[0]!==e.decision) return null;
    return [r.id,r.turn,r.topic,d,a];
  }
  function courtView(id){
    var G=global.GM,rows=G._courtResolutions,conf=global.P&&global.P.conf;
    var limit=conf&&conf.courtResolutionMaxAge;
    if (limit==null) limit=5;
    if (!whole(G.turn)||!whole(limit)||!text(id,64)||!Array.isArray(rows)||rows.length>40||!rows.every(obj))
      return fail('只认现有朝议决议册及有效跟进期限');
    var found=rows.filter(function(e){return e.id===id;}),e=found[0];
    if (found.length!==1||!whole(e.turn)||e.turn>=G.turn||G.turn-e.turn>=limit||!one(G,rows,e)||
        !new RegExp('^cr_'+e.turn+'_(0|[1-9][0-9]*)$').test(id)||!Number.isSafeInteger(Number(id.split('_')[2]))||
        !text(e.topic,60)||!text(e.decision,120)||['朝议','常朝','廷议'].indexOf(e.forum)<0||e.adoptedByEmperor!==true||
        !Array.isArray(e.requiredActions)||!e.requiredActions.length||e.requiredActions.length>6||
        !e.requiredActions.every(function(a){return text(a,60);})||
        rows.some(function(v){return v!==e&&v.turn===e.turn&&v.topic===e.topic;}))
      return fail('原号、原题、采纳或承办记载不明，或已到追责期');
    var keys=['id','turn','forum','topic','decision','requiredActions','adoptedByEmperor','status','sourceCourtId'];
    if (e.status==='stalled'&&whole(e.lastUpdateTurn)&&e.lastUpdateTurn>e.turn&&e.lastUpdateTurn<=G.turn&&text(e.followupNote,80))
      keys=keys.concat(['lastUpdateTurn','followupNote']);
    else if (e.status!=='pending') return fail('已结、搁置或原记载有异');
    if (!only(e,keys)) return fail('只收原册中的公开普通决议');
    var source=sourceCourt(G,e);
    if (!source) return fail('须有原号可核的公开常朝单项准奏、同题同文及明确采纳');
    var recent=rows.filter(function(v){return (v.status==='pending'||v.status==='stalled')&&v.turn<G.turn;}).slice(-6);
    if (recent.indexOf(e)<0) return fail('原跟进摘要没有此项');
    return {key:'courtStall:'+id,e:e,label:e.forum+'·'+e.topic,signature:json([G.turn,limit,e,source]),
      text:e.forum+'〔'+id+'〕原案〔'+e.sourceCourtId+'〕第'+e.turn+'回合已采纳：'+e.topic+'，'+e.decision+'；承办：'+e.requiredActions.join('；')+
        (e.status==='pending'?'；待跟进':'；已报梗阻：'+e.followupNote)};
  }
  function courtCheck(v,row){
    if (v.error) return v.error;
    if (v.e.status!=='pending') return '已报梗阻，不另报';
    if (!text(row.note,80)) return '须写明不超过 80 字的梗阻缘由';
  }
  function courtLand(row){
    var G=global.GM,v=courtView(row.resolution),why=courtCheck(v,row),api=applyAPI();
    if (why||row.expected!==v.signature) return why||'决议或追责期限已变';
    if (!api||typeof api.landCourtFeedback!=='function') return '决议落账没装上';
    var rows=G._courtResolutions,expected=JSON.parse(json(rows)),next=expected[rows.indexOf(v.e)];
    var guard=function(){return json([effects(G),G.currentIssues]);},before=guard();
    next.status='stalled';next.lastUpdateTurn=G.turn;next.followupNote=row.note;
    api.landCourtFeedback(v.e,{status:'stalled',note:row.note},true);
    if (json(G._courtResolutions)!==json(expected)||before!==guard()||courtView(row.resolution).e!==v.e)
      return '梗阻未入原册或牵动旁账';
    return true;
  }
  R.CourtStall={view:courtView,land:courtLand};
  W.define({name:'courtStall',field:'court_resolution_feedback',
    description:'先看 courtStall:决议编号。只给能反查原公开常朝单项准奏的决议首报梗阻，写清缘由。不落实、不起复、不延长追责期。',
    parameters:{type:'object',additionalProperties:false,required:['resolution','note'],properties:{
      resolution:{type:'string'},note:{type:'string',minLength:1,maxLength:80},matter:{type:'string'},again:{type:'string'}}},
    look:function(input){
      var v=courtView(input.resolution),why=courtCheck(v,input);
      if (why||!only(input,['resolution','note','matter','again'])) return {stop:{ok:false,reason:why||'只收决议号和梗阻缘由'}};
      return {v:v,keys:[v.key],moves:[{what:v.key,dir:-1,text:v.label+'报梗阻'}],
        row:{resolution:input.resolution,note:input.note,expected:v.signature}};
    },
    run:function(input,kit,how){
      var l=how.look,r=kit.applyField('court_resolution_feedback',l.row,{_landCourtStall:true});
      if (!r.ok) return {ok:false,reason:r.failed.map(function(x){return x.reason||x.code;}).join('；')};
      return {ok:true,changed:true,text:l.v.label+'：待跟进 → 已报梗阻（'+l.row.note+'）',
        entry:{resolution:l.row.resolution,before:'pending',after:'stalled',reason:l.row.note}};
    }});

  // 只给原 SC1 未核分析补一句。保留旧文和元数据，不另造证据、改题、升格或决断。
  var MARK='【未核续析】';
  function issueView(id){
    var G=global.GM,rows=G.currentIssues,gov=global.TM.MemoryIssueGovernance;
    if (!whole(G.turn)||!text(id,64)||!/^issue_[0-9]+_[0-9]{1,3}$/.test(id)||
        !Array.isArray(rows)||!rows.every(obj)||!gov||typeof gov.normalizeIssueUpdate!=='function'||typeof gov.describe!=='function')
      return fail('须有原要务册和正文读口');
    var found=rows.filter(function(v){return v.id===id;}),e=found[0];
    if (found.length!==1||!only(e,['id','title','category','description','status','raisedTurn','raisedDate','sourceType',
        'authorityLevel','confidence','evidenceRefs','basisRefs','generatedBy','factStatus','_refereeAnalysis'])||
        !one(G,rows,e)||!whole(e.raisedTurn)||e.raisedTurn>=G.turn||e.status!=='pending'||
        e.generatedBy!=='sc1.current_issues_update'||e.sourceType!=='ai_analysis'||e.authorityLevel!=='ai_analysis'||
        e.factStatus!=='advisory_unverified'||!Number.isFinite(e.confidence)||e.confidence<0||e.confidence>0.45||
        !Array.isArray(e.evidenceRefs)||e.evidenceRefs.length||!Array.isArray(e.basisRefs)||e.basisRefs.length||
        !text(e.title,80)||typeof e.category!=='string'||typeof e.raisedDate!=='string'||
        typeof e.description!=='string'||!e.description.trim()||e.description.length>800||
        rows.some(function(v){return v!==e&&v.title===e.title&&v.status==='pending';}))
      return fail('只认原 SC1 新列的未核简报，不动开局要务、已议项、选项或凭据');
    if (G._memEdges!=null&&(!Array.isArray(G._memEdges)||G._memEdges.some(function(edge){
      return !obj(edge)||['src','dst','srcRef','dstRef','sourceId','targetId','from','to','source','target'].some(function(k){
        var ref=edge[k];if (obj(ref)) ref=ref.id||ref.key||ref.ref;
        return typeof ref==='string'&&ref.split(':').pop()===id;
      });
    }))) return fail('有替代、冲突或其它关联，不拆改原文');
    return {key:'issueAnalysis:'+id,e:e,label:e.title,signature:json([G.turn,e]),
      text:'第'+e.raisedTurn+'回合要务〔'+id+'〕'+e.title+'，未核、待议：'+e.description+gov.analysisNote(e)};
  }
  function issueCheck(v,row){
    if (v.error) return v.error;
    if (Object.prototype.hasOwnProperty.call(v.e,'_refereeAnalysis')||v.e.description.indexOf(MARK)>=0) return '已有未核续析，不重复追加';
    if (!text(row.analysis,120)||/[【】]/.test(row.analysis)||v.e.description.indexOf(row.analysis)>=0||
        (v.e.description+'\n'+MARK+row.analysis).length>800) return '续析须为不同的 1 到 120 字，不套核账标签，合计不超 800 字';
  }
  function issueLand(row){
    var G=global.GM,v=issueView(row.issue),why=issueCheck(v,row),api=applyAPI(),gov=global.TM.MemoryIssueGovernance;
    if (why||row.expected!==v.signature) return why||'要务原文或依据已变';
    if (!api||typeof api.landIssueUpdate!=='function') return '要务落账没装上';
    var rows=G.currentIssues,expected=JSON.parse(json(rows)),next=expected[rows.indexOf(v.e)];
    var guard=function(){return json([effects(G),G._courtResolutions,G._memEdges,G._memEdgeRevision]);},before=guard();
    next._refereeAnalysis={issue:v.e.id,title:v.e.title,description:v.e.description,turn:G.turn,text:row.analysis};
    var iu={action:'update',id:row.issue,description:next.description};
    var meta=gov.normalizeIssueUpdate(iu,G,v.e);
    api.landIssueUpdate(v.e,iu,meta,Object.assign({},next._refereeAnalysis));
    var seen=gov.describe(G,v.e);
    if (typeof seen!=='string'||!seen.endsWith(next.description+'\n'+MARK+row.analysis)||json(G.currentIssues)!==json(expected)||
        before!==guard()||issueView(row.issue).e!==v.e) return '正文读口、依据或旁账与未核续析不符';
    return true;
  }
  R.IssueAnalysis={view:issueView,land:issueLand};
  W.define({name:'issueAnalysis',field:'current_issues_update',
    description:'先看 issueAnalysis:要务编号。只给原 SC1 未核待议要务保留原文补一段未核分析，不代答、不改变证据级别，每项一次。',
    parameters:{type:'object',additionalProperties:false,required:['issue','analysis'],properties:{
      issue:{type:'string'},analysis:{type:'string',minLength:1,maxLength:120},matter:{type:'string'},again:{type:'string'}}},
    look:function(input){
      var v=issueView(input.issue),why=issueCheck(v,input);
      if (why||!only(input,['issue','analysis','matter','again'])) return {stop:{ok:false,reason:why||'只收原号和续析正文'}};
      return {v:v,keys:[v.key],moves:[{what:v.key,dir:1,text:v.label+'续析'}],old:v.e.description,
        row:{issue:input.issue,analysis:input.analysis,expected:v.signature}};
    },
    run:function(input,kit,how){
      var l=how.look,r=kit.applyField('current_issues_update',l.row,{_landIssueAnalysis:true});
      if (!r.ok) return {ok:false,reason:r.failed.map(function(x){return x.reason||x.code;}).join('；')};
      return {ok:true,changed:true,text:l.v.label+'：原文保留，补'+MARK+l.row.analysis,
        entry:{issue:l.row.issue,before:l.old,after:l.v.e.description+global.TM.MemoryIssueGovernance.analysisNote(l.v.e),reason:l.row.analysis}};
    }});
  // One original sovereign disbursement. The older transfer order owns all
  // later delivery and never reports cash received merely because it left.
  var TM=global.TM;
  var reliefRows=v=>Array.isArray(v)?v:[];
  var reliefReceipt=/^r[1-9]\d{0,9}$/;
  function grantDestination(G,where){
    var route=global.EconomyLinkage?.originalTransferDestination?.(G,where),src=R.PublicHistory?.sourceIsUnrestricted;
    if(!route||!src||!src(route.book))return null;
    if(route.kind==='object')return src(route.book.ledgers?.money)?route:null;
    return route.kind==='scalar'&&src(route.book.ledgerAudit||{})&&src(route.book.ledgerAudit?.money||{})?route:null;
  }
  function savedGrantDestination(G,region){
    var matches=TM.TaxPolicy?.catalog?.(G)?.filter(row=>row?.id===region)||[],r=matches[0];
    if(matches.length!==1||!r.allowed||!r.leaf||!R.PublicHistory.sourceIsUnrestricted(r.node,{censusPlace:true}))return null;
    return grantDestination(G,r.node);
  }
  function savedScalarDestination(G,region){
    var route=savedGrantDestination(G,region);
    return route?.kind==='scalar'?route.book:null;
  }
  function reliefTerms(G,e){
    var src=R.PublicHistory?.sourceIsUnrestricted,seat=R.Pending?.playerSeat?.(G),f=seat?.f,
      match=/^发太仓银([1-9][0-9]{0,8}|[一二两三四五六七八九十百千万亿零〇]+)两赈济([\p{Script=Han}]{2,18})。$/u.exec(e?.text);
    if(!f||!seat.ruler||W.localLedgerOwner()?.id!==f.id||!match||global.FiscalEngine?.explicitCentralMoneyUnit?.(G)!=='两'||e.status!=='promulgated'||e.source!=='polish'||
       typeof e.id!=='string'||!e.id||G.turn!==e.turn||!G._campaignId||!G._timelineId||
       !src?.(e)||!Array.isArray(e._chainEffects)||e._chainEffects.length||
       !Array.isArray(e.buildingOrderRefs)||e.buildingOrderRefs.length||e.buildingBindingText!=='')return null;
    var q=global.TMNumberParser?.extractEdictQuantity?.(e.text,{max:1e9});
    var where=W.placeLookup()(match[2]),named=global.EdictParser?.reliefRegion?.(G,e.text,{}),book=grantDestination(G,where);
    if(!q?.ok||!whole(q.value)||!where?.id||where.name!==match[2]||where.factionId!==f.id||
       !named||named.id!==where.id||named.name!==where.name||!W.placeOwnership(where,f)||
       !src(where,{censusPlace:true})||!book)return null;
    var restricted=[];
    var path=R.ProjectProgress?.pathProof?.(G,where,f,where.name,d=>{
      if(!src(d,{censusPlace:true}))restricted.push([d.id,d.name]);
    });
    if(!path||path[1].some(d=>restricted.some(r=>r[0]===d[0]&&r[1]===d[1]))||
       !src(G.guoku)||!src(G.guoku?.ledgers?.money))return null;
    var mapId=where.mapAccounting?.logicalRegionId||where.mapRegionId,area=null;
    if(mapId){
      var tiles=reliefRows(G.mapData?.regions).filter(t=>t?.id===mapId);
      if(tiles.length!==1||!src(tiles[0],{censusPlace:true}))return null;
      var tile=tiles[0];
      area=[mapId,tile.owner,tile.currentOwner,tile.controller,tile.ownerFactionId,tile.controllerFactionId,where.mapAccounting];
    }
    var native=TM.NativeWorld?.enabled?.(G);
    if(native){
      var who=G.startContext?.playerFactionId,accounts=reliefRows(G.nativeWorld?.accounts)
        .filter(a=>a?.ownerFactionId===who&&a.kind==='public'&&a.resource==='money');
      if(who!==f.id||!TM.NativeWorld.allowed(G,'treasury',who)||accounts.length!==1||
         accounts[0].unit!=='两'||!src(accounts[0]))return null;
    }
    return {who:seat.a.id,side:f.id,region:where.id,name:where.name,amount:q.value,path:json([path,area]),paper:e.id,
      turn:e.turn,campaign:G._campaignId,timeline:G._timelineId,
      ...(book.kind==='scalar'?{destination:'scalar'}:{})};
  }
  const reliefFrom='guoku.money',reliefPurpose='disaster_relief';
  function cashBook(G){
    var bank=G?.guoku,m=bank?.ledgers?.money;
    return global.FiscalEngine?.explicitCentralMoneyUnit?.(G)==='两'&&Number.isFinite(m?.stock)&&m.stock===bank.money&&m.stock===bank.balance?m:null;
  }
  function grantOriginal(G,e) { return reliefTerms(G,e); }
  function grantSource(G,e){
    var o=e?._nativeDayGrantOrigin,v=reliefTerms(G,e);
    if(!v||!o||json(v)!==json(o))return null;
    var ink=reliefRows(G.qijuHistory).filter(q=>q?._edictRef===e.id),q=ink[0];
    if(ink.length!==1||!R.PublicHistory.sourceIsUnrestricted(q)||q.turn!==e.turn||q.time!==e.time||
       q.category!=='诏令'||q.content!=='【诏书·颁行天下·第'+e.polishVersion+'次润色·'+e.styleLabel+'】\n'+e.text||
       reliefRows(G.letters).some(l=>l?._edictId===e.id))return null;
    return {o,e,q,proof:json([o,e,q])};
  }
  function grantOffer(G){
    var source=reliefRows(G.edicts).filter(e=>e?.turn===G.turn&&e.status==='promulgated');
    var x=source.length===1&&grantSource(G,source[0]),money=cashBook(G);
    if(!x||!money||money.stock<x.o.amount||
       G._edictTracker!=null&&!Array.isArray(G._edictTracker)||
       G.transferOrders!=null&&!Array.isArray(G.transferOrders)||
       reliefRows(G._edictTracker).some(t=>t?.id===x.e.id)||
       reliefRows(G.transferOrders).some(t=>t?.edictId===x.e.id))return null;
    return Object.freeze({edict:x.e.id,name:x.o.name,amount:x.o.amount,proof:x.proof,before:money.stock,
      stock:json(money),existing:json(reliefRows(G.transferOrders))});
  }
  function grantDisclosed(G,paper){
    var papers=reliefRows(G.edicts).filter(e=>e?.id===paper),e=papers[0],
      books=reliefRows(G._edictTracker).filter(t=>t?.id===paper),t=books[0],
      m=t?._nativeDayGrant,o=e?._nativeDayGrantOrigin,paid=t?._reliefReceipts;
    return papers.length===1&&books.length===1&&o&&m&&m.schema===1&&m.edict===paper&&m.turn===e.turn&&
      m.campaign===G._campaignId&&o.campaign===m.campaign&&o.timeline===m.timeline&&o.paper===paper&&o.turn===m.turn&&
      o.who===m.actor&&o.side===m.side&&o.region===m.region&&o.amount===m.amount&&
      t.status==='completed'&&t.turn===e.turn&&t.content===e.text&&
      Array.isArray(paid)&&paid.length===1&&paid[0]?.orderId===m.order&&paid[0].toRegion===o.region&&
      paid[0].fromAccount===reliefFrom&&paid[0].amount===o.amount&&paid[0].command+'。'===e.text&&
      whole(m.day)&&reliefReceipt.test(m.receipt)?{e,t,m,o}:null;
  }
  function grantFact(o){return o.name+'赈银'+o.amount+'两已从太仓实拨、仍待转运，尚未到账。';}
  function grantSnapshot(G,x,origin){
    var numeric=origin?.destination==='scalar'?savedScalarDestination(G,x.region):null;
    if(origin?.destination==='scalar'&&!numeric)return null;
    var where=G===global.GM?W.placeLookup()(x.region):null,
      order=reliefRows(G.transferOrders).filter(t=>t?.id===x.order||t?.edictId===x.edict),actual=order[0];
    return order.length===1&&actual?.id===x.order&&actual?.edictId===x.edict&&actual.edictClauseIndex===0&&
      actual.fromAccount===reliefFrom&&actual.purpose===reliefPurpose&&actual.toRegion===x.region&&
      actual.amount===x.amount&&actual.createTurn===G.turn&&actual.startTurn===G.turn+1&&actual.status==='pending'&&
      actual.deliveredAmount===0&&actual.processedAmount===0&&actual.lostAmount===0?
      json([G.guoku,G.neitang,G.activeDisasters,G.letters,G.adminHierarchy,where?.id??x.region,actual,
        ...(numeric?[numeric]:[])]):null;
  }
  // History is a different claim from funding. It must retain the old
  // independently closed original plus a first credit from the true month.
  function historicGrant(G,id){
    var x=grantDisclosed(G,id),visible=R.PublicHistory?.sourceIsUnrestricted;
    if(!x||!visible||global.FiscalEngine?.explicitCentralMoneyUnit?.(G)!=='两'||
       (Object.hasOwn(x.m,'unit')&&x.m.unit!=='两')||!['promulgated','draft'].includes(x.e.status)||x.e.source!=='polish'||
       x.e.withdrawn||x.e._withdrawn||x.e.revoked||x.e.cancelled)return null;
    var lines=reliefRows(G.qijuHistory).filter(q=>q?._edictRef===id),n=lines[0];
    if(lines.length!==1||n.category!=='诏令'||n.turn!==x.m.turn||n.time!==x.e.time||
       n.content!=='【诏书·颁行天下·第'+x.e.polishVersion+'次润色·'+x.e.styleLabel+'】\n'+x.e.text||
       ![x.e,x.t,x.m,x.o,x.t._reliefReceipts[0],n].every(z=>visible(z))||
       reliefRows(G.letters).some(l=>l?._edictId===id))return null;
    return {...x,ink:n,id,originKey:json([x.m,x.o,x.e.text,n])};
  }
  function exactOrder(G,x){
    var found=reliefRows(G.transferOrders).filter(o=>o?.id===x.m.order||o?.edictId===x.id),o=found[0];
    return found.length===1&&o.id===x.m.order&&o.edictId===x.id&&o.edictClauseIndex===0&&
      o.createTurn===x.m.turn&&o.startTurn===x.m.turn+1&&Number.isSafeInteger(o.expectedEndTurn)&&
      o.expectedEndTurn>o.startTurn&&o.fromAccount===reliefFrom&&o.toAccount==='regional'&&
      o.amount===x.m.amount&&o.purpose===reliefPurpose&&o.toRegion===x.m.region?o:null;
  }
  function originalFundingNote(G,x,limit){
    var notes=reliefRows(G._aiMemory).filter(n=>n?._refereeDayCloseout?.kind==='relief-funds'&&
      n._refereeDayCloseout.receipt===x.m.receipt&&n._refereeDayCloseout.toDay===x.m.day&&n.turn===x.m.turn);
    return notes.length===1?fundingNote(G,x,limit,notes[0]):null;
  }
  function fundingNote(G,x,limit,row){
    var n=row?._refereeDayCloseout,visible=R.PublicHistory.sourceIsUnrestricted;
    return n?.schema===1&&row.turn===x.m.turn&&n.kind==='relief-funds'&&n.receipt===x.m.receipt&&n.toDay===x.m.day&&
      visible(row)&&visible(n)&&n.campaign===G._campaignId&&n.campaign===x.m.campaign&&n.timeline===x.m.timeline&&
      n.matter==='p/'+x.m.turn+'/fiscal/day-relief'&&Number.isSafeInteger(n.sequence)&&n.sequence>0&&n.sequence<=limit&&
      Number.isSafeInteger(n.fromDay)&&n.fromDay>=0&&n.fromDay<n.toDay&&Array.isArray(n.checked)&&
      n.checked.length===5&&new Set(n.checked).size===5&&n.checked.every(r=>reliefReceipt.test(r)&&r!==n.receipt)?n:null;
  }
  function firstCreditCollector(G,prior,day){
    var observed=new Map(),near=(a,b)=>Number.isFinite(a)&&Number.isFinite(b)&&
      Math.abs(a-b)<=Math.max(1e-8,Math.abs(b)*1e-9);
    return {
      note(order,ledgerDelta){
        if(G!==global.GM||!G._clockMonthlyBusy||G.turn!==prior+1||order?.createTurn!==prior||
           !near(ledgerDelta,order.deliveredAmount))return;
        var tracked=reliefRows(G._edictTracker).filter(t=>t?.id===order.edictId);
        var x=tracked.length===1&&historicGrant(G,order.edictId);
        if(!x)return;
        // A numeric destination written at issue can naturally reopen as an
        // object book during next month's collection. Only that existing
        // native observer is verified here; no generic scalar arrival stamp.
        var receiver=x.o.destination==='scalar'?savedGrantDestination(G,order.toRegion):null;
        if(x.o.destination==='scalar'&&receiver?.kind!=='object'||
           x.t._nativeDayGrantArrival||order!==exactOrder(G,{...x,id:order.edictId})||
           order.status!=='transit'||order.processedAmount<=0||order.processedAmount>=order.amount||
           order.deliveredAmount<=0||order.lostAmount<0||
           !near(order.processedAmount,order.deliveredAmount+order.lostAmount))return;
        var witness={order:order.id,gross:order.processedAmount,net:order.deliveredAmount,loss:order.lostAmount,
          ...(receiver?{receiver:Object.freeze({kind:'object',region:order.toRegion,bookNet:ledgerDelta})}:{})};
        observed.set(order.edictId,observed.has(order.edictId)?null:witness);
      },
      seal(month){
        if(G!==global.GM||!G._clockMonthlyBusy||G.turn!==prior+1||G.clock?.lastMonthlyDay!==day||
           !month||TM.Clock.configuredMonthlyReceipt(G)!==month)return;
        for(const [id,credit] of observed){
          var x=credit&&historicGrant(G,id),order=x&&exactOrder(G,x);
          if(!order||x.t._nativeDayGrantArrival||order.id!==credit.order||
             order.processedAmount!==credit.gross||order.deliveredAmount!==credit.net||order.lostAmount!==credit.loss)continue;
          x.t._nativeDayGrantArrival=Object.freeze({schema:1,edict:id,campaign:x.m.campaign,
            timeline:G._timelineId,day,turn:G.turn,month,...credit,unit:'两'});
        }
      }
    };
  }
  function originalMonth(G,m){
    var day=m?.day,id='monthly:'+(m?.turn-1)+':'+day,r=G._tmTime?.receipts?.[id];
    return Number.isSafeInteger(day)&&day>=30&&Number.isSafeInteger(m.turn)&&m.turn>=2&&m.turn<=G.turn&&
      r?.id===id&&r.fromTurn===m.turn-1&&r.toTurn===m.turn&&r.fromDay===day&&r.toDay===day&&r.days===30&&
      m.month===json([id,r.fromTurn,r.toTurn,day,day,30,day-30]);
  }
  function reachedGrant(G,x){
    var a=x?.t._nativeDayGrantArrival,o=x&&exactOrder(G,x);
    var v=R.PublicHistory.sourceIsUnrestricted;
    if(!a||a.schema!==1||!v(a)||a.edict!==x.id||a.campaign!==x.m.campaign||
       (Object.hasOwn(a,'unit')&&a.unit!=='两')||(x.m.unit==='两'&&a.unit!=='两')||
       a.turn!==x.m.turn+1||a.day<=x.m.day||!a.timeline||a.order!==x.m.order||!originalMonth(G,a)||
       !Number.isFinite(a.net)||a.net<=0||!Number.isFinite(a.gross)||a.gross>=x.m.amount||
       !Number.isFinite(a.loss)||a.loss<0||Math.abs(a.gross-a.net-a.loss)>1e-7||
       x.o.destination==='scalar'&&(!v(a.receiver)||a.receiver.kind!=='object'||a.receiver.region!==x.m.region||
         !Number.isFinite(a.receiver.bookNet)||Math.abs(a.receiver.bookNet-a.net)>Math.max(1e-8,Math.abs(a.net)*1e-9))||
       !o||!v(o)||!['transit','completed'].includes(o.status)||
       ![o.processedAmount,o.deliveredAmount,o.lostAmount].every(Number.isFinite)||
       o.processedAmount<a.gross||o.deliveredAmount<a.net||o.lostAmount<a.loss)return null;
    return {a,o};
  }
  function ownsGrant(G,x){
    var seat=R.Pending?.playerSeat?.(global.GM),v=R.PublicHistory.sourceIsUnrestricted;
    var places=TM.TaxPolicy?.catalog?.(G)?.filter(d=>d.id===x.m.region)||[],d=places[0]?.node;
    return seat?.ruler&&seat.a.id===x.m.actor&&seat.f.id===x.m.side&&G.playerCharacterId===seat.a.id&&
      W.localLedgerOwner()?.id===seat.f.id&&places.length===1&&places[0]?.allowed&&places[0]?.leaf&&d?.name===x.o.name&&
      d.factionId===seat.f.id&&v(d,{censusPlace:true})&&
      (!(x.o.destination==='scalar'||x.t._nativeDayGrantArrival?.receiver)||grantDestination(G,d))&&
      (G!==global.GM||W.placeOwnership(d,seat.f))&&global.__newui?.game?.perspective?.()?.previewing===false;
  }
  function eligibleCredit(G,x,rolled){
    var y=reachedGrant(G,x),a=y?.a,o=y?.o;
    if(!a||a.annal||!ownsGrant(G,x)||!rolled||a.day!==rolled.day||a.turn!==rolled.turn||
       x.m.turn!==rolled.previousTurn||a.month!==rolled.receipt||a.timeline!==G._timelineId||
       o.status!=='transit'||o.processedAmount!==a.gross||o.deliveredAmount!==a.net||o.lostAmount!==a.loss)return null;
    const amount=n=>String(Number(n.toFixed(8)));
    return {id:x.id,receipt:'first-credit:'+a.order+':'+a.day,origin:x.originKey,credit:json(a),
      fact:'第 '+a.day+' 日，'+x.o.name+'赈银首期净入 '+amount(a.net)+' 两；本期经手 '+amount(a.gross)+
        ' 两，损耗 '+amount(a.loss)+' 两，原尚未处理款仍在途。'};
  }
  function arrivalPreview(G,rolled){
    if(G!==global.GM||!rolled)return null;
    var found=reliefRows(G._edictTracker).filter(t=>t?._nativeDayGrantArrival).map(t=>
      eligibleCredit(G,historicGrant(G,t.id),rolled)).filter(Boolean);
    return found.length===1?Object.freeze(found[0]):null;
  }
  function agedFundingEvidence(G,x,through,canonical=false){
    const board=R.StateBoard,w=x?.t._nativeDayGrantThread,visible=R.PublicHistory.sourceIsUnrestricted;
    if(!w||!board||w.at>through||!ownsGrant(G,x))return null;
    const row=board.readAged(G,w,'relief-unresolved',canonical),note=row&&fundingNote(G,x,through,row);
    if(!note||note.openThread!=='relief-unresolved'||!visible(note.pendingRelief)||
       note.pendingRelief.kind!=='pending-relief'||note.pendingRelief.order!==x.m.order||
       !reliefReceipt.test(note.recordedBy||'')||note.recordedBy===note.receipt||
       note.checked.includes(note.recordedBy)||Object.hasOwn(note,'receiptOnlyBy')||
       reliefRows(G._aiMemory).some(r=>r?.id===row.id||
         r?._refereeDayCloseout?.campaign===G._campaignId&&r._refereeDayCloseout.sequence===note.sequence))return null;
    const trackers=reliefRows(G._edictTracker).filter(t=>t?._nativeDayGrantThread?.source?._refereeDayCloseout?.sequence===note.sequence);
    const markers=reliefRows(G._foreshadows).filter(m=>board.isThread(m)&&m.sequence===note.sequence),m=markers[0];
    if(trackers.length!==1||trackers[0]!==x.t||markers.length!==1||!visible(m)||m.schema!==1||
       m.campaign!==note.campaign||m.timeline!==note.timeline||m.turn!==row.turn||
       m.day!==note.toDay||m.witness!==note.recordedBy||!canonical&&!board.ownsThread(G,m))return null;
    return json([w,m]);
  }
  function pastFunding(G,seal){
    if(!seal||!Number.isSafeInteger(seal.sequence)||seal.sequence<1)return null;
    var found=reliefRows(G._edictTracker).flatMap(t=>{
      const x=t?._nativeDayGrant&&historicGrant(G,t.id),o=x&&exactOrder(G,x);
      if(!x||x.m.turn!==G.turn||x.m.day>seal.to||o?.status!=='pending'||
         o.processedAmount!==0||o.deliveredAmount!==0||o.lostAmount!==0)return [];
      // The predecessor comes from the byte-identical authorized pair.
      // Aged recall supplies the original payment witness, never a credit.
      const short=originalFundingNote(G,x,seal.sequence),aged=short?null:agedFundingEvidence(G,x,seal.sequence,true);
      return short||aged?[Object.freeze({id:x.id,origin:x.originKey,order:o.id,
        ...(aged?{aged,through:seal.sequence}:{})})]:[];
    });
    return found.length===1?found[0]:null;
  }
  function sameAgedFunding(G,x,basis,canonical=false){
    return !basis.aged||agedFundingEvidence(G,x,basis.through,canonical)===basis.aged;
  }
  function arrivalRetained(G,basis,stamp,saved){
    const verify=world=>{
      var x=historicGrant(world,basis.id),arr=reachedGrant(world,x);
      if(!arr||!ownsGrant(world,x)||!sameAgedFunding(world,x,basis,world!==G)||
         x.originKey!==basis.origin||arr.a.timeline!==world._timelineId||
         arr.o.status!=='transit'||arr.o.processedAmount!==arr.a.gross||
         arr.o.deliveredAmount!==arr.a.net||arr.o.lostAmount!==arr.a.loss)return false;
      var {annal,...credit}=arr.a;
      return json(credit)===basis.credit&&json(annal)===json(stamp);
    };
    return !!(G===global.GM&&verify(G)&&(saved===undefined||verify(saved)));
  }
  function filedCredit(G,t){
    const s=t?._nativeDayGrantArrival?.annal,x=s&&historicGrant(G,t.id),y=reachedGrant(G,x);
    if(!y||!ownsGrant(G,x)||!R.PublicHistory.sourceIsUnrestricted(s)||s.schema!==1||
       s.actor!==x.m.actor||s.side!==x.m.side||s.day!==y.a.day||s.turn!==y.a.turn||
       !Number.isSafeInteger(s.sequence)||s.sequence<2||s.sequence>G.clock?.inferenceSeq||
       s.receipt!=='first-credit:'+y.a.order+':'+s.day)return null;
    const {annal,...credit}=y.a;
    return json(credit)===s.settledLedger?{s,x,credit}:null;
  }
  function filedReliefRecap(G,receipt,sequence){
    const rows=reliefRows(G._edictTracker).filter(t=>t?._nativeDayGrantArrival?.annal?.receipt===receipt);
    const e=rows.length===1&&filedCredit(G,rows[0]);
    if(!e||e.s.sequence!==sequence)return null;
    const {s,x,credit}=e;
    return {day:s.day,turn:s.turn,month:credit.month,timeline:credit.timeline,
      text:'第 '+s.day+' 日，'+x.o.name+'赈银首期净入 '+Number(credit.net.toFixed(8))+' 两，不作全款到账或散赈。',
      proof:json([s,x.originKey,credit])};
  }
  function pendingReliefRecap(G,sequence,thread){
    const clock=G?.clock,visible=R.PublicHistory.sourceIsUnrestricted,through=thread?.through??sequence;
    if(!G?._campaignId||!Number.isSafeInteger(sequence)||sequence<1||clock?.inferenceSeq!==through||
       sequence>through)return [];
    const id='referee-day-closeout:'+sequence,found=reliefRows(G._aiMemory).filter(row=>row?.id===id||
      row?._refereeDayCloseout?.campaign===G._campaignId&&row._refereeDayCloseout.sequence===sequence);
    const mark=thread?.marker,archived=mark&&!found.length?reliefRows(G._edictTracker)
      .filter(t=>t?._nativeDayGrantThread?.source?._refereeDayCloseout?.sequence===sequence):[];
    const witness=archived.length===1&&archived[0]._nativeDayGrantThread;
    const row=found.length===1?found[0]:witness&&R.StateBoard.readAged(G,witness,'relief-unresolved',thread?.canonical===true);
    if(!row||row.id!==id||row.turn!==G.turn)return [];
    const note=row._refereeDayCloseout,follow=note?.pendingRelief;
    if(note?.kind!=='relief-funds'||note.sequence!==sequence||
       (mark?note.toDay!==mark.day||note.toDay>clock.lastInferenceDay||note.openThread!=='relief-unresolved'||
          note.recordedBy!==mark.witness||note.timeline!==mark.timeline:
          note.toDay!==clock.lastInferenceDay)||
       !visible(follow)||follow.kind!=='pending-relief'||typeof follow.order!=='string'||!follow.order||
       !reliefReceipt.test(note.recordedBy||'')||note.recordedBy===note.receipt||Object.hasOwn(note,'receiptOnlyBy')||
       !Array.isArray(note.checked)||note.checked.includes(note.recordedBy)||
       (!mark&&note.timeline!==G._timelineId&&(note.timeline!==G._parentTimelineId||G._forkTurn!==G.turn)))return [];
    const carriers=reliefRows(G._edictTracker).filter(t=>t?._nativeDayGrant?.order===follow.order||
      t?._nativeDayGrant?.receipt===note.receipt&&t._nativeDayGrant.turn===G.turn&&t._nativeDayGrant.day===note.toDay);
    if(carriers.length!==1)return [];
    const x=historicGrant(G,carriers[0].id),o=x&&exactOrder(G,x);
    if(!x||x.t!==carriers[0]||!o||x.t._nativeDayGrantArrival||
       !ownsGrant(G,x)||(witness?(archived[0]!==x.t||fundingNote(G,x,sequence,row)!==note):originalFundingNote(G,x,sequence)!==note)||
       x.m.order!==follow.order||!visible(o)||o.status!=='pending'||
       o.processedAmount!==0||o.deliveredAmount!==0||o.lostAmount!==0)return [];
    return [{from:note.fromDay,proof:json([x.originKey,x.t._reliefReceipts[0],witness||note,o,...(mark?[mark]:[])]),
      text:'第 '+note.toDay+' 日，'+x.o.name+'赈银'+x.o.amount+'两已从太仓实拨。原转运单待起运，未有到账原据。'}];
  }
  function agedThreadRecord(g,id){
    const items=reliefRows(g._edictTracker).filter(t=>t?.id===id&&t._nativeDayGrant);
    return items.length===1?items[0]:null;
  }
  function archiveThreadChoice(g,note,witness){
    const m=note._refereeDayCloseout;
    const marks=reliefRows(g._foreshadows).filter(r=>R.StateBoard.isThread(r)&&r.sequence===m.sequence);
    const marker=marks.length===1&&marks[0];
    if(!marker||marker.schema!==1||marker.campaign!==g._campaignId||marker.turn!==g.turn||
       !R.StateBoard.ownsThread(g,marker)||
       pendingReliefRecap(g,m.sequence,{through:g.clock.inferenceSeq,marker}).length!==1)return null;
    const carriers=reliefRows(g._edictTracker).filter(t=>t?._nativeDayGrant?.order===m.pendingRelief.order);
    if(carriers.length!==1||carriers[0]._nativeDayGrantThread!==undefined)return null;
    carriers[0]._nativeDayGrantThread=witness;
    return carriers[0].id;
  }
  R.ReliefGrant={
    origin:grantOriginal,offer:grantOffer,collectNativeFirstCredit:firstCreditCollector,
    archiveThreadChoice,agedThreadWitness:(g,id)=>agedThreadRecord(g,id)?._nativeDayGrantThread,
    arrivalPreview,pastFunding,arrivalRetained,filedReliefRecap,pendingReliefRecap,
    arrivalCandidate(G,rolled,funding,seen){
      const now=funding&&seen&&arrivalPreview(G,rolled);
      if(!now||now.id!==funding.id||now.origin!==funding.origin||json(now)!==json(seen)||
         !sameAgedFunding(G,historicGrant(G,now.id),funding))return null;
      return funding.aged?{...now,aged:funding.aged,through:funding.through}:now;
    },
    fileArrival(G,win,basis){
      var x=historicGrant(G,basis.id),y=reachedGrant(G,x);
      if(!y||y.a.annal||!ownsGrant(G,x)||!sameAgedFunding(G,x,basis)||x.originKey!==basis.origin||json(y.a)!==basis.credit)return null;
      var stamp=Object.freeze({schema:1,receipt:basis.receipt,actor:x.m.actor,side:x.m.side,
        day:y.a.day,turn:y.a.turn,sequence:win.inferenceSeq+1,settledLedger:json(y.a)});
      x.t._nativeDayGrantArrival=Object.freeze({...y.a,annal:stamp});
      return stamp;
    },
    readArrivalAnnals(G){
      if(G!==global.GM||!G?.running||G.busy||G._endTurnBusy||G._endTurnCommitPending||G._loadHydrationPending||
         G._clockMonthlyBusy||global._tmActiveLoadTransaction||global._tmWorldRollbackActive||
         TM.RefereeRehearsalStorage?.name||R.Rehearsal?.partition?.()||TM.Endturn?.SaveReconcile?.archiveWritesBlocked?.())return [];
      var out=[];
      for(const t of reliefRows(G._edictTracker)){
        const e=filedCredit(G,t);
        if(!e)continue;
        const {s,x,credit}=e;
        const amount=n=>String(Number(n.toFixed(8)));
        out.push({id:'native-relief-annal:'+s.receipt,day:s.day,turn:s.turn,
          text:x.o.name+'赈银首期净入 '+amount(credit.net)+' 两，首期经手 '+amount(credit.gross)+
            ' 两、损耗 '+amount(credit.loss)+' 两。只记当日首期，不作全款到账或散赈。'});
      }
      return out.sort((a,b)=>b.day-a.day).slice(0,20);
    },
    retired:(G,e)=>!!grantDisclosed(G,e?.id),
    apply(ctx,offer,receipt){
      var ref=R.Turn.current(ctx),G=ref.g,clock=ref.configured?.clockWindow;
      if(!clock||ref.configured.dayRelief!==offer||!reliefReceipt.test(receipt))return null;
      return TM.AIChange?.WriteGuards?.runAtomicMutation?.(function(){
        var x=grantOffer(G);
        if(!x||json(x)!==json(offer))return {ok:false};
        var papers=TM.EdictOutcomes.collect(G,{decree:reliefRows(G.edicts).find(e=>e?.id===offer.edict)?.text},G.turn),t=papers[0];
        if(papers.length!==1||t.id!==offer.edict||t.status!=='pending')return {ok:false};
        var source=grantSource(G,reliefRows(G.edicts).find(e=>e?.id===offer.edict)),o=source?.o;
        if(!o)return {ok:false};
        var leave=()=>json([G.neitang,G.adminHierarchy,G.activeDisasters,G.letters,
          ...(o.destination==='scalar'?[savedScalarDestination(G,o.region)]:[])]);
        var unchanged=leave();
        var oldOut=Number(cashBook(G)?.thisTurnOut||0),old=reliefRows(G.transferOrders).slice(),
          out=global.EdictParser.playerInstructions(source.e.text,'诏书',[t]),
          order=out.length===1&&out[0]?.ok&&out[0].executionResult?.success&&out[0].executionResult.order;
        var ledger=cashBook(G),paid=t._reliefReceipts;
        if(!order?.id||!ledger||ledger.stock!==offer.before-o.amount||ledger.thisTurnOut!==oldOut+o.amount||
           !Array.isArray(paid)||paid.length!==1||paid[0].orderId!==order.id||
           json(reliefRows(G.transferOrders).filter(z=>z!==order))!==json(old)||unchanged!==leave())return {ok:false};
        var stamp={schema:1,edict:offer.edict,order:order.id,actor:ref.actor,side:ref.faction,region:o.region,amount:o.amount,
          turn:ref.turn,day:clock.toDay,campaign:ref.campaign,timeline:ref.timeline,receipt,unit:'两'};
        var value=grantSnapshot(G,stamp,o);
        if(!value)return {ok:false};
        // The command was to send silver. Its delivery is still pending in
        // the existing transfer order, not an unresolved second order.
        t.status='completed';t.progressPercent=100;t.feedback=grantFact(o);t._nativeDayGrant=stamp;
        return grantDisclosed(G,offer.edict)?{ok:true,fact:t.feedback,stamp,source:x.proof,proof:value}:{ok:false};
      });
    },
    retained(G,out,canonical){
      if(!out?.ok||!out.stamp||grantSource(G,reliefRows(G.edicts).find(e=>e?.id===out.stamp.edict))?.proof!==out.source)return false;
      function same(world){
        var exact=grantDisclosed(world,out.stamp.edict),ink=reliefRows(world.qijuHistory).filter(q=>q?._edictRef===out.stamp.edict);
        return exact&&cashBook(world)&&ink.length===1&&json([exact.o,exact.e,ink[0]])===out.source&&world._timelineId===out.stamp.timeline&&world.playerCharacterId===out.stamp.actor&&
          world.turn===out.stamp.turn&&json(exact.m)===json(out.stamp)&&grantSnapshot(world,out.stamp,exact.o)===out.proof&&
          exact.t.feedback===out.fact;
      }
      return !!same(G)&&(canonical===undefined||same(canonical));
    }
  };
})(typeof window!=='undefined'?window:globalThis);
