/* 著卷 · 建置。在现成的地上分设一处、划一片给邻州、两处并成一处——官方的几幅图也一样。
 * 地界由裁地（carve）割，这里管账：户口赋税随地分走，四邻、驿路、省道名册、府库、地名、驻地一样样接上。
 * 守三条：总数不变，分出去多少，原处就少多少；官员人马留在老治所；凡认得编号的地方都改到，改不周全就一样也不动。 */
(function (global, factory) {
  'use strict';
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./scroll-atlas-shape.js'), require('./scroll-atlas-survey.js'), require('./scroll-atlas-carve.js'));
  else (global.TM = global.TM || {}).ScrollAtlasEstablish = factory(global.TM.ScrollAtlasShape, global.TM.ScrollAtlasSurvey, global.TM.ScrollAtlasCarve);
})(typeof window === 'undefined' ? this : window, function (shape, survey, carve) {
  'use strict';
  const SIDES={东:[1,0],东南:[1,1],南:[0,1],西南:[-1,1],西:[-1,0],西北:[-1,-1],北:[0,-1],东北:[1,-1]};
  const GEOM=new Set(['geometry','path','d','points','coords','polygon','holes','extraPolygons','extraPolygonHoles']);
  // 登记用的几栏：编号、名字。改编号、改名只动它们，叙述的字句不碰
  const IDS=new Set(['id','mapRegionId','logicalRegionId','regionId','adminBinding','sourceAccountId','localityId','accountId']);
  const NAMES=new Set(['name','title','province','provinceName','label','displayName','regionName','capital','localityName','logicalName']);
  const NESTED=new Set(['data','mapAccounting','treasuryBinding','adminBinding']);
  // 说的是老地方的人和事，新设的一处不跟着抄
  const PROSE=['description','note','notes','events','officialPosition','governor','governorId','governorOffice','historicalTitle','strategicValue','specialCulture',
    'leadingGentry','academies','religiousSites','recentDisasters','threats','tradeRoutes','governanceNote','governanceDetail','securityContext','ownerHistory','aliases'];
  // 比率、指数：两处合在一起，按人口折中
  const RATES=['prosperity','minxin','minxinLocal','corruption','corruptionLocal','unrest','mood','development','taxPressure','armyPressure','officeRisk','taxBurden',
    'byEthnicity','byFaith','byGender','byAge','carryingCapacity','fiscalDetail','fiscal','economyBase','baojia','populationDetail'];
  const HEADS=['population','populationDetail','byGender','byAge','bySettlement','baojia','carryingCapacity','fiscalDetail','fiscal','publicTreasuryInit','economyBase'];
  const LISTS=new Set(['memberRegionIds','mappedRegions','regionIds','mapRegionIds','candidateRegionIds','members','provinceIds','territories','territory','accountRefs','accountingLeafIds']);
  const REFS=new Set(['regionId','mapRegionId','garrisonRegionId','locationId','logicalRegionId','capitalId','capitalRegionId','capitalChildId','accountId','divisionId','adminBinding','from','to','location','garrison','regionHint']);
  const CALLED=['regionName','locationName','garrisonRegionName','garrisonName','provinceName','province','logicalName'];
  const COSTS=['recurringExpenses','administrativeStaff'];   // 地方上按月开支的两张单子
  const num=v=>typeof v==='number'&&Number.isFinite(v),fix=n=>+n.toFixed(8);
  const digits=n=>(String(n).split('.')[1]||'').length;
  const pair=p=>Array.isArray(p)?p:p&&num(p.x)&&num(p.y)?[p.x,p.y]:null;
  const peek=(o,p)=>p.reduce((x,k)=>x==null?undefined:x[k],o);
  function put(o,p,v) {
    let x=o;
    for(const k of p.slice(0,-1)) x=x[k]&&typeof x[k]==='object'?x[k]:(x[k]={});
    x[p.at(-1)]=v;
  }
  // 几成：说给人听的
  function part(s) {
    const n=Math.round(s*20)/2,w=Math.floor(n);
    return isNaN(n)?'':n<.5?'一小角':(w?'一二三四五六七八九'[w-1]+'成':'')+(n>w?'半'+(w?'':'成'):'');
  }

  return function (kit) {
    const {index,jurisdictions,checkCell,requireSame,clean,deep,at,own,arr,obj,text,one,safe,sumsOf,carry,keyFor,routeKey,moveCircuit}=kit;
    const rid=r=>text(r?.id??r?.mapRegionId);

    // 一处的几个名字：图上叫的，和区划里登的（「南直隶太平府」登作「太平府」）
    const called=(c,node)=>new Set([c.label,text(node.name),text(c.r.data?.name)].filter(Boolean));
    const reword=(s,names,to)=>{const hit=[...names].sort((a,b)=>b.length-a.length).find(n=>s.includes(n));return hit?s.replace(hit,()=>to):s;};
    // 户籍总表里一州县的一行：割出几成、并进一份（每丁几口是比率，不动）
    function halve(o,s) {
      const kept=deep(o),gone=deep(o);
      for(const [k,v] of Object.entries(o)) if(num(v)&&k!=='mouthsPerDing') {const n=Number.isInteger(v)?Math.round(v*s):fix(v*s);gone[k]=n;kept[k]=fix(v-n);}
      return {kept,gone};
    }
    const swell=(o,by)=>Object.fromEntries(Object.entries(o).map(([k,v])=>[k,num(v)&&num(by?.[k])&&k!=='mouthsPerDing'?fix(v+by[k]):v]));
    // ---------- 哪一处、动不动得了 ----------
    function place(all,j,id) {
      const c=checkCell(all[0],id),slot=j.cells.get(c.id),polys=shape.polygons(c.r);
      if(!polys.length) throw Error('「'+c.label+'」还没有轮廓，先绘地。');
      if(!slot) throw Error('「'+c.label+'」没有唯一的行政登记，地界先不动。');
      if(slot.children.length||arr(c.r.accountingLeafIds).length>1) {
        const under=slot.children.map(s=>text(s.node.name));
        throw Error('「'+c.label+'」图上画作一块，底下却分着几处的账'+(under.length?'（'+under.slice(0,3).join('、')+(under.length>3?'等':'')+'）':'')+'，不能照地拆并。');
      }
      for(const mi of all.slice(1)) {
        const m=checkCell(mi,c.id);requireSame(c,m);
        if(m.r!==c.r&&!shape.alike(shape.polygons(m.r),polys)) throw Error('「'+c.label+'」在两份地图上画得不一样，先核对。');
      }
      if(all.some(mi=>obj(mi.map.adjacencyGraph)&&Object.keys(mi.map.adjacencyGraph).length)) throw Error('此卷另存着一份寻路表，地界一动它就对不上，先不动。');
      return {c,slot,polys,seat:survey.seat(c.r),admin:text(slot.node.id)};
    }

    // ---------- 数目：分、合 ----------
    const amounts=o=>sumsOf(o).concat(o.legacyFiscalWeight>0?[[['legacyFiscalWeight'],o.legacyFiscalWeight]]:[]);
    const souls=o=>num(o?.population)?o.population:o?.population?.mouths??o?.population?.total??o?.populationDetail?.mouths??0;
    const copy=o=>{const out={};for(const k of Object.keys(o)) out[k]=GEOM.has(k)?o[k]:deep(o[k]);return out;};
    // 照占地分成两份：户口、田亩、赋税、仓储……整数还是整数，两份合起来与原来分毫不差；比率两边一样
    function divide(o,share) {
      const kept=copy(o),gone=copy(o),cut=(from,a,b)=>{
        for(const [p,v] of amounts(from)) {const n=Number.isInteger(v)?Math.round(v*share):fix(v*share);put(b,p,n);put(a,p,fix(v-n));}
      };
      cut(o,kept,gone);
      if(obj(o.data)) cut(o.data,kept.data,gone.data);
      return {kept,gone};
    }
    // 一份并进 o 里：数目相加，比率按两边人口折中（w 是并进来的占几成）
    function join(o,piece,w) {
      const lump=typeof o.population!==typeof piece.population,sums=amounts(piece),had=new Set(amounts(o).concat(sums).map(([p])=>p.join('.')));
      const blend=(a,b,path)=>{
        const mix=path[0]==='byEthnicity'||path[0]==='byFaith';
        for(const k of new Set([...Object.keys(a),...mix?Object.keys(b):[]])) {
          const p=path.concat(k),x=a[k]??(mix?0:undefined),y=b[k]??(mix?0:undefined);
          if(num(x)&&num(y)) {if(x!==y&&!had.has(p.join('.'))) a[k]=+(x*(1-w)+y*w).toFixed(Math.min(6,Math.max(digits(x),digits(y),mix?3:0)));}
          else if(obj(x)&&obj(y)&&p.length<4) blend(x,y,p);
        }
      };
      for(const k of RATES) {
        if(num(o[k])&&num(piece[k])) o[k]=+(o[k]*(1-w)+piece[k]*w).toFixed(Math.max(digits(o[k]),digits(piece[k])));
        else if(obj(o[k])&&obj(piece[k])) blend(o[k],piece[k],[k]);
      }
      for(const [p,v] of sums) if(!(lump&&p[0]==='population')) put(o,p,fix((num(peek(o,p))?peek(o,p):0)+v));
      if(lump&&souls(piece)) put(o,num(o.population)||!obj(o.population)?['population']:['population','mouths'],souls(o)+souls(piece));
      if(obj(o.data)&&obj(piece.data)) join(o.data,piece.data,w);
      return o;
    }
    // 驻军是人马，不照地分：记在地块、州县上的总数单独拨。地块里抄着的那份州县账，数目可能另是一个（inner）
    function garrison(o,by,inner=by) {
      if(num(o.troops)) o.troops=Math.max(0,o.troops+by);
      if(num(o.governanceMilitary?.standingArmy)) o.governanceMilitary.standingArmy=Math.max(0,o.governanceMilitary.standingArmy+by);
      if(obj(o.data)) garrison(o.data,inner);
    }
    const posted=o=>num(o?.governanceMilitary?.standingArmy)?o.governanceMilitary.standingArmy:undefined;
    // 两处不在同一省道：上面几层的总数跟着搬。此时给的那处已经减过，得的那处还没加
    function shift(tx,piece,a,b) {
      const held=new Map(),up=slot=>{
        const out=[];
        for(let s=slot.parent;s;s=s.parent) {
          if(!held.has(s.pathKey)) {const was=at(tx.root,s.path),now={...was};for(const k of HEADS) if(was[k]!==undefined) now[k]=deep(was[k]);held.set(s.pathKey,{path:s.path,was,now});}
          out.push(held.get(s.pathKey).now);
        }
        return out;
      };
      carry(piece,up(a),up(b));
      for(const {path,was,now} of held.values()) for(const k of HEADS) if(now[k]!==undefined&&JSON.stringify(now[k])!==JSON.stringify(was[k])) tx.write(path.concat(k),now[k]);
    }

    // ---------- 登记：编号、名字 ----------
    function rename(o,swap) {
      for(const k of Object.keys(o)) {
        const v=o[k];
        if(typeof v==='string') {
          if(NAMES.has(k)&&swap.names.has(v)) o[k]=swap.name;
          else if((IDS.has(k)||NAMES.has(k))&&swap.ids.has(v)) o[k]=swap.ids.get(v);
        } else if(Array.isArray(v)) {
          if(LISTS.has(k)) o[k]=v.map(x=>swap.ids.get(x)??x);
          else if(k==='accountingLeafNames') o[k]=v.map(x=>swap.names.has(x)?swap.name:x);
        } else if(obj(v)&&NESTED.has(k)) rename(v,swap);
      }
      return o;
    }
    function blank(o) {
      for(const k of PROSE) if(own(o,k)) {if(typeof o[k]==='string') o[k]='';else if(Array.isArray(o[k])) o[k]=[];else delete o[k];}
      if(o.capital===true) o.capital=false;
      if(obj(o.data)) blank(o.data);
      return o;
    }
    // 全卷走一遍，遇到一样东西就问一声；skip 认得的几处不进去
    function roam(root,skip,see) {
      const path=[],go=v=>{
        const list=Array.isArray(v);
        if(!list) see(v,path);
        if(path.length>30) return;
        for(const k of list?v.keys():Object.keys(v)) {
          const x=v[k];
          if(x===null||typeof x!=='object') continue;
          path.push(k);
          if(!skip(path)) go(x);
          path.pop();
        }
      };
      go(root);
    }
    const within=(path,base)=>path.length===base.length&&base.every((k,i)=>k===path[i]);

    // ---------- 地界落到图上 ----------
    // 圈的走向、首尾合不合拢，都随这块地原来的写法
    function drawn(r,polys) {
      const first=shape.polygons(r)[0][0],back=shape.area(first)<0,shut=first.length>shape.size(first);
      const values=shape.shapeValues(r,polys.map(p=>p.map(ring=>{
        const line=ring.slice(0,shape.size(ring));
        if(back) line.reverse();
        if(shut) line.push(line[0]);
        return line;
      })));
      if(own(r,'geometryComponentCount')) values.geometryComponentCount=polys.length;
      return values;
    }
    // 治所、中心几栏各照原来的格式：指定了新治所就都改到那里，不然只改落到界外去的
    function seats(r,polys,to,frame) {
      const out={},say=(k,p)=>{out[k]=Array.isArray(r[k])?p:{...r[k],x:p[0],y:p[1]};};
      for(const k of ['referenceSeat','operationalPoint','center','centroid']) {
        const was=pair(r[k]);
        if(!was) continue;
        if(to) say(k,k==='centroid'?survey.heart(polys):to);
        else if(!survey.inside(polys,was)) say(k,survey.heart(polys));
      }
      if(Array.isArray(r.geographicCenter)&&frame.geo&&(to||out.center)) out.geographicCenter=frame.place(to||out.center);
      return out;
    }
    // 四邻的界线上补出新割的界点：共用的界两边点点相符，拼起来才没有缝
    function mend(tx,all,was,now,ids,node) {
      const old=new Set(was.flat(3).map(node)),pts=now.flat(3).filter(p=>!old.has(node(p))),done=new Map();
      if(!pts.length) return;
      const [x0,y0,x1,y1]=shape.bbox([[pts]]);
      for(const mi of all) for(const n of mi.cells) {
        if(ids.includes(n.id)) continue;
        if(!done.has(n.r)) {
          const ps=shape.polygons(n.r),b=shape.bbox(ps),near=b&&b[0]<=x1&&b[2]>=x0&&b[1]<=y1&&b[3]>=y0,next=near?carve.stud(ps,pts,node):ps;
          done.set(n.r,next===ps?null:shape.shapeValues(n.r,next));
        }
        for(const [k,v] of Object.entries(done.get(n.r)||{})) tx.write([mi.field,'regions',n.i,k],v);
      }
    }
    // 动过的几块如今各挨着谁、共界多长。先把可能挨着的都互相列上：点对得上的界就照点认，不靠踏一步去猜
    function touching(tx,field,ids,kin) {
      const now=index(tx.root,field);
      return ids.map(id=>{
        const cell=one(now.byId,id);
        cell.r={...cell.r,neighbors:[...new Set([...ids,...kin])].filter(x=>x!==id)};
        return new Map(survey.around(now,cell).rows.filter(r=>r.line.length).map(r=>[r.cell.id,r.line.reduce((s,e)=>s+e.len,0)]));
      });
    }
    // 接壤、界线、通路三张表一齐过。moves：[甲,丙,乙] 丙原先挨着甲，如今挨着乙；adds：新挨上的；drops：不再有的；
    // both：这回动的两处，丙那边原有驿道的，两处之间也接上，路才不断
    function relink(tx,mi,{both,moves,adds,drops,spans,frame}) {
      const field=mi.field,map=tx.root[field],where=new Map(map.regions.map((r,i)=>[rid(r),i])),lists=new Map();
      const list=id=>{if(!lists.has(id)) lists.set(id,[...arr(map.regions[where.get(id)].neighbors)]);return lists.get(id);};
      const off=(x,y)=>{for(const [p,q] of [[x,y],[y,x]]) lists.set(p,list(p).filter(z=>z!==q));};
      const on=(x,y)=>{for(const [p,q] of [[x,y],[y,x]]) if(!list(p).includes(q)) list(p).push(q);};
      for(const [x,m,y] of moves) {off(x,m);on(m,y);}
      for(const [x,y] of adds) on(x,y);
      for(const [x,y] of drops) off(x,y);
      for(const [id,l] of lists) tx.write([field,'regions',where.get(id),'neighbors'],l);
      const moved=new Map(moves.map(([x,m,y])=>[routeKey(x,m),[x,y]])),cut=new Set(drops.map(([x,y])=>routeKey(x,y)));
      const redo=(rows,wanted,dress)=>{
        const next=[],by=new Map();
        for(const e of rows) {
          const k=e&&routeKey(e.from,e.to);
          if(!e) {next.push(e);continue;}
          if(cut.has(k)) continue;
          const go=moved.get(k),from=go&&e.from===go[0]?go[1]:e.from,to=go&&e.to===go[0]?go[1]:e.to,key=routeKey(from,to);
          if(by.has(key)) {const i=by.get(key);next[i]=dress({...next[i]},from,to,next[i],e);continue;}
          by.set(key,next.length);
          next.push(go||spans.has(key)?dress({...e},from,to,e):e);
        }
        for(const [x,y,like] of wanted) if(!by.has(routeKey(x,y))) {by.set(routeKey(x,y),next.length);next.push(dress({...like},x,y,null,like));}
        return next;
      };
      const length=(e,x,y,was,also)=>{
        if(!num(e.sharedBoundaryLength)) return;
        const n=spans.get(routeKey(x,y));
        if(n!==undefined) e.sharedBoundaryLength=fix(n);
        else if(was&&also) e.sharedBoundaryLength=fix(was.sharedBoundaryLength+(also.sharedBoundaryLength||0));
      };
      if(Array.isArray(map.edges)) {   // 界线表只登真有共界的
        const like=map.edges.find(e=>e?.type==='land'),fresh=[...moves.map(([,m,y])=>[y,m]),...adds].filter(p=>spans.get(routeKey(...p))>0);
        tx.write([field,'edges'],redo(map.edges,like?fresh.map(p=>[...p,like]):[],(e,x,y,was,also)=>{e.from=x;e.to=y;length(e,x,y,was,also);return e;}));
      }
      if(!arr(map.roads).length) return;
      const known=new Map(map.roads.filter(Boolean).map(r=>[routeKey(r.from,r.to),r]));
      // 这幅图是不是一对邻州就登一条路：看动的这处原先是不是条条都有
      const old=arr(one(mi.byId,both[0]).r.neighbors),full=old.length>0&&old.every(m=>known.has(routeKey(both[0],m)));
      const post=moves.map(([x,m])=>known.get(routeKey(x,m))).find(r=>r?.hasPostRoad===true),land=full&&(old.map(m=>known.get(routeKey(both[0],m))).find(r=>r.type==='land')||null);
      const wet=([x,y])=>spans.get(routeKey(x,y))===0,sail=map.roads.find(r=>r&&r.type!=='land');   // 两处之间隔着水的，照本图水路的写法
      const used=new Set(map.roads.map(r=>r?.id).filter(Boolean));
      const lonlat=id=>{const r=map.regions[where.get(id)];return Array.isArray(r.geographicCenter)?r.geographicCenter:frame.geo?frame.exact(survey.seat(r)):null;};
      const dress=(r,x,y,was,like)=>{
        const base=was||like,keep=was&&base.from===x&&base.to===y;
        r.from=x;r.to=y;length(r,x,y,was,was&&like);
        if(was&&like) {if(like.type==='land') r.type='land';if(like.hasPostRoad&&r.type==='land') r.hasPostRoad=true;if(!r.name&&like.name) r.name=like.name;}
        if(keep) return r;
        if(r.id) {
          let id=r.id.includes(base.from)&&r.id.includes(base.to)?r.id.replace(base.from,'\u0001').replace(base.to,'\u0002').replace('\u0001',()=>x).replace('\u0002',()=>y):x+'--'+y;
          while(used.has(id)) id+='·';
          used.add(id);r.id=id;
        }
        const p=lonlat(x),q=lonlat(y);
        if(num(base.distanceKm)&&p&&q) {
          r.distanceKm=Math.max(.1,+survey.span(p,q).toFixed(digits(base.distanceKm)));
          if(num(base.distance)) r.distance=Math.max(.001,+(r.distanceKm*base.distance/base.distanceKm).toFixed(Math.max(2,digits(base.distance))));
        }
        if(!was) {r.hasPostRoad=false;for(const k of ['name','note']) if(own(r,k)) r[k]='';}
        return r;
      };
      const linked=[...moves.filter(([x,m])=>!known.has(routeKey(x,m))).map(([,m,y])=>[y,m]),...adds];
      const rows=linked.map(p=>[...p,wet(p)?sail||(land&&{...land,type:'water'}):land]).filter(p=>p[2]);
      const next=redo(map.roads,[...rows,...post&&!rows.some(p=>routeKey(p[0],p[1])===routeKey(...both))&&!cut.has(routeKey(...both))?[[...both,post]]:[]],dress);
      if(post) {const i=next.findIndex(r=>r&&routeKey(r.from,r.to)===routeKey(...both));if(i>=0&&next[i].type==='land') next[i]={...next[i],hasPostRoad:true};}
      tx.write([field,'roads'],next);
    }
    // 落在这一片里的地名、对照点跟着换主。只看记着图上坐标的
    function layers(tx,all,taken,a,b) {
      for(const mi of all) {
        for(const [i,row] of arr(mi.map.localityLayer).entries()) if(row&&text(row.regionId)===a.id&&num(row.x)&&num(row.y)&&survey.inside(taken,[row.x,row.y])) {
          tx.write([mi.field,'localityLayer',i,'regionId'],b.id);
          if(row.regionName===a.slice&&a.slice!==b.slice) tx.write([mi.field,'localityLayer',i,'regionName'],b.slice);
        }
        for(const [i,row] of arr(mi.map.geographicReferences).entries()) if(row&&text(row.accountId)===a.admin&&pair(row.xy)&&survey.inside(taken,pair(row.xy))) {
          tx.write([mi.field,'geographicReferences',i,'accountId'],b.admin);
          if(a.names.has(row.logicalName)) tx.write([mi.field,'geographicReferences',i,'logicalName'],b.label);
        }
      }
    }

    // 图上记着坐标的地名里，哪些落在这一片
    function places(all,taken,label) {
      const out=new Set();
      for(const mi of all) {
        for(const g of arr(mi.map.geographicReferences)) if(g&&text(g.name)&&pair(g.xy)&&survey.inside(taken,pair(g.xy))) out.add(text(g.name));
        for(const l of arr(mi.map.localityLayer)) if(l&&num(l.x)&&num(l.y)&&survey.inside(taken,[l.x,l.y])) out.add(text(l.localityName||l.name));
      }
      out.delete('');out.delete(label);
      return out;
    }

    // 割出来的界怎么弯，照「哪一处、眼下多大」定，不看新名字：边想名字边看，线不跟着跳；割小了再割，又是另一条弯法
    const grain=(c,polys)=>c.id+'·'+Math.round(survey.area(polys)*1e3);
    // 新界不许贴着治所过：四周留出一段（两处治所挨得近的，少留些）
    const clear=(taken,seat,gap)=>[0,1,2,3,4,5,6,7].every(i=>!survey.inside(taken,[seat[0]+Math.cos(i*Math.PI/4)*gap,seat[1]+Math.sin(i*Math.PI/4)*gap]));
    // ---------- 分设 ----------
    // 过这一点横切一刀，那一面占几成
    function beyond(polys,p,[dx,dy]) {
      const l=Math.hypot(dx,dy),d=[dx/l,dy/l],e=[-d[1],d[0]],b=shape.bbox(polys),far=2*Math.hypot(b[2]-b[0],b[3]-b[1])||1;
      const box=[[-1,0],[1,0],[1,1],[-1,1]].map(([u,v])=>[p[0]+(e[0]*u+d[0]*v)*far,p[1]+(e[1]*u+d[1]*v)*far]);
      return carve.within(polys,shape.area(box)<0?box.reverse():box)/(survey.area(polys)||1);
    }
    // 没说割几成的，割四成：老治所那边留大头。没指明割哪一面的，挑一面割得出这么多、又不把长条竖着剖开的
    const USUAL=.4;
    function facing(polys,seat) {
      const pts=polys.flatMap(p=>p[0]),reach=([x,y])=>{const l=Math.hypot(x,y),on=pts.map(p=>(p[0]*x+p[1]*y)/l);return on.reduce((a,b)=>Math.max(a,b))-on.reduce((a,b)=>Math.min(a,b));};
      return Object.values(SIDES).map(d=>({d,n:Math.min(USUAL,beyond(polys,seat,d)*.85)*Math.sqrt(reach(d)/(reach([-d[1],d[0]])||1))})).reduce((a,b)=>b.n>a.n+1e-6?b:a).d;
    }
    // 知道新治所在哪儿的：界从两处治所中间过。正对着割常要划走大半（两处挨得近的），所以各个方向都比一比，
    // 挑一个割出来最接近想要的那么多的；横切怎么都嫌多，就绕着新治所那一边划一道弧，弧越短、越顺越好。side 指明了就只照那一面切。
    // under、over：想要那么多的割不成时，往少里、往多里数，最近的各是几成
    function between(polys,seat,spot,share,side) {
      let want=share??USUAL;
      const way=(p,q)=>Math.hypot(p[0]-q[0],p[1]-q[1]),far=way(seat,spot),on=k=>[seat[0]+(spot[0]-seat[0])*k,seat[1]+(spot[1]-seat[1])*k],all=survey.area(polys),size=Math.sqrt(all);
      const turn=(i,n=16)=>[Math.cos(i*2*Math.PI/n),Math.sin(i*2*Math.PI/n)],ring=(p,r,n)=>Array.from({length:n},(_,i)=>[p[0]+turn(i,n)[0]*r,p[1]+turn(i,n)[1]*r]);
      const round=(p,r)=>carve.within(polys,ring(p,r,24))/all;
      const wish=want;
      let best=null,under=0,over=1;
      const weigh=(how,least,most,gap,arc=0)=>{
        if(most<wish) under=Math.max(under,most);
        if(least>wish) over=Math.min(over,least);
        const n=Math.min(most,Math.max(least,want)),miss=Math.abs(n-want)-gap*.02+arc*.08;
        if(!best||miss<best.miss-1e-6) best={...how,share:n,least,most,miss,off:Math.abs(n-want)};
      };
      for(const d of side?[side]:Array.from({length:16},(_,i)=>turn(i))) {
        const gap=((spot[0]-seat[0])*d[0]+(spot[1]-seat[1])*d[1])/far/Math.hypot(...d);
        if(gap>=(side?.05:.45)) weigh({side:d},beyond(polys,on(.8),d),beyond(polys,on(.2),d),gap);
      }
      if(!side&&best.off>.05) {
        best=null;want=share??.3;   // 圈出来的一片小些才圆整，也不把老治所的地掐成一条
        const isin=survey.sieve(polys);
        for(let i=0;i<16;i++) for(const k of [.3,.6,1,1.6]) {
          const p=[spot[0]+turn(i)[0]*size*k,spot[1]+turn(i)[1]*size*k],a=way(p,spot),b=way(p,seat);
          if(b-a<far*.5) continue;
          const [r,q]=[a+(b-a)*.25,a+(b-a)*.75],m=(r+q)/2;
          weigh({from:p,side:undefined},round(p,r),round(p,q),(b-a)/far-1,ring(p,m,72).filter(isin).length/72*2*Math.PI*m/size);
        }
      }
      return best&&{...best,under,over};
    }
    // 图上记着这个地名在哪儿的（历史地名对照、城邑的坐标），新治所就落在那里
    function known(all,polys,name) {
      const stem=s=>text(s).replace(/(..)[府州县厅卫所军监路]$/,'$1');   // 「象山县」就是图上记着的「象山」
      for(const same of [x=>x===name,x=>stem(x)===stem(name)]) for(const mi of all)
        for(const [rows,said,xy] of [[mi.map.geographicReferences,g=>g.name,g=>pair(g.xy)],[mi.map.localityLayer,l=>l.localityName||l.name,l=>num(l.x)&&num(l.y)?[l.x,l.y]:null]]) {
          const hit=arr(rows).find(g=>g&&same(said(g))&&xy(g)&&survey.inside(polys,xy(g)));
          if(hit) return xy(hit);
        }
      return null;
    }
    function split(sc,all,edit,tx) {
      const idx=all[0],j=jurisdictions(sc,idx),{c,slot,polys,seat,admin:oldAdmin}=place(all,j,edit.id),name=clean(edit.name);
      if(idx.byName.has(name)||idx.byId.has(name)) throw Error('图上已经有「'+name+'」，换个名字。');
      const id=edit.newId||newId(idx,c,name);
      if(!safe(id)||typeof id!=='string'||id.length>180||idx.byId.has(id)) throw Error('新地块的编号不合用。');
      const admin=oldAdmin===c.id?id:'div-'+id;
      if(j.byId.has(admin)) throw Error('行政区划里已经有编号「'+admin+'」。');
      const frame=survey.frame(idx.map),node=survey.grid(idx.map),spot=edit.spot||(edit.at?frame.point(edit.at):known(all,polys,name));
      if(spot&&!survey.inside(polys,spot)) {
        const there=idx.cells.find(x=>x!==c&&survey.inside(shape.polygons(x.r),spot));
        throw Error('给「'+name+'」定的位置'+(edit.at?'（'+edit.at.join('，')+'）':'')+'不在「'+c.label+'」界内，'+(there?'落在「'+there.label+'」。':'那里没有地。'));
      }
      const far=spot&&Math.hypot(spot[0]-seat[0],spot[1]-seat[1])>Math.sqrt(survey.area(polys))*1e-3;
      if(spot&&!far) throw Error('「'+name+'」的位置正是「'+c.label+'」的治所，割不开；换个位置，或只说割哪一面。');
      const wish=edit.side&&SIDES[edit.side],isle=spot&&polys.find(p=>survey.inside([p],spot)&&!survey.inside([p],seat));
      let how,got=null;
      if(isle) got={taken:[isle],left:polys.filter(p=>p!==isle),share:survey.area([isle])/survey.area(polys)};   // 新治所在岛上：整座岛划出去
      else if(spot) {
        how=between(polys,seat,spot,edit.share,wish);
        if(!how) throw Error('「'+name+'」不在「'+c.label+'」治所的'+edit.side+'面，照这一面割圈不进它：换一面，或不指明哪一面。');
      } else {
        const side=wish||facing(polys,seat),most=beyond(polys,seat,side)*.85;
        how={side,share:edit.share??Math.min(USUAL,most),least:0,most};
      }
      const room=Math.min(Math.sqrt(survey.area(polys))*.07,spot?Math.hypot(spot[0]-seat[0],spot[1]-seat[1])*.15:Infinity);
      const fits=g=>survey.inside(g.left,seat)&&clear(g.taken,seat,room)&&(!spot||survey.inside(g.taken,spot)&&clear(g.left,spot,room)),off=!got&&edit.share!==undefined&&Math.abs(how.share-edit.share)>.1;
      // 弯弯的界容易擦着治所：换几条弯法，还不成就割得直些；没指明几成的，再挪一挪大小
      const trial=(sizes,bends,way=how)=>{
        for(const s of sizes) for(const [turn,bend] of bends) {
          const g=carve.cut(polys,{side:way.side,from:way.from,share:Math.min(.8,Math.max(.03,s)),seed:lot+turn,bend,node});
          if(fits(g)) return g;
        }
        return null;
      };
      const curvy=[['',1],['·二',1]],calm=[['·三',.5],['·四',.15]],lot=grain(c,polys);
      if(!got&&!off) got=edit.share!==undefined?trial([how.share],[...curvy,...calm])
        :spot?trial([how.share,(how.least+how.most)/2,how.least,how.most],[...curvy,...calm])
        :trial([1,.85,.7,1.2,.5,.3].map(k=>how.share*k),curvy)||trial([.7,.5,.3].map(k=>how.share*k),calm);
      if(!got&&spot) {
        // 说得出的数，都照着真割过一遍：往少里、往多里，各取最近的那半成
        const asked=part(edit.share??how.share),goes=n=>{const s=n/20,w=n>0&&n<17&&part(s)!==asked&&between(polys,seat,spot,s,wish);return w&&Math.abs(w.share-s)<=.1&&trial([w.share],[...curvy,...calm],w);};
        const near=(n,by)=>part([n,n+by].find(goes)/20),less=near(Math.floor(how.under*20),-1),more=near(Math.ceil(how.over*20),1);
        throw Error('割'+asked+'，圈不进「'+name+'」又留得住「'+c.label+'」的治所：'+(edit.side?'这一面':'')
          +(less&&more?'割'+less+'或'+more+'才成':less?'最多割得出'+less:more?'最少要割'+more:'换个位置、换个大小再割')+'。');
      }
      if(!got) {
        const less=trial([.85,.7,.5,.3].map(k=>Math.min(how.share,how.most)*k),calm);
        throw Error('「'+c.label+'」'+(edit.side?'往'+edit.side:'照这个方向')+'割不出'+part(how.share)+(less?'，最多割得出'+part(less.share)+'上下':'')+'：再多就割到治所了。');
      }
      const home=spot||survey.heart(got.taken),swap={ids:new Map([[c.id,id],[oldAdmin,admin]]),names:called(c,slot.node),name};
      const here=[name,...places(all,got.taken,c.label)],speaks=v=>here.some(x=>mentions(v,x));

      // 地块：原处减、新处添
      const made=new Map();
      for(const mi of all) {
        const cell=checkCell(mi,c.id),r=cell.r;
        if(!made.has(r)) {
          const {kept,gone}=divide(r,got.share),also=arr(r.aliases).filter(speaks);
          Object.assign(kept,drawn(r,got.left),seats(r,got.left,null,frame));
          Object.assign(blank(rename(gone,swap)),drawn(r,got.taken),seats(r,got.taken,home,frame),{neighbors:[]});
          if(edit.terrain) {gone.terrain=edit.terrain;if(obj(gone.data)&&own(gone.data,'terrain')) gone.data.terrain=kit.terrainLabel(edit.terrain);}
          if(also.length) {kept.aliases=r.aliases.filter(x=>!also.includes(x));gone.aliases=also;}
          garrison(gone,-Infinity);
          made.set(r,[kept,gone]);
        }
        tx.write([mi.field,'regions',cell.i],made.get(r)[0]);
        tx.write([mi.field,'regions',mi.map.regions.length],made.get(r)[1]);
      }
      mend(tx,all,[polys],[got.left,got.taken],[c.id],node);

      // 四邻：原来挨着的，各归挨得着的那一处；隔海相望、点对不上的，归治所近的那一处
      const [near,far2]=touching(tx,idx.field,[c.id,id],arr(c.r.neighbors)),spans=new Map(),moves=[],adds=[[c.id,id]];
      for(const m of arr(c.r.neighbors)) {
        const p=survey.seat(one(idx.byId,m)?.r||{}),d=q=>p?Math.hypot(p[0]-q[0],p[1]-q[1]):0,both=near.has(m)&&far2.has(m);
        if(both) {adds.push([id,m]);spans.set(routeKey(c.id,m),near.get(m));spans.set(routeKey(id,m),far2.get(m));}
        else if(far2.has(m)||!near.has(m)&&d(home)<d(seat)) {moves.push([c.id,m,id]);if(far2.has(m)) spans.set(routeKey(id,m),far2.get(m));}
      }
      spans.set(routeKey(c.id,id),near.get(id)||far2.get(c.id)||0);
      for(const mi of all) relink(tx,mi,{both:[c.id,id],moves,adds,drops:[],spans,frame});

      // 行政区划：老州县减，新州县续在同一省道的末尾（插在中间，后面各处的次序就都变了）
      const {kept,gone}=divide(slot.node,got.share);
      blank(rename(gone,swap));gone.children=[];garrison(gone,-Infinity);
      const kind=/[府州县厅卫所军监路]$/.exec(name);
      for(const o of [gone,...[...made.values()].map(x=>x[1].data).filter(obj)]) if(kind&&typeof o.divisionType==='string'&&o.divisionType.length===1) o.divisionType=kind[0];
      if(edit.terrain&&own(gone,'terrain')) gone.terrain=slot.node.terrain===c.r.terrain?edit.terrain:kit.terrainLabel(edit.terrain);
      tx.write(slot.path,kept);
      const base=slot.path.slice(0,-1);
      tx.write(base.concat(at(tx.root,base).length),gone);
      enroll(tx,all,{c,id,name,admin,oldAdmin,share:got.share,home,frame,swap,speaks,grade:gone.divisionType,own:[slot.path,base.concat(at(tx.root,base).length-1)]});
      layers(tx,all.map(mi=>index(tx.root,mi.field)),got.taken,{id:c.id,admin:oldAdmin,names:swap.names,slice:c.slice.label},{id,admin,label:name,slice:c.slice.label});
      tx.resultId=id;
      const to=survey.heart(got.taken),word=edit.side||survey.wind(to[0]-seat[0],to[1]-seat[1]);
      tx.piece={polys:got.taken,seat:home,side:word,share:got.share,people:souls(gone),known:!!spot&&!edit.spot&&!edit.at};
      const more=edit.circuitName||edit.circuitId&&edit.circuitId!==c.slice.id?'，'+moveCircuit(tx.root,all.map(mi=>index(tx.root,mi.field)),{id,circuitId:edit.circuitId,circuitName:edit.circuitName,newCircuitId:edit.newCircuitId},tx).replace(/^.*→ /,'隶'):'';
      tx.brief=word+'面'+part(got.share)+'立「'+name+'」'+more;
      return c.label+' · '+word+'面'+part(got.share)+'分设「'+name+'」'+more;
    }
    // 新州县的编号由「从哪儿分出、叫什么」定，不按次序数：国师的折子还没落，作者又在图上手分了一处，两边的编号也不会碰头
    const newId=(idx,c,name,used=idx.byId)=>c.id===c.label?name:keyFor('atlas-place-',c.id+'·'+name,used);
    // 一段地名文字说的是不是这一处：「北直隶·通州」「通州卫」都算
    const mentions=(v,name)=>typeof v==='string'&&v.split(/[\s·・、，,（）()／/—-]+/).some(t=>t===name||name.length>1&&t.startsWith(name));

    // 名册上登着老地方的，旁边添上新地方；地方开支照样分开；写明就在新地方的城邑、人马改记到新处
    function enroll(tx,all,{c,id,name,admin,oldAdmin,share,home,frame,swap,speaks,grade,own:mine}) {
      const root=tx.root,fields=all.map(mi=>mi.field),edits=[];
      const accounts=arr(root.publicTreasuryConfig?.accounts),ledger=accounts.find(a=>a?.source?.kind==='region'&&text(a.source.id)===oldAdmin);
      const relabel=s=>typeof s==='string'?s.replace(oldAdmin,()=>admin):s;
      if(ledger) {
        const book={...deep(ledger),id:relabel(ledger.id)===ledger.id?ledger.id+'·'+id:relabel(ledger.id),name:reword(text(ledger.name),swap.names,name)};
        book.source.id=admin;swap.ids.set(ledger.id,book.id);
        edits.push([['publicTreasuryConfig','accounts',accounts.length],book]);
        const node=at(root,mine[1]);
        if(obj(node.treasuryBinding)&&Array.isArray(node.treasuryBinding.accountRefs)) edits.push([mine[1].concat('treasuryBinding','accountRefs'),node.treasuryBinding.accountRefs.map(x=>x===ledger.id?book.id:x)]);
      }
      const skip=path=>path.length===2&&fields.includes(path[0])&&['regions','roads','edges','factions'].includes(path[1])||mine.some(p=>within(path,p));
      roam(root,skip,(v,path)=>{
        for(const k of Object.keys(v)) {
          const x=v[k];
          if(Array.isArray(x)) {
            // 人在哪一处、一个地名指哪一处，写定了一处的就是老地方；说的是一片的，才添上新设的
            if((k==='candidateRegionIds'||path[1]==='locationAreas')&&(x.length<2||v.status==='ambiguous')) continue;
            if(LISTS.has(k)&&k!=='accountRefs'&&x.some(y=>typeof y==='string'&&(swap.ids.has(y)||k.startsWith('territor')&&y===c.label&&!c.sameName))) {
              const next=x.flatMap(y=>swap.ids.has(y)&&!x.includes(swap.ids.get(y))?[y,swap.ids.get(y)]:k.startsWith('territor')&&y===c.label&&!c.sameName&&!x.includes(name)?[y,name]:[y]);
              if(next.length!==x.length) edits.push([path.concat(k),next]);
            } else if(COSTS.includes(k)&&x.some(row=>text(row?.regionId)===c.id)) {   // 成条的单子续在末尾：插在中间，后面各条的次序就都变了
              const pairs=new Map(x.filter(row=>text(row?.regionId)===c.id).map(row=>[row,charge(row)]));
              edits.push([path.concat(k),[...x.map(row=>pairs.has(row)?pairs.get(row)[0]:row),...[...pairs.values()].map(p=>p[1])]]);
            }
          } else if(obj(x)&&own(x,c.id)&&!own(x,id)) {
            if(k==='byRegion'&&obj(x[c.id])) {const {kept,gone}=halve(x[c.id],share);edits.push([path.concat(k,c.id),kept],[path.concat(k,id),gone]);}
            else if(k==='regionOverrides') edits.push([path.concat(k,id),deep(x[c.id])]);
          }
        }
      });
      function charge(row) {
        const a=deep(row),b=deep(row);
        if(num(row.count)) {b.count=Math.round(row.count*share);a.count=row.count-b.count;}
        else if(obj(row.monthly)) {const {kept,gone}=halve(row.monthly,share);a.monthly=kept;b.monthly=gone;}
        b.regionId=id;b.id=text(row.id).includes(c.id)?text(row.id).replace(c.id,()=>id):text(row.id)+'·'+id;
        if(typeof row.name==='string') b.name=reword(row.name,swap.names,name);
        return [a,b];
      }
      // 地名别称写明是新地方的，跟着过去
      for(const mi of all) {
        for(const [i,row] of arr(mi.map.locationAliases).entries()) if(row&&text(row.regionId)===c.id&&speaks(row.text)) edits.push([[mi.field,'locationAliases',i,'regionId'],id]);
        const rows=arr(mi.map.localityLayer),said=row=>row&&(row.localityName||row.name);
        if(rows.length) {
          const mineRow=rows.findIndex(row=>row&&text(row.regionId)===c.id&&said(row)===name),like=rows.find(row=>row&&text(row.regionId)===c.id&&swap.names.has(said(row)));
          if(mineRow>=0) edits.push([[mi.field,'localityLayer',mineRow,'regionId'],id]);
          else if(like) {
            const row=rename(deep(like),swap);
            if(text(like.id)) row.id=text(like.id).includes(c.id)?text(like.id).replace(c.id,()=>id):text(like.id)+'·'+id;
            if(num(row.x)&&num(row.y)) {row.x=fix(home[0]);row.y=fix(home[1]);}
            if(Array.isArray(row.referenceCoordinate)) {if(frame.geo) row.referenceCoordinate=frame.place(home);else delete row.referenceCoordinate;}
            if(row.capital===true) row.capital=false;
            if(own(row,'divisionType')) row.divisionType=grade;
            edits.push([[mi.field,'localityLayer',rows.length],row]);
          }
        }
      }
      // 驻地、所在写明是新地方的人马
      let moved=0;
      const bound=(row,army)=>[row.regionId,row.mapRegionId,row.mapLocationBinding?.regionId,army?row.garrisonRegionId:row.locationId].map(text).includes(c.id);
      for(const [base,rows,army] of [[['characters'],root.characters,false],[['military','initialTroops'],root.military?.initialTroops,true]]) for(const [i,row] of arr(rows).entries()) {
        if(!row||row.dispersed||!bound(row,army)||![row.location,row.garrison,row.regionHint,row.mapLocationBinding?.sourceText].some(speaks)) continue;
        const next=rebind(deep(row));
        if(obj(next.mapLocationBinding)) rebind(next.mapLocationBinding);
        edits.push([base.concat(i),next]);
        if(army&&num(row.soldiers)) moved+=row.soldiers;
      }
      function rebind(o) {
        for(const k of ['regionId','mapRegionId','garrisonRegionId','locationId']) if(text(o[k])===c.id) o[k]=id;
        for(const k of CALLED) if(swap.names.has(o[k])) o[k]=name;
        if(Array.isArray(o.candidateRegionIds)) o.candidateRegionIds=o.candidateRegionIds.map(x=>x===c.id?id:x);
        return o;
      }
      for(const [i,city] of arr(root.cities).entries()) if(city&&text(city.name)===name&&[city.regionId,city.mapRegionId].map(text).includes(c.id)) edits.push([['cities',i],rebind(deep(city))]);
      for(const [path,v] of edits) tx.write(path,v);
      // 图上记着驻军总数的，跟着人马走
      if(moved) for(const mi of all) {
        const [i,k]=[c.i,mi.map.regions.length],a=copy(at(tx.root,[mi.field,'regions',i])),b=copy(at(tx.root,[mi.field,'regions',k]));
        if(!(a.troops>=moved)) continue;
        garrison(a,-moved);garrison(b,moved);
        tx.write([mi.field,'regions',i],a);tx.write([mi.field,'regions',k],b);
        if(mi===all[0]) for(const [path,by] of [[mine[0],-moved],[mine[1],moved]]) {const n=deep(at(tx.root,path));garrison(n,by);tx.write(path,n);}
      }
    }

    // ---------- 划地 ----------
    function annex(sc,all,edit,tx) {
      const idx=all[0],j=jurisdictions(sc,idx),a=place(all,j,edit.id),b=place(all,j,edit.into);
      if(a.c===b.c) throw Error('划给谁？请另指一处相邻的州县。');
      const frame=survey.frame(idx.map),node=survey.grid(idx.map),before=new Map(survey.around(idx,a.c).rows.map(r=>[r.cell.id,r])),row=before.get(b.c.id);
      if(!row||row.loose||!row.line.length) throw Error('「'+a.c.label+'」与「'+b.c.label+'」没有共界，划不过去。');
      const cut=s=>carve.cede(a.polys,b.polys,{line:row.line,side:edit.side&&SIDES[edit.side],share:s,seed:grain(a.c,a.polys)+'→'+b.c.id,node});
      const room=Math.sqrt(survey.area(a.polys))*.07,fits=g=>g&&survey.inside(g.left,a.seat)&&clear(g.taken,a.seat,room);
      let got=null,any=null;
      for(const s of edit.share!==undefined?[edit.share]:[.3,.2,.12,.07]) {const g=cut(s);any=any||g;if(fits(g)) {got=g;break;}}
      if(!got&&!any) throw Error('照这样割，下来的一片挨不着「'+b.c.label+'」：换一面、换个大小再划。');
      if(!got) {
        const less=[.5,.4,.3,.2,.1,.05].find(s=>s<(edit.share??.07)&&fits(cut(s)));
        throw Error('划走这么多就割到「'+a.c.label+'」的治所了'+(less?'，最多划得出'+part(less)+'上下':'')+'。整处都要给，用并入。');
      }
      const to=survey.heart(got.taken),wind=edit.side||survey.wind(to[0]-a.seat[0],to[1]-a.seat[1]);
      const cells=[[a,got.left],[b,got.to]],made=new Map(),pieces=divide(a.slot.node,got.share);
      const weigh=(o,p)=>{const x=souls(o),y=souls(p);return x+y>0?y/(x+y):.5;};
      for(const mi of all) for(const [x,polys] of cells) {
        const cell=checkCell(mi,x.c.id),r=cell.r;
        if(!made.has(r)) {
          const give=divide(checkCell(mi,a.c.id).r,got.share),next=x===a?give.kept:join(copy(r),give.gone,weigh(b.slot.node,pieces.gone));
          made.set(r,Object.assign(next,drawn(r,polys),seats(r,polys,null,frame)));
        }
        tx.write([mi.field,'regions',cell.i],made.get(r));
      }
      mend(tx,all,[a.polys,b.polys],[got.left,got.to],[a.c.id,b.c.id],node);

      // 甲的邻州：挨上了乙的添一对，挨不着甲了的撤一对
      const [left,grown]=touching(tx,idx.field,[a.c.id,b.c.id],[...arr(a.c.r.neighbors),...arr(b.c.r.neighbors)]),spans=new Map(),moves=[],adds=[],mates=new Set(arr(b.c.r.neighbors));
      for(const m of arr(a.c.r.neighbors)) {
        if(m===b.c.id) {spans.set(routeKey(a.c.id,m),left.get(m)||0);continue;}
        const had=before.get(m)?.line.length>0,off=had&&!left.has(m);
        if(left.has(m)) spans.set(routeKey(a.c.id,m),left.get(m));
        if(grown.has(m)&&(!mates.has(m)||off)) {(off?moves:adds).push(off?[a.c.id,m,b.c.id]:[b.c.id,m]);}
        if(grown.has(m)) spans.set(routeKey(b.c.id,m),grown.get(m));
      }
      for(const mi of all) relink(tx,mi,{both:[a.c.id,b.c.id],moves,adds,drops:[],spans,frame});

      const w=weigh(b.slot.node,pieces.gone);
      tx.write(a.slot.path,pieces.kept);
      shift(tx,pieces.gone,a.slot,b.slot);
      tx.write(b.slot.path,join(deep(at(tx.root,b.slot.path)),pieces.gone,w));
      const by=[];
      roam(tx.root,path=>path.length===2&&all.some(mi=>mi.field===path[0])||path[0]==='adminHierarchy',(v,path)=>{if(obj(v.byRegion)&&(obj(v.byRegion[a.c.id])||obj(v.byRegion[b.c.id]))) by.push(path.concat('byRegion'));});
      for(const path of by) {
        const t=at(tx.root,path),mine=obj(t[a.c.id])&&halve(t[a.c.id],got.share),flow=mine?mine.gone:pieces.gone.populationDetail;   // 总表可能只列本朝的州县
        if(mine) tx.write(path.concat(a.c.id),mine.kept);
        if(obj(t[b.c.id])) tx.write(path.concat(b.c.id),swell(t[b.c.id],flow));
      }
      layers(tx,all,got.taken,{id:a.c.id,admin:a.admin,names:called(a.c,a.slot.node),slice:a.c.slice.label},{id:b.c.id,admin:b.admin,label:b.c.label,slice:b.c.slice.label});
      tx.resultId=a.c.id;
      tx.piece={polys:got.taken,side:wind,share:got.share,people:souls(pieces.gone)};
      const whose='「'+b.c.label+'」'+(a.c.owner!==b.c.owner?'（'+b.c.realm.label+'）':'');
      tx.brief=wind+'面'+part(got.share)+'归'+whose;
      return a.c.label+' · '+wind+'面'+part(got.share)+'划归'+whose;
    }

    // ---------- 并入 ----------
    // 甲并进乙：地合成一片，数目相加，凡记着甲的都改记乙，甲的名字留作乙的别称
    function merge(sc,all,edit,tx) {
      const idx=all[0],j=jurisdictions(sc,idx),a=place(all,j,edit.id),b=place(all,j,edit.into);
      if(a.c===b.c) throw Error('并进哪一处？请另指一处相邻的州县。');
      if(a.c.owner!==b.c.owner) throw Error('「'+a.c.label+'」属'+a.c.realm.label+'，「'+b.c.label+'」属'+b.c.realm.label+'：先改归一方，再并。');
      if(!arr(a.c.r.neighbors).includes(b.c.id)) throw Error('「'+a.c.label+'」与「'+b.c.label+'」不相邻，并不到一处。');
      const frame=survey.frame(idx.map),node=survey.grid(idx.map),polys=carve.weld([b.polys,a.polys],node),nodeA=a.slot.node,nodeB=b.slot.node;
      const w=souls(nodeA)+souls(nodeB)>0?souls(nodeA)/(souls(nodeA)+souls(nodeB)):.5,parent=a.slot.parent,made=new Map(),notes=[];
      const lone=parent&&parent.children.length===1,empty=a.c.slice.circuit?.members.length===1;
      if(lone||empty) vacant(sc,all,a,lone,empty);
      for(const mi of all) {
        const from=checkCell(mi,a.c.id).r,cell=checkCell(mi,b.c.id),r=cell.r;
        if(!made.has(r)) {
          const next=Object.assign(join(copy(r),from,w),drawn(r,polys),seats(r,polys,null,frame));
          next.aliases=[...new Set([...arr(r.aliases),a.c.label,...arr(from.aliases)])].filter(x=>x!==b.c.label);
          garrison(next,num(from.troops)?from.troops:0,posted(from.data));
          made.set(r,next);
        }
        tx.write([mi.field,'regions',cell.i],made.get(r));
      }
      mend(tx,all,[a.polys,b.polys],[polys],[a.c.id,b.c.id],node);
      const moves=arr(a.c.r.neighbors).filter(m=>m!==b.c.id).map(m=>[a.c.id,m,b.c.id]);
      for(const mi of all) relink(tx,mi,{both:[a.c.id,b.c.id],moves,adds:[],drops:[[a.c.id,b.c.id]],spans:new Map(),frame});

      // 行政区划：总数先搬，乙再加，最后撤去甲那一条
      shift(tx,nodeA,a.slot,b.slot);
      const grown=join(deep(at(tx.root,b.slot.path)),nodeA,w);
      garrison(grown,posted(nodeA)??0);
      if(nodeA.capital===true&&grown.capital===false&&parent===b.slot.parent) grown.capital=true;
      // 乙没记官长的，甲的官长接着管；两边都有的，说一声谁空了出来
      if(text(nodeA.governor)&&!text(grown.governor)) for(const k of ['governor','governorId','governorOffice']) {if(nodeA[k]!==undefined) grown[k]=nodeA[k];}
      else if(text(nodeA.governor)) notes.push('原来的官长'+text(nodeA.governor)+'须另作安排');
      tx.write(b.slot.path,grown);
      const seatless=parent&&text(parent.node.capitalChildId)===a.admin;
      if(seatless&&parent!==b.slot.parent&&!lone) {
        const next=parent.children.filter(s=>s!==a.slot).reduce((x,y)=>souls(y.node)>souls(x.node)?y:x);
        tx.write(parent.path.concat('capitalChildId'),text(next.node.id));notes.push('「'+text(parent.node.name)+'」治所移到「'+text(next.node.name)+'」');
      }
      dissolve(tx,all,a,b,seatless&&parent!==b.slot.parent?parent.path:null,empty);
      // 撤：先撤名册，再撤地块与区划里的那一条
      for(const mi of all) {
        const map=tx.root[mi.field];
        tx.write([mi.field,'regions'],map.regions.filter(r=>rid(r)!==a.c.id));
        if(empty) for(const [k,same] of [['circuitRegistry',r=>text(r?.key||r?.id)===a.c.slice.id],['provinceMigration',r=>text(r?.adminId)===text(parent?.node.id)]])
          if(arr(map[k]).some(same)) tx.write([mi.field,k],map[k].filter(r=>!same(r)));
      }
      const base=a.slot.path.slice(0,-1);
      tx.write(base,at(tx.root,base).filter(n=>text(n?.id)!==a.admin));
      if(parent) {
        const p=at(tx.root,parent.path);
        if(Array.isArray(p.prefectures)&&p.prefectures.some(n=>text(n?.id)===a.admin)) tx.write(parent.path.concat('prefectures'),p.prefectures.filter(n=>text(n?.id)!==a.admin));
        if(lone) {const up=parent.path.slice(0,-1);tx.write(up,at(tx.root,up).filter(n=>text(n?.id)!==text(parent.node.id)));}
      }
      if(lone||empty) notes.push('撤去空了的「'+a.c.slice.label+'」');
      tx.piece={polys:a.polys,share:1,people:souls(nodeA),sum:souls(nodeA)+souls(nodeB),notes};
      tx.resultId=b.c.id;
      tx.brief='「'+b.c.label+'」'+notes.map(n=>' · '+n).join('');
      return a.c.label+' 并入'+tx.brief;
    }
    const bookOf=(root,admin)=>arr(root.publicTreasuryConfig?.accounts).find(q=>q?.source?.kind==='region'&&text(q.source.id)===admin);
    // 省道的合计库只合着这一处的：省道撤了，它也跟着销
    const spent=(root,a)=>arr(root.publicTreasuryConfig?.accounts).find(q=>q?.kind==='pool'&&q.id==='pool:'+a.c.slice.id&&arr(q.members).every(m=>m===bookOf(root,a.admin)?.id));
    // 一道只剩这一处，并走就空了：别处还记着这一道的不撤，说清是谁
    function vacant(sc,all,a,lone,empty) {
      const parent=a.slot.parent,ids=new Set([lone&&text(parent.node.id),empty&&a.c.slice.id,empty&&'pool:'+a.c.slice.id].filter(Boolean)),who=[];
      if(a.slot.parent===null) return;
      const fields=all.map(mi=>mi.field),near=[],pool=empty&&spent(sc,a);
      roam(sc,path=>who.length>2||pool&&path[1]==='accounts'&&path.length===3&&at(sc,path)===pool||path.length===2&&fields.includes(path[0])&&['regions','circuitRegistry','provinceMigration','factions'].includes(path[1])||within(path,parent.path),(v,path)=>{
        if(Object.values(v).some(x=>typeof x==='string'&&ids.has(x)||Array.isArray(x)&&x.some(y=>typeof y==='string'&&ids.has(y)))) {
          near.length=0;for(let i=path.length;i>0;i--) {const o=at(sc,path.slice(0,i));if(obj(o)&&text(o.name)) {near.push(text(o.name));break;}}
          who.push(near[0]||path.join('.'));
        }
      });
      if(who.length) throw Error('「'+a.c.slice.label+'」只剩「'+a.c.label+'」一处，并走就空了，而'+[...new Set(who)].slice(0,3).map(x=>'「'+x+'」').join('、')+'还记在它名下。先划一州给它，或先改了那几条。');
    }
    function dissolve(tx,all,a,b,skipSeat,empty) {
      const root=tx.root,fields=all.map(mi=>mi.field),edits=[],swap=new Map([[a.c.id,b.c.id],[a.admin,b.admin]]),plain=new Set(),names=called(a.c,a.slot.node);
      const accounts=arr(root.publicTreasuryConfig?.accounts),from=bookOf(root,a.admin),to=bookOf(root,b.admin),pool=empty&&spent(root,a);
      if(from&&to) {swap.set(from.id,to.id);plain.add(from.id);}
      const lists=(k,x)=>{   // 省道、上级的辖地单子里甲直接去掉；别的单子改记乙，不重复
        if(k==='memberRegionIds'||k==='mappedRegions') return x.filter(y=>y!==a.c.id);
        return [...new Set(x.map(y=>typeof y!=='string'?y:swap.has(y)?swap.get(y):k.startsWith('territor')&&y===a.c.label&&!a.c.sameName?x.includes(b.c.id)&&b.c.id!==b.c.label?b.c.id:b.c.label:y))];
      };
      const pays=(k,x)=>COSTS.includes(k)&&Array.isArray(x)&&x.some(row=>text(row?.regionId)===a.c.id);
      roam(root,path=>path.length===2&&fields.includes(path[0])&&['regions','roads','edges','factions'].includes(path[1])||within(path,a.slot.path)||within(path,['publicTreasuryConfig','accounts'])||pays(path.at(-1),at(root,path)),(v,path)=>{
        let hit=false;
        for(const k of Object.keys(v)) {
          const x=v[k];
          if(pays(k,x)) {edits.push([path.concat(k),fold(x)]);continue;}
          if(typeof x==='string') {
            if(!swap.has(x)||!plain.has(x)&&!REFS.has(k)||k==='capitalChildId'&&skipSeat&&within(path,skipSeat)) continue;
            edits.push([path.concat(k),swap.get(x)]);hit=true;
          } else if(Array.isArray(x)) {
            if(LISTS.has(k)&&x.some(y=>typeof y==='string'&&(swap.has(y)||k.startsWith('territor')&&y===a.c.label&&!a.c.sameName))) edits.push([path.concat(k),lists(k,x)]);
          } else if(obj(x)&&own(x,a.c.id)) {
            const {[a.c.id]:mine,...next}=x,yours=next[b.c.id];
            if(k==='byRegion'&&obj(mine)&&obj(yours)) next[b.c.id]=swell(yours,mine);
            else if(yours===undefined) next[b.c.id]=mine;
            if(k==='byRegion'||k==='regionOverrides') edits.push([path.concat(k),next]);
          } else if(k==='byRegion'&&obj(x)&&obj(x[b.c.id])) edits.push([path.concat(k,b.c.id),swell(x[b.c.id],a.slot.node.populationDetail)]);
        }
        if(hit) for(const k of CALLED) if(names.has(v[k])&&!edits.some(([p])=>p.at(-1)===k&&p.length===path.length+1&&within(p.slice(0,-1),path))) edits.push([path.concat(k),v[k]===a.c.label?b.c.label:text(b.slot.node.name)]);
      });
      // 按月开支：两处同一项的合成一条，只有甲有的改记乙
      function fold(rows) {
        const out=rows.slice(),same=(x,y)=>JSON.stringify(x)===JSON.stringify(y);
        for(const row of rows) {
          if(text(row?.regionId)!==a.c.id) continue;
          const i=out.indexOf(row),id=text(row.id),names=[id.replace(a.c.id,()=>b.c.id),id.replace('·'+a.c.id,'')];
          const t=out.findIndex(q=>q!==row&&text(q?.regionId)===b.c.id&&names.includes(text(q.id))),twin=out[t];
          if(twin&&num(row.count)&&num(twin.count)&&same(row.monthlyPay,twin.monthlyPay)&&row.funding===twin.funding) out[t]={...twin,count:twin.count+row.count};
          else if(twin&&obj(row.monthly)&&obj(twin.monthly)&&row.funding===twin.funding) out[t]={...twin,monthly:Object.fromEntries([...new Set([...Object.keys(twin.monthly),...Object.keys(row.monthly)])].map(q=>[q,num(row.monthly[q])?fix((num(twin.monthly[q])?twin.monthly[q]:0)+row.monthly[q]):twin.monthly[q]]))};
          else {out[i]={...row,regionId:b.c.id};continue;}
          out.splice(i,1);
        }
        return out;
      }
      if(from||pool) edits.push([['publicTreasuryConfig','accounts'],accounts.filter(q=>q!==from&&q!==pool).map(q=>from&&Array.isArray(q?.members)&&q.members.includes(from.id)?{...q,members:[...new Set(q.members.filter(x=>x!==from.id).concat(q.members.includes(to?.id)||!to||a.c.slice.id!==b.c.slice.id?[]:[to.id]))]}:q)]);
      for(const [path,v] of edits) tx.write(path,v);
      // 甲自己那一条地名（记着它行政编号的）撤去；城邑、旧地名还在，只是归乙管
      for(const mi of all) {
        const rows=arr(tx.root[mi.field].localityLayer),next=rows.filter((_,i)=>text(arr(mi.map.localityLayer)[i]?.localityId)!==a.admin||!a.admin);
        if(next.length!==rows.length) tx.write([mi.field,'localityLayer'],next);
      }
    }
    // 这一处的地界动不动得：动不得的，说为什么（只看当下这一幅，两幅地图画得一不一样，真动的时候再核）
    function why(idx,j,id) {try {place([idx],j,id);return '';} catch(error) {return String(error?.message||error);}}
    return Object.freeze({split,annex,merge,newId,why,part});
  };
});
