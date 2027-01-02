// 宗藩账。实际宗主只记在藩属的 liege 上。名单、地块呈现和本期适用率都不能反过来确立宗藩。
(function(global) {
  'use strict';
  var T=global.TM;
  var own = function(a,k){return Object.prototype.hasOwnProperty.call(a,k);};
  function decimal(raw) {
    if (typeof raw==='string' && /^(?:\d+\.?\d*|\.\d+)$/.test(raw.trim())) raw=Number(raw);
    return Number.isFinite(raw) ? raw : null;
  }
  // 编辑器、旧档允许明确 0 和剧本自定细率（如 4%）；新约照裁判的 5 至 80 整数百分点。
  function rate(raw, negotiated) {
    var n=decimal(raw);
    if (n==null || n<0 || n>.8) return null;
    if (negotiated && (n<.05 || Math.abs(n*100-Math.round(n*100))>1e-9)) return null;
    return n;
  }
  function side(g,key) {
    if (!g || !Array.isArray(g.facs)) return null;
    var x=_relationEndpoint(g,key);
    if (!x || x.strength<0 || !x.name) return null;
    return g.facs.filter(function(f){return f && f.name===x.name;}).length===1 ? x : null;
  }
  function lord(g,f) { return f && f.liege ? side(g,f.liege) : null; }
  function subjects(g,f) {
    if (!f || !f.name || side(g,f)!==f) return [];
    return g.facs.filter(function(s) {
      return s && s!==f && s.liege===f.name && side(g,s)===s;
    });
  }
  function bind(g,f) {
    Object.defineProperty(f,'vassals',{configurable:true,enumerable:false,get:function() {
      return Object.freeze(subjects(g,this).map(function(s){return s.name;}));
    }});
  }
  function restore(g) {
    if (!g || !Array.isArray(g.facs)) return;
    g.facs.forEach(function(f) {
      if (f && !Object.prototype.propertyIsEnumerable.call(f,'vassals')) bind(g,f);
    });
  }
  function chain(g,start) {
    var out=[],seen=new Set(),cur=side(g,start);
    while(cur && cur.liege && !seen.has(cur)) {
      seen.add(cur);cur=lord(g,cur);
      if (cur) out.push(cur.name);
    }
    return out;
  }
  function era(g,f,cfg) {
    if (!f) return null;
    if (f.eraState && typeof f.eraState==='object') return f.eraState;
    var e=g.eraState;
    if (!e) return null;
    var ref=e.factionId || e.ownerFactionId || e.factionName;
    var owner=ref ? side(g,ref) : _tmPlayerFaction(g,cfg);
    return owner===f ? e : null;
  }
  function control(e) {
    var n=e && decimal(e.centralControl);
    return n!=null && n>=0 && n<=1 ? n : null;
  }
  function template(cfg,key) {
    var types=cfg && cfg.vassalSystem && cfg.vassalSystem.vassalTypes;
    if (!key || !Array.isArray(types)) return null;
    var matches=types.filter(function(t){return t && t.name===key;});
    return matches.length===1 ? matches[0] : null;
  }
  function normal(g,f,owner,type,custom,cfg) {
    var t=template(cfg,custom), n=t ? rate(t.tributeRate) : null;
    var cc=control(era(g,owner,cfg));
    if (n===null) n=cc==null ? .3 : .2+.4*cc;
    if (type==='tributary' || type==='chaogong') return Math.min(n,.15);
    if (type==='jimi' || type==='tusi') return Math.min(n,.10);
    return n;
  }
  function ruler(g,f) {
    if (!f || !Array.isArray(g.chars)) return null;
    var ids=[f.leaderCharacterId,f.leaderId,f.leaderInfo && f.leaderInfo.id].filter(function(i){return i!=null && i!=='';}).map(String);
    if (new Set(ids).size>1) return null;
    var label=f.leader || f.leaderName || f.ruler || f.leaderInfo && f.leaderInfo.name;
    if (!ids.length && !label) return null;
    var rows=g.chars.filter(function(c) {
      if (!c || c.alive===false || c.dead===true) return false;
      if (ids.length) return c.id!=null && String(c.id)===ids[0];
      return c.name===label && (!c.factionId && !c.faction || _tmFactionResolve(g,c.factionId || c.faction)===f);
    });
    return rows.length===1 ? rows[0] : null;
  }
  function issue(g,f,reason,previous) {
    if (!g._vassalImportIssues) g._vassalImportIssues=[];
    var item={vassal:f.name,reason:reason,previous:previous};
    if (!g._vassalImportIssues.some(function(i){return JSON.stringify(i)===JSON.stringify(item);})) g._vassalImportIssues.push(item);
  }
  function clean(f) {
    f.liege=null; f.relationType=null; f.vassalType=null;
    delete f.liegeId;delete f.tributeRate;delete f._effectiveTributeRate;delete f._tributeUnconfirmed;
    delete f.loyaltyToLiege;delete f.rebellionRisk;
  }
  function state(g,f) {
    if (f._tributeUnconfirmed) return null;
    return rate(f.tributeRate);
  }
  function seed(g,cfg) {
    var relations=cfg && cfg.vassalSystem && cfg.vassalSystem.vassalRelations;
    if (Array.isArray(relations)) relations.forEach(function(rec) {
      if (!rec || !rec.vassal || !rec.liege) return;
      var f=side(g,rec.vassal), l=side(g,rec.liege);
      if (!f || !l) return; // 人物称号和组织不能互换，亦不从关系颜色、授封地块造直属关系。
      if (f.liege && f.liege!==l.name) issue(g,f,'剧本另列宗主，仍沿用原开局顺序，名分待核',f.liege);
      f.liege=l.name;
      f.vassalType=rec.vassalType || null;
      f.relationType=rec.relationType || 'vassal';
      if (rec.tributeRate!=null) f.tributeRate=rec.tributeRate;
      else delete f.tributeRate;
      var leader=ruler(g,f);
      if (leader && Number.isFinite(rec.loyalty)) leader.loyalty=rec.loyalty;
    });
    migrate(g,cfg);
  }
  function migrate(g,cfg) {
    if (!g || !Array.isArray(g.facs)) return;
    var invalid=new Map();
    g.facs.forEach(function(f) {
      if (!f) return;
      if (f.liege==null && !own(f,'liege') && f.liegeId) {
        var identified=side(g,f.liegeId);
        if (identified) f.liege=identified.name;
        else issue(g,f,'旧宗主编号失效',f.liegeId);
      }
      delete f.liegeId;
      if (Object.prototype.propertyIsEnumerable.call(f,'vassals') && Array.isArray(f.vassals)) {
        f.vassals.forEach(function(n) {
          var v=side(g,n);
          if (!v || v.liege!==f.name) issue(g,v || f,'反向旧名单不作建属依据',{liege:f.name,vassal:n});
        });
      }
      bind(g,f);
      delete f.vassalIds; delete f._effectiveTributeRate;
      if (!f.liege) return;
      var l=lord(g,f);
      if (!l || !side(g,f)) invalid.set(f,'宗主已亡或身份不能唯一确认');
      else if (l===f || chain(g,l).includes(f.name)) invalid.set(f,'自奉或宗藩成环');
    });
    invalid.forEach(function(reason,f) {
      issue(g,f,reason,{liege:f.liege,relationType:f.relationType,vassalType:f.vassalType,tributeRate:f.tributeRate});
      clean(f);
    });
    g.facs.forEach(function(f) {
      if (!f || !f.liege) return;
      if (!f.relationType) f.relationType='vassal';
      if (f._tributeUnconfirmed) return;
      if (f.tributeRate==null) f.tributeRate=normal(g,f,lord(g,f),f.relationType,f.vassalType,cfg);
      var n=rate(f.tributeRate);
      if (n==null) {
        issue(g,f,'旧贡率无法辨认，未确认前不计贡',String(f.tributeRate));
        delete f.tributeRate;f._tributeUnconfirmed=true;
      } else f.tributeRate=n;
    });
    refresh(g,cfg);
  }

  // 真实授职或地方其他授权保留。旧派生条目既有宗主又把本方记作持有者，没有独立授封来源。
  function isDerived(a,f) {
    if (!a || !a.type || a._fromLiege) return true;
    if (a.source || a.appointedBy || a.title || a.grantId || a.grantedTurn!=null) return false;
    if (a.type==='zhixia') return false;
    return !!(f && a.holder===f.name && a.suzerain &&
      Object.keys(a).every(function(k){return ['type','subtype','loyalty','tributeRate','suzerain','holder'].includes(k);}));
  }
  function derive(g,d,f,playerName) {
    if (d && !isDerived(d.autonomy,f)) return d.autonomy;
    var a={type:'zhixia',subtype:null,holder:null,suzerain:null,loyalty:100,tributeRate:0};
    if (!f) return a;
    var l=lord(g,f);
    if (!l || l===f) { if (f.name!==playerName) a.type=null; else a._fromLiege=true; return a; }
    var type=f.relationType;
    a.type=type==='tributary' || type==='chaogong' ? 'chaogong' :
      type==='jimi' || type==='tusi' ? 'jimi' : type==='fanzhen' ? 'fanzhen' : 'fanguo';
    if (a.type==='fanguo') a.subtype=f.fiefSubtype || 'nominal';
    a.holder=f.name; a.suzerain=l.name; a._fromLiege=true;
    a.loyalty=Number.isFinite(f.loyaltyToLiege) ? f.loyaltyToLiege : 60;
    a.tributeRate=state(g,f);
    return a;
  }
  function walk(g,cfg,only,visit) {
    if (!g.adminHierarchy) return;
    var player=_tmPlayerFaction(g,cfg),seen=new Set();
    function scan(list,f) {
      if (!Array.isArray(list)) return;
      list.forEach(function(d) {
        if (!d || seen.has(d)) return;
        seen.add(d);visit(d,f,player);
        scan(d.divisions,f);scan(d.children,f);
      });
    }
    Object.keys(g.adminHierarchy).forEach(function(k) {
      var branch=g.adminHierarchy[k];
      if (!branch) return;
      var f=side(g,branch.factionId) || side(g,branch.name) || (k==='player' ? player : side(g,k));
      if (f && (!only || f===only)) scan(branch.divisions,f);
    });
  }
  function refresh(g,cfg,only) {
    walk(g,cfg,only,function(d,f,p) {
      var next=derive(g,d,f,p && p.name);
      if (next!==d.autonomy) d.autonomy=next;
    });
  }
  function release(g,f,cfg) {
    if (!f || (!f.liege && !f.liegeId)) return false;
    var old=lord(g,f);
    clean(f); bind(g,f);
    if (old) bind(g,old);
    refresh(g,cfg,f);
    return true;
  }
  function atomic(g,f,cfg,act) {
    var before=Object.getOwnPropertyDescriptors(f),views=[],autonomies=[];
    g.facs.forEach(function(x){if(x)views.push([x,Object.getOwnPropertyDescriptor(x,'vassals')]);});
    walk(g,cfg,f,function(d){autonomies.push([d,Object.getOwnPropertyDescriptor(d,'autonomy')]);});
    function undo() {
      Object.keys(f).forEach(function(k){if (!own(before,k)) delete f[k];});
      Object.defineProperties(f,before);
      views.forEach(function(pair){ if(pair[1]) Object.defineProperty(pair[0],'vassals',pair[1]); else delete pair[0].vassals; });
      autonomies.forEach(function(pair){ if(pair[1]) Object.defineProperty(pair[0],'autonomy',pair[1]); else delete pair[0].autonomy; });
    }
    try { var result=act(); if (result!==true) undo(); return result; }
    catch(e) { undo();throw e; }
  }

  function exempt(g,f) {
    var current=ruler(g,f);
    return !!(current && Array.isArray(current.titles) && current.titles.some(function(t) {
      return t && Array.isArray(t.privileges) && t.privileges.includes('tax_exempt');
    }));
  }
  function effective(g,f,cfg) {
    var owner=lord(g,f);
    if (!owner || f._tributeUnconfirmed) return null;
    var agreed=state(g,f);
    if (agreed==null && f.tributeRate==null) agreed=normal(g,f,owner,f.relationType,f.vassalType,cfg);
    if (agreed==null) return null;
    if (agreed===0 || exempt(g,f)) return 0;
    var cc=control(era(g,owner,cfg)), ch=ruler(g,f);
    if (cc!=null && cc>.7) return Math.min(.8,agreed*1.1);
    if (cc!=null && cc<.3 && ch && Number.isFinite(ch.loyalty) && ch.loyalty<50) return Math.min(agreed,Math.max(.05,agreed*.7));
    return agreed;
  }
  function label(g,f) {
    if (!f || !f.liege) return '';
    var n=state(g,f), agreed=n==null ? '贡率未定' : '贡'+Math.round(n*100)+'%';
    return exempt(g,f) ? '免贡（原约'+agreed+'）' : agreed;
  }
  // 仍供旧系统作估数，不是可支用的公库余额。计个人头衔免贡；只沿有效、唯一的臣→主边回溯。
  function income(g,f,cfg,seen) {
    if (!f || seen.has(f)) return 0;
    seen.add(f);
    var base=cfg.economyConfig && decimal(cfg.economyConfig.baseIncome);
    if (base==null) base=100;
    var total=base*(Array.isArray(f.territories) && f.territories.length ? f.territories.length : 1);
    if (cfg.buildingSystem && cfg.buildingSystem.enabled) {
      var extra=applyBuildingEffectsToFaction(f);
      if (extra && Number.isFinite(extra.income)) total+=extra.income;
    }
    subjects(g,f).forEach(function(sub) {
      var n=effective(g,sub,cfg);
      if (n!=null && n>0) total+=income(g,sub,cfg,seen)*n;
    });
    return total;
  }

  // 战前即锁定原双方。战争与断属要么同成，要么同退；不借叛乱替两方毁掉仍有效的约。
  function rebel(f,l,ch,config,commit,publish) {
    var row={attacker:f.name,defender:l.name,casusBelli:'rebellion',reason:f.name+'反叛'+l.name};
    var result=T.AIChange.WriteGuards.runAtomicMutation(function() {
      var ret=commit(row);
      if (ret!==true) return {ok:false,reason:ret};
      if (config.autoBreakVassalage!==false && !release(GM,f,P)) return {ok:false,reason:'未能解除宗藩'};
      var bonus=Number.isFinite(config.rebelMoraleBonus) ? config.rebelMoraleBonus : 10;
      (GM.armies || []).forEach(function(a) {
        if (a && side(GM,a.factionId || a.faction)===f) {
          a.morale=Math.max(0,Math.min(100,(Number.isFinite(a.morale)?a.morale:50)+bonus));
        }
      });
      recordVassalRebellion(f,l,ch);
      return {ok:true};
    });
    if (!result.ok) {
      addEB('封臣危机',f.name+'反叛'+l.name+'未能立战，宗藩未动：'+
        (result.reason==='breach not declared' ? '仍有约在，未明言背约' : result.reason));
      return false;
    }
    publish(row);
    addEB('叛乱',f.name+'首领'+ch.name+'举旗反叛'+l.name+'，忠诚'+ch.loyalty);
    return true;
  }
  function loyaltyAndRevolt(g,f,l,cfg) {
    var ch=ruler(g,f);
    if (!ch || !Number.isFinite(ch.loyalty)) return;
    var e=era(g,l,cfg), cc=control(e), stage=e && e.dynastyPhase, ms=_getDaysPerTurn()/30;
    if (cc!=null && cc>.7) adjustCharacterLoyalty(ch,ms,'中央集权增强，封臣归心',{source:'feudal-centralization-drift',oncePerTurn:true});
    else if (cc!=null && cc<.3) adjustCharacterLoyalty(ch,-ms,'中央集权偏弱，封臣离心',{source:'feudal-centralization-drift',oncePerTurn:true});
    if (stage==='decline' || stage==='collapse') adjustCharacterLoyalty(ch,-ms,'王朝衰落期封臣离心',{source:'feudal-dynasty-decline-drift',oncePerTurn:true});
    var signs=T.Referee && T.Referee.Signs;
    if (signs && signs.on()) return; // 裁判开着（规划稿 0.7）：反不反由裁判判，条件见 signs()
    var t=template(cfg,f.vassalType), threshold=t && Number.isFinite(t.rebellionThreshold) ? t.rebellionThreshold : 25;
    var config=cfg.vassalSystem && cfg.vassalSystem.rebellionConfig;
    if (!config) config={};
    var period=Number.isFinite(config.checkIntervalMonths) ? config.checkIntervalMonths : 3;
    if (!(period>0)) return;
    var interval=turnsForMonths(period);
    if (ch.loyalty<threshold && (interval<=1 || g.turn%interval===0)) {
      var chance=(Number.isFinite(config.baseChancePerYear)?config.baseChancePerYear:.6)*getTimeRatio()*(period/12);
      if (Number.isFinite(ch.ambition)) chance+=(ch.ambition/100)*(Number.isFinite(config.boldnessWeight)?config.boldnessWeight:.15);
      chance+=(threshold-ch.loyalty)*.01;
      if (random()<Math.min(.95,Math.max(.05,chance))) {
        T.Endturn.AI.apply.resolveVassalRebellion(f,l,ch,config);
      } else addEB('封臣危机',f.name+'首领'+ch.name+'忠诚度仅'+ch.loyalty+'，有叛乱倾向（本回合未发生）');
    } else if (ch.loyalty<threshold+10 && (cc!=null && cc<.4 || stage==='decline')) {
      addEB('封臣动态',f.name+'封臣'+ch.name+'忠诚度'+ch.loyalty+'，局势不稳');
    }
  }
  /** 裁判看的：哪家藩属的首领离心到什么地步。离心的在前 @returns {string[]} */
  function signs(g,cfg) {
    if (!g || !Array.isArray(g.facs)) return [];
    return g.facs.map(function(f) {
      var l=f && f.liege ? lord(g,f) : null, ch=l && ruler(g,f);
      if (!ch || !Number.isFinite(ch.loyalty)) return null;
      var t=template(cfg||{},f.vassalType), line=t && Number.isFinite(t.rebellionThreshold) ? t.rebellionThreshold : 25, gap=ch.loyalty-line;
      if (gap>=15) return null;
      var e=era(g,l,cfg||{}), cc=control(e);
      return {gap:gap,text:f.name+'（宗主'+l.name+'，'+label(g,f)+'）首领'+ch.name+' 忠诚 '+Math.round(ch.loyalty)+
        (gap<0 ? '，低过会起兵的线 '+line : '，离会起兵的线 '+line+' 不远')+(Number.isFinite(ch.ambition) ? '，野心 '+Math.round(ch.ambition) : '')+
        (Number.isFinite(f.strength) && Number.isFinite(l.strength) ? '；国力 '+Math.round(f.strength)+' 对 '+Math.round(l.strength) : '')+(cc!=null && cc<.4 ? '；宗主政令不灵' : '')};
    }).filter(Boolean).sort(function(a,b) { return a.gap-b.gap; }).map(function(x) { return x.text; });
  }
  function monthly(g,cfg) {
    if (!g || !Array.isArray(g.facs)) return;
    migrate(g,cfg);
    // 原子操作失败可能重建名册，下一笔不能拿着回滚前的引用落账。
    var queue=g.facs.filter(function(f){return f && !!f.liege;}).map(function(f){return f.name;});
    queue.forEach(function(key) {
      var f=side(g,key), l=lord(g,f);
      if (f && l) loyaltyAndRevolt(g,f,l,cfg);
    });
    // 此处不接公库、国库或新财政账。仅兼容双方本来就有旧估数的对称调整，绝不造出单端收付。
    queue.forEach(function(key) {
      var f=side(g,key), l=lord(g,f);
      if (!f || !l || !Number.isFinite(f.money) || !Number.isFinite(l.money)) return;
      var ratio=effective(g,f,cfg);
      if (ratio==null || ratio<=0) return;
      var amount=Math.round(income(g,f,cfg,new Set())*ratio);
      if (!Number.isFinite(amount) || amount<=0 || amount>f.money) return;
      if (!Number.isFinite(l.money+amount) || !Number.isFinite(f.money-amount)) return;
      f.money-=amount;
      l.money+=amount;
    });
  }

  T.Vassals={effective:effective,label:label,monthly:monthly,signs:signs,rebellion:rebel,income:income,rate:rate,side:side,lord:lord,subjects:subjects,bind:bind,chain:chain,era:era,control:control,
    template:template,normal:normal,ruler:ruler,agreed:state,seed:seed,migrate:migrate,
    derive:derive,refresh:refresh,release:release,atomic:atomic};
  if (!T.WorldRestoreViews) T.WorldRestoreViews={};
  T.WorldRestoreViews.vassals=restore;
})(window);
