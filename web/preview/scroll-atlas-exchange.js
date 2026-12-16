/* 著卷 · 单独舆图交换。只导出地理、行政关系和最小图例。
 * 不将外来 JSON 整块挂到活动剧本；只给校验过的本机选卷发临时票据。
 * 票据绑定原对象，预览和正式应用分两次检查，在同一张舆图里一次撤销。 */
(function(g,factory) {
  'use strict';
  if(typeof module==='object'&&module.exports)module.exports=factory(require('./scroll-atlas-model.js'),null,require('node:crypto').webcrypto);
  else (g.TM=g.TM||{}).ScrollAtlasExchange=factory(g.TM.ScrollAtlasModel,g,g.crypto);
})(typeof window==='undefined'?this:window,function(M,g,crypto){
  'use strict';
  const S=M.shape,format='tm-atlas-exchange/1',tickets=new WeakMap(),maxSize=80*1024*1024;
  const arr=x=>Array.isArray(x)?x:[],obj=x=>!!x&&typeof x==='object'&&!Array.isArray(x);
  const own=(x,k)=>x!=null&&Object.prototype.hasOwnProperty.call(x,k);
  const txt=x=>typeof x==='string'||typeof x==='number'?String(x).trim():'';
  const validKey=k=>!!k&&!['__proto__','constructor','prototype'].includes(k);
  const copy=x=>JSON.parse(JSON.stringify(x));
  const same=(a,b)=>a.length===b.length&&a.every((x,i)=>x===b[i]);
  const err=s=>{throw Error(s);};
  const color=v=>/^#(?:[a-f0-9]{3}|[a-f0-9]{6})$/i.test(txt(v))?txt(v):'#92866f';
  const point=v=>S.valid(v)?[v[0],v[1]]:null;
  const byId=(a,b)=>a[0]===b[0]?0:a[0]<b[0]?-1:1;
  const pairs=t=>Array.isArray(t)?t.map(x=>[txt(x?.id||x?.key),x]):Object.entries(t||{});
  const geometry=ps=>ps.length===1?{type:'Polygon',coordinates:ps[0]}:{type:'MultiPolygon',coordinates:ps};
  const failIf=(test,message)=>{if(test)err(message);};
  function label(value,kind,limit=100){
    const s=txt(value);
    failIf(!s||s.length>limit||/[\x00-\x1f\x7f<>]/.test(s)||!validKey(s),kind+'缺失、含有特殊字符或过长。');
    return s;
  }
  const id=(x,kind='编号')=>label(x,kind,180);
  function dimensions(m){
    const w=m.width??m.bitmapWidth,h=m.height??m.bitmapHeight;
    failIf(![w,h].every(n=>Number.isFinite(n)&&n>0&&n<=1e7),'宽高必须是有效的图幅尺寸。');
    return [w,h];
  }
  function strip(ps){
    return ps.map(poly=>poly.map(r=>r.map(p=>[p[0],p[1]])));
  }
  function exportMap(sc,legacy=false){
    const report=M.audit(sc);
    if(!report.ok)err('不能导出缺项舆图：'+report.problems.slice(0,3).map(x=>(x.name?x.name+'：':'')+x.message).join('；'));
    const idx=M.index(sc),width=Number(idx.map.width)||1200,height=Number(idx.map.height)||720;
    const factions=[...idx.realms.values()].map(r=>({id:r.key,name:r.label,color:color(r.color)}));
    const circuitRegistry=[...idx.circuits.entries()].map(([k,c])=>({id:k,key:k,name:c.label,level:'province',
      memberRegionIds:c.members.map(x=>txt(x.region.id??x.region.mapRegionId))}));
    const base=c=>({id:c.id,name:c.label,level:'prefecture',parentId:c.slice.id,circuitId:c.slice.id,circuitName:c.slice.label,
      factionId:c.owner,terrain:txt(c.r.terrain),center:point(c.r.center),neighbors:arr(c.r.neighbors).map(txt)});
    const roads=M.mapRoads(idx);
    if(!legacy)return {format,width,height,factions,circuitRegistry,roads,
      regions:idx.cells.map(c=>({...base(c),geometry:geometry(strip(S.polygons(c.r)))}))};
    const xy=r=>r.map(([x,y])=>({x,y}));
    const divisions=circuitRegistry.map(r=>({id:r.id,name:r.name,level:'province',polygon:[]}));
    for(const c of idx.cells){
      const ps=S.polygons(c.r);
      divisions.push({...base(c),mapRegionId:c.id,polygon:xy(ps[0][0]),holes:ps[0].slice(1).map(xy),
        extraPolygons:ps.slice(1).map(p=>xy(p[0])),extraPolygonHoles:ps.slice(1).map(p=>p.slice(1).map(xy))});
    }
    return {title:'舆图',bitmapWidth:width,bitmapHeight:height,factions,divisions,roads};
  }
  function normalize(sc,raw){
    failIf(!obj(raw)||['characters','gameSettings','opening','playerInfo','scenario','adminHierarchy','undoStack'].some(k=>own(raw,k)),
      '请选择单独导出的地图 JSON，完整剧本请从“选卷”导入。');
    const legacy=Array.isArray(raw.divisions);
    if(legacy===Array.isArray(raw.regions))err('请选择一种地图格式：regions 或旧版 divisions。');
    if(raw.format&&raw.format!==format&&/^tm-atlas-exchange/.test(raw.format))err('地图交换文件版本不受支持。');
    const [width,height]=dimensions(raw);
    const all=legacy?raw.divisions:raw.regions;
    failIf(!all.length||all.length>5000,'空地图或超过 5,000 条记录，未读取。');
    const owners=new Map(),labels=new Map(),registry=new Map(),regions=new Map(),legacyParents=new Map();
    const keep=(table,key,value,message)=>{
      if(table.has(key))err(message+'「'+key+'」。');
      table.set(key,value);
    };
    for(const [k,f] of pairs(raw.factions)){
      if(!obj(f))err('图例缺少势力资料。');
      const key=id(f.scenarioFactionId||f.id||f.key||k,'图例编号');
      const name=label(f.scenarioFactionName||f.name||f.label||k,'图例名称');
      const row={id:key,name,color:color(f.color||f.scenarioFactionColor)};
      if(owners.has(key)&&owners.get(key).name!==name)err('同一图例编号有多个势力名称：'+key);
      owners.set(key,row);
      for(const entry of new Set([key,k,name,f.key].map(txt).filter(Boolean))){
        if(!labels.has(entry))labels.set(entry,new Set());
        labels.get(entry).add(key);
      }
    }
    if(legacy){
      for(const row of all)if(obj(row)){
        const k=id(row.id||row.mapRegionId,'区划编号');
        keep(legacyParents,k,row,'旧版区划编号重复');
      }
    }
    for(const row of arr(raw.circuitRegistry)){
      const k=id(row?.key||row?.id,'省道编号');
      keep(registry,k,{id:k,name:label(row.name,'省道名'),members:row.memberRegionIds},'省道编号重复');
    }
    const rows=all.filter(x=>{
      if(!obj(x))err('地图含空白记录。');
      if(!legacy)return true;
      if(S.polygons(x).length)return true;
      const key=txt(x.id);
      if(!all.some(q=>txt(q.parentId)===key))err('「'+txt(x.name)+'」没有轮廓或下辖地。');
      return false;
    });
    failIf(!rows.length||rows.length>2500,'单次最多读取 2,500 个有轮廓的州县。');
    let total=0;
    const used=new Set();
    for(const r of rows){
      const k=id(legacy?r.mapRegionId||r.id:r.id??r.mapRegionId,'地块编号'),name=label(r.name||r.title,'州县名');
      const rawOwner=txt(r.factionId||r.currentOwner||r.owner||r.currentOwnerKey||r.ownerKey||r.factionName);
      if(!rawOwner)err('「'+name+'」没有势力编号。');
      const alias=labels.get(rawOwner);
      if(alias?.size>1&&!owners.has(rawOwner))err('「'+name+'」的归属对应多个图例。');
      const owner=owners.has(rawOwner)?rawOwner:alias?[...alias][0]:id(rawOwner,'势力编号');
      if(!owners.has(owner))owners.set(owner,{id:owner,name:label(r.factionName||rawOwner,'归属'),color:color(r.factionColor||r.color)});
      if(r.factionName&&owners.get(owner).name!==r.factionName)err('「'+name+'」的势力编号和名称对不上。');
      used.add(owner);
      const parentId=txt(r.circuitId||r.parentId||r.provinceId),parent=legacyParents.get(parentId);
      if(!parentId)err('「'+name+'」缺少上级省道。请先在原图补全所属区划。');
      const cid=id(parentId,'上级省道编号'),reg=registry.get(cid);
      const circuit=label(r.circuitName||reg?.name||parent?.name||r.provinceName,'「'+name+'」的上级省道名');
      if(reg&&reg.name!==circuit||parent&&parent.name!==circuit)err('「'+name+'」的上级编号和名称不一致。');
      if(!reg){
        if(arr(raw.circuitRegistry).length)err('「'+name+'」引用了未登记的上级省道。');
        registry.set(cid,{id:cid,name:circuit});
      }
      const ps=S.polygons(r);
      failIf(!ps.length||ps.length>1024,'「'+name+'」缺少可复用的有效轮廓。');
      for(const poly of ps){
        if(!Array.isArray(poly)||!poly.length)err('「'+name+'」的外边界为空。');
        for(const ring of poly){
          failIf(!Array.isArray(ring)||ring.length<3||ring.length>50000||ring.some(p=>!S.valid(p)||p[0]<0||p[0]>width||p[1]<0||p[1]>height)||
            S.size(ring)<3||Math.abs(S.area(ring))<1e-11,'「'+name+'」有越界、无效或退化的边界。');
          total+=ring.length;
          if(total>950000)err('界点超过 95 万个，请先简化地图。');
        }
      }
      const center=point(r.center);
      if(center&&(center[0]<0||center[0]>width||center[1]<0||center[1]>height))err('「'+name+'」的定位点超出图幅。');
      if(r.neighbors!=null&&!Array.isArray(r.neighbors))err('「'+name+'」的邻地必须是编号列表。');
      const neighbors=arr(r.neighbors).map(x=>id(x,'邻地编号'));
      const terrain=txt(r.terrain);
      if(!terrain||terrain.length>80||/[\x00-\x1f<>]/.test(terrain))err('「'+name+'」缺少可用地形。');
      keep(regions,k,{id:k,name,cid,circuit,owner,terrain,ps:strip(ps),center,neighbors,stated:Array.isArray(r.neighbors)},'地块编号重复');
    }
    const list=[...regions.values()];
    for(const row of list) {
      if(new Set(row.neighbors).size!==row.neighbors.length||row.neighbors.some(k=>k===row.id||!regions.has(k)||
          regions.get(k).stated&&!regions.get(k).neighbors.includes(row.id)))err('「'+row.name+'」的接壤登记不一致。');
    }
    for(const reg of registry.values()){
      const keys=list.filter(r=>r.cid===reg.id).map(r=>r.id);
      if(!keys.length)err('省道「'+reg.name+'」没有实际辖地。');
      if(reg.members!==undefined&&(!Array.isArray(reg.members)||!same(reg.members.map(txt).sort(),keys.slice().sort())))
        err('省道「'+reg.name+'」的辖地登记和实际地块不同。');
      reg.members=keys;
    }
    const idx=M.index(sc);
    const mapOwners=[...used].map(k=>{
      const row=owners.get(k),current=idx.factions.get(k);
      const exact=current&&!current.why&&current.name===row.name;
      const byLabel=[...idx.factions.values()].filter(f=>!f.why&&f.name===row.name);
      const canAdd=!idx.factions.has(k)&&!byLabel.length&&!k.includes('.')&&k!=='player'&&
        [...used].filter(id=>owners.get(id).name===row.name).length===1;
      return {...row,match:exact?k:'',suggest:!exact&&byLabel.length===1?byLabel[0].id:'',canAdd};
    });
    const roads=own(raw,'roads')?M.roadRows(raw.roads,k=>regions.get(k)?.neighbors):null;
    return {legacy,width,height,regions:list,roads,registry:[...registry.values()],owners:mapOwners,vertices:total};
  }
  // 复合岛屿与内环不能简单摊平成单环。空卷首次采用时，只为三个已核实的
  // 正式底图开一条只读几何通道。凭据只证明界线和邻接，名称、归属仍逐一核验。
  const official=new Map([
    ['fad8f1621d90ac092fdd4df0712550341f9f65a9fb7a6d6114b0d65786716e31','天启'],
    ['6c0fbc3377c954663af654d5ff3b0ad522a45477d0716144e58dc43239efa1db','晚唐'],
    ['0dddca3c8b4a8e42460dc890e6ced222276302f035b13698e3fea66fab3b57c4','绍宋']
  ]);
  async function fingerprint(map) {
    if(!crypto?.subtle)return '';
    const ordered=map.regions.map(r=>[r.id,r.ps.map(p=>p.map(ring=>ring.slice(0,S.size(ring)))),r.neighbors.slice().sort()]).sort(byId);
    const bytes=new TextEncoder().encode(JSON.stringify([map.width,map.height,ordered]));
    const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',bytes));
    return Array.from(digest,x=>x.toString(16).padStart(2,'0')).join('');
  }
  async function read(sc,input) {
    if(typeof input==='string'){
      if(input.length>maxSize)err('文件大于 80 MiB，请改用单独导出的地图。');
      try{input=JSON.parse(input.replace(/^\uFEFF/,''));}catch(_){err('地图 JSON 格式有误，未读取。');}
    }
    const m=normalize(sc,input),idx=M.index(sc);
    input=null;
    const starting=!idx.cells.some(c=>S.polygons(c.r).length);
    if(starting){
      if(!M.canDraw(sc))err('本卷另有受保护的地图或分账记录，不能整图覆盖。');
      if(idx.cells.some(c=>!m.regions.some(r=>r.id===c.id&&r.name===c.label)))
        err('地图与模板中尚未绘制的地块不对应。请改用空白剧本，避免丢失原治所和登记。');
      const simple=m.regions.length<=160&&m.regions.every(r=>r.ps.length===1&&r.ps[0].length===1&&r.ps[0][0].length<=161);
      if(!simple){
        const signature=await fingerprint(m);
        m.official=official.get(signature);
        if(!m.official)err('未能核实这份复合底图的岛屿、内环或邻接。请先在原卷按编号导入，或用正式底图、简单自绘图。');
        if(idx.cells.length||M.jurisdictions(sc,idx).slots.length)err('复用完整正式底图须选空白剧本，不会替换已有的行政登记。');
      }
    } else {
      if(m.width!==(Number(idx.map.width)||1200)||m.height!==(Number(idx.map.height)||720))err('图幅与本卷不同，未覆盖。要复用整张地图，请先选空白剧本。');
      if(idx.cells.length!==m.regions.length||m.regions.some(r=>idx.byId.get(r.id)?.length!==1))
        err('地块编号与本卷不一致。为保护剧本依赖，不强行替换；可在空白卷中单独复用。');
      if(idx.registry.size!==m.registry.length||m.registry.some(r=>idx.registry.get(r.id)?.length!==1))
        err('省道编号与本卷不一致。请先核对原卷或在空白卷中使用。');
    }
    const ticket=Object.freeze({});
    tickets.set(ticket,{sc,m,starting});
    return Object.freeze({ticket,style:m.legacy?'旧版地图':'单独舆图',starting,official:m.official||'',count:m.regions.length,
      provinces:m.registry.length,width:m.width,height:m.height,vertices:m.vertices,owners:copy(m.owners)});
  }
  function choose(sc,m,bindings,starting){
    const idx=M.index(sc),add=[],mapping=new Map(),used=new Set(),names=new Set();
    if(!Array.isArray(bindings))err('势力对照必须是清单。');
    const links=new Map();
    for(const b of bindings){
      if(!b||!m.owners.some(x=>x.id===b.from)||links.has(b.from))err('图例对照含未知或重复编号。');
      links.set(b.from,b);
    }
    for(const row of m.owners){
      const binding=links.get(row.id);
      if(binding?.create===true){
        if(!starting||!row.canAdd||binding.to||names.has(row.name))err('「'+row.name+'」不能补建为独立势力，请手选对应关系。');
        add.push({id:row.id,name:row.name,color:row.color,leader:'',capital:'',territories:[],provinceIds:[]});
        names.add(row.name);mapping.set(row.id,row.id);continue;
      }
      const key=binding?.to||row.match,local=idx.factions.get(key);
      if(!local||local.why)err('图例「'+row.name+'」没有对应本卷的唯一势力，请手动选择。');
      if(used.has(key))err('多个原势力同时对应「'+local.name+'」。请分别指定，避免意外合并归属。');
      used.add(key);mapping.set(row.id,key);
    }
    const next=add.length?{...sc,factions:arr(sc.factions).concat(add)}:sc;
    return {next,mapping,add};
  }
  function diff(sc,m,mapping){
    const idx=M.index(sc),edges=[],jurisdiction=[],cells=[],circuits=[],rows=[],vertices=new Map();
    const note=(id,title,from,to,action)=>rows.push({id,title,from,to,action});
    const palette=M.terrainOptions(idx);
    for(const r of m.regions){
      const c=idx.byId.get(r.id)[0],values={},to=mapping.get(r.owner);
      if(c.why&&c.r.mutable!==false)err(c.label+'：'+c.why);
      if(r.stated&&!same(r.neighbors.slice().sort(),arr(c.r.neighbors).slice().sort()))
        err('「'+c.label+'」的接壤表与原卷不同，不会覆盖。');
      if(c.label!==r.name){values.name=r.name;note(c.id,c.label,c.label,r.name,'地名');}
      if(c.owner!==to){values.ownerId=to;note(c.id,c.label,c.realm.label,idx.factions.get(to).name,'归属');}
      if(c.r.terrain!==r.terrain){
        if(!palette.includes(r.terrain))err('「'+c.label+'」的地形「'+r.terrain+'」不在本卷地形表。');
        values.terrain=r.terrain;note(c.id,c.label,M.terrainLabel(c.r.terrain),M.terrainLabel(r.terrain),'地形');
      }
      if(c.slice.id!==r.cid){jurisdiction.push({kind:'jurisdiction',id:c.id,circuitId:r.cid});note(c.id,c.label,c.slice.label,r.circuit,'改隶');}
      if(Object.keys(values).length)cells.push({kind:'cell',id:c.id,values});
      const ps=S.polygons(c.r),invalid=()=>err('「'+c.label+'」的轮廓结构与原卷不一致，不能安全覆盖。');
      if(ps.length!==r.ps.length)invalid();
      for(const [i,poly] of ps.entries()){
        if(poly.length!==r.ps[i].length)invalid();
        for(const [j,old] of poly.entries()){
          const target=r.ps[i][j],n=S.size(old);
          if(S.size(target)!==n)invalid();
          for(let z=0;z<n;z++){
            const p=old[z],q=target[z];
            if(S.eq(p,q))continue;
            const k=JSON.stringify(p);
            if(vertices.has(k)){
              if(!S.eq(vertices.get(k),q))err('相邻地块对同一个界点给出不同坐标。');
              continue;
            }
            vertices.set(k,q);
            if(vertices.size>48)err('单次勘界最多调整 48 个原有界点，请拆成几次导入。');
            edges.push({kind:'boundary',id:c.id,from:p.slice(),to:q.slice()});
            note(c.id,c.label,p.join('，'),q.join('，'),'界点');
          }
        }
      }
    }
    for(const reg of m.registry){
      const here=idx.registry.get(reg.id)[0].e;
      if(here.name!==reg.name){
        circuits.push({kind:'circuit',id:reg.id,name:reg.name});
        note(reg.id,here.name,here.name,reg.name,'省道');
      }
    }
    const routes=[];
    if(m.roads){
      const active=new Map(M.mapRoads(idx).map(r=>[M.routeKey(r.from,r.to),r]));
      const describe=r=>[(r.name||'未命名'),r.hasPostRoad?'驿道':r.type==='land'?'陆路':r.type==='sea'?'海路':'水路'].join(' / ');
      // 缺省的老地图不会删除本卷通路；提供的通路只能补全或修改路名和驿道。
      for(const r of m.roads){
        const key=M.routeKey(r.from,r.to),src=active.get(key)||{type:'land',distance:1,hasPostRoad:false};
        if(r.id&&r.id!==src.id||r.type!==src.type||r.distance!==src.distance||r.distanceKm!==src.distanceKm)
          err('通路 '+r.from+' — '+r.to+' 的编号、水陆类型或里程与本卷不同。请核对原图。');
        const values={};
        if((r.name||'')!==(src.name||''))values.name=r.name||'';
        if(r.hasPostRoad!==src.hasPostRoad)values.hasPostRoad=r.hasPostRoad;
        if(!Object.keys(values).length)continue;
        routes.push({kind:'route',id:r.from,to:r.to,values});
        note(key,idx.byId.get(r.from)[0].label+' — '+idx.byId.get(r.to)[0].label,describe(src),describe(r),'通路');
      }
    }
    const operations=[...edges,...routes,...jurisdiction,...cells,...circuits];
    if(!operations.length)return {next:sc,paths:[],detail:'地图与本卷相同，没有需要导入的修改。',rows};
    if(operations.length>64)err('这次涉及 '+operations.length+' 笔地理修订，超过一次可核对的 64 笔。请分批导入或在空白卷完整复用。');
    const result=M.plan(sc,{kind:'atlasBatch',origin:'exchange',operations});
    const ids=[...new Set(rows.map(x=>x.id))];
    const detail=(ids.length===1&&rows[0]?.title?rows[0].title+' · ':'舆图 · ')+rows.length+' 项改动';
    return {...result,rows,detail};
  }
  function startSimple(sc,m,mapping) {
    const idx=M.index(sc),field=idx.field||'map',fields=M.mapsOf(sc);
    if(!fields.length)fields.push(field);
    let next={...sc};
    const paths=new Map(),note=path=>paths.set(JSON.stringify(path),path);
    for(const key of fields) {
      if(arr(sc[key]?.circuitRegistry).length)err('本卷有原有省道目录，未覆盖。');
      next[key]={...sc[key],source:'tm-atlas',atlasSchema:'tm-atlas/1',width:m.width,height:m.height,regions:arr(sc[key]?.regions)};
      note([key]);
    }
    const seen=new Set(),rows=[];
    for(const r of m.regions){
      const old=idx.byId.get(r.id)?.[0],ownerId=mapping.get(r.owner);
      const already=seen.has(r.cid);
      const q={kind:'draw',id:old?.id||'',newId:r.id,name:r.name,circuitName:r.circuit,newCircuitId:r.cid,
        circuitId:already?r.cid:'',ownerId,points:r.ps[0][0],terrain:r.terrain};
      const result=M.plan(next,q);next=result.next;
      for(const path of result.paths)if(!fields.includes(path[0]))note(path);
      seen.add(r.cid);
      rows.push({id:r.id,action:old?'补绘':'新增',title:r.name,from:old?'原治所':'无',to:r.circuit+' / '+M.terrainLabel(r.terrain)});
    }
    return {next,paths:[...paths.values()],rows,id:m.regions[0].id};
  }  // 初次复用正式底图时，按本卷势力建立新的游戏行政节点。原卷的财政、
  // 人物、军政记录、代码与来源存根一概不从文件读入。
  function startOfficial(sc,m,mapping) {
    const idx=M.index(sc),roots={},segments=new Map(),reserved=new Set(m.regions.map(r=>r.id));
    const groups=new Map(),rows=[],regions=[],legend={};
    let serial=1;
    const unique=k=>{while(reserved.has(k))k='atlas-segment-'+serial++;reserved.add(k);return k;};
    const next={...sc};
    for(const r of m.regions){
      const fid=mapping.get(r.owner),f=idx.factions.get(fid);
      if(!f||f.why||!validKey(fid)||fid.includes('.'))err('图例不能写入本卷行政根。');
      const player=sc.playerInfo?.factionId===fid||!sc.playerInfo?.factionId&&sc.playerInfo?.factionName===f.name;
      const root=player?'player':fid;
      if(!own(roots,root))roots[root]={factionId:fid,factionName:f.name,divisions:[]};
      if(roots[root].factionId!==fid)err('存在同编号的行政根，请先更正本卷势力。');
      if(!own(legend,fid))legend[fid]={id:fid,key:fid,name:f.name,label:f.name,scenarioFactionId:fid,scenarioFactionName:f.name,color:color(f.color)};
      const signature=JSON.stringify([fid,r.cid]);
      if(!segments.has(signature)){
        const p={id:unique(r.cid),name:r.circuit,level:'province',regionType:'省道',factionId:fid,factionName:f.name,
          mapRegionId:r.cid,regionId:r.cid,mappedRegions:[],children:[]};
        segments.set(signature,p);roots[root].divisions.push(p);
      }
      const p=segments.get(signature);
      p.mappedRegions.push(r.id);
      const division={id:r.id,name:r.name,level:'prefecture',divisionType:'州县',regionType:'normal',mapRegionId:r.id,
        parentDivisionId:p.id,parentId:r.cid,circuitId:r.cid,circuitName:r.circuit,terrain:r.terrain,
        factionId:fid,factionName:f.name,owner:f.name,children:[]};
      p.children.push(division);
      const ps=r.ps.map(poly=>poly.map(ring=>S.size(ring)===ring.length?ring.concat([ring[0].slice()]):ring));
      const path=S.pathOf(ps);
      const center=r.center||ps[0][0][0];
      regions.push({id:r.id,name:r.name,mapRegionId:r.id,adminBinding:r.id,level:'prefecture',terrain:r.terrain,
        parentId:r.cid,circuitId:r.cid,circuitName:r.circuit,owner:fid,factionId:fid,factionName:f.name,ownerName:f.name,
        currentOwner:fid,currentOwnerKey:fid,ownerKey:fid,initialOwner:fid,initialOwnerKey:fid,controller:fid,controllerKey:fid,
        stableFactionId:fid,color:color(f.color),factionColor:color(f.color),geometry:geometry(ps),path,d:path,
        neighbors:r.neighbors.slice(),center:center.slice(),centroid:center.slice(),data:{...division,children:[]}});
      if(!groups.has(fid))groups.set(fid,[]);
      groups.get(fid).push(r);
      rows.push({id:r.id,action:'新增',title:r.name,from:'无',to:f.name+' / '+r.circuit+' / '+M.terrainLabel(r.terrain)});
    }
    const registry=m.registry.map(x=>({id:x.id,key:x.id,name:x.name,level:'province',accounting:'derived-view-only',memberRegionIds:x.members.slice()}));
    const map={source:'tm-atlas',enabled:true,atlasSchema:'tm-atlas/1',atlasAdminVersion:1,width:m.width,height:m.height,
      regions,factions:legend,circuitRegistry:registry};
    const paths=[['adminHierarchy'],['factions']],keys=M.mapsOf(sc);
    next.adminHierarchy=roots;
    next.factions=arr(sc.factions).map((f,i)=>{
      const linked=groups.get([...idx.factions.values()].find(q=>q.i===i)?.id);
      if(!linked)return f;
      const out={...f};
      for(const k of ['territory','territories','provinceIds'])if(Array.isArray(f[k])){
        out[k]=[...new Set([...f[k],...linked.map(c=>k==='provinceIds'?c.id:c.name)])];
      }
      return out;
    });
    for(const key of keys.length?keys:['map']){
      next[key]=keys.length>1&&key===keys[1]?copy(map):map;
      paths.push([key]);
    }
    return {next,paths,rows,id:regions[0].id};
  }
  function compare(m,sc,mapping){
    const idx=M.index(sc);
    if(m.roads?.length){
      const rows=new Map(M.mapRoads(idx).map(r=>[M.routeKey(r.from,r.to),r]));
      for(const r of m.roads){
        const current=rows.get(M.routeKey(r.from,r.to))||{type:'land',distance:1,hasPostRoad:false};
        if(r.id&&current.id!==r.id||current.type!==r.type||r.distance!==current.distance||
          current.distanceKm!==r.distanceKm||current.name!==r.name||current.hasPostRoad!==r.hasPostRoad)
          err('拟导入的路名、驿道或里程没有正确落在本卷。');
      }
    }
    if(m.regions.length!==idx.cells.length)err('复核时地块总数不同。');
    for(const r of m.regions){
      const c=idx.byId.get(r.id)?.[0],name=r.name;
      if(!c||c.label!==r.name||c.owner!==mapping.get(r.owner)||c.slice.id!==r.cid||c.slice.label!==r.circuit||c.r.terrain!==r.terrain)
        err('「'+name+'」的省道、地形或归属没有正确落在本卷，未导入。');
      if(r.stated&&!same(r.neighbors.slice().sort(),arr(c.r.neighbors).slice().sort()))
        err('「'+name+'」记录的邻地与实际轮廓不符。');
      const ps=S.polygons(c.r);
      if(ps.length!==r.ps.length||ps.some((poly,i)=>poly.length!==r.ps[i].length||poly.some((ring,j)=>{
        const dest=r.ps[i][j],n=S.size(ring);
        if(n!==S.size(dest))return true;
        for(let v=0;v<n;v++)if(!S.eq(ring[v],dest[v]))return true;
        return false;
      })))err('「'+name+'」的边界与其他地块的共同界点不一致，未导入。');
    }
  }
  function command(file,bindings=[]){
    return {kind:'atlasExchange',ticket:file.ticket,bindings:bindings.map(b=>({from:b.from,to:b.to||'',create:b.create===true}))};
  }
  function plan(sc,cmd){
    if(cmd?.kind!=='atlasExchange')err('不是已选取的地图文件。');
    const resource=tickets.get(cmd.ticket);
    if(!resource||resource.sc!==sc)err('原卷或地图文件已变化，请重新选择和预览。');
    const {m,starting}=resource;
    const selected=choose(sc,m,cmd.bindings,starting);
    const result=starting?(m.official?startOfficial:startSimple)(selected.next,m,selected.mapping):diff(sc,m,selected.mapping);
    if(starting&&m.roads?.length){
      const fields=M.mapsOf(result.next);
      if(!fields.length||fields.some(key=>arr(sc[key]?.roads).length||!result.paths.some(p=>p.length===1&&p[0]===key)))
        err('本卷已有通路，未覆盖原有登记。请在无图空卷中使用。');
      for(const key of fields)result.next[key]={...result.next[key],roads:copy(m.roads)};
      result.rows.unshift({id:'atlas-roads',action:'通路',title:'载入交通登记',from:'无',to:m.roads.length+' 条 · 其中驿道 '+m.roads.filter(r=>r.hasPostRoad).length+' 条'});
    }
    if(selected.add.length){
      if(!result.paths.some(p=>p.length===1&&p[0]==='factions'))result.paths.push(['factions']);
      result.rows.unshift(...selected.add.map(f=>({id:f.id,action:'补建势力',title:f.name,from:'无',to:'只用名称、编号与颜色'})));
    }
    compare(m,result.next,selected.mapping);
    const audit=M.audit(result.next);
    if(!audit.ok)err('待导入数据未通过校验：'+audit.problems.slice(0,3).map(x=>(x.name?x.name+'：':'')+x.message).join('；'));
    const detail=starting?'导入舆图 · '+m.regions.length+' 州县 · '+m.registry.length+' 省道'+
      (selected.add.length?' · 补建 '+selected.add.length+' 个势力':''):result.detail;
    return {...result,detail,audit};
  }
  function preview(sc,file,bindings=[]){
    const cmd=command(file,bindings);
    const {rows,detail,audit,paths}=plan(sc,cmd);
    return {rows,detail,audit,changed:paths.length>0,command:cmd};
  }
  function discard(file){if(file?.ticket)tickets.delete(file.ticket);}
  async function download(sc,legacy=false){
    if(!g)err('请在工坊里导出地图。');
    const body=JSON.stringify(exportMap(sc,legacy)),name=legacy?'天命-舆图-旧版.json':'天命-舆图.json';
    return saveFile(body,name);
  }
  async function saveFile(body,name){
    const proxy=g.TM?.fileExport;
    if(proxy?.saveJsonParts){
      const result=await proxy.saveJsonParts(proxy.isNative?.()?[body]:[new Blob([body],{type:'application/json'})],name);
      if(result?.mode==='canceled')return '已取消地图导出';
      return result?.mode==='native'?'已导出舆图':'已请求下载单独舆图';
    }
    const url=URL.createObjectURL(new Blob([body],{type:'application/json'}));
    const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),60000);
    return '已请求下载单独舆图';
  }
  function backupLegacy(body){return saveFile(body,'天命-旧图原稿.json');}
  return Object.freeze({exportMap,download,read,preview,plan,discard,maxSize,backupLegacy});
});
