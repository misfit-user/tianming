// tm-referee-write-territory.js — 裁判只落已具正式分账的一格易主，不接战争、占领或区划改制。
(function(global) {
  'use strict';
  var Referee=global.TM.Referee, Writes=Referee.Writes, str=function(v){return v==null?'':String(v).trim();};
  var SCHEMA='source-partition-v1';
  function fail(reason){return { error:reason };}
  function stop(reason){return { stop:{ok:false,reason:reason} };}
  function faction(ref,g) {
    if (!str(ref)) return null;
    var f=Writes.find('fac',ref).it, id=f && str(f.id);
    if (!id || f.id == null || Writes.find('fac',id).it!==f || !str(f.name) || !Array.isArray(g.facs) ||
        g.facs.filter(function(x){return x && x.name===f.name;}).length!==1 ||
        f._extinct || f.extinct || f.dissolved || f.destroyed || f.status==='extinct' || f.status==='dissolved') return null;
    return f;
  }
  function rootOwner(g,key,book) {
    if (!book || !Array.isArray(book.divisions)) return null;
    var ref=[book.factionId,book.factionName].filter(str);
    if (!ref.length && key==='player') ref=[g.playerInfo && (g.playerInfo.factionId || g.playerInfo.factionName)].filter(str);
    if (!ref.length) ref=[key];
    var f=faction(ref[0],g);
    return f && ref.every(function(x){return faction(x,g)===f;}) ? f : null;
  }
  // One walk of the real movable paths, not compatibility prefectures/counties. Do not
  // dedupe by reference across paths: the same ancestor or even one leaf may hang twice.
  function attached(g,id,accounts,aliases) {
    var expected=new Map(accounts.map(function(n){return [str(n.id),n];}));
    var found=new Map(), problem='';
    Object.keys(g.adminHierarchy || {}).some(function(k) {
      var root=g.adminHierarchy[k], onPath=new Set();
      function walk(list,under,path) {
        if (!Array.isArray(list) || problem) return;
        list.some(function(d) {
          if (!d || typeof d!=='object') return false;
          var at=path.concat([str(d.id || d.name)]), key=str(d.id), parent=under || d===accounts[0];
          var native=d.mapAccounting && d.mapAccounting.schema===SCHEMA;
          var m=expected.get(key), cell=native && str(d.mapAccounting.logicalRegionId)===id;
          var occupied=d.occupiedBy && (m===d || Array.isArray(d.mappedRegions) &&
            d.mappedRegions.some(function(place){return str(place)===id;}));
          if (occupied) problem='正式区划另有军事占据，不以易主覆盖';
          else if ((m || cell) && (!parent || !m || m!==d || found.has(key))) problem='正式分账有克隆、缺项或重复附着，不能迁一半';
          else if (!m && native && (aliases.has(key) || aliases.has(str(d.name)))) problem='正式分账别名与其它地块冲突';
          else if (m) found.set(key,{ key:k, root:root, path:at });
          if (problem) return true;
          if (onPath.has(d)) return false;
          onPath.add(d);
          walk(d.children,parent,at);walk(d.divisions,parent,at);
          onPath.delete(d);
          return Boolean(problem);
        });
      }
      if (root) walk(root.divisions,false,[]);
      return Boolean(problem);
    });
    if (problem) return fail(problem);
    if (found.size!==accounts.length) return fail('正式分账缺少唯一可迁附着');
    var primary=found.get(str(accounts[0].id));
    var paths=accounts.map(function(n){return found.get(str(n.id));});
    if (paths.some(function(x){return x.key!==primary.key || x.root!==primary.root;})) return fail('正式分账不在同一原辖区');
    return { primary:primary, paths:paths };
  }
  function binding(tile) {
    var b=tile.adminBinding || tile.mapRegionId || tile.id;
    return str(b && typeof b==='object' ? (b.id || b.divisionId || b.regionId) : b);
  }
  function stableOwners(node) {
    return [node.owner,node.currentOwner,node.controller,node.factionId,node.ownerFactionId,
      node.controllerFactionId,node.sovereignFactionId].filter(str);
  }
  function belongs(node,f,g) {
    return stableOwners(node).every(function(ref){return faction(ref,g)===f;});
  }
  function observedMapAliases(geo) {
    return [geo.ownerKey,geo.currentOwnerKey,geo.controllerKey,geo.stableFactionId,geo.stableOwnerKey,geo.factionName,geo.ownerName];
  }
  // 旧财政会去空白、折大小写再认这些值。官方短码通过正式地图标注解开，
  // 不把不同拼法当成别方；也不能让“一码多义”因为优先命中一个而蒙混过去。
  function conflictingMapAlias(geo,g,map,owner) {
    var fold=function(v){return str(v).replace(/\s+/g,'').toLowerCase();};
    return observedMapAliases(geo).filter(str).some(function(ref) {
      var key=fold(ref);
      if (g.facs.some(function(f){
        return f && f!==owner && [f.id,f.name,f.key].some(function(x){return fold(x)===key;});
      })) return true;
      var meta=map.factions || {};
      return Object.keys(meta).some(function(k) {
        var v=meta[k] || {}, aliases=[k,v.id,v.key,v.label,v.short,v.scenarioFactionId,v.scenarioFactionName];
        if (!aliases.some(function(x){return fold(x)===key;})) return false;
        var main=typeof global.findScenarioFactionByMapValue==='function' && global.findScenarioFactionByMapValue(k,map);
        return [main && main.id,v.scenarioFactionId,v.scenarioFactionName].some(function(x){
          var known=faction(x,g);return known && known!==owner;
        });
      });
    });
  }
  function fiscalAttachment(g,id,accounts,scope,site) {
    var tax=global.CascadeTax;
    if (!tax || typeof tax.readAdminDivisions!=='function') return fail('现行财政分账读路没就绪');
    var expected=new Map(accounts.map(function(n){return [str(n.id),n];})), seen=new Set(), error='';
    try {
      tax.readAdminDivisions(g,function(n,parent,root,hasChild){
        if (error) return;
        var key=str(n.id), m=expected.get(key);
        var same=n.mapAccounting && n.mapAccounting.schema===SCHEMA && str(n.mapAccounting.logicalRegionId)===id;
        if (m || same) {
          if (!m || m!==n || root!==site.key || seen.has(key) || !!hasChild!==!!(n.children && n.children.length) ||
              (Array.isArray(n.subRegions) && n.subRegions.length)) error='财政分账并非同一批唯一可征的原账叶／原路径';
          else seen.add(key);
        } else if (!hasChild && (scope.keys.has(key) || scope.keys.has(str(n.name)))) {
          error='财政可征的旁树与这格的可写别名冲突';
        }
      },{leafOnly:false});
    } catch (e) { return fail('财政分账树无法安全核清'); }
    return error || seen.size!==accounts.length ? fail(error || '财政分账没看到完整的实际账叶') : null;
  }
  function roster(geo,accounts) {
    var leaves=accounts.filter(function(n) { return !n.children || !n.children.length; });
    function same(given,key) {
      return Array.isArray(given) && given.length===leaves.length && given.every(str) && new Set(given.map(str)).size===given.length &&
        JSON.stringify(given.map(str).sort())===JSON.stringify(leaves.map(function(n){return str(n[key]);}).sort());
    }
    return same(geo.accountingLeafIds,'id') && same(geo.accountingLeafNames,'name');
  }
  function aliasScope(map,geo,accounts) {
    var primary=accounts[0];
    var direct=[geo.id,geo.name,binding(geo),primary.id,primary.name].map(str).filter(Boolean);
    if (map.regions.some(function(r){return r && r!==geo && r.name===geo.name;})) {
      direct=direct.filter(function(key){return key!==str(geo.name);}); // 与统一易主去掉重名几何 alias 一致。
    }
    var keys=new Set(accounts.flatMap(function(n){return [str(n.id),str(n.name)];}).filter(Boolean));
    direct.forEach(function(k){keys.add(k);});
    var others=new Set();
    map.regions.forEach(function(tile) {
      if (!tile || tile===geo) return;
      [tile.id,tile.name,binding(tile)].concat(tile.accountingLeafIds || [],tile.accountingLeafNames || []).map(str).filter(Boolean)
        .forEach(function(k){others.add(k);});
    });
    if (Array.from(keys).some(function(k){return others.has(k);})) return fail('易主会通过同名／同号别名覆盖其它地块的地方账');
    return { keys:keys, direct:new Set(direct), others:others };
  }
  function affectedStats(g,scope) {
    var table=g.provinceStats || {}, same=[], other=[];
    Object.keys(table).sort().forEach(function(k) {
      var row=table[k], recordId=str(row && row.id);
      if (scope.keys.has(k) || scope.direct.has(recordId)) same.push([k,row]);
      else other.push([k,row]);
    });
    if (same.some(function(row){return scope.others.has(row[0]) || scope.others.has(str(row[1] && row[1].id));})) {
      return fail('地方统计的编号与其它地块互认，不可覆盖');
    }
    return { same:same, other:JSON.stringify(other) };
  }
  function partition(div,id,old,g) {
    var rows=[], ids=new Set();
    function add(n) {
      var k=n && str(n.id), x=n && n.mapAccounting;
      if (!k || ids.has(k) || !x || x.schema!==SCHEMA || str(x.logicalRegionId)!==id || !belongs(n,old,g) ||
          (n.divisions && n.divisions.length)) return false;
      ids.add(k);rows.push(n);
      return n.children==null || Array.isArray(n.children) && n.children.every(add);
    }
    return add(div) ? rows : null;
  }
  function view(ref) {
    var g=global.GM, id=str(ref), map=g && g.mapData; // 只准写当前地图，不从模板或旧镜像捡地块。
    var fm=global.TM.FactionMembership;
    if (!map || map.sourceBudgetModel!==SCHEMA || !fm || typeof fm.regionInfo!=='function') {
      return fail('此图没有可互证的原分账易主口（旧地图仍由原模式处理）');
    }
    if (!id || !Array.isArray(map.regions) || (map.runtimeContract && map.runtimeContract.ownershipMutable===false)) return fail('须写可变舆图格的唯一编号');
    var hits=map.regions.filter(function(r){return r && str(r.id)===id;});
    if (hits.length!==1 || hits[0].mutable===false) return fail('舆图格编号未找到、不唯一或不可写，不接省道整组');
    var geo=hits[0], info=fm.regionInfo(id);
    var div=info && info.division, acct=div && div.mapAccounting;
    if (!info || info.region!==geo || !acct || binding(geo)!==str(div.id) || acct.schema!==SCHEMA || str(acct.logicalRegionId)!==id ||
        map.regions.some(function(tile){return tile && tile!==geo && binding(tile)===str(div.id);})) {
      return fail('舆图与实际行政分账无法互证');
    }
    var old=faction(info.ownerId,g), accounts=old && partition(div,id,old,g);
    if (!old || !accounts) return fail('原主或唯一行政归属并不清楚');
    if (!roster(geo,accounts)) return fail('地图原分账叶清单与实际完整分账不符');
    if ([geo.owner,geo.currentOwner,geo.controller].some(function(ref){return !str(ref);}) ||
        !belongs(geo,old,g) || (geo.occupiedBy!==false && str(geo.occupiedBy))) {
      return fail('地图所有与控制不一致，或另有占领；不能当成清楚的易主');
    }
    if (conflictingMapAlias(geo,g,map,old)) return fail('所有／控制别名还会把这一格认给别方');
    var aliases=aliasScope(map,geo,accounts);
    if (aliases.error) return aliases;
    var sites=attached(g,id,accounts,aliases.keys);
    if (sites.error) return sites;
    var at=sites.primary, fiscal=fiscalAttachment(g,id,accounts,aliases,at);
    if (fiscal) return fiscal;
    var stats=affectedStats(g,aliases);
    if (stats.error) return stats;
    if (rootOwner(g,at.key,at.root)!==old || stats.same.some(function(row){return row[1] && !belongs(row[1],old,g);})) {
      return fail('原主、唯一行政归属或地方统计并不清楚');
    }
    var key='territory:'+id, label=str(geo.name)+'〔'+id+'〕';
    return { key:key, label:label, status:info, id:id, faction:old, division:div, slot:at, accounts:accounts, aliases:aliases, stats:stats,
      signature:JSON.stringify([id,geo.name,stableOwners(geo),observedMapAliases(geo),geo.occupiedBy,geo.accountingLeafIds,geo.accountingLeafNames,
        old.id,old.name,at.key,sites.paths.map(function(x){return x.path;}),accounts.map(function(n){
          return [n.id,n.name,stableOwners(n),n.mapAccounting.sourceAccountId];
        }),stats.same.map(function(row){return [row[0],row[1] && row[1].id,row[1] && stableOwners(row[1])];})]),
      text:label+'：原主与控制均为 '+old.name+'〔'+str(old.id)+'〕；正式分账 '+str(div.id)+'，辖区 '+at.path.join('／') };
  }
  function destination(g,ref) {
    var f=faction(ref,g);
    if (!f) return fail('接管势力无唯一存续名号与编号');
    var roots=Object.keys(g.adminHierarchy||{}).filter(function(k){return rootOwner(g,k,g.adminHierarchy[k])===f;});
    return roots.length===1 ? {faction:f,key:roots[0]} : fail('接管势力没有一份可确认的行政账');
  }
  function reasonOf(s){return typeof s==='string' && s.trim() && s.length<=120 ? s.trim() : '';}
  function surroundings(g,src,to) {
    var table=g._provinceToFaction || {};
    var byKey=Object.keys(table).filter(function(k){return !src.aliases.keys.has(k);}).sort().map(function(k){return [k,table[k]];});
    var otherCells=g.mapData.regions.filter(function(r){return r && str(r.id)!==src.id;}).map(function(r){return [r.id,stableOwners(r)];});
    var otherSides=g.facs.filter(function(f){return f && f!==src.faction && f!==to.faction;}).map(function(f) {
      return [f.id,f.territories,f.provinceIds,f.territory];
    });
    return JSON.stringify([byKey,otherCells,otherSides]);
  }
  function land(row) {
    var g=global.GM, src=view(row.division), to=destination(g,row.lostTo), why=reasonOf(row.reason);
    if (!why || row.action!=='territory_loss') return '这笔只收单一真实易主与缘由';
    if (src.error) return src.error;
    if (to.error) return to.error;
    if (src.signature!==row.expected || src.faction.id!==row.fromId || to.key!==row.expectedRoot || to.faction.id!==row.lostTo) return '易主的地块现值或两方现账变化';
    if (src.faction===to.faction) return '本属这一方，没有改动';
    var fm=global.TM.FactionMembership, count=function(x){return fm.getProvinces(x.name).length;};
    var oldCount=count(src.faction), nextCount=count(to.faction);
    var around=surroundings(g,src,to);
    function verify() {
      var fresh=view(row.division);
      if (fresh.error) throw new Error('单格行政与分账没有一同落成：'+fresh.error);
      if (fresh.stats.other!==src.stats.other) throw new Error('非目标地方统计变化，整笔不落');
      if (surroundings(g,src,to)!==around) throw new Error('非目标地块或无关势力的归属被改，整笔不落');
      if (fresh.stats.same.length!==src.stats.same.length || fresh.stats.same.some(function(row,i) {
        return row[0]!==src.stats.same[i][0] || !row[1] || row[1].owner!==to.faction.name ||
          row[1].currentOwner!==to.faction.name || row[1].factionId!==to.faction.id;
      })) throw new Error('这格的地方统计未与行政一起落成');
      if (fresh.faction!==to.faction || fresh.slot.key!==to.key || fresh.division!==src.division ||
          fresh.status.region.owner!==to.faction.id || fresh.status.region.currentOwner!==to.faction.id ||
          fresh.status.region.controller!==to.faction.id || fresh.accounts.length!==src.accounts.length ||
          fresh.accounts.some(function(n,i){return n!==src.accounts[i] || n.factionId!==to.faction.id;}) ||
          count(src.faction)!==oldCount-1 || count(to.faction)!==nextCount+1) {
        throw new Error('单格行政、地图或两方计数没有一同落成');
      }
      return false; // 核对，不另立一笔。
    }
    var result=fm.applyProvinceTransfers([{regionRef:src.id,newOwner:to.faction.id,reason:why}],
      {silent:true,deferPresentation:true,mutate:verify});
    if (!result || result.ok!==true || result.applied!==1 || result.ownershipChanges!==1 || typeof result.afterCommit!=='function') {
      return '既有易主没交付一格真实变更';
    }
    // 复核落账器、刷新派生之后的现值，保证不会仅凭上报成功落回执。
    verify();
    return {ok:true, afterCommit:result.afterCommit};
  }
  Referee.Territory={view:view,land:land,conflictingMapAlias:conflictingMapAlias};
  function look(input,kit) {
    var keys=['region','from','to','reason','again','matter'];
    var extra=Object.keys(input).find(function(k){return keys.indexOf(k)<0;});
    if (extra) return stop('只判一块地的行政易主，不收「'+extra+'」');
    var g=kit.world(), src=view(input.region), why=reasonOf(input.reason);
    if (src.error) return stop(src.error);
    if (!why) return stop('缘由须是 1–120 字');
    var from=faction(input.from,g), to=destination(g,input.to);
    if (!from || from!==src.faction) return stop('原主须与当前地图、正式分账都对得上');
    if (to.error) return stop(to.error);
    if (src.faction===to.faction) return {stop:{ok:true,text:src.text+'，归属没有改动。'}};
    var row={action:'territory_loss',division:src.id,fromId:from.id,lostTo:to.faction.id,reason:why,
      expected:src.signature,expectedRoot:to.key};
    return { row:row, src:src, to:to, keys:[src.key],moves:[{what:src.key+'·'+from.id+'→'+to.faction.id,dir:1,text:src.label+'·'+from.name+'→'+to.faction.name}] };
  }
  function run(input,kit,how) {
    var l=how.look,r=kit.applyField('admin_division_updates',l.row,{_landTerritoryTransfer:true});
    if (!r.ok) return {ok:false,reason:'整笔未落：'+r.failed.map(function(f){return str(f && (f.reason || f.code));}).join('；').slice(0,200)};
    // 落账器已在两个原子核点核实状态；回执用该笔核准的两方，不从呈现回调后的视图再猜。
    return {ok:true,changed:true,text:l.src.label+'：'+l.src.faction.name+' → '+l.to.faction.name+'；行政分账与地图同归新主。',
      entry:{region:l.row.division,division:l.src.division.id,from:l.row.fromId,to:l.row.lostTo,reason:l.row.reason}};
  }
  Writes.define({
    name:'territory',field:'admin_division_updates',
    description:'一处舆图格正式易主，只收单格编号、原主、新主与缘由。先看 territory:格编号；只有舆图与源分账都可互证、两方都有正式行政账才记。'+
      '先确认现实结果，不替玩家或演员发兵、宣战，不改官署或税法；另有占领、归属互相矛盾、整道多格或没有正式分账时不记。真有同件另一笔同向变化用 again。',
    parameters:{type:'object',additionalProperties:false,required:['region','from','to','reason'],properties:{
      region:{type:'string',description:'单个舆图格编号（不是州名、省道组或行政树编号）'},
      from:{type:'string',description:'原主势力编号或唯一全名'},to:{type:'string',description:'接管势力编号或唯一全名'},
      reason:{type:'string',description:'事实依据（至多120字）'},again:{type:'string',description:'确为另一笔的原因'},matter:{type:'string',description:'归哪一件'}
    }},look:look,run:run
  });
})(typeof window !== 'undefined' ? window : globalThis);
