// 推演两分·地方与政务。逐笔认凭，不续跑整轮旧结算。
(function(global){
  'use strict';
  var TM=global.TM,R=TM.Referee,W=R.Writes,register=R.Civic.register;
  function obj(v){return v!=null&&typeof v==='object'&&!Array.isArray(v);}
  function line(s,n){return typeof s==='string'&&s&&s.length<=n&&s===s.trim()&&!/[<>\u0000-\u001f]/.test(s);}
  function list(v){return Array.isArray(v)&&v.every(obj);}
  function only(v,keys){return obj(v)&&Object.keys(v).every(function(k){return keys.includes(k);});}
  function json(v){return JSON.stringify(v);}
  function fail(error){return {error:error};}
  function turn(t){return Number.isSafeInteger(t)&&t>=1;}

  var side={type:'string'}, bounded={side:side,direction:{type:'string',enum:['升','降']},
    degree:{type:'string',enum:W.DEGREES.slice()}};
  function movement(v,row){
    var d=typeof row.degree==='string'&&W.DEGREES.includes(row.degree)&&W.degree(row.degree);
    if (!d||!['升','降'].includes(row.direction)||row.side!==v.f.id)
      return fail('请核所属方编号，并用升降、轻中重极');
    var dir=row.direction==='升'?1:-1;
    var next=Math.max(v.floor,Math.min(v.ceil,v.before+dir*Math.min(d,v.maxStep)));
    var after=Math.round(next*100)/100;
    if ((after-v.before)*dir<=0) return fail('已到界或数值不明');
    return {after:after,dir:dir,text:v.label+' '+v.before+' → '+after};
  }
  function noMerge(g,type,e,field){
    return g._turnReport===undefined||list(g._turnReport)&&!g._turnReport.some(function(r){
      return r.type===type&&r.entity===e.name&&r.field===field&&r.turn===g.turn;
    });
  }
  function merge(g,v,t,row){
    var entity=v.entity,changes={},failed=[],prior=g._turnReport&&g._turnReport.length;
    changes[v.field]=t.after;
    var count=TM.AIChange.Narrative.mergeUpdatesToEntity(entity,changes,v.type,entity.name,row.reason,failed);
    if (count!==1||failed.length||entity[v.field]!==t.after) return false;
    if (prior!==undefined) {
      var a=g._turnReport[prior];
      if (g._turnReport.length!==prior+1||!a||a.type!==v.type||a.entity!==entity.name||a.field!==v.field||
          a.old!==v.before||a.new!==t.after||a.turn!==g.turn) return false;
    }
    entity[v.stamp]=g.turn;
    return entity[v.stamp]===g.turn;
  }

  // 只动正式行政叶的原繁荣度；经济与税册仍由本身下一次读取，不在此提前结算。
  function prosperity(g,ref){
    var d=W.find('place',ref).it,f=d&&W.placeOwner(d),own=f&&W.placeOwnership(d,f);
    if (!own||d.id!==ref||!line(d.name,96)||W.find('place',ref,f.id).it!==d||
        !Number.isFinite(d.prosperity)||d.prosperity<5||d.prosperity>95||
        !R.Civic.canReport(d,'_lastProsperityRuling',g.turn)||!noMerge(g,'region_update',d,'prosperity'))
      return fail('须有唯一、现辖且本轮未判的州县繁荣度实账');
    var ledger=d._fieldLedger,ring=ledger&&ledger.prosperity,bad=false;
    if (ledger!==undefined&&!obj(ledger)||ring!==undefined&&(!list(ring)||ring.length>8||ring===g._turnReport||
        ring.some(function(x){return !Number.isSafeInteger(x.turn)||x.turn<0||x.turn>g.turn||!Number.isFinite(x.delta)||typeof x.why!=='string';})))
      return fail('繁荣近账损坏');
    var path=R.ProjectProgress.pathProof(g,d,f,ref,function(x){
      var l=x._fieldLedger;
      if (ledger&&x!==d&&l===ledger||ring&&l&&Object.keys(l).some(function(k){
        return l[k]===ring&&(x!==d||k!=='prosperity');
      })) bad=true;
      if (x!==d&&x.id===ref&&x.prosperity!=null) bad=true;
    });
    if (!path||bad) return fail('区划或近账归属不唯一');
    return {entity:d,f:f,field:'prosperity',type:'region_update',stamp:'_lastProsperityRuling',
      before:d.prosperity,floor:5,ceil:95,maxStep:18,proof:[ref,d.name,d.prosperity,d._lastProsperityRuling,own,path,f.id,f.name,ring],
      text:d.name+'（'+f.name+'，'+f.id+'）繁荣度 '+d.prosperity,label:d.name+'繁荣度'};
  }
  register('regionProsperity','region_updates',
    '先看 regionProsperity:州县编号。仅报所属方编号、繁荣度升降与轻中重极（2/5/10/18，止于5～95）。不动税册。',
    bounded,prosperity,movement,function(g,v,t,row){
      var d=v.entity,why=row.reason.slice(0,60),delta=Math.round((t.after-v.before)*100)/100;
      var ring=(d._fieldLedger&&d._fieldLedger.prosperity||[]).slice(-7);
      if (!merge(g,v,t,row)) return '原州册未记繁荣变动';
      TM.FieldPipes.ledgerPush(d,'prosperity',delta,why,g);
      ring.push({turn:g.turn,delta:delta,why:why});
      return json(d._fieldLedger.prosperity)===json(ring)||'近账与实际变动不符';
    });

  // influence 是既有阶层影响力，不是满意度。桥的既有投影跟一格，不刷新其他阶层的民心或诉求。
  function influence(g,ref){
    var result=R.ClassDemand.target(ref);
    if (result.error) return result;
    var h=result.c,f=result.fac,bridge=TM.ClassMinxinBridge;
    if (!bridge||!line(h.name,80)||W.find('fac',f.name).it!==f||f.dissolved||f.extinct||f.destroyed||f._extinct||
        h.dissolved||h._dissolvedTurn!=null||h.mergedWith||h.extinct||['dissolved','merged','extinct','已解体','已解散','已合并'].includes(h.status)||
        !Number.isFinite(h.influence)||!(h.influence>=1&&h.influence<=100)||h.power!=null||h.classInfluence!=null||
        !R.Civic.canReport(h,'_lastInfluenceRuling',g.turn)||!noMerge(g,'class_update',h,'influence'))
      return fail('只认在册、未解体、影响力单一且本轮未判的阶层');
    var key=bridge._classKeyOf(h),by=g.minxin&&g.minxin.byClass,m=by&&by[key];
    if (!line(key,130)||key in Object.prototype||g.classes.some(function(a){return a!==h&&bridge._classKeyOf(a)===key;})||
        by!==undefined&&(!obj(by)||Object.keys(by).some(function(k){
          return k!==key&&by[k]&&(by[k]===m||by[k].className===h.name);
        }))||m!==undefined&&(!obj(m)||g.classes.includes(m)||m.id!=null&&m.id!==h.id||m.className!==h.name||m.influence!==h.influence||
          m.classId!=null&&m.classId!==h.id||m.factionId!=null&&m.factionId!==f.id))
      return fail('民心分账与阶层原账不唯一或影响力不符');
    return {entity:h,f:f,field:'influence',type:'class_update',stamp:'_lastInfluenceRuling',mirror:m,mirrorKey:key,
      before:h.influence,floor:1,ceil:100,maxStep:8,proof:[ref,h.name,h.influence,h.status,h._lastInfluenceRuling,
        h.faction,h.factionId,h.factionName,f.id,f.name,key,m],
      text:h.name+'（'+f.name+'，'+f.id+'）影响力 '+h.influence,label:h.name+'影响力'};
  }
  register('classInfluence','class_updates',
    '先看 classInfluence:阶层编号。仅归属明确的阶层影响力升降一步（轻2、中5、重极8，1～100），不改满意度或诉求。',
    bounded,influence,movement,function(g,v,t,row){
      var mx=g.minxin,next=mx&&JSON.parse(json(mx)),other=function(){
        return json(g.classes.filter(function(x){return x!==v.entity;}));
      },prior=other();
      if (!merge(g,v,t,row)) return '原阶层册未记影响力变动';
      if (v.mirror) {
        // 与原桥相同，替换单行投影，不原地改动可能被其他旧册共用的行。
        next.byClass[v.mirrorKey].influence=t.after;
        mx.byClass[v.mirrorKey]=Object.assign({},v.mirror,{influence:t.after});
      }
      return prior===other()&&json(next)===json(g.minxin)&&R.ClassDemand.target(row.ref).c===v.entity||
        '阶层与分账未同落或旁账被改';
    });

  // 唯一颁行原稿、当时的身份、原起居注、收诏册四者互证；旧档不靠同文追认原件。
  function subject(text){
    var m=/^令([\u3400-\u9fff]{2,6})核查乡学账册。$/.exec(text);
    if (m&&m[0]===text) return {kind:'dispatch',name:m[1]};
    var policy=/^(?:将「([^」]+)」定为国策|废止国策「([^」]+)」)。$/.exec(text);
    if (!policy||policy[0]!==text) return null;
    var name=policy[1]||policy[2];
    return /^(?:崇文兴学|(?:复兴|振兴|整饬|兴办|修复)(?:乡学|府学|书院))$/.test(name)?
      {kind:policy[1]?'enact':'repeal',name:name}:null;
  }
  function declaration(g,e){
    if (!e||e.source!=='polish'||e.status!=='promulgated'||!turn(e.turn)||!line(e.text,80)||!line(e.time,80)||
        !line(e.id,96)||!/^edict-\d+-\d+-[1-9]\d*$/.test(e.id)||e.id.split('-')[1]!==String(e.turn)||
        !turn(e.polishVersion)||e.id.split('-')[3]!==String(e.polishVersion)||
        !['典雅','简洁','华丽','白话'].includes(e.styleLabel)||
        json(e._chainEffects)!=='[]'||json(e.buildingOrderRefs)!=='[]'||e.buildingBindingText!=='') return null;
    var sub=subject(e.text),p=sub&&R.Civic.sovereign(g);
    if (!p) return null;
    var origin={actor:p.actor,side:p.side,id:e.id,turn:e.turn,time:e.time,kind:sub.kind,name:sub.name};
    if (sub.kind==='dispatch'){
      var who=W.find('char',sub.name).it;
      if (!who||who.name!==sub.name||!line(who.id,96)||W.find('char',who.id).it!==who||who.isPlayer||
          !who.alive||who.dead||who._fakeDeath||who.crossFaction||who.factionId!==p.side||
          !line(who.location,120)||W.find('char',who.id,p.side).it!==who) return null;
      origin.toId=who.id;
      origin.location=who.location;
    }
    return origin;
  }
  // The archived seal binds identity, not visibility. Only a caller that
  // withholds legacy handling may use it without proving current publicity.
  function filedDeclaration(g,id){
    if (!list(g.edicts)||!list(g.qijuHistory)) return null;
    var rows=g.edicts.filter(e=>e.id===id),e=rows[0];
    if(rows.length!==1||!line(id,96)||!/^edict-\d+-\d+-[1-9]\d*$/.test(id)||e.source!=='polish'||
       !turn(e.turn)||!turn(e.polishVersion)||id.split('-')[1]!==String(e.turn)||
       id.split('-')[3]!==String(e.polishVersion)||!line(e.time,80)||!line(e.text,80)||
       !['典雅','简洁','华丽','白话'].includes(e.styleLabel))return null;
    var records=g.qijuHistory.filter(q=>q._edictRef===id),q=records[0];
    if(records.length!==1||q.turn!==e.turn||q.time!==e.time||q.category!=='诏令'||
       q.content!=='【诏书·颁行天下·第'+e.polishVersion+'次润色·'+e.styleLabel+'】\n'+e.text)return null;
    return {e:e,q:q};
  }
  function published(g,id){
    var file=filedDeclaration(g,id),e=file?.e,q=file?.q;
    return e?.status==='promulgated'&&only(e,['id','buildingOrderRefs','buildingBindingText','turn','time','text','status',
      'source','style','styleLabel','polishVersion','_chainEffects','_governanceOrigin'])&&
      only(q,['turn','time','category','content','_edictRef'])&&
      !g.edicts.some(x=>x!==e&&x.turn===e.turn&&(x.status==='promulgated'||x.polishVersion===e.polishVersion))?file:null;
  }
  function original(g,id,confirmed,arriving){
    var source=published(g,id);
    if(!source||!list(g._edictTracker))return null;
    var e=source.e,q=source.q,p=declaration(g,e);
    if (!p||json(p)!==json(e._governanceOrigin)) return null;
    var matches=g._edictTracker.filter(function(x){return x.id===id||x.turn===e.turn&&x.category==='诏书';}),t=matches[0];
    var fields=['id','content','category','turn','status','assignee','feedback','progressPercent',
      'lastSubmittedTurn','_crossFactionChecked','_deliveryChecked','_deliveryStatus'];
    if (confirmed) fields=fields.concat(['efficacy','outcomes']);
    if (arriving) fields=fields.concat(['outcomes']);
    if (p.kind==='dispatch') fields=fields.concat(['_remoteTargets','_letterIds','_dispatchOrigin']);
    if (matches.length!==1||!only(t,fields)||t.id!==id||t.content!==e.text||t.category!=='诏书'||
        t.turn!==e.turn||t.assignee!==''||
        (confirmed?!completedPolicy(t,p):arriving?!priorFlight(t,g.turn):t.status!=='pending'||t.feedback!==''||t.progressPercent!==0)||
        t.lastSubmittedTurn!==e.turn||t._crossFactionChecked!==true||t._deliveryChecked!==true||
        t._deliveryStatus!==(p.kind==='dispatch'?'sending':'local')) return null;
    return {p:p,t:t,proof:[e,q,t]};
  }
  function province(g,loc,f){
    var map=g.mapData,m=global.TMMapLocations;
    if (!line(loc,120)||!map||!list(map.regions)||!m||!m.placeRegionIds) return null;
    var ids=m.placeRegionIds(loc,g);
    if (!Array.isArray(ids)||ids.length!==1) return null;
    var cells=map.regions.filter(function(x){return x.id===ids[0];});
    return cells.length===1&&W.mapAuthority(cells[0],map,f)?ids[0]:null;
  }
  function dispatch(g,t,stage){
    var arriving=stage===true,later=arriving||stage==='recall';
    var proof=t&&original(g,t.id,false,later);
    if (!proof||proof.p.kind!=='dispatch'||proof.t!==t||(later?t.turn>=g.turn:t.turn!==g.turn)||
        typeof global._ltHerePlace!=='function'||typeof global.getCurrentGameDay!=='function'||
        json(t._remoteTargets)!==json([proof.p.name])||!Array.isArray(t._letterIds)||t._letterIds.length!==1||
        !list(g.letters)||!line(t._letterIds[0],96)||g._edictTracker.some(function(other){
          return other!==t&&[other._letterIds,other._noticeLetterIds].some(function(ids){
            return ids!=null&&(!Array.isArray(ids)||ids.includes(t._letterIds[0]));
          });
        })) return null;
    var p=proof.p,rows=g.letters.filter(function(l){return l.id===t._letterIds[0]||l._edictId===t.id;}),l=rows[0];
    var me=W.find('char',p.actor).it,f=W.localLedgerOwner(),who=W.find('char',p.toId).it;
    if (rows.length!==1||!only(l,['id','from','to','fromLocation','toLocation','content','sentTurn','deliveryTurn',
        'replyTurn','_sentDay','_deliveryDay','_replyDay','_travelDays','reply','status','urgency','letterType',
        '_edictId','_autoFromEdict','_sendMode','_replyExpected','fromId','_senderSovereign','toId','_refereeDispatch',
        ...(arriving?['_interceptChecked']:[]),
        ...(later?['_recallSent','_recallChance','_recallResolved','_refereeRecall','_refereeRecallResult']:[])])||
        later&&recallFields.some(k=>Object.hasOwn(l,k))&&!recallRequest(g,l,arriving)||
        l._refereeDispatch!==undefined&&l._refereeDispatch!==g._campaignId||arriving&&l._interceptChecked!==undefined&&l._interceptChecked!==true||
        l.id!==t._letterIds[0]||l.status!=='traveling'||l.letterType!=='formal_edict'||l._autoFromEdict!==true||
        l._edictId!==t.id||l.content!=='【诏书】'+t.content||l.from!==me.name||l.fromId!==p.actor||
        l.to!==p.name||l.toId!==p.toId||l._senderSovereign!==true||l.sentTurn!==t.turn||l.urgency!=='urgent'||
        l.toLocation!==p.location||l.fromLocation!==global._ltHerePlace()||l._sendMode!=='multi_courier'||
        l._replyExpected!==true||l.reply!==''||[who.faction,who.factionName].some(function(x){return x&&x!==f.name&&x!==f.id;})) return null;
    var from=province(g,l.fromLocation,f),to=province(g,l.toLocation,f),now=global.getCurrentGameDay();
    if (!from||!to||from===to||province(g,me.location,f)!==from||!Number.isFinite(now)||!turn(l._travelDays)||
        !Number.isSafeInteger(l._sentDay)||l._sentDay<0||now<l._sentDay||(arriving?now<l._deliveryDay:now>=l._deliveryDay)||
        l._deliveryDay!==l._sentDay+l._travelDays||l._replyDay!==l._deliveryDay+l._travelDays+3||
        !turn(l.deliveryTurn)||l.deliveryTurn<=t.turn||l.replyTurn!==2*l.deliveryTurn-t.turn) return null;
    return [t.id,l.id,p.actor,p.toId,from,to,l._sentDay,l._deliveryDay,l.deliveryTurn];
  }
  function transit(g,id){
    var proof=original(g,id),out=proof&&dispatch(g,proof.t);
    if (!out||json(out)!==json(proof.t._dispatchOrigin)||
        TM.EdictOutcomes.forTurn(g,g.turn).some(function(r){return r.edictId===id;}))
      return fail('须有公开乡学原诏、异地实寄凭据和同号未到期在途信，不能代报复命');
    return {p:proof.p,t:proof.t,before:'pending',proof:proof.proof.concat(out,global.getCurrentGameDay()),
      text:'本方〔'+proof.p.side+'〕乡学核查诏〔'+id+'〕已发在途，尚未送达'};
  }
  register('edictTransit','edict_feedback',
    '先看 edictTransit:本轮诏号。核对异地乡学诏在途，只落传递中，不填执行人、进度或办结。',
    {side:side},transit,function(v,row){
      return row.side===v.p.side?{after:'pending_delivery',text:'乡学核查诏在途，未送达、未执行'}:fail('请核本方');
    },function(g,v,t,row){
      var prior=json([g.letters,g.edicts,g.qijuHistory,g._edictTracker.filter(function(r){return r!==v.t;})]);
      TM.EdictOutcomes.recordTransit(g,v.t);
      var out=TM.EdictOutcomes.forTurn(g,g.turn).filter(function(r){return r.edictId===row.ref;});
      return out.length===1&&out[0].coverage==='reported'&&out[0].status===t.after&&v.t.status===t.after&&
        v.t.progressPercent===0&&v.t.feedback===out[0].feedback&&out[0].effects.length===0&&
        prior===json([g.letters,g.edicts,g.qijuHistory,g._edictTracker.filter(function(r){return r!==v.t;})])||
        '传递回报与原件不符';
    });
  R.Civic.declaration=function(g,e){return e.turn===g.turn?declaration(g,e):null;};
  R.Civic.edictTransit.dispatch=dispatch;

  // The isolated turn may dispatch only this exact original declaration.
  // Do not run the ordinary batch input, ETA replies, or other effect writers.
  function trialDispatchCandidate(g,ref){
    if(!list(g.edicts)||!list(g.qijuHistory)||g._edictTracker!=null&&!list(g._edictTracker)||
       g.letters!=null&&!list(g.letters)||typeof TM.EdictOutcomes?.collect!=='function'||
       typeof global._endTurn_makeEdictCourier!=='function'||typeof global._ltAddressOutgoing!=='function'||
       typeof global._ltHerePlace!=='function'||typeof global._ltRouteKm!=='function'||typeof global.calcLetterDays!=='function'||
       typeof global.getCurrentGameDay!=='function')return null;
    var papers=g.edicts.filter(e=>e.turn===ref.turn&&e.status==='promulgated'),e=papers[0];
    if(papers.length!==1||!only(e,['id','buildingOrderRefs','buildingBindingText','turn','time','text','status',
        'source','style','styleLabel','polishVersion','_chainEffects','_governanceOrigin'])||
       g.edicts.some(x=>x!==e&&(x.id===e.id||x.turn===e.turn&&x.polishVersion===e.polishVersion)))return null;
    var p=declaration(g,e);
    if(!p||p.kind!=='dispatch'||p.actor!==ref.actor||p.side!==ref.faction||json(p)!==json(e._governanceOrigin)||
       (g._edictTracker||[]).some(x=>x.id===p.id||x.turn===p.turn&&x.category==='诏书')||
       (g.letters||[]).some(x=>x._edictId===p.id))return null;
    var ink=g.qijuHistory.filter(x=>x._edictRef===p.id),q=ink[0];
    if(ink.length!==1||!only(q,['turn','time','category','content','_edictRef'])||q.turn!==p.turn||q.time!==p.time||
       q.category!=='诏令'||q.content!=='【诏书·颁行天下·第'+e.polishVersion+'次润色·'+e.styleLabel+'】\n'+e.text)return null;
    var f=W.localLedgerOwner(),a=W.find('char',p.actor).it,to=W.find('char',p.toId).it,capital=global._ltHerePlace();
    if(!f||!a||!to||f.id!==p.side||[to.faction,to.factionName].some(x=>x&&x!==f.name&&x!==f.id))return null;
    var from=province(g,capital,f),dest=province(g,to.location,f),day=global.getCurrentGameDay();
    var distance=global._ltRouteKm(capital,to.location),duration=global.calcLetterDays(capital,to.location,'urgent');
    if(!from||!dest||from===dest||province(g,a.location,f)!==from||!Number.isFinite(distance)||distance<=0||
       !Number.isSafeInteger(day)||day<0||!Number.isSafeInteger(duration)||duration<1)return null;
    return {e:e,q:q,p:p,to:to,capital:capital};
  }
  R.Civic.edictTransit.registerTrial=function(ctx){
    var ref=R.Turn.current(ctx),g=ref.g,candidate=ref.offline&&ref.ruler&&trialDispatchCandidate(g,ref);
    if(!candidate)return null;
    var e=candidate.e, rows=TM.EdictOutcomes.collect(g,{decree:e.text},ref.turn),t=rows[0];
    if(rows.length!==1||t?.id!==e.id)throw Error('原乡学诏无法单独登记，未交驿');
    var l=global._endTurn_makeEdictCourier(t,candidate.to,candidate.capital,'urgent','formal_edict');
    if(!Array.isArray(g.letters))g.letters=[];
    if(!l||g.letters.some(x=>x.id===l.id))throw Error('交驿原件编号不唯一');
    l._refereeDispatch=g._campaignId;
    g.letters.push(l);
    Object.assign(t,{_crossFactionChecked:true,_deliveryChecked:true,_deliveryStatus:'sending',
      _remoteTargets:[candidate.p.name],_letterIds:[l.id]});
    var proof=dispatch(g,t);
    if(!proof)throw Error('原交驿手续没能与颁行和驿程同证');
    t._dispatchOrigin=proof;
    return {id:e.id,courier:l.id,turn:ref.turn,paper:json(e),ink:json(candidate.q),letter:json(l),tracker:json(t)};
  };
  R.Civic.edictTransit.trialRetained=function(g,proof,settling,report){
    function exact(rows,key,id,body){
      var hits=Array.isArray(rows)?rows.filter(x=>x?.[key]===id):[];
      return hits.length===1&&json(hits[0])===body;
    }
    if(!proof||!exact(g.edicts,'id',proof.id,proof.paper)||!exact(g.qijuHistory,'_edictRef',proof.id,proof.ink)||
       !exact(g.letters,'id',proof.courier,proof.letter)||g.letters.filter(x=>x?._edictId===proof.id).length!==1||
       !list(g._edictTracker)||g.edicts.some(x=>x?.id!==proof.id&&x?.turn===proof.turn&&x?.status==='promulgated'))
      return false;
    var matches=g._edictTracker.filter(x=>x?.id===proof.id||x?.turn===proof.turn&&x?.category==='诏书'),t=matches[0];
    if(matches.length!==1||t.id!==proof.id||g._edictTracker.some(x=>x!==t&&[x?._letterIds,x?._noticeLetterIds].some(ids=>
       ids!=null&&(!Array.isArray(ids)||ids.includes(proof.courier)))))return false;
    if(!settling)return json(t)===proof.tracker&&json(dispatch(g,t))===json(t._dispatchOrigin);
    if(report)return g.turn===proof.turn+1&&json(t)===report;
    // Native turn rendering projects one "not reported" row after the day
    // advances. It is not a reply or a write permission and may add no effects.
    var {outcomes,...record}=t;
    return g.turn===proof.turn+1&&json(record)===proof.tracker&&
      json(outcomes)===json([TM.EdictOutcomes.missingReport(record,proof.turn,[])]);
  };

  // A subsequent original courier step may see the prior verified in-transit
  // report or just the engine's own missing-report rows. Neither is delivery.
  function priorFlight(t,nowTurn){
    if(t.progressPercent!==0||!list(t.outcomes)||!t.outcomes.length||t.outcomes.length>nowTurn-t.turn)return false;
    var transit=TM.EdictOutcomes.transitReport(t,t.turn),reported=t.status===transit.status&&t.feedback===transit.feedback;
    if(!reported&&(t.status!=='pending'||t.feedback!==''))return false;
    return t.outcomes.every((r,i)=>r.turn===t.turn+i&&json(r)===
      json(!i&&reported?transit:TM.EdictOutcomes.missingReport(t,r.turn,[])));
  }
  // Recognition only: a lost per-letter marker must not transfer the
  // original to the legacy reply generator. None of this can attest delivery.
  R.Civic.edictTransit.identifiesOriginal=function(g,l,holder){
    if(!line(l?.id,96)||!line(l._edictId,96)||l.letterType!=='formal_edict'||l._autoFromEdict!==true||
       !list(g.letters)||!g.letters.includes(l)||!list(g._edictTracker))return false;
    var source=filedDeclaration(g,l._edictId),e=source?.e,p=e?._governanceOrigin,sub=e&&subject(e.text);
    if(!only(p,['actor','side','id','turn','time','kind','name','toId','location'])||p.kind!=='dispatch'||
       sub?.kind!==p.kind||sub.name!==p.name||p.actor!==holder.actor||p.side!==holder.faction||
       p.id!==e.id||p.turn!==e.turn||p.time!==e.time||e.turn>g.turn||e.turn!==l.sentTurn||
       l.fromId!==p.actor||l.toId!==p.toId)return false;
    var tracks=g._edictTracker.filter(t=>t.id===e.id),t=tracks[0],origin=t?._dispatchOrigin;
    return tracks.length===1&&t.turn===e.turn&&t.lastSubmittedTurn===e.turn&&t.category==='诏书'&&t.content===e.text&&
      t._deliveryChecked===true&&t._crossFactionChecked===true&&t._deliveryStatus==='sending'&&
      json(t._letterIds)===json([l.id])&&Array.isArray(origin)&&origin.length===9&&
      origin[0]===e.id&&origin[1]===l.id&&origin[2]===p.actor&&origin[3]===p.toId;
  };
  const recallFields=['_recallSent','_recallChance','_recallResolved','_refereeRecall','_refereeRecallResult'];
  function recallRequest(g,l,resolved){
    var q=l._refereeRecall,r=l._refereeRecallResult,day=global.getCurrentGameDay();
    if(!only(q,['schema','turn','day','timeline','id','actor'])||q.schema!==1||q.id!==l.id||q.actor!==l.fromId||
       q.timeline!==g._timelineId||!turn(q.turn)||q.turn<=l.sentTurn||q.turn>g.turn||
       !Number.isSafeInteger(q.day)||q.day<l._sentDay||q.day>=l._deliveryDay||
       q.day!==TM.SimTime?.dayAtTurn?.(g,q.turn)||l._recallSent!==true||
       l._recallChance!==global._ltRecallChance?.(l,q.turn))return false;
    if(!resolved)return r===undefined&&l._recallResolved===undefined&&q.turn===g.turn&&q.day===day;
    return l._recallResolved===true&&only(r,['turn','day','recalled'])&&r.turn===q.turn&&r.day===q.day&&
      r.recalled===false&&day>=r.day;
  }
  function liveRecall(g,l){
    var tracks=list(g._edictTracker)&&g._edictTracker.filter(t=>t.id===l._edictId),t=tracks?.[0];
    var seal=t&&dispatch(g,t,'recall');
    return tracks?.length===1&&l._refereeDispatch===g._campaignId&&seal?.[1]===l.id&&
      json(seal)===json(t._dispatchOrigin)?t:null;
  }
  R.Civic.edictTransit.requestRecall=function(g,l){
    var day=global.getCurrentGameDay();
    if(recallFields.some(k=>Object.hasOwn(l,k))||!Number.isSafeInteger(day)||!liveRecall(g,l))return false;
    l._refereeRecall={schema:1,turn:g.turn,day:day,timeline:g._timelineId,id:l.id,actor:l.fromId};
    return true;
  };
  R.Civic.edictTransit.settleRecall=function(ref,l){
    var g=ref.g,t=liveRecall(g,l);
    if(!t||!recallRequest(g,l,false)||typeof global._ltDrawRecall!=='function')return null;
    var file=published(g,t.id),recalled=global._ltDrawRecall(l);
    if(typeof recalled!=='boolean')return null;
    l._recallResolved=true;
    l._refereeRecallResult={turn:ref.turn,day:l._refereeRecall.day,recalled:recalled};
    if(recalled)l.status='recalled';
    // Recall changes the courier only. The old decree stays outstanding,
    // and native rendering adds its usual no-execution-report row.
    var outcomes=t.outcomes.concat([TM.EdictOutcomes.missingReport(t,g.turn,[])]).slice(-24);
    return {id:t.id,courier:l.id,turn:ref.turn,paper:json(file.e),ink:json(file.q),
      letter:json(l),tracker:json({...t,outcomes:outcomes})};
  };
  R.Civic.edictTransit.isStillPublic=function(g,l){return !!published(g,l._edictId);};
  R.Civic.edictTransit.arriveTrial=function(ref,l){
    var g=ref.g,id=l._edictId,matches=list(g._edictTracker)&&g._edictTracker.filter(t=>t.id===id),t=matches?.[0];
    var actual=t&&dispatch(g,t,true);
    if(!actual||matches.length!==1||l.id!==actual[1]||l._refereeDispatch!==g._campaignId||
       json(actual)!==json(t._dispatchOrigin)||typeof global._ltRouteKm!=='function'||typeof global.calcLetterDays!=='function'||
       !(global._ltRouteKm(l.fromLocation,l.toLocation)>0)||
       global.calcLetterDays(l.fromLocation,l.toLocation,l.urgency)!==l._travelDays||
       TM.SimTime?.dayAtTurn?.(g,l.sentTurn)!==l._sentDay)return null;
    var day=global.getCurrentGameDay();
    if(!Number.isSafeInteger(day)||day<l._deliveryDay)return null;
    var papers=g.edicts.find(r=>r.id===id),ink=g.qijuHistory.find(r=>r._edictRef===id);
    l.status='delivered';
    l._refereeArrived={schema:1,turn:ref.turn,day:day,timeline:g._timelineId,path:[l.fromLocation,l.toLocation]};
    // Only the actual delivery can attest its named personal office. No
    // later appointment/delegation can bootstrap access to an older paper.
    var who=replyActor(g,R.Pending.playerSeat(g),{letter:l});
    if(who)l._refereeArrived.recipientOffice={position:who.position,tenure:who.tenure};
    TM.EdictOutcomes.recordCourierArrival(g,t,day);
    return {id:id,courier:l.id,turn:ref.turn,paper:json(papers),ink:json(ink),letter:json(l),tracker:json(t)};
  };
  R.Civic.edictTransit.arrivalRetained=function(g,p){
    function exact(rows,key,id,body){
      var hits=list(rows)?rows.filter(x=>x[key]===id):[];
      return hits.length===1&&json(hits[0])===body;
    }
    return g.turn===p.turn+1&&exact(g.edicts,'id',p.id,p.paper)&&exact(g.qijuHistory,'_edictRef',p.id,p.ink)&&
      exact(g._edictTracker,'id',p.id,p.tracker)&&exact(g.letters,'id',p.courier,p.letter)&&
      g.letters.filter(x=>x._edictId===p.id).length===1&&
      !g._edictTracker.some(x=>x.id!==p.id&&[x._letterIds,x._noticeLetterIds].some(ids=>
        ids!=null&&(!Array.isArray(ids)||ids.includes(p.courier))));
  };

  function sameNativeReport(actual,wanted){
    // Normal restore compacts an empty assignee but never a name.
    if(!Object.hasOwn(actual,'assignee')&&wanted.assignee==='')delete wanted.assignee;
    return json(actual)===json(wanted);
  }
  // Historical player view. The native dated receipt must still match the
  // particular original letter, archive, issuer and timeline; no repair here.
  function verifiedArrivals(g,fixedTurn,seat){
    if(!seat?.ruler||fixedTurn!==null&&(!turn(fixedTurn)||fixedTurn>=g.turn)||!list(g.letters)||!list(g._edictTracker))return [];
    var viewed=[];
    function disclosed(row){
      return obj(row)&&!['private','hidden','_hidden','secret','_secret','isHidden','screened'].some(k=>row[k])&&
        row.public!==false&&(row.visibility===undefined||row.visibility==='public')&&
        (row.audience===undefined||row.audience==='public');
    }
    for(const l of g.letters){
      var seal=l._refereeArrived,settledTurn=seal?.turn;
      if(!turn(settledTurn)||settledTurn>=g.turn||fixedTurn!==null&&settledTurn!==fixedTurn||!only(seal,['schema','turn','day','timeline','path','recipientOffice'])||seal.schema!==1||
         (seal.timeline!==g._timelineId&&seal.timeline!==g._parentTimelineId)||
         l._refereeDispatch!==g._campaignId||l.status!=='delivered'||l.reply!==''||
         !Number.isSafeInteger(seal.day)||seal.day!==TM.SimTime?.dayAtTurn?.(g,settledTurn)||
         json(seal.path)!==json([l.fromLocation,l.toLocation])||!disclosed(l)||
         !R.Civic.edictTransit.identifiesOriginal(g,l,{actor:seat.a.id,faction:seat.f.id}))continue;
      var file=published(g,l._edictId),p=file?.e._governanceOrigin;
      if(!p||p.location!==l.toLocation||l.from!==seat.a.name||l.to!==p.name||l.content!=='【诏书】'+file.e.text||
         g.letters.filter(x=>x.id===l.id||x._edictId===l._edictId).length!==1)continue;
      var t=g._edictTracker.find(x=>x.id===l._edictId),origin=t._dispatchOrigin;
      if(!disclosed(t)||g._edictTracker.some(x=>x!==t&&[x._letterIds,x._noticeLetterIds].some(ids=>
         ids!=null&&(!Array.isArray(ids)||ids.includes(l.id))))||
         origin[6]!==l._sentDay||origin[7]!==l._deliveryDay||origin[8]!==l.deliveryTurn||
         !Number.isSafeInteger(l._deliveryDay)||seal.day<l._deliveryDay||l._sentDay>=l._deliveryDay||
         l._travelDays!==l._deliveryDay-l._sentDay||
         TM.SimTime?.dayAtTurn?.(g,l.sentTurn)!==l._sentDay||!list(t.outcomes))continue;
      var rows=t.outcomes.filter(r=>r.turn===settledTurn);
      if(rows.length!==1)continue;
      if(!sameNativeReport(rows[0],TM.EdictOutcomes.courierArrivalReport(t,settledTurn,seal.day)))continue;
      viewed.push({file:file,letter:l,track:t,receipt:rows[0],fact:{dispatchDay:l._sentDay,expectedDay:l._deliveryDay,checkedDay:seal.day}});
    }
    return viewed;
  }
  R.Civic.edictTransit.playerArrivals=function(g,settledTurn,seat){
    if(!turn(settledTurn))return null;
    var facts=verifiedArrivals(g,settledTurn,seat).map(x=>Object.freeze(x.fact));
    return facts.length?Object.freeze(facts):null;
  };
  R.Civic.edictTransit.playerArrivalLinks=function(g,settledTurn,seat){
    if(!turn(settledTurn))return [];
    return verifiedArrivals(g,settledTurn,seat).map(x=>({fact:x.fact,id:x.letter.id,anchor:x.letter,
      proof:json([x.file.e,x.file.q,x.letter,x.track._dispatchOrigin,x.receipt])}));
  };
  // Both views recheck the exact physical receipt and its directly held
  // personal office. This is not the broader acting-office authority test.
  function recipientCases(g,actor,organization,position){
    if(!line(position,120))return [];
    if(g!==global.GM||!R.Rehearsal?.ownsView?.(g,global.P)||g.busy||g._endTurnBusy||
       g._endTurnCommitPending||g._loadHydrationPending||global.__newui?.game?.perspective?.()?.previewing)return [];
    var issuer=R.Pending.playerSeat(g);
    if(!issuer?.ruler||issuer.f!==organization||!actor||actor===issuer.a||actor.factionId!==organization.id||
       W.find('char',actor.id).it!==actor||actor.alive===false||actor.dead||actor._fakeDeath||actor.isPlayer)return [];
    return verifiedArrivals(g,null,issuer).filter(x=>{
      var who=currentReplyActor(g,issuer,x);
      return who?.actor===actor&&who.position===position;
    }).sort((a,b)=>b.fact.checkedDay-a.fact.checkedDay).slice(0,3);
  }
  R.Civic.edictTransit.receivedCourtPapers=function(g,actor,organization,position){
    return recipientCases(g,actor,organization,position)
      .map(x=>({kind:'原官驿实收',text:x.file.e.text,day:x.fact.checkedDay,
        scope:'这只是亲收的原令；不表示承办、回书、执行或结案。'}));
  };
  // One private planning cue per newly verified physical delivery. A cue
  // is not a review, a paper, or consent to use ordinary memorial submission.
  var replyCuePrefix='candidate:referee-courier-reply:',replyCueIntent='是否就亲收原令呈复，由本人另定。';
  var receiptDraft='谨禀：原令确已收到。所嘱事项尚无可核办理结果，此非复命。';
  function replyCueId(letter){return replyCuePrefix+letter.id;}
  function replyCueStamp(g,x,seat){return [1,g._campaignId,x.letter.id,x.track.id,x.receipt.turn,x.fact.checkedDay,seat.a.id];}
  function pendingReplyCue(x){
    return x.track.status==='pending'&&x.track.progressPercent===0&&!x.track.assignee&&
      x.track.outcomes.filter(r=>r.turn>x.receipt.turn).every(r=>sameNativeReport(r,TM.EdictOutcomes.missingReport(x.track,r.turn,[])));
  }
  function currentReplyCues(g,seat){
    return verifiedArrivals(g,null,seat).filter(pendingReplyCue);
  }
  function holderTenure(g,a){
    var h=a.holder,seq=h?._appointmentEpisode,
      raw=TM.OfficeHolderState?.rawHoldersByCharacterId?.(a.pos).get(a.principalCharacterId);
    if(raw?.length!==1||raw[0]!==h||h.generated===false)return null;
    if(Object.hasOwn(h,'_appointmentEpisode')){
      if(!turn(seq)||!turn(g._officeAppointmentSequence)||seq>g._officeAppointmentSequence||
         !turn(h.appointedTurn)||h.appointedTurn>g.turn)return null;
      return {episode:seq,start:h.appointedTurn};
    }
    // accept only an actual occupant's explicit appointed identity, not a
    // position-wide id or an empty legacy mirror shared by later occupants.
    return line(h?.appointmentId,120)?{appointment:h.appointmentId}:null;
  }
  function replyActor(g,seat,x,bound){
    if(!seat?.ruler)return null;
    var actor=W.find('char',x.letter.toId).it;
    if(!actor||actor===seat.a||actor.isPlayer||actor.alive===false||actor.dead||actor._fakeDeath||
       actor.factionId!==seat.f.id||actor.name!==x.letter.to)return null;
    var offices=TM.OfficeHolderState?.activeAssignments?.(g,actor,{organizationId:seat.f.id})
      ?.filter(a=>!a.delegated&&a.principalCharacterId===actor.id&&line(a.pos?.id,120)&&
        (!bound||a.pos.id===bound.position));
    if(offices?.length!==1)return null;
    var a=offices[0],current=TM.OfficeHolderState.position(g,{organizationId:seat.f.id,positionId:a.pos.id}),
      tenure=holderTenure(g,a);
    return current?.pos===a.pos&&tenure&&(!bound||json(tenure)===json(bound.tenure))?
      {actor:actor,position:a.pos.id,tenure:tenure}:null;
  }
  function currentReplyActor(g,seat,x){
    var office=x.letter._refereeArrived?.recipientOffice;
    if(!only(office,['position','tenure'])||!line(office.position,120)||!obj(office.tenure))return null;
    return replyActor(g,seat,x,office);
  }
  function sealedDraft(g,row,who,seat){
    var d=row._refereeCourierDraft;
    return only(d,['turn','day','author','recipient','office','body'])&&turn(d.turn)&&
      d.turn>=row.createdTurn&&d.turn<g.turn&&Number.isSafeInteger(d.day)&&
      d.day===TM.SimTime?.dayAtTurn?.(g,d.turn)&&d.author===who.actor.id&&d.recipient===seat.a.id&&
      d.office===who.position&&d.body===receiptDraft;
  }
  function replyCourierId(letter){return 'referee-courier-return:'+letter.id;}
  function returnWitness(g,x,seat,row,who){
    var d=row._refereeCourierReturn,id=replyCourierId(x.letter);
    if(!only(d,['id','turn','sentDay','travelDays','expectedTurn','from','to'])||d.id!==id||
       !turn(d.turn)||d.turn>g.turn||d.turn<=row._refereeCourierDraft.turn||
       !Number.isSafeInteger(d.sentDay)||!turn(d.travelDays)||
       d.sentDay!==TM.SimTime?.dayAtTurn?.(g,d.turn))return null;
    var hits=g.letters.filter(l=>l.id===id||l._refereeCourierReturn?.source===x.letter.id),l=hits[0];
    var delivered=row.status==='courier_reply_returned';
    if(hits.length!==1||l.id!==id||l.status!==(delivered?'returned':'traveling')||l._npcInitiated!==true||l._replyExpected!==false||
       l.fromId!==who.actor.id||l.from!==who.actor.name||l.toId!==seat.a.id||l.to!==seat.a.name||
       l.content!==receiptDraft||l.reply!==''||l.letterType!=='report'||l.urgency!=='normal'||
       l._suggestion!==''||l._taskId!==''||l._taskReportId!==''||l._sendMode!=='multi_courier'||
       !turn(d.expectedTurn)||d.expectedTurn<=d.turn||l.deliveryTurn!==d.expectedTurn||
       l.fromLocation!==d.from||l.toLocation!==d.to||l.sentTurn!==d.turn||
       l._sentDay!==d.sentDay||l._travelDays!==d.travelDays||l._deliveryDay!==d.sentDay+d.travelDays||
       json(l._refereeCourierReturn)!==json({source:x.letter.id,campaign:g._campaignId,case:x.track.id})||
       ['private','hidden','_hidden','isHidden','secret','_secret','screened'].some(k=>l[k])||
       l.public===false||l.visibility!==undefined&&l.visibility!=='public'||l.audience!==undefined&&l.audience!=='public')
      return null;
    var arrived=l._refereeCourierReturned;
    if(delivered?(!only(arrived,['turn','day','timeline'])||!turn(arrived.turn)||arrived.turn<d.turn||arrived.turn>=g.turn||
      !Number.isSafeInteger(arrived.day)||arrived.day<l._deliveryDay||arrived.day!==TM.SimTime?.dayAtTurn?.(g,arrived.turn)||
      !line(arrived.timeline,120)||(arrived.timeline!==g._timelineId&&arrived.timeline!==g._parentTimelineId)||
      json(row._refereeCourierReturned)!==json(arrived)):Object.hasOwn(row,'_refereeCourierReturned')||Object.hasOwn(l,'_refereeCourierReturned'))return null;
    return l;
  }
  function dispatchReply(g,x,seat,row,who){
    if(typeof global._ltMakeNpcCourier!=='function'||!list(g.letters))return null;
    var from=who.actor.location,to=global._ltHerePlace?.(),p=province(g,from,seat.f),q=province(g,to,seat.f),
      day=global.getCurrentGameDay?.(),travel=global.calcLetterDays?.(from,to,'normal'),dpv=global._getDaysPerTurn?.();
    if(!p||!q||p===q||province(g,seat.a.location,seat.f)!==q||!(global._ltRouteKm?.(from,to)>0)||
       day!==TM.SimTime?.dayAtTurn?.(g,g.turn)||!Number.isSafeInteger(day)||!turn(travel)||
       !Number.isFinite(dpv)||dpv<=0)return null;
    var id=replyCourierId(x.letter);
    if(g.letters.some(l=>l.id===id||l._refereeCourierReturn?.source===x.letter.id))return null;
    var letter=global._ltMakeNpcCourier({from:who.actor.name,to:seat.a.name,
      content:receiptDraft,type:'report',urgency:'normal',replyExpected:false},who.actor,
      from,to,seat.a.id,g.turn,day,travel,dpv,id);
    if(!letter||letter.fromId!==who.actor.id)return null;
    Object.assign(letter,{id:id,_refereeCourierReturn:{source:x.letter.id,campaign:g._campaignId,case:x.track.id}});
    Object.assign(row,{status:'courier_reply_sent',_refereeCourierReturn:{id:id,turn:g.turn,sentDay:day,
      travelDays:travel,expectedTurn:letter.deliveryTurn,from:from,to:to}});
    g.letters.push(letter);
    return letter;
  }
  function sentReplyActor(seat,x,row){
    var former=W.find('char',x.letter.toId).it,position=row.operation?.actingPositionId;
    return former&&former!==seat.a&&former.name===x.letter.to&&line(position,120)?{actor:former,position:position}:null;
  }
  function cueWitness(g,x,seat,row){
    var sent=['courier_reply_sent','courier_reply_returned'].includes(row?.status);
    var who=sent?sentReplyActor(seat,x,row):currentReplyActor(g,seat,x),id=replyCueId(x.letter);
    return who&&row?.id===id&&g._npcPlans.filter(p=>p?.id===id).length===1&&
      row.kind==='political_candidate'&&row.actorId===who.actor.id&&row.actor===who.actor.name&&
      row.organizationId===seat.f.id&&row.createdTurn===x.receipt.turn+1&&
      (row.status==='awaiting_courier_decision'&&!Object.hasOwn(row,'_refereeCourierDraft')||
       row.status==='courier_reply_drafted'&&sealedDraft(g,row,who,seat)&&!Object.hasOwn(row,'_refereeCourierReturn')||
       sent&&sealedDraft(g,row,who,seat)&&returnWitness(g,x,seat,row,who))&&
      row.nextTurn===row.createdTurn&&row.intent===replyCueIntent&&row.progress===0&&
      row.operation?.type==='referee_courier_reply'&&row.operation.actingPositionId===who.position&&
      json(row._refereeCourierReply)===json(replyCueStamp(g,x,seat))?who:null;
  }
  function trackedReply(g,seat,x){
    if(!list(g._npcPlans))return null;
    var row=g._npcPlans.find(p=>p.id===replyCueId(x.letter)),who=cueWitness(g,x,seat,row);
    if(!who||!['courier_reply_sent','courier_reply_returned'].includes(row.status))return null;
    var l=returnWitness(g,x,seat,row,who);
    return l?{l:l,row:row,who:who}:null;
  }
  R.Civic.edictTransit.landReply=function(ticket,l){
    var live=R.Turn.takeCourierReplyLanding?.(ticket),ref=live?.ref,g=ref?.g;
    if(!ref?.offline||live.letter!==l||l.status!=='traveling'||!Number.isSafeInteger(l._deliveryDay))return null;
    var seat=R.Pending.playerSeat(g),day=global.getCurrentGameDay?.();
    if(!seat?.ruler||!Number.isSafeInteger(day)||day<l._deliveryDay||
       day!==TM.SimTime?.dayAtTurn?.(g,ref.turn))return null;
    for(const x of currentReplyCues(g,seat)){
      var original=trackedReply(g,seat,x);
      if(original?.l!==l)continue;
      var from=province(g,l.fromLocation,seat.f),to=province(g,l.toLocation,seat.f);
      if(!from||!to||from===to||province(g,seat.a.location,seat.f)!==to||
         !(global._ltRouteKm?.(l.fromLocation,l.toLocation)>0)||
         global.calcLetterDays?.(l.fromLocation,l.toLocation,'normal')!==l._travelDays)return null;
      var proof={turn:ref.turn,day:day,timeline:g._timelineId};
      l.status='returned';l._refereeCourierReturned=proof;
      original.row.status='courier_reply_returned';original.row._refereeCourierReturned={...proof};
      return {id:original.row.id,proof:json(original.row),letter:json(l)};
    }
    return null;
  };
  R.Civic.edictTransit.readReply=function(g,seat,l){
    if(g!==global.GM||l?.status!=='returned'||!seat?.ruler||l.toId!==seat.a.id)return false;
    return verifiedArrivals(g,null,seat).some(x=>trackedReply(g,seat,x)?.l===l);
  };
  R.Civic.edictTransit.openReplyCues=function(ticket){
    var live=R.Turn.takeCourierReplyCue?.(ticket);
    if(!live)return [];
    var ref=live.ref,arrivals=live.arrivals,g=ref.g,seat=R.Pending.playerSeat(g),opened=[];
    if(!seat?.ruler||!ref.offline||!list(arrivals)||g._npcPlans!==undefined&&!list(g._npcPlans))return opened;
    for(const x of currentReplyCues(g,seat)){
      var existing=g._npcPlans?.find(p=>p?.id===replyCueId(x.letter)),at=cueWitness(g,x,seat,existing);
      if(at&&existing.status==='courier_reply_drafted'&&existing._refereeCourierDraft.turn<ref.turn){
        var letter=dispatchReply(g,x,seat,existing,at);
        if(letter)opened.push({id:existing.id,proof:json(existing),letter:json(letter)});
        continue;
      }
      if(at&&existing.status==='awaiting_courier_decision'&&existing.createdTurn<=ref.turn){
        var planned=TM.SimTime?.dayAtTurn?.(g,ref.turn);
        if(Number.isSafeInteger(planned)&&planned>=x.fact.checkedDay&&
           TM.NPC.LocalAI?.officialReceiptReply?.(at.actor,seat.a,x.letter.id,x.fact.checkedDay)===true){
          existing.status='courier_reply_drafted';
          existing._refereeCourierDraft={turn:ref.turn,day:planned,author:at.actor.id,recipient:seat.a.id,
            office:at.position,body:receiptDraft};
          opened.push({id:existing.id,proof:json(existing)});
        }
        continue;
      }
      if(x.receipt.turn!==ref.turn||!arrivals.some(w=>w.id===x.track.id&&w.courier===x.letter.id&&R.Civic.edictTransit.arrivalRetained(g,w)))continue;
      var who=currentReplyActor(g,seat,x),id=replyCueId(x.letter);
      if(!who||g._npcPlans?.some(p=>p?.id===id))continue;
      var row=TM.NPC.ActionLedger.recordPlan({id:id,actor:who.actor.name,actorId:who.actor.id,
        type:'political_candidate',intent:replyCueIntent},{GM:g});
      if(!row)continue;
      Object.assign(row,{kind:'political_candidate',organizationId:seat.f.id,status:'awaiting_courier_decision',nextTurn:g.turn,
        operation:{type:'referee_courier_reply',actingPositionId:who.position},
        _refereeCourierReply:replyCueStamp(g,x,seat)});
      opened.push({id:id,proof:json(row)});
    }
    return opened;
  };
  R.Civic.edictTransit.replyCuesRetained=function(g,opened){
    var seat=R.Pending.playerSeat(g),facts=seat?.ruler&&currentReplyCues(g,seat);
    return opened.every(p=>facts&&facts.some(x=>{
      var row=g._npcPlans.find(r=>r?.id===p.id),who=cueWitness(g,x,seat,row);
      return who&&json(row)===p.proof&&(!p.letter||json(returnWitness(g,x,seat,row,who))===p.letter);
    }));
  };
  R.Civic.edictTransit.replyCues=function(g,actor,organization,position){
    if(!list(g?._npcPlans))return [];
    var rows=[],files=recipientCases(g,actor,organization,position).filter(pendingReplyCue);
    if(!files.length)return rows;
    var seat=R.Pending.playerSeat(g);
    for(const x of files){
      var id=replyCueId(x.letter),row=g._npcPlans.find(p=>p?.id===id),who=cueWitness(g,x,seat,row);
      if(who?.actor===actor&&who.position===position)rows.push(row.status==='courier_reply_returned'?
        {kind:'原呈复已寄',day:row._refereeCourierReturn.sentDay,scope:'此是本人寄出原稿，不表示原诏履行。'}:row.status==='courier_reply_sent'?
        {kind:'原呈复已寄',day:row._refereeCourierReturn.sentDay,scope:'回函仍在途，不能视为已送达。'}:row._refereeCourierDraft?
        {kind:'未寄呈复原稿',day:row._refereeCourierDraft.day,text:receiptDraft,scope:'原稿未寄，不代表上官收到。'}:
        {kind:'候拟呈复',day:x.fact.checkedDay,scope:replyCueIntent});
    }
    return rows.slice(0,3);
  };
  R.Civic.edictTransit.waitingTrial=function(ctx){
    var ref=R.Turn.current(ctx),g=ref.g;
    if(!ref.offline)return [];
    var seat=R.Pending.playerSeat(g);
    return verifiedArrivals(g,null,seat).filter(x=>{
      var t=x.track;
      return t.status==='pending'&&t.feedback===x.receipt.feedback&&t.progressPercent===0&&!t.assignee&&
        t.outcomes.filter(r=>r.turn>x.receipt.turn).every(r=>sameNativeReport(r,TM.EdictOutcomes.missingReport(t,r.turn,[])));
    }).map(x=>{
      var back=trackedReply(g,seat,x),received=back?.l.status==='returned'?back.l._refereeCourierReturned:null;
      return {key:'courierAwait:'+x.track.id,returned:!!received,
        text:'原公开乡学诏已于日序 '+x.fact.checkedDay+' 核到送达'+(received?
          '。日序 '+received.day+' 核到原收讫回书；只确认收讫，仍无承办或结果。本件只留待原报。':
          '，尚无收函人回书或承办回报。本件只留待原报。')+'\n原颁行：'+x.file.e.text,
        proof:json([x.file.e,x.file.q,x.letter,x.track,x.receipt,received])};
    });
  };

  R.Civic.edictTransit.trialView=function(g,id){
    var v=transit(g,id);
    if(!v||v.error)return null;
    var days=v.t._dispatchOrigin;
    return {id:id,proof:json(v.proof),text:'鸿雁实寄日序 '+days[6]+'，原驿程预计送达日序 '+days[7]+
      '（第 '+days[8]+' 回合）。尚未送达，未开始执行。'};
  };
  R.Civic.edictTransit.recordTrial=function(ctx,dispatchProof,read){
    var ref=R.Turn.current(ctx),g=ref.g;
    if(!ref.offline||!read||read.id!==dispatchProof?.id||!this.trialRetained(g,dispatchProof))return null;
    var live=this.trialView(g,read.id);
    if(!live||live.proof!==read.proof)return null;
    var t=g._edictTracker.find(r=>r.id===read.id);
    TM.EdictOutcomes.recordTransit(g,t);
    var receipts=TM.EdictOutcomes.forTurn(g,ref.turn).filter(r=>r.edictId===read.id),r=receipts[0];
    return receipts.length===1&&r.status==='pending_delivery'&&t.status===r.status&&r.coverage==='reported'&&
      !r.assignee&&r.progressPercent===0&&r.effects.length===0&&r.clauses.length===0&&
      t.feedback===r.feedback&&t.progressPercent===0?json(t):null;
  };
  // 只有议前明确选公议、新开席、原封驳、未起复的题名可移到待议册。
  // 本批不复制草诏、发言、席次、站队、模型理由；非新公议、旧留中无证均不接。
  var seats=new WeakMap();
  function localParty(g,name,f){
    var x=line(name,60)&&W.find('party',name,f.id).it;
    if (!x||x.name!==name||!line(x.id,100)||W.find('party',x.id).it!==x||W.find('party',name).it!==x||
        x.dissolved||x._dissolvedTurn!=null||x.mergedWith||x.crossFaction||['已解散','dissolved','merged'].includes(x.status)||
        x.factionId&&x.factionId!==f.id||x.factionName&&x.factionName!==f.name||
        x.faction&&x.faction!==f.id&&x.faction!==f.name) return null;
    return x.id;
  }
  function seating(g,cy,topic){
    var p=R.Civic.sovereign(g),f=W.localLedgerOwner();
    if (!p||!f||!line(topic,24)||/\s/.test(topic)||cy.topic!==topic||cy.meta!=null||
        !Array.isArray(cy.attendees)||!cy.attendees.length||cy.isReissue) return;
    var proposer=localParty(g,cy.proposerParty,f);
    if (proposer) seats.set(cy,{g:g,p:p,topic:topic,proposer:proposer,speaker:cy.proposer,turn:g.turn});
  }
  function opened(g,cy,session){
    var a=seats.get(cy),m=session._publicMeta;
    if (!a) return;
    if (a.session||a.g!==g||a.turn!==g.turn||a.topic!==session.topic||cy.topic!==a.topic||cy.meta!=null||
        !only(m,['proposer','proposerParty'])||m.proposer!==a.speaker||m.proposerParty!==cy.proposerParty||
        !line(a.speaker,80)||cy.proposer!==a.speaker||json(cy.attendees)!==json(session.attendees)||
        !session.attendees.includes(a.speaker)||json(a.p)!==json(R.Civic.sovereign(g))){
      seats.delete(cy);return;
    }
    a.session=session;a.meta=m;
  }
  // 从众议的原记录先入册，议毕封驳紧随。只认这对记录，不用同题推定另案。
  function minutes(r,h,peer,speaker){
    var meta=h.meta,seal=meta&&meta.sealedEdict,decision=h.decision&&h.decision.decision;
    return only(peer,['turn','targetTurn','phase','topic','mode','topicType','participants','stances','decision','stanceHistory'])&&
      peer.turn===r.turn&&peer.targetTurn===r.turn&&peer.phase==='in-turn'&&peer.topic===r.topic&&
      peer.mode==='tinyi'&&peer.topicType==='other'&&Array.isArray(peer.participants)&&peer.participants.includes(speaker)&&
      json(peer.participants)===json(h.attendees)&&obj(decision)&&decision.mode==='majority'&&decision.followedMajority===true&&
      json(decision)===json(peer.decision)&&only(meta,['proposer','proposerParty','sealStatus','sealedEdict'])&&
      line(speaker,80)&&meta.proposer===speaker&&meta.proposerParty===r.sourceParty&&meta.sealStatus==='blocked'&&
      only(seal,['id','topic','grade','sealStatus','status','body','sealTurn','chaoyiTrackId','sourceParty','opposingParties',
        'blockerParty','forced','isReissue','reissuedCount','sourceType','sourceClass','className','demandText','origin','relationEvidence'])&&
      seal.id===r.id&&seal.topic===r.topic&&seal.grade===r.grade&&seal.sealStatus==='blocked'&&seal.status==='blocked'&&
      seal.body===''&&seal.sealTurn===r.turn&&seal.chaoyiTrackId===r.chaoyiTrackId&&seal.sourceParty===r.sourceParty&&
      json(seal.opposingParties)===json(r.opposingParties)&&seal.blockerParty===r.blockerParty&&seal.forced===false&&
      seal.isReissue===false&&seal.reissuedCount===0&&!seal.sourceType&&!seal.sourceClass&&!seal.className&&
      !seal.demandText&&seal.origin===null&&json(seal.relationEvidence)==='[]';
  }
  // v2 从众议时另立一条廷议诏令，v3 之后的封驳不会撤销它。
  // 封驳当场凭同一票数对象绑定原号；存读后只认该号、对应原文和未执行的原回报册。
  function pendingDecision(g,r,peer,originalId){
    if (g._savedEdictTracker!=null||!list(g._edictTracker)||!peer||!obj(peer.decision)) return null;
    var prefix='廷议议定「'+r.topic+'」，裁决：',d=peer.decision;
    var matches=g._edictTracker.filter(function(t){
      return originalId&&t.id===originalId||typeof t.content==='string'&&t.content.startsWith(prefix);
    }),t=matches[0];
    if (matches.length!==1||!only(t,['id','content','category','turn','status','assignee','feedback','progressPercent',
        'source','topicType','followedMajority','stanceCounts','minorityDissent','outcomes',
        '_crossFactionChecked','_deliveryChecked','_deliveryStatus'])||
        !line(t.id,96)||t.turn!==r.turn||t.source!=='tinyi2'||t.category!=='廷议诏令'||t.topicType!=='other'||
        t.content!==prefix+d.direction||!['允行','否决','折中观望'].includes(d.direction)||
        t.status!=='pending'||t.progressPercent!==0||t.assignee!==''||t.followedMajority!==true||
        json(t.minorityDissent)!=='[]'||!obj(d.counts)||json(t.stanceCounts)!==json(d.counts)||
        g._edictTracker.some(function(x){return x!==t&&x.id===t.id;})||
        (originalId===undefined?t.stanceCounts!==d.counts:t.id!==originalId)) return null;
    if (t._deliveryChecked!==undefined||t._deliveryStatus!==undefined||t._crossFactionChecked!==undefined){
      if (t._crossFactionChecked!==true||t._deliveryChecked!==true||t._deliveryStatus!=='local') return null;
    }
    var outcomes=t.outcomes===undefined?[]:t.outcomes;
    if (!list(outcomes)||outcomes.length>24) return null;
    var reported='',prev=0;
    for (var i=0;i<outcomes.length;i++) {
      var row=outcomes[i];
      if (!only(row,['turn','edictId','content','category','status','reportedStatus','assignee','feedback',
          'progressPercent','nextStep','note','clauses','effects','coverage'])||
          !turn(row.turn)||row.turn<t.turn||row.turn>g.turn||row.turn<=prev||row.edictId!==t.id||
          row.category!==t.category||row.content!==t.content||row.status!=='pending'||row.assignee!==''||
          json(row.effects)!=='[]'||row.clauses!==undefined&&json(row.clauses)!=='[]') return null;
      if (row.coverage==='reported'&&row.reportedStatus==='pending'&&row.progressPercent===0&&line(row.feedback,160))
        reported=row.feedback;
      else if (row.coverage!=='missing'||row.progressPercent!==undefined||row.reportedStatus!==undefined) return null;
      prev=row.turn;
    }
    return t.feedback===reported?t:null;
  }
  function blocked(g,cy,r,h){
    var a=seats.get(cy);
    seats.delete(cy);
    var peer=g._courtRecords[g._courtRecords.indexOf(r)-1];
    if (!a||a.g!==g||a.turn!==g.turn||a.topic!==r.topic||r.topic!==cy.topic||cy.meta!=null||
        !a.session||a.session!==global.CY._ty2||a.meta!==a.session._publicMeta||a.meta.sealedEdict!==cy.sealedEdict||
        !minutes(r,h,peer,a.speaker)||peer.decision!==a.session.decision||peer.participants!==a.session.attendees||
        json(a.p)!==json(R.Civic.sovereign(g))||r.status!=='blocked'||r.decisionMode!=='majority'||
        h.reissuedCount!==0||!line(r.id,96)) return;
    var f=W.localLedgerOwner(),b=localParty(g,r.blockerParty,f);
    if (!b||b===a.proposer||localParty(g,r.sourceParty,f)!==a.proposer) return;
    var t=pendingDecision(g,r,peer);
    if (!t) return;
    h._publicHeld={ref:r.id,tracker:t.id,p:a.p,turn:a.turn,topic:a.topic,proposer:a.proposer,speaker:a.speaker,blocker:b,track:r.chaoyiTrackId};
  }
  function openMeeting(){
    var cy=global.CY;
    return !cy||cy.open!==false||cy.speaking||cy._ty3_settleCtx||cy._ty3_seal_ctx||
      global.document&&global.document.getElementById&&['ty3-preaudit-bg','ty3-seating-bg','ty3-draft-bg','ty3-seal-bg'].some(function(id){
        var el=global.document.getElementById(id);return el&&(el.isConnected||el.parentNode);
      });
  }
  function held(g,ref){
    var records=g._courtRecords,items=g._ccHeldItems,queue=g._pendingTinyiTopics===undefined?[]:g._pendingTinyiTopics;
    var ended=g._ccFinalBlockedItems===undefined?[]:g._ccFinalBlockedItems,res=g._courtResolutions===undefined?[]:g._courtResolutions;
    var p=R.Civic.sovereign(g),f=W.localLedgerOwner();
    if (!p||!f||openMeeting()||typeof global._ty3_buildChaoyiTrackId!=='function'||
        typeof global._ty3_heldTopicText!=='function'||typeof global._ty3_reissueLimit!=='function'||
        !list(records)||g._savedCourtRecords!=null||!list(items)||!list(queue)||queue.length>=4||
        [g.edicts,g.letters,g.qijuHistory,g.parties,g.classes,g.chars,g._edictTracker,g._turnReport,g.customPolicies].some(function(x){
          return x===items||x===queue;
        })||
        !list(ended)||!list(res)||new Set([items,records,ended,res,queue]).size!==5) return fail('须有本方散朝后的公议原册、留中和待议空位');
    var rows=records.filter(function(r){return r.id===ref;}),r=rows[0];
    if (rows.length!==1||!only(r,['id','turn','source','topic','status','sealStatus','grade','sourceParty','party',
        'opposingParties','blockerParty','sourceClass','className','demandText','sourceType','issueId','chaoyiTrackId',
        'decisionMode','at'])||!/^seal_\d+_\d+$/.test(ref)||!turn(r.turn)||r.turn>=g.turn||r.source!=='tinyi-stage6'||
        r.status!=='blocked'||r.sealStatus!=='blocked'||r.decisionMode!=='majority'||!line(r.topic,24)||/\s/.test(r.topic)||
        r.sourceParty!==r.party||r.sourceClass||r.className||r.demandText||r.sourceType||
        r.issueId!==r.chaoyiTrackId||r.chaoyiTrackId!==global._ty3_buildChaoyiTrackId(r.topic,r.party,r.grade,r.decisionMode,r.turn)||
        !Array.isArray(r.opposingParties)||!r.opposingParties.includes(r.blockerParty)) return fail('只认前轮公开提议后明确被封驳的原号');
    var src=localParty(g,r.party,f),opp=localParty(g,r.blockerParty,f);
    if (!src||!opp||src===opp||r.opposingParties.some(function(x){return x===r.party||!localParty(g,x,f);}))
      return fail('原两党现属不明');
    function same(x){
      return x.id===ref||x.sourceCourtId===ref||x.chaoyiTrackId===r.chaoyiTrackId||x.issueId===r.chaoyiTrackId||
        x._publicHeld&&x._publicHeld.ref===ref||x.reissuePayload&&samePayload(x.reissuePayload)||samePayload(x);
    }
    function samePayload(x){
      return x.chaoyiTrackId===r.chaoyiTrackId||[x.title,x.topic].some(function(t){
        return typeof t==='string'&&t.replace(/\s/g,'')===r.topic;
      });
    }
    var hits=items.filter(same),h=hits[0],limit=global._ty3_reissueLimit();
    var peer=records[records.indexOf(r)-1],origin=h&&h._publicHeld,speaker=origin&&origin.speaker;
    var t=origin&&line(origin.tracker,96)&&pendingDecision(g,r,peer,origin.tracker);
    if (!t) return fail('原廷议诏号缺失、归属不一或已有处置');
    if (hits.length!==1||items.indexOf(h)>=5||!minutes(r,h,peer,speaker)||
        records.filter(same).length!==2||records.some(function(x){return x!==r&&x!==peer&&same(x);})||
        queue.concat(res,ended).some(same)||!turn(limit)||h.reissuedCount!==0||h.finalBlocked!==false||
        !only(h,['topic','from','turn','blockedBy','sourceParty','opposingParties','decision','opts','meta','draftEdict',
          'grade','attendees','bench','tide','stances','chaoyiTrackId','reissuedCount','finalBlocked','_publicHeld'])||
        h.topic!==r.topic||h.chaoyiTrackId!==r.chaoyiTrackId||h.from!=='seal-blocked'||h.turn!==r.turn||
        h.sourceParty!==r.party||h.blockedBy!==r.blockerParty||h.grade!==r.grade||
        !obj(h.decision)||h.decision.mode!==r.decisionMode||!obj(h.opts)||h.opts.topic!==r.topic||
        h.opts.proposerParty&&h.opts.proposerParty!==r.party||h.opts.isReissue||h.opts.reissuedCount||
        json(h.opposingParties)!==json(r.opposingParties)||json(h.opts.opposingParties)!==json(r.opposingParties)||
        [h.opts,h.decision,h.draftEdict].some(function(x){return x&&(x.hidden||x.secret||x.private||x._secret||x.visibility&&x.visibility!=='public');})||
        json(h._publicHeld)!==json({ref:ref,tracker:t.id,p:p,turn:r.turn,topic:r.topic,proposer:src,speaker:speaker,blocker:opp,track:r.chaoyiTrackId})||
        global._ty3_heldTopicText(h)!==h.topic) return fail('留中与公议不符、已重提、已决或题名重复');
    return {before:'held',p:p,topic:h.topic,h:h,proof:[r,peer.decision,t,h._publicHeld,h.meta,limit,queue.length],
      text:'本方〔'+p.side+'〕公议封驳「'+h.topic+'」，尚在留中，仅可提上待议册一次'};
  }
  register('heldReissue','reissue_topics',
    '先看 heldReissue:前轮封驳号。只将本方首度公议留中题名重列待议，不开会、不采纳、不发诏。',
    {side:side},held,function(v,row){
      return row.side===v.p.side?{after:'queued',text:'留中「'+v.topic+'」重列待议，尚未复议'}:fail('请核本方');
    },function(g,v,t,row){
      var h=v.h,rest=g._ccHeldItems.filter(function(x){return x!==h;}),expected=(g._pendingTinyiTopics||[]).slice();
      var payload={topic:h.topic,isReissue:true,previousSealStatus:'blocked',reissuedFromTurn:h.turn,
        reissuedCount:1,chaoyiTrackId:h.chaoyiTrackId,sourceCourtId:row.ref};
      expected.push({topic:h.topic,isReissue:true,reissuePayload:payload,reissuedCount:1,source:'referee'});
      var result=json([rest,expected]);
      g._ccHeldItems.splice(g._ccHeldItems.indexOf(h),1);
      global._ty3_queueReissue(h.topic,payload,1,'referee');
      return json([g._ccHeldItems,g._pendingTinyiTopics])===result||'留中与待议未同时移案';
    });
  R.Civic.heldReissue.seated=seating;
  R.Civic.heldReissue.opened=opened;
  R.Civic.heldReissue.blocked=blocked;

  // 国策与诏效是两本账。只在原效力引擎已按本轮废止明诏撤销旧诏时，移除该原令确实立过的国策。
  function completedPolicy(t,p){
    var x=t.efficacy,rows=t.outcomes;
    if (p.kind==='dispatch'||t.status!=='completed'||t.progressPercent!==100||!line(t.feedback,160)||
        !list(rows)||rows.length!==1||!only(x,['judgedTurn','judgedBy','state','history','digest','endedTurn','endedBy','endedReason'])||
        x.judgedBy!=='ai'||x.judgedTurn!==t.turn||json(x.history)!=='[]') return false;
    var r=rows[0];
    if (r.turn!==t.turn||r.edictId!==t.id||r.content!==t.content||r.category!==t.category||r.coverage!=='reported'||
        r.reportedStatus!=='completed'||r.status!==t.status||r.feedback!==t.feedback||r.progressPercent!==100||
        r.assignee!==''||json(r.effects)!=='[]'||json(r.clauses)!=='[]'||r.unmatched) return false;
    return p.kind==='enact'?x.state==='revoked'&&x.endedReason==='新诏废止'&&line(x.endedBy,96):
      x.state==='one_off'&&x.endedTurn==null&&x.endedBy==null&&x.endedReason==null;
  }
  function singlePolicy(g,item){
    return list(g.customPolicies)&&g.customPolicies.length<=30&&g.customPolicies.includes(item)&&
      line(item.id,100)&&/^custom_[A-Za-z0-9_-]+$/.test(item.id)&&item.category==='general'&&
      !g.customPolicies.some(function(x,i,rows){
        return rows.indexOf(x)!==i||!line(x.name,80)||!line(x.id,100)||x!==item&&
          [x.name,x.id].some(function(key){return key===item.name||key===item.id;});
      });
  }
  function policyLink(cp,p){
    return {id:cp.id,edictId:p.id,actor:p.actor,side:p.side,policy:p.name,turn:p.turn};
  }
  function admitted(g,e,edicts,cp){
    if (!obj(e)||!e._governanceOrigin||e._governanceOrigin.kind!=='enact'||e.turn!==g.turn||
        !obj(edicts)||edicts.decree!==e.text||['political','military','diplomatic','economic','other'].some(function(k){return !!edicts[k];})||
        !obj(cp)||!only(cp,['id','name','category','turn'])||!singlePolicy(g,cp)||cp.turn!==g.turn) return;
    var a=original(g,e.id);
    if (a&&a.p.kind==='enact'&&a.p.name===cp.name&&g.edicts.includes(e)) cp._admission=policyLink(cp,a.p);
  }
  function independent(tree,cp){
    return list(tree)&&!tree.some(function(rule){
      if ([rule.name,rule.id].includes(cp.name)||[rule.name,rule.id].includes(cp.id)) return true;
      return rule.prerequisites!=null&&(!Array.isArray(rule.prerequisites)||rule.prerequisites.some(function(k){
        return typeof k!=='string'||k===cp.name||k===cp.id;
      }));
    });
  }
  function repeal(g,ref){
    var b=original(g,ref,true),tree=global.P.mechanicsConfig&&global.P.mechanicsConfig.policyTree;
    if (!b||b.p.turn!==g.turn||b.p.kind!=='repeal'||!list(g.customPolicies)||g._savedCustomPolicies!=null||
        g._savedEdictTracker!=null||!R.Civic.canReport(g,'_lastPolicyRemoval',g.turn))
      return fail('只据本轮单独颁行的废止文教国策原诏及其实际效力账');
    var cp=g.customPolicies.find(function(x){return x.name===b.p.name;});
    if (!cp||!only(cp,['id','name','category','turn','_admission'])||!singlePolicy(g,cp)||!obj(cp._admission)||
        !turn(cp.turn)||cp.turn>=g.turn||!independent(tree,cp)||!Array.isArray(g.edicts)||
        g.edicts.some(function(e){return e.turn>=cp.turn&&e.id!==ref&&e.id!==cp._admission.edictId&&
          typeof e.text==='string'&&e.text.includes(cp.name)&&
          (e.status!=='draft'||g._edictTracker.some(function(t){return t.id===e.id;}));}))
      return fail('原国策来源、名称或制度依赖不能确证');
    var a=original(g,cp._admission.edictId,true),engine=TM.EdictEfficacy;
    if (!a||!engine||a.p.kind!=='enact'||a.p.turn!==cp.turn||a.p.name!==cp.name||a.p.actor!==b.p.actor||
        a.p.side!==b.p.side||json(cp._admission)!==json(policyLink(cp,a.p))||a.t.efficacy.endedTurn!==g.turn||
        a.t.efficacy.endedBy!==ref||engine.stateOf(a.t)!=='revoked'||engine.isCurrent(a.t,g.turn)||
        engine.stateOf(b.t)!=='one_off'||g._edictTracker.some(function(t){
          return t!==a.t&&t.efficacy&&t.efficacy.endedBy===ref;
        })) return fail('立策与撤销没有一一对应的原诏和效力核证');
    return {cp:cp,p:b.p,before:cp.name,proof:[cp,a.proof,b.proof,tree,g._lastPolicyRemoval],
      text:'本方〔'+b.p.side+'〕废止原诏已生效，国策册尚列「'+cp.name+'」，仅可勾销本项'};
  }
  register('policyRepeal','policy_changes',
    '先看 policyRepeal:本轮废止诏号。只注销已有双诏、入册和原效力撤销记录的单项文教国策，不代作废止决定。',
    {side:side},repeal,function(v,row){
      return row.side===v.p.side?{after:'removed',dir:-1,text:'国策册勾销「'+v.cp.name+'」'}:fail('请核原颁行方');
    },function(g,v){
      var next=json(g.customPolicies.filter(function(x){return x!==v.cp;}));
      var prior=json([g.edicts,g._edictTracker,g.qijuHistory,g.guoku,g._turnReport]);
      if (!TM.Endturn.AI.apply.landPolicyRemoval(g,v.cp.name,v.cp)) return '原国策未移除';
      g._lastPolicyRemoval=g.turn;
      return next===json(g.customPolicies)&&prior===json([g.edicts,g._edictTracker,g.qijuHistory,g.guoku,g._turnReport])||
        '国策与效力账不一致';
    });
  R.Civic.policyRepeal.admitted=admitted;

})(typeof window!=='undefined'?window:globalThis);
