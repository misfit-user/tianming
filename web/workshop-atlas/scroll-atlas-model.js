/* 著卷 · 舆图数据层。直接索引正式地图，不导入第二个地图工程。
 * 天下读势力 ID，省道读正式 MapCircuits，州县读地块 ID。显示名从不充当选区。
 * 每笔命令只产生可审查的路径清单；写回、撤销、重做均由剧本宿主掌管。 */
(function (g,factory) {
  'use strict';
  if(typeof module==='object' && module.exports) module.exports=factory(require('../tm-map-realm-layout.js'),require('../tm-map-circuits.js'),require('./scroll-atlas-shape.js'),require('./scroll-atlas-survey.js'),require('./scroll-atlas-establish.js'),require('./scroll-atlas-lay.js'));
  else (g.TM=g.TM||{}).ScrollAtlasModel=factory(g.TMMapRealmLayout,g.TM.MapCircuits,g.TM.ScrollAtlasShape,g.TM.ScrollAtlasSurvey,g.TM.ScrollAtlasEstablish,g.TM.ScrollAtlasLay);
})(typeof window==='undefined'?this:window,function(layout,circuits,shape,survey,establish,laying) {
  'use strict';
  const obj=v=>v!=null && typeof v==='object' && !Array.isArray(v);
  const arr=v=>Array.isArray(v)?v:[];
  const own=(o,k)=>o!=null && Object.prototype.hasOwnProperty.call(o,k);
  const text=v=>typeof v==='string' || typeof v==='number'?String(v).trim():'';
  const safe=k=>typeof k==='number'?Number.isInteger(k)&&k>=0:typeof k==='string'&&k.length>0&&!['constructor','__proto__','prototype'].includes(k);
  // 另抄一份：写成 JSON 也存不下的键不抄
  function deep(v) {
    if(v===null || typeof v!=='object') return v;
    if(Array.isArray(v)) return v.map(x=>x===undefined?null:deep(x));
    const out={};
    for(const k in v) if(v[k]!==undefined && typeof v[k]!=='function' && k!=='__proto__') out[k]=deep(v[k]);
    return out;
  }
  const rid=r=>text(r?.id??r?.mapRegionId);
  const fid=f=>text(f?.id??f?.stableId??f?.key??f?.sid??f?.name);
  const rawOwner=r=>text(r?.factionId || r?.currentOwner || r?.owner || r?.currentOwnerKey || r?.ownerKey || r?.stableFactionId);
  const colour=v=>/^#(?:[\da-f]{3}|[\da-f]{6})$/i.test(text(v)) ? text(v) : '';
  const terrainLabels=Object.freeze({plains:'平原',mountains:'山地',hills:'丘陵',grassland:'草原',forest:'林地',coastal:'沿海',desert:'荒漠',swamp:'湿地',river:'河谷',water:'水域',island:'岛屿',plateau:'高原'});
  const terrainLabel=t=>own(terrainLabels,t)?terrainLabels[t]:text(t);
  function many(table,id,value) {
    if(!table.has(id)) table.set(id,[]);
    table.get(id).push(value);
  }
  const one=(table,id)=>table.get(id)?.length===1?table.get(id)[0]:null;
  // 白纸：幅面就是正式游戏里的那片山川（东经 55–160、南纬 10–北纬 67，一度二十点）。在上头绘的地，进了游戏就落在原处；
  // 国师读它，也报得出经纬
  const SHEET=Object.freeze({width:2100,height:1540,projection:Object.freeze({type:'equirectangular',bbox:Object.freeze([55,-10,160,67]),scale:20,offset:Object.freeze([0,0])})});
  const BLANK=Object.freeze({regions:Object.freeze([]),...SHEET,source:'tm-atlas',atlasSchema:'tm-atlas/1'});
  // 一块地也没有、也没说自己是哪片山川的图，就当白纸
  const unlaid=m=>obj(m)&&!arr(m.regions).length&&!obj(m.projection);
  function mapsOf(sc) {
    const list=['map','mapData'].filter(k=>arr(sc?.[k]?.regions).length);
    return list.length?list:['map','mapData'].filter(k=>Array.isArray(sc?.[k]?.regions));
  }
  function index(sc,field=mapsOf(sc)[0]) {
    if(!layout || typeof circuits?.indexCircuits!=='function') throw Error('正式地图的分级模块未加载。');
    const map=!obj(sc[field])?BLANK:unlaid(sc[field])?{...sc[field],...SHEET}:sc[field], regions=arr(map.regions);
    const factions=new Map(),rows=new Map(),names=new Map(),legends=new Map(),aliases=new Map();
    arr(sc.factions).forEach((f,i)=>{
      const id=fid(f),name=text(f?.name);
      if(!id||!name||!safe(id)) return;
      many(rows,id,{id,name,f,i});many(names,name,id);
    });
    const legendList=Array.isArray(map.factions)?map.factions.map((f,i)=>[text(f?.key || f?.id || f?.label),f,i]):Object.entries(map.factions||{}).map(([k,v])=>[k,v,k]);
    for(const [k,v,slot] of legendList) {
      if(!k || !obj(v)) continue;
      const id=text(v.scenarioFactionId) || (rows.has(k)?k:one(names,text(v.scenarioFactionName || v.name || v.label || k))) || k;
      if(!legends.has(id) || k===id) legends.set(id,{k,v,slot});
      many(aliases,k,id);
    }
    for(const [id,list] of rows) {
      const row=list[0],legend=legends.get(id);
      const errors=[];
      if(list.length!==1) errors.push('势力编号重复');
      if(names.get(row.name).length!==1) errors.push('势力名称重复，正式账册无法区分');
      factions.set(id,{...row,legend,why:errors.join('；'),color:colour(row.f.color)||colour(legend?.v?.color)||colour(legend?.v?.scenarioFactionColor),keys:new Set()});
    }
    function ownerOf(r) {
      const id=rawOwner(r);
      return rows.has(id)?id:one(aliases,id)||one(names,id)||id||'unowned';
    }
    const lookup=circuits.indexCircuits(map,{layout,ownerOf});
    const byId=new Map(),byName=new Map(),realms=new Map(),slices=new Map(),registry=new Map();
    arr(map.circuitRegistry).forEach((e,i)=>{if(e) many(registry,text(e.key || e.id),{e,i});});
    const cells=regions.map((r,i)=>{
      if(!obj(r)) return null;
      const id=rid(r),label=text(r.name || r.title)||id||'无名地块',owner=ownerOf(r);
      const k=lookup.byRegion.get(r),c=lookup.circuits.get(k);
      const key=JSON.stringify([owner,k]),fac=factions.get(owner),legend=legends.get(owner);
      const name=fac?.name||text(legend?.v?.scenarioFactionName || r.factionName || r.ownerName || legend?.v?.name || legend?.v?.label)||(owner==='unowned'?'未归属':owner);
      const color=fac?.color||colour(r.factionColor)||colour(r.color)||colour(legend?.v?.color)||'#908674';
      if(fac && text(r.currentOwnerKey || r.ownerKey)) fac.keys.add(text(r.currentOwnerKey || r.ownerKey));
      if(!realms.has(owner)) realms.set(owner,{key:owner,label:name,color,fac,cells:[],slices:[]});
      const realm=realms.get(owner);
      if(!slices.has(key)) {
        const slice={key,id:k,label:c?.label||'未编省道',owner,color,realm,circuit:c,cells:[],registered:!!one(registry,k)};
        slices.set(key,slice); realm.slices.push(slice);
      }
      const slice=slices.get(key);
      const cell={i,id,label,owner,fac,color,r,realm,slice,circuit:c};
      realm.cells.push(cell);slice.cells.push(cell);many(byId,id,cell);many(byName,label,cell);
      return cell;
    }).filter(Boolean);
    for(const cell of cells) {
      cell.why=!cell.id?'无地块编号，暂只读':byId.get(cell.id).length!==1?'地块编号重复，暂只读':cell.r.mutable===false?'地块已锁定':'';
      cell.sameName=byName.get(cell.label).length>1;
    }
    // 主角那一方（图上着缃黄）：先认编号，再认名
    const pi=obj(sc.playerInfo)?sc.playerInfo:{},pid=text(pi.factionId),lead=(rows.has(pid)?pid:one(names,text(pi.factionName)))||'';
    return {map,field,cells,byId,byName,realms,slices,factions,legends,registry,lead,circuits:lookup.circuits};
  }

  // Lazily clone just the ancestors of edited values. Never deep-clone the whole map,
  // nor keep the active document inside an edit descriptor.
  function writer(base) {
    const root={...base},made=new WeakSet([root]),paths=[],seen=new Set();
    function write(path,value,remove=false) {
      if(!Array.isArray(path)||!path.length||!path.every(safe)) throw Error('此区划编号不能安全写入。');
      let p=root;
      for(const k of path.slice(0,-1)) {
        if(!own(p,k)||(!obj(p[k])&&!Array.isArray(p[k]))) throw Error('原卷对应记录已变化，无法写入。');
        if(!made.has(p[k])) {p[k]=Array.isArray(p[k])?p[k].slice():{...p[k]};made.add(p[k]);}
        p=p[k];
      }
      const key=path[path.length-1];
      if(remove?!own(p,key):own(p,key)&&p[key]===value) return;
      if(remove && Array.isArray(p)) {
        if(key!==p.length-1) throw Error('不可在历史中留下空地块。');
        p.pop();
      } else if(remove) delete p[key]; else p[key]=value;
      const signature=JSON.stringify(path);
      if(!seen.has(signature)) {seen.add(signature);paths.push(path);}
    }
    return {root,paths,write};
  }
  function copyFrom(base,source,paths) {
    // Whole-branch writes cover their descendants. On a large province a
    // quadratic scan here made a single undo visibly stall the canvas.
    const tx=writer(base),slots=new Set(paths.map(p=>JSON.stringify(p))),pop=[];
    for(const path of paths) {
      if(path.some((_,i)=>i>0&&slots.has(JSON.stringify(path.slice(0,i))))) continue;
      let p=source;
      for(const k of path.slice(0,-1)) {
        if(!safe(k)||!own(p,k)) throw Error('历史记录与地图结构不一致。');
        p=p[k];
      }
      const k=path[path.length-1];
      if(Array.isArray(p)&&!own(p,k)) pop.push(path);
      else tx.write(path,own(p,k)?deep(p[k]):undefined,!own(p,k));
    }
    // A new polygon may have several neighbours. Restore appended edges
    // from the tail first, regardless of the order in the history record.
    pop.sort((a,b)=>b.at(-1)-a.at(-1)).forEach(path=>tx.write(path,undefined,true));
    return tx.root;
  }
  function checkCell(idx,id) {
    const c=one(idx.byId,id);
    if(!c||c.why) throw Error(c?.why||'地块编号缺失或重复，未写入。');
    return c;
  }
  function requireSame(a,b) {
    if(a.owner!==b.owner || a.slice.id!==b.slice.id || a.label!==b.label || a.r.terrain!==b.r.terrain)
      throw Error('地图与副本的原值不一致，未覆盖任何一方。');
  }
  function clean(value) {
    if(typeof value!=='string'||!value.trim()||value.length>100||/[\u0000-\u001f\u007f]/.test(value)) throw Error('名称与地形须为 1 至 100 字的单行文字。');
    return value.trim();
  }
  function targetOf(idx,id) {
    const row=idx.factions.get(id);
    if(!row || row.why) throw Error(row?.why || '请从本卷登记的势力中选择。');
    const key=row.keys.size===1?[...row.keys][0]:row.id;
    return {...row,key,color:row.color||idx.realms.get(id)?.color||'#908674'};
  }
  function ownerValues(o,t,mapRecord) {
    const value=mapRecord?t.id:t.name,stable=mapRecord?t.key:t.id;
    const next={owner:value,currentOwner:value,controller:value,factionId:t.id,factionName:t.name,ownerName:t.name,
      ownerKey:stable,currentOwnerKey:stable,controllerKey:stable,stableFactionId:stable};
    if(mapRecord) Object.assign(next,{initialOwner:value,initialOwnerKey:stable,color:t.color,factionColor:t.color});
    for(const k of ['factionKey','stableOwnerKey','mapFactionId','ownerFactionId','controllerFactionId','sovereignFactionId','groupKey'])
      if(own(o,k)) next[k]=t.id;
    for(const k of ['currentOwnerName','controllerName','currentFactionName','initialOwnerName','faction'])
      if(own(o,k)&&typeof o[k]==='string') next[k]=t.name;
    if(!mapRecord) for(const k of ['initialOwner','initialOwnerKey','factionColor'])
      if(own(o,k)) next[k]=k==='initialOwner'?value:k==='initialOwnerKey'?t.id:t.color;
    return next;
  }
  function localValues(o,cell,values,target,mapRecord) {
    const old=cell.label,v={};
    if(values.name) {
      for(const k of ['name','title','province','provinceName','label','displayName','regionName'])
        if(o[k]===old || k==='name'&&mapRecord) v[k]=values.name;
      if(Array.isArray(o.accountingLeafNames) && o.accountingLeafNames.includes(old))
        v.accountingLeafNames=o.accountingLeafNames.map(x=>x===old?values.name:x);
    }
    if(values.terrain && (mapRecord || own(o,'terrain'))) {
      v.terrain=mapRecord || o.terrain===cell.r.terrain ? values.terrain : terrainLabel(values.terrain);
    }
    if(target) Object.assign(v,ownerValues(o,target,mapRecord));
    return v;
  }
  function assign(tx,path,values) {
    for(const [key,value] of Object.entries(values)) tx.write(path.concat(key),value);
  }
  function syncLegend(tx,idx,target) {
    if(!target||target.legend) return;
    const row={id:target.id,key:target.id,name:target.name,label:target.name,scenarioFactionId:target.id,scenarioFactionName:target.name,color:target.color};
    if(Array.isArray(idx.map.factions)) tx.write([idx.field,'factions'],idx.map.factions.concat(row));
    else if(obj(idx.map.factions)) {
      if(own(idx.map.factions,target.id)) throw Error('图例中已经有同号的其他势力。');
      tx.write([idx.field,'factions',target.id],row);
    } else if(idx.map.factions==null) tx.write([idx.field,'factions'],{[target.id]:row});
    else throw Error('图例格式不兼容，未强行替换。');
  }
  function bindingOf(r) {
    const b=r.adminBinding;
    return text(obj(b)?b.id || b.divisionId || b.regionId:b) || rid(r);
  }
  // 正式行政树只认 divisions / children。prefectures 是来源存根，不能当作第二套下辖地。
  // 地理省道可能跨势力拆分；以地块所在的真实父节点匹配分段，不按省名或地区同名猜测。
  function jurisdictions(sc,idx=index(sc)) {
    const slots=[],byNode=new Map(),byPath=new Map(),byId=new Map(),byPlace=new Map();
    const cells=new Map(),slices=new Map(),seen=new Set();
    const add=(base,nodes,parent,rootKey)=>{
      if(base.length>42)return;
      for(const [i,node] of arr(nodes).entries()){
        if(!obj(node)||seen.has(node))continue;
        seen.add(node);
        const path=base.concat(i),slot={i:slots.length,node,rootKey,parent,path,pathKey:path.join('.'),children:[]};
        slots.push(slot);byNode.set(node,slot);byPath.set(slot.pathKey,slot);
        if(parent)parent.children.push(slot);
        if(text(node.id))many(byId,text(node.id),slot);
        for(const id of new Set([text(node.mapAccounting?.logicalRegionId),text(node.mapRegionId)].filter(Boolean)))many(byPlace,id,slot);
        for(const key of ['children','divisions'])add(path.concat(key),node[key],slot,rootKey);
      }
    };
    const h=sc.adminHierarchy;
    if(Array.isArray(h))add(['adminHierarchy'],h,null,'');
    else for(const [k,root] of Object.entries(h||{}))if(safe(k)&&!k.includes('.'))add(['adminHierarchy',k,'divisions'],root?.divisions,null,k);
    for(const c of idx.cells) {
      const b=bindingOf(c.r);
      let slot=one(byId,b);
      if(!slot&&!byId.has(b)) {
        const alt=one(byPlace,c.id);
        if(alt&&(!alt.node.id||text(alt.node.id)===c.id))slot=alt;
      }
      if(!slot||idx.byId.get(c.id)?.length!==1)continue;
      const explicit=text(slot.node.mapAccounting?.logicalRegionId||slot.node.mapRegionId);
      if(explicit&&explicit!==c.id)continue;
      if(slot.cell||slot.conflict){if(slot.cell)cells.delete(slot.cell.id);slot.cell=null;slot.conflict=true;continue;}
      slot.cell=c;cells.set(c.id,slot);
    }
    for(const s of idx.slices.values()){
      const parents=new Set(s.cells.map(c=>cells.get(c.id)?.parent).filter(Boolean));
      if(parents.size>1)continue;
      const src=s.circuit?.entry;
      let slot=parents.values().next().value;
      if(!slot){
        const refs=new Set([s.id,text(src?.sourceAdminId),...s.cells.map(c=>text(c.r.data?.parentDivisionId))].filter(Boolean));
        const choices=slots.filter(q=>!q.cell&&!q.parent&&
          (refs.has(text(q.node.id))||s.id===q.node.mapRegionId||s.id===q.node.regionId)&&
          (q.rootKey===s.owner||h[q.rootKey]?.factionId===s.owner||q.rootKey==='player'&&sc.playerInfo?.factionId===s.owner));
        if(choices.length===1)slot=choices[0];
      }
      if(!slot&&s.cells.length===1){
        const leaf=cells.get(s.cells[0].id);
        if(leaf&&text(leaf.node.id)===text(src?.sourceAdminId)&&leaf.node.id)slices.set(s.key,leaf);
      }
      if(!slot||slot.cell||slot.conflict)continue;
      if(slot.slice&&slot.slice.key!==s.key){slices.delete(slot.slice.key);slot.slice=null;slot.conflict=true;continue;}
      slot.slice=s;slices.set(s.key,slot);
    }
    const link=slot=>slot?.cell?{id:slot.cell.id}:slot?.slice?{scope:slot.slice.id,owner:slot.slice.owner}:null;
    return {idx,slots,cells,slices,byId,byNode,byPath,link,unique:id=>one(byId,text(id))};
  }
  // 这一处离不离得开原来的省道：离不开就说缘故
  function rooted(c,j) {
    if(!c||c.why||!c.slice?.registered)return c?.why||'原省道没有唯一登记。';
    const slot=j.cells.get(c.id),parent=slot?.parent;
    if(c.slice.circuit.members.length<2)return '这是本省道最后一块辖地。请保留至少一块。';
    if(slot&&text(parent?.node.capitalChildId)===text(slot.node.id)&&slot.node.id)return '这里是原辖区治所。请先在行政区划另选治所。';
    if(slot&&!parent&&slot.node.children?.length)return '此地有直属子辖区，不能直接改隶。';
    if(slot&&parent&&!Array.isArray(parent.node.children))return '旧卷采用特殊层级，无法迁移。';
    if(!slot&&(c.r.adminBinding||c.r.data?.mapAccounting||j.slots.length))return '州县没有唯一的行政绑定。';
    return slot&&!slot.rootKey?'旧卷没有可核实的势力辖区。':'';
  }
  function circuitOptions(sc,idx,c,j=jurisdictions(sc,idx)) {
    const why=rooted(c,j);
    if(why)return {rows:[],why};
    const slot=j.cells.get(c.id),parent=slot?.parent;
    const rows=c.realm.slices.filter(s=>{
      if(s.id===c.slice.id||!s.registered)return false;
      if(!slot)return true;
      const dest=j.slices.get(s.key);
      return !!(dest&&dest!==parent&&!dest.cell&&!dest.parent&&dest.rootKey===slot.rootKey&&
        safe(dest.node.id)&&Array.isArray(dest.node.children)&&!dest.node.mapAccounting&&
        !dest.node.children.some(x=>text(x?.id)===text(slot.node.id)));
    });
    return {rows,why:rows.length?'':'本势力没有可接收此地的其他省道。'};
  }
  // 省道上的户口、田亩、赋税、仓储、产出，记的是下属之和：州县搬了家，这几样随它走，
  // 原来的几层上级减去、新的上级加上。比率、指数一类不是和，不动；写着 0 而下属有数的是「未汇总」，也不动。
  const SUMS=/^(population(\.(mouths|total|households|ding))?|populationDetail\.(?!mouthsPerDing$)\w+|byGender\.(male|female)|byAge\.\w+\.count|bySettlement\.[^.]+\.(mouths|households)|baojia\.\w+Count|carryingCapacity\.(arable|water|historicalCap)|(fiscalDetail|fiscal)\.(claimedRevenue|actualRevenue|remittedToCenter|retainedBudget|resources\.\w+\.\w+)|publicTreasuryInit\.\w+|economyBase\.(?!commerceCoefficient$|roadQuality$).+)$/;
  function sumsOf(node) {
    const out=[],look=(v,p)=>{
      if(typeof v==='number'){if(v&&SUMS.test(p.join('.')))out.push([p,v]);}
      else if(obj(v)&&p.length<4)for(const k of Object.keys(v))look(v[k],p.concat(k));
    };
    for(const k of ['population','populationDetail','byGender','byAge','bySettlement','baojia','carryingCapacity','fiscalDetail','fiscal','publicTreasuryInit','economyBase'])look(node[k],[k]);
    return out;
  }
  // 路径在这一层及以上的几层，由近而远（path 从势力根算起）
  const above=(root,path)=>{const out=[];for(let n=path.length-2;n>1;n-=2)out.push(at(root,path.slice(0,n)));return out;};
  // 城乡分项（bySettlement）在现成的卷里，上级写的常不是下属之和：对得上的（容得几口人的四舍五入）才跟着加减，对不上的原样留着。
  // 四舍五入的零头留在上级那里，搬空了也不抹：整道搬家时下属一处处加回来，总数还是原来那个。
  // blank：上级那里本来就没汇总的几样（unsummed）——下属归队时照样留着 0，不替它汇总。
  const peek=(o,p)=>p.reduce((x,k)=>x==null?undefined:x[k],o);
  const unsummed=(node,parent)=>[...sumsOf(node).map(([p])=>p),...(node.population>0?[['population','mouths'],['population','households']]:[])]
    .filter(p=>peek(parent,p)===0).map(p=>p.join('.'));
  function carry(node,from,to,blank=[]) {
    const sums=sumsOf(node);
    const put=(o,p,n)=>{at(o,p.slice(0,-1))[p.at(-1)]=+n.toFixed(6);};
    const kids=o=>[...arr(o.children),...arr(o.divisions)],rest=(o,p)=>kids(o).reduce((n,x)=>n+(x===node?0:peek(x,p)||0),0);
    const loose=p=>p[0]==='bySettlement',tallies=(o,p,v)=>!loose(p)||Math.abs(peek(o,p)-rest(o,p)-v)<=Math.max(6,kids(o).length/2);
    // 州县只记一个人口数、省道却分记口与户的（晚唐）：口、户各跟着搬
    const heads=typeof node.population==='number'?[['mouths',node.population],['households',node.populationDetail?.households]]:[];
    for(const [k,v] of heads)if(v>0) {
      const lump=o=>obj(o.population)&&typeof o.population[k]==='number';
      for(const a of from)if(!to.includes(a)&&lump(a)&&a.population[k]>=v)put(a,['population',k],a.population[k]-v);
      if(!blank.includes('population.'+k))for(const b of to)if(!from.includes(b)&&lump(b)&&(b.population[k]||kids(b).every(x=>x===node||!x.population)))put(b,['population',k],b.population[k]+v);
    }
    for(const [p,v] of sums) {
      for(const a of from)if(!to.includes(a)&&(peek(a,p)>=v||loose(p)&&typeof peek(a,p)==='number')&&tallies(a,p,v)) {
        const left=peek(a,p)-v;put(a,p,kids(a).some(x=>x!==node)?Math.max(0,left):left);
      }
      if(!blank.includes(p.join('.')))for(const b of to)if(!from.includes(b)&&typeof peek(b,p)==='number'&&(peek(b,p)||!rest(b,p))&&tallies(b,p,0))put(b,p,peek(b,p)+v);
    }
  }
  const circuitId=(idx,j,name,used=[])=>keyFor('atlas-circuit-',name,new Map([...idx.registry,...j.byId,...used.map(k=>[k,1])]));
  // 另立一道：照这处原先那一道的格式立一条空账，登进名册；这一处随后改隶过来
  function foundCircuit(sc,all,c,j,edit,tx) {
    const name=clean(edit.circuitName),slot=j.cells.get(c.id),model=slot?.parent?.node,old=c.slice.label;
    if(all.some(mi=>arr(mi.map.circuitRegistry).some(r=>r&&[r.name,r.key,r.id].includes(name))))throw Error('本卷已经有「'+name+'」，直接选它就好。');
    const key=edit.newCircuitId||circuitId(all[0],j,name);
    if(typeof key!=='string'||!safe(key)||key.length>180||all[0].registry.has(key)||j.byId.has(key))throw Error('新省道的编号不合用。');
    if(slot) {
      const {children:_c,prefectures:_p,...like}=model||{level:'province',regionType:'省道',mappedRegions:[]},node=deep(like);
      for(const [p] of sumsOf(node))at(node,p.slice(0,-1))[p.at(-1)]=0;
      for(const k of ['description','governor','governorId','governorOffice','officialPosition','historicalTitle','strategicValue','specialCulture'])if(own(node,k))node[k]='';
      for(const k of ['leadingGentry','academies','religiousSites','recentDisasters','threats','tradeRoutes'])if(own(node,k))node[k]=[];
      Object.assign(node,{id:key,name,children:[]});
      for(const k of ['mapRegionId','regionId'])if(own(like,k))node[k]=key;
      if(own(like,'mappedRegions'))node.mappedRegions=[];
      if(own(like,'capitalChildId'))node.capitalChildId=text(slot.node.id);
      tx.write(['adminHierarchy',slot.rootKey,'divisions',sc.adminHierarchy[slot.rootKey].divisions.length],node);
    }
    for(const mi of all) {
      const {note:_n,sourceRegionId:_s,...like}=one(mi.registry,c.slice.id).e,row={...deep(like),name};
      for(const k of ['id','key','sourceAdminId'])if(own(row,k))row[k]=key;
      if(own(row,'memberRegionIds'))row.memberRegionIds=[];
      tx.write([mi.field,'circuitRegistry',mi.map.circuitRegistry.length],row);
      const past=arr(mi.map.provinceMigration),from=past.find(r=>r&&r.adminId===text(model?.id));
      if(from)tx.write([mi.field,'provinceMigration',past.length],{...deep(from),id:key,name,adminId:key,memberRegionIds:[]});
    }
    const books=arr(sc.publicTreasuryConfig?.accounts),pool=books.find(a=>a?.kind==='pool'&&a.id==='pool:'+c.slice.id);
    if(pool)tx.write(['publicTreasuryConfig','accounts',books.length],{...deep(pool),id:'pool:'+key,name:text(pool.name).replace(old,()=>name),members:[]});
    return {id:key,label:name};
  }
  // 省道的合计库（只读，是所辖各处库的和）跟着辖地走
  function movePool(tx,node,from,to) {
    const books=arr(tx.root.publicTreasuryConfig?.accounts),mine=node&&books.find(a=>a?.source?.kind==='region'&&text(a.source.id)===text(node.id));
    const [p,q]=[from,to].map(id=>books.findIndex(a=>a?.kind==='pool'&&a.id==='pool:'+id));
    if(!mine||p<0||q<0||!arr(books[p].members).includes(mine.id)||arr(books[q].members).includes(mine.id))return;
    tx.write(['publicTreasuryConfig','accounts',p,'members'],books[p].members.filter(x=>x!==mine.id));
    tx.write(['publicTreasuryConfig','accounts',q,'members'],[...arr(books[q].members),mine.id]);
  }
  function stageJurisdiction(sc,all,edit,tx) {
    let fresh=null;
    if(edit.circuitName) {
      const j=jurisdictions(sc,all[0]),c=checkCell(all[0],edit.id),why=rooted(c,j);
      if(why)throw Error(why);
      fresh=foundCircuit(sc,all,c,j,edit,tx);
      sc=tx.root;all=all.map(mi=>index(sc,mi.field));
    }
    const idx=all[0],c=checkCell(idx,edit.id),j=jurisdictions(sc,idx);
    const options=fresh?{rows:[fresh]}:circuitOptions(sc,idx,c,j),dest=fresh||options.rows.find(o=>o.id===edit.circuitId);
    if(!dest)throw Error(options.why||'请从同一势力已登记的省道中选择，不可越级或跨势力改隶。');
    const slot=j.cells.get(c.id),oldParent=slot?.parent,newParent=fresh?one(j.byId,fresh.id):j.slices.get(dest.key);
    const originalId=oldParent?.node.id||c.r.data?.parentDivisionId;
    const newId=newParent?.node.id||dest.id;
    const relink=(o,direct=false)=>{
      const next={};
      if(direct||own(o,'parentId'))next.parentId=dest.id;
      if(direct||own(o,'circuitId'))next.circuitId=dest.id;
      if(direct||own(o,'circuitName'))next.circuitName=dest.label;
      if(own(o,'parentDivisionId')||!direct&&slot)next.parentDivisionId=newId;
      if(own(o,'provinceId')&&text(o.provinceId)===c.slice.id)next.provinceId=dest.id;
      return next;
    };
    const move=(from,to,key,required)=>{
      if(!from||!to)throw Error('两侧行政登记不完整。');
      if(!own(from,key)&&!own(to,key)&&!required)return;
      if(!Array.isArray(from[key])||!Array.isArray(to[key])||from[key].filter(x=>x===c.id).length!==1||to[key].includes(c.id))
        throw Error('省道登记与地块列表不一致，未强行迁移。');
      from[key]=from[key].filter(id=>id!==c.id);to[key]=[...to[key],c.id];
    };
    for(const mapIndex of all){
      const cell=checkCell(mapIndex,c.id);requireSame(c,cell);
      const from=one(mapIndex.registry,c.slice.id),to=one(mapIndex.registry,dest.id);
      if(!from||!to||from.e.name!==c.slice.label||to.e.name!==dest.label)throw Error('两份地图的省道登记不一致。');
      const a={...from.e},b={...to.e};
      move(a,b,'memberRegionIds',false);
      if(a.memberRegionIds){
        tx.write([mapIndex.field,'circuitRegistry',from.i,'memberRegionIds'],a.memberRegionIds);
        tx.write([mapIndex.field,'circuitRegistry',to.i,'memberRegionIds'],b.memberRegionIds);
      }
      if(arr(mapIndex.map.provinceMigration).length){
        const rows=mapIndex.map.provinceMigration,fi=rows.findIndex(r=>r?.adminId===originalId),ti=rows.findIndex(r=>r?.adminId===newId);
        if(fi<0||ti<0)throw Error('省道来源索引缺失，不能改隶。');
        const old={...rows[fi]},next={...rows[ti]};
        move(old,next,'memberRegionIds',true);
        tx.write([mapIndex.field,'provinceMigration',fi,'memberRegionIds'],old.memberRegionIds);
        tx.write([mapIndex.field,'provinceMigration',ti,'memberRegionIds'],next.memberRegionIds);
      }
      for(const [i,node] of arr(mapIndex.map.localityLayer).entries())if(text(node?.regionId)===c.id&&node.regionName===c.slice.label)
        tx.write([mapIndex.field,'localityLayer',i,'regionName'],dest.label);
      const base=[mapIndex.field,'regions',cell.i];
      assign(tx,base,relink(cell.r,true));
      if(obj(cell.r.data))assign(tx,base.concat('data'),relink(cell.r.data));
      for(const [i,row] of arr(mapIndex.map.items).entries())if(row&&rid(row)===c.id)
        assign(tx,[mapIndex.field,'items',i],relink(row,true));
    }
    if(slot){
      const root=deep(sc.adminHierarchy[slot.rootKey]);
      const atSlot=s=>at(root,s.path.slice(2));
      const a=oldParent?atSlot(oldParent):root,b=atSlot(newParent);
      const list=oldParent?'children':'divisions',node=atSlot(slot);
      if(a[list]?.filter(x=>x===node).length!==1||!node||!b)throw Error('原行政位置不唯一，无法迁移。');
      if(oldParent)move(a,b,'mappedRegions',false);
      else if(Array.isArray(b.mappedRegions)&&!b.mappedRegions.includes(c.id))b.mappedRegions.push(c.id);
      carry(node,above(root,slot.path.slice(2)),[b,...above(root,newParent.path.slice(2))]);
      a[list]=a[list].filter(x=>x!==node);
      Object.assign(node,relink(node));
      b.children.push(node);
      // The live node moves exactly once. Preserve historical sources and original
      // fiscal sourceAccountId; only move a parallel seed if both sides have one.
      if(oldParent&&Array.isArray(a.prefectures)&&Array.isArray(b.prefectures)){
        const matches=a.prefectures.filter(x=>x?.id===node.id);
        if(matches.length>1||b.prefectures.some(x=>x?.id===node.id))throw Error('旧卷辖地存根重复，未迁移。');
        if(matches.length){
          a.prefectures=a.prefectures.filter(x=>x!==matches[0]);
          b.prefectures.push(Object.assign(matches[0],relink(matches[0])));
        }
      }
      tx.write(['adminHierarchy',slot.rootKey],root);
      movePool(tx,slot.node,c.slice.id,dest.id);
    }
    const checkIndex=index(tx.root),result=one(checkIndex.byId,c.id);
    if(result?.slice.id!==dest.id||result.owner!==c.owner||(slot&&jurisdictions(tx.root,checkIndex).cells.get(c.id)?.parent?.node.id!==newId))
      throw Error('正式地图与行政层级复核未通过，未写入。');
    return c.label+' · '+c.slice.label+' → '+(fresh?'新设的':'')+dest.label;
  }
  function syncPlaceNames(tx,sc,c,name) {
    for(const [path,rows,army] of [[['characters'],sc.characters,false],[['military','initialTroops'],sc.military?.initialTroops,true]]) {
      for(const [i,row] of arr(rows).entries()) {
        if(!row||row.dispersed) continue;
        const b=row.mapLocationBinding;
        const ids=[row.regionId,row.mapRegionId,b?.regionId,army?row.garrisonRegionId:row.locationId].map(text).filter(Boolean);
        // In the Tang file the location itself is the identifier. A character's
        // title or an army's prose, even if identical to a name, is not an ID.
        const paired=army&&text(row.location)===c.id&&text(row.garrison)===c.id&&
          row.locationName===c.label&&row.garrisonName===c.label;
        if(!paired&&!ids.includes(c.id)) continue;
        if(ids.some(x=>x!==c.id)) throw Error('驻地的编号互有冲突，请先核对「'+text(row.name)+'」的地图绑定。');
        for(const k of ['regionName','locationName',...(army?['garrisonRegionName','garrisonName','regionHint']:[])])
          if(row[k]===c.label) tx.write([...path,i,k],name);
        if(text(b?.regionId)===c.id&&b.regionName===c.label) tx.write([...path,i,'mapLocationBinding','regionName'],name);
      }
    }
  }
  function syncLists(tx,sc,idx,c,v,t) {
    // Human-readable prose is not a reference. Only update arrays and explicit IDs.
    const aliases=new Set([c.id,bindingOf(c.r)]);
    if(!c.sameName) aliases.add(c.label);
    const nextName=v.name || c.label;
    const canonical=c.sameName&&!v.name ? c.id:nextName;
    for(const [i,f] of arr(sc.factions).entries()) if(f) {
      for(const key of ['territories','provinceIds','territory']) {
        if(!Array.isArray(f[key])) continue;
        const useId=key==='provinceIds';
        const old=f[key],out=[];
        let found=false;
        for(const item of old) {
          if(typeof item!=='string'||!aliases.has(item)) {out.push(item);continue;}
          if(t&&i!==t.i) continue;
          const val=useId?c.id:t?canonical:(item===c.label?canonical:item);
          if(!found) out.push(val);
          found=true;
        }
        if(t&&i===t.i&&!found) out.push(useId?c.id:canonical);
        if(out.length!==old.length||out.some((x,j)=>x!==old[j])) tx.write(['factions',i,key],out);
      }
    }
    for(const [i,city] of arr(sc.cities).entries()) {
      if(!city) continue;
      const ids=[city.regionId,city.mapRegionId].map(text).filter(Boolean);
      if(!ids.includes(c.id)) continue;
      if(ids.some(x=>x!==c.id)) throw Error('城邑「'+text(city.name)+'」的地块编号不一致，请先核对。');
      if(t) for(const k of ['faction','factionName','owner','ownerName','factionId','ownerId']) {
        if(typeof city[k]==='string') tx.write(['cities',i,k],k.endsWith('Id')||city[k]===c.owner&&c.owner!==c.realm.label?t.id:t.name);
      }
      if(v.name) for(const k of ['regionName','provinceName','province']) if(city[k]===c.label) tx.write(['cities',i,k],v.name);
    }
    for(const root of ['provinceStats','_provinceToFaction']) if(obj(sc[root])) for(const alias of aliases) if(own(sc[root],alias)) {
      const old=sc[root][alias],next=t?(root==='_provinceToFaction'?t.name:{...old,...ownerValues(old,t,false)}):old;
      if(v.name&&alias===c.label&&alias!==c.id) {
        if(own(sc[root],v.name)) throw Error('新地名与已有的地账冲突。');
        tx.write([root,alias],undefined,true);tx.write([root,v.name],next);
      } else tx.write([root,alias],next);
    }
  }
  // Only divisions/children are live accounting slots. Some old scenarios also
  // contain prefectures, a read-only seed copy. Never transfer that copy twice.
  function walk(node,fn,path,seed=false,depth=0) {
    if(!obj(node) || depth>20) return;
    for(const key of ['divisions','children','prefectures']) for(const [i,x] of arr(node[key]).entries()) {
      if(!obj(x)) continue;
      const p=path.concat(key,i),s=seed||key==='prefectures';
      fn(x,p,s,node);walk(x,fn,p,s,depth+1);
    }
  }
  function at(node,path) { return path.reduce((o,k)=>o[k],node); }
  function syncPublicTreasury(tx,sc,node,c,v,t) {
    // 晚唐的区域府库是正式开局硬校验：账源与行政叶的 factionId 必须一致。
    // 地理合计池只读；一池跨势力时不将全池再标给任何一方。不改成员、金额和保管人。
    if(sc.publicTreasuryConfig?.schema!=='tm-public-treasury/2') return;
    const accounts=arr(sc.publicTreasuryConfig.accounts),ids=new Set([text(node.id)]),changed=new Set();
    if(node.mapAccounting?.schema==='source-partition-v1')
      walk(node,(n,_p,seed)=>{if(!seed&&n.id) ids.add(text(n.id));},[]);
    for(const [i,a] of accounts.entries()) {
      if(!a||a.kind==='pool'||a.source?.kind!=='region'||!ids.has(text(a.source.id))) continue;
      if(t) {tx.write(['publicTreasuryConfig','accounts',i,'factionId'],t.id);changed.add(a.id);}
      if(v.name && a.name===c.label+'公用钱粮') tx.write(['publicTreasuryConfig','accounts',i,'name'],v.name+'公用钱粮');
    }
    if(!changed.size) return;
    const byId=new Map(tx.root.publicTreasuryConfig.accounts.map(a=>[a?.id,a]));
    for(const [i,a] of accounts.entries()) {
      if(!a||a.kind!=='pool'||a.scope!=='regional') continue;
      const refs=arr(a.members).map(x=>typeof x==='string'?x:x?.ref);
      if(!refs.some(id=>changed.has(id))) continue;
      const owners=new Set(refs.map(id=>byId.get(id)?.factionId));
      if(owners.has(undefined)||owners.has(null)) continue;
      tx.write(['publicTreasuryConfig','accounts',i,'factionId'],owners.size>1?'':[...owners][0]);
    }
  }
  function syncAccounts(tx,sc,c,v,t) {
    const h=sc.adminHierarchy;
    if(!obj(h)) return;
    const live=[],seeds=[],binding=bindingOf(c.r);
    for(const [key,root] of Object.entries(h)) walk(root,(node,path,seed)=>{
      const exact=text(node.mapAccounting?.logicalRegionId)===c.id || text(node.mapRegionId)===c.id || text(node.id)===binding;
      if(exact && (text(node.id)===binding || text(node.id)===c.id || (!node.id && text(node.mapRegionId)===c.id)))
        (seed?seeds:live).push({key,path,node});
    },[]);
    if(live.length>1) throw Error('这块地对应多个正式行政账目，未写入。');
    const slot=live[0];
    if(!slot && c.r.data?.mapAccounting?.schema==='source-partition-v1') throw Error('缺少对应的正式行政账目。');
    if(!slot && !seeds.length) return;
    const roots=new Map();
    function edit(key) {
      if(!safe(key)) throw Error('行政根节点编号不安全。');
      if(!roots.has(key)) roots.set(key,own(h,key)?deep(h[key]):{factionId:t.id,factionName:t.name,divisions:[]});
      return roots.get(key);
    }
    for(const s of [slot,...seeds].filter(Boolean)) {
      const node=at(edit(s.key),s.path);
      Object.assign(node,localValues(node,c,v,t,false));
      if(t&&node.mapAccounting?.schema==='source-partition-v1') walk(node,(child,_p,seed)=>{
        if(!seed) Object.assign(child,ownerValues(child,t,false));
      },[]);
    }
    if(slot) syncPublicTreasury(tx,sc,slot.node,c,v,t);
    if(t&&slot) {
      const targetKeys=Object.keys(h).filter(key=>key===t.id||h[key]?.factionId===t.id||
        key==='player' && (sc.playerInfo?.factionId===t.id || sc.playerInfo?.factionName===t.name));
      if(targetKeys.length>1) throw Error('目标势力有多个行政根节点，无法安全转隶。');
      const destKey=targetKeys[0]||t.id;
      if(destKey!==slot.key) {
        const source=edit(slot.key),dest=edit(destKey);
        if(!Array.isArray(dest.divisions)) throw Error('目标势力的行政树无法接收此地。');
        const parent=at(source,slot.path.slice(0,-2)),listKey=slot.path[slot.path.length-2],over=above(source,slot.path);
        const [node]=parent[listKey].splice(slot.path.at(-1),1);
        // 从哪一级出来的、是不是那一级的治所，记在它身上：日后回来，或一道的州县都过去了，凭这个归队
        if(listKey==='children'&&text(parent.id))node.parentDivisionId=parent.id;
        if(node.id&&listKey==='children'&&parent.capitalChildId===node.id){delete parent.capitalChildId;node.capital=true;}
        if(listKey==='children'&&Array.isArray(parent.mappedRegions))parent.mappedRegions=parent.mappedRegions.filter(id=>id!==c.id);
        const binding=text(node.parentDivisionId);
        let destParent=dest.divisions.find(x=>binding&&text(x?.id)===binding&&Array.isArray(x.children)&&!x.mapAccounting);
        const drawn=sc.map?.atlasAdminVersion===1&&c.slice.registered&&canDraw(sc);
        if(drawn) {
          // A newly drawn geographic circuit can span two factions. Give each
          // a separate, uniquely identified administrative segment as needed.
          const hits=dest.divisions.filter(p=>p?.mapRegionId===c.slice.id&&Array.isArray(p.children));
          if(hits.length>1)throw Error('目标省道有多个行政分段。');
          destParent=hits[0];
          if(!destParent) {
            const ids=new Set(jurisdictions(sc).byId.keys());
            const id=nextId('atlas-admin-',ids);
            destParent={id,name:c.slice.label,level:'province',regionType:'省道',factionId:t.id,factionName:t.name,
              mapRegionId:c.slice.id,regionId:c.slice.id,mappedRegions:[],children:[]};
            dest.divisions.push(destParent);
          }
          node.parentDivisionId=destParent.id;
          for(const field of mapsOf(sc)){
            const cell=checkCell(index(sc,field),c.id);
            if(obj(cell.r.data))tx.write([field,'regions',cell.i,'data','parentDivisionId'],destParent.id);
          }
        }
        // Physical jurisdiction does not rewrite historical de jure claims, governor,
        // tax amounts, or the geographic province. Keep ungrouped transferred accounts
        // at the receiving root rather than folding them under an arbitrary capital.
        const blank=unsummed(node,parent);
        carry(node,over,destParent?[destParent]:[]);
        if(destParent) {
          destParent.children.push(node);
          if(Array.isArray(destParent.mappedRegions)&&!destParent.mappedRegions.includes(c.id))destParent.mappedRegions.push(c.id);
        } else dest.divisions.push(node);
        if(listKey==='children'&&!parent.children.length&&source.divisions.includes(parent))follow(source,parent,destKey,drawn,blank);
      }
    }
    // 一级的下属全划走了：这一级连官长、旧账、沿革跟着下属多的一方走（一样多，跟最后这一处），散在那边根下的收归它名下。
    // 留在原主那里只是个没有辖地的空壳，丢掉又把这些一并丢了。自绘的图上，那边已有同一省道的一段，便并进那一段。
    function follow(source,parent,destKey,drawn,blank) {
      const id=text(parent.id);
      if(!id||arr(parent.divisions).length||drawn&&parent.mapRegionId!==c.slice.id)return;
      const kin=key=>{
        const list=arr((roots.get(key)||h[key])?.divisions).filter(x=>x&&x!==parent);
        return drawn?arr(list.find(x=>x.mapRegionId===c.slice.id)?.children):list.filter(x=>text(x.parentDivisionId)===id);
      };
      const home=[destKey,...Object.keys(h)].reduce((a,b)=>kin(b).length>kin(a).length?b:a);
      const root=edit(home),mine=kin(home);
      if(!mine.length)return;
      source.divisions=source.divisions.filter(x=>x!==parent);
      for(const node of mine) {
        const place=text(node.mapAccounting?.logicalRegionId||node.mapRegionId||node.id);
        parent.children.push(node);carry(node,[],[parent],blank);
        if(Array.isArray(parent.mappedRegions)&&place&&!parent.mappedRegions.includes(place))parent.mappedRegions.push(place);
        if(node.capital===true&&text(node.id))parent.capitalChildId=node.id;
      }
      const lord={id:mine[0].factionId,name:mine[0].factionName};
      for(const [k,x] of Object.entries(ownerValues(parent,lord,false)))if(own(parent,k)&&x)parent[k]=x;
      syncPublicTreasury(tx,sc,parent,c,{},lord);
      if(!drawn)root.divisions=[...root.divisions.filter(x=>!mine.includes(x)),parent];
      else {const seg=root.divisions.find(x=>x?.mapRegionId===c.slice.id);for(const [k,x] of Object.entries(parent))if(!own(seg,k))seg[k]=x;}
    }
    for(const [key,root] of roots) tx.write(['adminHierarchy',key],root);
  }
  function stageCell(sc,all,edit,tx) {
    const v=edit.values;
    if(!obj(v)||!Object.keys(v).length||Object.keys(v).some(k=>!['name','terrain','ownerId'].includes(k))) throw Error('只接受州县名、地形和本卷势力。');
    const c=checkCell(all[0],edit.id);
    const changes={},parts=[];
    if(own(v,'name') && clean(v.name)!==c.label) {
      const n=clean(v.name);
      if(all[0].byName.has(n) || all[0].byId.has(n)&&n!==c.id) throw Error('新地名与已有地名或编号相同，请换个名称。');
      changes.name=n;parts.push('更名为'+n);
    }
    if(own(v,'terrain') && clean(v.terrain)!==c.r.terrain) {changes.terrain=clean(v.terrain);parts.push('地形改为'+terrainLabel(changes.terrain));}
    const t=own(v,'ownerId')&&v.ownerId!==c.owner?targetOf(all[0],v.ownerId):null;
    if(t) parts.push(c.realm.label+' → '+t.name);
    if(!parts.length) throw Error('没有待写入的更改。');
    for(const idx of all) {
      const local=checkCell(idx,c.id);requireSame(c,local);
      const target=t&&targetOf(idx,t.id);
      const path=[idx.field,'regions',local.i];
      assign(tx,path,localValues(local.r,local,changes,target,true));
      // Preserve searchable historical text. Do not create a shadow alias
      // that would steal another region's name, existing alias, or ID.
      if(changes.name && local.id!==local.label && !local.sameName &&
        (!own(local.r,'aliases')||Array.isArray(local.r.aliases)) && !idx.byId.has(local.label) &&
        !idx.cells.some(x=>arr(x.r.aliases).includes(local.label)) &&
        !own(idx.map.locationAliases,local.label)) {
        tx.write([...path,'aliases'],[...arr(local.r.aliases),local.label]);
      }
      if(obj(local.r.data)) assign(tx,path.concat('data'),localValues(local.r.data,local,changes,target,false));
      for(const [i,item] of arr(idx.map.items).entries()) if(item&&rid(item)===c.id)
        assign(tx,[idx.field,'items',i],localValues(item,local,changes,target,true));
      if(changes.name)for(const [i,node] of arr(idx.map.localityLayer).entries())if(text(node?.regionId)===local.id){
        for(const field of ['localityName','name'])if(node[field]===local.label)
          tx.write([idx.field,'localityLayer',i,field],changes.name);
      }
      syncLegend(tx,idx,target);
    }
    syncAccounts(tx,sc,c,changes,t);
    if(t||changes.name) syncLists(tx,sc,all[0],c,changes,t);
    if(changes.name) syncPlaceNames(tx,sc,c,changes.name);
    return c.label+' · '+parts.join('、');
  }
  function stageCircuit(sc,all,edit,tx) {
    const n=clean(edit.name),k=edit.id;
    const prev=one(all[0].registry,k),src=all[0].circuits.get(k);
    if(!prev || !src) throw Error('本卷没有唯一的省道登记，不能改名。');
    if(prev.e.name===n) throw Error('省道名称未改动。');
    if([...all[0].registry.values()].some(rows=>rows.some(x=>x.e.name===n||x.e.key===n||x.e.id===n)))
      throw Error('新省道名与已有省道或编号同名，请换一个名称。');
    const memberIds=src.members.map(m=>rid(m.region)).sort();
    const adminIds=new Set([k,text(prev.e.sourceAdminId)].filter(Boolean));
    for(const idx of all) {
      const reg=one(idx.registry,k),c=idx.circuits.get(k);
      if(!reg || !c || reg.e.name!==prev.e.name || JSON.stringify(c.members.map(m=>rid(m.region)).sort())!==JSON.stringify(memberIds))
        throw Error('两份地图的省道或辖地不一致。');
      tx.write([idx.field,'circuitRegistry',reg.i,'name'],n);
      for(const id of memberIds) {
        const cell=checkCell(idx,id);requireSame(checkCell(all[0],id),cell);
        const p=[idx.field,'regions',cell.i],r=cell.r;
        tx.write(p.concat('circuitName'),n);
        if(obj(r.data)&&own(r.data,'circuitName')) tx.write(p.concat('data','circuitName'),n);
        if(text(r.data?.parentDivisionId) && r.data?.parentDivisionId!==id) adminIds.add(text(r.data.parentDivisionId));
      }
      for(const [i,node] of arr(idx.map.localityLayer).entries())if(node?.regionName===prev.e.name&&memberIds.includes(text(node.regionId)))
        tx.write([idx.field,'localityLayer',i,'regionName'],n);
      for(const [i,x] of arr(idx.map.provinceMigration).entries()) if(x && adminIds.has(text(x.adminId)) && x.name===prev.e.name)
        tx.write([idx.field,'provinceMigration',i,'name'],n);
    }
    for(const [key,root] of Object.entries(sc.adminHierarchy || {})) walk(root,(node,path)=>{
      if(adminIds.has(text(node.id))&&node.name===prev.e.name&&!memberIds.includes(text(node.mapRegionId))) tx.write(['adminHierarchy',key,...path,'name'],n);
      if(memberIds.includes(text(node.mapRegionId))&&node.circuitName===prev.e.name) tx.write(['adminHierarchy',key,...path,'circuitName'],n);
    },[]);
    return prev.e.name+' → '+n+' · '+memberIds.length+' 处辖地';
  }
  // 正式寻路以双向 neighbors 为准，roads 在同一对端点上覆盖名称和驿道属性。
  // 禁止在图上凭空连两块不相接的陆地，亦不把海路变成可通行的陆桥。
  const routeKey=(a,b)=>JSON.stringify([a,b].sort());
  // 同一套通路规则用于体检和地图交换。只保留正式画面可识别的字段；
  // 不从外部文件读取交通说明、人物/历史材料或已计算的寻路缓存。
  function roadRows(input,neighbors){
    if(input===undefined)return [];
    if(!Array.isArray(input)||input.length>25000)throw Error('通路表必须是至多 25000 条记录的列表。');
    const seen=new Set(),ids=new Set(),ok=n=>Number.isFinite(n)&&n>0&&n<=100000;
    const safe=(s,max)=>typeof s==='string'&&s.trim()&&s.length<=max&&!/[<>\x00-\x1f\x7f]/.test(s)&&
      !['constructor','prototype','__proto__'].includes(s);
    return input.map((r,i)=>{
      const fail=note=>{throw Error('第 '+(i+1)+' 条通路'+note+'。');};
      if(!r||typeof r!=='object'||Array.isArray(r)||!safe(r.from,180)||!safe(r.to,180))fail('缺少有效端点');
      const {from,to,type,distance}=r,key=routeKey(from,to),record={from,to,type,distance,hasPostRoad:r.hasPostRoad===true};
      if(from===to||!arr(neighbors(from)).includes(to)||!arr(neighbors(to)).includes(from))fail('缺少双向相邻的州县');
      if(seen.has(key))fail('与已有通路重复');seen.add(key);
      if(r.id!=null){
        if(!safe(r.id,240)||ids.has(r.id))fail('编号无效或重复');
        ids.add(r.id);record.id=r.id;
      }
      if(!['land','sea','water'].includes(type))fail('水陆类型不明确');
      if(!ok(distance)||r.distanceKm!=null&&!ok(r.distanceKm))fail('里程无效');
      if(r.distanceKm!=null)record.distanceKm=r.distanceKm;
      if(r.hasPostRoad!=null&&typeof r.hasPostRoad!=='boolean'||record.hasPostRoad&&type!=='land')fail('驿道属性不合法');
      if(r.name!=null&&r.name!==''){
        if(!safe(r.name,60))fail('路名须为 60 字以内单行文字');record.name=r.name.trim();
      }
      return record;
    });
  }
  const mapRoads=idx=>roadRows(idx.map.roads,id=>one(idx.byId,id)?.r.neighbors);
  function roadSignature(row){
    return JSON.stringify([row.id||'',row.name||'',row.type,row.distance,row.distanceKm??null,row.hasPostRoad]);
  }
  function roadTable(idx) {
    const table=new Map();
    for(const [i,r] of arr(idx.map.roads).entries())if(r)many(table,routeKey(r.from,r.to),{i,r});
    return table;
  }
  function route(idx,id,to,table=roadTable(idx)){
    const a=checkCell(idx,id),b=checkCell(idx,to),key=routeKey(id,to);
    if(id===to||arr(a.r.neighbors).filter(x=>x===to).length!==1||arr(b.r.neighbors).filter(x=>x===id).length!==1)
      throw Error('两地没有唯一的双向邻接，不能建立通路。');
    if(idx.map.roads!=null&&!Array.isArray(idx.map.roads))throw Error('此卷的交通表为旧格式，请先核对。');
    const matches=table.get(key);
    if(matches?.length>1)throw Error('两地有多份不同通路，未选择其一。');
    const hit=matches?.[0],r=hit?.r;
    if(r&&(r.mutable===false||r.hasPostRoad!=null&&typeof r.hasPostRoad!=='boolean'))
      throw Error('该通路已锁定或登记有误。');
    return {id,to,from:a.label,target:b.label,i:hit?.i,name:text(r?.name),type:text(r?.type)||'land',
      hasPostRoad:r?.hasPostRoad===true,distance:r?.distance??1,distanceKm:r?.distanceKm??null};
  }
  function routes(idx,id){
    const c=checkCell(idx,id),table=roadTable(idx);
    return arr(c.r.neighbors).map(to=>{
      try{return route(idx,id,to,table);}
      catch(e){return {id,to,from:c.label,target:one(idx.byId,to)?.label||to,why:e.message};}
    });
  }
  function stageRoute(_sc,all,edit,tx) {
    const {id,to,values:v}=edit;
    only(v,['hasPostRoad','name'],[]);
    if(own(v,'hasPostRoad')&&typeof v.hasPostRoad!=='boolean')throw Error('请选择启用或取消驿道。');
    if(own(v,'name')&&(typeof v.name!=='string'||v.name.length>60||/[<>\x00-\x1f\x7f]/.test(v.name)))throw Error('道路名称须为 60 字以内的单行文字。');
    const base=route(all[0],id,to),changes={},notes=[];
    if(own(v,'name')&&v.name.trim()!==base.name){changes.name=v.name.trim();notes.push(changes.name||'清除路名');}
    if(own(v,'hasPostRoad')&&v.hasPostRoad!==base.hasPostRoad){
      if(base.type!=='land')throw Error('驿道只能设在已有的陆路，不会改变水陆类型。');
      changes.hasPostRoad=v.hasPostRoad;notes.push(v.hasPostRoad?'设为驿道':'取消驿道');
    }
    if(!notes.length)throw Error('此通路没有改动。');
    for(const idx of all){
      const src=route(idx,id,to);
      if(['name','type','hasPostRoad','distance','distanceKm','from','target'].some(k=>src[k]!==base[k]))
        throw Error('地图与副本的通路登记不同，请先核对。');
      if(src.i===undefined){
        const item={from:id,to,type:'land',distance:1,hasPostRoad:false,...changes};
        if(!idx.map.roads)tx.write([idx.field,'roads'],[item]);
        else tx.write([idx.field,'roads',idx.map.roads.length],item);
      }else assign(tx,[idx.field,'roads',src.i],changes);
      // 某些旧卷预存了寻路结果；只同步可追溯的双向端点，不覆盖距离和其它字段。
      if(own(changes,'hasPostRoad'))for(const [from,target] of [[id,to],[to,id]]){
        if(!own(idx.map.adjacencyGraph,from))continue;
        const links=arr(idx.map.adjacencyGraph[from]),i=links.findIndex(r=>r?.target===target);
        if(i<0||links.filter(r=>r?.target===target).length!==1)throw Error('待更新的寻路缓存缺项或有重复。');
        tx.write([idx.field,'adjacencyGraph',from,i,'hasPostRoad'],changes.hasPostRoad);
      }
    }
    return base.from+' — '+base.target+' · '+notes.join('、');
  }
  function stageBoundary(_sc,all,edit,tx) {
    const c=checkCell(all[0],edit.id);
    let first=null;
    for(const idx of all) {
      const local=checkCell(idx,edit.id);requireSame(c,local);
      const moved=shape.move(idx.map,local.i,edit.from,edit.to);
      const ids=moved.regions.map(r=>r.id).sort();
      if(first && JSON.stringify(first)!==JSON.stringify(ids)) throw Error('地图与副本的共边不一致。');
      first=ids;
      for(const row of moved.regions) {
        const cell=checkCell(idx,row.id),base=checkCell(all[0],row.id);requireSame(base,cell);
        if(idx!==all[0]&&!shape.alike(shape.polygons(cell.r),shape.polygons(base.r))) throw Error('两份地图的边界不同，未覆盖。');
        assign(tx,[idx.field,'regions',row.i],row.values);
      }
      for(const edge of moved.edges) tx.write([idx.field,edge.table,edge.i,'sharedBoundaryLength'],edge.value);
    }
    return c.label+' · 微调界点'+(first.length>1?'，联动 '+(first.length-1)+' 处邻地':'');
  }
  // Blank/starter maps use ordinary game adminHierarchy roots. The map is not
  // a separate project: generated counties are genuine live administrative rows.
  function addDrawnDivision(sc,tx,circuitId,circuitName,id,name,t,terrain) {
    const s=sc.adminHierarchy,initial=Array.isArray(s),h=initial?{}:deep(s||{});
    const isPlayer=f=>sc.playerInfo?.factionId===f.id||sc.playerInfo?.factionName===f.name;
    const primary=arr(sc.factions).filter(isPlayer);
    if(initial&&s.length) {
      const f=primary.length===1?primary[0]:null;
      if(!f&&s.some(n=>n?.id!==circuitId))throw Error('模板辖区没有明确所属，请先核实开局势力。');
      const key=f?'player':t.id;
      if(!safe(key)||key.includes('.'))throw Error('势力编号不能安全用于新辖区。');
      h[key]={factionId:f?.id||t.id,factionName:f?.name||t.name,divisions:deep(s)};
    }
    const roots=Object.keys(h).filter(k=>k===t.id||h[k]?.factionId===t.id||k==='player'&&isPlayer(t));
    if(roots.length>1)throw Error('目标势力有多个行政根节点。');
    const key=roots[0]||(isPlayer(t)?'player':t.id);
    if(!safe(key)||key.includes('.'))throw Error('势力编号不能安全用于新辖区。');
    if(!own(h,key))h[key]={factionId:t.id,factionName:t.name,divisions:[]};
    const root=h[key];
    if(!Array.isArray(root?.divisions)||root.factionId&&root.factionId!==t.id)throw Error('目标势力行政树格式不符。');
    const ids=new Set();
    for(const r of Object.values(h))walk(r,(n,_p,seed)=>{if(!seed&&n.id)ids.add(n.id);},[]);
    if(ids.has(id))throw Error('地块编号与现有行政条目冲突，未添加。');
    const candidates=root.divisions.filter(n=>n?.id===circuitId||n?.mapRegionId===circuitId);
    if(candidates.length>1)throw Error('省道对应多个行政节点。');
    let parent=candidates[0];
    if(!parent){
      const parentId=ids.has(circuitId)?nextId('atlas-admin-',ids):circuitId;
      if(parentId===id)throw Error('省道与州县的编号不可相同。');
      parent={id:parentId,name:circuitName,level:'province',regionType:'省道',factionId:t.id,factionName:t.name,
        mapRegionId:circuitId,regionId:circuitId,mappedRegions:[],children:[]};
      root.divisions.push(parent);
    }
    if(!own(parent,'children'))parent.children=[];
    if(parent.name!==circuitName||parent.id===id||!Array.isArray(parent.children)||parent.mapAccounting)throw Error('上级登记与本次省道不符。');
    if(parent.mapRegionId&&parent.mapRegionId!==circuitId)throw Error('省道已经对应另一处地理编号。');
    parent.mapRegionId=circuitId;
    if(!Array.isArray(parent.mappedRegions))parent.mappedRegions=parent.children.map(q=>q.mapRegionId).filter(Boolean);
    if(parent.mappedRegions.includes(id))throw Error('此地已列入上级辖地。');
    parent.mappedRegions.push(id);
    const node={id,name,level:'prefecture',divisionType:'州县',regionType:'normal',mapRegionId:id,parentDivisionId:parent.id,
      parentId:circuitId,circuitId,circuitName,terrain,factionId:t.id,factionName:t.name,owner:t.name,children:[]};
    parent.children.push(node);
    tx.write(['adminHierarchy'],h);
    return node;
  }
  function mapGrade(sc) {
    const h=sc.adminHierarchy;
    if(!h||Array.isArray(h))return true;
    if(!obj(h))return false;
    if(!Object.keys(h).length)return true;
    return mapsOf(sc).every(k=>sc[k]?.atlasSchema==='tm-atlas/1'&&sc[k]?.atlasAdminVersion===1)&&
      mapsOf(sc).length>0&&Object.values(h).every(root=>Array.isArray(root?.divisions)&&root.divisions.every(p=>p&&
        !p.mapAccounting&&Array.isArray(p.children)&&p.children.every(n=>n&&!n.mapAccounting&&!arr(n.children).length)));
  }
  function canDraw(sc) {
    const fields=mapsOf(sc);
    if(fields.length===0 && sc.map!=null) {if(!obj(sc.map)) return false;fields.push('map');}
    if(!mapGrade(sc)||sc.publicTreasuryConfig?.schema||sc.mapRuntimeContract)return false;
    return fields.every(k=>{
      const m=sc[k];
      return !m.accountingContract&&!m.provinceMigration&&!m.adjacencyGraph&&
        (!arr(m.regions).length||m.atlasSchema==='tm-atlas/1'||m.source==='scenario-editor-reset-starter') && !m.sourceBudgetModel &&
        (!m.edges||Array.isArray(m.edges)) && (!m.circuitRegistry||Array.isArray(m.circuitRegistry));
    });
  }
  // 照一段文字起的编号：同一段文字总是同一个，已经有人用了才往后添一个数
  function keyFor(prefix,name,used) {
    let n=2166136261;
    for(const ch of name) n=Math.imul(n^ch.codePointAt(0),16777619);
    const key=prefix+(n>>>0).toString(36);
    return used.has(key)?nextId(key+'-',used):key;
  }
  function nextId(prefix,used) {
    let i=1;
    while(used.has(prefix+i)) i++;
    return prefix+i;
  }
  function stageDraw(sc,all,edit,tx) {
    if(!canDraw(sc)) throw Error('本卷已有独立的区划或分账合同，仅可勘定现有地块。');
    const base=all[0],source=edit.id?checkCell(base,edit.id):null;
    if(source&&shape.polygons(source.r).length) throw Error('已有轮廓，不能用绘地操作覆盖。');
    const name=source?source.label:clean(edit.name),id=source?source.id:edit.newId||nextId('atlas-place-',base.byId);
    if(!safe(id)||typeof id!=='string'||id.length>180||/[\u0000-\u001f]/.test(id))throw Error('新地块编号不合规。');
    if(!source&&(base.byName.has(name)||base.byId.has(name))) throw Error('请使用尚未登记的地名。');
    const target=targetOf(base,edit.ownerId);
    const regional=edit.circuitId&&one(base.registry,edit.circuitId);
    if(edit.circuitId&&!regional) throw Error('省道登记已变化，未写入。');
    const label=regional?regional.e.name:clean(edit.circuitName);
    const legacy=arr(sc.adminHierarchy).filter(n=>n?.name===label&&n.id);
    const key=regional?edit.circuitId:edit.newCircuitId||(legacy.length===1&&safe(legacy[0].id)?legacy[0].id:nextId('atlas-circuit-',base.registry));
    if(typeof key!=='string'||!safe(key)||key.length>180||/[\u0000-\u001f]/.test(key))throw Error('新省道编号不合规。');
    if(!regional&&arr(base.map.circuitRegistry).some(r=>r?.name===label||r?.key===key)) throw Error('本卷已有这条省道，请直接在列表中选。');
    if(edit.terrain&&!terrainOptions(base).includes(edit.terrain))throw Error('请从本卷地形表中选择。');
    const selectedTerrain=edit.terrain||source?.r.terrain||terrainOptions(base)[0]||'平原';
    const admin=addDrawnDivision(sc,tx,key,label,id,name,target,selectedTerrain);
    for(const idx of all) {
      const field=idx.field||'map',m=idx.map;
      if(!idx.field) tx.write([field],{...(obj(sc[field])?sc[field]:{}),...BLANK,regions:[]});
      else if(unlaid(sc[field])) for(const k of Object.keys(SHEET)) tx.write([field,k],SHEET[k]);   // 头一块地落下，纸的幅面、经纬跟着写明
      if((source&&!idx.byId.has(id))||(!source&&idx.byId.has(id))) throw Error('两份地图的地块不同，不能补绘。');
      const slot=source?checkCell(idx,id):null,t=targetOf(idx,target.id);
      if(slot) {requireSame(source,slot);if(shape.polygons(slot.r).length)throw Error('副本已有轮廓，不能覆盖。');}
      if(!regional&&idx.registry.has(key) || regional&&one(idx.registry,key)?.e?.name!==label)
        throw Error('两份地图的省道登记不一致。');
      const generated=shape.makePolygon(m,edit.points);
      const old=slot?.r||{},neighbors=new Set(arr(old.neighbors));
      let edgeCount=arr(m.edges).length;
      const edges=[];
      for(const [j,len] of generated.shared) {
        const adjacent=checkCell(idx,rid(m.regions[j]));
        if(adjacent.r.neighbors!=null&&!Array.isArray(adjacent.r.neighbors)) throw Error('邻地的接壤表格式不可直接写入。');
        const linked=new Set(arr(adjacent.r.neighbors));
        neighbors.add(adjacent.id);linked.add(id);
        tx.write([field,'regions',j,'neighbors'],[...linked]);
        edges.push({from:id,to:adjacent.id,type:'land',sharedBoundaryLength:+len.toFixed(6)});
      }
      if(m.edges) for(const edge of edges) tx.write([field,'edges',edgeCount++],edge);
      else if(edges.length) tx.write([field,'edges'],edges);
      const result={...old,id:old.id??id,name,level:'prefecture',mapRegionId:old.mapRegionId??id,
        adminBinding:id,parentId:key,circuitId:key,circuitName:label,terrain:selectedTerrain,
        data:{...(obj(old.data)?old.data:{}),id,name,parentDivisionId:admin.parentDivisionId,mapRegionId:id,circuitName:label,circuitId:key,parentId:key,terrain:selectedTerrain},
        ...ownerValues(old,t,true),...generated.values,neighbors:[...neighbors]};
      tx.write([field,'regions',slot?slot.i:arr(m.regions).length],result);
      if(!regional) {
        const item={id:key,key,name:label,level:'province',accounting:'derived-view-only',memberRegionIds:[id]};
        if(Array.isArray(m.circuitRegistry)) tx.write([field,'circuitRegistry',m.circuitRegistry.length],item);
        else tx.write([field,'circuitRegistry'],[item]);
      }else {
        const entry=one(idx.registry,key),prior=entry.e.memberRegionIds;
        if(prior!==undefined&&!Array.isArray(prior))throw Error('省道辖地登记不完整。');
        const ids=prior||idx.cells.filter(c=>c.slice.id===key).map(x=>x.id);
        if(!ids.includes(id))tx.write([field,'circuitRegistry',entry.i,'memberRegionIds'],ids.concat(id));
      }
      tx.write([field,'atlasSchema'],'tm-atlas/1');
      tx.write([field,'atlasAdminVersion'],1);syncLegend(tx,{...idx,field},t);
    }
    if(source&&source.owner!==target.id) syncLists(tx,sc,base,source,{},target);
    if(!source) for(const key of ['territories','provinceIds','territory']) {
      const value=key==='provinceIds'?id:name;
      if(Array.isArray(target.f[key])&&!target.f[key].includes(value)) tx.write(['factions',target.i,key],target.f[key].concat(value));
    }
    tx.resultId=id;
    return label+' / '+name+' · '+target.name;
  }
  // 只对本工坊绘出的简单辖地开放拓扑增删。不将来源分账、军镇和旧图清洗成空白块。
  function canReshape(sc) {
    const fields=mapsOf(sc);
    return canDraw(sc)&&fields.length>0&&fields.every(k=>{
      const m=sc[k];
      return m.atlasAdminVersion===1&&m.atlasSchema==='tm-atlas/1'&&m.regions.length<=160&&
        !arr(m.items).length&&!m.locationAliases&&m.regions.every(r=>{
          const ps=shape.polygons(r);
          return ps.length===1&&ps[0].length===1&&ps[0][0].length<=161;
        });
    });
  }
  function cleanDependencies(sc,idx,c,retireParent) {
    if(c.sameName)throw Error('同名州县不能安全清理依赖。');
    const refs=new Set([c.id,c.label,bindingOf(c.r),...arr(c.r.aliases)]);
    if(retireParent)for(const k of [c.slice.id,c.slice.label,retireParent.id])if(k)refs.add(k);
    const seen=new Set(),bad=[];
    function scan(o,path,depth) {
      if(depth>30)throw Error('引用结构过深，不能核实所有关联。');
      if(!o||bad.length>=3)return;
      if(typeof o==='string'){
        if(refs.has(o)||[...refs].some(k=>k.length>=2&&o.includes(k)))bad.push(path.join('.'));
        return;
      }
      if(typeof o!=='object'||seen.has(o))return;
      seen.add(o);
      for(const [k,v] of Object.entries(o)){
        if(!path.length&&['map','mapData','adminHierarchy'].includes(k))continue;
        if(path[0]==='factions'&&path.length===2&&['territories','provinceIds','territory'].includes(k)&&Array.isArray(v))continue;
        if(refs.has(k))bad.push(path.concat(k).join('.'));
        else scan(v,path.concat(k),depth+1);
      }
    }
    scan(sc,[],0);
    // Other live divisions may explicitly point at the disappearing node.
    const j=jurisdictions(sc,idx);
    for(const slot of j.slots){
      const node=slot.node;if(slot.cell===c||node===retireParent)continue;
      for(const [k,v] of Object.entries(node))if(!['children','mappedRegions','divisions'].includes(k)) {
        if(typeof v==='string'&&refs.has(v))bad.push(slot.pathKey+'.'+k);
      }
    }
    if(bad.length)throw Error('「'+c.label+'」仍受剧本依赖，未改动。请先核对 '+bad.slice(0,3).join('、')+'。');
    if(c.r.data?.mapAccounting||['troops','prosperity','mood','unrest','capital','seat','population','tax','prefect','garrison','capitalOf'].some(k=>own(c.r,k)&&c.r[k]))
      throw Error('该州县有治所、驻屯或经济记录，不能直接移除。');
  }
  function rebuildEdges(tx,field) {
    const map=tx.root[field],regions=map.regions.map(r=>({...r,neighbors:[]}));
    const edges=[],prior=new Map();
    const sig=(a,b)=>JSON.stringify([a,b].sort());
    for(const e of arr(map.edges)){
      if(!e||e.type!=='land'||Object.keys(e).some(k=>!['type','from','to','sharedBoundaryLength'].includes(k)))
        throw Error('此图有特殊道路或渡口，请先核对邻接记录。');
      prior.set(sig(e.from,e.to),e);
    }
    for(let i=0;i<regions.length;i++){
      const r=regions[i],poly=shape.polygons(r)[0][0],made=shape.makePolygon({...map,regions:regions.slice(0,i)},poly);
      for(const [j,length] of made.shared){
        const a=regions[j];a.neighbors.push(rid(r));r.neighbors.push(rid(a));
        const old=prior.get(sig(rid(r),rid(a)));
        edges.push({from:old?.from||rid(r),to:old?.to||rid(a),type:'land',sharedBoundaryLength:+length.toFixed(6)});
      }
    }
    const cells=new Map(regions.map(r=>[rid(r),r]));
    for(const route of arr(map.roads)) {
      if(!cells.get(route.from)?.neighbors?.includes(route.to)||!cells.get(route.to)?.neighbors?.includes(route.from))
        throw Error('这次调整会切断已有通路，请先核对邻地和驿道。');
    }
    tx.write([field,'regions'],regions);tx.write([field,'edges'],edges);
  }
  function stageStructure(sc,all,edit,tx){
    if(!canReshape(sc))throw Error('撤除只用在工坊自绘的简单地图上：别的图上挖掉一块地，会留下一处无主的空白。要去掉一处州县，请并进邻州。');
    const idx=all[0],c=checkCell(idx,edit.id),j=jurisdictions(sc,idx),slot=j.cells.get(c.id);
    if(!slot||!slot.parent||slot.node.mapAccounting||slot.children.length)throw Error('找不到唯一可修改的行政叶节点。');
    for(const mirror of all) {
      const cell=checkCell(mirror,c.id);
      requireSame(c,cell);
      if(mirror!==idx&&!shape.alike(shape.polygons(cell.r),shape.polygons(c.r)))throw Error('两份地图的边界不同。');
    }
    if(c.realm.cells.length<2)throw Error('不可删除本势力最后一块辖地。');
    const parent=slot.parent.node,removeParent=parent.children.length===1;
    const retire=c.slice.circuit.members.length===1;
    if(parent.capitalChildId===slot.node.id)throw Error('这是本省道治所，请先改设治所。');
    cleanDependencies(sc,idx,c,retire?parent:null);
    const h=deep(sc.adminHierarchy),p=at(h,slot.parent.path.slice(1)),root=h[slot.rootKey];
    if(!p||!root||p.children.filter(x=>x.id===slot.node.id).length!==1)throw Error('州县行政登记不唯一。');
    p.children=p.children.filter(x=>x.id!==slot.node.id);
    if(Array.isArray(p.mappedRegions))p.mappedRegions=p.mappedRegions.filter(id=>id!==c.id);
    if(removeParent){
      if(p.capitalChildId||!root.divisions.includes(p))throw Error('此上级仍有其他关联。');
      root.divisions=root.divisions.filter(node=>node!==p);
    }
    tx.write(['adminHierarchy'],h);
    for(const mi of all){
      const remaining=mi.map.regions.filter(r=>rid(r)!==c.id);
      const records=arr(mi.map.circuitRegistry).map(r=>{
        if((r.key||r.id)!==c.slice.id)return r;
        if(!Array.isArray(r.memberRegionIds)||r.memberRegionIds.filter(x=>x===c.id).length!==1)
          throw Error('省道目录与实际辖地不一致。');
        return {...r,memberRegionIds:r.memberRegionIds.filter(x=>x!==c.id)};
      }).filter(r=>!retire||(r.key||r.id)!==c.slice.id);
      tx.write([mi.field,'circuitRegistry'],records);
      tx.write([mi.field,'regions'],remaining);rebuildEdges(tx,mi.field);
    }
    for(const [i,f] of arr(sc.factions).entries())for(const k of ['territories','territory','provinceIds'])if(Array.isArray(f[k])){
      const next=f[k].filter(x=>x!==c.id&&x!==c.label);
      if(next.length!==f[k].length)tx.write(['factions',i,k],next);
    }
    return '撤除 '+c.label+(retire?' · 撤去空省道 '+c.slice.label:'');
  }
  const build=establish({index,jurisdictions,checkCell,requireSame,clean,deep,at,own,arr,obj,text,one,safe,sumsOf,carry,keyFor,routeKey,terrainLabel,moveCircuit:stageJurisdiction});
  const paper=laying.desk({index,mapsOf,jurisdictions,targetOf,ownerValues,terrainLabel,canDraw,keyFor,nextId,clean,deep,arr,obj,own,safe,one});
  function audit(sc) {
    const idx=index(sc),j=jurisdictions(sc,idx),problems=[],warnings=[];
    const add=(list,code,message,c)=>list.push({code,message,id:c?.id||'',name:c?.label||''});
    const fields=mapsOf(sc),w=Number(idx.map.width)||1200,h=Number(idx.map.height)||720;
    let vertices=0,sharedEdges=0,shapes=0,links=0;
    if(!idx.cells.length)add(problems,'empty','还没有州县。请先绘地或让国师生成起始地图。');
    for(const f of idx.factions.values())if(f.why)add(problems,'faction',f.name+'：'+f.why);
    if(idx.cells.length!==arr(idx.map.regions).length)add(problems,'badRecord','有空白或损坏的地块。');
    for(const [id,entries] of idx.registry){
      if(!id||entries.length!==1)add(problems,'duplicateCircuit','省道编号缺失或重复：'+id);
      const list=entries[0].e.memberRegionIds;
      if(!Array.isArray(list))continue;
      if(new Set(list).size!==list.length||list.some(k=>one(idx.byId,k)?.slice.id!==id))
        add(problems,'registry','省道辖地登记重复或失配：'+entries[0].e.name);
    }
    for(const c of idx.cells){
      if(c.why&&c.r.mutable!==false)add(problems,'badId',c.why,c);
      if(!c.fac||c.fac.why)add(problems,'owner','找不到本卷唯一的归属势力。',c);
      if(!c.slice.registered)add(problems,'circuit','找不到唯一的上级省道登记。',c);
      else {
        const list=one(idx.registry,c.slice.id)?.e.memberRegionIds;
        if(Array.isArray(list)&&!list.includes(c.id))add(problems,'member','省道的辖地清单缺少此地。',c);
      }
      const slot=j.cells.get(c.id);
      if(slot)links++;
      else add(j.slots.length||c.r.adminBinding?problems:warnings,'binding','尚无唯一行政登记。',c);
      if(slot&&slot.node.factionId&&idx.factions.has(slot.node.factionId)&&slot.node.factionId!==c.owner)
        add(problems,'adminOwner','行政节点的归属与地图不同。',c);
      if(!text(c.r.terrain))add(warnings,'terrain','尚未指定地形。',c);
      const ps=shape.polygons(c.r);
      if(!ps.length)add(problems,'missingShape','没有可用轮廓。',c);
      else shapes++;
      let broken=false;
      for(const poly of ps){
        if(!Array.isArray(poly)||!poly.length){broken=true;continue;}
        for(const ring of poly){
          if(!shape.sound(ring,w,h))broken=true;
          vertices+=arr(ring).length;
        }
      }
      if(broken)add(problems,'geometry','存在越界、无面积或无效轮廓。',c);
      const ids=arr(c.r.neighbors);
      sharedEdges+=ids.length;
      if(new Set(ids).size!==ids.length||ids.some(id=>id===c.id||!one(idx.byId,id)))
        add(problems,'neighbor','邻地缺失、重复或指向自身。',c);
      else if(ids.some(id=>!arr(one(idx.byId,id).r.neighbors).includes(c.id)))
        add(problems,'asymmetric','两侧的接壤登记不同。',c);
    }
    for(const e of arr(idx.map.edges)){
      if(!e||!one(idx.byId,e.from)||!one(idx.byId,e.to)||e.from===e.to)
        add(problems,'edge','交通或边界记录找不到有效端点。');
    }
    let roads=[];
    try{roads=mapRoads(idx);}catch(e){add(problems,'roads',e.message);}
    if(fields.length>1)for(const key of fields.slice(1)){
      const mirror=index(sc,key);
      try{
        const table=new Map(mapRoads(mirror).map(r=>[routeKey(r.from,r.to),roadSignature(r)]));
        if(table.size!==roads.length||roads.some(r=>table.get(routeKey(r.from,r.to))!==roadSignature(r)))
          add(problems,'mirror','地图与副本的通路登记不同。');
      }catch(e){add(problems,'roads',e.message);}
      if(mirror.cells.length!==idx.cells.length)add(problems,'mirror','两份地图的州县总数不同。');
      for(const c of idx.cells){
        const m=one(mirror.byId,c.id);
        if(!m||c.owner!==m.owner||c.label!==m.label||c.r.terrain!==m.r.terrain||c.slice.id!==m.slice.id||
          !shape.alike(shape.polygons(c.r),shape.polygons(m.r)))add(problems,'mirror','与图册副本的记录不一致。',c);
      }
    }
    return {ok:!problems.length,problems,warnings,summary:{factions:idx.factions.size,circuits:idx.circuits.size,
      cells:idx.cells.length,links,shapes,vertices,roads:roads.length,borders:Math.floor(sharedEdges/2)}};
  }
  // Restrict the model to the same palette as the hand editor. Old scenarios
  // store translated labels, newer ones use terrain codes. Never mix them.
  function terrainOptions(idx) {
    const values=[...new Set(idx.cells.map(c=>c.r.terrain).filter(t=>typeof t==='string'&&t.trim()))];
    if(values.length>2&&idx.map.atlasAdminVersion!==1) return values;
    const chinese=!values.length||values.some(v=>/[\u3400-\u9fff]/.test(v));
    return [...new Set(values.concat(chinese?Object.values(terrainLabels):Object.keys(terrainLabels)))];
  }
  function only(value,keys,required) {
    if(!obj(value)||Object.keys(value).some(k=>!keys.includes(k))||required.some(k=>!own(value,k)))
      throw Error('舆图指令缺项或包含未开放的字段。');
  }
  const point=p=>Array.isArray(p)&&p.length===2&&p.every(n=>Number.isFinite(n)&&Math.abs(n)<1e8);
  const WINDS=new Set(survey.WINDS||[]);
  function carving(q) {
    if(q.side!==undefined&&!WINDS.has(q.side))throw Error('割哪一面，写东、南、西、北或东北、东南、西北、西南。');
    if(q.share!==undefined&&!(typeof q.share==='number'&&q.share>=.03&&q.share<=.9))throw Error('割几成，写 0.03 到 0.9 之间的数：0.3 就是三成。');
  }
  function checkOperation(q,palette,keys) {
    const id=q?.id,k=q?.kind;
    if(!obj(q)||typeof id!=='string'||(!id&&k!=='draw'&&k!=='lay')||id.length>180||!['cell','circuit','draw','boundary','jurisdiction','route','split','annex','merge','remove','lay'].includes(k))
      throw Error('只接受本卷的州县、省道、界点与绘地指令。');
    const block=label=>{
      if(keys.has(label)) throw Error('同一项目收到重复或冲突的修改，请只指定一次。');
      keys.add(label);
    };
    const ref=v=>typeof v==='string'&&v.trim()&&v.length<=180;
    if(k==='cell') {
      only(q,['kind','id','values'],['kind','id','values']);
      only(q.values,['name','ownerId','terrain'],[]);
      if(!Object.keys(q.values).length) throw Error('未指定地块要修改的项目。');
      for(const [key,v] of Object.entries(q.values)) {
        block(JSON.stringify([k,id,key]));
        if(!ref(v)) throw Error('地块的名称、地形与归属不能为空。');
        if(key==='terrain'&&!palette.includes(v)) throw Error('本卷没有此种地形，请从舆图的地形表中选择。');
      }
    } else if(k==='split') {
      only(q,['kind','id','name','side','share','at','newId','circuitId','circuitName','newCircuitId','terrain'],['kind','id','name']);
      if(!ref(q.name)||q.circuitId&&!ref(q.circuitId)||q.circuitName&&!ref(q.circuitName)||q.circuitId&&q.circuitName||
        q.terrain!==undefined&&!palette.includes(q.terrain))throw Error('请核对新州县名、上级与地形。');
      if(q.at!==undefined&&!point(q.at))throw Error('新治所的位置要写成 [经度, 纬度]。');
      carving(q);
      block(JSON.stringify([k,id,q.name]));
    } else if(k==='annex') {
      only(q,['kind','id','into','share','side'],['kind','id','into']);
      if(!ref(q.into))throw Error('请指定划给哪一处州县。');
      carving(q);
      block(JSON.stringify([k,id,q.into]));
    } else if(k==='merge'||k==='remove') {
      const allowed=k==='merge'?['kind','id','into']:['kind','id'];
      only(q,allowed,allowed);
      if(k==='merge'&&!ref(q.into))throw Error('请指定并入的目标州县。');
      block(JSON.stringify(['topology',id]));
    } else if(k==='lay') {
      only(q,['kind','id','map','ground','lord','sheet','circuits','places','ties','courts'],['kind','map','sheet','circuits','places','ties']);
      block('lay');
    } else if(k==='route') {
      only(q,['kind','id','to','values'],['kind','id','to','values']);
      if(!ref(q.to)||id===q.to)throw Error('通路须指向另一处相邻州县。');
      only(q.values,['name','hasPostRoad'],[]);
      for(const field of Object.keys(q.values))block(JSON.stringify([k,routeKey(id,q.to),field]));
    } else if(k==='jurisdiction') {
      only(q,['kind','id','circuitId','circuitName','newCircuitId'],['kind','id']);
      if(!ref(q.circuitId)===!ref(q.circuitName))throw Error('州县改隶需要有效的上级省道编号，或者一个新设的省道名。');
      block(JSON.stringify([k,id]));
    } else if(k==='circuit') {
      only(q,['kind','id','name'],['kind','id','name']);
      if(!ref(q.name)) throw Error('省道更名必须提供新名称。');
      block(JSON.stringify([k,id]));
    } else if(k==='boundary') {
      only(q,['kind','id','from','to'],['kind','id','from','to']);
      if(!point(q.from)||!point(q.to)) throw Error('界点需要原坐标和移动后的坐标。');
      block(JSON.stringify([k,q.from]));
    } else {
      only(q,['kind','id','name','ownerId','circuitId','circuitName','points','terrain'],['kind','id','ownerId','points']);
      if(q.terrain!==undefined&&!palette.includes(q.terrain))throw Error('绘地的地形未登记。');
      if(!ref(q.ownerId)||!q.id&&!ref(q.name)||!ref(q.circuitId)&&!ref(q.circuitName)||
        q.circuitId!=null&&typeof q.circuitId!=='string'||
        !Array.isArray(q.points)||q.points.length<3||q.points.length>64||!q.points.every(point))
        throw Error('绘地需指定势力、省道和 3 至 64 个有效界点。');
      block(JSON.stringify([k,id||q.name]));
    }
  }
  // Plan only on transient branches. Do not attach a draft, rendered snapshot
  // or script to the command: the host recomputes the entire batch at commit.
  function planBatch(sc,command) {
    const ops=command.operations;
    if(!Array.isArray(ops)||ops.length<1||ops.length>64) throw Error('每次可执行 1 至 64 笔舆图操作。');
    const idx=index(sc),palette=terrainOptions(idx),keys=new Set(),paths=new Map(),notes=[],results=[];
    let next=sc,firstId='';
    for(const [i,q] of ops.entries()) {
      try {
        checkOperation(q,palette,keys);
        const p=plan(next,q);
        next=p.next;
        for(const path of p.paths) paths.set(JSON.stringify(path),path);
        const id=p.id||(q.kind!=='circuit'?q.id:'');
        if(!firstId&&id) firstId=id;
        results.push({id,detail:p.detail});
        notes.push(p.detail);
      } catch(error) {
        throw Error('第 '+(i+1)+' 笔：'+String(error?.message||'未通过校验'));
      }
    }
    const detail=(command.origin==='manual'?'舆图':command.origin==='exchange'?'导入':'国师')+' · '+ops.length+' 笔 · '+notes.slice(0,2).join('；')+(ops.length>2?' 等':'');
    return {next,paths:[...paths.values()],detail,results,id:firstId};
  }
  function plan(sc,edit) {
    if(edit?.kind==='atlasBatch') return planBatch(sc,edit);
    const paint=edit?.kind==='draw'||edit?.kind==='lay';   // 这两样，白纸上也落得了笔
    if(!obj(sc)||!obj(edit)||typeof edit.id!=='string'||(!edit.id&&!paint)) throw Error('请先选定原卷中的地块或省道。');
    const fields=mapsOf(sc);
    if(!fields.length&&!paint) throw Error('本卷尚未绘制地块。');
    if(!fields.length) fields.push(undefined);
    const all=fields.map(k=>index(sc,k)),tx=writer(sc);
    const action=edit.kind==='lay'?paper.stage:edit.kind==='remove'?stageStructure:['split','annex','merge'].includes(edit.kind)?build[edit.kind]:edit.kind==='draw'?stageDraw:edit.kind==='cell'?stageCell:edit.kind==='circuit'?stageCircuit:edit.kind==='boundary'?stageBoundary:edit.kind==='route'?stageRoute:edit.kind==='jurisdiction'?stageJurisdiction:null;
    if(!action) throw Error('不支持的舆图操作。');
    const detail=action(sc,all,edit,tx);
    if(!tx.paths.length) throw Error('没有待写入的修订。');
    return {next:tx.root,paths:tx.paths,detail,id:tx.resultId,brief:tx.brief,piece:tx.piece};
  }
  return Object.freeze({index,plan,copyFrom,shape,survey,terrainLabels,terrainLabel,terrainOptions,mapsOf,route,routes,routeKey,roadRows,mapRoads,canDraw,canReshape,audit,jurisdictions,circuitOptions,placeId:build.newId,fixed:build.why,part:build.part,circuitId,canLay:paper.canLay,layLine:laying.line,lay:paper.compose,borrow:paper.borrow});
});
