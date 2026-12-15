(function(global){
  'use strict';
  var TM=global.TM,R=TM.Referee,W=R.Writes;
  var FIELDS=['classId','side','demand','reason','matter','again'];
  function fail(error){return {error:error};}
  function clean(s){return typeof s==='string'&&s&&s===s.trim()&&!(s in Object.prototype);}
  function record(x){return !!x&&typeof x==='object'&&!Array.isArray(x);}
  function json(x){return JSON.stringify(x);}
  function entries(c){return c._agenda ? c._agenda.items : [];}
  function slot(c){return entries(c).find(function(v){return v.id==='ai:demand';});}
  function rest(c){return entries(c).filter(function(v){return v.id!=='ai:demand';});}
  function classTarget(id){
    var G=global.GM,c=clean(id)&&W.find('class',id).it;
    if (!c||c.id!==id||!clean(c.name)||G.classes.filter(function(x){return x&&x.name===c.name;}).length!==1) return fail('只认在册唯一阶层编号，不猜同名');
    var idx=G._indices&&G._indices.classByName;
    if (idx && (typeof idx.get!=='function'||typeof idx.has!=='function'||idx.get(c.name)!==c)) return fail('阶层索引与实账不一致');
    var local=W.localLedgerOwner(), owner=c.factionId||c.faction||c.factionName;
    var fac=owner?W.find('fac',owner).it:local;
    if (!fac||!clean(fac.id)||W.find('fac',fac.id).it!==fac||W.find('class',id,fac.id).it!==c||
        (c.factionId!=null&&c.factionId!==fac.id)||(c.factionName&&c.factionName!==fac.name)||
        (c.faction&&c.faction!==fac.name&&c.faction!==fac.id)||c.crossFaction) return fail('阶层归属不明，不能向别方借账');
    if (!owner && (!local || (G.playerInfo && G.playerInfo.factionId && G.playerInfo.factionId!==local.id) ||
        G.facs.some(function(f){return f&&f.isPlayer&&f!==local;}))) return fail('本方旧账所属变了，先核实换扮后的归属');
    var scope=G.nativeWorld && G.nativeWorld.scope;
    if (scope && (!Array.isArray(G.nativeWorld.classes)||G.nativeWorld.classes.filter(function(x){return x&&x.id===id;}).length!==1||
        G.nativeWorld.classes.indexOf(c)<0||scope.factionId!==fac.id||!Array.isArray(scope.classIds)||scope.classIds.indexOf(id)<0)) return fail('该方没有可写的本地阶层账');
    return {c:c,fac:fac};
  }
  function view(id){
    var t=classTarget(id);
    if (t.error) return t;
    var G=global.GM,c=t.c,fac=t.fac;
    if (c._agenda!=null&&(!record(c._agenda)||!Array.isArray(c._agenda.items))) return fail('诉求旧账损坏');
    if ((c._seedDemands!=null&&!Array.isArray(c._seedDemands))||!!c._agenda!==!!c._seedDemands) return fail('本位诉求与近账没有互证');
    var ids=new Set(), rows=entries(c);
    if (rows.some(function(row){
      if (!record(row)||!clean(row.id)||ids.has(row.id)||!clean(row.text)) return true;
      ids.add(row.id);
      return (row.id==='ai:demand')!==(row.kind==='ai');
    })) return fail('诉求有重号、坏行或来源冲突');
    if (c._agenda) {
      var seedsNow=c._seedDemands, seedRows=rows.filter(function(x){return x.kind==='seed'||x.id.indexOf('seed:')===0;});
      if (seedsNow.length>4||seedRows.length!==seedsNow.length||seedsNow.some(function(v,i){
        var r=seedRows.find(function(x){return x.id==='seed:'+i;});
        return !clean(v)||!r||r.kind!=='seed'||r.source!=='seed'||r.text!==v.replace(/\s+/g,' ').slice(0,40);
      })) return fail('本位种子与议程内容不符');
    } else {
      if (Array.isArray(c.demands)&&c.demands.some(function(v){return typeof v!=='string';})) return fail('本位诉求数组只收原话');
      var raw=Array.isArray(c.demands)?c.demands.join('·'):c.demands||'';
      if (typeof raw!=='string') return fail('本位诉求格式不明');
      var seeds=raw.split(/[·;；，,、/]/).map(function(t){return t.trim();}).filter(Boolean);
      if (seeds.length>4||seeds.some(function(t){return t.length>40;})) return fail('原诉求超出旧系统种子槽，不截断');
    }
    if (!Number.isSafeInteger(G.turn)||G.turn<0) return fail('回合数无效');
    var s=slot(c),label=fac.name+'〔'+fac.id+'〕'+c.name+'〔'+id+'〕';
    return {key:'classDemand:'+id,c:c,side:fac.id,old:s?s.text:'',label:label,
      text:label+'；列示诉求：'+(c.demands||'无')+'；补充槽：'+(s?s.text:'空'),
      signature:json([G.turn,fac.id,fac.name,id,c.name,c.factionId,c.factionName,c.faction,c._agenda,c._seedDemands,c.demands,c.currentDemand])};
  }
  function allowed(t,row){
    if (t.error) return t.error;
    if (t.side!==row.side) return '须写实际所属方的编号';
    // tickClassAgenda 只留末八条；新增第九条会在下次例行结算挤掉本位诉求。
    if (entries(t.c).length+(slot(t.c)?0:1)>8) return '原议程八槽已满，不挤掉本位或结构性诉求';
    var s=row.demand;
    if (typeof s!=='string'||!s||s.length>60||s!==s.trim().replace(/\s+/g,' ')||/[\r\n\t]/.test(s)) return '补充诉求须是 1 至 60 字、无换行空白的原话';
    if (typeof row.reason!=='string'||!row.reason.trim()||row.reason.length>120) return '必须说明依据，至多 120 字';
    if (s===t.old||entries(t.c).some(function(x){return x.text===s;})||(!t.c._agenda&&String(t.c.demands||'').split(/[·;；，,、/]/).some(function(v){return s===v.trim();}))) return '已有相同诉求，不重复登记';
  }
  function peers(G,c){return json([G.classes.filter(function(x){return x!==c;}),G.partyState,G.parties,G.minxin,G.population&&G.population.byClass]);}
  function land(row){
    var G=global.GM,t=view(row.classId),why=allowed(t,row),sf=TM.SocialFoundation;
    if (why||t.signature!==row.expected) return why||'诉求现值已变';
    if (!sf||typeof sf.setAiDemand!=='function') return '原有阶层诉求落账未装上';
    var c=t.c,guard=peers(G,c),old=JSON.parse(json(c)),next=JSON.parse(json(c)),info={turn:G.turn,source:'referee-demand'};
    // 用原引擎在隔离对象预演，验证正文排序、原本位种子和唯一补充槽；不运行阶层结算。
    if (!sf.setAiDemand({turn:G.turn},next,row.demand,info)) return '旧引擎未承认补充诉求';
    var live=sf.setAiDemand(G,c,row.demand,info),s=slot(c);
    var unrelated=function(cls){var v=Object.assign({},cls);['_agenda','_seedDemands','demands','currentDemand'].forEach(function(k){delete v[k];});return json(v);};
    if (!live||!s||s.kind!=='ai'||s.text!==row.demand||s.sinceTurn!==G.turn||s.urgency!==2||
        json(c)!==json(next)||unrelated(c)!==unrelated(old)||guard!==peers(G,c)||
        (old._agenda&&(json(rest(c))!==json(rest(old))||json(old._seedDemands)!==json(c._seedDemands)))||view(row.classId).c!==c) return '诉求实账、其它槽或旁账不符';
    return true;
  }
  function look(input) {
    var t=view(input.classId),why=allowed(t,input);
    if (why||Object.keys(input).some(function(k){return FIELDS.indexOf(k)<0;})) return {stop:{ok:false,reason:why||'只收一条补充诉求，不收数值与阶层状态'}};
    return {t:t,keys:[t.key],moves:[{what:t.key,dir:1,text:t.label+'补充诉求'}],
      row:{classId:input.classId,side:t.side,demand:input.demand,reason:input.reason,expected:t.signature}};
  }
  function run(input,kit,how){
    var l=how.look,t=l.t,r=kit.applyField('class_changes',l.row,{_landClassDemand:true});
    if (!r.ok) return {ok:false,reason:r.failed.map(function(v){return v.reason||v.code;}).join('；')};
    var after=slot(t.c).text;
    return {ok:true,changed:true,text:t.label+'补充槽：'+(t.old||'空')+' → '+after+'；当前首项：'+t.c.currentDemand,
      entry:{classId:input.classId,side:t.side,before:t.old,after:after,reason:input.reason}};
  }
  // 只确认已有临界警报，不调用整批 applyAlertResponses（会给其余待答警报记漏答）。
  function alertView(id) {
    var t=classTarget(id);
    if (t.error) return t;
    var G=global.GM,m=G.minxin,c=t.c,fac=t.fac,state=c.revoltState,ref='class:'+c.name;
    if (c._dissolvedTurn!=null||c.disposedTurn!=null||c.mergedWith||c.dissolved||/湮灭|解散|dissolved|消亡|解体|merged/.test(String(c.status||'')))
      return fail('已解体或被兼并的阶层不能再答警');
    if (W.localLedgerOwner()!==fac||!Number.isSafeInteger(G.turn)||G.turn<0||
        !record(m)||!Array.isArray(m.alerts)||!record(state)) return fail('所属方没有现成警报或临界阶段');
    var rows=m.alerts.filter(function(v){return v&&(v.id===ref||v.className===c.name);});
    var a=rows[0],log=m.alertResponseLog;
    if (rows.length!==1||!record(a)||a.id!==ref||a.className!==c.name||a.resolved||a.resolvedTurn!=null||
        (a.phase!=='brewing'&&a.phase!=='uprising')||a.phase!==state.phase||a.note!==state.note||
        a.turn!==state.lastTurn||!Number.isSafeInteger(a.turn)||a.turn<0||a.turn>G.turn||a.turn<G.turn-1||
        !clean(a.text)||!clean(a.note)||!TM.ClassEngine||typeof TM.ClassEngine.alertText!=='function'||
        TM.ClassEngine.alertText(c,state.phase,state.note)!==a.text||!Number.isSafeInteger(state.turns)||state.turns<1||
        (a.missedCount!=null&&(!Number.isSafeInteger(a.missedCount)||a.missedCount<0))||
        (a.lastMissedTurn!=null&&(!Number.isSafeInteger(a.lastMissedTurn)||a.lastMissedTurn<0||a.lastMissedTurn>G.turn))||
        [m,a].some(function(v){return (v.factionId!=null&&v.factionId!==fac.id)||
          (v.faction&&v.faction!==fac.id&&v.faction!==fac.name)||(v.factionName&&v.factionName!==fac.name);})||
        (a.classId!=null&&a.classId!==id)) return fail('现存警报和本阶层实况不能互证');
    if (log!==undefined&&(!Array.isArray(log)||log===m.alerts||log.length>120||
        log.some(function(v){return !record(v)||v===a||!Number.isSafeInteger(v.turn)||v.turn<0||v.turn>G.turn;}))) return fail('警报回应近账损坏');
    var prior=(log||[]).filter(function(v){return v.alertId===ref;});
    var label=fac.name+'〔'+fac.id+'〕'+c.name+'〔'+id+'〕';
    return {key:'classAlert:'+id,c:c,side:fac.id,a:a,prior:prior,label:label,
      text:label+'，警报：'+a.text+'，原报第 '+a.turn+' 回合，'+(a.acknowledged?'已答：'+a.responseReason:'未答'),
      signature:json([G.turn,fac.id,fac.name,id,c.name,c.factionId,c.factionName,c.faction,state,a,log])};
  }
  function alertCheck(v,row) {
    if (v.error) return v.error;
    if (row.side!==v.side) return '须写实际所属方的编号';
    var a=v.a;
    if (a.acknowledged||a.responseAction!=null||a.responseReason!=null||a.responseTurn!=null||a.status!=null||
        v.prior.some(function(x){return x.action!=='missed'||x.turn===global.GM.turn;})) return '仅答首笔无回执的临界警报，不改既有答复';
    if (row.action!=='defer'&&row.action!=='partial') return '只能搁置或部分回应；不能凭一条答复销警';
    if (!clean(row.reason)||row.reason.length>120) return '须有 1 至 120 字处置依据';
  }
  function alertLand(row){
    var G=global.GM,v=alertView(row.classId),why=alertCheck(v,row),ce=TM.ClassEngine;
    if (why||v.signature!==row.expected) return why||'警报或当前阶段已改变';
    if (!ce||typeof ce.answerOpenAlert!=='function') return '阶层警报落账未装上';
    var guard=function(){return json([G.turn,G.classes,G.parties,G.partyState,G._classAlertPromptIds,
      G.population&&G.population.byClass,G.evtLog,G.turnChanges,G._turnReport]);};
    var m=G.minxin,index=m.alerts.indexOf(v.a),expected=JSON.parse(json(m)),before=guard();
    var status=row.action==='partial'?'partial':'deferred',id=v.a.id;
    Object.assign(expected.alerts[index],{acknowledged:true,responseAction:row.action,responseReason:row.reason,
      responseTurn:G.turn,status:status});
    var entry={turn:G.turn,alertId:id,className:v.c.name,action:row.action,reason:row.reason,status:status,
      source:'referee-alert',classId:row.classId,alertTurn:v.a.turn,alertText:v.a.text,phase:v.a.phase};
    expected.alertResponseLog=(expected.alertResponseLog||[]).concat(entry).slice(-120);
    if (ce.answerOpenAlert(v.a,G,v.c,row.action,row.reason)!==true) return '警报近账未追加';
    if (before!==guard()||json(G.minxin)!==json(expected)||alertView(row.classId).a!==v.a) return '警报回执、原警或旁账不符';
    return true;
  }
  R.ClassAlert={view:alertView,land:alertLand};
  W.define({name:'classAlert',field:'class_alert_responses',
    description:'先看 classAlert:阶层编号。只答本方引擎生成的未答临界警报，说明搁置或部分处置理由。不销警，不动阶层阶段、民心和别条未答次数。',
    parameters:{type:'object',additionalProperties:false,required:['classId','side','action','reason'],properties:{
      classId:{type:'string'},side:{type:'string'},action:{type:'string',enum:['defer','partial']},
      reason:{type:'string',minLength:1,maxLength:120},matter:{type:'string'},again:{type:'string'}}},
    look:function(input){
      var v=alertView(input.classId),why=alertCheck(v,input);
      if (why||Object.keys(input).some(function(k){return ['classId','side','action','reason','matter','again'].indexOf(k)<0;}))
        return {stop:{ok:false,reason:why||'只收阶层、所属、答复和理由'}};
      return {v:v,keys:[v.key],moves:[{what:v.key,dir:1,text:v.label+'回应警报'}],
        row:{classId:input.classId,side:input.side,action:input.action,reason:input.reason,expected:v.signature}};
    },
    run:function(input,kit,how){
      var l=how.look,v=l.v,r=kit.applyField('class_alert_responses',l.row,{_landClassAlert:true});
      if (!r.ok) return {ok:false,reason:r.failed.map(function(x){return x.reason||x.code;}).join('；')};
      return {ok:true,changed:true,text:v.label+'警报'+(l.row.action==='partial'?'部分回应':'暂缓')+'，仍未销警',
        entry:{classId:l.row.classId,side:v.side,alertId:v.a.id,action:l.row.action,reason:l.row.reason}};
    }});

  // 区划灾异与阶层地域分账交叉核验，只报上轮有实损的饥荒。这里不调用过回合的清账或发报。
  function famineView(ref){
    var G=global.GM,pair=clean(ref)&&ref.split('|'),rr=TM.RegionStatus,clock=TM.SimTime;
    if (!pair||pair.length!==2||!clean(pair[1])||!rr||!clock||!R.ProjectProgress||
        !Number.isSafeInteger(G.turn)||G.turn<2) return fail('请给阶层编号和州编号，须有日钟与辖地账');
    var t=classTarget(pair[0]),c=t.c,f=t.fac;
    if (t.error||f!==W.localLedgerOwner()||c._dissolvedTurn!=null||c.disposedTurn!=null||c.mergedWith||c.dissolved||
        /湮灭|解散|dissolved|消亡|解体|merged/.test(String(c.status||''))) return fail('只读本方现存阶层');
    var d=W.find('place',pair[1],f.id).it,owner=d&&W.placeOwnership(d,f);
    var path=owner&&R.ProjectProgress.pathProof(G,d,f,d.name);
    if (!path||d.id!==pair[1]||!clean(d.name)||W.find('place',d.id).it!==d||W.find('place',d.name).it!==d||
        !rr.tracks(G,d)) return fail('须有现辖唯一灾州，不按简称或跨州认灾');
    // 只认该州本名或本省原行政全称。官本如「陕西」对应「陕西布政使司」，不按包含关系模糊配地。
    var parent=G.adminHierarchy.player&&G.adminHierarchy.player.divisions;
    if (!Array.isArray(parent)||!parent.every(record)||!Array.isArray(c.regionalVariants)||
        !c.regionalVariants.every(function(x){return record(x)&&clean(x.region);})) return fail('须有原地域分账');
    var upper=parent.filter(function(x){return Array.isArray(x.children)&&x.children.indexOf(d)>=0;});
    var variants=c.regionalVariants.filter(function(x){
      if (x.region===d.name) return true;
      var same=parent.filter(function(p){return p.name===x.region||p.name===x.region+'布政使司';});
      return upper.length===1&&same.length===1&&same[0]===upper[0];
    });
    var v=variants[0],u=c.unrestLevels;
    if (variants.length!==1||!Number.isFinite(v.satisfaction)||v.satisfaction<0||v.satisfaction>45||
        !record(u)||!Number.isInteger(u.grievance)||u.grievance<=2||u.grievance>100||
        G.classes.some(function(x){return x!==c&&x&&x.unrestLevels===u;})) return fail('须有唯一受压地域分账及独立有效的原怨阈');
    var fxRows=rr.list(d),now,firstDay;
    try{
      now=clock.now(G);firstDay=clock.dayAtTurn(G,G.turn-1);
      if ((G._tmTime&&G._tmTime.turn!==G.turn)||!Number.isSafeInteger(firstDay)) return fail('回合和日钟不合');
    }catch(_){return fail('旧日钟损坏');}
    if (!fxRows.every(record)) return fail('灾州状态册损坏');
    var matches=fxRows.filter(function(x){return x.name==='饥荒';}),fx=matches[0];
    if (matches.length!==1||fx.kind!=='disaster'||fx.source!=='ai'||!clean(fx.id)||
        Object.keys(fx).some(function(k){return !['name','kind','id','desc','startTurn','startDay','expiresTurn','expiresDay','source','econPct','minxinPerTurn'].includes(k);})||
        fxRows.some(function(x){return x!==fx&&x.id===fx.id;})||fx.startTurn!==G.turn-1||fx.expiresTurn!==null||
        !Number.isSafeInteger(now)||!Number.isSafeInteger(fx.startDay)||!Number.isSafeInteger(fx.expiresDay)||
        fx.startDay<firstDay||fx.startDay>=now||fx.expiresDay<=now||!Number.isFinite(fx.econPct)||fx.econPct>=0||fx.econPct< -1||
        !Number.isFinite(fx.minxinPerTurn)||fx.minxinPerTurn>=0||!clean(fx.desc)||fx.desc.length>120)
      return fail('只认上轮本州新记、尚未到期且岁入民心双损的饥荒');
    var status=d._fieldLedger&&d._fieldLedger.status;
    if (!Array.isArray(status)||!status.every(record)||status.filter(function(x){
      return x.turn===fx.startTurn&&x.why==='状态「饥荒」立'&&x.delta===-1;
    }).length!==1) return fail('灾异与本州近账不能互证');
    // 状态号由日期和损幅生成，不是全局 UUID。跨挂载重号或共享近账都不借用该灾证据。
    // 已以全分方挂载验过州名与编号唯一；兼认直属上级全名的原路径，不按尾缀或相似名称去重。
    var full=upper.length===1&&clean(upper[0].name)?upper[0].name+'·'+d.name:null;
    var shared=false;
    R.ProjectProgress.pathProof(G,d,f,d.name,function(n){
      if (n===d) return;
      if (full&&(full===n.name||full===n.id||full===n.code)) full=null;
      var book=n._fieldLedger&&n._fieldLedger.status;
      if (n.statusEffects===fxRows||book===status||(Array.isArray(book)&&book.some(function(line){return status.indexOf(line)>=0;}))||
          (Array.isArray(n.statusEffects)&&n.statusEffects.some(function(other){return other&&other.id===fx.id;}))) shared=true;
    });
    var cases=G.revoltCases&&G.revoltCases.cases,revolts=G.minxin&&G.minxin.revolts;
    if (shared||Object.keys(v).some(function(k){return !['region','satisfaction','distinguishing','factionId','ownerFactionId','faction','factionName','divisionId','districtId'].includes(k);})||
        [v.factionId,v.ownerFactionId].some(function(x){return x!=null&&x!==f.id;})||
        [v.faction,v.factionName].some(function(x){return x!=null&&x!==f.id&&x!==f.name;})||
        [v.divisionId,v.districtId].some(function(x){return x!=null&&x!==d.id;}))
      return fail('灾情有跨地同号或分账所属不能互证');
    // 全国阶层临界值不等于此州已经立案；只挡在办的同地或同阶层事件。
    if ((cases!=null&&(!Array.isArray(cases)||cases.some(function(x){return !x||x.status==='risen'&&(x.divisionId===d.id||x.name===d.name); })))||
        (revolts!=null&&(!Array.isArray(revolts)||revolts.some(function(x){return !x||x.status==='ongoing'&&
          (x.divisionId===d.id||x.region===d.name||x.class===c.name||x.className===c.name||x.classId===c.id); }))))
      return fail('已有对应在办事件，不倒补先兆');
    var rows=G._revoltPrecursors===undefined?[]:G._revoltPrecursors;
    if (!Array.isArray(rows)||G._savedRevoltPrecursors!=null||!rows.every(function(x){
      return record(x)&&clean(x.class)&&typeof x.region==='string'&&clean(x.indicator)&&Number.isSafeInteger(x.turn)&&x.turn>=0&&x.turn<=G.turn;
    })) return fail('旧先兆册有坏账或存读影本未还原');
    var label=f.name+'〔'+f.id+'〕'+d.name+'〔'+d.id+'〕'+c.name+'〔'+c.id+'〕';
    return {c:c,d:d,fx:fx,rows:rows,full:full,label:label,side:f.id,key:'famineSignal:'+ref,old:u.grievance,
      signature:json([G.turn,now,label,owner,path,full,c.regionalVariants,u,fxRows,status,rows]),
      text:label+'；'+v.region+'满意度 '+v.satisfaction+'；上轮饥荒〔'+fx.id+'〕至游戏日 '+fx.expiresDay+
        '，岁入比例 '+fx.econPct+'，民心每轮 '+fx.minxinPerTurn+'；怨阈 '+u.grievance};
  }
  function famineCheck(v,row){
    if (v.error) return v.error;
    if (v.side!==row.side||v.fx.id!==row.effect) return '所属方或灾异编号不合';
    if (!clean(row.reason)||/[\r\n\t]/.test(row.reason)||row.reason.length>60) return '须写一行不超过六十字的灾情依据';
    if (v.rows.some(function(x){return ['famine','饥荒','famine饥荒'].includes(x.indicator)&&
        (x.class===v.c.name||x.class===v.c.id||x.region===v.d.name||x.region===v.d.id||x.region===v.full);}))
      return '该阶层或该州已有饥荒先兆';
  }
  function famineLand(row){
    var G=global.GM,v=famineView(row.ref),why=famineCheck(v,row),ai=TM.Endturn&&TM.Endturn.AI,api=ai&&ai.apply;
    if (why||v.signature!==row.expected) return why||'灾情、辖属或阶层现值已变';
    if (!api||typeof api.appendPrecursor!=='function'||typeof api.applyPrecursorLevel!=='function') return '先兆原落点未装上';
    var pc={class:v.c.name,region:v.d.name,indicator:'famine',severity:'mild',detail:row.reason,couldLeadTo:''};
    var after=json(v.rows.concat([Object.assign({turn:G.turn},pc)])),classes=JSON.parse(json(G.classes));
    classes[G.classes.indexOf(v.c)].unrestLevels.grievance=v.old-2;
    function guard(){return json([G.turn,G.evtLog,G._turnReport,G._activeRevolts,G.revoltCases,G.minxin,G.parties,G.partyState]);}
    var prior=guard(),fx=json([v.d.statusEffects,v.d._fieldLedger]);
    api.appendPrecursor(G,pc);
    api.applyPrecursorLevel(v.c,pc);
    if (json(G._revoltPrecursors)!==after||json(G.classes)!==json(classes)||prior!==guard()||
        fx!==json([v.d.statusEffects,v.d._fieldLedger])||famineView(row.ref).c!==v.c) return '先兆、怨阈或旁账不符';
    return true;
  }
  R.FamineSignal={view:famineView,land:famineLand};
  W.define({name:'famineSignal',field:'revolt_precursor',
    description:'先看 famineSignal:阶层编号|州编号。只据本方受压地域分账及上轮新记且仍在的实损饥荒，首记一笔轻档先兆，原怨阈减二。不立案、不结算。',
    parameters:{type:'object',additionalProperties:false,required:['ref','side','effect','reason'],properties:{
      ref:{type:'string'},side:{type:'string'},effect:{type:'string'},reason:{type:'string',minLength:1,maxLength:60},
      matter:{type:'string'},again:{type:'string'}}},
    look:function(input){
      var v=famineView(input.ref),why=famineCheck(v,input);
      if (why||Object.keys(input).some(function(k){return ['ref','side','effect','reason','matter','again'].indexOf(k)<0;}))
        return {stop:{ok:false,reason:why||'只收阶层与州编号、所属、灾异编号和依据'}};
      return {v:v,keys:[v.key],moves:[{what:v.key,dir:1,text:v.label+'饥荒先兆'}],
        row:{ref:input.ref,side:input.side,effect:input.effect,reason:input.reason,expected:v.signature}};
    },
    run:function(input,kit,how){
      var l=how.look,v=l.v,r=kit.applyField('revolt_precursor',l.row,{_landFamineSignal:true});
      if (!r.ok) return {ok:false,reason:r.failed.map(function(x){return x.reason||x.code;}).join('；')};
      return {ok:true,changed:true,text:v.label+'轻档饥荒先兆，怨阈 '+v.old+' → '+v.c.unrestLevels.grievance,
        entry:{classId:v.c.id,region:v.d.id,side:v.side,effect:l.row.effect,before:v.old,after:v.c.unrestLevels.grievance,reason:l.row.reason}};
    }});
  R.ClassDemand={view:view,land:land,target:classTarget};
  W.define({name:'classDemand',field:'class_changes',
    description:'阶层的补充诉求。先看 classDemand:阶层编号，写明所属方编号。仅增补或替换原系统唯一补充槽，未必排在首位，不动种子与结构性诉求、不替阶层行动，不改满意度、党派或民心。',
    parameters:{type:'object',additionalProperties:false,required:['classId','side','demand','reason'],properties:{
      classId:{type:'string'},side:{type:'string'},demand:{type:'string',minLength:1,maxLength:60},reason:{type:'string',minLength:1,maxLength:120},
      matter:{type:'string'},again:{type:'string'}}},look:look,run:run});
})(typeof window!=='undefined'?window:globalThis);
