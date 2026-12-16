// 书卷 · 条目与引用。只以现有选择器、开局规则和原生编号为依据。
// 删除前重新核对正文；不级联，不自动迁移旧值，不在剧本里另存关系图。
(function (global) {
  'use strict';
  const {ScrollFields:fields,ScrollLinks:links,ScrollDocument:doc,AuthoringAgent:agent,StartCompiler} = global.TM;
  const app=global.TM_SCENARIO_EDITOR_RESET_APP;
  const {dict,buckets,groups,at,safePart}=fields;
  const object=v=>!!v && typeof v==='object' && !Array.isArray(v);
  const arr=v=>Array.isArray(v) ? v : [];
  const text=v=>typeof v==='string' || typeof v==='number' ? String(v) : '';
  const live=()=>doc.adapter.getScenario();
  const rootNames={characters:'人物',factions:'势力',parties:'党派',classes:'阶层',families:'家族',
    relations:'人物关系',factionRelations:'势力关系',officeTree:'官署',cities:'城邑',items:'物品',
    military:'军队',adminHierarchy:'辖区',events:'事件',rigidHistoryEvents:'历史节点',timeline:'编年',
    nativeStart:'开局方案',playerInfo:'开局身份',map:'地图',mapData:'地图副本',influenceGroups:'影响集团',
    offendGroups:'利益集团',variables:'变量',rules:'规则',imperialEdicts:'诏令'};
  const nameOf=(obj,i)=>text(obj?.name || obj?.title || obj?.event) ||
    [text(obj?.from),text(obj?.to)].filter(Boolean).join(' → ') || '第 '+(i+1)+' 项';
  const idKey=key=>/(?:Id|Ids|ID|IDs|_id|_ids|Ref|Refs)$/.test(key);
  const relationNames={
    characters:'characterName playerCharacter playerName actor actors npc npcName leader commander ruler holder governor chief chancellor regent head heir father mother spouse members memberNames mentor students mentees additionalHolders currentHead linkedChars',
    factions:'factionName faction ownerKey currentOwnerKey originalOwnerKey ownerFaction playerFaction payerFaction capitalFaction linkedFaction linkedFactions fromFaction toFaction',
    officeTree:'department departmentName governorOffice',
    cities:'capital capitalName city cityName',
    parties:'party partyName rivalParty supportingParties',
    classes:'class className',families:'family familyName',events:'nextEvent chainNext',
    military:'army armyName troop troopName unitName',adminHierarchy:'adminBinding parentDivision'
  };
  function sectionAt(sc,path) {
    if (typeof path!=='string' || !path.split('.').every(safePart) || agent.isBlocked(path)) return null;
    for (const m of [1,2,3,4,6,7]) {
      const rows=buckets(sc,m), section=rows.findIndex(([p])=>p===path);
      if (section>=0) return {m,section,path,label:rows[section][1],root:path.split('.')[0]};
    }
    return null;
  }
  function assertOpen(path,r) {
    const sc=live(), group=sectionAt(sc,path), row=arr(at(sc,path))[r];
    if (!group || !fields.canPatch(group.root) || !Number.isSafeInteger(r) || r<0 || !object(row))
      throw Error('此处不是可单独处理的条目。请在专业编辑中核对。');
    return {sc,group,row};
  }
  function target(path,r) {
    const {group,row}=assertOpen(path,r);
    return {...group,r,row,title:nameOf(row,r),lease:doc.adapter.captureLease()};
  }
  function verify(ticket) {
    doc.requireCurrent(ticket?.lease);
    const current=assertOpen(ticket.path,ticket.r);
    if (ticket.row!==current.row || ticket.root!==current.group.root) throw Error('此条目已变化，请重新核对。');
    return current;
  }
  // 直接关联预览：忽略与人名相同的自由文字，按原编号与可辨认的唯一名称找真实条目。
  function outgoing(sc,m,r,section) {
    const path=buckets(sc,m)[section]?.[0], base=path ? path+'.'+r : '', table=links.create(sc), rows=[];
    if (path && !object(at(sc,base))) return rows;
    for (const [t,[,specs]] of groups(sc,m,base,section).entries()) {
      for (const [field,label,type] of specs) {
        if (type!=='s') continue;
        const link=table.describe(field);
        if (!link || link.suggest || link.kind==='trait') continue;
        const list=link.multi ? links.listEntries(link) : [links.lookup(link)];
        const focus={m,r,t,section,path:field};
        const values=list.filter(x=>!x.empty && (x.row || x.warning));
        if (!values.length && !link.required) continue;
        const first=values[0], row=first?.row;
        const dest=row && values.length===1 ? links.destination(sc,{...link,multi:false},row) : null;
        rows.push({label,title:values.length>1 ? values.length+' 项' : row?.title || text(first?.value) || '待选择',
          warning:!values.length || values.some(item=>item.warning),path:field,focus,dest});
      }
    }
    return rows;
  }
  // 只列当前界面真正可定位的反向引用。已有成对编号时按编号定位，不把另一个同名者误判为被引用。
  function reverse(sc) {
    const table=links.create(sc), index=new Map(), covered=new Set();
    function remember(target,item) {
      if (!object(target)) return;
      if (!index.has(target)) index.set(target,new Map());
      const refs=index.get(target);
      if (!refs.has(item.path)) refs.set(item.path,item);
    }
    function visit(m,section,r,base,owner) {
      const title=base ? nameOf(owner,r) : dict[m][0];
      for (const [t,[,specs]] of groups(sc,m,base,section).entries()) {
        let sub='';
        for (const [field,label,type,,heading] of specs) {
          if (heading) sub=heading;
          if (type!=='s') continue;
          const link=table.describe(field);
          if (!link || link.suggest || link.kind==='trait') continue;
          const hit={m,r,t,section,path:field,label,base,
            title:[title.slice(0,50),sub].filter(Boolean).join(' · '),
            aliases:link.ids.map(id=>link.group+'.'+id)};
          covered.add(field);
          for (const alias of hit.aliases) covered.add(alias);
          const ids=link.oldIds.length && !link.multi;
          const values=ids ? link.oldIds : link.multi ? arr(link.raw) : [link.raw];
          for (const value of values) {
            if (!text(value)) continue;
            const result=links.lookup(link,value);
            if (result.row) { remember(result.row.source,hit);continue; }
            const byId=link.table.byId.get(text(value)) || [];
            const byName=ids || link.storedId ? [] :
              (link.qualified ? link.table.byOffice : link.table.byName).get(text(value)) || [];
            for (const row of byId.concat(byName)) remember(row.source,{...hit,warning:result.warning});
          }
        }
      }
    }
    for (const m of [0,1,2,3,4,6,7,8]) {
      if (m===0 || m===8) { visit(m,0,0,'',sc);continue; }
      buckets(sc,m).forEach(([path],section)=>arr(at(sc,path)).forEach((owner,i)=>{
        if (object(owner)) visit(m,section,i,path+'.'+i,owner);
      }));
    }
    return {covered,resolve:(row,path,r)=>[...(index.get(row)?.values() || [])].filter(item=>item.base!==path+'.'+r)};
  }
  let cache;
  function incoming(sc,path,r,renew=false) {
    const row=arr(at(sc,path))[r];
    if (!object(row)) return [];
    if (!cache || cache.sc!==sc || renew) cache={sc,...reverse(sc)};
    return cache.resolve(row,path,r);
  }
  function invalidate() { cache=null; }
  // 选择器以外还有外部扩展、开局身份和地图上的稳定引用。这里只标“需核对”，
  // 不猜字段意义、不碰未知键。数字编号只查明显的引用键，不能把相同的年龄当作外键。
  function examine(ticket) {
    const {sc,row}=verify(ticket),{path,r,root}=ticket;
    const refs=incoming(sc,path,r,true), carried=new Set(cache.covered);
    for (const hit of refs) for (const key of [hit.path,...hit.aliases]) carried.add(key);
    const caution=[], identity=text(row.id), name=text(row.name);
    const names=new Set((relationNames[root] || '').split(' '));
    const self=path+'.'+r;
    let extra=0;
    function warn(key,reason) {
      if (carried.has(key)) return;
      carried.add(key);
      if (caution.length<25) {
        const top=key.split('.')[0];
        const label=Object.hasOwn(rootNames,top) ? rootNames[top] : '扩展字段';
        caution.push({path:key,label,title:reason});
      } else extra++;
    }
    const present=v=>Array.isArray(v) && v.length>0;
    if (row.isPlayer===true) warn(self+'.isPlayer','本条标记为开局人物');
    if (present(row.positions) || present(row.subs) || present(row.children))
      warn(self,'下属条目尚未移出');
    if (path==='parties' && (present(row.memberIds) || present(row.members) || present(row.memberNames)))
      warn(self+'.members','请先在名册中移出成员');
    if (identity && arr(at(sc,path)).some((other,index)=>index!==r && text(other?.id)===identity))
      warn(self+'.id','本表存在相同编号，请先辨认');
    const strongId=identity && typeof row.id==='string' && !/^\d+$/.test(identity) && identity!==name;
    const exact=(v,k,p)=>{
      if (!text(v) || carried.has(p)) return;
      const idMatch=identity && text(v)===identity && (idKey(k) || strongId && !/^(?:name|description|bio|desc|title|note|notes|text|id)$/.test(k));
      const nameMatch=name && text(v)===name && (names.has(k) ||
        root==='factions' && /^map(?:Data)?\.factions\.\d+\.(?:key|name|label)$/.test(p));
      if (idMatch || nameMatch) warn(p,idMatch?'编号仍在使用':'同名关联尚需核对');
    };
    function scan(value,p,containerKey) {
      if (p===self || !value || typeof value!=='object' || carried.has(p)) return;
      if (Array.isArray(value)) {
        for (let i=0;i<value.length;i++) {
          const child=value[i];
          // 地图坐标占百万项；纯数字对不含引用，额外属性仍须检查。
          if (!idKey(containerKey) && Array.isArray(child) && child.length===2 && typeof child[0]==='number' && typeof child[1]==='number') continue;
          if (object(child) && typeof child.x==='number' && typeof child.y==='number' && Object.keys(child).length===2) continue;
          if (typeof child==='object') scan(child,p+'.'+i,containerKey);
          else if (typeof child==='string' || idKey(containerKey)) exact(child,containerKey,p+'.'+i);
        }
        return;
      }
      for (const key of Object.keys(value)) {
        const field=p ? p+'.'+key : key, child=value[key];
        if (field===self || carried.has(field)) continue;
        if (strongId && key===identity) warn(field,'编号仍作索引');
        if (typeof child==='object') scan(child,field,key);
        else exact(child,key,field);
      }
    }
    scan(sc,'','');
    return {refs,caution,extra,blocked:!!(refs.length || caution.length || extra)};
  }
  // 二次点击才落笔。只拆当前数组，其他章节与两幅地图不与新稿串改。
  function remove(ticket) {
    const {sc,group:{root}}=verify(ticket);
    if (examine(ticket).blocked) throw Error('仍有引用或下属条目，请先核对。');
    const branch={[root]:sc[root]};
    StartCompiler.assertData(branch);
    const copy=agent.makeDraft(branch);
    at(copy,ticket.path).splice(ticket.r,1);
    verify(ticket);
    app.commitScenarioEdit(copy,'删除'+ticket.label+' · '+ticket.title,ticket.lease,{root});
  }
  const noCopy=new Set(['relations','factionRelations','timeline','rigidHistoryEvents']);
  const preserve={
    characters:'age gender birthplace ethnicity culture faith morality ability politics intelligence charm command martial loyalty reputation',
    factions:'color strength economy militaryStrength ideology governmentType system regime',
    parties:'style type influence cohesion color',classes:'scale influence influenceBase satisfaction unrestThreshold',
    families:'ancestralSeat tier',items:'type rarity quantity value effect',cities:'type population walls',
    officeTree:'type rank level',military:'type troopType unitType soldiers morale training loyalty strength supply discipline equipment readiness',
    events:'category type importance year month day turn',adminHierarchy:'level type terrain'
  };
  // 用同一套新建模板与编号规则，只带入白名单内的作者数据，绝不复制开局标记、
  // 任职、队伍、父子树、党派名册、排他权限及未知扩展键。原条目一字不动。
  function model(ticket) {
    const {sc,row,group:{m,section,root,path}}=verify(ticket);
    if (noCopy.has(root) || !Object.hasOwn(preserve,root)) return null;
    const whitelist=new Set(preserve[root].split(' ')), values=[], prose=[];
    const seen=new Set();
    for (const [,specs] of groups(sc,m,path+'.'+ticket.r,section)) {
      for (const [field,label,type] of specs) {
        const key=field.slice(path.length+String(ticket.r).length+2);
        if (seen.has(key) || key.includes('.') || !Object.hasOwn(row,key) || !safePart(key) ||
            agent.isBlocked(field) || !['string','number','boolean'].includes(typeof row[key])) continue;
        const part={key,label,value:row[key]};
        if (whitelist.has(key)) values.push(part);
        else if (type==='a' && /^(?:bio|desc|description|narrative|story|note|background|duties)$/.test(key)) prose.push(part);
        seen.add(key);
      }
    }
    return {values,prose};
  }
  function draft(sc,path,caption) {
    const group=sectionAt(sc,path);
    if (!group || noCopy.has(group.root)) throw Error('暂不支持此种条目的复制。');
    const {m,section,root}=group, rows=arr(at(sc,path));
    const name=String(caption ?? '').trim();
    if (!name || name.length>90) throw Error('请填写 1 至 90 字的名称。');
    const item=links.newEntry(sc,path,app.buildEntityTemplate(root));
    item.name=name;
    // 占位文案属于编辑器，不写进作者的新正文。
    for (const k of Object.keys(item)) if (/^(?:待补|待生成|由新版剧本编辑器创建)/.test(text(item[k]))) item[k]='';
    if (object(item.aiPersona) && item.aiPersona.style==='待生成') item.aiPersona.style='';
    if (m===3) Object.assign(item,{positions:[],subs:[]});
    if (m===4 && section) item.children=[];
    if (m===6) Object.assign(item,{soldiers:0,morale:50,training:50,loyalty:50});
    if (rows.length && rows.every(x=>Number.isSafeInteger(x?.id))) {
      const id=rows.reduce((n,x)=>Math.max(n,x.id),0)+1;
      if (!Number.isSafeInteger(id)) throw Error('编号已超出范围，请先核对本表。');
      item.id=id;
    }
    if (!text(item.id) || rows.some(o=>text(o?.id)===text(item.id))) throw Error('新编号与原卷冲突，未加入。请重试。');
    return item;
  }
  function duplicate(ticket,name,includeText=false) {
    const {sc}=verify(ticket), spec=model(ticket);
    if (!spec) throw Error('此类条目须从新增入口单独填写。');
    const item=draft(sc,ticket.path,name);
    if (arr(at(sc,ticket.path)).some(o=>text(o?.name)===item.name))
      throw Error('复制时请用可区分的新名称。');
    for (const part of spec.values.concat(includeText ? spec.prose : [])) item[part.key]=part.value;
    verify(ticket);
    doc.commit(doc.prepare(ticket.path,item,true),'据「'+ticket.title+'」新建「'+item.name+'」');
    return item;
  }
  global.TM.ScrollRecords={target,sectionAt,outgoing,incoming,invalidate,examine,remove,model,draft,duplicate};
})(window);
