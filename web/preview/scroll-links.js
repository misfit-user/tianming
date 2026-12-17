// 著卷 · 关系字段。只有明确的跨表键可改写；史料中的绰号、职衔、地名原文不当作精确外键。
(function (global) {
  'use strict';
  const {at, safePart, searchText} = global.TM.ScrollFields;
  const own = (v, k) => !!v && Object.hasOwn(v, k);
  const arr = x => Array.isArray(x) ? x : [];
  const has = v => (typeof v === 'string' && v !== '') || typeof v === 'number';
  const text = v => has(v) ? String(v) : '';
  const names = {person:'人物', faction:'势力', office:'官职', party:'党派', family:'家族',
    city:'城邑', seat:'都邑', region:'地块', child:'下辖地区', troop:'军队', event:'事件', department:'官署',
    estate:'阶层', system:'兵制', trait:'卷内特质'};
  const atomic = v => v == null || typeof v === 'string' || typeof v === 'number';
  const same = (a,b) => JSON.stringify(a) === JSON.stringify(b);
  const offices = (nodes, includeNodes, parent = '', inherited = null) => arr(nodes).flatMap(node => {
    if (!node || typeof node !== 'object') return [];
    const where = [parent, text(node.name)].filter(Boolean).join(' / ');
    const subject = has(node.factionId) || has(node.faction || node.factionName) ? node : inherited;
    return (includeNodes ? [{node, where:parent, subject:inherited}] : arr(node.positions).map((row,positionIndex) =>
      ({node:row, where, department:text(node.name), subject, positionIndex})))
      .concat(offices(node.subs, includeNodes, where, subject));
  });
  function sources(sc, kind, owner) {
    switch (kind) {
      case 'person': return sc.characters;
      case 'faction': return sc.factions;
      case 'office': return offices(sc.officeTree, false);
      case 'department': return offices(sc.officeTree, true);
      case 'party': return sc.parties;
      case 'estate': return sc.classes;
      case 'trait': return sc.traitDefinitions;
      case 'system': { // 与 tm-military.getMilitarySystems 一致，不能把展示顺序用作编号。
        const primary = sc.engineConstants?.militarySystems;
        if (arr(primary).length) return primary;
        const legacy=sc.military?.militarySystem;
        if (!legacy || Array.isArray(legacy)) return legacy;
        if (typeof legacy==='object') return Object.keys(legacy).filter(safePart).flatMap(k=>
          legacy[k] && typeof legacy[k]==='object' ? [{id:k,...legacy[k]}] : []);
        return [];
      }
      case 'family': return sc.families;
      case 'city': return sc.cities;
      case 'seat': {
        // Name-only seats can be either cities or labels on the formal map.
        // A named city already bound to that same place is one choice, not two.
        const cities=arr(sc.cities),known=new Map();
        for(const c of cities) {
          const id=text(c?.regionId??c?.mapRegionId);
          if(id&&c?.name) known.set(id,c.name);
        }
        const places=arr(sources(sc,'region')).filter(r=>r&&known.get(text(r.id))!==r.name);
        return cities.concat(places);
      }
      case 'child': return owner?.children;
      case 'region': return arr(sc.map?.regions).length ? sc.map.regions : sc.mapData?.regions;
      case 'troop': return sc.military?.initialTroops;
      case 'event': return Array.isArray(sc.events) ? sc.events : Object.values(sc.events || {}).flatMap(arr);
    }
  }
  // Scope keys belong to verified faction rows, not to their display names. No write occurs while filtering.
  function factionResolver(sc) {
    const byId=new Map(), byName=new Map();
    const input=arr(sc.factions).filter(v=>v&&typeof v==='object');
    const append=(index,key,row)=>{if(key)index.set(key,index.has(key)?null:row);};
    for(const item of input){append(byId,text(item.id),item);append(byName,text(item.name),item);}
    const of=item=>{
      const id=text(item?.id),name=text(item?.name);
      if(!item)return null;
      if(id)return byId.get(id)===item?{key:'id:'+id,title:name||id,item,duplicate:!!name&&byName.get(name)!==item}:null;
      return name&&byName.get(name)===item?{key:'name:'+name,title:name,item,duplicate:false}:null;
    };
    const declared=(row)=>!!row && (has(row.factionId)||has(row.faction||row.factionName||row.ownerName));
    return {of,declared,find(row,parent){
      const source=declared(row)?row:parent;
      const id=text(source?.factionId),name=text(source?.faction||source?.factionName||source?.ownerName);
      const item=id?byId.get(id):byName.get(name);
      return item && (!name||text(item.name)===name) ? of(item) : null;
    }};
  }
  function affinity(sc,link) {
    if(link?.kind!=='person')return null;
    const resolver=factionResolver(sc), where=link.group;
    if(/^factions[.]\d+$/.test(where)&&['leader','coLeader'].includes(link.key))return resolver.of(link.owner);
    const candidate=where.startsWith('officeTree.')?at(sc,where.split('.positions.')[0]):null;
    return resolver.find(link.owner,candidate);
  }
  function catalog(sc, kind, owner) {
    const rows = [], byId = new Map(), byName = new Map(), byOffice = new Map();
    const add = (index, k, item) => {
      if (!has(k)) return;
      if (!index.has(text(k))) index.set(text(k), []);
      index.get(text(k)).push(item);
    };
    const nested = kind === 'office' || kind === 'department';
    const cityRows=kind==='seat'?new Set(arr(sc.cities)):null;
    const resolver=factionResolver(sc);
    // These are display indexes only. The editor's existing storage contract
    // (ID, qualified officer name, or free-text title) is deliberately unchanged.
    const officePeople=new Map(), officePlaces=new Map();
    if(kind==='office'){
      for(const item of arr(sc.characters))add(officePeople,item?.id,item);
      for(const item of arr(sources(sc,'region')))add(officePlaces,item?.id,item);
    }
    for (const v of arr(sources(sc, kind, owner))) {
      const obj = nested ? v.node : v;
      if (!obj || typeof obj !== 'object' || !has(obj.name) && !has(obj.id)) continue;
      const name = text(obj.name), id = obj.id;
      const scope=kind==='faction'?null:resolver.find(obj,nested?v.subject:null);
      const faction = scope?.title || text(obj.faction || obj.factionName || obj.ownerName);
      const context=kind==='office'?[has(obj.holder)?'任职者 '+text(obj.holder):'',
        has(obj.holderId)?'任职编号 '+text(obj.holderId):'',has(obj.regionId)?'任职地 '+text(obj.regionId):'']:
        kind==='troop'?[obj.commander,obj.commanderName,obj.garrisonName||obj.locationName||obj.garrison||obj.location]:[];
      const region=kind==='region'||cityRows&&!cityRows.has(obj), locale=global.TM.ScrollLocale;
      const rawKind=obj.officialTitle||obj.title||obj.rank||obj.type||obj.regionType||obj.provinceName||obj.category||obj.recruitmentType;
      // 几何类型 poly 是数据形状，不是区划或地形；不在选单上冒充地名说明。
      const displayKind=region?locale?.enumLabel('map.regions.0.terrain',obj.terrain)||
        text((sc.map?.terrains||sc.mapData?.terrains)?.[obj.terrain]?.name):
        kind==='troop'?locale?.enumLabel('military.initialTroops.0.type',rawKind)||rawKind:rawKind;
      const parts = [nested ? v.where : '', cityRows?(cityRows.has(obj)?'城邑':'地块'):'',
        region||cityRows?obj.circuitName||obj.provinceName:'', faction,displayKind,
        obj.alive === false ? '已殁' : '',...context].map(text).filter(Boolean);
      const detail = [...new Set(parts)].join(' · ');
      const qualified = kind === 'office' && v.department && name ? v.department+'/'+name : '';
      let seat;
      if(kind==='office'){
        const holders=officePeople.get(text(obj.holderId)), regions=officePlaces.get(text(obj.regionId));
        const rawHolder=text(obj.holder), rawPlace=text(obj.regionName);
        const named=holders?.length===1?text(holders[0].name):rawHolder;
        seat={
          department:v.where||v.department, directDepartment:v.department, place:regions?.length===1?text(regions[0].name):rawPlace,
          placeUnverified:has(obj.regionId)&&regions?.length!==1&&!rawPlace,
          holder:named, holderUnverified:has(obj.holderId)&&holders?.length!==1,
          conflictingName:!!rawHolder&&!!named&&rawHolder!==named,
          slot:Number.isInteger(v.positionIndex)?v.positionIndex+1:0, rank:text(obj.rank),
          hasOtherHolders:arr(obj.additionalHolders).length>0||arr(obj.actualHolders).length>0
        };
      }
      const row = {name, id, qualified, title:name || text(id), detail, faction, scope, index:rows.length,
        source:obj,seat,
        search:searchText(name,id,detail,seat?.holder,seat?.department,seat?.place,scope?.item.id,obj.zi,obj.haoName,obj.displayName,obj.party,obj.leader,obj.commander,obj.garrison,
          obj.location,obj.rank,obj.type,obj.category,obj.commanderId,obj.commanderCharacterId,obj.garrisonRegionId,obj.locationId,arr(obj.aliases))};
      rows.push(row);
      add(byId,id,row);
      add(byName,name,row);
      add(byOffice,qualified,row);
    }
    return {rows, byId, byName, byOffice};
  }
  // 同种剧本也可能混用名称和 ID。只依据现有键、严格相等的旧值或明确定义的 *Id 键判断。
  function format(sc, path) {
    const keys = path.split('.'), key = keys.pop(), group = keys.join('.'), owner = at(sc, group);
    if (!owner || typeof owner !== 'object' || !keys.every(safePart) || !safePart(key)) return null;
    const raw = owner[key];
    function ref(kind, props = {}) {
      const ids = (props.ids || []).filter(k => own(owner,k));
      if (props.multi ? (raw !== undefined && !(Array.isArray(raw) && raw.every(atomic))) : !atomic(raw)) return null;
      if (ids.some(k=>!atomic(owner[k]))) return null;
      return {kind, path, key, group, owner, raw:Array.isArray(raw)?raw.slice():raw, label:names[kind], ...props, ids,
        idOnly:!!props.idOnly || !own(owner,key) && ids.length > 0};
    }
    const person = (...ids) => ref('person',{ids});
    const faction = () => ref('faction',{ids:['factionId']});
    const suggest = kind => ref(kind,{suggest:true});
    // 无地块的自制卷可直接采用城名。已有地点编号、地图绑定或原卷地块时仍使用地区表。
    const townFallback = () => !arr(sources(sc,'region')).length && !!arr(sc.cities).length &&
      !owner.mapLocationBinding && !['mapRegionId','regionId','locationId','garrisonRegionId'].some(k=>own(owner,k));
    // tm-border-risk 同时接受势力 ID 和名称。优先保留现有 ID，不能混淆一方的 ID 与另一方的国名。
    if (/^variables(?:\.[^.]+)?\.\d+$/.test(group) && key==='linkedFaction' && own(owner,key)) {
      const sameId=arr(sc.factions).filter(v=>has(v?.id) && text(v.id)===text(raw));
      const collision=sameId.length && arr(sc.factions).some(v=>v?.name===raw && v!==sameId[0]);
      return ref('faction',{idOnly:!has(raw)||!!sameId.length,
        lock:collision?'此标记既是编号又是其他势力的名称，请在专业编辑核对。':''});
    }
    if (!group && key === 'emperor') return suggest('person');
    // 仅旧单主角入口。优先级与 StartContracts.inspectLegacy 一致：
    // 明确编号 > 唯一 isPlayer 标记 > 姓名；人物的势力编号也先于旧势力名。
    if (group==='playerInfo' && !own(sc,'nativeStart')) {
      const chars=arr(sc.characters), flagged=chars.filter(row=>row?.isPlayer===true);
      const picked=owner.characterId ? chars.filter(row=>row?.id===owner.characterId) :
        flagged.length ? flagged : chars.filter(row=>row?.name===owner.characterName);
      if (key==='characterName') {
        const inconsistent=flagged.length>1 || flagged.length && owner.characterId && flagged[0].id!==owner.characterId;
        return ref('person',{ids:['characterId'],required:true,legacy:true,flagged:flagged[0],
          lock:inconsistent ? '人物标记不唯一或与开局编号冲突，请先在专业编辑核对。' : ''});
      }
      if (key==='factionName') {
        const resolved=!owner.factionId && picked.length===1 && has(picked[0].factionId);
        return ref('faction',{ids:['factionId'],required:true,legacy:true,
          derived:resolved ? picked[0].factionId : null,
          lock:resolved ? '以开局人物所属的势力编号为准。请在人选档案中修改归属。' : ''});
      }
    }
    if (/^(relations|factionRelations)\.\d+$/.test(group) && (key === 'from' || key === 'to')) {
      const other = key === 'from' ? 'to' : 'from';
      return ref(keys[0] === 'relations' ? 'person' : 'faction', {ids:[key+'Id'], other, required:true});
    }
    if (/^families\.\d+$/.test(group)) {
      if (key==='ancestralSeat') return suggest('region');
      if (['currentHead','heir','founder'].includes(key))
        return ref('person',{ids:[key+'Id'],suggest:!own(owner,key+'Id')});
      if (key === 'members') return ref('person',{multi:true});
    }
    if (/^items\.\d+$/.test(group)) {
      if (['owner','holder','currentOwner','ownerName','keeper'].includes(key))
        return ref('person',{ids:['ownerCharacterId'],suggest:!own(owner,'ownerCharacterId')});
    }
    if (/^imperialEdicts\.\d+$/.test(group) && key==='issuer') return suggest('person');
    if (/^(?:influenceGroups|offendGroups(?:\.groups)?)\.\d+$/.test(group)) {
      if (key==='leader' || key==='chief') return person(key+'Id');
      if (['leaders','members','keyMembers'].includes(key)) return ref('person',{multi:true});
      if (key==='keyOffices') return ref('office',{multi:true});
    }
    if (/^characters\.\d+\.familyMembers\.\d+$/.test(group) && key==='name')
      return ref('person',{ids:['characterId'],suggest:!own(owner,'characterId'),self:sc.characters[keys[1]]});
    if (/^classes\.\d+$/.test(group)) {
      if (key === 'faction') return faction();
      if (key === 'leader') return person('leaderId');
      if (key === 'leaders' || key === 'representativeNpcs') return ref('person',{multi:true});
      if (key === 'supportingParties') return ref('party',{multi:true});
    }
    if (/^factions\.\d+\.leadership$/.test(group) && ['regent','chancellor','general','spy'].includes(key))
      return suggest('person');
    if (/^factions\.\d+$/.test(group)) {
      if (key === 'members') return ref('person',{multi:true});
      if (key === 'leader') return person('leaderId','leaderCharacterId');
      if (key === 'coLeader') return person('coLeaderId');
      if (key==='internalParties') return ref('party',{multi:true,softList:true});
      if (key==='targetFactionId') return ref('faction',{idOnly:true,noSelf:true});
      if (key==='naturalAllies') {
        const factions=arr(sc.factions),known=arr(raw).find(x=>factions.some(f=>has(f?.id)&&text(f.id)===text(x)));
        return ref('faction',{multi:true,noSelf:true,idOnly:has(known),softList:true});
      }
      if (key==='capital'||key==='capitalName') {
        const places=arr(sources(sc,'region')),cities=arr(sc.cities);
        if(own(owner,'capitalId')) {
          const is=(rows)=>has(owner.capitalId)&&rows.some(r=>text(r?.id)===text(owner.capitalId));
          const usePlace=is(places)&&!is(cities)||!cities.length&&places.length;
          return ref(usePlace?'region':'city',{ids:['capitalId']});
        }
        if(!places.length||!cities.length) return suggest(places.length?'region':'city');
        // Existing ID-only capitals keep their original table and storage type.
        if(has(raw)&&!cities.concat(places).some(r=>r?.name===raw)) {
          const hasId=rows=>rows.some(r=>text(r?.id)===text(raw));
          if(hasId(places)!==hasId(cities)) return ref(hasId(places)?'region':'city',{idOnly:true});
        }
        return suggest('seat');
      }
    }
    if (/^parties\.\d+\.leadership$/.test(group)) return suggest('person');
    if (/^parties\.\d+$/.test(group)) {
      if (key==='officePositions') return ref('office',{multi:true,softList:true});
      if (key === 'rivalParty') return ref('party',{ids:['rivalPartyId'],noSelf:true});
      if (key === 'leader') return person('leaderId');
      if (key === 'memberIds') return ref('person',{multi:true, idOnly:true, roster:true});
      if (key === 'members' && !own(owner,'memberIds')) return ref('person',{multi:true});
      if (key === 'faction') return faction();
    }
    if (/^characters\.\d+$/.test(group)) {
      if (key === 'faction') return faction();
      if (key === 'officialTitle'||key==='concurrentTitle') return suggest('office');
      if (key==='birthplace') return suggest(townFallback()?'city':'region');
      if (['mentor','father','mother','spouse','superior'].includes(key))
        return ref('person',{ids:[key+'Id'],suggest:!own(owner,key+'Id'),noSelf:true});
      if (key === 'studentsIds' || key === 'mentees') return ref('person',{multi:true,noSelf:true});
      if (key === 'class') return ref('estate',{ids:['classId'],suggest:!own(owner,'classId')});
      if (key === 'traitIds') return ref('trait',{multi:true,idOnly:true});
      if (key === 'party' && Array.isArray(owner.partyIds))
        return ref('party',{roster:true, singleRoster:true});
      if (key === 'party') return ref('party',{ids:['partyId'],suggest:!own(owner,'partyId')});
      if (key === 'family') return ref('family',{ids:['familyId'],suggest:!own(owner,'familyId')});
      if (key === 'location') return ref(townFallback()?'city':'region',{suggest:true,place:'character'});
      if (key === 'officeId') return ref('office',{idOnly:true});
      if (key === 'departmentId') return ref('department',{idOnly:true});
    }
    if (/^officeTree\.\d+(?:\.subs\.\d+)*(?:\.positions\.\d+)?$/.test(group)) {
      if (key === 'faction') return faction();
      if (key === 'ownerFactionId') return ref('faction',{idOnly:true});
      if (key === 'holder') return person('holderId');
      if (key === 'additionalHolders') return ref('person',{multi:true});
      if (key === 'regionId') return ref('region',{idOnly:true});
    }
    if (/^cities\.\d+$/.test(group)) {
      if (key === 'faction') return faction();
      if (key === 'region') return suggest('region');
      if (key === 'regionId' || key === 'mapRegionId') {
        const other=owner[key==='regionId'?'mapRegionId':'regionId'];
        return ref('region',{idOnly:true,cityPlace:true,
          lock:has(raw)&&has(other)&&text(raw)!==text(other)?'两处地块编号不一致，请先核对原卷。':''});
      }
    }
    if (/^adminHierarchy(?:\.[^.]+\.divisions)?\.\d+(?:\.children\.\d+)*$/.test(group)) {
      if (key === 'governor') return person('governorId');
      if (key === 'commander') return person('commanderId');
      if (key === 'capitalChildId') return ref('child',{idOnly:true});
      if (key === 'officialPosition') return suggest('office');
      // tm-circuit-governance 的运行口径：含斜线是直属官署/官名，否则是职位 ID。
      if (key === 'governorOffice') return ref('office',{officeBinding:true});
      if (key === 'factionName') return faction();
    }
    if (/^military\.initialTroops\.\d+$/.test(group)) {
      if (key==='commanderTitle') return suggest('office');
      if (key === 'commander') return person('commanderId','commanderCharacterId');
      if (key === 'faction') return faction();
      if (key === 'payingFactionId' || key === 'ownerFactionId') return ref('faction',{idOnly:true});
      if (key === 'militarySystemId' || key === 'systemId') return ref('system',{idOnly:true});
      if (key === 'garrison' || key === 'location') {
        // 晚唐的驻地/位置存地块编号，旁边另存可读名称。没有该格式的旧卷仍是地点记述。
        const emptyPair=raw==='' && owner.garrison==='' && owner.location==='' &&
          owner.garrisonName==='' && owner.locationName==='' && armyUsesRegionIds(sc);
        const locationPair = emptyPair || has(raw) && has(owner.garrisonName) && has(owner.locationName) &&
          owner.location === owner.garrison && owner.locationName === owner.garrisonName &&
          arr(sources(sc,'region')).some(o=>text(o?.id)===text(raw) && text(o?.name)===text(owner.garrisonName));
        return ref(!locationPair && townFallback()?'city':'region',{suggest:!locationPair,place:'army',idOnly:locationPair,locationPair,required:locationPair});
      }
    }
    if (/^(?:events|timeline)(?:\.[^.]+)?\.\d+$/.test(group)) {
      if (key === 'linkedChars' || key === 'actors') return ref('person',{multi:true});
      if (key === 'linkedFactions') return ref('faction',{multi:true});
      if (key === 'affectedRegion') return suggest('region');
      if (key === 'chainNext') return suggest('event');
      const targets = {characterId:'person', factionId:'faction', targetCharacterId:'person', targetFactionId:'faction',
        armyId:'troop', targetArmyId:'troop', cityId:'city', regionId:'region', officeId:'office', nextEventId:'event'};
      if (own(targets,key)) return ref(targets[key],{idOnly:true});
    }
    return null;
  }
  function create(sc) {
    const tables = new Map();
    function describe(path) {
      const link = format(sc,path);
      if (!link) return null;
      const tableKey = link.kind === 'child' ? link.group + '.children' : link.kind;
      if (!tables.has(tableKey)) tables.set(tableKey,catalog(sc,link.kind,link.owner));
      const table = tables.get(tableKey);
      const ids = (link.singleRoster ? arr(link.owner.partyIds) : link.ids.map(k => link.owner[k])).filter(has);
      if (link.legacy && !ids.length && has(link.flagged?.id ?? link.derived)) ids.push(link.flagged?.id ?? link.derived);
      const values = link.multi ? arr(link.raw) : [link.raw];
      const idLike = v => has(v) && table.byId.has(text(v)) && !table.byName.has(text(v));
      const qualified = link.officeBinding && (text(link.raw).includes('/') || !has(link.raw) && table.byId.size===0);
      const storedId = link.legacy ? link.idOnly : link.officeBinding ? !qualified : link.idOnly || (!link.singleRoster && !link.ids.length &&
        values.some(idLike) && !values.some(v => table.byName.has(text(v)) && !table.byId.has(text(v))));
      const other = link.other ? lookup(describeEnd(link.owner,link.other,table)) : null;
      return {...link, table, qualified, storedId, oldIds:ids, peer:other?.row,
        conflictingIds:new Set(ids.map(text)).size > 1};
    }
    return {describe};
  }
  // 仅补充能通过原卷规则解析的关联名，不按近似字符串匹配或假造上级关系。
  function recordNames(view, path, keys) {
    return keys.map(key=>{
      const link=view.describe(path+'.'+key);
      if (!link || link.lock || link.multi) return '';
      const match=locationChoice(link)||lookup(link);
      return match.warning?'':match.row?.name || '';
    });
  }
  function describeEnd(owner,key,table) {
    return {raw:owner[key],table,oldIds:[owner[key+'Id']].filter(has),storedId:false};
  }
  function lookup(link, value=link.raw) {
    const {table,oldIds,conflictingIds,storedId} = link;
    const paired = oldIds.length > 0 && !link.multi;
    if (conflictingIds) return {warning:'编号不一致',value:oldIds.join(' / ')};
    const query = paired ? oldIds[0] : value;
    if (!has(query)) return {empty:true};
    const ids = table.byId.get(text(query)) || [];
    const ns = (link.qualified ? table.byOffice : table.byName).get(text(query)) || [];
    const idMode = paired || storedId || !ns.length && ids.length;
    const found = idMode ? ids : ns;
    if (found.length !== 1 || (!paired && !storedId && ns.length && ids.length && ids[0] !== ns[0]))
      return {warning:found.length ? '同名或同号' : link.kind==='trait' ? '本卷未列定义' : '原值未匹配',value:text(query)};
    const row = found[0];
    const mismatch = paired && !link.idOnly && has(value) && row.name !== text(value);
    return {row,warning:mismatch ? (link.legacy && link.flagged ? '开局原称与人物名不同' : '名称与编号不符') : '',value:text(query)};
  }
  // A legacy location may be historical wording and still have a valid explicit map binding.
  // Only use verified, matching stable IDs and observations; moved/deleted/conflicting bindings stay visible as warnings.
  function locationChoice(link) {
    if(!link?.suggest||link.kind!=='region'||!link.place||link.owner.dispersed)return null;
    const {owner,table,raw}=link, binding=owner.mapLocationBinding;
    if(binding?.schema!==global.TMMapLocations?.schema||binding?.status!=='resolved'||!has(binding.regionId))return null;
    const norm=v=>text(v).trim();
    if(norm(owner.location)!==norm(binding.observedLocation) ||
      link.place==='army'&&norm(owner.garrison)!==norm(binding.observedGarrison)) return null;
    const ids=['regionId','mapRegionId',link.place==='army'?'garrisonRegionId':'locationId']
      .map(k=>owner[k]).filter(has);
    if(ids.some(id=>text(id)!==text(binding.regionId)))return null;
    const rows=table.byId.get(text(binding.regionId));
    if(rows?.length!==1)return null;
    const row=rows[0];
    return {row,value:text(row.id),originalText:text(raw),geographic:true};
  }
  // Only start-of-game postings. A death flag does not invalidate old
  // written titles, genealogies, events or already recorded appointments.
  function assignmentRole(link) {
    if(link?.kind!=='person')return '';
    if(link.key==='commander'&&/^military\.initialTroops\.\d+$/.test(link.group))return '统帅';
    if(['holder','additionalHolders'].includes(link.key)&&
      /^officeTree\.\d+(?:\.subs\.\d+)*(?:\.positions\.\d+)?$/.test(link.group))return '任职者';
    return '';
  }
  function isDeceased(row) {
    // Use the same start-state check as the game's own identity picker.
    const alive=global.TM.StartContracts?.isAlive;
    return !!row?.source&&(alive?!alive(row.source):row.source.alive===false);
  }
  function unavailable(link, row) {
    const {table,storedId,ids,owner,key} = link;
    if (link.lock) return link.lock;
    const role=assignmentRole(link);
    if(role&&isDeceased(row))return '此人在本卷开局时已殁，不能新选为'+role+'。';
    if (key==='linkedFaction' && (storedId ? table.byName.get(text(row.id)) : table.byId.get(text(row.name)))?.some(v=>v!==row))
      return '此标记既是编号又是其他势力的名称';
    if (link.legacy) {
      if (!has(row.id) || table.byId.get(text(row.id))?.length!==1) return '此条目没有唯一编号';
      if (link.kind==='person' && global.TM.StartContracts?.isAlive && !global.TM.StartContracts.isAlive(row.source)) return '不能以已故人物开局';
      if (link.flagged && own(row.source,'isPlayer') && typeof row.source.isPlayer!=='boolean') return '原开局标记格式特殊';
    }
    if (link.peer === row) return '不能把关系两端设为同一条目';
    if (link.self===row.source || link.noSelf && owner===row.source) return '不能选自身';
    if (link.roster && !link.singleRoster && !link.raw.some(id=>text(id)===text(row.id)) &&
        (arr(row.source?.partyIds).length || has(row.source?.party))) return '已有归属，请到人物档案调整';
    if (key==='holder' && arr(owner.additionalHolders).some(v=>has(v) && (text(v)===row.name || text(v)===text(row.id))))
      return '已列入其他任职者';
    if (key==='additionalHolders' && (has(owner.holderId) ? text(owner.holderId)===text(row.id) :
        has(owner.holder) && (text(owner.holder)===row.name || text(owner.holder)===text(row.id)))) return '已是本职任职者';
    if (link.qualified) return row.qualified && table.byOffice.get(row.qualified)?.length===1 ? '' : '官署与官名不唯一';
    if (link.roster && (!has(row.id) || table.byId.get(text(row.id))?.length !== 1)) return '名册缺少唯一编号';
    if ((storedId || ids.length) && (!has(row.id) || table.byId.get(text(row.id))?.length !== 1)) return '无唯一编号';
    if (!storedId && !row.name) return '缺少名称';
    if (!storedId && !ids.length && !link.singleRoster && table.byName.get(row.name)?.length !== 1) return '同名，原字段仅存名称';
    if (key === 'holder' && (owner.vacantByRule === true || arr(owner.actualHolders).length)) return '本职有专门任职规则，请用专业编辑';
    if (key === 'capitalChildId' && !has(row.id)) return '辖区没有编号';
    if (link.place === 'army' && owner.dispersed) return '散驻总账不绑定单一驻地';
    if (link.kind === 'event' && has(owner.id) && owner.id === row.id) return '不能指向本事件';
    return '';
  }
  function validateRow(link, oldRow) {
    // 筛选顺序是界面状态，不是外键。数组在选择期间换序后，仍按唯一 ID 重新查找。
    const rows = link.kind==='seat'?link.table.byName.get(oldRow.name) : link.qualified ? link.table.byOffice.get(oldRow.qualified) :
      has(oldRow.id) ? link.table.byId.get(text(oldRow.id)) : link.table.byName.get(oldRow.name);
    const row = rows?.length === 1 ? rows[0] : null;
    if (!row || row.name !== oldRow.name || text(row.id) !== text(oldRow.id)) throw Error('条目已变化，请重新选择。');
    const why = unavailable(link,row);
    if (why) throw Error(why);
    return row;
  }
  function typedId(id, old) {
    if (!has(id)) {
      if (typeof old === 'number') throw Error('数字编号没有空值约定，请在专业表单核对。');
      return old === null ? null : '';
    }
    if (typeof old === 'number') {
      if (!Number.isSafeInteger(Number(id)) || String(Number(id)) !== String(id)) throw Error('不能将此编号写成数字。');
      return Number(id);
    }
    return typeof old === 'string' ? String(id) : id;
  }
  function output(link, row, old=link.raw) {
    if (!row) return typedId('',old);
    return link.qualified ? row.qualified : link.storedId ? typedId(row.id, old) : row.name;
  }
  function listEntries(link) {
    return arr(link.raw).map((value,i) => ({value,i,...lookup(link,value),original:true,raw:value}));
  }
  function listValue(link, chosen) {
    return chosen.map(entry => {
      if (entry.original) {
        if (arr(link.raw)[entry.i] !== entry.raw) throw Error('原名单已变化，请重新选择。');
        return entry.raw;
      }
      return output(link,validateRow(link,entry.row),arr(link.raw).find(has));
    });
  }
  function changes(sc, previous, selection) {
    const link = create(sc).describe(previous.path);
    if (!link || link.owner !== previous.owner || !same(link.raw, previous.raw) ||
        !same(link.oldIds, previous.oldIds) || link.storedId!==previous.storedId ||
        !same(link.peer?.id,previous.peer?.id) || link.peer?.name!==previous.peer?.name) throw Error('原条目已变化，请重新选择。');
    const {owner,key,group,multi,ids} = link, edits = [];
    const write = (path,to) => {
      const from = at(sc,path);
      if (!same(from,to)) edits.push({path,from,to});
    };
    const set = (k,to) => write(group ? group + '.' + k : k,to);
    if (link.lock) throw Error(link.lock);
    if (link.roster) return rosterChanges(sc,link,selection,write,edits);
    if (key === 'holder' && (owner.vacantByRule === true || arr(owner.actualHolders).length))
      throw Error('本职有专门任职规则，请用专业编辑。');
    const mirror = (k,old,to) => { if (own(owner,k) && owner[k] === old && has(old)) set(k,to); };
    if (multi) {
      const next = listValue(link, selection);
      if (link.kind==='trait') {
        for (const item of selection.filter(x=>!x.original)) {
          const source=validateRow(link,item.row).source;
          const conflict=next.find(id=>text(id)!==text(source.id) && (text(id)===text(source.opposite) ||
            link.table.byId.get(text(id))?.some(x=>text(x.source.opposite)===text(source.id))));
          if (has(conflict)) throw Error('「'+item.row.title+'」与已有特质相斥，请先移除其中一项。');
        }
      }
      if (key==='additionalHolders' && Number.isSafeInteger(owner.establishedCount) && owner.establishedCount>0 &&
          next.length+(has(owner.holder)||has(owner.holderId)?1:0)>owner.establishedCount && next.length>arr(link.raw).length)
        throw Error('任职者超过原卷编制，请先在专业表单核对员额。');
      set(key,next);
      const alias = key === 'actors' ? 'linkedChars' : key === 'linkedChars' ? 'actors' : '';
      if (alias && Array.isArray(owner[alias]) && same(owner[alias],link.raw)) set(alias,next);
      return edits;
    }
    const row = selection == null ? null : validateRow(link,selection);
    if(row && locationChoice(link)?.row===row)return [];
    if (link.legacy) {
      if (!row || link.lock) throw Error(link.lock || '开局身份不能留空。');
      // 同一选择保留赵构(穿越者赵玖)等旧称，不因“确认”而归一化。
      if (lookup(link).row?.source===row.source) return [];
      if (link.flagged) {
        const before=sc.characters.indexOf(link.flagged), after=sc.characters.indexOf(row.source);
        if (before<0 || after<0) throw Error('人物簿已变化，请重新选择。');
        write('characters.'+before+'.isPlayer',false);
        write('characters.'+after+'.isPlayer',true);
      }
    }
    if (!row && link.required) throw Error(link.locationPair ? '绑定驻地不能留空。' : '关系双方不能留空。');
    if (!row && link.place) throw Error('地名原文请直接编辑。');
    if (!link.idOnly || !ids.length) set(key,output(link,row));
    for (const k of ids) set(k,typedId(row?.id,owner[k]));
    // 只跟随明确同值的镜像；首领小传、统帅头衔、出饷者、玩家身份等独立资料不自动重写。
    if(key==='capital'||key==='capitalName') {
      const alt=key==='capital'?'capitalName':'capital';
      mirror(alt,link.raw,output(link,row,owner[alt]));
    }
    if (key === 'leader' && typeof link.raw === 'string' && owner.leadership?.ruler === link.raw)
      set('leadership.ruler',row?.name || '');
    if (key === 'leader' && group.startsWith('parties.') && typeof link.raw==='string' && owner.leadership?.chief===link.raw)
      set('leadership.chief',row?.name || '');
    if (key === 'faction' && ids.includes('factionId') && owner.ownerFactionId === owner.factionId)
      mirror('ownerFactionId',owner.factionId,typedId(row?.id,owner.ownerFactionId));
    if (key === 'capitalChildId') {
      const children=arr(owner.children), flags=children.filter(x=>x?.capital===true);
      if (flags.length>1 || flags.length && text(flags[0].id)!==text(link.raw))
        throw Error('原卷治所与下辖标记不符，请在专业编辑核对后再改。');
      if (children.some(x=>typeof x?.capital==='boolean')) {
        if (row && !children.some(x=>text(x?.id)===text(row.id) && typeof x.capital==='boolean'))
          throw Error('下辖记录的治所标记格式不一致，请在专业编辑核对。');
        children.forEach((x,i)=>{
          if (typeof x?.capital==='boolean') set('children.'+i+'.capital',!!row && text(x.id)===text(row.id));
        });
      }
    }
    if (key === 'holder' && !arr(owner.actualHolders).length && !arr(owner.additionalHolders).length &&
        Number(owner.establishedCount) === 1 && owner.vacantByRule !== true) {
      if ([0,1].includes(owner.vacancyCount)) set('vacancyCount',row ? 0 : 1);
      if (['occupied','vacant'].includes(owner.occupancyStatus)) set('occupancyStatus',row ? 'occupied' : 'vacant');
    }
    if (key === 'regionId' || key === 'mapRegionId') {
      const other = key === 'regionId' ? 'mapRegionId' : 'regionId';
      if (own(owner,other)&&(!has(owner[other]) || text(owner[other])===text(link.raw))) set(other,typedId(row?.id,owner[other]));
      if(link.cityPlace) {
        const old=lookup(link).row;
        if(old?.name&&owner.regionName===old.name) set('regionName',row?.name||'');
      }
    }
    if (link.place && row) locationEdits(sc,link,row,set);
    return edits;
  }
  // 《晚唐》的名册同时存在于人物及党派。只接收彼此吻合的单一归属，
  // 不从同名、总人数、自由文本或原卷冲突中猜测。先生成整批修订，再由宿主统一提交。
  function rosterChanges(sc, link, selection, write, edits) {
    const warn = reason => { throw Error(reason+'，请用专业编辑核对党派名册。'); };
    const people=arr(sc.characters), parties=arr(sc.parties);
    const unique = (rows,id) => {
      const all=rows.filter(x=>has(id) && text(x?.id)===text(id));
      if (all.length!==1) warn('缺少唯一编号');
      return all[0];
    };
    function checkPerson(person,party) {
      if (!Array.isArray(person.partyIds) || person.partyIds.length>1) warn('兼任或档案格式特殊');
      const actual=person.partyIds[0];
      if (party ? text(actual)!==text(party.id) || person.party!==party.name :
          person.partyIds.length || has(person.party)) warn('人物已有其他归属或双方资料不符');
    }
    function checkParty(party) {
      const ids=party.memberIds, names=party.memberNames;
      if (!Array.isArray(ids) || !Array.isArray(names) || ids.length!==names.length ||
          !same(party.members,names) || new Set(ids.map(text)).size!==ids.length ||
          party.memberCount!==ids.length) warn('党派人数或名册版本不符');
      ids.forEach((id,i)=>{
        const person=unique(people,id);
        if (person.name!==names[i]) warn('成员姓名与编号不符');
        checkPerson(person,party);
      });
    }
    function personFields(person,party) {
      const path='characters.'+people.indexOf(person)+'.';
      write(path+'partyIds',party ? [typedId(party.id,person.partyIds[0])] : []);
      write(path+'party',party?.name || '');
    }
    function rosterFields(party,ids) {
      const path='parties.'+parties.indexOf(party)+'.', names=ids.map(id=>unique(people,id).name);
      write(path+'memberIds',ids);write(path+'memberNames',names);write(path+'members',names);
      write(path+'memberCount',ids.length);
    }
    if (link.singleRoster) {
      const person=unique(people,link.owner.id);
      const old=link.oldIds.length ? unique(parties,link.oldIds[0]) : null;
      const next=selection ? unique(parties,validateRow(link,selection).id) : null;
      checkPerson(person,old);
      if (next===old) return edits;
      if (old) {
        checkParty(old);
        const ids=old.memberIds.filter(v=>text(v)!==text(person.id));
        if (ids.length===old.memberIds.length) warn('原党派未收录此人');
        rosterFields(old,ids);
      }
      if (next) {
        checkParty(next);
        rosterFields(next,next.memberIds.concat(typedId(person.id,next.memberIds[0])));
      }
      personFields(person,next);
    } else {
      const party=unique(parties,link.owner.id);
      checkParty(party);
      const next=listValue(link,selection), prev=party.memberIds;
      if (new Set(next.map(text)).size!==next.length) warn('名册编号重复');
      for (const id of prev) if (!next.some(x=>text(x)===text(id))) personFields(unique(people,id),null);
      for (const id of next) if (!prev.some(x=>text(x)===text(id))) {
        const person=unique(people,id);
        checkPerson(person,null);personFields(person,party);
      }
      rosterFields(party,next);
    }
    return edits;
  }
  function locationEdits(sc, link, row, set) {
    const {owner,key,place} = link, army = place === 'army';
    if (link.locationPair) {
      set(key==='garrison' ? 'location' : 'garrison',typedId(row.id,link.raw));
      set('garrisonName',row.name);
      set('locationName',row.name);
    } else if (army) {
      for (const k of ['garrison','location','garrisonName','locationName']) if (k !== key && own(owner,k) &&
        (owner[k] === link.raw || !owner[k])) set(k,row.name);
    }
    const idKeys = ['mapRegionId','regionId',...(army ? ['garrisonRegionId'] : ['locationId'])].filter(k => own(owner,k));
    const binding = owner.mapLocationBinding;
    if (!idKeys.length && !binding) return;
    const map = arr(sc.map?.regions).length ? sc.map : sc.mapData, resolver = global.TMMapLocations;
    const found = resolver?.resolveText(row.name, map, owner, place, {map,factions:arr(sc.factions)});
    if (found?.status !== 'resolved' || text(found.regionId) !== text(row.id))
      throw Error('地名与地块编号不能唯一对应，请在地图绑定中核对。');
    for (const k of idKeys) set(k,typedId(row.id,owner[k]));
    if (army && own(owner,'garrisonRegionName')) set('garrisonRegionName',row.name);
    if (!binding) return;
    if (binding.schema !== resolver.schema || binding.unreadText) throw Error('此卷使用特殊地点口径，请在地图绑定中核对。');
    const data = {...found,observedLocation:!army || key === 'location' || owner.location === link.raw || own(owner,'location') && !owner.location ? found.sourceText : text(owner.location),
      observedGarrison:army ? found.sourceText : text(owner.garrison)};
    for (const [field,value] of Object.entries(data)) if (own(binding,field)) set('mapLocationBinding.' + field,value);
  }
  // 只有明确使用“直属官署/官名”的行政绑定才随改名；ID、职衔原文与叙事不动。
  function renameOffice(sc,path,next) {
    const from=at(sc,path);
    if (!has(from) || from===next) return null;
    const entity=at(sc,path.slice(0,-5));
    const position=path.includes('.positions.');
    const dept=position ? at(sc,path.split('.positions.')[0]) : entity;
    const changed=new Map(), edits=[{path,from,to:next}];
    const table=catalog(sc,'office');
    let skipped=0;
    for (const item of position ? [entity] : arr(dept?.positions)) {
      if (!has(item?.name) || !has(dept?.name)) continue;
      const old=dept.name+'/'+item.name;
      const updated=position ? dept.name+'/'+next : next+'/'+item.name;
      changed.set(old,updated);
    }
    function visit(nodes,prefix) {
      arr(nodes).forEach((div,i)=>{
        const p=prefix+'.'+i, old=div?.governorOffice;
        if (changed.has(old)) {
          const updated=changed.get(old);
          if (table.byOffice.get(old)?.length!==1) skipped++;
          else if (String(next).includes('/') || table.byOffice.has(updated)) throw Error('更名会让现有主官官位无法区分。请核对官署和官名。');
          else edits.push({path:p+'.governorOffice',from:old,to:updated});
        }
        if (Array.isArray(div?.children)) visit(div.children,p+'.children');
      });
    }
    if (Array.isArray(sc.adminHierarchy)) visit(sc.adminHierarchy,'adminHierarchy');
    else for (const k of Object.keys(sc.adminHierarchy||{}).filter(safePart))
      visit(sc.adminHierarchy[k]?.divisions,'adminHierarchy.'+k+'.divisions');
    return {edits,skipped};
  }
  // 改名只跟随可唯一证明的结构化引用，不替换小传／批注、官衔、地点等自然语言。
  function rename(sc, path, next) {
    if (/^officeTree\.\d+(?:\.subs\.\d+)*(?:\.positions\.\d+)?\.name$/.test(path)) return renameOffice(sc,path,next);
    const match = /^(characters|factions|parties|cities|families|classes)\.(\d+)\.name$/.exec(path);
    if (!match) return null;
    const table = arr(sc[match[1]]), source = table[Number(match[2])], from = source?.name;
    if (!has(from) || from === next) return null;
    const kind = {characters:'person',factions:'faction',parties:'party',cities:'city',families:'family',classes:'estate'}[match[1]];
    const edits = [{path,from,to:next}], links = create(sc);
    const duplicate = table.some(other => other !== source && other?.name === next);
    const unique = table.filter(other => other?.name === from).length === 1;
    let skipped = 0;
    function visit(prefix, owner, keys) {
      if (!owner || typeof owner !== 'object') return;
      for (const key of keys) {
        if (!own(owner,key)) continue;
        const value = owner[key];
        if (Array.isArray(value) ? !value.includes(from) : value !== from) continue;
        const link = links.describe(prefix + '.' + key);
        if (!link || link.kind !== kind || link.storedId || link.suggest) continue;
        const ids = link.oldIds;
        if (ids.length ? !has(source.id) || ids.some(id => text(id) !== text(source.id)) ||
            link.table.byId.get(text(source.id))?.length !== 1 : !unique) { skipped++; continue; }
        if (link.lock) {skipped++;continue;}
        if (key==='linkedFaction' && table.some(v=>v!==source && text(v.id)===text(next)))
          throw Error('改名后，变量关联将与其他势力的编号混淆。请用不同名称。');
        if (!ids.length && duplicate) throw Error('改名后，仅按名称保存的关联将无法区分。请用不同的名称。');
        edits.push({path:link.path,from:value,to:Array.isArray(value) ? value.map(x=>x===from ? next : x) : next});
        if (key === 'leader' && prefix.startsWith('parties.') && owner.leadership?.chief === from)
          edits.push({path:prefix+'.leadership.chief',from,to:next});
        if (key === 'leader' && owner.leadership?.ruler === from)
          edits.push({path:prefix+'.leadership.ruler',from,to:next});
      }
    }
    function each(prefix, keys, nested) {
      arr(at(sc,prefix)).forEach((row,i) => {
        const p = prefix + '.' + i;
        visit(p,row,keys);
        if (nested) nested(p,row);
      });
    }
    function office(p) {
      each(p+'.positions',['holder','additionalHolders','faction']);
      each(p+'.subs',['faction'],office);
    }
    function division(p) { each(p+'.children',['governor','commander','factionName'],division); }
    if (!own(sc,'nativeStart') && sc.playerInfo && typeof sc.playerInfo==='object') {
      const field=kind==='person' ? 'characterName' : kind==='faction' ? 'factionName' : '';
      // 名称与权威对象相符才联动；带别称的旧记述不改写。
      if (field && sc.playerInfo[field]===from) {
        const link=links.describe('playerInfo.'+field);
        if (link && lookup(link).row?.source===source) visit('playerInfo',sc.playerInfo,[field]);
      }
    }
    each('relations',['from','to']);
    each('factionRelations',['from','to']);
    each('factions',['leader','coLeader','members','capitalName','capital']);
    each('families',['currentHead','heir','founder','members']);
    each('classes',['faction','leader','leaders','representativeNpcs','supportingParties']);
    each('items',['owner','holder','currentOwner','ownerName','keeper']);
    for (const key of ['influenceGroups',Array.isArray(sc.offendGroups)?'offendGroups':'offendGroups.groups'])
      each(key,['leader','chief','leaders','members','keyMembers']);
    each('parties',['leader','faction','members','rivalParty'],(prefix,party)=>{
      if (kind!=='person' || !Array.isArray(party?.memberIds) || !has(source.id)) return;
      const indexes=party.memberIds.map((id,i)=>text(id)===text(source.id) ? i : -1).filter(i=>i>=0);
      if (!indexes.length) return;
      if (indexes.length!==1 || !same(party.memberNames,party.members) ||
          !Array.isArray(party.memberNames) || party.memberNames[indexes[0]]!==from ||
          table.filter(row=>text(row?.id)===text(source.id)).length!==1) { skipped++;return; }
      const names=party.memberNames.slice();names[indexes[0]]=next;
      for (const key of ['memberNames','members']) edits.push({path:prefix+'.'+key,from:party[key],to:names});
    });
    each('characters',['faction','party','family','class','studentsIds','mentees','mentor','father','mother','spouse','superior'],
      p=>{ if (kind==='person') each(p+'.familyMembers',['name']); });
    each('cities',['faction']);
    each('officeTree',['faction'],office);
    each('military.initialTroops',['commander','faction']);
    if (kind==='faction') {
      const v=Array.isArray(sc.variables)?['variables']:Object.keys(sc.variables||{}).filter(safePart).map(k=>'variables.'+k);
      for (const path of v) each(path,['linkedFaction']);
    }
    const divisions = Array.isArray(sc.adminHierarchy) ? ['adminHierarchy'] :
      Object.keys(sc.adminHierarchy || {}).filter(safePart).map(k=>'adminHierarchy.'+k+'.divisions');
    for (const p of divisions) each(p,['governor','commander','factionName'],division);
    const events = Array.isArray(sc.events) ? ['events'] :
      Object.keys(sc.events || {}).filter(safePart).map(k=>'events.'+k);
    const timeline=Array.isArray(sc.timeline) ? ['timeline'] :
      Object.keys(sc.timeline || {}).filter(safePart).map(k=>'timeline.'+k);
    for (const p of events.concat(timeline)) each(p,['linkedChars','linkedFactions','actors']);
    return {edits,skipped};
  }
  // 新卷首条还没有可继承的字段风格。只在目标名册有一致、唯一编号（或尚空）时建成对字段。
  // 有旧条目的表，仍按原来只存名称、只存编号或二者并存的约定。不改造导入的行。
  function initialId(rows) {
    if (!Array.isArray(rows)) return;
    if (!rows.length) return '';
    const values=new Set(rows.map(row=>text(row?.id)));
    if (values.size!==rows.length || values.has('')) return;
    if (rows.every(row=>typeof row?.id==='string')) return '';
    if (rows.every(row=>Number.isSafeInteger(row?.id))) return null;
  }
  function newEntry(sc,path,template) {
    const item={...template};
    const rows=arr(at(sc,path));
    const every=fn=>rows.length>0 && rows.every(r=>r && typeof r==='object' && fn(r));
    const strings=(...keys)=>every(r=>keys.every(k=>typeof r[k]==='string'));
    const pair=(name,id=name+'Id')=>{
      if (!rows.length && !own(item,id) && own(item,'name')) {
        const target=id==='factionId'?'factions':['leaderId','commanderId','governorId','ownerCharacterId',
          'founderId','currentHeadId','heirId'].includes(id)?'characters':'';
        const blank=target?initialId(sc[target]):undefined;
        if (blank!==undefined && (!own(item,name) || typeof item[name]==='string')) {
          item[name]='';item[id]=blank;
        }
        return;
      }
      const numeric=every(r=>Number.isSafeInteger(r[id]));
      if (!strings(id) && !numeric) return;
      if (strings(name)) item[name]='';
      else if (every(r=>!own(r,name))) delete item[name];
      else return;
      // 原卷编号为数字时不把新选择偷偷转成字符串，也不擅取 0 作空值。
      item[id]=numeric?null:'';
    };
    if (['characters','military.initialTroops','parties','classes','cities','officeTree'].includes(path)) pair('faction');
    if (['factions','parties','classes'].includes(path)) pair('leader');
    if (path==='factions') {pair('leader','leaderCharacterId');pair('capital');}
    if (path==='families') for (const k of ['founder','currentHead','heir']) pair(k);
    if (path==='items') pair('owner','ownerCharacterId');
    if (path.startsWith('adminHierarchy')) {pair('governor');pair('commander');}
    if (path==='adminHierarchy') pair('factionName','factionId');
    if (path==='cities') {
      // Only create an empty binding if the existing table uses it consistently.
      // Optional dialects are assigned on the first explicit choice instead.
      if(strings('mapRegionId')&&!strings('regionId')) item.mapRegionId='';
      if(strings('regionId')) item.regionId='';
    }
    if (path==='characters') {
      if (every(r=>Array.isArray(r.partyIds)) && strings('party')) {
        item.party='';item.partyIds=[];
      } else pair('party');
      pair('family');pair('class');
      if (arr(sc.traitDefinitions).length && every(r=>Array.isArray(r.traitIds))) item.traitIds=[];
    }
    if (path==='parties') {
      if (every(r=>Array.isArray(r.memberIds) && Array.isArray(r.memberNames) && Array.isArray(r.members) &&
          Number.isSafeInteger(r.memberCount))) Object.assign(item,{memberIds:[],memberNames:[],members:[],memberCount:0});
      else if (strings('members')) {
        item.members='';
        if (every(r=>Number.isSafeInteger(r.memberCount))) item.memberCount=0;
      }
    }
    if (path==='military.initialTroops') {
      pair('commander');pair('commander','commanderCharacterId');
      for (const key of ['ownerFactionId','payingFactionId','militarySystemId']) if (strings(key)) item[key]='';
      if (armyUsesRegionIds(sc)) Object.assign(item,{location:'',garrison:'',locationName:'',garrisonName:''});
    }
    return item;
  }
  function armyUsesRegionIds(sc) {
    const rows=arr(sc.military?.initialTroops);
    if (!rows.length || !rows.every(r=>typeof r?.location==='string' && r.location===r.garrison &&
        typeof r.locationName==='string' && r.locationName===r.garrisonName)) return false;
    const places=new Map(arr(sources(sc,'region')).map(r=>[text(r?.id),text(r?.name)]));
    return rows.some(r=>has(r.garrison) && places.get(r.garrison)===r.garrisonName) &&
      rows.every(r=>!has(r.garrison) || places.get(r.garrison)===r.garrisonName);
  }
  // 新增关系在弹窗内暂存双方。只在本表确有该格式时生成配对 ID，原表没有记录则沿用宿主模板。
  function relationDraft(sc, key, entity) {
    if (key!=='relations' && key!=='factionRelations') throw Error('不是可编辑的关系表。');
    const scenario={...sc,[key]:[entity]}, table=create(scenario);
    const known=arr(sc[key]).filter(item=>item && typeof item==='object');
    const paired=known.length>0 && known.every(x=>own(x,'fromId') && own(x,'toId'));
    if (paired) {entity.fromId='';entity.toId='';}
    const names=table.describe(key+'.0.from').table;
    const byId=!paired && known.some(x=>['from','to'].some(k=>names.byId.has(text(x[k]))&&!names.byName.has(text(x[k])))) &&
      !known.some(x=>['from','to'].some(k=>names.byName.has(text(x[k]))&&!names.byId.has(text(x[k]))));
    const describe = end => {
      const link=table.describe(key+'.0.'+end);
      return byId ? {...link,storedId:true} : link;
    };
    function set(end, selection) {
      if (!['from','to'].includes(end)) throw Error('请重新选择关系双方。');
      const link=describe(end), row=validateRow(link,selection);
      entity[end]=output(link,row);
      if (paired) entity[end+'Id']=typedId(row.id,entity[end+'Id']);
    }
    function finish() {
      const from=lookup(describe('from')), to=lookup(describe('to'));
      if (!from.row || !to.row || from.warning || to.warning || from.row===to.row)
        throw Error('请选择两个不同的条目。');
      return entity;
    }
    return {describe, set, finish};
  }
  // 回到条目使用实际数组中的对象，绝不拿搜索后的行号作原卷下标。
  function destination(sc,link,row) {
    if (!row?.source || link.multi) return null;
    const {buckets}=global.TM.ScrollFields;
    const direct={person:[1,'characters'],faction:[2,'factions'],party:[2,'parties'],family:[1,'families'],
      estate:[2,'classes'],city:[4,'cities'],troop:[6,'military.initialTroops']};
    if (own(direct,link.kind)) {
      const [m,path]=direct[link.kind];
      const r=arr(at(sc,path)).indexOf(row.source),section=buckets(sc,m).findIndex(([key])=>key===path);
      return r<0 || section<0 ? null : {m,r,section,t:0,path:path+'.'+r+'.name'};
    }
    if (link.kind==='event') {
      for (const [section,[path]] of buckets(sc,7).entries()) {
        const r=arr(at(sc,path)).indexOf(row.source);
        if (r>=0) return {m:7,r,section,t:0,path:path+'.'+r+'.name'};
      }
    }
    if (link.kind==='child') {
      const match=/^(adminHierarchy(?:\.[^.]+\.divisions)?)\.(\d+)/.exec(link.group);
      const n=arr(link.owner?.children).indexOf(row.source);
      const section=match ? buckets(sc,4).findIndex(([path])=>path===match[1]) : -1;
      if (n>=0 && section>=0) return {m:4,r:Number(match[2]),section,t:1,path:link.group+'.children.'+n+'.name'};
    }
    if (link.kind==='office' || link.kind==='department') {
      function match(node,p,r) {
        if (!node) return null;
        if (node===row.source && link.kind==='department')
          return {m:3,r,section:0,t:0,path:p+'.name'};
        const pos=arr(node.positions).indexOf(row.source);
        if (pos>=0) return {m:3,r,section:0,t:1,path:p+'.positions.'+pos+'.name'};
        for (const [i,o] of arr(node.subs).entries()) {
          const nested=match(o,p+'.subs.'+i,r);
          if (nested) return nested;
        }
      }
      for (const [r,node] of arr(sc.officeTree).entries()) {
        const found=match(node,'officeTree.'+r,r);
        if (found) return found;
      }
    }
    return null;
  }

  // Reuse the formal game's holder read model only for non-ordinary seats.
  // This does not resolve identity from a historical title or enable editing complex holder arrays.
  function officeEvidence(sc,position) {
    if (!position || !(position.vacantByRule===true || position.occupancyStatus==='unrecorded' ||
        arr(position.actualHolders).length || Number(position.unrecordedCount)>0)) return null;
    const result=global.TM.OfficeHolderState?.read?.({chars:arr(sc.characters)},position);
    if (!result) return null;
    const verified=result.characters.filter(h=>h.char && !isDeceased({source:h.char}));
    const warnings=result.holders.filter(h=>h.identityStatus==='invalid-id'||h.identityStatus==='ambiguous'||h.char&&isDeceased({source:h.char}))
      .map(h=>[h.char&&isDeceased({source:h.char})?'人物已殁':h.identityStatus==='ambiguous'?'同名或同号':'人物编号无对应记录',h.name||h.characterId].filter(Boolean).join('：'));
    const unknown=Math.max(0,result.actualCount-verified.length);
    const label=verified.length?verified.map(h=>h.name).join('、')+(unknown?'；另有 '+unknown+' 人待考':''):
      result.occupied?(warnings.length?'在岗 · 身份待核':'在岗 · 姓名未详'):
      result.vacantByRule?'按制不除':position.occupancyStatus==='unrecorded'?'任职未考定':'未登记';
    return {label,verified,warnings,canonical:arr(position.actualHolders).length>0,
      note:result.vacantByRule?'卷内按制度留空的员额不算普通出缺。':
        unknown?'这份册籍未能核实全部姓名，不会按职衔推定任职。':'仅展示卷内可核实的任职。'};
  }
  // Actual appointments live on office records. A person's honorific is deliberately not evidence.
  function appointments(sc,person,table=create(sc)) {
    if(!person||typeof person!=='object')return [];
    const hits=[];
    function walk(nodes, path, caption, r) {
      arr(nodes).forEach((node,i)=>{
        if(!node||typeof node!=='object')return;
        const p=path+'.'+i, trail=[caption,text(node.name)].filter(Boolean).join(' / '), root=path==='officeTree'?i:r;
        arr(node.positions).forEach((post,j)=>{
          if(!post)return;
          const pos=p+'.positions.'+j, record=officeEvidence(sc,post);
          if(record?.canonical||post.vacantByRule===true){
            if(record?.verified.some(({char})=>char===person))
              hits.push({m:3,r:root,section:0,t:1,path:pos+'.name',officeId:text(post.id),
                name:text(post.name)||'未命名官职',department:trail,label:'卷内已核实任职'});
            return;
          }
          const primary=table.describe(pos+'.holder'), extras=table.describe(pos+'.additionalHolders');
          const holder=primary&&lookup(primary);
          const found=holder?.row?.source===person&&!holder.warning;
          const additional=extras&&listEntries(extras).some(o=>o.row?.source===person&&!o.warning);
          if(!found&&!additional)return;
          hits.push({m:3,r:root,section:0,t:1,path:pos+(found?'.holder':'.additionalHolders'),officeId:text(post.id),
            name:text(post.name)||'未命名官职',department:trail,label:found?'任职者':'其他任职者'});
        });
        walk(node.subs,p+'.subs',trail,root);
      });
    }
    walk(sc.officeTree,'officeTree','',0);
    return hits;
  }
  function rosterChecks(sc) {
    const result=global.TM.AuthoringAgent?.validateDraft?.(sc,'roster-refs')?.results?.['roster-refs'];
    if (!result || result.ok) return [];
    const issues=Object.values(result.issueMap||{});
    return issues.length?issues:[{message:'名册未能核对，请重试。',path:'playerInfo.characterName'}];
  }
  // 不把历史旧称或批注当作硬错误。另合并国师实际检查的编号、开局等问题，
  // 避免“新建同号人物尚未被引用”时，保存报错却在核对面板里看不到该条目。
  function missingReference(link,match=link&&!link.multi?lookup(link):null) {
    if(!link||link.multi||link.lock||link.suggest||link.softList||link.legacy||
        (!link.storedId&&!link.oldIds.length)||match?.warning!=='原值未匹配')return null;
    const canChoose=link.table.rows.some(row=>!unavailable(link,row));
    return {canChoose,message:'本卷找不到此编号对应的'+link.label+(canChoose?
      '。若原对象已更名或删去，可从现有名册改选。':'。当前没有可选对象，请先核对原稿；不会自动补录。')};
  }
  function audit(sc) {
    const fields=global.TM.ScrollFields, catalog=create(sc), issues=[];
    let checked=0, outside=0;
    function visit(m,section,r,base,owner) {
      const title=text(owner?.name || owner?.title || owner?.event) ||
        [text(owner?.from),text(owner?.to)].filter(Boolean).join(' → ') || '第 '+(r+1)+' 项';
      const tabs=fields.groups(sc,m,base,section);
      for (const [t,[,rows]] of tabs.entries()) {
        let group='';
        for (const [path,label,type,,heading] of rows) {
          if (heading) group=heading;
          if (type!=='s') continue;
          const link=catalog.describe(path);
          if (!link || link.suggest || link.softList || link.lock) continue;
          if (m===3 && ['holder','additionalHolders'].includes(link.key)) {
            const info=officeEvidence(sc,link.owner);
            if (info?.canonical) {
              if (link.key==='holder' && info.warnings.length)
                issues.push({m,r,t,section,path,label:'任职身份待核',level:'identity',kind:'官署',
                  title:[title,group].filter(Boolean).join(' / '),messages:[...info.warnings,'原卷采用多席记录，请在专业编辑核对；不会改写旧名。']});
              continue;
            }
          }
          const matches=link.multi?listEntries(link):[lookup(link)];
          const messages=[];
          const repair=missingReference(link,link.multi?null:matches[0]);
          let level=repair?'identity':'legacy';
          for (const item of matches) {
            const missing=(item.empty || !item.row && !item.warning) && link.required;
            if (item.empty && !missing) continue;
            // 缺少随卷定义不足以证明旧特质失效。单列待查数量，不据此自动套用另一套特质库。
            if (link.kind==='trait' && item.warning==='本卷未列定义') { outside++; continue; }
            checked++;
            const reason=missing?'缺少必填对象':item.warning ||
              (item.row && unavailable(link,item.row)) || '';
            if (!reason) continue;
            if (reason==='同名或同号' || reason==='编号不一致' || reason==='名称与编号不符' || missing) level='identity';
            const raw=link.multi ? item.raw : link.raw;
            const detail=has(raw) && has(item.value) && text(raw)!==text(item.value)
              ? text(raw)+' · '+text(item.value) : text(raw) || text(item.value);
            messages.push(repair&&reason==='原值未匹配'?
              repair.message+(detail?' 原编号：'+detail:''):
              reason==='原值未匹配'&&!link.storedId&&!link.oldIds.length?
                ['未能用本卷名册核实这段原文；史料旧称可保留。',detail].filter(Boolean).join(' '):
                [reason,detail].filter(Boolean).join('：'));
          }
          if (messages.length) issues.push({m,r,t,section,path,label,level,kind:link.label,
            title:[title.slice(0,45),group].filter(Boolean).join(" / "),messages,chooseMissing:repair?.canChoose===true});
        }
      }
    }
    for (const m of [0,1,2,3,4,6,7,8]) {
      if (m===0 || m===8) { visit(m,0,0,'',{name:fields.dict[m][0]}); continue; }
      fields.buckets(sc,m).forEach(([path],section)=>{
        arr(at(sc,path)).forEach((owner,r)=>{
          if (owner && typeof owner==='object') visit(m,section,r,path+'.'+r,owner);
        });
      });
    }
    const roster=rosterChecks(sc), byPath=new Map(issues.map(item=>[item.path,item])), extra=[];
    for (const problem of roster) {
      const current=byPath.get(problem.path);
      if (current) {
        current.level='identity';current.messages.unshift(problem.message);continue;
      }
      const parts=/^(characters|factions|military\.initialTroops)\.(\d+)\.(\w+)$/.exec(problem.path);
      if (parts) {
        const [,base,index,key]=parts, m=base==='characters'?1:base==='factions'?2:6;
        const section=fields.buckets(sc,m).findIndex(([path])=>path===base);
        const actor=at(sc,base)?.[Number(index)];
        if (actor && section!==-1) {
          const idOnly=key==='id';
          extra.push({m,r:Number(index),section,t:0,path:idOnly?base+'.'+index+'.name':problem.path,
            title:actor.name||'第 '+(Number(index)+1)+' 项',label:idOnly?'重复编号':'名册冲突',kind:'编号',
            messages:[problem.message+(idOnly?' 在专业编辑核对编号。':'')],level:'identity'});continue;
        }
      }
      extra.push({m:0,r:0,section:0,t:0,path:'playerInfo.characterName',title:'开局',label:'身份核对',kind:'玩家',
        messages:[problem.message],level:'identity'});
    }
    return {checked,issues:extra.concat(issues),outside,roster:roster.length};
  }
  global.TM.ScrollLinks = {recordNames,officeIndex:sc=>catalog(sc,'office'),create, lookup, locationChoice, affinity, appointments, officeEvidence, assignmentRole, isDeceased, unavailable, listEntries, changes, rename, relationDraft, destination, audit, missingReference, rosterChecks, newEntry, initialId};
})(window);
