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
    var receipts=[];
    Object.keys(g.wenduiHistory).forEach(function(k){
      var arr=g.wenduiHistory[k];
      if (Array.isArray(arr)) arr.forEach(function(r){if (r&&r.taskId===id) receipts.push([k,r]);});
    });
    var h=receipts[0]&&receipts[0][1];
    if (receipts.length!==1||receipts[0][0]!==a.name||!obj(h)||h.role!=='system'||h.turn!==c.assignedTurn||
        h.content!=='【面谕】命'+a.name+'：'+c.task+'（限'+c.deadline+'回合）'||
        [c,h,refs[0]].some(function(v){return v.secret||v.private||v.hidden||v._hidden||v._secret||v._private||v.confidential||
          v.isSecret||v.isPrivate||v.isHidden||v.public===false||v.visibility&&v.visibility!=='public';}))
      return fail('问对记录不能互证这件面谕');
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
    return {key:'orderProgress:'+id,c:c,a:a,side:f.id,label:label,old:c.progress,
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
  R.OrderProgress={view:view,land:land};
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
