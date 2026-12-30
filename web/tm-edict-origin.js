// tm-edict-origin.js — 附了原意的诏书：这道诏是谁、以什么身份颁的，附的那件事眼下还办不办得成（TM.EdictOrigin）
//
// 玩家颁行润色稿时可以附一句原意（取士名额、立文教国策、废文教国策、发某处某人核查乡学；tm-edict-confirmed-intent.js）。
// 这里只核对出处：颁诏的是不是本方在任的首领，诏稿、起居注、收诏册是不是同一道，收件人在不在册、在哪一州。只读，不落账：
//   立国策由收诏那段（tm-endturn-prep.js）当场入册；别的几样把附的原意摆进裁判案单，由裁判照数落账（tm-referee-orders.js）。
(function(global) {
  'use strict';
  var TM=global.TM,W=TM.Referee.Writes;
  function obj(v){return v!=null&&typeof v==='object'&&!Array.isArray(v);}
  function line(s,n){return typeof s==='string'&&s&&s.length<=n&&s===s.trim()&&!/[<>\u0000-\u001f]/.test(s);}
  function list(v){return Array.isArray(v)&&v.every(obj);}
  function only(v,keys){return obj(v)&&Object.keys(v).every(function(k){return keys.includes(k);});}
  function json(v){return JSON.stringify(v);}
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

  function validQuota(v){return Number.isSafeInteger(v)&&v>=50&&v<=1500;}
  // 颁诏的人：玩家扮的，本方在任的首领
  function sovereign(g){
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
  // 科举名额：诏上附的原数、新数，和现行章程对得上。不是地方解额
  function quota(g,e){
    var hasIntent=Object.prototype.hasOwnProperty.call(e,'_confirmedEdictIntent');
    var pick=hasIntent&&TM.EdictConfirmedIntent?.read(g,e);
    // Legacy editions are read only through an existing _examPlacesOrigin.
    var m=!hasIntent&&/^诏准下科取士名额由([1-9]\d{1,3})人调至([1-9]\d{1,3})人。$/.exec(e.text);
    if (e.status!=='promulgated'||e.turn!==g.turn||
        (hasIntent?pick?.kind!=='quota':!m||m[0]!==e.text)) return null;
    var k=global.P&&global.P.keju,from=hasIntent?pick.from:Number(m[1]),to=hasIntent?pick.to:Number(m[2]);
    if (!obj(k)||k.enabled!==true||k.currentExam!=null||k.currentEnke!=null||k.quotaPerExam!==from||
        !validQuota(from)||!validQuota(to)||from===to||g._savedKeju!=null||
        k._quotaBaseline!=null&&!(Number.isFinite(k._quotaBaseline)&&k._quotaBaseline>=50&&k._quotaBaseline<=1500)) return null;
    var p=sovereign(g);
    return p&&{actor:p.actor,side:p.side,ref:e.id,from:from,to:to};
  }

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
    if (!e||e.source!=='polish'||e.status!=='promulgated'||!turn(e.turn)||!line(e.time,80)||
        !line(e.id,96)||!/^edict-\d+-\d+-[1-9]\d*$/.test(e.id)||e.id.split('-')[1]!==String(e.turn)||
        !turn(e.polishVersion)||e.id.split('-')[3]!==String(e.polishVersion)||
        !['典雅','简洁','华丽','白话'].includes(e.styleLabel)||
        json(e._chainEffects)!=='[]'||json(e.buildingOrderRefs)!=='[]'||e.buildingBindingText!=='') return null;
    var hasIntent=Object.prototype.hasOwnProperty.call(e,'_confirmedEdictIntent');
    var sub=hasIntent?TM.EdictConfirmedIntent?.read(g,e):line(e.text,80)&&subject(e.text);
    var p=sub&&['enact','repeal','dispatch'].includes(sub.kind)&&sovereign(g);
    if (!p) return null;
    var origin={actor:p.actor,side:p.side,id:e.id,turn:e.turn,time:e.time,kind:sub.kind,name:sub.name};
    if (sub.kind==='dispatch'){
      var who=W.find('char',sub.name).it;
      if (!who||who.name!==sub.name||!line(who.id,96)||W.find('char',who.id).it!==who||
          hasIntent&&(who.id!==sub.toId||who.location!==sub.location)||who.isPlayer||
          !who.alive||who.dead||who._fakeDeath||who.crossFaction||who.factionId!==p.side||
          !line(who.location,120)||W.find('char',who.id,p.side).it!==who) return null;
      origin.toId=who.id;
      origin.location=who.location;
    }
    if(hasIntent&&sub.kind==='repeal'){origin.policyId=sub.policyId;origin.enactId=sub.enactId;}
    return origin;
  }
  function original(g,id){
    if (!list(g.edicts)||!list(g.qijuHistory)||!list(g._edictTracker)) return null;
    var rows=g.edicts.filter(function(e){return e.id===id;}),e=rows[0];
    if (rows.length!==1||!only(e,['id','buildingOrderRefs','buildingBindingText','turn','time','text','status',
        'source','style','styleLabel','polishVersion','_chainEffects','_governanceOrigin','_confirmedEdictIntent'])||
        g.edicts.some(function(x){return x!==e&&x.turn===e.turn&&(x.status==='promulgated'||x.polishVersion===e.polishVersion);})) return null;
    var p=declaration(g,e);
    if (!p||json(p)!==json(e._governanceOrigin)) return null;
    var records=g.qijuHistory.filter(function(x){return x._edictRef===id;}),q=records[0];
    if (records.length!==1||!only(q,['turn','time','category','content','_edictRef'])||q.turn!==e.turn||
        q.time!==e.time||q.category!=='诏令'||
        q.content!=='【诏书·颁行天下·第'+e.polishVersion+'次润色·'+e.styleLabel+'】\n'+e.text) return null;
    var matches=g._edictTracker.filter(function(x){return x.id===id||x.turn===e.turn&&x.category==='诏书';}),t=matches[0];
    var fields=['id','content','category','turn','status','assignee','feedback','progressPercent',
      'lastSubmittedTurn','_crossFactionChecked','_deliveryChecked','_deliveryStatus'];
    if (p.kind==='dispatch') fields=fields.concat(['_remoteTargets','_letterIds']);
    if (matches.length!==1||!only(t,fields)||t.id!==id||t.content!==e.text||t.category!=='诏书'||
        t.turn!==e.turn||t.assignee!==''||t.status!=='pending'||t.feedback!==''||t.progressPercent!==0||
        t.lastSubmittedTurn!==e.turn||t._crossFactionChecked!==true||t._deliveryChecked!==true||
        t._deliveryStatus!==(p.kind==='dispatch'?'sending':'local')) return null;
    return p;
  }
  // 收件人在本方哪一州：和颁诏的不在一处才算发
  function province(g,loc,f){
    var map=g.mapData,m=global.TMMapLocations;
    if (!line(loc,120)||!map||!list(map.regions)||!m||!m.placeRegionIds) return null;
    var ids=m.placeRegionIds(loc,g);
    if (!Array.isArray(ids)||ids.length!==1) return null;
    var cells=map.regions.filter(function(x){return x.id===ids[0];});
    return cells.length===1&&W.mapAuthority(cells[0],map,f)?ids[0]:null;
  }
  function recipient(g,p,id){
    if (!line(id,96)||!Array.isArray(g.chars))return null;
    var a=W.find('char',p.actor).it,f=W.localLedgerOwner(),rows=g.chars.filter(x=>x?.id===id),who=rows[0];
    if(rows.length!==1||!a||!f||f.id!==p.side||!who||!line(who.name,120)||!line(who.location,120)||
       W.find('char',who.name).it!==who||W.find('char',id,p.side).it!==who||who.isPlayer||
       !who.alive||who.dead||who._fakeDeath||who.crossFaction||who.factionId!==p.side||
       [who.faction,who.factionName].some(v=>v&&v!==f.name&&v!==f.id))return null;
    var from=province(g,a.location,f),to=province(g,who.location,f);
    return from&&to&&from!==to?{kind:'dispatch',name:who.name,toId:who.id,location:who.location,region:to}:null;
  }

  // 新入册的国策记下出自哪道诏，日后废止照这个认
  function singlePolicy(g,item){
    return list(g.customPolicies)&&g.customPolicies.length<=30&&g.customPolicies.includes(item)&&
      line(item.id,100)&&/^custom_[A-Za-z0-9_-]+$/.test(item.id)&&item.category==='general'&&
      !g.customPolicies.some(function(x,i,rows){
        return rows.indexOf(x)!==i||!line(x.name,80)||!line(x.id,100)||x!==item&&
          [x.name,x.id].some(function(key){return key===item.name||key===item.id;});
      });
  }
  function admitted(g,e,edicts,cp){
    if (!obj(e)||!e._governanceOrigin||e._governanceOrigin.kind!=='enact'||e.turn!==g.turn||
        !obj(edicts)||edicts.decree!==e.text||
        (!TM.EdictConfirmedIntent?.read(g,e)&&['political','military','diplomatic','economic','other'].some(function(k){return !!edicts[k];}))||
        !obj(cp)||!only(cp,['id','name','category','turn'])||!singlePolicy(g,cp)||cp.turn!==g.turn) return;
    var a=original(g,e.id);
    if (a&&a.kind==='enact'&&a.name===cp.name&&g.edicts.includes(e)) cp._admission={id:cp.id,edictId:a.id,actor:a.actor,side:a.side,policy:a.name,turn:a.turn};
  }
  TM.EdictOrigin={sovereign:sovereign,quota:quota,recipient:recipient,admitted:admitted,
    declaration:function(g,e){return e.turn===g.turn?declaration(g,e):null;},
    // 只认当初盖下的那份，没有的不补
    originalDeclaration:function(g,e){
      var p=e&&e._governanceOrigin&&declaration(g,e);
      return p&&json(p)===json(e._governanceOrigin)?p:null;
    },
    canEnact:function(g,e){var p=original(g,e.id);return !!p&&p.kind==='enact';},
    // 同一回合又明令废止同一条国策，才算顶着；只看这种写法，不凭「废止」二字猜
    conflictsWithEnact:function(text,name){
      return text.split(/[。！？；;\r\n]+/).some(function(clause){
        var p=subject(clause.trim()+'。');
        return !!p&&p.kind==='repeal'&&p.name===name;
      });
    }
  };
})(typeof window !== 'undefined' ? window : globalThis);
