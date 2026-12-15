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
  function view(id){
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
  R.ClassDemand={view:view,land:land};
  W.define({name:'classDemand',field:'class_changes',
    description:'阶层的补充诉求。先看 classDemand:阶层编号，写明所属方编号。仅增补或替换原系统唯一补充槽，未必排在首位，不动种子与结构性诉求、不替阶层行动，不改满意度、党派或民心。',
    parameters:{type:'object',additionalProperties:false,required:['classId','side','demand','reason'],properties:{
      classId:{type:'string'},side:{type:'string'},demand:{type:'string',minLength:1,maxLength:60},reason:{type:'string',minLength:1,maxLength:120},
      matter:{type:'string'},again:{type:'string'}}},look:look,run:run});
})(typeof window!=='undefined'?window:globalThis);
