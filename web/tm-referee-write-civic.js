// 推演两分·公事。普通批照旧结算，本处一次只交旧写主一条，回执核实实际改变。
(function(global){
  'use strict';
  var TM=global.TM,R=TM.Referee,W=R.Writes;
  function obj(v){return v!=null&&typeof v==='object'&&!Array.isArray(v);}
  function line(s,n){return typeof s==='string'&&s&&s.length<=n&&s===s.trim()&&!/[<>\u0000-\u001f]/.test(s);}
  function list(v){return Array.isArray(v)&&v.every(obj);}
  function only(v,keys){return obj(v)&&Object.keys(v).every(function(k){return keys.includes(k);});}
  function json(v){return JSON.stringify(v);}
  function fail(error){return {error:error};}
  function turn(t){return Number.isSafeInteger(t)&&t>=1;}
  function actor(g){
    var id=g.playerCharacterId,p=id&&W.find('char',id).it;
    if (!p||!line(id,96)||p.id!==id||!line(p.name,80)||W.find('char',p.name).it!==p||p.alive===false||p.dead||p._fakeDeath||
        (g.playerInfo&&((g.playerInfo.characterId&&g.playerInfo.characterId!==id)||
          (g.playerInfo.characterName&&g.playerInfo.characterName!==p.name)))||
        (g.startContext&&g.startContext.currentPlayerCharacterId&&g.startContext.currentPlayerCharacterId!==id)||
        (TM.Player&&TM.Player.getCharacter&&TM.Player.getCharacter(g)!==p)||
        (global._tmFindPlayerCharRaw&&global._tmFindPlayerCharRaw()!==p)) return null;
    return p;
  }
  function register(kind,field,description,options,inspect,plan,apply){
    var flag='_land'+kind,props=Object.assign({ref:{type:'string'},reason:{type:'string',minLength:1,maxLength:80}},options);
    var required=Object.keys(props);
    function view(ref){
      if (!line(ref,130)||!turn(global.GM.turn)) return fail('请核在册编号与回合');
      var v=inspect(global.GM,ref);
      if (!v.error){v.key=kind+':'+ref;v.signature=json([v.key,global.GM.turn,v.proof]);}
      return v;
    }
    function prepare(input,strict){
      if (!only(input,required.concat(strict?['expected']:['matter','again']))||
          !line(input.reason,80)||!required.every(function(k){return Object.prototype.hasOwnProperty.call(input,k);}))
        return fail('须写原号、必要参数和一行八十字以内的依据');
      var v=view(input.ref);
      if (v.error) return v;
      if (strict&&input.expected!==v.signature) return fail('依据、原值或归属已变');
      var target=plan(v,input);
      if (target.error) return target;
      var row={expected:v.signature};
      required.forEach(function(k){row[k]=input[k];});
      return {v:v,row:row,target:target};
    }
    R.Civic[kind]={view:view,land:function(row,original){
      var p=prepare(row,true);
      return p.error||apply(global.GM,p.v,p.target,p.row,original);
    }};
    W.define({name:kind,field:field,description:description,
      parameters:{type:'object',additionalProperties:false,required:required,
        properties:Object.assign({},props,{matter:{type:'string'},again:{type:'string'}})},
      look:function(input){
        var p=prepare(input,false);
        if (p.error) return {stop:{ok:false,reason:p.error}};
        p.keys=[p.v.key];p.moves=[{what:p.v.key,dir:p.target.dir||1,text:p.target.text}];return p;
      },
      run:function(input,kit,how){
        var p=how.look,flags={};flags[flag]=true;
        var result=kit.applyField(field,p.row,flags);
        if (!result.ok) return {ok:false,reason:result.failed.map(function(x){return x.reason||x.code;}).join('；')};
        return {ok:true,changed:true,text:p.target.text,
          entry:{ref:p.row.ref,before:p.v.before,after:p.target.after,reason:p.row.reason}};
      }});
  }
  R.Civic=Object.create(null);
  R.Civic.register=register;
  R.Civic.canReport=canReport;
  R.Civic.sovereign=quotaPerson;

  // 问天的已确认叙事规则。只承认本轮未遵守，不能借此标成功、写世界变量或清除别条。
  function ruleView(g,id){
    var me=actor(g),rows=g._playerDirectives,history=g._wentianHistory,report=g._turnReport===undefined?[]:g._turnReport;
    if (!me||!list(rows)||!list(history)||!list(report)||g._savedWentianHistory!=null||g._savedPlayerDirectives!=null)
      return fail('须有已还原的问天正册、原议与当期报告');
    var hits=rows.filter(function(x){return x.id===id;}),d=hits[0];
    if (hits.length!==1||!only(d,['id','type','turn','category','content','_wentianActorId',
        'structured','interpretation','plan','_lastCheckTurn','_lastStatus','_lastReason','_lastEvidence',
        '_ignoredCount','_partialCount','_followedCount'])||d._wentianActorId!==me.id||d.type!=='rule'||
        d.category!=='narrative'||!turn(d.turn)||d.turn>g.turn||!/^dir_\d+_[a-z0-9]{5}$/.test(id)||
        id.split('_')[1]!==String(d.turn)||!line(d.content,240)||
        rows.some(function(x){return x!==d&&x.content===d.content;})||
        ['_ignoredCount','_partialCount','_followedCount'].some(function(k){
          return d[k]!=null&&(!Number.isSafeInteger(d[k])||d[k]<0||d[k]>=Number.MAX_SAFE_INTEGER);
        })) return fail('只认当前扮演者亲自确认且唯一的问天叙事规则');
    if ((d._lastStatus!=null&&!['pending','unchecked','ignored','partial','followed'].includes(d._lastStatus))||
        (d._lastCheckTurn!=null&&(!turn(d._lastCheckTurn)||d._lastCheckTurn<d.turn||d._lastCheckTurn>g.turn))||
        (d._lastStatus!=null&&d._lastStatus!=='pending'&&d._lastCheckTurn==null)) return fail('旧回报日期或状态异常');
    var src=history.filter(function(h){return h.role==='player'&&h.turn===d.turn&&h.content===d.content;});
    var ack=history.filter(function(h){return h.role==='system'&&h.content==='✅ 已入库 [id='+id+']·下回合推演强制参照·回报执行状况';});
    if (src.length!==1||ack.length!==1||history.indexOf(src[0])>=history.indexOf(ack[0])||
        !only(src[0],['role','turn','content'])||!only(ack[0],['role','content'])||
        history.slice(history.indexOf(src[0])+1,history.indexOf(ack[0])).some(function(h){return h.role==='player';}))
      return fail('缺原问天记录或登记回执');
    var reports=report.filter(function(h){return h.type==='directive_compliance'&&h.id===id&&h.turn===g.turn;});
    var status=d._lastStatus||'pending';
    return {d:d,before:status,reported:reports.length>0||(d._lastCheckTurn===g.turn&&status!=='unchecked'),
      proof:[me.id,d,src,ack,g._turnReport!==undefined,reports],text:'本人问天叙事规则〔'+id+'〕'+d.content+'，上次回报 '+status+'；只可报告本轮未遵守'};
  }
  register('ruleMiss','directive_compliance',
    '先看 ruleMiss:规则编号。仅向当前扮演者确认的问天叙事规则自报本轮未遵守及原因，不代改规则、不作兑现判断。',{},ruleView,
    function(v){return v.reported?fail('该规则本轮已报'):{after:'ignored',text:'问天〔'+v.d.id+'〕本轮自报未遵守'};},
    function(g,v,t,row,original){
      var report={id:v.d.id,status:'ignored',reason:row.reason,evidence:''};
      var next=JSON.parse(json(g._playerDirectives)),idx=g._playerDirectives.indexOf(v.d);
      Object.assign(next[idx],{_lastStatus:'ignored',_lastReason:row.reason,_lastEvidence:'',_lastCheckTurn:g.turn,
        _ignoredCount:(v.d._ignoredCount||0)+1});
      var after=json((g._turnReport||[]).concat([Object.assign({type:'directive_compliance'},report,{turn:g.turn})]));
      var prior=json([g._wentianHistory,g._directivesAppliedThisTurn,g._directivesAppliedTurn]);
      original(g,v.d,report,true);
      return json(g._playerDirectives)===json(next)&&json(g._turnReport)===after&&
        json([g._wentianHistory,g._directivesAppliedThisTurn,g._directivesAppliedTurn])===prior&&ruleView(g,v.d.id).d===v.d||
        '规则、履报或其他指令有差异';
    });

  // 记录已有承诺的受阻自报。每一轮都找正式问对原句和同一条纪事，只认原承办人自己讲的。
  function said(g,a,n){
    var rows=g.jishiRecords.filter(function(r){return r.char===a.name&&r.mode==='formal'&&r.turn===n;});
    var r=rows[0],history=g.wenduiHistory[a.name];
    var witness=json({visibility:'public',turn:n,player:g.playerCharacterId,actor:a.id,side:a.factionId});
    var notes=g._eavesdroppedTopics;
    if (rows.length!==1||!line(a.factionId,96)||!only(r,['char','turn','playerSaid','npcSaid','mode','loyaltyDelta','_publicAudience'])||
        json(r._publicAudience)!==witness||notes!=null&&(!list(notes)||notes.some(function(x){
          return x.turn===n&&x.target===a.name&&x.mode!=='formal';
        }))||
        !line(r.npcSaid,160)||!line(r.playerSaid,160)||!list(history)) return null;
    var replies=history.filter(function(h){return h.role==='npc'&&h.turn===n&&h.content===r.npcSaid;});
    var h=replies[0],q=history[history.indexOf(h)-1];
    if (replies.length!==1||!only(h,['role','content','loyaltyDelta','turn','suggestions','toneEffect','_publicAudience'])||
        json(h._publicAudience)!==witness||
        h.loyaltyDelta!==r.loyaltyDelta||!only(q,['role','content'])||q.role!=='player'||q.content!==r.playerSaid) return null;
    return {record:r,q:q,reply:h};
  }
  function dialogueView(g,id){
    var me=actor(g),f=W.localLedgerOwner(),io=TM.ImperialOrders,clock=TM.TaxPolicy,orders=g._npcCommitments;
    if (!f||!me||!io||!clock||!R.OrderProgress||!obj(orders)||!list(g.jishiRecords)||!obj(g.wenduiHistory)||
        g._savedNpcCommitments!=null||!/^order-\d+-[1-9]\d*$/.test(id)||g.turn<2||
        !turn(g._continuityRevision)||!turn(g._continuityRevision+1)) return fail('原交办、问对或纪事账不全');
    var all=[];
    if (Object.keys(orders).some(function(k){
      if (!list(orders[k])) return true;
      orders[k].forEach(function(c){all.push(c);});
    })) return fail('原交办册有坏账');
    var rows=io.all(g).filter(function(x){return x.c.id===id;}),entry=rows[0],a=entry&&entry.actor,c=entry&&entry.c;
    if (rows.length!==1||all.filter(function(x){return x.id===id;}).length!==1||!a||a===me||a.isPlayer||
        a.dead||a.alive===false||a._fakeDeath||a.crossFaction||!line(a.id,96)||!line(a.name,60)||
        a.name!==entry.name||a.id!==c.actorId||W.find('char',a.name).it!==a||W.find('char',a.id,f.id).it!==a||
        [me,a].some(function(person){
          return person.crossFaction||person.factionId&&person.factionId!==f.id||person.factionName&&person.factionName!==f.name||
            person.faction&&person.faction!==f.id&&person.faction!==f.name;
        })||W.find('char',me.id,f.id).it!==me||
        [g.playerInfo,global.P&&global.P.playerInfo].some(function(p){return p&&(a.id===p.characterId||a.name===p.characterName);})||
        (g._indices&&[g._indices.charById,g._indices.charByName].some(function(m,i){
          return m&&(typeof m.get!=='function'||m.get(i?a.name:a.id)!==a);
        }))) return fail('承办人不在本方、同名、已换扮或旧索引不符');
    var when=g.turn-1,source=when+'-'+a.name+'-formal',key='dialogue:'+source;
    var refs=[{type:'问对',id:key,turn:when,authority:'player_pin'},
      {type:'dialogueCommitment',id:source,authority:'court_report',turn:when,role:'commitment_source'}];
    if (!only(c,['id','actorId','task','sourceText','sourceId','sourceType','assignedTurn','assignedDay','deadline','category',
        'willingness','status','progress','attempts','feedback','responsibility','_source','schemaVersion','verificationStatus',
        'reportState','dueDay','sourceRefs','basisRefs','_sc1qSourceConvId','_sc1qSource','_sc1qTarget','_sc1qPlayerEmphasis'])||
        c.sourceId!==key||c.sourceType!=='问对'||c._source!=='问对'||c._sc1qSourceConvId!==source||c._sc1qSource!=='问对'||
        c.assignedTurn!==when||id.split('-')[1]!==String(when)||json(c.sourceRefs)!==json(refs)||json(c.basisRefs)!==json(refs)||
        !line(c.task,30)||c.task!==c.sourceText||!/^(查办|核查|撰拟)[\u3400-\u9fff]+$/.test(c.task)||
        c.category!==(c.task.startsWith('撰拟')?'write':'query')||c.status!=='pending'||c.progress!==0||c.feedback!==''||
        c.attempts!==0||c.schemaVersion!==2||c.verificationStatus!=='pending'||c.responsibility!=='npc'||c.reportState!=='not_due'||
        all.some(function(x){return x!==c&&(x.sourceId===key||x._sc1qSourceConvId===source||
          (x.actorId===a.id&&x.task===c.task)||Array.isArray(x.sourceRefs)&&x.sourceRefs.some(function(ref){return ref&&ref.id===source;}));})||
        g._imperialReports!=null&&(!list(g._imperialReports)||g._imperialReports.some(function(r){return r.taskId===id;})))
      return fail('只记上轮正式问对唯一待办的查办或撰拟，不接已有进展、复命或结案');
    var first=said(g,a,when),current=said(g,a,g.turn);
    var before=first&&first.record.npcSaid,now=current&&current.record.npcSaid;
    if (!first||!current||!turn(c.deadline)||c.deadline<2||c.deadline>9||
        before!=='臣愿于'+c.deadline+'回合内'+c.task+'并复命。'||!now.startsWith(c.task+'受阻，')||!now.endsWith('。')||
        g.jishiRecords.indexOf(first.record)>=g.jishiRecords.indexOf(current.record)||
        g.wenduiHistory[a.name].indexOf(first.reply)>=g.wenduiHistory[a.name].indexOf(current.reply))
      return fail('须有本人的原期限和本轮同题受阻原话');
    var reason=now.slice(c.task.length+3,-1),today=clock.now(g),unit=clock.turnDays(g),due=io.deadlineInfo(g,c);
    if (!line(reason,80)||/[。！？；]/.test(reason)||!turn(unit)||!Number.isFinite(today)||!Number.isFinite(c.assignedDay)||
        !R.OrderProgress.assignedInTurn(g,c,unit,today)||c.dueDay!==c.assignedDay+c.deadline*unit||
        c.dueDay<=today||due.due||due.left!==c.dueDay-today||io.verified(g,c).ok||
        (typeof global.getCurrentGameDay==='function'&&global.getCurrentGameDay()!==today)||
        !io.context(g,a.name).split('\n').some(function(s){return s.startsWith('['+id+'] ');}))
      return fail('承诺已到期、已有凭据或日钟与原话不符');
    return {before:c.status,c:c,a:a,source:source,side:f.id,reason:reason,proof:[me.id,f.id,a.id,today,unit,c,first,current],
      text:f.name+'〔'+f.id+'〕'+a.name+'〔'+a.id+'〕问对承诺〔'+id+'〕'+before+' 本轮自述：'+now+' '+due.text+'，未验'};
  }
  register('dialogueDelay','dialogue_commitment_feedback',
    '先看 dialogueDelay:交办编号。只照本人本轮正式问对自述报前一轮承诺受阻。reason 照抄「受阻，」到句号之间原话。不改期限或进度、不出复命。',
    {actor:{type:'string'},side:{type:'string'}},dialogueView,
    function(v,row){
      return v.a.id!==row.actor||v.side!==row.side||row.reason!==v.reason?fail('承办编号、本方或受阻理由与原话不同'):
        {after:'delayed',text:v.a.name+'问对承诺「'+v.c.task+'」：待办 → 自述受阻，未验'};
    },function(g,v,t){
      var c=v.c,io=TM.ImperialOrders,key={npc:v.a.name,source_conv_id:v.source,task:c.task,category:c.category,status:'delayed'};
      var expected=JSON.parse(json(g._npcCommitments)),next=expected[v.a.name].find(function(x){return x.id===c.id;});
      Object.assign(next,{_updateTurn:g.turn,_updateKeys:[json(key)],lastUpdateTurn:g.turn,status:'delayed'});
      function guard(){return json([g._imperialReports,g.letters,g.memorials,g._turnReport,g.wenduiHistory,g.jishiRecords,v.a._memory]);}
      var other=guard(),rev=g._continuityRevision;
      io.fromDialogue(g,[],[key]);
      return json(g._npcCommitments)===json(expected)&&g._continuityRevision===rev+1&&other===guard()&&
        io.context(g,v.a.name).includes('['+c.id+'] '+c.task+'；逾期或受阻')||'交办回读、期限或旁账不符';
    });

  // 科举现额不是地方解额。只听本方本轮在任首领已经明颁、起居注和送达册都能复核的原数、新数。
  function validQuota(v){return Number.isSafeInteger(v)&&v>=50&&v<=1500;}
  function quotaPerson(g){
    var me=actor(g),f=W.localLedgerOwner(),info=g.playerInfo;
    if (!f||!me||!me.isPlayer||!obj(info)||!TM.Player||!TM.Player.getOriginalPlayerId||
        TM.Player.getOriginalPlayerId(g)!==me.id||info.leaderIsPlayer!==true||info.characterId!==me.id||
        info.playerRole!=='君主'||info.factionId!==f.id||me.factionId!==f.id||me.crossFaction||
        f.leader!==me.name||f.leaderId!==me.id||f.leaderCharacterId&&f.leaderCharacterId!==me.id||
        [me.faction,me.factionName].some(function(x){return x&&x!==f.id&&x!==f.name;})||
        [info,global.P.playerInfo].some(function(p){
          return !p||p.factionLeader!==me.name||p.characterName!==me.name||p.characterId&&p.characterId!==me.id||
            p.leaderIsPlayer!==true||p.playerRole!=='君主';
        })) return null;
    return {actor:me.id,side:f.id};
  }
  function quotaOrigin(g,e){
    var m=/^诏准下科取士名额由([1-9]\d{1,3})人调至([1-9]\d{1,3})人。$/.exec(e.text);
    if (e.status!=='promulgated'||e.turn!==g.turn||!m||m[0]!==e.text) return null;
    var k=global.P&&global.P.keju,from=Number(m[1]),to=Number(m[2]);
    if (!obj(k)||k.enabled!==true||k.currentExam!=null||k.currentEnke!=null||k.quotaPerExam!==from||
        !validQuota(from)||!validQuota(to)||from===to||g._savedKeju!=null||
        k._quotaBaseline!=null&&!(Number.isFinite(k._quotaBaseline)&&k._quotaBaseline>=50&&k._quotaBaseline<=1500)||
        !canReport(k,'_lastQuotaRuling',g.turn)) return null;
    var p=quotaPerson(g);
    return p&&{actor:p.actor,side:p.side,ref:e.id,from:from,to:to};
  }
  // Public here means this exact original central disposition, not merely
  // an equal text. Unknown metadata can signal a restricted copy and is not
  // silently ignored in the live or historical projection.
  var quotaEdictFields=['id','buildingOrderRefs','buildingBindingText','turn','time','text','status',
    'source','style','styleLabel','polishVersion','_chainEffects','_examPlacesOrigin'];
  var quotaInkFields=['turn','time','category','content','_edictRef'];
  var quotaBookFields=['id','content','category','turn','status','assignee','feedback','progressPercent',
    'lastSubmittedTurn','_crossFactionChecked','_deliveryChecked','_deliveryStatus','_refereeDocketOrigin'];
  var quotaOutcomeFields=['turn','edictId','category','status','reportedStatus','assignee','content','feedback','progressPercent',
    'coverage','source','issuer','side','_refereeReceipt','effects'];
  var quotaEffectFields=['ref','status','label','scope','before','after'];
  function quotaOriginalPaper(e,q,id,when,historical=false){
    return only(e,quotaEdictFields)&&only(q,quotaInkFields)&&e.id===id&&q._edictRef===id&&
      /^edict-\d+-\d+-[1-9]\d*$/.test(id)&&id.split('-')[1]===String(when)&&
      e.turn===when&&(e.status==='promulgated'||historical&&e.status==='draft')&&e.source==='polish'&&line(e.time,80)&&turn(e.polishVersion)&&
      id.split('-')[3]===String(e.polishVersion)&&['典雅','简洁','华丽','白话'].includes(e.styleLabel)&&
      json(e._chainEffects)==='[]'&&json(e.buildingOrderRefs)==='[]'&&e.buildingBindingText===''&&
      q.turn===when&&q.time===e.time&&q.category==='诏令'&&
      q.content==='【诏书·颁行天下·第'+e.polishVersion+'次润色·'+e.styleLabel+'】\n'+e.text;
  }
  function quotaNoCourier(g,id){
    return (g.letters==null||list(g.letters))&&!(g.letters||[]).some(l=>l&&l._edictId===id);
  }
  function quotaLocalBook(t,central){
    return t._crossFactionChecked===true&&t._deliveryChecked===true&&t._deliveryStatus==='local'||
      central&&['_crossFactionChecked','_deliveryChecked','_deliveryStatus'].every(k=>!Object.hasOwn(t,k));
  }
  function quotaView(g,id,central,unregistered){
    if (!list(g.edicts)||!list(g.qijuHistory)||(!list(g._edictTracker)&&!(unregistered&&g._edictTracker==null))||!/^edict-\d+-\d+-[1-9]\d*$/.test(id))
      return fail('须备颁行原诏、起居注和送达册');
    var rows=g.edicts.filter(x=>x?.id===id),e=rows[0],q=g.qijuHistory.filter(x=>x?._edictRef===id);
    if (rows.length!==1||q.length!==1||!quotaOriginalPaper(e,q[0],id,g.turn)||
        g.edicts.some(x=>x&&x!==e&&x.turn===g.turn&&(x.status==='promulgated'||x.polishVersion===e.polishVersion)))
      return fail('须有本轮唯一、未附带其他执行事项且同号起居注可核的原诏');
    var p=quotaOrigin(g,e);
    if (!p||json(e._examPlacesOrigin)!==json(p)) return fail('非原颁行者、名额已改、已报或考试未完');
    var t=(g._edictTracker||[]).filter(x=>x&&(x.id===id||x.turn===g.turn&&x.category==='诏书'));
    if (central&&!quotaNoCourier(g,id))
      return fail('与此外发函相连，未当作中枢名额办理');
    if (unregistered&&!t.length) return {id:id,e:e,q:q[0],p:p};
    if (t.length!==1||!only(t[0],quotaBookFields)||
        Object.hasOwn(t[0],'_refereeDocketOrigin')&&(!central||!TM.EdictOutcomes?.isRefereeDocketOriginal?.(t[0]))||
        t[0].id!==id||t[0].content!==e.text||t[0].category!=='诏书'||t[0].turn!==g.turn||t[0].status!=='pending'||
        t[0].assignee!==''||t[0].feedback!==''||t[0].progressPercent!==0||t[0].lastSubmittedTurn!==g.turn||
        !quotaLocalBook(t[0],central))
      return fail('起居注、送达册与原文不符或已有处置');
    return {before:p.from,p:p,e:e,q:q[0],t:t[0],proof:[e,q,t,global.P.keju._quotaBaseline,global.P.keju._lastQuotaRuling],
      text:'本方〔'+p.side+'〕取士原额 '+p.from+'，本轮颁行〔'+id+'〕'+e.text+' 尚未开科'};
  }
  register('examPlaces','keju_quota_change',
    '先看 examPlaces:本轮颁行诏号。只照本方原诏的两个数调整每科取士名额；不替改地方解额、开科或录取。',
    {side:{type:'string'}},quotaView,function(v,row){
      if (v.p.side!==row.side) return fail('只能按本方原诏执行');
      return {after:v.p.to,dir:v.p.to>v.before?1:-1,text:'每科名额 '+v.before+' → '+v.p.to+'，未开科'};
    },function(g,v,t,row){
      return applyQuota(g,t.after,row.reason);
    });
  function applyQuota(g,after,reason){
    var api=TM.Endturn.AI.apply,k=global.P.keju,next=JSON.parse(json(k));
    next.quotaPerExam=after;next._lastQuotaRuling=g.turn;
    function guard(){return json([g.edicts,g.qijuHistory,g._edictTracker,g._turnReport,g.guoku,g.letters,g._kejuPendingAssignment]);}
    var prior=guard();
    api.landExamPlaces({keju_quota_change:{value:after,reason:reason}},true);
    return global.P.keju===k&&json(k)===json(next)&&prior===guard()||'原诏、名额或旁账与应落结果不同';
  }
  R.Civic.examPlaces.origin=quotaOrigin;
  R.Civic.examPlaces.configuredPaper=function(g,id){
    var v=quotaView(g,id,true,true);
    return v.error?null:Object.freeze({before:v.p.from,after:v.p.to});
  };
  R.Civic.examPlaces.dayOffer=function(g){
    var current=(Array.isArray(g.edicts)?g.edicts:[]).filter(e=>e?.status==='promulgated'&&e.turn===g.turn);
    if(current.length!==1)return null;
    var v=quotaView(g,current[0].id,true,true);
    return v.error?null:Object.freeze({edict:current[0].id,quota:true,before:v.p.from,after:v.p.to,
      proof:json([v.e,v.q,global.P.keju])});
  };
  R.Civic.examPlaces.registerTrial=function(ctx){
    var live=R.Turn.current(ctx),g=live.g;
    if((!live.offline&&!live.configured)||!live.ruler||typeof TM.EdictOutcomes?.collect!=='function')return false;
    var rows=(g.edicts||[]).filter(function(e){return e&&e.turn===g.turn&&e.status==='promulgated';});
    if(rows.length!==1)return false;
    var v=quotaView(g,rows[0].id,true,true);
    if(v.error||v.t)return false; // already tracked is not a fresh publication
    var created=TM.EdictOutcomes.collect(g,{decree:v.e.text},g.turn);
    if(created.length!==1||created[0].id!==v.id||quotaView(g,v.id,true).error)
      throw Error('仅可登记同号中央原诏，未能对照本期收件');
    return true;
  };

  // 推3 本期真人原令直接改中枢制度册。原诏明确只有数额，无须假称地方或承办人收到信。
  function trialQuotaView(g,id){
    if (typeof TM.AIChange?.WriteGuards?.runAtomicMutation!=='function'||typeof TM.Endturn?.AI?.apply?.landExamPlaces!=='function'||
        typeof TM.EdictOutcomes?.recordExamPlaces!=='function')return fail('本位原制度写主未装上');
    var v=quotaView(g,id,true);
    return v.error?v:{id:id,proof:json(v.proof),text:v.text};
  }
  function trialQuotaFact(p){
    return '每科取士名额 '+p.before+' → '+p.after+'，尚未开科。';
  }
  function quotaBookProof(g,p,historical=false){
    if(!p||!list(g.edicts)||!list(g.qijuHistory)||!list(g._edictTracker)||!quotaNoCourier(g,p.id)||
       typeof p.matter!=='string'||!p.matter.startsWith('p/'+p.turn+'/order/')||!/^r[1-9]\d{0,9}$/.test(p.receipt))return false;
    function one(rows,key){var all=rows.filter(v=>v&&v[key]===p.id);return all.length===1?all[0]:null;}
    var t=one(g._edictTracker,'id'),e=one(g.edicts,'id'),q=one(g.qijuHistory,'_edictRef');
    if (!quotaOriginalPaper(e,q,p.id,p.turn,historical)||!only(t,quotaBookFields.concat('outcomes'))||!quotaLocalBook(t,true)||
        json(e)!==p.original||json(q)!==p.ink||t.status!=='completed'||t.progressPercent!==100||
        t.category!=='诏书'||t.turn!==p.turn||t.lastSubmittedTurn!==p.turn||t.content!==e.text) return false;
    var r=t.outcomes&&t.outcomes[0],fx=r&&r.effects&&r.effects[0],proof=r?._refereeReceipt;
    return only(r,quotaOutcomeFields)&&only(fx,quotaEffectFields)&&only(proof,['matter','number','independent','nativeDay','nativeLesson','judgeOverride'])&&
      (!Object.hasOwn(proof,'judgeOverride')||p.nativeDay===proof.nativeDay&&Number.isSafeInteger(p.nativeDay)&&
        !Object.hasOwn(proof,'independent')&&!Object.hasOwn(proof,'nativeLesson'))&&
      (p.nativeDay===undefined?!Object.hasOwn(proof,'nativeDay')&&!Object.hasOwn(proof,'nativeLesson'):proof.nativeDay===p.nativeDay)&&
      proof.matter===p.matter&&proof.number===p.receipt&&t.assignee===''&&t.feedback===trialQuotaFact(p)&&list(t.outcomes)&&t.outcomes.length===1&&
      r.turn===p.turn&&r.edictId===p.id&&r.source==='exam-places-ledger'&&r.coverage==='reported'&&r.status==='completed'&&
      r.reportedStatus==='completed'&&r.category==='诏书'&&r.assignee===''&&r.content===e.text&&r.progressPercent===100&&
      r.feedback===trialQuotaFact(p)&&r.issuer===p.actor&&r.side===p.side&&
      list(r.effects)&&r.effects.length===1&&fx.ref===p.id+':exam-places'&&fx.status==='applied'&&fx.label==='每科取士名额'&&
      fx.scope==='next-exam-quota'&&fx.before===p.before&&fx.after===p.after;
  }
  function quotaReceiptRetained(g,p){
    var k=global.P&&global.P.keju,who=quotaPerson(g);
    return !!p&&!!who&&who.actor===p.actor&&who.side===p.side&&
      !!k&&k.quotaPerExam===p.after&&k._lastQuotaRuling===p.turn&&(g.turn===p.turn||g.turn===p.turn+1)&&
      (!g._savedKeju||g._savedKeju.quotaPerExam===p.after&&g._savedKeju._lastQuotaRuling===p.turn)&&quotaBookProof(g,p);
  }
  R.Civic.examPlaces.dayRetained=function(g,p,canonical){
    return !!p&&Number.isSafeInteger(p.nativeDay)&&p.nativeDay>0&&p.keju===json(global.P.keju)&&quotaReceiptRetained(g,p)&&
      (canonical===undefined||canonical._campaignId===g._campaignId&&canonical._timelineId===g._timelineId&&
      canonical.turn===g.turn&&canonical.playerCharacterId===p.actor&&
      json(canonical._savedKeju)===p.keju&&quotaBookProof(canonical,p));
  };
  // Identity only: a completed native day decree is not an instruction
  // for the ordinary collector again, even if public exhibition changes.
  R.Civic.examPlaces.retiredDayPaper=function(g,e){
    var o=e?._examPlacesOrigin,id=e?.id;
    if(!o||!id||o.ref!==id||e.source!=='polish'||!validQuota(o.from)||!validQuota(o.to)||o.from===o.to||
       e.text!=='诏准下科取士名额由'+o.from+'人调至'+o.to+'人。')return false;
    var tracks=(Array.isArray(g._edictTracker)?g._edictTracker:[]).filter(t=>t?.id===id),t=tracks[0],
      r=t?.outcomes?.[0],receipt=r?._refereeReceipt,fx=r?.effects?.[0];
    return tracks.length===1&&t.status==='completed'&&t.turn===e.turn&&t.content===e.text&&
      Array.isArray(t.outcomes)&&t.outcomes.length===1&&r.source==='exam-places-ledger'&&r.status==='completed'&&r.edictId===id&&
      r.turn===e.turn&&r.issuer===o.actor&&r.side===o.side&&fx?.ref===id+':exam-places'&&
      fx.status==='applied'&&fx.before===o.from&&fx.after===o.to&&
      Number.isSafeInteger(receipt?.nativeDay)&&receipt.nativeDay>0&&/^r[1-9]\d{0,9}$/.test(receipt.number)&&
      receipt.matter==='p/'+e.turn+'/order/'+encodeURIComponent('edictTracker:'+id);
  };
  // Shared proof for previous native quota facts. Read the real statute,
  // published ink, exact accounting effect and its separate audit signature;
  // neither today's quota nor a study note can prove a previous settlement.
  function nativeQuotaArchive(g,ref){
    if(!ref||!list(g?.edicts)||!list(g.qijuHistory)||!list(g._edictTracker)||
       ref.campaign!==g._campaignId||!ref.campaign||typeof ref.timeline!=='string'||!ref.timeline||
       !Number.isSafeInteger(g.clock?.inferenceSeq)||!Number.isSafeInteger(g.clock?.lastInferenceDay)||
       !Number.isSafeInteger(ref.turn)||ref.turn<1||ref.turn>g.turn||
       !Number.isSafeInteger(ref.sequence)||ref.sequence<1||ref.sequence>g.clock?.inferenceSeq||
       !Number.isSafeInteger(ref.fromDay)||ref.fromDay<0||!Number.isSafeInteger(ref.day)||
       ref.day<=ref.fromDay||ref.day>g.clock?.lastInferenceDay||!/^r[1-9]\d{0,9}$/.test(ref.receipt))return null;
    const {turn,matter,receipt}=ref,prefix='p/'+turn+'/order/'+encodeURIComponent('edictTracker:');
    if(typeof matter!=='string'||!matter.startsWith(prefix))return null;
    let id;
    try{id=decodeURIComponent(matter.slice(prefix.length));}catch(_){return null;}
    const e=g.edicts.find(x=>x?.id===id),ink=g.qijuHistory.find(x=>x?._edictRef===id),o=e?._examPlacesOrigin;
    if(matter!==prefix+encodeURIComponent(id)||!quotaOriginalPaper(e,ink,id,turn,true)||
       !only(o,['actor','side','ref','from','to'])||o.ref!==id||!o.actor||!o.side||
       !validQuota(o.from)||!validQuota(o.to)||o.from===o.to||
       e.text!=='诏准下科取士名额由'+o.from+'人调至'+o.to+'人。')return null;
    const p={id,turn,actor:o.actor,side:o.side,before:o.from,after:o.to,original:json(e),ink:json(ink),
      matter,receipt,nativeDay:ref.day};
    if(!quotaBookProof(g,p,true))return null;
    const actual=g._edictTracker.find(x=>x?.id===id)?.outcomes?.[0]?._refereeReceipt,audit=actual?.independent;
    const expected={schema:3,timeline:ref.timeline,campaign:ref.campaign,turn,edict:id,matter,receipt,
      before:o.from,after:o.to,fromDay:ref.fromDay,day:ref.day,sequence:ref.sequence};
    return audit&&Object.keys(audit).length===Object.keys(expected).length&&
      Object.keys(expected).every(k=>Object.hasOwn(audit,k)&&audit[k]===expected[k])?
      {id,actor:o.actor,side:o.side,receipt:actual,text:trialQuotaFact(p)}:null;
  }
  R.Civic.examPlaces.nativeAnnalSource=function(g,source,turn){
    if(source?.kind!=='exam-quota'||!R.PublicHistory?.sourceIsUnrestricted(source))return null;
    return nativeQuotaArchive(g,{...source,turn,day:source.toDay});
  };
  R.Civic.examPlaces.nativeAnnalFact=function(g,source,turn){
    return R.Civic.examPlaces.nativeAnnalSource(g,source,turn)?.text??null;
  };
  // A procedure learned at a native closeout uses the original archived
  // assertion, not P.keju today or a similarly worded replacement decree.
  R.Civic.examPlaces.nativeLessonBasis=function(g,method){
    const pract=R.Intake?.nativeQuotaLesson,n=g?.clock?.inferenceSeq,rx=/^r[1-9]\d{0,9}$/;
    if(!pract||!list(g?.edicts)||!list(g.qijuHistory)||!list(g._edictTracker)||
       !Number.isSafeInteger(n)||!Number.isSafeInteger(g.clock?.lastInferenceDay)||
       !method||method.schema!==2||method.route!=='native-day-quota'||method.rule!==pract.rule||
       method.practice!==pract.practice||method.campaign!==g?._campaignId||!method.campaign||
       typeof method.timeline!=='string'||!method.timeline||typeof method.source!=='string'||
       !Number.isSafeInteger(method.turn)||method.turn<1||method.turn>g.turn||
       !Number.isSafeInteger(method.sequence)||method.sequence<1||method.sequence>n||
       !Number.isSafeInteger(method.fromDay)||method.fromDay<0||!Number.isSafeInteger(method.day)||
       method.day<=method.fromDay||method.day>g.clock?.lastInferenceDay||
       !rx.test(method.receipt)||!rx.test(method.recordedBy)||method.receipt===method.recordedBy||
       !R.PublicHistory?.sourceIsUnrestricted(method))return false;
    const {turn,matter}=method,archive=nativeQuotaArchive(g,method);
    if(!archive||archive.id!==method.source||archive.actor!==method.actor||archive.side!==method.side)return false;
    // A learned row cannot attest its own review. Its original receipt
    // separately records approval of this exact procedural practice.
    if(json(archive.receipt?.nativeLesson)!==json({schema:1,practice:method.practice,receipt:method.receipt,
       recordedBy:method.recordedBy,sequence:method.sequence}))return false;
    const noteId='referee-day-closeout:'+method.sequence,bank=list(g._aiMemory)?g._aiMemory:[],
      hits=bank.filter(row=>row?.id===noteId||
        row?._refereeDayCloseout?.campaign===method.campaign&&row._refereeDayCloseout.sequence===method.sequence);
    if(!hits.length)return n-method.sequence>=20;
    const row=hits[0],d=row._refereeDayCloseout,safe=R.PublicHistory.sourceIsUnrestricted;
    return hits.length===1&&row.id===noteId&&row.turn===turn&&safe(row)&&safe(d)&&d.schema===1&&
      d.kind==='exam-quota'&&d.campaign===method.campaign&&d.timeline===method.timeline&&d.sequence===method.sequence&&
      d.fromDay===method.fromDay&&d.toDay===method.day&&d.matter===matter&&d.receipt===method.receipt&&
      d.recordedBy===method.recordedBy&&!Object.hasOwn(d,'receiptOnlyBy')&&Array.isArray(d.checked)&&
      d.checked.length===5&&new Set(d.checked).size===5&&d.checked.every(r=>rx.test(r)&&r!==d.recordedBy&&r!==d.receipt);
  };
  // Prior effects can guide a lesson after a later duly enacted quota. They
  // are not authority to reapply that decree or evidence of the live quota.
  function historicalQuotaFact(g,id,when,matter,receipt){
    if(!list(g.edicts)||!list(g.qijuHistory)||!Number.isSafeInteger(when)||when>=g.turn||
       !/^edict-\d+-\d+-[1-9]\d*$/.test(id)||id.split('-')[1]!==String(when))return null;
    var e=g.edicts.find(x=>x?.id===id),q=g.qijuHistory.find(x=>x?._edictRef===id),o=e?._examPlacesOrigin;
    if(!quotaOriginalPaper(e,q,id,when)||!only(o,['actor','side','ref','from','to'])||o.ref!==id||!o.actor||!o.side||
       !validQuota(o.from)||!validQuota(o.to)||o.from===o.to||
       e.text!=='诏准下科取士名额由'+o.from+'人调至'+o.to+'人。')return null;
    var p={id,turn:when,actor:o.actor,side:o.side,before:o.from,after:o.to,original:json(e),ink:json(q),matter,receipt};
    return quotaBookProof(g,p)?trialQuotaFact(p):null;
  }
  R.Civic.examPlaces.trialView=trialQuotaView;
  R.Civic.examPlaces.trialFact=trialQuotaFact;
  R.Civic.examPlaces.trialRetained=quotaReceiptRetained;
  R.Civic.examPlaces.historicalReceipt=(...args)=>historicalQuotaFact(...args)!==null;
  R.Civic.examPlaces.historicalFact=historicalQuotaFact;
  R.Civic.examPlaces.trialApply=function(ctx,id,proof,matter,receipt){
    var live=R.Turn.current(ctx),g=live.g,guards=TM.AIChange&&TM.AIChange.WriteGuards;
    if (!live.ruler||!guards||typeof guards.runAtomicMutation!=='function'||typeof TM.EdictOutcomes?.recordExamPlaces!=='function')
      return {ok:false,reason:'本位原制度写主未具备'};
    return guards.runAtomicMutation(function(){
      var v=quotaView(g,id,true);
      if (v.error||json(v.proof)!==proof) return {ok:false,reason:v.error||'取士原据或原值已变'};
      var p={id:id,actor:v.p.actor,side:v.p.side,turn:g.turn,before:v.p.from,after:v.p.to,original:json(v.e),ink:json(v.q),matter,receipt};
      var clock=live.configured?.clockWindow;
      if(clock){
        if(live.configured.dayQuota?.edict!==id||!Number.isSafeInteger(clock.toDay)||clock.toDay<1||
           matter!=='p/'+g.turn+'/order/'+encodeURIComponent('edictTracker:'+id))return {ok:false,reason:'取士原案未获本日窗确认'};
        p.nativeDay=clock.toDay;
      }
      var other=json(g._edictTracker.filter(function(x){return x!==v.t;}));
      var changed;
      if (!TM.EdictOutcomes.recordExamPlaces(g,v.t,p,trialQuotaFact(p),ctx,function(){
            changed=applyQuota(g,p.after,'依同号原颁行诏');
            return changed;
          })||json(g._edictTracker.filter(function(x){return x!==v.t;}))!==other||!quotaReceiptRetained(g,p))
        return {ok:false,reason:typeof changed==='string'?changed:'取士原回执不能与制度现额互证'};
      if(clock)p.keju=json(global.P.keju);
      return {ok:true,proof:p};
    });
  };

  // “势”只收方向、轻重和缘由，不收路径、目标值、朝代阶段或整本制度。方向和轻重是裁判的判断。
  var trendOptions={direction:{type:'string',enum:['升','降']},degree:{type:'string',enum:W.DEGREES}};
  function trend(v,row,limit,unit){
    var d=typeof row.degree==='string'&&W.degree(row.degree);
    if (!d||!['升','降'].includes(row.direction)) return fail('方向只写升或降，轻重只写轻、中、重、极');
    var dir=row.direction==='升'?1:-1,delta=dir*Math.min(limit,d)/unit;
    var after=Math.min(100/unit,v.before+delta);
    // 旧法用 || 回落：不能把 0 当默认中值反向推高，也不制造下一次会误读的 0。
    if (!(after>0)||after===v.before) return fail('已到界或将触及旧账零值歧义');
    return {dir:dir,delta:delta,after:after,text:v.label+' '+v.before+' → '+after+'（'+row.direction+'·'+row.degree+'）'};
  }
  // 登记在不同册上，但比较的一律是现局回合，绝不拿制度册上的字段当时钟。
  function canReport(ledger,stamp,gameTurn){
    return turn(gameTurn)&&(!Object.prototype.hasOwnProperty.call(ledger,stamp)||
      turn(ledger[stamp])&&ledger[stamp]<gameTurn);
  }
  function trendGuard(g){
    return json([g.eraStateHistory,g.guoku,g._turnReport,g.minxin&&g.minxin.trueIndex,global.P.eraState]);
  }
  function stabilityView(g,ref){
    var e=g.eraState,da=global.DA&&global.DA.era;
    if (ref!=='socialStability'||!obj(e)||!da||da.get()!==e||e===global.P.eraState||g._savedEraState!=null||
        !Object.prototype.hasOwnProperty.call(e,'socialStability')||!Number.isFinite(e.socialStability)||
        !(e.socialStability>0&&e.socialStability<=1)||da.socialStability()!==e.socialStability||
        !canReport(g,'_refereeStabilityTurn',g.turn)||g.eraStateHistory!=null&&(!list(g.eraStateHistory)||g.eraStateHistory.includes(e))||
        g._listeners&&g._listeners['eraState.socialStability']&&g._listeners['eraState.socialStability'].length)
      return fail('只记全局社会稳定度，须原值与现读一致、本轮未报且无级联');
    var mirror=Object.prototype.hasOwnProperty.call(e,'_socialStability');
    if (mirror&&e._socialStability!==e.socialStability) return fail('稳定度与旧响应式底值不符');
    return {before:e.socialStability,label:'社会稳定度',mirror:mirror,proof:[e,g._refereeStabilityTurn],
      text:'本局社会稳定度 '+e.socialStability+'（0～1），仅许报一步方向和轻重，不改朝代阶段'};
  }
  register('eraStability','era_state_delta',
    '先看 eraStability:socialStability。只记本局社会稳定度一步，升或降；轻、中、重、极分别按 0.02、0.05、0.1、0.1；不改朝代阶段或历史。',
    trendOptions,stabilityView,function(v,row){return trend(v,row,10,100);},function(g,v,t){
      var e=g.eraState,next=JSON.parse(json(e)),prior=trendGuard(g),tax=g.taxPressure;
      next.socialStability=t.after;
      if (v.mirror) next._socialStability=t.after;
      TM.Endturn.AI.apply.landEraDelta({era_state_delta:{socialStability_delta:t.delta}});
      // 旧 JSON / 事务克隆可能只剩平值，无响应式 setter；只对原先互证过的旧底值同步。
      var d=Object.getOwnPropertyDescriptor(e,'socialStability');
      if (v.mirror&&d&&d.writable&&e._socialStability===v.before) e._socialStability=t.after;
      g._refereeStabilityTurn=g.turn;
      return g.eraState===e&&json(e)===json(next)&&g.taxPressure===tax&&prior===trendGuard(g)&&
        global.DA.era.socialStability()===t.after&&g._refereeStabilityTurn===g.turn||'稳定度、原读口或旁账未一致';
    });

  // 全局税压是读口 DA.era.taxPressure 与央地/民心结算用的量，不是税率、税额或地方税负。
  function taxView(g,ref){
    var da=global.DA&&global.DA.era,n=g.taxPressure;
    if (ref!=='taxPressure'||!da||!Object.prototype.hasOwnProperty.call(g,'taxPressure')||
        !Number.isFinite(n)||!(n>0&&n<=100)||da.taxPressure()!==n||!canReport(g,'_refereeTaxPressureTurn',g.turn))
      return fail('只记本局全局税压，须原值、读口一致且本轮未报');
    return {before:n,label:'全局税压',proof:[n,g._refereeTaxPressureTurn],
      text:'本局全局税压 '+n+'（0～100），仅许报一步方向和轻重，不改税率、税票或钱粮'};
  }
  register('taxPressure','global_state_delta',
    '先看 taxPressure:taxPressure。只记全局税压一步，升或降；轻、中、重、极分别按 2、5、10、15；不是开征、减税或收钱。',
    trendOptions,taxView,function(v,row){return trend(v,row,15,1);},function(g,v,t){
      function guard(){return json([trendGuard(g),g.eraState,g.taxPolicy,g.fiscal,g.fiscalPolicy,g.neitang]);}
      var prior=guard();
      TM.Endturn.AI.apply.landGlobalDelta({global_state_delta:{taxPressure_delta:t.delta}});
      g._refereeTaxPressureTurn=g.turn;
      return g.taxPressure===t.after&&global.DA.era.taxPressure()===t.after&&prior===guard()&&
        g._refereeTaxPressureTurn===g.turn||'税压、原读口或旁账未一致';
    });
})(typeof window!=='undefined'?window:globalThis);
