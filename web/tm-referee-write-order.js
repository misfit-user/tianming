// 问对面谕的承办自报进度：不代替承办人发信，不判完成，不把自报当作事实。
(function(global){
  'use strict';
  var TM=global.TM,R=TM.Referee,W=R.Writes;
  function fail(error){return {error:error};}
  function obj(v){return !!v&&typeof v==='object'&&!Array.isArray(v);}
  function text(s){return typeof s==='string'&&s&&s===s.trim()&&!(s in Object.prototype);}
  function json(v){return JSON.stringify(v);}
  function whole(n){return Number.isSafeInteger(n)&&n>=0;}
  function scoped(v,f){
    return (!v.factionId||v.factionId===f.id)&&(!v.factionName||v.factionName===f.name)&&
      (!v.faction||v.faction===f.name||v.faction===f.id)&&!v.crossFaction;
  }
  // 无累计日钟时只认旧制当回合起日。日拍允许月中发令，但不得跨出原回合的实有区间。
  function assignedInTurn(g,c,unit,today){
    var t=c.assignedTurn,day=c.assignedDay,s=g._tmTime,clock=TM.SimTime;
    if (!s) return day===Math.max(0,t-1)*unit;
    if (!clock||!clock.dayAtTurn||s.turn!==g.turn||s.currentDay!==today||!obj(s.legacy)||
        !whole(s.legacy.throughTurn)||t<s.legacy.throughTurn||!obj(s.receipts)) return false;
    if (t===s.turn) {
      var start=s.cycleStartDay==null?today:s.cycleStartDay;
      return Number.isFinite(start)&&day>=start&&day<=today;
    }
    var receipts=Object.values(s.receipts).filter(function(v){return v&&v.fromTurn===t;});
    if (receipts.length!==1||receipts[0].toTurn!==t+1||receipts[0].toDay>today) return false;
    var v=receipts[0],first=clock.dayAtTurn(g,t);
    if (!Number.isFinite(first)||!Number.isFinite(v.toDay)||first>v.toDay) return false;
    return v.fromDay===v.toDay&&String(v.id).indexOf('monthly:')===0?
      day>=first&&day<=v.toDay:day===first&&v.fromDay===first;
  }
  function faceAnswer(g,c,a){
    var receipts=[];
    Object.keys(g.wenduiHistory||{}).forEach(function(k){
      var list=g.wenduiHistory[k];
      if (Array.isArray(list)) list.forEach(function(r){if (r&&r.taskId===c.id) receipts.push([k,r]);});
    });
    var h=receipts[0]&&receipts[0][1],ref=c.sourceRefs?.[0];
    return receipts.length===1&&receipts[0][0]===a.name&&obj(h)&&obj(ref)&&h.role==='system'&&h.turn===c.assignedTurn&&
      h.content==='【面谕】命'+a.name+'：'+c.task+'（限'+c.deadline+'回合）'&&
      ![c,h,ref].some(function(v){return v.secret||v.private||v.hidden||v._hidden||v._secret||v._private||v.confidential||
        v.isSecret||v.isPrivate||v.isHidden||v.public===false||v.visibility&&v.visibility!=='public';})?h:null;
  }
  function direct(g,id){
    var list=g._npcCommitments, io=TM.ImperialOrders,f=W.localLedgerOwner();
    if (!text(id)||!/^order-\d+-\d+$/.test(id)||!obj(list)||!obj(g.wenduiHistory)||!f||!whole(g.turn)||
        !io||!io.all||!io.deadlineInfo||!io.verified||!io.context||!TM.TaxPolicy||!TM.TaxPolicy.now) return fail('没有可核验的面谕交办账');
    var keys=Object.keys(list),matches=[];
    if (keys.some(function(k){
      if (!Array.isArray(list[k])) return true;
      list[k].forEach(function(v){if (v&&v.id===id) matches.push(v);});
      return false;
    })||matches.length!==1) return fail('原交办编号缺失或重号');
    var rows=io.all(g).filter(function(x){return x.c.id===id;}),c=matches[0],entry=rows[0],a=entry&&entry.actor;
    if (rows.length!==1||entry.c!==c||!obj(c)||!obj(a)||!text(a.name)||!text(a.id)||entry.name!==a.name||
        !scoped(a,f)||!scoped(c,f)||c.actorId!==a.id||W.find('char',a.id,f.id).it!==a||W.find('char',a.name).it!==a||
        a.alive===false||a.dead||a._fakeDeath||a.isPlayer||a.id===g.playerCharacterId||
        (global._tmFindPlayerCharRaw&&global._tmFindPlayerCharRaw()===a)||
        [g.playerInfo,global.P&&global.P.playerInfo].some(function(p){return p&&(a.id===p.characterId||a.name===p.characterName);}))
      return fail('不能唯一确认原承办人、在世与所属，或已换扮到本人');
    var idx=g._indices;
    if (idx&&[idx.charById,idx.charByName].some(function(m,i){
      return m&&(typeof m.get!=='function'||m.get(i?a.name:a.id)!==a);
    })) return fail('承办人索引与名册不符');
    var source='direct:'+c.assignedTurn+':'+a.id+':'+c.task,refs=c.sourceRefs;
    if (!whole(c.assignedTurn)||c.assignedTurn>g.turn||!whole(c.deadline)||!c.deadline||
        id.split('-')[1]!==String(c.assignedTurn)||!text(c.task)||c.task!==c.sourceText||c.sourceId!==source||
        c.sourceType!=='direct-order'||c._source!=='direct-order'||c.schemaVersion!==2||c.responsibility!=='npc'||
        !Array.isArray(refs)||refs.length!==1||!obj(refs[0])||refs[0].id!==source||refs[0].type!==c.sourceType||
        refs[0].turn!==c.assignedTurn||refs[0].authority!=='player_pin'||
        io.all(g).some(function(x){return x.c!==c&&x.c.sourceId===source;})) return fail('面谕出处、期限或原话不符');
    // 只接受真实问对入口同时写下的面谕。按 taskId 交叉核实，不凭一行旧承诺反推来源。
    var h=faceAnswer(g,c,a);
    if(!h)return fail('问对记录不能互证这件面谕');
    if ((c.category!=='query'&&c.category!=='write')||c.verificationStatus!=='pending'||c._terminalSettled||c._retiredPersonnel||
        c.executionBlock||c.feedback||c.reportedComplete||c.playerAcceptance||c.taxReceiptIds||c.evidenceRefs||c.overdue||
        c.lastReportId||c.reportState!=='not_due'||(c.status!=='pending'&&c.status!=='executing')||
        !whole(c.progress)||c.progress>=100||c.status==='pending'&&c.progress!==0||
        (c.lastUpdateTurn!=null&&(!whole(c.lastUpdateTurn)||c.lastUpdateTurn<c.assignedTurn||c.lastUpdateTurn>g.turn))||
        (c._updateTurn!=null&&(!whole(c._updateTurn)||c._updateTurn!==c.lastUpdateTurn||!Array.isArray(c._updateKeys)))||
        (g._continuityRevision!=null&&(!whole(g._continuityRevision)||!whole(g._continuityRevision+1)))||
        (g._imperialReports!=null&&(!Array.isArray(g._imperialReports)||g._imperialReports.some(function(v){return v&&v.taskId===id;}))))
      return fail('只续推尚无复命、未结、待核的查办或撰拟，不撤销旧证据');
    var today=TM.TaxPolicy.now(g),due=io.deadlineInfo(g,c),unit=TM.TaxPolicy.turnDays(g);
    // 对拍原 create 的期限公式。旧档天数与原面谕不合或回合制改变无法核准的，只给旧路处理。
    if (!Number.isFinite(unit)||unit<=0||!assignedInTurn(g,c,unit,today)||c.dueDay!==c.assignedDay+c.deadline*unit||
        (typeof global.getCurrentGameDay==='function'&&global.getCurrentGameDay()!==today)) return fail('原面谕日限或当前游戏日不符');
    if (!Number.isFinite(today)||!Number.isFinite(c.assignedDay)||c.assignedDay<0||c.assignedDay>today||
        !Number.isFinite(c.dueDay)||c.dueDay<=today||due.due||due.left!==c.dueDay-today||
        io.verified(g,c).ok||!io.context(g,a.name).split('\n').some(function(s){return s.indexOf('['+id+'] ')===0;}))
      return fail('已有办成凭据、已到期限或不在交办摘要中，不能补写自报');
    var label=f.name+'〔'+f.id+'〕'+a.name+'〔'+a.id+'〕';
    return {key:'orderProgress:'+id,c:c,a:a,originalAnswer:h,side:f.id,label:label,old:c.progress,
      text:label+'，原交办〔'+id+'〕'+c.task+'，承办自报 '+c.progress+'%，'+due.text+'；未验收',
      signature:json([g.turn,today,unit,f.id,f.name,a.id,a.name,a.factionId,a.faction,a.factionName,c,h])};
  }
  function view(id){
    try{return direct(global.GM,id);}catch(_){return fail('交办旧账或期限读口异常');}
  }
  function check(v,row){
    if (v.error) return v.error;
    if (v.side!==row.side||v.a.id!==row.actor) return '须明写在册承办人和实际所属方编号';
    if (v.c.lastUpdateTurn===global.GM.turn||v.c._updateTurn===global.GM.turn) return '本回合已有自报';
    var delta=text(row.degree)&&W.degree(row.degree);
    if (!delta||v.old+delta>=100) return '自报进度不可越过验收线';
    if (!text(row.reason)||row.reason.length>120) return '须给出 1 至 120 字依据';
  }
  function land(row){
    var G=global.GM,v=view(row.order),why=check(v,row),io=TM.ImperialOrders;
    if (why||row.expected!==v.signature) return why||'交办或问对凭据已改变';
    if (!io||typeof io.updates!=='function') return '交办落账未装上';
    var guard=function(){return json([G.turn,G.wenduiHistory,G._turnReport,G.turnChanges,G.evtLog,G._imperialReports,
      G.memorials,G._pendingAudiences,G._pendingNpcLetters,G.letters,G.guoku,G.neitang,G.chars,G._edictTracker]);};
    var before=guard(),old=G._npcCommitments,expected=JSON.parse(json(old)),n=v.a.name;
    var next=expected[n][old[n].indexOf(v.c)],rev=(G._continuityRevision||0)+1;
    var update={id:v.c.id,npcName:n,progress_delta:W.degree(row.degree),status:'executing'};
    next._updateTurn=G.turn;next._updateKeys=[json(update)];next.progress+=update.progress_delta;
    next.lastUpdateTurn=G.turn;next.status='executing';
    io.updates(G,[update]);
    if (before!==guard()||json(G._npcCommitments)!==json(expected)||G._continuityRevision!==rev||view(row.order).c!==v.c||
        io.context(G,n).indexOf('['+v.c.id+'] '+v.c.task+'；承办中；进度为承办自报'+next.progress+'%')<0)
      return '交办实账、复命或旁账不符';
    return true;
  }

  // 已有颁行稿、京内直达标记、原任务和执行回报才接续阶段。远件的在途标记不是签收证明。
  function only(v,keys){return obj(v)&&Object.keys(v).every(function(k){return keys.indexOf(k)>=0;});}
  function one(rows,key,id){
    if (!Array.isArray(rows)||!rows.every(obj)) return null;
    var found=rows.filter(function(v){return v[key]===id;});
    return found.length===1?found[0]:null;
  }
  function blank(xs){return Array.isArray(xs)&&!xs.length;}

  // 「未发现异地」不是「同地」。只在收件时有正式地图、双方在册、地点实落同一京城时留地证。
  function audience(g,a){
    var map=g.mapData,M=global.TMMapLocations,f=W.localLedgerOwner(),p=text(g.playerCharacterId)&&W.find('char',g.playerCharacterId).it;
    if (!M||!map||!f||!p||p.id!==g.playerCharacterId||p===a||!text(p.name)||W.find('char',p.name).it!==p||
        (global._tmFindPlayerCharRaw&&global._tmFindPlayerCharRaw()!==p)||
        (map.locationBindingContract&&map.locationBindingContract.courtCharacterId&&map.locationBindingContract.courtCharacterId!==p.id)||
        !text(g._capital)) return null;
    var seats=M.placeRegionIds(g._capital,g),id=seats.length===1&&seats[0],tile=id&&one(map.regions,'id',id);
    if (!W.mapAuthority(tile,map,f)) return null;
    if (![p,a].every(function(x){
      if (!x||!text(x.id)||!text(x.location)||x._travelTo||x._travelRemainingDays>0||x.dead||x.alive===false||x._fakeDeath||
          !scoped(x,f)||x.regionId!==id||x.mapRegionId!==id) return false;
      var b=x.mapLocationBinding,r=M.read(x,'character',g),loc=M.placeRegionIds(x.location,g);
      return b&&b.schema===M.schema&&b.sourceText===x.location&&b.status==='resolved'&&b.regionId===id&&
        r&&r.status==='resolved'&&r.regionId===id&&[loc,r.candidateRegionIds,b.candidateRegionIds].every(function(ids){
          return Array.isArray(ids)&&ids.length===1&&ids[0]===id;
        });
    })) return null;
    return {issuer:p.id,issuerName:p.name,actor:a.id,actorName:a.name,region:id,side:f.id,here:p.location,there:a.location};
  }
  function origin(g,t){
    try{
      if (!t||t._deliveryStatus!=='local'||t.category!=='诏书'||t.turn!==g.turn||!text(t.content)||
          global.classifyEdict(t.content)!=='education_culture') return null;
      var a=g.chars.filter(function(x){return x&&text(x.name)&&t.content.indexOf('令'+x.name)===0;});
      var here=a.length===1&&audience(g,a[0]);
      return here?Object.assign({edict:t.id,turn:t.turn,content:t.content},here):null;
    }catch(_){return null;}
  }
  function witnessed(g,t,c,a){
    var here=audience(g,a);
    if (!here||json(t._localAudience)!==json(Object.assign({edict:t.id,turn:t.turn,content:t.content},here))||
        !Array.isArray(g._memoryArchiveFull)) return null;
    var me=W.find('char',here.issuer).it;
    var originRows=g._memoryArchiveFull.filter(function(r){return r&&r.taskId===c.id;});
    if (originRows.length!==2) return null;
    var events=[a,me].map(function(who,i){
      var other=i?a:me,line=i?'（与'+a.name+'）奉命：'+t.content:'奉命：'+t.content;
      var m=one(who._memory,'taskId',c.id),raw=m&&one(originRows,'id',m.id);
      if (!m||!text(m.id)||!raw||raw.char!==who.name||raw.archiveTurn!==t.turn) return null;
      if (![m,raw].every(function(x){
        return x.source==='witnessed'&&x.factStatus==='personal_experience'&&x.actorId===who.id&&
          x.taskId===c.id&&x.turn===t.turn&&x.type==='commitment'&&x.who===other.name&&x.event===line&&
          json(x.sourceRefs)===json(c.sourceRefs)&&!x.secret&&!x.private&&!x.hidden&&!x._secret&&!x._hidden&&
          (!x.visibility||x.visibility==='public');
      })) return null;
      return [m.id,m.event,m.who,m.sourceRefs];
    });
    return events.every(Boolean)?events:null;
  }
  function localEdict(g,id){
    var f=W.localLedgerOwner(),io=TM.ImperialOrders,stamp=whole(g.turn)&&g.turn-1;
    if (!f||!io||!stamp||stamp<1||!text(id)||g._savedEdictLifecycle!=null||g._savedNpcCommitments!=null)
      return fail('须有本方前一回合原册，不接未还原影本');
    var p=one(g.edicts,'id',id),t=one(g._edictTracker,'id',id),e=one(g._edictLifecycle,'edictId',id);
    if (!only(p,['id','turn','text','time','source','style','styleLabel','status','polishVersion','buildingOrderRefs','buildingBindingText','_chainEffects'])||
        p.source!=='polish'||p.status!=='promulgated'||p.turn!==stamp||!whole(p.polishVersion)||!p.polishVersion||
        !/^edict-\d+-\d+-\d+$/.test(id)||id.split('-')[1]!==String(stamp)||id.split('-')[3]!==String(p.polishVersion)||
        !blank(p._chainEffects)||!blank(p.buildingOrderRefs)||p.buildingBindingText!==''||!text(p.text)||p.text.length>180||
        /[密秘\u0000-\u001f<>；，;,\n]|[年月日天限]|回合/.test(p.text)||global.classifyEdict(p.text)!=='education_culture'||
        g.edicts.some(function(x){return x!==p&&x.turn===stamp&&x.status==='promulgated';}))
      return fail('只认上一轮有原号的公开文教诏，不接多稿、多款、密令或附带工程');
    if (!only(t,['id','turn','category','status','content','assignee','feedback','progressPercent','lastSubmittedTurn',
        '_crossFactionChecked','_deliveryChecked','_deliveryStatus','outcomes','_localAudience'])||t._deliveryChecked!==true||
        t._crossFactionChecked!==true||t._deliveryStatus!=='local'||t.turn!==stamp||t.lastSubmittedTurn!==stamp||
        t.content!==p.text||t.category!=='诏书'||t.status!=='executing'||!text(t.assignee)||!text(t.feedback)||t.progressPercent!==0||
        g._edictTracker.some(function(x){return x!==t&&x.content===p.text;})||
        (g.letters!=null&&(!Array.isArray(g.letters)||g.letters.some(function(x){return !obj(x)||x._edictId===id;}))))
      return fail('只接本地直达、有唯一执行回报且未记进度的承办件');
    var out=Array.isArray(t.outcomes)&&t.outcomes.length===1&&t.outcomes[0];
    if (!only(out,['turn','edictId','content','category','status','reportedStatus','assignee','feedback','progressPercent',
        'nextStep','note','clauses','effects','coverage'])||out.edictId!==id||out.coverage!=='reported'||out.reportedStatus!==t.status||
        !blank(out.clauses)||!blank(out.effects)||out.note||out.nextStep||
        ['turn','category','status','content','assignee','feedback','progressPercent'].some(function(k){return out[k]!==t[k];}))
      return fail('未见同号同文的首份执行回报或已有结算');
    if (!only(e,['edictId','edictType','edictContent','edictCategory','startTurn','stages','reformPhase','pilotRegion','expansionRegions',
        'oppositionLeaders','supporters','totalEffects','isCompleted'])||e.isCompleted!==false||e.startTurn!==stamp||
        e.edictType!=='education_culture'||e.edictContent!==p.text||e.edictCategory!==t.category||e.reformPhase!==null||e.pilotRegion!==''||
        !blank(e.supporters)||!blank(e.oppositionLeaders)||!blank(e.expansionRegions)||!only(e.totalEffects,[])||
        !Array.isArray(e.stages)||e.stages.length<1||e.stages.length>2||
        g._edictLifecycle.some(function(x){return x!==e&&(x.stages===e.stages||x.edictContent===p.text);})||
        !e.stages.every(function(x,i){
          return only(x,['turn','stage','progress','executor','executorEffectiveness','resistanceDescription','narrativeSnippet'])&&
            x.turn===stamp+i&&x.stage===(i===0?'interpretation':'execution')&&x.executor===t.assignee&&x.progress===0&&
            Number.isFinite(x.executorEffectiveness)&&x.executorEffectiveness>0&&x.executorEffectiveness<=1&&
            x.resistanceDescription===''&&typeof x.narrativeSnippet==='string';
        })) return fail('原阶段、督办或效果账不符，不补建生命周期');
    var source='edict:'+id,list=g._npcCommitments,linked=[],all=[];
    if (!obj(list)||Object.keys(list).some(function(n){
      if (!Array.isArray(list[n])||!list[n].every(obj)) return true;
      list[n].forEach(function(x){
        all.push(x);
        if (x.sourceId===source||x.sourceText===p.text||x.task===p.text||
            (Array.isArray(x.sourceRefs)&&x.sourceRefs.some(function(r){return r&&r.id===source;}))) linked.push({n:n,c:x});
      });
      return false;
    })||linked.length!==1||linked[0].n!==t.assignee) return fail('须有唯一对应的原交办');
    var c=linked[0].c,r=Array.isArray(c.sourceRefs)&&c.sourceRefs.length===1&&c.sourceRefs[0];
    if (!only(c,['id','actorId','task','sourceText','sourceId','sourceType','assignedTurn','assignedDay','deadline','category',
        'willingness','status','progress','attempts','feedback','responsibility','_source','schemaVersion','verificationStatus',
        'reportState','dueDay','sourceRefs'])||!text(c.id)||!/^order-\d+-\d+$/.test(c.id)||c.id.split('-')[1]!==String(stamp)||
        all.some(function(x){return x!==c&&x.id===c.id;})||c.assignedTurn!==stamp||c.category!=='query'||c.sourceType!=='edict'||
        c._source!=='edict'||c.sourceId!==source||c.task!==p.text||c.sourceText!==p.text||c.status!=='pending'||c.verificationStatus!=='pending'||
        c.progress!==0||c.feedback!==''||c.attempts!==0||c.responsibility!=='npc'||c.schemaVersion!==2||c.reportState!=='not_due'||
        !only(r,['type','id','turn','authority'])||r.type!=='edict'||r.id!==source||r.turn!==stamp||r.authority!=='player_pin'||
        (g._imperialReports!=null&&(!Array.isArray(g._imperialReports)||g._imperialReports.some(function(x){return !obj(x)||x.taskId===c.id;}))))
      return fail('原交办不是同文、待核且未复命的查核件');
    var a=text(c.actorId)&&W.find('char',c.actorId,f.id).it,idx=g._indices;
    if (!a||!text(a.name)||a.name!==t.assignee||a.id!==c.actorId||W.find('char',a.id).it!==a||W.find('char',a.name).it!==a||
        !scoped(a,f)||!(a.faction||a.factionId)||a.alive===false||a.dead||a._fakeDeath||a.isPlayer||a.id===g.playerCharacterId||
        (global._tmFindPlayerCharRaw&&global._tmFindPlayerCharRaw()===a)||
        [g.playerInfo,global.P&&global.P.playerInfo].some(function(x){return x&&(a.id===x.characterId||a.name===x.characterName);})||
        idx&&[idx.charById,idx.charByName].some(function(m,i){return m&&(typeof m.get!=='function'||m.get(i?a.name:a.id)!==a);})||
        p.text.indexOf('令'+a.name)!==0||!/^(?:核查|查核|稽核|审查)[^。！？!?]+。?$/.test(p.text.slice(1+a.name.length))||
        g.chars.some(function(x){return x&&x!==a&&x.name&&p.text.indexOf(x.name)>=0;}))
      return fail('只认明令一名在册本方承办人的单项查核');
    var witnesses=witnessed(g,t,c,a);
    if (!witnesses) return fail('无收件时与当前同地互证、双方受命亲历及原档，不能视作已达');
    var unit=TM.TaxPolicy.turnDays(g),today=TM.TaxPolicy.now(g);
    if (!Number.isFinite(today)||!Number.isFinite(unit)||unit<=0||c.deadline!==3||c.dueDay!==c.assignedDay+unit*3||
        !Number.isFinite(c.assignedDay)||c.assignedDay<0||c.assignedDay>today||!assignedInTurn(g,c,unit,today)||
        c.dueDay<=today||io.deadlineInfo(g,c).due||io.verified(g,c).ok||
        !io.context(g,a.name).split('\n').some(function(s){return s.indexOf('['+c.id+'] ')===0;}))
      return fail('交办已逾期、已核实、期限不明或不在承办摘要内');
    var label=f.name+'〔'+f.id+'〕'+a.name+'〔'+a.id+'〕';
    return {key:'edictExecution:'+id,label:label,e:e,a:a,side:f.id,c:c,
      text:label+'，本地直达〔'+id+'〕'+p.text+'；原交办〔'+c.id+'〕，已报承办，未验；末段 '+e.stages[e.stages.length-1].stage,
      signature:json([g.turn,today,unit,label,a.factionId,a.faction,a.factionName,p,t,e,c,witnesses])};
  }
  function edictView(id){
    try{return localEdict(global.GM,id);}catch(_){return fail('未能核实文教诏原册、日钟和交办凭据');}
  }
  function edictCheck(v,row){
    if (v.error) return v.error;
    if (v.side!==row.side||v.a.id!==row.actor||v.c.id!==row.order) return '须给原所属、承办人及交办编号';
    if (v.e.stages.length!==1) return '已经接续到执行，不重记';
    if (!text(row.reason)||row.reason.length>80||/[\u0000-\u001f<>]/.test(row.reason)) return '须写一行八十字内的接续依据';
  }
  function edictLand(row){
    var g=global.GM,v=edictView(row.edict),why=edictCheck(v,row),ai=TM.Endturn&&TM.Endturn.AI,api=ai&&ai.apply;
    if (why||v.signature!==row.expected) return why||'原诏、回报或交办已变';
    if (!api||typeof api.appendEdictStage!=='function') return '原诏令阶段落点未装上';
    var more={stage:'execution',executor:v.a.name,executorEffectiveness:v.e.stages[0].executorEffectiveness,
      narrativeSnippet:'【承办未验】'+row.reason};
    var expected=JSON.parse(json(g._edictLifecycle));
    expected[g._edictLifecycle.indexOf(v.e)].stages.push({turn:g.turn,stage:more.stage,progress:0,executor:more.executor,
      executorEffectiveness:more.executorEffectiveness,resistanceDescription:'',narrativeSnippet:more.narrativeSnippet});
    function guard(){return json([g.turn,g.edicts,g._edictTracker,g._npcCommitments,g._imperialReports,g.letters,
      g.guoku,g.neitang,g._turnReport,g.evtLog,g.memorials,g.parties,g.classes]);}
    var before=guard();
    api.appendEdictStage(v.e,more);
    if (before!==guard()||json(g._edictLifecycle)!==json(expected)||edictView(row.edict).e!==v.e)
      return '原诏阶段、回报或旁账不符';
    return true;
  }
  R.EdictExecution={view:edictView,land:edictLand,origin:origin};
  W.define({name:'edictExecution',field:'edict_lifecycle_update',
    description:'先看 edictExecution:颁行稿编号。上轮本地直达的公开文教查核，凭同号执行回报与待核交办由解读转入执行一次。只接阶段，进度仍零，不付钱或复命。',
    parameters:{type:'object',additionalProperties:false,required:['edict','actor','order','side','reason'],properties:{
      edict:{type:'string'},actor:{type:'string'},order:{type:'string'},side:{type:'string'},reason:{type:'string',minLength:1,maxLength:80},
      matter:{type:'string'},again:{type:'string'}}},
    look:function(input){
      var v=edictView(input.edict),why=edictCheck(v,input);
      if (why||Object.keys(input).some(function(k){return ['edict','order','actor','side','reason','matter','again'].indexOf(k)<0;}))
        return {stop:{ok:false,reason:why||'只收诏号、承办人、交办号、所属和依据'}};
      return {v:v,keys:[v.key],moves:[{what:v.key,dir:1,text:v.label+'接续文教查核'}],
        row:{edict:input.edict,actor:v.a.id,order:v.c.id,side:v.side,reason:input.reason,expected:v.signature}};
    },
    run:function(input,kit,how){
      var l=how.look,v=l.v,r=kit.applyField('edict_lifecycle_update',l.row,{_landEdictExecution:true});
      if (!r.ok) return {ok:false,reason:r.failed.map(function(x){return x.reason||x.code;}).join('；')};
      return {ok:true,changed:true,text:v.label+'文教查核：解读 → 执行，未验；进度仍零',
        entry:{edict:l.row.edict,actor:v.a.id,order:v.c.id,side:v.side,reason:l.row.reason,verified:false}};
    }});
  // 推3只接原问对正常「下达」亲签的查册／撰册，旧任务不得靠同名或文字反推签发人。
  function signedPair(g,v,timeline){
    var s=g===global.GM&&R.Pending?.playerSeat(g),c=v.c,a=v.a;
    if(!s||!s.ruler||!obj(c)||!obj(a)||!text(g.sid)||!text(g._campaignId)||!text(g._timelineId)||
        a.factionId!==s.f.id||a._envoy||a.fromFaction||
        !/^(?:核对|核查|查核|编写|撰拟)(?:本地|本州)?(?:乡学|书院|学堂)(?:名册|书目|学籍|藏书目录)。?$/.test(c.task)) return null;
    return json(['tm-referee-face-order/1',g.sid,g._campaignId,timeline||g._timelineId,s.a.id,s.f.id,a.id,
      c.id,c.sourceId,c.task,c.assignedTurn,c.assignedDay,c.deadline,c.dueDay]);
  }
  function stamp(g,id){
    var v=view(id);
    return !v.error&&v.c.assignedTurn===g.turn&&v.old===0?signedPair(g,v):null;
  }
  function faceStampMatches(g,c,a,q,issuedTimeline){
    var signed=signedPair(g,{c:c,a:a},issuedTimeline);
    return signed&&only(q,['taskId','content','turn','category','date','_refereeFaceOrder'])&&q._refereeFaceOrder===signed&&
      q.turn===c.assignedTurn&&q.category==='问对'&&text(q.date)&&q.content==='【面谕】'+a.name+'：'+c.task?signed:null;
  }
  function trialView(g,id){
    var v=view(id),c=v.c,q=one(g.qijuHistory,'taskId',id);
    var signed=!v.error&&faceStampMatches(g,c,v.a,q);
    if(!signed)return null;
    return {key:v.key,source:id,signed:signed,signature:v.signature,old:v.old,task:json(c),turn:g.turn,
      due:c.dueDay,actor:v.a.id,name:v.a.name,side:v.side,qiju:json(q),answer:json(v.originalAnswer)};
  }
  function trialOffer(g,id){
    var i=TM.SimTime?.read(g)?.pending,v=trialView(g,id);
    return v&&i?.status==='prepared'&&i.id==='time:'+g.turn&&i.fromTurn===g.turn&&i.toTurn===g.turn+1&&
      whole(i.toDay)&&i.fromDay===TM.TaxPolicy.now(g)&&i.toDay>i.fromDay&&v.due>i.toDay?v:null;
  }
  function trialRetained(g,p,toDay){
    // 只验封盘保留的本期旧据。结转后承办人的正常调离不倒抹先前的承办自报，
    // 也不凭本期已发生的自报让失权者在下一回合再写。
    var q=one(g.qijuHistory,'taskId',p.source),
      tasks=Object.entries(g._npcCommitments||{}).flatMap(function(x){
        return Array.isArray(x[1])?x[1].filter(c=>c?.id===p.source).map(c=>[x[0],c]):[];
      }),answers=Object.entries(g.wenduiHistory||{}).flatMap(function(x){
        return Array.isArray(x[1])?x[1].filter(r=>r?.taskId===p.source).map(r=>[x[0],r]):[];
      });
    return g.turn===p.turn+1&&TM.SimTime.now(g)===toDay&&q?._refereeFaceOrder===p.signed&&json(q)===p.qiju&&
      tasks.length===1&&answers.length===1&&tasks[0][0]===p.name&&answers[0][0]===p.name&&
      json(tasks[0][1])===p.task&&json(answers[0][1])===p.answer;
  }
  function faceArchiveDates(g,c){
    if(whole(c.assignedDay)&&whole(c.dueDay))return true;
    // A traditional meeting stop can make the next turn start at half a
    // day. Preserve the verbatim signed deadline, not a rounded replacement.
    if(g.clock?.enabled===true||whole(c.assignedDay)||!Number.isFinite(c.assignedDay)||
        c.assignedDay<0||!Number.isFinite(c.dueDay)||c.dueDay<=c.assignedDay)return false;
    var s=g._tmTime,t=c.assignedTurn,prior='time:'+(t-1),r=s?.receipts?.[prior];
    if(s?.version!==1||s.turn!==g.turn||!Array.isArray(s.segments)||!s.segments.length||
        !Number.isFinite(s.currentDay)||c.assignedDay>s.currentDay||t<=1||
        !r||r.id!==prior||r.fromTurn!==t-1||r.toTurn!==t||r.toDay!==c.assignedDay||
        !Number.isFinite(r.fromDay)||r.fromDay<0||r.fromDay>=r.toDay||r.days!==r.toDay-r.fromDay||
        Object.values(s.receipts).filter(x=>x?.toTurn===t).length!==1)return false;
    try{return assignedInTurn(g,c,TM.TaxPolicy.turnDays(g),s.currentDay);}
    catch(_){return false; /* Malformed calendar cannot prove the read projection. */}
  }
  // Current player's ordinary read-only ledger. A loaded copy may have a
  // different timeline, but no old lease or write evidence is revived:
  // require the exact authored records actually present together in this save.
  function ownOpenArchive(g){
    var io=TM.ImperialOrders,s=g===global.GM&&g.running&&!g.busy&&!g._endTurnBusy&&!g._endTurnCommitPending&&
      !g._loadHydrationPending&&R.Pending?.playerSeat(g);
    if(!s?.ruler||!io||!Array.isArray(g.qijuHistory)||!obj(g.wenduiHistory)||!obj(g._npcCommitments))return [];
    var all=Object.values(g._npcCommitments).flatMap(rows=>Array.isArray(rows)?rows:[]);
    var records=io.all(g),items=[];
    for(const q of g.qijuHistory){
      if(!obj(q)||typeof q._refereeFaceOrder!=='string'||q._refereeFaceOrder.length>2048)continue;
      var old;
      try{old=JSON.parse(q._refereeFaceOrder);}catch(_){continue;}
      if(!Array.isArray(old)||typeof old[3]!=='string'||!/^tml_[a-zA-Z0-9_-]{1,124}$/.test(old[3])||
          one(g.qijuHistory,'taskId',q.taskId)!==q||all.filter(c=>c?.id===q.taskId).length!==1)continue;
      var entry=records.find(r=>r.c.id===q.taskId),c=entry?.c,a=entry?.actor,refs=c?.sourceRefs;
      var answer=c&&a&&faceAnswer(g,c,a);
      if(!c||!a||!text(a.id)||!text(a.name)||a.id!==c.actorId||entry.name!==a.name||a.id===s.a.id||
          a.isPlayer||a.alive===false||a.dead||a._fakeDeath||!scoped(a,s.f)||!scoped(c,s.f)||
          W.find('char',a.id).it!==a||W.find('char',a.name).it!==a||!text(c.task)||c.sourceText!==c.task||
          !/^order-\d+-\d+$/.test(c.id)||!whole(c.assignedTurn)||c.assignedTurn>g.turn||
          !whole(c.deadline)||!c.deadline||!faceArchiveDates(g,c)||
          c.sourceType!=='direct-order'||c._source!=='direct-order'||c.schemaVersion!==2||c.responsibility!=='npc'||
          c.sourceId!=='direct:'+c.assignedTurn+':'+a.id+':'+c.task||all.some(x=>x!==c&&x?.sourceId===c.sourceId)||
          !Array.isArray(refs)||refs.length!==1||!obj(refs[0])||refs[0].id!==c.sourceId||
          refs[0].type!=='direct-order'||refs[0].turn!==c.assignedTurn||refs[0].authority!=='player_pin'||
          !['pending','executing','delayed'].includes(c.status)||!['pending','pending_review'].includes(c.verificationStatus)||
          c._terminalSettled||!whole(c.progress)||c.progress>100||
          !answer||[c,answer,refs[0]].some(x=>x.screened||x.audience!=null&&x.audience!=='public')||
          !faceStampMatches(g,c,a,q,old[3]))continue;
      var time=io.deadlineInfo(g,c);
      if(!Number.isFinite(time.left))continue;
      items.push({name:a.name,task:c.task,progress:c.progress,assigned:c.assignedTurn,deadline:time.text,day:c.dueDay,
        status:c.verificationStatus==='pending_review'?'承办自报完成，尚待核验':
          time.overdue?'已逾期，尚未验收':c.status==='delayed'?'承办受阻，尚未验收':'尚未验收'});
    }
    return items.sort((a,b)=>a.day-b.day);
  }
  R.OrderProgress={view:view,land:land,assignedInTurn:assignedInTurn,stamp:stamp,trialOffer:trialOffer,trialView:trialView,trialRetained:trialRetained,ownOpenArchive:ownOpenArchive};
  W.define({name:'orderProgress',field:'commitment_update',
    description:'先看 orderProgress:交办编号。只记问对中明交本人且有原文互证的查办、撰拟自报进展，限期前每回合一次；不宣告办成，不发复命，不替玩家验收。',
    parameters:{type:'object',additionalProperties:false,required:['order','actor','side','degree','reason'],properties:{
      order:{type:'string'},actor:{type:'string'},side:{type:'string'},degree:{type:'string',enum:W.DEGREES.slice()},
      reason:{type:'string',minLength:1,maxLength:120},matter:{type:'string'},again:{type:'string'}}},
    look:function(input){
      var v=view(input.order),why=check(v,input);
      if (why||Object.keys(input).some(function(k){return ['order','actor','side','degree','reason','matter','again'].indexOf(k)<0;}))
        return {stop:{ok:false,reason:why||'只收交办号、承办人、所属、轻重和依据'}};
      return {v:v,keys:[v.key],moves:[{what:v.key,dir:1,text:v.label+'自报进展'}],
        row:{order:input.order,actor:v.a.id,side:v.side,degree:input.degree,reason:input.reason,expected:v.signature}};
    },
    run:function(input,kit,how){
      var l=how.look,v=l.v,r=kit.applyField('commitment_update',l.row,{_landOrderProgress:true});
      if (!r.ok) return {ok:false,reason:r.failed.map(function(x){return x.reason||x.code;}).join('；')};
      return {ok:true,changed:true,text:v.label+'交办自报 '+v.old+'% → '+v.c.progress+'%，未验收',
        entry:{order:l.row.order,actor:v.a.id,side:v.side,before:v.old,after:v.c.progress,verified:false,reason:l.row.reason}};
    }});
})(typeof window!=='undefined'?window:globalThis);
