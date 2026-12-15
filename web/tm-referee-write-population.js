(function(global) {
  'use strict';
  // 户口损失只记已发生的减口。population_adjustments 的旧政令和 census 的其它地方字段保持原路。
  var R = global.TM.Referee, W = R.Writes;
  var INPUT = ['region','side','mouths','reason','matter','again'];
  var NUM = ['mouths','ding','households'];
  function count(x) { return Number.isSafeInteger(x) && x >= 0; }
  function record(x) { return !!x && typeof x === 'object' && !Array.isArray(x); }
  function totals(a) { return NUM.map(function(k){ return a && a[k]; }); }
  function equals(a,t) { return NUM.every(function(k,i){ return a && a[k] === t[i]; }); }
  function valid(t) { return t.every(count) && t[1] <= t[0] && t[2] <= t[0]; }
  function err(msg){ return {error:msg}; }
  function add(a,b){ return a.map(function(v,i){return v+b[i];}); }
  function signature(x){ return JSON.stringify(x); }
  function exact(s){ return typeof s === 'string' && s && s.trim()===s && !(s in Object.prototype); }
  function line(t){ return t[0]+' 口、'+t[1]+' 丁、'+t[2]+' 户'; }

  // 只投影在册计数。用正式读口按叶重算，不把晚唐「在籍口」当成实有口，
  // 也不按实有口数比例猜隐逃户、可征户等分账。桥只借用其纯计算部分。
  var AUX=['registeredMouths','registeredHouseholds','registeredDing','taxableMouths','taxableHouseholds',
    'hiddenDing','fledDing','baselineExemptDing'];
  function tallies(leaves) {
    var H=global.HujiEngine;
    var v=H.getPopulationView({region:{children:leaves},leafGroups:[]});
    if (!v.known||!v.complete||v.regionCount!==leaves.length) return null;
    var t={mouths:v.actualMouths,households:v.actualHouseholds,ding:v.actualDing,
      hiddenCount:v.hiddenCount,hidden:v.hiddenCount,fugitives:v.fugitives};
    if (v.schema==='tm-population-ledger/2') {
      AUX.forEach(function(k){t[k]=v[k];});
      t.actualMouths=v.actualMouths;
      t.exemptDing=leaves.reduce(function(sum,l){return sum+(l.populationDetail.exemptDing||0);},0);
    }
    return Object.keys(t).every(function(k){return count(t[k]);}) ? t : null;
  }
  function projectionPath(g,leaf,P,details) {
    var path=[], visited=new Set(), cols=new Map(), broken=false;
    var leaves=new Set(g.leaves), bridge=global.TM.HujiRuntimeBridge;
    var v2=global.HujiEngine.isPopulationLedgerV2(global.GM);
    function step(id,nodes) {
      var t=tallies(nodes);
      if (!t) { broken=true; return null; }
      var x={id:id,nodes:nodes,before:t,slots:[]};
      path.push(x);return x;
    }
    function addSlot(x,holder,name,kind) {
      if (!x||holder==null||!(name in holder)) return;
      var v=holder[name],t=x.before;
      if (typeof v==='number') {
        if (v!==t.mouths||kind==='ledger') broken=true;
      } else {
        if (!record(v)||!equals(v,totals(t))) { broken=true; return; }
        if (v===leaf.populationDetail&&x.nodes.length===1&&x.nodes[0]===leaf) return;
        if (details.has(v)||(cols.has(v)&&cols.get(v)!==x)) { broken=true; return; }
        if (kind==='province'&&Object.keys(v).some(function(k){
          return !(k in t)&&['name','id','regionType','registeredLand','mouthsPerDing','byCategory'].indexOf(k)<0;
        })) broken=true;
        if (cols.has(v)) return;
        cols.set(v,x);
        if (Object.keys(t).some(function(k){return k in v&&v[k]!==t[k];})) broken=true;
      }
      x.slots.push({holder:holder,name:name,value:v});
    }
    function descend(node) {
      if (!record(node)||visited.has(node)) { broken=true; return []; }
      visited.add(node);
      // 户籍引擎不识 subRegions。不得在它眼中的「叶」扣掉一整片子账。
      if (node.subRegions!=null&&(!Array.isArray(node.subRegions)||node.subRegions.length)) broken=true;
      var rows=[node.children,node.divisions,node.subdivisions,node.subs].filter(function(ar,i,all){
        if (ar!=null&&!Array.isArray(ar)) broken=true;
        return Array.isArray(ar)&&ar.length&&all.indexOf(ar)===i;
      });
      var parts=[];
      if (!rows.length) {
        if (!leaves.has(node)) broken=true;
        parts.push(node);
      } else {
        rows.forEach(function(ar){ar.forEach(function(child){parts=parts.concat(descend(child));});});
      }
      if (!broken&&parts.indexOf(leaf)>=0) {
        var x=step(node.id,parts);
        addSlot(x,node,'population',rows.length?'province':'leaf');
        if (rows.length) addSlot(x,node,'populationDetail','province');
        if (g.isPlayer&&exact(node.id)) addSlot(x,P.byProvince,node.id,'province');
        if (node===leaf&&g.isPlayer) {
          addSlot(x,P.byRegion,node.id,'ledger');
          addSlot(x,P.byLeafRegion,node.id,'ledger');
        }
      }
      return parts;
    }
    if ([P.byRegion,P.byLeafRegion,P.byProvince].some(function(book){return book!=null&&!record(book);})) return null;
    var roots=Array.isArray(g.branch)?g.branch:g.branch.divisions;
    if (!Array.isArray(roots)) return null;
    roots.forEach(descend);
    if (broken||!path.length||path[0].id!==leaf.id) return null;
    var all=step('national',g.leaves);
    if (!all) return null;
    if (g.isPlayer) {
      addSlot(all,P,'national','ledger');
      if (v2&&(!bridge||typeof bridge.populationReadout!=='function'||
          (global.GM.hukou!=null&&!record(global.GM.hukou)))) return null;
      if (v2&&!syncReadout(P,all.before,all.before)) return null;
    }
    // 旧剧本势力卡的人口是场景设定（天启后金卡 110 万、辖地实有 141 万），不是户籍副本。
    if (v2&&typeof g.faction.population==='number') addSlot(all,g.faction,'population','leaf');
    if (broken) return null;
    // 旧档可能把其它键指向同一对象。不能因更新这一叶而串写另一叶。
    if ([P.byProvince,P.byRegion,P.byLeafRegion].some(function(book) {
      return Object.keys(book||{}).some(function(key){
        var row=book[key], x=cols.get(row);
        return (row===leaf.populationDetail&&key!==leaf.id)||(x&&x.id!==key);
      });
    })) return null;
    return path;
  }
  function syncReadout(P,before,next) {
    var G=global.GM,bridge=global.TM.HujiRuntimeBridge;
    function h(t){return bridge.populationReadout({national:t,hiddenCount:t.hiddenCount,fugitives:t.fugitives,ledgerV2:true});}
    var b=h(before),n=h(next);
    function align(obj,keys,prior,after) {
      return keys.every(function(k){
        if (!obj||!(k in obj)) return true;
        if (obj[k]!==prior[k]) return false;
        if (before!==next) obj[k]=after[k];
        return true;
      });
    }
    return align(P,['hiddenCount','fugitives'],before,next)&&
      align(P.national,['hiddenHouseholds','fugitiveHouseholds','effectiveTaxHouseholds'],b,n)&&
      align(G.hukou,Object.keys(b),b,n);
  }
  function syncPath(p) {
    return p.path.every(function(step,i) {
      var next=tallies(step.nodes), prev=step.before;
      if (!next||!valid(totals(next))) return false;
      if (p.group.isPlayer&&i===p.path.length-1&&global.HujiEngine.isPopulationLedgerV2(global.GM)&&
          !syncReadout(global.GM.population,prev,next)) return false;
      return step.slots.every(function(s) {
        var v=s.holder[s.name];
        if (typeof s.value==='number') {
          if (v!==s.value&&v!==next.mouths) return false;
          s.holder[s.name]=next.mouths;return true;
        }
        return v===s.value&&Object.keys(prev).every(function(k){
          if (!(k in v)) return true;
          if (v[k]!==prev[k]&&v[k]!==next[k]) return false;
          v[k]=next[k];return true;
        });
      });
    });
  }

  // 按各方正式叶账复核。旧账只有全国总数或与叶账矛盾时不回退，不用别方或剧本兜底。
  function view(region) {
    var G=global.GM, P=G.population, H=global.HujiEngine, world=G.worldPopulationSummary, hit=W.find('place',region).it;
    if (!H || !H.factionLeafGroups || !H.applyPopulationLoss || !P || !record(P.national)) return err('没有可核的户口账');
    if (!Number.isSafeInteger(G.turn)||G.turn<0) return err('回合数无效');
    if (!hit || !exact(hit.id) || region!==hit.id) return err('须写唯一的实地编号，不按名字减口');
    if (world!=null && (!record(world)||!record(world.byFaction))) return err('各方人口汇总结构不明');
    var groups=H.factionLeafGroups(G), group, all=[0,0,0], ids=new Set(), owners=new Set(), details=new Set(), before;
    var sideTotals=[], issue='', player=0;
    groups.forEach(function(g) {
      var f=g.faction, id=g.factionId, sum=[0,0,0], existing=world && world.byFaction[id];
      if (!exact(id)||owners.has(id)||!f||f.id!==id||W.find('fac',id).it!==f||
          (g.branch.factionId!=null && g.branch.factionId!==id)||
          (g.branch.factionName && g.branch.factionName!==f.name)||
          (existing && (!record(existing)||existing.factionId!==id))) issue='各方辖账归属有歧义';
      owners.add(id);
      g.leaves.forEach(function(l){
        var d=l.populationDetail, t=totals(d);
        if (!exact(l.id)||ids.has(l.id)||!record(d)||details.has(d)||!valid(t)) issue='叶级户口缺损、共账或编号不唯一';
        ids.add(l.id);details.add(d);
        sum=add(sum,t);
        if (l===hit) { group=g; before=t; }
      });
      if (g.isPlayer) {
        player++;
        if (!equals(P.national,sum)) issue='本方全国户口与实地账不符';
      }
      if (!valid(sum)||(existing && !equals(existing.national,sum))) issue='原分方户口与实地账不符';
      sideTotals.push([id,sum]); all=add(all,sum);
    });
    if (!group || player!==1 || !valid(all)) return err('只认已开户的实地叶账和唯一的本方辖账');
    if (issue) return err(issue);
    if (world && (!equals(world.national,all)||Object.keys(world.byFaction).some(function(id){return !owners.has(id); }))) return err('旧汇总含尚未核对的分账');
    var fid=group.factionId, mirrored=hit.population, side=group.faction;
    // 原引擎会按正式口径重建这两个汇总。未知扩展不能被默默截断。
    var fields=NUM.concat(H.isPopulationLedgerV2(G)?AUX:[]);
    if (world&&[world.national,world.byFaction[fid]&&world.byFaction[fid].national].some(function(n){
      return n&&Object.keys(n).some(function(k){return fields.indexOf(k)<0;});
    })) return err('户口汇总有未识别的计数，不整本覆盖');
    var ownership=W.placeOwnership(hit,side);
    if (!ownership||W.find('place',region,fid).it!==hit||(group.isPlayer&&W.localLedgerOwner()!==side)) return err('实地与户口的所属不一致');
    if (mirrored!=null && mirrored!==before[0] && !equals(mirrored,before)) return err('地册人口镜像不符');
    var books=[P.byRegion,P.byLeafRegion];
    for (var book of books) {
      if (book==null) continue;
      if (!record(book)) return err('分区户籍表结构有误');
      var legacy=[hit.id,hit.name,hit.mapRegionId,hit.regionId].filter(Boolean).map(function(k){return book[k];}).filter(Boolean);
      if (legacy.length && (!group.isPlayer || legacy.some(function(row){return row!==book[hit.id]||!equals(row,before);}))) return err('区域别名会覆盖其它户口');
    }
    var path=projectionPath(group,hit,P,details);
    if (!path) return err('省级代理、上级户口或实地路径不符');
    var owner=group.isPlayer ? P : world && world.byFaction[fid];
    if ((hit.populationLossLedger!=null&&!Array.isArray(hit.populationLossLedger))||
        (owner&&owner.mortalityLedger!=null&&!Array.isArray(owner.mortalityLedger))) return err('死亡近账异常');
    var buckets=[P.mortalityLedger];
    groups.forEach(function(g) {
      var summary=world&&world.byFaction[g.factionId];
      if (summary) buckets.push(summary.mortalityLedger);
      g.leaves.forEach(function(l){buckets.push(l.populationLossLedger);});
    });
    if ([hit.populationLossLedger,owner&&owner.mortalityLedger].some(function(ar){
      return ar&&buckets.filter(function(other){return other===ar;}).length!==1;
    })) return err('死亡近账与其它辖账共用');
    var key='population:'+region, title=side.name+'〔'+fid+'〕'+hit.name+'〔'+region+'〕';
    var floor=P.meta&&P.meta.minimumPopulation;
    return {key:key,path:path,leaf:hit,side:fid,group:group,owner:owner,before:before,all:all,sideTotals:sideTotals,
      title:title,text:title+'：'+line(before),signature:signature([fid,group.key,group.isPlayer,hit.name,ownership,hit.populationDetail,
        hit.yearlyDeaths,hit.populationLossLedger,owner&&owner.mortalityLedger,sideTotals,floor,G.turn,path.map(function(s){return [s.id,s.before,s.slots.length];})])};
  }
  function validRequest(p,row) {
    if (p.error) return p.error;
    if (!count(p.leaf.yearlyDeaths==null ? 0 : p.leaf.yearlyDeaths)) return '年度死亡旧账异常';
    if (p.side!==row.side) return '须写与户籍相同的势力编号';
    if (!count(row.mouths)||!row.mouths||row.mouths>p.before[0]) return '减口须为正整数且不超过实有口数';
    var detail=p.leaf.populationDetail;
    var possible=global.HujiEngine.isPopulationLedgerV2(global.GM)?p.before[0]:p.before[0]-row.mouths;
    if (['hiddenCount','hidden','fugitives'].some(function(k){
      return detail[k]!=null&&(!count(detail[k])||detail[k]>possible);
    })) return '减口后隐逃人数大于实有口数，旧制不作猜算';
    if (typeof row.reason!=='string'||!row.reason.trim()||row.reason.length>120) return '须写清减口缘由（1 至 120 字）';
  }
  function peerState(G,leaf) {
    return signature(global.HujiEngine.factionLeafGroups(G).map(function(g) {
      return [g.factionId,g.leaves.filter(function(l){return l!==leaf;}).map(function(l){
        return [l.id,l.population,l.populationDetail,l.populationLossLedger,l.yearlyDeaths];
      })];
    }));
  }
  function land(row) {
    var p=view(row.region), why=validRequest(p,row);
    if (why || row.expected!==p.signature) return why || '实地户口现值已变';
    var l=p.leaf, b=p.before, n=row.mouths, cause='裁判·'+row.reason, G=global.GM;
    var ding=Math.round(n*b[1]/b[0]), t=[b[0]-n,b[1]-ding,Math.round((b[0]-n)/Math.max(1,b[0]/Math.max(1,b[2])))];
    var prior=(l.yearlyDeaths||0), entry={turn:Number(G.turn)||0,cause:cause,mouths:n,ding:ding};
    var leafRows=signature((l.populationLossLedger||[]).concat([entry]).slice(-40));
    var sideRows=signature(((p.owner && p.owner.mortalityLedger)||[]).concat([{turn:entry.turn,factionId:p.side,cause:cause,mouths:n,ding:ding}]).slice(-120));
    var peers=peerState(G,l);
    var got=global.HujiEngine.applyPopulationLoss({regionId:row.region,factionId:p.side,mouths:n,cause:cause,strictLeaf:l});
    if (!got||!got.ok||got.factionId!==p.side||got.regionId!==row.region||got.mouths!==n||got.ding!==ding) return '户口引擎未足额落在指定辖账';
    var delta=t.map(function(v,i){return v-b[i];});
    if (!syncPath(p)) return '省级人口镜像写前或写后不一致';
    var after=view(row.region);
    if (after.error||peerState(G,l)!==peers||!after.owner||after.leaf!==l||after.side!==p.side||!equals(l.populationDetail,t)||
        l.yearlyDeaths!==prior+n||!count(l.yearlyDeaths)||signature(l.populationLossLedger)!==leafRows||
        signature(after.owner.mortalityLedger)!==sideRows||!G.worldPopulationSummary||
        !equals(G.worldPopulationSummary.national,add(p.all,delta))) return after.error || '减口实账、近账或汇总不符';
    return true;
  }
  R.PopulationLoss={view:view,land:land};
  function stop(reason){return {stop:{ok:false,reason:reason}};}
  function look(input) {
    if (Object.keys(input).some(function(k){return INPUT.indexOf(k)<0;})) return stop('只收一处减口，不夹带政策、征发或指定丁户');
    var p=view(input.region), why=validRequest(p,input);
    if (why) return stop(why);
    return {p:p,row:{region:input.region,side:p.side,reason:input.reason,mouths:input.mouths,expected:p.signature},
      keys:[p.key],moves:[{what:p.key,dir:-1,text:p.title+'减口'}]};
  }
  function run(input,kit,how){
    var p=how.look.p,row=how.look.row,r=kit.applyField('population_adjustments',row,{_landPopulationLoss:true});
    if (!r.ok) return {ok:false,reason:r.failed.map(function(x){return x.reason||x.code;}).join('；')};
    var after=totals(p.leaf.populationDetail);
    return {ok:true,changed:true,text:p.title+'：'+line(p.before)+' → '+line(after)+'；实减 '+row.mouths+' 口',
      entry:{side:p.side,region:row.region,reason:row.reason,mouths:row.mouths,before:p.before,after:after}};
  }
  W.define({name:'populationLoss',field:'population_adjustments',
    description:'只据已经发生、尚未入账的死亡记一处减口。先看 population:区划编号。所属方与区划只收正式编号；丁、户照现有引擎折算。不得代下政令、代征兵、把逃亡迁徙当作死亡，或重复扣已结算的疫灾。',
    parameters:{type:'object',additionalProperties:false,required:['region','side','mouths','reason'],properties:{
      region:{type:'string'},side:{type:'string'},mouths:{type:'integer',minimum:1},reason:{type:'string',minLength:1,maxLength:120},
      matter:{type:'string'},again:{type:'string'}}},look:look,run:run});
})(typeof window!=='undefined'?window:globalThis);
