/* 著卷 · 舆图画幅。图形只读，写回一律经 ScrollAtlasModel。
 * 同一画幅按归属与省道消去内部共边；通过紧凑索引把 30 万线段留在浏览器内存预算内。 */
(function (global) {
  'use strict';
  const TM=global.TM=global.TM||{},S=TM.ScrollAtlasShape;
  const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
  const sq=(a,b)=>(a[0]-b[0])**2+(a[1]-b[1])**2;
  const mid=b=>[(b[0]+b[2])/2,(b[1]+b[3])/2];
  const inside=(b,x,y)=>x>=b[0]&&x<=b[2]&&y>=b[1]&&y<=b[3];
  const unite=(a,b)=>[Math.min(a[0],b[0]),Math.min(a[1],b[1]),Math.max(a[2],b[2]),Math.max(a[3],b[3])];
  const blank=()=>[Infinity,Infinity,-Infinity,-Infinity];
  const anchor=p=>Array.isArray(p)?p:[p?.x,p?.y];
  const keyHash=s=>Array.from(String(s)).reduce((v,c)=>Math.imul(v^c.charCodeAt(0),16777619),2166136261)>>>0;
  // Ink values, not faction paint. The same colours are used by the key, not written to the scenario.
  const physical=Object.freeze({
    平原:['#e5cca1','field'],草原:['#d7c6a8','grass'],山地:['#a69786','peak'],丘陵:['#c5ae8e','hill'],
    山林:['#a59983','pine'],林地:['#bdab90','pine'],高原:['#b39985','peak'],荒漠:['#dfbc86','sand'],
    沙漠:['#dfbc86','sand'],边塞:['#d2b291','peak'],沿海:['#c0babe','wave'],河谷:['#bbadae','wave'],
    水乡:['#bcb6be','wave'],绿洲:['#c8b39c','grass'],盆地:['#d1ad8b','hill'],寒地:['#bcb1ad','peak'],
    湿地:['#b5a6ad','wave'],岛屿:['#c5acaa','wave'],水域:['#a9a7b1','wave']
  });
  // Use official game ink assignment on the same registered topology. For
  // editor-only drawings, keep the same tier convention without inventing a
  // geographic reference. The source colours/ownership IDs are never edited.
  const chartTones=['#d6b25e','#c46f58','#5f88a8','#71a07f','#a690b6','#b27c50','#66728c','#a9a255','#a8566b','#4f8b8c','#c6a27e','#93695f','#9cb47a','#7568a0','#d99a6c','#7f9a86'];
  const darkInk='#3b3025',softPaper=[239,220,178],SEAT='400 18px "TM-WenKai",KaiTi,"Noto Serif CJK SC",serif';
  const ownershipKey=(color,key=color)=>{
    const value=typeof color==='string'&&/^#(?:[0-9a-f]{6}|[0-9a-f]{3})$/i.test(color)?(color.length===4?'#'+color.slice(1).split('').map(c=>c+c).join(''):color):null;
    return value?mix(value,softPaper,.22):chartTones[keyHash(key)%chartTones.length];
  };
  function paintOf(index,topology,items,byIndex,memo) {
    if(!TM.ScrollAtlasInk||items.length>12000||index.realms.size>128) return null;
    const realms=[...index.realms.values()],no=new Map(realms.map((realm,i)=>[realm.key,i]));
    const slot=new Map(items.map(({cell},i)=>[cell.i,i])),seen=new Set(),pairs=[];
    const realmList=realms.map(({key,label,color})=>({id:key,name:label,color,area:0}));
    const regions=[],realmByRegion=new Int16Array(items.length);
    for(let i=0;i<items.length;i++){
      const it=items[i],c=it.cell,j=no.get(c.owner);
      realmList[j].area+=it.area;realmByRegion[i]=c.owner==='unowned'?-1:j;
      regions.push({circuit:c.slice.id||c.id,name:c.label});
    }
    if(topology)for(let k=0;k<topology.count;k++){
      const a=slot.get(topology.lhs[k]),b=slot.get(topology.rhs[k]);
      if(a==null||b==null||a===b)continue;
      const left=byIndex.get(topology.lhs[k]).cell,right=byIndex.get(topology.rhs[k]).cell;
      if(left.owner===right.owner&&left.slice===right.slice)continue;
      const lo=Math.min(a,b),hi=Math.max(a,b),key=lo*16384+hi;
      if(!seen.has(key)){seen.add(key);pairs.push([lo,hi]);}
    }
    const lead=index.realms.get(index.lead)?.label;
    TM.ScrollAtlasInk.settle(memo,realmList,index.lead);
    const paint=TM.ScrollAtlasInk.politicsOf({regions,realmList,realmByRegion,pairs,memo,primary:lead?{test:n=>n===lead}:undefined});
    return {realms:new Map(realms.map(({key},i)=>[key,key==='unowned'?'#a99e83':paint.realmColors[i]])),
      circuits:new Map(items.map(({cell},i)=>[cell.slice.key,paint.circuits[paint.circuitOf[i]]?.color]))};
  }
  // Sparse engraved terrain signs. They follow the scenario's own terrain;
  // no invented rivers or historical road courses.
  const relief={
    peak:'M-23 8Q-16 7 -14 1L-10 -5L-8 -4L-5 0M-11 8L-6 3L-2 -7L2 -11L5 -9L9 -1L13 3L16 -2L19 4L23 7M-15 6L-10 -1M-9 8L-2 5L2 -7M0 6L3 1L4 -4M7 6L5 2M11 7L9 3M-21 10L-5 9M5 9H18',
    hill:'M-24 6 Q-13 0 -10 -4 Q-5 -8 -1 -3 L7 2 M-6 7 Q3 2 7 -2 Q11 -5 14 0 L22 5 M-11 5 Q-7 2 -6 0 M3 7 L11 3 M-16 9 L-6 9',
    pine:'M0 9L-2 -9M-6 -5Q-4 -9 -2 -10Q1 -7 5 -6L-3 -5M-9 0Q-4 -3 -1 -4Q2 -1 7 0H-7M-6 5L0 2L6 5H-6M-12 9L-13 -3M-18 0L-13 -5L-9 -1L-18 0M-20 5L-12 1L-7 5H-20M11 9L14 -6M8 -2L14 -7L18 -3L8 -2M6 4L13 -1L20 4H6M-20 10L5 9M7 10H16',
    grass:'M-17 7 Q-14 4 -17 0 M-16 7 L-10 1 M-16 7 L-21 3 M-5 0 L-8 -4 M-5 0 L-5 -7 M-5 0 L0 -5 M6 8 L2 2 M6 8 Q7 3 6 0 M6 8 L12 2 M15 -1 L12 -5 M15 -1 L18 -6',
    wave:'M-22 0 Q-17 -4 -12 0 T-2 0 T8 0 T18 0 M-11 6 Q-6 2 -1 6 T9 6 T19 6 M-16 -6 Q-11 -10 -6 -6 T4 -6',
    sand:'M-21 5 Q-9 4 -2 -3 Q2 -8 8 -4 Q16 3 24 4 M1 1 Q3 -2 5 -4 M-14 9 Q-6 9 5 5 Q12 2 18 7 M-19 -1 L-17 -1 M-13 -5 L-10 -5',
    field:'M-20 3 L-10 -4 H16 L5 3 Z M-10 3 L0 -4 M-1 3 L9 -4 M-15 0 H10 M-9 7 H8'
  };
  const symbols=new Map(),paperTone=[245,231,207];
  function mix(hex,other,k) {
    const h=hex.length===4?Array.from(hex.slice(1)).map(x=>x+x).join(''):hex.slice(1),n=parseInt(h,16);
    return 'rgb('+[16,8,0].map((v,i)=>Math.round(((n>>v)&255)*(1-k)+other[i]*k)).join(',')+')';
  }
  function outline(polys) {
    const p=new Path2D();
    for(const poly of polys) for(const ring of poly) {
      if(!Array.isArray(ring)||ring.length<3) continue;
      if(!ring.every(S.valid)) continue;
      p.moveTo(ring[0][0],ring[0][1]);
      for(let i=1;i<ring.length;i++) p.lineTo(ring[i][0],ring[i][1]);
      p.closePath();
    }
    return p;
  }
  // Exact registered water features only. No coordinate fitting, synthetic river routes or inference from terrain.
  const waterCache=new WeakMap();
  function mapWater(map) {
    if(waterCache.has(map))return waterCache.get(map);
    const seas=[],rivers=[];
    if(Array.isArray(map.oceans)) for(const row of map.oceans.slice(0,64)){
      const polygons=S.polygons(row),box=S.bbox(polygons);
      if(!box.every(Number.isFinite)||!polygons.length)continue;
      const p=outline(polygons),home=anchor(row.center);
      seas.push({p,box,name:typeof row.name==='string'?row.name.slice(0,36):'',center:S.valid(home)&&inside(box,...home)?home:mid(box)});
    }
    if(Array.isArray(map.rivers))for(const row of map.rivers.slice(0,96)){
      if(!Array.isArray(row?.points)||row.points.length<2||row.points.length>8000)continue;
      const pts=row.points.map(anchor);if(!pts.every(S.valid))continue;
      const path=new Path2D(),box=blank(),lens=[];let length=0;
      for(let j=0;j<pts.length;j++){
        const [x,y]=pts[j];box[0]=Math.min(box[0],x);box[1]=Math.min(box[1],y);box[2]=Math.max(box[2],x);box[3]=Math.max(box[3],y);
        if(j){path.lineTo(x,y);length+=Math.hypot(x-pts[j-1][0],y-pts[j-1][1]);}else path.moveTo(x,y);
        lens.push(length);
      }
      const home=pts[lens.findIndex(l=>l>=length*.53)]||pts[0];
      rivers.push({path,box,center:home,length,name:typeof row.name==='string'?row.name.slice(0,40):''});
    }
    rivers.sort((a,b)=>b.length-a.length);
    const next={seas,rivers};waterCache.set(map,next);return next;
  }
  // Original brushed hill profile, layered in two concentrations, never interpreted as elevation.
  const ridgeWash='M-27 8 Q-20 5 -16 -3 Q-14 -9 -11 -7 Q-8 -4 -5 0 Q-2 -2 0 -8 Q2 -15 6 -13 Q9 -12 12 -6 Q17 0 24 3 L29 7 Q11 10 -3 9 Q-16 10 -27 8Z';
  const ridgeLine='M-27 8 Q-19 6 -15 -4 Q-13 -10 -9 -6 Q-5 0 -3 1 Q0 -4 3 -12 Q5 -16 8 -12 Q12 -6 14 -4 Q19 1 26 6 M-23 9 Q-17 8 -13 0 M-15 9 Q-12 5 -10 2 M-8 9 Q-3 7 0 2 L4 -7 M1 9 Q5 6 7 -2 M8 9 Q11 5 10 0 M14 8 L13 4 M21 9 L17 6';
  // Compact edge table. The 1e-4 comparison is a drawing key, not an edit: neither
  // geometry nor the original path is snapped. Verify full endpoints after hashing.
  function mesh(shapes) {
    let n=0;
    for(const it of shapes) for(const poly of it.polys) for(const ring of poly) n+=ring.length;
    if(!n||n>1200000) return null;
    const slots=new Uint32Array(2**Math.ceil(Math.log2(n*1.6+4))),mask=slots.length-1;
    const xy=new Int32Array(n*4),lhs=new Int32Array(n),rhs=new Int32Array(n);
    const edges=new Int32Array(n),crumbs=new Uint8Array(n);
    let count=0,edge=0;rhs.fill(-1);
    for(const it of shapes) for(const poly of it.polys) for(const ring of poly) {
      if(!Array.isArray(ring)||!ring.every(S.valid)) continue;
      // 官方图上的州县里嵌着不少碎孔、碎块：记下是哪一边的碎屑（1 左、2 右），圈出来看时不描（ringOf）
      const m=S.size(ring),crumb=(it.polys.length>1||poly.length>1)&&Math.abs(S.area(ring))<.02*it.main;
      for(let j=0;j<m;j++) {
        const a=ring[j],b=ring[(j+1)%m],ref=edge++;
        let x=Math.round(a[0]*10000),y=Math.round(a[1]*10000),u=Math.round(b[0]*10000),v=Math.round(b[1]*10000);
        if(x===u&&y===v) continue;
        if(x>u||(x===u&&y>v)) {[x,u]=[u,x];[y,v]=[v,y];}
        let h=(Math.imul(x,73856093)^Math.imul(y,19349663)^Math.imul(u,83492791)^Math.imul(v,123456791))&mask;
        for(;;h=(h+1)&mask) {
          const k=slots[h]-1;
          if(k<0) {
            const off=count*4;
            xy[off]=x;xy[off+1]=y;xy[off+2]=u;xy[off+3]=v;
            lhs[count]=it.cell.i;if(crumb)crumbs[count]=1;slots[h]=++count;edges[ref]=count;break;
          }
          const off=k*4;
          if(x===xy[off]&&y===xy[off+1]&&u===xy[off+2]&&v===xy[off+3]) {rhs[k]=it.cell.i;if(crumb)crumbs[k]=2;edges[ref]=-k-1;break;}
        }
      }
    }
    return {xy,lhs,rhs,count,edges,crumbs};
  }
  const edgePaths=()=>({coast:new Path2D(),realm:new Path2D(),circuit:new Path2D()});
  const edgeKinds=['','coast','realm','circuit'];
  function appendEdge(p,xy,i){
    const j=i*4;p.moveTo(xy[j]/10000,xy[j+1]/10000);p.lineTo(xy[j+2]/10000,xy[j+3]/10000);
  }
  function borders(topology,byIndex) {
    const paths=edgePaths();
    if(!topology)return paths;
    const {xy,lhs,rhs,count}=topology,kind=new Uint8Array(count),next=new Uint32Array(count),head=new Map();
    for(let i=0;i<count;i++) {
      const a=byIndex.get(lhs[i])?.cell,b=byIndex.get(rhs[i])?.cell;
      const k=!b?1:a.owner!==b.owner?2:a.slice.id!==b.slice.id?3:0;
      if(!k)continue;
      appendEdge(paths[edgeKinds[k]],xy,i);
      kind[i]=k;
      next[i]=head.get(lhs[i])||0;head.set(lhs[i],i+1);
    }
    paths.local={xy,kind,next,head,key:'',paths:null};
    return paths;
  }
  // 圈出几处：groups 记第几处属哪一批（同一种改法是一批）。同批相邻的只描外缘，里头的共边不描；两批相邻的，共边照描。
  // 圈内的碎孔、边上的碎块不描，免得像溅了墨；嵌在别处里的一小块自己被圈着的，照描
  function ringOf(topology,byIndex,groups){
    const p=new Path2D();
    if(!topology){for(const i of groups.keys()){const it=byIndex.get(i);if(it)p.addPath(it.path);}return p;}
    const {xy,lhs,rhs,count,crumbs}=topology;
    for(let i=0;i<count;i++){
      const a=groups.get(lhs[i]),b=groups.get(rhs[i]);
      if(a!==b&&!(crumbs[i]===1&&b===undefined)&&!(crumbs[i]===2&&a===undefined))appendEdge(p,xy,i);
    }
    return p;
  }
  function visibleBorders(lines,items,extent,scale){
    const table=lines.local;
    if(!table||items.length<64)return lines;
    // An exact stroke is wider than its geometric bounds. Include the widest
    // halo plus the 1e-4 mesh comparison margin, even at a clipped viewport edge.
    const p=5/scale+.0001,b=[extent[0]-p,extent[1]-p,extent[2]+p,extent[3]+p];
    const near=items.filter(({box})=>!(box[0]>b[2]||box[2]<b[0]||box[1]>b[3]||box[3]<b[1]));
    if(near.length*2>=items.length)return lines;
    const key=near.map(it=>it.cell.i).join(',');
    if(table.paths&&table.key===key)return table.paths;
    const paths=edgePaths(),{head,next,kind,xy}=table;
    for(const it of near)for(let slot=head.get(it.cell.i)||0;slot;slot=next[slot-1]){
      const i=slot-1;appendEdge(paths[edgeKinds[kind[i]]],xy,i);
    }
    table.key=key;table.paths=paths;return paths;
  }
  // 只精简小比例尺绘制。共用边以同一条折线计算，两端与岔口保留。
  // 选地、界点、比较、写回均继续读精确原图；缩放后最多偏离 0.4 个物理像素。
  // 仅保留一份缩略指令，无整幅位图或 DOM。换卷后弱键允许主动回收旧图。
  // 分两步：留哪几个点只看地界（thin，地界没动就不重算）；哪一截描作国界、省界看归属，归属一改只重描这一步。
  let overviewCache=new WeakMap(),thinCache=new WeakMap();
  function overview(mesh,lines,items,byIndex,pixelScale){
    if(!mesh||mesh.count<12000||!(pixelScale>0)||pixelScale>4)return null;
    const tolerance=2**Math.floor(Math.log2(.4/pixelScale));
    const cached=overviewCache.get(lines);
    if(cached?.tolerance===tolerance)return cached;
    let rough=thinCache.get(mesh);
    if(rough?.tolerance!==tolerance){rough=thin(mesh,items,tolerance);thinCache=new WeakMap();thinCache.set(mesh,rough);}
    const {edges,rhs}=mesh,strokes={coast:new Path2D(),realm:new Path2D(),circuit:new Path2D()};
    for(const {i,ring,start,stops} of rough.rings){
      const c=byIndex.get(i).cell,n=S.size(ring);
      let pen=null;
      for(let j=1;j<stops.length;j++){
        const slot=edges[start+stops[j-1]%n];
        let next=null;
        if(slot>0){
          const other=byIndex.get(rhs[slot-1])?.cell;
          next=!other?strokes.coast:other.owner!==c.owner?strokes.realm:other.slice.id!==c.slice.id?strokes.circuit:null;
        }
        if(next){
          const begin=ring[stops[j-1]%n],end=ring[stops[j]%n];
          if(pen!==next)next.moveTo(begin[0],begin[1]);
          next.lineTo(end[0],end[1]);
        }
        pen=next;
      }
    }
    const result={tolerance,paths:rough.paths,lines:strokes,retained:rough.retained,total:rough.total};
    overviewCache=new WeakMap();overviewCache.set(lines,result);
    return result;
  }
  function thin(mesh,items,tolerance){
    const {edges,lhs,rhs}=mesh,paths=new Map(),rings=[],limit=tolerance*tolerance;
    let offset=0,retained=0,total=0;
    // Split each ring at every change of incident neighbour. On a shared section
    // choose the same traversal for both counties even when their winding differs.
    function simplify(ring,n,keep,begin,end){
      let first=ring[begin%n],last=ring[end%n];
      if(first[0]>last[0]||first[0]===last[0]&&first[1]>last[1])[begin,end]=[end,begin];
      const step=end<begin?-1:1;
      function visit(a,b,depth){
        keep[a%n]=keep[b%n]=1;
        if(Math.abs(b-a)<2)return;
        if(depth>15){for(let j=a+step;j!==b;j+=step)keep[j%n]=1;return;}
        const start=ring[a%n],finish=ring[b%n],x=start[0],y=start[1],dx=finish[0]-x,dy=finish[1]-y,len=dx*dx+dy*dy;
        let far=-1,best=limit;
        for(let j=a+step;j!==b;j+=step){
          const p=ring[j%n],u=p[0]-x,v=p[1]-y,k=len?clamp((u*dx+v*dy)/len,0,1):0;
          const d=(u-k*dx)**2+(v-k*dy)**2;
          if(d>best){best=d;far=j;}
        }
        if(far>=0){visit(a,far,depth+1);visit(far,b,depth+1);}
      }
      visit(begin,end,0);
    }
    for(const it of items){
      const path=new Path2D(),c=it.cell;paths.set(c.i,path);
      for(const poly of it.polys)for(const ring of poly){
        if(!Array.isArray(ring)||!ring.every(S.valid))continue;
        const n=S.size(ring),start=offset;offset+=n;
        if(n<3)continue;
        const keep=new Uint8Array(n);
        const side=k=>{
          const slot=edges[start+k%n];
          return slot>0?rhs[slot-1]:slot<0?lhs[-slot-1]:-2;
        };
        const cuts=[];
        for(let i=0;i<n;i++)if(side(i)!==side(i+n-1))cuts.push(i);
        if(!cuts.length){
          let a=0;
          for(let i=1;i<n;i++)if(ring[i][0]<ring[a][0]||ring[i][0]===ring[a][0]&&ring[i][1]<ring[a][1])a=i;
          cuts.push(a);
        }
        const anchor=cuts[0];cuts.push(anchor+n);
        if(n>6)for(let i=1;i<cuts.length;i++)simplify(ring,n,keep,cuts[i-1],cuts[i]);
        let visible=0;
        for(let i=0;i<n;i++)visible+=keep[i];
        if(visible<3){keep.fill(1);visible=n;} // 分辨率再低，也不抹掉小岛、内环。
        retained+=visible;total+=n;
        const stops=[anchor];
        for(let i=anchor+1;i<=anchor+n;i++)if(keep[i%n])stops.push(i);
        stops.forEach((i,j)=>{const p=ring[i%n];if(j)path.lineTo(p[0],p[1]);else path.moveTo(p[0],p[1]);});
        path.closePath();
        rings.push({i:c.i,ring,start,stops});
      }
    }
    return {tolerance,paths,rings,retained,total};
  }
  // Reopening the same project can reuse its vector drawing instructions.
  // The weak keys never pin a closed document. Keep only the last edge table so
  // undo history cannot retain a full mesh for every revision. No canvas/DOM cached.
  const cache=new WeakMap();
  let lastMesh=new WeakMap();
  function create(canvas,api) {
    const g=canvas.getContext('2d',{alpha:true}),coords=new Map();
    const activeTouches=new Map(),titles=TM.ScrollAtlasTitles?.create(canvas,schedule);
    let index,network=null,water=null,scene={},items=[],byIndex=new Map(),topology,lines,oldGeometry=[],oldSlots=[],frame=0,flight=0,lastHit=-1;
    let width=0,height=0,dpr=1,scale=1,base=1,scopeFit=1,scopeTier=0,loose=true,tx=0,ty=0,auto=true,gesture=null,hover=null,firstFit=true;
    let veil=0,framed=null,breath=0,plate=null; // 图右被签盖着几个像素；镜头眼下框着哪几块（没指名的照选区），四边留多宽；底图在图上的四至
    let chosen=null,target=null,nodes=[],visibleNodes=[],drag=false,disposed=false,focusCells=[],worldBounds;
    let rings=null; // 圈着的几处的外缘（scene.marks）
    let pending=null,wrote=''; // 还没落笔的一片（scene.patch）：{ polys, faint 眼下割不成、留着上一回的样子 }；治所上题过的字（scene.seats）
    let artwork=null,shade=null,memo={realm:new Map(),circuit:new Map()},lastDye='',lastMap=null,artWatched=false,layered=false;
    const cloth=TM.ScrollAtlasRelief;
    const toMap=(x,y)=>[(x-tx)/scale,(y-ty)/scale];
    const toScreen=p=>[p[0]*scale+tx,p[1]*scale+ty];
    // 收拢、居中只当签外余下的那一截是画幅；层级的远近（base）仍照整幅量，签开合不跳层
    const room=()=>Math.max(60,width-veil);
    const minZoom=()=>Math.max(1e-5,base*Math.min(.65,.85*room()/Math.max(1,width)));
    const maxZoom=()=>Math.max(base*340,12);
    function bounds(cells) {
      let b=blank();
      for(const c of cells) {const it=byIndex.get(c.i);if(it) b=unite(b,it.box);}
      return b.every(Number.isFinite)?b:[0,0,Number(index.map.width)||1200,Number(index.map.height)||720];
    }
    // 这几块寻常多大（方块边长的中数）
    function usual(cells) {
      const sizes=cells.map(c=>Math.sqrt(byIndex.get(c.i)?.area||0)).filter(Boolean).sort((a,b)=>a-b);
      return sizes[sizes.length>>1]||0;
    }
    function viewport() {
      return [toMap(0,0),toMap(width,height)].flat();
    }
    function limited(s,x,y) {
      const b=scene.drawing?plotArea():worldBounds,p=clamp(Math.min(width,height)*.14,28,100);
      return {scale:s,tx:clamp(x,p-b[2]*s,room()-p-b[0]*s),ty:clamp(y,p-b[3]*s,height-p-b[1]*s)};
    }
    function limit() {({tx,ty}=limited(scale,tx,ty));}
    function stopFlight(){if(flight){cancelAnimationFrame(flight);flight=0;}}
    // 镜头滑过去：以两头镜头都对得上的那一点为心推拉，不绕弯；远近相当的就平移。嫌动的直接到
    const still=()=>!!global.matchMedia?.('(prefers-reduced-motion: reduce)').matches||global.document?.documentElement?.dataset?.motion==='less';
    function glide(to) {
      stopFlight();
      const from={scale,tx,ty},r=to.scale/scale,far=Math.abs(Math.log(r));
      const land=()=>{({scale,tx,ty}=to);schedule();};
      if(!Number.isFinite(far)||still()||far<1e-4&&Math.hypot(to.tx-tx,to.ty-ty)<1){land();return;}
      const pan=far<.02,at=(a,b)=>(a*r-b)/(r-1),px=at(from.tx,to.tx),py=at(from.ty,to.ty);
      const started=performance.now(),ms=Math.min(460,240+far*70);
      const advance=now=>{
        if(disposed)return;
        const k=clamp((now-started)/ms,0,1),t=k*k*(3-2*k),q=Math.pow(r,t);
        if(k===1){flight=0;land();return;}
        flight=requestAnimationFrame(advance);
        scale=from.scale*q;
        tx=pan?from.tx+(to.tx-from.tx)*t:px-(px-from.tx)*q;
        ty=pan?from.ty+(to.ty-from.ty)*t:py-(py-from.ty)*q;
        schedule();
      };
      flight=requestAnimationFrame(advance);
    }
    // 镜头离了收拢的地方（推拉、换档、落到一框）：没收在哪一处上的（loose），字的浓淡从此照整幅的远近算，与档位同一把尺子
    function roam() {auto=false;if(loose){scopeTier=0;scopeFit=base;}}
    function flyTier(level) {
      const want=clamp(base*(2000/[2000,1000,430][level]),minZoom(),maxZoom());
      if(!Number.isFinite(want)||!width||!height)return;
      const x=room()/2,y=height/2,[a,b]=toMap(x,y);
      loose=true;roam();glide(limited(want,x-a*want,y-b*want));
    }
    function zoom(k,x=room()/2,y=height/2) {
      stopFlight();
      const [a,b]=toMap(x,y);roam();scale=clamp(scale*k,minZoom(),maxZoom());
      tx=x-a*scale;ty=y-b*scale;limit();schedule();
    }
    // 通幅照底图摆：盖得住的一边不露白，盖不住的一边居中（只照州县居中，底图会一头高一头低）
    const spread=(t,a,b,size)=>b-a>=size?clamp(t,size-b,-a):(size-a-b)/2;
    function fit(fly=!firstFit,cells=framed||focusCells,margin=scene.boundary?.78:1) {
      stopFlight();
      if(!width || !height || !index) return;
      const world=scene.drawing?plotArea():worldBounds,whole=!!scene.drawing||!cells.length||cells===index.cells;
      const b=whole?world:bounds(cells),center=mid(b),pad=width<=540?18:42,free=room();
      if(!whole&&cells===framed&&breath){const m=Math.max(breath,.16*Math.max(b[2]-b[0],b[3]-b[1]));b[0]-=m;b[1]-=m;b[2]+=m;b[3]+=m;}
      const extra=scene.selected&&!scene.boundary&&!scene.drawing ? .75:margin,sheet=whole&&!scene.drawing?plate:null,edge=sheet?18:pad;
      const within=(box,w,h)=>Math.min(Math.max(40,w)/Math.max(.01,box[2]-box[0]),Math.max(40,h)/Math.max(.01,box[3]-box[1]));
      base=within(world,width-pad*2,height-pad*2);
      // 空图没有要看全的，底图铺满画幅
      const full=sheet&&!index.cells.length&&Math.max(free/(sheet[2]-sheet[0]),height/(sheet[3]-sheet[1]));
      const s=clamp(full||within(b,free-edge*2,height-edge*2)*extra,minZoom(),maxZoom());
      let x=free/2-center[0]*s,y=height/2-center[1]*s;
      if(sheet){x=spread(x,sheet[0]*s,sheet[2]*s,free);y=spread(y,sheet[1]*s,sheet[3]*s,height);}
      // 字的浓淡照镜头的远近：选着哪一层，就从收拢那一层的远近算起；什么也没选的，同换档一样照整幅的 base
      loose=whole;scopeTier=scene.level||0;scopeFit=whole&&!scopeTier?base:s;auto=true;firstFit=false;
      if(fly)glide({scale:s,tx:x,ty:y});else{scale=s;tx=x;ty=y;schedule();}
    }
    // 镜头落到图上的一框（图上的坐标）
    function look(b) {
      if(!width||!height)return;
      const s=clamp(Math.min(room()/Math.max(.01,b[2]-b[0]),height/Math.max(.01,b[3]-b[1])),minZoom(),maxZoom()),c=mid(b);
      framed=null;loose=true;roam();
      glide(limited(s,room()/2-c[0]*s,height/2-c[1]*s));
    }
    // 挑中的一处在签底下、在画外：挪出来，只挪够用的
    function reveal(cell) {
      const it=byIndex.get(cell?.i);
      if(!it||!width||!height)return;
      const m=28,[l,t]=toScreen(it.box),[r,b]=toScreen(it.box.slice(2));
      const shift=(a,z,size)=>z-a>size-2*m?(size-a-z)/2:a<m?m-a:z>size-m?size-m-z:0;
      const dx=shift(l,r,room()),dy=shift(t,b,height);
      if(dx||dy){auto=false;glide({scale,tx:tx+dx,ty:ty+dy});}
    }
    function resize() {
      if(disposed) return;
      const rect=canvas.getBoundingClientRect(),a=Math.round(rect.width),b=Math.round(rect.height),ratio=Math.min(global.devicePixelRatio||1,2);
      if(a<4||b<4 || a===width&&b===height&&ratio===dpr) return;
      const center=toMap(room()/2,height/2);
      width=a;height=b;dpr=ratio;canvas.width=Math.round(a*dpr);canvas.height=Math.round(b*dpr);
      if(auto||firstFit) fit(false);else {tx=room()/2-center[0]*scale;ty=b/2-center[1]*scale;limit();schedule();}
    }
    function readCamera() {
      return width&&height&&!auto ? {center:toMap(room()/2,height/2),scale,fit:scopeFit,tier:scopeTier} : null;
    }
    // 滑回记下的那一处镜头（readCamera 记的）
    function restoreCamera(camera) {
      if(!camera||!width||!height||!Number.isFinite(camera.scale)||!camera.center?.every(Number.isFinite))return;
      const s=clamp(camera.scale,minZoom(),maxZoom());
      if(camera.fit){scopeFit=camera.fit;scopeTier=camera.tier||0;loose=!scopeTier;}
      auto=false;framed=null;
      glide(limited(s,room()/2-camera.center[0]*s,height/2-camera.center[1]*s));
    }
    function notifyPoint() { api.point?.(chosen,target); }
    function clearPoint() {chosen=null;target=null;drag=false;notifyPoint();schedule();}
    function select(p) {
      chosen=p;target=null;notifyPoint();schedule();
    }
    function setTarget(p) {
      target=p.map(n=>+n.toFixed(7));
      if(S.eq(chosen,target)) target=null;
      notifyPoint();schedule();
    }
    function nudge(x,y) {
      if(!chosen) return;
      const p=target||chosen;
      setTarget([p[0]+x/scale,p[1]+y/scale]);
    }
    function plotArea() {
      const w=+index.map.width||1200,h=+index.map.height||720;
      return [0,0,w,h];
    }
    function pointToDraw(p) {
      let best=13*13,candidate=null;
      for(const it of items) for(const poly of it.polys) for(const ring of poly) for(const xy of ring) {
        const d=sq(p,toScreen(xy));
        if(d<best) {best=d;candidate=xy;}
      }
      const xy=candidate?candidate.slice():toMap(...p).map(n=>+n.toFixed(4));
      if(!inside(plotArea(),...xy)) return api.notice?.('点到图幅外头去了：在虚线框里落笔。',true);
      api.addCorner?.(xy);
    }
    // 画里看得见的现成界点，绘地时可以吸上去的。挤作一团的只标一个；多到满纸都是（离得太远）就不标，推近了再说
    function corners() {
      const b=viewport(),bins=new Map(),step=7/scale;
      for(const it of items) if(extentHits(it.box,b)) for(const poly of it.polys) for(const ring of poly) for(const p of ring) {
        if(!inside(b,...p)) continue;
        const key=Math.round(p[0]/step)+':'+Math.round(p[1]/step);
        if(!bins.has(key)) bins.set(key,p);
        if(bins.size>900) return [];
      }
      return bins.values();
    }
    function drawWorkingShape() {
      if(!scene.drawing) return;
      const [,,w,h]=plotArea();
      g.save();
      g.beginPath();g.rect(0,0,w,h);g.setLineDash([6/scale,4/scale]);g.lineWidth=1.4/scale;
      g.strokeStyle='#6e5939';g.stroke();g.setLineDash([]);
      for(const [x,y] of corners()) {
        g.beginPath();g.arc(x,y,3.4/scale,0,Math.PI*2);
        g.fillStyle='#fef0cd';g.fill();g.lineWidth=1.3/scale;g.strokeStyle='#6b4b41';g.stroke();
      }
      const draft=scene.drawing;
      if(draft.length) {
        g.lineWidth=2.5/scale;g.lineJoin='round';g.beginPath();g.moveTo(...draft[0]);
        for(const p of draft.slice(1)) g.lineTo(...p);
        g.strokeStyle='#982e1f';g.stroke();
        if(draft.length>=3) {
          g.fillStyle='#a4492640';g.fill('evenodd');
          g.beginPath();g.moveTo(...draft.at(-1));g.lineTo(...draft[0]);g.lineWidth=1.5/scale;
          g.setLineDash([5/scale,6/scale]);g.stroke();g.setLineDash([]);
        }
        for(const [i,p] of draft.entries()) {
          g.beginPath();g.arc(...p,(i===0?5:4)/scale,0,Math.PI*2);
          g.fillStyle=i===0?'#8f321f':'#fff4d3';g.fill();g.lineWidth=1.8/scale;g.strokeStyle='#872717';g.stroke();
        }
      }
      g.restore();
    }
    function drawHandles() {
      if(!scene.boundary) return;
      const threshold=width<600?21:15,bins=new Set();
      visibleNodes=[];
      g.save();g.setTransform(dpr,0,0,dpr,0,0);g.lineWidth=1.5;
      for(const p of nodes) {
        const [x,y]=toScreen(p);if(x<0||y<0||x>width||y>height) continue;
        const col=Math.round(x/threshold),row=Math.round(y/threshold),key=col+row*16384;
        if(bins.has(key)) continue;bins.add(key);
        visibleNodes.push(p);g.beginPath();g.arc(x,y,3.4,0,Math.PI*2);g.fillStyle='#fff4d8';g.fill();g.strokeStyle='#6a4e46';g.stroke();
      }
      if(chosen) {
        const [x,y]=toScreen(chosen);g.strokeStyle='#9a2f1c';g.fillStyle='#fff6dc';g.lineWidth=2.5;
        g.beginPath();g.arc(x,y,6.2,0,Math.PI*2);g.fill();g.stroke();
        if(target) {
          const [u,v]=toScreen(target),it=byIndex.get(scene.selected.i);
          for(const poly of it.polys) for(const ring of poly) {
            const n=S.size(ring);
            for(let j=0;j<n;j++) if(S.eq(ring[j],chosen)) {
              const a=toScreen(ring[(j+n-1)%n]),b=toScreen(ring[(j+1)%n]);
              g.beginPath();g.moveTo(...a);g.lineTo(u,v);g.lineTo(...b);g.stroke();
              break;
            }
          }
          g.beginPath();g.arc(u,v,5.5,0,Math.PI*2);g.fillStyle='#af291d';g.fill();g.strokeStyle='#fff1d0';g.stroke();
        }
      }
      g.restore();
    }
    function build(idx) {
      const before=new Map(items.map(it=>[it.cell.id,it.key]));
      index=idx;network=null;water=mapWater(idx.map);items=[];byIndex=new Map();const references=[];
      g.setTransform(1,0,0,1,0,0);
      for(const cell of idx.cells) {
        const r=cell.r,key=r.geometry?.coordinates||r.points||r.polygon||r;
        let pack=cache.get(key);
        const polys=pack?null:S.polygons(r),old=pack?null:cache.get(before.get(cell.id)||before);
        // 另抄的一份稿子里地界没动的，认作原来那几块：不重描、不重搭界线
        if(old&&S.alike(polys,old.polys)) {pack=old;cache.set(key,pack);}
        if(!pack) {
          const box=S.bbox(polys);
          if(!box.every(Number.isFinite)) continue;
          const path=outline(polys);
          const home=[r.referenceSeat,r.center,r.operationalPoint,r.centroid].map(anchor).filter(S.valid).find(p=>inside(box,...p))||mid(box);
          let center=home;
          if(!g.isPointInPath(path,...home,'evenodd')) {
            let best=Infinity;
            for(let y=1;y<10;y++) for(let x=1;x<10;x++) {
              const p=[box[0]+(box[2]-box[0])*x/10,box[1]+(box[3]-box[1])*y/10],d=sq(p,home);
              if(d<best&&g.isPointInPath(path,...p,'evenodd')) {center=p;best=d;}
            }
          }
          let area=0,main=0;
          for(const poly of polys) if(poly[0]?.every(S.valid)) {const a=Math.abs(S.area(poly[0]));area+=a;main=Math.max(main,a);}
          pack={key,polys,path,box,center,area,main};cache.set(key,pack);
        }
        const it={...pack,cell};
        items.push(it);byIndex.set(cell.i,it);references.push(it.key);
      }
      const saved=lastMesh.get(idx.map);
      // Compare immutable geometry, slot, owner and circuit IDs separately. A
      // transfer only invalidates borders, a renaming doesn't rebuild geometry.
      const matches=prev=>references.length===prev?.length&&references.every((x,i)=>x===prev[i]);
      const same=saved&&matches(saved.references)&&items.every((it,i)=>it.cell.i===saved.slots[i]);
      if(same)topology=saved.topology;
      else if(!matches(oldGeometry)||!items.every((it,i)=>it.cell.i===oldSlots[i])||!topology)topology=mesh(items);
      const paint=same&&items.every(({cell},i)=>cell.owner===saved.owners[i]&&cell.slice.id===saved.circuits[i]);
      oldGeometry=references;oldSlots=items.map(it=>it.cell.i);
      lines=paint?saved.lines:borders(topology,byIndex);
      if(!paint){
        lastMesh=new WeakMap();
        lastMesh.set(idx.map,{topology,lines,references,slots:oldSlots,
          owners:items.map(it=>it.cell.owner),circuits:items.map(it=>it.cell.slice.id)});
      }
      if(lastMap!==idx.map){
        lastMap=idx.map;artwork=cloth?.frame(idx.map);
        plate=artwork?[artwork[4],artwork[5],artwork[0]*2100+artwork[2]*1540+artwork[4],artwork[1]*2100+artwork[3]*1540+artwork[5]]:null;
        if(artwork&&!artWatched){artWatched=true;cloth.ready().then(()=>schedule());}
      }
      const dye=JSON.stringify([idx.lead,...Array.from(idx.realms.values(),r=>[r.key,r.color])]);
      if(!paint||!shade||dye!==lastDye)shade=paintOf(idx,topology,items,byIndex,memo);
      lastDye=dye;
      worldBounds=bounds(idx.cells);
      titles?.update(idx,items,artwork,worldBounds,api.titleScenario?.());
      canvas.dataset.features=String(items.length);
    }
    // 换了一幅纸（画幅、投影不同）：旧镜头对不上新图，从头收，不从旧纸上滑过去。回：换了没有
    const leaf=({width,height,projection})=>JSON.stringify([width,height,projection]);
    function set(idx,next,refit=true) {
      const anew=!firstFit&&!!index&&leaf(index.map)!==leaf(idx.map);
      if(index!==idx) build(idx);
      const resetPoint=scene.selected?.id!==next.selected?.id||scene.boundary!==next.boundary;
      scene=next;hover=null;lastHit=-1;
      focusCells=scene.selected?[scene.selected]:scene.slice?.cells||scene.realm?.cells||idx.cells;
      if(scene.roads)focusCells=focusCells.concat(scene.roads.map(r=>idx.byId.get(r.to)?.[0]).filter(Boolean));
      nodes=scene.boundary&&scene.selected ? (byIndex.get(scene.selected.i)?.polys||[]).flatMap(p=>p.flatMap(r=>r.slice(0,S.size(r)))) : [];
      if(resetPoint) {chosen=null;target=null;visibleNodes=[];}
      if(scene.brush||canvas.style.cursor)canvas.style.cursor=scene.brush?.cursor||'';
      for(const it of items) {
        const c=it.cell;
        it.active=scene.roads?focusCells.includes(c):(!scene.realm||scene.realm.key===c.owner) && (!scene.slice||scene.slice.key===c.slice.key);
        const royal=shade?.realms.get(c.owner)||chartTones[keyHash(c.owner)%chartTones.length];
        const provincial=shade?.circuits.get(c.slice.key)||royal;
        const selected=scene.selected===c;
        const owned=scene.level===0?royal:provincial;
        const kind=TM.ScrollAtlasModel.terrainLabel(c.r.terrain);
        const physicalStyle=Object.hasOwn(physical,kind)?physical[kind]:null;
        it.relief=physicalStyle?.[1];
        it.ink=selected?'#e5b080':mix(owned,softPaper,scene.level===2?.2:.13);
        it.fallback=selected?'#dfab82':mix(owned,softPaper,it.active?(scene.level===2?.69:.25):.79);
        it.weighted=it.active?(scene.level===0?.68:scene.level===1?.58:.38):(scene.level===2?.12:.17);
        if(c.owner==='unowned')it.weighted*=.38;
        if(scene.layer==='terrain'){
          const tone=physicalStyle?.[0]||'#bfb49a';
          it.ink=mix(tone,softPaper,.04);it.fallback=mix(tone,softPaper,it.active?.04:.58);
          it.weighted=it.active?.36:.10;
          if(scene.litTerrain&&(kind||'未登记')!==scene.litTerrain){
            it.fallback=mix(tone,softPaper,.92);it.weighted=.07;it.active=false;
          }else if(scene.litTerrain&&it.active){it.ink=mix(tone,[88,51,47],.20);it.weighted=.67;}
        }
        if(scene.layer==='roads'&&!scene.roads){it.fallback=mix(owned,softPaper,it.active?.68:.87);it.weighted=it.active?.13:.08;}
        if(selected)it.weighted=.35;
        const tone=scene.layer==='terrain'?physicalStyle?.[0]||'#bfb49a':royal;
        // 手上拿着笔：各处着本色，染过去看得见是谁的地
        if(scene.brush){
          it.active=true;
          it.ink=mix(tone,softPaper,.1);it.fallback=mix(tone,softPaper,.24);it.weighted=c.owner==='unowned'&&scene.layer!=='terrain'?.16:.6;
        }
        // 圈着几处看：那几处着本色、写地名，其余退淡。挑地方时（pick）只圈，不退淡，处处点得
        if(scene.marks&&!scene.marks.pick){
          const on=scene.marks.lit.has(c.i);
          it.active=on;
          it.ink=mix(tone,softPaper,on?.04:.5);it.fallback=mix(tone,softPaper,on?.06:.7);
          it.weighted=scene.layer==='roads'?.1:on?.74:c.owner==='unowned'?.12:.3;
        }
      }
      rings=null;
      if(scene.marks){
        const {on,off,at}=scene.marks,ring=groups=>ringOf(topology,byIndex,groups);
        rings={on:ring(on),off:ring(off),at:ring(new Map([...at].map(i=>[i,1]))),faint:[...at].every(i=>off.has(i))};
      }
      pending=scene.patch?.polys?.length?{...scene.patch,path:outline(scene.patch.polys)}:null;
      const words=(scene.seats||[]).map(s=>s.name).join('');
      if(words&&words!==wrote){wrote=words;global.document?.fonts?.load(SEAT,words).then(()=>!disposed&&schedule()).catch(()=>{});} // 字还没到的先用别的楷体，到了重画
      resize();
      if(refit||firstFit||anew){framed=null;fit(!firstFit&&!anew);}else schedule();
      return anew;
    }
    function stroke(p,color,weight) {g.strokeStyle=color;g.lineWidth=weight/scale;g.stroke(p);}
    function drawNames(visible) {
      coords.clear();
      const occupied=[],groups=new Map(),level=scene.level;
      for(const it of visible) {
        const c=it.cell;
        if(!it.active && scene.selected!==c) continue;
        if(level!==2||!scene.multi?.has(c.id))continue;
        const group=c;
        if(!groups.has(group)) groups.set(group,{label:group.label,items:[],area:0,box:blank(),group});
        const row=groups.get(group);row.items.push(it);row.area+=it.area;row.box=unite(row.box,it.box);
      }
      const order=scene.multi?.size?new Map([...scene.multi].map((id,i)=>[id,i+1])):null;
      const rank=r=>r.group===scene.selected?1000:order?.has(r.group.id)?100-order.get(r.group.id):0;
      const grouped=[...groups.values()].sort((a,b)=>rank(b)-rank(a)||b.area-a.area);
      g.save();g.setTransform(dpr,0,0,dpr,0,0);g.textAlign='center';g.textBaseline='middle';g.lineJoin='round';
      for(const group of grouped) {
        const selected=group.group===scene.selected,pick=level===2&&order?.get(group.group.id);
        if(selected&&scene.boundary) continue;
        const center=mid(group.box);
        let best=-Infinity,pt;
        for(const it of group.items) {
          const screen=toScreen(it.center);
          if(!inside([0,0,width,height],...screen)) continue;
          const score=Math.sqrt(it.area)-Math.sqrt(sq(it.center,center))*.65;
          if(score>best) {pt=screen;best=score;}
        }
        if(!pt) continue;
        const [x,y]=pt;
        // 同时显示选中次序，和名册、国师差异清单用同一编号。
        if(pick){
          // 狭窄的核对视图中相邻编号容易相撞。优先缩小；仍挤时用短引线标出真实中心。
          const radius=(pick>9?10:9)-(height<180?2:0),dx=2*radius+3;
          let rect,px=x,py=y;
          for(const [ox,oy] of [[0,0],[0,-dx],[dx,0],[0,dx],[-dx,0],[-dx,-dx],[dx,-dx],[-dx,dx],[dx,dx]]){
            const u=x+ox,w=y+oy,r=[u-radius,w-radius,u+radius,w+radius];
            if(r[0]<1||r[1]<1||r[2]>=width||r[3]>=height||occupied.some(b=>r[2]>b[0]&&r[0]<b[2]&&r[3]>b[1]&&r[1]<b[3]))continue;
            rect=r;px=u;py=w;break;
          }
          if(!rect)continue;
          occupied.push(rect);
          if(px!==x||py!==y){
            g.beginPath();g.moveTo(x,y);g.lineTo(px,py);
            g.lineWidth=3.2;g.strokeStyle='#fff1bf';g.stroke();g.lineWidth=1.2;g.strokeStyle='#7b2a1a';g.stroke();
          }
          g.fillStyle='#882e1c';g.strokeStyle='#fff1c0';g.lineWidth=1.7;
          g.beginPath();g.arc(px,py,radius,0,Math.PI*2);g.fill();g.stroke();
          g.font='bold '+(radius<9?10:12)+'px Georgia,serif';g.fillStyle='#fff7dc';g.fillText(String(pick),px,py+.5);
          coords.set(group.group,{rect,cell:group.items[0].cell});
        }
      }
      // 圈着的路上不压字：两头的名字让到旁边写
      for(const [p,q] of (scene.marks?.lines||[]).map(endsOf).filter(Boolean)){
        const n=Math.ceil(Math.hypot(q[0]-p[0],q[1]-p[1])/8)||1;
        for(let i=0;i<=n;i++){const x=p[0]+(q[0]-p[0])*i/n,y=p[1]+(q[1]-p[1])*i/n;occupied.push([x-5,y-5,x+5,y+5]);}
      }
      occupied.push(...posts().map(p=>p.box)); // 标着治所的几处，名字题在治所上，图上的题名让开
      const seated=new Set((scene.seats||[]).map(s=>s.i));
      if(!scene.drawing)titles?.draw(g,seated.size?visible.filter(it=>!seated.has(it.cell.i)):visible,seated.has(scene.selected?.i)?{...scene,selected:null}:scene,{width,height,scale,scopeFit,scopeTier,toScreen},occupied);
      if(!scene.boundary&&!scene.drawing&&scene.layer!=='roads'&&water){
        const inkLabels=water.rivers.slice(0,10).map(({name,center,length})=>({name,center,length})).concat(water.seas.map(s=>({...s,length:80/scale})));
        g.font='500 12px "Noto Serif CJK SC","Songti SC","SimSun",serif';
        for(const row of inkLabels){
          if(!row.name||row.length*scale<52)continue;
          const [x,y]=toScreen(row.center),w=g.measureText(row.name).width/2+5,h=8,q=[x-w,y-h,x+w,y+h];
          if(x<w+11||x>width-w-11||y<h+10||y>height-h-10||occupied.some(b=>q[2]>b[0]&&q[0]<b[2]&&q[3]>b[1]&&q[1]<b[3]))continue;
          occupied.push(q);
          g.strokeStyle=layered?'#e6e0c7dc':'#f2e8d0e5';g.lineWidth=3;g.strokeText(row.name,x,y);g.fillStyle=layered?'#254d5d':'#58525b';g.fillText(row.name,x,y);
        }
      }
      g.restore();
    }
    function drawSeas(extent){
      if(!water?.seas.length||scene.boundary||scene.drawing)return;
      if(!symbols.has('sea-wave'))symbols.set('sea-wave',new Path2D('M-18 0Q-15 0 -12 -3Q-8 -7 -4 -3Q0 2 4 -2Q8 -6 12 -2Q15 1 19 -1M-12 5Q-8 2 -4 4Q0 7 4 4Q8 1 12 3'));
      for(const row of water.seas){
        if(!extentHits(row.box,extent))continue;
        // Keep the recorded name and marks, not a hard polygon edge in open water.
        // Wave signs are clipped to existing sea polygons and muted underneath land boundaries.
        const [l,t,r,b]=row.box,ww=(r-l)*scale,hh=(b-t)*scale;
        if(ww<42||hh<29)continue;
        let painted=0;
        for(const [wx,wy] of [[.27,.37],[.63,.61],[.38,.76],[.81,.36],[.52,.22]]){
          const [x,y]=toScreen([l+(r-l)*wx,t+(b-t)*wy]);
          if(x<16||x>width-16||y<11||y>height-11||![-13,0,13].every(dx=>g.isPointInPath(row.p,dpr*(x+dx),dpr*y,'evenodd')))continue;
          g.save();g.clip(row.p,'evenodd');g.setTransform(dpr,0,0,dpr,dpr*x,dpr*y);
          g.strokeStyle='#5f566c67';g.lineWidth=.72;g.stroke(symbols.get('sea-wave'));g.restore();
          if(++painted>=Math.min(4,Math.floor(ww/46)+1))break;
        }
      }
    }
    function extentHits(b,v){return !(b[0]>v[2]||b[2]<v[0]||b[1]>v[3]||b[3]<v[1]);}
    function drawRivers(extent){
      if(!water?.rivers.length||scene.boundary||scene.drawing||scene.layer==='roads')return;
      for(const [i,row] of water.rivers.entries()){
        if(!extentHits(row.box,extent))continue;
        const wt=i<5?1.60:1.03;
        stroke(row.path,layered?'#e6e4c5ac':'#f6eaccc0',wt+1.1);
        stroke(row.path,layered?(i<5?'#284d60c5':'#355a6bb0'):(i<5?'#524957b0':'#6158669c'),wt);
      }
    }
    function drawRelief(visible){
      if(scene.boundary||scene.drawing||scene.roads||scene.layer==='roads')return;
      const detailed=scene.layer==='terrain',stamps=[],spacing=detailed?29:39;
      if(!symbols.has('ridge-wash')){symbols.set('ridge-wash',new Path2D(ridgeWash));symbols.set('ridge-line',new Path2D(ridgeLine));}
      for(const it of visible){
        const major=it.relief==='peak'||it.relief==='hill',area=it.area*scale*scale;
        if(!it.active||!it.relief||area<(major?(detailed?510:620):(detailed?1000:2000)))continue;
        const [x,y]=toScreen(it.center),w=(it.box[2]-it.box[0])*scale,h=(it.box[3]-it.box[1])*scale;
        const number=keyHash(it.cell.id),k=clamp(Math.min(w,h)/49,.43,major?1.32:1);
        if(x<-5||x>width+5||y<-13||y>height+13)continue;
        if(!symbols.has(it.relief))symbols.set(it.relief,new Path2D(relief[it.relief]));
        const sign=number%2?1:-1,offset=9+7*k;
        let pos;
        for(const dy of [sign*offset,-sign*offset,0]){
          const cy=y+dy;
          if(stamps.some(([u,v])=>Math.abs(u-x)<spacing*k&&Math.abs(v-cy)<Math.min(19,14*k))||cy<0||cy>=height)continue;
          if([0,-11*k,11*k].every(dx=>g.isPointInPath(it.path,dpr*(x+dx),dpr*cy,'evenodd'))){pos=cy;break;}
        }
        if(pos==null)continue;
        g.save();g.clip(it.path,'evenodd');
        g.setTransform(dpr*k,0,0,dpr*k,dpr*x,dpr*pos);
        if(major){
          const flip=number%5===3?-1:1;g.scale(flip,it.relief==='hill'?.69:1);
          g.fillStyle=detailed?'#6c514040':'#73605038';g.fill(symbols.get('ridge-wash'));
          g.strokeStyle=detailed?'#3c3029b3':'#5140399a';g.lineWidth=(major?1.01:.78)/k;g.stroke(symbols.get('ridge-line'));
        }else{
          g.strokeStyle=detailed?'#5d4a46b0':'#6a544780';g.lineWidth=.95/k;g.stroke(symbols.get(it.relief));
        }
        g.restore();stamps.push([x,pos]);if(stamps.length>=155)break;
      }
    }
    function engraveSelected(it){
      if(!it||scene.boundary)return;
      g.save();g.clip(it.path,'evenodd');g.setTransform(dpr,0,0,dpr,0,0);
      g.fillStyle='#aa473c19';g.fillRect(0,0,width,height);
      g.restore();
    }
    // An overview of graph links, not imaginary traces traced across the land.
    function drawNetwork(){
      if(scene.layer!=='roads'||scene.roads||scene.boundary||scene.drawing)return;
      if(!network){
        network={land:new Path2D(),post:new Path2D(),water:new Path2D()};
        const byId=new Map(items.filter(i=>!i.cell.why).map(i=>[i.cell.id,i]));
        const M=TM.ScrollAtlasModel,rows=new Map();
        for(const r of Array.isArray(index.map.roads)?index.map.roads:[]){
          if(!r||!byId.has(r.from)||!byId.has(r.to))continue;
          const key=M.routeKey(r.from,r.to);rows.set(key,rows.has(key)?null:r);
        }
        for(const [id,it] of byId){
          if(!Array.isArray(it.cell.r.neighbors))continue;
          for(const to of it.cell.r.neighbors){
            const other=byId.get(to);
            if(!other||id>=to||!Array.isArray(other.cell.r.neighbors)||!other.cell.r.neighbors.includes(id))continue;
            const r=rows.get(M.routeKey(id,to));
            if(r===null)continue;
            const line=r&&r.type!=='land'?network.water:r?.hasPostRoad?network.post:network.land;
            line.moveTo(...it.center);line.lineTo(...other.center);
          }
        }
      }
      g.save();stroke(network.land,scale/base<2?'#604b4274':'#634f48ad',scale/base<2?.85:1.1);
      g.setLineDash([3/scale,4/scale]);stroke(network.water,'#55566b',1.9);
      g.setLineDash([]);stroke(network.post,'#fff0ce',4);stroke(network.post,'#a52d1a',2.4);
      g.restore();
    }
    // 圈着的一段路，两头在画上哪儿
    function endsOf([a,b]) {const from=byIndex.get(a),to=byIndex.get(b);return from&&to?[toScreen(from.center),toScreen(to.center)]:null;}
    // 朱笔圈出的几处；不取的是一圈淡墨。改的是路，就把那一段描出来，两头点上
    function drawMarks() {
      if(!rings)return;
      stroke(rings.off,'#fff3cfb0',3.4);stroke(rings.off,'#5a4a3cb8',1.3);
      stroke(rings.on,'#fff3cf',5.4);stroke(rings.on,'#a3281b',2.7);
      stroke(rings.at,'#fff3cf',rings.faint?5.4:7);stroke(rings.at,rings.faint?'#5a4a3c':'#a3281b',rings.faint?2.4:4);
      if(!scene.marks.lines.length)return;
      g.save();g.setTransform(dpr,0,0,dpr,0,0);
      for(const line of scene.marks.lines){
        const ends=endsOf(line),on=line[2],color=on?'#a3281b':'#5a4a3c';
        if(!ends)continue;
        g.beginPath();g.moveTo(...ends[0]);g.lineTo(...ends[1]);
        g.strokeStyle='#fff3cf';g.lineWidth=6.5;g.stroke();g.strokeStyle=color;g.lineWidth=on?3.2:1.6;g.stroke();
        for(const p of ends){g.beginPath();g.arc(p[0],p[1],on?5:3.5,0,Math.PI*2);g.fillStyle=color;g.fill();g.strokeStyle='#fff3cf';g.lineWidth=2;g.stroke();}
      }
      g.restore();
    }
    // 还没落笔的一片：朱笔点划着描、淡淡染一层；割不成的褪成墨色
    function drawPending() {
      if(!pending)return;
      const {path,faint}=pending;
      g.fillStyle=faint?'#5a4a3c1f':'#a3281b30';g.fill(path,'evenodd');
      stroke(path,'#fff3cf',5);g.setLineDash([9/scale,4.5/scale]);stroke(path,faint?'#5a4a3c':'#a3281b',2.4);g.setLineDash([]);
    }
    // 治所（scene.seats：[{ at, name, i 是图上哪一处的, fresh 还没落笔的，着朱 }]）：点一点，名字写在上头；贴着顶边、压着别的治所的写到下头
    function posts() {
      const out=[];
      g.font=SEAT;
      for(const {at,name,fresh} of scene.seats||[]) {
        const [x,y]=toScreen(at),w=name?g.measureText(name).width/2+4:6,box=d=>[x-w,Math.min(y,y+27*d)-6,x+w,Math.max(y,y+27*d)+6];
        const d=y<44||out.some(p=>extentHits(p.box,box(-1)))?1:-1;
        out.push({x,y,line:y+17*d,box:box(d),name,ink:fresh?'#a3281b':'#2a1d14'});
      }
      return out;
    }
    function drawPosts() {
      if(!scene.seats?.length)return;
      g.save();g.setTransform(dpr,0,0,dpr,0,0);g.textAlign='center';g.textBaseline='middle';g.lineJoin='round';
      for(const p of posts()) {
        g.beginPath();g.arc(p.x,p.y,4.2,0,Math.PI*2);g.fillStyle=p.ink;g.fill();g.strokeStyle='#fff3cf';g.lineWidth=2;g.stroke();
        if(p.name) {g.strokeStyle='#fff6dcf2';g.lineWidth=4.4;g.strokeText(p.name,p.x,p.line);g.fillStyle=p.ink;g.fillText(p.name,p.x,p.line);}
      }
      g.restore();
    }
    function drawRoutes(selected) {
      if(!selected||!scene.roads?.length)return;
      const from=toScreen(selected.center);
      g.save();g.setTransform(dpr,0,0,dpr,0,0);
      for(const road of scene.roads){
        const end=byIndex.get(index.byId.get(road.to)?.[0]?.i);
        if(!end||road.why)continue;
        const to=toScreen(end.center);
        const color=road.type!=='land'?'#53566e':road.hasPostRoad?'#96291c':'#594b43';
        g.beginPath();g.moveTo(...from);g.lineTo(...to);g.strokeStyle='#ffefcd';g.lineWidth=5;g.setLineDash([]);g.stroke();
        g.strokeStyle=color;g.lineWidth=road.hasPostRoad?3:2;g.setLineDash(road.hasPostRoad?[]:road.type!=='land'?[2,5]:[6,4]);g.stroke();
        g.setLineDash([]);g.beginPath();g.arc(to[0],to[1],5,0,Math.PI*2);g.fillStyle=color;g.fill();g.strokeStyle='#fff0ce';g.lineWidth=2;g.stroke();
      }
      g.restore();
    }
    // 底图盖不满画幅的时候，四边化进纸里，不露一道硬边。赶在州县落墨之前，只淡底图
    function feather() {
      const [l,t]=toScreen(plate),[r,b]=toScreen(plate.slice(2)),d=clamp(Math.min(width,height)*.05,16,44);
      const edge=(x0,y0,x1,y1,...box)=>{
        const shadeOff=g.createLinearGradient(x0,y0,x1,y1);
        for(const [at,a] of [[0,1],[.35,.72],[.7,.2],[1,0]])shadeOff.addColorStop(at,`rgba(0,0,0,${a})`);
        g.fillStyle=shadeOff;g.fillRect(...box);
      };
      g.save();g.setTransform(dpr,0,0,dpr,0,0);g.globalCompositeOperation='destination-out';
      if(l>-d)edge(l,0,l+d,0,l-2,0,d+2,height);
      if(r<width+d)edge(r,0,r-d,0,r-d,0,d+2,height);
      if(t>-d)edge(0,t,0,t+d,0,t-2,width,d+2);
      if(b<height+d)edge(0,b,0,b-d,0,b-d,width,d+2);
      g.restore();
    }
    function draw() {
      frame=0;if(disposed||!index||!width||!height) return;
      g.setTransform(1,0,0,1,0,0);g.clearRect(0,0,canvas.width,canvas.height);
      g.setTransform(dpr*scale,0,0,dpr*scale,dpr*tx,dpr*ty);
      g.lineJoin='round';g.lineCap='round';
      const draft=scene.boundary||scene.drawing?null:overview(topology,lines,items,byIndex,scale*dpr);
      const b=viewport(),visible=items.filter(({box})=>extentHits(box,b));
      const ink=draft?.lines||visibleBorders(lines,items,b,scale),trace=it=>draft?.paths.get(it.cell.i)||it.path;
      canvas.dataset.detail=draft?'overview':'exact';
      canvas.dataset.displayed=draft?draft.retained+'/'+draft.total:'original';
      layered=Boolean(cloth?.draw(g,artwork));if(layered)feather();
      if(canvas.dataset.relief!==(layered?'real':'paper'))canvas.dataset.relief=layered?'real':'paper';
      if(!layered)drawSeas(b);
      stroke(ink.coast,'#4d342026',3.6);
      for(const it of visible) {
        const p=trace(it);
        g.fillStyle=layered?it.ink:it.fallback;
        g.globalAlpha=layered?it.weighted:1;
        g.fill(p,'evenodd');
        // Avoid the opaque hairline used for seam correction on paper when
        // geographic relief is visible beneath translucent ownership fills.
        if(!layered&&scene.level<2&&topology)stroke(p,it.fallback,.81);
      }
      g.globalAlpha=1;
      if(!layered)drawRelief(visible);
      drawRivers(b);
      if(scene.level===2||scene.brush||scene.marks?.pick||!topology)for(const it of visible)
        stroke(trace(it),it.active?'#553d2a94':'#664f3d58',it.active?.91:.54);
      if(scene.level>0) {
        stroke(ink.circuit,'#f9e9c1a1',scene.level===2?2.1:2.9);
        stroke(ink.circuit,'#68503bcb',scene.level===2?1.02:1.38);
      }
      stroke(ink.coast,'#fff0c99e',1.78);
      stroke(ink.coast,'#654d38cd',.92);
      if(scene.litTerrain)stroke(ink.realm,'#684c425d',1.02);
      else {
        if(scene.level<2)stroke(ink.realm,'#553b2250',scene.level===0?7:5);
        stroke(ink.realm,'#ffeac9bc',2.85);
        stroke(ink.realm,'#4d3223f4',scene.level===0?1.56:1.29);
      }
      const pen=scene.brush,pointed=c=>pen?pen.whole?hover?.slice===c.slice:hover===c:
        scene.level===0?hover?.owner===c.owner:scene.level===1?hover?.slice===c.slice:hover===c;
      for(const it of visible) {
        const c=it.cell;
        if(!hover||!(scene.marks?hover===c&&it.active:pointed(c))) continue;
        const soak=pen?.takes(c);
        g.fillStyle=soak?pen.color:'#fff0d36e';if(soak)g.globalAlpha=.55;
        g.fill(trace(it),'evenodd');g.globalAlpha=1;
      }
      // 染上还没干的几处：颜色足，边上一圈水痕
      if(pen?.wet.size)for(const it of visible)if(pen.wet.has(it.cell.i)){
        g.fillStyle=pen.color;g.globalAlpha=.86;g.fill(trace(it),'evenodd');g.globalAlpha=1;
        stroke(it.rim||=outline(it.polys.map(p=>p.slice(0,1)).filter(p=>Math.abs(S.area(p[0]||[]))>.02*it.main)),'#fff0d3c0',2.2); // 芝麻大的岛、洞不描
      }
      const selected=scene.selected&&byIndex.get(scene.selected.i);
      if(scene.marks)for(const i of scene.marks.hot){const it=byIndex.get(i);if(it){g.fillStyle='#fff0d36e';g.fill(trace(it),'evenodd');}}
      if(scene.litTerrain)for(const it of visible)if(it.active)stroke(trace(it),'#844e3edc',1.2);
      if(scene.multi?.size)for(const it of visible)if(scene.multi.has(it.cell.id)){
        const p=trace(it);
        g.fillStyle='#b32d1c47';g.fill(p,'evenodd');
        stroke(p,'#ffedbc',4.4);stroke(p,'#902b1d',2.1);
      }
      drawNetwork();engraveSelected(selected);
      if(selected) {stroke(selected.path,'#fff1c0',5);stroke(selected.path,'#8c2815',2.6);}
      drawMarks();drawPending();
      drawRoutes(selected);drawNames(visible);drawPosts();drawHandles();drawWorkingShape();
      g.setTransform(1,0,0,1,0,0);
      api.zoomed?.(scale/base,auto,!!flight);
    }
    function schedule() {if(!frame&&!disposed) frame=requestAnimationFrame(draw);}
    function hit(x,y) {
      for(const {rect,cell} of coords.values()) if(inside(rect,x,y)) return cell;
      return under(x,y);
    }
    // 笔尖底下的那一块（不认名字占的地方）
    function under(x,y) {
      const [u,v]=toMap(x,y);
      const viable=it=>it&&inside(it.box,u,v)&&g.isPointInPath(it.path,u,v,'evenodd');
      const cached=byIndex.get(lastHit);if(viable(cached)) return cached.cell;
      for(let i=items.length-1;i>=0;i--) if(viable(items[i])) {lastHit=items[i].cell.i;return items[i].cell;}
      return null;
    }
    function local(e) {const b=canvas.getBoundingClientRect();return [e.clientX-b.left,e.clientY-b.top];}
    function nearby(x,y,r) {
      const candidates=target ? [target,...visibleNodes]:visibleNodes;
      let d=r*r,out=null;
      for(const p of candidates) {const dist=sq(toScreen(p),[x,y]);if(dist<d) {out=p;d=dist;}}
      return out;
    }
    // 从上一点抹到这一点，一路压着的几处都沾上（抹到签底下、图外头的不算）
    function sweep(to) {
      const from=gesture.tip,n=Math.max(1,Math.ceil(Math.sqrt(sq(from,to))/4));
      gesture.tip=to;
      for(let i=1;i<=n;i++) {
        const x=from[0]+(to[0]-from[0])*i/n,y=from[1]+(to[1]-from[1])*i/n;
        const c=inside([0,0,room(),height],x,y)&&under(x,y);
        if(c&&c!==gesture.cell) {gesture.cell=c;api.dab?.(c);}
      }
    }
    // 手上拿着笔：左键染（按着 Alt 是蘸），右键、中键挪图；第二根手指下来，这一笔作罢，改成推拉
    function pointerDown(e) {
      stopFlight();
      const push=!!scene?.brush&&(e.button===1||e.button===2);
      if(e.button!==0&&!push||api.disabled()) return;
      e.preventDefault();api.hideMenu?.();api.hover?.(null);
      const p=local(e);activeTouches.set(e.pointerId,p);canvas.setPointerCapture(e.pointerId);
      if(activeTouches.size===1) {
        const vertex=scene.boundary?nearby(...p,e.pointerType==='touch'?18:10):null;
        gesture={start:p,tx,ty,moved:false,vertex};drag=!!vertex;
        if(vertex&&vertex!==target) select(vertex);
        if(scene.brush&&!push) {
          hover=null;
          if(e.altKey){gesture=null;api.dip?.(under(...p));}
          else{gesture.tip=p;sweep(p);}
        }
      } else if(activeTouches.size===2) {
        if(gesture?.tip)api.lift?.(false);
        const [a,b]=activeTouches.values(),center=[(a[0]+b[0])/2,(a[1]+b[1])/2];
        gesture={pinch:true,dist:Math.max(1,Math.sqrt(sq(a,b))),origin:toMap(...center),scale};drag=false;
      }
    }
    function pointerMove(e) {
      if(api.disabled()) return;
      const p=local(e);
      if(!activeTouches.has(e.pointerId)) {
        if(e.pointerType!=='mouse'||activeTouches.size) return;
        const c=scene.drawing?null:scene.brush?under(...p):hit(...p);
        canvas.style.cursor=scene.brush?scene.brush.cursor:scene.boundary||scene.drawing?'crosshair':c&&(!scene.marks||byIndex.get(c.i)?.active)?'pointer':'grab';
        if(hover!==c) {hover=c;schedule();}
        api.hover?.(scene.boundary?null:c,p);return;
      }
      activeTouches.set(e.pointerId,p);
      if(!gesture) return;
      if(gesture.tip) {sweep(p);return;}
      if(gesture.pinch) {
        if(activeTouches.size!==2) return;
        const [a,b]=activeTouches.values(),center=[(a[0]+b[0])/2,(a[1]+b[1])/2];
        roam();scale=clamp(gesture.scale*Math.sqrt(sq(a,b))/gesture.dist,minZoom(),maxZoom());
        tx=center[0]-gesture.origin[0]*scale;ty=center[1]-gesture.origin[1]*scale;limit();schedule();return;
      }
      gesture.moved=gesture.moved||sq(p,gesture.start)>16;
      if(!gesture.moved) return;
      if(drag) {setTarget(toMap(...p));return;}
      auto=false;tx=gesture.tx+p[0]-gesture.start[0];ty=gesture.ty+p[1]-gesture.start[1];
      canvas.style.cursor='grabbing';limit();schedule();
    }
    function pointerEnd(e) {
      if(!activeTouches.has(e.pointerId)) return;
      activeTouches.delete(e.pointerId);
      const old=gesture;gesture=null;drag=false;canvas.style.cursor=scene.brush?.cursor||'';
      if(old?.moved||old?.pinch)schedule(); // 拖放结束后恢复纸面叠印。
      if(old?.tip) {api.lift?.(e.type==='pointerup');return;}
      if(scene.brush) return;
      if(e.type!=='pointerup'||!old||old.pinch||old.moved||api.disabled()) return;
      const p=local(e);
      if(scene.boundary) {
        if(chosen&&!old.vertex) setTarget(toMap(...p));
        return;
      }
      if(scene.drawing) return pointToDraw(p);
      const cell=hit(...p);
      if(cell) api.choose(cell,toMap(...p));
    }
    const events=new AbortController(),on=(type,fn,opts={})=>canvas.addEventListener(type,fn,{...opts,signal:events.signal});
    on('pointerdown',pointerDown);on('pointermove',pointerMove);
    for(const type of ['pointerup','pointercancel','lostpointercapture']) on(type,pointerEnd);
    on('pointerleave',()=>{hover=null;api.hover?.(null);schedule();});
    on('contextmenu',e=>{if(scene.brush)e.preventDefault();});
    on('wheel',e=>{if(api.disabled()) return;e.preventDefault();zoom(Math.exp(-clamp(e.deltaY,-180,180)*.0025),...local(e));},{passive:false});
    const resizeObserver=new ResizeObserver(resize);resizeObserver.observe(canvas);
    return {
      set,zoom,flyTier,reveal,look,sight:()=>width&&height?[...toMap(0,0),...toMap(room(),height)]:null,
      // around：旁边是哪几处，照它们寻常的大小留边。不把四邻整个框进来：巴掌大的关城挨着大片草原，那样要看的就成了一个点
      fit:(cells,around)=>{framed=cells?.length?cells:null;breath=framed&&around?.length?usual([...cells,...around]):0;fit();},clearPoint,nudge,repaint:schedule,readCamera,restoreCamera,
      cover:px=>{const n=Math.max(0,Math.round(px)||0);if(n===veil)return;veil=n;if(auto&&!firstFit&&!scene.brush)fit();},
      light:cell=>{if(hover!==cell){hover=cell||null;schedule();}},
      realmPaint:(color,key)=>shade?.realms.get(key)||ownershipKey(color,key),circuitPaint:key=>shade?.circuits.get(key)||'',
      selection:()=>({from:chosen,to:target,step:1/scale}),hasShape:c=>byIndex.has(c.i),
      pan:(x,y)=>{stopFlight();auto=false;tx+=x;ty+=y;limit();schedule();},
      dispose:()=>{disposed=true;stopFlight();titles?.dispose();events.abort();resizeObserver.disconnect();cancelAnimationFrame(frame);
        rings=pending=null;activeTouches.clear();coords.clear();items=[];byIndex.clear();oldGeometry=[];oldSlots=[];focusCells=[];worldBounds=null;nodes=[];visibleNodes=[];
        index=scene=topology=lines=chosen=target=hover=gesture=lastMap=artwork=shade=null;memo.realm.clear();memo.circuit.clear();
        canvas.width=1;canvas.height=1;}
    };
  }
  function terrainKey(name) {
    const spec=Object.hasOwn(physical,name)?physical[name]:null;
    return {color:mix(spec?.[0]||'#bfb49a',paperTone,.08),path:spec?relief[spec[1]]:''};
  }
  TM.ScrollAtlasView=Object.freeze({create,terrainKey,ownershipKey});
})(window);
