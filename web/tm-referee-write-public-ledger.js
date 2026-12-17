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
  function courtView(id,expiry){
    var G=global.GM,rows=G._courtResolutions,conf=global.P&&global.P.conf;
    var limit=conf&&conf.courtResolutionMaxAge;
    if (limit==null) limit=5;
    if (!whole(G.turn)||!whole(limit)||!text(id,64)||!Array.isArray(rows)||rows.length>40||!rows.every(obj))
      return fail('只认现有朝议决议册及有效跟进期限');
    var found=rows.filter(function(e){return e.id===id;}),e=found[0];
    if (found.length!==1||!whole(e.turn)||e.turn>=G.turn||(!expiry&&G.turn-e.turn>=limit)||!one(G,rows,e)||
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
    if (expiry) return {e:e,limit:limit,source:source};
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
  // 到期不依赖旧 SC1 有无跟进，也不只限提示词末六件。没有互证的原件不猜补，不发旁报。
  function expireVerified(G){
    var api=applyAPI(),rows=G&&G._courtResolutions;
    if (G!==global.GM||!api||typeof api.expireCourtResolution!=='function'||!Array.isArray(rows)) return [];
    var receipts=[];
    rows.forEach(function(r){
      var v=r&&courtView(r.id,true);
      if (!v||v.error||v.e!==r||!api.expireCourtResolution(r,G.turn,v.limit,true)) return;
      receipts.push({id:r.id,entry:json(r),source:json(v.source)});
    });
    return receipts;
  }
  function expiryRetained(G,receipts){
    var rows=G&&G._courtResolutions;
    return Array.isArray(rows)&&rows.every(obj)&&receipts.every(function(p){
      var matches=rows.filter(function(r){return r.id===p.id;}),row=matches[0];
      return matches.length===1&&one(G,rows,row)&&json(row)===p.entry&&json(sourceCourt(G,row))===p.source;
    });
  }
  R.CourtStall={view:function(id){return courtView(id);},land:courtLand,expireVerified:expireVerified,expiryRetained:expiryRetained};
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
})(typeof window!=='undefined'?window:globalThis);
